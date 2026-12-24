"""End-to-end check for source fragments and cross-course threads.

Usage (from the repo root):
    python java/tools/walkthrough/fragments_walkthrough.py

Starts the jar with a temporary data directory, seeds two courses through the
HTTP API, then drives the real UI in headless Edge: select a repeated sentence,
capture it, verify the exact original offset, edit notes/tags, capture a second
course's fragment, create a cross-course thread, search, reload a deep link and
check the mobile layout. Never touches the user's real workspace.
"""

import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from walkthrough import EDGE, ROOT, WS, free_port, wait_http  # noqa: E402

BASE = ""
JAVA = "C:/jdk-21/bin/java" if Path("C:/jdk-21/bin/java").exists() else "java"
SHOTS = Path(tempfile.gettempdir()) / "zhiyu-fragment-shots"

TEXT_A = ("机会成本是选择时放弃的最佳替代方案的价值。沉没成本是已经发生且无法收回的成本。"
          "复习时，机会成本是选择时放弃的最佳替代方案的价值，关键在于被放弃的替代方案。")
QUOTE_A = "机会成本是选择时放弃的最佳替代方案的价值"
TEXT_B = "边际效用是消费者每多消费一单位商品所增加的满足感。边际效用递减规律说明，随着消费增加，新增的满足感会下降。"
QUOTE_B = "边际效用是消费者每多消费一单位商品所增加的满足感。"

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

procs = []
data_dir = None
edge_profile = None
checks = []


def check(name, ok, detail=""):
    checks.append((name, bool(ok), detail))
    print(("PASS  " if ok else "FAIL  ") + name + (("  :: " + str(detail)[:400]) if detail else ""), flush=True)
    if not ok:
        raise AssertionError(name)


def cleanup():
    for proc in reversed(procs):
        try:
            if isinstance(proc, WS):
                proc.sock.close()
            else:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except Exception:
                    proc.kill()
        except Exception:
            pass
    for directory in (edge_profile, data_dir):
        if directory:
            try:
                shutil.rmtree(directory, ignore_errors=True)
            except Exception:
                pass


def api(method, path, body=None):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as out:
            return json.loads(out.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code} {method} {path}: {e.read().decode('utf-8')[:300]}") from e


def make_course(name, source_id, text):
    course = api("POST", "/api/courses", {"name": name, "cover": 1, "exam": "2026-12-30",
                                           "goal": 80, "minutes": 30})
    cid = course["id"]
    api("POST", f"/api/courses/{cid}/sources", {
        "source": {"id": source_id, "name": source_id + ".md", "type": "notes",
                   "pages": [{"label": "第 1 页", "text": text}]},
        "cards": [], "sourceOnly": True,
    })
    return cid


