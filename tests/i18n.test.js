'use strict';
/* i18n-foundation 组 1+2 门禁 —— 英文叠加机制的收口测试（design D1-D6）：
   —— t() 恒等（zh 直通、红线：中文零行为变化）、命名占位填充、en 缺失原样回落；
   —— LANG 三态解析矩阵（pref zhiyu.lang > navigator 保守判定 > 恒 zh 兜底）；
   —— registerLang 幂等合表；core.js 出口（notify/btn/iconBtn/pop/empty/confirmBox/pick）套 t 生效；
   —— public/lang/en.*.js 全部按组词表合并校验（core 先载、每文件恰一次 registerLang）：
      词表质量（值无中文、占位对称）、key 源码在场、docs/i18n-glossary.md 术语对照锁；
      上下文键 `ctx|中文原句`（t 第三参，同字异义）按中文部分核源码与术语；
   —— route-assets.js 语言预载：仅 en 态页面发请求注入（中文态零注入零执行；词表在 SW PRECACHE
      的装机期预取是 spec 钉死「断网切英」的既定代价，非页面载荷）、失败静默回中文且提示只发一次、
      core 表缺失时由 core.js LANG_BOOTSTRAP 兜底译文（评审 i18n-8）、
      LANG_GROUPS 独立于 GROUPS 形状钉；
   —— untranslated 白名单扫描（D5，评审 i18n-1/5 收紧）：扫描面=HELPERS（notify/btn/iconBtn/pop/
      empty/confirmBox/pick/t/txt）调用点的单/双引号中文字面量，要么在 en 词表、要么在白名单；
      白名单外置于 tests/untranslated.allowlist.json（JSON 不支持注释，批注走 _meta），只减不增——
      ceiling 机器锁 + git HEAD 基线逐条比对（基线在场时任何新增条目即红灯）；
      模板字面量（含 ${} 拼接）与顶层 const 烧文案点不在本扫描面——债务账本见 docs/i18n-roadmap.md；
   —— 内页批覆盖门禁：已迁移 UI 文件的中文字符串字面量必须全部入合并词表（有意不译逐条登记）；
   —— sw v9 + PRECACHE 语言文件（全部 en.*.js）。
   沙箱取法仿 tests/frontend.test.js：vm 逐字跑同一份实现，两头不许漂。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = p => path.join(__dirname, '..', 'public', p);
const read = n => fs.readFileSync(PUB(n), 'utf8');
const CJK = /[一-鿿]/;

// —— 公共 core 沙箱（只载 core.js，DOM 全桩）——
function coreApp(options = {}) {
  const node = () => ({
    innerHTML: '', textContent: '', className: '', open: false, scrollTop: 0, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    append() {}, addEventListener() {}, close() {}, showModal() {}, focus() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
  });
  const nodes = new Map();
  const querySelector = q => { if (!nodes.has(q)) nodes.set(q, node()); return nodes.get(q); };
  const store = options.prefs || {};
  const context = {
    console, nodes, crypto: require('node:crypto').webcrypto,
    fetch: options.fetch || (async () => { throw new TypeError('fetch failed'); }),
    document: {
      documentElement: { dataset: {} }, body: node(),
      querySelector, querySelectorAll: () => [], addEventListener() {}, createElement: node,
    },
    location: { protocol: 'http:', hostname: '127.0.0.1', hash: '#home' },
    history: { replaceState() {} },
    window: { scrollTo() {}, addEventListener() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
  };
  if (options.localStorage !== false) context.localStorage = {
    getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  if (options.navigator) context.navigator = options.navigator;
  vm.createContext(context);
  vm.runInContext(read('core.js'), context);
  const run = js => vm.runInContext(js, context);
  run('globalThis.ico=(n)=>n'); // icons.js 未加载：桩一个直出图标名，断言只关心文案层
  return { run, context, nodes, store };
}

// ============ D1/D2 机制 ============

test('中文态恒等直通（红线）：无偏好、无词表时 t() 原样返回，六出口字节不变', () => {
  const { run } = coreApp(); // 无 navigator / 无 localStorage 值 → auto → zh
  assert.equal(run('lang()'), 'zh');
  assert.equal(run(`t('登录')`), '登录');
  assert.equal(run(`t('已练对 {known} / {n} 个考点',{known:3,n:5})`), '已练对 3 / 5 个考点');
  // 未命中的占位原样保留（宁缺毋滥，绝不吞字）
  assert.equal(run(`t('{a} 与 {b}',{a:1})`), '1 与 {b}');
  assert.equal(run(`t('原样',{})`), '原样');
  // 出口套 t 在 zh 态与旧输出逐字一致
  assert.equal(run(`btn('open','打开','book')`), '<button type="button" class="btn primary" data-do="open" >book打开</button>');
  assert.equal(run(`iconBtn('close','close','关闭')`), '<button type="button" class="icon" data-do="close"  title="关闭" aria-label="关闭">close</button>');
  assert.equal(run(`empty('book','先添加一份学习资料','上传文件或从观澜添加示例课。')`),
    '<div class="empty"><span class="round">book</span><h3>先添加一份学习资料</h3><p>上传文件或从观澜添加示例课。</p></div>');
  assert.equal(run(`pick([['a','甲'],['b','乙']],'a')`), '<option value="a" selected>甲</option><option value="b" >乙</option>');
});

test('notify 出口内套 t()：en 命中即译、miss 回落；zh 恒等', () => {
  const { run, nodes } = coreApp({ prefs: { 'zhiyu.lang': 'en' } });
  run(`registerLang('en',{'称呼已保存。':'Name saved.'})`);
  run(`notify('称呼已保存。')`);
  assert.equal(nodes.get('#toast').textContent, 'Name saved.');
  run(`notify('没登记的话。')`);
  assert.equal(nodes.get('#toast').textContent, '没登记的话。', 'en 表查不到原样中文（不留空白）');
  const zh = coreApp();
  zh.run(`registerLang('en',{'称呼已保存。':'Name saved.'})`);
  zh.run(`notify('称呼已保存。')`);
  assert.equal(zh.nodes.get('#toast').textContent, '称呼已保存。', 'zh 表命中也不换——中文态零行为变化');
});

test('LANG 解析矩阵：三态偏好优先，auto 仅在显式非中文系统时走 en，其余一律 zh', () => {
  const cases = [
    { prefs: { 'zhiyu.lang': 'zh' }, nav: { language: 'en-US' }, want: 'zh', why: '偏好显式中文压过系统' },
    { prefs: { 'zhiyu.lang': 'en' }, nav: { language: 'zh-CN' }, want: 'en', why: '偏好显式英文压过系统' },
    { prefs: { 'zhiyu.lang': 'auto' }, nav: { language: 'zh-CN' }, want: 'zh', why: 'auto+中文系统' },
    { prefs: { 'zhiyu.lang': 'auto' }, nav: { language: 'zh' }, want: 'zh', why: 'auto+裸 zh' },
    { prefs: { 'zhiyu.lang': 'auto' }, nav: { language: 'zh-Hant-TW' }, want: 'zh', why: 'auto+繁体仍中文' },
    { prefs: { 'zhiyu.lang': 'auto' }, nav: { language: 'en-US' }, want: 'en', why: 'auto+显式非中文' },
    { prefs: { 'zhiyu.lang': 'auto' }, nav: { language: 'ja-JP' }, want: 'en', why: 'auto+日语走 en（保守判定仅此一路）' },
    { prefs: {}, nav: null, want: 'zh', why: 'auto+无 navigator（测试沙箱/异常环境）恒 zh' },
    { prefs: { 'zhiyu.lang': 'ga' }, nav: { language: 'zh-CN' }, want: 'zh', why: '非法偏好值落 auto，再走保守判定' },
  ];
  for (const c of cases) {
    const { run } = coreApp({ prefs: c.prefs, navigator: c.nav || undefined });
    assert.equal(run('lang()'), c.want, c.why);
  }
  // localStorage 整体缺失（file:// 隐私态）：不得崩——无 navigator 时保守落 zh，有则按 auto 规则
  const noStore = coreApp({ localStorage: false });
  assert.equal(noStore.run('lang()'), 'zh', '无 localStorage、无 navigator：静默兜底 zh，绝不抛');
  const noStoreEn = coreApp({ localStorage: false, navigator: { language: 'en-US' } });
  assert.equal(noStoreEn.run('lang()'), 'en', '存储缺失只影响偏好读取，auto 判定照常');
});

test('registerLang 幂等合表；重复注册与增量注册都不脏表', () => {
  const { run } = coreApp({ prefs: { 'zhiyu.lang': 'en' } });
  run(`registerLang('en',{'登录':'Sign in','取消':'Cancel'})`);
  run(`registerLang('en',{'登录':'Sign in'})`);
  assert.equal(run(`t('登录')`), 'Sign in');
  run(`registerLang('en',{'取消':'Cancel!'})`); // 后注册覆盖旧值（术语定稿修订通道）
  assert.equal(run(`t('取消')`), 'Cancel!');
  assert.equal(run(`t('没登记')`), '没登记');
  // LANGS.en 出生即带 core.js LANG_BOOTSTRAP 的 1 条兜底译文（语言包加载失败提示，评审 i18n-8）——
  // 2 条注册键 + 1 条 bootstrap = 3，合表不重复计键。
  assert.equal(run(`Object.keys(LANGS.en).length`), 3, '合表不重复计键（含 LANG_BOOTSTRAP 1 条）');
});

// ============ D1 出口收口 × en 词表 ============

test('en 态六出口全链路：按钮/弹层标题/空态/下拉选项经 t() 即时换英，未登记处保持中文', () => {
  const { run } = coreApp({ prefs: { 'zhiyu.lang': 'en' } });
  run(`registerLang('en',{'上传资料':'Upload material','设置与备份':'Settings & backup','还没有课程':'No courses yet','最近学习':'Most recent','关闭':'Close'})`);
  assert.ok(run(`btn('import','上传资料','upload')`).includes('Upload material</button>'), 'icon 桩名直出在前、译文在后');
  run(`pop('设置与备份','<p>hi</p>')`);
  assert.ok(run('modal.innerHTML').includes('<h2 id="modal-title">Settings &amp; backup</h2>'), '弹层标题收口');
  assert.ok(run('modal.innerHTML').includes('aria-label="Close"'), '弹层内置关闭钮同样收口');
  assert.ok(run(`empty('book','还没有课程','随便说明。')`).includes('<h3>No courses yet</h3>'));
  assert.ok(run(`pick([['recent','最近学习']],'recent')`).includes('>Most recent</option>'));
});

// ============ D3/D4 词表文件与术语表 ============

function loadEnTable() {
  // 评审 i18n-6：桩必须与 core.js registerLang 同款「合表」语义——同文件多次
  // registerLang('en',…) 时前几张表不得蒸发（否则词表质量/术语对照/门禁三测同瞎）。
  // 内页批次起词表按组拆分（public/lang/en.<group>.js，route-assets LANG_GROUPS 按页注入）：
  // 质量/术语对照/覆盖门禁一律按「全量合表」校验（与运行时 registerLang 合表语义一致；core 恒先载）。
  let table = null;
  const ctx = { registerLang: (c, t) => { if (c === 'en') table = Object.assign(table || {}, t); } };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', 'public', 'lang');
  const files = fs.readdirSync(dir).filter(f => /^en\..+\.js$/.test(f))
    .sort((a, b) => (a === 'en.core.js' ? -1 : b === 'en.core.js' ? 1 : a.localeCompare(b)));
  assert.ok(files.includes('en.core.js'), 'en.core.js 必须在场');
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    vm.runInContext(src, ctx);
    // 评审 i18n-6：单次 registerLang 是 D3 文件形态的钉——分段多次调用必须拆文件，
    // 否则桩合表与运行时合表都可能让"同名覆盖"悄悄改语义（每个词表文件同规）。
    assert.equal((src.match(/registerLang\(/g) || []).length, 1, f + ' 必须恰好一次 registerLang（分批按文件拆，不按调用拆）');
  }
  assert.ok(table && Object.keys(table).length > 100, '词表必须登记成表且 P0 首批成规模');
  return table;
}

test('en.core.js 词表质量：值纯文本（无中文残留、无 HTML）、命名占位与 key 对称', () => {
  const table = loadEnTable();
  for (const [k, v] of Object.entries(table)) {
    assert.equal(typeof v, 'string', k);
    assert.ok(v.length > 0, '空值词条禁止：' + k);
    assert.ok(!CJK.test(v), '值里不得残留中文（未翻就整串别收）：' + JSON.stringify(k) + '→' + JSON.stringify(v));
    assert.ok(!/[<>]/.test(v), '值为纯文本（渲染前还要过 h()），禁 HTML：' + JSON.stringify(k));
    const kp = (k.match(/\{(\w+)\}/g) || []).slice().sort().join();
    const vp = (v.match(/\{(\w+)\}/g) || []).slice().sort().join();
    assert.equal(vp, kp, '占位符集合必须与 key 一致（语序可重排，丢变量=数据缺失）：' + JSON.stringify(k));
  }
});

test('en 表 key 在中文源码里真实存在（防"编出来的词条"——zh 态永不命中的死键）', () => {
  const table = loadEnTable();
  // 只扫 public 根目录（lang/ 子目录自身不算出处）
  const sources = fs.readdirSync(path.join(__dirname, '..', 'public'))
    .filter(f => f.endsWith('.js')).map(f => read(f)).join('\n') + '\n' + read('index.html'); // 含静态壳（.skip-link 文案）
  for (const k of Object.keys(table)) {
    // 上下文键 `ctx|中文原句`（core.js t(s,vars,ctx) 第三参查表，解同字异义）：按中文部分核源码
    const srcKey = k.includes('|') ? k.slice(k.indexOf('|') + 1) : k;
    if (srcKey.includes('{')) {
      // 命名占位模板：源码以 `${expr}` 形态存在，按占位两侧的字面片段核实在场（接线批次再收紧为整串锁定）
      const frags = srcKey.split(/\{\w+\}/).filter(s => s.length >= 2);
      assert.ok(frags.length && frags.every(frag => sources.includes(frag)),
        '占位模板两侧字面须能在源码找到：' + JSON.stringify(k));
    } else {
      assert.ok(sources.includes(srcKey), '词条 key 未在任何 public JS 出现：' + JSON.stringify(k));
    }
  }
});

test('术语表：恰好 30 行、定稿≥20、待补在场且带候选备注（D4 表头）', () => {
  const md = fs.readFileSync(path.join(__dirname, '..', 'docs', 'i18n-glossary.md'), 'utf8');
  const rows = [...md.matchAll(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*$/gm)]
    .map(m => ({ zh: m[1], en: m[2], st: m[3], note: m[4] }))
    .filter(r => r.zh !== '术语' && !/^[-\s]+$/.test(r.zh));
  assert.equal(rows.length, 30, '初版 30 词（design D4）');
  assert.ok(rows.filter(r => r.st === '定稿').length >= 20, '定稿行成规模');
  assert.ok(rows.filter(r => r.st === '待补').length >= 5, '待补标注在场（防过早锁死）');
  for (const r of rows) assert.ok(r.note.trim().length > 0, '每行须有备注：' + r.zh);
});

const norm = v => String(v).toLowerCase().replace(/[-–—\s·/]+/g, ' ');
test('一词一译：en 词条命中定稿术语→值必含官方英译；key 恰为术语→值等于官方英译（允许导航复数）', () => {
  const md = fs.readFileSync(path.join(__dirname, '..', 'docs', 'i18n-glossary.md'), 'utf8');
  const rows = [...md.matchAll(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*$/gm)]
    .map(m => ({ zh: m[1], en: m[2], st: m[3] }))
    .filter(r => r.zh !== '术语' && !/^[-\s]+$/.test(r.zh) && r.st === '定稿');
  const pairs = [];
  for (const r of rows) for (const alias of r.zh.split('/').map(s => s.trim()).filter(Boolean)) pairs.push({ term: alias, en: r.en });
  const table = loadEnTable();
  for (const [k, v] of Object.entries(table)) {
    const zhKey = k.includes('|') ? k.slice(k.indexOf('|') + 1) : k; // 上下文键 `ctx|中文原句` 按中文部分锁术语
    const spans = [];
    for (const p of pairs) {
      let i = zhKey.indexOf(p.term);
      while (i >= 0) { spans.push({ start: i, end: i + p.term.length, term: p.term, en: p.en }); i = zhKey.indexOf(p.term, i + 1); }
    }
    for (const s of spans) {
      // 长术语优先：被更长术语完整覆盖的命中跳过（知屿行舟≠知屿的译名要求）
      if (spans.some(o => o !== s && o.term.length > s.term.length && o.start <= s.start && o.end >= s.end)) continue;
      assert.ok(norm(v).includes(norm(s.en)), `词条 ${JSON.stringify(k)}→${JSON.stringify(v)} 须含术语「${s.term}=${s.en}」`);
      if (zhKey === s.term) {
        const ok = norm(v) === norm(s.en) || norm(v) === norm(s.en) + 's';
        assert.ok(ok, `术语恰为 key 时值必须等于官方英译（允许复数 s）：${s.term}→${v} vs ${s.en}`);
      }
    }
  }
});

// ============ D3 语言文件注入（route-assets 就绪钩子） ============

function raApp(globals = {}, opts = {}) {
  const appended = []; // 按顺序记录注入的 <script src>
  const fail = new Set(opts.failSrc || []);
  const makeScript = () => {
    const el = { tagName: 'SCRIPT', async: true, onload: null, onerror: null, remove() {} };
    Object.defineProperty(el, 'src', {
      set(v) {
        el._src = v; appended.push(el);
        // 自动放行：src 一挂上就在微任务里派发 load/error，await 后即可断言全链；
        // 同步断言（注入顺序）必须在首个 await 之前做。failSrc 命中的源恒失败（模拟断网词表拿不到）。
        queueMicrotask(() => { if (fail.has(v)) { if (el.onerror) el.onerror(); } else if (el.onload) el.onload(); });
      },
      get() { return el._src; },
    });
    return el;
  };
  const headLink = () => ({ rel: '', href: '', getAttribute: () => null, parentNode: null, remove() {}, addEventListener() {} });
  const context = {
    console, Promise, Map, Set, queueMicrotask,
    document: {
      createElement: tag => (tag === 'script' ? makeScript() : headLink()),
      head: { querySelectorAll: () => [], appendChild() {} },
      body: { appendChild() {} },
      getElementById: () => null,
      scripts: [],
    },
    window: {},
    fetch: async () => ({ ok: true, text: async () => 'css' }),
    setTimeout,
  };
  Object.assign(context, globals);
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('route-assets.js'), context);
  return { context, appended };
}

test('route-assets：语言组表独立于 GROUPS 形状钉（features/weekly 钉的行不受影响）', () => {
  const { context } = raApp({ lang: () => 'zh', notify: () => {} });
  assert.ok(!('core' in context.RouteAssets.groups), 'GROUPS 不得并入语言文件（三处形状钉在别家测试）');
  assert.equal(context.RouteAssets.langGroups.core, 'lang/en.core.js');
});

test('zh 态页面零注入：中文用户一次语言请求都不发（spec 切回中文零成本；SW 装机预缓存除外——词表进 PRECACHE 是 spec 钉死的断网切英代价，约 15KB，页面从不执行）', async () => {
  const { context, appended } = raApp({ lang: () => 'zh', notify: () => {} });
  await context.ensureRouteAssets('atlas');
  assert.equal(appended.filter(s => s.src.startsWith('lang/')).length, 0);
  assert.ok(appended.some(s => s.src === 'atlas.js'), '组脚本照常加载');
});

test('en 态注入与静默回落：core 词表最先注入；失败=保持中文、提示只发一次、下次导航自动重试、不挡组脚本', async () => {
  const notes = [];
  const ok = raApp({ lang: () => 'en', notify: m => notes.push(m) });
  const p = ok.context.ensureRouteAssets('atlas');
  assert.equal(ok.appended.length, 1, '首个注入必须是 core 词表（先于一切组脚本）');
  assert.equal(ok.appended[0].src, 'lang/en.core.js');
  await p;
  assert.deepEqual(ok.appended.map(s => s.src), ['lang/en.core.js', 'lang/en.atlas.js', 'generate.js', 'ae-kit.js', 'atlas.js']);
  assert.equal(notes.length, 0, '成功不提示');
  await ok.context.ensureRouteAssets('home');
  assert.equal(ok.appended.filter(s => s.src === 'lang/en.core.js').length, 1, 'jsCache 去重，导航不重翻词表');
  // 失败路径：词表恒拿不到（离线快照切英）
  const bad = raApp({ lang: () => 'en', notify: m => notes.push(m) }, { failSrc: ['lang/en.core.js'] });
  await bad.context.ensureRouteAssets('home'); // 必须静默 resolve，绝不 reject 路由
  assert.deepEqual(notes, ['英文文案稍后可用，界面暂以中文继续。'], '断网切英只提示一次，界面保持中文可用（spec）');
  await bad.context.ensureRouteAssets('atlas'); // 词表没到位，组脚本照常推进（叠加层原则）
  assert.ok(bad.appended.some(s => s.src === 'atlas.js'), '语言文件失败绝不拖死路由组加载');
  assert.equal(notes.length, 1, '提示不连发');
  assert.equal(bad.appended.filter(s => s.src === 'lang/en.core.js').length, 2, '失败即逐出缓存，下次导航自然重试（网络恢复自愈）');
});

// ============ D5 门禁：未登记裸中文白名单（机制在场，只减不增） ============

// 评审 i18n-1 收紧：pick 是 core.js 已接线的出口（选项标签经 t()），必须进门禁扫描面；
// t/txt 是接线直调出口——往 t('中文串') 里塞没入表的串=死接线（en 态原样中文），同样亮红。
const HELPERS = ['notify', 'btn', 'iconBtn', 'pop', 'empty', 'confirmBox', 'pick', 't', 'txt'];
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
function cjkCallStrings(src, name) {
  const out = new Set();
  const needle = name + '(';
  let idx = 0;
  while ((idx = src.indexOf(needle, idx)) >= 0) {
    if (/[A-Za-z0-9_$]/.test(src[idx - 1] || '')) { idx += needle.length; continue; }
    let i = idx + needle.length, depth = 1, q = null, buf = '';
    while (i < src.length && depth > 0) {
      const ch = src[i];
      if (q) {
        if (ch === '\\') { buf += ch + (src[i + 1] || ''); i += 2; continue; }
        if (ch === q) { if (depth === 1 && CJK.test(buf)) out.add(buf); q = null; buf = ''; i++; continue; }
        buf += ch; i++; continue;
      }
      if (ch === "'" || ch === '"') { q = ch; buf = ''; i++; continue; }
      if (ch === '`') { let j = i + 1; while (j < src.length && src[j] !== '`') { if (src[j] === '\\') j++; j++; } i = j + 1; continue; }
      if (ch === '(') depth++; else if (ch === ')') depth--;
      i++;
    }
    idx = i + 1;
  }
  return out;
}

/* untranslated 白名单（D5，评审 i18n-5 落账外置）：清单住在 tests/untranslated.allowlist.json——
   扫描 public/*.js 帮助函数调用点（HELPERS）里的含中文字符串字面量，必须「在 en 词表」或「在本白名单」。
   白名单=已审的『暂不覆盖』快照，只减不增：_meta.ceiling 机器锁条目数上限，且 git HEAD 有基线时逐条比对
   ——任何基线里没有的新条目直接红灯（评审 i18n-5：内联数组时代，加条目=改测试即绿，已终结）。
   后续每批要么把串提进词表、要么随串删除。模板字面量（含 ${} 拼接）与顶层 const 烧文案点不在扫描面——
   盲区与批次账本记于 docs/i18n-roadmap.md，未覆盖面是显式债务而非隐形。 */
