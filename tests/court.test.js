'use strict';
// court-canvas 前端组（tasks 2.1–2.6）：案号回退 / 流程条三态 / 暂缓与待补庭 /
// 胜诉余晖对比 / 盖标圆章 / 归档 text。沙箱构造沿用 tests/fragments.test.js 的
// 模式（vm + 节点桩），但本文件独立——fragments.test.js 正被并发会话占用，不动它。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');

const FRAGS = [
  { id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: '机会成本是指被放弃的最佳方案的收益。', tags: [], created: 1 },
  { id: 'f2', courseId: 'c1', sourceId: 's1', page: 0, quote: '因此理性人比较边际收益与边际成本。', tags: [], created: 2 },
  { id: 'f3', courseId: 'c1', sourceId: 's1', page: 0, quote: '沉没成本不参与决策，边际成本才参与。', tags: [], created: 3 },
];
function makeThread(over) {
  return Object.assign({
    id: 't1', title: '成本线', claim: '机会成本影响决策', created: 10,
    fragmentIds: ['f1', 'f2'],
    members: [{ id: 'f1', role: '定义', why: '' }, { id: 'f2', role: '结论', why: '' }],
    open: [], debates: [],
  }, over || {});
}
function courtApp(threads) {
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
  for (const name of ['samples', 'icons', 'core', 'views', 'workspace', 'fragments']) {
    run(fs.readFileSync(path.join(__dirname, '../public/' + name + '.js'), 'utf8'));
  }
  run('state=initial();let genJob;');
  run(fs.readFileSync(require.resolve('../public/prism.js'), 'utf8'));
  run(fs.readFileSync(require.resolve('../public/debate.js'), 'utf8'));
  run(`state=${JSON.stringify({
    name: '同学',
    courses: [{ id: 'c1', name: '经济学', sources: [{ id: 's1', name: '笔记.md', pages: [{ label: '第 1 页', text: '原文' }] }] }],
    fragments: FRAGS,
    threads: threads || [makeThread()],
  })};`);
  run('window={matchMedia:()=>({matches:true})};location={hash:"#debate/t1"};render=()=>{};setInterval=()=>1;clearInterval=()=>{};');
  run('globalThis.nodes={};document.querySelector=q=>{if(!nodes[q])nodes[q]={value:"",textContent:"",disabled:false,dataset:{},classList:{add(){},remove(){},toggle(){}},focus(){},addEventListener(){}};return nodes[q]};');
  run('globalThis.notes=[];notify=m=>{notes.push(m)};');
  run(`globalThis.calls=[];request=async(method,url,body)=>{calls.push([method,url,body]);return ${JSON.stringify(makeThread({
    fragmentIds: [], members: [],
    debates: [{ created: 1, outcome: '险胜', rounds: [{ ok: true }, { ok: false }] }],
  }))}};`);
  return run;
}
// 打完剩余全部回合（无暂缓参与时的全速路径）
const FINISH = "while(debate.phase!=='verdict'){const a=$('#db-answer');a.value=a.value||'比较放弃的收益与边际成本，这一轮我说清了。';dbAction('db-submit');dbAction('db-ok');}";

test('案号：后端 caseNo 优先，缺列时按 created 升序回退；文案补零', () => {
  const run = courtApp([
    makeThread({ id: 'a', title: 'A', created: 30 }),
    makeThread({ id: 'b', title: 'B', created: 10 }),
    makeThread({ id: 'c', title: 'C', created: 20, caseNo: 9 }),
  ]);
  assert.equal(run('caseNo(state.threads[1])'), 1, 'created 最早的线程回退为第 1 号');
  assert.equal(run('caseNo(state.threads[0])'), 3, 'created 最晚的线程回退为第 3 号');
  assert.equal(run('caseNo(state.threads[2])'), 9, '后端列存在时直接采用，不参与回退序');
  assert.equal(run('caseNo(threadById("nope"))'), 1, '不在库中的线程兜底为 1，渲染不炸');
  assert.equal(run('caseNoText(9)'), '第 09 案');
  assert.equal(run('caseNoText(12)'), '第 12 案');
});

