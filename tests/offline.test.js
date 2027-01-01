'use strict';
// offline-mode 组 4.1/4.2：离线写队列（outbox）与补传重放器的 Node 侧验收。
// 沙箱=vm + 最小 IndexedDB 垫片（Map 模拟四 store，write-through 同步落表、oncomplete 微任务收口），
// fetch 走可编排路由表（数组=按第 n 次调用逐个返回；函数=按调用序号现算），可精确导演
// "入队/重放顺序/中途断网/401 停队/403 出队/上限拒入/白名单外拒入/旧后端不重放/四态切换/镜像 drop 联动"。
// 纪律对齐 design.md 风险段：vm 测不了真 IDB/SW——本文件证明协议正确，真机行为归 tasks 5.2 清单。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

// —— 最小 IndexedDB 垫片 ——
function makeIDB() {
  const dbs = new Map();
  const clone = v => JSON.parse(JSON.stringify(v));
  const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number') ? a - b
    : (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
  function makeTx(s) {
    const steps = [];
    const req = runner => { const r = { onsuccess: null, result: undefined, _run: runner }; steps.push(r); return r };
    const inRange = (k, range) => !range || (k >= range.lower && k <= range.upper);
    const keys = range => [...s.data.keys()].sort(cmp).filter(k => inRange(k, range));
    const tx = {
      oncomplete: null, onerror: null, onabort: null,
      objectStore() {
        return {
          put(value, key) { return req(() => { s.data.set(key === undefined ? value.seq : key, clone(value)); }) },
          add(value) { return req(() => { const k = ++s.auto; s.data.set(k, clone({ ...value, seq: k })); return k }) },
          get(key) { return req(() => s.data.has(key) ? clone(s.data.get(key)) : undefined) },
          delete(key) { return req(() => { s.data.delete(key) }) },
          count() { return req(() => s.data.size) },
          getAll(range) { return req(() => keys(range).map(k => clone(s.data.get(k)))) },
          getAllKeys(range) { return req(() => keys(range)) },
        };
      },
    };
    // 先跑完本事务全部请求（含 onsuccess 里追加的 delete），再收口 oncomplete——与真 IDB 的时序一致。
    queueMicrotask(() => { for (let i = 0; i < steps.length; i++) { const r = steps[i]; r.result = r._run(); if (r.onsuccess) r.onsuccess() } if (tx.oncomplete) tx.oncomplete() });
    return tx;
  }
  function dbApi(name) {
    if (!dbs.has(name)) dbs.set(name, new Map());
    const stores = dbs.get(name);
    const store = n => { if (!stores.has(n)) stores.set(n, { auto: 0, data: new Map() }); return stores.get(n) };
    return {
      objectStoreNames: { contains: n => stores.has(n) },
      createObjectStore: n => { store(n); return {} },
      transaction: n => makeTx(store(n)),
    };
  }
  const idb = {
    open(name) {
      const isNew = !dbs.has(name);
      const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => {
        req.result = dbApi(name);
        if (isNew && req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    },
  };
  // 测试后门：直读/直塞 outbox 表（跳过队列函数，模拟崩溃残留、存量塞满）。
  idb._rows = () => { const s = (dbs.get('zhiyu-offline') || new Map()).get('outbox'); return s ? [...s.data.values()].sort((a, b) => a.seq - b.seq) : [] };
  idb._directSeed = rows => {
    const stores = (dbs.get('zhiyu-offline') || (dbs.set('zhiyu-offline', new Map()), dbs.get('zhiyu-offline')));
    const s = stores.get('outbox') || (stores.set('outbox', { auto: 0, data: new Map() }), stores.get('outbox'));
    // ak 默认 'local'：outbox 行按账号归属过滤（FE-1），直塞的行要属主才进得了当前账号的视野。
    for (const r of rows) { s.auto += 1; s.data.set(s.auto, { seq: s.auto, status: 'pending', ak: 'local', method: 'POST', url: '/api/seed', body: {}, opId: 'seed-' + s.auto, ...r }) }
  };
  idb._reset = () => dbs.clear();
  return idb;
}

const SRC = n => fs.readFileSync(path.join(__dirname, '../public/' + n + '.js'), 'utf8');

// 独立沙箱：每个测试一个全新世界（IDB/localStorage/fetch 路由/调用记录都不串）。
function offlineApp(options = {}) {
  const idb = makeIDB();
  const mem = new Map();
  const calls = [];
  const notes = [];
  const listeners = { doc: {}, win: {} };
  const nodes = new Map();
  const reloads = { n: 0 };
  const node = () => ({
    innerHTML: '', textContent: '', value: '', className: '', id: '', open: false, scrollTop: 0,
    disabled: false, hidden: false, dataset: {}, style: {}, isConnected: true,
    classList: { add() {}, remove() {}, toggle() {} },
    append() {}, appendChild() {}, addEventListener() {}, close() {}, showModal() {}, focus() {}, remove() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false, insertAdjacentHTML() {}, scrollIntoView() {},
  });
  const querySelector = q => { if (!nodes.has(q)) nodes.set(q, node()); return nodes.get(q) };
  const document = {
    documentElement: { dataset: {} }, body: node(), head: node(),
    querySelector, querySelectorAll: () => [],
    addEventListener: (name, fn) => { listeners.doc[name] = fn },
    createElement: () => node(),
  };
  const location = { protocol: 'http:', hostname: 'zhiyuxingzhou.online', hash: '#home', reload: () => { reloads.n++ } };
  const app = {
    idb, calls, notes, nodes, listeners, reloads,
    net: 'online',            // down=传输层失败（fetch 直接抛），online=按路由表回包
    routes: {
      'GET /api/auth/me': { json: { account: false, name: '同学' } },
      'GET /api/workspace?summary=1': { json: { name: '同学', initialized: true, courses: [] } },
      'GET /healthz': { json: { ok: true }, offlineApi: '1' },
    },
    flush: () => new Promise(r => setImmediate(r)),
  };
  const hitCount = new Map();
  app.fetchImpl = async (url, o) => {
    const method = (o && o.method) || 'GET';
    if (app.net === 'down') throw new TypeError('fetch failed');
    const call = { method, url, body: o && o.body, opId: o && o.headers && o.headers['X-Op-Id'], cache: o && o.cache };
    calls.push(call);
    const key = method + ' ' + url;
    let r = app.routes[key];
    if (r === undefined) throw new Error('未路由的请求：' + key);
    const i = hitCount.get(key) || 0; hitCount.set(key, i + 1);
    if (typeof r === 'function') r = r(i, call);
    if (Array.isArray(r)) r = r[Math.min(i, r.length - 1)];
    if (r.fail) throw new TypeError('fetch failed');
    const status = r.status === undefined ? 200 : r.status;
    return {
      ok: status >= 200 && status < 300, status,
      // Headers 语义照真：按名取（大小写不敏感）。etag=镜像层，x-offline-api=BE-1 后的能力位（响应头，不是 body）。
      headers: { get: n => {
        const k = String(n || '').toLowerCase();
        if (k === 'etag') return r.etag || null;
        if (k === 'x-offline-api') return r.offlineApi || null;
        return null;
      } },
      json: async () => { if (r.badJson) throw new Error('no body'); return r.json === undefined ? {} : r.json },
    };
  };
  const context = {
    console, crypto, document, location, indexedDB: idb, __notes: notes,
    IDBKeyRange: { bound: (lower, upper) => ({ lower, upper }) },
    localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
    history: { replaceState() {} },
    setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {},
    navigator: { onLine: true },
    window: { addEventListener: (name, fn) => { listeners.win[name] = fn }, scrollTo() {}, matchMedia: () => ({ matches: false }) },
    AbortController,
    fetch: (url, o) => app.fetchImpl(url, o),
  };
  vm.createContext(context);
  for (const name of options.files || ['samples', 'icons', 'core', 'offline', 'outbox', 'workspace', 'fragments']) {
    vm.runInContext(SRC(name), context);
  }
  app.run = js => vm.runInContext(js, context);
  // 通知捕获进数组、render 空装（app.js 不加载）——与 fragments.test 沙箱同规。
  app.run('render=()=>{};notify=m=>{__notes.push(String(m))};');
  // 在线 boot：me+workspace 正常返回，同时把本人快照镜像进 IDB（组 2 的 D3 行为，供断网态复用）。
  app.bootOnline = async () => { await app.run('initDB()'); await app.flush(); return app };
  // 断网 boot：网络层失败 + 有本人快照 → offlineSnapshot 四态之一。
  app.bootSnapshot = async () => { await app.bootOnline(); app.net = 'down'; await app.run('initDB()'); await app.flush(); assert.equal(app.run('offlineSnapshot'), true, '断网+有快照必须进 offlineSnapshot'); return app };
  app.ws = ws => { app.routes['GET /api/workspace?summary=1'] = { json: ws }; };
  app.course = (over = {}) => ({
    name: '同学', initialized: true,
    courses: [{ id: 'c1', name: '经济学', exam: '', goal: 80, minutes: 20, cover: 0, updated: 1, history: [], sources: [],
      points: [{ id: 'p1', title: '甲', questions: [{ id: 'q1', type: 'single', stem: '选一个', answer: 'a', options: ['a', 'b'] }], flashcards: [] }, { id: 'p2', title: '乙' }] }],
    fragments: [], threads: [],
  });
  app.loadState = () => app.run('state=' + JSON.stringify(app.course()));
  return app;
}

// —— 3.1 入队：mark() 在快照态本地演算 + review 带 day 入队，不发网络请求 ——
test('快照态 mark()：本地进度立即演算显示，review 带 day+opId 入队且不发请求', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  const before = app.calls.length;
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'答对了','single','q1')`);
  await app.flush();
  assert.equal(app.calls.length, before, '离线快照态不许把 review 打到网络上');
  const rows = app.idb._rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].method, 'POST');
  assert.equal(rows[0].url, '/api/courses/c1/review');
  assert.equal(rows[0].status, 'pending');
  assert.match(rows[0].opId, /^[a-zA-Z0-9_-]+$/);
  assert.equal(rows[0].body.pointId, 'p1');
  assert.equal(rows[0].body.day, app.run('dateKey()'), '入队必须带客户端 day 口径（D7 时间口径）');
  assert.equal(rows[0].body.ok, true);
  // 本地演算即时可见：track 前进一步、history 记一笔，杀进程重开（=重新 boot）记录仍在。
  assert.equal(app.run('state.courses[0].points[0].track.tries'), 1);
  assert.equal(app.run('state.courses[0].history.length'), 1);
  // 未同步徽标计数联动（组 3.5 数据源）。
  await app.run('outboxBadgeChanged()'); await app.flush();
  app.run('header()');
  assert.match(app.nodes.get('#header').innerHTML, /1 条未同步/);
});

// —— 3.2 重放：FIFO 保序、X-Op-Id 随体、成功后删行并以服务端真值刷新 ——
test('重放按入队顺序 FIFO 串行，带 X-Op-Id，成功后删行并 refresh 服务端真值', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  const track = { track: { tries: 9, correct: 9, miss: 0, ok: true, streak: 9, next: '2027-01-01', day: '2026-12-26' } };
  app.routes['POST /api/courses/c1/review'] = { json: track };
  await app.run(`
   mark(state.courses[0],state.courses[0].points[0],true,'一','single','q1');
   mark(state.courses[0],state.courses[0].points[1],false,'二','mix',null);
   mark(state.courses[0],state.courses[0].points[0],true,'三','single','q1');`);
  await app.flush();
  const queued = app.idb._rows();
  assert.equal(queued.length, 3);
  // 补传后的真值：streak/next 以服务端重算为准（这里服务端把进度算到了 9 次）。
  app.ws({ name: '服务器同学', initialized: true, courses: [{ id: 'c1', name: '经济学', exam: '', goal: 80, minutes: 20, cover: 0, updated: 2, history: [], sources: [], points: [{ id: 'p1', title: '甲', track: track.track }, { id: 'p2', title: '乙' }] }] });
  app.net = 'online';
  // 并发双触发（boot 完成撞上 online 事件）也只允许一个重放者。
  await app.run('Promise.all([outboxReplay(),outboxReplay()])');
  await app.flush();
  const posts = app.calls.filter(c => c.method === 'POST');
  assert.deepEqual(posts.map(c => c.url), ['/api/courses/c1/review', '/api/courses/c1/review', '/api/courses/c1/review']);
  assert.deepEqual(posts.map(c => c.opId), queued.map(r => r.opId), '重放顺序=入队顺序，opId 逐条随体');
  assert.deepEqual(posts.map(c => JSON.parse(c.body).answer), ['一', '二', '三']);
  assert.equal(app.idb._rows().length, 0, '2xx 之后队列必须清空');
  assert.ok(app.calls.some(c => c.method === 'GET' && c.url === '/api/workspace?summary=1'), '补传完成必须拉服务端真值');
  assert.equal(app.run('state.name'), '服务器同学');
  assert.equal(app.run('offlineSnapshot'), false, '补传成功即离开离线态');
  assert.equal(app.run('state.courses[0].points[0].track.tries'), 9, '界面以服务端重算的排期为准');
});

// —— spec 场景：重放中途再断网，不重发已确认的、剩余留队，最终各计一次 ——
test('重放中途断网：已确认不重发、未确认回队首，续放后不重不漏', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  await app.run(`
   mark(state.courses[0],state.courses[0].points[0],true,'一','single','q1');
   mark(state.courses[0],state.courses[0].points[1],true,'二','single',null);
   mark(state.courses[0],state.courses[0].points[0],true,'三','single','q1');`);
  await app.flush();
  const queued = app.idb._rows().map(r => r.opId);
  app.net = 'online';
  app.routes['POST /api/courses/c1/review'] = (i) => i === 1 ? { fail: true } : { json: { track: { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' } } };
  app.ws({ name: '刷新失败也没关系', initialized: true, courses: [] });
  await app.run('outboxReplay()');
  await app.flush();
  const after1 = app.calls.filter(c => c.method === 'POST');
  assert.equal(after1.length, 2, '第 2 条传输失败后必须停手，第 3 条不抢跑');
  const rows = app.idb._rows();
  assert.deepEqual(rows.map(r => r.opId), [queued[1], queued[2]], '已确认的首条删行；断掉的那条回队首，没轮到的原样留队');
  assert.equal(rows[0].status, 'pending');
  // 续放：剩下的两条按序补完，已成功的第 1 条绝不再发。
  await app.run('outboxReplay()');
  await app.flush();
  const posts = app.calls.filter(c => c.method === 'POST');
  assert.deepEqual(posts.map(c => c.opId), [queued[0], queued[1], queued[1], queued[2]]);
  assert.equal(posts.map(c => c.opId).filter(x => x === queued[0]).length, 1, queued[0] + ' 只发过一次');
  assert.equal(app.idb._rows().length, 0);
});

// —— spec 场景：401 停队引导重登，成功后自动续放，期间队列完好 ——
test('401 停队不丢队列，恢复后自动续放；停队期间任何触发都不烧队列', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'答','single','q1')`);
  await app.flush();
  const opId = app.idb._rows()[0].opId;
  app.net = 'online';
  let serve = 0;
  app.routes['POST /api/courses/c1/review'] = () => serve++ === 0
    ? { status: 401, json: { error: '请先登录。', login: true } }
    : { json: { track: { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' } } };
  await app.run('outboxReplay()');
  await app.flush();
  assert.equal(app.run('outboxPaused'), 401, '401 必须停队');
  const rows = app.idb._rows();
  assert.equal(rows.length, 1, '登录过期期间队列数据完好');
  assert.equal(rows[0].status, 'pending');
  assert.ok(app.notes.some(n => /重新登录/.test(n)), '必须有"引导重登"的中文提示');
  const callsBefore = app.calls.length;
  // 停队后 online 事件/回前台都不得再碰队列（等重登——真机是 reload，此处等价 reset）。
  app.listeners.win.online();
  await app.run('outboxReplay()');
  await app.flush();
  assert.equal(app.calls.length, callsBefore, '401 停队期间不再发任何请求');
  await app.run('outboxBoot()'); // 重新登录后 boot：paused 清零，自动续放
  await app.run('outboxJob');
  await app.flush();
  const attempts = app.calls.filter(c => c.method === 'POST' && c.opId === opId);
  assert.equal(attempts.length, 2, '第一次撞 401 未生效、续放再补一次——这条总共只被服务端接受一次');
  assert.equal(app.idb._rows().length, 0);
  assert.equal(app.run('outboxPaused'), 0);
});

// —— spec 场景：403/4xx 显式出队到"待处理"清单（中文原因+重试/丢弃）——
test('403/4xx 进 quarantine 待处理清单：中文原因、重试回队可再放、清单 HTML 有处置按钮', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'答','single','q1')`);
  await app.flush();
  const seq = app.idb._rows()[0].seq;
  app.net = 'online';
  let serve = 0;
  app.routes['POST /api/courses/c1/review'] = () => serve++ === 0
    ? { status: 403, json: { error: '今日练习次数已达上限。' } }
    : { json: { track: { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' } } };
  await app.run('outboxReplay()');
  await app.flush();
  const rows = app.idb._rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'quarantine');
  assert.equal(rows[0].reason, '今日练习次数已达上限。', '服务端中文原因必须原样带出');
  await app.run('outboxSummary().then(x=>{globalThis.__summary=JSON.stringify(x)})');
  await app.flush();
  const parsed = JSON.parse(app.run('__summary'));
  assert.equal(parsed.quarantine.length, 1);
  assert.equal(parsed.queued, 0, 'quarantine 不计入待补传，待处理单独列');
  const html = app.run('outboxQuarantineHtml(JSON.parse(__summary).quarantine)');
  assert.match(html, /今日练习次数已达上限。/);
  assert.match(html, /data-do="outbox-retry"/);
  assert.match(html, /data-do="outbox-drop"/);
  assert.doesNotMatch(html, /用我的/, '非冲突条目给重试/丢弃，不给冲突裁决');
  // 手动重试：回 pending 立即再放，成功删行。
  await app.run('outboxRetry(' + seq + ')');
  await app.run('outboxJob');
  await app.flush();
  assert.equal(app.idb._rows().length, 0);
});

// —— spec 场景：409 线索冲突交用户裁决（用我的 / 用服务器版本）——
test('409 冲突进待处理清单给"用我的/用服务器版本"，用我的拆掉 base 护栏重放，用服务器的丢弃拉真值', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  app.run('state.threads=[{id:"t1",title:"线",updated:5,fragmentIds:[],open:[],debates:[]}]');
  await app.run(`saveThread(state.threads[0],{note:'离线改的说明'})`);
  await app.flush();
  const mine = app.idb._rows()[0];
  assert.deepEqual(mine.body.base, { updated: 5 }, '离线改线索必须带乐观护栏（D4/D6）');
  assert.match(app.run('state.threads[0].note'), /离线改的说明/, '入队后本地即时生效');
  app.net = 'online';
  app.routes['PATCH /api/threads/t1'] = () => ({ status: 409, json: { error: '线索已在别处被修改，请刷新后重试。' } });
  await app.run('outboxReplay()');
  await app.flush();
  let rows = app.idb._rows();
  assert.equal(rows[0].status, 'quarantine');
  const html = app.run('outboxQuarantineHtml(' + JSON.stringify(rows) + ')');
  assert.match(html, /用我的/);
  assert.match(html, /用服务器版本/);
  // "用我的"：拆掉 base 强推本地版。
  let patchServe = 0;
  app.routes['PATCH /api/threads/t1'] = () => { patchServe++; return { json: { id: 't1', title: '线', note: '离线改的说明', updated: 9, fragmentIds: [], open: [], debates: [] } } };
  await app.run('outboxResolveMine(' + rows[0].seq + ')');
  await app.run('outboxJob');
  await app.flush();
  const patch = app.calls.filter(c => c.method === 'PATCH').at(-1);
  assert.equal(JSON.parse(patch.body).base, undefined, '裁决"用我的"之后不得再带 base 护栏');
  assert.equal(app.idb._rows().length, 0);
  // "用服务器版本"：丢弃 + 拉真值。（上一轮 syncUi 已把 state 换成服务端真值；再入队一条护栏冲突的 PATCH。）
  await app.run(`outboxPush('PATCH','/api/threads/t1',{note:'再来一次',base:{updated:9}})`);
  await app.flush();
  await app.flush();
  app.routes['PATCH /api/threads/t1'] = { status: 409, json: { error: '线索已在别处被修改，请刷新后重试。' } };
  await app.run('outboxReplay()');
  await app.flush();
  rows = app.idb._rows();
  const getBefore = app.calls.filter(c => c.url === '/api/workspace?summary=1').length;
  await app.run('outboxResolveServer(' + rows[0].seq + ')');
  await app.flush();
  assert.equal(app.idb._rows().length, 0, '服务器版本=丢弃本机这条');
  assert.ok(app.calls.filter(c => c.url === '/api/workspace?summary=1').length > getBefore, '采用服务器版本后必须刷新真值');
});

// —— 3.1 上限自卫：500 条封顶拒入、单条 32KB 拒入，白名单外拒入 ——
test('队列上限 500 条拒入并中文提示；mark 入队失败绝不假装已存；32KB 超限拒入', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  app.idb._directSeed(Array.from({ length: 500 }, () => ({ method: 'POST', url: '/api/courses/c1/review', body: {} })));
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'答','single','q1')`);
  await app.flush();
  assert.ok(app.notes.some(n => /离线队列已满/.test(n)), '撞上限必须给出"先联网同步"的中文提示');
  assert.equal(app.run('state.courses[0].points[0].track'), undefined, '入队失败就不许本地演算——绝不假装已存');
  const sizeErr = await app.run(`outboxPush('POST','/api/courses/c1/review',{pointId:'p1',answer:'${'x'.repeat(33 * 1024)}'}).then(()=>null,e=>e.message)`);
  assert.match(sizeErr, /32 KB|超过/, '单条超过 32KB 拒入队');
  assert.equal(app.idb._rows().length, 500, '被拒的条目一条都不许落库');
});

