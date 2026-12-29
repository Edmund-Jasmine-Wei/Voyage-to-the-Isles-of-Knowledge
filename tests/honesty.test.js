'use strict';
/* honest-polish 组 2「措辞与游客路」收口测试
   —— 措辞全站扫描锁（已掌握/掌握度/正确率/裸%大字命中 0）
   —— 示例排除统一谓词（c.sample==null，禁新建第二谓词名）：课程行/侧栏徽标/学习动态/计划页
   —— 游客前置：写入口 guestLock 置 disabled + 「登录后使用」；导入框 / 法庭大厅 CTA
   —— 法庭三血条一次性图例门（dbMakeGuideGate 纯函数 + 接线扫描）
   沙箱取法仿 tests/workspace.test.js、tests/court.test.js：vm 逐字跑同一份实现，两头不许漂。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');

const read = n => fs.readFileSync(path.join(__dirname, '../public/' + n + '.js'), 'utf8');

// 本路负责的可见面（措辞与游客路）
const SURFACE = ['atlas', 'views', 'workspace', 'qingdeng', 'transfer', 'debate', 'imports', 'fragments', 'sea'];

// 跨路债务账：本批实现曾把 ae-kit/tidepost 登记为例外（实现代理只能动自己文件面）。
// 集成路已按评审 honest-3 清零这 5+1 处可见串，例外清单随之封死——spec『全库清零/命中为零』
// 从此无豁免；后续任何文件新增违禁词，全站扫描当场亮红。本表只许为空，不许再登记债务。
const KNOWN_DEBT = [];

// —— 1) 措辞全站扫描锁 ——
// 红线词：评分/判分族（已掌握/正确率）全站禁止；「掌握度」经 2026-12 统一知识点对象改造批准，
// 只允许出现在共享对象展示面（知屿考点行/展开指标、行海出题卡回写、学习助手工具卡、错题本绑定展示），其余文件照旧禁止。
// 裸%大字：进度曾以 `<b>${percent}%</b>` / `${percent}% 掌握` 形态渲染，D2 要求删除，仍在全站禁止。
const BANNED_WORDS = /已掌握|掌握度|正确率/g;
const BANNED_SCORE_WORDS = /已掌握|正确率/g;
const MASTERY_SURFACES = new Set(['atlas', 'sea', 'tutor', 'zhujuan', 'workbook']);
const BANNED_PCT = /}%\s*<\/b>|%\s*掌握|掌握\s*<\/b>|<b>\s*\d+\s*%/g;
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('措辞全站扫描锁：评分词零违禁、掌握度仅限统一知识点对象三面、零裸%大字', () => {
  const allJs = fs.readdirSync(path.join(__dirname, '../public'))
    .filter(f => f.endsWith('.js')).map(f => f.replace(/\.js$/, ''));
  for (const n of allJs) {
    if (KNOWN_DEBT.includes(n)) continue; // 表已封死为空——见下条测试；此处逻辑保留仅为账形清晰
    const visible = stripComments(read(n));
    assert.equal((visible.match(MASTERY_SURFACES.has(n) ? BANNED_SCORE_WORDS : BANNED_WORDS) || []).length, 0,
      n + '.js 不得出现未批准的评分/掌握度文案');
    assert.equal((visible.match(BANNED_PCT) || []).length, 0, n + '.js 不得再渲染裸%进度大字');
  }
  // 本路清单必须真被扫到（防 SURFACE 漏配导致空跑）
  for (const n of SURFACE) assert.ok(allJs.includes(n), n + ' 应在 public/ 且纳入扫描');
});

test('KNOWN_DEBT 例外清单已封死为空（集成路 honest-3）：禁止再登记跨路债务', () => {
  assert.deepEqual(KNOWN_DEBT, [], '全库清零后不许再登记例外——spec『命中为零』是无条件的');
  // 正向钉：曾经的债务文件确实已洗清（防止有人回滚措辞再塞回例外表）
  for (const n of ['ae-kit', 'tidepost']) {
    const visible = stripComments(read(n));
    assert.equal((visible.match(BANNED_WORDS) || []).length, 0, n + '.js 必须保持零违禁词');
  }
});

test('措辞事实化落地：已练对 n/m 与答题/答对计数上线', () => {
  const atlas = read('atlas'), views = read('views'), ws = read('workspace');
  assert.ok((atlas.match(/已练对/g) || []).length >= 2, 'atlas mastery 与 reader topline 改「已练对」');
  assert.ok(views.includes("t('已练对 {known} / {n} 个考点'"), 'courseView 进度改事实计数（i18n 批次2 后为词条原句）');
  assert.ok(ws.includes('答对次数') && ws.includes('答题次数'), '学习动态卡改答题/答对原始计数');
  assert.ok(ws.includes("['mastered','按已练对']"), '排序项「掌握进度」改名「按已练对」');
});

// —— 2) 示例排除统一谓词 ——
function app() {
  const document = { documentElement: { dataset: {} }, querySelector: () => ({ addEventListener() {} }), addEventListener() {} };
  const context = vm.createContext({ document, crypto, matchMedia: () => ({ matches: false }) });
  const run = js => vm.runInContext(js, context);
  for (const name of ['samples', 'icons', 'core', 'views', 'workspace']) run(read(name));
  run('let genJob;state=initial();');
  return run;
}

test('示例谓词内联统一：只用 c.sample==null，禁止第二谓词名', () => {
  for (const n of ['views', 'workspace', 'sea']) {
    const src = read(n);
    assert.doesNotMatch(src, /function\s+\w*[Rr]ealCourses|function\s+\w*[Nn]onSample|function\s+realOnly/,
      n + '.js 不得新增第二套示例排除谓词（D1：统一 c.sample==null 内联）');
  }
  // 周卡口径同款谓词出现在徽标/课程行/动态处
  assert.match(read('workspace'), /filter\(\s*\w+\s*=>\s*\w+\.sample\s*==\s*null\s*\)/);
});

test('侧栏徽标与学习动态剔除示例课（错题/沉没同口径）', () => {
  const run = app();
  // 一门真实课带 2 道错题，一门示例课带 3 道错题（示例 track.ok=false 计 miss）
  run(`state.courses=[
    {id:'r1',name:'真课',sample:null,cover:0,exam:'',goal:80,minutes:30,updated:1,points:[{id:'p1',section:'a',body:'x',track:{ok:false,next:'2000-01-01'}},{id:'p2',section:'a',body:'y',track:{ok:false,next:'2000-01-01'}}],sources:[],history:[]},
    {id:'s1',name:'示例',sample:0,cover:1,exam:'',goal:80,minutes:30,updated:2,points:[{id:'q1',section:'a',body:'x',track:{ok:false,next:'2000-01-01'}},{id:'q2',section:'a',body:'y',track:{ok:false,next:'2000-01-01'}},{id:'q3',section:'a',body:'z',track:{ok:false,next:'2000-01-01'}}],sources:[],history:[]}
  ];`);
  assert.equal(run('navCount("wrong")'), 2, '错题徽标只数真实课，示例 3 道不计');
  assert.equal(run('state.courses.reduce((a,c)=>a+stats(c).wrong,0)'), 5, '反证：不剔除示例就会虚报到 5');
});

test('课程行/学习动态/计划页对示例课降级为「示例」态、不冒充战绩', () => {
  const run = app();
  run(`state.courses=[
    {id:'r1',name:'真课',sample:null,cover:0,exam:'',goal:80,minutes:30,updated:1,points:[{id:'p1',section:'a',title:'甲',body:'x',track:{ok:true},origin:'local'},{id:'p2',section:'a',title:'乙',body:'y',origin:'local'}],sources:[],history:[]},
    {id:'s1',name:'示例课',sample:0,cover:1,exam:'',goal:80,minutes:30,updated:2,points:[{id:'q1',section:'a',title:'示',body:'z',track:{ok:true},origin:'local'}],sources:[],history:[]}
  ];`);
  const realRow = run('courseRow(state.courses[0],false)');
  assert.match(realRow, /已练对 <strong>1\/2<\/strong>/, '真实课列已练对 n/m');
  assert.doesNotMatch(realRow, /已掌握/, '真实课行不再出现「已掌握」');
  const sRow = run('courseRow(state.courses[1],false)');
  assert.match(sRow, /示例/, '示例课标「示例」');
  assert.doesNotMatch(sRow, /已练对|已掌握/, '示例课不显示个人进度数字');

  run('ui.sample=0;route=["plan"];');
  const planHtml = run('plan()');
  assert.doesNotMatch(planHtml, /掌握/, '计划页措辞不再用「掌握」');
  assert.match(planHtml, /示例课/, '示例课在计划页降级为示例标识');
  assert.match(planHtml, /已练对/, '真实课在计划页显示已练对');
});

// —— 3) 游客前置：写入口 disabled + 登录引导 ——
test('guestLock：游客给写入口置 disabled + 「登录后使用」角标，非游客原样', () => {
  const run = app();
  run('guestMode=false;');
  const plain = run(`guestLock('<button type="button" data-do="import">上传资料</button>')`);
  assert.equal(plain, '<button type="button" data-do="import">上传资料</button>', '非游客零改动');
  run('guestMode=true;');
  const locked = run(`guestLock('<button type="button" data-do="import">上传资料</button>')`);
  assert.match(locked, /<button disabled aria-disabled="true"/, '游客态按钮被置 disabled');
  assert.match(locked, /登录后使用/, '游客态带「登录后使用」角标');
});

test('游客逛知屿：AI 生成 / 添加资料写入口呈现禁用态', () => {
  const run = app();
  run(`state.courses=[{id:'r1',name:'真课',sample:null,cover:0,exam:'',goal:80,minutes:30,updated:1,points:[{id:'p1',section:'a',title:'甲',body:'x',origin:'local',sourceId:'s1'}],sources:[{id:'s1',name:'n.md',type:'notes',pages:[{label:'p',text:'x'}]}],history:[]}];ui.panel='points';`);
  run('guestMode=true;');
  const html = run('courseView(state.courses[0])');
  assert.equal((html.match(/登录后使用/g) || []).length, 2, 'generate 与 add 两个写入口各一枚角标');
  assert.match(html, /<button disabled aria-disabled="true"[^>]*data-do="generate"/, 'AI 生成入口被置 disabled');
  run('guestMode=false;');
  const html2 = run('courseView(state.courses[0])');
  assert.doesNotMatch(html2, /登录后使用/, '非游客不出现禁用角标');
});

test('游客导入框 / 法庭大厅 CTA：源码钉死登录引导在位', () => {
  const imports = read('imports');
  assert.match(imports, /guestLocked\(\)\?`<div class="note"[\s\S]*?登录 \/ 注册/, '导入框打开即带游客登录横幅（复用 data-do=guest-login）');
  assert.match(imports, /游客模式下不可用。请先登录后再上传/, '游客提交时给可行动下一步而非静默失败');
  const lobby = read('debate');
  assert.match(lobby, /登录后，港口才会为你亮起/, '法庭大厅游客 CTA 改向登录引导');
  assert.match(lobby, /data-do="guest-login">登录 \/ 注册/, '大厅游客给出登录行动钮');
});

// —— 4) 法庭三血条一次性图例 ——
const dbSrc = read('debate');
const gate = vm.runInNewContext(
  (dbSrc.match(/function dbMakeGuideGate\([\s\S]*?\n\}/) || [''])[0] + '\n(dbMakeGuideGate)'
);

function mkGate(opts = {}) {
  const store = Object.assign({}, opts.seen);
  return {
    store,
    g: gate({
      accountKey: () => ('ak' in opts ? opts.ak : 'u:a@b'),
      seen: k => !!store[k],
      mark: k => { store[k] = '1'; },
    }),
  };
}

test('图例门控：首局放一次并落抑制键，重绘保持可见，关闭后不再出现（D4）', () => {
  const { g, store } = mkGate();
  assert.equal(g.show(), true, '本局首次渲染出现图例');
  assert.equal(store['zhiyu.courtguide.u:a@b'], '1', '抑制键格式 zhiyu.courtguide.<accountKey>');
  assert.equal(g.show(), true, '同局重绘仍可见（不因重绘闪现即灭）');
  g.dismiss();
  assert.equal(g.show(), false, '用户关闭后本局不再出现');
  // 换局（新 gate）：设备级抑制键已在 → 不再打扰
  assert.equal(mkGate({ seen: { 'zhiyu.courtguide.u:a@b': '1' } }).g.show(), false);
  // 游客 / 无账户键：不写键、不放（游客本就进不了对局）
  const anon = mkGate({ ak: '' });
  assert.equal(anon.g.show(), false);
  assert.deepEqual(anon.store, {}, '无账户键不落抑制键');
  // seen 抛错（隐私模式无键环境）= 保守不放
  const broken = gate({ accountKey: () => 'u:x', seen: () => { throw new Error('no storage'); }, mark: () => {} });
  assert.doesNotThrow(() => assert.equal(broken.show(), false));
});

test('图例接线钉：血条上方渲染、reduced-motion 不遮蔽、关闭动作有落点', () => {
  assert.match(dbSrc, /\$\{dbGuide && dbGuide\.show\(\) \? dbGuideLegend\(\) : ''\}\s*\n\s*\$\{dbBar\(t\)\}/, '图例插在血条之前（上方一行）');
  assert.match(dbSrc, /class="db-guide" role="note"/, '图例是可读 note 角色');
  assert.match(dbSrc, /data-do="db-guide-close"/, '可关闭');
  assert.match(dbSrc, /if \(a === 'db-guide-close'\)/, 'dbAction 处理关闭并重绘');
  // 图例文案过措辞红线（无掌握度/正确率/裸%、无打分词），与 court.test doesNotMatch 同一红线
  const legend = (dbSrc.match(/class="db-guide-txt">([\s\S]*?)<\/span>/) || [, ''])[1];
  assert.ok(legend, '图例文案在位');
  assert.doesNotMatch(legend, /掌握度|正确率|已掌握|评级|得分|\d+\s*分|%|％/, '图例文案零违禁');
  // 纯静态文本，无 animation 依赖 → reduced-motion 天然可见
  assert.doesNotMatch(dbSrc, /db-guide[\s\S]{0,40}animation/, '图例不挂动效，reduced-motion 无碍');
});

test('dbInit 每局重置图例门，杜绝跨局误抑制', () => {
  assert.match(dbSrc, /dbGuide\s*=\s*dbGuideGate\(\);/, 'dbInit 内重置图例门');
});

// —— 5) 集成批补钉（评审 honest-1/2/4/5）：徽标与目标页同源、游客原文阅读器、图志示例降级 ——
function fullApp() {
  const document = { documentElement: { dataset: {} }, querySelector: () => ({ addEventListener() {} }), addEventListener() {} };
  const context = vm.createContext({ document, crypto, matchMedia: () => ({ matches: false }) });
  const run = js => vm.runInContext(js, context);
  // zhujuan.js 挂 window 导出，window 必须先于它存在；tide.js 顶层 window 防护，顺序无关。
  for (const name of ['samples', 'icons', 'core', 'views', 'workspace', 'tide']) run(read(name));
  run('let genJob;state=initial();window={};');
  run(read('zhujuan'));
  return run;
}

test('记忆潮汐页与徽标同源（评审 honest-1）：day-0 播报不再虚报「27 个考点正在沉」', () => {
  const run = fullApp();
  // 默认模式 day-0：三门示例课被 initial() 种子化，真实课为零
  run('state=initial();');
  assert.equal(run('navCount("tide")'), 0, '徽标不含示例');
  const html = run('tideView()');
  assert.doesNotMatch(html, /<b>27<\/b>|<b>\d+<\/b><span>个考点<br>正在沉/, 'day-0 沉没播报整段撤下');
  assert.match(html, /海面平静——还没有复习记录/, '示例种子不算你的潮汐');
  // 一门真实课确有沉没考点：徽标数字与播报数字必须依旧同源相等
  run(`state.courses=[{id:'r1',name:'真课',sample:null,cover:0,exam:'',goal:80,minutes:30,updated:1,points:[
    {id:'p1',section:'a',title:'沉底',body:'x',track:{day:dateKey(-12),correct:0,miss:2,tries:2,last:dateKey(-12),next:dateKey(-2)}},
    {id:'p2',section:'a',title:'还亮',body:'y',track:{day:dateKey(0),correct:3,miss:0,tries:3,last:dateKey(0),next:dateKey(1)}}],sources:[],history:[]}];`);
  const badge = run('navCount("tide")');
  const cast = (run('tideView()').match(/td-cast-big"><b>(\d+)<\/b>/) || [])[1];
  assert.ok(badge >= 1, '真实沉没考点应计入');
  assert.equal(Number(cast), badge, '徽标说几个、播报就说几个（同源重算，不再口径相反）');
});

test('错题本页与徽标同源（评审 honest-2）：#wrong 实体页（朱卷）与下拉都不含示例错题', () => {
  const run = fullApp();
  run('state=initial();'); // 三门示例课的种子错题
  assert.equal(run('navCount("wrong")'), 0, 'day-0 徽标 0');
  const html = run('window.zhujuanView()');
  assert.match(html, /data-fact="pending">0</, '勘误录「待温错题」与徽标同为 0，不再虚报 6');
  assert.doesNotMatch(html, /data-fact="pending">[1-9]/, '示例错题一律不进本体');
  // 一门真实课带 2 道错题：徽标与页面一起变成 2（同源）
  run(`state.courses=[{id:'r1',name:'真课',sample:null,cover:0,exam:'',goal:80,minutes:30,updated:1,points:[
    {id:'p1',section:'a',title:'甲',body:'x',blank:'题干一',answer:'答一',track:{ok:false,miss:1,last:dateKey(-2)}},
    {id:'p2',section:'a',title:'乙',body:'y',blank:'题干二',answer:'答二',track:{ok:false,miss:1,last:dateKey(-1)}}],sources:[],history:[]}];`);
  assert.equal(run('navCount("wrong")'), 2);
  assert.match(run('window.zhujuanView()'), /data-fact="pending">2</, '徽标 2、页面 2，同口径');
  // 源码钉：views.wrongPage（备用壳）与下拉同样剔除示例
  assert.match(read('views'), /const cs=state\.courses\.filter\(c=>c\.sample==null/);
  assert.match(read('views'), /state\.courses\.filter\(c=>c\.sample==null\)\.map\(c=>\[c\.id,c\.name\]\)/);
});

test('游客原文阅读器无裸放行的 capture 入口（评审 honest-4）：拾碎片钮 disabled+角标、双击早退、提示语分版', () => {
  const core = read('core');
  const body = (core.match(/async function showSource\([\s\S]*?\n\}/) || [''])[0];
  assert.ok(body.length > 200, '取到 showSource 函数体');
  assert.equal((body.match(/data-do="capture-fragment"/g) || []).length, 4, '划选条 + CTA 两枚拾碎片入口都在（每枚 guestLock 分支一份+回落一份）');
  assert.equal((body.match(/guestLock\(`[^`]*capture-fragment/g) || []).length, 2, '两枚入口都被 guestLock 包（游客 disabled+「登录后使用」角标）');
  assert.match(body, /guestLocked\(\)\?`\$\{h\(t\('示例课原文可以随便读——'\)\)\}<b>\$\{h\(t\('登录后'\)\)\}<\/b>\$\{h\(t\('就能把划选的句子收进知屿。'\)\)\}`/, '提示语游客分版：先告知、不诱导劳动');
  assert.match(body, /guestLocked\(\)\)\{notify\('登录后就能把这句收进知屿。'\);return\}/, '双击拾取在游客态于写请求前早退，不再「点了才被 toast 拒绝」');
  // apiWrite throw 兜底保留（D3 双层保险，不改 throw）
  assert.match(core, /游客模式仅可浏览示例课程；请登录后上传、保存或使用 AI。/);
});

test('图志屏示例课降级（评审 honest-5）：#mastery 头条换示例声明、课程名带「示例」标识', () => {
  const atlas = read('atlas');
  assert.match(atlas, /course\.sample!=null\s*\?\s*`<div><small>\$\{h\(t\('示例课程 · 不计入你的战绩'\)\)\}<\/small><\/div>`/, '示例课进图志，头条不再晒种子「已练对 n/all」');
  assert.match(atlas, /t\('已练对 \{known\} \/ \{n\} 个考点',\{known:n,n:all\.length\}\)/, '真实课仍按事实计数');
  const ae = read('ae-kit');
  assert.match(ae, /c\.sample!=null\?' '\+t\('示例'\)/, 'courseLabel：示例课在选择器/索引结果里带「示例」，不裸名');
  // 措辞替换同步进图志搜索弹层（ae-kit 已脱离 KNOWN_DEBT，全站扫描锁兜底，此处加语义钉）
  assert.match(ae, /return st\.ok===true\?t\('已练对'\)/);
  assert.match(ae, /<option value="ok">\$\{h\(t\('已练对'\)\)\}<\/option>/);
});
