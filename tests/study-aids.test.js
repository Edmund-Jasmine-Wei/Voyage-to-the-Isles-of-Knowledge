'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const path=require('node:path');
function read(n){return fs.readFileSync(path.join(__dirname,'../public/'+n+'.js'),'utf8')}

// —— 1) 免责声明与变式入口的源码契约 ——
test('study-aids：三处 AI 免责声明与变式入口在源码',()=>{
 assert.ok(read('tutor').includes("t('AI 可能出错，请对照原文核查。')"));
 assert.ok(read('generate').includes("t('AI 生成的内容可能出错，请对照原文核查。')"));
 assert.ok(read('boost').includes("t('AI 改写可能出错，请对照原文核查。')"));
 assert.ok(read('workbook').includes('data-wb="variant"'),'变式按钮接线');
 assert.ok(read('workbook').includes('!result.ok?'),'仅答错时出现');
 assert.ok(read('workspace').includes('data-do="onboard-dismiss"'),'引导卡可关闭');
});

// —— 沙箱：与 workspace.test 同款 harness + localStorage 假件 ——
function app(extraFiles=[],storage={}){
 const localStorage={
  _d:Object.assign({},storage),
  getItem(k){return Object.prototype.hasOwnProperty.call(this._d,k)?this._d[k]:null},
  setItem(k,v){this._d[k]=String(v)},removeItem(k){delete this._d[k]},
 };
 const document={documentElement:{dataset:{}},querySelector:()=>({addEventListener(){}}),addEventListener(){}};
 const context=vm.createContext({document,localStorage,crypto,console,queueMicrotask});
 const run=js=>vm.runInContext(js,context);
 for(const n of ['samples','icons','core','views','workspace',...extraFiles])run(read(n));
 run('let genJob;state=initial();const c=state.courses[0];');
 return {run,localStorage};
}

test('新手引导卡：默认可见、dismiss 后不再、游客不显示、账户隔离、无课只显第一步',()=>{
 const a=app();
 a.run('guestMode=false');
 const card=a.run('onboardCard(c)');
 assert.ok(card.includes('三步开始'),'标题在场');
 assert.ok(card.includes('上传你的第一份资料'),'第一步在场');
 assert.ok(card.includes('去知屿逐考点学'),'有课显第二步');
 assert.ok(card.includes('data-mode="today"'),'有课显第三步');
 assert.ok(a.run('onboardCard(c)').includes('三步开始'),'未 dismiss 前仍可见');
 a.run('onboardDismiss()');
 assert.equal(a.run('onboardCard(c)'),'','dismiss 后不再出现');
 const b=app();
 b.run('guestMode=true');
 assert.equal(b.run('onboardCard(c)'),'','游客不显示');
 const seen=app([],{'zhiyu.accountKey':'u:alice','zhiyu.onboard.u:alice':'1'});
 assert.equal(seen.run('onboardCard(c)'),'','他账户看过=本账户不弹');
 const other=app([],{'zhiyu.accountKey':'u:bob'});
 assert.ok(other.run('onboardCard(c)').includes('三步开始'),'账户隔离：本账户未看过仍弹');
 const empty=app();
 const ec=empty.run('onboardCard(null)');
 assert.ok(ec.includes('上传你的第一份资料'));
 assert.ok(!ec.includes('去知屿逐考点学'),'无课不显第二步');
 assert.ok(!ec.includes('data-mode="today"'),'无课不显第三步');
});

test('localVariant：换另一道题库题；无题用挖空兜底；全无为 null',()=>{
 const a=app(['practice','workbook']);
 a.run(`const p=c.points[0];
  p.questions=[
   {id:'q1',type:'single',stem:'原题？',options:['甲','乙','丙','丁'],answer:'甲'},
   {id:'q2',type:'single',stem:'另一题？',options:['A','B','C','D'],answer:'B'}
  ];
  var row={c,p,s:prepItem(p,{id:'q1',type:'single',stem:'原题？',options:['甲','乙','丙','丁'],answer:'甲'})};`);
 const alt=a.run('workbook.localVariant(row)');
 assert.equal(alt.q.id,'q2','换到同考点另一道题');
 a.run(`p.questions=[];p.blank='____具有连续性。';p.key='会计反映';p.choices=[];
  row.s=prepItem(p,{id:null,type:'fill',stem:'原题____？',answer:'甲',options:[]});`);
 const blank=a.run('workbook.localVariant(row)');
 assert.ok(blank&&blank.format==='fill','无题库题时挖空兜底');
 a.run(`row.s=prepItem(p,{id:null,type:'fill',stem:'____具有连续性。',answer:'会计反映',options:[]});
  state.courses=[{id:'x',sample:null,points:[p,{id:'p2',key:'所有者权益'}]}];`);
 const clozeChoice=a.run('workbook.localVariant(row)||null');
 assert.ok(clozeChoice&&clozeChoice.format==='choice','填空同题→选择题变式（干扰项取同课真实答案）');
 assert.ok(clozeChoice.choices.includes('会计反映'),'选项含正确答案');
 assert.equal(clozeChoice.choices.length,2,'池中 1 个真实干扰项 → 共 2 个选项');
 a.run(`state.courses=[{id:'x',sample:null,points:[p]}];`);
 assert.equal(a.run('workbook.localVariant(row)||null'),null,'池空→无变式（如实 null）');
});

test('variantFromReply：结构校验（围栏解析、恰四选项、答案在列、禁序号、禁照抄原题）',()=>{
 const ctx=vm.createContext({console});
 const run=js=>vm.runInContext(js,ctx);
 run(read('ai-client'));
 const ok=JSON.parse(run(`JSON.stringify(variantFromReply('{"stem":"谁是会计反映的主体？","options":["甲","乙","丙","丁"],"answer":"甲","explanation":"略"}','旧题干'))`));
 assert.equal(ok.type,'single');
 assert.deepEqual(ok.options,['甲','乙','丙','丁']);
 const fenced=run(`variantFromReply('\`\`\`json\\n{"stem":"x?","options":["a","b","c","d"],"answer":"a"}\\n\`\`\`','').answer`);
 assert.equal(fenced,'a','围栏包裹可解析');
 assert.throws(()=>run(`variantFromReply('{"stem":"旧题干","options":["a","b","c","d"],"answer":"a"}','旧题干')`),'照抄原题抛错');
 assert.throws(()=>run(`variantFromReply('{"stem":"x?","options":["a","b","c","d"],"answer":"e"}','')`),'答案不在选项抛错');
 assert.throws(()=>run(`variantFromReply('{"stem":"x?","options":["a","b","c"],"answer":"a"}','')`),'三选项抛错');
 assert.throws(()=>run(`variantFromReply('{"stem":"x?","options":["A. 甲","B. 乙","C. 丙","D. 丁"],"answer":"A. 甲"}','')`),'带序号选项抛错');
 assert.throws(()=>run("variantFromReply('not json','')"),'非法 JSON 抛错');
});