test('白名单外的写：outboxPush 直接拒、apiWrite 离线不发请求也不排队（禁用面兜底闸）', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  const notListed = await app.run(`outboxPush('POST','/api/courses/c1/sources',{a:1}).then(()=>null,e=>e.message)`);
  assert.match(notListed, /白名单/);
  const before = app.calls.length;
  const blocked = await app.run(`apiWrite('POST','/api/ai',{q:'离线提问'}).then(()=>null,e=>e.message)`);
  assert.match(blocked, /离线时不可用/);
  await app.run(`apiWrite('POST','/api/auth/login',{name:'a',password:'b'}).then(()=>null,e=>e.message)`);
  assert.equal(app.calls.length, before, '禁用面一条请求都不发（spec：不发出请求、不进入假进度）');
  assert.equal(app.idb._rows().length, 0, '禁用面也不许混进队列');
  // 快照态下裸 request 打禁用面同样被拦（入口置灰之外的第二道闸）。
  const viaReq = await app.run(`apiSend('POST','/api/courses/c1/generate',{}).then(()=>null,e=>e.message)`);
  assert.match(viaReq, /离线时不可用/);
});

// —— 3.2 旧后端保险丝：探测不到 offlineApi 就只排队不盲重放 ——
test('旧后端（healthz 无 offlineApi）：队列只存不重放，提示"服务器升级后自动补传"且只提示一次', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'答','single','q1')`);
  await app.flush();
  app.net = 'online';
  app.routes['GET /healthz'] = { json: { ok: true } }; // 旧 jar：没有能力位
  await app.run('outboxReplay()');
  await app.flush();
  assert.equal(app.calls.filter(c => c.method === 'POST').length, 0, '旧后端上盲重放 review 会把进度写两遍，绝不允许');
  assert.equal(app.idb._rows().length, 1, '记录仍在队列里，一条不少');
  assert.ok(app.notes.some(n => /服务器升级后会自动补传/.test(n)));
  app.notes.length = 0;
  await app.run('outboxReplay()');
  await app.flush();
  assert.equal(app.notes.length, 0, '同一会话只提示一次，不许刷屏');
  // 后端升级后自动恢复正常补传（BE-1 口径：能力位在 X-Offline-Api 响应头上，body 恒为 {"ok": true}）。
  app.routes['GET /healthz'] = { json: { ok: true }, offlineApi: '1' };
  app.routes['POST /api/courses/c1/review'] = { json: { track: { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' } } };
  await app.run('outboxReplay()');
  await app.flush();
  assert.equal(app.idb._rows().length, 0);
});

// —— 假 Wi-Fi：healthz 探测不通就原地不动 ——
test('门户假 Wi-Fi（healthz 不通）：不发任何写请求，队列原样保留', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'答','single','q1')`);
  await app.flush();
  app.net = 'online';
  app.routes['GET /healthz'] = { fail: true };
  const before = app.calls.length;
  await app.run('outboxReplay()');
  await app.flush();
  assert.equal(app.calls.length - before, 1, '只花了一次探测，没有空烧');
  assert.equal(app.idb._rows()[0].status, 'pending');
  // FE-6：探活必须绕开一切缓存（sw.js 同步直通 /healthz），不吃影子缓存的旧 200。
  assert.equal(app.calls.at(-1).cache, 'no-store', 'outboxProbe 带 cache:no-store');
});

