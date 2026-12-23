"""Builds the cross-implementation fixture db for the Java parity suite (tasks 4.4/6.2).

    python scripts/dump_parity_db.py

Writes to java/src/test/resources/parity/:
  fixture.db               database produced ONLY by the python implementation:
                           a migrated v1 workspace, a fully generated 12-page
                           AI course (cache rows included) and one interrupted
                           job left in `running` with one finished step.
  expected_v2_export.json  store.export_backup() of that state (python output)
  expected_after_resume.json
                           points of the interrupted course after python resumed
                           it with the same deterministic fake provider, with
                           generated ids replaced by positional placeholders.

The Java test replays the same inputs; identity of cache keys, workspace bytes
and resumed points proves the ai-course-generation continuity requirement.
"""

import json
from pathlib import Path
import shutil
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import generator
import test_integration as it
from store import Store

OUT = ROOT / "java" / "src" / "test" / "resources" / "parity"
OUT.mkdir(parents=True, exist_ok=True)

QUOTE = "机会成本是被放弃的最佳替代方案的价值。"
SOURCE_TEXT = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。"

V1 = {
    "version": 1, "name": "同学", "courses": [{
        "id": "c1", "name": "经济学基础", "cover": 1, "exam": "2026-12-30", "goal": 80,
        "minutes": 30, "updated": 1700000000000,
        "sources": [{"id": "s1", "name": "笔记.md", "type": "notes",
                     "pages": [{"label": "第 1 行", "text": SOURCE_TEXT}]}],
        "points": [{
            "id": "p1", "title": "机会成本", "section": "第一章", "reason": "重点标注", "body": QUOTE,
            "question": "什么是机会成本？", "answer": QUOTE,
            "blank": "机会成本是____的最佳替代方案的价值。", "key": "被放弃", "choices": [],
            "quote": QUOTE, "sourceId": "s1", "page": 0, "priority": 3,
            "track": {"tries": 1, "correct": 1, "miss": 0, "streak": 1, "ok": True,
                      "day": "2026-12-20", "next": "2026-12-21"},
        }],
        "history": [{"point": "p1", "day": "2026-12-20", "ok": True}],
    }],
}


def card(source_id, quote, title, body):
    return {
        "title": title, "section": "章节", "reason": "正文摘录", "body": body,
        "question": "问题：" + title, "answer": body, "blank": "____：" + title, "key": title,
        "choices": [], "quote": quote, "sourceId": source_id, "page": 0, "priority": 2,
    }


def wait(store, job_id, timeout=20):
    deadline = time.time() + timeout
    while time.time() < deadline:
        job = store.get_job(job_id)
        if job and job["status"] in ("done", "failed", "cancelled"):
            return job
        time.sleep(0.05)
    raise AssertionError("python fixture job did not finish: %r" % (store.get_job(job_id),))


def placeholderize(points):
    index = {p["id"]: i for i, p in enumerate(points)}
    out = json.loads(json.dumps(points, ensure_ascii=False))
    for i, p in enumerate(out):
        p["id"] = "p#%d" % i
        p["prerequisites"] = ["p#%d" % index[x] for x in p["prerequisites"]]
        for j, q in enumerate(p["questions"]):
            q["id"] = "q#%d#%d" % (i, j)
        for j, f in enumerate(p["flashcards"]):
            f["id"] = "f#%d#%d" % (i, j)
    return out


def main() -> None:
    tmp = Path(tempfile.mkdtemp())
    db = tmp / "fixture.db"
    store = Store(db)
    calls = []
    provider = it.make_long_provider(calls)

    # 1) v1 workspace migrated by the python implementation
    store.migrate_v1(V1)

    # 2) a fully generated 12-page AI course (fills cache_entries with python-built keys)
    blocks = it.long_material(12).split("\n\n")
    pages = [{"label": "第 %d 页" % (i + 1), "text": b} for i, b in enumerate(blocks)]
    store.create_course({"name": "长资料课", "id": "c-long"})
    store.add_source("c-long", {
        "source": {"id": "s9", "name": "讲义.txt", "type": "notes", "pages": pages},
        "cards": [card("s9", it.quote_from(pages[0]["text"]), "首章要点", it.quote_from(pages[0]["text"]))],
    })
    gen = generator.Generator(store, provider=provider)
    state = gen.create_job("c-long")
    wait(store, state["id"])
    assert gen.job_state(state["id"])["status"] == "done", gen.job_state(state["id"])

    # 3) interrupted job: running, one summarize step finished, outline pending
    unique = ["供给曲线是价格与供给量关系的图形表示。", "需求曲线是价格与需求量关系的图形表示。"]
    pages2 = [{"label": "第 1 段", "text": unique[0]}, {"label": "第 2 段", "text": unique[1]}]
    store.create_course({"name": "中断课", "id": "c-int"})
    store.add_source("c-int", {
        "source": {"id": "si", "name": "中断.md", "type": "notes", "pages": pages2},
        "cards": [card("si", it.quote_from(unique[0]), "供给曲线", it.quote_from(unique[0]))],
    })
    job = store.create_job("c-int", "custom")
    chunks = generator.chunk_pages("si", pages2)
    for i, chunk in enumerate(chunks):
        store.add_step(job["id"], "summarize:" + chunk["chunk_id"], "summarize", position=i)
    store.add_step(job["id"], "outline", "outline", position=len(chunks))
    first = chunks[0]
    first_quote = it.quote_from(first["text"])
    stub = {"concepts": [{"name": first["text"].strip()[:12], "summary": "要点摘要", "quote": first_quote}],
            "key_sentences": [first_quote], "exam_hints": []}
    step = store.get_step(job["id"], "summarize:" + first["chunk_id"])
    store.update_step(step["id"], status="done", result_json=stub)
    store.update_job(job["id"], status="running")

    # exports
    shutil.copy(db, OUT / "fixture.db")
    export = store.export_backup()
    (OUT / "expected_v2_export.json").write_text(
        json.dumps(export, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    db2 = tmp / "resume.db"
    shutil.copy(OUT / "fixture.db", db2)
    store2 = Store(db2)
    provider2 = it.make_long_provider([])
    gen2 = generator.Generator(store2, provider=provider2)
    resumed = gen2.resume()
    assert resumed == [job["id"]], resumed
    wait(store2, job["id"])
    assert store2.get_job(job["id"])["status"] == "done", store2.get_job(job["id"])
    after = store2.course_workspace("c-int")
    (OUT / "expected_after_resume.json").write_text(
        json.dumps(placeholderize(after["points"]), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print("wrote", OUT)


if __name__ == "__main__":
    main()