def main():
    global BASE, data_dir, edge_profile
    jar = ROOT / "java" / "target" / "zhiyu.jar"
    if not jar.exists():
        raise SystemExit("jar missing: run mvn -f java/pom.xml package first")
    app_port = free_port()
    cdp_port = free_port()
    BASE = f"http://127.0.0.1:{app_port}"
    data_dir = tempfile.mkdtemp(prefix="zhiyu-frag-data-")
    edge_profile = tempfile.mkdtemp(prefix="zhiyu-frag-edge-")
    SHOTS.mkdir(exist_ok=True)

    env = dict(os.environ)
    env.update({"PORT": str(app_port), "ZHIYU_DATA_DIR": data_dir})
    procs.append(subprocess.Popen([JAVA, "-jar", str(jar)], cwd=str(ROOT), env=env,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    check("jar starts", wait_http(BASE + "/api/status", 30))
    cid_a = make_course("经济学", "s1", TEXT_A)
    cid_b = make_course("微观经济学", "s2", TEXT_B)

    procs.append(subprocess.Popen([
        EDGE, "--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions",
        f"--remote-debugging-port={cdp_port}", f"--user-data-dir={edge_profile}",
        "--window-size=1380,1000",
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    check("edge starts", wait_http(f"http://127.0.0.1:{cdp_port}/json/list", 20))
    targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{cdp_port}/json/list").read())
    target = next(t for t in targets if t["type"] == "page")
    ws = WS(target["webSocketDebuggerUrl"])
    procs.append(ws)
    ws.call("Page.enable")
    ws.call("Runtime.enable")
    ws.call("Log.enable")

    def ev(expression, wait=0.0):
        if wait:
            ws.drain(wait)
        return ws.evaluate(expression)

    def shot(name):
        png = base64.b64decode(ws.call("Page.captureScreenshot", {"format": "png"})["data"])
        (SHOTS / (name + ".png")).write_bytes(png)

    def wait_for(expression, seconds=8):
        deadline = time.time() + seconds
        while time.time() < deadline:
            try:
                if ev(expression):
                    return True
            except Exception:
                pass
            ws.drain(0.2)
        return False

    def select_quote(quote, last=False):
        return ev(f"""(()=>{{
          const art=document.querySelector('#modal .original');
          const node=art.firstChild, q={json.dumps(quote, ensure_ascii=False)};
          const start={ 'art.textContent.lastIndexOf(q)' if last else 'art.textContent.indexOf(q)' };
          if(start<0||!node.nodeValue.includes(q))return {{ok:false,start}};
          const range=document.createRange();range.setStart(node,start);range.setEnd(node,start+q.length);
          const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
          document.dispatchEvent(new Event('selectionchange'));
          return {{ok:true,start,text:sel.toString()}};
        }})()""")

    def close_modal():
        ev("document.querySelector('#modal button[data-do=\"close\"]')?.click();1")
        wait_for("!document.querySelector('#modal').open", 2)

    def open_course_sources(cid):
        ev(f"navigate('course/'+{json.dumps(cid)});1")
        wait_for("!!document.querySelector('button[data-key=\"sources\"]')", 5)
        ev("document.querySelector('button[data-key=\"sources\"]').click();1")
        wait_for("!!document.querySelector('button[data-do=\"read\"]')", 5)
        ev("document.querySelector('button[data-do=\"read\"]').click();1")
        wait_for("!!document.querySelector('#modal .original')", 5)

    try:
        ws.call("Page.navigate", {"url": BASE + "/#course/" + cid_a})
        ws.drain(3)
        check("app loaded with real courses", wait_for(
            "typeof state!=='undefined' && state.courses.length===2", 10),
              ev("typeof state!=='undefined' ? JSON.stringify(state.courses.map(c=>c.name)) : 'no state'"))
        check("sidebar has 线索 entry", "线索" in (ev("document.querySelector('.rail nav')?.innerText || ''") or ""))
        check("no sampled courses injected", ev("state.courses.every(c=>c.sample==null)"))

        # First fragment: pick the *second* occurrence of a repeated sentence.
        open_course_sources(cid_a)
        check("source modal opens", bool(ev("!!document.querySelector('#modal .original')")))
        picked = select_quote(QUOTE_A, last=True)
        check("repeated sentence selected", picked and picked.get("ok") and picked.get("text") == QUOTE_A, picked)
        check("selection bar appears", wait_for("!document.querySelector('#fragment-draft').hidden", 3))
        check("selection preview is exact", ev("document.querySelector('.selection-preview').textContent") == QUOTE_A)
        shot("01-source-selection")
        ev("document.querySelector('button[data-do=\"capture-fragment\"]').click();1")
        check("fragment saved only once", wait_for("state.fragments && state.fragments.length===1", 6),
              ev("JSON.stringify(state.fragments)"))
        saved_a = ev("state.fragments[0]")
        check("saved quote is exact", saved_a and saved_a.get("quote") == QUOTE_A, saved_a)
        check("saved offset points to second occurrence", saved_a and saved_a.get("start") == picked.get("start"),
              ((saved_a or {}).get("start"), picked))
        check("selection bar hides after capture", ev("document.querySelector('#fragment-draft').hidden") is True)
        close_modal()

        ev("document.querySelector('button[data-key=\"fragments\"]').click();1")
        check("fragments tab shows card", wait_for("!!document.querySelector('.fragment-card')", 5))
        check("fragment tab count is 1", "碎片 (1)" in (ev("document.querySelector('.tabs')?.innerText || ''") or ""),
              ev("document.querySelector('.tabs')?.innerText"))
        ev("document.querySelector('.fragment-card button[data-do=\"fragment-source\"]').click();1")
        check("fragment returns to its original", wait_for("!!document.querySelector('#modal .original mark')", 4))
        back_start = ev("(()=>{const a=document.querySelector('#modal .original');const m=a.querySelector('mark');"
                        "const r=document.createRange();r.selectNodeContents(a);r.setEndBefore(m);return r.toString().length})()")
        check("returned mark uses exact repeat offset", back_start == picked.get("start"),
              (back_start, picked.get("start")))
        shot("02-return-to-source")
        close_modal()

        # Edit note/tags.
        ev("document.querySelector('button[data-do=\"edit-fragment\"]').click();1")
        check("fragment editor opens", wait_for("!!document.querySelector('#fragment-form')", 3))
        ev("document.querySelector('#fragment-note').value='先理解被放弃的机会';"
           "document.querySelector('#fragment-tags').value='成本，重点';"
           "document.querySelector('#fragment-form').requestSubmit();1")
        check("fragment note/tags persist", wait_for(
            "state.fragments[0].note==='先理解被放弃的机会' && state.fragments[0].tags.join('|')==='成本|重点'", 5),
            ev("JSON.stringify(state.fragments[0])"))
        check("edited note is rendered", "先理解被放弃的机会" in (ev("document.querySelector('.fragment-card')?.innerText || ''") or ""))

        # Second fragment in another course, captured through the same UI.
        open_course_sources(cid_b)
        picked_b = select_quote(QUOTE_B)
        check("second course quote selected", picked_b and picked_b.get("ok"), picked_b)
        check("second selection bar appears", wait_for("!document.querySelector('#fragment-draft').hidden", 3))
        ev("document.querySelector('button[data-do=\"capture-fragment\"]').click();1")
        check("two fragments across courses", wait_for("state.fragments.length===2", 6),
              ev("JSON.stringify(state.fragments.map(f=>f.quote))"))
        close_modal()

        # Thread: create from both courses' fragments via the real picker.
        ev("navigate('threads');1")
        wait_for("!!document.querySelector('button[data-do=\"new-thread\"]')", 5)
        check("threads page explains empty state", "还没有线索" in (ev("document.querySelector('#app').innerText") or ""))
        ev("document.querySelector('button[data-do=\"new-thread\"]').click();1")
        check("thread editor opens", wait_for("!!document.querySelector('#thread-form')", 3))
        ev("document.querySelector('#thread-title').value='成本与效用';"
           "document.querySelector('#thread-note').value='先有选择，再有感受';1")
        clicked = ev(f"""(()=>{{
          const rows=[...document.querySelectorAll('.thread-pick-row')];
          for(const quote of [{json.dumps(QUOTE_B, ensure_ascii=False)},{json.dumps(QUOTE_A, ensure_ascii=False)}]){{
            const row=rows.find(r=>r.textContent.includes(quote));
            if(!row)return {{ok:false,rows:rows.length}};
            row.querySelector('input').click();
          }}
          return {{ok:true,rows:rows.length,count:document.querySelector('#thread-count').textContent}};
        }})()""")
        check("both fragments selected in thread editor", clicked and clicked.get("ok") and clicked.get("count") == "2 条",
              clicked)
        check("thread editor order list has both", ev("document.querySelectorAll('#thread-order .thread-order-row').length") == 2)
        shot("03-thread-editor")
        ev("document.querySelector('#thread-form button[type=\"submit\"]').click();1")
        check("thread saved", wait_for("state.threads && state.threads.length===1", 6),
              ev("JSON.stringify(state.threads)"))
        thread = ev("state.threads[0]")
        check("thread holds the two fragment ids", thread and len(thread.get("fragmentIds", [])) == 2, thread)
        check("thread is cross-course", thread and set(thread.get("fragmentIds", [])) ==
              {ev("state.fragments[0].id"), ev("state.fragments[1].id")}, thread)
        check("thread list shows both courses", wait_for(
            "(document.querySelector('.thread-card')?.innerText || '').includes('来自 2 门课程')", 3),
            ev("document.querySelector('.thread-card')?.innerText"))
        ev("document.querySelector('.thread-card button[data-do=\"open-thread\"]').click();1")
        check("thread detail chain shows 2 fragments", wait_for("document.querySelectorAll('#modal .chain-item').length===2", 3))
        shot("04-thread-detail")
        close_modal()

        # Global search reaches fragments and threads.
        ev("searchAll();1")
        check("search dialog opens", wait_for("!!document.querySelector('#omni-query')", 2))
        ev("(()=>{const f=document.querySelector('#omni-query');f.value='成本与效用';"
           "f.dispatchEvent(new Event('input',{bubbles:true}));})();1")
        check("search finds the thread", wait_for("!!document.querySelector('#results button[data-do=\"open-thread\"]')", 3))
        ev("(()=>{const f=document.querySelector('#omni-query');f.value='边际效用';"
           "f.dispatchEvent(new Event('input',{bubbles:true}));})();1")
        check("search finds the fragment", wait_for("!!document.querySelector('#results button[data-do=\"fragment-source\"]')", 3))
        ev("document.querySelector('#results button[data-do=\"fragment-source\"]').click();1")
        check("search result returns to source", wait_for("!!document.querySelector('#modal .original mark')", 4))
        close_modal()

        # Deep link survives a full reload.
        ws.call("Page.navigate", {"url": BASE + "/#course/" + cid_a + "/fragments"})
        ws.drain(3)
        check("fragments deep link reloads", wait_for(
            "ui.panel==='fragments' && document.querySelectorAll('.fragment-card').length===1", 8),
            ev("typeof ui!=='undefined' ? JSON.stringify({panel:ui.panel,cards:document.querySelectorAll('.fragment-card').length}) : 'no ui'"))
        shot("05-fragments-desktop")

        # Mobile layout remains contained.
        ws.call("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 2,
                                                        "mobile": True})
        ev("navigate('threads');1")
        wait_for("!!document.querySelector('.thread-card')", 5)
        width = ev("document.documentElement.scrollWidth")
        check("threads fit a 390px viewport", width is not None and width <= 392, width)
        shot("06-threads-mobile")
        ev(f"navigate('course/'+{json.dumps(cid_a)}+'/fragments');1")
        check("mobile fragments still render", wait_for("!!document.querySelector('.fragment-card')", 5))
        width = ev("document.documentElement.scrollWidth")
        check("fragments fit a 390px viewport", width is not None and width <= 392, width)
        shot("07-fragments-mobile")

        check("no browser console errors", not ws.errors, ws.errors[:5])
        print("ALL PASS")
    finally:
        cleanup()


if __name__ == "__main__":
    main()