// —— D5 崩溃恢复：boot 把 sending 残留无条件回拨重发（宁可重发由 opId 兜底）——
test('上次崩溃留下的 sending 残留：boot 回拨后重放，恰好再发一次并删行', async () => {
  const app = await offlineApp().bootOnline();
  app.loadState();
  app.idb._directSeed([{ method: 'POST', url: '/api/courses/c1/review', body: { pointId: 'p1', ok: true, day: app.run('dateKey()') }, status: 'sending', opId: 'crash-op', kind: 'review' }]);
  app.routes['POST /api/courses/c1/review'] = { json: { track: { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' } } };
  await app.run('outboxBoot()');
  await app.run('outboxJob');
  await app.flush();
  const sent = app.calls.filter(c => c.opId === 'crash-op');
  assert.equal(sent.length, 1, '残留 sending 必须回拨重发，且本轮只发一次');
  assert.equal(app.idb._rows().length, 0);
  await app.run('outboxBoot()');
  await app.run('outboxJob');
  await app.flush();
  assert.equal(app.calls.filter(c => c.opId === 'crash-op').length, 1, '队列空了就不再有任何重发');
});

// —— D4 幂等语义：DELETE 重放遇 404 视同成功、create 撞"已存在"视同成功 ——
test('DELETE 遇 404 视同已删、create 撞"编号已存在"视同成功，都不进出队清单', async () => {
  const app = await offlineApp().bootOnline();
  app.idb._directSeed([
    { method: 'DELETE', url: '/api/fragments/gone', body: {}, kind: 'fragments' },
    { method: 'POST', url: '/api/courses', body: { id: 'c9', name: '重复课' }, kind: 'courses' },
  ]);
  app.routes['DELETE /api/fragments/gone'] = { status: 404, json: { error: '碎片不存在。' } };
  app.routes['POST /api/courses'] = { status: 400, json: { error: '课程编号已存在。' } };
  await app.run('outboxReplay()');
  await app.flush();
  assert.equal(app.idb._rows().length, 0, '两条都视同成功删行');
  const s = await app.run('outboxSummary().then(x=>JSON.stringify(x))');
  assert.equal(JSON.parse(s).quarantine.length, 0, '视同成功绝不进"待处理"清单');
});

// —— i18n P2：后端按 Accept-Language 返回英文原因时，离线重放的幂等/冲突判定仍要认 ——
test('英文后端原因同样识别：already exists 视同成功，modified elsewhere 走冲突裁决', async () => {
  const app = await offlineApp().bootOnline();
  app.idb._directSeed([
    { method: 'POST', url: '/api/courses', body: { id: 'c9', name: 'Dup' }, kind: 'courses' },
  ]);
  app.routes['POST /api/courses'] = { status: 409, json: { error: 'Course ID already exists.' } };
  await app.run('outboxReplay()');
  await app.flush();
  assert.equal(app.idb._rows().length, 0, '英文 already exists 同样视同成功删行');
  assert.equal(app.run('outboxIsConflict({reason:"This thread was modified elsewhere. Refresh and try again."})'), true);
  assert.equal(app.run('outboxIsConflict({reason:"Conflict on server"})'), true);
  assert.equal(app.run('outboxIsConflict({reason:"Validation failed"})'), false);
});

// —— 4.1 四态切换 ——
test('四态切换：normal / offlineSnapshot / volatile（无快照）/ bootError 各走各路', async () => {
  const online = await offlineApp().bootOnline();
  assert.equal(online.run('volatile'), false);
  assert.equal(online.run('offlineSnapshot'), false);
  assert.equal(online.run('bootError'), '');
  await online.bootSnapshot();
  assert.equal(online.run('volatile'), false, 'offlineSnapshot 与 volatile 严格互斥');
  const nowhere = offlineApp();
  nowhere.net = 'down';
  await nowhere.run('initDB()');
  await nowhere.flush();
  assert.equal(nowhere.run('volatile'), true, '无本人快照才回落示例态');
  assert.equal(nowhere.run('offlineSnapshot'), false);
  const broken = offlineApp();
  const oops = { status: 500, json: { error: '数据库损坏，无法打开工作区。' } };
  broken.routes['GET /api/auth/me'] = oops;
  broken.routes['GET /api/workspace?summary=1'] = oops;
  await broken.run('initDB()');
  await broken.flush();
  assert.equal(broken.run('bootError'), '数据库损坏，无法打开工作区。', '服务报错绝不伪装成离线');
  assert.equal(broken.run('offlineSnapshot'), false);
});

// —— D3 镜像 drop 联动：失效动作连内存与 IndexedDB 一起作废 ——
test('镜像与失效联动：GET study 落镜像，dropPointStudy/dropSourceText 同步清镜像', async () => {
  const app = await offlineApp().bootOnline();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '课', history: [], sources: [{ id: 's1', name: '讲义' }], points: [{ id: 'p1', title: '甲' }] }] });
  app.routes['GET /api/courses/c1/points/p1/study'] = { json: { questions: [{ id: 'q1', type: 'single', stem: '题干', answer: 'a', options: ['a'] }], flashcards: [{ front: '问', back: '答' }] }, etag: 'W/"st1"' };
  app.routes['GET /api/courses/c1/sources/s1/text'] = { json: { pages: [{ label: '第1页', text: '正文' }] }, etag: 'W/"tx1"' };
  await app.run(`apiGet('/api/courses/c1/points/p1/study');apiGet('/api/courses/c1/sources/s1/text');`);
  await app.flush();
  const pair2 = await app.run(`idbPairEntries('study','local|').then(x=>JSON.stringify({keys:x.map(e=>e[0])}))`);
  assert.deepEqual(JSON.parse(pair2).keys, ['local|c1:p1']);
  const texts = await app.run(`idbPairEntries('texts','local|').then(x=>JSON.stringify({keys:x.map(e=>e[0]),etag:x[0]&&x[0][1].etag}))`);
  assert.deepEqual(JSON.parse(texts).keys, ['local|c1:s1']);
  assert.equal(JSON.parse(texts).etag, 'W/"tx1"', '正文镜像必须连 ETag 一起沉淀');
  app.run(`dropPointStudy('c1','p1');dropSourceText('c1','s1')`);
  await app.flush();
  const gone1 = await app.run(`idbPairEntries('study','local|').then(x=>JSON.stringify(x))`);
  const gone2 = await app.run(`idbPairEntries('texts','local|').then(x=>JSON.stringify(x))`);
  assert.deepEqual(JSON.parse(gone1), []);
  assert.deepEqual(JSON.parse(gone2), [], '一个失效动作清两处（内存 Promise 缓存 + IDB 镜像）');
  // 越界保护：整店前缀清只清本账号，他账号行纹丝不动。
  app.run(`idbPut('study','other|c2:p9',{questions:[],flashcards:[],etag:''})`);
  await app.flush();
  app.run(`dropPointStudy()`);
  await app.flush();
  const other = await app.run(`idbPairEntries('study','other|').then(x=>JSON.stringify(x.length))`);
  assert.equal(other, '1', '账号隔离：清自己的镜像不许碰到别人的行');
});