const ALLOWLIST_FILE = path.join(__dirname, 'untranslated.allowlist.json');
const ALLOWLIST_DOC = JSON.parse(fs.readFileSync(ALLOWLIST_FILE, 'utf8'));
const UNTRANSLATED_ALLOWLIST = ALLOWLIST_DOC.entries;


test('门禁：帮助函数调用点的裸中文必须入表或入白名单；白名单只减不增', () => {
  const table = loadEnTable();
  const hits = new Map();
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'public')).filter(f => f.endsWith('.js'))) {
    const src = stripComments(read(f));
    for (const h of HELPERS) for (const s of cjkCallStrings(src, h)) if (!Object.prototype.hasOwnProperty.call(table, s)) hits.set(s, f);
  }
  const notListed = [...hits.keys()].filter(s => !UNTRANSLATED_ALLOWLIST.includes(s));
  assert.deepEqual(notListed, [], '新出现的裸中文（既无词条也不在白名单）——先加词表再走批次，禁止只扩白名单：\n' + notListed.map(s => '  ' + JSON.stringify(s) + ' @' + hits.get(s)).join('\n'));
  const stale = UNTRANSLATED_ALLOWLIST.filter(s => !hits.has(s));
  assert.deepEqual(stale, [], '白名单里已消失的条目必须删掉（只减不增的镜像约束——含已提进词表的残留）：\n' + stale.map(s => '  ' + JSON.stringify(s)).join('\n'));
});

