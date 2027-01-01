/* Production practice rooms for 综合练习 / 限时测验 / 错题重练.
   The three designs live in separate Shadow DOMs. The engine still creates
   practice.items through launchStudy(); this module only renders those items,
   runs the local interaction, and writes every recorded attempt through mark(). */
(function(){
'use strict';
const TPL=window.PRACTICE_TEMPLATES||{};
const ROOM_MODES=new Set(['mix','mock','wrong']);
const SUPPORTED=new Set(['choice','fill','multi']);
const MODE_LABEL={mix:'综合练习',mock:'限时测验',wrong:'错题重练'};
const LETTERS='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const PATCH_POS5=[[98,53],[125,77],[103,94],[142,107],[115,122]];
const PATCH_POS10=[[100,52],[83,70],[125,77],[103,94],[142,107],[80,100],[115,122],[132,131],[152,136],[160,117]];
let session=null;
let writeChain=Promise.resolve();

const q=(root,sel)=>root.querySelector(sel);
const qa=(root,sel)=>Array.from(root.querySelectorAll(sel));
// 手机练习室：切题/看反馈后把目标滚回视口（配合 CSS scroll-margin-top 避开吸顶栏与吸底操作条）。
function narrowScreen(){try{return typeof matchMedia==='function'&&matchMedia('(max-width:940px)').matches}catch{return false}}
function revealOnNarrow(el,block){
 if(!el||!narrowScreen())return;
 try{el.scrollIntoView({block:block||'nearest',behavior:'auto'})}catch{}
}

function esc(v){
 return String(v==null?'':v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function stemHtml(text){
 return esc(text).replace(/_{3,}/g,'<span class="blank" role="img" aria-label="'+h(t('空格'))+'"></span>');
}
function pad2(n){return String(n).padStart(2,'0');}
function fmtClock(sec){
 const s=Math.max(0,Math.ceil(sec));
 return pad2(Math.floor(s/60))+':'+pad2(s%60);
}
function letterFor(k){return LETTERS[k]||'?';}
function fmtType(item){return formatName(item);}

function roomPractice(a){
 if(!a||!Array.isArray(a.items)||!a.items.length)return false;
 if(!ROOM_MODES.has(a.mode)||a.compass)return false;
 return a.items.every(s=>s&&SUPPORTED.has(s.format)&&s.q&&s.p);
}
function stateFor(a){
 const n=a.items.length;
 if(a.mode==='mix')return {index:0,answers:new Array(n).fill(null),results:new Array(n).fill(null),summary:false};
 if(a.mode==='mock')return {index:0,answers:new Array(n).fill(null),flagged:new Set(),finished:false,results:null,autoSubmit:false,used:0};
 // firstPass：每张工单的"首答即过"记录，只在第一次核对时落笔、"再试一次"不许改写。
 // 本室收束时全部工单终局已补（nextOpenAfter 只剩全对才触发 showDone），若按终局算
 // 连对链恒等于满额、纯属注水——所以补帆坞的连对链按【首答】口径（design D6
 // open question：纳入，语义为首答连过）。
 return {view:'work',index:0,answers:new Array(n).fill(null),results:new Array(n).fill(null),firstPass:new Array(n).fill(null)};
}
function goHome(a){
 navigate(a.returnTo||(a.c&&a.c.id?'atlas/'+a.c.id:'home'));
}
function setRoomTitle(a){
 document.title=[a.c&&a.c.name,a.mode&&t(MODE_LABEL[a.mode]),t('知屿行舟')].filter(Boolean).join(' · ');
}

/* ---- shared answer helpers ---- */
function rightValues(item){
 const list=typeof answerList==='function'?answerList(item.q):[];
 return (container(list)||[]).map(v=>String(v==null?'':v));
}
function container(v){return Array.isArray(v)?v:(v==null?[]:[v]);}
function correctText(item){
 const v=rightValues(item);
 return v.length?v.join('、'):(typeof keyOf==='function'?keyOf(item):'');
}
function hasAnswer(item,answer){
 if(item.format==='choice')return Number.isInteger(answer)&&answer>=0&&answer<(item.choices||[]).length;
 if(item.format==='multi')return Array.isArray(answer)&&answer.length>0;
 return String(answer==null?'':answer).trim()!=='';
}
function optionSelected(item,answer,k){
 if(item.format==='multi')return Array.isArray(answer)&&answer.includes(k);
 return answer===k;
}
function attemptRaw(item,answer){
 if(!hasAnswer(item,answer))return '';
 if(item.format==='choice')return item.choices[answer];
 if(item.format==='multi'){
  return Array.from(answer).sort((a,b)=>a-b).map(k=>item.choices[k]).join('、');
 }
 return String(answer==null?'':answer).trim();
}
function attemptPrettyMix(item,answer){
 if(!hasAnswer(item,answer))return '';
 if(item.format==='choice')return letterFor(answer)+' · '+item.choices[answer];
 if(item.format==='multi'){
  const idx=Array.from(answer).sort((a,b)=>a-b);
  return idx.map(k=>letterFor(k)).join('、')+' · '+idx.map(k=>item.choices[k]).join('、');
 }
 return String(answer);
}
function attemptPrettyChoice(item,answer){
 if(!hasAnswer(item,answer))return '';
 if(item.format==='choice')return letterFor(answer)+' · '+item.choices[answer];
 if(item.format==='multi'){
  const idx=Array.from(answer).sort((a,b)=>a-b);
  return idx.map(k=>letterFor(k)).join('、')+' · '+idx.map(k=>item.choices[k]).join('、');
 }
 return String(answer).trim();
}
function isCorrect(item,answer){
 if(!hasAnswer(item,answer))return false;
 if(item.format==='choice'){
  const right=rightValues(item);
  return right.length>0&&item.choices[answer]===right[0];
 }
 if(item.format==='multi'){
  const right=Array.from(new Set(rightValues(item))).sort();
  const got=Array.from(new Set(answer.map(k=>item.choices[k]).filter(Boolean))).sort();
  return got.length===right.length&&got.every((v,i)=>v===right[i]);
 }
 const right=rightValues(item);
 const expected=right.length?right.join('、'):(typeof keyOf==='function'?keyOf(item):'');
 return normalizeAnswer(String(answer))===normalizeAnswer(expected);
}
function resultFor(item,answer,skip){
 if(skip||!hasAnswer(item,answer))return {ok:false,attempt:'',skipped:true};
 return {ok:isCorrect(item,answer),attempt:attemptRaw(item,answer),skipped:false};
}
function queueMark(a,item,result,after){
 writeChain=writeChain.then(async()=>{
  try{
   await mark(a.c,item.p,!!result.ok,result.attempt||'',a.mode,item.q&&item.q.id!=null?item.q.id:null);
  }catch(err){
   console.warn('practice review save failed',err);
  }
  if(typeof after==='function'){
   try{after();}catch(err){console.warn(err);}
  }
 });
}

function bindHome(ctx,before){
 ctx.root.addEventListener('click',e=>{
  const home=e.target.closest('[data-pr-home]');
  if(!home)return;
  e.preventDefault();
  if(typeof before==='function'&&before()===false)return;
  goHome(ctx.practice);
 });
}
function bindSkip(ctx,target){
 ctx.root.addEventListener('click',e=>{
  const link=e.target.closest('[data-pr-skip]');
  if(!link)return;
  e.preventDefault();
  const el=q(ctx.root,target);
  if(!el)return;
  el.scrollIntoView({block:'start'});
  el.focus({preventScroll:true});
 });
}

/* ---- public entry points ---- */
function practiceRoomView(){
 return roomPractice(practice)?'<div id="pr-room"></div>':'';
}

function practiceRoomMount(){
 const host=document.getElementById('pr-room');
 if(session&&typeof session.stopTimer==='function')session.stopTimer();
 if(!host||!roomPractice(practice))return;
 if(!session||session.practice!==practice||session.mode!==practice.mode){
  session={practice,mode:practice.mode,state:stateFor(practice)};
 }
 session.host=host;
 const shadow=host.shadowRoot||host.attachShadow({mode:'open'});
 shadow.innerHTML='<link rel="stylesheet" href="practice-'+practice.mode+'.css"><div class="pr-stage" data-pr-mode="'+practice.mode+'">'+(TPL[practice.mode]||'')+'</div>';
 window.RouteAssets?.styleShadow(host,shadow,'practice-'+practice.mode+'.css');
 session.shadow=shadow;
 session.root=q(shadow,'.pr-stage');
 session.stopTimer=null;
 if(!session.root)return;
 setRoomTitle(practice);
 if(practice.mode==='mix')setupMix(session);
 else if(practice.mode==='mock')setupMock(session);
 else if(practice.mode==='wrong')setupWrong(session);
}

/* ---- 综合练习 · 潮汐练台 ---- */
function setupMix(ctx){
 const a=ctx.practice,st=ctx.state,root=ctx.root,items=a.items;
 ctx.stopTimer=null;
 const sheet=q(root,'#sheetContent'),gauge=q(root,'#gauge');
 const answeredCount=q(root,'#answeredCount'),answeredUnit=q(root,'.answered span');
 const positionText=q(root,'#positionText'),gaugeStatus=q(root,'#gaugeStatus');
 const topCourse=q(root,'#topCourse'),topTotal=q(root,'#topTotal'),metaCourse=q(root,'#metaCourse'),metaRhythm=q(root,'#metaRhythm');
 const lede=q(root,'.console-lede');

 topCourse.textContent=a.c.name;
 topTotal.textContent=t('{n} 个考点',{n:(a.c.points?.length||0)});
 metaCourse.textContent=a.c.name+t(' · 全课程');
 metaRhythm.textContent=t('{n} 题 · 不限时',{n:items.length});
 if(lede)lede.innerHTML=h(t('{n} 道题，边答边对读。',{n:items.length}))+'<br>'+h(t('把还没站稳的地方，留在这片水面。'));

 function statusOf(result,index){
  if(result)return result.skipped?'skipped':result.ok?'correct':'wrong';
  if(!st.summary&&index===st.index)return 'active';
  return 'todo';
 }
 function buildGauge(){
  gauge.innerHTML=items.map((it,i)=>
   '<li class="gmark" data-index="'+i+'" data-state="todo">'+
    '<span class="gdot" aria-hidden="true">'+pad2(i+1)+'</span>'+
    '<span class="gtitle">'+esc(it.p.title||t('未命名考点'))+'</span>'+
    '<span class="gstate" aria-hidden="true"></span>'+
   '</li>'
  ).join('');
 }
 function updateGauge(){
  const answered=st.results.filter(Boolean).length;
  const correct=st.results.filter(r=>r&&r.ok).length;
  answeredCount.textContent=pad2(answered);
  if(answeredUnit)answeredUnit.textContent=t('/ {n} 已答',{n:items.length});
  qa(gauge,'.gmark').forEach(row=>{
   const i=Number(row.dataset.index),r=st.results[i],s=statusOf(r,i);
   row.dataset.state=s;
   const stateEl=q(row,'.gstate');
   stateEl.textContent=r?(r.skipped?'—':r.ok?'✓':'×'):(s==='active'?'●':'');
  });
  if(st.summary){
   positionText.textContent=t('本轮完成');
   gaugeStatus.textContent=t('{correct} / {total} 题答对',{correct,total:items.length});
  }else{
   positionText.innerHTML=t('第 {index} / {total} 题',{index:'<b>'+pad2(st.index+1)+'</b>',total:pad2(items.length)});
   gaugeStatus.textContent=st.results[st.index]?t('已核对'):t('正在作答');
  }
 }
 function mixCorrect(item){
  const right=rightValues(item);
  if(item.format==='choice'){
   const k=(item.choices||[]).indexOf(right[0]);
   return k>=0?letterFor(k)+' · '+right[0]:correctText(item);
  }
  if(item.format==='multi'){
   const ks=right.map(v=>(item.choices||[]).indexOf(v)).filter(k=>k>=0);
   return (ks.length?ks.map(letterFor).join('、')+' · ':'')+correctText(item);
  }
  return correctText(item);
 }
 function renderQuestion(focus){
  if(st.summary){renderSummary(focus);return;}
  const item=items[st.index],answer=st.answers[st.index],result=st.results[st.index];
  const revealed=Boolean(result),isLast=st.index===items.length-1;
  const rights=rightValues(item),rightSet=new Set(rights);
  const correctIndex=item.format==='choice'?(item.choices||[]).indexOf(rights[0]):-1;
  let body='';
  if(item.format==='fill'){
   body='<label class="fill-label" for="fillInput">'+h(t('把空缺补上'))+'</label>'+
    '<div class="fill-wrap"><input id="fillInput" class="fill-input" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="'+h(t('写下空缺处的词'))+'" aria-label="'+h(t('填写答案'))+'" value="'+esc(answer==null?'':answer)+'"'+(revealed?' disabled':'')+'></div>';
  }else{
   const choices=(item.choices||[]).map((text,k)=>{
    const on=optionSelected(item,answer,k);
    let cls='choice';
    if(!revealed&&on)cls+=' selected';
    if(revealed){
     const right=item.format==='multi'?rightSet.has(text):(k===correctIndex);
     if(right)cls+=' correct';
     else if(on)cls+=' wrong';
    }
    return '<button type="button" class="'+cls+'" data-choice="'+k+'" '+(revealed?'disabled ':'')+
     'aria-pressed="'+(on?'true':'false')+'">'+
     '<span class="letter" aria-hidden="true"><i>'+letterFor(k)+'</i></span>'+
     '<span class="txt">'+esc(text)+'</span>'+
     '<span class="tick" aria-hidden="true">✓</span>'+
    '</button>';
   }).join('');
   body='<div class="choices" role="group" aria-label="'+h(t(item.format==='multi'?'答案选项，可多选':'答案选项'))+'">'+choices+'</div>';
  }

  let feedback='';
  if(revealed){
   const skipped=result.skipped,ok=result.ok;
   const verdict=skipped?t('这题先放着'):ok?t('答对了'):t('还差一点');
   const tone=skipped?'skipped':ok?'':'wrong';
   let attemptLine='';
   if(!ok&&!skipped){
    if(item.format==='fill')attemptLine=h(t('你写的是「{answer}」。',{answer:attemptPrettyMix(item,answer)}));
    else attemptLine=h(t('你选了 {answer}。',{answer:attemptPrettyMix(item,answer)}));
   }
   const explain=item.q?.explanation||item.p?.body||'';
   feedback='<div class="feedback '+tone+'" id="feedback" tabindex="-1" aria-live="polite">'+
    '<div class="verdict">'+h(verdict)+'</div>'+
    '<p class="correct-line">'+h(t('正确答案'))+'　<b>'+esc(mixCorrect(item))+'</b></p>'+
    (attemptLine?'<p class="explain">'+attemptLine+'</p>':'')+
    (explain?'<p class="explain">'+esc(explain)+'</p>':'')+
   '</div>';
  }

  const actions=revealed
   ? '<button type="button" class="btn primary" data-mix="next">'+h(isLast?t('查看本轮结果'):t('下一题'))+'</button>'
   : '<button type="button" class="btn quiet" data-mix="skip">'+h(t('不会'))+'</button>'+
     '<button type="button" class="btn primary" id="submitBtn" data-mix="submit"'+(hasAnswer(item,answer)?'':' disabled')+'>'+h(t('提交答案'))+'</button>';
  const hint=revealed
   ? t('已核对本题；看完解析后继续。')
   : item.format==='multi'?t('选出所有正确项后提交；也可以直接看解析。')
   : item.format==='fill'?t('填入答案后提交；也可以直接看解析。')
   : t('选出答案后提交；也可以直接看解析。');

  sheet.innerHTML=
   '<div class="sheet-top">'+
    '<span class="q-kind">'+h(t(fmtType(item)))+'</span>'+
    '<span class="q-section">'+esc(item.p.section||'')+'</span>'+
    '<span class="q-of">'+h(t('第 {index} / {total} 题',{index:st.index+1,total:items.length}))+'</span>'+
   '</div>'+
   '<div class="q-meta"><span>'+esc(item.p.title||t('未命名考点'))+'</span><span class="slash" aria-hidden="true">/</span><span>'+h(t('从真实考点中抽取'))+'</span></div>'+
   '<div class="q-head"><div><h2 class="q-stem" id="qStem" tabindex="-1">'+stemHtml(questionWord(item))+'</h2></div>'+
    '<div class="q-number" aria-hidden="true">'+pad2(st.index+1)+'</div></div>'+
   body+feedback+
   '<div class="sheet-actions">'+actions+'</div>'+
   '<p class="sheet-hint" id="sheetHint">'+h(hint)+'</p>';

  if(focus==='feedback'){
   const fb=q(sheet,'#feedback');if(fb){fb.focus();revealOnNarrow(fb,'center');}
  }else if(focus==='stem'){
   const stem=q(sheet,'#qStem');if(stem){stem.focus({preventScroll:true});revealOnNarrow(stem,'nearest');}
  }
  updateGauge();
 }

 function renderSummary(focus){
  const total=items.length;
  const correct=st.results.filter(r=>r&&r.ok).length;
  const wrong=st.results.filter(r=>r&&!r.ok&&!r.skipped).length;
  const skipped=st.results.filter(r=>r&&r.skipped).length;
  const rows=items.map((it,i)=>{
   const r=st.results[i]||{ok:false,skipped:true};
   const cls=r.skipped?'skipped':r.ok?'correct':'wrong';
   const mark=r.skipped?'—':r.ok?'✓':'×';
   const note=r.skipped?t('未作答'):r.ok?t('答对'):t('答错');
   return '<li class="summary-row '+cls+'">'+
    '<span class="st" aria-hidden="true">'+mark+'</span>'+
    '<span>'+esc(it.p.title||t('未命名考点'))+'</span>'+
    '<span class="ans">'+h(note)+'</span>'+
   '</li>';
  }).join('');
  sheet.innerHTML=
   '<div class="summary-head">'+
    '<p class="summary-kicker">'+h(t('综合练习 · 本轮收束'))+'</p>'+
    '<h2 class="summary-title" tabindex="-1" id="summaryTitle">'+h(t('这一轮，走完了。'))+'</h2>'+
    '<p class="summary-sub">'+esc(a.c.name)+h(t(' · {total} 题 · 即时核对',{total}))+'</p>'+
    '<div class="score-line"><b>'+correct+'</b><span>'+h(t('/ {total} 题答对',{total}))+'<br>'+h(t('答错 {wrong} 题　未答 {skipped} 题',{wrong,skipped}))+'</span></div>'+
    streakLineHtml(st.results,'summary-sub')+/* 潮汐练台收束（D6）：未答位为 null，天然算断点 */
    '<ol class="summary-list" aria-label="'+h(t('本轮逐题回顾'))+'">'+rows+'</ol>'+
   '</div>'+
   '<div class="sheet-actions">'+
    '<button type="button" class="btn quiet" data-pr-home>'+h(t('退出本轮'))+'</button>'+
    '<button type="button" class="btn primary" data-mix="again">'+h(t('再练一轮'))+'</button>'+
   '</div>';
  if(focus){
   const title=q(sheet,'#summaryTitle');if(title){title.focus({preventScroll:true});revealOnNarrow(title,'nearest');}
  }
  updateGauge();
 }

 function pick(k){
  if(st.summary)return;
  const item=items[st.index];
  if(st.results[st.index])return;
  if(item.format==='fill')return;
  if(item.format==='multi'){
   const cur=Array.isArray(st.answers[st.index])?[...st.answers[st.index]]:[];
   const at=cur.indexOf(k);
   if(at>=0)cur.splice(at,1);else cur.push(k);
   cur.sort((x,y)=>x-y);
   st.answers[st.index]=cur.length?cur:null;
  }else{
   st.answers[st.index]=k;
  }
  qa(sheet,'.choice[data-choice]').forEach(btn=>{
   const on=optionSelected(item,st.answers[st.index],Number(btn.dataset.choice));
   btn.classList.toggle('selected',on);
   btn.setAttribute('aria-pressed',on?'true':'false');
  });
  const submit=q(sheet,'#submitBtn');
  if(submit)submit.disabled=!hasAnswer(item,st.answers[st.index]);
 }
 function submitNow(){
  if(st.summary||st.results[st.index])return;
  const item=items[st.index];
  if(!hasAnswer(item,st.answers[st.index])){
   const hint=q(sheet,'#sheetHint');
   if(hint)hint.textContent=item.format==='fill'?t('先填写答案，再提交；也可以点左侧的「不会」。'):t('先选出答案，再提交；也可以点左侧的「不会」。');
   return;
  }
  const result=resultFor(item,st.answers[st.index],false);
  st.results[st.index]=result;
  queueMark(a,item,result);
  renderQuestion('feedback');
 }
 function skipNow(){
  if(st.summary||st.results[st.index])return;
  const item=items[st.index];
  const result={ok:false,attempt:'',skipped:true};
  st.results[st.index]=result;
  queueMark(a,item,result);
  renderQuestion('feedback');
 }
 function nextNow(){
  if(!st.summary&&!st.results[st.index])return;
  if(st.index>=items.length-1){
   st.summary=true;
   a.end=true;
   a.results=items.map((it,i)=>({...it,...(st.results[i]||{ok:false,attempt:'',skipped:true})}));
   renderSummary(true);
   return;
  }
  st.index+=1;
  renderQuestion('stem');
 }

 sheet.addEventListener('click',e=>{
  const choice=e.target.closest('.choice[data-choice]');
  if(choice){pick(Number(choice.dataset.choice));return;}
  const act=e.target.closest('[data-mix]');
  if(!act)return;
  const name=act.dataset.mix;
  if(name==='submit')submitNow();
  else if(name==='skip')skipNow();
  else if(name==='next')nextNow();
  else if(name==='again')withStudyLoad(act,()=>launchStudy(a.c,'mix'));
 });
 sheet.addEventListener('input',e=>{
  if(e.target.id!=='fillInput')return;
  st.answers[st.index]=e.target.value;
  const submit=q(sheet,'#submitBtn');
  if(submit)submit.disabled=!hasAnswer(items[st.index],st.answers[st.index]);
 });
 sheet.addEventListener('keydown',e=>{
  if(e.target.id==='fillInput'&&e.key==='Enter'){
   e.preventDefault();
   submitNow();
  }
 });
 bindHome(ctx);
 bindSkip(ctx,'#question-area');
 buildGauge();
 updateGauge();
 if(st.summary)renderSummary(false);else renderQuestion('');
}

/* ---- 限时测验 · 一炷香 ---- */
function setupMock(ctx){
 const a=ctx.practice,st=ctx.state,root=ctx.root,items=a.items;
 const myHost=ctx.host;
 const layout=q(root,'#examLayout'),paperMain=q(root,'#paperMain'),grid=q(root,'#answerGrid');
 const clock=q(root,'#clock'),fuel=q(root,'#fuel'),stick=q(root,'#stick'),incense=q(root,'#incense');
 const result=q(root,'#result'),handinTop=q(root,'#handinTop'),dialog=q(root,'#handinDialog');
 const headMeta=q(root,'#headMeta'),clockNote=q(root,'#clockNote'),answeredSoFar=q(root,'#answeredSoFar');
 const flagBtn=q(root,'#flagBtn'),prevBtn=q(root,'#prevBtn'),nextBtn=q(root,'#nextBtn');
 const dialogBack=q(root,'#dialogBack'),dialogConfirm=q(root,'#dialogConfirm'),dialogCopy=q(root,'#handinCopy'),dialogTitle=q(root,'#handinTitle');
 const dialogNote=q(dialog,'.modal-note');
 const totalSec=items.length*60;
 let timerId=null,dialogKind='submit',dialogReturn=null;
 function stopTimer(){if(timerId!==null){clearInterval(timerId);timerId=null;}}
 ctx.stopTimer=stopTimer;

 headMeta.textContent=[a.c.name,t('{n} 题',{n:items.length}),t('{n} 分钟',{n:Math.round(totalSec/60)})].join(' · ');

 function answeredCount(){
  return items.reduce((n,it,i)=>n+(hasAnswer(it,st.answers[i])?1:0),0);
 }
 function paintGrid(){
  qa(grid,'.qcell').forEach(cell=>{
   const i=Number(cell.dataset.goto);
   const answered=hasAnswer(items[i],st.answers[i]),flagged=st.flagged.has(i);
   cell.classList.toggle('answered',answered);
   cell.classList.toggle('flagged',flagged);
   if(i===st.index)cell.setAttribute('aria-current','step');else cell.removeAttribute('aria-current');
   cell.setAttribute('aria-label',t('第 {n} 题，',{n:i+1})+(answered?t('已作答'):t('未作答'))+(flagged?t('，已标记'):''));
  });
  answeredSoFar.textContent=t('已答 {done} / {total}',{done:answeredCount(),total:items.length});
 }
 function buildGrid(){
  grid.innerHTML=items.map((it,i)=>
   '<button type="button" class="qcell" data-goto="'+i+'" aria-label="'+h(t('第 {n} 题，',{n:i+1})+t('未作答'))+'">'+(i+1)+'</button>'
  ).join('');
 }
 function questionHtml(item,index){
  const answer=st.answers[index];
  let body='';
  if(item.format==='fill'){
   body='<label class="fill-label" for="mockFillInput">'+h(t('把空缺补上'))+'</label>'+
    '<div class="fill-wrap"><input id="mockFillInput" class="fill-input" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="'+h(t('写下空缺处的词'))+'" aria-label="'+h(t('填写答案'))+'" value="'+esc(answer==null?'':answer)+'"></div>';
  }else{
   body='<div class="opts" role="group" aria-label="'+h(t(item.format==='multi'?'答案选项，可多选':'答案选项'))+'">'+
    (item.choices||[]).map((text,k)=>{
     const on=optionSelected(item,answer,k);
     return '<button type="button" class="opt'+(on?' selected':'')+'" data-opt="'+k+'" aria-pressed="'+(on?'true':'false')+'">'+
      '<span class="key" aria-hidden="true">'+letterFor(k)+'</span>'+
      '<span class="txt">'+esc(text)+'</span>'+
     '</button>';
    }).join('')+'</div>';
  }
  const extra=item.format==='multi'?'<span class="diamond"></span><span>'+h(t('多项选择'))+'</span>':'';
  return '<div class="paper-kicker">'+
    '<span class="subject">'+esc(a.c.name)+' · '+esc(item.p.section||'')+'</span>'+
    '<span class="of">'+h(t('第 {index} / {total} 题',{index:pad2(index+1),total:pad2(items.length)}))+'</span>'+
   '</div>'+
   '<div class="q-meta" aria-hidden="true"><span class="diamond"></span><span>'+h(t(fmtType(item)))+'</span>'+extra+'<span class="diamond"></span><span>'+h(t('题号 {n}',{n:pad2(index+1)}))+'</span></div>'+
   '<h2 class="q-stem" id="paperStemArea" tabindex="-1">'+stemHtml(questionWord(item))+'</h2>'+
   body+'<p class="exam-note">'+h(t('交卷前不显示答案。可先标记，再回到任意一题检查。'))+'</p>';
 }
 function renderPaper(focus){
  const item=items[st.index];
  paperMain.innerHTML=questionHtml(item,st.index);
  flagBtn.setAttribute('aria-pressed',st.flagged.has(st.index)?'true':'false');
  prevBtn.disabled=st.index===0;
  nextBtn.disabled=st.index===items.length-1;
  paintGrid();
  if(focus){
   const stem=q(paperMain,'#paperStemArea');
   if(stem){stem.focus({preventScroll:true});revealOnNarrow(stem,'nearest');}
  }
 }
 function tick(){
  if(st.finished)return;
  if(!myHost.isConnected){stopTimer();return;}
  const leftMs=a.deadline-Date.now();
  const remaining=Math.max(0,Math.ceil(leftMs/1000));
  clock.textContent=fmtClock(remaining);
  clock.classList.toggle('urgent',remaining<=60);
  const ratio=Math.max(0,Math.min(1,leftMs/(totalSec*1000)));
  fuel.style.width=(ratio*100)+'%';
  stick.style.height=(180*ratio)+'px';
  incense.classList.toggle('out',ratio<=0);
  if(leftMs<=0)finishExam(true);
 }
 function setQuestion(next){
  if(st.finished)return;
  st.index=Math.max(0,Math.min(items.length-1,next));
  renderPaper(true);
 }
 function chooseOption(k){
  if(st.finished)return;
  const item=items[st.index];
  if(item.format==='choice'){
   st.answers[st.index]=k;
  }else if(item.format==='multi'){
   const cur=Array.isArray(st.answers[st.index])?[...st.answers[st.index]]:[];
   const at=cur.indexOf(k);
   if(at>=0)cur.splice(at,1);else cur.push(k);
   cur.sort((x,y)=>x-y);
   st.answers[st.index]=cur.length?cur:null;
  }
  qa(paperMain,'.opt[data-opt]').forEach(btn=>{
   const on=optionSelected(item,st.answers[st.index],Number(btn.dataset.opt));
   btn.classList.toggle('selected',on);
   btn.setAttribute('aria-pressed',on?'true':'false');
  });
  paintGrid();
 }
 function toggleFlag(){
  if(st.finished)return;
  if(st.flagged.has(st.index))st.flagged.delete(st.index);else st.flagged.add(st.index);
  flagBtn.setAttribute('aria-pressed',st.flagged.has(st.index)?'true':'false');
  paintGrid();
 }
 function openDialog(kind){
  if(st.finished)return;
  dialogKind=kind;
  if(kind==='submit'){
   const blank=items.length-answeredCount();
   dialogTitle.textContent=t('现在交卷？');
   dialogCopy.textContent=blank>0
    ? t('还有 {n} 题未作答。交卷后按已作答题目判分，未答题按未答计。',{n:blank})
    : t('全部 {n} 题都已作答，可以交卷。',{n:items.length});
   dialogNote.textContent=t('交卷后统一显示正误与正确答案，并把本轮作答写入学习记录。');
   dialogBack.textContent=t('继续检查');
   dialogConfirm.textContent=t('确认交卷');
  }else{
   dialogTitle.textContent=t('退出本场测验？');
   dialogCopy.textContent=t('退出后，本场尚未交卷的作答不会保存，也不会写入学习记录。');
   dialogNote.textContent=t('如果只是暂时离开，可以选择“继续作答”。');
   dialogBack.textContent=t('继续作答');
   dialogConfirm.textContent=t('退出测验');
  }
  if(!dialog.open)dialogReturn=document.activeElement&&document.activeElement!==document.body&&typeof document.activeElement.focus==='function'?document.activeElement:null;
  if(dialog.open)dialog.close();
  dialog.showModal();
 }
 function finishExam(autoSubmit){
  if(st.finished)return;
  st.finished=true;
  st.autoSubmit=!!autoSubmit;
  stopTimer();
  if(dialog.open){dialogReturn=null;dialog.close();}
  const now=Date.now(),leftMs=Math.max(0,a.deadline-now);
  st.used=Math.max(0,Math.min(totalSec,totalSec-Math.ceil(leftMs/1000)));
  const flat=[];
  st.results=items.map((item,index)=>{
   const answer=st.answers[index];
   const res=resultFor(item,answer,false);
   flat.push({...item,...res});
   return res;
  });
  a.results=flat;
  a.end=true;
  items.forEach((item,index)=>queueMark(a,item,st.results[index]));
  showResult();
 }
 function showResult(){
  const score=st.results.filter(r=>r&&r.ok).length;
  const answered=answeredCount();
  const rows=items.map((item,index)=>{
   const answer=st.answers[index],res=st.results[index]||{ok:false};
   const has=hasAnswer(item,answer),ok=!!res.ok;
   const cls=ok?'correct':has?'wrong':'unanswered';
   const mark=ok?'✓':has?'×':'—';
   const your=has?attemptPrettyChoice(item,answer):t('未作答');
   return '<li class="result-row '+cls+'">'+
    '<span class="mark" aria-hidden="true">'+mark+'</span>'+
    '<span><span class="rt">'+esc(item.p.title||t('未命名考点'))+' · '+esc(item.p.section||'')+'</span>'+
    '<span class="ra">'+h(ok?t('答对'):t('正确答案'))+'　<b>'+esc(correctText(item))+'</b>'+(has?'　'+h(t('你的答案：'))+esc(your):'')+'</span></span>'+
    '<span class="rc">'+h(!has?t('未答'):ok?t('答对'):t('答错'))+'</span>'+
   '</li>';
  }).join('');
  result.innerHTML=
   '<article class="result-card">'+
    '<div class="result-top">'+
     '<div><p class="result-kicker">'+esc(a.c.name)+h(t(' · 限时测验'))+'</p>'+
     '<h2 class="result-title" tabindex="-1">'+h(t('这一炷香，燃到了尽头。'))+'</h2>'+
     '<p class="result-sub">'+h(st.autoSubmit?t('时间到，本场已自动交卷。'):t('本场已交卷。'))+h(t(' 用时 {time}。',{time:fmtClock(st.used)}))+'</p></div>'+
     '<span class="stamp" aria-label="'+h(t('已交卷'))+'">'+h(t('已'))+'<br>'+h(t('交卷'))+'</span>'+
    '</div>'+
    '<div class="result-score"><b>'+score+'</b><span>'+h(t('/ {total} 题答对',{total:items.length}))+'<br>'+h(t('已答 {done} 题　未答 {left} 题',{done:answered,left:items.length-answered}))+'</span></div>'+
    streakLineHtml(st.results,'result-sub')+/* 一炷香收束（D6）：未答题 ok=false，算断点不注水 */
    '<ol class="result-list" aria-label="'+h(t('逐题结果'))+'">'+rows+'</ol>'+
    '<p class="result-note">'+h(t('本轮作答已提交，并按题写入学习记录。'))+'</p>'+
    '<div class="result-actions"><button type="button" class="btn ink" data-pr-home>'+h(t('退出测验'))+'</button><button type="button" class="btn red" data-mock-again>'+h(t('再考一次'))+'</button></div>'+
   '</article>';
  layout.hidden=true;
  handinTop.hidden=true;
  result.hidden=false;
  clockNote.textContent=st.autoSubmit?t('时间到，已自动交卷。'):t('已交卷。');
  window.scrollTo(0,0);
  const title=q(result,'.result-title');
  if(title)title.focus({preventScroll:true});
 }
 function beforeHome(){
  if(st.finished)return true;
  if(Date.now()>=a.deadline){finishExam(true);return false;}
  openDialog('exit');
  return false;
 }

 grid.addEventListener('click',e=>{
  const cell=e.target.closest('[data-goto]');
  if(cell)setQuestion(Number(cell.dataset.goto));
 });
 paperMain.addEventListener('click',e=>{
  const opt=e.target.closest('.opt[data-opt]');
  if(opt)chooseOption(Number(opt.dataset.opt));
 });
 paperMain.addEventListener('input',e=>{
  if(e.target.id!=='mockFillInput'||st.finished)return;
  st.answers[st.index]=e.target.value;
  paintGrid();
 });
 prevBtn.addEventListener('click',()=>setQuestion(st.index-1));
 nextBtn.addEventListener('click',()=>setQuestion(st.index+1));
 flagBtn.addEventListener('click',toggleFlag);
 handinTop.addEventListener('click',()=>openDialog('submit'));
 dialogBack.addEventListener('click',()=>dialog.close());
 dialogConfirm.addEventListener('click',()=>{
  if(dialogKind==='exit'){
   stopTimer();
   dialogReturn=null;
   dialog.close();
   goHome(a);
  }else{
   dialogReturn=null;
   dialog.close();
   finishExam(false);
  }
 });
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 dialog.addEventListener('keydown',e=>{if(typeof trapFocusIn==='function')trapFocusIn(dialog,e)});
 dialog.addEventListener('close',()=>{
  const back=dialogReturn;dialogReturn=null;
  const active=document.activeElement;
  if(back&&back.isConnected!==false&&typeof back.focus==='function'&&(!active||active===document.body||dialog.contains(active))){
   try{back.focus({preventScroll:true})}catch{}
  }
 });
 result.addEventListener('click',e=>{
  const again=e.target.closest('[data-mock-again]');
  if(again)withStudyLoad(again,()=>launchStudy(a.c,'mock'));
 });
 bindHome(ctx,beforeHome);

 if(st.finished){
  st.results=st.results||[];
  showResult();
  return;
 }
 buildGrid();
 renderPaper(true);
 tick();
 timerId=setInterval(tick,250);
}

/* ---- 错题重练 · 补帆坞 ---- */
function setupWrong(ctx){
 const a=ctx.practice,st=ctx.state,root=ctx.root,items=a.items;
 ctx.stopTimer=null;
 const rack=q(root,'#ticketRack'),workorder=q(root,'#workorder'),workArea=q(root,'#workArea'),doneView=q(root,'#doneView');
 const topCourse=q(root,'#topCourse'),heroCourse=q(root,'#heroCourse'),heroMeta=q(root,'#heroMeta');
 const solveCount=q(root,'#solveCount'),patchHost=q(root,'#sailPatches');
 const total=items.length;
 const shortId=String(a.c.id||'').slice(0,4);

 topCourse.textContent=a.c.name;
 heroCourse.textContent=a.c.name;
 heroMeta.textContent=t('课程编号 {id} · {total} 道当前错题',{id:shortId,total});

 function solvedCount(){return st.results.filter(r=>r&&r.ok).length;}
 function canCheck(){return hasAnswer(items[st.index],st.answers[st.index]);}
 function nextOpenAfter(from){
  for(let step=1;step<items.length;step++){
   const i=(from+step)%items.length;
   if(!st.results[i]||!st.results[i].ok)return i;
  }
  return -1;
 }
 function buildTickets(){
  rack.innerHTML=items.map((item,i)=>{
   const r=st.results[i];
   const status=r?(r.ok?t('已补'):t('还漏着')):t('待补');
   const miss=Number(item.p.track?.miss)||0;
   return '<button type="button" class="repair-ticket" data-ticket="'+i+'" aria-label="'+esc(item.p.title||t('未命名考点'))+t('，')+h(status)+'">'+
    '<span class="tno" aria-hidden="true">'+pad2(i+1)+'</span>'+
    '<span class="tmain"><b>'+esc(item.p.title||t('未命名考点'))+'</b><small>'+h(t(fmtType(item)))+h(t(' · 已错 {n} 次',{n:miss}))+'</small></span>'+
    '<span class="tstate">'+h(status)+'</span>'+
   '</button>';
  }).join('');
  paintTickets();
 }
 function paintTickets(){
  qa(rack,'.repair-ticket').forEach(btn=>{
   const i=Number(btn.dataset.ticket),r=st.results[i];
   const active=st.view==='work'&&i===st.index;
   const status=r?(r.ok?t('已补'):t('还漏着')):t('待补');
   const stamp=q(btn,'.tstate');
   if(stamp)stamp.textContent=status;
   btn.setAttribute('aria-label',(items[i]?.p?.title||t('未命名考点'))+t('，')+status);
   btn.classList.toggle('is-active',active);
   btn.classList.toggle('is-solved',Boolean(r&&r.ok));
   btn.classList.toggle('is-missed',Boolean(r&&!r.ok));
   if(active)btn.setAttribute('aria-current','step');else btn.removeAttribute('aria-current');
   btn.disabled=st.view!=='work';
  });
 }
 function patchLayout(){
  return total<=5?{pos:PATCH_POS5.slice(0,Math.min(total,5)),r:11}:{pos:PATCH_POS10.slice(0,Math.min(total,10)),r:8};
 }
 function buildPatches(){
  const lay=patchLayout(),pos=lay.pos;
  patchHost.innerHTML=pos.map((p,i)=>
   '<g class="patch" data-patch="'+i+'" transform="translate('+p[0]+' '+p[1]+')">'+
    '<circle r="'+lay.r+'"></circle>'+
    '<text text-anchor="middle" dominant-baseline="central" aria-hidden="true">'+(i+1)+'</text>'+
   '</g>'
  ).join('');
  paintPatches();
 }
 function paintPatches(){
  solveCount.textContent=solvedCount()+' / '+total;
  qa(patchHost,'.patch').forEach(g=>{
   const i=Number(g.dataset.patch),r=st.results[i];
   g.classList.toggle('done',Boolean(r&&r.ok));
   g.classList.toggle('missed',Boolean(r&&!r.ok));
   g.classList.toggle('active',st.view==='work'&&i===st.index);
  });
 }
 function optionsHtml(item,answer,res){
  const rights=rightValues(item),rightSet=new Set(rights);
  return '<div class="choice-grid" role="group" aria-label="'+h(t(item.format==='multi'?'答案选项，可多选':'答案选项'))+'">'+
   (item.choices||[]).map((text,k)=>{
    const on=optionSelected(item,answer,k);
    let cls='opt';
    if(on)cls+=' selected';
    if(res){
     if(item.format==='multi'?rightSet.has(text):(rights.length&&text===rights[0]))cls+=' correct';
     else if(on)cls+=' wrong';
    }
    return '<button type="button" class="'+cls+'" data-opt="'+k+'"'+(res?' disabled':'')+' aria-pressed="'+(on?'true':'false')+'">'+
     '<span class="key" aria-hidden="true">'+letterFor(k)+'</span>'+
     '<span class="txt">'+esc(text)+'</span>'+
    '</button>';
   }).join('')+'</div>';
 }
 function renderWorkOrder(focus){
  const item=items[st.index],answer=st.answers[st.index],res=st.results[st.index];
  const miss=Number(item.p.track?.miss)||0;
  let body='';
  if(item.format==='fill'){
   body='<label class="fill-label" for="fillInput">'+h(t('把空缺补上'))+'</label>'+
    '<div class="fill-wrap"><input id="fillInput" class="fill-input" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="'+h(t('写下空缺处的词'))+'" aria-label="'+h(t('填写答案'))+'" value="'+esc(answer==null?'':answer)+'"'+(res?' disabled':'')+'></div>';
  }else{
   body=optionsHtml(item,answer,res);
  }
  let feedback='';
  if(res){
   let attempt='';
   if(!res.ok){
    if(item.format==='fill')attempt='<p class="fb-line">'+h(t('这次你写的是「{answer}」。',{answer:res.attempt||attemptPrettyChoice(item,answer)}))+'</p>';
    else attempt='<p class="fb-line">'+h(t('这次你选的是 {answer}。',{answer:attemptPrettyChoice(item,answer)}))+'</p>';
   }
   const explain=item.q?.explanation||item.p?.body||'';
   feedback='<div class="wo-feedback '+(res.ok?'ok':'missed')+'" id="woFeedback" tabindex="-1" aria-live="polite">'+
    '<div class="fb-title">'+h(res.ok?t('补上了'):t('还漏着'))+'</div>'+
    '<p class="fb-line">'+h(t('正确答案'))+'　<b>'+esc(correctText(item))+'</b></p>'+
    (!res.ok?attempt:'')+
    (explain?'<p class="fb-explain">'+esc(explain)+'</p>':'')+
   '</div>';
  }
  let actions='';
  if(!res){
   actions='<button type="button" class="btn rust" data-act="check" id="checkBtn"'+(canCheck()?'':' disabled')+'>'+h(t('核对答案'))+'</button>';
  }else if(res.ok){
   const next=nextOpenAfter(st.index);
   actions='<button type="button" class="btn rust" data-act="next">'+h(next>=0?t('下一张'):t('查看本批结果'))+'</button>';
  }else{
   const next=nextOpenAfter(st.index);
   actions='<button type="button" class="btn outline" data-act="retry">'+h(t('再试一次'))+'</button>'+
    (next>=0?'<button type="button" class="btn rust" data-act="next">'+h(t('下一张'))+'</button>':'');
  }
  workorder.innerHTML=
   '<div class="wo-top">'+
    '<span class="wo-id"><span>'+h(t('修补单'))+'</span><b>'+h(t('第 {n} 号',{n:pad2(st.index+1)}))+'</b></span>'+
    '<span class="wo-kind">'+h(t(fmtType(item)))+'</span>'+
    (res?'<span class="wo-stamp '+(res.ok?'ok':'')+'">'+h(res.ok?t('已补'):t('还漏着'))+'</span>':'')+
   '</div>'+
   '<div class="wo-meta"><span>'+esc(item.p.section||'')+'</span><span class="dot" aria-hidden="true"></span><span class="wo-miss">'+h(t('已错 {n} 次',{n:miss}))+'</span></div>'+
   '<h2 class="wo-title" id="woTitle" tabindex="-1">'+esc(item.p.title||t('未命名考点'))+'</h2>'+
   '<p class="wo-prompt">'+stemHtml(questionWord(item))+'</p>'+
   body+feedback+
   '<div class="wo-actions">'+actions+'</div>';

  if(focus){
   if(focus==='feedback'){const fb=q(workorder,'#woFeedback');if(fb){fb.focus({preventScroll:true});revealOnNarrow(fb,'center');}}
   else if(focus==='input'){const inp=q(workorder,'#fillInput');if(inp){inp.focus({preventScroll:true});revealOnNarrow(inp,'nearest');}}
   else{const title=q(workorder,'#woTitle');if(title){title.focus({preventScroll:true});revealOnNarrow(title,'nearest');}}
  }
  paintTickets();
  paintPatches();
 }
 function pick(k){
  if(st.results[st.index]||st.view!=='work')return;
  const item=items[st.index];
  if(item.format==='fill')return;
  if(item.format==='multi'){
   const cur=Array.isArray(st.answers[st.index])?[...st.answers[st.index]]:[];
   const at=cur.indexOf(k);
   if(at>=0)cur.splice(at,1);else cur.push(k);
   cur.sort((x,y)=>x-y);
   st.answers[st.index]=cur.length?cur:null;
  }else{
   st.answers[st.index]=k;
  }
  qa(workorder,'.opt[data-opt]').forEach(btn=>{
   const on=optionSelected(item,st.answers[st.index],Number(btn.dataset.opt));
   btn.classList.toggle('selected',on);
   btn.setAttribute('aria-pressed',on?'true':'false');
  });
  const check=q(workorder,'#checkBtn');
  if(check)check.disabled=!canCheck();
 }
 function syncMiss(index){
  if(st.view!=='work')return;
  const item=items[index],miss=Number(item.p.track?.miss)||0;
  const ticket=q(rack,'[data-ticket="'+index+'"]');
  if(ticket){
   const small=q(ticket,'.tmain small');
   if(small)small.textContent=t(fmtType(item))+t(' · 已错 {n} 次',{n:miss});
  }
  if(index===st.index){
   const label=q(workorder,'.wo-miss');
   if(label)label.textContent=t('已错 {n} 次',{n:miss});
  }
 }
 function checkAnswer(){
  if(st.view!=='work'||st.results[st.index]||!canCheck())return;
  const index=st.index,item=items[index];
  const res=resultFor(item,st.answers[index],false);
  // 首答只记一次（见 stateFor 注释）：再试一次翻盘不算进连对链。
  if(st.firstPass[index]==null)st.firstPass[index]=res.ok===true;
  st.results[index]=res;
  queueMark(a,item,res,()=>syncMiss(index));
  renderWorkOrder('feedback');
 }
 function nextQuestion(){
  if(st.view!=='work')return;
  const ni=nextOpenAfter(st.index);
  if(ni<0){showDone(true);return;}
  st.index=ni;
  renderWorkOrder('title');
 }
 function retryQuestion(){
  if(st.view!=='work')return;
  if(st.results[st.index]&&st.results[st.index].ok)return;
  st.results[st.index]=null;
  st.answers[st.index]=null;
  renderWorkOrder(items[st.index].format==='fill'?'input':'title');
 }
 function doneHtml(){
  return '<div class="done-card">'+
   '<div class="done-seal" aria-hidden="true">'+h(t('补'))+'</div>'+
   '<p class="done-kicker">'+h(t('错题重练 · 本轮收束'))+'</p>'+
   '<h2 class="done-title" tabindex="-1" id="doneTitle">'+h(t('补好了，再出发。'))+'</h2>'+
   '<p class="done-copy">'+esc(a.c.name)+h(t(' 的 {n} 张错题工单，已经全部补上。下一轮遇上它们，就不再是漏点。',{n:total}))+'</p>'+
   '<div class="done-count"><b>'+total+'</b><span>'+h(t('/ {n} 张　全部已补',{n:total}))+'</span></div>'+
   streakLineHtml(st.firstPass,'done-copy')+/* 补帆坞收束（D6）：按首答口径的连对链，全首答皆失手则整行撤下 */
   '<div class="done-actions">'+
    '<button type="button" class="btn outline" data-pr-home>'+h(t('退出本轮'))+'</button>'+
    '<button type="button" class="btn rust" data-act="again">'+h(t('再来一轮'))+'</button>'+
   '</div>'+
  '</div>';
 }
 function showDone(focus){
  st.view='done';
  a.end=true;
  a.results=items.map((it,i)=>({...it,...(st.results[i]||{ok:true,attempt:'',skipped:false})}));
  workArea.hidden=true;
  doneView.hidden=false;
  doneView.innerHTML=doneHtml();
  paintTickets();
  if(focus){const title=q(doneView,'#doneTitle');if(title){title.focus({preventScroll:true});revealOnNarrow(title,'nearest');}}
 }
 function syncTicketsOnMark(){
  paintTickets();
 }

 rack.addEventListener('click',e=>{
  const btn=e.target.closest('[data-ticket]');
  if(!btn||st.view!=='work')return;
  st.index=Number(btn.dataset.ticket);
  renderWorkOrder('title');
  const el=q(workorder,'#woTitle');
  if(el)el.scrollIntoView({block:'nearest'});
 });
 workorder.addEventListener('click',e=>{
  if(st.view!=='work')return;
  const opt=e.target.closest('.opt[data-opt]');
  if(opt){pick(Number(opt.dataset.opt));return;}
  const act=e.target.closest('[data-act]');
  if(!act)return;
  if(act.dataset.act==='check')checkAnswer();
  else if(act.dataset.act==='next')nextQuestion();
  else if(act.dataset.act==='retry')retryQuestion();
 });
 workorder.addEventListener('input',e=>{
  if(e.target.id!=='fillInput')return;
  st.answers[st.index]=e.target.value;
  const check=q(workorder,'#checkBtn');
  if(check)check.disabled=!canCheck();
 });
 workorder.addEventListener('keydown',e=>{
  if(e.target.id==='fillInput'&&e.key==='Enter'){
   e.preventDefault();
   checkAnswer();
  }
 });
 doneView.addEventListener('click',e=>{
  const act=e.target.closest('[data-act]');
  if(act&&act.dataset.act==='again'){
   withStudyLoad(act,()=>launchStudy(a.c,'wrong',null,items.map(s=>s.p)));
  }
 });
 bindHome(ctx);
 bindSkip(ctx,'#workorder');

 buildTickets();
 buildPatches();
 if(st.view==='done')showDone(false);else renderWorkOrder('');
}

window.practiceRoomView=practiceRoomView;
window.practiceRoomMount=practiceRoomMount;
})();
