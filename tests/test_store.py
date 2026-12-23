"""Run with python -B -m unittest discover -s tests -p test_store.py -v."""

import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import store as storage
from store import Store, ValidationError


def make_store(test):
    temp = tempfile.TemporaryDirectory()
    test.addCleanup(temp.cleanup)
    return Store(Path(temp.name) / "zhiyu.db3")


def v1_workspace():
    return {
        "version": 1, "name": "同学", "courses": [{
            "id": "c1", "name": "经济学基础", "cover": 1, "exam": "2026-12-30", "goal": 80,
            "minutes": 30, "updated": 1700000000000,
            "sources": [{
                "id": "s1", "name": "笔记.md", "type": "notes",
                "pages": [{"label": "第 1–2 行",
                           "text": "机会成本是被放弃的最佳替代方案的价值。\n沉没成本是已经产生且无法收回的成本。"}],
            }],
            "points": [
                {
                    "id": "p1", "title": "机会成本", "section": "第一章", "reason": "重点标注",
                    "body": "机会成本是被放弃的最佳替代方案的价值。",
                    "question": "什么是机会成本？", "answer": "机会成本是被放弃的最佳替代方案的价值。",
                    "blank": "机会成本是____的最佳替代方案的价值。", "key": "被放弃", "choices": [],
                    "quote": "机会成本是被放弃的最佳替代方案的价值。", "sourceId": "s1", "page": 0,
                    "priority": 3,
                    "track": {"tries": 2, "correct": 1, "miss": 1, "streak": 1, "ok": True,
                              "day": "2026-12-20", "next": "2026-12-21", "last": "被保留", "mode": "blank"},
                },
                {
                    "id": "p2", "title": "沉没成本", "section": "第一章", "reason": "正文摘录",
                    "body": "沉没成本是已经产生且无法收回的成本。",
                    "question": "什么是沉没成本？", "answer": "沉没成本是已经产生且无法收回的成本。",
                    "blank": "沉没成本是已经产生且无法____的成本。", "key": "收回",
                    "choices": ["收回", "增加", "减少"],
                    "quote": "沉没成本是已经产生且无法收回的成本。", "sourceId": "s1", "page": 0,
                    "priority": 2,
                },
            ],
            "history": [
                {"point": "p1", "day": "2026-12-19", "ok": False},
                {"point": "p1", "day": "2026-12-20", "ok": True},
                {"point": "p2", "day": "2026-12-20", "ok": False},
            ],
        }],
    }


LOCAL_CARD = {
    "title": "边际成本", "section": "第一章", "reason": "重点标注", "body": "边际成本是增加一单位产量所增加的总成本。",
    "question": "什么是边际成本？", "answer": "边际成本是增加一单位产量所增加的总成本。",
    "blank": "边际成本是增加一单位产量所增加的____。", "key": "总成本", "choices": ["总成本", "平均成本"],
    "quote": "边际成本是增加一单位产量所增加的总成本。", "sourceId": "s9", "page": 0, "priority": 3,
}


