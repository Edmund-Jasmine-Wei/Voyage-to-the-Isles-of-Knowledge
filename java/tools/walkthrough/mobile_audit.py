"""窄屏审计：全路由 × 360/390/414 三档，量化溢出、小触点、iOS 缩放触发、超宽元素。

用法：python java/tools/walkthrough/mobile_audit.py   （前提：本机 8765 在跑，ZHIYU_BASE 可覆盖）
输出：按页面分组的问题清单 + 每个宽度一张全页截图（Temp/zhiyu-audit/）。
只读审计，不改任何数据。
"""
import base64, json, os, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from walkthrough import WS, free_port, wait_http, EDGE  # noqa: E402

BASE = os.environ.get("ZHIYU_BASE", "http://127.0.0.1:8765")
OUT = Path(tempfile.gettempdir()) / "zhiyu-audit"
OUT.mkdir(exist_ok=True)
WIDTHS = [360, 390, 414]

PROBE = """(function(){
  var vw=document.documentElement.clientWidth, out={};
  out.sw=document.documentElement.scrollWidth;
  var bad=[];
  function clipped(x){
    // 祖先里有横向裁切/滚动容器 → 该元素的越界是假阳性（SVG 视口裁切、横滑轨道等）
    for(var p=x.parentElement;p;p=p.parentElement){
      var o=getComputedStyle(p).overflowX;
      if(o==='hidden'||o==='clip'||o==='auto'||o==='scroll')return true;
      if(String(p.tagName).toLowerCase()==='svg')return true;
    }
    return false;
  }
  document.querySelectorAll('body *').forEach(function(x){
    var r=x.getBoundingClientRect();
    if(r.width===0&&r.height===0)return;
    var s=getComputedStyle(x);
    if(s.display==='none'||s.visibility==='hidden')return;
    if(r.right>vw+2&&!clipped(x)&&bad.length<6){
      var par=x.parentElement?x.parentElement.className:'';
      bad.push({tag:x.tagName,cls:String(x.className||'').slice(0,40),right:Math.round(r.right),w:Math.round(r.width),par:String(par).slice(0,30)});
    }
  });
  out.wide=bad;
  var small=[];
  document.querySelectorAll('button,a[href],input,select,[role=button]').forEach(function(x){
    var r=x.getBoundingClientRect();
    if(r.width===0)return;
    var s=getComputedStyle(x);
    if(s.display==='none'||s.visibility==='hidden')return;
    var eh=r.height,ew=r.width;
    // .icon 类有 :after{inset:-5px} 伪元素命中区扩展（style.css 移动块），计入有效面积
    if(x.classList&&x.classList.contains('icon')){eh+=10;ew+=10;}
    if(eh<32||ew<24){ if(small.length<8)small.push({t:x.tagName,c:String(x.className||x.dataset.do||'').slice(0,26),h:Math.round(eh),w:Math.round(ew)});}
  });
  out.tap=small;
  var zoom=[];
  document.querySelectorAll('input,select,textarea').forEach(function(x){
    var f=parseFloat(getComputedStyle(x).fontSize);
    if(f<16&&zoom.length<5)zoom.push({id:x.id||x.name||x.className,w:Math.round(x.getBoundingClientRect().width),fs:f});
  });
  out.zoom=zoom;
  return JSON.stringify(out);
})()"""

def main():
    w = json.loads(urllib.request.urlopen(BASE + "/api/workspace", timeout=20).read().decode())
    cid = next(c["id"] for c in w["courses"] if c.get("points"))
    routes = [("home", "首页"), ("atlas/" + cid, "图志"), ("course/" + cid, "知屿"),
              ("sea/" + cid, "行海"), ("threads", "线索"), ("darkroom", "暗房"),
              ("shelf", "观澜"), ("plan", "课历"), ("wrong", "朱卷"), ("tide", "潮汐"),
              ("game", "大厅"), ("study/" + cid, "练习室")]
    cdp = free_port()
    edge = subprocess.Popen([EDGE, "--headless=new", f"--remote-debugging-port={cdp}",
                             f"--user-data-dir={tempfile.mkdtemp()}", "--disable-gpu", "--no-first-run",
                             "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    issues = []
    try:
        assert wait_http(f"http://127.0.0.1:{cdp}/json/version", timeout=25)
        t = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{cdp}/json/list").read())
        ws = WS(next(x for x in t if x["type"] == "page")["webSocketDebuggerUrl"])
        ws.call("Page.enable"); ws.call("Runtime.enable")

        def ev(e):
            r = ws.call("Runtime.evaluate", {"expression": e, "returnByValue": True, "awaitPromise": True}, timeout=40)
            if r.get("exceptionDetails"):
                return {"__err__": json.dumps(r["exceptionDetails"], ensure_ascii=False)[:150]}
            return r.get("result", {}).get("value")

        for path, name in routes:
            for wd in WIDTHS:
                ws.call("Emulation.setDeviceMetricsOverride",
                        {"width": wd, "height": 844, "deviceScaleFactor": 1, "mobile": True})
                ws.call("Page.navigate", {"url": BASE + "/#" + path})
                time.sleep(0.4)
                ev("location.reload()"); time.sleep(2.3)
                got = ev(PROBE)
                if not isinstance(got, str):
                    issues.append(f"[{name}@{wd}] 探针失败 {str(got)[:80]}")
                    continue
                d = json.loads(got)
                if d["sw"] > wd + 2:
                    first = d["wide"][0] if d["wide"] else {}
                    issues.append(f"[{name}@{wd}] 横向溢出 sw={d['sw']} 首恶={first.get('tag','?')}.{first.get('cls','?')} right={first.get('right','?')}")
                for b in d["wide"][1:3]:
                    issues.append(f"[{name}@{wd}] 溢出元素 {b['tag']}.{b['cls']} right={b['right']}")
                if d["tap"]:
                    issues.append(f"[{name}@{wd}] 小触点 {len(d['tap'])}个 例:{d['tap'][0]['t']}.{d['tap'][0]['c']} h={d['tap'][0]['h']}")
                if d["zoom"]:
                    issues.append(f"[{name}@{wd}] iOS缩放触发 {len(d['zoom'])}个 例:{d['zoom'][0]['id']} fs={d['zoom'][0]['fs']}")
                if wd == 390:
                    img = ws.call("Page.captureScreenshot", {"format": "png"})["data"]
                    (OUT / (f"{name}-390.png")).write_bytes(base64.b64decode(img))
    finally:
        edge.terminate()
    print(f"\n== 窄屏审计完成：{len(issues)} 条问题，截图在 {OUT}")
    for x in issues:
        print(" -", x)

if __name__ == "__main__":
    main()