test('案号贯穿渲染：庭审页眉 / 判决书卷号 / 大厅卷宗 / 线索卡与 peek', () => {
  const run = courtApp([
    makeThread({ caseNo: 4, debates: [{ created: 5, outcome: '险胜', rounds: [{ ok: true }, { ok: false }] }] }),
    makeThread({ id: 't2', created: 5 }),
  ]);
  run('pop=(title,html)=>{globalThis.__pop=[title,html]};');
  const card = run('threadCard(state.threads[0])');
  assert.match(card, /第 04 案/, '线索卡带案号');
  const older = run('threadCard(state.threads[1])');
  assert.match(older, /第 01 案/, '回退案号同样进线索卡（created 更早者在前）');
  run('openThread("t1")');
  const [, peek] = run('__pop');
  assert.match(peek, /第 04 案 · 上次答辩/, '线程弹窗的判决书 peek 带案号');
  const lobby = run('lobbyView()');
  assert.match(lobby, /卷宗 · 第 04 案/, '大厅卷宗用持久案号，而非数组下标');
  run('debate=dbInit(state.threads[0]);');
  const head = run('debateView()');
  assert.match(head, /第 04 案/, '庭审页眉案号');
  assert.match(head, /经济学/, '页眉"第 N 案 · 课程名"的课程位');
  run("$('#db-answer').value='比较放弃的收益与成本。';dbAction('db-submit');dbAction('db-ok');");
  run(FINISH);
  const deed = run('debateView()');
  assert.match(deed, /卷号 第 04 案/, '判决书卷号');
});

test('暂缓流转：不进 review、双方零掉血、庭末进待补庭、回面后照常计血量', () => {
  const run = courtApp();
  run('debate=dbInit(state.threads[0]);renderDebate();');
  assert.deepEqual([run('debate.mHp'), run('debate.pHp')], [3, 3]);
  run("dbAction('db-defer');");
  assert.equal(run('debate.phase'), 'ask', '暂缓不进 review，直接进下一问');
  assert.equal(run('debate.i'), 1);
  assert.equal(run('debate.log.length'), 1);
  assert.equal(run('debate.log[0].kind'), '找证据');
  assert.equal(run('debate.log[0].ok'), null, '暂缓记 ok:null');
  assert.equal(run('debate.log[0].deferred'), 1);
  assert.equal(run('debate.log[0].text'), '');
  assert.deepEqual([run('debate.mHp'), run('debate.pHp')], [3, 3], '暂缓当下双方血量均不变');
  assert.ok(run('debate.deferred').length === 1 && run('debate.deferred[0]') === 0);
  // 走完其余两问 → 进待补庭
  run("$('#db-answer').value='例外在长期合同里，锁价时就谈好了。';dbAction('db-submit');dbAction('db-ok');");
  run("$('#db-answer').value='想不出反例，没有也是一种回答。';dbAction('db-submit');dbAction('db-ok');");
  assert.equal(run('debate.phase'), 'defer', '末回合完成后带暂缓进待补庭');
  assert.equal(run('debate.di'), 0);
  assert.equal(run('debate.mHp'), 1, '暂缓那一触还没折');
  assert.equal(run('debate.pHp'), 3);
  // 回面作答：走既有 submit→review→ok 路径，此时才计 ok 与扣血
  run("$('#db-answer').value='原文说被放弃的最佳方案，那句支持主张。';dbAction('db-submit');");
  assert.equal(run('debate.phase'), 'review');
  run("dbAction('db-ok');");
  assert.equal(run('debate.phase'), 'verdict');
  assert.equal(run('debate.mHp'), 0);
  assert.equal(run('debate.pHp'), 3);
  const log = run('JSON.stringify(debate.log.map(x=>({k:x.kind,ok:x.ok,d:x.deferred||0,dd:x.deferDone||0})))');
  assert.equal(log, '[{"k":"找证据","ok":null,"d":1,"dd":0},{"k":"条件","ok":true,"d":0,"dd":0},{"k":"反例","ok":true,"d":0,"dd":0},{"k":"找证据","ok":true,"d":0,"dd":1}]');
  const deed = run('debateView()');
  assert.match(deed, /db-ldef/, '判决行标注该问曾暂缓');
  assert.doesNotMatch(deed, /db-pends/, '回面说清后，待补区不出现');
});

