"""End-to-end checks for tasks 6.1 and 6.2 (run with python -B -m unittest discover -s tests).

Starts the real HTTP service on a temporary loopback port and a temporary SQLite file.
The AI flow uses an injected fake provider; no network requests leave the machine.
"""

from http.client import HTTPConnection
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from urllib.parse import quote as urlquote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import generator
import server
import store as storage


def extract_with_engine(sources):
    """Run the unchanged browser extraction engine (public/engine.js) through Node."""
    script = (
        "const engine=require(process.argv[1]);"
        "let raw='';process.stdin.on('data',d=>raw+=d).on('end',()=>{"
        "process.stdout.write(JSON.stringify(engine.extract(JSON.parse(raw))));});"
    )
    result = subprocess.run(["node", "-e", script, str(ROOT / "public" / "engine.js")],
                            input=json.dumps(sources, ensure_ascii=False).encode("utf-8"),
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=20, check=True)
    return json.loads(result.stdout)


def long_material(pages=12):
    blocks = []
    for i in range(pages):
        marker = f"第{i + 1}页要点标记{i + 1}："
        blocks.append(marker + "成本理论说明资源具有多种用途，选择一种用途就要放弃其他用途。" * 55)
    return "\n\n".join(blocks)


def quote_from(text):
    return text.strip()[:24].strip()


