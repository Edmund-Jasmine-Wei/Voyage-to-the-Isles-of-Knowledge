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
  assert.match(html, /<script src="fragments\.js"><\/script>/);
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
  run('openPrism("t1")');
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

test('记忆潮汐：三信号深度公式、空态与排进今日幂等显示', () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/tide.js'), 'utf8'));
  const today = '2026-12-24';
  const courses = [{ id: 'c1', name: '课', points: [
    { id: 'p1', title: '逾期两天', track: { next: '2026-12-22', last: '2026-12-10', miss: 0 } },
    { id: 'p2', title: '答错三次', track: { next: '2027-01-05', last: '2026-12-23', miss: 3 } },
    { id: 'p3', title: '十二天未碰', track: { next: '2027-01-05', last: '2026-12-12', miss: 0 } },
    { id: 'p4', title: '安全', track: { next: '2027-01-05', last: '2026-12-23', miss: 0 } },
    { id: 'p5', title: '无记录' },
  ] }];
  run(`state=${JSON.stringify({ name: '同学', courses, fragments: [], threads: [] })};`);
  const data = JSON.parse(run(`JSON.stringify(tideSignals(state.courses,'${today}').sunken.map(r=>({t:r.p.title,d:r.depth,s:r.sig})))`));
  const byName = Object.fromEntries(data.map(r => [r.t, r]));
  assert.equal(byName['逾期两天'].d, 3, '逾期2天+1=3层');
  assert.match(byName['逾期两天'].s, /到期/);
  assert.equal(byName['答错三次'].d, 3);
  assert.match(byName['答错三次'].s, /答错/);
  assert.equal(byName['十二天未碰'].d, 1, '(12-7)/3=1 层');
  assert.match(byName['十二天未碰'].s, /久未碰/);
  assert.equal(byName['安全'], undefined, '安全考点不沉');
  assert.equal(run(`tideSignals(state.courses,'${today}').tracked`), 4, '无记录考点不参与画面');
  assert.equal(run(`tideSignals([], '${today}').tracked`), 0);
  // 视图：空态与有数据态
  
  run('state.courses=[{id:"c1",name:"课",points:[{id:"p1",title:"甲",track:{}}]}];');
  assert.match(run('tideView()'), /海面平静/, '零记录空态不画假潮位');
  run('state.courses=' + JSON.stringify(courses) + ';');
  const html = run('tideView()');
  assert.match(html, /潮位线 = 今天/);
  assert.match(html, /不预测分数/, '规则公示');
  assert.match(html, /排进今日 → 复习计划/);
  assert.ok(!html.includes('%'), '无百分比伪精确');
  // 已排项显示金印而非消失
  run('state.courses=[{id:"c1",name:"课",points:[{id:"p9",title:"已捞",track:{next:dateKey(),miss:5}}]}];');
  const done = run('tideView()');
  assert.match(done, /已排进今日 ✓/);
  assert.match(done, /td-seal/);
});

