"""知屿的本机服务。运行 python server.py --open 后，从同一浏览器访问。"""

import argparse
from http.client import HTTPConnection, HTTPSConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
import mimetypes
import os
from pathlib import Path
import posixpath
import re
import subprocess
import sys
import threading
from urllib.parse import parse_qs, unquote, urlsplit
import webbrowser
from xml.etree import ElementTree as ET
import zipfile

import generator as generation
import store as storage


PUBLIC = Path(__file__).resolve().parent / "public"
MIB = 1024 * 1024
MAX_UPLOAD = 30 * MIB
MAX_CHARS = 1_000_000
MAX_PAGES = 2_000
BACKUP_LIMIT = 128 * MIB
SOURCE_LIMIT = 64 * MIB
PARSE_SLOTS = threading.BoundedSemaphore(2)
AI_SLOTS = threading.BoundedSemaphore(2)


class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def json_bytes(obj):
    return json.dumps(obj, ensure_ascii=False).encode("utf-8", "replace")


def collect_pages(entries):
    """Retain the original location even when preceding pages were blank."""
    pages, missing = [], []
    total = 0
    for label, text in entries:
        if len(pages) + len(missing) >= MAX_PAGES:
            raise Problem("材料超过 2000 页，请拆分后导入。", 413)
        text = text.replace("\x00", "").strip()
        if not text:
            missing.append(label)
            continue
        total += len(text)
        if total > MAX_CHARS:
            raise Problem("提取的文字超过 100 万字，请分章节导入。", 413)
        pages.append({"label": label, "text": text})
    if not pages:
        raise Problem("没有提取到文字。扫描件或图片需先做 OCR 文字识别，再导入可选中文字的文件。", 422)
    warnings = []
    if missing:
        places = "、".join(missing[:6]) + ("等" if len(missing) > 6 else "")
        warnings.append(f"{places}未提取到文字，已跳过。图片或扫描页请先做 OCR。")
    return {"pages": pages, "warnings": warnings}


def group_lines(lines, unit):
    """Word and plain text reflow, so use paragraphs or lines instead of page numbers."""
    def current_group():
        location = str(start) if start == end else f"{start}–{end}"
        return f"第 {location} {unit}", "\n".join(batch)

    batch = []
    size = 0
    start = end = 0
    for index, line in enumerate(lines, 1):
        if not line.strip():
            continue
        if batch and size + len(line) > 2400:
            yield current_group()
            batch, size = [], 0
        if not batch:
            start = index
        batch.append(line)
        size += len(line) + 1
        end = index
    if batch:
        yield current_group()


def parse_plain(data):
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = data.decode("utf-16")
    else:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("gb18030")
    if "\x00" in text:
        raise Problem("文件不像纯文本，请另存为 UTF-8 编码。")
    if len(text) > MAX_CHARS:
        raise Problem("文本超过 100 万字，请分章节导入。", 413)
    return collect_pages(group_lines(text.splitlines(), "行"))


def read_xml(archive, name):
    info = archive.getinfo(name)
    if info.file_size > 16 * MIB or info.flag_bits & 1:
        raise Problem("文档中的 XML 文件过大或已加密，请分拆或解除加密。", 422)
    # No filesystem extraction, external entities or DTDs. Normal Office XML is UTF-8.
    raw = archive.read(info)
    encoding = "utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    xml = raw.decode(encoding)
    if "\x00" in xml or "<!DOCTYPE" in xml or "<!ENTITY" in xml:
        raise Problem("文档含不支持的 XML 声明，请另存为标准 Office 文件。", 422)
    return ET.fromstring(xml)


def paragraphs(root):
    # Text boxes may nest paragraphs. Traverse once and avoid duplicating their content.
    stack = [root]
    while stack:
        block = stack.pop()
        if block.tag.rsplit("}", 1)[-1] != "p":
            stack.extend(reversed(block))
            continue
        parts = []
        for node in block.iter():
            tag = node.tag.rsplit("}", 1)[-1]
            if tag == "t":
                parts.append(node.text or "")
            elif tag in ("br", "cr", "tab"):
                parts.append("\t" if tag == "tab" else "\n")
        yield "".join(parts)


