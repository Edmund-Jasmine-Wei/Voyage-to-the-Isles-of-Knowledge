"""Capture page screenshots of the running site for the design/UX audit."""
import base64
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from walkthrough import WS, wait_http, free_port
import subprocess
import tempfile
import os

OUT = Path(tempfile.gettempdir()) / "zhiyu-shots"
OUT.mkdir(exist_ok=True)
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

port = free_port()
profile = tempfile.mkdtemp(prefix="zhiyu-shot-edge")
proc = subprocess.Popen([EDGE, "--headless=new", "--disable-gpu", "--no-first-run",
                         f"--remote-debugging-port={port}", f"--user-data-dir={profile}",
                         "--window-size=1380,900"],
                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
if not wait_http(f"http://127.0.0.1:{port}/json/list", 15):
    print("edge failed")
    sys.exit(1)
import urllib.request
targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list").read())
page = next(t for t in targets if t["type"] == "page")
ws = WS(page["webSocketDebuggerUrl"])
ws.call("Page.enable")
ws.call("Runtime.enable")


def shot(name, url=None, wait=1.2, script=None, width=1380, height=900):
    if width:
        ws.call("Emulation.setDeviceMetricsOverride",
                {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": False})
    if url:
        ws.call("Page.navigate", {"url": url})
        ws.drain(wait)
    if script:
        ws.evaluate("(async()=>{" + script + "})()", True)
        ws.drain(1.0)
    ws.drain(0.3)
    data = ws.call("Page.captureScreenshot", {"format": "png"})["data"]
    path = OUT / f"{name}.png"
    path.write_bytes(base64.b64decode(data))
    print("saved", path)


base = "http://127.0.0.1:8765/"
shot("01-home", base, 3)
course_id = ws.evaluate("(state.courses[0]||{}).id") or ""
# prefer a real imported course over samples
real = ws.evaluate("(state.courses.find(c=>c.sample==null)||{}).id") or course_id
shot("02-course", base + "#course/" + real, 2)
shot("03-course-detail-open", None, 0, script="document.querySelector('#points details').open=true;"
     "document.querySelector('#points details').scrollIntoView({block:'start'});")
shot("04-practice", base + "#home", 2, script="launchStudy(getCourse('%s'),'mix')" % real)
shot("05-practice-answer", None, 0, script="""
const s=practice.items[practice.i];
if(s.format==='flash')document.querySelector('button[data-do="flip"]').click();
else if(s.format==='choice'){const btns=[...document.querySelectorAll('.option')];const ans=s.q? (Array.isArray(s.q.answer)?s.q.answer:[s.q.answer]):[s.p.key];
  btns.find(b=>ans.some(a=>b.innerText.slice(1).trim()===a))?.click()||btns[0].click();
  document.querySelector('button[data-do="submit"]').click();}
else if(s.format==='fill'){document.querySelector('#fill').value='x';document.querySelector('button[data-do="submit"]').click();}
else {document.querySelector('button[data-do="flip"]').click();}
""")
shot("06-plan", base + "#plan", 2)
shot("07-wrong", base + "#wrong", 2)
shot("08-shelf", base + "#shelf", 2)
shot("09-settings", base + "#home", 2, script="settings()")
shot("10-tutor", base + "#home", 2, script="openTutor()")
shot("11-import", base + "#home", 2, script="importDialog()")
shot("12-mobile-home", base, 3, width=390, height=844)
shot("13-mobile-course", None, 0.5, script="location.hash='course/%s'" % real, width=390, height=844)
proc.terminate()
print("DONE", sorted(p.name for p in OUT.glob("*.png")))