test('白名单外置 JSON 的只减不增机器锁（评审 i18n-5）：ceiling 上限 + git HEAD 基线逐条比对', () => {
  // 结构钉：JSON 无注释位，批注走 _meta（快照日期/纪律说明），条目必须是字符串数组且无重复。
  assert.ok(ALLOWLIST_DOC._meta && typeof ALLOWLIST_DOC._meta.snapshot === 'string', '_meta.snapshot 快照日期必须在场');
  assert.ok(Array.isArray(ALLOWLIST_DOC.entries) && ALLOWLIST_DOC.entries.every(s => typeof s === 'string'));
  assert.equal(new Set(ALLOWLIST_DOC.entries).size, ALLOWLIST_DOC.entries.length, '白名单条目禁止重复');
  // ceiling：条目数不得超过登记上限——降条目自由，提条目必须先过评审改这个数（diff 显眼）。
  assert.ok(ALLOWLIST_DOC.entries.length <= ALLOWLIST_DOC._meta.ceiling,
    '白名单只减不增：条目数 ' + ALLOWLIST_DOC.entries.length + ' 超过 ceiling ' + ALLOWLIST_DOC._meta.ceiling + '——新串请提进 en 词表，别扩白名单');
  // git 基线在场时（已提交过）逐条比对：任何基线没有的新串=红灯。未提交/非 git 环境静默跳过（不造假阳性）。
  let baseline = null;
  try {
    const out = require('node:child_process').execFileSync(
      'git', ['-C', path.join(__dirname, '..'), 'show', 'HEAD:tests/untranslated.allowlist.json'],
      { stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).toString('utf8');
    baseline = JSON.parse(out);
  } catch { /* 尚无提交基线（本批新建）或非 git 环境：由 ceiling 兜底 */ }
  if (baseline && Array.isArray(baseline.entries)) {
    const known = new Set(baseline.entries);
    const added = ALLOWLIST_DOC.entries.filter(s => !known.has(s));
    assert.deepEqual(added, [], '相对 git HEAD 基线新增了白名单条目——只减不增，新裸中文必须当场配词条：\n' + added.map(s => '  ' + JSON.stringify(s)).join('\n'));
    assert.ok(ALLOWLIST_DOC.entries.length <= baseline.entries.length, '相对基线条目数必须单调不增');
  }
});

// ============ i18n-batch2 三面覆盖率 + ERR_MAP 门禁 ============

// 极简 JS 词法扫描：抽出单/双引号字符串与模板字面量的静态片段（跳过注释与正则字面量），
// 只要含汉字即回报 {val,line}。三面接线后所有可见中文都在 t()/helper 字面量或表键里，
// 代码里不应再有游离的中文可见串——漏接一条就在这里点名 file:line。
function scanCjkLiterals(src) {
  const out = [];
  let i = 0, line = 1, mode = 'code', prev = '';
  const stack = [];
  const push = (val, at) => { if (CJK.test(val)) out.push({ val, line: at }); };
  while (i < src.length) {
    const ch = src[i], next = src[i + 1];
    if (mode === 'code') {
      if (ch === '\n') { line++; i++; continue; }
      if (ch === '/' && next === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (ch === '/' && next === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } i += 2; continue; }
      if (ch === "'" || ch === '"') {
        const q = ch; let j = i + 1, buf = '', at = line;
        while (j < src.length) {
          const c = src[j];
          if (c === '\\') { buf += c + (src[j + 1] || ''); j += 2; continue; }
          if (c === q) { j++; break; }
          if (c === '\n') line++;
          buf += c; j++;
        }
        push(buf, at); prev = q; i = j; continue;
      }
      if (ch === '`') { mode = 'tpl'; prev = '`'; i++; continue; }
      if (ch === '/') {
        const isRe = /^([(,=:[!&|?{};]|return|typeof|case|delete|void|in|of|new)$/.test(prev) || prev === '';
        if (isRe) {
          let j = i + 1, inClass = false;
          while (j < src.length) {
            const c = src[j];
            if (c === '\\') { j += 2; continue; }
            if (c === '\n') break;
            if (c === '[') inClass = true;
            else if (c === ']') inClass = false;
            else if (c === '/' && !inClass) { j++; break; }
            j++;
          }
          i = j; prev = '/'; continue;
        }
      }
      if (/\s/.test(ch)) { i++; continue; }
      if (/[A-Za-z_$]/.test(ch)) { let j = i + 1; while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++; prev = src.slice(i, j); i = j; continue; }
      if (/[0-9]/.test(ch)) { let j = i + 1; while (j < src.length && /[0-9.]/.test(src[j])) j++; prev = '0'; i = j; continue; }
      if (ch === '{') { if (stack.length) stack[stack.length - 1]++; prev = ch; i++; continue; }
      if (ch === '}') {
        if (stack.length) {
          stack[stack.length - 1]--;
          if (stack[stack.length - 1] === 0) { stack.pop(); mode = 'tpl'; i++; prev = '}'; continue; }
        }
        prev = ch; i++; continue;
      }
      prev = ch; i++; continue;
    }
    // template literal static segment
    let buf = '', at = line;
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') { buf += c + (src[i + 1] || ''); i += 2; continue; }
      if (c === '`') { push(buf, at); mode = 'code'; prev = '`'; i++; break; }
      if (c === '$' && src[i + 1] === '{') { push(buf, at); stack.push(1); mode = 'code'; prev = '{'; i += 2; break; }
      if (c === '\n') line++;
      buf += c; i++;
    }
  }
  return out;
}

test('i18n-batch2 覆盖门禁：auth.js / views.js / imports.js / workspace.js 用户可见中文字面量全部入表，漏接点名 file:line', () => {
  const table = loadEnTable();
  const allow = new Set(UNTRANSLATED_ALLOWLIST);
  const BATCH2_FILES = ['auth.js', 'views.js', 'imports.js', 'workspace.js'];
  const unlisted = [], whitelisted = [];
  let scanned = 0;
  for (const f of BATCH2_FILES) {
    for (const { val, line } of scanCjkLiterals(read(f))) {
      scanned++;
      if (Object.prototype.hasOwnProperty.call(table, val)) continue;
      const where = f + ':' + line + ' ' + JSON.stringify(val);
      if (allow.has(val)) whitelisted.push(where); else unlisted.push(where);
    }
  }
  assert.ok(scanned >= 250, '扫描器必须真的扫到三面文案（防空跑），实际 ' + scanned);
  assert.deepEqual(unlisted, [], '三面存在未入表的中文可见串（先补 en.core.js 词条；禁止静默漏网）：\n  ' + unlisted.join('\n  '));
  assert.deepEqual(whitelisted, [], '三面已接线，不得再靠 untranslated.allowlist.json 兜底（请提表并删白名单条目）：\n  ' + whitelisted.join('\n  '));
});

// 内页批（P1d/P1e + 全站内页组词表化）覆盖门禁：已迁移的 UI 文件里，任何含中文字符串字面量都必须能在
// 合并词表（lang/en.*.js）里查到；例外只许是以下逐条登记的「有意不译」（本机中文文件名 / 非文案数据）。
// 不在名单里的文件（admin/debate/boost/engine/ai-client/tutor）属于显式债务，见 docs/i18n-roadmap.md。
test('内页批覆盖门禁：已迁移 UI 文件的中文字面量全部入合并词表（例外逐条登记、不许新增）', () => {
  const table = loadEnTable();
  const has = k => Object.prototype.hasOwnProperty.call(table, k);
  const EXEMPT = {
    // 本机中文文件名：英译=坏译（roadmap 债务 #6）
    'core.js': ['请使用「启动知屿行舟.cmd」打开完整版。', '启动知屿行舟.cmd'],
    'app.js': ['接入模型.cmd', '启动知屿行舟.cmd'],
    'generate.js': ['请使用「启动知屿行舟.cmd」打开完整版。',
      '</li><li>双击项目目录下的「接入模型.cmd」，按提示选择 DeepSeek、本机 Ollama 或兼容服务并填写密钥。</li><li>'],
    // 数据而非文案：fragments.js maskSpot 的虚词字符集
    'fragments.js': ['的了在有和与就都还也只'],
    // 内部加载错误（只用于 reject/重试判断，从不渲染给用户）
    'route-assets.js': ['样式加载失败：', '脚本加载失败：'],
  };
  const MIGRATED = [
    'ae-kit.js', 'app.js', 'atlas.js', 'auth.js', 'compass.js', 'constellation.js', 'core.js',
    'darkroom.js', 'focus.js', 'folio.js', 'fragments.js', 'generate.js', 'hub.js', 'imports.js',
    'methods.js', 'offline.js', 'outbox.js', 'practice-room.js', 'practice-templates.js', 'practice.js', 'prism.js',
    'qingdeng.js', 'route.js', 'sea.js', 'tide.js', 'tidepost-pages.js', 'tidepost.js', 'transfer.js',
    'views.js', 'weekly.js', 'workbook.js', 'workspace.js', 'zhujuan.js',
  ];
  const leak = [];
  let scanned = 0;
  for (const f of MIGRATED) {
    const exempt = new Set(EXEMPT[f] || []);
    for (const { val, line } of scanCjkLiterals(read(f))) {
      scanned++;
      if (has(val) || exempt.has(val)) continue;
      leak.push(f + ':' + line + ' ' + JSON.stringify(val));
    }
  }
  assert.ok(scanned >= 2000, '扫描器必须真的扫到内页文案（防空跑），实际 ' + scanned);
  assert.deepEqual(leak, [], '已迁移内页文件存在未入表的中文可见串（补进对应 en.<组>.js；新增有意不译须改本测试并记入 roadmap）：\n  ' + leak.join('\n  '));
});

function loadErrMap() {
  const ctx = { registerLang: () => {} };
  vm.createContext(ctx);
  vm.runInContext(read('lang/en.core.js'), ctx);
  return vm.runInContext('ERR_MAP', ctx);
}

test('ERR_MAP 后端中文错误映射：≥10 条高频原句、值纯英文、占位对称', () => {
  const map = loadErrMap();
  const entries = Object.entries(map);
  assert.ok(entries.length >= 10, 'ERR_MAP 首批至少 10 条，实际 ' + entries.length);
  for (const [k, v] of entries) {
    assert.equal(typeof k, 'string'); assert.equal(typeof v, 'string');
    assert.ok(CJK.test(k), 'ERR_MAP 键必须是后端中文原句：' + JSON.stringify(k));
    assert.ok(v.length > 0 && !CJK.test(v) && !/[<>]/.test(v), 'ERR_MAP 值必须是非空纯英文：' + JSON.stringify(k) + '→' + JSON.stringify(v));
    const kp = (k.match(/\{(\w+)\}/g) || []).slice().sort().join();
    const vp = (v.match(/\{(\w+)\}/g) || []).slice().sort().join();
    assert.equal(vp, kp, 'ERR_MAP 占位符须与中文键对称：' + JSON.stringify(k));
  }
});

test('core.js request()：en 态命中 ERR_MAP 替换（含配额占位），未命中/无映射表/zh 态回落原文', async () => {
  const errResp = (status, error) => async () => ({ ok: false, status, json: async () => ({ error }) });
  const en = coreApp({ prefs: { 'zhiyu.lang': 'en' }, fetch: errResp(401, '用户名或密码不正确。') });
  en.run(read('lang/en.core.js'));
  const e1 = await en.run(`request('POST','/api/auth/login',{name:'a',password:'b'}).then(()=>null,e=>e)`);
  assert.equal(e1.message, 'Invalid username or password.', '登录失败原句走映射');
  const quota = coreApp({ prefs: { 'zhiyu.lang': 'en' }, fetch: errResp(403, '账户存储空间已满，已用 12 MB / 上限 100 MB，请先删除不需要的课程或资料后重试。') });
  quota.run(read('lang/en.core.js'));
  const e2 = await quota.run(`request('POST','/api/courses',{}).then(()=>null,e=>e)`);
  assert.equal(e2.message, 'Storage is full: 12 MB used of 100 MB. Delete courses or materials you no longer need and try again.', '带数字的配额模板同样命中');
  const miss = coreApp({ prefs: { 'zhiyu.lang': 'en' }, fetch: errResp(400, '未登记的后端消息。') });
  miss.run(read('lang/en.core.js'));
  const e3 = await miss.run(`request('POST','/api/x',{}).then(()=>null,e=>e)`);
  assert.equal(e3.message, '未登记的后端消息。', '映射未覆盖：原样透传，绝不空白');
  const bare = coreApp({ prefs: { 'zhiyu.lang': 'en' }, fetch: errResp(401, '用户名或密码不正确。') });
  const e4 = await bare.run(`request('POST','/api/auth/login',{name:'a',password:'b'}).then(()=>null,e=>e)`);
  assert.equal(e4.message, '用户名或密码不正确。', 'ERR_MAP 未加载（词表失败）时 typeof 守卫回落原文，不抛 ReferenceError');
  const zh = coreApp({ prefs: { 'zhiyu.lang': 'zh' }, fetch: errResp(401, '用户名或密码不正确。') });
  zh.run(read('lang/en.core.js'));
  const e5 = await zh.run(`request('POST','/api/auth/login',{name:'a',password:'b'}).then(()=>null,e=>e)`);
  assert.equal(e5.message, '用户名或密码不正确。', '中文态零行为变化：即使表在，也不查 ERR_MAP');
});

test('core.js request() 显式携带 Accept-Language：en 偏好发 en、中文偏好发 zh-CN', async () => {
  const seen = [];
  const fetchFail = async (url, opts) => {
    seen.push(opts && opts.headers);
    return { ok: false, status: 401, json: async () => ({ error: 'x' }) };
  };
  const en = coreApp({ prefs: { 'zhiyu.lang': 'en' }, fetch: fetchFail });
  await en.run(`request('POST','/api/auth/login',{}).then(()=>null,e=>e)`);
  assert.equal(seen.at(-1) && seen.at(-1)['Accept-Language'], 'en');
  const zh = coreApp({ prefs: { 'zhiyu.lang': 'zh' }, fetch: fetchFail });
  await zh.run(`request('POST','/api/auth/login',{}).then(()=>null,e=>e)`);
  assert.equal(seen.at(-1) && seen.at(-1)['Accept-Language'], 'zh-CN');
  const ai = read('ai-client.js');
  assert.ok(ai.includes("'Accept-Language':lang()==='en'?'en':'zh-CN'"), '流式直连 /api/ai/stream 同样协商语言');
  const outbox = read('outbox.js');
  assert.ok(outbox.includes("'Accept-Language':lang()==='en'?'en':'zh-CN'"), '离线补传重放同样协商语言');
  assert.ok(outbox.includes('/已存在|already exists/i'), '离线补传的已存在幂等判定兼容英文后端原因');
  assert.ok(outbox.includes('/别处被修改|冲突|已被修改|modified elsewhere|conflict/i'), '离线冲突裁决判定兼容英文后端原因');
});

test('评审 i18n-7 续：四文件已接线文件禁止把 t 用作局部变量/解构参数', () => {
  const forms = [
    [/\b(?:const|let|var)\s+t\s*=/, 'const/let/var t ='],
    [/(^|[^\w$])t\s*=>/, 't => 箭头参数'],
    [/\(\s*t\s*[,)]/, '(t, 或 (t)'],
    [/\[\s*[\w$]+\s*,\s*[\w$]+\s*,\s*t\s*\]/, '[a, b, t] 解构'],
    [/\[\s*[\w$]+\s*,\s*t\s*\]/, '[a, t] 解构'],
    [/\(\s*[\w$]+\s*,\s*t\s*[,)]/, '(x, t'],
  ];
  for (const f of ['auth.js', 'views.js', 'imports.js', 'workspace.js']) {
    const src = stripComments(read(f));
    for (const [re, why] of forms) {
      const m = src.match(new RegExp(re.source, 'gm'));
      assert.ok(!m, `${f} 出现「${why}」×${m && m.length}——t 已让给全局 i18n t()，局部改名`);
    }
  }
});

// ============ D6 发版联动 ============

test('上下文键（t 第三参 ctx）：同字异义按场景取译、查不到回退普通键、zh 态恒等忽略 ctx', () => {
  const { run } = coreApp({ navigator: { language: 'en-US' } });
  run(`registerLang('en',{'解析':'Explanation','route|解析':'Parse'})`);
  assert.equal(run(`t('解析')`), 'Explanation', '题目解析标题：普通键');
  assert.equal(run(`t('解析',null,'route')`), 'Parse', '航线导入按钮：route|解析 上下文键');
  assert.equal(run(`t('其他',null,'route')`), '其他', '上下文未登记的键回退普通查表/原文');
  const zh = coreApp(); // zh 态
  zh.run(`registerLang('en',{'解析':'Explanation','route|解析':'Parse'})`);
  assert.equal(zh.run(`t('解析',null,'route')`), '解析', 'zh 态 ctx 被忽略，恒等直通');
});

test('sw：CACHE v41、PRECACHE 收录 lang/en.core.js、不留 v8 旧号', () => {
  const sw = read('sw.js');
  assert.match(sw, /const CACHE = 'zhiyu-static-v42'/);
  assert.doesNotMatch(sw, /zhiyu-static-v40/);
  assert.ok(sw.includes("'lang/en.core.js'"), '词表进预缓存（离线切英文不至于两手空空）');
  // 内页批：全部按组词表都要进 PRECACHE（en 态按需注入，断网时缺表=静默回中文）
  const langFiles = fs.readdirSync(path.join(__dirname, '..', 'public', 'lang')).filter(f => /^en\..+\.js$/.test(f)).sort();
  for (const f of langFiles) assert.ok(sw.includes(`'lang/${f}'`), `PRECACHE 缺词表 ${f}`);
});

// ============ 接线钉（app.js 设置页 + 标题） ============

test('app.js 接线：设置页语言三选、change 写 pref 即刷新、标题走 t()', () => {
  const app = read('app.js');
  assert.match(app, /id="lang-pref"/);
  assert.match(app, /\[\['auto','跟随系统 · Follow system'\],\['zh','中文'\],\['en','English'\]\]/, '三选下拉：跟随系统/中文/English');
  assert.match(app, /if\(el\.id==='lang-pref'\)\{pref\('lang',el\.value\);location\.reload\(\);return\}/, 'change→pref→reload（登出同款语义）');
  assert.match(app, /切换语言将刷新页面/, '设置页注明刷新语义（design 风险项）');
  assert.match(app, /document\.title=.*t\(sections\[page\]\|\|'练习'\)\+' · '\+t\('知屿行舟'\)/);
});

test('core.js 接线：notify 出口套 t、局部变量不再遮蔽全局 t()', () => {
  const core = read('core.js');
  assert.match(core, /function notify\(msg,ms=3000\)\{[^}]*t\(msg\)/);
  assert.doesNotMatch(core, /function notify\(msg,ms=3000\)\{\s*const t=/, 'toast 变量不得叫 t——会遮蔽全局 t()');
  assert.match(core, /function registerLang\(code,table\)/);
});

test('评审 i18n-8：语言包加载失败提示有 LANG_BOOTSTRAP 兜底，en 用户读得懂', () => {
  // 词表文件正是加载失败的主角——裸中文提示等于没提示。core.js 内置一条 bootstrap 译文，
  // 随 core 即在 LANGS.en；route-assets 失败路径的 notify 串因此能直接落成英文。
  const { run, nodes } = coreApp({ prefs: { 'zhiyu.lang': 'en' } }); // 注意：不注入任何词表，模拟词表全灭
  assert.ok(run(`Object.keys(LANGS.en).length`) >= 1, 'core.js 出生即带 bootstrap 词条');
  run(`notify('英文文案稍后可用，界面暂以中文继续。')`);
  assert.equal(nodes.get('#toast').textContent, 'English copy will be available shortly — continuing in Chinese for now.', 'bootstrap 兜底生效');
  // 与 en.core.js 的正式词条逐字一致（表到位后覆盖同值，行为无跳变）
  assert.equal(loadEnTable()['英文文案稍后可用，界面暂以中文继续。'], 'English copy will be available shortly — continuing in Chinese for now.');
});

test('评审 i18n-7：已接线 t() 的文件禁止把 t 用作局部变量/解构参数（shadow 页地雷同款规则）', () => {
  // core.js:57 的纪律只查 notify 一处太窄——atlas.js 曾把 MODES/TOP 解构参数叫 t，
  // 局部遮蔽全局 t()，en 态标签要么 TypeError 要么永远翻不了。对本批已接线/即将接线的
  // 渲染面文件（core/atlas/app/darkroom/workspace）全量扫常见形态；workspace 的
  // const t=stats(…) 已随 i18n-batch2 接线改名（st/tp/th）转正，views 尚存的
  // const t=stats(…) 属后续批次接线前必须改名的账（docs/i18n-roadmap.md P1 债务账本）。
  const forms = [
    [/\b(?:const|let|var)\s+t\s*=/, 'const/let/var t ='],
    [/(^|[^\w$])t\s*=>/, 't => 箭头参数'],
    [/\(\s*t\s*[,)]/, '(t, 或 (t)'],
    [/\[\s*[\w$]+\s*,\s*[\w$]+\s*,\s*t\s*\]/, '[a, b, t] 解构'],
    [/\[\s*[\w$]+\s*,\s*t\s*\]/, '[a, t] 解构'],
    [/\(\s*[\w$]+\s*,\s*t\s*[,)]/, '(x, t'],
  ];
  for (const f of ['core.js', 'offline.js', 'atlas.js', 'app.js', 'darkroom.js', 'workspace.js']) {
    const src = stripComments(read(f));
    for (const [re, why] of forms) {
      const m = src.match(new RegExp(re.source, 'gm'));
      assert.ok(!m, `${f} 出现「${why}」×${m && m.length}——t 已让给全局 i18n t()，局部改名（lbl/thr/tab/st）`);
    }
  }
});
