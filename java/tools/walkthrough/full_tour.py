"""全链路真机走查：像新用户一样跑一遍主线，收集手感问题（不 fail-fast）。

前提：服务已在跑（默认 http://127.0.0.1:8765，可用 ZHIYU_BASE 覆盖）。
用法：python java/tools/walkthrough/full_tour.py
截图落在 %TEMP%/zhiyu-tour/（ZHIYU_TOUR_OUT 可改）。会建并清理"走查线"线程。
注意：SPA 的 hash 导航不会重取 state，脚本里 go() 已用 location.reload() 兜底。
"""
import base64, json, os, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from walkthrough import WS, free_port, wait_http, EDGE  # noqa: E402

BASE = os.environ.get("ZHIYU_BASE", "http://127.0.0.1:8765")
OUT = Path(os.environ.get("ZHIYU_TOUR_OUT", str(Path(tempfile.gettempdir()) / "zhiyu-tour")))
OUT.mkdir(exist_ok=True)
issues, shots = [], []

def note(where, msg):
    issues.append(f"[{where}] {msg}")
    print("ISSUE", where, "::", msg, flush=True)

def api(path, body=None, method=None):
    req = urllib.request.Request(BASE + path)
    if body is not None:
        req.data = json.dumps(body, ensure_ascii=False).encode()
        req.add_header("Content-Type", "application/json")
    if method:
        req.method = method
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode())

