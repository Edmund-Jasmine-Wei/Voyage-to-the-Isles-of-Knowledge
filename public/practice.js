'use strict';
let timer;
const openTypes=q=>['term','short','essay','calc'].includes(q.type);
const formatOf=q=>q.type==='multi'?'multi':['single','judge'].includes(q.type)?'choice':openTypes(q)?'open':'fill';
const typeNames={single:'单选题',multi:'多选题',judge:'判断题',fill:'填空题',term:'名词解释',short:'简答题',essay:'论述题',calc:'计算题'};
function questionsOf(p){
 if(p.questions&&p.questions.length)return p.questions;
 return [{id:null,type:(p.choices&&p.choices.length)?'single':'fill',stem:p.blank,answer:p.key,options:p.choices||[],keyPoints:[],explanation:''}];
}
function cardOf(p){return (p.flashcards||[])[0]||(p.question?{front:p.question,back:p.answer}:null)}
function prepItem(p,q,card,format){
 const item={p,q:q||null,card:card||null,format:format||(q?formatOf(q):'flash')};
 if(item.format==='choice'||item.format==='multi')item.choices=[...(q.options||[])].sort(()=>Math.random()-.5);
 return item;
}
function pickForPoint(p,mode){
 if(mode==='flash'){const card=cardOf(p);return card?prepItem(p,null,card,'flash'):null}
 const qs=questionsOf(p);
 if(mode==='blank'){const q=qs.find(x=>x.type==='fill')||qs.find(x=>['single','judge','multi'].indexOf(x.type)<0)||qs[0];return q?prepItem(p,q):null}
 const q=qs.find(x=>['single','judge'].includes(x.type))||qs.find(x=>formatOf(x)==='fill')||qs.find(x=>x.type==='multi')||qs[0];
 return q?prepItem(p,q):null;
}
function launchStudy(c,mode,p,subset){
 const pool=subset||(mode==='today'?todayPlan(c).points:mode==='single'?[p]:mode==='wrong'?ranking(c).filter(missed):ranking(c));
 if(!pool.length){notify('当前没有可练的考点。');return}
 if(mode==='mock')pool.sort(()=>Math.random()-.5);
 const items=pool.slice(0,mode==='today'?pool.length:10).map(pt=>pickForPoint(pt,mode==='flash'?'flash':mode==='blank'?'blank':'mix')).filter(Boolean);
 if(!items.length){notify('当前没有可练的题目。');return}
 practice={c,mode,items,i:0,deadline:Date.now()+items.length*60000,results:[],end:false};
 navigate('study/'+c.id);
}
// Exercise by question type: 选择 / 多选 / 判断 / 填空 / 闪卡 / 简答要点自评
function launchTypeStudy(c,qtype){
 const items=[];
 for(const p of c.points){
  if(qtype==='flash'){const card=cardOf(p);if(card)items.push(prepItem(p,null,card,'flash'));continue}
  for(const q of questionsOf(p)){
   const match=qtype==='short'?openTypes(q):q.type===qtype;
   if(match)items.push(prepItem(p,q));
  }
 }
 if(!items.length){notify('这门课还没有该题型的题目。');return}
 const picked=items.sort(()=>Math.random()-.5).slice(0,10);
 practice={c,mode:'type',items:picked,i:0,deadline:Date.now()+picked.length*60000,results:[],end:false};
 navigate('study/'+c.id);
}
function questionWord(s){return s.format==='flash'?s.card.front:s.q.stem}
function answerList(q){return Array.isArray(q.answer)?q.answer:[q.answer]}
function keyOf(s){return s.format==='flash'?s.card.back:answerList(s.q).join('、')}
function formatName(s){return s.format==='flash'?'闪卡':s.format==='open'?typeNames[s.q.type]||'简答题':s.format==='multi'?'多选题':s.format==='choice'?(s.q.type==='judge'?'判断题':'单选题'):'填空题'}
function examTime(){
 const left=Math.max(0,Math.ceil((practice.deadline-Date.now())/1000));
 return [Math.floor(left/60),left%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function pickedLabels(s,result){
 if(s.format==='multi')return [...(s.picked||[])].map(k=>s.choices[k]);
 return [s.selected];
}
function quizView(){
 clearInterval(timer);
 const {c,i,mode,items,results,end}=practice, mock=mode==='mock';
 const top=`<div class="between"><button class="back" data-do="exit">${ico('left')}${h(c.name)}</button><span class="muted">${modes[mode]}</span></div>`;
 if(end)return `<div class="quiz">${top}${summaryView()}</div>`;
 const s=items[i], {p,q,format}=s, result=results[i];
 const flash=format==='flash', choice=format==='choice', multi=format==='multi', open=format==='open';
 const selfRate=flash||open, right=q?answerList(q):[];
 if(mock)timer=setInterval(()=>{
  if(!$('#countdown'))return clearInterval(timer);
  $('#countdown').textContent=examTime(); if(Date.now()>=practice.deadline)finishExam();
 },400);
 const optionState=(v,k)=>{
  if(result)return right.includes(v)?'good':((multi?(s.picked&&s.picked.has(k)):s.selected===k)?'bad':'');
  return (multi?(s.picked&&s.picked.has(k)):s.selected===k)?'selected':'';
 };
 const revealed=flash?s.flipped:open?s.flipped:false;
 const body=flash?(revealed?`<div class="feedback pre">${h(s.card.back)}</div>${reference(c,p)}`:'<p class="muted center">先试着回忆，再翻看答案。</p>')
  :open?(revealed?`<div class="feedback pre"><b>参考答案</b>\n${h(keyOf(s))}${(q.keyPoints||[]).length?`\n\n<b>得分要点</b>\n${q.keyPoints.map((k,n)=>(n+1)+'. '+k).join('\n')}`:''}${q.explanation?`\n\n<b>解析</b>\n${q.explanation}`:''}</div>${reference(c,p)}`:'<p class="muted center">先在心里或纸上作答，再对照参考答案与得分要点自评。</p>')
  :choice?`<div class="answers">${s.choices.map((v,k)=>`<button data-do="answer" data-i="${k}" ${result?'disabled':''} class="option ${optionState(v,k)}"><i>${'ABCDEFGH'[k]||k+1}</i>${h(v)}</button>`).join('')}</div>`
  :multi?`<div class="answers">${s.choices.map((v,k)=>`<button data-do="answer" data-i="${k}" ${result?'disabled':''} class="option ${optionState(v,k)}"><i>${'ABCDEFGH'[k]||k+1}</i>${h(v)}</button>`).join('')}<p class="dim">多选题：选择所有正确选项后点击提交。</p></div>`
  :`<input id="fill" autocomplete="off" placeholder="输入答案，按回车提交" aria-label="填写答案" value="${h(result?.attempt||s.selected||'')}" ${result?'disabled':''}>`;
 const feedback=result&&!selfRate?`<div class="feedback ${result.ok?'':'bad'}"><b>${result.ok?'回答正确':'需要重练'}　${h(keyOf(s))}</b><p class="pre">${h(q.explanation||p.body)}</p>${reference(c,p)}</div>`:'';
 return `<div class="quiz">${top}<div class="panel">
 <div class="between"><span class="chip">${formatName(s)}　${i+1} / ${items.length}</span>
 ${mock?`<strong class="inline">${ico('clock')}<span id="countdown">${examTime()}</span></strong>`:`<span class="dim">${mode==='wrong'?'错题回顾':'主动回忆'}</span>`}</div>
 ${progress(100*(i+(result?1:0))/items.length)}
 <div class="qtext pre">${h(questionWord(s))}</div>
 ${body}${feedback}
 <div class="actions">${selfRate?(revealed?btn('forgot','没记住','','white')+btn('knew','记住了','check'):btn('flip','查看答案','flip')):
 result?btn('ai','讲解这题','ai','white',`data-c="${c.id}" data-p="${p.id}"`)+btn('next',i===items.length-1?'查看结果':'下一题','arrow'):
 btn('skip','不会','','white')+btn('submit',mock?i===items.length-1?'交卷':'下一题':'提交答案','check')}</div>
 ${mock?'<p class="dim">每题限时按 1 分钟计入总时长，交卷后统一显示答案。</p>':''}
 </div></div>`
}
function redrawQuiz(){
 main.innerHTML=quizView();
 const fill=$('#fill');if(fill&&!fill.disabled)fill.focus({preventScroll:true});
}
function summaryView(){
 const {results,c,mode}=practice,ok=results.filter(r=>r.ok).length,wrong=results.filter(r=>!r.ok);
 return `<div class="panel center"><div class="score">${Math.round(ok/results.length*100)}<small>%</small></div>
 <h2>${mode==='flash'?'本轮记住':'本轮答对'} ${ok} / ${results.length} 题</h2>
 <p class="muted">${wrong.length?`${wrong.length} 个考点已加入错题本。`:'本轮全部通过，之后会安排间隔复习。'}</p>
 <div class="actions centered">${btn('exit','返回课程','book','white')}${wrong.length?btn('retry','重练本轮错题','flip'):btn('study','再来一组','flip','primary',`data-mode="${mode==='flash'?'flash':'mix'}"`)}</div></div>
 <section class="panel"><h2>本轮回顾</h2>${results.map(r=>`<details><summary><span class="chip ${r.ok?'':'red'}">${r.ok?'通过':'待练'}</span><strong class="flex">${h(questionWord(r))}</strong>${ico('down',16)}</summary><div class="detail-body"><p>你的回答　${h(r.attempt||'未作答')}</p><p>参考答案　${h(keyOf(r))}</p><p>${h(r.q?.explanation||r.p.body)}</p>${reference(c,r.p)}</div></details>`).join('')}</section>`
}
function normalizeAnswer(v){return v.normalize('NFKC').trim().replace(/\s+/g,'').replace(/[。；，]$/,'')}
function finishExam(){
 const a=practice;if(a.end)return;
 clearInterval(timer);
 while(a.results.length<a.items.length)a.results.push({...a.items[a.results.length],attempt:'',ok:false});
 a.results.forEach(r=>mark(a.c,r.p,r.ok,r.attempt,a.mode,r.q?.id||null));a.end=true;
 redrawQuiz();window.scrollTo(0,0);
}
function quizAction(action,d){
 const a=practice;if(!a)return;
 if(action==='exit'){
  if(a.mode==='mock'&&!a.end)return confirmBox('退出限时测验','本轮尚未交卷，退出后不会记入学习记录。',()=>navigate('course/'+a.c.id),'退出测验');
  return navigate('course/'+a.c.id)
 }
 if(action==='retry')return launchStudy(a.c,'wrong',null,a.results.filter(r=>!r.ok).map(r=>r.p));
 if(a.end)return;
 const s=a.items[a.i],flash=s.format==='flash',open=s.format==='open',multi=s.format==='multi',q=s.q;
 if(action==='answer'&&!a.results[a.i]){
  if(multi){s.picked=s.picked||new Set();const k=+d.i;s.picked.has(k)?s.picked.delete(k):s.picked.add(k);redrawQuiz();return}
  s.selected=s.choices[+d.i];$$('.option').forEach((e,k)=>e.classList.toggle('selected',k===+d.i));return;
 }
 if(action==='flip'){s.flipped=true;redrawQuiz();return}
 if(action!=='next'){
  if(a.results[a.i])return;
  let attempt,ok=false;
  if(flash){attempt=action==='knew'?'记住了':'没记住';ok=action==='knew'}
  else if(open){attempt=action==='knew'?'记住了':'没记住';ok=action==='knew'}
  else if(multi){
   const picked=pickedLabels(s).filter(Boolean).sort(), right=[...answerList(q)].sort();
   if(action!=='skip'&&!picked.length)return notify('请至少选择一项，或选择「不会」。');
   attempt=action==='skip'?'':picked.join('、');
   ok=action!=='skip'&&picked.length===right.length&&picked.every((v,k)=>v===right[k]);
  }else{
   attempt=action==='skip'?'':s.format==='choice'?s.selected:$('#fill').value.trim();
   if(!attempt&&action!=='skip')return notify('请先作答，或选择「不会」。');
   ok=action!=='skip'&&normalizeAnswer(attempt)===normalizeAnswer(answerList(q)[0]);
  }
  a.results.push({...s,ok,attempt});
  if(a.mode!=='mock')mark(a.c,s.p,ok,attempt,a.mode,q?.id||null);
  if(!flash&&!open&&a.mode!=='mock'){redrawQuiz();$('.feedback')?.scrollIntoView({block:'nearest'});return}
 }
 if(++a.i>=a.items.length){
  if(a.mode==='mock')return finishExam();
  a.end=true;
 }
 redrawQuiz();window.scrollTo(0,0)
}
