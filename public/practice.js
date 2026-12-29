'use strict';
let timer;
const openTypes=q=>['term','short','essay','calc'].includes(q.type);
const formatOf=q=>q.type==='multi'?'multi':['single','judge'].includes(q.type)?'choice':openTypes(q)?'open':'fill';
const typeNames={single:'单选题',multi:'多选题',judge:'判断题',fill:'填空题',term:'名词解释',short:'简答题',essay:'论述题',calc:'计算题'};
function questionsOf(p){
 if(p.questions?.length)return p.questions;
 if(!p.blank||!p.key)return [];
 return [{id:null,type:p.choices?.length?'single':'fill',stem:p.blank,answer:p.key,options:p.choices||[],keyPoints:[],explanation:''}];
}
function cardOf(p){return p.flashcards?.[0]||(p.question?{front:p.question,back:p.answer}:null)}
function prepItem(p,q,card,format){
 const item={p,q:q||null,card:card||null,format:format||(q?formatOf(q):'flash')};
 if(item.format==='choice'||item.format==='multi')item.choices=[...(q.options||[])].sort(()=>Math.random()-.5);
 return item;
}
// A local multiple-choice question often already has a blank. Reuse its stem
// and question ID, without printing choices or mutating the question bank.
function blankItem(p,qs){
 const existing=qs.find(q=>q.type==='fill');
 if(existing)return prepItem(p,existing);
 const cloze=qs.find(q=>q.type==='single'&&/_{2,}|[（(]\s*[）)]/.test(q.stem));
 if(cloze)return prepItem(p,{...cloze,stem:cloze.stem.replace(/[（(]\s*[）)]/,'____'),options:[]},null,'fill');
 const supported=qs.find(q=>q.type==='single'&&typeof q.answer==='string'&&q.answer.trim().length>=2&&p.body?.includes(q.answer));
 if(supported)return prepItem(p,{...supported,stem:p.body.split(supported.answer).join('____'),options:[]},null,'fill');
 return null;
}
// 温故闪卡顺序：错题（未练对）对应闪卡优先排入；同为错题/非错题时掌握度低的先背。
// 只调整顺序，不改题库与卡片内容；错题状态直接取统一知识点对象的 track。
function flashPriority(points){
 const miss=p=>typeof missed==='function'?missed(p):!!(p&&p.track&&p.track.ok===false);
 const mastery=p=>typeof pointMastery==='function'?pointMastery(p):0;
 return [...(points||[])].sort((a,b)=>{
  const am=miss(a)?0:1,bm=miss(b)?0:1;
  if(am!==bm)return am-bm;
  return mastery(a)-mastery(b);
 });
}
function pickForPoint(p,mode){
 if(mode==='flash'){const card=cardOf(p);return card?prepItem(p,null,card,'flash'):null}
 const qs=questionsOf(p);
 if(mode==='blank')return blankItem(p,qs);
 const q=qs.find(x=>['single','judge'].includes(x.type))||qs.find(x=>formatOf(x)==='fill')||qs.find(x=>x.type==='multi')||qs[0];
 return q?prepItem(p,q):null;
}
// 摘要形态下考点只剩派生题面（question/answer/blank/key/choices），真题库要先按需回填再用。
// ensurePointStudy 不在本文件的作用域里（quiz 测试只挂 practice.js），用 typeof 守卫；
// 内存里已有题库（全量形态/已回灌）则瞬时跳过，不发请求。
const hasStudy=p=>typeof pointHasStudy==='function'?pointHasStudy(p):(Array.isArray(p?.questions)||Array.isArray(p?.flashcards));
async function loadStudy(c,pt){
 if(typeof ensurePointStudy!=='function'||hasStudy(pt))return false;
 await ensurePointStudy(c.id,pt.id);
 return true;
}
function beginQuiz(c,mode,items,qtype,continuation){
 if(!items.length)return notify(mode==='blank'?'还没有可挖空的题目。可以先试试综合练习。':'当前没有可练的题目。');
 practice={c,mode,items,qtype,i:0,deadline:Date.now()+items.length*60000,results:[],end:false,
  returnTo:continuation?.returnTo,scope:continuation?.scope||items.map(s=>s.p),start:Date.now(),
  // 错题重练若接在罗盘串联后面，继续用罗盘皮肤；mix 由 studyPath 标记进入。
  compass:!!(continuation?.compass&&continuation?.returnTo&&['mix','wrong'].includes(mode))};
 navigate('study/'+c.id);
}
async function launchStudy(c,mode,p,subset){
 // Return to the exact same learning path, even after one or more retry rounds.
 const continuation=practice?.end&&practice.c===c&&practice.returnTo&&!subset&&!p?practice:null;
 const path=subset||continuation?.scope;
 let pool=path?[...path]:(mode==='today'?todayPlan(c).points:mode==='single'?[p]:mode==='wrong'?ranking(c).filter(missed):ranking(c));
 if(mode==='flash'&&!path)pool=flashPriority(pool);
 if(!pool.length){notify('当前没有可练的考点。');return false}
 if(mode==='mock'&&!path)pool.sort(()=>Math.random()-.5);
 const items=[];let failed=0;
 for(const pt of pool){
  // 逐点按需装载（组卷满 10 题就停手，绝不为凑一组成员课全扫）；失败的考点用派生题面兜底，
  // 中文说明挂出来——不假装题库完整，也不因个别装载失败卡死整组。
  try{await loadStudy(c,pt)}catch{failed++}
  const previous=mode==='wrong'||(mode==='single'&&missed(pt))?pt.track?.mode:null;
  const target=mode==='flash'||mode==='blank'?mode:previous==='flash'||previous==='blank'?previous:'mix';
  const item=pickForPoint(pt,target)||(target!==mode&&pickForPoint(pt,'mix'));
  if(item)items.push(item);
  if(!path&&mode!=='today'&&items.length===10)break;
 }
 // 离线快照下失败=未缓存（不是网络坏了）：话术必须精确到"联网打开一次即可离线使用"（offline-mode D9）。
 if(failed)notify(typeof offlineSnapshot!=='undefined'&&offlineSnapshot?t('本组有 {n} 个考点题目尚未缓存，已用摘要派生题面兜底练习；联网打开一次即可离线使用。',{n:failed}):t('{n} 个考点的题目装载失败，本组已用现有内容兜底。',{n:failed}),6000);
 beginQuiz(c,mode,items,null,continuation); // 空组时它自己中文提示并原地停留
 return items.length>0;
}
async function launchTypeStudy(c,qtype){
 const items=[];let failed=0;
 if(qtype==='flash'){
  // 闪卡取的就是第一张：派生字段（question/answer）与它同内容，摘要形态无需回源。
  // 错题对应闪卡优先排入，其次按掌握度从低到高。
  for(const p of flashPriority(c.points)){const card=cardOf(p);if(card)items.push(prepItem(p,null,card,'flash'))}
 }else{
  for(const p of c.points){
   try{await loadStudy(c,p)}catch{failed++} // 装载失败也用派生题面兜底（与旧离线行为对齐）
   for(const q of questionsOf(p)){
    if(qtype==='short'?openTypes(q):q.type===qtype)items.push(prepItem(p,q));
   }
   if(items.length>=10)break; // 够一组成即止：按需逐点，不做全课扫描
  }
 }
 if(failed)notify(t('{n} 个考点的题目装载失败，可用题以现有内容兜底。',{n:failed}),6000);
 if(!items.length){notify('这门课还没有该题型的题目。');return false}
 beginQuiz(c,'type',items.sort(()=>Math.random()-.5).slice(0,10),qtype);
 return true;
}
function questionWord(s){return s.format==='flash'?s.card.front:s.q.stem}
function answerList(q){return Array.isArray(q.answer)?q.answer:[q.answer]}
function keyOf(s){return s.format==='flash'?s.card.back:answerList(s.q).join('、')}
function formatName(s){return t(s.format==='flash'?'闪卡':s.format==='fill'?'填空题':typeNames[s.q?.type]||'练习题')}
function examTime(){
 const left=Math.max(0,Math.ceil((practice.deadline-Date.now())/1000));
 return [Math.floor(left/60),left%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function pickedLabels(s){
 if(s.format==='multi')return [...(s.picked||[])].map(k=>s.choices[k]);
 return [s.selected];
}
function quizOptions(s,result){
 const right=answerList(s.q),multi=s.format==='multi';
 const options=s.choices.map((v,k)=>{
  const selected=multi?!!s.picked?.has(k):s.selected===v;
  const state=result?(right.includes(v)?'good':selected?'bad':''):selected?'selected':'';
  const indicator=state==='good'?ico('circle',19):state==='bad'?ico('close',18):selected?ico('check',17):'';
  return `<button type="button" data-do="answer" data-i="${k}" ${result?'disabled':''} class="option ${state}" aria-pressed="${selected}">
   <span class="q-letter">${String.fromCharCode(65+k)}</span><span class="pre">${h(v)}</span>
   <span class="q-mark">${indicator}</span></button>`;
 });
 return `<div class="answers" role="group" aria-label="${h(t(multi?'可多选':'请选择一项'))}">${options.join('')}</div>`;
}
function quizAnswer(s){
 const q=s.q;
 return `<div class="q-answer"><strong>${h(t('参考答案'))}</strong><p class="pre">${h(keyOf(s))}</p>
 ${q?.keyPoints?.length?`<strong>${h(t('得分要点'))}</strong><ol>${q.keyPoints.map(k=>`<li>${h(k)}</li>`).join('')}</ol>`:''}
 ${q?.explanation?`<strong>${h(t('解析'))}</strong><p class="pre">${h(q.explanation)}</p>`:''}</div>`;
}
function quizFlash(s,c){
 const back=!!s.flipped;
 return `<div class="q-pile"><button data-do="flip" type="button" class="q-flash ${back?'q-reverse':''}" aria-label="${h(t(back?'翻回问题':'翻看答案'))}">
  <span class="q-flash-side">${ico('flash',17)}${h(t(back?'答案':'问题'))}</span>
  <span class="q-flash-copy" aria-live="polite">
   ${back?`<span class="q-reminder pre">${h(questionWord(s))}</span>`:''}
   <span class="pre">${h(back?keyOf(s):questionWord(s))}</span>
  </span>
  <span class="q-turn">${ico('flip',16)}${h(t(back?'翻回问题':'点击翻面'))}</span>
 </button></div>${back?reference(c,s.p):''}`;
}
function quizFeedback(s,c,result){
 const status=t(result.ok?'回答正确':!result.attempt?'未作答':'回答有误');
 return `<div class="feedback ${result.ok?'good':'bad'}" role="status" tabindex="-1">
  <div class="q-verdict">${ico(result.ok?'circle':'flag',17)}${h(status)}</div>
  <div class="q-key"><span>${h(t('正确答案'))}</span><b class="pre">${h(keyOf(s))}</b></div>
  ${s.q.explanation||s.p.body?`<p class="pre">${h(s.q.explanation||s.p.body)}</p>`:''}
  ${reference(c,s.p)}</div>`;
}
function quizControls(s,c,result,mock,last){
 const self=s.format==='flash'||s.format==='open';
 if(self){
  if(!s.flipped)return btn('flip',s.format==='flash'?'翻看答案':'查看参考答案','flip');
  return btn('forgot',s.format==='flash'?'没记住':'还需练习','flip','white')+
    btn('knew',s.format==='flash'?'记住了':'答对了','check');
 }
 if(result)return (!result.ok&&!mock?btn('variant',t('变式一练'),'ai','white'):'')+btn('ai','讲解这题','ai','white',`data-c="${h(c.id)}" data-p="${h(s.p.id)}"`)+btn('next',last?'查看结果':'下一题','arrow');
 return btn('skip','不会','','white')+btn('submit',mock?(last?'交卷':'下一题'):'提交答案',mock&&!last?'arrow':'check');
}
function quizHints(s,result,mock,last){
 const key=(keyName,text)=>`<span><kbd>${keyName}</kbd>${h(t(text))}</span>`;
 if(s.format==='flash'||s.format==='open'){
  if(!s.flipped)return key('Space',s.format==='flash'?'翻看答案':'查看参考答案');
  return key('←',s.format==='flash'?'没记住':'还需练习')+key('→',s.format==='flash'?'记住了':'答对了');
 }
 if(result)return key('Enter',last?'查看结果':'下一题');
 const choice=s.choices?key('A – '+String.fromCharCode(64+s.choices.length),s.format==='multi'?'选择或取消':'选择选项'):'';
 return choice+key('Enter',mock?(last?'交卷':'下一题'):'提交答案');
}
// —— 错题变式重练（study-aids D3 练习状态机面）：与 workbook 同源——
// AI 生成（variantQuestion，严格校验）→ 本地题库另一题 → 挖空派生 → 如实提示。
// 变式题替换当前槽位并清掉本轮结果（a.results 截回 a.i），作答走原有判分/mark 记录。
function localVariantItem(p,s){
 const curStem=s&&s.q?(s.q.stem||''):'';
 const qs=(Array.isArray(p.questions)&&p.questions.length)?p.questions
  :(p.blank&&p.key?[{id:null,type:(p.choices&&p.choices.length)?'single':'fill',stem:p.blank,answer:p.key,options:p.choices||[]}]:[]);
 const alt=qs.find(q=>(q.stem||'')!==curStem&&['single','judge','fill','multi'].includes(q.type));
 if(alt)return prepItem(p,alt);
 const blank=(typeof blankItem==='function')?blankItem(p,qs):null;
 if(blank&&blank.q&&((blank.q.stem||'')!==curStem||blank.format!==(s&&s.format)))return blank;
 // 兜底 2（study-aids）：填空题 → 选择题变式——干扰项取同课其他考点的真实答案（绝不编造）。
 if(s&&s.format==='fill'&&s.q){
  const ans=String(keyOf(s)||'').trim();
  if(ans&&[...ans].length<=24){
   const seen=new Set([ans]),pool=[];
   const cs=(typeof state!=='undefined'&&state&&state.courses)||[];
   for(const cc of cs)for(const pt of cc.points||[]){if(pt===p)continue;const k=String(pt.key||'').trim();if(k&&[...k].length<=24&&!seen.has(k)){seen.add(k);pool.push(k)}}
   if(pool.length>=1){
    const picks=pool.sort(()=>Math.random()-.5).slice(0,3);
    return prepItem(p,{id:null,type:'single',stem:s.q.stem,options:[ans,...picks],answer:ans,explanation:s.q.explanation||'',keyPoints:[]});
   }
  }
 }
 return null;
}
async function variantInQuiz(a){
 if(!a||a.end||a.variantBusy)return;
 const s=a.items[a.i],r=a.results[a.i];
 if(!s||!r||r.ok)return;
 a.variantBusy=true;
 try{
  let item=null,fromAI=false;
  const canAI=typeof ai!=='undefined'&&!!(ai.ai&&ai.provider)&&!(typeof guestMode!=='undefined'&&guestMode)&&!(typeof offlineSnapshot!=='undefined'&&offlineSnapshot)&&typeof globalThis.variantQuestion==='function';
  if(canAI){
   try{const q=await globalThis.variantQuestion(a.c,s.p,s.q);if(q)item=prepItem(s.p,q)}catch{}
   fromAI=!!item;
  }
  if(!item)item=localVariantItem(s.p,s);
  if(!item){notify(t('这道题暂时没有可用的变式题。'));return}
  if(practice!==a)return;
  item.variant=true;item.aiVariant=fromAI;
  a.items[a.i]=item;
  if(a.results.length===a.i+1)a.results.pop();else a.results.length=a.i;
  redrawQuiz();
  const f=$('.quiz .qtext')||$('.quiz .q-flash')||$('.quiz .feedback');
  if(f)f.focus?.({preventScroll:true});
 }finally{a.variantBusy=false}
}
function quizView(){
 clearInterval(timer);
 const {c,i,mode,items,results,end}=practice,mock=mode==='mock';
 const top=`<div class="q-top"><button type="button" class="back" data-do="exit">${ico('left',16)}<span>${practice.returnTo?h(t('返回行海')):h(c.name)}</span></button>
  <span class="q-mode">${h(t(practice.returnTo&&mode==='mix'?'串联练习':modes[mode]))}</span></div>`;
 if(end)return `<div class="quiz">${top}${summaryView()}</div>`;
 const s=items[i],result=results[i],flash=s.format==='flash',open=s.format==='open',last=i===items.length-1;
 if(flash&&(mode==='flash'||mode==='type'&&practice.qtype==='flash')&&typeof folioView==='function')return folioView(practice);
 if(mock)timer=setInterval(()=>{
  const clock=$('#countdown');
  if(!clock)return clearInterval(timer);
  clock.textContent=examTime();
  clock.classList.toggle('q-urgent',practice.deadline-Date.now()<=30000);
  if(Date.now()>=practice.deadline)finishExam();
 },400);
 const count=`<span class="q-count"><b>${i+1}</b><span>/</span>${items.length}</span>`;
 const kind=`<span class="q-kind">${h(formatName(s))}</span>${s.variant?`<span class="q-kind">${h(t('变式题'))}</span>`:''}`;
 const time=mock?`<span class="q-time">${ico('clock',16)}<span id="countdown" role="timer">${examTime()}</span></span>`:'';
 const stem=flash?'':`<h1 class="qtext pre" tabindex="-1">${h(questionWord(s)).replace(/_{3,}/g,'<span class="q-gap">____</span>')}</h1>`;
 let body;
 if(flash)body=quizFlash(s,c);
 else if(open)body=s.flipped?`<div class="feedback" tabindex="-1">${quizAnswer(s)}${reference(c,s.p)}</div>`:`<p class="q-instruction">${h(t('请先在纸上作答，再对照参考答案与得分要点自评。'))}</p>`;
 else if(s.choices)body=quizOptions(s,result);
 else body=`<input id="fill" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="${h(t('输入你的答案'))}" aria-label="${h(t('填写答案'))}" value="${h(result?.attempt||s.selected||'')}" ${result?'disabled':''}>`;
 return `<div class="quiz">${top}
  <section class="panel q-sheet ${flash?'q-deck':''}" aria-label="${h(t('练习题'))}">
   <div class="q-meta">${kind}${s.format==='multi'?`<span class="muted">${h(t('选择所有正确项'))}</span>`:''}${time}${count}</div>
   <div class="q-progress" role="progressbar" aria-label="${h(t('当前题号'))}" aria-valuemin="0" aria-valuemax="${items.length}" aria-valuenow="${i+1}">${progress((i+1)/items.length*100)}</div>
   ${stem}${s.aiVariant?`<p class="muted q-variant-note">${h(t('AI 变式题，可能出错，请对照原文核查。'))}</p>`:''}${body}${result&&!flash&&!open?quizFeedback(s,c,result):''}
   <div class="actions q-actions">${quizControls(s,c,result,mock,last)}</div>
  </section>
  <div class="q-hints">${quizHints(s,result,mock,last)}</div>
  ${mock?`<p class="q-exam-note">${h(t('每题计入 1 分钟总时长，客观题交卷后统一显示答案。'))}</p>`:''}
 </div>`;
}
// 罗盘串联用同一状态机，只换皮肤；无 compass 模块时自动退回普通练习页。
function studyView(){return practice?.compass&&typeof compassView==='function'?compassView():(typeof practiceRoomView==='function'&&practiceRoomView())||quizView()}
function redrawQuiz(){
 if(practice?.compass&&typeof compassView==='function'){
  main.innerHTML=compassView();
  if(typeof bindCompass==='function')bindCompass();
  const f=$('.cd-card .feedback')||$('.cd-card .qtext')||$('.cd-outcome');
  if(f)f.focus({preventScroll:true});
  return;
 }
 if(typeof compassTimer!=='undefined')clearInterval(compassTimer);
 main.innerHTML=quizView();
 const focus=$('.quiz .feedback')||$('.quiz #fill')||$('.quiz .q-flash')||$('.quiz .qtext')||$('.quiz .q-outcome');
 if(focus?.id!=='fill'||!window.matchMedia?.('(pointer: coarse)').matches)focus?.focus({preventScroll:true});
}
function summaryView(){
 const {results,c,mode,qtype}=practice,ok=results.filter(r=>r.ok).length,wrong=results.length-ok;
 const pct=Math.round(ok/results.length*100),flash=results.every(r=>r.format==='flash');
 const repeat=mode==='type'&&qtype?btn('study-type','再来一组','flip','primary',`data-type="${h(qtype)}" data-c="${h(c.id)}"`):
  btn('study','再来一组','flip','primary',`data-mode="${['flash','blank','mock'].includes(mode)?mode:'mix'}"`);
 return `<section class="panel q-summary">
  <div class="q-score" style="--percent:${pct}%"><b>${pct}<small>%</small></b></div>
  <h1 class="q-outcome" tabindex="-1">${h(flash?t('本轮记住 {ok} / {total} 张',{ok,total:results.length}):t('本轮答对 {ok} / {total} 题',{ok,total:results.length}))}</h1>
  <p class="muted">${wrong?h(flash?t('还有 {n} 张闪卡可以重练。',{n:wrong}):t('还有 {n} 道题可以重练。',{n:wrong})):h(t('全部通过，下一次复习会按间隔安排。'))}</p>
  ${streakLineHtml(results,'muted')/* D6 连对链：纯展示一行，措辞在 core 单点拼出 */}
  <div class="actions q-actions">${btn('exit',practice.returnTo?'返回行海':'返回课程','book','white')}${wrong?btn('retry',flash?'重练未记住的卡片':'重练本轮错题','flip'):repeat}</div>
 </section>
 <section class="panel q-review"><h2>${h(t('本轮回顾'))}</h2>
 ${results.map((r,k)=>`<details>
  <summary><span class="q-result ${r.ok?'good':'bad'}">${ico(r.ok?'circle':'flag',16)}${h(t(r.ok?'通过':'待练'))}</span>
   <strong>${k+1}. ${h(questionWord(r))}</strong>${ico('down',16)}</summary>
  <div class="detail-body">
   <p class="pre"><b>${h(t(r.format==='open'||r.format==='flash'?'自评':'你的回答'))}</b>　${h(r.attempt?t(r.attempt):t('未作答'))}</p>
   ${quizAnswer(r)}
   ${!r.q?.explanation&&r.p.body&&r.p.body!==keyOf(r)?`<p class="pre">${h(r.p.body)}</p>`:''}
   ${reference(c,r.p)}
  </div></details>`).join('')}</section>`;
}
function normalizeAnswer(v){return String(v).normalize('NFKC').trim().replace(/\s+/g,'').replace(/[。;,]$/,'')}
function finishExam(){
 const a=practice;if(!a||a.end)return;
 clearInterval(timer);
 // Remove the now-stale "leave without submitting" prompt if time ran out.
 if(a.exitPrompt&&a.exitPrompt===$('#yes'))closeModal();
 a.exitPrompt=null;
 while(a.results.length<a.items.length)a.results.push({...a.items[a.results.length],attempt:'',ok:false});
 a.end=true;
 a.results.forEach(r=>mark(a.c,r.p,r.ok,r.attempt,a.mode,r.q?.id||null));
 redrawQuiz();window.scrollTo(0,0);
}
function advanceQuiz(a){
 if(practice!==a||a.end)return;
 a.turning=false;
 if(++a.i>=a.items.length){
  if(a.mode==='mock')return finishExam();
  a.end=true;
 }
 redrawQuiz();window.scrollTo(0,0);
}
function dealNextCard(a,ok){
 const card=$('.quiz .q-flash');
 if(!card?.animate||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return advanceQuiz(a);
 // Hold this question until the outgoing card clears the stack. Repeated
 // keystrokes cannot rate the next card while it is still face down.
 a.turning=true;
 const side=ok?1:-1;
 const flight=card.animate([
  {transform:'translate(0,0) rotate(0deg)',opacity:1},
  {transform:`translate(${side*9}%,-10px) rotate(${side*3}deg)`,opacity:.92,offset:.5},
  {transform:`translate(${side*30}%,-24px) rotate(${side*8}deg)`,opacity:0}
 ],{duration:245,easing:'cubic-bezier(.35,.05,.55,1)',fill:'forwards'});
 const done=()=>advanceQuiz(a);
 flight.finished.then(done,done);
}
function quizAction(action,d={}){
 const a=practice;if(!a)return;
 if(!a.end&&a.mode==='mock'&&Date.now()>=a.deadline)return finishExam();
 if(action==='exit'){
  const destination=a.returnTo||'course/'+a.c.id;
  if(a.mode==='mock'&&!a.end){
   confirmBox('退出限时测验',h(t('本轮尚未交卷，退出后不会记入学习记录。')),()=>{
    if(practice!==a||a.end)return;
    if(Date.now()>=a.deadline)return finishExam();
    clearInterval(timer);navigate(destination);
   },'退出测验');
   a.exitPrompt=$('#yes');
   return;
  }
  return navigate(destination);
 }
 // Keep the exact missed question/card (including a converted cloze), but
 // discard selection, revealed state and previous attempts for a clean retry.
 if(action==='retry'&&a.end){
  const items=a.results.filter(r=>!r.ok).map(r=>prepItem(r.p,r.q,r.card,r.format));
  return beginQuiz(a.c,'wrong',items,null,a);
 }
 if(a.end||a.turning)return;
 if(action==='variant'){
  const rv=a.results[a.i];
  if(rv&&!rv.ok&&a.mode!=='mock')return variantInQuiz(a);
  return;
 }
 const s=a.items[a.i],self=s.format==='flash'||s.format==='open',multi=s.format==='multi',q=s.q;
 if(action==='answer'&&!a.results[a.i]){
  const k=Number(d.i);
  if(!s.choices||!Number.isInteger(k)||k<0||k>=s.choices.length)return;
  if(multi){s.picked=s.picked||new Set();s.picked.has(k)?s.picked.delete(k):s.picked.add(k)}
  else s.selected=s.choices[k];
  $$('.quiz .option').forEach((el,index)=>{
   const selected=multi?s.picked.has(index):index===k;
   el.classList.toggle('selected',selected);
   el.setAttribute('aria-pressed',String(selected));
   el.querySelector('.q-mark').innerHTML=selected?ico('check',17):'';
  });
  return;
 }
 if(action==='flip'&&self){s.flipped=!s.flipped;redrawQuiz();return}
 if(action==='next'&&!a.results[a.i])return;
 if(action!=='next'){
  if(a.results[a.i])return;
  let attempt,ok=false;
  if(self){
   if(!s.flipped||!['knew','forgot'].includes(action))return;
   ok=action==='knew';attempt=s.format==='open'?(ok?'答对了':'还需练习'):(ok?'记住了':'没记住');
  }else if(!['submit','skip'].includes(action))return;
  else if(multi){
   const picked=pickedLabels(s).filter(Boolean).sort(),right=[...answerList(q)].sort();
   if(action!=='skip'&&!picked.length)return notify('请至少选择一项，或选择「不会」。');
   attempt=action==='skip'?'':picked.join('、');
   ok=action!=='skip'&&picked.length===right.length&&picked.every((v,k)=>v===right[k]);
  }else{
   attempt=action==='skip'?'':s.format==='choice'?s.selected:$('#fill').value.trim();
   if(!attempt&&action!=='skip')return notify('请先作答，或选择「不会」。');
   ok=action!=='skip'&&(s.format==='choice'?attempt===answerList(q)[0]:
    normalizeAnswer(attempt)===normalizeAnswer(answerList(q)[0]));
  }
  if(action==='skip'){s.selected=undefined;s.picked=undefined}
  a.results.push({...s,ok,attempt});
  if(a.mode!=='mock')mark(a.c,s.p,ok,attempt,a.mode,q?.id||null);
  if(s.format==='flash')return dealNextCard(a,ok);
  if(!self&&a.mode!=='mock'){
   redrawQuiz();$('.quiz .feedback')?.scrollIntoView({block:'nearest'});return;
  }
 }
 advanceQuiz(a);
}
// Preserve native form navigation, the app's Enter binding on #fill and all
// dialog shortcuts. Letter/number shortcuts operate only on the active quiz.
function quizShortcut(e){
 if(e.defaultPrevented||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
 if(!practice||practice.end||practice.turning||!document.querySelector('.quiz')||document.querySelector('dialog[open]'))return;
 const el=e.target;
 if(el.isContentEditable||el.closest?.('input, textarea, select, [contenteditable], [role="textbox"], dialog'))return;
 const s=practice.items[practice.i],result=practice.results[practice.i],key=e.key;
 const control=el.closest?.('button,a,[role="button"]');
 if(control&&!control.closest('.quiz'))return;
 if(control&&[' ','Enter'].includes(key)){
  if(control.dataset.do!=='answer'||key===' '||control.getAttribute('aria-pressed')!=='true')return;
 }
 let action,index;
 if(result){if(key==='Enter')action='next'}
 else if(s.format==='flash'||s.format==='open'){
  if(key===' '&&(s.format==='flash'||!s.flipped))action='flip';
  if(s.flipped&&key==='ArrowLeft')action='forgot';
  if(s.flipped&&key==='ArrowRight')action='knew';
 }else if(s.choices){
  if(/^[1-8]$/.test(key))index=Number(key)-1;
  else if(/^[a-h]$/i.test(key))index=key.toUpperCase().charCodeAt(0)-65;
  if(index>=0&&index<s.choices.length)action='answer';
  if(key==='Enter')action='submit';
 }
 if(!action)return;
 e.preventDefault();
 quizAction(action,{i:index});
}
if(typeof document!=='undefined')document.addEventListener('keydown',quizShortcut);