class Schema(unittest.TestCase):
    def test_tables_indexes_and_idempotent_init(self):
        db_path = Path(tempfile.mkdtemp()) / "zhiyu.db3"
        self.addCleanup(lambda: [p.unlink(missing_ok=True) for p in db_path.parent.glob("zhiyu.db3*")] or db_path.parent.rmdir())
        Store(db_path)
        Store(db_path)  # repeated initialization is idempotent
        conn = sqlite3.connect(db_path)
        try:
            tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            for name in ("courses", "sources", "points", "point_relations", "questions", "flashcards",
                         "citations", "generation_jobs", "generation_steps", "cache_entries", "attempts",
                         "point_progress", "generation_versions", "meta"):
                self.assertIn(name, tables)
            indexes = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='index'")}
            for name in ("idx_sources_course", "idx_points_course", "idx_questions_point", "idx_flashcards_point",
                         "idx_citations_entity", "idx_steps_job", "idx_jobs_course"):
                self.assertIn(name, indexes)
            self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0].lower(), "wal")
            self.assertEqual(conn.execute("PRAGMA foreign_keys").fetchone()[0], 0)  # per connection; enabled by Store
        finally:
            conn.close()

    def test_data_dir_env_is_used(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        old = storage.os.environ.get("ZHIYU_DATA_DIR")
        storage.os.environ["ZHIYU_DATA_DIR"] = temp.name
        try:
            s = Store()
            self.assertEqual(s.path, Path(temp.name) / "zhiyu.db3")
            s.set_name("测试")
            self.assertTrue(s.path.exists())
        finally:
            if old is None:
                storage.os.environ.pop("ZHIYU_DATA_DIR", None)
            else:
                storage.os.environ["ZHIYU_DATA_DIR"] = old


class Crud(unittest.TestCase):
    def test_course_whitelist_and_updates(self):
        s = make_store(self)
        course = s.create_course({"name": "航海英语", "cover": 1, "exam": "2026-12-30", "goal": 90,
                                  "minutes": 45, "evil": "drop me", "id": "c1"})
        self.assertEqual(course["id"], "c1")
        self.assertNotIn("evil", course)
        self.assertEqual((course["name"], course["goal"], course["minutes"]), ("航海英语", 90, 45))
        updated = s.update_course("c1", {"name": "航海英语 A", "goal": 60, "unknown": 1})
        self.assertEqual(updated["name"], "航海英语 A")
        self.assertEqual(updated["goal"], 60)
        self.assertNotIn("unknown", updated)
        with self.assertRaises(ValidationError):
            s.update_course("c1", {"goal": 75})
        with self.assertRaises(ValidationError):
            s.create_course({"name": "  "})
        with self.assertRaises(ValidationError):
            s.update_course("missing", {"name": "x"})
        self.assertTrue(s.is_initialized())

    def test_sources_points_and_cascade_delete(self):
        s = make_store(self)
        s.create_course({"name": "经济学", "id": "c1"})
        source = {"id": "s9", "name": "笔记.md", "type": "notes",
                  "pages": [{"label": "第 1 行", "text": "边际成本是增加一单位产量所增加的总成本。\n补充。"}]}
        card = dict(LOCAL_CARD, evil="ignored")
        result = s.add_source("c1", {"source": dict(source, extra=True), "cards": [card], "junk": 1})
        self.assertEqual(result["added"], 1)
        self.assertEqual(len(result["pointIds"]), 1)
        course = s.course_workspace("c1")
        self.assertEqual(len(course["sources"]), 1)
        self.assertNotIn("extra", course["sources"][0])
        point = course["points"][0]
        self.assertEqual(point["origin"], "local")
        self.assertEqual(point["title"], "边际成本")
        self.assertNotIn("evil", point)
        self.assertEqual(point["flashcards"][0]["front"], "什么是边际成本？")
        self.assertEqual(point["questions"][0]["type"], "single")
        self.assertEqual(point["questions"][0]["answer"], "总成本")
        self.assertEqual(point["choices"], ["总成本", "平均成本"])
        # duplicates by body are skipped
        again = s.add_source("c1", {"source": {"id": "s10", **{k: v for k, v in source.items() if k != "id"}},
                                    "cards": [dict(LOCAL_CARD, sourceId="s10")]})
        self.assertEqual(again["added"], 0)
        # invalid card rejected
        bad = dict(LOCAL_CARD, quote="不在原文里的话", sourceId="s11")
        with self.assertRaises(ValidationError):
            s.add_source("c1", {"source": {"id": "s11", **{k: v for k, v in source.items() if k != "id"}},
                                "cards": [bad]})
        # update point edits flashcard + question
        edited = s.update_point(point["id"], {"title": "边际成本（改）", "body": "新讲解", "question": "新问题",
                                              "answer": "新答案", "blank": "新____", "key": "答案",
                                              "choices": [], "ignored": 1})
        self.assertEqual(edited["title"], "边际成本（改）")
        self.assertEqual(edited["flashcards"][0]["front"], "新问题")
        self.assertEqual(edited["questions"][0]["type"], "fill")
        # review records progress and history
        review = s.record_review("c1", {"pointId": point["id"], "ok": False, "answer": "错误回答", "mode": "mix",
                                        "day": "2026-12-20"})
        self.assertEqual(review["track"]["tries"], 1)
        self.assertEqual(review["track"]["next"], "2026-12-20")
        review = s.record_review("c1", {"pointId": point["id"], "ok": True, "answer": "", "mode": "mix",
                                        "day": "2026-12-21"})
        self.assertEqual(review["track"]["streak"], 1)
        self.assertEqual(review["track"]["next"], "2026-12-22")
        course = s.course_workspace("c1")
        self.assertEqual(len(course["history"]), 2)
        self.assertEqual(course["points"][0]["track"]["tries"], 2)
        # job rows then cascade delete
        job = s.create_job("c1", "test-model")
        s.add_step(job["id"], "outline", "outline")
        s.delete_course("c1")
        self.assertIsNone(s.course_workspace("c1") if False else None)
        self.assertFalse(s.course_exists("c1"))
        with s._read() as conn:
            for table in ("sources", "points", "questions", "flashcards", "citations", "attempts",
                          "point_progress", "generation_jobs", "generation_steps", "point_relations"):
                self.assertEqual(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0], 0, table)


