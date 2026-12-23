"""Run with python -B -m unittest discover -s tests -p test_server.py -v.

Only the HTTP tests contact a network address, always using a temporary loopback port.
No configured model or real credentials are used.
"""

from http.client import HTTPConnection
import importlib.util
from io import BytesIO
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.parse import quote
from zipfile import ZipFile, ZIP_DEFLATED

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import launch
import generator


def office(files):
    buffer = BytesIO()
    with ZipFile(buffer, "w", ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return buffer.getvalue()


def tiny_pdf(text=""):
    """A two-page in-memory PDF, first page intentionally blank."""
    stream = f"BT /F1 12 Tf 20 40 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] /MediaBox [0 0 240 180] >>",
        b"<< /Type /Page /Parent 2 0 R /Resources << >> >>",
        b"<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
    ]
    data = b"%PDF-1.4\n"
    xref = b"xref\n0 7\n0000000000 65535 f \n"
    for index, content in enumerate(objects, 1):
        xref += b"%010d 00000 n \n" % len(data)
        data += b"%d 0 obj\n" % index + content + b"\nendobj\n"
    return data + xref + b"trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % len(data)


class Materials(unittest.TestCase):
    def test_decoding_and_line_labels(self):
        for encoding in ("utf-8-sig", "utf-16", "gb18030"):
            result = server.parse_material("课件.MD", "\n示例\n\n考点".encode(encoding))
            self.assertEqual(result, {"pages": [{"label": "第 2–4 行", "text": "示例\n考点"}], "warnings": []})

    def test_word_runs_and_table(self):
        word = ('<w:document xmlns:w="urn:w"><w:body><w:p><w:r><w:t>概</w:t><w:t>念</w:t></w:r></w:p>'
                '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>表格</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
                '</w:body></w:document>')
        result = server.parse_material("复习.docx", office({"word/document.xml": word}))
        self.assertEqual(result["pages"], [{"label": "第 1–2 段", "text": "概念\n表格"}])

    def test_pptx_uses_presentation_order(self):
        files = {
            "ppt/presentation.xml": '<p:presentation xmlns:p="urn:p" xmlns:r="urn:r"><p:sldIdLst>'
                                    '<p:sldId id="135" r:id="z"/><p:sldId id="128" r:id="a"/>'
                                    '</p:sldIdLst></p:presentation>',
            "ppt/_rels/presentation.xml.rels": '<Relationships><Relationship Id="a" Target="slides/slide1.xml"/>'
                                               '<Relationship Id="z" Target="/ppt/slides/slide9.xml"/></Relationships>',
            "ppt/slides/slide1.xml": '<s><p><t>第二张</t></p></s>',
            "ppt/slides/slide9.xml": '<s><p><t>第一张</t></p></s>',
        }
        result = server.parse_material("例题.pptx", office(files))
        self.assertEqual(result["pages"], [{"label": "第 1 张幻灯片", "text": "第一张"},
                                           {"label": "第 2 张幻灯片", "text": "第二张"}])

    def test_invalid_materials(self):
        for name, data in [("a.docx", b"hello"), ("a.docx", office({"word/document.xml": "<!DOCTYPE x><x/>"})),
                           ("a.pptx", office({"a": "missing"})), ("a.txt", b""), ("a.txt", b"\0\0"),
                           ("a.bin", b"test")]:
            with self.subTest(name=name), self.assertRaises(server.Problem):
                server.parse_material(name, data)
        with patch.object(server, "MAX_UPLOAD", 100), self.assertRaises(server.Problem):
            server.parse_material("a.md", b"X" * 101)
        with patch.object(server, "MAX_CHARS", 100), self.assertRaises(server.Problem):
            server.parse_material("a.md", b"X" * 101)

    @unittest.skipUnless(importlib.util.find_spec("pypdf") or importlib.util.find_spec("pymupdf"), "PDF parser absent")
    def test_pdf_worker_locations_and_scans(self):
        result = server.parse_material("考卷.pdf", tiny_pdf("exercise"))
        self.assertEqual(result["pages"], [{"label": "第 2 页", "text": "exercise"}])
        self.assertIn("第 1 页", result["warnings"][0])
        with self.assertRaisesRegex(server.Problem, "OCR"):
            server.parse_material("扫描.pdf", tiny_pdf())


