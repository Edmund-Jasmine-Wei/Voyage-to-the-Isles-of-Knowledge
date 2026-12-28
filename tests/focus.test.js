'use strict';
/* 专注模式接线契约：默认原版界面与 logo 不变，只有用户主动开启专注模式时才由 focus.js 接管。
   这里锁入口顺序、SW 预缓存与关键运行时钩子；视觉表现由 zhiyu-redesign 的浏览器 E2E 验证。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '../public/' + name), 'utf8');

test('focus：样式与脚本按序接入，SW 预缓存两件都不漏', () => {
  const html = read('index.html');
  const sw = read('sw.js');
  const focusCss = html.indexOf('href="focus.css"');
  const bridgeCss = html.indexOf('id="theme-bridge-css"');
  const appJs = html.indexOf('src="app.js"');
  const focusJs = html.indexOf('src="focus.js"');
  assert.ok(focusCss > -1 && bridgeCss > focusCss, 'focus.css 在主题桥之前，专注页先拿纸面变量');
  assert.ok(appJs > -1 && focusJs > appJs, 'focus.js 在 app.js 之后，才能包装 render/header');
  assert.ok(sw.includes("'focus.css'") && sw.includes("'focus.js'"), '离线预缓存缺了专注模式两件会白屏');
  assert.equal((html.match(/<link rel="stylesheet" href="focus\.css"[^>]*>/g) || []).length, 1, 'focus.css 只加载一次');
  assert.match(html, /<link rel="stylesheet" href="focus\.css" media="print" id="focus-css">/, 'focus.css 非阻塞加载（media=print，由 focus.js 切回 all），不挡首屏绘制');
  assert.doesNotMatch(html, /<link[^>]*href="focus\.css"[^>]*\son[a-z]+=/i, '禁止内联 onload（生产 CSP default-src self 会拦截）');
  assert.equal((html.match(/<script src="focus\.js" defer><\/script>/g) || []).length, 1, 'focus.js 只加载一次');
});

test('focus：只包装既有 render/header，不另起一套首页与原版 logo', () => {
  const focus = read('focus.js');
  assert.match(focus, /const origRender = window\.render;/);
  assert.match(focus, /const origHeader = window\.header;/);
  assert.match(focus, /window\.render = function \(scroll = true\)[\s\S]*?origRender\.call\(this, scroll\)[\s\S]*?fxAfterRender\(\);/);
  assert.match(focus, /window\.header = function \(\)[\s\S]*?origHeader\.apply\(this, arguments\)/);
  assert.doesNotMatch(focus, /function\s+(home|header)\s*\(/, '原版首页/页头函数保持原样，focus.js 不得劫持同名实现');
  assert.match(focus, /if \(!fxOn\(\)\) fxInjectEntry\(\);/);
  assert.match(focus, /assets\/logo-mark\.png/, '专注模式仍使用原版 logo');
});

test('focus：专注壳保留上传与学习助手入口', () => {
  const focus = read('focus.js');
  assert.match(focus, /class="fx-rail-tool is-primary" data-do="import"/);
  assert.match(focus, /class="fx-rail-tool" data-do="ai"/);
  assert.match(focus, /class="fx-top-upload" data-do="import"/);
});

test('focus：沉浸式原版页不套壳；专注模式退出文案是“休闲模式”', () => {
  const focus = read('focus.js');
  assert.match(focus, /const immersive = !custom && getComputedStyle\(header\)\.display === 'none';/);
  assert.match(focus, /fxSyncBody\(immersive\);/);
  assert.match(focus, /if \(immersive\) \{\s*app\.classList\.remove\('fx-app', 'fx-fallback'\);\s*return;\s*\}/);
  assert.match(focus, /classList\.toggle\('fx-shell', on && !immersive\);/);
  assert.match(focus, /long: '休闲模式', short: '休闲'/);
  assert.doesNotMatch(focus, /short: '原版'/);
  assert.doesNotMatch(focus, /short: '退出'/);
});

test('focus：导航名称、顺序和分组沿用原版，不用自造名称', () => {
  const focus = read('focus.js');
  const workspace = read('workspace.js');
  for (const key of ['home', 'methods', 'course', 'sea', 'threads', 'shelf', 'plan', 'wrong', 'tide', 'game']) {
    assert.match(focus, new RegExp('\\b' + key + '\\b'), '缺少原版导航项 ' + key);
  }
  for (const retired of ['今日航程', '线索暗房', '行舟星图']) {
    assert.doesNotMatch(focus, new RegExp(retired), '专注模式仍在使用自造导航名：' + retired);
  }
  for (const oldGroup of ['航前', '海上', '靠岸']) {
    assert.doesNotMatch(focus, new RegExp("fxRailGroup\\('" + oldGroup + "'"), '专注模式仍在使用自造分组名：' + oldGroup);
  }
  assert.match(workspace, /const sections=\{home:'我的资料'/);
  assert.match(focus, /fxRailGroup\('', '常用入口', \['home', 'methods'\]/);
  assert.match(focus, /fxRailGroup\('知新', '知新', \['course', 'sea', 'threads', 'shelf'\]/);
  assert.match(focus, /fxRailGroup\('温故', '温故', \['plan', 'wrong', 'tide'\]/);
  assert.match(focus, /fxRailGroup\('游戏', '游戏', \['game'\]/);
});

test('focus：仅专注模式的非首页页面收起左栏，保留点击/拖拽把手与原版二级导航', () => {
  const focus = read('focus.js');
  const css = read('focus.css');
  assert.match(focus, /const collapsed = on && !immersive && page !== 'home';/);
  assert.match(focus, /classList\.toggle\('fx-focus-collapsed', collapsed\);/);
  assert.match(focus, /function fxCrumbHtml\(page, collapsed\)/);
  assert.match(focus, /class="fx-crumb fx-crumb-sec"/);
  assert.match(focus, /data-fx-drawer-open/);
  assert.match(focus, /data-fx-drawer-close/);
  assert.match(focus, /function fxDrawerPointerDown\(event\)/);
  assert.match(focus, /document\.addEventListener\('pointerdown', fxDrawerPointerDown\)/);
  assert.match(css, /body\.fx-shell\.fx-focus-collapsed #app\.fx-app,[\s\S]*?margin-left: 0/);
  assert.match(css, /body\.fx-shell\.fx-focus-collapsed\.fx-drawer-open #fx-rail/);
  assert.match(css, /body\.fx-shell\.fx-focus-collapsed \.fx-rail-close \{ display: grid; \}/);
});

test('focus：入口在休闲模式的桌面、移动与隐藏页头页都显眼可见', () => {
  const focus = read('focus.js');
  const css = read('focus.css');
  assert.match(focus, /const label = compact \? '专注' : text\.long;/);
  assert.match(focus, /class="fx-entry fx-entry-fixed"[^>]*data-fx-toggle/);
  assert.match(focus, /if \(hiddenHeader\) \{[\s\S]*?fxEntryFixedButton\(\)/);
  assert.match(focus, /pair\.insertAdjacentHTML\('afterend', fxEntryButton\(false\)\)/);
  assert.match(focus, /firstBtn\.insertAdjacentHTML\('beforebegin', fxEntryButton\(true\)\)/);
  assert.match(css, /^\.fx-entry \{/m, '入口样式不应再被 body.fx-mode 锁住');
  assert.doesNotMatch(css, /body\.fx-mode \.fx-entry \{/);
  assert.match(css, /\.fx-entry-fixed \{[\s\S]*?position: fixed;[\s\S]*?right: 0;/);
});

test('focus：旧 HTML 的简化页全部接入，完整法庭仍保留原版入口', () => {
  const focus = read('focus.js');
  for (const page of ['learn', 'review', 'sea', 'threads', 'darkroom', 'shelf', 'pack', 'plan', 'wrong', 'tide', 'game', 'lobby']) {
    assert.ok(focus.includes("'" + page + "'"), '缺少简化页路由 ' + page);
  }
  for (const fn of ['fxHubHtml', 'fxSeaHtml', 'fxThreadsHtml', 'fxShelfHtml', 'fxPlanHtml', 'fxWrongHtml', 'fxTideHtml', 'fxGameHtml']) {
    assert.match(focus, new RegExp('function ' + fn + '\\('), '缺少简化页渲染函数 ' + fn);
  }
  assert.match(focus, /function fxIsCustomPage\(page\)/);
  assert.match(focus, /page === 'lobby' && route && route\[1\] === 'full'/);
  assert.match(focus, /if \(!app \|\| !fxOn\(\) \|\| !fxIsCustomPage\(page\)\) return;/);
  assert.match(focus, /href="#lobby\/full"/);
  assert.match(focus, /function fxMobileContextHtml\(page\)/);
  assert.match(focus, /class="fx-mobile-nav"/);
});