cdp = free_port()
edge = subprocess.Popen([EDGE, "--headless=new", f"--remote-debugging-port={cdp}",
                         f"--user-data-dir={tempfile.mkdtemp()}", "--disable-gpu", "--no-first-run",
                         "--window-size=1560,1000", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
errs = []
try:
    assert wait_http(f"http://127.0.0.1:{cdp}/json/version", timeout=25)
    t = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{cdp}/json/list").read())
    ws = WS(next(x for x in t if x["type"] == "page")["webSocketDebuggerUrl"])
    ws.call("Page.enable"); ws.call("Runtime.enable")
    ws.call("Emulation.setFocusEmulationEnabled", {"enabled": True})
    ws.call("Runtime.evaluate", {"expression": "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));addEventListener('unhandledrejection',e=>__errs.push('rej:'+e.reason));true"})

    def ev(e):
        r = ws.call("Runtime.evaluate", {"expression": e, "returnByValue": True, "awaitPromise": True}, timeout=40)
        if r.get("exceptionDetails"):
            return {"__err__": json.dumps(r["exceptionDetails"], ensure_ascii=False)[:200]}
        return r.get("result", {}).get("value")

    def go(h, w=1560, ht=1000, s=2.0):
        ws.call("Emulation.setDeviceMetricsOverride", {"width": w, "height": ht, "deviceScaleFactor": 1, "mobile": w < 700})
        ws.call("Page.navigate", {"url": BASE + "/#" + h})
        ev("location.reload()")  # hash 导航不重取 state，外部建的线程要靠整页刷新进来
        time.sleep(s)
        ws.call("Runtime.evaluate", {"expression": "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));addEventListener('unhandledrejection',e=>__errs.push('rej:'+e.reason));true"})

    def shot(name):
        img = ws.call("Page.captureScreenshot", {"format": "png"})["data"]
        (OUT / (name + ".png")).write_bytes(base64.b64decode(img))
        shots.append(name)

    def drain_errs(where):
        got = ev("JSON.stringify(window.__errs.splice(0,99))")
        if isinstance(got, dict):  # 注入脚本尚未生效（导航后重置）——重注入并跳过本轮
            ws.call("Runtime.evaluate", {"expression": "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));addEventListener('unhandledrejection',e=>__errs.push('rej:'+e.reason));true"})
            return
        for e in json.loads(got or "[]"):
            note(where, "JS: " + str(e)[:120])

    w = api("/api/workspace")
    course = next(c for c in w["courses"] if c.get("sources") and c.get("points"))
    src = course["sources"][0]
    text = src["pages"][0]["text"]
    cid = course["id"]

    # 1 首页
    go("home")
    if not ev("!!document.querySelector('.ah-bay')"): note("home", "hero 未渲染")
    drain_errs("home"); shot("01-home")

    # 2 双击拾碎片
    go(f"course/{cid}")
    ev(f"showSource(getCourse('{cid}'),null,getCourse('{cid}').sources.find(s=>s.id==='{src['id']}'),0)")
    time.sleep(.7)
    dbl = ev("""(function(){var a=document.querySelector('#modal .original');if(!a)return 'no-article';
      var p=a.querySelector('p,div,span')||a;var r=document.createRange();
      var tn=[...a.querySelectorAll('*')].find(x=>x.textContent.length>10)||a;
      r.selectNodeContents(tn);var sel=getSelection();sel.removeAllRanges();sel.addRange(r);
      document.dispatchEvent(new Event('selectionchange'));
      tn.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));return 'fired';})()""")
    time.sleep(1.2)
    picked = ev("(state.fragments||[]).length")
    if dbl == 'no-article': note("reader", "原文容器缺失")
    drain_errs("reader"); shot("02-reader-dblclick")

    # 3 线索：建/开 → 主张区
    th = next((x for x in api("/api/workspace").get("threads", []) if x.get("title") != "走查线"), None)
    th = api("/api/threads", {"title": "走查线", "claim": "走查主张：成本口径决定结论",
          "fragmentIds": [{"id": (api("/api/workspace")["fragments"][-1])["id"], "role": "定义", "why": "走查理由"}]})
    go("threads", s=2.5)
    for _ in range(10):  # 等 state.threads 同步到位再开弹窗
        if ev(f"!!threadById('{th['id']}')"): break
        time.sleep(.5)
    ev(f"openThread('{th['id']}')"); time.sleep(.7)
    if not ev("!!document.querySelector('.claim-text')"): note("thread", "主张区未渲染")
    if not ev("!!document.querySelector('.claim-challenge')"): note("thread", "挑战 CTA 缺失")
    if not ev("!!document.querySelector('[data-do=open-prism]')"): note("thread", "棱镜入口缺失")
    drain_errs("thread"); shot("03-thread")

    # 4 棱镜
    ev(f"openPrism('{th['id']}')"); time.sleep(1.2)
    prism = ev("({view:!!document.querySelector('.prism-view'),cols:document.querySelectorAll('.prism-col').length,local:document.body.textContent.includes('不调用 AI')})")
    if not prism or not prism["view"]: note("prism", "棱镜未打开")
    if prism and not prism["local"]: note("prism", "本地声明缺失")
    drain_errs("prism"); shot("04-prism")
    ev("closeModal&&closeModal()"); time.sleep(.4)

    # 5 自测（定向到走查碎片）
    fid = th["fragmentIds"][0] if th.get("fragmentIds") else None
    go(f"course/{cid}/fragments"); time.sleep(1.4)
    entry = ev("!!document.querySelector('.selftest-entry')")
    if not entry: note("selftest", "自测入口缺失")
    ev(f"selfQueue={{ids:['{fid}'],i:0,skipped:[],kept:0,stuck:0}};selftestRender();true"); time.sleep(.6)
    masked = ev("(function(){var v=document.querySelector('.selftest-view');return v?{blank:!!v.querySelector('.self-blank')}:null})()")
    if not masked or not masked["blank"]: note("selftest", "遮位未渲染")
    ev("document.querySelector('[data-do=self-reveal]')&&document.querySelector('[data-do=self-reveal]').click()"); time.sleep(.5)
    ev("(async()=>{await selftestRate(true);return 1})()"); time.sleep(1.2)
    drain_errs("selftest"); shot("05-selftest")

    # 6 复述 → 卡住 → 法庭
    go("threads", s=2.5); ev(f"!!threadById('{th['id']}')"); ev(f"reciteThread('{th['id']}')"); time.sleep(.7)
    if not ev("!!document.querySelector('.selftest-view')"): note("recite", "复述弹窗未开")
    ev("reciteState.done=true;reciteRender()"); time.sleep(.4)
    ev("document.querySelector('[data-do=recite-judge][data-ok=\\'0\\']').click()"); time.sleep(1.4)
    if not str(ev("location.hash")).startswith("#debate"): note("recite", "卡住未送法庭，hash=" + str(ev("location.hash")))
    drain_errs("recite"); shot("06-court-from-recite")

    # 7 法庭全流程
    bar = ev("({ammo:(document.querySelector('.db-ammo')||{}).textContent,shells:document.querySelectorAll('.db-hearts svg').length,boost:(document.querySelector('.db-boost')||{}).textContent})")
    if not bar or not bar.get("ammo"): note("court", "弹匣未显示: " + str(bar))
    if not bar or not bar.get("boost"): note("court", "AI 增强开关缺失")
    ev("dbAction('db-submit')"); time.sleep(.5)
    if ev("debate.phase") != "ask": note("court", "空稿竟然被受理")
    ev("var b=document.querySelector('#db-answer');b.value='原文说成本口径决定结论，也就是说先定口径再谈决策，口径错了结论就跑偏。';dbAction('db-submit')"); time.sleep(.7)
    if ev("debate.phase") != "review": note("court", "提交后未进核对，phase=" + str(ev("debate.phase")))
    ev("dbAction('db-ok')"); time.sleep(.6)
    while ev("debate && debate.phase!=='verdict'") is True:
        ev("var b=document.querySelector('#db-answer');if(b)b.value='这一轮我也说清了，理由同上，换个说法再讲一遍。';if(debate.phase==='ask')dbAction('db-submit');if(debate.phase==='review')dbAction('db-ok');")
        time.sleep(.5)
    deed = ev("({deed:!!document.querySelector('.db-deed'),seal:document.body.textContent.includes('答辩记录'),boostN:document.body.textContent.includes('借模型')})")
    if not deed or not deed["deed"]: note("court", "判决书未出现")
    ev("document.querySelector('[data-do=db-save]').click()"); time.sleep(1.4)
    saved = ev("(threadById(debate.tid).debates||[]).length")
    if not saved: note("court", "判决书未存入线索")
    drain_errs("court"); shot("07-deed")

    # 8 航线卡 + 合并入口
    go("threads", s=2.5); ev(f"!!threadById('{th['id']}')"); ev(f"openRouteCard('{th['id']}')"); time.sleep(.8)
    gate = ev("({card:!!document.querySelector('#route-card'),dl:document.querySelector('[data-do=route-download]').disabled})")
    if not gate or "card" not in gate: note("route", "航线卡探测异常: " + str(gate)[:120])
    elif not gate["card"]: note("route", "航线卡未渲染")
    elif not gate["dl"]: note("route", "未勾选就能下载（闸门失效）")
    ev("document.querySelector('[data-gate=a]').click();document.querySelector('[data-gate=b]').click()"); time.sleep(.6)
    if ev("document.querySelector('[data-do=route-download]').disabled"): note("route", "勾完仍锁下载")
    if not ev("!!document.querySelector('[data-do=route-merge]')"): note("route", "合并入口缺失")
    drain_errs("route"); shot("08-route")
    ev("closeModal&&closeModal()"); time.sleep(.4)

    # 9 潮汐 → 捞走查线考点
    go("tide"); time.sleep(.8)
    cast = ev("({big:(document.querySelector('.td-cast-big b')||{}).textContent,wave:!!document.querySelector('.td-safewave'),nodes:document.querySelectorAll('.td-node').length,model:document.body.textContent.includes('艾宾浩斯')})")
    if not cast or not cast["big"]: note("tide", "播报大数字缺失")
    if not cast or not cast["wave"]: note("tide", "安全浪线缺失")
    if not cast or not cast["model"]: note("tide", "模型公示缺失")
    drain_errs("tide"); shot("09-tide")

    # 10 罗盘串联
    go(f"sea/{cid}/{course['points'][0]['id']}"); time.sleep(2.2)
    if ev("!!document.querySelector('.v-study')"):
        ev("document.querySelector('.v-study').click()"); time.sleep(1.6)
        dial = ev("({dial:!!document.querySelector('#dialrun'),stars:document.querySelectorAll('.cd-node').length})")
        if not dial or not dial["dial"]: note("compass", "罗盘未渲染")
        drain_errs("compass"); shot("10-compass")
    else:
        note("compass", "行海无练习按钮")

    # 11 移动端抽查
    for h, name in [("tide", "11-tide-390"), ("game", "12-lobby-390"), (f"course/{cid}", "13-course-390")]:
        go(h, 390, 844, 1.8)
        ok = ev("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1")
        if not ok: note(f"mobile:{name}", "横向溢出 sw=" + str(ev("document.documentElement.scrollWidth")))
        shot(name)
    drain_errs("mobile")
finally:
    edge.terminate()
    try:
        for x in api("/api/workspace").get("threads", []):
            if x["title"] == "走查线":
                api("/api/threads/" + x["id"], None, "DELETE")
        print("cleanup ok")
    except Exception as e:
        print("cleanup:", e)

print(f"\n== 走查完成：截图 {len(shots)} 张 → {OUT}")
print(f"== 问题 {len(issues)} 条")
for x in issues:
    print(" -", x)