class Routes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        root = Path(cls.temp.name)
        (root / "index.html").write_bytes(b"OK")
        cls.public = patch.object(server, "PUBLIC", root)
        cls.public.start()
        with patch.object(server.os, "getenv", {}.get):
            cls.service = server.create_server(0, store=server.storage.Store(root / "routes.db3"))
        cls.port = cls.service.server_port
        cls.origin = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.service.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.service.shutdown()
        cls.thread.join(timeout=3)
        cls.service.server_close()
        cls.public.stop()
        cls.temp.cleanup()

    def request(self, path, body=None, **headers):
        client = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            client.request("GET" if body is None else "POST", path, body, headers)
            response = client.getresponse()
            raw = response.read()
            return response.status, json.loads(raw) if response.headers.get_content_type() == "application/json" else raw
        finally:
            client.close()

    def test_root_and_traversal(self):
        self.assertEqual(self.request("/"), (200, b"OK"))
        for bad in ("/../server.py", "/%2e%2e/server.py", "/..%5Cserver.py", "/%2fserver.py", "/index.html:secret"):
            code, data = self.request(bad)
            self.assertEqual(code, 404)
            self.assertIn("error", data)

    def test_origin_and_host(self):
        self.assertEqual(self.request("/", Host="bad.example")[0], 403)
        for headers in ({"Origin": "https://bad.example"}, {"Origin": "null"}, {"Sec-Fetch-Site": "cross-site"}):
            self.assertEqual(self.request("/api/ai", b"{}", **headers)[0], 403)

    def test_parse_route(self):
        headers = {"Content-Type": "application/octet-stream", "Origin": self.origin}
        code, data = self.request("/api/parse?name=" + quote("复习.txt"), "动量".encode(), **headers)
        self.assertEqual(code, 200)
        self.assertEqual(data["pages"][0], {"label": "第 1 行", "text": "动量"})
        self.assertEqual(self.request("/api/parse?name=wrong.txt", b"wrong")[0], 415)
        self.assertEqual(self.request("/api/parse", b"no name", **headers)[0], 400)
        with patch.object(server, "MAX_UPLOAD", 3):
            self.assertEqual(self.request("/api/parse?name=a.md", b"large", **headers)[0], 413)

    def test_offline_status_and_model_errors(self):
        with patch.object(launch, "PORT", self.port):
            self.assertTrue(launch.running())
        self.assertEqual(self.request("/api/status"), (200, {"ai": False, "model": "deepseek-flash",
                                                             "provider": "api.deepseek.com"}))
        headers = {"Content-Type": "application/json; charset=utf-8"}
        self.assertEqual(self.request("/api/ai", b"{", **headers)[0], 400)
        self.assertEqual(self.request("/api/ai", b"{}", **headers)[0], 400)
        self.assertEqual(self.request("/api/ai", b'{"system":"","prompt":"hello"}', **headers)[0], 503)

    def test_local_ai(self):
        config = {"ZHIYU_BASE_URL": "http://localhost:11434/v1/", "ZHIYU_MODEL": "test"}
        with patch.object(server.os, "getenv", config.get), patch.object(server, "HTTPConnection") as conn:
            with patch.object(self.service, "ai", server.AIConfig()):
                self.assertEqual(self.request("/api/status")[1], {"ai": True, "provider": "localhost:11434", "model": "test"})
                resp = conn.return_value.getresponse.return_value
                resp.status = 200
                resp.read.return_value = b'{"choices":[{"message":{"content":"practice"}}]}'
                payload = b'{"system":"rules","prompt":"mental math"}'
                code, data = self.request("/api/ai", payload, **{"Content-Type": "application/json"})
                self.assertEqual((code, data), (200, {"text": "practice"}))
                method, path, body, headers = conn.return_value.request.call_args.args
                self.assertEqual((method, path), ("POST", "/v1/chat/completions"))
                self.assertNotIn("Authorization", headers)
                self.assertEqual(json.loads(body)["messages"][1]["content"], "mental math")

    def test_mock_remote_does_not_expose_key_or_follow_redirects(self):
        with patch.object(server.os, "getenv", {"ZHIYU_API_KEY": "fictional-key"}.get), \
                patch.object(server, "HTTPSConnection") as conn, patch.object(self.service, "ai", server.AIConfig()):
            self.assertNotIn("fictional-key", str(self.request("/api/status")))
            resp = conn.return_value.getresponse.return_value
            resp.status = 302
            resp.read.return_value = b"fictional-key"
            code, data = self.request("/api/ai", b'{"system":"t","prompt":"Q"}', **{"Content-Type": "application/json"})
            self.assertEqual(code, 502)
            self.assertNotIn("fictional-key", str(data))
            conn.return_value.request.assert_called_once()
            self.assertEqual(conn.return_value.request.call_args.args[3]["Authorization"], "Bearer fictional-key")