// —— 登出前未同步提示（spec）——
test('登出时队列非空：先弹"有 N 条未同步"确认；等待同步=不登出，仍要退出=放行', async () => {
  const app = await offlineApp().bootOnline();
  app.loadState();
  app.routes['POST /api/auth/logout'] = { json: { ok: true } };
  app.idb._directSeed([{ method: 'POST', url: '/api/courses/c1/review', body: {}, kind: 'review' },
    { method: 'POST', url: '/api/courses/c1/review', body: {}, kind: 'review' }]);
  await app.run('outboxBadgeChanged()');
  await app.flush();
  const job = app.run('authLogout()');
  await app.flush();
  assert.match(app.nodes.get('#modal').innerHTML, /2<\/b> 条记录未同步/);
  app.nodes.get('#ob-wait').onclick();
  await job;
  assert.equal(app.calls.some(c => c.url === '/api/auth/logout'), false, '选"等待同步"就绝不登出');
  assert.equal(app.reloads.n, 0);
  const job2 = app.run('authLogout()');
  await app.flush();
  app.nodes.get('#ob-go').onclick();
  await job2;
  assert.equal(app.calls.some(c => c.url === '/api/auth/logout'), true);
  assert.equal(app.reloads.n, 1);
  assert.equal(app.idb._rows().length, 2, '登出与刷新都不清 outbox——记录绝不静默丢');
});

