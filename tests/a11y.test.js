const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'public');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, '找不到函数 ' + name);
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('函数未闭合：' + name);
}

test('trapFocusIn：Tab/Shift+Tab 在弹窗内首尾圈闭，空容器回落容器自身', () => {
  const src = extractFunction(read('core.js'), 'trapFocusIn');
  const doc = { activeElement: null };
  const trapFocusIn = new Function('document', src + '\nreturn trapFocusIn;')(doc);
  const makeEl = name => ({
    name, hidden: false, isConnected: true,
    getAttribute: () => null,
    focus() { doc.activeElement = this; },
  });
  const a = makeEl('a'), b = makeEl('b'), c = makeEl('c');
  const outside = makeEl('outside');
  const event = shift => ({
    key: 'Tab', shiftKey: !!shift, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
  });
  const container = {
    querySelectorAll: () => doc.__items,
    getRootNode: () => ({ activeElement: doc.activeElement }),
    focus() { doc.activeElement = this; },
  };
  doc.__items = [a, b, c];

  doc.activeElement = c;
  let e = event(false);
  trapFocusIn(container, e);
  assert.equal(e.defaultPrevented, true);
  assert.equal(doc.activeElement, a, '末位 Tab 回到首位');

  doc.activeElement = b;
  e = event(false);
  trapFocusIn(container, e);
  assert.equal(e.defaultPrevented, false, '中间位置不拦截，交给浏览器继续');
  assert.equal(doc.activeElement, b);

  doc.activeElement = a;
  e = event(true);
  trapFocusIn(container, e);
  assert.equal(e.defaultPrevented, true);
  assert.equal(doc.activeElement, c, '首位 Shift+Tab 回到末位');

  doc.activeElement = outside;
  e = event(false);
  trapFocusIn(container, e);
  assert.equal(e.defaultPrevented, true);
  assert.equal(doc.activeElement, a, '焦点落在容器外时 Tab 拉回首位');

  doc.activeElement = outside;
  e = event(true);
  trapFocusIn(container, e);
  assert.equal(e.defaultPrevented, true);
  assert.equal(doc.activeElement, c, '焦点落在容器外时 Shift+Tab 拉回末位');

  doc.__items = [];
  doc.activeElement = outside;
  e = event(false);
  trapFocusIn(container, e);
  assert.equal(e.defaultPrevented, true);
  assert.equal(doc.activeElement, container, '无焦点元素时聚焦容器兜底');

  doc.activeElement = b;
  const other = { key: 'Enter', preventDefault() { this.defaultPrevented = true; } };
  trapFocusIn(container, other);
  assert.equal(other.defaultPrevented, undefined, '非 Tab 键不处理');
});

test('跳至主内容与读屏状态区：文档结构、跳转滚动与路由标题播报齐备', () => {
  const html = read('index.html');
  const app = read('app.js');
  assert.match(html, /<body>\s*<button type="button" class="skip-link" data-do="skip-main">/);
  assert.match(html, /<main id="app" tabindex="-1">/);
  assert.match(html, /<dialog id="modal"[^>]*aria-labelledby="modal-title"[^>]*aria-modal="true"[^>]*tabindex="-1"/);
  assert.match(html, /<div id="toast" role="status" aria-live="polite" aria-atomic="true"><\/div>/);
  assert.match(html, /<div id="sr-status" class="sr-only" role="status" aria-live="polite" aria-atomic="true"><\/div>/);
  assert.match(app, /case 'skip-main':main\.focus\?\.\(\);window\.scrollTo\?\.\(0,0\);return;/);
  assert.match(app, /if\(changed\)\{const live=document\.getElementById\('sr-status'\);if\(live\)live\.textContent=document\.title\}/);
  assert.match(app, /if\(scroll&&changed&&prior\.length\)main\.focus\?\.\(\{preventScroll:true\}\)/);
});