SOURCE_TEXT = "机会成本是被放弃的最佳替代方案的价值。沉没成本是已经产生且无法收回的成本。"
QUOTE = "机会成本是被放弃的最佳替代方案的价值。"
LOCAL_CARD = {
    "title": "机会成本", "section": "第一章", "reason": "重点标注", "body": QUOTE,
    "question": "什么是机会成本？", "answer": QUOTE,
    "blank": "机会成本是____的最佳替代方案的价值。", "key": "被放弃", "choices": ["被放弃", "已发生"],
    "quote": QUOTE, "sourceId": "s1", "page": 0, "priority": 3,
}


def v1_workspace():
    return {
        "version": 1, "name": "同学", "courses": [{
            "id": "c1", "name": "经济学基础", "cover": 1, "exam": "2026-12-30", "goal": 80,
            "minutes": 30, "updated": 1700000000000,
            "sources": [{"id": "s1", "name": "笔记.md", "type": "notes",
                         "pages": [{"label": "第 1 行", "text": SOURCE_TEXT}]}],
            "points": [dict(LOCAL_CARD, id="p1", track={
                "tries": 1, "correct": 1, "miss": 0, "streak": 1, "ok": True, "day": "2026-12-20",
                "next": "2026-12-21"})],
            "history": [{"point": "p1", "day": "2026-12-20", "ok": True}],
        }],
    }


def summary_reply(prompt):
    data = json.loads(prompt.split("\n\n上一次输出")[0])
    return json.dumps({"concepts": [{"name": "机会成本", "summary": "被放弃的最佳替代方案的价值",
                                     "quote": QUOTE}],
                       "key_sentences": [QUOTE], "exam_hints": ["重点"]}, ensure_ascii=False)


def outline_reply(prompt):
    data = json.loads(prompt.split("\n\n上一次输出")[0])
    chunk_id = data["summaries"][0]["chunk_id"]
    return json.dumps({"chapters": ["第一章 基本概念"], "points": [{
        "key": "k1", "title": "机会成本", "chapter": "第一章 基本概念", "summary": "被放弃的最佳替代方案的价值",
        "importance": 4, "priority": 3, "reason": "资料标注重点", "prerequisites": [],
        "chunks": [chunk_id], "quotes": [{"chunk_id": chunk_id, "quote": QUOTE}]}]}, ensure_ascii=False)