// —— 对抗验收 FE-1（must-fix）：outbox 行记账号归属，登出换号后旧账号队列不被消耗、不被代发 ——
test('账号隔离：登出→换号登录不消耗旧账号队列；旧账号回来自行补传（FE-1）', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  app.routes['POST /api/auth/logout'] = { json: { ok: true } };
  app.routes['PATCH /api/profile'] = { json: {} };
  app.routes['PUT /api/profile'] = { json: { name: 'A的秘密称呼' } };
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'答','single','q1')`);
  await app.run(`apiWrite('PUT','/api/profile',{name:'A的秘密称呼'},()=>null)`); // A 的私有写也在队里
  await app.flush();
  const rows = app.idb._rows();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].ak, 'local', '入队必须落账号归属（ak）');
  // 点「仍要退出」：队列原样留存（spec：仍要退出=放行且不清队列）。
  const job = app.run('authLogout()');
  await app.flush();
  app.nodes.get('#ob-go').onclick();
  await job;
  assert.equal(app.idb._rows().length, 2, '登出不清队列');
  // 同设备换登账号 B（auth.js 登录成功 reload 后 app.js outboxBoot 等价于此）：
  app.run("setAccountKey('u:b@x.com')");
  app.net = 'online';
  let aLeaked = 0;
  app.routes['POST /api/courses/c1/review'] = () => { aLeaked++; return { json: { track: { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' } } }; };
  app.routes['PUT /api/profile'] = () => { aLeaked++; return { json: { name: '被串号了' } }; };
  await app.run('outboxBoot()');
  await app.run('outboxJob');
  await app.flush();
  assert.equal(aLeaked, 0, 'B 的会话绝不代发 A 的行——跨账号污染这条路封死');
  assert.equal(app.idb._rows().length, 2);
  assert.ok(app.idb._rows().every(r => r.status === 'pending'), 'A 的行原封不动等在队里');
  await app.run('offlineOutboxCount().then(n=>{globalThis.__cnt=n})');
  await app.flush();
  assert.equal(app.run('__cnt'), 0, '徽标/计数同口径：B 看不到 A 的未同步数');
  await app.run('outboxSummary().then(x=>{globalThis.__sum=JSON.stringify(x)})');
  await app.flush();
  assert.equal(JSON.parse(app.run('__sum')).total, 0);
  // A 重新登录：行按原 opId 自动补传，一条不少。
  const keepOps = app.idb._rows().map(r => r.opId);
  app.run("setAccountKey('local')");
  await app.run('outboxBoot()');
  await app.run('outboxJob');
  await app.flush();
  assert.equal(aLeaked, 2, 'A 回来后两条都补上了');
  assert.deepEqual(app.calls.filter(c => c.method === 'POST' || c.method === 'PUT').map(c => c.opId).sort(), [...keepOps].sort(), '补传携带原 opId');
  assert.equal(app.idb._rows().length, 0);
});

// —— 对抗验收 FE-2（must-fix）：opId 在操作发起时生成，首击就带 X-Op-Id，断线入队同 id ——
test('在线直发即带 X-Op-Id；中途断线入队携带同一 opId，恢复重放不换新号（FE-2）', async () => {
  const app = await offlineApp().bootOnline();
  app.loadState();
  const track = { json: { track: { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' } } };
  app.routes['POST /api/courses/c1/review'] = track;
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'甲','single','q1')`);
  await app.flush();
  const direct = app.calls.filter(c => c.method === 'POST');
  assert.equal(direct.length, 1);
  assert.ok(direct[0].opId, '在线首次请求就带 X-Op-Id——服务端从第一次起就进台账，响应丢失后重放可兜底');
  assert.equal(app.idb._rows().length, 0, '在线成功不留队列行');
  // 操作做到一半断线：入队行的 opId 必须=首击携带的 opId（同一操作，同一身份）。
  app.routes['POST /api/fragments'] = { fail: true };
  await app.run(`apiWrite('POST','/api/fragments',{courseId:'c1',quote:'断线半道'},()=>({}))`);
  await app.flush();
  const attempt = app.calls.filter(c => c.url === '/api/fragments');
  assert.equal(attempt.length, 1);
  assert.ok(attempt[0].opId);
  const row = app.idb._rows()[0];
  assert.equal(row.opId, attempt[0].opId, '断线入队复用发起时的 opId');
  assert.equal(row.ak, 'local');
  // 恢复后重放：还是这个 opId——后端命中台账即回放首次响应，双计在 Java 侧 OfflineDedup* 闭环。
  app.routes['POST /api/fragments'] = { json: { id: 'f9', courseId: 'c1', quote: '断线半道' } };
  await app.run('outboxReplay(true)');
  await app.run('outboxJob');
  await app.flush();
  const fragPosts = app.calls.filter(c => c.url === '/api/fragments');
  assert.equal(fragPosts.length, 2);
  assert.equal(fragPosts[1].opId, row.opId, '重放不得另起新 opId');
  assert.equal(app.idb._rows().length, 0);
});

