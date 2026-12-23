"""知屿的本地 SQLite 存储层。

课程、资料、知识点、题目、闪卡、引用、练习记录、生成任务与缓存都保存在
`data/zhiyu.db3`（可用环境变量 ZHIYU_DATA_DIR 覆盖目录）。
"""

from __future__ import annotations

from contextlib import contextmanager
import datetime
import json
import os
import re
import sqlite3
import threading
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB_NAME = "zhiyu.db3"

SOURCE_TYPES = ("notes", "slides", "focus", "exam")
ORIGINS = ("local", "ai")
QUESTION_TYPES = ("single", "multi", "judge", "fill", "term", "short", "essay", "calc")
OBJECTIVE_TYPES = ("single", "multi", "judge", "fill")
JOB_STATUSES = ("pending", "running", "done", "failed", "cancelled")
STEP_STATUSES = ("pending", "running", "done", "failed")
PRACTICE_MODES = ("mix", "blank", "flash", "wrong", "single", "mock", "today", "type")
SAMPLE_COUNT = 3
MAX_TEXT = 16384

V1_FIELDS = ("title", "section", "reason", "body", "question", "answer", "blank", "key", "quote")
OBJ_KEYS = frozenset({
    "constructor", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString",
    "toString", "valueOf", "__defineGetter__", "__defineSetter__", "__lookupGetter__",
    "__lookupSetter__", "__proto__",
})
ID_PATTERN = re.compile(r"[a-zA-Z0-9_-]{1,96}")
DATE_PATTERN = re.compile(r"\d{4}-\d{2}-\d{2}")

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cover INTEGER NOT NULL DEFAULT 3,
  exam TEXT NOT NULL DEFAULT '',
  goal INTEGER NOT NULL DEFAULT 80,
  minutes INTEGER NOT NULL DEFAULT 30,
  updated INTEGER NOT NULL DEFAULT 0,
  created_from_sample INTEGER,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sources (
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'notes',
  pages_json TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (course_id, id)
);
CREATE INDEX IF NOT EXISTS idx_sources_course ON sources(course_id);