def detail_reply(prompt):
    data = json.loads(prompt.split("\n\n上一次输出")[0])
    chunk_id = data["chunks"][0]["chunk_id"]
    cite = {"chunk_id": chunk_id, "quote": QUOTE}
    return json.dumps({
        "explanation": "机会成本是做出选择时放弃的最佳替代方案的价值。",
        "examples": ["选择读研而放弃工作的收入"], "misconceptions": ["把已发生的支出当作机会成本"],
        "questions": [
            dict(type="single", stem="下列哪项是机会成本的含义？", options=["被放弃的最佳替代方案的价值", "已经发生的支出", "未来的收入"],
                 answer="被放弃的最佳替代方案的价值", key_points=[], explanation="定义原文。", difficulty=2, **cite),
            dict(type="fill", stem="机会成本是____的最佳替代方案的价值。", options=[], answer="被放弃", key_points=[],
                 explanation="挖空原文。", difficulty=1, **cite),
            dict(type="short", stem="简述机会成本的含义。", options=[], answer="做出选择时所放弃的最佳替代方案的价值。",
                 key_points=["被放弃的是最佳替代方案", "指其所具有的价值"], explanation="按要点作答。", difficulty=2, **cite),
        ],
        "flashcards": [dict(front="什么是机会成本？", back=QUOTE, **cite)],
    }, ensure_ascii=False)


def fake_provider(calls, gate=None, reached=None):
    """A scripted model used to test the pipeline without network access."""
    count = {"n": 0}

    def provider(system, prompt):
        count["n"] += 1
        calls.append(system[:12])
        if gate is not None and count["n"] == 2:
            if reached is not None:
                reached.set()
            gate.wait(5)
        if system == generator.SUMMARIZE_SYSTEM:
            return summary_reply(prompt)
        if system == generator.OUTLINE_SYSTEM:
            return outline_reply(prompt)
        if system == generator.DETAIL_SYSTEM:
            return detail_reply(prompt)
        raise AssertionError("unexpected system prompt")
    return provider


class ApiRoutes(unittest.TestCase):
    provider = None

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.store = server.storage.Store(root / "api.db3")
        config = server.AIConfig({})
        kwargs = {"provider": self.provider} if self.provider is not None else {}
        self.service = server.create_server(0, ai=config, store=self.store, **kwargs)
        self.port = self.service.server_port
        self.thread = threading.Thread(target=self.service.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.shutdown)

    def shutdown(self):
        self.service.shutdown()
        self.thread.join(timeout=3)
        self.service.server_close()

    def request(self, method, path, body=None, **headers):
        client = HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            data = None
            if body is not None:
                data = body if isinstance(body, bytes) else json.dumps(body).encode("utf-8")
                headers.setdefault("Content-Type", "application/json")
            client.request(method, path, data, headers)
            response = client.getresponse()
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
        finally:
            client.close()

    def seed_course(self):
        code, course = self.request("POST", "/api/courses", {"name": "经济学", "cover": 1, "exam": "2026-12-30",
                                                             "goal": 80, "minutes": 30})
        self.assertEqual(code, 200)
        source = {"id": "s1", "name": "笔记.md", "type": "notes", "pages": [{"label": "第 1 行", "text": SOURCE_TEXT}]}
        code, added = self.request("POST", f"/api/courses/{course['id']}/sources", {"source": source, "cards": [LOCAL_CARD]})
        self.assertEqual((code, added["added"]), (200, 1))
        return course, added["pointIds"][0]


