"""主题页只读走查：JS 报错、390px 溢出、键盘可达、裂图/空白页四项门禁。

前提：服务已在跑（默认 http://127.0.0.1:8765，可用 ZHIYU_BASE 覆盖）。
用法：python java/tools/walkthrough/themed_probe.py
只读探测，不改任何数据；覆盖 atlas/darkroom/qingdeng/zhujuan/tidepost 与首页。
"""
import json, os, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from walkthrough import WS, free_port, wait_http, EDGE
BASE=os.environ.get("ZHIYU_BASE","http://127.0.0.1:8765")
issues=[]
def note(w,m): issues.append(f"[{w}] {m}"); print("ISSUE",w,"::",m,flush=True)
cdp=free_port()
edge=subprocess.Popen([EDGE,"--headless=new",f"--remote-debugging-port={cdp}",f"--user-data-dir={tempfile.mkdtemp()}","--disable-gpu","--no-first-run","about:blank"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
    assert wait_http(f"http://127.0.0.1:{cdp}/json/version",timeout=25)
    t=json.loads(urllib.request.urlopen(f"http://127.0.0.1:{cdp}/json/list").read())
    ws=WS(next(x for x in t if x["type"]=="page")["webSocketDebuggerUrl"])
    ws.call("Page.enable"); ws.call("Runtime.enable")
    def ev(e):
        r=ws.call("Runtime.evaluate",{"expression":e,"returnByValue":True,"awaitPromise":True},timeout=40)
        if r.get("exceptionDetails"): return {"__err__":json.dumps(r["exceptionDetails"],ensure_ascii=False)[:200]}
        return r.get("result",{}).get("value")
    def open_page(h,w=1560,ht=1000,s=2.2):
        ws.call("Emulation.setDeviceMetricsOverride",{"width":w,"height":ht,"deviceScaleFactor":1,"mobile":w<700})
        ws.call("Page.navigate",{"url":BASE+"/#"+h}); time.sleep(.3)
        ev("location.reload()"); time.sleep(s)
        ev("window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));addEventListener('unhandledrejection',e=>__errs.push('rej:'+String(e.reason).slice(0,80)));true")
        time.sleep(.2)
    w=urllib.request.urlopen(BASE+"/api/workspace",timeout=20); w=json.loads(w.read().decode())
    cid=next(c["id"] for c in w["courses"] if c.get("sources"))
    routes=[("course/"+cid,"atlas/知屿默认"),("threads","darkroom/线索默认"),("plan","qingdeng 课历"),("wrong","zhujuan 朱卷"),("shelf","tidepost 观澜"),("home","home")]
    for h,name in routes:
        open_page(h)
        errs=ev("JSON.stringify(__errs||[])")
        if isinstance(errs,list) or isinstance(errs,dict): errs=json.dumps(errs,ensure_ascii=False)
        for e in json.loads(errs or "[]"): note(name,"JS: "+str(e)[:110])
        painted=ev("document.body.innerText.trim().length")
        if not painted or painted<40: note(name,"页面近乎空白 textLen="+str(painted))
        # 键盘可达：交互元素是否有 tabindex/原生可聚焦
        nofocus=ev("""(function(){var els=[...document.querySelectorAll('button,a,[data-do],[onclick]')];
          var bad=els.filter(x=>{var s=getComputedStyle(x);if(s.display==='none'||s.visibility==='hidden')return false;
            var tag=x.tagName;if(tag==='BUTTON'||tag==='A')return !x.getAttribute('href')&&tag==='A';
            return !x.hasAttribute('tabindex')});
          return bad.length})()""")
        if isinstance(nofocus,int) and nofocus>0: note(name,f"不可聚焦交互元素 {nofocus} 个")
        # 图片缺 alt
        noalt=ev("[...document.images].filter(i=>!i.complete&&i.naturalWidth===0).length")
        if noalt: note(name,f"裂图 {noalt} 张")
        # 390 溢出
        open_page(h,390,844,1.8)
        ok=ev("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1")
        if ok is False: note(name+":390","横向溢出 sw="+str(ev("document.documentElement.scrollWidth")))
finally:
    edge.terminate()
print(f"\n== DS 页走查完成，问题 {len(issues)} 条")
