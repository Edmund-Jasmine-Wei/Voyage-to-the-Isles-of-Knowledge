"""练习三室只读门禁：进室渲染、JS 报错、390 溢出（含 shadow 室内层）。

三室渲染在 shadowRoot 里，正文长度与溢出必须穿透 shadow 判断。
前提：服务在跑（ZHIYU_BASE 可覆盖）。用法：python java/tools/walkthrough/practice_probe.py
只点开不作答不提交，不写练习记录。
"""
import json, os, subprocess, sys, tempfile, time, urllib.request, base64
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from walkthrough import WS, free_port, wait_http, EDGE
BASE=os.environ.get("ZHIYU_BASE","http://127.0.0.1:8765"); OUT=Path(tempfile.gettempdir())/"zhiyu-tour"; OUT.mkdir(exist_ok=True)
issues=[]
def note(w,m): issues.append(f"[{w}] {m}"); print("ISSUE",w,"::",m,flush=True)
w=json.loads(urllib.request.urlopen(BASE+"/api/workspace",timeout=20).read().decode())
cid=next(c["id"] for c in w["courses"] if c.get("points"))
cdp=free_port()
edge=subprocess.Popen([EDGE,"--headless=new",f"--remote-debugging-port={cdp}",f"--user-data-dir={tempfile.mkdtemp()}","--disable-gpu","--no-first-run","about:blank"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
    assert wait_http(f"http://127.0.0.1:{cdp}/json/version",timeout=25)
    t=json.loads(urllib.request.urlopen(f"http://127.0.0.1:{cdp}/json/list").read())
    ws=WS(next(x for x in t if x["type"]=="page")["webSocketDebuggerUrl"])
    ws.call("Page.enable"); ws.call("Runtime.enable")
    def ev(e):
        r=ws.call("Runtime.evaluate",{"expression":e,"returnByValue":True,"awaitPromise":True},timeout=40)
        if r.get("exceptionDetails"): return {"__err__":json.dumps(r["exceptionDetails"],ensure_ascii=False)[:160]}
        return r.get("result",{}).get("value")
    def go(h,wd=1560,ht=1000,s=2.2):
        ws.call("Emulation.setDeviceMetricsOverride",{"width":wd,"height":ht,"deviceScaleFactor":1,"mobile":wd<700})
        ws.call("Page.navigate",{"url":BASE+"/#"+h}); time.sleep(.3)
        ev("location.reload()"); time.sleep(s)
        ev("window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));addEventListener('unhandledrejection',e=>__errs.push('rej:'+String(e.reason).slice(0,60)));true")
    for mode,name in [("mix","综合练习"),("mock","限时测验"),("wrong","错题重练")]:
        go(f"course/{cid}")
        clicked=ev(f"(function(){{var b=document.querySelector('[data-mode=\"{mode}\"]');if(!b)return 'no-btn';b.click();return 'ok'}})()")
        time.sleep(1.6)
        if clicked=="no-btn": note(name,"入口按钮缺失"); continue
        errs=ev("JSON.stringify(__errs||[])")
        for e in (json.loads(errs) if isinstance(errs,str) else []): note(name,"JS: "+str(e)[:100])
        painted=ev("((document.getElementById('pr-room')||{}).shadowRoot||{textContent:''}).textContent.trim().length")
        if not painted or painted<80: note(name,"shadow 室内内容近乎空白 len="+str(painted))
        # 不提交：直接关窗/回首页，再查 390
        ev("closeModal&&closeModal()"); time.sleep(.4)
        go(f"course/{cid}",390,844,1.8)
        ev(f"(function(){{var b=document.querySelector('[data-mode=\"{mode}\"]');if(b)b.click()}})()"); time.sleep(1.4)
        ov=ev("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1")
        inner=ev("((document.getElementById('pr-room')||{}).shadowRoot||{querySelector:()=>null})&&document.getElementById('pr-room').shadowRoot.querySelector('.pr-stage')?document.getElementById('pr-room').shadowRoot.querySelector('.pr-stage').scrollWidth<=document.documentElement.clientWidth+1:null")
        if inner is False: note(name+":390","shadow 室内横向溢出")
        if ov is False: note(name+":390","横向溢出 sw="+str(ev("document.documentElement.scrollWidth")))
        img=ws.call("Page.captureScreenshot",{"format":"png"})["data"]
        (OUT/(f"pr-{mode}-390.png")).write_bytes(base64.b64decode(img))
finally:
    edge.terminate()
print(f"\n== 练习三室走查完成，问题 {len(issues)} 条")