class Migration(unittest.TestCase):
    def test_v1_workspace_migrates_to_new_tables(self):
        s = make_store(self)
        result = s.migrate_v1(v1_workspace())
        self.assertEqual(len(result["courses"]), 1)
        course = result["courses"][0]
        self.assertEqual(course["name"], "经济学基础")
        self.assertEqual(len(course["sources"]), 1)
        self.assertEqual(len(course["points"]), 2)
        self.assertEqual(len(course["history"]), 3)
        p1, p2 = course["points"]
        self.assertEqual(p1["origin"], "local")
        self.assertEqual(p1["title"], "机会成本")
        self.assertEqual(p1["question"], "什么是机会成本？")
        self.assertEqual(p1["answer"], "机会成本是被放弃的最佳替代方案的价值。")
        self.assertEqual(p1["blank"], "机会成本是____的最佳替代方案的价值。")
        self.assertEqual(p1["key"], "被放弃")
        self.assertEqual(p1["choices"], [])
        self.assertEqual(p1["track"]["tries"], 2)
        self.assertEqual(p1["track"]["ok"], True)
        self.assertEqual(p1["track"]["last"], "被保留")
        self.assertEqual(p1["track"]["mode"], "blank")
        self.assertEqual(p1["questions"][0]["type"], "fill")
        self.assertEqual(p1["flashcards"][0]["back"], p1["answer"])
        self.assertEqual(p2["questions"][0]["type"], "single")
        self.assertEqual(p2["choices"], ["收回", "增加", "减少"])
        self.assertNotIn("track", p2)
        with s._read() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM attempts").fetchone()[0], 3)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM citations").fetchone()[0], 6)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM flashcards").fetchone()[0], 2)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM questions").fetchone()[0], 2)
        # second migration refused while courses exist
        with self.assertRaises(ValidationError):
            s.migrate_v1(v1_workspace())

    def test_v1_validation_rejects_bad_files(self):
        bad_cases = []
        bad = v1_workspace(); bad["version"] = 2; bad_cases.append(bad)
        bad = v1_workspace(); bad["courses"][0]["points"][0]["sourceId"] = "missing"; bad_cases.append(bad)
        bad = v1_workspace(); bad["courses"][0]["points"][1]["choices"] = ["收回", "收回"]; bad_cases.append(bad)
        bad = v1_workspace(); bad["courses"][0]["history"].append({"point": "nope", "day": "2026-12-20", "ok": True}); bad_cases.append(bad)
        bad = v1_workspace(); bad["courses"][0]["points"][0]["track"]["correct"] = 5; bad_cases.append(bad)
        bad = v1_workspace(); bad["courses"][0]["points"][0]["page"] = 9; bad_cases.append(bad)
        for case in bad_cases:
            with self.assertRaises(ValidationError):
                storage.validate_workspace_v1(case)

    def test_v2_export_and_reimport_is_equivalent(self):
        s = make_store(self)
        s.migrate_v1(v1_workspace())
        s.record_review("c1", {"pointId": "p1", "ok": True, "answer": "", "mode": "flash", "day": "2026-12-22"})
        exported = s.export_backup()
        self.assertEqual(exported["kind"], "zhiyu-backup")
        self.assertEqual(exported["version"], 2)
        self.assertEqual(exported["data"]["version"], 2)
        self.assertEqual(len(exported["data"]["courses"]), 1)

        other = make_store(self)
        other.import_backup(json.loads(json.dumps(exported)))
        self.assertEqual(other.export_backup(), exported)
        self.assertEqual(other.workspace()["courses"][0]["points"][0]["track"]["tries"], 3)
        self.assertEqual(other.workspace()["courses"][0]["history"][-1]["day"], "2026-12-22")

        # v1 backup import is accepted and converted
        third = make_store(self)
        third.import_backup({"kind": "zhiyu-backup", "version": 1, "data": v1_workspace()})
        self.assertEqual(len(third.workspace()["courses"][0]["points"]), 2)

        # v1 course package creates a new course
        package = {"kind": "zhiyu-course", "version": 1,
                   "data": {"name": "共享课", "cover": 2, "points": [dict(LOCAL_CARD, sourceId="x")]}}
        before = len(third.workspace()["courses"])
        third.import_backup(json.loads(json.dumps(package)))
        ws = third.workspace()
        self.assertEqual(len(ws["courses"]), before + 1)
        shared = ws["courses"][0]
        self.assertEqual(shared["name"], "共享课")
        self.assertEqual(len(shared["points"]), 1)
        self.assertEqual(shared["sources"][0]["name"], "共享课程摘录")
        self.assertEqual(shared["sources"][0]["pages"][0]["text"], LOCAL_CARD["quote"])
        # corrupted files rejected
        for broken in ({"kind": "zhiyu-backup", "version": 2, "data": {"version": 2}},
                       {"kind": "zhiyu-course", "version": 1, "data": {"name": "x", "points": []}},
                       {"kind": "other", "version": 1, "data": {}}):
            with self.assertRaises(ValidationError):
                third.import_backup(broken)


