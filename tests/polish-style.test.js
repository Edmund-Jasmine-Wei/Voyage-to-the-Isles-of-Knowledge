'use strict';
/* honest-polish 组 1（样式路）契约测试 —— 对比现算锁 + 字面量钉：
   ① fragments.css 暗色挑战/再辩按钮：[data-theme=dark] 深墨字对 --warm 金底（style.css
      暗色令牌 #d9a05b）现算 WCAG ≥4.5，hover 提亮金 #e3b273 同钉；白字旧态留档为反例证据。
   ② auth.css：登录/注册输入 font-size 16px（iOS 焦点缩放门槛）、卡底行内链接与游客钮
      触点 ≥36px、430px 断点含卡内边距收缩——字面量钉。
   ③ home.css：轮播页码半透胶囊底——白字对胶囊与纯白/纯黑两极端合成色现算 ≥4.5（双主题）。
   ④ tide.css：.td-cast-no 对夜航底 #0f1c2e 现算 ≥4.5（审计旧值 #5f7891=3.74:1）。
   色值一律从源码正则解析现算（仿 tests/atlas.test.js 对比锁），改色即重算、不达标即红；
   亮度换算沿用 atlas.test 同一 srgb/wcagCr 口径（2.2 gamma 近似），两文件判定基准不分叉。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = n => fs.readFileSync(path.join(__dirname, '../public/' + n), 'utf8');
const frag = read('fragments.css');
const auth = read('auth.css');
const home = read('home.css');
const tide = read('tide.css');
const style = read('style.css');

// —— 与 atlas.test.js 逐字同源的 WCAG 原语 ——
const srgb = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); return c.map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.2)); };
const wcagCr = (h1, h2) => {
  const L = a => 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  const x = L(srgb(h1)), y = L(srgb(h2));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
// alpha 合成：前景 #rrggbb 以 a 覆盖底色，返回不透明等效色（胶囊底对照片亮/暗端用）。
const over = (fg, a, bg) => {
  const p = i => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a));
  return '#' + [1, 3, 5].map(i => p(i).toString(16).padStart(2, '0')).join('');
};

// —— ① 暗色挑战/再辩按钮（fragments.css:149/152 族）——
test('暗色 .btn.warm/.claim-challenge 深墨字，对 --warm 金底现算 ≥4.5:1（honest-polish 1.1）', () => {
  const warmDark = (style.match(/\[data-theme=dark\][^}]*--warm:(#[0-9a-f]{6})/) || [])[1];
  assert.equal(warmDark, '#d9a05b', '暗色 --warm 仍为审计实拍的金底 #d9a05b（style.css 钉）');
  const rule = frag.match(/\[data-theme=dark\] \.btn\.warm,\[data-theme=dark\] \.claim-challenge\{color:(#[0-9a-f]{6})\}/);
  assert.ok(rule, '暗色挑战/再辩按钮有深墨字规则（选择器成对钉死，漏一个即红）');
  const ink = rule[1];
  assert.ok(wcagCr(ink, warmDark) >= 4.5, '墨字 vs 金底 ' + wcagCr(ink, warmDark).toFixed(2) + '（原白字仅 ' + wcagCr('#ffffff', warmDark).toFixed(2) + '）');
  const hover = frag.match(/\[data-theme=dark\] \.btn\.warm:hover,\[data-theme=dark\] \.claim-challenge:hover\{background:(#[0-9a-f]{6});color:(#[0-9a-f]{6})\}/);
  assert.ok(hover, '暗色 hover 有独立态（不得回落到深棕白字——金族保持深墨）');
  assert.ok(wcagCr(hover[2], hover[1]) >= 4.5, 'hover 墨字 vs 提亮金 ' + wcagCr(hover[2], hover[1]).toFixed(2));
  // cc-sub 靠 .85 透明度弱化，混色等效值也须够 4.5（小字同样受宪法管）
  const sub = frag.match(/\.claim-challenge \.cc-sub\{[^}]*opacity:([.\d]+)/);
  assert.ok(sub, 'cc-sub 透明度声明在场');
  const subEff = over(ink, parseFloat(sub[1]), warmDark);
  assert.ok(wcagCr(subEff, warmDark) >= 4.5, 'cc-sub 混色后 vs 金底 ' + wcagCr(subEff, warmDark).toFixed(2));
  // 亮色两态不动（#9e522e 底白字本就达标），防样式路越权改亮色
  assert.match(frag, /\.btn\.warm\{background:var\(--warm\);color:#fff/, '亮色 .btn.warm 白字维持原样');
});

// —— ② auth.css：16px 输入 / 触点 / 小屏断点 ——
test('auth 登录注册输入 font-size 16px，15px 不留（iOS 焦点缩放门槛，honest-polish 1.2）', () => {
  const field = auth.match(/\.ag-field input\{[^}]*font-size:(\d+)px/);
  assert.ok(field, '.ag-field input 显式 font-size 在场');
  assert.equal(field[1], '16', '输入字号钉死 16px');
  assert.doesNotMatch(auth, /\.ag-field input\{[^}]*font-size:15px/, '不留 15px 旧字号');
});

test('auth 卡底行内链接与游客钮触点 ≥36px，430px 断点收卡内边距（honest-polish 1.2）', () => {
  const link = auth.match(/\.ag-link\{[^}]*min-height:(\d+)px/);
  assert.ok(link, '.ag-link 显式 min-height');
  assert.ok(parseInt(link[1], 10) >= 36, '行内链接触点 ' + link[1] + 'px ≥36');
  assert.match(auth, /\.ag-link\{[^}]*display:inline-flex[^}]*align-items:center/, '行内链接以 inline-flex 撑起触点');
  const ghost = auth.match(/\.ag-ghost\{[^}]*min-height:(\d+)px/);
  assert.ok(ghost, '.ag-ghost（游客体验钮所在族）显式 min-height');
  assert.ok(parseInt(ghost[1], 10) >= 36, '游客钮触点 ' + ghost[1] + 'px ≥36');
  const mq = auth.match(/@media \(max-width:430px\)\{([\s\S]*?)\n\}/);
  assert.ok(mq, '430px 小屏断点块在场');
  assert.match(mq[1], /\.ag-card\{padding:/, '断点内含 auth 卡内边距收缩');
  assert.match(mq[1], /\.ag-root\{padding:/, '断点内含覆盖层留白收缩');
});

// —— ③ home.css：轮播页码半透胶囊底 ——
test('ah-control 页码胶囊底：白字对照片亮/暗两极端合成现算均 ≥4.5:1（honest-polish 1.1）', () => {
  const rule = home.match(/\.ah-control\{[^}]*\}/);
  assert.ok(rule, '.ah-control 基础规则在场');
  const block = rule[0];
  const cap = block.match(/background:(#[0-9a-f]{6})([0-9a-f]{2})/);
  assert.ok(cap, '声明 8 位十六进制半透胶囊底');
  const fgRaw = (block.match(/color:(#[0-9a-f]{3}|#[0-9a-f]{6})/) || [])[1];
  assert.ok(fgRaw, '页码前景色显式声明');
  const fg = fgRaw.length === 4 ? '#' + [...fgRaw.slice(1)].map(c => c + c).join('') : fgRaw;
  const [, capBg, capAHex] = cap;
  assert.equal(fg.toLowerCase(), '#ffffff', '页码前景维持白字');
  assert.match(block, /border-radius:999px/, '胶囊底为圆角胶囊形');
  const alpha = parseInt(capAHex, 16) / 255;
  assert.ok(alpha >= 0.6 && alpha <= 0.9, '胶囊透明度 .8 档带内（更透则亮端失守）：' + alpha.toFixed(2));
  // 双主题/任意照片极端：胶囊盖纯白（浅天区、700px 下浅色渐变带）与纯黑（夜航最暗）
  const crW = wcagCr(fg, over(capBg, alpha, '#ffffff'));
  const crB = wcagCr(fg, over(capBg, alpha, '#000000'));
  assert.ok(crW >= 4.5, '白字 vs 胶囊⊕亮端 ' + crW.toFixed(2));
  assert.ok(crB >= 4.5, '白字 vs 胶囊⊕暗端 ' + crB.toFixed(2));
});

// —— ④ tide.css：暗色序号提对比 ——
test('td-cast-no 对夜航底 #0f1c2e 现算 ≥4.5:1（审计旧值 3.74:1 清零，honest-polish 1.1）', () => {
  const bg = (tide.match(/\.td-cast-list li\{[^}]*background:(#[0-9a-f]{6})/) || [])[1];
  assert.equal(bg, '#0f1c2e', '序号所在列表底仍为夜航墨蓝');
  const no = (tide.match(/\.td-cast-no\{[^}]*color:(#[0-9a-f]{6})/) || [])[1];
  assert.equal(no.toLowerCase(), '#7492b0', '序号色定稿 #7492b0（提亮但仍暗于 meta #8fa5c0 保层级）');
  assert.notEqual(no, '#5f7891', '旧审计违例色不得回潮');
  assert.ok(wcagCr(no, bg) >= 4.5, '序号 vs 底 ' + wcagCr(no, bg).toFixed(2) + '（旧值 ' + wcagCr('#5f7891', bg).toFixed(2) + '）');
});
