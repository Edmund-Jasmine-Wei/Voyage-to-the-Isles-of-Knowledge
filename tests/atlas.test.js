'use strict';
/* atlas-lights（岛灯）契约测试 —— atlas 此前零逻辑测试，本文件先钉死：
   谓词真值表、known/done/灯 三处同源锁、四象限热区回归、aria 形状、第 5 章注记、
   firstDraw 门 + 抑制键动效门控（含 sessionStorage 降级链）、reduced-motion 必含 animation:none、
   灯与 pressed 伪元素分层、灯环对底图 WCAG 3:1 对比锁、sw CACHE v9（i18n-foundation 滚号）、BANNED 措辞扫描。
   残余已知缺口（对抗评审定案）：draw() 与 DOM 的接线（litFlags 对齐、endFrame 时序、
   class 拼装）以源码扫描锁定而非 jsdom 行为断言——本仓零依赖、页面是 Shadow DOM，
   全量假 DOM 会复刻浏览器语义反成腐源；接线锁改动即报红，双主题目检列人工项。
   函数取法仿 tests/quiz.test.js、tests/weekly.test.js 的 fnSlice 沙箱模式：
   从 public/atlas.js 源码按名切片放进 vm 运行——测试与页面跑逐字同一份实现，两头不许漂。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../public/atlas.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../public/atlas.css'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8');

// fnSlice 依赖约定：纯函数必须独立成段、收尾的 } 顶格（列 0），否则切片失败即报红。
const fnSlice = name => {
  const m = src.match(new RegExp('function ' + name + '\\([^)]*\\)\\{[\\s\\S]*?\\n\\}'));
  if (!m) throw new Error('atlas.js 缺少独立成段（收尾 } 顶格）的纯函数 ' + name);
  return m[0];
};
const NAMES = ['atlasKnown', 'atlasIslandLit', 'atlasPlacardLabel', 'atlasPlacesText', 'atlasMakeLitGate'];
const A = vm.runInNewContext(NAMES.map(fnSlice).join('\n') + '\n({' + NAMES.join(',') + '})');

// 措辞红线（新灯语屏）：掌握度/百分比/评级/连胜类词、惩罚叙事、裸百分号。
const BANNED = /掌握度|百分比|正确率|评级|分数|连胜|连击|断链|断了|惩罚|%/;

// —— 组 1.1 谓词真值表 ——
const PTS = [
  { id: 'a', track: { ok: true } },
  { id: 'b', track: { ok: true } },
  { id: 'c', track: { ok: false } },
  { id: 'd', track: { ok: 1 } },          // 非严格 true 不算末次答对
  { id: 'e' },                            // 示例课形态：无 track
  { id: 'f', track: null },
];
const get = i => PTS[i];

test('谓词真值表：全对才亮、一错即灭、无 track 灭、空章不亮（D1）', () => {
  assert.equal(A.atlasIslandLit([0, 1], get), true, '两颗都末次答对 → 亮');
  assert.equal(A.atlasIslandLit([0, 1, 2], get), false, '掺一颗 ok:false → 灭');
  assert.equal(A.atlasIslandLit([0, 3], get), false, 'ok:1 非严格 true → 灭');
  assert.equal(A.atlasIslandLit([0, 4], get), false, '无 track（示例课）→ 灭，不报错');
  assert.equal(A.atlasIslandLit([0, 5], get), false, 'track:null → 灭');
  assert.equal(A.atlasIslandLit([], get), false, '空章不亮（至少一颗前置）');
  assert.equal(A.atlasIslandLit(null, get), false);
  assert.equal(A.atlasIslandLit(undefined, get), false);
  assert.equal(A.atlasIslandLit([0], get), true, '孤颗练对也亮');
  assert.equal(A.atlasKnown(PTS[0]), true);
  assert.equal(A.atlasKnown(PTS[2]), false);
  assert.equal(A.atlasKnown(PTS[4]), false);
  assert.equal(A.atlasKnown(null), false);
  assert.equal(A.atlasKnown(undefined), false);
});

test('同源锁：亮灯谓词、done 勾、known 计数三处同一函数，全库无第二份公式', () => {
  // track.ok===true 判定只许出现在 atlasKnown 一处
  assert.equal((src.match(/track\.ok\s*===\s*true/g) || []).length, 1,
    'known 判定必须单点住在 atlasKnown——出现第二处就是第二套真值');
  // every 拷贝必须消灭干净：全文件只许 atlasIslandLit 内部那一处
  assert.equal((src.match(/\.every\(/g) || []).length, 1,
    'D1：every 谓词全文件唯一（岛灯即原 placard done）');
  assert.match(fnSlice('atlasIslandLit'), /\.every\(/, '唯一的 every 就在 atlasIslandLit 里');
  // 行为级同源：岛灯 === 该章 known 计数满员且非空
  for (const idx of [[0, 1], [0, 1, 2], [3], [4], []]) {
    const every = idx.length > 0 && idx.every(j => A.atlasKnown(get(j)));
    assert.equal(A.atlasIslandLit(idx, get), every, '夹具 ' + JSON.stringify(idx) + ' 与 known 口径逐章一致');
  }
  // placard 模板：打勾与 lit class 吃同一个 lit 变量（done? 已不存在）
  assert.match(src, /lit\?ico\('circle',14\)/, '整章完成勾直接由 lit 变量驱动');
  assert.doesNotMatch(src, /done\?ico/, '旧的 done 局部量已并入 lit，不留第二判定');
  // 页面局部 known 就是 atlasKnown 的别名
  assert.match(src, /const known=atlasKnown;/, 'known 别名指向导出纯函数');
  // 纯函数挂 window 供沙箱与后续复用
  for (const n of NAMES) assert.ok(src.includes('window.' + n + '=' + n), n + ' 需 window 导出');
});

test('四象限热区与既有交互零回归（先钉再动刀，D6）', () => {
  assert.ok(src.includes('const positions=[[25,39],[75,42],[27,86],[75,85]];'), '四岛坐标原样');
  assert.match(src, /box\.width\/2\?1:0\)\+\(event\.clientY-box\.top>=box\.height\*\.46\?2:0/,
    '象限公式原样：横半区×0.46 分界');
  assert.match(src, /\[data-chapter="'\+j\+'"\]'\);if\(pin\)pin\.click\(\)/, '象限命中仍 click 对应 pin');
  assert.ok(src.includes('data-chapter="${(at+1)%chapters.length}"'), 'strip 下一章不动');
  assert.ok(src.includes('data-chapter="${(at+chapters.length-1)%chapters.length}"'), 'strip 上一章不动');
  assert.ok(src.includes("select(list.find(i=>!known(all[i]))??list[0],true)"), '切章落到首个未稳考点');
  assert.ok(src.includes("document.addEventListener('ae:fragments',onFragments)"), '拾片重绘通路不动');
  assert.ok(src.includes('data-mode'), '四练习入口不动');
});

// —— 组 1.2 契约钉 ——
test('aria-label 形状：第 N 章 · 已亮 n/m 考点，满员才追加「已点亮」（D6）', () => {
  assert.equal(A.atlasPlacardLabel('灯塔', 1, 6, 6), '第 02 章 灯塔 · 已亮 6/6 考点 · 已点亮');
  assert.equal(A.atlasPlacardLabel('帆船港', 0, 5, 6), '第 01 章 帆船港 · 已亮 5/6 考点');
  assert.equal(A.atlasPlacardLabel('渔村', 3, 0, 4), '第 04 章 渔村 · 已亮 0/4 考点');
  assert.match(A.atlasPlacardLabel('瀑布山', 2, 2, 3), /^第 \d{2} 章 .+ · 已亮 \d+\/\d+ 考点$/);
  assert.doesNotMatch(A.atlasPlacardLabel('瀑布山', 2, 2, 3), /已点亮/, '未满员不谎称点亮');
  // placard 按钮：aria-label 与 title 同串（悬停/聚焦说明含 n/m 事实计数）
  assert.match(src, /aria-label="\$\{h\(label\)\}"/);
  assert.match(src, /title="\$\{h\(label\)\}"/);
  assert.doesNotMatch(src, /已掌握 \$\{itemsOf/, 'placard 旧「已掌握」tooltip 已换灯语口径');
  // honest-polish 组 2：旧「已掌握」债已还清——mastery 迷你条、reader topline、空态全部改「已练对」事实口径，
  // 全站扫描锁见 tests/honesty.test.js。此处钉死 atlas.js 不再出现"已掌握"。
  assert.equal((src.match(/已掌握/g) || []).length, 0, 'D2 措辞债清零：atlas 不再出现"已掌握"');
  assert.doesNotMatch(src, /}%\s*<\/b>|0%\s*<\/b>/, 'atlas 撤裸%大字：mastery 不再渲染百分比 <b>（mini bar 走 class）');
  assert.ok((src.match(/已练对/g) || []).length >= 2, '已练对事实口径上线（mastery 与 topline）');
});

test('第 5 章起的「亮 n/m」注记与既有文案前缀原样延续（D5）', () => {
  const p = A.atlasPlacesText(2, 6, i => ({ 4: [2, 6], 5: [0, 3] })[i]);
  assert.ok(p.startsWith('第 03 章  /  06　地图标出前四章'), '旧前缀逐字保留');
  assert.ok(p.includes('第 05 章 亮 2/6'), '第 5 章带事实计数');
  assert.ok(p.includes('第 06 章 亮 0/3'));
  assert.equal(A.atlasPlacesText(0, 4, () => [1, 1]), '第 01 章  /  04', '≤4 章不加注也不提前四章');
  assert.equal(A.atlasPlacesText(0, 2, () => [0, 0]), '第 01 章  /  02');
  assert.ok(A.atlasPlacesText(0, 5, () => undefined).includes('第 05 章 亮 0/0'), '缺数据按 0/0 陈述，不出 NaN');
  // draw 的 #places 必须走纯函数，不留第二份拼接
  assert.ok(src.includes("q('#places').textContent=atlasPlacesText("), '#places 由 atlasPlacesText 单点产出');
});

test('图例一句话上屏且过措辞红线（D5）', () => {
  const m = src.match(/class="lit-legend">([^<]+)</);
  assert.ok(m, 'atlasMount 模板里必须有 .lit-legend 图例');
  assert.match(m[1], /t\('一座岛的每颗考点都练到末次答对，岛才亮。'\)/, '图例文案经 t() 接线（内页 i18n 批；zh 态恒等直通）');
  assert.doesNotMatch(m[1], BANNED);
});

test('BANNED 措辞扫描：新灯语的全部文案零违禁（无掌握度/百分比/评级/连胜/惩罚）', () => {
  const probes = [
    A.atlasPlacardLabel('灯塔', 1, 6, 6),
    A.atlasPlacardLabel('帆船港', 0, 1, 6),
    A.atlasPlacesText(2, 6, i => ({ 4: [2, 6], 5: [6, 6] })[i]),
    (src.match(/class="lit-legend">([^<]+)</) || [, ''])[1],
  ];
  for (const t of probes) assert.doesNotMatch(t, BANNED, '灯语文案：' + t);
});

test('动效门控：firstDraw 门 + 每账户每课每章抑制键；重绘不重播、换设备各放一次（D3）', () => {
  const mk = (opts = {}) => {
    const store = Object.assign({}, opts.seen);
    const gate = A.atlasMakeLitGate({
      courseId: 'c1',
      reduced: () => !!opts.reduced,
      accountKey: () => ('ak' in opts ? opts.ak : 'u:a@b'),
      seen: k => !!store[k],
      mark: k => { store[k] = '1'; },
    });
    return { gate, store };
  };
  const { gate, store } = mk();
  assert.equal(gate.shouldAnimate(0, true), true, '进页首绘见证新亮 → 放一次');
  assert.equal(store['zhiyu.atlas.u:a@b.c1.0'], '1', '抑制键格式 zhiyu.atlas.<accountKey>.<courseId>.<chapterIdx>');
  gate.endFrame([true, false, false, false]);
  assert.equal(gate.shouldAnimate(0, true), false, '同会话重绘不重播');
  assert.equal(gate.shouldAnimate(1, false), false, '未亮永不放');
  assert.equal(gate.shouldAnimate(1, true), true, '会话内灭→亮按门控放一次');
  assert.equal(store['zhiyu.atlas.u:a@b.c1.1'], '1');
  gate.endFrame([true, true, false, false]);
  assert.equal(gate.shouldAnimate(1, true), false, '再次重绘仍不重播');
  // 减少动态：一次也不放，且不写键（灯态样式不受影响）
  const r = mk({ reduced: true });
  assert.equal(r.gate.shouldAnimate(0, true), false);
  assert.deepEqual(r.store, {}, 'reduced 下连抑制键都不落');
  // 游客/无账户键：不放也不写，灯照常静态亮
  const g = mk({ ak: '' });
  assert.equal(g.gate.shouldAnimate(0, true), false);
  assert.deepEqual(g.store, {});
  // 本机已见证过（键在场）→ 静态亮
  const s = mk({ seen: { 'zhiyu.atlas.u:a@b.c1.0': '1' } });
  assert.equal(s.gate.shouldAnimate(0, true), false);
  // 换设备（新存储）→ 各放一次自己的首见
  assert.equal(mk().gate.shouldAnimate(0, true), true);
  // seen 抛错（隐私模式等无键环境）= 不放
  const broken = A.atlasMakeLitGate({ courseId: 'c1', reduced: () => false, accountKey: () => 'u:x', seen: () => { throw new Error('no storage'); }, mark: () => {} });
  assert.doesNotThrow(() => assert.equal(broken.shouldAnimate(0, true), false));
});

test('存储降级链钉：localStorage 写失败回退 sessionStorage，读链本地→会话、本地读败=不放（评审 F4）', () => {
  // mark：本地写失败才落会话层，两级各配 catch，绝不抛出
  assert.match(src, /mark:k=>\{try\{localStorage\.setItem\(k,'1'\)\}catch\{try\{sessionStorage\.setItem\(k,'1'\)\}catch\{\}\}\}/);
  // seen：本地命中→true；本地读抛→true（保守不放）；会话命中→true；皆无→false
  assert.match(src, /seen:k=>\{try\{if\(localStorage\.getItem\(k\)==='1'\)return true\}catch\{return true\}try\{if\(sessionStorage\.getItem\(k\)==='1'\)return true\}catch\{\}return false\}/);
});

test('draw 接线钉：lit 与 shouldAnimate 同下标同回路，endFrame 收在重绘之后，class 拼装定序（评审 F5）', () => {
  assert.match(src, /litFlags\[i\]=lit;/, '灯真值按象限下标入列');
  assert.match(src, /litGate\.shouldAnimate\(i,lit\)/, '动效门吃同一 i 与同一 lit——下标错位即红');
  assert.match(src, /litGate\.endFrame\(litFlags\)/, '帧末统一记账');
  assert.ok(src.indexOf('litGate.endFrame(litFlags)') > src.indexOf('litFlags[i]=lit'),
    'endFrame 在 placard 重建回路之后');
  assert.match(src, /class="placard\$\{lit\?' lit':''\}\$\{anim\?' lit-enter lit-breathe':''\}"/,
    '静态 lit 类与入场类拼装定序：动效必与灯态同现');
  assert.match(src, /\$\{lit\?ico\('circle',14\):''\}<\/span>/, '完成勾钉在 span 尾');
});

// 头注本身写着 .placard.lit / ::after / infinite 等字样做契约声明，
// 样式规则扫描必须先剥块注释，只扫真规则。
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, '');

test('CSS 契约：reduced-motion 扩杀 animation、灯色令牌双主题、动效一次性（D2/D4）', () => {
  const rm = cssCode.match(/@media\(prefers-reduced-motion:reduce\)\{[^\n]*/);
  assert.ok(rm, 'reduced-motion 媒体查询在场');
  assert.ok(rm[0].includes('animation:none!important'), '宪法洞修复：animation 必须一并关停');
  assert.ok(rm[0].includes('transition:none!important'), '原有 transition 关停不丢');
  assert.match(rm[0], /::(before|after)/, '伪元素动画也在射界内（style.css 先例）');
  assert.ok(cssCode.includes('--lit:#e7c991'), '纸白底灯色令牌');
  assert.ok(cssCode.includes('#efd199'), '夜航灯色预留值');
  assert.match(cssCode, /:host-context\(html\[data-theme=.dark.\]\)/, '夜航主题经 host-context 取色');
  assert.match(cssCode, /:host\(\[data-theme=.dark.\]\)/, 'host 属性兜底（FF 无 :host-context）');
  assert.match(cssCode, /@keyframes lit-pop/);
  assert.match(cssCode, /@keyframes lit-breathe/);
  assert.equal((cssCode.match(/infinite/g) || []).length, 0, '亮灯动效绝不循环（一次性军规）');
  const br = (cssCode.match(/animation:lit-breathe[^;}]+/) || [])[0];
  assert.ok(br, '.lit-breathe 挂有 animation');
  const secs = br.match(/(\d+(?:\.\d+)?)s/g) || [];
  assert.ok(secs.length && parseFloat(secs[0]) <= 3.2, '呼吸 ≤3.2s：' + br);
  assert.match(css.slice(0, 1500), /类名契约/, '文件头写类名契约声明（tide.css 惯例）');
  assert.ok(cssCode.includes('.lit-enter') && cssCode.includes('.lit-breathe') && cssCode.includes('.lit-legend'));
});

