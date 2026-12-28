'use strict';
/* AI 增强（可选，默认关）：给海难法庭的题面与台词换一副更活的嗓子。
   纪律：只发当前回合的引文与主张（服务端再校验长度）；结果永远是候选，可一键换回本地模板；
   后端 POST /api/threads/{id}/boost：未配置 503、限流 429、不合规 {fallback:true}，
   任一失败 3 秒内静默回退本地模板并提示一次，本局不再重试；成功次数记入判决书"借模型 n 次"。 */
const BOOST_KEY='zhiyu.debate.boost';
function boostPref(){return localStorage.getItem(BOOST_KEY)==='1'}
function boostSet(v){localStorage.setItem(BOOST_KEY,v?'1':'0')}
const _dbInitB=dbInit,_renderB=renderDebate;
dbInit=function(t){const d=_dbInitB(t);d.boostOn=boostPref();d.boosts=0;d.boostGaveUp=false;d.roundBoost={};return d};
renderDebate=function(){
 _renderB();
 const root=document.querySelector('#kraken');
 if(!root||!debate)return;
 const bar=root.querySelector('.db-bar');
 if(bar&&!bar.querySelector('.db-boost')){
  const on=debate.boostOn,live=typeof ai!=='undefined'&&ai&&ai.ai;
  bar.insertAdjacentHTML('beforeend',
   `<button type="button" class="db-boost${on?' on':''}${live?'':' off'}" data-do="db-boost" aria-pressed="${on}" title="${live?'质询题面由模型改写 · 点击开关':(accountMode?'未接入模型：联系站点管理员配置后可用':'未接入模型：运行「接入模型.cmd」配置后可用')}">AI 增强 · ${live?(on?'开':'关'):'未接入'}</button>`);
 }
 if(debate.phase==='ask'&&debate.boostOn&&!debate.boostGaveUp){
  const i=debate.i,r=debate.rounds[i],b=debate.roundBoost[i];
  if(b&&b.question){
   const q=root.querySelector('.db-q'),ta=root.querySelector('.db-taunt');
   if(q){q.textContent=b.question;q.insertAdjacentHTML('afterend','');
    if(!root.querySelector('.db-boostback'))q.insertAdjacentHTML('beforebegin',
     `<button type="button" class="db-boostback" data-do="db-boost-back">模型改写 · 换回本地题面</button><span class="muted db-boostnote">${h(t('AI 改写可能出错，请对照原文核查。'))}</span>`)}
   if(ta)ta.textContent=`利维坦 · ${b.taunt||''}`;
  }else if(!b){
   debate.roundBoost[i]={pending:true};
   boostAsk(r).then(x=>{
    if(!debate||debate.i!==i)return;
    debate.roundBoost[i]=x||{none:true};
    if(x&&x.question)debate.boosts+=1;
    renderDebate();
   });
  }
 }
};
async function boostAsk(r){
 if(typeof ai==='undefined'||!ai||!ai.ai)return null;
 // 离线（tasks 3.4）：AI 增强直接落本地模板路径，不发请求、不等待、不报错（spec：离线开庭仍可用）。
 if(typeof offlineSnapshot!=='undefined'&&offlineSnapshot)return null;
 if(debate&&debate.boostGaveUp)return null;
 const quote=String(r.frag?r.frag.f.quote:r.q).slice(0,800);
 const claim=String((dbThread()||{}).claim||(dbThread()||{}).title||'').slice(0,200);
 try{
  const job=api('/api/threads/'+debate.tid+'/boost',
   {round:{kind:String(r.kind||'').slice(0,20),quote,claim}});
  const reply=await Promise.race([job,new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),3000))]);
  if(!reply||reply.fallback||typeof reply.question!=='string'||!reply.question.trim())return null;
  return {question:reply.question.trim(),taunt:typeof reply.taunt==='string'?reply.taunt.slice(0,40):'',
   keywords:Array.isArray(reply.keywords)?reply.keywords.filter(k=>typeof k==='string'&&k.length<=6).slice(0,3):[]};
 }catch(e){return null}
}
if(typeof document!=='undefined'){
 document.addEventListener('click',e=>{
  const el=e.target.closest?e.target.closest('[data-do]'):null;
  if(!el||!el.closest('#kraken')||!debate)return;
  const a=el.dataset.do;
  if(a==='db-boost'){
   if(!(typeof ai!=='undefined'&&ai&&ai.ai)){notify('还未接入模型，增强不可用。');return}
   debate.boostOn=!debate.boostOn;boostSet(debate.boostOn);
   if(debate.boostOn&&debate.boostGaveUp){debate.boostGaveUp=false;debate.roundBoost={}}
   renderDebate();
  }else if(a==='db-boost-back'){
   delete debate.roundBoost[debate.i];debate.boostOn=false;boostSet(false);
   notify('已换回本地模板题面。');renderDebate();
  }
 },true);
}
const _boostAsk=boostAsk;
boostAsk=function(r){
 return _boostAsk(r).then(x=>{
  if(!x&&debate&&!debate.boostGaveUp&&debate.boostOn){
   debate.boostGaveUp=true;
   notify('AI 增强暂不可用，已用本地卷宗。',4000);
  }
  return x;
 });
};