def make_long_provider(calls):
    """A grounded fake model: every quote is copied verbatim from the prompt it received."""

    def provider(system, prompt):
        calls.append(system)
        data = json.loads(prompt.split("\n\n上一次输出")[0])
        if system == generator.SUMMARIZE_SYSTEM:
            text = data["text"]
            q = quote_from(text)
            marker = text.strip()[:12]
            return json.dumps({"concepts": [{"name": marker, "summary": "要点摘要", "quote": q}],
                               "key_sentences": [q], "exam_hints": []}, ensure_ascii=False)
        if system == generator.OUTLINE_SYSTEM:
            sums = data["summaries"]
            chosen = [sums[0], sums[len(sums) // 2], sums[-1]]
            points = []
            for i, s in enumerate(chosen):
                cid = s["chunk_id"]
                points.append({
                    "key": f"k{i}", "title": f"知识点{i + 1}：{s['summary']['concepts'][0]['name']}",
                    "chapter": "第 1 章 基本概念" if i < 2 else "第 2 章 应用",
                    "summary": f"第 {i + 1} 个知识点的说明", "importance": 5 - i, "priority": 3 if i == 0 else 2,
                    "reason": "资料标注重点" if i == 0 else "原文正文要点",
                    "prerequisites": [f"k{i - 1}"] if i else [],
                    "chunks": [cid], "quotes": [{"chunk_id": cid, "quote": s["summary"]["key_sentences"][0]}],
                })
            return json.dumps({"chapters": ["第 1 章 基本概念", "第 2 章 应用"], "points": points},
                              ensure_ascii=False)
        chunk = data["chunks"][0]
        cid, q, title = chunk["chunk_id"], quote_from(chunk["text"]), data["point"]["title"]
        return json.dumps({
            "explanation": f"「{title}」的通俗讲解。",
            "examples": ["一个具体例子"], "misconceptions": ["一个常见误区"],
            "questions": [
                {"type": "single", "stem": "下列关于本知识点的说法，哪一项正确？",
                 "options": ["与原文一致的说法", "凭空捏造的说法", "与原文相反的说法"],
                 "answer": "与原文一致的说法", "key_points": [], "explanation": "对照原文。", "difficulty": 1,
                 "chunk_id": cid, "quote": q},
                {"type": "judge", "stem": "资源具有多种用途。", "options": [], "answer": "正确",
                 "key_points": [], "explanation": "常理与资料一致。", "difficulty": 1, "chunk_id": cid, "quote": q},
                {"type": "short", "stem": f"简述「{title}」的要点。", "options": [], "answer": q,
                 "key_points": ["要点一", "要点二"], "explanation": "按要点给分。", "difficulty": 2,
                 "chunk_id": cid, "quote": q},
            ],
            "flashcards": [{"front": f"什么是「{title}」？", "back": q, "chunk_id": cid, "quote": q}],
        }, ensure_ascii=False)

    return provider


class ServiceCase(unittest.TestCase):
    def start_service(self, provider=None, ai_values=None):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.store = storage.Store(root / "it.db3")
        config = server.AIConfig(ai_values or {})
        service = server.create_server(0, ai=config, store=self.store, provider=provider)
        self.generator = service.generator
        self.port = service.server_port
        thread = threading.Thread(target=service.serve_forever, daemon=True)
        thread.start()

        def stop():
            service.shutdown()
            thread.join(timeout=3)
            service.server_close()
        self.addCleanup(stop)

    def request(self, method, path, body=None, raw=False, headers=None):
        client = HTTPConnection("127.0.0.1", self.port, timeout=15)
        try:
            hdrs = dict(headers or {})
            data = None
            if body is not None:
                if raw:
                    data = body
                    hdrs.setdefault("Content-Type", "application/octet-stream")
                else:
                    data = body if isinstance(body, bytes) else json.dumps(body).encode("utf-8")
                    hdrs.setdefault("Content-Type", "application/json")
            client.request(method, path, data, hdrs)
            response = client.getresponse()
            payload = response.read()
            return response.status, json.loads(payload) if payload else None
        finally:
            client.close()


class OfflineFlow(ServiceCase):
    def test_runner_has_no_provider_when_offline(self):
        self.start_service(ai_values={})
        self.assertFalse(self.generator.enabled)
        self.assertIsNone(self.generator.provider)

    def test_import_practice_backup_without_any_model_request(self):
        self.start_service(ai_values={})
        # 1. parse a text file through the real /api/parse endpoint
        notes = ("机会成本是做出选择时所放弃的最佳替代方案的价值。\n"
                 "沉没成本是已经发生且无法收回的成本。\n边际成本是增加一单位产量所增加的总成本。")
        code, parsed = self.request("POST", "/api/parse?name=" + urlquote("笔记.txt"), notes.encode("utf-8"), raw=True)
        self.assertEqual(code, 200)
        self.assertTrue(parsed["pages"])
        # 2. local extraction with the unchanged engine, then save through the API
        source = {"id": "s1", "name": "笔记.txt", "type": "notes", "pages": parsed["pages"]}
        cards = extract_with_engine([source])
        self.assertEqual(len(cards), 3)
        code, course = self.request("POST", "/api/courses", {"name": "经济学", "cover": 1})
        self.assertEqual(code, 200)
        code, added = self.request("POST", f"/api/courses/{course['id']}/sources", {"source": source, "cards": cards})
        self.assertEqual((code, added["added"]), (200, 3))
        ws = self.request("GET", "/api/workspace")[1]
        points = ws["courses"][0]["points"]
        self.assertTrue(all(p["origin"] == "local" for p in points))
        page_text = ws["courses"][0]["sources"][0]["pages"][0]["text"]
        self.assertTrue(all(p["quote"] in page_text for p in points))

        # 3. practice: one wrong (goes to wrong book) and one flash recall
        wrong = points[0]
        code, review = self.request("POST", f"/api/courses/{course['id']}/review",
                                    {"pointId": wrong["id"], "ok": False, "answer": "不知道", "mode": "blank"})
        self.assertEqual((code, review["track"]["ok"], review["track"]["miss"]), (200, False, 1))
        code, review = self.request("POST", f"/api/courses/{course['id']}/review",
                                    {"pointId": points[1]["id"], "ok": True, "answer": "记住了", "mode": "flash"})
        self.assertEqual((code, review["track"]["ok"]), (200, True))
        ws = self.request("GET", "/api/workspace")[1]
        points = ws["courses"][0]["points"]
        self.assertEqual(points[0]["track"]["last"], "不知道")
        wrong_ids = [p["id"] for p in points if p.get("track", {}).get("ok") is False]
        self.assertEqual(wrong_ids, [wrong["id"]])
        self.assertEqual(len(ws["courses"][0]["history"]), 2)

        # 4. backup export then import restores the same data
        backup = self.request("GET", "/api/backup")[1]
        self.assertEqual((backup["kind"], backup["version"]), ("zhiyu-backup", 2))
        code, restored = self.request("POST", "/api/backup/import", backup)
        self.assertEqual(code, 200)
        self.assertEqual(restored, ws)

        # 5. no model configured: generation answers 503 and never creates a job
        code, error = self.request("POST", f"/api/courses/{course['id']}/generate", {})
        self.assertEqual(code, 503)
        self.assertIn("接入模型", error["error"])
        self.assertEqual(self.request("GET", "/api/status")[1]["ai"], False)
        self.assertEqual(self.request("GET", f"/api/courses/{course['id']}/generation")[1]["status"], "none")


class LongMaterialGeneration(ServiceCase):
    def test_long_material_flow_with_grounded_fake_model(self):
        calls = []
        self.start_service(provider=make_long_provider(calls),
                           ai_values={"ZHIYU_BASE_URL": "http://127.0.0.1:11434/v1", "ZHIYU_MODEL": "fake-long"})
        self.assertEqual(self.request("GET", "/api/status")[1], {"ai": True, "provider": "127.0.0.1:11434",
                                                                 "model": "fake-long"})
        # material with at least 10 pages
        code, parsed = self.request("POST", "/api/parse?name=" + urlquote("讲义.txt"),
                                    long_material(12).encode("utf-8"), raw=True)
        self.assertEqual(code, 200)
        self.assertEqual(len(parsed["pages"]), 12)
        source = {"id": "s1", "name": "讲义.txt", "type": "notes", "pages": parsed["pages"]}
        page0 = parsed["pages"][0]["text"]
        card = {"title": "要点一", "section": "第 1 章", "reason": "重点标注", "body": page0[:60],
                "question": "第 1 页的要点是什么？", "answer": page0[:30],
                "blank": "第 1 页的要点是____。", "key": "第1页要点标记1", "choices": ["第1页要点标记1", "干扰项"],
                "quote": page0[:24], "sourceId": "s1", "page": 0, "priority": 3}
        code, course = self.request("POST", "/api/courses", {"name": "长资料课"})
        self.assertEqual(code, 200)
        code, added = self.request("POST", f"/api/courses/{course['id']}/sources", {"source": source, "cards": [card]})
        self.assertEqual((code, added["added"]), (200, 1))

        # trigger generation and observe progress
        code, state = self.request("POST", f"/api/courses/{course['id']}/generate", {})
        self.assertEqual(code, 200)
        seen_steps = set()
        deadline = time.time() + 10
        while time.time() < deadline:
            code, state = self.request("GET", f"/api/courses/{course['id']}/generation")
            self.assertEqual(code, 200)
            if state.get("currentStep"):
                seen_steps.add(state["currentStep"])
            if state["status"] in ("done", "failed"):
                break
            time.sleep(0.03)
        self.assertEqual(state["status"], "done", state)
        self.assertEqual(state["progress"] if "progress" in state else None, None)  # shape sanity
        self.assertEqual((state["chaptersTotal"], state["chaptersDone"]), (2, 2))
        self.assertEqual(state["doneSteps"], state["totalSteps"])
        self.assertEqual(state["totalSteps"], 12 + 1 + 3)  # 12 summarize + outline + 3 details
        self.assertEqual(state["modelCalls"], 16)
        self.assertEqual(len(calls), 16)
        self.assertEqual(sorted(seen_steps), ["detail", "outline", "summarize"])

        # verify every stored AI item cites a literal substring of the right source page
        ws = self.request("GET", "/api/workspace")[1]
        stored = next(c for c in ws["courses"] if c["id"] == course["id"])
        pages = stored["sources"][0]["pages"]
        ai_points = [p for p in stored["points"] if p["origin"] == "ai"]
        self.assertEqual(len(ai_points), 3)
        self.assertEqual(sorted(p["page"] for p in ai_points), [0, 6, 11])
        self.assertEqual([p["section"] for p in ai_points], ["第 1 章 基本概念", "第 1 章 基本概念", "第 2 章 应用"])
        self.assertEqual([p["priority"] for p in ai_points], [3, 2, 2])
        self.assertEqual(ai_points[1]["prerequisites"], [ai_points[0]["id"]])
        self.assertEqual(ai_points[2]["prerequisites"], [ai_points[1]["id"]])
        for point in ai_points:
            self.assertIn(point["quote"], pages[point["page"]]["text"])
            self.assertTrue(point["explanation"])
            self.assertTrue(point["examples"] and point["misconceptions"])
            self.assertTrue(point["flashcards"])
            self.assertEqual({q["type"] for q in point["questions"]}, {"single", "judge", "short"})
            for q in point["questions"]:
                self.assertIn(q["quote"], pages[q["page"]]["text"])
                self.assertEqual(q["origin"], "ai")
                self.assertEqual(q["page"], point["page"])
            for f in point["flashcards"]:
                self.assertIn(f["quote"], pages[f["page"]]["text"])
                self.assertEqual(f["page"], point["page"])

        # repeated click: no new model calls
        before = len(calls)
        code, again = self.request("POST", f"/api/courses/{course['id']}/generate", {})
        self.assertEqual(code, 200)
        deadline = time.time() + 5
        while time.time() < deadline:
            _, current = self.request("GET", f"/api/courses/{course['id']}/generation")
            if current["status"] == "done" and current["id"] != state["id"]:
                break
            time.sleep(0.03)
        self.assertTrue(current["cached"])
        self.assertEqual(current["modelCalls"], 0)
        self.assertEqual(len(calls), before)
        ws2 = self.request("GET", "/api/workspace")[1]
        stored2 = next(c for c in ws2["courses"] if c["id"] == course["id"])
        self.assertEqual(len([p for p in stored2["points"] if p["origin"] == "ai"]), 3)


if __name__ == "__main__":
    unittest.main()