def slide_pages(archive):
    # Slide file numbers can differ from the visible order after a slide is moved.
    presentation = read_xml(archive, "ppt/presentation.xml")
    rels = read_xml(archive, "ppt/_rels/presentation.xml.rels")
    targets = {r.get("Id"): r.get("Target", "") for r in rels if r.get("TargetMode") != "External"}
    seen = set()
    for number, slide in enumerate(presentation.iterfind("./{*}sldIdLst/{*}sldId"), 1):
        rel = next((v for k, v in slide.items() if k.endswith("}id")), None)
        name = posixpath.normpath(posixpath.join("ppt", targets[rel])).lstrip("/")
        if not name.startswith("ppt/slides/") or not name.endswith(".xml") or name in seen:
            raise Problem("幻灯片目录异常，请重新另存为 PPTX。", 422)
        seen.add(name)
        yield f"第 {number} 张幻灯片", "\n".join(paragraphs(read_xml(archive, name)))


def parse_office(ext, data):
    with zipfile.ZipFile(BytesIO(data)) as archive:
        files = archive.infolist()
        if len(files) > 5000 or sum(f.file_size for f in files) > 180 * MIB:
            raise Problem("Office 文档解压后过大，请按章节拆分。", 413)
        if any(f.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) for f in files):
            raise Problem("文档的压缩格式无法读取，请另存为标准 Office 文件。", 422)
        if ext == ".docx":
            xml = read_xml(archive, "word/document.xml")
            return collect_pages(group_lines(paragraphs(xml), "段"))
        return collect_pages(slide_pages(archive))


def pdf_pages(data):
    if b"%PDF-" not in data[:1024]:
        raise Problem("未找到 PDF 文件头，请检查文件格式。", 422)
    try:
        from pypdf import PdfReader
    except ImportError:
        try:
            import pymupdf
        except ImportError:
            raise Problem("尚未安装 PDF 解析器。请运行 python -m pip install -r requirements.txt，或粘贴文字。", 503)
        with pymupdf.open(stream=data, filetype="pdf") as document:
            if document.needs_pass:
                raise Problem("此 PDF 已加密，请提供可直接打开的版本。", 422)
            for number, page in enumerate(document, 1):
                yield f"第 {number} 页", page.get_text("text", sort=True)
        return
    document = PdfReader(BytesIO(data))
    if document.is_encrypted and not document.decrypt(""):
        raise Problem("此 PDF 已加密，请提供可直接打开的版本。", 422)
    for number, page in enumerate(document.pages, 1):
        yield f"第 {number} 页", page.extract_text() or ""


def pdf_worker():
    """Keep native PDF processing isolated from HTTP threads, with no files on disk."""
    try:
        result = collect_pages(pdf_pages(sys.stdin.buffer.read(MAX_UPLOAD + 1)))
    except Problem as exc:
        result = {"error": str(exc), "status": exc.status}
    except Exception:
        result = {"error": "无法读取 PDF，请检查是否加密或损坏，或另存为文本版。", "status": 422}
    sys.stdout.buffer.write(json_bytes(result))


def parse_pdf(data):
    try:
        process = subprocess.run(
            [sys.executable, "-B", str(Path(__file__).resolve()), "--pdf-worker"],
            input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=50,
            env={k: os.environ[k] for k in ("PATH", "SYSTEMROOT", "WINDIR", "APPDATA", "USERPROFILE",
                                           "HOME", "TEMP", "TMP", "TMPDIR", "PYTHONPATH", "PYTHONUSERBASE")
                 if k in os.environ},
        )
        result = json.loads(process.stdout)
    except subprocess.TimeoutExpired:
        raise Problem("PDF 读取超时，请分章节导入。", 422)
    except (OSError, ValueError):
        raise Problem("PDF 解析失败，请重试或改用纯文本。", 422)
    if "error" in result:
        raise Problem(result["error"], result["status"])
    return result


def parse_material(name, data):
    if not data:
        raise Problem("文件内容为空。")
    if len(data) > MAX_UPLOAD:
        raise Problem("单个文件不能超过 30 MiB。", 413)
    ext = Path(name).suffix.lower()
    try:
        if ext in (".txt", ".md"):
            return parse_plain(data)
        if ext in (".docx", ".pptx"):
            return parse_office(ext, data)
        if ext == ".pdf":
            return parse_pdf(data)
    except Problem:
        raise
    except UnicodeError:
        raise Problem("无法识别字符编码，请另存为 UTF-8 文本或标准 Office 文件。", 422)
    except Exception:
        raise Problem("无法解析文档，请检查格式、加密状态和文件完整性。", 422)
    raise Problem("支持 PDF、DOCX、PPTX、TXT 和 MD，请转换格式后导入。", 415)


