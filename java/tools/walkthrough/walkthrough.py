"""Headless browser walkthrough for the Java jar (task 5.1).

Usage (from the repo root):
    python java/tools/walkthrough/walkthrough.py

Starts: fake LLM (node), zhiyu jar (java) with a fresh temp data dir, Edge in
headless CDP mode; drives the real UI end to end and fails on any JS console
error. Prints PASS lines; exits non-zero on the first failure.
"""

import base64
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_http(url, timeout=20):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            urllib.request.urlopen(url, timeout=1).read()
            return True
        except Exception:
            time.sleep(0.2)
    return False


class WS:
    def __init__(self, url):
        rest = url[len("ws://"):]
        hostport, path = rest.split("/", 1)
        host, port = hostport.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=30)
        key = base64.b64encode(os.urandom(16)).decode()
        handshake = (f"GET /{path} HTTP/1.1\r\nHost: {hostport}\r\nUpgrade: websocket\r\n"
                     f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n")
        self.sock.sendall(handshake.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(4096)
        head, self.rest = buf.split(b"\r\n\r\n", 1)
        assert b"101" in head.split(b"\r\n")[0], head
        self.next_id = 0
        self.errors = []

    def _read(self, n):
        while len(self.rest) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise RuntimeError("closed")
            self.rest += chunk
        data, self.rest = self.rest[:n], self.rest[n:]
        return data

    def _recv_frame(self):
        b0, b1 = self._read(2)
        fin, opcode = b0 & 0x80, b0 & 0x0F
        length = b1 & 0x7F
        if length == 126:
            length = struct.unpack(">H", self._read(2))[0]
        elif length == 127:
            length = struct.unpack(">Q", self._read(8))[0]
        payload = self._read(length)
        return fin, opcode, payload

    def call(self, method, params=None, timeout=30):
        self.next_id += 1
        mid = self.next_id
        payload = json.dumps({"id": mid, "method": method, "params": params or {}}).encode()
        mask = os.urandom(4)
        header = bytearray([0x81])
        n = len(payload)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", n)
        header += mask
        self.sock.sendall(bytes(header) + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))
        deadline = time.time() + timeout
        self.sock.settimeout(max(0.5, deadline - time.time()))
        while time.time() < deadline:
            try:
                _, opcode, data = self._recv_frame()
            except (TimeoutError, socket.timeout):
                break
            if opcode == 0x9:
                continue
            if opcode != 0x1:
                continue
            msg = json.loads(data.decode("utf-8", "replace"))
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})
            self._note(msg)
        raise TimeoutError(method)

    def drain(self, seconds):
        self.sock.settimeout(seconds)
        end = time.time() + seconds
        while time.time() < end:
            try:
                _, opcode, data = self._recv_frame()
            except (TimeoutError, socket.timeout, OSError):
                break
            if opcode == 0x1:
                try:
                    self._note(json.loads(data.decode("utf-8", "replace")))
                except ValueError:
                    pass

    def _note(self, msg):
        m = msg.get("method")
        if m == "Runtime.exceptionThrown":
            self.errors.append("EXCEPTION " + json.dumps(msg["params"], ensure_ascii=False)[:400])
        elif m == "Log.entryAdded":
            e = msg["params"]["entry"]
            if e.get("level") == "error" and "favicon" not in e.get("url", ""):
                self.errors.append("LOG " + str(e.get("text"))[:200] + " " + str(e.get("url"))[-60:])
        elif m == "Runtime.consoleAPICalled" and msg["params"].get("type") == "error":
            self.errors.append("CONSOLE " + json.dumps(msg["params"].get("args", []), ensure_ascii=False)[:200])

    def evaluate(self, expression, await_promise=True):
        result = self.call("Runtime.evaluate", {
            "expression": expression, "returnByValue": True, "awaitPromise": await_promise})
        if "exceptionDetails" in result:
            raise RuntimeError("JS: " + json.dumps(result["exceptionDetails"], ensure_ascii=False)[:400])
        return result.get("result", {}).get("value")