class WorkspaceRoutes(ApiRoutes):
    def test_workspace_profile_and_course_crud(self):
        code, ws = self.request("GET", "/api/workspace")
        self.assertEqual(code, 200)
        self.assertEqual((ws["version"], ws["name"], ws["initialized"], ws["courses"]), (2, "同学", False, []))
        self.assertEqual(self.request("PUT", "/api/profile", {"name": "小明"}), (200, {"name": "小明"}))
        self.assertEqual(self.request("PUT", "/api/profile", {"name": "  "})[0], 400)
        self.assertEqual(self.request("GET", "/api/workspace")[1]["name"], "小明")

        code, course = self.request("POST", "/api/courses", {"name": "经济学", "cover": 2, "exam": "2026-12-30",
                                                             "goal": 90, "minutes": 45})
        self.assertEqual(code, 200)
        self.assertEqual((course["name"], course["cover"], course["goal"]), ("经济学", 2, 90))
        course_id = course["id"]
        self.assertEqual(self.request("POST", "/api/courses", {"name": ""})[0], 400)
        self.assertEqual(self.request("POST", "/api/courses", {"name": "x", "goal": 75})[0], 400)
        self.assertEqual(self.request("POST", "/api/courses", {"name": "x", "exam": "2026-13-40"})[0], 400)

        code, updated = self.request("PATCH", f"/api/courses/{course_id}", {"name": "经济学 2", "goal": 60})
        self.assertEqual((code, updated["name"], updated["goal"]), (200, "经济学 2", 60))
        self.assertEqual(self.request("PATCH", f"/api/courses/{course_id}", {"goal": 10})[0], 400)
        self.assertEqual(self.request("PATCH", "/api/courses/missing", {"name": "x"})[0], 404)
        self.assertEqual(self.request("DELETE", "/api/courses/missing")[0], 404)

        source = {"id": "s1", "name": "笔记.md", "type": "notes", "pages": [{"label": "第 1 行", "text": SOURCE_TEXT}]}
        code, added = self.request("POST", f"/api/courses/{course_id}/sources",
                                   {"source": source, "cards": [LOCAL_CARD]})
        self.assertEqual((code, added["added"]), (200, 1))
        point_id = added["pointIds"][0]
        # same source id again, bad quote, wrong content type, unknown course, empty cards
        self.assertEqual(self.request("POST", f"/api/courses/{course_id}/sources",
                                      {"source": source, "cards": [LOCAL_CARD]})[0], 400)
        self.assertEqual(self.request("POST", f"/api/courses/{course_id}/sources",
                                      {"source": dict(source, id="s2"),
                                       "cards": [dict(LOCAL_CARD, quote="凭空捏造", sourceId="s2")]})[0], 400)
        self.assertEqual(self.request("POST", f"/api/courses/{course_id}/sources",
                                      {"source": dict(source, id="s2"), "cards": []})[0], 400)
        self.assertEqual(self.request("POST", f"/api/courses/{course_id}/sources", b"{}",
                                      **{"Content-Type": "text/plain"})[0], 415)
        self.assertEqual(self.request("POST", "/api/courses/missing/sources",
                                      {"source": dict(source, id="s3"), "cards": [dict(LOCAL_CARD, sourceId="s3")]})[0], 404)
        self.assertEqual(self.request("POST", f"/api/courses/{course_id}/review", {"pointId": "missing", "ok": True})[0], 400)

        code, review = self.request("POST", f"/api/courses/{course_id}/review",
                                    {"pointId": point_id, "ok": True, "answer": "", "mode": "mix"})
        self.assertEqual((code, review["track"]["tries"], review["track"]["ok"]), (200, 1, True))
        code, review = self.request("POST", f"/api/courses/{course_id}/review",
                                    {"pointId": point_id, "ok": False, "answer": "答错了", "mode": "nope"})
        self.assertEqual(code, 400)
        code, review = self.request("POST", f"/api/courses/{course_id}/review",
                                    {"pointId": point_id, "ok": False, "answer": "答错了", "mode": "blank"})
        self.assertEqual((code, review["track"]["miss"], review["track"]["streak"]), (200, 1, 0))
        self.assertEqual(self.request("POST", "/api/courses/missing/review", {"pointId": "x", "ok": True})[0], 404)

        code, edited = self.request("PATCH", f"/api/points/{point_id}", {"title": "机会成本（改）", "body": "新讲解"})
        self.assertEqual((code, edited["title"]), (200, "机会成本（改）"))
        self.assertEqual(self.request("PATCH", "/api/points/missing", {"title": "x"})[0], 400)

        code, ws = self.request("GET", "/api/workspace")
        ws_course = ws["courses"][0]
        self.assertEqual(len(ws_course["points"][0]["questions"]), 1)
        self.assertEqual(len(ws_course["history"]), 2)
        self.assertEqual(self.request("DELETE", f"/api/courses/{course_id}"), (200, {"ok": True}))
        self.assertEqual(self.request("DELETE", f"/api/courses/{course_id}")[0], 404)
        self.assertEqual(self.request("GET", "/api/workspace")[1]["courses"], [])
        self.assertEqual(self.request("GET", "/api/unknown")[0], 404)
        self.assertEqual(self.request("PUT", "/api/unknown", {})[0], 404)
        self.assertEqual(self.request("DELETE", "/api/workspace")[0], 404)

    def test_migrate_once_and_rejects_invalid(self):
        code, ws = self.request("POST", "/api/migrate", v1_workspace())
        self.assertEqual(code, 200)
        self.assertEqual(len(ws["courses"]), 1)
        self.assertEqual(ws["courses"][0]["points"][0]["origin"], "local")
        self.assertEqual(self.request("POST", "/api/migrate", v1_workspace())[0], 409)
        self.assertEqual(self.request("POST", "/api/migrate", b"{")[0], 400)

    def test_migrate_invalid_structure_and_backup_imports(self):
        self.assertEqual(self.request("POST", "/api/migrate", {"version": 1, "name": "x", "courses": [{"id": "c"}]})[0], 400)
        code, ws = self.request("POST", "/api/migrate", v1_workspace())
        self.assertEqual(code, 200)
        code, backup = self.request("GET", "/api/backup")
        self.assertEqual((code, backup["kind"], backup["version"], backup["data"]["version"]), (200, "zhiyu-backup", 2, 2))
        self.assertEqual(len(backup["data"]["courses"][0]["points"]), 1)

        # v2 backup restores and returns workspace
        code, restored = self.request("POST", "/api/backup/import", backup)
        self.assertEqual((code, len(restored["courses"])), (200, 1))
        # v1 backup accepted
        code, restored = self.request("POST", "/api/backup/import",
                                      {"kind": "zhiyu-backup", "version": 1, "data": v1_workspace()})
        self.assertEqual((code, len(restored["courses"][0]["points"])), (200, 1))
        # v1 course package adds a course
        package = {"kind": "zhiyu-course", "version": 1,
                   "data": {"name": "共享课", "cover": 2, "points": [dict(LOCAL_CARD, sourceId="any")]}}
        code, ws = self.request("POST", "/api/backup/import", package)
        self.assertEqual(code, 200)
        self.assertEqual([c["name"] for c in ws["courses"]][0], "共享课")
        self.assertEqual(len(ws["courses"]), 2)
        # corrupted file rejected
        for broken in (b"{", {"kind": "zhiyu-backup", "version": 2, "data": {"version": 2}},
                       {"kind": "zhiyu-backup", "version": 1, "data": {"version": 1, "name": "x", "courses": [{}]}},
                       {"kind": "other", "version": 1, "data": {}}):
            self.assertEqual(self.request("POST", "/api/backup/import", broken)[0], 400)