CREATE TABLE IF NOT EXISTS points (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  section TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  examples_json TEXT NOT NULL DEFAULT '[]',
  misconceptions_json TEXT NOT NULL DEFAULT '[]',
  importance INTEGER NOT NULL DEFAULT 3,
  priority INTEGER NOT NULL DEFAULT 2,
  reason TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'local',
  source_id TEXT NOT NULL DEFAULT '',
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_points_course ON points(course_id);

CREATE TABLE IF NOT EXISTS point_relations (
  point_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  prerequisite_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  PRIMARY KEY (point_id, prerequisite_id)
);
CREATE INDEX IF NOT EXISTS idx_relations_prerequisite ON point_relations(prerequisite_id);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  point_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'fill',
  stem TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  answer TEXT NOT NULL DEFAULT '',
  key_points_json TEXT NOT NULL DEFAULT '[]',
  explanation TEXT NOT NULL DEFAULT '',
  difficulty INTEGER NOT NULL DEFAULT 2,
  origin TEXT NOT NULL DEFAULT 'local',
  source_id TEXT NOT NULL DEFAULT '',
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_questions_point ON questions(point_id);
CREATE INDEX IF NOT EXISTS idx_questions_course ON questions(course_id);

CREATE TABLE IF NOT EXISTS flashcards (
  id TEXT PRIMARY KEY,
  point_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'local',
  source_id TEXT NOT NULL DEFAULT '',
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_flashcards_point ON flashcards(point_id);

CREATE TABLE IF NOT EXISTS citations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  page INTEGER NOT NULL DEFAULT 0,
  quote TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_citations_entity ON citations(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS point_progress (
  point_id TEXT PRIMARY KEY REFERENCES points(id) ON DELETE CASCADE,
  tries INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  miss INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  ok INTEGER,
  day TEXT NOT NULL DEFAULT '',
  next TEXT NOT NULL DEFAULT '',
  last TEXT,
  mode TEXT
);

CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id TEXT NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  question_id TEXT REFERENCES questions(id) ON DELETE SET NULL,
  ok INTEGER NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_attempts_point ON attempts(point_id);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'ai',
  status TEXT NOT NULL DEFAULT 'pending',
  model TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_course ON generation_jobs(course_id);

CREATE TABLE IF NOT EXISTS generation_steps (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES generation_jobs(id) ON DELETE CASCADE,
  step_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  cache_key TEXT NOT NULL DEFAULT '',
  result_json TEXT NOT NULL DEFAULT '{}',
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE (job_id, step_key)
);
CREATE INDEX IF NOT EXISTS idx_steps_job ON generation_steps(job_id);

CREATE TABLE IF NOT EXISTS generation_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  model TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  data_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_course ON generation_versions(course_id);

CREATE TABLE IF NOT EXISTS cache_entries (
  cache_key TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created INTEGER NOT NULL
);
"""


class ValidationError(ValueError):
    """Client supplied JSON does not match the expected structure."""


def now_ms():
    return int(time.time() * 1000)


def new_id(prefix):
    return prefix + uuid.uuid4().hex


def default_db_path():
    folder = os.getenv("ZHIYU_DATA_DIR", "").strip()
    base = Path(folder) if folder else ROOT / "data"
    return base / DB_NAME


def _check(cond, msg="文件内容不完整或格式有误。"):
    if not cond:
        raise ValidationError(msg)


def _record(value):
    _check(isinstance(value, dict))
    return value


def _array(value, maximum, minimum=0, msg="文件内容不完整或格式有误。"):
    _check(isinstance(value, list) and minimum <= len(value) <= maximum, msg)
    return value


def _text(value, max_len=MAX_TEXT, optional=False, msg="文件内容不完整或格式有误。"):
    _check(isinstance(value, str) and len(value) <= max_len and (optional or value.strip()), msg)
    return value


def _num(value, low=0, high=2 ** 53 - 1, msg="文件内容不完整或格式有误。"):
    _check(isinstance(value, int) and not isinstance(value, bool) and low <= value <= high, msg)
    return value


def _flag(value, msg="文件内容不完整或格式有误。"):
    _check(isinstance(value, bool), msg)
    return value


def _named(value, catalog):
    _check(isinstance(value, str) and value in catalog)
    return value


def _valid_date(value):
    if not isinstance(value, str) or DATE_PATTERN.fullmatch(value) is None:
        return False
    try:
        return datetime.date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def _day(value):
    _check(_valid_date(value), "文件中的日期无效。")
    return value


def _id(value, seen=None):
    ok = (isinstance(value, str) and ID_PATTERN.fullmatch(value) is not None
          and value not in OBJ_KEYS and value != "all")
    _check(ok, "文件包含无效或重复的编号。")
    if seen is not None:
        _check(value not in seen, "文件包含无效或重复的编号。")
        seen.add(value)
    return value


def _add_days(day, days):
    return (datetime.date.fromisoformat(day) + datetime.timedelta(days=days)).isoformat()


def _decoded(value, default):
    try:
        parsed = json.loads(value)
    except (TypeError, ValueError):
        return default
    return parsed if isinstance(parsed, type(default)) else default


# ---------------------------------------------------------------------------
# Validation of external JSON (mirrors public/transfer.js for v1 files)
# ---------------------------------------------------------------------------

def _study_content(value):
    _record(value)
    point = {key: _text(value.get(key)) for key in V1_FIELDS}
    point["priority"] = _num(value.get("priority"), 1, 3)
    options = [_text(s) for s in _array(value.get("choices"), 32)]
    _check(not options or (len(options) > 1 and len(set(options)) == len(options) and point["key"] in options),
           "选择题的选项与正确答案不匹配。")
    point["choices"] = options
    return point


def _progress_data(data):
    _record(data)
    result = {
        "tries": _num(data.get("tries"), 1), "correct": _num(data.get("correct")),
        "miss": _num(data.get("miss")), "streak": _num(data.get("streak")),
        "ok": _flag(data.get("ok")), "day": _day(data.get("day")), "next": _day(data.get("next")),
    }
    _check(result["correct"] + result["miss"] == result["tries"] and result["streak"] <= result["correct"])
    if data.get("last") is not None:
        result["last"] = _text(data["last"], 4096, optional=True)
    if data.get("mode") is not None:
        result["mode"] = _named(data["mode"], PRACTICE_MODES)
    return result


def _sources(value):
    sources = []
    for s in _array(value, 5000):
        _record(s)
        sources.append({
            "id": _id(s.get("id")),
            "name": _text(s.get("name"), 1024),
            "type": _named(s.get("type"), SOURCE_TYPES),
            "pages": [{"label": _text(_record(pg).get("label"), 512),
                       "text": _text(pg.get("text"), 2_000_000, optional=True)}
                      for pg in _array(s.get("pages"), 10000, 1)],
        })
    return sources


def _validate_v1_course(c, course_ids):
    _record(c)
    source_ids, point_ids = set(), set()
    course = {
        "id": _id(c.get("id"), course_ids),
        "name": _text(c.get("name"), 512),
        "cover": _num(c.get("cover"), 0, 3),
        "exam": _day(c["exam"]) if c.get("exam") else "",
        "goal": _num(c.get("goal")),
        "minutes": _num(c.get("minutes"), 1, 1440),
        "updated": _num(c.get("updated")),
    }
    _check(course["goal"] in (60, 80, 90))
    if c.get("sample") is not None:
        course["sample"] = _num(c.get("sample"), 0, SAMPLE_COUNT - 1)
    sources = _sources(c.get("sources"))
    for s in sources:
        _id(s["id"], source_ids)
    by_id = {s["id"]: s for s in sources}
    points = []
    for p in _array(c.get("points"), 10000):
        point = _study_content(p)
        point["id"] = _id(p.get("id"), point_ids)
        source = by_id.get(p.get("sourceId"))
        _check(source is not None, "考点缺少对应的资料。")
        point["sourceId"] = source["id"]
        point["page"] = _num(p.get("page"), 0, len(source["pages"]) - 1)
        if p.get("track") is not None:
            point["track"] = _progress_data(p["track"])
        points.append(point)
    history = []
    for item in _array(c.get("history"), 1_000_000):
        _record(item)
        _check(isinstance(item.get("point"), str) and item["point"] in point_ids,
               "练习记录中存在无效的考点编号。")
        history.append({"point": item["point"], "day": _day(item.get("day")), "ok": _flag(item.get("ok"))})
    course.update(sources=sources, points=points, history=history)
    return course


def validate_workspace_v1(data):
    _check(_record(data).get("version") == 1, "个人备份版本不兼容。")
    course_ids = set()
    courses = [_validate_v1_course(c, course_ids) for c in _array(data.get("courses"), 2000)]
    return {"version": 1, "name": _text(data.get("name"), 128), "courses": courses}


def _validate_v2_point(p, by_id, point_ids, question_ids, flashcard_ids):
    _record(p)
    source = by_id.get(p.get("sourceId"))
    _check(source is not None, "考点缺少对应的资料。")
    page = _num(p.get("page"), 0, len(source["pages"]) - 1)
    origin = _named(p.get("origin"), ORIGINS)
    point = {
        "id": p["id"],
        "section": _text(p.get("section", ""), 512, optional=True),
        "title": _text(p.get("title")),
        "body": _text(p.get("body", ""), MAX_TEXT, optional=True),
        "explanation": _text(p.get("explanation", ""), MAX_TEXT, optional=True),
        "examples": [_text(x, 4000) for x in _array(p.get("examples", []), 50)],
        "misconceptions": [_text(x, 4000) for x in _array(p.get("misconceptions", []), 50)],
        "importance": _num(p.get("importance", 3), 1, 5),
        "priority": _num(p.get("priority", 2), 1, 3),
        "reason": _text(p.get("reason", ""), MAX_TEXT, optional=True),
        "origin": origin,
        "sourceId": source["id"],
        "page": page,
        "quote": _text(p.get("quote", ""), MAX_TEXT, optional=True),
        "prerequisites": [],
        "questions": [],
        "flashcards": [],
    }
    for pre in _array(p.get("prerequisites", []), 100):
        _check(isinstance(pre, str) and pre in point_ids and pre != point["id"], "知识点引用了不存在的前置考点。")
        if pre not in point["prerequisites"]:
            point["prerequisites"].append(pre)
    for q in _array(p.get("questions", []), 200):
        _record(q)
        qtype = _named(q.get("type"), QUESTION_TYPES)
        qsrc = by_id.get(q.get("sourceId"))
        _check(qsrc is not None, "题目缺少对应的资料。")
        options = [_text(o, 4000) for o in _array(q.get("options", []), 32)]
        if qtype == "multi":
            answer = [_text(a, 4000) for a in _array(q.get("answer"), 32, 1)]
        else:
            answer = _text(q.get("answer"), MAX_TEXT)
        _check(not options or (len(options) > 1 and len(set(options)) == len(options)), "选择题的选项与正确答案不匹配。")
        if qtype in ("single", "judge"):
            _check(answer in options, "选择题的选项与正确答案不匹配。")
        if qtype == "multi":
            _check(all(a in options for a in answer) and len(set(answer)) == len(answer),
                   "选择题的选项与正确答案不匹配。")
        point["questions"].append({
            "id": _id(q.get("id"), question_ids), "type": qtype,
            "stem": _text(q.get("stem")), "options": options, "answer": answer,
            "keyPoints": [_text(k, 4000) for k in _array(q.get("keyPoints", []), 50)],
            "explanation": _text(q.get("explanation", ""), MAX_TEXT, optional=True),
            "difficulty": _num(q.get("difficulty", 2), 1, 3),
            "origin": _named(q.get("origin", origin), ORIGINS),
            "sourceId": qsrc["id"], "page": _num(q.get("page", 0), 0, len(qsrc["pages"]) - 1),
            "quote": _text(q.get("quote", ""), MAX_TEXT, optional=True),
        })
    for f in _array(p.get("flashcards", []), 200):
        _record(f)
        fsrc = by_id.get(f.get("sourceId"))
        _check(fsrc is not None, "闪卡缺少对应的资料。")
        point["flashcards"].append({
            "id": _id(f.get("id"), flashcard_ids), "front": _text(f.get("front")),
            "back": _text(f.get("back")), "origin": _named(f.get("origin", origin), ORIGINS),
            "sourceId": fsrc["id"], "page": _num(f.get("page", 0), 0, len(fsrc["pages"]) - 1),
            "quote": _text(f.get("quote", ""), MAX_TEXT, optional=True),
        })
    if p.get("track") is not None:
        point["track"] = _progress_data(p["track"])
    return point


def validate_workspace_v2(data):
    _check(_record(data).get("version") == 2, "个人备份版本不兼容。")
    name = _text(data.get("name"), 128)
    course_ids, all_points, all_questions, all_flashcards = set(), set(), set(), set()
    courses = []
    for c in _array(data.get("courses"), 2000):
        _record(c)
        source_ids = set()
        course = {
            "id": _id(c.get("id"), course_ids), "name": _text(c.get("name"), 512),
            "cover": _num(c.get("cover"), 0, 3), "exam": _day(c["exam"]) if c.get("exam") else "",
            "goal": _num(c.get("goal")), "minutes": _num(c.get("minutes"), 1, 1440),
            "updated": _num(c.get("updated")),
        }
        _check(course["goal"] in (60, 80, 90))
        if c.get("sample") is not None:
            course["sample"] = _num(c.get("sample"), 0, SAMPLE_COUNT - 1)
        sources = _sources(c.get("sources"))
        for s in sources:
            _id(s["id"], source_ids)
        by_id = {s["id"]: s for s in sources}
        raw_points = _array(c.get("points"), 10000)
        point_ids = set()
        for p in raw_points:
            _record(p)
            pid = _id(p.get("id"))
            _check(pid not in all_points, "文件包含无效或重复的编号。")
            point_ids.add(pid)
        all_points.update(point_ids)
        points = []
        for p in raw_points:
            point = _validate_v2_point(p, by_id, point_ids, set(), set())
            for q in point["questions"]:
                _id(q["id"], all_questions)
            for f in point["flashcards"]:
                _id(f["id"], all_flashcards)
            points.append(point)
        history = []
        for item in _array(c.get("history"), 1_000_000):
            _record(item)
            _check(isinstance(item.get("point"), str) and item["point"] in point_ids,
                   "练习记录中存在无效的考点编号。")
            history.append({"point": item["point"], "day": _day(item.get("day")), "ok": _flag(item.get("ok"))})
        course.update(sources=sources, points=points, history=history)
        courses.append(course)
    return {"version": 2, "name": name, "courses": courses}


def _study_content_from_cards(cards, source_id, page_count):
    """Validate the local engine output submitted with a new source."""
    _check(isinstance(cards, list) and 1 <= len(cards) <= 200, "没有提取到新的考点。")
    normalized = []
    for card in cards:
        _record(card)
        c = {key: _text(card.get(key)) for key in V1_FIELDS}
        c["priority"] = _num(card.get("priority"), 1, 3)
        choices = [_text(x) for x in _array(card.get("choices", []), 32)]
        _check(not choices or (len(choices) > 1 and len(set(choices)) == len(choices) and c["key"] in choices),
               "选择题的选项与正确答案不匹配。")
        _check(card.get("sourceId") == source_id, "考点出处与资料不一致。")
        c["sourceId"] = source_id
        c["choices"] = choices
        c["page"] = _num(card.get("page"), 0, page_count - 1)
        normalized.append(c)
    return normalized


class Store:
    def __init__(self, path=None):
        self.path = Path(path) if path else default_db_path()
        self._lock = threading.RLock()
        if str(self.path) != ":memory:":
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self._init()

    # -- connection helpers ------------------------------------------------
    def _connect(self):
        conn = sqlite3.connect(str(self.path), timeout=15)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    @contextmanager
    def _tx(self):
        conn = self._connect()
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    @contextmanager
    def _read(self):
        conn = self._connect()
        try:
            yield conn
        finally:
            conn.close()

    def _init(self):
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("PRAGMA journal_mode = WAL")
                conn.executescript(SCHEMA)
                conn.commit()
            finally:
                conn.close()

    # -- meta --------------------------------------------------------------
    def get_name(self):
        with self._read() as conn:
            row = conn.execute("SELECT value FROM meta WHERE key='name'").fetchone()
        return row["value"] if row else "同学"

    def set_name(self, value):
        value = _text(value, 128, msg="请填写称呼。")
        with self._lock, self._tx() as conn:
            conn.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('name',?)", (value,))
        return value

    def is_initialized(self):
        with self._read() as conn:
            row = conn.execute("SELECT value FROM meta WHERE key='initialized'").fetchone()
        return bool(row and row["value"] == "1")

    def has_courses(self):
        with self._read() as conn:
            return conn.execute("SELECT 1 FROM courses LIMIT 1").fetchone() is not None

    # -- course helpers ----------------------------------------------------
    def _course_row(self, conn, course_id):
        return conn.execute("SELECT * FROM courses WHERE id=?", (course_id,)).fetchone()

    def _clean_new_course(self, data):
        _record(data)
        name = _text(data.get("name"), 512, msg="请填写课程名称。")
        cover = _num(data.get("cover", 3), 0, 3, msg="封面无效。")
        exam = data.get("exam", "") or ""
        _check(isinstance(exam, str), "请检查考试日期。")
        exam = exam.strip()
        if exam:
            _day(exam)
        goal = _num(data.get("goal", 80), msg="目标成绩无效。")
        _check(goal in (60, 80, 90), "目标成绩无效。")
        minutes = _num(data.get("minutes", 30), 1, 1440, msg="每天可用时间无效。")
        sample = data.get("sample")
        if sample is not None:
            sample = _num(sample, 0, SAMPLE_COUNT - 1, msg="示例课程无效。")
        updated = data.get("updated")
        updated = _num(updated) if updated is not None else now_ms()
        return {"name": name, "cover": cover, "exam": exam, "goal": goal, "minutes": minutes,
                "created_from_sample": sample, "updated": updated}

    def _clean_course_patch(self, data, row):
        _record(data)
        fields = {}
        if "name" in data:
            fields["name"] = _text(data["name"], 512, msg="请填写课程名称。")
        if "cover" in data:
            fields["cover"] = _num(data["cover"], 0, 3, msg="封面无效。")
        if "exam" in data:
            exam = data["exam"] if data["exam"] is not None else ""
            _check(isinstance(exam, str), "请检查考试日期。")
            exam = exam.strip()
            if exam:
                _day(exam)
            fields["exam"] = exam
        if "goal" in data:
            goal = _num(data["goal"], msg="目标成绩无效。")
            _check(goal in (60, 80, 90), "目标成绩无效。")
            fields["goal"] = goal
        if "minutes" in data:
            fields["minutes"] = _num(data["minutes"], 1, 1440, msg="每天可用时间无效。")
        return fields

    def list_course_ids(self):
        with self._read() as conn:
            return [r["id"] for r in conn.execute("SELECT id FROM courses ORDER BY position, rowid")]

    def course_exists(self, course_id):
        with self._read() as conn:
            return self._course_row(conn, course_id) is not None

    # -- workspace serialization --------------------------------------------
    def _point_dict(self, row, questions, flashcards, prerequisites, progress):
        point = {
            "id": row["id"],
            "section": row["section"],
            "title": row["title"],
            "body": row["body"],
            "explanation": row["explanation"],
            "examples": _decoded(row["examples_json"], []),
            "misconceptions": _decoded(row["misconceptions_json"], []),
            "importance": row["importance"],
            "priority": row["priority"],
            "reason": row["reason"],
            "origin": row["origin"],
            "sourceId": row["source_id"],
            "page": row["page"],
            "quote": row["quote"],
            "prerequisites": prerequisites,
            "questions": questions,
            "flashcards": flashcards,
        }
        # Compatibility fields derived from the first flashcard / objective question.
        card = flashcards[0] if flashcards else None
        question = next((q for q in questions if q["type"] in ("single", "fill", "judge")),
                        questions[0] if questions else None)
        q_answer = ""
        if question:
            q_answer = question["answer"] if isinstance(question["answer"], str) else "、".join(question["answer"])
        point["question"] = card["front"] if card else (question["stem"] if question else row["title"])
        point["answer"] = card["back"] if card else (q_answer or row["body"])
        if question:
            point["blank"] = question["stem"]
            point["key"] = q_answer
            point["choices"] = question["options"] if question["type"] in ("single", "judge") else []
        else:
            point["blank"] = row["title"] + "：____"
            point["key"] = row["title"]
            point["choices"] = []
        if progress is not None:
            track = {
                "tries": progress["tries"], "correct": progress["correct"], "miss": progress["miss"],
                "streak": progress["streak"],
                "ok": bool(progress["ok"]) if progress["ok"] is not None else False,
                "day": progress["day"], "next": progress["next"],
            }
            if progress["last"] is not None:
                track["last"] = progress["last"]
            if progress["mode"] is not None:
                track["mode"] = progress["mode"]
            point["track"] = track
        return point

    def _course_dict(self, conn, row, include_history=True):
        cid = row["id"]
        course = {
            "id": cid, "name": row["name"], "cover": row["cover"], "exam": row["exam"],
            "goal": row["goal"], "minutes": row["minutes"], "updated": row["updated"],
        }
        if row["created_from_sample"] is not None:
            course["sample"] = row["created_from_sample"]
        sources = []
        for s in conn.execute("SELECT * FROM sources WHERE course_id=? ORDER BY position, rowid", (cid,)):
            sources.append({"id": s["id"], "name": s["name"], "type": s["type"],
                            "pages": _decoded(s["pages_json"], [])})
        questions_by_point, flashcards_by_point = {}, {}
        for q in conn.execute("SELECT * FROM questions WHERE course_id=? ORDER BY position, rowid", (cid,)):
            answer = _decoded(q["answer"], []) if q["type"] == "multi" else q["answer"]
            questions_by_point.setdefault(q["point_id"], []).append({
                "id": q["id"], "type": q["type"], "stem": q["stem"],
                "options": _decoded(q["options_json"], []), "answer": answer,
                "keyPoints": _decoded(q["key_points_json"], []), "explanation": q["explanation"],
                "difficulty": q["difficulty"], "origin": q["origin"],
                "sourceId": q["source_id"], "page": q["page"], "quote": q["quote"],
            })
        for f in conn.execute(
                "SELECT f.* FROM flashcards f JOIN points p ON p.id=f.point_id "
                "WHERE p.course_id=? ORDER BY f.position, f.rowid", (cid,)):
            flashcards_by_point.setdefault(f["point_id"], []).append({
                "id": f["id"], "front": f["front"], "back": f["back"], "origin": f["origin"],
                "sourceId": f["source_id"], "page": f["page"], "quote": f["quote"],
            })
        relations = {}
        for r in conn.execute(
                "SELECT r.point_id, r.prerequisite_id FROM point_relations r "
                "JOIN points p ON p.id=r.point_id WHERE p.course_id=?", (cid,)):
            relations.setdefault(r["point_id"], []).append(r["prerequisite_id"])
        progress = {r["point_id"]: r for r in conn.execute(
            "SELECT pp.* FROM point_progress pp JOIN points p ON p.id=pp.point_id WHERE p.course_id=?", (cid,))}
        points = []
        for row_p in conn.execute("SELECT * FROM points WHERE course_id=? ORDER BY position, rowid", (cid,)):
            points.append(self._point_dict(
                row_p, questions_by_point.get(row_p["id"], []), flashcards_by_point.get(row_p["id"], []),
                relations.get(row_p["id"], []), progress.get(row_p["id"])))
        course["sources"] = sources
        course["points"] = points
        if include_history:
            course["history"] = [
                {"point": a["point_id"], "day": a["day"], "ok": bool(a["ok"])}
                for a in conn.execute(
                    "SELECT a.point_id, a.day, a.ok FROM attempts a JOIN points p ON p.id=a.point_id "
                    "WHERE p.course_id=? ORDER BY a.id", (cid,))]
        return course

    def workspace(self):
        with self._read() as conn:
            courses = [self._course_dict(conn, c) for c in
                       conn.execute("SELECT * FROM courses ORDER BY position, rowid")]
        return {"version": 2, "name": self.get_name(), "initialized": self.is_initialized(), "courses": courses}

    def course_workspace(self, course_id):
        with self._read() as conn:
            row = self._course_row(conn, course_id)
            _check(row is not None, "课程不存在。")
            return self._course_dict(conn, row)

    # -- course CRUD ---------------------------------------------------------
    def create_course(self, data):
        _record(data)
        fields = self._clean_new_course(data)
        cid = data.get("id")
        cid = _id(cid) if cid is not None else new_id("c")
        seeded = "sources" in data or "points" in data
        course = None
        if seeded:
            raw = {"id": cid, "name": fields["name"], "cover": fields["cover"], "exam": fields["exam"],
                   "goal": fields["goal"], "minutes": fields["minutes"], "updated": fields["updated"],
                   "sources": data.get("sources", []), "points": data.get("points", []),
                   "history": data.get("history", [])}
            if fields["created_from_sample"] is not None:
                raw["sample"] = fields["created_from_sample"]
            course = _validate_v1_course(raw, set())
        with self._lock, self._tx() as conn:
            _check(self._course_row(conn, cid) is None, "课程编号已存在。")
            pos = conn.execute("SELECT COALESCE(MIN(position),0)-1 FROM courses").fetchone()[0]
            if course is not None:
                self._insert_v1_course(conn, course, pos, set())
            else:
                conn.execute(
                    "INSERT INTO courses(id,name,cover,exam,goal,minutes,updated,created_from_sample,position) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    (cid, fields["name"], fields["cover"], fields["exam"], fields["goal"], fields["minutes"],
                     fields["updated"], fields["created_from_sample"], pos))
            conn.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('initialized','1')")
        return self.course_workspace(cid)

    def update_course(self, course_id, data):
        with self._lock, self._tx() as conn:
            row = self._course_row(conn, course_id)
            _check(row is not None, "课程不存在。")
            fields = self._clean_course_patch(data, row)
            if fields:
                fields["updated"] = now_ms()
                assignments = ", ".join(f"{k}=?" for k in fields)
                conn.execute(f"UPDATE courses SET {assignments} WHERE id=?", (*fields.values(), course_id))
        return self.course_workspace(course_id)

    def delete_course(self, course_id):
        with self._lock, self._tx() as conn:
            row = self._course_row(conn, course_id)
            if row is None:
                return False
            self._delete_course_citations(conn, course_id)
            conn.execute("DELETE FROM courses WHERE id=?", (course_id,))
        return True

    def _delete_course_citations(self, conn, course_id):
        point_ids = [r[0] for r in conn.execute("SELECT id FROM points WHERE course_id=?", (course_id,))]
        question_ids = [r[0] for r in conn.execute("SELECT id FROM questions WHERE course_id=?", (course_id,))]
        flashcard_ids = [r[0] for r in conn.execute(
            "SELECT f.id FROM flashcards f JOIN points p ON p.id=f.point_id WHERE p.course_id=?", (course_id,))]
        for etype, ids in (("point", point_ids), ("question", question_ids), ("flashcard", flashcard_ids)):
            for i in range(0, len(ids), 500):
                chunk = ids[i:i + 500]
                marks = ",".join("?" * len(chunk))
                conn.execute(f"DELETE FROM citations WHERE entity_type=? AND entity_id IN ({marks})",
                             (etype, *chunk))

    # -- sources & local points ----------------------------------------------
    def add_source(self, course_id, payload):
        _record(payload)
        source = payload.get("source")
        _record(source)
        sid = _id(source.get("id"))
        name = _text(source.get("name"), 1024, msg="请填写资料名称。")
        stype = _named(source.get("type"), SOURCE_TYPES)
        pages = [{"label": _text(_record(pg).get("label"), 512), "text": _text(pg.get("text"), 2_000_000, optional=True)}
                 for pg in _array(source.get("pages"), 10000, 1, msg="资料内容为空。")]
        clean_source = {"id": sid, "name": name, "type": stype, "pages": pages}
        cards = _study_content_from_cards(payload.get("cards"), sid, len(pages))
        for c in cards:
            _check(c["quote"] in pages[c["page"]]["text"], "考点摘录不是原文的一部分。")
        added = []
        with self._lock, self._tx() as conn:
            _check(self._course_row(conn, course_id) is not None, "课程不存在。")
            _check(conn.execute("SELECT 1 FROM sources WHERE course_id=? AND id=?", (course_id, sid)).fetchone() is None,
                   "资料编号已存在。")
            existing_bodies = {r[0] for r in conn.execute("SELECT body FROM points WHERE course_id=?", (course_id,))}
            spos = conn.execute("SELECT COUNT(*) FROM sources WHERE course_id=?", (course_id,)).fetchone()[0]
            conn.execute("INSERT INTO sources(course_id,id,name,type,pages_json,position) VALUES(?,?,?,?,?,?)",
                         (course_id, sid, name, stype, json.dumps(pages, ensure_ascii=False), spos))
            ppos = conn.execute("SELECT COALESCE(MAX(position)+1,0) FROM points WHERE course_id=?",
                                (course_id,)).fetchone()[0]
            for c in cards:
                if c["body"] in existing_bodies:
                    continue
                existing_bodies.add(c["body"])
                pid = new_id("p")
                self._insert_local_point(conn, course_id, pid, c, ppos)
                ppos += 1
                added.append(pid)
            conn.execute("UPDATE courses SET updated=? WHERE id=?", (now_ms(), course_id))
        return {"source": clean_source, "added": len(added), "pointIds": added}

    def _insert_local_point(self, conn, course_id, pid, card, position):
        fid, qid = new_id("f"), new_id("q")
        conn.execute(
            "INSERT INTO points(id,course_id,section,title,body,explanation,examples_json,misconceptions_json,"
            "importance,priority,reason,origin,source_id,page,quote,position) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (pid, course_id, card["section"], card["title"], card["body"], "", "[]", "[]",
             card["priority"], card["priority"], card["reason"], "local", card["sourceId"], card["page"],
             card["quote"], position))
        conn.execute(
            "INSERT INTO flashcards(id,point_id,front,back,origin,source_id,page,quote,position) "
            "VALUES(?,?,?,?,?,?,?,?,?)",
            (fid, pid, card["question"], card["answer"], "local", card["sourceId"], card["page"],
             card["quote"], 0))
        qtype = "single" if card["choices"] else "fill"
        conn.execute(
            "INSERT INTO questions(id,course_id,point_id,type,stem,options_json,answer,key_points_json,"
            "explanation,difficulty,origin,source_id,page,quote,position) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (qid, course_id, pid, qtype, card["blank"], json.dumps(card["choices"], ensure_ascii=False),
             card["key"], "[]", "", 2, "local", card["sourceId"], card["page"], card["quote"], 0))
        for etype, eid in (("point", pid), ("flashcard", fid), ("question", qid)):
            self._cite(conn, etype, eid, card["sourceId"], card["page"], card["quote"])
        return fid, qid

    def _cite(self, conn, entity_type, entity_id, source_id, page, quote):
        conn.execute("INSERT INTO citations(entity_type,entity_id,source_id,page,quote) VALUES(?,?,?,?,?)",
                     (entity_type, entity_id, source_id, page, quote))

    def update_point(self, point_id, data):
        _record(data)
        allowed = ("title", "body", "question", "answer", "blank", "key", "choices")
        _check(any(k in data for k in allowed), "没有可保存的修改。")
        with self._lock, self._tx() as conn:
            row = conn.execute("SELECT * FROM points WHERE id=?", (point_id,)).fetchone()
            _check(row is not None, "考点不存在。")
            title = _text(data["title"], 3000) if "title" in data else row["title"]
            body = _text(data["body"], 3000) if "body" in data else row["body"]
            flashcard = conn.execute(
                "SELECT * FROM flashcards WHERE point_id=? ORDER BY position, rowid LIMIT 1", (point_id,)).fetchone()
            question = conn.execute(
                "SELECT * FROM questions WHERE point_id=? ORDER BY position, rowid LIMIT 1", (point_id,)).fetchone()
            front = _text(data["question"], 3000) if "question" in data else (flashcard["front"] if flashcard else "")
            back = _text(data["answer"], 3000) if "answer" in data else (flashcard["back"] if flashcard else "")
            stem = _text(data["blank"], 3000) if "blank" in data else (question["stem"] if question else "")
            key = _text(data["key"], 3000) if "key" in data else (question["answer"] if question else "")
            if "choices" in data:
                choices = [_text(x, 3000) for x in _array(data["choices"], 32)]
            else:
                choices = _decoded(question["options_json"], []) if question else []
            if choices and (len(choices) < 2 or len(choices) > 8 or len(set(choices)) != len(choices)
                            or key not in choices):
                raise ValidationError("请填写 2 到 8 个不同选项，其中一项与正确答案一致。")
            conn.execute("UPDATE points SET title=?, body=? WHERE id=?", (title, body, point_id))
            if flashcard:
                conn.execute("UPDATE flashcards SET front=?, back=? WHERE id=?", (front, back, flashcard["id"]))
            elif front and back:
                conn.execute(
                    "INSERT INTO flashcards(id,point_id,front,back,origin,source_id,page,quote,position) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    (new_id("f"), point_id, front, back, row["origin"], row["source_id"], row["page"],
                     row["quote"], conn.execute("SELECT COALESCE(MAX(position)+1,0) FROM flashcards WHERE point_id=?",
                                                (point_id,)).fetchone()[0]))
            qtype = "single" if choices else "fill"
            if question:
                conn.execute(
                    "UPDATE questions SET type=?, stem=?, options_json=?, answer=? WHERE id=?",
                    (qtype, stem, json.dumps(choices, ensure_ascii=False), key, question["id"]))
            elif stem and key:
                conn.execute(
                    "INSERT INTO questions(id,course_id,point_id,type,stem,options_json,answer,key_points_json,"
                    "explanation,difficulty,origin,source_id,page,quote,position) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (new_id("q"), row["course_id"], point_id, qtype, stem,
                     json.dumps(choices, ensure_ascii=False), key, "[]", "", 2, row["origin"],
                     row["source_id"], row["page"], row["quote"],
                     conn.execute("SELECT COALESCE(MAX(position)+1,0) FROM questions WHERE point_id=?",
                                  (point_id,)).fetchone()[0]))
            conn.execute("UPDATE courses SET updated=? WHERE id=?", (now_ms(), row["course_id"]))
            for q in conn.execute("SELECT id FROM questions WHERE point_id=?", (point_id,)):
                conn.execute("DELETE FROM citations WHERE entity_type='question' AND entity_id=?", (q["id"],))
            qrow = conn.execute(
                "SELECT id FROM questions WHERE point_id=? ORDER BY position, rowid LIMIT 1", (point_id,)).fetchone()
            if qrow:
                self._cite(conn, "question", qrow["id"], row["source_id"], row["page"], row["quote"])
            course_id = row["course_id"]
        return self._find_point(course_id, point_id)

    def _find_point(self, course_id, point_id):
        course = self.course_workspace(course_id)
        return next((p for p in course["points"] if p["id"] == point_id), None)

    # -- practice records ------------------------------------------------------
    def record_review(self, course_id, data):
        _record(data)
        point_id = data.get("pointId")
        _check(isinstance(point_id, str) and point_id, "缺少考点编号。")
        question_id = data.get("questionId")
        if question_id in (None, ""):
            question_id = None
        else:
            _check(isinstance(question_id, str) and len(question_id) <= 96, "题目编号无效。")
        ok = _flag(data.get("ok"))
        answer = _text(data.get("answer", ""), 4096, optional=True)
        mode = data.get("mode") or ""
        if mode:
            mode = _named(mode, PRACTICE_MODES)
        day = data.get("day")
        day = _day(day) if day else datetime.date.today().isoformat()
        with self._lock, self._tx() as conn:
            prow = conn.execute("SELECT id, course_id FROM points WHERE id=?", (point_id,)).fetchone()
            _check(prow is not None and prow["course_id"] == course_id, "考点不存在。")
            if question_id:
                _check(conn.execute("SELECT 1 FROM questions WHERE id=? AND point_id=?",
                                    (question_id, point_id)).fetchone() is not None, "题目不存在。")
            trow = conn.execute("SELECT * FROM point_progress WHERE point_id=?", (point_id,)).fetchone()
            tries = (trow["tries"] if trow else 0) + 1
            correct = (trow["correct"] if trow else 0) + (1 if ok else 0)
            miss = (trow["miss"] if trow else 0) + (0 if ok else 1)
            streak = ((trow["streak"] if trow else 0) + 1) if ok else 0
            next_day = _add_days(day, [1, 3, 7, 14][min(3, streak - 1)]) if ok else day
            last = trow["last"] if trow else None
            last_mode = trow["mode"] if trow else None
            if not ok:
                last = answer[:180]
                last_mode = mode or None
            conn.execute(
                "INSERT OR REPLACE INTO point_progress(point_id,tries,correct,miss,streak,ok,day,next,last,mode) "
                "VALUES(?,?,?,?,?,?,?,?,?,?)",
                (point_id, tries, correct, miss, streak, int(ok), day, next_day, last, last_mode))
            conn.execute(
                "INSERT INTO attempts(point_id,question_id,ok,answer,mode,day,created) VALUES(?,?,?,?,?,?,?)",
                (point_id, question_id, int(ok), answer, mode, day, now_ms()))
            conn.execute("UPDATE courses SET updated=? WHERE id=?", (now_ms(), course_id))
        track = {"tries": tries, "correct": correct, "miss": miss, "streak": streak, "ok": ok,
                 "day": day, "next": next_day}
        if last is not None:
            track["last"] = last
        if last_mode is not None:
            track["mode"] = last_mode
        return {"track": track}

    # -- v1 / v2 import & migration --------------------------------------------
    def _clear_all(self, conn):
        conn.execute("DELETE FROM citations")
        conn.execute("DELETE FROM courses")
        conn.execute("DELETE FROM meta")

    def _save_progress(self, conn, point_id, track):
        conn.execute(
            "INSERT OR REPLACE INTO point_progress(point_id,tries,correct,miss,streak,ok,day,next,last,mode) "
            "VALUES(?,?,?,?,?,?,?,?,?,?)",
            (point_id, track["tries"], track["correct"], track["miss"], track["streak"],
             int(track["ok"]) if track.get("ok") is not None else None,
             track.get("day", ""), track.get("next", ""), track.get("last"), track.get("mode")))

    def _insert_v1_course(self, conn, course, position, used_point_ids):
        cid = course["id"]
        conn.execute(
            "INSERT INTO courses(id,name,cover,exam,goal,minutes,updated,created_from_sample,position) "
            "VALUES(?,?,?,?,?,?,?,?,?)",
            (cid, course["name"], course["cover"], course["exam"], course["goal"], course["minutes"],
             course["updated"], course.get("sample"), position))
        for i, s in enumerate(course["sources"]):
            conn.execute("INSERT INTO sources(course_id,id,name,type,pages_json,position) VALUES(?,?,?,?,?,?)",
                         (cid, s["id"], s["name"], s["type"], json.dumps(s["pages"], ensure_ascii=False), i))
        mapping = {}
        for i, p in enumerate(course["points"]):
            pid = p["id"] if p["id"] not in used_point_ids else new_id("p")
            used_point_ids.add(pid)
            mapping[p["id"]] = pid
            self._insert_local_point(conn, cid, pid, p, i)
            if p.get("track"):
                self._save_progress(conn, pid, p["track"])
        for h in course["history"]:
            conn.execute(
                "INSERT INTO attempts(point_id,question_id,ok,answer,mode,day,created) VALUES(?,NULL,?,?,?,?,?)",
                (mapping.get(h["point"], h["point"]), int(h["ok"]), "", "", h["day"], 0))

    def _replace_with_v1(self, data):
        validated = validate_workspace_v1(data)
        with self._lock, self._tx() as conn:
            self._clear_all(conn)
            conn.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('name',?)", (validated["name"],))
            conn.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('initialized','1')")
            used = set()
            for i, course in enumerate(validated["courses"]):
                self._insert_v1_course(conn, course, i, used)
        return self.workspace()

    def _replace_with_v2(self, data):
        validated = validate_workspace_v2(data)
        with self._lock, self._tx() as conn:
            self._clear_all(conn)
            conn.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('name',?)", (validated["name"],))
            conn.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('initialized','1')")
            for position, course in enumerate(validated["courses"]):
                cid = course["id"]
                conn.execute(
                    "INSERT INTO courses(id,name,cover,exam,goal,minutes,updated,created_from_sample,position) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    (cid, course["name"], course["cover"], course["exam"], course["goal"], course["minutes"],
                     course["updated"], course.get("sample"), position))
                for i, s in enumerate(course["sources"]):
                    conn.execute(
                        "INSERT INTO sources(course_id,id,name,type,pages_json,position) VALUES(?,?,?,?,?,?)",
                        (cid, s["id"], s["name"], s["type"], json.dumps(s["pages"], ensure_ascii=False), i))
                for i, p in enumerate(course["points"]):
                    conn.execute(
                        "INSERT INTO points(id,course_id,section,title,body,explanation,examples_json,"
                        "misconceptions_json,importance,priority,reason,origin,source_id,page,quote,position) "
                        "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (p["id"], cid, p["section"], p["title"], p["body"], p["explanation"],
                         json.dumps(p["examples"], ensure_ascii=False),
                         json.dumps(p["misconceptions"], ensure_ascii=False), p["importance"], p["priority"],
                         p["reason"], p["origin"], p["sourceId"], p["page"], p["quote"], i))
                    for j, q in enumerate(p["questions"]):
                        answer = json.dumps(q["answer"], ensure_ascii=False) if isinstance(q["answer"], list) else q["answer"]
                        conn.execute(
                            "INSERT INTO questions(id,course_id,point_id,type,stem,options_json,answer,"
                            "key_points_json,explanation,difficulty,origin,source_id,page,quote,position) "
                            "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                            (q["id"], cid, p["id"], q["type"], q["stem"],
                             json.dumps(q["options"], ensure_ascii=False), answer,
                             json.dumps(q["keyPoints"], ensure_ascii=False), q["explanation"], q["difficulty"],
                             q["origin"], q["sourceId"], q["page"], q["quote"], j))
                        if q["sourceId"] and q["quote"]:
                            self._cite(conn, "question", q["id"], q["sourceId"], q["page"], q["quote"])
                    for j, f in enumerate(p["flashcards"]):
                        conn.execute(
                            "INSERT INTO flashcards(id,point_id,front,back,origin,source_id,page,quote,position) "
                            "VALUES(?,?,?,?,?,?,?,?,?)",
                            (f["id"], p["id"], f["front"], f["back"], f["origin"], f["sourceId"], f["page"],
                             f["quote"], j))
                        if f["sourceId"] and f["quote"]:
                            self._cite(conn, "flashcard", f["id"], f["sourceId"], f["page"], f["quote"])
                    if p["sourceId"] and p["quote"]:
                        self._cite(conn, "point", p["id"], p["sourceId"], p["page"], p["quote"])
                    if p.get("track"):
                        self._save_progress(conn, p["id"], p["track"])
                for p in course["points"]:
                    for pre in p["prerequisites"]:
                        conn.execute(
                            "INSERT OR IGNORE INTO point_relations(point_id,prerequisite_id) VALUES(?,?)",
                            (p["id"], pre))
                for h in course["history"]:
                    conn.execute(
                        "INSERT INTO attempts(point_id,question_id,ok,answer,mode,day,created) VALUES(?,NULL,?,?,?,?,?)",
                        (h["point"], int(h["ok"]), "", "", h["day"], 0))
        return self.workspace()

    def migrate_v1(self, data):
        _check(not self.has_courses(), "服务端已有课程，无需再迁移。")
        return self._replace_with_v1(data)

    def export_v2(self):
        return {"version": 2, "name": self.get_name(), "courses": self.workspace()["courses"]}

    def export_backup(self):
        return {"kind": "zhiyu-backup", "version": 2, "data": self.export_v2()}

    def _import_course_package(self, data):
        _record(data)
        name = _text(data.get("name"), 36, msg="请填写不超过 36 个字的课程名。")
        cover = _num(data.get("cover", 3), 0, 3)
        points = [_study_content(item) for item in _array(data.get("points"), 10000, 1)]
        cid = new_id("c")
        source_id = "s" + uuid.uuid4().hex
        source = {"id": source_id, "type": "notes", "name": "共享课程摘录",
                  "pages": [{"label": "摘录 " + str(i + 1), "text": p["quote"]} for i, p in enumerate(points)]}
        course = {
            "id": cid, "name": name, "cover": cover, "exam": "", "goal": 80, "minutes": 30,
            "updated": now_ms(), "sources": [source],
            "points": [{**p, "id": new_id("p"), "sourceId": source_id, "page": i} for i, p in enumerate(points)],
            "history": [],
        }
        with self._lock, self._tx() as conn:
            pos = conn.execute("SELECT COALESCE(MIN(position),0)-1 FROM courses").fetchone()[0]
            self._insert_v1_course(conn, course, pos, set())
            conn.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('initialized','1')")
        return self.workspace()

    def import_backup(self, payload):
        _record(payload)
        kind = payload.get("kind")
        version = payload.get("version")
        _check(kind in ("zhiyu-backup", "zhiyu-course") and version in (1, 2),
               "请使用知屿导出的个人备份或课程包。")
        if kind == "zhiyu-course":
            _check(version == 1, "请使用知屿导出的个人备份或课程包。")
            return self._import_course_package(payload.get("data"))
        if version == 1:
            return self._replace_with_v1(payload.get("data"))
        return self._replace_with_v2(payload.get("data"))

    # -- generation job / step / cache helpers ----------------------------------
    def create_job(self, course_id, model, mode="ai"):
        job_id = new_id("j")
        now = now_ms()
        with self._lock, self._tx() as conn:
            conn.execute(
                "INSERT INTO generation_jobs(id,course_id,mode,status,model,error,created,updated) "
                "VALUES(?,?,?,?,?,?,?,?)", (job_id, course_id, mode, "pending", model, "", now, now))
        return self.get_job(job_id)

    def get_job(self, job_id):
        with self._read() as conn:
            row = conn.execute("SELECT * FROM generation_jobs WHERE id=?", (job_id,)).fetchone()
        return dict(row) if row else None

    def latest_job(self, course_id):
        with self._read() as conn:
            row = conn.execute("SELECT * FROM generation_jobs WHERE course_id=? ORDER BY created DESC, rowid DESC LIMIT 1",
                               (course_id,)).fetchone()
        return dict(row) if row else None

    def active_job(self, course_id):
        with self._read() as conn:
            row = conn.execute(
                "SELECT * FROM generation_jobs WHERE course_id=? AND status IN ('pending','running') "
                "ORDER BY created DESC, rowid DESC LIMIT 1", (course_id,)).fetchone()
        return dict(row) if row else None

    def update_job(self, job_id, **fields):
        allowed = {k: v for k, v in fields.items() if k in ("status", "error", "model")}
        allowed["updated"] = now_ms()
        with self._lock, self._tx() as conn:
            assignments = ", ".join(f"{k}=?" for k in allowed)
            conn.execute(f"UPDATE generation_jobs SET {assignments} WHERE id=?", (*allowed.values(), job_id))

    def add_step(self, job_id, step_key, kind, position=None, cache_key=""):
        with self._lock, self._tx() as conn:
            row = conn.execute("SELECT * FROM generation_steps WHERE job_id=? AND step_key=?",
                               (job_id, step_key)).fetchone()
            if row:
                return dict(row)
            if position is None:
                position = conn.execute("SELECT COALESCE(MAX(position)+1,0) FROM generation_steps WHERE job_id=?",
                                        (job_id,)).fetchone()[0]
            step_id = new_id("t")
            conn.execute(
                "INSERT INTO generation_steps(id,job_id,step_key,kind,status,attempts,error,cache_key,result_json,position) "
                "VALUES(?,?,?,?,?,?,?,?,?,?)",
                (step_id, job_id, step_key, kind, "pending", 0, "", cache_key, "{}", position))
        return self.get_step(job_id, step_key)

    def get_step(self, job_id, step_key):
        with self._read() as conn:
            row = conn.execute("SELECT * FROM generation_steps WHERE job_id=? AND step_key=?",
                               (job_id, step_key)).fetchone()
        return dict(row) if row else None

    def list_steps(self, job_id):
        with self._read() as conn:
            rows = conn.execute("SELECT * FROM generation_steps WHERE job_id=? ORDER BY position, rowid",
                                (job_id,)).fetchall()
        return [dict(r) for r in rows]

    def update_step(self, step_id, **fields):
        allowed = {k: v for k, v in fields.items()
                   if k in ("status", "attempts", "error", "cache_key", "result_json")}
        if "result_json" in allowed and not isinstance(allowed["result_json"], str):
            allowed["result_json"] = json.dumps(allowed["result_json"], ensure_ascii=False)
        if not allowed:
            return
        with self._lock, self._tx() as conn:
            assignments = ", ".join(f"{k}=?" for k in allowed)
            conn.execute(f"UPDATE generation_steps SET {assignments} WHERE id=?", (*allowed.values(), step_id))

    def next_pending_step(self, job_id):
        with self._read() as conn:
            row = conn.execute(
                "SELECT * FROM generation_steps WHERE job_id=? AND status='pending' ORDER BY position, rowid LIMIT 1",
                (job_id,)).fetchone()
        return dict(row) if row else None

    def reset_interrupted(self):
        """Return steps left running by a previous process to pending and list resumable jobs."""
        with self._lock, self._tx() as conn:
            conn.execute("UPDATE generation_steps SET status='pending' WHERE status='running'")
            conn.execute("UPDATE generation_jobs SET status='pending', updated=? WHERE status='running'", (now_ms(),))
            rows = conn.execute(
                "SELECT id FROM generation_jobs WHERE status='pending' ORDER BY created, rowid").fetchall()
        return [r["id"] for r in rows]

    def cache_get(self, cache_key):
        with self._read() as conn:
            row = conn.execute("SELECT result_json FROM cache_entries WHERE cache_key=?", (cache_key,)).fetchone()
        return _decoded(row["result_json"], {}) if row else None

    def cache_put(self, cache_key, model, prompt_version, content_hash, result):
        with self._lock, self._tx() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO cache_entries(cache_key,model,prompt_version,content_hash,result_json,created) "
                "VALUES(?,?,?,?,?,?)",
                (cache_key, model, prompt_version, content_hash, json.dumps(result, ensure_ascii=False), now_ms()))

    # -- AI content replacement & versions ---------------------------------------
    def _ai_payload(self, conn, course_id):
        payload = []
        rows = conn.execute(
            "SELECT * FROM points WHERE course_id=? AND origin='ai' ORDER BY position, rowid", (course_id,)).fetchall()
        for row in rows:
            prerequisites = [r["prerequisite_id"] for r in conn.execute(
                "SELECT prerequisite_id FROM point_relations WHERE point_id=?", (row["id"],))]
            questions = []
            for q in conn.execute("SELECT * FROM questions WHERE point_id=? ORDER BY position, rowid", (row["id"],)):
                questions.append({
                    "type": q["type"], "stem": q["stem"], "options": _decoded(q["options_json"], []),
                    "answer": _decoded(q["answer"], []) if q["type"] == "multi" else q["answer"],
                    "keyPoints": _decoded(q["key_points_json"], []), "explanation": q["explanation"],
                    "difficulty": q["difficulty"], "sourceId": q["source_id"], "page": q["page"],
                    "quote": q["quote"],
                })
            flashcards = [{
                "front": f["front"], "back": f["back"], "sourceId": f["source_id"],
                "page": f["page"], "quote": f["quote"],
            } for f in conn.execute("SELECT * FROM flashcards WHERE point_id=? ORDER BY position, rowid", (row["id"],))]
            payload.append({
                "key": row["id"], "section": row["section"], "title": row["title"], "body": row["body"],
                "explanation": row["explanation"], "examples": _decoded(row["examples_json"], []),
                "misconceptions": _decoded(row["misconceptions_json"], []), "importance": row["importance"],
                "priority": row["priority"], "reason": row["reason"], "sourceId": row["source_id"],
                "page": row["page"], "quote": row["quote"], "prerequisites": prerequisites,
                "questions": questions, "flashcards": flashcards,
            })
        return payload

    def _delete_ai_points(self, conn, course_id):
        for row in conn.execute("SELECT id FROM points WHERE course_id=? AND origin='ai'", (course_id,)).fetchall():
            pid = row["id"]
            conn.execute("DELETE FROM citations WHERE entity_type='point' AND entity_id=?", (pid,))
            for q in conn.execute("SELECT id FROM questions WHERE point_id=?", (pid,)).fetchall():
                conn.execute("DELETE FROM citations WHERE entity_type='question' AND entity_id=?", (q["id"],))
            for f in conn.execute("SELECT id FROM flashcards WHERE point_id=?", (pid,)).fetchall():
                conn.execute("DELETE FROM citations WHERE entity_type='flashcard' AND entity_id=?", (f["id"],))
            conn.execute("DELETE FROM points WHERE id=?", (pid,))

    def _write_ai_points(self, conn, course_id, payload, model=""):
        base = conn.execute("SELECT COALESCE(MAX(position)+1,0) FROM points WHERE course_id=?",
                            (course_id,)).fetchone()[0]
        id_map = {}
        for i, p in enumerate(payload):
            pid = new_id("p")
            id_map[p["key"]] = pid
            conn.execute(
                "INSERT INTO points(id,course_id,section,title,body,explanation,examples_json,misconceptions_json,"
                "importance,priority,reason,origin,source_id,page,quote,position) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (pid, course_id, p.get("section", ""), p["title"], p.get("body", ""), p.get("explanation", ""),
                 json.dumps(p.get("examples", []), ensure_ascii=False),
                 json.dumps(p.get("misconceptions", []), ensure_ascii=False),
                 p.get("importance", 3), p.get("priority", 2), p.get("reason", ""), "ai",
                 p.get("sourceId", ""), p.get("page", 0), p.get("quote", ""), base + i))
            citations = p.get("citations")
            if not citations and p.get("sourceId") and p.get("quote"):
                citations = [{"sourceId": p["sourceId"], "page": p.get("page", 0), "quote": p["quote"]}]
            for citation in citations or []:
                if citation.get("sourceId") and citation.get("quote"):
                    self._cite(conn, "point", pid, citation["sourceId"], citation.get("page", 0), citation["quote"])
            for j, q in enumerate(p.get("questions", [])):
                qid = new_id("q")
                answer = q["answer"]
                answer_text = json.dumps(answer, ensure_ascii=False) if isinstance(answer, list) else answer
                conn.execute(
                    "INSERT INTO questions(id,course_id,point_id,type,stem,options_json,answer,key_points_json,"
                    "explanation,difficulty,origin,source_id,page,quote,position) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (qid, course_id, pid, q["type"], q["stem"],
                     json.dumps(q.get("options", []), ensure_ascii=False), answer_text,
                     json.dumps(q.get("keyPoints", []), ensure_ascii=False), q.get("explanation", ""),
                     q.get("difficulty", 2), "ai", q.get("sourceId", ""), q.get("page", 0), q.get("quote", ""), j))
                if q.get("sourceId") and q.get("quote"):
                    self._cite(conn, "question", qid, q["sourceId"], q["page"], q["quote"])
            for j, f in enumerate(p.get("flashcards", [])):
                fid = new_id("f")
                conn.execute(
                    "INSERT INTO flashcards(id,point_id,front,back,origin,source_id,page,quote,position) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    (fid, pid, f["front"], f["back"], "ai", f.get("sourceId", ""), f.get("page", 0),
                     f.get("quote", ""), j))
                if f.get("sourceId") and f.get("quote"):
                    self._cite(conn, "flashcard", fid, f["sourceId"], f["page"], f["quote"])
        for p in payload:
            pid = id_map[p["key"]]
            for pre in p.get("prerequisites", []):
                if pre in id_map and id_map[pre] != pid:
                    conn.execute("INSERT OR IGNORE INTO point_relations(point_id,prerequisite_id) VALUES(?,?)",
                                 (pid, id_map[pre]))
        conn.execute("UPDATE courses SET updated=? WHERE id=?", (now_ms(), course_id))

    def replace_ai_points(self, course_id, payload, model=""):
        with self._lock, self._tx() as conn:
            _check(self._course_row(conn, course_id) is not None, "课程不存在。")
            previous = self._ai_payload(conn, course_id)
            if previous:
                conn.execute(
                    "INSERT INTO generation_versions(course_id,model,created,data_json) VALUES(?,?,?,?)",
                    (course_id, model, now_ms(), json.dumps(previous, ensure_ascii=False)))
            self._delete_ai_points(conn, course_id)
            self._write_ai_points(conn, course_id, payload, model)

    def has_ai_version(self, course_id):
        with self._read() as conn:
            return conn.execute("SELECT 1 FROM generation_versions WHERE course_id=? LIMIT 1",
                                (course_id,)).fetchone() is not None

    def restore_ai_version(self, course_id):
        with self._lock, self._tx() as conn:
            _check(self._course_row(conn, course_id) is not None, "课程不存在。")
            row = conn.execute("SELECT * FROM generation_versions WHERE course_id=? ORDER BY id DESC LIMIT 1",
                               (course_id,)).fetchone()
            _check(row is not None, "没有可回退的旧版本。")
            payload = _decoded(row["data_json"], [])
            self._delete_ai_points(conn, course_id)
            self._write_ai_points(conn, course_id, payload, row["model"])
            conn.execute("DELETE FROM generation_versions WHERE id=?", (row["id"],))
        return self.course_workspace(course_id)