test('待补庭：只有作答路径——无再暂缓按钮、无徽章按钮', () => {
  const run = courtApp();
  run('debate=dbInit(state.threads[0]);renderDebate();');
  const askHtml = run('debateView()');
  assert.match(askHtml, /data-do="db-defer"/, '常规回合有暂缓按钮');
  assert.match(askHtml, /data-do="db-badge"/, '常规回合仍有徽章');
  run("dbAction('db-defer');");
  run("$('#db-answer').value='锁价合同里写明含税。';dbAction('db-submit');dbAction('db-ok');");
  run("$('#db-answer').value='没有反例，直说。';dbAction('db-submit');dbAction('db-ok');");
  assert.equal(run('debate.phase'), 'defer');
  const html = run('debateView()');
  assert.match(html, /待补庭/, '待补庭横幅在场');
  assert.match(html, /本问不可再缓/);
  assert.doesNotMatch(html, /data-do="db-defer"/, '待补庭无再次暂缓按钮');
  assert.doesNotMatch(html, /data-do="db-badge"/, '待补庭不出示徽章（徽章语义只属常规回合）');
  assert.match(html, /data-do="db-submit"/, '作答路径仍在');
});

test('流程条三态：暂缓挂「缓」、当前亮、未到灰；结案后盖 ✓', () => {
  const run = courtApp();
  run('debate=dbInit(state.threads[0]);renderDebate();');
  run("dbAction('db-defer');");
  const mid = run('debateView()');
  assert.match(mid, /class="db-fnode hold"[^>]*><i>缓<\/i>找证据<em title="暂缓，稍后答">缓<\/em>/, '已暂缓的节点：待补态挂缓');
  assert.match(mid, /class="db-fnode on"[^>]*><i>2<\/i>条件/, '当前节点亮');
  assert.match(mid, /class="db-fnode next"[^>]*><i>3<\/i>反例/, '未到节点灰');
  run("$('#db-answer').value='含税约定是条件。';dbAction('db-submit');dbAction('db-ok');");
  const after = run('debateView()');
  assert.match(after, /class="db-fnode done"[^>]*><i>✓<\/i>条件/, '说清过的节点盖 ✓');
  assert.match(after, /class="db-fnode hold"[^>]*><i>缓<\/i>找证据/, '未回面的暂缓仍挂缓');
});

test('待补庭卡住转待补区：判决书如实列出，payload 无暂缓标记残留', async () => {
  const run = courtApp();
  run('debate=dbInit(state.threads[0]);renderDebate();');
  run("dbAction('db-defer');");
  run("$('#db-answer').value='条件是签合前说好的。';dbAction('db-submit');dbAction('db-ok');");
  run("$('#db-answer').value='没有反例。';dbAction('db-submit');dbAction('db-ok');");
  assert.equal(run('debate.phase'), 'defer');
  run("$('#db-answer').value='还是想不出那句怎么说。';dbAction('db-submit');dbAction('db-stuck');");
  assert.equal(run('debate.phase'), 'verdict');
  assert.equal(run('debate.pHp'), 2, '待补庭卡住按既有规则碎一枚心血贝');
  assert.equal(run('debate.mHp'), 1, '未说清不折触手');
  const deed = run('debateView()');
  assert.match(deed, /db-pends/, '待补区在场');
  assert.match(deed, /庭末仍未说清——下次开庭先回到它/);
  assert.match(deed, /<span class="db-lres l">卡住了<\/span>/);
  run("dbAction('db-save',{textContent:'',disabled:false});");
  await run('new Promise(r=>r())');
  await new Promise(r => setImmediate(r));
  const body = run('calls[calls.length-1][2]');
  assert.equal(body.rounds.length, 3, '每回合一条终态：暂缓标记不重复入账');
  assert.deepEqual([...new Set(body.rounds.map(r => r.kind))].sort(), ['反例', '找证据', '条件']);
  assert.ok(body.rounds.every(r => typeof r.ok === 'boolean'));
  const first = body.rounds.find(r => r.kind === '找证据');
  assert.equal(first.ok, false, '待补庭卡住的问按未说清入档');
});

test('血量中途判终：没来得及回面的暂缓，判决书待补区与入档都不含糊', async () => {
  const run = courtApp([makeThread({
    fragmentIds: ['f1', 'f2', 'f3'],
    members: [{ id: 'f1', role: '定义', why: '' }, { id: 'f2', role: '例子', why: '' }, { id: 'f3', role: '结论', why: '' }],
  })]);
  run('debate=dbInit(state.threads[0]);renderDebate();');
  assert.equal(run('debate.rounds.length'), 4);
  run("dbAction('db-defer');"); // 找证据暂缓
  run("$('#db-answer').value='要看出货的时间和数量。';dbAction('db-submit');dbAction('db-stuck');");
  run("$('#db-answer').value='串不起来，只记得结论。';dbAction('db-submit');dbAction('db-stuck');");
  run("$('#db-answer').value='想不出限制。';dbAction('db-submit');dbAction('db-stuck');");
  assert.equal(run('debate.pHp'), 0);
  assert.equal(run('debate.phase'), 'verdict', '血贝碎完径行审结，不再强行走待补庭');
  const deed = run('debateView()');
  assert.match(deed, /庭末仍未说清——下次开庭先回到它/, '未回面的暂缓如实进待补区');
  assert.match(deed, /class="db-fnode hold"/, '流程条上该节点保持待补态');
  run("dbAction('db-save',{textContent:'',disabled:false});");
  await run('new Promise(r=>r())');
  await new Promise(r => setImmediate(r));
  const body = run('calls[calls.length-1][2]');
  assert.equal(body.rounds.length, 4);
  assert.ok(body.rounds.every(r => typeof r.ok === 'boolean'), 'ok:null 的暂缓标记绝不上行');
  assert.ok(body.rounds.every(r => typeof r.text === 'string'));
});