// —— 对抗验收 FE-4（should-fix）5xx 回队退避不永久出队 + FE-3（should-fix）队列未清空不翻离线渲染 ——
test('重放撞 5xx：回队挂退避不进"待处理"；队列清空前服务端真值只沉淀镜像、不覆盖离线渲染（FE-4/FE-3）', async () => {
  const app = await offlineApp().bootSnapshot();
  app.loadState();
  const track = { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' };
  await app.run(`
   mark(state.courses[0],state.courses[0].points[0],true,'一','single','q1');
   mark(state.courses[0],state.courses[0].points[1],true,'二','single',null);`);
  await app.flush();
  app.net = 'online';
  // 第 1 发 200、第 2 发撞一次网关 502（服务器重启/CDN 抖动是常态）：第 2 条必须回队而不是隔离。
  app.routes['POST /api/courses/c1/review'] = i => i === 1 ? { status: 502, json: { error: 'Bad Gateway' } } : { json: { track } };
  app.ws({ name: '服务器真值', initialized: true, courses: [] });
  await app.run('outboxReplay()');
  await app.run('outboxJob');
  await app.flush();
  const rows = app.idb._rows();
  assert.equal(rows.length, 1, '502 的那条留在队列');
  assert.equal(rows[0].status, 'pending');
  assert.equal(rows[0].fails, 1, '网络类失败计数（超阈值只提示，绝不搁置）');
  await app.run('outboxSummary().then(x=>{globalThis.__sum=JSON.stringify(x)})');
  await app.flush();
  assert.equal(JSON.parse(app.run('__sum')).quarantine.length, 0, '5xx 绝不进"待处理"隔离区（D7 隔离区只收 4xx）');
  // FE-3：首条已成功但队里还有 pending——此刻真值只能沉淀镜像，不许翻掉离线渲染。
  assert.equal(app.run('offlineSnapshot'), true, '队列未清空前不得谎报"已在线已同步"');
  assert.equal(app.run('state.name'), '同学', 'state 未被部分真值整体覆盖（未补传记录的本地回显还在）');
  assert.ok(app.calls.some(c => c.url === '/api/workspace?summary=1'), '中途刷新仍拉了真值落镜像');
  // 下一轮（退避后/重新触发）：成功 → 队列清空 → 这时才允许以服务端真值覆盖界面。
  await app.run('outboxReplay(true)');
  await app.run('outboxJob');
  await app.flush();
  assert.equal(app.idb._rows().length, 0);
  assert.equal(app.run('offlineSnapshot'), false);
  assert.equal(app.run('state.name'), '服务器真值');
  app.run('if(outboxRetryTimer){clearTimeout(outboxRetryTimer);outboxRetryTimer=null}'); // 退避计时器是真实 setTimeout，测试收工手动拆引信
});

// —— 对抗验收 FE-5（should-fix）：sending 回拨看租约，认领走 CAS——他窗口在途的行绝不双发 ——
test('无 Web Locks 环境：租约未超时的 sending 不回拨也不重发；过期/无主残留照常回拨补传（FE-5）', async () => {
  const app = await offlineApp().bootOnline(); // 沙箱 navigator 没有 locks——正是评审点名的未覆盖分支
  app.loadState();
  const now = Date.now();
  app.idb._directSeed([
    { url: '/api/courses/c1/review', kind: 'review', status: 'sending', lease: now, opId: 'inflight' }, // 他窗口正发在途
    { url: '/api/courses/c1/review', kind: 'review', status: 'sending', lease: now - 60000, opId: 'deadman' }, // 窗口死了，租约过期
    { url: '/api/courses/c1/review', kind: 'review', status: 'sending', opId: 'nolease' }, // 旧版本崩溃残留，无租约
  ]);
  const served = [];
  app.routes['POST /api/courses/c1/review'] = (i, c) => { served.push(c.opId); return { json: { track: { day: '2026-12-26', tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-27' } } }; };
  await app.run('outboxReplay(true)');
  await app.run('outboxJob');
  await app.flush();
  assert.deepEqual(served, ['deadman', 'nolease'], '只重发租约过期/无主的行；在途行绝不抢发（双发=后端双执行窗口）');
  const after = app.idb._rows();
  assert.equal(after.length, 1);
  assert.equal(after[0].opId, 'inflight');
  assert.equal(after[0].status, 'sending', '他窗口持有的行状态纹丝不动');
  // 那个"窗口"真死了：租约超时后被回拨补发（宁可慢 30 秒，绝不漏发）。
  app.run(`(function(){const r=${JSON.stringify(after[0])};r.status='sending';r.lease=Date.now()-61000;return idbRun('outbox','readwrite',o=>o.put(r))})()`);
  await app.flush();
  await app.run('outboxReplay(true)');
  await app.run('outboxJob');
  await app.flush();
  assert.deepEqual(served, ['deadman', 'nolease', 'inflight'], '租约过期即回收重发');
  assert.equal(app.idb._rows().length, 0);
});

// —— 接线与纪律（source-level）——
test('接线：三路触发、Web Locks 单飞、无 Background Sync、SW 不碰 outbox、禁面置灰与 boot 挂点各就各位', () => {
  const core = SRC('core');
  const outbox = SRC('outbox');
  const app = SRC('app');
  const sw = SRC('sw');
  const boost = SRC('boost');
  const auth = SRC('auth');
  assert.match(outbox, /navigator\.locks\.request\(OUTBOX_LOCK,work\)/, 'Web Locks zhiyu-outbox 单飞');
  assert.match(core, /OUTBOX_LOCK='zhiyu-outbox'/);
  // 对抗验收整改的纪律钉（行为面各有专门用例，这里锁实现口径，防止日后悄悄退化）：
  assert.match(core, /filter\(r=>r&&r\.ak===ak\)/, 'FE-1 outbox 读侧一律按账号归属过滤');
  assert.match(outbox, /ak:currentAccountKey\(\)/, 'FE-1 入队落账号归属字段');
  assert.match(outbox, /row\.status==='pending'\)\{[\s\S]{0,90}status='sending'/, 'FE-5 认领在同一事务里 CAS（无锁环境不双发）');
  assert.match(outbox, /const opts=\{cache:'no-store'\}/, 'FE-6 探活绕开一切缓存');
  assert.match(sw, /url\.pathname === '\/healthz'\) return;/, 'FE-6 SW 对 /healthz 直通不缓存');
  assert.match(sw, /'assets\/coast\.webp', 'assets\/voyage\.webp', 'assets\/atlas-map\.webp'/, 'FE-7 壳引用的三张图进预缓存');
  assert.match(outbox, /status===0\|\|status>=500/, 'FE-4 瞬时故障单独回队，不落 quarantine 兜底');
  assert.match(outbox, /addEventListener\('visibilitychange'[\s\S]{0,80}outboxReplay\(\)/, '回前台触发');
  assert.match(outbox, /window\.addEventListener\('online'/, '网络恢复触发');
  assert.match(app, /render\(\);[\s\S]{0,120}bootOutbox\(\);/, 'boot 完成触发（等 outbox 模块到齐再补传）');
  assert.match(app, /render\(false\);\n bootOutbox\(\); \/\/ 重试连接成功后同样要/, '重试连接也补挂 boot');
  assert.doesNotMatch(core, /SyncEvent|periodicSync|sync\.register/i, '绝不依赖 Background Sync');
  assert.doesNotMatch(sw, /addEventListener\('sync'/i, 'SW 不接 sync 事件');
  assert.doesNotMatch(sw, /outbox(Replay|Push|Boot|Drain|Summary)/i, 'SW 完全不碰 outbox 逻辑（D5；预缓存清单/注释提及文件名不算）');
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)\)\s*return;/, '/api 直通纪律不动');
  assert.match(core, /OFFLINE_BLOCKED=\{import:'上传资料',paste:'粘贴文本导入',add:'添加资料',ai:'AI 答疑',generate:'AI 生成',backup:'导出备份',restore:'导入备份'\}/, '禁用清单（D4）');
  assert.match(core, /function applyOfflineGate\(\)/);
  assert.match(app, /if\(offlineSnapshot&&OFFLINE_BLOCKED\[action\]\)\{notify\(offlineBlockReason\(OFFLINE_BLOCKED\[action\]\),6000\);return\}/, '点击兜底闸：不发请求直接中文原因');
  assert.match(boost, /if\(typeof offlineSnapshot!=='undefined'&&offlineSnapshot\)return null;/, 'boost 离线直落本地模板');
  assert.match(auth, /当前离线，登录与注册需联网后使用/, 'auth 页离线提示');
  assert.match(auth, /登录、注册与找回密码需联网后使用/, '登录门离线横幅');
  // D4 白名单逐条对照（组 1.2 的接法在 Java 侧测试里闭环，这里锁路由表）。
  const routes = offlineApp();
  const probe = js => routes.run(`outboxRoute(${js})`);
  assert.equal(probe(`'POST','/api/courses/c1/review'`), 'review');
  assert.equal(probe(`'POST','/api/fragments/f1/selftest'`), 'selftest');
  assert.equal(probe(`'POST','/api/points/p1/schedule'`), 'schedule');
  assert.equal(probe(`'POST','/api/fragments'`), 'fragments');
  assert.equal(probe(`'PATCH','/api/fragments/f1'`), 'fragments');
  assert.equal(probe(`'DELETE','/api/fragments/f1'`), 'fragments');
  assert.equal(probe(`'POST','/api/threads'`), 'threads');
  assert.equal(probe(`'PATCH','/api/threads/t1'`), 'threads');
  assert.equal(probe(`'DELETE','/api/threads/t1'`), 'threads');
  assert.equal(probe(`'POST','/api/threads/t1/debates'`), 'debates');
  assert.equal(probe(`'PATCH','/api/points/p1'`), 'points');
  assert.equal(probe(`'POST','/api/courses'`), 'courses');
  assert.equal(probe(`'PATCH','/api/courses/c1'`), 'courses');
  assert.equal(probe(`'DELETE','/api/courses/c1'`), 'courses');
  assert.equal(probe(`'PUT','/api/profile'`), 'profile');
  // 白名单外一律 null：AI/生成/导入/备份/auth/boost/加资料到课。
  for (const [m, u] of [['POST', '/api/ai'], ['POST', '/api/courses/c1/generate'], ['POST', '/api/courses/c1/generation/rollback'],
    ['POST', '/api/courses/c1/sources'], ['POST', '/api/parse?name=x'], ['POST', '/api/backup/import'], ['POST', '/api/migrate'],
    ['POST', '/api/auth/login'], ['POST', '/api/threads/t1/boost'], ['GET', '/api/backup'], ['POST', '/api/generation/j1/cancel']]) {
    assert.equal(probe(`'${m}','${u}'`), null, u + ' 不在离线白名单');
  }
});

// —— 回访瞬时打开（SWR）：身份确认后先用本账号快照出首屏，后台静默刷新最新数据 ——
test('回访瞬时打开：身份确认后先用快照出首屏，后台静默刷新覆盖最新数据并更新镜像', async () => {
  const app = offlineApp();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '旧课', history: [], sources: [], points: [] }] });
  await app.bootOnline(); // 镜像快照（旧课）
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '新课', history: [], sources: [], points: [] }] });
  const before = app.calls.filter(c => c.url === '/api/workspace?summary=1').length;
  await app.run('initDB({swr:true})');
  await app.flush();
  assert.equal(app.run('state.courses[0].name'), '旧课', '首屏直接用缓存快照');
  assert.equal(app.run('swrPending'), true, '标记尚待后台刷新');
  assert.equal(app.run('offlineSnapshot'), false, '有网时走 SWR，不是离线态');
  assert.equal(app.run('volatile'), false);
  assert.equal(app.calls.filter(c => c.url === '/api/workspace?summary=1').length, before, 'initDB 不等待网络工作区');
  // 首屏 render 之后触发后台刷新
  app.run("route=['home'];globalThis.__r=0;render=()=>{globalThis.__r++};");
  const ok = await app.run('swrRevalidate()');
  await app.flush();
  assert.equal(ok, true);
  assert.equal(app.run('state.courses[0].name'), '新课', '后台刷新后静默替换为最新数据');
  assert.equal(app.run('swrPending'), false);
  assert.equal(app.run('__r'), 1, '首页静默重绘一次');
  const snap = JSON.parse(await app.run("idbGet('workspace','local').then(x=>JSON.stringify(x))"));
  assert.equal(snap.courses[0].name, '新课', '最新摘要继续沉淀镜像');
});

