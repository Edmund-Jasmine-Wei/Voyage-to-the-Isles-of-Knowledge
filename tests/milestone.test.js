'use strict';
/* milestone-streak 组 3.2：里程碑现场见证层——只弹一次、抑制键账户隔离、boot/回填静默。
   沙箱照 court.test.js 模式（vm + 节点桩 + request 按 "METHOD url" 路由桩），notify 捕获进
   notes。判胜诉/闭环/复活的口径全在服务端（Java 侧 MilestoneStoreTest 负责），本文件只钉
   前端呈现纪律：真值门（state.milestones）、抑制键 zhiyu.ms.<accountKey>.<kind>、加载路径零调用。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');

const SRC = n => fs.readFileSync(path.join(__dirname, '../public/' + n + '.js'), 'utf8');
// day/ts 一致性夹具：服务端投影的 day 由 at_ms 换算，测试桩同样成对给出（现场事件≈本机此刻）。
function todayKey() { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); }

function msApp() {
  const saved = new Map();
  const localStorage = {
    getItem: key => (saved.has(key) ? saved.get(key) : null),
    setItem: (key, value) => saved.set(key, String(value)),
    removeItem: key => saved.delete(key),
  };
  const node = () => ({
    value: '', textContent: '', innerHTML: '', className: '', disabled: false, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, focus() {}, append() {}, appendChild() {}, showModal() {}, close() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false, scrollIntoView() {},
  });
  const nodes = new Map();
  const document = {
    documentElement: { dataset: {} }, body: node(),
    querySelector: q => { if (!nodes.has(q)) nodes.set(q, node()); return nodes.get(q); },
    addEventListener() {}, createElement: () => node(),
  };
  const context = vm.createContext({ document, crypto, localStorage, setTimeout, clearTimeout, console });
  const run = js => vm.runInContext(js, context);
  for (const name of ['samples', 'icons', 'core', 'views', 'workspace', 'fragments']) run(SRC(name));
  run('state=initial();let genJob;');
  run(SRC('prism'));
  run(SRC('debate'));
  run('globalThis.notes=[];notify=(m)=>{notes.push(String(m))};globalThis.calls=[];globalThis.reply={};');
  run('window={matchMedia:()=>({matches:true})};location={hash:"#debate/t1",protocol:"http:",hostname:"zhiyuxingzhou.online"};render=()=>{};setInterval=()=>1;clearInterval=()=>{};');
  run(`request=async(method,url,body)=>{calls.push([method,url,body]);const r=reply[method+' '+url];
    if(r===undefined)throw new Error('未路由: '+method+' '+url);
    if(r&&r.__throw)throw new Error(r.__throw);
    return typeof r==='function'?r(body):r;};`);
  const app = {
    run, saved,
    reply: (key, value) => run(`reply[${JSON.stringify(key)}]=${JSON.stringify(value)}`),
    notes: () => JSON.parse(run('JSON.stringify(notes)')),
    calls: () => JSON.parse(run('JSON.stringify(calls.map(c=>[c[0],c[1]]))')),
    flush: async () => { await run('new Promise(r=>r())'); await new Promise(r => setImmediate(r)); },
  };
  // 可被打完的庭审线程（照 court.test.js 夹具）：三问，全 db-ok → mHp=0、pHp=3 → outcome=胜
  app.thread = () => ({
    id: 't1', title: '成本线', claim: '机会成本影响决策', created: 10,
    fragmentIds: ['f1', 'f2'],
    members: [{ id: 'f1', role: '定义', why: '' }, { id: 'f2', role: '结论', why: '' }],
    open: [], debates: [],
  });
  app.courtState = (milestones) => run(`state=${JSON.stringify({
    name: '同学',
    courses: [{ id: 'c1', name: '经济学', sources: [{ id: 's1', name: '笔记.md', pages: [{ label: '第 1 页', text: '原文' }] }] }],
    fragments: [
      { id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: '机会成本是指被放弃的最佳方案的收益。', tags: [], created: 1 },
      { id: 'f2', courseId: 'c1', sourceId: 's1', page: 0, quote: '因此理性人比较边际收益与边际成本。', tags: [], created: 2 },
    ],
    threads: [app.thread()],
    milestones,
  })};`);
  app.finishDebate = "while(debate.phase!=='verdict'){const a=$('#db-answer');a.value=a.value||'比较放弃的收益与边际成本，这一轮我说清了。';dbAction('db-submit');dbAction('db-ok');}";
  return app;
}

test('announceMilestone：真值门+同账户同键只弹一次+抑制键落位', () => {
  const app = msApp();
  app.run(`setAccountKey('u:a@b.c');state=${JSON.stringify({
    name: '同学', courses: [], threads: [], fragments: [],
    milestones: { 'first-revival': { day: '2026-12-27', ts: 1766800000000 } },
  })};`);
  assert.equal(app.run(`announceMilestone('first-revival','有考点重新练稳了，潮汐为你让路。')`), true);
  assert.deepEqual(app.notes(), ['有考点重新练稳了，潮汐为你让路。']);
  assert.equal(app.run(`announceMilestone('first-revival','有考点重新练稳了，潮汐为你让路。')`), false, '再点不弹');
  assert.equal(app.notes().length, 1, 'toast 仍只有一条');
  assert.equal(app.saved.get('zhiyu.ms.u:a@b.c.first-revival'), '1', '抑制键命名与账户位逐字符合契约');
  // 真值门：投影里没有的键（未达成/旧后端/回填还没跑）一律不弹、也不许写抑制键
  assert.equal(app.run(`announceMilestone('first-court-win','第一次')`), false);
  assert.equal(app.run(`announceMilestone('first-thread-close','闭环')`), false);
  assert.equal(app.notes().length, 1, '没有服务端真值就没有见证');
  assert.equal([...app.saved.keys()].some(k => k.includes('first-court-win')), false, '不弹就不写键（抑制层不污染真值语义）');
  // 旧后端整个字段缺失：等同未达成
  app.run('delete state.milestones;');
  assert.equal(app.run(`announceMilestone('first-revival','x')`), false);
});

test('抑制键按账户隔离：换账户各见各的第一次；游客/volatile/无键不弹不写', () => {
  const app = msApp();
  app.run(`state=${JSON.stringify({ name: '同学', courses: [], threads: [], fragments: [],
    milestones: { 'first-court-win': { day: '2026-12-27', ts: 1 } } })};`);
  app.run(`setAccountKey('u:a@b.c')`);
  assert.equal(app.run(`announceMilestone('first-court-win','胜诉')`), true);
  app.run(`setAccountKey('u:other@c')`);
  assert.equal(app.run(`announceMilestone('first-court-win','胜诉')`), true, '另一账户在本机的首次见证权独立（design：多端/多账户各自见证可接受）');
  app.run(`setAccountKey('u:a@b.c')`);
  assert.equal(app.run(`announceMilestone('first-court-win','胜诉')`), false, '回到甲账户仍不再弹');
  assert.deepEqual([...app.saved.keys()].filter(k => k.startsWith('zhiyu.ms.')).sort(),
    ['zhiyu.ms.u:a@b.c.first-court-win', 'zhiyu.ms.u:other@c.first-court-win']);
  // 游客态：不弹也不写键
  const g = msApp();
  g.run(`setAccountKey('u:a@b.c');guestMode=true;state=${JSON.stringify({ courses: [], milestones: { 'first-revival': { day: '2026-12-27', ts: 1 } } })};`);
  assert.equal(g.run(`announceMilestone('first-revival','x')`), false);
  assert.deepEqual(g.notes(), []);
  assert.equal([...g.saved.keys()].some(k => k.startsWith('zhiyu.ms.')), false);
  // volatile（临时模式示例数据）：同样不弹不写
  const v = msApp();
  v.run(`setAccountKey('u:a@b.c');volatile=true;state=${JSON.stringify({ courses: [], milestones: { 'first-revival': { day: '2026-12-27', ts: 1 } } })};`);
  assert.equal(v.run(`announceMilestone('first-revival','x')`), false);
  assert.equal([...v.saved.keys()].some(k => k.startsWith('zhiyu.ms.')), false);
  // 无账户键（boot 前的旧服务推断失败等）：抑制键无处隔离 → 宁可不弹
  const n = msApp();
  n.run(`state=${JSON.stringify({ courses: [], milestones: { 'first-revival': { day: '2026-12-27', ts: 1 } } })};`);
  assert.equal(n.run(`announceMilestone('first-revival','x')`), false);
  assert.deepEqual(n.notes(), []);
});

test('boot/initDB/refresh 带回填里程碑静默加载：一条不弹、抑制键一字不写', async () => {
  const app = msApp();
  const backfilled = { name: '同学', initialized: true, courses: [{ id: 'c1', name: '海商法', points: [], history: [], sources: [] }], threads: [], fragments: [],
    milestones: {
      'first-court-win': { day: '2026-03-02', ts: Date.parse('2026-03-02T12:00:00') },
      'first-thread-close': { day: '2026-03-05', ts: Date.parse('2026-03-05T12:00:00') },
      'first-revival': { day: '2026-04-01', ts: Date.parse('2026-04-01T12:00:00') },
    } };
  app.reply('GET /api/auth/me', { account: false, name: '同学' });
  app.reply('GET /api/workspace?summary=1', backfilled);
  await app.run('initDB()');
  await app.flush();
  assert.deepEqual(app.notes(), [], '老账户回填的历史第一次于 boot 绝不插播 toast');
  assert.ok(Object.keys(app.run('state.milestones')).length === 3, '真值照常进了投影（航迹页可静默回看）');
  assert.equal([...app.saved.keys()].some(k => k.startsWith('zhiyu.ms.')), false, 'boot 不写任何抑制键');
  await app.run('refresh()');
  assert.deepEqual(app.notes(), [], '投影刷新同样一条不弹');
});

test('mark 复活见证：服务端新键才弹、一次为限；回填旧键不弹且不多回取', async () => {
  const app = msApp();
  app.run(`setAccountKey('local');state=${JSON.stringify({ name: '同学', threads: [], fragments: [], milestones: {},
    courses: [{ id: 'c1', name: '经济学', points: [{ id: 'p1', title: '甲' }], history: [], sources: [] }] })};`);
  app.reply('POST /api/courses/c1/review', { track: { tries: 3, correct: 2, miss: 1, ok: true, streak: 1, next: '2026-12-28', day: '2026-12-27' } });
  app.reply('GET /api/workspace?summary=1', { milestones: { 'first-revival': { day: todayKey(), ts: Date.now() } } });
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'答对了','single','q1')`);
  await app.flush();
  assert.deepEqual(app.notes(), ['有考点重新练稳了，潮汐为你让路。'], 'mark 成功且投影新出现 first-revival → 单条 toast');
  assert.equal(app.saved.get('zhiyu.ms.local.first-revival'), '1');
  assert.equal(app.run('state.courses[0].points[0].track.streak'), 1, '既有回包覆盖逻辑不受扰动');
  // 已见证过：后续答对不再回取投影、不再弹（一次为限 + 省流量）
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'又对','single','q1')`);
  await app.flush();
  assert.deepEqual(app.notes().length, 1, '第二次不再弹');
  assert.equal(app.calls().filter(c => c[0] === 'GET' && c[1] === '/api/workspace?summary=1').length, 1, '新键在场后不再多发回取');
  // 回填旧账户：写前投影里已有 first-revival → 本次答对绝不弹（静默回填红线）
  const b = msApp();
  b.run(`setAccountKey('local');state=${JSON.stringify({ name: '同学', threads: [], fragments: [],
    milestones: { 'first-revival': { day: '2026-01-05', ts: 1 } },
    courses: [{ id: 'c1', name: '经济学', points: [{ id: 'p1', title: '甲' }], history: [], sources: [] }] })};`);
  b.reply('POST /api/courses/c1/review', { track: { tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-28', day: '2026-12-27' } });
  b.reply('GET /api/workspace?summary=1', { milestones: { 'first-revival': { day: '2026-01-05', ts: 1 } } });
  await b.run(`mark(state.courses[0],state.courses[0].points[0],true,'按时复习','single','q1')`);
  await b.flush();
  assert.deepEqual(b.notes(), [], '仅按时复习（投影早已在场）不许误弹复活见证');
  assert.equal(b.calls().filter(c => c[0] === 'GET').length, 0, '写前已有键 → 连回取都不发');
});

test('mark 答错/离线入队不弹：真值门只在服务端在线回包处开', async () => {
  const app = msApp();
  app.run(`setAccountKey('local');state=${JSON.stringify({ name: '同学', threads: [], fragments: [], milestones: {},
    courses: [{ id: 'c1', name: '经济学', points: [{ id: 'p1', title: '甲' }], history: [], sources: [] }] })};`);
  app.reply('POST /api/courses/c1/review', { track: { tries: 1, correct: 0, miss: 1, ok: false, streak: 0, next: '2026-12-27', day: '2026-12-27' } });
  await app.run(`mark(state.courses[0],state.courses[0].points[0],false,'没答上','single','q1')`);
  await app.flush();
  assert.deepEqual(app.notes(), [], '答错不可能是复活');
  assert.equal(app.calls().filter(c => c[0] === 'GET').length, 0, '答错不回取投影');
  // volatile：mark 直接走内存演算，不碰见证层
  const v = msApp();
  v.run(`setAccountKey('local');volatile=true;state=${JSON.stringify({ name: '同学', threads: [], fragments: [], milestones: {}, courses: [] })};`);
  await v.run(`mark({history:[],points:[]},{},true,'','single',null)`);
  assert.deepEqual(v.notes(), []);
});

test('db-save：判决与胜诉/闭环合并成一条通知，不双弹', async () => {
  const app = msApp();
  app.run(`setAccountKey('local')`);
  app.courtState({});
  app.reply('POST /api/threads/t1/debates', app.thread());
  app.reply('GET /api/workspace?summary=1', { milestones: {
    'first-court-win': { day: todayKey(), ts: Date.now() },
    'first-thread-close': { day: todayKey(), ts: Date.now() },
  } });
  app.run(`debate=dbInit(state.threads[0]);renderDebate();`);
  app.run(app.finishDebate);
  app.run(`dbAction('db-save',{textContent:'',disabled:false});`);
  await app.flush();
  const notes = app.notes();
  assert.equal(notes.length, 1, '判决 + 里程碑合并为一条，绝不双弹');
  assert.match(notes[0], /^判决书已存进「成本线」· 胜 · 说清 3\/3 · 这是你的第一次庭上胜诉，也是第一条走通的线索$/);
  assert.equal(app.saved.get('zhiyu.ms.local.first-court-win'), '1');
  assert.equal(app.saved.get('zhiyu.ms.local.first-thread-close'), '1');
  // 同设备再留档一笔：键已在写前在场 → 原样一句话，不再回取、不再加冕
  app.run(`debate=dbInit(state.threads[0]);renderDebate();`);
  app.run(app.finishDebate);
  app.run(`dbAction('db-save',{textContent:'',disabled:false});`);
  await app.flush();
  const notes2 = app.notes();
  assert.equal(notes2.length, 2);
  assert.equal(notes2[1], '判决书已存进「成本线」· 胜 · 说清 3/3', '第二次只有判决本身，无里程碑句');
  assert.equal(app.calls().filter(c => c[0] === 'GET' && c[1] === '/api/workspace?summary=1').length, 1, '两键齐后不再回取投影');
});

test('db-save：老账户回填静默——历史胜诉不重弹，本次闭环照常加冕', async () => {
  const app = msApp();
  app.run(`setAccountKey('local')`);
  // 写前投影里胜诉早已回填在场，闭环还没有
  app.courtState({ 'first-court-win': { day: '2026-03-02', ts: Date.parse('2026-03-02T12:00:00') } });
  app.reply('POST /api/threads/t1/debates', app.thread());
  app.reply('GET /api/workspace?summary=1', { milestones: {
    'first-court-win': { day: '2026-03-02', ts: Date.parse('2026-03-02T12:00:00') },
    'first-thread-close': { day: todayKey(), ts: Date.now() },
  } });
  app.run(`debate=dbInit(state.threads[0]);renderDebate();`);
  app.run(app.finishDebate);
  app.run(`dbAction('db-save',{textContent:'',disabled:false});`);
  await app.flush();
  const notes = app.notes();
  assert.equal(notes.length, 1);
  assert.match(notes[0], /这是你第一条走通的线索/);
  assert.doesNotMatch(notes[0], /第一次庭上胜诉/, '回填的历史胜诉不许借本次留档再插播');
  assert.equal(app.saved.get('zhiyu.ms.local.first-thread-close'), '1');
  assert.equal([...app.saved.keys()].some(k => k.includes('first-court-win')), false, '未见证的旧里程碑不写抑制键');
});

test('db-save：服务端没给键就是没给——休庭待考不封胜诉，回取失败宁缺毋滥', async () => {
  const app = msApp();
  app.run(`setAccountKey('local')`);
  app.courtState({});
  app.reply('POST /api/threads/t1/debates', app.thread());
  // 服务端只认闭环（胜诉判定在服务端：本例 outcome 上行后仍没给 win 键）
  app.reply('GET /api/workspace?summary=1', { milestones: { 'first-thread-close': { day: todayKey(), ts: Date.now() } } });
  app.run(`debate=dbInit(state.threads[0]);renderDebate();`);
  app.run(app.finishDebate);
  app.run(`dbAction('db-save',{textContent:'',disabled:false});`);
  await app.flush();
  const notes = app.notes();
  assert.equal(notes.length, 1);
  assert.match(notes[0], /第一条走通的线索$/);
  assert.doesNotMatch(notes[0], /胜诉/, '前端零判定：投影没给的键绝不自己封');
  // 回取失败（网络抖动）：判决通知照常一条，里程碑句宁缺毋滥
  const b = msApp();
  b.run(`setAccountKey('local')`);
  b.courtState({});
  b.reply('POST /api/threads/t1/debates', b.thread());
  b.reply('GET /api/workspace?summary=1', { __throw: '连不上服务器。' });
  b.run(`debate=dbInit(state.threads[0]);renderDebate();`);
  b.run(b.finishDebate);
  b.run(`dbAction('db-save',{textContent:'',disabled:false});`);
  await b.flush();
  assert.deepEqual(b.notes(), ['判决书已存进「成本线」· 胜 · 说清 3/3'], '回取失败静默降级为原判决文案');
});

test('db-save 双击：入口即拒——第二次点击不再发 POST、不再回取、更不覆盖合并句', async () => {
  // 对抗评审 FE-1：留档按钮在整条 async 链（POST + 回取 GET）完成前必须同步锁死。
  // 旧窗口：弱网双击 → 两次并发 POST → 第二条裸判决句覆盖第一条合并里程碑句，
  // 抑制键已被消费 = 本机永远见不到这次加冕（单 toast 替换语义下的静默漏弹）。
  const app = msApp();
  app.run(`setAccountKey('local')`);
  app.courtState({});
  app.reply('POST /api/threads/t1/debates', app.thread());
  app.reply('GET /api/workspace?summary=1', { milestones: {
    'first-court-win': { day: todayKey(), ts: Date.now() },
    'first-thread-close': { day: todayKey(), ts: Date.now() },
  } });
  app.run(`debate=dbInit(state.threads[0]);renderDebate();`);
  app.run(app.finishDebate);
  app.run(`const stub={textContent:'把判决书存进线索 · 留档',disabled:false};dbAction('db-save',stub);dbAction('db-save',stub);`);
  await app.flush();
  const posts = app.calls().filter(c => c[0] === 'POST' && c[1] === '/api/threads/t1/debates').length;
  const gets = app.calls().filter(c => c[0] === 'GET' && c[1] === '/api/workspace?summary=1').length;
  assert.equal(posts, 1, '第二次点击在入口被拒：不重复 POST 判决（双发旧病一并收口）');
  assert.equal(gets, 1, '不重复回取投影');
  assert.equal(app.notes().length, 1);
  assert.match(app.notes()[0], /这是你的第一次庭上胜诉，也是第一条走通的线索$/, '合并句存活，不被裸句覆盖');
  assert.equal(app.saved.get('zhiyu.ms.local.first-court-win'), '1');
  assert.equal(app.saved.get('zhiyu.ms.local.first-thread-close'), '1');
  assert.equal(app.run('stub.disabled'), true, '成功后按钮保持锁定（已留档）');
});

test('旧后端无 milestones 字段：探针止住每题回取的放大风；带字段回包即复位', async () => {
  // 对抗评审 FE-2：旧后端（或回填未生效窗口）永远回不出字段——hadRevival 恒 false 会让
  // 每一题在线答对都串行追发一次 summary GET，弱网下拖垮补传队列。
  const app = msApp();
  app.run(`setAccountKey('local');state=${JSON.stringify({ name: '同学', threads: [], fragments: [], milestones: {},
    courses: [{ id: 'c1', name: '经济学', points: [{ id: 'p1', title: '甲' }], history: [], sources: [] }] })};`);
  app.reply('POST /api/courses/c1/review', { track: { tries: 1, correct: 1, miss: 0, ok: true, streak: 1, next: '2026-12-28', day: todayKey() } });
  app.reply('GET /api/workspace?summary=1', { name: '同学', courses: [], initialized: true }); // 无字段=旧后端
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'对','single','q1')`);
  await app.flush();
  const gets1 = app.calls().filter(c => c[0] === 'GET').length;
  assert.equal(gets1, 1, '第一答探测一次是应有成本');
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'又对','single','q1')`);
  await app.flush();
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'又又对','single','q1')`);
  await app.flush();
  assert.equal(app.calls().filter(c => c[0] === 'GET').length, 1, '探针置位后不再每题一 GET');
  assert.deepEqual(app.notes(), [], '旧后端无真值可弹');
  // 后端升级/账户换绑：refresh 拿到带字段投影 → 探针复位，见证线重新开工
  app.reply('GET /api/workspace?summary=1', { name: '同学', courses: [], initialized: true, milestones: {} });
  await app.run('refresh()');
  await app.run(`mark({id:'c1',history:[]},{id:'p1',title:'甲'},true,'再对','single','q1')`);
  await app.flush();
  // 此处 GET 共 3 发：mark1 探测 1 + refresh 本身 1 + 探针复位后 mark 恢复探测 1
  assert.equal(app.calls().filter(c => c[0] === 'GET').length, 3, '字段在场即复位，探测线恢复');
});

test('milestoneClaimable 过 offlineSnapshot 闸：陈旧镜像真值不许弹庆祝也不烧抑制键', () => {
  // 对抗评审 FE-4：见证层第四道闸——快照态回取/弹 toast 都可能凭旧镜像烧掉一次性键。
  const app = msApp();
  app.run(`setAccountKey('local');offlineSnapshot=true;state=${JSON.stringify({ courses: [],
    milestones: { 'first-revival': { day: todayKey(), ts: Date.now() } } })};`);
  assert.equal(app.run(`milestoneClaimable('first-revival')`), false);
  assert.equal(app.run(`announceMilestone('first-revival','x')`), false);
  assert.deepEqual(app.notes(), []);
  assert.equal([...app.saved.keys()].some(k => k.startsWith('zhiyu.ms.')), false, '不弹也不写键');
});

test('跨端/历史复活浮现：day 早于本机今天不插播、不写抑制键、回取自然收敛', async () => {
  // 对抗评审 FE-3：他端先达成的 first-revival 借本机一次普通答对浮现时，
  // "有考点重新练稳了"会被因果错记到当前作答——历史事件静默进航迹页。
  const app = msApp();
  app.run(`setAccountKey('local');state=${JSON.stringify({ name: '同学', threads: [], fragments: [], milestones: {},
    courses: [{ id: 'c1', name: '经济学', points: [{ id: 'p1', title: '甲' }], history: [], sources: [] }] })};`);
  app.reply('POST /api/courses/c1/review', { track: { tries: 2, correct: 2, miss: 0, ok: true, streak: 2, next: '2026-12-28', day: todayKey() } });
  app.reply('GET /api/workspace?summary=1', { milestones: { 'first-revival': { day: '2026-01-05', ts: Date.parse('2026-01-05T12:00:00') } } });
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'按时复习','single','q1')`);
  await app.flush();
  assert.deepEqual(app.notes(), [], '昨天的事件不算今天这一答的见证');
  assert.equal([...app.saved.keys()].some(k => k.startsWith('zhiyu.ms.')), false, '未见证的旧里程碑不写抑制键');
  assert.ok(app.run('!!state.milestones["first-revival"]'), '真值照常并入投影（航迹页可静默回看）');
  await app.run(`mark(state.courses[0],state.courses[0].points[0],true,'又答对','single','q1')`);
  await app.flush();
  assert.equal(app.calls().filter(c => c[0] === 'GET').length, 1, '键并入后写前门自然在场，不再反复回取');
});

test('调用点红线：announceMilestone 只在 core 的 mark 出现；加载路径物理隔离', () => {
  const core = SRC('core');
  const deb = SRC('debate');
  assert.equal((core.match(/announceMilestone\(/g) || []).length, 2, 'core：声明 1 处 + mark 调用 1 处');
  assert.equal((core.match(/syncMilestones\(/g) || []).length, 2, 'core：声明 1 处 + mark 调用 1 处');
  assert.equal((deb.match(/syncMilestones\(/g) || []).length, 1, 'debate：判决保存回调唯一回取点');
  assert.equal((deb.match(/announceMilestone\(/g) || []).length, 0, '判决侧合并进同一条 notify，不走独立 toast');
  // initDB/refresh/mirrorGet 函数体物理不含见证调用
  for (const fn of ['async function refresh(){', 'async function initDB(opts){', 'function mirrorGet(']) {
    const i = core.indexOf(fn);
    assert.ok(i >= 0, '锚点存在: ' + fn);
    const body = core.slice(i, core.indexOf('\nfunction', i) > 0 ? core.indexOf('\nfunction', i) : core.length);
    assert.doesNotMatch(body, /announceMilestone|syncMilestones/, fn + ' 内不许出现见证调用');
  }
});
