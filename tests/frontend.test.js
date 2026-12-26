'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Practice helpers are pure functions; load them without a DOM and exercise them directly.
function loadPractice() {
  const context = { console };
  const source = fs.readFileSync(require.resolve('../public/practice.js'), 'utf8') +
    '\n;globalThis.__practice={formatOf,openTypes,questionsOf,cardOf,prepItem,pickForPoint,' +
    'questionWord,answerList,keyOf,normalizeAnswer};';
  vm.runInNewContext(source, context);
  return context.__practice;
}

test('question formats cover every supported type', () => {
  const p = loadPractice();
  assert.equal(p.formatOf({ type: 'single' }), 'choice');
  assert.equal(p.formatOf({ type: 'judge' }), 'choice');
  assert.equal(p.formatOf({ type: 'multi' }), 'multi');
  assert.equal(p.formatOf({ type: 'fill' }), 'fill');
  for (const type of ['term', 'short', 'essay', 'calc']) {
    assert.equal(p.formatOf({ type }), 'open', type);
    assert.equal(p.openTypes({ type }), true, type);
  }
});

test('legacy flat points and new structured points both produce practice items', () => {
  const p = loadPractice();
  const legacy = { title: '机会成本', blank: '机会成本是____的价值。', key: '被放弃', choices: ['被放弃', '已发生'],
    question: '什么是机会成本？', answer: '被放弃的最佳替代方案的价值。' };
  const legacyQuestions = p.questionsOf(legacy);
  assert.equal(legacyQuestions.length, 1);
  assert.equal(legacyQuestions[0].type, 'single');
  assert.equal(legacyQuestions[0].stem, legacy.blank);
  assert.equal(p.cardOf(legacy).front, legacy.question);

  const structured = {
    title: '机会成本',
    questions: [
      { id: 'q1', type: 'short', stem: '简述机会成本。', options: [], answer: '放弃的最佳替代方案的价值。', keyPoints: ['最佳替代方案'] },
      { id: 'q2', type: 'multi', stem: '下列说法正确的有？', options: ['甲', '乙', '丙'], answer: ['甲', '乙'], keyPoints: [] },
    ],
    flashcards: [{ front: '什么是机会成本？', back: '放弃的最佳替代方案的价值。' }],
  };
  assert.equal(p.questionsOf(structured).length, 2);
  const multi = p.pickForPoint(structured, 'mix');
  assert.equal(multi.format, 'multi');
  assert.deepEqual([...multi.choices].sort(), ['丙', '乙', '甲']);
  assert.equal(p.keyOf(multi), '甲、乙');
  const flash = p.pickForPoint(structured, 'flash');
  assert.equal(flash.format, 'flash');
  assert.equal(p.questionWord(flash), '什么是机会成本？');
  const openOnly = { questions: [structured.questions[0]] };
  assert.equal(p.pickForPoint(openOnly, 'mix').format, 'open');
});

test('answer normalization tolerates width and punctuation differences', () => {
  const p = loadPractice();
  assert.equal(p.normalizeAnswer(' 被放弃。 '), '被放弃');
  assert.equal(p.normalizeAnswer('ＡＢＣ'), p.normalizeAnswer('ABC'));
  assert.equal(p.normalizeAnswer('a b  c'), 'abc');
});