test('回访瞬时打开边界：有未补传队列或无快照时不走快照优先，直接取服务端真值', async () => {
  const app = offlineApp();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '旧课', history: [], sources: [], points: [] }] });
  await app.bootOnline();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '新课', history: [], sources: [], points: [] }] });
  app.idb._directSeed([{ method: 'POST', url: '/api/courses/c1/review', body: {}, kind: 'review' }]);
  await app.run('initDB({swr:true})');
  await app.flush();
  assert.equal(app.run('state.courses[0].name'), '新课', '队列非空必须等真值，不能拿旧快照盖住本地回显');
  assert.equal(app.run('swrPending'), false);
  // 全新设备（无快照）同样直接走正常启动
  const fresh = offlineApp();
  fresh.ws({ name: '同学', initialized: true, courses: [{ id: 'c2', name: '新设备课', history: [], sources: [], points: [] }] });
  await fresh.run('initDB({swr:true})');
  await fresh.flush();
  assert.equal(fresh.run('state.courses[0].name'), '新设备课');
  assert.equal(fresh.run('swrPending'), false);
});

test('回访瞬时打开账号隔离：B 看不到 A 的快照，A 回来命中自己的快照再后台刷新', async () => {
  const app = offlineApp();
  const wsA = { name: 'A', initialized: true, courses: [{ id: 'ca', name: 'A的课', history: [], sources: [], points: [] }] };
  const wsB = { name: 'B', initialized: true, courses: [{ id: 'cb', name: 'B的课', history: [], sources: [], points: [] }] };
  app.routes['GET /api/auth/me'] = { json: { account: true, email: 'a@x.com', name: 'A' } };
  app.ws(wsA);
  await app.bootOnline();
  // 切到 B：B 没有自己的快照 → 必须直接取服务端真值，绝不显示 A 的缓存
  app.routes['GET /api/auth/me'] = { json: { account: true, email: 'b@x.com', name: 'B' } };
  app.ws(wsB);
  await app.run('initDB({swr:true})');
  await app.flush();
  assert.equal(app.run('state.name'), 'B');
  assert.equal(app.run('state.courses[0].name'), 'B的课');
  assert.equal(app.run('swrPending'), false, 'B 无快照不走快照优先');
  assert.equal(app.run('currentAccountKey()'), 'u:b@x.com');
  // A 回来：命中 A 自己的快照（不是 B 的），后台刷新用 A 的最新数据
  app.routes['GET /api/auth/me'] = { json: { account: true, email: 'a@x.com', name: 'A' } };
  app.ws({ name: 'A', initialized: true, courses: [{ id: 'ca', name: 'A的新课', history: [], sources: [], points: [] }] });
  await app.run('initDB({swr:true})');
  await app.flush();
  assert.equal(app.run('state.courses[0].name'), 'A的课', 'A 回来命中自己的快照');
  assert.equal(app.run('swrPending'), true);
  app.run("route=['home'];render=()=>{};");
  await app.run('swrRevalidate()');
  await app.flush();
  assert.equal(app.run('state.courses[0].name'), 'A的新课');
});