test('图层解耦：灯晕与 pressed 选中态不同层、互不引用（D2/D6 叠印可辨）', () => {
  const litRules = cssCode.match(/\.placard\.lit[^{}]*\{[^}]+\}/g) || [];
  assert.ok(litRules.length >= 3, '.placard.lit 规则在场（静态灯 + 入场 + 呼吸）');
  for (const r of litRules) {
    assert.doesNotMatch(r, /:after|::after/, '灯层不碰 pressed 用的 ::after 灯点');
    assert.doesNotMatch(r, /background:/, '灯层不刷 pressed 用的背景色');
    assert.doesNotMatch(r, /aria-pressed/, '灯规则不引用选中态');
  }
  for (const line of cssCode.split('\n')) if (line.includes('aria-pressed')) {
    assert.doesNotMatch(line, /\.lit|--lit/, 'pressed 规则不引用灯层（双向解耦）');
  }
  assert.match(cssCode, /\.placard\.lit span\{box-shadow:0 0 0 2px var\(--lit\),0 0 0 3px var\(--lit-edge\),0 0 15px 3px var\(--lit-glow\)\}/,
    '静态灯走 span box-shadow 独立层：金环+暗铜缘环+晕');
});

// WCAG 相对亮度对比（评审 F2 实证：纯金环对海图/奶油地仅 1.32–1.42:1，不达非文本 3:1，
// 故 .lit 光晕加 --lit-edge 暗铜缘环兜底；缘色不分主题——海图位图两主题同一张）。
const srgb = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); return c.map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.2)); };
const wcagCr = (h1, h2) => {
  const L = a => 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  const x = L(srgb(h1)), y = L(srgb(h2));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

test('对比锁：灯环轮廓对海图/奶油地≥3:1，金环缘环互辨，pressed+lit 两态不互吞（D2/Open Question 落地）', () => {
  const tok = n => (cssCode.match(new RegExp('--' + n + ':(#[0-9a-f]{6})')))[1];
  const sea = (cssCode.match(/\.map\{[^}]*background:(#[0-9a-f]{6})/) || [])[1];
  const cream = (cssCode.match(/\.chart\{background:(#[0-9a-f]{6})/) || [])[1];
  const navy = (cssCode.match(/\.placard\[aria-pressed=true\] span\{background:(#[0-9a-f]{6})/) || [])[1];
  assert.ok(sea && cream && navy, '底图/图版/选中底色可从 CSS 解析');
  const litP = tok('lit'), litD = (cssCode.match(/:host\(\[data-theme='dark'\]\)\{--lit:(#[0-9a-f]{6})/) || [])[1];
  const edge = tok('lit-edge');
  assert.ok(litD, '夜航灯色令牌在场');
  assert.equal(edge, '#654b1c', '暗铜缘环（实算对海 3.53:1、对奶油 6.60:1——见下断言）');
  // 缘环是灯环轮廓的真正承载：对两类最亮邻色都必须 ≥3:1
  assert.ok(wcagCr(edge, sea) >= 3, '缘 vs 海 ' + wcagCr(edge, sea).toFixed(2));
  assert.ok(wcagCr(edge, cream) >= 3, '缘 vs 奶油 ' + wcagCr(edge, cream).toFixed(2));
  // 金环与缘环彼此可辨（两主题）
  assert.ok(wcagCr(litP, edge) >= 3, '纸金环 vs 缘 ' + wcagCr(litP, edge).toFixed(2));
  assert.ok(wcagCr(litD, edge) >= 3, '夜航金环 vs 缘 ' + wcagCr(litD, edge).toFixed(2));
  // pressed+lit 叠印：灯环贴选中深底一侧、选中描边自身对底≥3:1（spec「互不吞没」）
  assert.ok(wcagCr(litP, navy) >= 3, '纸金环 vs 选中底 ' + wcagCr(litP, navy).toFixed(2));
  assert.ok(wcagCr(litD, navy) >= 3, '夜航金环 vs 选中底 ' + wcagCr(litD, navy).toFixed(2));
  // 呼吸动画全程带缘环（keyframe 两停均引 --lit-edge），动效期对比不塌
  const kf = (cssCode.match(/@keyframes lit-breathe\{[^}]+\}[^}]+\}/) || [''])[0];
  assert.equal((kf.match(/--lit-edge/g) || []).length, 2, 'lit-breathe 0/100% 与 45% 两停都锁缘环');
});

test('sw 滚号 v9，PRECACHE 保留 atlas 两件（i18n-foundation D6 在 v8→v9 之上追加语言文件）', () => {
  assert.match(sw, /const CACHE = 'zhiyu-static-v43'/);
  assert.doesNotMatch(sw, /zhiyu-static-v8/, '不留旧号');
  assert.ok(sw.includes("'atlas.js'") && sw.includes("'atlas.css'"), 'atlas 两件仍在清单');
  assert.ok(sw.includes("'assets/atlas-map.webp'"), '地图素材不换（本件零美术）');
});