test('胜诉余晖：首次 vs 本次逐 kind 并排；无 text 诚实降级；判词表纯事实零打分', () => {
  const run = courtApp([makeThread({
    debates: [{
      created: 1735000000000, outcome: '休庭待考',
      rounds: [
        { kind: '找证据', ok: false, hits: 0, total: 3, hint: false, text: '当时只会背定义，没说清收益和比较。' },
        { kind: '反例', ok: false, hits: 0, total: 2, hint: false }, // 旧格式无 text
      ],
    }],
  })]);
  // 判词表单测（纯事实措辞）
  assert.equal(run('dbJudge(null,{ok:true})'), '新立一环');
  assert.equal(run('dbJudge(null,{ok:false})'), '仍在拉锯');
  assert.equal(run('dbJudge({ok:false},{ok:true})'), '说清了');
  assert.equal(run('dbJudge({ok:true},{ok:true})'), '两度说清');
  assert.equal(run('dbJudge({ok:true},{ok:false})'), '仍在拉锯');
  assert.equal(run('dbJudge({ok:false},{ok:false})'), '仍在拉锯');
  run('debate=dbInit(state.threads[0]);renderDebate();');
  run("while(debate.phase!=='verdict'){const a=$('#db-answer');a.value='被放弃的那条路值多少，就和现在这条路比——边际上定。';dbAction('db-submit');dbAction('db-ok');}");
  const deed = run('debateView()');
  assert.match(deed, /本案前后 · 你自己说过的话/);
  assert.match(deed, /不打分 · 不评百分比/, '红线牌在位');
  assert.match(deed, /展开第 1 次过堂的原话 · 找证据/, '存过原话的一侧折叠呈现');
  assert.match(deed, /当时只会背定义，没说清收益和比较。/, '首次原话逐字引');
  assert.match(deed, /被放弃的那条路值多少/, '本次原话逐字引');
  assert.match(deed, /该案当时没有这一问/, '首次没有该 kind：陈述缺席而非编造');
  assert.match(deed, /该次未留原话/, '旧记录缺 text：诚实降级');
  assert.match(deed, /新立一环/, '条件问：首次缺位本次立住');
  assert.match(deed, /说清了/);
  assert.doesNotMatch(deed, /进步|优秀|出色|棒|评级|等级|得分|\d+\s*分|%|％/, '余晖卡零评价零数字打分');
});

test('归档 body：rounds 带本次作答原文 text（≤180 本地截断），形状与既有字段兼容', async () => {
  const run = courtApp();
  run('debate=dbInit(state.threads[0]);renderDebate();');
  const long = '机'.repeat(250);
  run(`globalThis.LONG=${JSON.stringify(long)};`);
  run("while(debate.phase!=='verdict'){const a=$('#db-answer');a.value=LONG;dbAction('db-submit');dbAction('db-ok');}");
  run("dbAction('db-save',{textContent:'',disabled:false});");
  await run('new Promise(r=>r())');
  await new Promise(r => setImmediate(r));
  const call = run('calls[calls.length-1]');
  assert.equal(call[0], 'POST');
  assert.equal(call[1], '/api/threads/t1/debates');
  const rounds = call[2].rounds;
  assert.equal(rounds.length, 3);
  assert.ok(rounds.every(r => typeof r.text === 'string' && r.text.length > 0), '本次作答原文随 rounds 上行');
  assert.ok(rounds.every(r => r.text.length <= 180), '前端先把 180 字帽扣上，后端截断只是双保险');
  assert.equal(rounds[0].text, long.slice(0, 180));
  assert.deepEqual(Object.keys(rounds[0]).sort(), ['hint', 'hits', 'kind', 'ok', 'text', 'total']);
});

