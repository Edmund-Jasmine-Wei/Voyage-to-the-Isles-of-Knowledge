"""Generate byte-parity fixtures for the Java port (tasks 3.2 / 4.4).

Runs the REAL generator.py/store.py to produce the golden values that the Java
implementation must reproduce exactly. Re-run after touching prompts/hashing.

    python scripts/dump_parity_fixtures.py

Writes to java/src/test/resources/parity/:
  constants.json      PROMPT_VERSION, the three system prompts, feedback prefixes
  hashes.json         content_hash + cache_key samples for fixed sources
  prompt_payloads.json  user-prompt JSON text produced by the python builders
"""

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import generator
import store as storage

OUT = ROOT / "java" / "src" / "test" / "resources" / "parity"
OUT.mkdir(parents=True, exist_ok=True)

PAGE_ONE = (
    "机会成本是做出选择时所放弃的最佳替代方案的价值。它强调被放弃的选项中价值最高的一个。\n"
    "沉没成本是已经发生且无法收回的成本，不应影响当前决策。"
)
PAGE_TWO = "边际成本是增加一单位产量所增加的总成本。"
QUOTE = "机会成本是做出选择时所放弃的最佳替代方案的价值。"
MODEL = "fake-study-model"

SOURCES = [
    {
        "id": "s1",
        "name": "笔记.md",
        "type": "notes",
        "pages": [{"label": "第 1 页", "text": PAGE_ONE}, {"label": "第 2 页", "text": PAGE_TWO}],
    },
    {
        "id": "s2",
        "name": "复习范围.pdf",
        "type": "focus",
        "pages": [{"label": "第 1 页", "text": "重点：需求价格弹性=需求量变化的百分比/价格变化的百分比。"}],
    },
]


def main() -> None:
    constants = {
        "PROMPT_VERSION": generator.PROMPT_VERSION,
        "SUMMARIZE_SYSTEM": generator.SUMMARIZE_SYSTEM,
        "OUTLINE_SYSTEM": generator.OUTLINE_SYSTEM,
        "DETAIL_SYSTEM": generator.DETAIL_SYSTEM,
        "CHUNK_SIZE": generator.CHUNK_SIZE,
        "CHUNK_OVERLAP": generator.CHUNK_OVERLAP,
        "MATERIAL_LIMIT": generator.MATERIAL_LIMIT,
    }
    (OUT / "constants.json").write_text(
        json.dumps(constants, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    content = generator.content_hash(SOURCES)
    chunk_ids = [c["chunk_id"] for c in generator.chunk_pages("s1", SOURCES[0]["pages"])]
    hashes = {
        "content_hash": content,
        "cache_keys": {
            "summarize:s1:0:0": generator.cache_key("summarize", content, MODEL, "s1:0:0"),
            "summarize:" + chunk_ids[-1]: generator.cache_key("summarize", content, MODEL, chunk_ids[-1]),
            "outline": generator.cache_key("outline", content, MODEL, "outline"),
            "detail_k1": generator.cache_key("detail", content, MODEL, "k1"),
        },
    }
    (OUT / "hashes.json").write_text(
        json.dumps(hashes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    chunks = generator.chunk_pages("s1", SOURCES[0]["pages"])
    point = {"title": "机会成本", "chapter": "第一章 成本", "summary": "说明", "importance": 4,
             "priority": 3, "reason": "资料标注重点"}
    material = generator.trim_material(chunks, point["title"], 1500)
    summaries = [{"chunk_id": c["chunk_id"], "source": SOURCES[0]["name"], "type": "notes",
                  "page": c["label"], "summary": {"concepts": [{"name": "机会成本", "summary": "说明",
                                                                "quote": QUOTE}],
                                                  "key_sentences": [QUOTE], "exam_hints": []}}
                 for c in chunks]
    payloads = {
        "summarize": generator.summarize_prompt(chunks[0], SOURCES[0]),
        "outline": generator.outline_prompt(summaries, SOURCES),
        "detail": generator.detail_prompt(point, material, {s["id"]: s for s in SOURCES}),
        "trim": json.dumps([m["text"] for m in material], ensure_ascii=False),
    }
    (OUT / "prompt_payloads.json").write_text(
        json.dumps(payloads, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print("wrote", OUT)
    print("content_hash:", content)


if __name__ == "__main__":
    main()