test('全局弹窗：焦点圈闭、Esc 取消、关闭回到触发元素、无 autofocus 时聚焦正文首个控件', () => {
  const core = read('core.js');
  assert.match(core, /function trapFocusIn\(container,e\)\{/);
  assert.match(core, /let modalReturnFocus=null;/);
  assert.match(core, /\(modal\.open\?modal:document\.body\)\.append\(el\); const text=t\(msg\); el\.textContent=''; el\.textContent=text;/);
  assert.match(core, /modalReturnFocus=document\.activeElement&&document\.activeElement!==document\.body\?document\.activeElement:null/);
  assert.match(core, /const back=modalReturnFocus;modalReturnFocus=null;/);
  assert.match(core, /if\(modal\.open\)modal\.close\(\)/);
  assert.match(core, /if\(back&&back\.isConnected!==false&&typeof back\.focus==='function'\)\{try\{back\.focus\(\{preventScroll:true\}\)\}catch\{\}\}/);
  assert.match(core, /let target=modal\.querySelector\('\[autofocus\]'\);/);
  assert.match(core, /\.modal-body input:not\(\[disabled\]\):not\(\[type=hidden\]\),\.modal-body textarea:not\(\[disabled\]\),\.modal-body select:not\(\[disabled\]\),\.modal-body button:not\(\[disabled\]\),\.modal-body a\[href\]/);
  assert.match(core, /\(target\|\|modal\)\.focus\?\.\(\{preventScroll:true\}\);/);
  assert.match(core, /modal\.addEventListener\('cancel',e=>\{e\.preventDefault\(\);closeModal\(\)\}\);/);
  assert.match(core, /modal\.addEventListener\('keydown',e=>trapFocusIn\(modal,e\)\);/);
});

test('壳内自定义弹层：AE 弹窗 / 学习助手抽屉 / 偏航记录均接入焦点圈闭与语义', () => {
  const ae = read('ae-kit.js');
  assert.match(ae, /dlg\.setAttribute\('aria-modal','true'\)/);
  assert.match(ae, /dlg\.addEventListener\('keydown',e=>\{if\(typeof trapFocusIn==='function'\)trapFocusIn\(dlg,e\)\}\)/);
  assert.match(ae, /if\(!dlg\.open\)opener=\(shadow\.activeElement\|\|document\.activeElement\)\|\|null;/);
  assert.match(ae, /dlg\.setAttribute\('aria-labelledby','kt-title'\)/);
  assert.match(ae, /const back=opener;opener=null;/);
  assert.match(ae, /back\.focus\(\{preventScroll:true\}\)/);
  const tutor = read('tutor.js');
  assert.match(tutor, /drawer\.setAttribute\('aria-modal', 'true'\)/);
  assert.match(tutor, /drawer\.addEventListener\('keydown', e => \{ if \(typeof trapFocusIn === 'function'\) trapFocusIn\(drawer, e\); \}\);/);
  const compass = read('compass.js');
  assert.match(compass, /drawer\.addEventListener\('keydown', e => \{ if \(typeof trapFocusIn === 'function'\) trapFocusIn\(drawer, e\); \}\);/);
});

test('剩余弹层：专注导航抽屉、错题抽屉、交卷弹窗、暗房抽屉补齐模态语义与焦点圈闭/还原', () => {
  const focus = read('focus.js');
  assert.match(focus, /rail\.setAttribute\('role', 'dialog'\)/);
  assert.match(focus, /rail\.setAttribute\('aria-modal', 'true'\)/);
  assert.match(focus, /rail\.setAttribute\('aria-label', t\('主导航'\)\)/);
  assert.match(focus, /rail\.removeAttribute\('role'\)/);
  assert.match(focus, /if \(event\.key === 'Tab'\) \{[\s\S]*?trapFocusIn\(rail, event\)/);
  assert.match(focus, /const edge = document\.querySelector\('\.fx-edge'\);[\s\S]*?edge\.focus\(\{ preventScroll: true \}\)/);
  const wb = read('workbook.js');
  assert.match(wb, /<dialog class="wb-drawer" aria-modal="true" aria-label="\$\{h\(t\('错题目录'\)\)\}">/);
  assert.match(wb, /drawer\.onkeydown=e=>\{if\(typeof trapFocusIn==='function'\)trapFocusIn\(drawer,e\)\}/);
  assert.match(wb, /const back=drawerReturn;drawerReturn=null;/);
  assert.match(wb, /back\.focus\(\{preventScroll:true\}\)/);
  const pr = read('practice-room.js');
  assert.match(read('practice-templates.js'), /<dialog id="handinDialog" aria-modal="true" aria-labelledby="handinTitle" aria-describedby="handinCopy">/);
  assert.match(pr, /let timerId=null,dialogKind='submit',dialogReturn=null;/);
  assert.match(pr, /dialog\.addEventListener\('keydown',e=>\{if\(typeof trapFocusIn==='function'\)trapFocusIn\(dialog,e\)\}\);/);
  assert.match(pr, /const back=dialogReturn;dialogReturn=null;/);
  assert.match(pr, /if\(back&&back\.isConnected!==false[\s\S]*?back\.focus\(\{preventScroll:true\}\)/);
  const dr = read('darkroom.js');
  assert.match(dr, /<dialog id="drawer" aria-modal="true" aria-label="\$\{h\(t\('选择对照碎片'\)\)\}">/);
  assert.match(dr, /drawerReturn=null/);
  assert.match(dr, /drawer\.addEventListener\('keydown',e=>\{if\(typeof trapFocusIn==='function'\)trapFocusIn\(drawer,e\)\}\);/);
  assert.match(dr, /const back=drawerReturn;drawerReturn=null;/);
  assert.match(dr, /back\.focus\(\{preventScroll:true\}\)/);
});

test('焦点可见性：全局高对比焦点环、输入框焦点光晕与隐藏读屏工具类', () => {
  const css = read('style.css');
  assert.match(css, /:focus-visible\{outline:3px solid var\(--accent\);outline-offset:3px\}/);
  assert.match(css, /input:focus,select:focus,textarea:focus,\.search:focus-within\{outline:0;border-color:var\(--accent\);box-shadow:0 0 0 3px color-mix\(in srgb,var\(--accent\) 26%,transparent\)\}/);
  assert.match(css, /\.sr-only\{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect\(0 0 0 0\)!important;clip-path:inset\(50%\)!important;white-space:nowrap!important;border:0!important\}/);
  assert.match(read('shell.css'), /\.as-grip:focus-visible\{outline:2px solid var\(--accent\);outline-offset:-2px\}/);
  assert.match(read('auth.css'), /\.ag-field input:focus\{[^}]*rgba\(217,160,91,\.34\)/);
  assert.match(read('darkroom.css'), /#notes:focus,#answer:focus\{outline:2px solid #c8864a;outline-offset:1px/);
});