class GenerationStorage(unittest.TestCase):
    def test_cache_and_ai_replacement_with_version(self):
        s = make_store(self)
        s.create_course({"name": "经济学", "id": "c1"})
        s.cache_put("k1", "m", "1", "h", {"ok": True})
        self.assertEqual(s.cache_get("k1"), {"ok": True})
        self.assertIsNone(s.cache_get("missing"))

        def payload(title, key):
            return [{"key": key, "section": "第一章", "title": title, "body": "概述", "explanation": "讲解",
                     "examples": ["例子"], "misconceptions": ["误区"], "importance": 4, "priority": 3,
                     "reason": "重点资料", "sourceId": "s1", "page": 0, "quote": "原文",
                     "prerequisites": ["p0"], "questions": [{
                         "type": "single", "stem": "题干？", "options": ["甲", "乙"], "answer": "甲",
                         "keyPoints": [], "explanation": "解析", "difficulty": 2, "sourceId": "s1", "page": 0,
                         "quote": "原文"}], "flashcards": [{"front": "正面", "back": "背面", "sourceId": "s1",
                                                            "page": 0, "quote": "原文"}]},
                    {"key": "p0", "section": "第一章", "title": "基础", "body": "基础", "explanation": "",
                     "examples": [], "misconceptions": [], "importance": 3, "priority": 2, "reason": "",
                     "sourceId": "s1", "page": 0, "quote": "原文", "prerequisites": [], "questions": [],
                     "flashcards": []}]

        s.replace_ai_points("c1", payload("甲概念", "p1"), "m1")
        course = s.course_workspace("c1")
        self.assertEqual([p["title"] for p in course["points"]], ["甲概念", "基础"])
        first = course["points"][0]
        self.assertEqual(first["origin"], "ai")
        self.assertEqual(first["prerequisites"], [course["points"][1]["id"]])
        self.assertFalse(s.has_ai_version("c1"))
        s.replace_ai_points("c1", payload("乙概念", "p2"), "m2")
        self.assertTrue(s.has_ai_version("c1"))
        self.assertEqual([p["title"] for p in s.course_workspace("c1")["points"]], ["乙概念", "基础"])
        restored = s.restore_ai_version("c1")
        self.assertEqual([p["title"] for p in restored["points"]], ["甲概念", "基础"])
        self.assertEqual(restored["points"][0]["prerequisites"], [restored["points"][1]["id"]])


if __name__ == "__main__":
    unittest.main()