// The data layer only needs a handful of DOM hooks at load time; stub them so request/initDB/generation
// polling can be driven by a fake fetch instead of a browser.
function loadCore(extra = {}, files = ['samples', 'icons', 'core', 'generate']) {
  const node = () => ({
    innerHTML: '', textContent: '', className: '', open: false, scrollTop: 0, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    append() {}, addEventListener() {}, close() {}, showModal() {}, focus() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
  });
  // Cached per selector so a render written by the code under test can be read back.
  const nodes = new Map();
  const querySelector = q => { if (!nodes.has(q)) nodes.set(q, node()); return nodes.get(q); };
  const context = {
    console, crypto: require('node:crypto').webcrypto, nodes,
    fetch: async () => { throw new TypeError('fetch failed'); },
    document: {
      documentElement: { dataset: {} }, body: node(),
      querySelector, querySelectorAll: () => [], addEventListener() {}, createElement: node,
    },
    location: { protocol: 'http:', hostname: '127.0.0.1', hash: '#home' },
    history: { replaceState() {} },
    window: { scrollTo() {}, addEventListener() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
  };
  Object.assign(context, extra);
  vm.createContext(context);
  for (const name of files) {
    vm.runInContext(fs.readFileSync(require.resolve('../public/' + name + '.js'), 'utf8'), context);
  }
  return js => vm.runInContext(js, context);
}

test('request marks transport failures as offline and server failures with their status', async () => {
  const run = loadCore();
  run('fetch=async()=>{throw new TypeError("fetch failed")}');
  const offline = await run('request("GET","/api/workspace").then(()=>null,e=>e)');
  assert.equal(offline.offline, true);
  assert.match(offline.message, /连不上本机服务/);
  assert.equal(offline.status, undefined);

  run('fetch=async()=>({ok:false,status:500,json:async()=>({error:"数据库损坏，无法打开工作区。"})})');
  const server = await run('request("GET","/api/workspace").then(()=>null,e=>e)');
  assert.equal(server.offline, false);
  assert.equal(server.status, 500);
  assert.equal(server.message, '数据库损坏，无法打开工作区。');

  run('fetch=async()=>({ok:false,status:502,json:async()=>{throw Error("no body")}})');
  const bare = await run('request("GET","/api/workspace").then(()=>null,e=>e)');
  assert.equal(bare.offline, false);
  assert.equal(bare.status, 502);
  assert.match(bare.message, /502/);

  run('fetch=async()=>({ok:true,status:200,json:async()=>{throw Error("broken")}})');
  const undecodable = await run('request("GET","/api/workspace").then(()=>null,e=>e)');
  assert.equal(undecodable.offline, false);
  assert.match(undecodable.message, /无法解析/);
});

test('initDB enters volatile mode only when the service is unreachable', async () => {
  const run = loadCore();
  await run('initDB()');
  assert.equal(run('volatile'), true);
  assert.equal(run('bootError'), '');
  assert.equal(run('state.courses.length'), 3);

  run('volatile=false;bootError=""');
  run('fetch=async()=>({ok:false,status:500,json:async()=>({error:"迁移失败：no such column"})})');
  await run('initDB()');
  assert.equal(run('volatile'), false, '服务端报错不能伪装成临时模式');
  assert.equal(run('bootError'), '迁移失败：no such column');
  assert.equal(run('state.courses.length'), 3, '界面仍需可用，示例数据照常加载');

  run('volatile=false;bootError=""');
  run('fetch=async()=>({ok:true,status:200,json:async()=>({courses:[{id:"own",name:"我的课",sources:[],points:[],history:[]}],initialized:true})})');
  await run('initDB()');
  assert.equal(run('volatile'), false);
  assert.equal(run('bootError'), '');
  assert.equal(run('state.courses.length'), 1);
});

test('the boot banner separates temporary mode from a broken service', () => {
  const src = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
  const fn = src.match(/function bootBanner\(\)\{[\s\S]*?\n\}/);
  assert.ok(fn, 'app.js 需要一个独立的 bootBanner() 纯函数供 render 使用');
  const show = vars => vm.runInNewContext('(' + fn[0] + ')()', { h: v => String(v ?? ''), assetBootError: '', localRuntime: () => true, ...vars });

  const asset = show({ volatile: false, bootError: '本机服务异常', assetBootError: '脚本加载失败' });
  assert.match(asset, /^<div class="note error">页面资源加载失败：脚本加载失败。/);
  assert.doesNotMatch(asset, /本机服务异常/);
  assert.doesNotMatch(asset, /临时模式/);

  const offline = show({ volatile: true, bootError: '多余的原因' });
  assert.match(offline, /class="note error">未连接本机服务，当前为临时模式/);
  assert.doesNotMatch(offline, /本机服务异常/, '两个横幅互斥，断网优先');

  const broken = show({ volatile: false, bootError: '数据库损坏，无法打开工作区。' });
  assert.match(broken, /^<div class="note error">本机服务异常：数据库损坏，无法打开工作区。/);
  assert.match(broken, /为避免覆盖数据，写入操作会失败，请查看服务窗口日志后重启服务。/);
  assert.doesNotMatch(broken, /临时模式/);

  assert.equal(show({ volatile: false, bootError: '' }), '');

  // 云端部署：不再出现本机文件与服务窗口的指引
  const hosted = { localRuntime: () => false };
  assert.match(show({ ...hosted, volatile: true }), /未连接服务器，当前为临时模式/);
  assert.doesNotMatch(show({ ...hosted, volatile: true }), /\.cmd/);
  assert.match(show({ ...hosted, volatile: false, bootError: '数据库损坏。' }), /^<div class="note error">服务器异常：数据库损坏。/);
  assert.match(show({ ...hosted, volatile: false, bootError: '数据库损坏。' }), /联系站点管理员/);
  assert.match(show({ ...hosted, volatile: false, assetBootError: '脚本加载失败' }), /请检查网络连接后重试/);
});

test('a paused generation job explains itself without looking like a failure', () => {
  const run = loadCore();
  assert.equal(run('genStatus.paused'), '已暂停');
  run("const job={courseId:'c1',status:'paused',error:'',totalSteps:9,doneSteps:3,chaptersTotal:2,chaptersDone:1,model:'',modelCalls:0,rejectedCount:0,hasPreviousVersion:false};");
  const html = run('genPanelContent({id:"c1"},job)');
  assert.match(html, /chip gray">已暂停/);
  assert.match(html, /<div class="note">未接入模型，任务已暂停。接入模型并重启服务后会自动继续。<\/div>/);
  assert.doesNotMatch(html, /note error/);
  assert.doesNotMatch(html, /data-do="gen-cancel"/, 'paused 不是进行中状态');
  assert.match(html, /data-do="model-guide"/);
  assert.match(html, /查看接入方法/);

  const reasoned = run("genPanelContent({id:'c1'},{...job,error:'服务在生成中途被关闭，任务已暂停。'})");
  assert.match(reasoned, /<div class="note">服务在生成中途被关闭，任务已暂停。<\/div>/);

  // 按钮要能在主点击分发里落到 modelGuide()
  assert.match(fs.readFileSync(require.resolve('../public/app.js'), 'utf8'),
    /case 'model-guide':return modelGuide\(\);/);
});

test('generation polling stops on a paused job instead of polling forever', async () => {
  let started = 0, cleared = 0;
  const run = loadCore({ setInterval: () => { started++; return 7; }, clearInterval: () => { cleared++; } });
  run('state={courses:[{id:"c1",name:"课",sources:[],points:[],history:[]}]};route=["course","c1"];');
  run('const jobs=[{courseId:"c1",status:"running",totalSteps:9,doneSteps:1,chaptersTotal:1,chaptersDone:0,currentLabel:"建立知识体系"},{courseId:"c1",status:"paused",error:"未接入模型，任务已暂停。",totalSteps:9,doneSteps:1}];let i=0;');
  run('fetch=async()=>({ok:true,status:200,json:async()=>jobs[i++]})');
  await run('checkGeneration(current())');
  assert.equal(started, 1, 'running 应当开始轮询');
  assert.equal(run('genPoll'), 7);

  await run('checkGeneration(current())');
  assert.equal(cleared, 1, 'paused 必须停止轮询');
  assert.equal(run('genPoll'), null);
  assert.match(run('document.querySelector("#gen-panel").innerHTML'), /已暂停/);
});

test('compass dial marks answered stars green/red and keeps the gold beacon on the current question', () => {
  const run = loadCore({}, ['samples', 'icons', 'core', 'practice', 'compass']);
  run(`practice={c:{id:'c1',name:'基础会计',sources:[{id:'s1',name:'模拟卷.pdf',pages:[{label:'第1页'},{label:'第5页'}]}]},
   mode:'mix',returnTo:'sea/c1/p2',compass:true,start:Date.now(),i:2,end:false,qtype:null,
   items:[
    {p:{id:'p1',title:'会计的涵义',sourceId:'s1',page:0,body:'会计以货币计量。'},q:{type:'single',stem:'q1',answer:'货币',options:['货币','实物']},choices:['货币','实物'],format:'choice'},
    {p:{id:'p2',title:'会计监督',sourceId:'s1',page:1,body:'会计监督只具有强制性。'},q:{type:'single',stem:'q2',answer:'强制性',options:['强制性','完整性']},choices:['强制性','完整性'],format:'choice'},
    {p:{id:'p3',title:'会计要素',sourceId:'s1',page:1,body:'资产=负债+所有者权益。'},q:{type:'fill',stem:'资产＝负债＋____。',answer:'所有者权益'},format:'fill'}],
   results:[
    {p:{id:'p1',title:'会计的涵义'},q:{type:'single',stem:'q1',answer:'货币'},choices:[],format:'choice',ok:true,attempt:'货币'},
    {p:{id:'p2',title:'会计监督'},q:{type:'single',stem:'q2',answer:'强制性',explanation:'监督具有强制性。'},choices:[],format:'choice',ok:false,attempt:'完整性'}]};`);
  const html = run('compassView()');
  assert.match(html, /id="dialrun"/, '罗盘页根节点');
  assert.match(html, /class="cd-good"/, '答对星为绿色光星');
  assert.match(html, /class="cd-bad"/, '答错星为红色星');
  assert.match(html, /cd-beacon/, '当前题保留金色信标');
  assert.match(html, /class="cd-chd"/, '当前题向下一段航路亮金色虚线');
  assert.match(html, /本组进度罗盘：3 颗题星，已答 2 题，当前第 3 题/, '罗盘有无障碍描述');
  assert.match(html, /1 处偏航 · 回看错题/, '偏航入口计数');
  assert.match(html, /重看这个考点/, '偏航面板带回考点链接');
  assert.match(html, /href="#sea\/c1\/p2"/, '回看链接指向该错题考点');
  assert.match(html, /你的答案[\s\S]*?完整性/, '偏航面板记录我的答案');
  assert.match(html, /参考答案[\s\S]*?强制性/, '偏航面板给出参考答案');
  assert.match(html, /id="fill"/, '当前填空题渲染输入框');
  assert.doesNotMatch(html, /cd-endcard/, '未结算不出现结算卡');
});

test('compass end state shows the score ring and hides the beacon; studyView dispatches both skins', () => {
  const run = loadCore({}, ['samples', 'icons', 'core', 'practice', 'compass']);
  run(`practice={c:{id:'c1',name:'基础会计',sources:[]},mode:'mix',returnTo:'sea/c1/p1',compass:true,
   start:Date.now(),i:2,end:true,
   items:[{p:{id:'p1',title:'甲'},q:{type:'single',stem:'s1',answer:'a',options:['a']},format:'choice'},
   {p:{id:'p2',title:'乙'},q:{type:'single',stem:'s2',answer:'b',options:['b']},format:'choice'},
   {p:{id:'p3',title:'丙'},q:{type:'fill',stem:'s3',answer:'d'},format:'fill'}],
   results:[{p:{id:'p1',title:'甲'},q:{answer:'a'},choices:[],format:'choice',ok:true,attempt:'a'},
   {p:{id:'p2',title:'乙'},q:{answer:'b'},choices:[],format:'choice',ok:false,attempt:'c'},
   {p:{id:'p3',title:'丙'},q:{answer:'d'},format:'fill',ok:true,attempt:'d'}]};`);
  const html = run('compassView()');
  assert.match(html, /cd-endcard/);
  assert.match(html, /本轮答对 2 \/ 3 题/);
  assert.match(html, /--percent:67%/);
  assert.doesNotMatch(html, /cd-beacon/, '结算后没有当前信标');
  assert.match(html, /data-do="retry"/, '结算可重练错题');
  run('practice.compass=false;');
  assert.doesNotMatch(run('studyView()'), /id="dialrun"/, '关掉罗盘标记后回退普通练习页');
});

test('beginQuiz carries the compass skin into a wrong-answer replay from sea', () => {
  const run = loadCore({}, ['samples', 'icons', 'core', 'practice', 'compass']);
  const item = {p:{id:'p1',title:'甲',body:''},q:{id:'q1',type:'single',stem:'s',answer:'a',options:['a','b']},format:'choice'};
  run(`beginQuiz({id:'c1',name:'课',sources:[]},'wrong',[${JSON.stringify(JSON.stringify(item)).replace(/^"|"$/g, (m)=>m)}].map(x=>JSON.parse(x)),null,{returnTo:'sea/c1/p1',compass:true,scope:[]});`);
  assert.equal(run('practice.compass'), true);
  assert.equal(run('practice.returnTo'), 'sea/c1/p1');
  run(`beginQuiz({id:'c1',name:'课',sources:[]},'wrong',[${'{"p":{"id":"p1","title":"甲","body":""},"q":{"id":"q1","type":"single","stem":"s","answer":"a","options":["a","b"]},"format":"choice"}'}],null,null);`);
  assert.equal(run('practice.compass'), false, '普通错题重练不启用罗盘');
});