test('法庭：弹匣来自线索成员，律师徽章全场仅一次', () => {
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
      members: [{ id: 'f1', role: '定义', why: '' }, { id: 'f2', role: '结论', why: '' }], open: [], debates: [] },
      { id: 't0', title: '空线', claim: '', fragmentIds: [], members: [], open: [], debates: [] }],
  })};`);
  run('window={matchMedia:()=>({matches:true})};location={hash:"#home"};render=()=>{};setInterval=()=>1;clearInterval=()=>{};');
  run('globalThis.nodes={};document.querySelector=q=>{if(!nodes[q])nodes[q]={value:"",textContent:"",disabled:false,dataset:{},classList:{add(){},remove(){},toggle(){}},focus(){},addEventListener(){}};return nodes[q]};');
  run('globalThis.notes=[];notify=(m)=>{notes.push(m)};');
  assert.equal(run('dbCanFight(state.threads.find(t=>t.id==="t0"))'), false, '空线索不能开庭');
  assert.equal(run('dbCanFight(state.threads.find(t=>t.id==="t1"))'), true);
  run('debate=dbInit(state.threads.find(t=>t.id==="t1"));renderDebate();');
  assert.equal(run('debate.ammo'), 2, '弹匣 = 线索成员数');
  assert.match(run('debateView()'), /弹匣 ×2/);
  assert.match(run('debateView()'), /出示律师徽章 · 跳过一次/);
  const mHp = run('debate.mHp'), pHp = run('debate.pHp');
  run("dbAction('db-badge');");
  assert.equal(run('debate.badge'), false, '徽章用掉即失效');
  assert.equal(run('debate.i'), 1, '徽章跳过当前回合');
  assert.equal(run('debate.mHp'), mHp, '豁免不扣怪血');
  assert.equal(run('debate.pHp'), pHp, '豁免不扣玩家血');
  assert.equal(run('debate.log[0].skipped'), true);
  run("dbAction('db-badge');");
  assert.equal(run('debate.i'), 1, '第二次徽章无效');
  assert.match(run('debateView()'), /徽章已动用/);
});

test('航线合并：对齐四态、措辞差异定位、同句出处注记（纯函数 routeAlign）', () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/route.js'), 'utf8'));
  const rows = JSON.parse(run(`JSON.stringify(routeAlign([
    {quote:'会计要素是对会计对象的基本分类。',source:'模拟卷1-2',page:2},
    {quote:'资产等于负债加所有者权益，是编制依据。',source:'讲义',page:4},
    {quote:'因此理性人比较放弃选项的收益。',source:'讲义',page:5},
    {quote:'会计监督只具有强制性。',source:'讲义',page:6},
  ],[
    {quote:'会计要素是对会计对象的基本分类。',source:'课堂笔记',page:1},
    {quote:'资产等于负债加所有者权益，是报表依据。',source:'讲义',page:4},
    {quote:'决策时要比较放弃选项的收益大小。',source:'模拟卷3-4',page:7},
    {quote:'购买无形资产的安装调试费计入成本。',source:'模拟卷3-4',page:9},
  ]))`));
  assert.deepEqual(rows.map(r => r.kind), ['same', 'same', 'similar', 'only-mine', 'only-theirs']);
  assert.equal(rows[0].note, '同句 · 出处不同', '同名同句、出处不同 → 出处注记');
  assert.match(rows[1].note, /措辞不同 · 核对/, '同名小差异 → 核对注记');
  assert.match(rows[1].note, /第 15 字起/, '给出第一个不同字的位置（1 起）');
  assert.ok(rows[1].note.includes('编制') && rows[1].note.includes('报表'), '差异位置前后 6 字两边并列');
  assert.ok(!rows[1].note.includes('%'), '不写相似度百分比');
  assert.match(rows[2].note, /文本相似候选 · 逐站由你确认/);
  assert.equal(rows[2].theirs.quote.includes('放弃'), true);
  assert.equal(rows[3].theirs, null);
  assert.equal(rows[3].note, '对方缺这一站');
  assert.equal(rows[4].mine, null);
  assert.equal(rows[4].note, '我缺这一站');
  // 站名键归一化：空白与标点不进键
  assert.equal(run(`routeNormKey('资产 = 负债，+ 所有者权益')`), run(`routeNormKey('资产负债+所有者权益')`));
  // 同名同句同出处 → 同句 · 同出处（第一测只覆盖了出处不同一支）
  assert.equal(run('routeSameNote({quote:"甲句。",source:"讲义",page:4},{quote:"甲句。",source:"讲义",page:4})'), '同句 · 同出处');
});

test('航线合并：精确命中不被在先的相似候选遮住（routeFindLocal 回归）', () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/prism.js'), 'utf8'));
  run(fs.readFileSync(require.resolve('../public/route.js'), 'utf8'));
  run(`state=${JSON.stringify({
    name: 'x',
    courses: [
      { id: 'cA', name: '甲', sources: [{ id: 'sA', name: 'A.md', pages: [{ label: '第 1 页', text: '成本的概念很重要，成本影响决策的方向。' }] }] },
      { id: 'cB', name: '乙', sources: [{ id: 'sB', name: 'B.md', pages: [{ label: '第 1 页', text: '开头一句。成本影响决策的方向与力度。收尾。' }] }] },
    ],
    fragments: [], threads: [],
  })};`);
  // 「与力度。」这句在 cB 精确存在，但 cA 有共享词≥2 的相似句在前——必须返回精确命中
  const hit = JSON.parse(run('JSON.stringify(routeFindLocal("成本影响决策的方向与力度。"))'));
  assert.equal(hit.exact, true, '精确页在后也要优先于在先的相似候选');
  assert.equal(hit.courseId, 'cB');
  // 全无精确时仍回落候选
  const soft = JSON.parse(run('JSON.stringify(routeFindLocal("成本影响决策的方向与幅度。"))'));
  assert.equal(soft.exact, false);
  assert.ok(run('routeFindLocal("量子永生是什么")==null'));
});

test('航线合并：并入精确命中建碎片、外部站写说明、保留/跳过不写库、页脚诚实声明', async () => {
  const run = fragmentsApp();
  run(fs.readFileSync(require.resolve('../public/prism.js'), 'utf8'));
  run(fs.readFileSync(require.resolve('../public/route.js'), 'utf8'));
  run(`state=${JSON.stringify({
    name: '阿屿',
    courses: [{ id: 'c1', name: '经济学', sources: [{ id: 's1', name: '笔记.md', pages: [{ label: '第 1 页', text: '沉没成本不可回收。边际成本随产量变化。' }] }] }],
    fragments: [
      { id: 'f1', courseId: 'c1', sourceId: 's1', page: 0, quote: '边际成本随产量变化。' },
      { id: 'f2', courseId: 'c1', sourceId: 's1', page: 0, quote: '沉没成本不可回收。' },
      { id: 'f3', courseId: 'c1', sourceId: 's1', page: 0, quote: '量子永生是多重宇宙的推论。' },
    ],
    threads: [
      { id: 't1', title: '我的线', claim: '成本', note: '原有说明', fragmentIds: ['f1'], members: [{ id: 'f1', role: '', why: '' }] },
      { id: 't2', title: '对方的线', claim: 'x', note: '', fragmentIds: ['f2', 'f3'], members: [{ id: 'f2', role: '', why: '' }, { id: 'f3', role: '', why: '' }] },
    ],
  })};`);
  run('pop=(title,html)=>{globalThis.__pop=[title,html]};render=()=>{};notify=(m)=>{globalThis.__n=m};');
  // 导出弹窗底部有对比入口
  run('routeState={tid:"t1",gate:{a:false,b:false,c:false}};renderRouteCard();');
  assert.match(run('__pop[1]'), /data-do="route-merge"/, '航线卡弹窗底部有对比入口');
  // 选择器列出其他线索（标题+站数）
  run('openRouteMerge("t1");');
  assert.match(run('__pop[1]'), /对方的线 · 2 站/);
  // 进入矩阵：f1 与我方无同名/相似 → only-mine；f2、f3 各自 only-theirs
  run(`routeMerge={tid:'t1',mode:'thread',theirName:'对方的线',picked:{}};
    routeMerge.rows=routeAlign(routeStations(threadById('t1')),routeStations(threadById('t2')));renderRouteMerge();`);
  assert.equal(run('routeMerge.rows.map(r=>r.kind).join(",")'), 'only-mine,only-theirs,only-theirs');
  assert.match(run('__pop[1]'), /不会替你补写引文.*连线理由要你自己写/, '页脚诚实声明：不补写引文，理由只留来源草稿');
  assert.match(run('__pop[1]'), /class="stack route-view rm-view"/, '合并弹窗挂 rm-view，样式层保证 ≥44px 触达');
  run('globalThis.calls=[];request=async(method,url,body)=>{calls.push([method,url,body]);return method==="POST"?{id:"fN",courseId:"c1",sourceId:"s1",page:0,quote:body.quote}:Object.assign({},threadById("t1"),body)};');
  // 精确命中 → 建碎片挂入线索，理由草稿带对方名
  await run('routeMergeTake(1)');
  assert.equal(run('calls[0][0]+" "+calls[0][1]'), 'POST /api/fragments');
  assert.equal(run('calls[0][2].quote'), '沉没成本不可回收。');
  assert.equal(run('calls[1][0]+" "+calls[1][1]'), 'PATCH /api/threads/t1');
  const last = run('JSON.parse(JSON.stringify(calls[1][2].fragmentIds)).at(-1)');
  assert.equal(last.id, 'fN');
  assert.match(last.why, /航线合并：来自对方的线/);
  assert.equal(run('routeMerge.picked[1].wrote'), 'fragment');
  // 本机没有精确命中 → 只写线索说明，不建碎片
  await run('routeMergeTake(2)');
  assert.equal(run('calls.length'), 3);
  assert.equal(run('calls[2][0]+" "+calls[2][1]'), 'PATCH /api/threads/t1');
  const note = run('calls[2][2].note');
  assert.ok(note.includes('原有说明'), '原说明保留');
  assert.ok(note.includes('外部引文（航线合并，来自对方的线）：量子永生是多重宇宙的推论。'), '外部引文按格式写入');
  assert.ok(note.includes('笔记.md · 第 1 页'), '外部站也带出处');
  assert.equal(run('routeMerge.picked[2].wrote'), 'note');
  assert.match(run('__pop[1]'), /已并入（写入说明）/, '行变已处理态');
  // 保留/跳过不动库
  run('routeMergeMark(0,"keep");');
  assert.equal(run('calls.length'), 3, '保留我方不写库');
  assert.match(run('__pop[1]'), /已保留我方/);
  // 粘贴 .zyroute 通道：复用 routeValidate
  run(`routeMerge={tid:'t1',mode:'paste',picked:{}};
    routeMergeGo(JSON.stringify({v:1,claim:'外部线',stations:[{quote:'沉没成本不可回收。',source:'外部.md',page:3}]}));`);
  assert.equal(run('routeMerge.theirName'), '外部航线卡');
  assert.equal(run('routeMerge.rows.map(r=>r.kind).join(",")'), 'only-mine,only-theirs');
  assert.match(run('__pop[1]'), /外部\.md · 第 4 页/, '粘贴站也带出处角标');
});