class AIConfig:
    """Only the local process can select a provider or provide credentials."""
    def __init__(self, values=None):
        get = os.getenv if values is None else values.get
        self.model = get("ZHIYU_MODEL", "").strip() or "deepseek-flash"
        self._key = get("ZHIYU_API_KEY", "").strip()
        base = get("ZHIYU_BASE_URL", "").strip() or "https://api.deepseek.com"
        self.enabled = False
        self.provider = ""
        self.local = False
        try:
            url = urlsplit(base)
            local = url.hostname in ("127.0.0.1", "localhost", "::1")
            if not url.hostname or url.username is not None or url.query or url.fragment:
                return
            if not base.isascii() or re.search(r"[\x00-\x20\x7f\\]", base) or url.port == 0:
                return
            if url.scheme != "https" and not (local and url.scheme == "http"):
                return
            self.host, self.port = url.hostname, url.port
            self.local = local
            self.https = url.scheme == "https"
            self.path = url.path.rstrip("/") + "/chat/completions"
            self.provider = url.netloc
            self.enabled = bool(self._key) or local
        except ValueError:
            pass

    def status(self):
        return {"ai": self.enabled, "model": self.model, "provider": self.provider}

    def complete(self, request):
        if not isinstance(request, dict) or any(not isinstance(request.get(k), str) for k in ("system", "prompt")):
            raise Problem("需要 system 和 prompt 两个文本字段。")
        if not request["prompt"].strip():
            raise Problem("请填写要发送的内容。")
        if not self.enabled:
            raise Problem("AI 服务未配置。请设置 ZHIYU_API_KEY 或检查 ZHIYU_BASE_URL 后重启。", 503)
        payload = {
            "model": self.model, "stream": False,
            "messages": [{"role": "system", "content": request["system"]},
                         {"role": "user", "content": request["prompt"]}],
        }
        if self.host == "api.deepseek.com":
            payload.update(thinking={"type": "disabled"}, max_tokens=16384)
        headers = {"Content-Type": "application/json"}
        if self._key:
            headers["Authorization"] = "Bearer " + self._key
        # http.client never follows provider redirects or forwards the key to a new host.
        client = (HTTPSConnection if self.https else HTTPConnection)(self.host, self.port, timeout=150)
        try:
            client.request("POST", self.path, json_bytes(payload), headers)
            response = client.getresponse()
            if response.status != 200:
                errors = {401: "模型服务未接受密钥。", 402: "模型账户余额不足。", 403: "模型服务拒绝访问。",
                          404: "请检查模型名称和服务地址。", 429: "模型请求过于频繁，请稍后重试。"}
                problem = Problem(errors.get(response.status,
                                             f"模型服务返回 HTTP {response.status}，请检查配置或稍后重试。"), 502)
                # 401/402/403 will not succeed on retry: generation stops immediately.
                problem.fatal = response.status in (401, 402, 403)
                raise problem
            raw = response.read(4 * MIB + 1)
            if len(raw) > 4 * MIB:
                raise Problem("模型回复过长，请缩小材料范围。", 502)
            choice = json.loads(raw)["choices"][0]
            if choice.get("finish_reason") == "length":
                raise Problem("模型回复被截断，请减少材料或题目数量后重试。", 502)
            text = choice["message"]["content"]
            if not isinstance(text, str) or not text.strip():
                raise Problem("模型没有返回有效文字，请重试。", 502)
            return {"text": text}
        except TimeoutError:
            raise Problem("模型响应超时，请缩小材料范围后重试。", 504)
        except (OSError, HTTPException):
            raise Problem("无法连接模型服务，请检查地址、网络或本地模型状态。", 502)
        except (KeyError, IndexError, ValueError, TypeError, AttributeError):
            raise Problem("模型回复格式不兼容，请检查服务是否支持 Chat Completions。", 502)
        finally:
            client.close()


