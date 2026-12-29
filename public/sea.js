'use strict';
// Reuse the grouping while paging. Reviewing a point only changes its track.
let seaCache, seaVisit;
function connectionsFor(c){
 const version=JSON.stringify(c.points.map(p=>[p.id,p.title,p.section,p.sourceId,p.page,p.body,p.explanation,p.quote,p.prerequisites]));
 if(c!==seaCache?.course||version!==seaCache.version){
  const graph=SeaGraph.build(c), byId=new Map(c.points.map(p=>[p.id,p]));
  seaCache={course:c,version,byId,...graph};
 }
 return seaCache;
}
const edgeLabels={prerequisite:'前置知识',mention:'文中提及',keyword:'共同关键词',context:'资料上下文'};
// Voyager atlas (C proposal): full-bleed night sky, in-place reading. Positions
// describe a reading path only; every line comes from the real relation graph.
const SEA_LAYOUT={
 1:[[50,45]],
 2:[[29,57],[71,33]],
 3:[[20,55],[49,31],[80,59]],
 4:[[16,55],[39,31],[59,65],[82,39]],
 5:[[16,57],[32,30],[49,48],[68,67],[82,31]],
 6:[[15,56],[29,29],[44,67],[57,37],[72,57],[85,27]]
};
const V_BEACON=`<svg class="v-beacon" aria-hidden="true" viewBox="0 0 90 90">
 <circle cx="45" cy="45" r="25.5" stroke="#f4d6a1" stroke-width=".8" opacity=".73" fill="#eece9524"/>
 <circle cx="45" cy="45" r="33" fill="none" stroke="currentColor" stroke-dasharray="1 4.17" stroke-width=".9" opacity=".75"/>
 <path d="M45 7v10m0 56v10M7 45h10m56 0h10" stroke="currentColor" opacity=".9"/>
 <path d="M30 30l15 10 15-10-10 15 10 15-15-10-15 10 10-15z" fill="#ffe1a8" opacity=".65"/>
 <path d="M45 17Q46 44 73 45 46 46 45 73 44 46 17 45 44 44 45 17Z" fill="currentColor"/>
 <circle cx="45" cy="45" r="5.2" fill="#fff9e4"/></svg>`;