def check(name, condition, detail=""):
    print(("PASS " if condition else "FAIL ") + name + ("" if condition else " :: " + str(detail)[:300]))
    if not condition:
        cleanup()
        sys.exit(1)


procs = []


def cleanup():
    for p in procs:
        try:
            p.terminate()
            p.wait(timeout=5)
        except Exception:
            try:
                p.kill()
            except Exception:
                pass


def main():
    jar = ROOT / "java" / "target" / "zhiyu.jar"
    check("jar built", jar.exists(), "run: mvn -f java/pom.xml package")

    llm_port, app_port, cdp_port = free_port(), free_port(), free_port()
    data_dir = tempfile.mkdtemp(prefix="zhiyu-walk")
    edge_profile = tempfile.mkdtemp(prefix="zhiyu-edge")

    procs.append(subprocess.Popen(["node", str(ROOT / "java" / "tools" / "walkthrough" / "fake_llm.js"),
                                   str(llm_port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    check("fake llm up", wait_http(f"http://127.0.0.1:{llm_port}/docs/nonexistent"))

    env = dict(os.environ)
    env.update({"PORT": str(app_port), "ZHIYU_DATA_DIR": data_dir,
                "ZHIYU_BASE_URL": f"http://127.0.0.1:{llm_port}/v1", "ZHIYU_MODEL": "fake-study-model"})
    procs.append(subprocess.Popen(["java", "-jar", str(jar)], env=env,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    base = f"http://127.0.0.1:{app_port}"
    check("jar up", wait_http(base + "/api/status"))

    procs.append(subprocess.Popen([EDGE, "--headless=new", "--disable-gpu", "--no-first-run",
                                   f"--remote-debugging-port={cdp_port}", f"--user-data-dir={edge_profile}"],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    check("edge up", wait_http(f"http://127.0.0.1:{cdp_port}/json/list"))
    targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{cdp_port}/json/list").read())
    page = next(t for t in targets if t["type"] == "page")
    ws = WS(page["webSocketDebuggerUrl"])
    procs.append(ws)
    ws.call("Page.enable")
    ws.call("Runtime.enable")
    ws.call("Log.enable")

    def ev(expr, wait=0.0):
        if wait:
            ws.drain(wait)
        return ws.evaluate(expr)

    ws.call("Page.navigate", {"url": base + "/"})
    ws.drain(4)
    check("home renders", (ev("document.title") or "").startswith("学习首页"), ev("document.title"))
    ev("location.hash='home'; 'x'", 1)
    courses = ev("state.courses.map(c=>c.name)")
    check("samples seeded", courses == ["航海英语", "高等数学", "管理学原理"], courses)

    # paste import
    ev("importDialog(true)", 1)
    ev("(()=>{const t=document.querySelector('#notes');t.value='机会成本是做出选择时所放弃的最佳替代方案的价值。\\n"
       "沉没成本是已经发生且无法收回的成本，不应影响当前决策。\\n边际成本是增加一单位产量所增加的总成本。';"
       "t.dispatchEvent(new Event('input',{bubbles:true}));"
       "document.querySelector('#courseName').value='走查课';})()")
    ev("document.querySelector('#generate').click()", 1)
    for _ in range(60):
        ws.drain(0.5)
        if ev("current() && current().name") == "走查课":
            break
    check("imported", ev("current() && current().name") == "走查课",
          (ev("document.querySelector('#importError') && document.querySelector('#importError').textContent")
           or ev("current() && current().name")))
    check("local points", len(ev("current().points") or []) >= 1)

    # AI generate via the real /api/ai -> node fake
    ev("startGeneration(current())", 1)
    for _ in range(80):
        ws.drain(0.5)
        status = ev("genJob && genJob.status")
        if status in ("done", "failed", "cancelled"):
            break
    check("generation done", status == "done", ev("JSON.stringify(genJob && {status:genJob.status,error:genJob.error})"))
    check("progress panel", "已完成" in (ev("document.querySelector('#gen-panel') && document.querySelector('#gen-panel').innerText") or ""))
    ws.call("Page.navigate", {"url": base + "/#course/" + ev("current().id")})
    ws.drain(2)
    origins = ev("current().points.map(p=>p.origin)")
    check("badges local+ai", "ai" in origins and "local" in origins, origins)
    ev("(()=>{const d=[...document.querySelectorAll('#points details')].find(x=>x.innerText.includes('AI 生成'));"
       "d.open=true;})()")
    detail_text = ev("(()=>{const d=[...document.querySelectorAll('#points details')].find(x=>x.innerText.includes('AI 生成'));"
                     "return d.querySelector('.detail-body').innerText})()")
    for section in ("讲解", "例子", "常见误区", "考点依据", "题目", "闪卡"):
        check("detail has " + section, section in detail_text, detail_text[:200])
    types = ev("current().points.filter(p=>p.origin==='ai').flatMap(p=>p.questions.map(q=>q.type)).sort()")
    check("question types", types == ["judge"] * 3 + ["multi"] * 3 + ["short"] * 3 + ["single"] * 3, types)
    check("ai points count", len(types) == 12)

    # practice: 多选 + 简答自评
    ev("launchTypeStudy(current(),'multi')", 1)
    check("multi quiz open", ev("!!document.querySelector('.quiz .panel')"))
    # each click redraws the list, so re-query between clicks
    for k in range(4):
        ev(f"(()=>{{const s=practice.items[practice.i];"
           f"if(s.q.answer.includes(s.choices[{k}]) && !(s.picked&&s.picked.has({k})))"
           f"{{document.querySelectorAll('.option')[{k}].click();return 1}}return 0}})()", 0.4)
    ev("document.querySelector('button[data-do=\"submit\"]').click()", 0.6)
    check("multi correct", "回答正确" in (ev("document.querySelector('.quiz .panel').innerText") or ""))
    ev("document.querySelector('button[data-do=\"exit\"]').click()", 1)
    ev("launchTypeStudy(current(),'short')", 1)
    ev("document.querySelector('button[data-do=\"flip\"]').click()", 0.5)
    revealed = ev("document.querySelector('.quiz .panel').innerText")
    check("short shows key points", "得分要点" in revealed, revealed[:200])
    ev("document.querySelector('button[data-do=\"knew\"]').click()", 0.8)
    ws.call("Page.navigate", {"url": base + "/#course/" + ev("current().id")})
    ws.drain(2)
    check("progress persisted", any(p.get("track") for p in ev("current().points")))

    # cached rerun + rollback button
    ev("startGeneration(current())", 1)
    for _ in range(60):
        ws.drain(0.5)
        if ev("genJob && genJob.status") == "done" and ev("genJob && genJob.cached"):
            break
    check("cached rerun", bool(ev("genJob && genJob.cached && genJob.modelCalls===0")),
          ev("JSON.stringify(genJob && {calls:genJob.modelCalls,cached:genJob.cached})"))
    check("rollback button", bool(ev("!!document.querySelector('button[data-do=\"gen-rollback\"]')")))
    ev("rollbackGeneration(current())", 0.8)
    ev("document.querySelector('#yes') && document.querySelector('#yes').click()", 2)
    check("after rollback still has ai", "ai" in (ev("current().points.map(p=>p.origin)") or []))

    # backup export/import via the frontend service worker of routes
    same = ev("(async()=>{const exp=await apiGet('/api/backup');const back=await api('/api/backup/import',exp);"
              "return back.courses.length===state.courses.length})()", 2)
    check("backup roundtrip", bool(same))

    # reload persistence
    ws.call("Page.navigate", {"url": base + "/#home"})
    ws.drain(3)
    check("persisted after reload", "走查课" in (ev("[...document.querySelectorAll('.course .course-meta h3, .course h3')].map(h=>h.textContent)") or []))

    check("no console errors", not ws.errors, ws.errors[:5])
    print("ALL PASS")
    cleanup()


if __name__ == "__main__":
    main()