class LocalHandler(BaseHTTPRequestHandler):
    timeout = 30

    def log_message(self, *args):
        # Avoid logging file names, prompts and provider errors.
        pass

    def reply(self, status, body, kind="application/json; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_error(self, code, message=None, explain=None):
        self.reply(code, json_bytes({"error": "请求格式或方法不受支持。"}))

    def check_origin(self):
        port = self.server.server_port
        allowed = {f"127.0.0.1:{port}", f"localhost:{port}"}
        hosts = self.headers.get_all("Host", [])
        if len(hosts) != 1 or hosts[0].lower() not in allowed:
            raise Problem("请通过本机服务地址访问。", 403)
        origins = self.headers.get_all("Origin", [])
        if origins and origins != ["http://" + hosts[0].lower()]:
            raise Problem("不允许跨站访问。", 403)
        if self.command in ("POST", "PUT", "PATCH", "DELETE") and \
                self.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin":
            raise Problem("不允许跨站提交。", 403)

    def static_file(self, path):
        decoded = unquote(path)
        if not decoded.startswith("/") or re.search(r"[:\\\x00-\x1f]", decoded):
            raise Problem("路径无效。", 404)
        parts = (decoded[1:] or "index.html").split("/")
        if any(not p or p.startswith(".") or p.endswith((" ", ".")) for p in parts):
            raise Problem("路径无效。", 404)
        root = PUBLIC.resolve()
        try:
            file = root.joinpath(*parts).resolve()
            if not file.is_relative_to(root) or not file.is_file():
                raise Problem("找不到文件。", 404)
            content = file.read_bytes()
        except (OSError, RuntimeError, ValueError):
            raise Problem("找不到文件。", 404)
        # Windows registry overrides can otherwise give .js or .css the wrong MIME type.
        known = {".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css"}
        kind = known.get(file.suffix.lower()) or mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        self.reply(200, content, kind + ("; charset=utf-8" if kind.startswith("text/") else ""))

    def read_body(self, expected, limit):
        if self.headers.get_content_type() != expected:
            raise Problem("提交的数据格式不正确。", 415)
        lengths = self.headers.get_all("Content-Length", [])
        if "Transfer-Encoding" in self.headers or len(lengths) != 1 or not re.fullmatch(r"\d{1,12}", lengths[0]):
            raise Problem("请求缺少有效的内容长度。", 411)
        size = int(lengths[0])
        if size > limit:
            raise Problem(f"本次提交不能超过 {limit // MIB} MiB。", 413)
        body = self.rfile.read(size)
        if len(body) != size:
            raise Problem("未收到完整内容，请重试。")
        return body

    def api_json(self, limit=MIB):
        body = self.read_body("application/json", limit)
        return json.loads(body.decode("utf-8"))

    def require_course(self, course_id):
        if not self.server.store.course_exists(course_id):
            raise Problem("课程不存在。", 404)

    def post(self, url):
        path = url.path
        if path == "/api/parse":
            slots = PARSE_SLOTS
            if not slots.acquire(blocking=False):
                raise Problem("当前任务较多，请稍后再试。", 429)
            try:
                name = parse_qs(url.query, max_num_fields=8).get("name", [""])[0]
                if not name.strip():
                    raise Problem("请提供文件名。")
                return parse_material(name, self.read_body("application/octet-stream", MAX_UPLOAD))
            finally:
                slots.release()
        if path == "/api/ai":
            if not AI_SLOTS.acquire(blocking=False):
                raise Problem("当前任务较多，请稍后再试。", 429)
            try:
                return self.server.ai.complete(self.api_json(MIB))
            finally:
                AI_SLOTS.release()
        service = self.server
        if path == "/api/courses":
            return service.store.create_course(self.api_json(MIB))
        if path == "/api/migrate":
            data = self.api_json(BACKUP_LIMIT)
            if service.store.has_courses():
                raise Problem("服务端已有课程，无需再迁移。", 409)
            return service.store.migrate_v1(data)
        if path == "/api/backup/import":
            return service.store.import_backup(self.api_json(BACKUP_LIMIT))
        match = re.fullmatch(r"/api/courses/([^/]+)/sources", path)
        if match:
            course_id = unquote(match.group(1))
            self.require_course(course_id)
            return service.store.add_source(course_id, self.api_json(SOURCE_LIMIT))
        match = re.fullmatch(r"/api/courses/([^/]+)/review", path)
        if match:
            course_id = unquote(match.group(1))
            self.require_course(course_id)
            return service.store.record_review(course_id, self.api_json(MIB))
        match = re.fullmatch(r"/api/courses/([^/]+)/generate", path)
        if match:
            course_id = unquote(match.group(1))
            self.require_course(course_id)
            body = self.api_json(MIB)
            if not isinstance(body, dict):
                raise Problem("请求格式不正确。")
            try:
                return service.generator.create_job(course_id, bool(body.get("force")))
            except generation.ModelUnavailable as exc:
                raise Problem(str(exc), 503)
        match = re.fullmatch(r"/api/courses/([^/]+)/generation/rollback", path)
        if match:
            course_id = unquote(match.group(1))
            self.require_course(course_id)
            self.api_json(MIB)
            return service.store.restore_ai_version(course_id)
        match = re.fullmatch(r"/api/generation/([^/]+)/cancel", path)
        if match:
            job_id = unquote(match.group(1))
            self.api_json(MIB)
            state = service.generator.cancel(job_id)
            if state is None:
                raise Problem("生成任务不存在。", 404)
            return state
        raise Problem("接口不存在。", 404)

    def get(self, url):
        service = self.server
        path = url.path
        if path == "/api/status":
            return service.ai.status()
        if path == "/api/workspace":
            return service.store.workspace()
        if path == "/api/backup":
            return service.store.export_backup()
        match = re.fullmatch(r"/api/courses/([^/]+)/generation", path)
        if match:
            course_id = unquote(match.group(1))
            self.require_course(course_id)
            return service.generator.state_for_course(course_id)
        if path.startswith("/api/"):
            raise Problem("接口不存在。", 404)
        return self.static_file(path)

    def put(self, url):
        if url.path == "/api/profile":
            data = self.api_json(MIB)
            if not isinstance(data, dict):
                raise Problem("请求格式不正确。")
            return {"name": self.server.store.set_name(data.get("name"))}
        raise Problem("接口不存在。", 404)

    def patch(self, url):
        path = url.path
        match = re.fullmatch(r"/api/courses/([^/]+)", path)
        if match:
            course_id = unquote(match.group(1))
            self.require_course(course_id)
            return self.server.store.update_course(course_id, self.api_json(MIB))
        match = re.fullmatch(r"/api/points/([^/]+)", path)
        if match:
            point_id = unquote(match.group(1))
            return self.server.store.update_point(point_id, self.api_json(MIB))
        raise Problem("接口不存在。", 404)

    def delete(self, url):
        match = re.fullmatch(r"/api/courses/([^/]+)", url.path)
        if match:
            course_id = unquote(match.group(1))
            if not self.server.store.delete_course(course_id):
                raise Problem("课程不存在。", 404)
            return {"ok": True}
        raise Problem("接口不存在。", 404)

    def dispatch(self):
        try:
            self.check_origin()
            url = urlsplit(self.path)
            if url.scheme or url.netloc:
                raise Problem("请求路径无效。")
            methods = {"POST": self.post, "PUT": self.put, "PATCH": self.patch, "DELETE": self.delete,
                       "GET": self.get, "HEAD": self.get}
            handler = methods.get(self.command)
            if handler is None:
                raise Problem("请求格式或方法不受支持。", 405)
            result = handler(url)
            if result is not None:
                self.reply(200, json_bytes(result))
        except Problem as exc:
            self.reply(exc.status, json_bytes({"error": str(exc)}))
        except storage.ValidationError as exc:
            self.reply(400, json_bytes({"error": str(exc)}))
        except (ValueError, RecursionError):
            self.reply(400, json_bytes({"error": "请求格式不正确，请检查文件名或 JSON 内容。"}))
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        except TimeoutError:
            self.reply(408, json_bytes({"error": "接收请求超时，请重试。"}))
        except Exception:
            self.reply(500, json_bytes({"error": "本机服务处理失败，请稍后重试。"}))

    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = dispatch


class LocalServer(ThreadingHTTPServer):
    # Windows SO_REUSEADDR can allow two apps to bind the same port.
    allow_reuse_address = sys.platform != "win32"


def create_server(port=8765, ai=None, store=None, provider=None):
    server = LocalServer(("127.0.0.1", port), LocalHandler)
    server.ai = ai if ai is not None else AIConfig()
    server.store = store if store is not None else storage.Store()
    server.generator = generation.Generator(server.store, server.ai, provider=provider)
    server.generator.resume()
    return server


def serve(server, open_browser=False):
    with server:
        address = f"http://127.0.0.1:{server.server_port}/"
        print(f"知屿已启动  {address}\n使用期间请保留此窗口。按 Ctrl+C 退出。", flush=True)
        if open_browser:
            try:
                if not webbrowser.open(address):
                    print("请复制上方地址，在浏览器中打开。")
            except (OSError, webbrowser.Error):
                print("请复制上方地址，在浏览器中打开。")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


def main():
    parser = argparse.ArgumentParser(description="启动本机复习网页")
    parser.add_argument("--port", type=int, default=8765, help="端口号，默认 8765")
    parser.add_argument("--open", action="store_true", help="启动时打开浏览器")
    args = parser.parse_args()
    try:
        server = create_server(args.port)
    except (OSError, OverflowError):
        parser.error("端口不可用，可能已启动。请检查端口号或使用 --port 8766。")
    serve(server, args.open)


if __name__ == "__main__":
    if sys.argv[1:] == ["--pdf-worker"]:
        pdf_worker()
    else:
        main()
