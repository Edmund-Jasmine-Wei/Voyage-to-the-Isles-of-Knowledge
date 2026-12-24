"""Persistent accessibility / responsive / asset regression checker.

Usage (from the repo root):
    python java/tools/walkthrough/a11y_checks.py

Drives the running local service (default http://127.0.0.1:8765) with headless
Edge over CDP for the DOM/layout checks, and urllib for the HTTP-layer checks.
Prints PASS/FAIL per assertion and exits 1 if any check fails.

When no service is already running it starts the jar with a temporary data dir,
so running this checker never seeds or snapshots the user's real study data.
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
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
from walkthrough import WS, free_port, wait_http, EDGE  # noqa: E402

BASE = os.environ.get("ZHIYU_A11Y_BASE", "http://127.0.0.1:8765")
REPO = Path(__file__).resolve().parents[3]
JAVA = "C:/jdk-21/bin/java" if Path("C:/jdk-21/bin/java").exists() else "java"
JAR = REPO / "java" / "target" / "zhiyu.jar"
SHOTS = Path(r"C:\Users\Yuyin\AppData\Local\Temp\a11y-shots")

results = []
DATA_DIR = None


def record(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS  " if ok else "FAIL  ") + name + (("  :: " + str(detail)) if detail else ""), flush=True)


# --------------------------------------------------------------------------
# HTTP helpers (checks 7, 8)
# --------------------------------------------------------------------------
def http_get(path, headers=None):
    req = urllib.request.Request(BASE + path, headers=headers or {})
    try:
        r = urllib.request.urlopen(req, timeout=8)
        return r.status, dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers)
    except Exception as e:  # noqa: BLE001 - report, don't crash the run
        return None, {"error": str(e)}


def check_assets():
    """7. voyage.webp present & small; island.png/courses.png gone (404)."""
    st, hd = http_get("/assets/voyage.webp")
    length = int(hd.get("Content-Length") or 0)
    ok = st == 200 and 0 < length < 200000
    record("7a. /assets/voyage.webp exists and < 200KB", ok, f"status={st} len={length}")

    gone = True
    detail = {}
    for p in ("/assets/island.png", "/assets/courses.png"):
        s, _ = http_get(p)
        detail[p] = s
        if s != 404:
            gone = False
    record("7b. unused assets island.png/courses.png are 404", gone, detail)


def check_caching():
    """8. static ETag + 304 revalidation, API stays no-store. Retries 3x10s."""

    def attempt():
        st, hd = http_get("/style.css")
        etag = hd.get("ETag")
        st3, hd3 = http_get("/api/status")
        cc = hd3.get("Cache-Control", "")
        state = f"style.css status={st} etag={etag!r} | api Cache-Control={cc!r}"
        if st != 200 or not etag:
            return False, state + " | MISSING: ETag header on static asset"
        st2, _ = http_get("/style.css", {"If-None-Match": etag})
        if st2 != 304:
            return False, state + f" | MISSING: If-None-Match -> {st2} (expected 304)"
        if "no-store" not in cc:
            return False, state + " | MISSING: no-store on /api/status"
        return True, f"etag={etag} revalidated 304, api no-store ok"

    ok, detail = retry(attempt, attempts=4, delay=10, label="8 static caching")
    record("8. static ETag/304 + API no-store (backend caching)", ok, detail)


def retry(fn, attempts=1, delay=0, label=""):
    """Run fn() -> (ok, detail). Retry up to `attempts` times, sleeping
    `delay` between tries. Returns the final (ok, detail)."""
    detail = ""
    for i in range(attempts):
        ok, detail = fn()
        if ok:
            if i:
                print(f"      ({label}: passed on attempt {i + 1})", flush=True)
            return True, detail
        if i < attempts - 1:
            print(f"      ({label}: not ready -- {detail}; retry in {delay}s "
                  f"[{i + 1}/{attempts - 1}])", flush=True)
            time.sleep(delay)
    return False, detail


# --------------------------------------------------------------------------
# CDP helpers
# --------------------------------------------------------------------------
class Browser:
    def __init__(self, proc, ws):
        self.proc = proc
        self.ws = ws

    def ev(self, expr):
        r = self.ws.call("Runtime.evaluate",
                         {"expression": expr, "returnByValue": True, "awaitPromise": True}, timeout=40)
        if r.get("exceptionDetails"):
            return {"__err__": json.dumps(r["exceptionDetails"], ensure_ascii=False)[:300]}
        return r.get("result", {}).get("value")

    def set_viewport(self, w, h):
        self.ws.call("Emulation.setDeviceMetricsOverride",
                     {"width": w, "height": h, "deviceScaleFactor": 2, "mobile": w < 700})

    def go(self, hash_, w, h, settle=2.0):
        self.set_viewport(w, h)
        self.ws.call("Page.navigate", {"url": BASE + "/" + hash_})
        time.sleep(settle)

    def shot(self, name):
        try:
            SHOTS.mkdir(exist_ok=True)
            img = self.ws.call("Page.captureScreenshot", {"format": "png"}, timeout=40)["data"]
            (SHOTS / (name + ".png")).write_bytes(base64.b64decode(img))
        except Exception:  # noqa: BLE001 - screenshots are optional
            pass


# JS: read theme tokens and compute WCAG contrast ratios (relative luminance in JS).
CONTRAST_JS = r"""
(function () {
  function lin(v){ return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }
  function lum(c){
    c = (c || '').replace('#','').trim();
    if (c.length === 3) c = c[0]+c[0]+c[1]+c[1]+c[2]+c[2];
    var r = parseInt(c.substr(0,2),16), g = parseInt(c.substr(2,2),16), b = parseInt(c.substr(4,2),16);
    if (isNaN(r)||isNaN(g)||isNaN(b)) return null;
    return 0.2126*lin(r/255) + 0.7152*lin(g/255) + 0.0722*lin(b/255);
  }
  function cr(a,b){ var x=lum(a), y=lum(b); if(x==null||y==null) return null;
    var hi=Math.max(x,y), lo=Math.min(x,y); return +((hi+0.05)/(lo+0.05)).toFixed(2); }
  var s = getComputedStyle(document.documentElement);
  var bg = s.getPropertyValue('--bg').trim(), sf = s.getPropertyValue('--surface').trim();
  var dim = s.getPropertyValue('--dim').trim(), mu = s.getPropertyValue('--muted').trim();
  return { tokens:{bg:bg, surface:sf, dim:dim, muted:mu},
           ratios:{dimOnBg:cr(dim,bg), dimOnSurface:cr(dim,sf), mutedOnBg:cr(mu,bg), mutedOnSurface:cr(mu,sf)} };
})()
"""


def check_contrast(b):
    """5. --dim and --muted >= 4.5 on --bg and --surface, in light and dark."""
    for theme in ("light", "dark"):
        b.ev(f"document.documentElement.dataset.theme='{theme}'")
        time.sleep(0.4)
        out = b.ev(CONTRAST_JS)
        if not isinstance(out, dict) or "ratios" not in out:
            record(f"5. contrast tokens >= 4.5:1 [{theme} theme]", False, f"evaluate failed: {out}")
            continue
        rr, tk = out["ratios"], out["tokens"]
        fails = [(k, v) for k, v in rr.items() if v is None or v < 4.5]
        detail = " ".join(f"{k}={v}" for k, v in rr.items()) + f" | tokens dim={tk['dim']} muted={tk['muted']} bg={tk['bg']} surface={tk['surface']}"
        record(f"5. --dim/--muted contrast >= 4.5:1 [{theme}]", not fails, detail if fails else "")
    # restore default light theme
    b.ev("document.documentElement.dataset.theme='light'")
    time.sleep(0.3)


def check_icon_a11y(b):
    """6. at 768px: .profile has title+aria-label; .upload-pair .btn has title."""
    b.go("#home", 768, 900)
    prof = b.ev("""(function(){var p=document.querySelector('.profile');if(!p)return {found:false};
      return {found:true, title:(p.getAttribute('title')||'').trim(), aria:(p.getAttribute('aria-label')||'').trim()};})()""")
    ok_prof = isinstance(prof, dict) and prof.get("found") and prof.get("title") and prof.get("aria")
    record("6a. 768px .profile button has title & aria-label", ok_prof, prof if not ok_prof else "")

    up = b.ev("""(function(){var bs=document.querySelectorAll('.upload-pair .btn');if(!bs.length)return {found:false,n:0};
      var missing=[...bs].filter(function(x){return !(x.getAttribute('title')||'').trim();}).map(function(x){return (x.getAttribute('data-do')||'?')});
      return {found:true, n:bs.length, missing:missing};})()""")
    ok_up = isinstance(up, dict) and up.get("found") and not up.get("missing")
    record("6b. 768px .upload-pair .btn all have title", ok_up, up if not ok_up else "")


def check_mobile_menu_theme(b):
    """9. 390px: menu theme button label flips when theme toggles."""
    b.go("#home", 390, 844)

    def open_menu_label():
        b.ev("closeModal && closeModal()")
        time.sleep(0.2)
        b.ev("document.querySelector('[data-do=\"menu\"]').click()")
        time.sleep(0.6)
        return b.ev("""(function(){var t=document.querySelector('#modal').innerText||'';
          return {dark:t.indexOf('切换到浅色')>=0, light:t.indexOf('切换到深色')>=0};})()""")

    b.ev("document.documentElement.dataset.theme='light'")
    time.sleep(0.3)
    first = open_menu_label()
    ok_first = isinstance(first, dict) and (first.get("dark") != first.get("light")) and (first.get("dark") or first.get("light"))
    record("9a. menu shows a single theme label (light state)", ok_first, first)

    # flip theme, reopen -> label must be the opposite one
    b.ev("document.documentElement.dataset.theme='dark'")
    time.sleep(0.3)
    second = open_menu_label()
    ok_flip = (isinstance(first, dict) and isinstance(second, dict)
               and (second.get("dark") != first.get("dark"))
               and (second.get("light") != first.get("light"))
               and (second.get("dark") or second.get("light")))
    record("9b. theme label flips after switching theme", ok_flip, f"light-state={first} dark-state={second}")
    b.ev("closeModal && closeModal(); document.documentElement.dataset.theme='light'")


def check_keyboard_navigation(b, cid):
    """10-12: skip link, SPA route focus, and search recent/keyboard behavior."""
    b.go("#home", 1440, 900)
    skip = b.ev("""(function(){var el=document.querySelector('.skip-link');if(!el)return null;
      return {text:(el.textContent||'').trim(), action:el.getAttribute('data-do')||''};})()""")
    record("10a. skip link exists before the header", bool(skip) and skip.get("text") and skip.get("action") == "skip-main", skip)

    b.ev("document.querySelector('.skip-link').focus()")
    time.sleep(0.25)
    top = b.ev("Math.round(document.querySelector('.skip-link').getBoundingClientRect().top)")
    record("10b. skip link is visible when focused", isinstance(top, int) and 0 <= top < 60, f"top={top}")

    b.ev("document.querySelector('.skip-link').click()")
    time.sleep(0.25)
    active = b.ev("document.activeElement && document.activeElement.id")
    record("10c. skip link moves focus to main content", active == "app", f"active={active!r}")

    b.ev("document.activeElement && document.activeElement.blur(); location.hash='plan'")
    time.sleep(0.7)
    active = b.ev("document.activeElement && document.activeElement.id")
    record("11. hash route change moves focus to main content", active == "app", f"active={active!r}")

    if not cid:
        record("12. search recent course + keyboard result navigation", False, "no course available")
        return
    b.go("#course/" + cid, 1440, 900)
    b.go("#home", 1440, 900)
    b.ev("searchAll()")
    time.sleep(0.4)
    empty_label = b.ev("(document.querySelector('#results .dim')||{}).textContent||''")
    record("12a. search empty state says 最近打开 after opening a course", "最近打开" in empty_label, empty_label)

    q = b.ev("""(function(){var c=orderedCourses().find(function(x){return x.points.length;});
      var p=c&&c.points[0];return p&&p.body?p.body.slice(0,4):'';})()""")
    if not isinstance(q, str) or not q:
        record("12b. search results show a highlighted snippet and ArrowDown enters results", False, f"no query text: {q!r}")
        return
    b.ev("(function(){var f=document.querySelector('#omni-query');f.value=" + json.dumps(q) +
         ";f.dispatchEvent(new Event('input',{bubbles:true}));})()")
    time.sleep(0.35)
    n = b.ev("document.querySelectorAll('#results button').length")
    marked = b.ev("!!document.querySelector('#results .hit mark')")
    b.ev("(function(){var f=document.querySelector('#omni-query');"
         "f.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));})()")
    time.sleep(0.2)
    focused = b.ev("!!(document.activeElement && document.activeElement.closest('#results'))")
    record("12b. search shows highlighted snippets and ArrowDown enters results",
           isinstance(n, int) and n > 0 and marked and focused, f"results={n} marked={marked} focused={focused}")
    b.ev("closeModal && closeModal(); location.hash='home'")
    time.sleep(0.4)


# --------------------------------------------------------------------------
def start_service():
    """Ensure BASE is up; if not, launch the jar with isolated throwaway data."""
    global DATA_DIR
    if wait_http(BASE + "/api/status", timeout=3):
        return None
    print(f"      service not up at {BASE}; starting {JAR}", flush=True)
    DATA_DIR = tempfile.mkdtemp(prefix="zhiyu-a11y-data-")
    port = urlparse(BASE).port or 8765
    env = dict(os.environ, PORT=str(port), ZHIYU_DATA_DIR=DATA_DIR)
    proc = subprocess.Popen([JAVA, "-jar", str(JAR)], cwd=str(REPO), env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if not wait_http(BASE + "/api/status", timeout=30):
        proc.terminate()
        shutil.rmtree(DATA_DIR, ignore_errors=True)
        raise SystemExit("could not start zhiyu service at " + BASE)
    return proc


def main():
    svc = start_service()

    cdp = free_port()
    profile = tempfile.mkdtemp(prefix="zhiyu-a11y-")
    edge = subprocess.Popen([EDGE, "--headless=new", f"--remote-debugging-port={cdp}",
                             f"--user-data-dir={profile}", "--disable-gpu", "--no-first-run",
                             "--window-size=1440,900", "about:blank"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    b = None
    try:
        assert wait_http(f"http://127.0.0.1:{cdp}/json/version", timeout=25), "edge did not start"
        targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{cdp}/json/list").read())
        page = next(t for t in targets if t["type"] == "page")
        ws = WS(page["webSocketDebuggerUrl"])
        ws.call("Page.enable")
        ws.call("Runtime.enable")
        # Headless pages are otherwise treated as unfocused, so CSS :focus never
        # applies to elements we programmatically focus in the keyboard checks.
        ws.call("Emulation.setFocusEmulationEnabled", {"enabled": True})
        b = Browser(edge, ws)

        # 1 & 2: mobile sticky header + visible mobile-top
        b.go("#home", 390, 844)
        b.ev("window.scrollTo(0,600)")
        time.sleep(0.6)
        top = b.ev("Math.round(document.querySelector('#header').getBoundingClientRect().top)")
        record("1. 390px #header sticks to top after 600px scroll", top == 0, f"top={top}")
        b.shot("01-390-home-scrolled")
        vis = b.ev("(function(){var r=document.querySelector('.mobile-top').getBoundingClientRect();return r.top>=0&&r.top<5;})()")
        record("2. 390px .mobile-top visible in viewport (0<=top<5)", bool(vis), f"visible={vis}")

        # 3: desktop knowledge tab sticky on course page
        cid = b.ev("(function(){var c=orderedCourses().find(function(x){return x.points.length;});return c?c.id:'';})()")
        if isinstance(cid, str) and cid:
            b.go("#course/" + cid, 1440, 900)
            b.ev("window.scrollTo(0,900)")
            time.sleep(0.6)
            t2 = b.ev("(function(){var el=document.querySelector('.knowledge>.between');return el?Math.round(el.getBoundingClientRect().top):null;})()")
            ok3 = isinstance(t2, int) and -1 <= t2 <= 2
            record("3. 1440px .knowledge>.between tab bar sticks at top ~0", ok3, f"top={t2} course={cid}")
            b.shot("03-1440-course-sticky")
        else:
            record("3. 1440px .knowledge>.between tab bar sticks at top ~0", False, f"no course id: {cid!r}")

        # 4: .bars chart has role="img" + non-empty aria-label (lives on #plan since the coastal home redesign)
        def bars_ready():
            b.go("#plan", 1440, 900)
            v = b.ev("""(function(){var el=document.querySelector('.bars');if(!el)return {found:false};
              return {found:true, role:el.getAttribute('role')||'', label:(el.getAttribute('aria-label')||'').trim()};})()""")
            if not (isinstance(v, dict) and v.get("found")):
                return False, f".bars not found ({v})"
            if v.get("role") != "img":
                return False, f".bars role={v.get('role')!r} (expected img)"
            if not v.get("label"):
                return False, ".bars aria-label empty"
            return True, v

        ok4, d4 = retry(bars_ready, attempts=4, delay=10, label="4 .bars role=img")
        record('4. .bars container has role="img" + non-empty aria-label (front-end a11y)', ok4, d4)
        b.shot("04-1440-bars")

        # 5: contrast tokens light + dark
        check_contrast(b)

        # 6: pure-icon reachability at 768px
        check_icon_a11y(b)

        # 7 & 8: HTTP asset / caching checks
        check_assets()
        check_caching()

        # 9: mobile menu theme label flips
        check_mobile_menu_theme(b)

        # 10-12: keyboard/route focus and search behavior
        check_keyboard_navigation(b, cid)

    finally:
        try:
            edge.terminate()
        except Exception:  # noqa: BLE001
            pass
        if svc:
            try:
                svc.terminate()
                svc.wait(timeout=5)
            except Exception:  # noqa: BLE001
                pass
        if DATA_DIR:
            shutil.rmtree(DATA_DIR, ignore_errors=True)

    passed = sum(1 for r in results if r[1])
    bad = [r[0] for r in results if not r[1]]
    print("\n" + "-" * 60)
    print(f"{passed}/{len(results)} checks passed")
    if bad:
        print("FAILING:")
        for n in bad:
            print("  - " + n)
        if SHOTS.exists():
            print(f"screenshots: {SHOTS}")
        sys.exit(1)
    print("ALL PASS")
    if SHOTS.exists():
        print(f"screenshots: {SHOTS}")


if __name__ == "__main__":
    main()