const seaAbbr=p=>String((p.title||'')+' '+(p.body||'')).match(/\b[A-Z]{2,7}\b/)?.[0]||'';
const seaPad=n=>String(n).padStart(2,'0');
function seaWires(pts,edges,current){
 const pos=new Map(pts.map((x,i)=>[x.id,i]));
 const lines=[],joined=new Set();
 for(const e of edges){
  const a=pos.get(e.from),b=pos.get(e.to);
  if(a==null||b==null)continue;
  const pair=Math.min(a,b)+'/'+Math.max(a,b);
  if(joined.has(pair))continue;
  const direct=a===current||b===current,along=Math.abs(a-b)===1;
  if(!along&&!direct)continue;
  joined.add(pair);
  const [x,y]=SEA_LAYOUT[pts.length][a],[u,v]=SEA_LAYOUT[pts.length][b];
  lines.push(`<line data-a="${a}" data-b="${b}" class="${direct?'lit':''}${along?'':' shortcut'}" x1="${x}" y1="${y}" x2="${u}" y2="${v}"/>`);
 }
 return lines.join('');
}
function seaNodes(pts,current){
 return pts.map((x,i)=>{
  const [left,top]=SEA_LAYOUT[pts.length][i];
  const pieces=String(x.title||t('未命名考点')).split(' · ');
  const name=pieces.shift(),sub=pieces.join(' · ');
  const abbr=seaAbbr(x);
  const status=x.track?.ok?t('已练对'):missed(x)?t('待重练'):t('待复习');
  return `<button type="button" class="v-node${top<42?' north':''}${x.track?.ok?'':' unread'}${i===current?' sel':''}"
   style="--x:${left}%;--y:${top}%" data-vi="${i}" aria-pressed="${i===current}" title="${h(x.title)} · ${status}"
   aria-label="${h(t('第 {n} 个，{title}，{status}',{n:i+1,title:x.title,status}))}">
   <span class="v-core" aria-hidden="true"></span>${V_BEACON}
   <span class="v-label">${h(name)}${(sub||abbr)?`<small>${h(sub||abbr)}</small>`:''}</span></button>`;
 }).join('');
}
function seaRelations(c,edges,byId,p,pts){
 const related=edges.filter(e=>e.from===p.id||e.to===p.id);
 const other=e=>byId.get(e.from===p.id?e.to:e.from);
 const out=[];
 for(const e of related){
  const x=other(e);if(!x)continue;
  const idx=pts.indexOf(x);
  const weak=e.kind==='keyword'||e.kind==='context';
  const why=e.kind==='prerequisite'?(e.to===p.id?t('先理解这个'):t('它建立在这个之上')):e.reason;
  out.push({idx,title:x.title,why,weak,order:idx>=0?(idx===pts.indexOf(p)+1||idx===pts.indexOf(p)-1?0:weak?2:1):3});
 }
 out.sort((a,b)=>a.order-b.order);
 return out.slice(0,6).map(r=>`<button type="button" class="v-link${r.weak?' weak':''}" data-vrel="${r.idx}">
  <svg class="v-dot" aria-hidden="true" viewBox="0 0 10 10"><path d="M5 0 10 5 5 10 0 5Z"/></svg>
  <span>${h(r.title)}<small>${h(r.why)}</small></span>${ico('right',15)}</button>`).join('');
}
// —— 行海 · 自适应出题卡（AI 出题 / 无模型本地题库兜底）——
// 状态挂在模块级：同一考点里切换阅读列重绘不丢进度；换考点自动新开一轮。主线答题回写同一份
// 知识点对象（mark → track → 知屿掌握度/错题本/复习计划同步），分支提问只带当前题上下文。
let seaQuiz=null;
const seaQ={maxSteps:3};
function seaQuizKey(c,p){return c.id+'|'+p.id}
function seaQuizCanAI(){
 return typeof ai!=='undefined'&&!!(ai.ai&&ai.provider)&&!(typeof guestMode!=='undefined'&&guestMode)&&!(typeof offlineSnapshot!=='undefined'&&offlineSnapshot)&&typeof globalThis.aiAsk==='function'&&typeof globalThis.variantQuestion==='function';
}
function seaSourceLabel(c,p){
 const s=sourceOf(c,p);
 return [s&&s.name||t('考点摘录'),s&&s.pages&&s.pages[p.page]&&s.pages[p.page].label].filter(Boolean).join('　');
}
function seaAnswerText(q){
 const a=q&&q.answer;
 return Array.isArray(a)?a.join('、'):String(a==null?'':a);
}
function seaNormalize(v){
 return String(v==null?'':v).normalize('NFKC').trim().toLowerCase().replace(/\s+/g,'').replace(/[。，,.;；!！?？、'"“”‘’]/g,'');
}
function seaBankQuestions(p){
 if(typeof questionsOf==='function'){try{return questionsOf(p)||[]}catch{}}
 if(p&&p.blank&&p.key)return [{id:null,type:(p.choices&&p.choices.length)?'single':'fill',stem:p.blank,answer:p.key,options:p.choices||[],explanation:''}];
 return [];
}
function seaLocalQuestion(p,stage){
 const qs=seaBankQuestions(p).filter(q=>q&&q.stem&&q.answer!=null&&['single','judge','fill'].includes(q.type||'fill'));
 if(!qs.length)return null;
 const q=qs[(Math.max(1,stage)-1)%qs.length];
 const opts=Array.isArray(q.options)?q.options.filter(Boolean).map(String):[];
 const choice=(q.type==='single'||q.type==='judge')&&opts.length;
 return {id:q.id||null,type:choice?'choice':'fill',stem:String(q.stem),answer:seaAnswerText(q),options:choice?opts:[],explanation:String(q.explanation||''),fromAI:false};
}
function seaQuizInit(c,p){
 const q=seaLocalQuestion(p,1);
 return {key:seaQuizKey(c,p),step:1,total:seaQ.maxSteps,phase:q?'asking':'empty',q,fb:null,next:null,branch:false,branchQA:null,busy:false,finished:false,correctCount:0,loadingPrev:null};
}
function seaQuizState(c,p){
 if(!seaQuiz||seaQuiz.key!==seaQuizKey(c,p))seaQuiz=seaQuizInit(c,p);
 return seaQuiz;
}
function seaQuoteHTML(c,p,term){
 const text=String(p&&(p.quote||p.body)||'').trim();
 if(!text)return '';
 const needle=String(term||'').trim();
 let html;
 const i=needle&&needle.length<=40?text.toLowerCase().indexOf(needle.toLowerCase()):-1;
 if(i>=0)html=h(text.slice(0,i))+'<mark>'+h(text.slice(i,i+needle.length))+'</mark>'+h(text.slice(i+needle.length));
 else html=h(text);
 return `<div class="aq-quote">“${html}”<span>${h(t('原文对照 · {src}',{src:seaSourceLabel(c,p)}))}</span></div>`;
}
function seaBranchRef(p){
 const ref=String(p.explanation||p.body||'').trim();
 const quote=String(p.quote||'').trim();
 return `${ref?`<p class="b-a">${h(ref)}</p>`:''}${quote?`<p class="b-a b-quote">“${h(quote)}”</p>`:''}`;
}
function seaBranchHTML(c,p,st){
 const b=st.branchQA;
 let body='';
 if(b){
  if(b.loading)body=`<p class="b-a">${h(t('正在回答…'))}</p>`;
  else if(b.answer)body=`<p class="b-q">${h(b.q)}</p><p class="b-a">${h(b.answer)}</p>`;
  else if(b.error)body=`<p class="b-q">${h(b.q)}</p><p class="b-a b-err">${h(b.error)}</p>${b.ref?seaBranchRef(p):''}`;
  else if(b.local)body=`<p class="b-q">${h(b.q)}</p><p class="b-a">${h(t('当前未接入模型，分支提问需要 AI；先给出这个考点的原文与讲解，供你对照理解。'))}</p>${seaBranchRef(p)}`;
 }
 return `<div class="aq-branch" data-aq-branch ${st.branch?'':'hidden'}>
  <div class="b-h">${h(t('⎇ 分支提问 · 不打断主线'))}</div>
  <form class="aq-branch-form" data-aq-branch-form autocomplete="off">
   <input data-aq-branch-input type="text" maxlength="300" placeholder="${h(t('例如：这里的条件为什么成立？'))}" aria-label="${h(t('分支问题'))}">
   <button type="submit">${h(t('问一下'))}</button>
  </form>
  ${body}
  <div class="b-f"><small>${h(t('只继承这道题之前的上下文 · 主线第 {step} / {total} 题不受影响',{step:Math.min(st.step,st.total),total:st.total}))}</small><button type="button" data-aq-branch-close>${h(t('回到主线'))}</button></div>
 </div>`;
}
function seaQuizHTML(c,p){
 const st=seaQuizState(c,p);
 const online=seaQuizCanAI();
 const srcLabel=seaSourceLabel(c,p);
 const head=`<div class="aq-head"><span class="sp"><i></i>${h(online?t('AI 出题 · 自适应'):t('自适应练习 · 本地题库'))}</span><span class="aq-tag">${h(t('第 {step} / {total} 题',{step:Math.min(st.step,st.total),total:st.total}))}</span></div>`;
 if(st.phase==='empty')return `<div class="ai-q" id="sea-quiz">${head}<p class="aq-q">${h(t('这个考点还没有可用于出题的题干。'))}<small>${h(t('可以先在知屿校对补充题目，或在原文中确认关键句。'))}</small></p></div>`;
 const q=st.q||{};
 const kind=q.type==='choice'?t('选择'):q.type==='multi'?t('多选'):t('填空');
 const from=t('出自「{src}」· 答对提升难度，答错回补基础条件{ai}',{src:srcLabel||t('考点摘录'),ai:q.fromAI?t('　·　AI 生成，可能出错，请以原文为准。'):''});
 let body='';
 if(st.phase==='asking'){
  const answerArea=q.type==='choice'
   ? `<div class="aq-opt" role="group" aria-label="${h(t('选项'))}">${(q.options||[]).map((o,k)=>`<button type="button" data-aq-opt="${k}">${h(o)}</button>`).join('')}</div>`
   : `<form class="aq-form" data-aq-form autocomplete="off"><input data-aq-input type="text" placeholder="${h(t('输入答案，不区分大小写'))}" aria-label="${h(t('作答'))}"><button type="submit">${h(t('核对答案'))}</button></form>`;
  body=`<p class="aq-q"><span class="aq-kind">${kind}</span>${h(q.stem||'')}<small>${h(from)}</small></p>${answerArea}`;
 } else if(st.phase==='loading'){
  body=`<p class="aq-q"><span class="aq-kind">${kind}</span>${h(q.stem||'')}<small>${h(from)}</small></p><p class="aq-loading">${h(t('正在准备下一题…'))}</p>`;
 } else {
  const fb=st.fb||{};
  const tag=fb.ok?`<span class="aq-tag ok">${h(t('✓ 回答正确'))}</span>`:`<span class="aq-tag bad">${h(t('再想一想'))}</span>`;
  const answerLine=fb.ok?h(fb.answer):`${h(t('正确答案：'))}${h(fb.answer)}`;
  const explain=fb.explanation||p.explanation||p.body||'';
  const quote=seaQuoteHTML(c,p,fb.answer&&String(fb.answer).length<=30?fb.answer:'');
  const next=st.next||{};
  let nextHtml='';
  if(st.finished){
   nextHtml=`<div class="aq-next"><span>${h(t('本轮 {total} 题完成：答对 {correct} 题。',{total:st.total,correct:st.correctCount||0}))}</span><button type="button" data-aq-restart>${h(t('再练一轮'))}</button></div>`;
  } else if(next.action){
   nextHtml=`<div class="aq-next"><span>${h(next.text||'')}</span><button type="button" data-aq-next>${h(next.action)}</button></div>`;
  } else {
   nextHtml=`<div class="aq-next"><span>${h(next.text||t('这个考点暂时没有更多可用题目了。'))}</span><button type="button" data-aq-restart>${h(t('再练一轮'))}</button></div>`;
  }
  body=`<p class="aq-q"><span class="aq-kind">${kind}</span>${h(q.stem||'')}<small>${h(from)}</small></p>
   <div class="aq-fb ${fb.ok?'ok':'bad'}" role="status"><div class="fb-t">${tag}<b>${answerLine}</b></div>${explain?`<p>${h(explain)}</p>`:''}${quote}</div>
   <div class="aq-sync">${h(fb.sync||'')}</div>${nextHtml}`;
 }
 return `<div class="ai-q" id="sea-quiz">${head}${body}${seaBranchHTML(c,p,st)}<button type="button" class="aq-branch-btn" data-aq-branch-toggle aria-expanded="${st.branch}">${h(t('⎇ 从这道题分出一个问题'))}</button></div>`;
}
function seaRedraw(){
 const v=seaVisit;if(!v)return;
 const root=document.getElementById('voyager');if(!root)return;
 const rd=root.querySelector('.v-reading');if(!rd)return;
 const top=rd.scrollTop;
 rd.innerHTML=seaReadingHTML(v.c,v.pts,v.edges,v.byId,v.p,v.index);
 rd.scrollTop=top;
 v.pts.forEach((x,i)=>{
  const node=root.querySelector(`.v-node[data-vi="${i}"]`);if(!node)return;
  const ok=!!(x.track&&x.track.ok===true);
  node.classList.toggle('unread',!ok);
  node.setAttribute('title',`${x.title} · ${ok?t('已练对'):missed(x)?t('待重练'):t('待复习')}`);
 });
 const known=v.pts.filter(x=>x.track&&x.track.ok===true).length;
 const strong=root.querySelector('.v-progress strong');if(strong)strong.textContent=`${known} / ${v.pts.length}`;
 const bar=root.querySelector('.v-progress progress');if(bar)bar.value=known;
}
async function seaQuizAnswer(kind,val){
 const v=seaVisit;if(!v||!v.c||!v.p)return;
 const st=seaQuizState(v.c,v.p);
 if(st.busy||st.phase!=='asking'||!st.q)return;
 const q=st.q;
 let attempt='',ok=false;
 if(kind==='choice'){
  const idx=Number(val);
  if(!Number.isInteger(idx)||idx<0||idx>=(q.options||[]).length)return;
  attempt=q.options[idx];
  ok=seaNormalize(attempt)===seaNormalize(q.answer);
 }else{
  attempt=String(val||'').trim();
  if(!attempt){notify('先写下你的答案，再核对。');return}
  ok=seaNormalize(attempt)===seaNormalize(q.answer);
 }
 st.busy=true;
 const before=typeof pointMastery==='function'?pointMastery(v.p):0;
 const prevTries=Number(v.p.track&&v.p.track.tries)||0;
 try{if(typeof mark==='function')await mark(v.c,v.p,ok,attempt,'single',q.id||null)}catch(e){}
 const after=typeof pointMastery==='function'?pointMastery(v.p):0;
 const recorded=(Number(v.p.track&&v.p.track.tries)||0)>prevTries;
 st.busy=false;st.fb={ok,attempt,answer:q.answer,explanation:q.explanation||'',sync:''};
 st.correctCount=(st.correctCount||0)+(ok?1:0);
 const kp=typeof pointKpId==='function'?pointKpId(v.p):'kp-none';
 const delta=before===after?`${after}%`:`${before}% → ${after}%`;
 st.fb.sync=!recorded
  ? t('练习记录未写入，知屿 · {kp} 掌握度保持 {pct}%',{kp,pct:after})
  : ok
   ? t('已同步：知屿 · {kp} 掌握度 {delta}　｜　复习计划 · 今日课业已更新',{kp,delta})
   : t('已同步：知屿 · {kp} 掌握度 {delta}　｜　错题本 +1',{kp,delta});
 const nextP=v.pts[(v.index+1)%v.pts.length];
 st.next={text:ok?t('答对，下一题提升难度{next}',{next:nextP&&nextP.id!==v.p.id?` —— ${String(nextP.title||'').split(' · ')[0]}`:''}):t('答错，下一题回补基础条件'),action:ok?t('继续作答 →'):t('再做一道基础题 →')};
 st.phase='answered';
 st.finished=st.step>=st.total;
 seaRedraw();
}
async function seaQuizAdvance(){
 const v=seaVisit;if(!v||!v.c||!v.p)return;
 const st=seaQuizState(v.c,v.p);
 if(st.busy||st.phase!=='answered')return;
 const prev=st.q||{},prevFb=st.fb;
 st.step++;st.branch=false;st.branchQA=null;st.busy=true;st.phase='loading';st.fb=null;st.next=null;st.finished=false;st.loadingPrev=prev;
 seaRedraw();
 let next=null;
 if(seaQuizCanAI()){
  try{
   const raw=await globalThis.variantQuestion(v.c,v.p,{id:prev.id||null,type:prev.type==='choice'?'single':'fill',stem:prev.stem,answer:prev.answer,options:prev.options||[],explanation:prev.explanation||''});
   if(raw&&raw.stem&&raw.answer!=null&&Array.isArray(raw.options)&&raw.options.length){
    next={id:null,type:'choice',stem:raw.stem,answer:seaAnswerText(raw),options:raw.options.map(String),explanation:raw.explanation||'',fromAI:true};
   }
  }catch(e){}
 }
 if(!next){
  const format=prev.type==='choice'?'choice':'fill';
  let item=null;
  if(typeof localVariantItem==='function'){
   try{item=localVariantItem(v.p,{q:{id:prev.id||null,type:prev.type==='choice'?'single':'fill',stem:prev.stem,answer:prev.answer,options:prev.options||[]},format})}catch(e){}
  }
  if(item&&item.q&&item.q.stem){
   next={id:null,type:item.format==='fill'?'fill':'choice',stem:String(item.q.stem),answer:seaAnswerText(item.q),options:Array.isArray(item.q.options)?item.q.options.map(String):[],explanation:String(item.q.explanation||''),fromAI:false};
  }
 }
 st.busy=false;
 if(!next){
  st.step=Math.max(1,st.step-1);st.q=prev;st.phase='answered';st.finished=false;st.fb=prevFb;st.next={text:t('这个考点暂时没有更多可用题目了。'),action:null};
  seaRedraw();return;
 }
 st.q=next;st.phase='asking';st.loadingPrev=null;
 seaRedraw();
 const input=document.querySelector('#voyager [data-aq-input]');if(input)input.focus({preventScroll:true});
}
function seaQuizRestart(){
 const v=seaVisit;if(!v||!v.c)return;
 seaQuiz=seaQuizInit(v.c,v.p);
 seaRedraw();
}
function seaQuizBranch(open){
 const v=seaVisit;if(!v||!v.c)return;
 const st=seaQuizState(v.c,v.p);
 st.branch=open==null?!st.branch:open;
 seaRedraw();
 if(st.branch){const input=document.querySelector('#voyager [data-aq-branch-input]');if(input)input.focus({preventScroll:true});}
}
async function seaBranchAsk(text){
 const v=seaVisit;if(!v||!v.c)return;
 const st=seaQuizState(v.c,v.p);
 const question=String(text||'').trim();
 if(!question){notify('先写下你想追问的问题。');return;}
 st.branch=true;st.branchQA={q:question,loading:true};
 seaRedraw();
 if(seaQuizCanAI()){
  try{
   const payload={course:v.c.name,point:{title:v.p.title,body:v.p.body,quote:v.p.quote,source:seaSourceLabel(v.c,v.p)},question:{stem:st.q&&st.q.stem||'',answer:st.q&&st.q.answer||''},branch:question};
   const reply=await globalThis.aiAsk(ai,t('你是大学期末复习助教。用户提供的 JSON 是一道正在练习的题目和一个分支提问。只依据该考点的材料用简洁中文纯文本回答分支问题，不要改动主线题目，也不要编造材料里没有的知识；材料不足时直接说明。'),JSON.stringify(payload));
   st.branchQA={q:question,answer:reply,loading:false};
  }catch(e){st.branchQA={q:question,error:(e&&e.message)||t('暂时无法回答，请稍后重试。'),loading:false,ref:true}}
 }else{
  st.branchQA={q:question,local:true,loading:false,ref:true};
 }
 seaRedraw();
}
function seaReadingHTML(c,pts,edges,byId,p,index){
 const tk=(s,vars)=>typeof t==='function'?t(s,vars):String(s).replace(/\{(\w+)\}/g,(m0,k)=>vars&&Object.prototype.hasOwnProperty.call(vars,k)?String(vars[k]):m0);
 const src=sourceOf(c,p),ex=p.explanation&&p.explanation!==p.body?p.explanation:'';
 const abbr=seaAbbr(p);
 return `<div class="v-order"><span>${h(tk('考点'))} <b>${seaPad(index+1)}</b> / ${seaPad(pts.length)}</span>
  <div class="v-step"><a class="v-back" href="#atlas/${h(c.id)}/${h(p.id)}" title="${h(tk('在知屿查看这个考点'))}">${h(tk('回到知屿'))}</a>
  <button type="button" data-vstep="-1" aria-label="${h(tk('上一个考点'))}">${ico('left',16)}</button>
  <button type="button" data-vstep="1" aria-label="${h(tk('下一个考点'))}">${ico('right',16)}</button></div></div>
 <article class="v-term"><div aria-live="polite">
  <h2 class="v-name">${h(p.title)}${abbr&&p.title.toUpperCase().includes(abbr)?`<span class="v-abbr">${abbr}</span>`:''}</h2>
  ${p.section?`<i class="v-latin">${h(p.section)}</i>`:''}
  <p class="v-desc">${h(p.body)}</p>${ex?`<p class="v-desc">${h(ex)}</p>`:''}</div>
  ${p.quote||src?`<button type="button" class="v-source" aria-expanded="false" aria-controls="v-quote">${ico('file',15)}${h(src?.name||tk('资料摘录'))}　${h(src?.pages?.[p.page]?.label||'')} ${ico('down',14)}</button>
  <p class="v-excerpt" id="v-quote" hidden>${h(p.quote||tk('这一段没有单独摘录，点开资料可看上下文。'))}</p>`:''}
 </article>
 <div class="v-action">${seaQuizHTML(c,p)}
  <button type="button" class="v-study" data-do="sea-study">${ico('flash',17)}${h(tk(pts.length>1?'开始串联练习':'开始考点练习'))}</button>
  ${pts.length>1?`<button type="button" class="v-outline" data-do="outline-sea">${ico('book',16)}${h(tk('全组串讲'))}</button>`:''}</div>
 <section class="v-relations"><h3 class="v-topic">${ico('link',17)}${h(tk('关联考点'))}</h3>
  <div class="v-links">${seaRelations(c,edges,byId,p,pts)||`<p class="v-none">${h(tk('暂时没有发现可靠关联，可以继续补充同一主题的资料。'))}</p>`}</div></section>
 <p class="v-note">${h(tk('星图顺序按前置知识、原文提及、共同关键词整理；虚线为同组快捷方式，可点开出处核对。'))}</p>`;
}
function seaView(c){
 if(!c.points.length)return studyTitle(c,true)+`<section class="panel">${noPoints(c)}</section>`;
 const {byId,topics,edges}=connectionsFor(c);
 const fromRoute=byId.get(route[2]);
 const weakest=ranking(c).find(p=>missed(p)||!p.track?.ok);
 const topic=topics.find(tp=>tp.ids.includes((fromRoute||weakest)?.id))||topics[0];
 const pts=topic.ids.map(id=>byId.get(id)),p=fromRoute||pts[0],index=Math.max(0,pts.indexOf(p));
 seaVisit={c,topic,index,pts,p,topics,byId,edges};
 const position=topics.indexOf(topic);
 const labels=topics.map((tp,i)=>[tp.ids[0],t('{n}. {title}（{count} 个考点）',{n:i+1,title:tp.title,count:tp.ids.length})]);
 const known=pts.filter(x=>x.track?.ok).length;
 const wrongAll=state.courses.filter(x=>x.sample==null).reduce((a,x)=>a+stats(x).wrong,0);
 return `<div id="voyager">
 <header class="v-nav">
  <a class="v-mark" href="#home"><svg viewBox="0 0 42 46" aria-hidden="true"><path d="M20 4 3 30l17-4Z" fill="#dbeafe"/><path d="m23 13 14 17-14-4z" fill="#91b4da"/><path d="M1 32q20 6 40 0l-8 9H10z" fill="#eacc9a"/><path d="M32 1q.6 7.2 8 8-7.4.8-8 8-.8-7.2-8-8 7.2-.8 8-8" fill="#f3d89e"/></svg>${h(t('知屿行舟'))}</a>
  <div class="v-navlist" id="v-navlist">
   <nav aria-label="${h(t('知新'))}"><span>${h(t('知新'))}</span><a href="#home">${h(t('我的资料'))}</a><a href="#atlas/${h(c.id)}">${h(t('知屿'))}</a><a href="#sea/${h(c.id)}" aria-current="page">${h(t('行海'))}</a><a href="#darkroom">${h(t('线索'))}</a><a href="#shelf">${h(t('观澜'))}</a></nav>
   <nav aria-label="${h(t('温故'))}"><span>${h(t('温故'))}</span><a href="#plan">${h(t('复习计划'))}</a><a href="#wrong">${h(t('错题本'))}${wrongAll?` <em>${wrongAll}</em>`:''}</a></nav>
   <button type="button" class="v-nav-settings" data-do="settings" aria-label="${h(t('设置与备份'))}">${ico('gear',16)}${h(t('设置与备份'))}</button>
  </div>
  <div class="v-tools">
   <button type="button" data-do="search-all" aria-label="${h(t('搜索资料'))}" title="${h(t('搜索资料'))}">${ico('search',19)}</button>
   ${guestLock(`<button type="button" data-do="generate" data-c="${h(c.id)}" class="v-upload" aria-label="${h(t('AI 生成考点'))}" title="${h(t('AI 生成考点'))}">${ico('ai',18)}<span>${h(t('AI 生成'))}</span></button>`)}
   ${guestLock(`<button type="button" data-do="add" aria-label="${h(t('添加资料'))}" title="${h(t('添加资料'))}">${ico('plus',19)}<span>${h(t('添加资料'))}</span></button>`)}
   <button type="button" data-do="course-menu" data-c="${h(c.id)}" aria-label="${h(t('课程选项'))}" title="${h(t('课程选项'))}">${ico('more',19)}</button>
   <button type="button" class="v-user" data-do="settings" aria-label="${h(t('设置与备份'))}" title="${h(t('设置与备份'))}">${h(Array.from(state.name)[0]||t('同'))}</button>
   <button type="button" class="v-menu" aria-label="${h(t('学习导航'))}" aria-expanded="false" aria-controls="v-navlist">${ico('menu',20)}</button>
  </div>
 </header>
 <main class="v-atlas">
  <section class="v-sky" aria-label="${h(t('知识星图'))}">
   <canvas id="v-field" aria-hidden="true"></canvas>
   <div class="v-top">
    <div><div class="v-meta">${ico('book',17)}<label class="v-course" title="${h(t('切换课程'))}"><span>${h(c.name)}${c.sample!=null?` · ${h(t('示例'))}`:''}</span>${ico('down',14)}<select id="choose-course" aria-label="${h(t('切换课程'))}">${pick(orderedCourses().map(x=>[x.id,x.name]),c.id)}</select></label><i>/</i>
     <label class="v-topic-select" title="${h(topic.title)}"><span aria-hidden="true">${h(t('第 {n} 组 · {title}',{n:position+1,title:topic.title}))}</span>${ico('down',14)}<select id="sea-topic" aria-label="${h(t('切换学习主题'))}">${pick(labels,topic.ids[0])}</select></label></div>
     <h1>${h(topic.title)}</h1></div>
    <div class="v-progress"><div>${h(t('已练对'))} <strong>${known} / ${pts.length}</strong></div><progress max="${pts.length}" value="${known}" aria-label="${h(t('本组已练对进度'))}"></progress></div>
   </div>
   <div class="v-map" role="group" aria-label="${h(t('知识星图，选择考点查看讲解'))}">
    <svg class="v-wire" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">${seaWires(pts,edges,index)}</svg>
    ${seaNodes(pts,index)}</div>
   <div class="v-colophon">
    <div class="v-legend"><span>${ico('target',15)}${h(t('当前考点'))}</span><span><i></i>${h(t('已练对'))}</span><span><i class="dim"></i>${h(t('待复习'))}</span></div>
    <button type="button" class="v-modes" aria-pressed="true" title="${h(t('显示或隐藏星图刻度与经纬线'))}">${ico('compass',17)}<span>${h(t('隐藏网格'))}</span></button>
   </div>
  </section>
  <aside class="v-reading" aria-label="${h(t('考点讲解'))}">${seaReadingHTML(c,pts,edges,byId,p,index)}</aside>
 </main>
</div>`;
}
// In-place selection: the sky stays put, only the reading column and wires move.
function seaSelect(i){
 const v=seaVisit;if(!v)return;
 const n=v.pts.length,k=((i%n)+n)%n;
 v.index=k;v.p=v.pts[k];
 const root=document.getElementById('voyager');if(!root)return;
 root.querySelectorAll('.v-node').forEach((el,j)=>el.setAttribute('aria-pressed',String(j===k)));
 root.querySelector('.v-wire').innerHTML=seaWires(v.pts,v.edges,k);
 const rd=root.querySelector('.v-reading');
 rd.innerHTML=seaReadingHTML(v.c,v.pts,v.edges,v.byId,v.p,k);
 history.replaceState(null,'','#sea/'+v.c.id+'/'+v.p.id);
}
function reflectText(p,edge,x){
 const a='「'+h(p.title)+'」', b='「'+h(x.title)+'」';
 if(edge.kind==='prerequisite')return t('解释{a}时，用到了{b}的哪个条件？',{a:edge.to===p.id?a:b,b:edge.to===p.id?b:a});
 if(edge.kind==='mention')return t('{a}的原文为什么要提到{b}？',{a:edge.to===p.id?a:b,b:edge.to===p.id?b:a});
 if(edge.kind==='keyword')return t('{a}与{b}用到了相同的词，在两处的含义有什么区别？',{a,b});
 return t('用自己的话说说，{a}和{b}分别解决了什么问题？',{a,b});
}
async function studyPath(){
 const {c,pts,p}=seaVisit;
 // launchStudy 现在先逐点装载题库再成组；罗盘皮肤要在确认开组后才贴上去，
 // 否则会误贴到上一轮的旧 practice 对象。
 const started=await launchStudy(c,'mix',null,pts);
 if(started&&practice){practice.returnTo='sea/'+c.id+'/'+p.id;practice.compass=true}
}
// A compact, source-grounded outline. Use a sentence from the point itself,
// and label the actual evidence on each link instead of inferring causality.
function topicOutline(points,edges){
 const members=new Set(points.map(x=>x.id));
 const local=edges.filter(e=>members.has(e.from)&&members.has(e.to));
 const weight={prerequisite:6,mention:4,keyword:2,context:1};
 const neighbors=id=>local.filter(e=>e.from===id||e.to===id);
 const importance=x=>neighbors(x.id).reduce((sum,e)=>sum+weight[e.kind],0);
 const center=points.reduce((a,b)=>importance(a)>=importance(b)?a:b);
 const rows=points.map((p,i)=>{
  const previous=points[i-1];
  const link=previous&&neighbors(p.id).find(e=>e.from===previous.id||e.to===previous.id);
  const text=String(p.body||p.quote||'').trim();
  const sentences=text.match(/[^。！？\n]+[。！？]?/gu)||[];
  const focus=sentences.find(x=>x.includes(p.title)&&x.trim().length>p.title.length+2)||sentences[0]||text;
  return {p,link,focus:focus.length>180?focus.slice(0,180)+'…':focus};
 });
 const ties=neighbors(center.id).filter(e=>e.kind==='prerequisite'||e.kind==='mention');
 return {center,rows,ties};
}
function openOutline(){
 const {c,pts}=seaVisit;
 const {byId,edges}=connectionsFor(c);
 const {center,rows,ties}=topicOutline(pts,edges);
 const title=x=>'「'+h(x.title)+'」';
 const anchor=ties.length?t('以{center}为线索，重点对照{others}。',{center:title(center),others:[...new Set(ties.map(e=>title(byId.get(e.from===center.id?e.to:e.from))))].join('、')}):
 t('按本组内容逐项对照，从{first}读到{last}。',{first:title(pts[0]),last:title(pts.at(-1))});
 const passage=rows.map(({p,link,focus},i)=>`<div class="outline-item">
 ${link?`<div class="outline-bridge">${ico('link',14)}<b>${h(t(edgeLabels[link.kind]))}</b><span>${h(link.reason)}</span></div>`:''}
 <div class="outline-title"><span>${i+1}</span><a href="#sea/${h(c.id)}/${h(p.id)}">${h(p.title)} ${ico('right',14)}</a></div>
 <div class="outline-fact"><p>${h(focus)}</p>${reference(c,p)}</div></div>`).join('');
 pop('全组串讲',`<div class="outline-view"><p class="note">${anchor}</p>
 <div class="between"><b>${h(t('{points} 个考点 · {materials} 份资料',{points:pts.length,materials:new Set(pts.map(x=>x.sourceId)).size}))}</b>
 <button class="textlink" id="recall" aria-pressed="false">${h(t('隐藏释义，试着复述'))}</button></div>
 ${passage}<div class="actions">${btn('close','返回阅读','','white')}${btn('sea-study','串联练习','flash')}</div></div>`,'wide');
 $('#recall').onclick=e=>{
  const hidden=$('.outline-view').classList.toggle('recalling');
  e.currentTarget.setAttribute('aria-pressed',hidden);
  e.currentTarget.textContent=hidden?t('显示全部释义'):t('隐藏释义，试着复述');
 };
}
