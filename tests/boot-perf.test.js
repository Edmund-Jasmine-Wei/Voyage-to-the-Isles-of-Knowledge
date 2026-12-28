'use strict';
/* 首屏加速契约：
   —— index.html 的所有启动脚本带 defer（并行下载、按序执行），不再串行阻塞解析；
   —— 仅在特定路由使用的重模块（行海 sea/constellation、法庭 debate/boost）与它们的样式移出首屏，
     由 route-assets.js 的 GROUPS 按需加载（boost.js 必须在 debate.js 之后，因其顶层包装 dbInit/renderDebate）；
   —— tutor.js 仍随首屏：练习/错题本/导入页也调用它导出的 variantQuestion/enrichPoint/aiAsk，不能只按抽屉懒加载；
   —— app.js 对尚未加载的 debate/seaVisit 做 typeof 防护；
   —— 懒加载资源仍在 sw.js 预缓存清单里，离线打开对应路由不掉链子。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pub = n => fs.readFileSync(path.join(__dirname, '../public', n), 'utf8');
const exists = n => fs.existsSync(path.join(__dirname, '../public', n));

test('index.html：启动脚本全部 defer，页面专属重资源不在首屏下发', () => {
  const html = pub('index.html');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(scripts.length >= 15, '启动脚本清单异常: ' + scripts.length);
  assert.equal((html.match(/<script /g) || []).length, scripts.length, '只允许外链脚本，不允许内联阻塞脚本');
  const blocking = [...html.matchAll(/<script (?![^>]*\bdefer\b)[^>]*src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(blocking, [], '以下启动脚本缺少 defer：' + blocking.join(', '));
  for (const gone of ['debate.js', 'boost.js', 'sea.js', 'constellation.js']) {
    assert.ok(!scripts.includes(gone), gone + ' 应改为按需加载，不应出现在首屏脚本里');
  }
  assert.ok(scripts.includes('tutor.js'), 'tutor.js 仍随首屏（其他页面的 AI 变式/补全/答疑复用其导出函数）');
  for (const s of scripts) assert.ok(exists(s), 'index.html 引用了不存在的脚本 ' + s);
  for (const css of ['debate.css', 'sea.css', 'constellation.css', 'tide.css']) {
    assert.ok(!html.includes('href="' + css + '"'), css + ' 应改为按需加载，不应阻塞首屏渲染');
  }
  // 大型样式 focus.css（~78KB）不再阻塞首屏：media=print，由 focus.js 切回 all（仍在主题桥之前，层叠顺序不变）；
  // 不用内联 onload —— 生产 CSP default-src 'self' 会拦截内联事件处理器。
  assert.match(html, /<link rel="stylesheet" href="focus\.css" media="print" id="focus-css">\s*<link rel="stylesheet" id="theme-bridge-css" href="theme-bridge\.css">/);
  assert.doesNotMatch(html, /<link[^>]*href="focus\.css"[^>]*\son[a-z]+=/i);
  assert.ok(pub('focus.js').includes("const focusSheet = document.getElementById('focus-css');"), 'focus.js 需把非阻塞样式切回 all');
  assert.ok(pub('focus.js').includes("if (focusSheet) focusSheet.media = 'all';"));
  // 顺序不变量：核心 → 工作区 → 路由资源 → 应用 → 专注模式（focus 包装 render/header）
  const at = s => scripts.indexOf(s);
  for (const s of ['core.js', 'workspace.js', 'weekly.js', 'fragments.js', 'route-assets.js', 'app.js', 'focus.js']) {
    assert.ok(at(s) > -1, '首屏缺少 ' + s);
  }
  assert.ok(at('core.js') < at('workspace.js') && at('workspace.js') < at('route-assets.js'));
  assert.ok(at('route-assets.js') < at('app.js') && at('app.js') < at('focus.js'));
});

test('route-assets：行海/法庭/大厅按需分组，法庭组 boost 在 debate 之后，SW 预缓存齐全', () => {
  const ra = pub('route-assets.js');
  assert.match(ra, /sea:\{css:\['sea\.css','constellation\.css'\],js:\['sea\.js','constellation\.js'\]\}/);
  for (const page of ['debate', 'lobby', 'game']) {
    assert.match(ra, new RegExp(page + ":\\{css:\\['debate\\.css'\\],js:\\['debate\\.js','boost\\.js'\\]\\}"),
      page + ' 组应含 debate.css、debate.js、boost.js');
  }
  assert.ok(!/tutor:\{css:\[\],js:/.test(ra), 'tutor.js 不单独做懒加载组');
  assert.match(ra, /tide:\{css:\['tide\.css'\],js:\[\]\}/, '记忆潮汐样式只在 tide 路由加载');
  const cssList = [...ra.matchAll(/'([\w.-]+\.css)'/g)].map(m => m[1]);
  const jsList = [...ra.matchAll(/'([\w.-]+\.js)'/g)].map(m => m[1]);
  for (const f of [...cssList, ...jsList]) assert.ok(exists(f), 'GROUPS 引用了不存在的资源 ' + f);
  // boost.js 顶层 const _dbInitB=dbInit 依赖 debate.js 已执行：组内顺序固定为 debate → boost
  const sw = pub('sw.js');
  for (const f of ["'sea.js'", "'constellation.js'", "'debate.js'", "'boost.js'", "'tutor.js'",
    "'sea.css'", "'constellation.css'", "'debate.css'"]) {
    assert.ok(sw.includes(f), 'sw.js 预缓存缺少懒加载资源 ' + f);
  }
});

test('懒加载接线：未加载模块的状态变量有 typeof 防护，路由入口仍走 ensureRouteAssets', () => {
  const app = pub('app.js');
  assert.match(app, /if\(page!=='sea'&&typeof seaVisit!=='undefined'\)seaVisit=null;/);
  assert.match(app, /if\(route\[0\]!=='debate'&&typeof debate!=='undefined'\)debate=null;/);
  assert.match(app, /case 'ai':return openTutor\(c,p\);/);
  // 行海/法庭/大厅的入口仍走路由渲染，不绕过 ensureRouteAssets
  assert.match(app, /page==='sea'\?seaView\(c\)/);
  assert.match(app, /page==='debate'\?debateView\(\)/);
  assert.match(app, /window\.addEventListener\('hashchange',async\(\)=>\{[\s\S]*?await ensureHashAssets\(\)/);
  assert.match(pub('route-assets.js'), /async function ensureRouteAssets\(page\)\{/);
  // 其他页面依赖 tutor.js 的全局导出：确属首屏不可省
  for (const token of ['globalThis.aiAsk = ask;', 'globalThis.variantQuestion = async function variantQuestion(c, p, q) {', 'globalThis.enrichPoint = async function enrichPoint(c, p) {', 'globalThis.openTutor = function openTutor(c, p) {']) {
    assert.ok(pub('tutor.js').includes(token), 'tutor.js 导出缺失: ' + token);
  }
  for (const [file, token] of [['practice.js', 'globalThis.variantQuestion'], ['imports.js', 'await enrichPoint(c,p)'], ['sea.js', 'globalThis.aiAsk']]) {
    assert.ok(pub(file).includes(token), file + ' 依赖 tutor.js 导出 ' + token);
  }
});

test('首屏图片体积上限：英雄图/焦点图/品牌图/星图已压缩，防回涨', () => {
  const size = f => fs.statSync(path.join(__dirname, '../public/assets/', f)).size;
  const limits = { 'coast.webp': 90 * 1024, 'voyage.webp': 48 * 1024, 'logo-mark.png': 16 * 1024, 'atlas-map.webp': 320 * 1024 };
  for (const [f, max] of Object.entries(limits)) {
    const bytes = size(f);
    assert.ok(bytes > 1024 && bytes <= max, f + ' 体积 ' + bytes + ' 超过上限 ' + max + '（请保持压缩后的版本）');
  }
  // 首页英雄区与焦点卡的背景图仍由 CSS 引用，且都在 SW 预缓存清单里
  assert.ok(pub('home.css').includes("assets/coast.webp"));
  assert.ok(pub('focus.css').includes("assets/voyage.webp"));
  const sw = pub('sw.js');
  for (const f of ['assets/coast.webp', 'assets/voyage.webp', 'assets/atlas-map.webp', 'assets/logo-mark.png']) {
    assert.ok(sw.includes("'" + f + "'"), 'sw.js 预缓存缺少 ' + f);
  }
});