class GenerateRoutes(ApiRoutes):
    def test_requires_configured_model(self):
        course, _ = self.seed_course()
        self.assertEqual(self.request("GET", f"/api/courses/{course['id']}/generation")[1]["status"], "none")
        code, data = self.request("POST", f"/api/courses/{course['id']}/generate", {})
        self.assertEqual(code, 503)
        self.assertIn("接入模型", data["error"])
        self.assertEqual(self.request("POST", f"/api/courses/{course['id']}/generate", {})[0], 503)
        self.assertEqual(self.request("POST", "/api/generation/missing/cancel", {})[0], 404)
        self.assertEqual(self.request("GET", "/api/courses/missing/generation")[0], 404)


class GenerateWithFakeModel(ApiRoutes):
    def setUp(self):
        self.calls = []
        self.provider = fake_provider(self.calls)
        super().setUp()

    def wait_job(self, course_id, until=lambda s: s["status"] in ("done", "failed", "cancelled"), timeout=5):
        deadline = time.time() + timeout
        state = None
        while time.time() < deadline:
            code, state = self.request("GET", f"/api/courses/{course_id}/generation")
            self.assertEqual(code, 200)
            if until(state):
                return state
            time.sleep(0.02)
        raise AssertionError("generation did not finish: %r" % (state,))

    def test_generate_progress_and_saved_content(self):
        course, point_id = self.seed_course()
        code, state = self.request("POST", f"/api/courses/{course['id']}/generate", {})
        self.assertEqual(code, 200)
        self.assertIn(state["status"], ("pending", "running", "done"))
        state = self.wait_job(course["id"])
        self.assertEqual(state["status"], "done", state)
        self.assertEqual((state["chaptersTotal"], state["chaptersDone"]), (1, 1))
        self.assertEqual(state["doneSteps"], state["totalSteps"])
        self.assertGreaterEqual(state["modelCalls"], 3)
        self.assertFalse(state["cached"])
        code, ws = self.request("GET", "/api/workspace")
        points = ws["courses"][0]["points"]
        self.assertEqual([p["origin"] for p in points], ["local", "ai"])
        ai = points[1]
        self.assertEqual(ai["title"], "机会成本")
        self.assertEqual(ai["section"], "第一章 基本概念")
        self.assertEqual(ai["importance"], 4)
        self.assertEqual(ai["priority"], 3)
        self.assertEqual(ai["explanation"], "机会成本是做出选择时放弃的最佳替代方案的价值。")
        self.assertEqual(len(ai["questions"]), 3)
        self.assertEqual({q["type"] for q in ai["questions"]}, {"single", "fill", "short"})
        short = next(q for q in ai["questions"] if q["type"] == "short")
        self.assertEqual(len(short["keyPoints"]), 2)
        self.assertEqual(len(ai["flashcards"]), 1)
        self.assertEqual(ai["sourceId"], "s1")
        self.assertEqual(ai["quote"], QUOTE)
        # repeated click reuses cache and does not call the model again
        before = len(self.calls)
        self.request("POST", f"/api/courses/{course['id']}/generate", {})
        again = self.wait_job(course["id"], until=lambda s: s["status"] == "done" and s["id"] != state["id"])
        self.assertEqual(len(self.calls), before)
        self.assertTrue(again["cached"])
        self.assertEqual(again["modelCalls"], 0)
        # generation replaced, not duplicated, the AI point
        ws = self.request("GET", "/api/workspace")[1]
        self.assertEqual(len(ws["courses"][0]["points"]), 2)
        self.assertTrue(again["hasPreviousVersion"])

    def test_cancel_stops_after_current_step(self):
        gate, reached = threading.Event(), threading.Event()
        self.calls = []
        self.service.generator.provider = fake_provider(self.calls, gate=gate, reached=reached)
        self.service.generator.enabled = True
        course, _ = self.seed_course()
        code, state = self.request("POST", f"/api/courses/{course['id']}/generate", {})
        self.assertEqual(code, 200)
        self.assertTrue(reached.wait(5), "provider was never called twice")
        code, cancelled = self.request("POST", f"/api/generation/{state['id']}/cancel", {})
        self.assertEqual((code, cancelled["status"]), (200, "cancelled"))
        gate.set()
        time.sleep(0.3)
        final = self.request("GET", f"/api/courses/{course['id']}/generation")[1]
        self.assertEqual(final["status"], "cancelled")
        self.assertLess(final["doneSteps"], final["totalSteps"])
        ws = self.request("GET", "/api/workspace")[1]
        self.assertEqual([p["origin"] for p in ws["courses"][0]["points"]], ["local"])