test('盖标与铜版画锚点：借提示行内红圆章替代旧文字 tag；页眉与判决书嵌 db-crest 剪影', () => {
  const run = courtApp();
  run('debate=dbInit(state.threads[0]);renderDebate();');
  const html = run('debateView()');
  assert.match(html, /<use href="#db-crest"\/>/, '页眉徽章脸嵌铜版画剪影');
  run("dbAction('db-hint');");
  run("$('#db-answer').value='放弃的收益就是机会成本。';dbAction('db-submit');dbAction('db-ok');");
  assert.equal(run('debate.log[0].hint'), true, '借提示仍记在既有 hint 字段');
  assert.equal(run('debate.log[0].text'), '放弃的收益就是机会成本。', 'log 留存本次原话');
  run(FINISH);
  const deed = run('debateView()');
  assert.match(deed, /class="db-hstamp"/, '借提示的行内文字 tag 换成红色圆章');
  assert.match(deed, /<em title="本问借过提示">借<\/em>/, '流程条节点也挂"借"小标');
  assert.doesNotMatch(deed, /· 借提示/, '旧文字 tag 退场');
  assert.match(deed, /class="db-dcrest"/, '判决书抬头嵌铜版画锚点');
  assert.match(deed, /答辩记录/, '印章区字样未动');
});

test('红线文案原样在位：本地声明与"没有机器判分"未因听证席改版丢失', () => {
  const run = courtApp();
  run('debate=dbInit(state.threads[0]);renderDebate();');
  const html = run('debateView()');
  assert.match(html, /题面与判定全在本地，未联网/);
  run(FINISH);
  assert.match(run('debateView()'), /本案没有机器判分：每一轮的「说清了 \/ 卡住了」都出自你口/);
});

test('海难法庭实景背景：court-bg.webp 铺满视口、暗化可读、旧矢量海面退场，专注模式同步', () => {
  const pub = n => fs.readFileSync(path.join(__dirname, '../public/' + n), 'utf8');
  const assetPath = path.join(__dirname, '../public/assets/court-bg.webp');
  assert.ok(fs.existsSync(assetPath), '缺少 assets/court-bg.webp');
  const buf = fs.readFileSync(assetPath);
  assert.equal(buf.slice(0, 4).toString('ascii'), 'RIFF');
  assert.equal(buf.slice(8, 12).toString('ascii'), 'WEBP');
  assert.ok(buf.length > 20 * 1024 && buf.length <= 110 * 1024, '背景图体积 ' + buf.length + ' 超出 110KB 上限');
  const debateCss = pub('debate.css');
  assert.ok(debateCss.includes('url("assets/court-bg.webp") center 58% / cover no-repeat'), '缺少 court-bg 背景引用');
  assert.match(debateCss, /#kraken\{[\s\S]*?linear-gradient\(180deg,rgba\(6,13,23,\.74\)[\s\S]*?url\("assets\/court-bg\.webp"\)/, '大厅/庭审需暗化渐层压住实景保证可读');
  assert.match(debateCss, /#kraken\.dmg\{[\s\S]*?url\("assets\/court-bg\.webp"\)/, '败诉瘀红状态也要保留实景背景与红雾');
  assert.ok(debateCss.includes('body:has(#kraken) #app>#kraken{max-width:none;margin-inline:0;width:100%}'), '法庭需铺满视口（解除 #app>* 1190 居中约束）');
  assert.ok(debateCss.includes('.lb-scene,.db-sea,.db-boat,.db-moon{display:none!important}'), '旧矢量海面/巨像/孤帆/弦月需退场避免与实景重影');
  const focusCss = pub('focus.css');
  assert.ok(focusCss.includes('url("assets/court-bg.webp") center / cover no-repeat'), '专注模式法庭插画需使用 court-bg');
  assert.ok(!/\.fx-court-art[^}]*voyage\.webp/.test(focusCss), '专注模式法庭插画不应再引用 voyage.webp');
  assert.ok(focusCss.includes('body:has(#kraken) .fx-entry-fixed { display: none; }'), '窄屏法庭隐藏悬浮专注条，避免压住卷宗/题面');
  const sw = pub('sw.js');
  assert.ok(sw.includes("'assets/court-bg.webp'"), 'sw.js 预缓存缺少 court-bg.webp');
  assert.match(sw, /const CACHE = 'zhiyu-static-v41';/);
  assert.match(pub('index.html'), /<meta name="zhiyu-build" content="zhiyu-static-v41">/);
});
