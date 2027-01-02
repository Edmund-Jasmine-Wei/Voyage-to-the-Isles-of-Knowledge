'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');

function fragmentsApp() {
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
  return run;
}

test('碎片卡片保留出处与标签，并转义原文、笔记和线索标题', () => {
  const run = fragmentsApp();
  run(`state=${JSON.stringify({
    name: '同学',
    courses: [{
      id: 'c1', name: '经济学',
      sources: [{ id: 's1', name: '笔记.md', pages: [{ label: '第 1 页', text: '原文' }] }],
    }],
    fragments: [{
      id: 'f1', courseId: 'c1', sourceId: 's1', page: 0,
      quote: '<script>alert(1)</script>', note: '<b>重点</b>',
      tags: ['成本', '<x>'], created: 1,
    }],
    threads: [{ id: 't1', title: '<img src=x onerror=1>', fragmentIds: ['f1'], updated: 2 }],
  })};`);
  const html = run('fragmentCard(state.fragments[0])');
  assert.match(html, /笔记\.md · 第 1 页/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;b&gt;重点&lt;\/b&gt;/);
  assert.match(html, /#成本/);
  assert.match(html, /#&lt;x&gt;/);
  assert.match(html, /data-do="open-thread" data-t="t1"/);
  assert.match(html, /&lt;img src=x onerror=1&gt;/);
});

test('线索卡片按保存顺序展示碎片，并统计跨课程数量', () => {
  const run = fragmentsApp();
  run(`state=${JSON.stringify({
    name: '同学',
    courses: [
      { id: 'c1', name: '经济学', sources: [{ id: 's1', name: 's1.md', pages: [{ label: '第 1 页' }] }] },
      { id: 'c2', name: '微观经济学', sources: [{ id: 's2', name: 's2.md', pages: [{ label: '第 1 页' }] }] },
    ],
    fragments: [
      { id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: '甲摘录', note: '', tags: [] },
      { id: 'f2', courseId: 'c2', sourceId: 's2', page: 0, quote: '乙摘录', note: '', tags: [] },
    ],
    threads: [{
      id: 't1', title: '成本与效用', note: '先有选择', updated: 2,
      fragmentIds: ['f2', 'f1'],
    }],
  })};`);
  const html = run('threadCard(state.threads[0])');
  assert.match(html, /来自 2 门课程/);
  assert.ok(html.indexOf('乙摘录') < html.indexOf('甲摘录'), '线索中的碎片保持保存顺序');
  assert.match(html, /data-do="fragment-source" data-f="f2"/);
  assert.match(html, /data-do="open-thread" data-t="t1"/);
});

test('资料列表显示每条资料已拾取的碎片数', () => {
  const run = fragmentsApp();
  run(`state=${JSON.stringify({
    name: '同学',
    courses: [{
      id: 'c1', name: '经济学', points: [],
      sources: [
        { id: 's1', name: '一.md', type: 'notes', pages: [{ text: 'a' }] },
        { id: 's2', name: '二.md', type: 'slides', pages: [{ text: 'b' }] },
        { id: 's3', name: '三.md', type: 'focus', pages: [{ text: 'c' }] },
      ],
    }],
    fragments: [
      { id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: 'a' },
      { id: 'f2', courseId: 'c1', sourceId: 's1', page: 0, quote: 'b' },
      { id: 'f3', courseId: 'c1', sourceId: 's2', page: 0, quote: 'c' },
    ],
    threads: [],
  })};`);
  const html = run('sourceList(state.courses[0])');
  assert.match(html, /已拾取 2 条碎片/);
  assert.match(html, /已拾取 1 条碎片/);
  assert.doesNotMatch(html, /已拾取 0 条碎片/);
  assert.equal((html.match(/已拾取/g) || []).length, 2, '没有碎片的资料不显示计数');
});

test('前端接线：碎片样式、精确偏移、深链与原文入口均已加载', () => {
  const root = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const core = fs.readFileSync(path.join(root, 'core.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="fragments\.css">/);
  assert.match(html, /<script src="fragments\.js" defer><\/script>/);
  assert.ok(html.indexOf('fragments.js') < html.indexOf('app.js'));
  assert.match(core, /if\(q&&Number\.isInteger\(start\)&&start>=0&&pg\.text\.slice\(start,start\+q\.length\)===q\)idx=start;/);
  assert.match(core, /if\(!article\.contains\(range\.startContainer\)\|\|!article\.contains\(range\.endContainer\)\)return null;/);
  assert.match(app, /route\[2\]==='fragments'/);
  assert.match(app, /d\.key==='fragments'\?'\/fragments'/);
  assert.match(app, /case 'capture-fragment':return captureFragment\(\);/);
});

test('线索详情呈现主张、角色胶囊与本地候选，旧数据形状照常渲染', () => {
  const run = fragmentsApp();
  run(`state=${JSON.stringify({
    name: '同学',
    courses: [{ id: 'c1', name: '经济学', sources: [{ id: 's1', name: '笔记.md', pages: [{ label: '第 1 页', text: '原文' }] }] }],
    fragments: [
      { id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: '机会成本是指被放弃的最佳替代方案的价值。', tags: [], created: 1 },
      { id: 'f2', courseId: 'c1', sourceId: 's1', page: 0, quote: '因此决策时要比较放弃选项的收益。', tags: [], created: 2 },
    ],
    threads: [{ id: 't1', title: '成本与决策', claim: '机会成本影响决策', open: ['历史成本何时也算？'],
      fragmentIds: ['f1', 'f2'],
      members: [{ id: 'f1', role: '定义', why: '' }, { id: 'f2', role: '', why: '' }], updated: 3 }],
  })};`);
  run('pop=(title,html)=>{globalThis.__pop=[title,html]};render=()=>{};');
  run('openThread("t1")');
  const [title, html] = run('__pop');
  assert.equal(title, '成本与决策');
  assert.match(html, /机会成本影响决策/, '主张大字');
  assert.match(html, /class="role-chip on"[^>]*data-r="定义"/, '已选角色高亮');
  assert.match(html, /aria-pressed="true"/, '角色胶囊有按下态');
  assert.match(html, /候选 结论？/, '句式猜测给出角色候选');
  assert.match(html, /候选 · 共享词「放弃」，采纳？/, '共享词候选理由');
  assert.match(html, /历史成本何时也算？/, '未解决槽列出问题');
  assert.match(html, /还缺一个例子/, '缺口带出现邀请');
  assert.match(html, /data-do="open-debate"/, '挑战主张入口已启用');
  assert.doesNotMatch(html, /%|完成度|得分/, '无打分与百分比');
  // 旧形状（只有 fragmentIds）不炸且可渲染
  run(`state.threads[0]={id:'t2',title:'旧线索',fragmentIds:['f1']};openThread('t2')`);
  const [, legacy] = run('__pop');
  assert.match(legacy, /还没写下主张/, '旧线索显示主张邀请而非空壳');
  // membersPayload 生成 PATCH 形状
  const payload = run('JSON.stringify(membersPayload(state.threads[0],"f1",{role:"例子"}))');
  assert.equal(payload, '[{"id":"f1","role":"例子","why":""}]');
});

test('棱镜：精确命中与共享词候选分区、零命中诚实、并入两步且仅对照不改数据', async () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/prism.js'), 'utf8'));
  run(`state=${JSON.stringify({
    name: '同学',
    courses: [{ id: 'c1', name: '经济学', sources: [{ id: 's1', name: '笔记.md', pages: [
      { label: '第 1 页', text: '机会成本是指被放弃的最佳方案。沉没成本不可回收。时间价值概念。' },
      { label: '第 2 页', text: '边际成本随产量变化。' }] }] }],
    fragments: [],
    threads: [{ id: 't1', title: '成本线', claim: '成本决定选择', fragmentIds: [], members: [], open: [] }],
  })};`);
  run('pop=(title,html)=>{globalThis.__pop=[title,html]};render=()=>{};notify=()=>{};renderThreadModal=()=>{};');
  const hits = run('prismSearch("成本").hits.map(x=>x.quote)');
  assert.equal(hits.length, 3);
  const cands = run('prismSearch("机会成本").cands');
  assert.ok(cands.length >= 2, '含共享词的邻近句进候选区');
  assert.ok(cands.every(c => !c.quote.includes('机会成本') && c.shared), '候选不含完整概念词但注明共享词');
  assert.equal(run('prismSearch("机会成本").hits.length'), 1);
  const none = run('JSON.stringify(prismSearch("量子"))');
  assert.match(none, /"hits":\[\]/);
  await run('openPrism("t1")');
  const [title, html] = run('__pop');
  assert.match(title, /资料棱镜/);
  assert.match(html, /<mark>成本<\/mark>/, '命中句高亮概念词');
  assert.match(html, /不调用 AI/, '本地声明');
  // 仅对照：不并入则无任何写调用
  run('globalThis.calls=[];request=async(method,url,body)=>{calls.push([method,url,body]);return method==="POST"?{id:"fN"}:{id:"t1",title:"成本线",claim:"成本决定选择",open:[],fragmentIds:["fN"],members:[{id:"fN",role:"反例",why:"x"}]}};');
  run('prismState.res=prismSearch("成本");prismState.picked={};');
  assert.equal(run('calls.length'), 0);
  await run('prismMerge("沉没成本不可回收。","反例")');
  const posted = run('calls[0]');
  assert.equal(posted[0], 'POST');
  assert.equal(posted[1], '/api/fragments');
  assert.equal(posted[2].quote, '沉没成本不可回收。');
  assert.equal(posted[2].sourceId, 's1');
  assert.equal(posted[2].page, 0);
  const patched = run('calls[1]');
  assert.equal(patched[0], 'PATCH');
  assert.equal(patched[1], '/api/threads/t1');
  const member = patched[2].fragmentIds.at(-1);
  assert.equal(member.id, 'fN');
  assert.equal(member.role, '反例');
  assert.match(member.why, /棱镜对照/);
});

test('法庭论辩：回合生成、空稿不受理、自评定胜负、判决 payload 形状', async () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/prism.js'), 'utf8'));
  run(fs.readFileSync(require.resolve('../public/debate.js'), 'utf8'));
  run(`state=${JSON.stringify({
    name: '同学',
    courses: [{ id: 'c1', name: '经济学', sources: [{ id: 's1', name: '笔记.md', pages: [{ label: '第 1 页', text: '原文' }] }] }],
    fragments: [
      { id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: '机会成本是指被放弃的最佳方案的收益。', tags: [], created: 1 },
      { id: 'f2', courseId: 'c1', sourceId: 's1', page: 0, quote: '因此理性人比较边际收益与边际成本。', tags: [], created: 2 },
    ],
    threads: [{ id: 't1', title: '成本线', claim: '机会成本影响决策', fragmentIds: ['f1', 'f2'],
      members: [{ id: 'f1', role: '定义', why: '' }, { id: 'f2', role: '结论', why: '' }], open: [], debates: [] }],
  })};`);
  run('window={matchMedia:()=>({matches:true})};location={hash:"#home"};render=()=>{};setInterval=()=>1;clearInterval=()=>{};'); run('globalThis.nodes={};document.querySelector=q=>{if(!nodes[q])nodes[q]={value:"",textContent:"",disabled:false,dataset:{},classList:{add(){},remove(){},toggle(){}},focus(){},addEventListener(){}};return nodes[q]};');
  run('globalThis.notes=[];notify=(m)=>{notes.push(m)};');
  run('globalThis.calls=[];request=async(method,url,body)=>{calls.push([method,url,body]);return {id:"t1",title:"成本线",claim:"机会成本影响决策",fragmentIds:[],members:[],open:[],debates:[{created:1,outcome:"险胜",rounds:[{ok:true},{ok:false}]}]}};');
  const rounds = run('JSON.stringify(dbRounds(state.threads[0]).map(r=>r.kind))');
  assert.equal(rounds, '["找证据","条件","反例"]');
  run('debate=dbInit(state.threads[0]);renderDebate();');
  assert.equal(run('debate.mHp'), 3);
  assert.equal(run('debate.pHp'), 3);
  // 空稿不受理
  run("$('#db-answer').value='   ';");
  run("dbAction('db-submit');");
  assert.equal(run('debate.phase'), 'ask', '空稿不得进入核对');
  assert.ok(run('notes.some(x=>x.includes("空稿不受理"))'));
  // 提示记档
  run("dbAction('db-hint');");
  assert.equal(run('debate.hints'), 1);
  assert.ok(run('debate.shownHint'));
  // 作答 → 核对
  run("$('#db-answer').value='因为决策要比较放弃的最佳方案的收益，边际上比收益和成本。';");
  run("dbAction('db-submit');");
  assert.equal(run('debate.phase'), 'review');
  assert.ok(run('debate.checked.some(x=>x.hit)'), '关键词命中');
  // 自评说清 → 怪掉血
  run("dbAction('db-ok');");
  assert.equal(run('debate.mHp'), 2);
  assert.equal(run('debate.log.length'), 1);
  assert.equal(run('debate.log[0].ok'), true);
  // 卡住 → 玩家掉血
  run("$('#db-answer').value='想不出来。';dbAction('db-submit');dbAction('db-stuck');");
  assert.equal(run('debate.pHp'), 2);
  // 打完全部回合 → 判决
  run("while(debate.phase!=='verdict'){const a=$('#db-answer');a.value='说清了这一轮，收益成本都讲到了';dbAction('db-submit');dbAction('db-ok');}");
  const html = run('debateView()');
  assert.match(html, /判决书/);
  assert.match(html, /db-deed/);
  assert.match(fs.readFileSync(require.resolve('../public/debate.css'), 'utf8'), /答辩记录 · 已归档/, '印章文案在样式里');
  assert.match(html, /存进线索/);
  assert.match(html, /ROUND 0[34] \//);
  // 存进线索：payload 形状
  run("dbAction('db-save');");
  await run('new Promise(r=>r())');await new Promise(r=>setImmediate(r));
  const call = run('calls[0]');
  assert.equal(call[0], 'POST');
  assert.equal(call[1], '/api/threads/t1/debates');
  assert.ok(['胜', '险胜', '休庭待考'].includes(call[2].outcome));
  assert.ok(Array.isArray(call[2].rounds) && call[2].rounds.length >= 3);
  assert.ok(call[2].rounds.every(r => typeof r.ok === 'boolean' && typeof r.hits === 'number'));
});

test('主动回忆：遮词规则、跳过、到期队列与复述形状（样稿 25/26 整合）', async () => {
  const run = fragmentsApp();
  assert.equal(run('maskSpot("会计监督只具有「强制性」。").text'), '强制性');
  assert.equal(run('maskSpot("会计监督只具有强制性。").text'), '强制性');
  assert.equal(run('maskSpot("资产负债是会计的核心概念框架。").reason'), '句末关键词命中');
  assert.equal(run('maskSpot("abc123")'), null);
  assert.ok(run('maskSpot("权责发生制与收付实现制的区别")'));
  run(`state.fragments=[
   {id:'f1',courseId:'c1',sourceId:'s1',page:0,quote:'会计监督只具有强制性。',tags:[],created:1,selfOk:0,selfNext:0},
   {id:'f2',courseId:'c1',sourceId:'s1',page:0,quote:'资产是指过去的交易形成的资源。',tags:[],created:2,selfOk:1,selfNext:Date.now()-1},
   {id:'f3',courseId:'c1',sourceId:'s1',page:0,quote:'负债是指企业承担的现时义务。',tags:[],created:3,selfOk:1,selfNext:Date.now()+86400000}];`);
  assert.deepEqual(run('JSON.stringify(selftestDue().map(f=>f.id))').replace(/"/g,''), '[f2]');
  run('pop=(title,html)=>{globalThis.__pop=[title,html]};render=()=>{};notify=(m)=>{globalThis.__n=m};');
  run('selftestStart()');
  assert.match(run('__pop[1]'), /____/, '遮位渲染');
  assert.match(run('__pop[1]'), /本机规则遮住/);
  assert.doesNotMatch(run('__pop[1]'), /强制性<span class="self-blank">|强制性<\/span>[^]*?self-blank/, '答案词不得漏在遮位旁');
  assert.ok(!run('__pop[1]').includes('强制性'), '未核对前不泄露被遮词');
  run('selftestReveal()');
  assert.match(run('__pop[1]'), /self-hit/, '核对态高亮被遮词');
  run('globalThis.calls=[];request=async(method,url,body)=>{calls.push([method,url,body]);return {id:"f2",courseId:"c1",sourceId:"s1",page:0,quote:"资产是指过去的交易形成的资源。",tags:[],created:2,selfOk:1,selfNext:Date.now()+3*86400000};};');
  await run('selftestRate(true)');
  const call = run('calls[0]');
  assert.equal(call[0], 'POST');
  assert.match(call[1], /\/api\/fragments\/f2\/selftest/);
  assert.equal(call[2].ok, true);
  // 复述：隐藏环 → 核对 → 收尾自评
  run(`state.threads=[{id:'t1',title:'线',claim:'主张',fragmentIds:['f2','f3'],members:[{id:'f2',role:'定义',why:''},{id:'f3',role:'结论',why:''}]}];`);
  run('reciteThread("t1")');
  assert.match(run('__pop[1]'), /第 1 \/ 2 环/);
  assert.ok(!run('__pop[1]').includes('是指过去的交易'), '复述首屏隐藏后续正文');
  run('reciteState.revealed=true;reciteRender()');
  assert.match(run('__pop[1]'), /fragment-quote/);
  run('reciteState.done=true;reciteRender()');
  assert.match(run('__pop[1]'), /说清了[\s\S]*卡住了/);
});

test('航线卡：载荷边界、闸门解锁、导入校验与三态', async () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/prism.js'), 'utf8'));
  run(fs.readFileSync(require.resolve('../public/route.js'), 'utf8'));
  run(`state=${JSON.stringify({
    name: '阿屿',
    courses: [{ id: 'c1', name: '经济学', sources: [{ id: 's1', name: '笔记.md', pages: [{ label: '第 1 页', text: '机会成本是指被放弃的最佳方案。沉没成本不可回收。' }] }] }],
    fragments: [{ id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: '机会成本是指被放弃的最佳方案。', tags: ['私密标签'], note: '我的私人笔记', created: 1, selfOk: 1, selfNext: 123 }],
    threads: [{ id: 't1', title: '成本线', claim: '成本口径决定结论', note: '线说明', open: ['未解决一'],
      fragmentIds: ['f1'], members: [{ id: 'f1', role: '定义', why: '给了可引用定义' }], debates: [] }],
  })};`);
  run('pop=(title,html)=>{globalThis.__pop=[title,html]};render=()=>{};notify=(m)=>{globalThis.__n=m};');
  // 载荷边界：不含笔记/标签/自测字段
  const payload = JSON.parse(run('JSON.stringify(routePayload(state.threads[0],"阿屿"))'));
  assert.equal(payload.claim, '成本口径决定结论');
  assert.equal(payload.stations.length, 1);
  const keys = Object.keys(payload.stations[0]).sort().join(',');
  assert.equal(keys, 'page,quote,role,source,why');
  assert.ok(!JSON.stringify(payload).includes('我的私人笔记'), '卡里不得出现碎片笔记');
  assert.ok(!JSON.stringify(payload).includes('私密标签'), '卡里不得出现标签');
  assert.ok(!JSON.stringify(payload).includes('selfOk'), '卡里不得出现学习记录');
  assert.match(run('routeText(routePayload(state.threads[0],"阿屿"))'), /导出物只含引文与页码/);
  // 闸门
  assert.equal(run('routeGateOk({a:false,b:true})'), false);
  assert.equal(run('routeGateOk({a:true,b:true})'), true);
  // 导入校验
  assert.match(run('JSON.stringify(routeValidate("not json"))'), /不是合法的 JSON/);
  assert.match(run('JSON.stringify(routeValidate(JSON.stringify({v:2,claim:"x",stations:[{quote:"y"}]})))'), /不是 v1/);
  assert.match(run('JSON.stringify(routeValidate(JSON.stringify({v:1,claim:"x",stations:[]})))'), /一个站都没有/);
  const bad = run('JSON.stringify(routeValidate(JSON.stringify({v:1,claim:"",stations:[{quote:"y"}]})))');
  assert.match(bad, /没有主张/);
  const good = run('JSON.stringify(routeValidate(JSON.stringify({v:1,claim:"导入线",why:"理由",stations:[{quote:"沉没成本不可回收。",source:"外部.md",page:3},{quote:"量子永生是什么",source:"外部.md",page:1}]})))');
  assert.equal(JSON.parse(good).payload.stations.length, 2);
  // 本地匹配：精确句与无匹配
  assert.equal(run('routeFindLocal("沉没成本不可回收。").exact'), true);
  assert.equal(run('routeFindLocal("量子永生是什么")'), null);
  const cand = run('routeFindLocal("机会成本是别的东西。")');
  assert.equal(cand && cand.exact, false);
  assert.ok(cand && cand.sentence.includes('机会成本'));
});

test('记忆潮汐：艾宾浩斯保持率、60% 沉没线、大号播报与捞起', () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/tide.js'), 'utf8'));
  // 与 dateKey 同为本地日期：原写法用 UTC ISO 减毫秒，跨午夜后与本地今天相差一天，潮汐断言会随机翻车
  const d = n => run(`dateKey(${-n})`);
  const today = run('dateKey()');
  run(`state=${JSON.stringify({ name: '同学', courses: [{ id: 'c1', name: '课', points: [
    { id: 'p1', title: '十四天没碰', track: { day: d(14), correct: 0, miss: 0, tries: 1, next: '2099-01-01' } },
    { id: 'p2', title: '练得熟', track: { day: d(12), correct: 5, miss: 0, tries: 6, next: '2099-01-01' } },
    { id: 'p3', title: '错两次又三天没碰', track: { day: d(3), correct: 1, miss: 2, tries: 3, next: '2099-01-01' } },
    { id: 'p4', title: '今天到期', track: { day: d(0), correct: 5, miss: 0, tries: 6, next: today } },
    { id: 'p5', title: '没练过' } ] }], fragments: [], threads: [] })};`);
  const e = q => run(`JSON.stringify(ebb(${JSON.stringify({ day: d(q.t), correct: q.c, miss: q.m })},'${today}'))`);
  const e1 = JSON.parse(e({ t: 14, c: 0, m: 0 }));
  assert.ok(Math.abs(e1.R - Math.exp(-14)) < 1e-9, 'S=1 时 R=e^-t');
  const e2 = JSON.parse(e({ t: 12, c: 5, m: 0 }));
  assert.ok(e2.S === 30 && Math.abs(e2.R - Math.exp(-12 / 30)) < 1e-9, '答对封顶 S=30');
  const e3 = JSON.parse(e({ t: 3, c: 1, m: 2 }));
  assert.ok(e3.S === 0.5, '答错两次 S=2/4=0.5');
  const sig = run(`JSON.stringify(tideSignals(state.courses,'${today}'))`);
  const data = JSON.parse(sig);
  assert.deepEqual(data.sunken.map(r => r.p ? r.p.id : r.id), ['p1', 'p3', 'p4'], '按保持率升序沉没，到期必沉');
  assert.deepEqual(data.afloat.map(r => r.p.id), ['p2'], '60% 以上浮着');
  assert.equal(data.tracked, 4, '无记录不参与');
  run('pop=(t,h)=>{globalThis.__pop=[t,h]};render=()=>{};notify=()=>{};');
  const html = run('tideView()');
  assert.match(html, /TIDE BROADCAST/, '大号播报面板');
  assert.match(html, /<b>3<\/b>/, '播报大数字=沉没数');
  assert.match(html, /60%/, '沉没线公示');
  assert.match(html, /不预测分数/, '诚实声明');
  assert.match(html, /e<sup>−t\/S<\/sup>/, '公式公示');
  assert.match(html, /td-safewave/, '安全线是浪');
  assert.match(html, /S=1 天/, '参考衰减浪脊');
  assert.match(html, /已排进今日 ✓|td-seal/, '到期且已排的盖印');
  assert.match(html, /data-do="tide-schedule"/, '播报内可捞');
  assert.ok(!/NaN/.test(html), '无 NaN 渲染');
});

test('潮汐浮出水面：今昨窗口口径、滞后线、到期互斥、截断与空态', () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/tide.js'), 'utf8'));
  const d = n => run(`dateKey(${-n})`);
  const today = run('dateKey()');
  run(`state=${JSON.stringify({ name: '同学', courses: [{ id: 'c1', name: '课', points: [
    { id: 's1', title: '今天捞回', track: { day: d(0), correct: 2, miss: 0, tries: 2, next: '2099-01-01' } },
    { id: 's2', title: '昨天捞回', track: { day: d(1), correct: 4, miss: 0, tries: 4, next: '2099-01-01' } },
    { id: 's3', title: '昨天但没到线', track: { day: d(1), correct: 2, miss: 0, tries: 2, next: '2099-01-01' } },
    { id: 's4', title: '三天前的强者', track: { day: d(3), correct: 5, miss: 0, tries: 5, next: '2099-01-01' } },
    { id: 's5', title: '到期未清', track: { day: d(1), correct: 5, miss: 0, tries: 5, next: today } },
    { id: 's6', title: '没答对过', track: { day: d(0), correct: 0, miss: 1, tries: 1, next: '2099-01-01' } },
  ] }], fragments: [], threads: [] })};`);
  const data = JSON.parse(run(`JSON.stringify(tideSignals(state.courses,'${today}'))`));
  assert.deepEqual(data.surfaced.map(r => r.p.id), ['s1', 's2'], 'R≥0.8+答对+今昨窗口才入榜，按保持率降序');
  assert.ok(Math.abs(data.surfaced[0].R - 1) < 1e-9, '今天练的 R=1');
  assert.ok(data.surfaced[1].R > 0.9 && data.surfaced[1].R < 1, '昨天 S=16 → R≈94%');
  assert.ok(!data.surfaced.some(r => r.p.id === 's3'), 'R≈0.78 未达 0.8 浮出线（与 0.6 沉没线间的滞后带）不入榜');
  assert.ok(!data.surfaced.some(r => r.p.id === 's4'), '3 天前的高记忆不入榜——庆祝窗口只有今昨两天');
  assert.ok(!data.surfaced.some(r => r.p.id === 's5'), '到期项不庆祝，留在沉没带待捞');
  assert.ok(!data.surfaced.some(r => r.p.id === 's6'), 'correct=0（只练没答对）不入榜');
  const sunkIds = new Set(data.sunken.map(r => r.p.id));
  assert.ok(sunkIds.has('s5') && data.surfaced.every(r => !sunkIds.has(r.p.id)), '浮出榜与沉没带互斥');
  run('pop=(t,h)=>{globalThis.__pop=[t,h]};render=()=>{};notify=()=>{};');
  const html = run('tideView()');
  assert.match(html, /SURFACED · 浮出水面时刻/, '浮出面板标题');
  assert.match(html, /已稳在安全线上 1 天/, '昨天捞回：已稳 1 天');
  assert.match(html, /今天刚练过，已稳在安全线上/, '今天捞回不写"0 天"');
  assert.match(html, /与沉没带同源/, '口径：同一衰减模型');
  assert.match(html, /估算，不是测量 · 不打分不预测/, '文案红线');
  assert.match(html, /data-do="jump-point"[^>]*data-p="s2"/, '点击条目回考点详情');
  assert.ok(!/NaN/.test(html), '无 NaN 渲染');
  // 上限截断：8 个符合 → 只画 6 条，余量显式说明
  run(`state.courses[0].points=Array.from({length:8},(_,i)=>({id:'q'+i,title:'捞'+i,track:{day:dateKey(0),correct:4,miss:0,tries:4,next:'2099-01-01'}}));`);
  const h8 = run('tideView()');
  assert.equal((h8.match(/data-do="jump-point"/g) || []).length, 6, '面板最多渲染 6 条');
  assert.match(h8, /…还有 2 个/, '截断显式说明，不静默');
  // 空态
  run(`state.courses[0].points=[{id:'z1',title:'沉底的',track:{day:'${d(14)}',correct:0,miss:0,tries:1,next:'2099-01-01'}}];`);
  assert.match(run('tideView()'), /还没有考点浮上来——先去把沉着的捞一把/, '空态文案');
});

/* —— AI 增强二期（ai-debate-boost）：默认关、静默回退、借模型计数 —— */
function boostApp(replySrc) {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/prism.js'), 'utf8'));
  run(fs.readFileSync(require.resolve('../public/debate.js'), 'utf8'));
  run(fs.readFileSync(require.resolve('../public/boost.js'), 'utf8'));
  run(`state=${JSON.stringify({
    name: '同学',
    courses: [{ id: 'c1', name: '经济学', sources: [{ id: 's1', name: '笔记.md', pages: [{ label: '第 1 页', text: '原文' }] }] }],
    fragments: [
      { id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: '机会成本是指被放弃的最佳方案的收益。', tags: [], created: 1 },
      { id: 'f2', courseId: 'c1', sourceId: 's1', page: 0, quote: '因此理性人比较边际收益与边际成本。', tags: [], created: 2 },
    ],
    threads: [{ id: 't1', title: '成本线', claim: '机会成本影响决策', fragmentIds: ['f1', 'f2'],
      members: [{ id: 'f1', role: '定义', why: '' }, { id: 'f2', role: '结论', why: '' }], open: [], debates: [] }],
  })};`);
  run('window={matchMedia:()=>({matches:true})};location={hash:"#debate/t1"};render=()=>{};');
  run('globalThis.__timers=[];setTimeout=(f)=>{__timers.push(f);return 1};clearInterval=()=>{};setInterval=()=>1;');
  run('globalThis.nodes={};document.querySelector=q=>{if(!nodes[q])nodes[q]={value:"",textContent:"",innerHTML:"",disabled:false,dataset:{},classList:{add(){},remove(){},toggle(){}},focus(){},addEventListener(){},querySelector:()=>null,insertAdjacentHTML(){}};return nodes[q]};');
  run('globalThis.notes=[];notify=(m)=>{notes.push(m)};');
  run(`globalThis.__reply=${replySrc};globalThis.calls=[];request=async(method,url,body)=>{calls.push([method,url,body]);
    if(url.endsWith('/boost'))return __reply;
    return {id:"t1",title:"成本线",claim:"机会成本影响决策",fragmentIds:[],members:[],open:[],debates:[]};};`);
  run('ai={ai:true};');
  return run;
}

test('增强开关默认关：不开就一个 boost 请求都不发', async () => {
  const run = boostApp(JSON.stringify({ question: '模型题面？', taunt: '台词', keywords: ['口径'] }));
  run('debate=dbInit(state.threads[0]);renderDebate();');
  assert.equal(run('debate.boostOn'), false, 'localStorage 无偏好必须默认关');
  await run('new Promise(r=>r())'); await new Promise(r=>setImmediate(r));
  assert.equal(run('calls.filter(c=>c[1].endsWith("/boost")).length'), 0, '默认关不得发增强请求');
});

test('增强回退：fallback/超时都静默换回本地题面，只提示一次且本局不再试', async () => {
  const run = boostApp('{fallback:true}');
  run('debate=dbInit(state.threads[0]);debate.boostOn=true;renderDebate();');
  await run('new Promise(r=>r())'); await new Promise(r=>setImmediate(r));
  const call = run('calls.find(c=>c[1].endsWith("/boost"))');
  assert.ok(call, '开启后应尝试一次增强');
  assert.equal(call[1], '/api/threads/t1/boost');
  assert.equal(call[2].round.kind !== undefined && typeof call[2].round.quote === 'string', true, '只发 round 材料');
  assert.ok(call[2].round.quote.length <= 800 && call[2].round.claim.length <= 200, '长度截断在客户端先做');
  assert.equal(run('debate.boostGaveUp'), true);
  assert.equal(run('notes.filter(x=>x.includes("暂不可用")).length'), 1, 'toast 只出现一次');
  run('renderDebate();renderDebate();');
  await run('new Promise(r=>r())'); await new Promise(r=>setImmediate(r));
  assert.equal(run('calls.filter(c=>c[1].endsWith("/boost")).length'), 1, '回退后本局不再重试');
  // 超时路径：请求永不返回，触发 3 秒计时器
  const run2 = boostApp('new Promise(function(){})');
  run2('debate=dbInit(state.threads[0]);debate.boostOn=true;renderDebate();');
  await run2('new Promise(r=>r())'); await new Promise(r=>setImmediate(r));
  assert.equal(run2('__timers.length') >= 1, true, '设置了超时闹钟');
  run2('__timers.forEach(f=>f());');
  await run2('new Promise(r=>r())'); await new Promise(r=>setImmediate(r));
  assert.equal(run2('debate.boostGaveUp'), true, '超时同样静默回退');
  assert.equal(run2('debate.boosts'), 0, '回退不计借模型');
});

test('借模型计数：成功一次记一次，判决书记载并随 debates 落库', async () => {
  const run = boostApp(JSON.stringify({ question: '口径没定，结论凭什么站得住？', taunt: '账本在漏水，小水手。', keywords: ['口径', '替代'] }));
  run('debate=dbInit(state.threads[0]);debate.boostOn=true;renderDebate();');
  await run('new Promise(r=>r())'); await new Promise(r=>setImmediate(r)); await new Promise(r=>setImmediate(r));
  assert.equal(run('debate.boosts'), 1, '模型回合成功计 1 次');
  assert.equal(run('debate.roundBoost[0].question').includes('口径'), true);
  assert.equal(run('debate.boostGaveUp'), false, '成功不算回退');
  // 提示 chips 带模型候选词
  run("dbAction('db-hint');");
  const html = run('debateView()');
  assert.match(html, /db-chip model/, '模型候选词 chips 与本地区分');
  assert.match(html, /<span class="db-clab">模型<\/span>/, '来源标注');
  // 打完回合 → 判决书含"借模型"
  run("while(debate.phase!=='verdict'){const a=$('#db-answer');a.value='口径先定，结论才立';dbAction('db-submit');dbAction('db-ok');}");
  const deed = run('debateView()');
  assert.match(deed, /借模型/, '判决书统计行含借模型');
  run("dbAction('db-save');");
  await run('new Promise(r=>r())'); await new Promise(r=>setImmediate(r));
  const saved = run('calls.find(c=>c[1].endsWith("/debates"))');
  assert.equal(saved[2].boosts, 1, 'boosts 随判决书落库');
});

test('摘要态重导入：考点正文去重前先取一次全量，防线不失效', () => {
  const src = fs.readFileSync(require.resolve('../public/imports.js'), 'utf8');
  assert.match(src, /oldPoints\.every\(p=>p\.body===undefined\)[\s\S]{0,200}apiGet\('\/api\/workspace'\)/,
    '检测摘要态后必须回退全量比对');
  assert.match(src, /new Set\(oldPoints\.map\(p=>p\.body\)\)/, '去重集合来自补齐后的正文');
});

test('导入前核对题目：核对开关/全选/返回调整在位，取消勾选不写考点且清理生成干扰项', () => {
  const src = fs.readFileSync(require.resolve('../public/imports.js'), 'utf8');
  assert.match(src, /id="checkBeforeSave">\$\{h\(t\('保存前核对题目'\)\)\}/, '导入表单有核对开关');
  assert.match(src, /<section id="importReview" class="import-review" hidden><\/section>/, '核对区初始隐藏');
  assert.match(src, /if\(check\.checked&&remaining\.length\)\{\s*showReview\(\{sources,extracted,remaining\}\);\s*return;/, '勾选后首次写入前先展示核对清单');
  assert.match(src, /remaining=reviewedCards\(remaining,selected\)/, '确认导入按勾选结果过滤考点');
  assert.match(src, /id="reviewAll" checked/, '核对区提供全选');
  assert.match(src, /back\.onclick=\(\)=>\{if\(!busy\)\{hideReview\(\);updateList\(\);check\.focus\(\)\}\}/, '返回调整收起核对区且不保存');
  assert.match(fs.readFileSync(require.resolve('../public/imports.css'), 'utf8'), /\.material-dialog \.import-review\s*\{/, '核对区样式随 imports.css 加载');
});

/* —— 登录门（account-system 组 2）：me 401 渲染登录页、默认模式直通、logout 回登录态 —— */
// 沙箱按 index.html 的真实结构只预置骨架节点；其余 #id 选择器要等对应 HTML 被渲染后才命中，
// 未渲染返回 null——这样 accountMode=false 时 core/workspace 走的分支与浏览器一致。
function authApp(routes, opts = {}) {
  const failAuth = !!(opts && opts.failAuth);
  const calls = [];
  const nodes = new Map();
  const store = new Map();
  let reloads = 0;
  let run = null;
  const mk = () => ({
    tagName: 'DIV', innerHTML: '', textContent: '', value: '', hidden: false, disabled: false,
    open: false, className: '', id: '', src: '', href: '', rel: '', async: false,
    onload: null, onerror: null, dataset: {}, style: {}, attrs: {}, children: [],
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute(k, v) { this.attrs[k] = v },
    getAttribute(k) { return this.attrs[k] ?? null },
    addEventListener() {}, append() {},
    appendChild(el) {
      this.children.push(el);
      if (el && el.src === 'auth.js' && this === body) {
        if (failAuth) el.onerror && el.onerror();
        else { run(fs.readFileSync(path.join(__dirname, '../public/auth.js'), 'utf8')); el.onload && el.onload(); }
      }
      return el;
    },
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
    focus() {}, close() {}, showModal() {}, insertAdjacentHTML() {}, scrollIntoView() {},
    // remove() 真的从父层摘掉：备用码弹层收起后要能查不到
    remove() { for (const kids of [body.children, this.children || []]) { const i = kids.indexOf(this); if (i >= 0) kids.splice(i, 1) } },
  });
  const body = mk(), head = mk();
  body.tagName = 'BODY'; head.tagName = 'HEAD';
  const struct = new Set(['#app', '#modal', '#header', '#foot', '#toast']);
  const hasId = id => body.children.some(c => c.id === id) ||
    [...nodes.values()].some(n => String(n.innerHTML).includes('id="' + id + '"')) ||
    body.children.some(c => String(c.innerHTML).includes('id="' + id + '"'));
  const document = {
    documentElement: { dataset: {} },
    head, body,
    createElement: tag => { const n = mk(); n.tagName = String(tag || '').toUpperCase(); return n },
    addEventListener() {},
    querySelector(q) {
      if (struct.has(q)) { if (!nodes.has(q)) nodes.set(q, mk()); return nodes.get(q); }
      if (/^#[\w-]+$/.test(q) && !hasId(q.slice(1))) return null;
      if (!nodes.has(q)) nodes.set(q, mk());
      return nodes.get(q);
    },
    querySelectorAll: () => [],
  };
  const context = {
    console, crypto, document,
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    location: { protocol: 'http:', hash: '#home', reload: () => { reloads++ } },
    history: { replaceState() {} },
    setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {},
    fetch: async (url, o) => {
      const method = (o && o.method) || 'GET';
      let parsed = null;
      try { parsed = o && o.body ? JSON.parse(o.body) : null; } catch {}
      calls.push([method, url, parsed]);
      const r = routes[method + ' ' + url] || routes['*'] || { ok: false, status: 404, json: { error: '未找到接口。' } };
      if (r.networkFail) throw new TypeError('fetch failed');
      return {
        ok: r.ok !== false, status: r.status === undefined ? 200 : r.status,
        json: async () => { if (r.badJson) throw new Error('no body'); return r.json; },
      };
    },
  };
  vm.createContext(context);
  run = js => vm.runInContext(js, context);
  for (const name of ['samples', 'icons', 'core', 'workspace']) {
    run(fs.readFileSync(path.join(__dirname, '../public/' + name + '.js'), 'utf8'));
  }
  return {
    run, calls, nodes, head, body, routes,
    reloads: () => reloads,
    stored: k => (store.has(k) ? store.get(k) : null),
  };
}

test('登录门：me 返回 401+login 时渲染登录页并中止 boot，成功后回主界面', async () => {
  const app = authApp({ 'GET /api/auth/me': { ok: false, status: 401, json: { error: '请先登录。', login: true } } });
  const err = await app.run('initDB().then(()=>null,e=>e)');
  assert.ok(err, 'boot 必须中止');
  assert.match(err.message, /请先登录/);
  assert.equal(err.login, true);
  assert.ok(!app.calls.some(c => String(c[1]).includes('/api/workspace')), '被拦下后不得继续取工作区');
  assert.equal(app.run('volatile'), false, '登录门不是断网，不进临时模式');
  assert.ok(!app.run('bootError'), '登录门不写入 bootError，不留服务异常横幅语义');
  // auth.js 由 core 动态注入后渲染出登录页
  const gate = app.body.children.find(c => c.id === 'auth-gate');
  assert.ok(gate, '全屏登录层已挂载到 body');
  assert.match(gate.innerHTML, /id="ag-tab-login"[^>]*>登录</);
  assert.match(gate.innerHTML, /id="ag-tab-register"[^>]*>注册</);
  assert.match(gate.innerHTML, /id="ag-name"/);
  assert.match(gate.innerHTML, /id="ag-pass"/);
  assert.ok(app.head.children.some(c => c.href === 'auth.css'), 'auth.css 动态注入');
  assert.equal(app.run('accountMode'), true);
  // 注册弱口令本地拦截：不发请求，中文提示在错误行
  app.run("authSetTab('register');$('#ag-name').value='甲同学';$('#ag-pass').value='123';");
  await app.run('authSubmit()');
  assert.ok(!app.calls.some(c => c[1] === '/api/auth/register'), '注册口令太短应被本地校验拦下');
  assert.match(app.run("$('#ag-error').textContent"), /至少 8 位/);
  assert.equal(app.run("$('#ag-submit').textContent"), '注册', 'tab 切换同步按钮文案');
  // 错误口令：中文错误行显示、按钮恢复、不刷新
  app.run("authSetTab('login');$('#ag-name').value='甲同学';$('#ag-pass').value='wrong-pass';");
  app.routes['POST /api/auth/login'] = { ok: false, status: 401, json: { error: '用户名或密码不正确。' } };
  await app.run('authSubmit()');
  assert.equal(app.run("$('#ag-error').textContent"), '用户名或密码不正确。');
  assert.equal(app.run("$('#ag-error').hidden"), false);
  assert.equal(app.run("$('#ag-submit').disabled"), false, '失败后按钮恢复可点');
  assert.equal(app.reloads(), 0);
  // 成功：POST {name,password} → 写账户标记并刷新回主界面
  app.routes['POST /api/auth/login'] = { json: { name: '甲同学' } };
  app.run("$('#ag-name').value='甲同学';$('#ag-pass').value='secret-123';");
  await app.run('authSubmit()');
  const login = app.calls.filter(c => c[1] === '/api/auth/login').at(-1);
  assert.equal(login[0], 'POST');
  assert.deepEqual(login[2], { name: '甲同学', password: 'secret-123' });
  assert.equal(app.stored('zhiyu.account'), '1');
  assert.equal(app.reloads(), 1, '登录成功后刷新回主界面');
});

test('登录门兜底：auth.js 加载失败时给出可见原因，不留白屏', async () => {
  const app = authApp({ 'GET /api/auth/me': { ok: false, status: 401, json: { error: '请先登录。', login: true } } }, { failAuth: true });
  const err = await app.run('initDB().then(()=>null,e=>e)');
  assert.match(err.message, /请先登录/);
  const gate = app.body.children.find(c => c.id === 'auth-gate');
  assert.ok(gate, '仍要有全屏提示层');
  assert.match(gate.innerHTML, /登录界面加载失败/);
});

test('默认模式直通：me 恒 200 无 account 字段时一切照常，且不加载任何 auth 资源', async () => {
  const ws = { json: { name: '同学', courses: [{ id: 'own', name: '我的课', sources: [], points: [], history: [] }], initialized: true } };
  const app = authApp({ 'GET /api/auth/me': { json: { name: '同学' } }, 'GET /api/workspace?summary=1': ws });
  await app.run('initDB()');
  assert.equal(app.run('accountMode'), false);
  assert.equal(app.run('volatile'), false);
  assert.equal(app.run('state.courses.length'), 1);
  assert.ok(!app.body.children.some(c => c.id === 'auth-gate'), '默认模式不得出现登录层');
  assert.ok(!app.head.children.some(c => c.href === 'auth.css'), '默认模式不得注入 auth.css');
  assert.ok(!app.body.children.some(c => c.src === 'auth.js'), '默认模式不得加载 auth.js');
  app.run('header()');
  assert.ok(!app.nodes.get('#header').innerHTML.includes('退出登录'), '默认模式顶栏没有退出登录');
  assert.ok(!app.nodes.get('#header').innerHTML.includes('我的账户'), '默认模式身份文案保持“本机工作区”');
  // 旧服务（无 /api/auth/me，返回 404）同样直通：与升级前的 jar 兼容
  const old = authApp({ 'GET /api/auth/me': { ok: false, status: 404, json: { error: '接口不存在。' } }, 'GET /api/workspace?summary=1': ws });
  await old.run('initDB()');
  assert.equal(old.run('accountMode'), false);
  assert.equal(old.run('state.courses.length'), 1);
  assert.ok(!old.body.children.some(c => c.id === 'auth-gate'));
  // 断网（fetch 直接抛）依旧进入原有的临时模式流程
  const off = authApp({ '*': { networkFail: true } });
  await off.run('initDB()');
  assert.equal(off.run('volatile'), true);
  assert.ok(!off.body.children.some(c => c.id === 'auth-gate'), '离线不弹登录页');
});

test('账户模式已登录：顶栏与移动菜单出现退出登录，登出发 POST 并回到登录态', async () => {
  const app = authApp({
    'GET /api/auth/me': { json: { name: '甲同学', account: true } },
    'GET /api/workspace?summary=1': { json: { name: '甲同学', courses: [], initialized: true } },
    'POST /api/auth/logout': { json: { ok: true } },
  });
  await app.run('initDB()');
  assert.equal(app.run('accountMode'), true);
  assert.equal(app.stored('zhiyu.account'), '1', '账户模式落盘标记，供不带 account 字段的后端兜底识别');
  app.run('header()');
  const rail = app.nodes.get('#header').innerHTML;
  assert.match(rail, /id="logout-btn"/);
  assert.match(rail, /退出登录/);
  assert.match(rail, /我的账户/);
  assert.equal(typeof app.nodes.get('#logout-btn').onclick, 'function', '按钮已直接绑定（不走 app.js 的 data-do 分发）');
  app.run('mobileMenu()');
  assert.match(app.nodes.get('#modal').innerHTML, /id="m-logout"[^>]*>[\s\S]{0,600}?退出登录/);
  assert.equal(typeof app.nodes.get('#m-logout').onclick, 'function');
  assert.match(app.nodes.get('#modal').innerHTML, /href="https:\/\/zhiyuxingzhou\.online\/dl\/zhiyu-latest\.apk"[^>]*target="_blank"/, '更多功能钉死安卓 App 自有域名直链');
  await app.run('authLogout()');
  const out = app.calls.find(c => c[1] === '/api/auth/logout');
  assert.equal(out[0], 'POST');
  assert.equal(app.run('accountMode'), false);
  assert.equal(app.stored('zhiyu.account'), null, '登出清掉账户标记');
  assert.equal(app.reloads(), 1, '刷新后 me 将 401，登录门重新接管');
});

/* —— 找回中心（password-recovery 组 3.4）：备用码表单恒在、邮件按钮按 me.mail 显隐、
      forgot/reset 提交形状、注册与重设的备用码弹层（含下载）、#reset?t= 落地跳回登录。 —— */
const FIVE = ['QK4F-9ZTB', '2HG7-JKMN', 'AB3D-EFGH', 'JKMN-2PQR', 'STUV-WXZ3'];

function recoverApp(routes, mail = true) {
  return authApp(Object.assign({
    'GET /api/auth/me': { ok: false, status: 401, json: { error: '请先登录。', login: true, mail } },
  }, routes));
}

/** 进登录页 → 点“忘记密码？”→ 回到找回中心。 */
async function openRecover(routes, mail = true) {
  const app = recoverApp(routes, mail);
  await app.run('initDB().then(()=>null,e=>e)');
  const gate = app.body.children.find(c => c.id === 'auth-gate');
  assert.match(gate.innerHTML, /id="ag-forget"/, '登录页要有一眼看得见的找回入口');
  app.run('$("#ag-forget").onclick()');
  return app;
}

/** 登录层挂载点：auth.js 重写的是它自己的 root 元素，不是选择器查出来的替身节点。 */
function gateHtml(app) {
  const kids = app.body.children.filter(c => c.id === 'auth-gate');
  const el = kids[kids.length - 1];
  return el ? String(el.innerHTML) : '';
}

function layerNode(app) {
  return app.body.children.find(c => c.id === 'auth-codes');
}

test('找回中心：备用码表单恒在，邮件入口只随 me.mail 出现', async () => {
  const app = await openRecover({}, false);
  const html = gateHtml(app);
  assert.match(html, /id="rc-name"/);
  assert.match(html, /id="rc-code"/);
  assert.match(html, /id="rc-pass"/);
  assert.match(html, /用备用码重设/);
  assert.match(html, /XXXX-XXXX/, '备用码输入框给出格式示例');
  assert.doesNotMatch(html, /rc-mail/, 'mail:false 时不得渲染邮件按钮与邮箱输入');
  // 邮件通道开通后同样一份表单多出一格
  const on = await openRecover({});
  const withMail = gateHtml(on);
  assert.match(withMail, /id="rc-mail-name"/, '邮件找回只填用户名，收件地址由服务端取绑定邮箱');
  assert.doesNotMatch(withMail, /id="rc-mail"[^-]/, '不得再出现手填收件邮箱（防劫持）');
  assert.match(withMail, /id="rc-mail-btn"[^>]*>发送重置邮件到绑定邮箱</);
  assert.match(withMail, /id="rc-code"/, '开邮件通道不影响备用码这条路');
  // 返回登录：卡片换回来，不再留着找回表单
  on.run('$("#rc-back").onclick()');
  assert.match(gateHtml(on), /id="ag-tab-login"/, '返回登录回到原卡');
  assert.doesNotMatch(gateHtml(on), /id="rc-code"/);
});

test('发送重置邮件：POST /api/auth/forgot 只发 {name}，收件地址由服务端取绑定邮箱（防劫持）', async () => {
  const app = await openRecover({
    'POST /api/auth/forgot': { json: { ok: true, message: '若该用户名存在，重置邮件已发出，30 分钟内有效。请检查收件箱与垃圾箱。' } },
  });
  // 本地先拦：没填用户名不发请求（免得把 5 次/小时的配额空烧掉）
  app.run("$('#rc-mail-name').value='';");
  await app.run('authForgot()');
  assert.ok(!app.calls.some(c => c[1] === '/api/auth/forgot'), '空用户名应被本地校验拦下');
  app.run("$('#rc-mail-name').value='航海士';");
  await app.run('authForgot()');
  const call = app.calls.filter(c => c[1] === '/api/auth/forgot').at(-1);
  assert.equal(call[0], 'POST');
  assert.deepEqual(call[2], { name: '航海士' }, '绝不接受前端指定收件邮箱');
  assert.equal(app.run("$('#rc-done').hidden"), false, '成功文案要挂出来');
  assert.match(app.run("$('#rc-done').textContent"), /垃圾箱/);
  assert.match(app.run("$('#rc-done').textContent"), /30 分钟/);
  // 服务端说 503（SMTP 半路关了）：中文错误行，不给假成功
  const off = await openRecover({ 'POST /api/auth/forgot': { ok: false, status: 503, json: { error: '邮件找回尚未开通，请改用备用码找回。' } } });
  off.run("$('#rc-mail-name').value='航海士';");
  await off.run('authForgot()');
  assert.match(off.run("$('#rc-error').textContent"), /备用码/);
  assert.equal(off.run("$('#rc-done').hidden"), true, '失败时不留成功横幅');
});

test('备用码重设：提交形状 {name,code,password}，成功后当场展示新一套并可下载', async () => {
  const app = await openRecover({ 'POST /api/auth/recover': { json: { codes: FIVE } } });
  app.run("$('#rc-name').value='航海士';$('#rc-code').value='QK4F9ZTB';$('#rc-pass').value='chaojia-mima-2026';");
  assert.equal(typeof app.nodes.get('#recover-form').onsubmit, 'function', '找回表单自己接管提交');
  await app.run('authRecoverSubmit()');
  const call = app.calls.find(c => c[1] === '/api/auth/recover');
  assert.equal(call[0], 'POST');
  assert.deepEqual(call[2], { name: '航海士', code: 'QK4F9ZTB', password: 'chaojia-mima-2026' });
  const layer = layerNode(app);
  assert.ok(layer, '备用码弹层已挂载');
  for (const code of FIVE) assert.ok(layer.innerHTML.includes(code), '五个码都要看得见');
  assert.match(layer.innerHTML, /只显示这一次/);
  assert.match(layer.innerHTML, /id="ac-download"/);
  assert.match(layer.innerHTML, /id="ac-close"/);
  // 下载：txt 正文含全部码与保管提醒，且不含口令
  app.run('globalThis.dl=[];authDownloadText=(n,t)=>{dl.push([n,t])};');
  app.run('$("#ac-download").onclick()');
  const [filename, text] = app.run('dl[0]');
  assert.match(filename, /\.txt$/);
  for (const code of FIVE) assert.ok(text.includes(code), '下载文本带上每一个备用码');
  assert.ok(!text.includes('chaojia-mima-2026'), '下载文本不含口令');
  assert.match(text, /只能用一次/);
  // 我已保存 → 回登录卡并提示用新密码登录（旧会话已被服务端吊销）
  app.run('$("#ac-close").onclick()');
  assert.ok(!layerNode(app), '弹层收起');
  assert.match(gateHtml(app), /请用新密码登录/);
  assert.equal(app.reloads(), 0, '找回不自动刷新，交回登录页');
});

test('备用码重设失败：错码文案落错误行，按钮恢复可点', async () => {
  const app = await openRecover({
    'POST /api/auth/recover': { ok: false, status: 401, json: { error: '用户名或备用码不正确。' } },
  });
  app.run("$('#rc-name').value='航海士';$('#rc-code').value='WRONG-CODE';$('#rc-pass').value='chaojia-mima-2026';");
  await app.run('authRecoverSubmit()');
  assert.equal(app.run("$('#rc-error').textContent"), '用户名或备用码不正确。');
  assert.equal(app.run("$('#rc-submit').disabled"), false, '失败后按钮恢复');
  assert.ok(!layerNode(app), '失败不弹备用码层');
  assert.equal(app.reloads(), 0);
});

test('注册成功当场弹备用码层（含下载），确认之后才刷新进主界面', async () => {
  const app = recoverApp({ 'POST /api/auth/register': { json: { name: '新同学', codes: FIVE } } });
  await app.run('initDB().then(()=>null,e=>e)');
  app.run("authSetTab('register');$('#ag-name').value='新同学';$('#ag-pass').value='chaojia-mima-2026';$('#ag-pass2').value='chaojia-mima-2026';");
  await app.run('authSubmit()');
  const call = app.calls.find(c => c[1] === '/api/auth/register');
  assert.deepEqual(call[2], { name: '新同学', password: 'chaojia-mima-2026' });
  assert.equal(app.stored('zhiyu.account'), '1');
  assert.equal(app.reloads(), 0, '备用码没看完不得刷新（刷新后服务端不再返回明文）');
  const layer = layerNode(app);
  assert.ok(layer, '注册响应带 codes 即弹层');
  for (const code of FIVE) assert.ok(layer.innerHTML.includes(code));
  app.run('globalThis.dl=[];authDownloadText=(n,t)=>{dl.push([n,t])};');
  app.run('$("#ac-download").onclick()');
  assert.equal(app.run('dl.length'), 1, '下载入口可点');
  app.run('$("#ac-close").onclick()');
  assert.equal(app.reloads(), 1, '确认后刷新，登录态接管主界面');
});

test('注册时两次密码不一致：本地拦下，不发注册请求', async () => {
  const app = recoverApp({ 'POST /api/auth/register': { json: { name: '新同学', codes: FIVE } } });
  await app.run('initDB().then(()=>null,e=>e)');
  app.run("authSetTab('register');$('#ag-name').value='新同学';$('#ag-pass').value='chaojia-mima-2026';$('#ag-pass2').value='bu-yiyang-2026';");
  await app.run('authSubmit()');
  assert.ok(!app.calls.some(c => c[1] === '/api/auth/register'), '确认密码不一致不得提交');
  assert.match(app.run("$('#ag-error').textContent"), /不一致/);
  assert.equal(app.run("$('#ag-pass2').value"), 'bu-yiyang-2026');
});

test('#reset?t= 落地页：两栏新密码 → POST /api/auth/reset → 跳回登录并提示', async () => {
  const token = 'abcdefghIJKLmnopqrstuvwxyz012345-_XY';
  const app = recoverApp({ 'POST /api/auth/reset': { json: { ok: true, message: '密码已重置，请用新密码登录。' } } });
  app.run('globalThis.hs="";history.replaceState=(a,b,c)=>{hs=c};');
  app.run('location.hash="#reset?t=' + token + '"');
  await app.run('initDB().then(()=>null,e=>e)');
  assert.equal(app.run('authResetToken()'), token, 'hash 路由参数能解析出令牌');
  const gate = app.body.children.find(c => c.id === 'auth-gate');
  assert.match(gate.innerHTML, /id="rs-pass"[\s\S]*id="rs-pass2"/, '两栏新密码');
  assert.match(gate.innerHTML, /30 分钟内有效/);
  assert.doesNotMatch(gate.innerHTML, /id="ag-tab-login"/, '落地即进重设页，不先绕登录');
  // 两次不一致：本地拦下，一个请求都不发
  assert.equal(typeof app.nodes.get('#reset-form').onsubmit, 'function', '落地页表单已绑定提交');
  app.run("$('#rs-pass').value='xin-mima-2026';$('#rs-pass2').value='bu-yiyang-2026';");
  await app.run('authResetSubmit(authResetToken())');
  assert.ok(!app.calls.some(c => c[1] === '/api/auth/reset'), '两次不一致不得提交');
  assert.match(app.run("$('#rs-error').textContent"), /不一致/);
  app.run("$('#rs-pass2').value='xin-mima-2026';");
  await app.run('authResetSubmit(authResetToken())');
  const call = app.calls.find(c => c[1] === '/api/auth/reset');
  assert.equal(call[0], 'POST');
  assert.deepEqual(call[2], { token, password: 'xin-mima-2026' });
  assert.equal(app.run('hs'), '#home', '地址栏里的令牌用完就抹掉');
  assert.match(gateHtml(app), /id="ag-notice"/);
  assert.match(gateHtml(app), /密码已重设，请用新密码登录/);
  // 坏 hash（非 base64url 形状）不当作落地页
  const bad = recoverApp({});
  bad.run('location.hash="#reset?t=' + encodeURIComponent('?<>#') + '"');
  await bad.run('initDB().then(()=>null,e=>e)');
  assert.equal(bad.run('authResetToken()'), '', '非 base64url 的脏值不当作重置令牌');
  assert.match(gateHtml(bad), /id="ag-tab-login"/, '脏 hash 落回登录卡');
});

test('令牌过期/失效由服务端说：重设失败留在落地页并给出中文原因', async () => {
  const app = recoverApp({ 'POST /api/auth/reset': { ok: false, status: 400, json: { error: '重置链接无效或已过期，请重新申请。' } } });
  app.run('location.hash="#reset?t=abcdefghIJKLmnopqrstuvwxyz012345-_XY"');
  await app.run('initDB().then(()=>null,e=>e)');
  app.run("$('#rs-pass').value='xin-mima-2026';$('#rs-pass2').value='xin-mima-2026';");
  await app.run('authResetSubmit(authResetToken())');
  assert.equal(app.run("$('#rs-error').textContent"), '重置链接无效或已过期，请重新申请。');
  assert.equal(app.run("$('#rs-submit').disabled"), false);
  assert.match(gateHtml(app), /id="rs-pass"/, '失败后仍在重设页');
});

test('已登录时点开邮件链接：先退出登录，把画面交给重设页（不停在主界面）', async () => {
  const token = 'abcdefghIJKLmnopqrstuvwxyz012345-_XY';
  const app = authApp({
    'GET /api/auth/me': { json: { name: '甲同学', account: true, mail: true } },
    'POST /api/auth/logout': { json: { ok: true } },
    'GET /api/workspace?summary=1': { json: { courses: [], initialized: true } },
  });
  app.run('location.hash="#reset?t=' + token + '"');
  const err = await app.run('initDB().then(()=>null,e=>e)');
  assert.ok(err && err.login, 'boot 必须中止，交给登录门收口');
  assert.equal(app.calls.filter(c => c[1] === '/api/auth/logout').length, 1,
    '重设本来就会吊销全部会话，所以先登出再走重设页');
  assert.equal(app.reloads(), 1, '登出后刷新，回来 me 是 401 → 登录门渲染重设页');
  assert.ok(!app.calls.some(c => String(c[1]).includes('/api/workspace')), '不再取工作区数据');
  assert.equal(app.stored('zhiyu.account'), null, '账户标记随之清掉');
});

test('普通启动不受影响：已登录且哈希不是 #reset? 时照常进主界面', async () => {
  const app = authApp({
    'GET /api/auth/me': { json: { name: '甲同学', account: true, mail: true } },
    'GET /api/workspace?summary=1': { json: { courses: [], initialized: true } },
  });
  assert.equal(await app.run('initDB().then(()=>1,e=>e)'), 1);
  assert.ok(!app.calls.some(c => c[1] === '/api/auth/logout'), '没有重置链接就不许多登出一次');
  assert.equal(app.reloads(), 0);
  assert.ok(app.calls.some(c => String(c[1]).includes('/api/workspace')), '工作区照常加载');
});

test('账户模式侧栏有“备用码”入口：面板里可重新生成并当场展示新一套', async () => {
  const app = authApp({
    'GET /api/auth/me': { json: { name: '甲同学', account: true, mail: true } },
    'GET /api/workspace?summary=1': { json: { name: '甲同学', courses: [], initialized: true } },
    'POST /api/auth/codes': { json: { codes: FIVE } },
  });
  await app.run('initDB()');
  app.run('header()');
  const rail = app.nodes.get('#header').innerHTML;
  assert.match(rail, /id="codes-btn"/);
  assert.match(rail, /id="logout-btn"/);
  assert.equal(typeof app.nodes.get('#codes-btn').onclick, 'function');
  app.run('$("#codes-btn").onclick()');
  assert.match(app.nodes.get('#modal').innerHTML, /重新生成备用码/);
  assert.match(app.nodes.get('#modal').innerHTML, /只显示一次/);
  assert.equal(typeof app.nodes.get('[data-do="codes-regen"]').onclick, 'function', '重生成本地直接绑定');
  await app.run('authRegenCodes()');
  const call = app.calls.find(c => c[1] === '/api/auth/codes');
  assert.equal(call[0], 'POST');
  const layer = layerNode(app);
  assert.ok(layer, '重生成后立刻弹层展示');
  for (const code of FIVE) assert.ok(layer.innerHTML.includes(code));
  assert.equal(app.reloads(), 0, '登录态里重生成不刷新页面');
  // 默认模式：侧栏既没有退出登录也没有备用码入口，auth.js 根本不存在
  const plain = authApp({
    'GET /api/auth/me': { json: { name: '同学' } },
    'GET /api/workspace?summary=1': { json: { name: '同学', courses: [], initialized: true } },
  });
  await plain.run('initDB()');
  plain.run('header()');
  assert.ok(!plain.nodes.get('#header').innerHTML.includes('codes-btn'), '默认模式不得出现备用码入口');
  assert.ok(!plain.body.children.some(c => c.src === 'auth.js'));
});

test('接线：找回样式与 core 的 mail 标志都到位，口令不落 DOM 之外的地方', () => {
  const root = path.join(__dirname, '..', 'public');
  const css = fs.readFileSync(path.join(root, 'auth.css'), 'utf8');
  const core = fs.readFileSync(path.join(root, 'core.js'), 'utf8');
  const auth = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');
  const workspace = fs.readFileSync(path.join(root, 'workspace.js'), 'utf8');
  for (const cls of ['.ag-link', '.ag-banner', '.ag-mail', '.ag-ghost', '.ag-codes', '.ag-layer', '.ag-done']) {
    assert.ok(css.includes(cls + '{') || css.includes(cls + ' '), '找回中心需要样式 ' + cls);
  }
  assert.match(core, /let accountMode=false,accountAdmin=false,authMail=false,authScriptJob=null,authEmail='';/);
  assert.match(core, /if\(login\)\{err\.login=true;err\.mail=mail\}throw err;/);
  assert.match(core, /authMail=e\.mail===true/);
  assert.match(core, /if\(typeof me\.mail==='boolean'\)authMail=me\.mail;/);
  // auth.js 不得重复声明 core.js 的全局（同一全局词法环境，重复 let 会让两份脚本一起报错）
  assert.ok(!/^\s*let\s+(accountMode|authMail|state|main|modal)\b/m.test(auth), 'auth.js 只声明自己的名字');
  assert.match(workspace, /id="codes-btn"/);
  assert.match(workspace, /typeof authOpenCodes==='function'/, '取不到 auth.js 时静默跳过');
});

/* —— 学习内容按需取（lazy-study-content 组 2）：pointStudyCache 并发去重、回灌、失败不缓存、
      drop 后重取、volatile 直读，以及消费点（launchStudy→beginQuiz）接线与装载反馈。 —— */
function studyApp() {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/practice.js'), 'utf8'));
  // 摘要形态：考点不带 questions/flashcards（quote、派生字段仍在）。p1 有派生题面可兜底，p2 什么都没有。
  run(`state=${JSON.stringify({
    version: 2, name: '同学', initialized: true,
    courses: [{
      id: 'c1', name: '经济学', cover: 0, goal: 80, minutes: 30, updated: 1, history: [], sources: [],
      points: [
        { id: 'p1', title: '机会成本', quote: '机会成本指放弃的最大代价。', blank: '机会成本：____', key: '放弃的最大代价', choices: [] },
        { id: 'p2', title: '沉没成本', quote: '沉没成本不可回收。' },
      ],
    }],
    fragments: [], threads: [],
  })};`);
  run(`globalThis.calls=[];globalThis.__study={questions:[{id:'q1',type:'single',stem:'真实题干（  ）',options:['甲','乙'],answer:'甲',keyPoints:[],explanation:''}],flashcards:[{id:'f1',front:'正面',back:'背面'}]};
    request=async(method,url)=>{calls.push([method,url]);
      if(url==='/api/courses/c1/points/p1/study')return __study;
      throw Error('考点不存在。');};
    navigate=r=>{globalThis.__nav=r};render=()=>{};notify=m=>{globalThis.__notes=(globalThis.__notes||[]).concat(m)};`);
  return run;
}

test('ensurePointStudy：并发去重、把真题库回灌进 state 考点、已回灌不再请求', async () => {
  const run = studyApp();
  await run('Promise.all([ensurePointStudy("c1","p1"),ensurePointStudy("c1","p1")])');
  assert.equal(run('calls.length'), 1, '同一键并发只发一次 study 请求');
  assert.equal(run('calls[0][1]'), '/api/courses/c1/points/p1/study', '端点形状与契约逐字一致');
  assert.equal(run('state.courses[0].points[0].questions[0].stem'), '真实题干（  ）', '回灌到 state 里那个考点');
  assert.equal(run('state.courses[0].points[0].flashcards[0].back'), '背面');
  assert.equal(run('pointHasStudy(state.courses[0].points[0])'), true);
  await run('ensurePointStudy("c1","p1")');
  assert.equal(run('calls.length'), 1, '内存已有题库：瞬时直读，不再回源');
});

test('ensurePointStudy：失败不留缓存，下次调用自然重试', async () => {
  const run = studyApp();
  const err = await run('ensurePointStudy("c1","p2").then(()=>null,e=>e.message)');
  assert.equal(err, '考点不存在。', '中文 404 原样抛出');
  assert.equal(run('state.courses[0].points[1].questions'), undefined, '失败不写考点对象');
  assert.equal(run('pointStudyCache.has("c1:p2")'), false, '失败的 Promise 绝不留在缓存里');
  run(`request=async(method,url)=>{calls.push([method,url]);
    if(url==='/api/courses/c1/points/p2/study')return {questions:[{id:'q9',type:'judge',stem:'判断',options:['对','错'],answer:'对'}],flashcards:[]};
    throw Error('考点不存在。');};`);
  await run('ensurePointStudy("c1","p2")');
  assert.equal(run('calls.filter(c=>c[1].endsWith("/study")).length'), 2, '重试真的再发了一次');
  assert.equal(run('state.courses[0].points[1].questions[0].stem'), '判断');
});

test('dropPointStudy：回灌后重取；考点前缀与整课、整表清理', async () => {
  const run = studyApp();
  await run('ensurePointStudy("c1","p1")');
  assert.equal(run('pointStudyCache.has("c1:p1")'), true);
  run('dropPointStudy("c1","p1")');
  assert.equal(run('pointStudyCache.has("c1:p1")'), false, '校对 PATCH 后旧缓存作废');
  // 模拟刷新首屏：同 id 考点回到摘要形态（内存里没了题库），缓存已清 → 必须重新回源
  run(`state.courses[0].points[0]={id:'p1',title:'机会成本',quote:'机会成本指放弃的最大代价。',blank:'机会成本：____',key:'放弃的最大代价',choices:[]};`);
  await run('ensurePointStudy("c1","p1")');
  assert.equal(run('calls.filter(c=>c[1].endsWith("/study")).length'), 2, 'drop 后重新取');
  assert.equal(run('state.courses[0].points[0].questions[0].stem'), '真实题干（  ）');
  await run('ensurePointStudy("c1","p1")'); // 再灌一次缓存（p2 键此刻在吗？p2 未取，不放）
  run('pointStudyCache.set("c1:px",Promise.resolve());pointStudyCache.set("c2:py",Promise.resolve());');
  run('dropPointStudy("c1")');
  assert.equal(run('pointStudyCache.has("c1:p1")'), false);
  assert.equal(run('pointStudyCache.has("c1:px")'), false, '前缀清按 courseId:');
  assert.equal(run('pointStudyCache.has("c2:py")'), true, '别课不受牵连');
  run('dropPointStudy()');
  assert.equal(run('pointStudyCache.size'), 0, '无参=整表清（恢复备份用）');
});

test('ensurePointStudy：volatile 临时模式直读内存，不发请求也不缓存', async () => {
  const run = studyApp();
  run('volatile=true;');
  await run('ensurePointStudy("c1","p1")');
  assert.equal(run('calls.length'), 0, '临时模式零请求');
  assert.equal(run('pointStudyCache.size'), 0, '临时模式不建缓存');
  assert.equal(run('state.courses[0].points[0].questions'), undefined, '内存没有就是没有，不装样子');
});

test('消费点接线：launchStudy 先装载题库再 beginQuiz 组卷（回灌题面进练习）', async () => {
  const run = studyApp();
  await run('launchStudy(state.courses[0],"mix",null,[state.courses[0].points[0]])');
  assert.equal(run('calls[0][1]'), '/api/courses/c1/points/p1/study', '组卷前先回源');
  assert.equal(run('practice.items.length'), 1);
  assert.equal(run('practice.items[0].q.stem'), '真实题干（  ）', '用的是题库里的真题，不是派生兜底');
  assert.equal(run('__nav'), 'study/c1', '装载成功才进练习页');
});

test('装载失败：中文提示并原地停留，不进练习页、不弹空题面', async () => {
  const run = studyApp();
  await run('launchStudy(state.courses[0],"mix",null,[state.courses[0].points[1]])');
  const notes = run('globalThis.__notes||[]');
  assert.ok(notes.some(m => /装载失败/.test(m)), '中文说明装载失败数');
  assert.ok(notes.some(m => /当前没有可练的题目/.test(m)), '空组仍由 beginQuiz 给原地提示');
  assert.ok(run('!practice'), '没开组：留在原界面');
  assert.equal(run('globalThis.__nav||null'), null, '不跳练习路由');
});

test('withStudyLoad：装载期禁用按钮挂“正在准备题目…”，结束后复原', async () => {
  const run = fragmentsApp();
  run('globalThis.el={disabled:false,textContent:"",innerHTML:"开始复习",isConnected:true};');
  await run('withStudyLoad(el,()=>{globalThis.__mid=[el.disabled,el.textContent];return Promise.resolve(1)})');
  assert.equal(run('JSON.stringify(__mid)'), JSON.stringify([true, '正在准备题目…']), '作业执行时按钮是禁用+中文装载文案');
  assert.equal(run('el.disabled'), false);
  assert.equal(run('el.innerHTML'), '开始复习', '复原原按钮内容');
  run('globalThis.el2={disabled:false,textContent:"",innerHTML:"x",isConnected:false};');
  await run('withStudyLoad(el2,()=>{el2.textContent="正在准备题目…";return 1})');
  assert.equal(run('el2.disabled'), true, '按钮已随页面销毁就不动它');
});

test('withQuizLoad：未加载练习时先补 practice 组再执行；加载失败提示并原地停留', async () => {
  const run = fragmentsApp();
  run(`notify=m=>{globalThis.__notes=(globalThis.__notes||[]).concat(m)};
    globalThis.el={disabled:false,textContent:"",innerHTML:"开始复习",isConnected:true};
    globalThis.__calls=[];
    ensureRouteAssets=page=>{__calls.push(page);launchStudy=()=>{__calls.push("launch");return "ok"};return Promise.resolve(true)};`);
  const out = await run('withQuizLoad(el,()=>launchStudy())');
  assert.equal(out, 'ok');
  assert.equal(run('JSON.stringify(__calls)'), JSON.stringify(['practice', 'launch']), '先加载 practice 组，再执行作业');
  assert.equal(run('el.disabled'), false, '结束后按钮复原');

  const fail = fragmentsApp();
  fail(`notify=m=>{globalThis.__notes=(globalThis.__notes||[]).concat(m)};
    globalThis.el={disabled:false,textContent:"",innerHTML:"开始复习",isConnected:true};
    globalThis.__ran=false;ensureRouteAssets=()=>Promise.reject(new Error('net'));`);
  const bad = await fail('withQuizLoad(el,()=>{__ran=true;return "bad"})');
  assert.equal(bad, undefined);
  assert.equal(fail('__ran'), false, '练习模块加载失败不执行组卷');
  assert.ok(fail('__notes.some(m=>/题目模块暂时无法加载/.test(m))'), '中文提示加载失败');
  assert.equal(fail('el.disabled'), false, '失败后按钮复原');
});

test('接线：study 缓存件与消费点前置各就各位', () => {
  const root = path.join(__dirname, '..', 'public');
  const core = fs.readFileSync(path.join(root, 'core.js'), 'utf8');
  const practice = fs.readFileSync(path.join(root, 'practice.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const sea = fs.readFileSync(path.join(root, 'sea.js'), 'utf8');
  const imports = fs.readFileSync(path.join(root, 'imports.js'), 'utf8');
  assert.match(core, /const pointStudyCache=new Map\(\);/);
  assert.match(core, /job\.catch\(\(\)=>pointStudyCache\.delete\(key\)\);/, '失败不留缓存');
  assert.match(core, /if\(volatile\)return Promise\.resolve\(p\);/, '临时模式直读内存');
  assert.match(practice, /async function launchStudy\(/);
  assert.match(practice, /async function launchTypeStudy\(/);
  assert.match(practice, /await loadStudy\(c,pt\)/, '组卷循环逐点装载');
  assert.match(app, /case 'study':return withQuizLoad\(el,\(\)=>launchStudy\(c,d\.mode,p\)\);/);
  assert.match(app, /case 'edit-point':return p&&withStudyLoad\(/, '校对入口先装载');
  assert.match(sea, /async function studyPath\(\)[\s\S]{0,200}await launchStudy\(c,'mix',null,pts\)/);
  // offline-mode 组 3：校对写通道从 apiSend 换成 apiWrite（在线直发、离线入队），弃缓存纪律不变——按新通道修正断言。
  assert.match(imports, /apiWrite\('PATCH','\/api\/points\/'\+p\.id[\s\S]{0,120}dropPointStudy\(c\.id,p\.id\)/, 'PATCH 成功后弃缓存');
});