class ResumeGeneration(unittest.TestCase):
    def test_interrupted_running_job_resumes_without_redoing_done_steps(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        store = server.storage.Store(root / "resume.db3")
        course = store.create_course({"name": "经济学", "id": "c1"})
        store.add_source("c1", {"source": {"id": "s1", "name": "笔记.md", "type": "notes",
                                           "pages": [{"label": "第 1 行", "text": SOURCE_TEXT}]},
                                "cards": [LOCAL_CARD]})
        calls = []
        first = generator.Generator(store, provider=fake_provider(calls))
        job = store.create_job("c1", first.model)
        chunks = generator.chunk_pages("s1", [{"label": "第 1 行", "text": SOURCE_TEXT}])
        for i, chunk in enumerate(chunks):
            store.add_step(job["id"], "summarize:" + chunk["chunk_id"], "summarize", position=i)
        store.add_step(job["id"], "outline", "outline", position=len(chunks))
        # Simulate a crash: first chunk finished, job still marked running.
        step = store.get_step(job["id"], "summarize:" + chunks[0]["chunk_id"])
        done_result = {"concepts": [], "key_sentences": [], "exam_hints": []}
        store.update_step(step["id"], status="done", result_json=done_result)
        store.update_job(job["id"], status="running")
        second = generator.Generator(store, provider=fake_provider(calls))
        pending = second.resume()
        self.assertEqual(pending, [job["id"]])
        deadline = time.time() + 5
        while time.time() < deadline and store.get_job(job["id"])["status"] not in ("done", "failed"):
            time.sleep(0.02)
        final = second.job_state(job["id"])
        self.assertEqual(final["status"], "done", final)
        # the already finished summarize step kept its attempts and was not called again
        first_step = store.get_step(job["id"], "summarize:" + chunks[0]["chunk_id"])
        self.assertEqual((first_step["status"], first_step["attempts"]), ("done", 0))
        ws = store.course_workspace("c1")
        self.assertEqual([p["origin"] for p in ws["points"]], ["local", "ai"])


class Launch(unittest.TestCase):
    def setUp(self):
        self.output = patch("builtins.print").start()
        self.addCleanup(patch.stopall)
        self.start = patch.object(server, "create_server").start()
        self.serve = patch.object(server, "serve").start()
        self.browser = patch.object(launch.webbrowser, "open", return_value=True).start()
        self.running = patch.object(launch, "running", return_value=False).start()
        self.secret = patch.object(launch.getpass, "getpass", return_value="dummy-key").start()
        self.env = patch.object(server.os, "getenv", return_value="").start()

    def test_two_launch_modes_share_origin(self):
        self.assertEqual(launch.main([]), 0)
        port, config = self.start.call_args.args
        self.assertEqual(port, 8765)
        self.assertFalse(config.enabled)
        self.serve.assert_called_once_with(self.start.return_value, open_browser=True)
        self.running.return_value = True
        self.assertEqual(launch.main([]), 0)
        self.browser.assert_called_once_with("http://127.0.0.1:8765/")
        self.assertEqual(launch.main(["--configure"]), 1)
        self.start.assert_called_once()
        self.secret.assert_not_called()

    def test_ephemeral_credentials(self):
        with patch("builtins.input", side_effect=["", "", ""]):
            self.assertEqual(launch.main(["--configure"]), 0)
        self.secret.assert_called_once()
        self.env.assert_not_called()
        port, config = self.start.call_args.args
        self.assertEqual(port, 8765)
        self.assertEqual(config.status(), {"ai": True, "provider": "api.deepseek.com", "model": "deepseek-flash"})
        self.assertNotIn("dummy-key", str(self.output.call_args_list))

    def test_local_ollama_does_not_prompt_for_a_key(self):
        with patch("builtins.input", side_effect=["2", "", "my-model"]):
            self.assertEqual(launch.main(["--configure"]), 0)
        self.secret.assert_not_called()
        config = self.start.call_args.args[1]
        self.assertEqual(config.path, "/v1/chat/completions")
        self.assertEqual(config.status(), {"ai": True, "provider": "127.0.0.1:11434", "model": "my-model"})

    def test_invalid_address_and_non_private_terminal(self):
        with patch("builtins.input", side_effect=["3", "http://example.org/v1"]):
            self.assertEqual(launch.main(["--configure"]), 1)
        self.secret.assert_not_called()
        self.secret.side_effect = launch.getpass.GetPassWarning
        with patch("builtins.input", side_effect=["1", "", ""]):
            self.assertEqual(launch.main(["--configure"]), 1)
        self.start.assert_not_called()
        self.browser.assert_not_called()

    def test_batch_files_are_ascii_with_crlf(self):
        for filename, args in (("启动知屿.cmd", ""), ("接入模型.cmd", " --configure")):
            raw = Path(launch.__file__).with_name(filename).read_bytes().decode("ascii")
            self.assertIn('pushd "%~dp0"', raw)
            self.assertEqual(raw.count(" launch.py" + args + "\r\n"), 2)


if __name__ == "__main__":
    unittest.main()
