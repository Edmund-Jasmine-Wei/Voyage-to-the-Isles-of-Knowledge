'use strict';
/* 每周航迹（样稿 47 实施）——沙箱单测：照 fragments.test.js 的 vm 模式，
   全量 load samples/icons/core/views/workspace/tide/fragments/weekly，用一周
   的夹具数据验证 computeWeekly 口径、五格/撤格、注脚三态、详情页对照与空态。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');

function weeklyApp() {
  const saved = new Map();
  const localStorage = {
    getItem: key => (saved.has(key) ? saved.get(key) : null),
    setItem: (key, value) => saved.set(key, String(value)),
    removeItem: key => saved.delete(key),
  };
  const document = {
    documentElement: { dataset: {} },
    querySelector: () => ({ addEventListener() {} }),
    addEventListener() {},
  };
  const context = vm.createContext({ document, crypto, localStorage });
  const run = js => vm.runInContext(js, context);
  for (const name of ['samples', 'icons', 'core', 'views', 'workspace', 'tide', 'fragments', 'weekly']) {
    run(fs.readFileSync(path.join(__dirname, '../public/' + name + '.js'), 'utf8'));
  }
  return run;
}

// 中午 12 点本地时刻 → 避开时区跨界，wkDayKey 必落回当天
const noon = k => Date.parse(k + 'T12:00:00');
// vm 沙箱对象的原型属于沙箱 realm，宿主 deepEqual 会判不等 → 先序列化回宿主 realm
const plain = v => JSON.parse(JSON.stringify(v));

// —— 一周夹具：2026-12-20（周日）— 2026-12-26（周六），上一周 12-13 ~ 12-19 ——
const FIXTURE = {
  name: '同学',
  courses: [{
    id: 'c1', name: '海商法', sample: null,
    sources: [{ id: 's1', name: '笔记.md', pages: [] }, { id: 's2', name: '讲义.pdf', pages: [] }],
    points: [
      { id: 'p_st', title: '安全港', track: { tries: 3, correct: 3, miss: 0, ok: true, streak: 3, next: '2026-12-29', day: '2026-12-25' } },
      { id: 'p_deep', title: '租船合同', track: { tries: 2, correct: 1, miss: 0, ok: true, next: '2026-12-27', day: '2026-12-20' } },
      { id: 'p_old', title: '共同海损', track: { tries: 1, correct: 0, miss: 1, ok: false, next: '2026-12-26', day: '2026-12-10' } },
    ],
    history: [
      { day: '2026-12-13', point: 'p_old', ok: false },
      { day: '2026-12-20', point: 'p_deep', ok: false },
      { day: '2026-12-21', point: 'p_st', ok: true },
      { day: '2026-12-25', point: 'p_st', ok: true },
      { day: '2026-12-25', point: 'p_st', ok: true },
    ],
  }, {
    // 示例课程：一切计数都必须剔除它（它有一条本来能进"稳住"的漂亮 track）
    id: 'c2', name: '示例课', sample: 0,
    sources: [{ id: 's3', name: '示例.md', pages: [] }],
    points: [{ id: 'q1', title: '示例考点', track: { correct: 5, miss: 0, ok: true, day: '2026-12-25', next: '2026-12-28' } }],
    history: [{ day: '2026-12-25', point: 'q1', ok: true }, { day: '2026-12-10', point: 'q1', ok: true }],
  }],
  fragments: [
    { id: 'f1', courseId: 'c1', sourceId: 's1', quote: '租船合同定义', created: noon('2026-12-22') },
    { id: 'f2', courseId: 'c1', sourceId: 's2', quote: '过失条款', created: noon('2026-12-25') },
    { id: 'f3', courseId: 'c1', sourceId: 's1', quote: '上周拾的', created: noon('2026-12-13') },
    { id: 'f5', courseId: 'c1', sourceId: 's1', quote: '上周甲', created: noon('2026-12-15') },
    { id: 'f6', courseId: 'c1', sourceId: 's2', quote: '上周乙', created: noon('2026-12-17') },
    { id: 'f4', courseId: 'c2', sourceId: 's3', quote: '示例课碎片', created: noon('2026-12-24') },
  ],
  threads: [
    { id: 't2', title: '上周的老线', created: noon('2026-12-13'), fragmentIds: ['f3'],
      debates: [{ created: noon('2026-12-13'), outcome: '险胜', rounds: [] }] },
    { id: 't3', title: '共同海损', created: noon('2026-12-20'), fragmentIds: ['f1'],
      debates: [{ created: noon('2026-12-24'), outcome: '险胜', rounds: [] }] },
    { id: 't1', title: '提单免责', created: noon('2026-12-25'), fragmentIds: ['f1', 'f2', 'f9'],
      debates: [{ created: noon('2026-12-21'), outcome: '胜', rounds: [] }, { created: noon('2026-12-26'), outcome: '休庭待考', rounds: [] }] },
  ],
};


const BANNED = /分数|评级|%|断了|连击/;

test('weekKeyBounds：周日起算、周六收束，七日与真实 2026 日历对齐', () => {
  const run = weeklyApp();
  for (const probe of ['2026-12-20', '2026-12-21', '2026-12-26']) {
    const b = run(`weekKeyBounds('${probe}')`);
    assert.equal(b.from, '2026-12-20', probe + ' 所在周从周日 12-20 起');
    assert.equal(b.to, '2026-12-26', probe + ' 所在周到周六 12-26 止');
    assert.equal(b.days.length, 7);
  }
  const b = run(`weekKeyBounds('2026-12-26')`);
  b.days.forEach((k, i) => {
    assert.equal(new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10), 12).getDay(), i, k + ' 应为周日序 ' + i);
  });
});

test('computeWeekly：五格计数、胜/险胜/休庭分列、示例课程剔除、reclaimed 宁缺毋滥', () => {
  const run = weeklyApp();
  run(`state=${JSON.stringify(FIXTURE)}`);
  const d = plain(run(`computeWeekly(state, '2026-12-26')`));
  assert.equal(d.fragments.count, 2, '本周碎片：f1+f2（上周 3 条与示例课各 1 条剔除）');
  assert.equal(d.fragments.sources, 2, '来自 2 份资料');
  assert.equal(d.threads.count, 2, '本周串线：t3+t1');
  assert.equal(d.threads.frags, 4, '含 3+1 条碎片');
  assert.deepEqual(d.cases, { total: 3, won: 1, draw: 1, hold: 1 }, '休庭待考计 total 不计胜');
  assert.equal(d.reclaimed, null, 'schedulePoint 无独立痕迹字段 → 宁缺毋滥返回 null');
  assert.ok(d.stable && d.stable.count === 1, '仅『安全港』本周练过且 R≈0.88≥0.8 未到期');
  assert.deepEqual(d.stable.names, ['安全港']);
  assert.deepEqual(d.days.map(x => x.hasActivity), [true, true, false, false, false, true, false]);
  assert.deepEqual(d.days.map(x => x.label), ['日', '一', '二', '三', '四', '五', '六']);
  assert.equal(d.days[0].key, '2026-12-20');
  assert.equal(d.seasonStart, '2026-12-13', '无注册日 → 回退最早 history.day');
  assert.equal(d.seasonSource, 'earliest-activity');
  assert.equal(d.seasonWeek, 2, '12-13 那一周记第 1 航季，12-20 起为第 2');
  assert.equal(d.todayOrdinal, 7, '12-26 周六是本周第 7 天');
});

test('注脚三态（捞回 / 线索 / 空态）+ 无活动兜底', () => {
  const run = weeklyApp();
  assert.match(run(`pickWeeklyFootnote({reclaimed:{count:2,names:['租船合同']},threads:5,activeDays:3})`), /这周你把「租船合同」从将沉捞到稳线/);
  assert.equal(run(`pickWeeklyFootnote({reclaimed:null,threads:2,activeDays:4})`), '这周新串了 2 条线索');
  assert.equal(run(`pickWeeklyFootnote({reclaimed:null,threads:0,activeDays:2})`), '这周有 2 天落了记录');
  assert.equal(run(`pickWeeklyFootnote({reclaimed:null,threads:0,activeDays:0})`), '这周还没有记录，明天从一节开始');
  const d = plain(run(`computeWeekly({name:'同学',courses:[],fragments:[],threads:[]}, '2026-12-26')`));
  assert.equal(d.footnote, '这周还没有记录，明天从一节开始');
  assert.equal(d.footnoteKind, 'empty');
  assert.equal(d.seasonWeek, null, '连最早记录都没有 → 航季为 null');
});

test('周航迹卡：reclaimed 为 null 整格撤下、四格自适应、转义、无 NaN 无违禁话术', () => {
  const run = weeklyApp();
  run(`state=${JSON.stringify(FIXTURE)}`);
  const card = run(`weeklyCardHtml(computeWeekly(state, '2026-12-26'), {})`);
  assert.equal((card.match(/role="listitem"/g) || []).length, 4, '捞回格撤下后只剩四格');
  assert.doesNotMatch(card, /捞回沉没/, '撤下的格不留标题');
  assert.match(card, /cols-4/, '栅格列数随实际格数收缩');
  assert.match(card, /拾碎片/);
  assert.match(card, /串新线/);
  assert.match(card, /过堂/);
  assert.match(card, /稳住的考点/);
  assert.match(card, /来自 2 份资料/);
  assert.match(card, /含 4 条碎片/);
  assert.match(card, /1 案胜 · 1 险胜 · 1 休庭/);
  assert.match(card, /12月20日 — 12月26日 · <b>第 2 航季<\/b>（自最早记录周起算）/);
  assert.match(card, /这周新串了 2 条线索/);
  assert.match(card, /所有数字来自你自己的学习记录（示例课程不计入）/);
  assert.match(card, /R = e<sup>−t\/S<\/sup>.*估算，不是测量/, '口径估算声明随卡片出现');
  assert.doesNotMatch(card, /NaN/);
  assert.doesNotMatch(card, BANNED, '卡片整段 HTML 禁分数/评级/百分号/断了/连击（连样式里都不留百分号）');
  // 七日条：缺席日只有空刻度，锚点日数 = 3 + 收束周六锚 1
  assert.equal((card.match(/class="s-hollow"/g) || []).length, 4, '四个缺席日各一枚空心圆');
  // 周六锚点只画一枚：刻度锚在场时不再有第二枚"收束锚"叠上去
  const sat = run(`(function(){var d=computeWeekly(state,'2026-12-26');d.days[6].hasActivity=true;return weeklyCardHtml(d,{})})()`);
  assert.equal((sat.match(/translate\(850 /g) || []).length, 1, '周六列只有一个 850 锚点');
  assert.doesNotMatch(sat, /translate\(850 43\)/, '固定收束锚已撤');
  // 若未来 reclaimed 有数据，第五格原样回来
  const five = run(`(function(){var d=computeWeekly(state,'2026-12-26');d.reclaimed={count:3,names:['租船合同'],rows:[]};d.footnote=pickWeeklyFootnote({reclaimed:d.reclaimed,threads:d.threads.count,activeDays:3});return weeklyCardHtml(d,{})})()`);
  assert.equal((five.match(/role="listitem"/g) || []).length, 5);
  assert.match(five, /捞回沉没/);
  assert.match(five, /cols-5/);
  assert.match(five, /这周你把<b>「租船合同」<\/b>从将沉捞到稳线/, '引号片段自动加粗');
});

test('详情页：时间线按日归并、案号沿用 court 口径、对照上周纯 ± 差', () => {
  const run = weeklyApp();
  run(`state=${JSON.stringify(FIXTURE)}`);
  const page = run(`weeklyPageHtml(computeWeekly(state, '2026-12-26'), computeWeekly(state, '2026-12-14'))`);
  assert.match(page, /第 2 航季 · 第 2 周/);
  assert.match(page, /最早记录在 2026年12月13日，那一周记为第 1 航季/);
  // 案号：threads 按 created 升序 → t2=01、t3=02、t1=03（复用 fragments.js 的 caseNo）
  assert.match(page, /第 03 案「提单免责」开庭/);
  assert.match(page, /第 02 案「共同海损」开庭/);
  assert.match(page, /<span class="out win">胜<\/span>/);
  assert.match(page, /<span class="out narrow">险胜<\/span>/);
  assert.match(page, /<span class="out hold">休庭待考<\/span>/);
  assert.match(page, /练习「安全港」 答对 2/);
  assert.match(page, /练习「租船合同」答错 1/);
  assert.match(page, /线索「共同海损」串成 · 含 1 条碎片/);
  assert.match(page, /拾碎片 1 条/);
  assert.equal((page.match(/没有记录的日子，航迹上就空着/g) || []).length, 1, '仅 12-23 一天完全空白');
  // 对照上周：过堂 3/1 → +2；碎片 2/3 → −1；串线 2/1 → +1；稳住 1/0 → +1
  assert.match(page, /<div class="pair">3<i>\/ 上 1<\/i><\/div><div class="diff up">\+2<\/div>/);
  assert.match(page, /<div class="pair">2<i>\/ 上 3<\/i><\/div><div class="diff down">−1<\/div>/);
  assert.match(page, /<div class="pair">1<i>\/ 上 0<\/i><\/div><div class="diff up">\+1<\/div>/);
  assert.doesNotMatch(page, /持平/);
  // 撤格贯穿对照区与图例
  assert.doesNotMatch(page, /捞回沉没/);
  assert.match(page, /vs-grid cols-4/);
  // 航线 aria 讲真话：点名站点与空缺日
  assert.match(page, /共 5 处站点/);
  assert.match(page, /周三没有站点/);
  // 周六站 x≈890 紧贴罗盘旗（892）：标签文字必须夹进安全区，不撞旗、不出画
  assert.match(page, /<text class="st-when" x="800" y="139" text-anchor="middle">六 · 12\.26<\/text>/);
  assert.match(page, /<text class="st-name" x="800" y="153"/);
  // 同日双站：56px 垂直车道 + 判决改点侧小标，杜绝两行文字互相压字
  const two = run(`(function(){var d=computeWeekly(state,'2026-12-26');d.caseRows.push({day:'2026-12-21',title:'叠案',outcome:'胜',thread:state.threads[0]});return weeklyPageHtml(d,null)})()`);
  assert.match(two, /cy="132"/, '第二站点沿车道上移（188−56）');
  assert.match(two, /<text class="st-out" x="174" y="192" text-anchor="start"/, '叠列判决标为点侧小标');
  assert.doesNotMatch(page, /NaN/);
  assert.doesNotMatch(page, BANNED);
});

test('详情页空态：首周全零 → 第一段航程，对照只有数字与破折号', () => {
  const run = weeklyApp();
  const page = run(`weeklyPageHtml(computeWeekly({name:'同学',courses:[],fragments:[],threads:[]}, '2026-12-20'), null)`);
  assert.match(page, /这是你的第一段航程，还没有历史可对照。/);
  assert.match(page, /今天还没有记录 —— 空着就是空着/);
  assert.match(page, /首周无上周数据/);
  assert.match(page, /<div class="pair">0<\/div><div class="diff">—<\/div>/);
  assert.doesNotMatch(page, /本周航线</, '空态不画航线图');
  assert.match(page, /第一周/);
  assert.doesNotMatch(page, /NaN/);
  assert.doesNotMatch(page, BANNED);
});

test('详情页转义：标题里的标签与脚本全部化为文本', () => {
  const run = weeklyApp();
  const evil = {
    name: '同学',
    courses: [{ id: 'cx', name: '<b>课程</b>', sample: null, sources: [], points: [], history: [] }],
    fragments: [{ id: 'fx', courseId: 'cx', sourceId: 'sx', quote: '<script>alert(1)</script>', created: noon('2026-12-21') }],
    threads: [{ id: 'tx', title: '<img src=x onerror=1>', created: noon('2026-12-22'), fragmentIds: [],
      debates: [{ created: noon('2026-12-23'), outcome: '胜', rounds: [] }] }],
  };
  run(`state=${JSON.stringify(evil)}`);
  const html = run(`weeklyPageHtml(computeWeekly(state, '2026-12-26'), computeWeekly(state, '2026-12-14'))`)
    + run(`weeklyCardHtml(computeWeekly(state, '2026-12-26'), {})`);
  assert.match(html, /&lt;img src=x onerror=1&gt;/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
});

// —— milestone-streak 组 3.1：航程里程碑纯推导与整段撤下 ——
test('computeMilestones：三键组合、day/ts 取早、marks 佐证取早、坏值撤行', () => {
  const run = weeklyApp();
  // 三键组合：按日升序；day 缺位时由 ts 折算
  const s = { milestones: {
    'first-court-win': { day: '2026-12-24', ts: noon('2026-12-24') },
    'first-thread-close': { day: '2026-12-20', ts: noon('2026-12-20') },
    'first-revival': { ts: noon('2026-12-22') },
  } };
  const list = plain(run('computeMilestones(' + JSON.stringify(s) + ')'));
  assert.deepEqual(list.map(m => m.key), ['first-thread-close', 'first-revival', 'first-court-win']);
  assert.deepEqual(list.map(m => m.day), ['2026-12-20', '2026-12-22', '2026-12-24']);
  assert.deepEqual(list.map(m => m.label), ['第一条走通的线索', '考点第一次重新练稳', '第一次庭上胜诉']);
  // 投影 day 与 ts 折出不同日：ts 是 epoch 毫秒真值，一律以本机折算为准（BE-5 修复后口径）
  const drift = plain(run(`computeMilestones({milestones:{'first-court-win':{day:'2026-12-25',ts:${noon('2026-12-24')}}}})`));
  assert.equal(drift.length, 1);
  assert.equal(drift[0].day, '2026-12-24', '有合法 ts → 本机日为准');
  // 对抗评审 BE-5：容器未钉 TZ 时服务端 day 反而整体偏早一天——旧"认更早"口径会选中这个错误日；
  // ts 优先口径下本机凌晨达成的事件仍记本机今天
  const behind = plain(run(`computeMilestones({milestones:{'first-court-win':{day:'2026-03-01',ts:${noon('2026-03-02')}}}})`));
  assert.equal(behind[0].day, '2026-03-02', 'ts 有效时不采信更早的服务端伪早日');
  // ts 缺失/无效才退投影 day 兜底
  const fb = plain(run(`computeMilestones({milestones:{'first-thread-close':{day:'2026-12-20',ts:0}}})`));
  assert.equal(fb[0].day, '2026-12-20', '无可用 ts → 服务端 day 兜底（值缺日期又无有效 ts 才撤行）');
  // marks 本地佐证：更早者并入；没有投影键的 kind 不许凭佐证凭空成行
  const withMarks = plain(run(`computeMilestones({milestones:{'first-court-win':{day:'2026-12-24',ts:${noon('2026-12-24')}}}},[{kind:'first-court-win',day:'2026-12-21'},{kind:'first-thread-close',day:'2026-12-22'}])`));
  assert.equal(withMarks.length, 1, '投影未达成 → marks 再早也不出行为行（真值门在服务端）');
  assert.equal(withMarks[0].day, '2026-12-21', '同键更早的本地佐证并入取早');
  const later = plain(run(`computeMilestones({milestones:{'first-court-win':{day:'2026-12-24',ts:${noon('2026-12-24')}}}},[{kind:'first-court-win',day:'2026-12-26'}])`));
  assert.equal(later[0].day, '2026-12-24', '更晚的佐证不把日期推后（宁早勿夸）');
  // 坏值撤行：day 不合式且 ts 无效；全空/无字段/旧后端都是空数组
  assert.deepEqual(plain(run(`computeMilestones({milestones:{'first-court-win':{day:'31-12-2026',ts:0}}})`)), []);
  assert.deepEqual(plain(run('computeMilestones({milestones:{}})')), [], '无里程碑时字段为空对象 {}（跨路契约）');
  assert.deepEqual(plain(run('computeMilestones({})')), [], '旧后端无 milestones 字段 → 空态优雅降级');
  assert.deepEqual(plain(run('computeMilestones(undefined)')), []);
});

test('航程里程碑段：达成即列、三键全空整段撤下、前端零判定只呈现', () => {
  const run = weeklyApp();
  // 全空撤段：FIXTURE 无 milestones → 页面不出现空壳段
  run(`state=${JSON.stringify(FIXTURE)}`);
  assert.doesNotMatch(run(`weeklyPageHtml(computeWeekly(state, '2026-12-26'), null)`), /航程里程碑/, '三键全无整段撤下（宁缺毋滥）');
  // 险胜由服务端判定后只管呈现：threads 里有「胜」有「险胜」有「休庭待考」，键给不给、给哪个都由投影说了算
  const withMs = JSON.parse(JSON.stringify(FIXTURE));
  withMs.milestones = {
    'first-thread-close': { day: '2026-12-20', ts: noon('2026-12-20') },
    'first-court-win': { day: '2026-12-21', ts: noon('2026-12-21') },
  };
  run(`state=${JSON.stringify(withMs)}`);
  const page = run(`weeklyPageHtml(computeWeekly(state, '2026-12-26'), null)`);
  assert.match(page, /航程里程碑/);
  assert.match(page, /12月20日 达成<\/b><\/span><span class="what">第一条走通的线索/);
  assert.match(page, /12月21日 达成<\/b><\/span><span class="what">第一次庭上胜诉/);
  assert.ok(page.indexOf('第一条走通的线索') < page.indexOf('第一次庭上胜诉'), '按达成先后排');
  assert.doesNotMatch(page, /重新练稳/, '未达成的键不出现 → 无该行');
  assert.doesNotMatch(page, /捞回|从遗忘中夺回/, '复活措辞如实"重新练稳"，不夸称夺回');
  // 反证：本地线程里明明有胜诉判决，但投影没有键（示例课剔除/回退/旧后端）→ 前端不自造行
  const tricky = JSON.parse(JSON.stringify(FIXTURE));
  tricky.milestones = {};
  run(`state=${JSON.stringify(tricky)}`);
  assert.doesNotMatch(run(`weeklyPageHtml(computeWeekly(state, '2026-12-26'), null)`), /航程里程碑/, '本地数据绝不替代服务端真值');
  assert.doesNotMatch(page, BANNED, '里程碑段文案照过红线');
});

test('weekly.js 顶层零副作用：纯定义文件，可被任意接线时机安全加载', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/weekly.js'), 'utf8');
  assert.doesNotMatch(src, /document\.(querySelector|getElementById|write|createElement)/);
  assert.doesNotMatch(src, /\bwindow\./);
  assert.doesNotMatch(src, /addEventListener|setTimeout|localStorage|fetch\(/);
  // 首屏第四轮：weekly.js 移出 index 首屏脚本，改为按需加载（#weekly 路由直载 + 首页渲染后空闲补卡）
  const idx = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.doesNotMatch(idx, /<script src="weekly\.js"/, 'weekly.js 不再随首屏脚本阻塞下载');
  const ws = fs.readFileSync(path.join(__dirname, '../public/workspace.js'), 'utf8');
  assert.match(ws, /<div id="weekly-slot">\$\{typeof weeklyCardHtml==='function'\?weeklyCardHtml\(computeWeekly\(state,dateKey\(\)\),\{href:'#weekly',compact:true\}\):''\}<\/div>/, 'home 卡已插占位槽');
  const ap = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
  assert.match(ap, /page==='weekly'\?weeklyPageHtml\(/, '详情页路由已挂');
  assert.match(ap, /function scheduleWeeklyLazy\(\)\{/, '首页空闲补载接线');
  assert.match(ap, /function applyWeeklyLazy\(\)\{/, '加载完成后填卡/刷新专注侧栏');
  const ra = fs.readFileSync(path.join(__dirname, '../public/route-assets.js'), 'utf8');
  assert.match(ra, /weekly:\{css:\[\],js:\['weekly\.js'\]\}/, '路由组已登记按需脚本（样式仍内嵌无额外 css）');
});