test('回访瞬时打开竞态：后台刷新在途期间本地写入 → 旧响应作废重试且不污染镜像', async () => {
  const app = offlineApp();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '旧课', history: [], sources: [], points: [] }] });
  await app.bootOnline();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '旧服务器课', history: [], sources: [], points: [] }] });
  await app.run('initDB({swr:true})');
  await app.flush();
  app.routes['PUT /api/profile'] = { json: { name: '新称呼' } };
  const orig = app.fetchImpl;
  let release;
  const gate = new Promise(r => { release = r });
  let sawWs = 0;
  app.fetchImpl = async (url, o) => {
    if (url === '/api/workspace?summary=1') {
      const res = orig(url, o); // 先取回包（此刻仍是旧服务器数据）
      sawWs++;
      if (sawWs === 1) await gate; // 第一次刷新卡在在途
      return res;
    }
    return orig(url, o);
  };
  app.run("swrRetryMs=15;route=['home'];globalThis.__r=0;render=()=>{globalThis.__r++};");
  const job = app.run('swrRevalidate()');
  await app.flush();
  await app.run("apiWrite('PUT','/api/profile',{name:'新称呼'},()=>({name:'新称呼'}))");
  await app.flush();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '最新课', history: [], sources: [], points: [] }] });
  release();
  await job;
  await app.flush();
  assert.equal(app.run('state.courses[0].name'), '旧课', '在途旧响应不得覆盖本地刚写入后的状态');
  assert.equal(app.run('swrPending'), true, '作废后保持待刷新并安排重试');
  const mid = JSON.parse(await app.run("idbGet('workspace','local').then(x=>JSON.stringify(x))"));
  assert.equal(mid.courses[0].name, '旧课', '竞态期间的旧工作区回包不得落盘覆盖快照');
  await new Promise(r => setTimeout(r, 60));
  await app.flush();
  assert.equal(app.run('state.courses[0].name'), '最新课', '重试拿到含新写入的真值后静默应用');
  assert.equal(app.run('swrPending'), false);
  const end = JSON.parse(await app.run("idbGet('workspace','local').then(x=>JSON.stringify(x))"));
  assert.equal(end.courses[0].name, '最新课');
});

test('回访瞬时打开异常：后台刷新断网转 offlineSnapshot、401 回登录门、500 保留缓存并如实提示', async () => {
  // 断网
  const off = offlineApp();
  off.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '旧课', history: [], sources: [], points: [] }] });
  await off.bootOnline();
  off.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '新课', history: [], sources: [], points: [] }] });
  await off.run('initDB({swr:true})');
  await off.flush();
  off.run("route=['home'];globalThis.__r=0;render=()=>{globalThis.__r++};");
  off.net = 'down';
  await off.run('swrRevalidate()');
  await off.flush();
  assert.equal(off.run('offlineSnapshot'), true, '后台刷新发现断网要切入离线快照态（横幅/禁用面/队列）');
  assert.equal(off.run('volatile'), false);
  assert.equal(off.run('swrPending'), false);
  assert.equal(off.run('state.courses[0].name'), '旧课', '缓存数据继续可用');
  assert.equal(off.run('__r'), 1, '转入离线态后重绘横幅');
  // 401
  const expired = offlineApp();
  expired.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '旧课', history: [], sources: [], points: [] }] });
  await expired.bootOnline();
  await expired.run('initDB({swr:true})');
  await expired.flush();
  expired.run("showAuthGate=async()=>{globalThis.__gate=(globalThis.__gate||0)+1};route=['home'];");
  expired.routes['GET /api/workspace?summary=1'] = { status: 401, json: { error: '请先登录。', login: true } };
  await expired.run('swrRevalidate()');
  await expired.flush();
  assert.equal(expired.run('__gate'), 1, '会话过期回登录门');
  assert.equal(expired.run('swrPending'), false);
  assert.equal(expired.run('state.courses[0].name'), '旧课');
  // 500
  const broken = offlineApp();
  broken.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '旧课', history: [], sources: [], points: [] }] });
  await broken.bootOnline();
  await broken.run('initDB({swr:true})');
  await broken.flush();
  broken.routes['GET /api/workspace?summary=1'] = { status: 500, json: { error: '数据库忙' } };
  await broken.run('swrRevalidate()');
  await broken.flush();
  assert.equal(broken.run('swrPending'), false);
  assert.equal(broken.run('offlineSnapshot'), false, '服务端报错不伪装成离线');
  assert.equal(broken.run('state.courses[0].name'), '旧课', '保留上次缓存');
  assert.match(broken.notes.join('\n'), /刷新最新数据失败：数据库忙/, '必须如实提示刷新失败');
  assert.match(broken.notes.join('\n'), /上次缓存的内容/);
});

test('回访瞬时打开不打断操作：非首页/弹窗/输入中不静默换数据不重绘，镜像照常更新', async () => {
  const app = offlineApp();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '旧课', history: [], sources: [], points: [] }] });
  await app.bootOnline();
  app.ws({ name: '同学', initialized: true, courses: [{ id: 'c1', name: '新课', history: [], sources: [], points: [] }] });
  await app.run('initDB({swr:true})');
  await app.flush();
  app.run("route=['course','c1'];globalThis.__r=0;render=()=>{globalThis.__r++};");
  const ok = await app.run('swrRevalidate()');
  await app.flush();
  assert.equal(ok, false);
  assert.equal(app.run('__r'), 0, '非首页不整页重绘打断当前操作');
  assert.equal(app.run('state.courses[0].name'), '旧课', '练习/法庭等页持有的内存态不被中途替换');
  assert.equal(app.run('swrPending'), false);
  const snap = JSON.parse(await app.run("idbGet('workspace','local').then(x=>JSON.stringify(x))"));
  assert.equal(snap.courses[0].name, '新课', '未应用的回包仍沉淀镜像，下次进入即新');
  // 首页但弹窗打开或正在输入：同样不静默应用
  app.run("route=['home'];modal.open=true;");
  assert.equal(app.run('swrCanSilentApply()'), false);
  app.run("modal.open=false;document.activeElement={tagName:'INPUT'};");
  assert.equal(app.run('swrCanSilentApply()'), false);
  app.run("document.activeElement=null;");
  assert.equal(app.run('swrCanSilentApply()'), true);
});

test('登出隐私收口：清本账号工作区/题库/正文镜像与账号键，outbox 与其它账号镜像保留', async () => {
  const app = await offlineApp().bootOnline();
  app.routes['POST /api/auth/logout'] = { json: { ok: true } };
  app.run(`idbPut('study','local|c1:p1',{questions:[],flashcards:[],etag:''});idbPut('texts','local|c1:s1',{pages:[],etag:''});idbPut('study','u%3Aother%40x.com|c9:p9',{questions:[],flashcards:[],etag:''});`);
  await app.flush();
  app.idb._directSeed([{ method: 'POST', url: '/api/courses/c1/review', body: {}, kind: 'review' }]);
  const job = app.run('authLogout()');
  await app.flush();
  app.nodes.get('#ob-go').onclick();
  await job;
  await app.flush();
  const ws = await app.run("idbGet('workspace','local').then(x=>x===undefined?'gone':JSON.stringify(x))");
  assert.equal(ws, 'gone', '登出后本账号工作区快照必须清掉');
  // 账号键已清，idbPairEntries 的 offlineAllowed 闸会直接回空；这里直读 store 证明本地行真的被删、他号行还在
  assert.equal(await app.run("idbRun('study','readonly',o=>o.getAllKeys()).then(k=>k.length)"), 1, '本地题库镜像清掉，只剩其它账号 1 条');
  assert.equal(await app.run("idbRun('texts','readonly',o=>o.getAllKeys()).then(k=>k.length)"), 0, '正文镜像清掉');
  assert.equal(await app.run("idbRun('study','readonly',o=>o.getAllKeys()).then(k=>k[0])"), 'u%3Aother%40x.com|c9:p9', '其它账号镜像不受影响');
  assert.equal(app.idb._rows().length, 1, 'outbox 队列按协议保留待补传');
  assert.equal(app.run('currentAccountKey()'), '', '登出清账号键，离线重开不会落到旧账号快照');
  assert.equal(app.reloads.n, 1);
  // 登出后断网重开：既没有快照也不认旧账号，只能回落示例临时态，绝不泄露上一位用户的数据
  app.net = 'down';
  await app.run('initDB({swr:true})');
  await app.flush();
  assert.equal(app.run('offlineSnapshot'), false);
  assert.equal(app.run('volatile'), true);
});
