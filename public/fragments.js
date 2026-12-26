'use strict';
// 资料碎片：从原文中划选一句，保留可回到原文的页码与偏移。线索则把这些碎片跨资料串起来。
const fragmentById=id=>(state.fragments||[]).find(f=>f.id===id);
const threadById=id=>(state.threads||[]).find(t=>t.id===id);
// 案号贯穿（court-canvas）：优先读后端 threads.caseNo；后端列未上线时客户端回退——
// 按线程 created 升序的下标 +1。所有渲染只走这个小函数，后端列上线后无缝切换。
function caseNo(t){
 const n=t&&t.caseNo;
 if(Number.isInteger(n)&&n>0)return n;
 const ts=[...(state.threads||[])].sort((a,b)=>(a.created||0)-(b.created||0));
 const i=ts.findIndex(x=>x.id===(t&&t.id));
 return i>=0?i+1:1;
}
const caseNoText=n=>`第 ${String(n).padStart(2,'0')} 案`;
function fragmentSource(f){
 const c=getCourse(f.courseId);
 return c?.sources.find(s=>s.id===f.sourceId);
}
function fragmentPage(f){
 const s=fragmentSource(f);
 return s?.pages?.[f.page]?.label||`第 ${Number(f.page)+1} 页`;
}
function fragmentPlace(f,withCourse=true){
 const c=getCourse(f.courseId),s=fragmentSource(f);
 return [withCourse?c?.name:null,s?.name,fragmentPage(f)].filter(Boolean).join(' · ')||'资料原文';
}
function fragmentWhen(ms){
 if(!ms)return '';
 const d=new Date(ms);
 return `${d.getMonth()+1} 月 ${d.getDate()} 日`;
}
function fragmentCard(f){
 const threads=(state.threads||[]).filter(t=>(t.fragmentIds||[]).includes(f.id));
 return `<article class="fragment-card">
  <div class="between fragment-head"><span class="fragment-meta">${ico('quote',15)}<span>${h(fragmentPlace(f,false))}</span></span>
  <div class="inline">${iconBtn('fragment-source','file','回到原文',`data-f="${h(f.id)}"`)}${iconBtn('edit-fragment','edit','编辑碎片',`data-f="${h(f.id)}"`)}${iconBtn('delete-fragment','trash','删除碎片',`data-f="${h(f.id)}"`)}</div></div>
  <blockquote class="fragment-quote">${h(f.quote)}</blockquote>
  ${f.note?`<p class="fragment-note">${h(f.note)}</p>`:''}
  <div class="fragment-foot"><div class="inline fragment-tags">
   ${(f.tags||[]).map(t=>`<span class="chip gray">#${h(t)}</span>`).join('')}
   ${f.selfOk?`<span class="chip ${f.selfOk===1?'good':'warm'}">${f.selfOk===1?'✓ 记住了':'还需练'} · ${fragmentWhen(f.selfNext)}再来</span>`:''}
   ${threads.map(t=>`<button type="button" class="chip" data-do="open-thread" data-t="${h(t.id)}">${ico('link',13)}${h(t.title)}</button>`).join('')}
  </div>${btn('add-fragment-thread','加入线索','link','white small',`data-f="${h(f.id)}"`)}</div>
 </article>`;
}
function selftestDue(){return (state.fragments||[]).filter(f=>f.selfNext&&f.selfNext<=Date.now())}
function fragmentList(c){
 const fs=(state.fragments||[]).filter(f=>f.courseId===c.id);
 if(!fs.length)return empty('quote','还没有碎片','打开一份原始资料，划选一句重要的话，就能收进知屿；之后还可以把它们串成线索。',btn('panel','打开原始资料','file','soft','data-key="sources"'));
 const due=selftestDue().length;
 return `<div class="fragment-summary"><p class="dim">这里保存你从原文中拾取的句子。回到原文可以核对上下文，加入线索后就能跨资料串联。</p>
 <div class="inline selftest-entry">${btn('selftest-start',due?`开始自测 · ${due} 条到期`:'给第一条来次自测','flash','white small')}${btn('route-import','导入航线','download','white small')}<span class="dim">规则：记住了 +3 天再来，还需练 +1 天再来</span></div>${btn('panel','继续从资料里拾取','file','white small','data-key="sources"')}</div>
 <div class="fragment-list">${fs.map(fragmentCard).join('')}</div>`;
}
async function captureFragment(){
 if(!fragmentDraft||!fragmentContext){notify('请先在原文里划选一段文字。');return}
 const {c,s,page}=fragmentContext,{quote,start,end}=fragmentDraft;
 try{
  // 离线走队列（D4 fragments）：本地先以客户端 id 落一条可见碎片，联网补传后对账以服务端为准。
  const body={courseId:c.id,sourceId:s.id,page,quote,start,end};
  const f=await apiWrite('POST','/api/fragments',body,()=>({id:uid(),...body,created:Date.now(),note:'',tags:[]}));
  state.fragments=[...(state.fragments||[]),f];
  fragmentDraft=null;
  $('#fragment-draft').hidden=true;
  window.getSelection()?.removeAllRanges();
  notify('已收进知屿。可在课程的「碎片」里看到它。');
 }catch(e){notify(e.message||'保存碎片失败。',5000)}
}
function openFragmentSource(fid){
 const f=fragmentById(fid);if(!f)return;
 const c=getCourse(f.courseId),s=c?.sources.find(x=>x.id===f.sourceId);
 if(!s){notify('找不到这条碎片对应的资料了。');return}
 showSource(c,null,s,f.page,f.quote,f.start);
}
function editFragment(fid){
 const f=fragmentById(fid);if(!f)return;
 pop('编辑碎片',`<form id="fragment-form" class="stack">
  <p class="fragment-meta">${ico('quote',15)}${h(fragmentPlace(f))}</p>
  <blockquote class="quote-preview">${h(f.quote)}</blockquote>
  <label class="field">我的笔记<textarea id="fragment-note" rows="3" maxlength="4000" placeholder="写下这句话为什么重要，或者它让你想到了什么">${h(f.note||'')}</textarea></label>
  <label class="field">标签<input id="fragment-tags" maxlength="500" placeholder="用逗号分隔，例如：定义，常考" value="${h((f.tags||[]).join('，'))}"></label>
  <div class="actions">${btn('close','取消','','white')}<button class="btn primary" type="submit">保存</button></div>
 </form>`,'compact');
 $('#fragment-form').onsubmit=async e=>{
  e.preventDefault();
  const tags=$('#fragment-tags').value.split(/[，,]/).map(x=>x.trim().replace(/^#+/,'')).filter(Boolean).slice(0,12);
  const note=$('#fragment-note').value.trim();
  try{
   const saved=await apiWrite('PATCH','/api/fragments/'+f.id,{note,tags},()=>({...f,note,tags})); // 离线入队，本地即时可见
   state.fragments=(state.fragments||[]).map(x=>x.id===saved.id?saved:x);
   closeModal();render(false);notify('碎片已更新。');
  }catch(err){notify(err.message||'保存碎片失败。',5000)}
 };
}
function deleteFragment(fid){
 const f=fragmentById(fid);if(!f)return;
 confirmBox('删除碎片',`将删除这句摘录及笔记，并把它从所有线索中移除。原始资料不受影响。<br><br><span class="dim">${h(f.quote.slice(0,120))}${f.quote.length>120?'…':''}</span>`,async()=>{
  try{
   await apiWrite('DELETE','/api/fragments/'+fid,{},{}) // 离线入队；重放遇 404 视同已删（幂等删除）
   state.fragments=(state.fragments||[]).filter(x=>x.id!==fid);
   state.threads=(state.threads||[]).map(t=>({...t,fragmentIds:(t.fragmentIds||[]).filter(x=>x!==fid)}));
   render(false);notify('碎片已删除。');
  }catch(e){notify(e.message||'删除碎片失败。',5000)}
 },'确认删除',true);
}
function pickThread(fid){
 const f=fragmentById(fid);if(!f)return;
 const threads=[...(state.threads||[])].sort((a,b)=>(b.updated||0)-(a.updated||0));
 pop('加入线索',`<div class="stack">
  <blockquote class="quote-preview">${h(f.quote)}</blockquote>
  ${threads.length?`<p class="dim">选一条线索，把这条碎片接到末尾。</p><div class="thread-options">${threads.map(t=>`<button type="button" class="thread-option" data-do="append-thread" data-t="${h(t.id)}" data-f="${h(f.id)}">
   <span class="thread-option-icon">${ico('link',18)}</span><span class="flex"><b>${h(t.title)}</b><small>${(t.fragmentIds||[]).length} 条碎片${t.note?' · '+h(t.note.slice(0,50)):''}</small></span>${ico('right',16)}
  </button>`).join('')}</div>`:`<p class="muted">还没有线索。新建一条，把第一条碎片放进去。</p>`}
  <div class="actions">${btn('close','取消','','white')}${btn('new-thread-with','新建线索并加入','plus','primary',`data-f="${h(f.id)}"`)}</div>
 </div>`,'compact');
}
async function appendThread(tid,fid){
 const t=threadById(tid);if(!t)return;
 if((t.fragmentIds||[]).includes(fid)){notify('这条碎片已经在这条线索里了。');return}
 try{
  const fragmentIds=[...(t.fragmentIds||[]),fid];
  // 离线：带 base.updated 乐观护栏入队（他端若先改过，重放遇 409 交用户裁决，绝不覆盖）
  const saved=await apiWrite('PATCH','/api/threads/'+t.id,offlineSnapshot&&t.updated!=null?{fragmentIds,base:{updated:t.updated}}:{fragmentIds},()=>({...t,fragmentIds,updated:Date.now()}));
  state.threads=(state.threads||[]).map(x=>x.id===saved.id?saved:x);
  closeModal();render(false);notify('已加入线索「'+saved.title+'」。');
 }catch(e){notify(e.message||'加入线索失败。',5000)}
}
function threadChainItem(f,i,showNote=false){
 return `<div class="chain-item"><span class="chain-num">${i+1}</span><div class="chain-body">
  <blockquote class="chain-quote">${h(f.quote)}</blockquote>
  <button type="button" class="textlink chain-source" data-do="fragment-source" data-f="${h(f.id)}">${ico('file',14)}<span>${h(fragmentPlace(f))}</span>${ico('right',13)}</button>
  ${showNote&&f.note?`<p class="chain-note">${h(f.note)}</p>`:''}
 </div></div>`;
}
function threadCard(t){
 const items=(t.fragmentIds||[]).map(fragmentById).filter(Boolean);
 const courses=new Set(items.map(f=>f.courseId)).size;
 return `<article class="thread-card">
  <div class="between thread-head"><div><span class="chip gray thread-caseno">${caseNoText(caseNo(t))}</span><h2>${h(t.title)}</h2>${t.claim?`<p class="claim-peek pre">${h(t.claim)}</p>`:''}<div class="dim">${items.length} 条碎片${courses?` · 来自 ${courses} 门课程`:''}${t.updated?` · ${fragmentWhen(t.updated)}更新`:''}</div></div>
  <div class="inline">${iconBtn('edit-thread','edit','编辑线索',`data-t="${h(t.id)}"`)}${iconBtn('delete-thread','trash','删除线索',`data-t="${h(t.id)}"`)}</div></div>
  ${t.note?`<p class="thread-note">${h(t.note)}</p>`:''}
  ${items.length?`<div class="thread-chain">${items.slice(0,3).map((f,i)=>threadChainItem(f,i)).join('')}${items.length>3?`<p class="dim chain-more">还有 ${items.length-3} 条碎片，打开查看全部</p>`:''}</div>`:'<p class="muted">这条线索还没有碎片。</p>'}
  <div class="thread-card-actions">${btn('open-thread','展开全文','book','white small',`data-t="${h(t.id)}"`)}${btn('open-debate',(t.debates||[]).length?'再辩一场':'挑战','flag','warm small',`data-t="${h(t.id)}"`)}</div>
 </article>`;
}
function threadsView(){
 const threads=[...(state.threads||[])].sort((a,b)=>(b.updated||0)-(a.updated||0));
 const fragments=state.fragments||[];
 return pageTitle('线索','观海 · 把散落在不同资料里的碎片，按自己的理解串成一条线。',`<span class="inline"><a class="btn white small" href="#darkroom" title="打开证据暗房">${ico('moon',16)}证据暗房</a>${btn('route-import','导入航线','download','white small')}${btn('new-thread','新建线索','plus')}</span>`)+
 `<div class="thread-summary"><span class="thread-summary-copy">${ico('link',18)}<span><b>${threads.length} 条线索</b>，已收集 ${fragments.length} 条碎片</span></span>${btn('home','去资料里拾取','book','white small')}</div>`+
 (threads.length?`<div class="thread-list">${threads.map(threadCard).join('')}</div>`:
 empty('link','还没有线索','打开一份资料，划选最打动你的句子；收藏几条之后，再把它们按自己的理解串起来。',fragments.length?btn('home','去资料里找碎片','book'):btn('import','上传资料','upload')));
}
// 线索 = 论证单元：主张 → 角色化证据链 → 缺口邀请 → 未解决槽。
// 候选建议全部由本地规则算出（共享词/句式），一律"人确认才写入"，无 AI 调用。
const THREAD_ROLES=['定义','例子','结论','支持','限制','反例'];
function threadMembers(t){
 const raw=(t.members&&t.members.length)?t.members:(t.fragmentIds||[]).map(id=>({id}));
 return raw.map(m=>({id:m.id,role:m.role||'',why:m.why||'',f:fragmentById(m.id)})).filter(m=>m.f);
}
function sharedTerm(a,b){
 const set=new Set();
 for(let i=0;i<a.length-1;i++){const g=a.slice(i,i+2);if(/^[\u4e00-\u9fa5]{2}$/.test(g))set.add(g)}
 for(let i=0;i<b.length-1;i++){const g=b.slice(i,i+2);if(set.has(g))return g}
 return '';
}
function roleGuess(q){
 if(/例如|比如|举例|案例/.test(q))return '例子';
 if(/然而|但是|除非|只在|仅|并不|不能/.test(q))return '限制';
 if(/是指|称为|定义为|叫做|指的是/.test(q))return '定义';
 if(/因此|所以|可见|应当|意味着|故/.test(q))return '结论';
 return '';
}
async function saveThread(t,body){
 try{
  // 离线（D4/D7 + spec 冲突裁决）：队列里带上 base.updated 乐观护栏——服务器若已被别处改过会 409，
  // 该条进"待处理"清单由用户选"用我的/用服务器版本"；在线路径维持旧语义（不带 base，行为零变化）。
  const send=offlineSnapshot&&t&&t.updated!=null?{...body,base:{updated:t.updated}}:body;
  const saved=await apiWrite('PATCH','/api/threads/'+t.id,send,()=>({...t,...body,updated:Date.now()}));
  state.threads=(state.threads||[]).map(x=>x.id===saved.id?saved:x);
  render(false);return saved;
 }catch(e){notify(e.message||'保存线索失败。',5000);return null}
}
let threadDraft={};
function membersPayload(t,patchId,patch){
 const members=threadMembers(t).map(m=>m.id===patchId?{...m,...patch}:m);
 return members.map(({id,role,why})=>({id,role,why}));
}
function openThread(tid){
 const t=threadById(tid);if(!t)return;
 threadDraft={};
 renderThreadModal(t);
}
function renderThreadModal(t){
 const ms=threadMembers(t);
 const has=r=>ms.some(m=>m.role===r);
 const gaps=[];
 if(!has('例子'))gaps.push('还缺一个例子——一句具体的，胜过十句抽象的。');
 if(!has('反例')&&!has('限制'))gaps.push('还缺反例或限制——想想这条主张什么时候会失效。');
 const open=t.open||[];
 const chain=ms.map((m,i)=>{
  const prev=i?ms[i-1]:null;
  const guess=!m.role?roleGuess(m.f.quote):'';
  const candWhy=(!m.why&&prev)?sharedTerm(prev.f.quote,m.f.quote):'';
  return `<li class="claim-item">
   <div class="claim-item-head"><span class="chain-num">${i+1}</span>
    <span class="role-chips" role="group" aria-label="${h(`给第 ${i+1} 环标角色`)}">${THREAD_ROLES.map(r=>`<button type="button" class="role-chip${m.role===r?' on':''}" data-do="thread-role" data-t="${h(t.id)}" data-f="${h(m.id)}" data-r="${r}" aria-pressed="${m.role===r}">${r}</button>`).join('')}
    ${guess?`<button type="button" class="role-chip cand" data-do="thread-role" data-t="${h(t.id)}" data-f="${h(m.id)}" data-r="${guess}" title="本地句式猜测 · 采纳才写入">候选 ${guess}？</button>`:''}</span>
    <span class="inline">${iconBtn('fragment-source','file','回到原文',`data-f="${h(m.id)}"`)}</span></div>
   <blockquote class="fragment-quote claim-quote">${h(m.f.quote)}</blockquote>
   <div class="dim claim-place">${h(fragmentPlace(m.f))}</div>
   ${threadDraft.editWhy===m.id?`<div class="why-edit"><input id="why-input" maxlength="500" placeholder="这一环为什么接在上一环后面？" value="${h(m.why)}"><div class="inline">${btn('thread-why-save','保存','check','small',`data-t="${h(t.id)}" data-f="${h(m.id)}"`)}${btn('thread-why-cancel','取消','','white small')}</div></div>`
    :`<div class="why-line${m.why?'':' empty'}">${m.why?ico('link',13)+h(m.why):(candWhy?`${ico('link',13)}<button type="button" class="why-cand" data-do="thread-why-cand" data-t="${h(t.id)}" data-f="${h(m.id)}" data-w="${h(`与前一条共享词「${candWhy}」——先记着，再改写成你的人话`)}" title="本地共享词候选 · 采纳才写入">候选 · 共享词「${h(candWhy)}」，采纳？</button>`:'为什么连？点右侧「改」补一句')}${`<button type="button" class="why-pen" data-do="thread-why-edit" data-f="${h(m.id)}" aria-label="编辑连线理由">${ico('edit',13)}改</button>`}</div>`}
  </li>`;
 }).join('');
 pop(t.title,`<div class="stack claim-view">
  <div class="between thread-head"><div class="dim">${ms.length} 条碎片${t.updated?` · ${fragmentWhen(t.updated)}更新`:''}</div>
   <div class="inline">${btn('edit-thread','编辑','edit','white small',`data-t="${h(t.id)}"`)}${iconBtn('delete-thread','trash','删除线索',`data-t="${h(t.id)}"`)}</div></div>
  <section class="claim-block">
   <span class="claim-label">这条线索的主张</span>
   ${threadDraft.editClaim?`<div class="why-edit"><textarea id="claim-input" rows="2" maxlength="500" placeholder="用一句你自己的话，写下这条线想证明什么">${h(t.claim||'')}</textarea><div class="inline">${btn('thread-claim-save','保存主张','check','small',`data-t="${h(t.id)}"`)}${btn('thread-claim-cancel','取消','','white small')}</div></div>`
    :`<p class="claim-text${t.claim?'':' claim-none'}" tabindex="0" role="button" data-do="thread-claim-edit" data-t="${h(t.id)}">${h(t.claim||'还没写下主张——点开写一句，说清你相信什么。')}</p>`}
   <button type="button" class="btn claim-challenge" data-do="open-debate" data-t="${h(t.id)}">${ico('flag',17)}${(t.debates||[]).length?'再辩一场':'挑战这条主张'}<i class="cc-sub">利维坦用你自己的资料反驳你</i></button>
  </section>
  ${(t.debates||[]).length?`<p class="debate-peek">${ico('flag',13)}${caseNoText(caseNo(t))} · 上次答辩 ${fragmentWhen(t.debates[0].created)} · ${h(t.debates[0].outcome)} · 说清 ${t.debates[0].rounds.filter(x=>x.ok).length}/${t.debates[0].rounds.length}</p>`:''}
  ${t.note?`<p class="thread-note">${h(t.note)}</p>`:''}
  ${ms.length?`<ol class="claim-chain">${chain}</ol>`:'<p class="muted">这条线索还没有碎片。点「编辑」从资料里挑几句。</p>'}
  ${gaps.length?`<section class="gap-band"><p class="gap-title">这条线还缺</p>${gaps.map(g=>`<p class="gap-row">${ico('spark',14)}${h(g)}</p>`).join('')}<p class="gap-foot">空着也正常——缺口是邀请，不是错误。</p></section>`:''}
  <section class="open-band">
   <h3>还没想明白的</h3>
   ${open.map((q,i)=>`<div class="open-row"><span class="pre">${h(q)}</span><button type="button" class="why-pen" data-do="thread-open-del" data-t="${h(t.id)}" data-i="${i}" aria-label="删掉这条未解决">${ico('close',12)}</button></div>`).join('')}
   <div class="why-edit"><input id="open-input" maxlength="300" placeholder="记一个还没解决的真问题（也可以留空）" value="${h(threadDraft.openInput||'')}"><button type="button" class="btn white small" data-do="thread-open-add" data-t="${h(t.id)}">${ico('plus',13)}记下</button></div>
  </section>
  <div class="actions claim-actions">
   <button type="button" class="btn white small" data-do="route-open" data-t="${h(t.id)}" title="把这条线打包成可分享的航线卡">${ico('flag',14)}生成航线卡</button>
   <button type="button" class="btn white small" data-do="recite-open" data-t="${h(t.id)}" title="按链序逐环回忆，检验说不说得出">${ico('book',14)}复述本线</button>
   <button type="button" class="btn white small" data-do="open-prism" data-t="${h(t.id)}" title="同一概念在各资料里的说法对照">${ico('link',14)}从棱镜找对照</button>
   ${btn('close','关闭','','white')}
  </div>
 </div>`,'wide');
 const ci=$('#claim-input')||document.getElementById?.('claim-input');
 if(ci?.focus)ci.focus({preventScroll:true});
 const wi=$('#why-input')||document.getElementById?.('why-input');
 if(wi?.focus)wi.focus({preventScroll:true});
}
function deleteThread(tid){
 const t=threadById(tid);if(!t)return;
 confirmBox('删除线索',`将删除线索「${h(t.title)}」。其中的碎片会保留，之后仍可重新串联。`,async()=>{
  try{
   await apiWrite('DELETE','/api/threads/'+tid,{},{}) // 离线入队；重放遇 404 视同已删
   state.threads=(state.threads||[]).filter(x=>x.id!==tid);
   render(false);notify('线索已删除。');
  }catch(e){notify(e.message||'删除线索失败。',5000)}
 },'确认删除',true);
}
function threadEditor(tid=null,seed=null){
 const t=tid?threadById(tid):null;
 if(tid&&!t){notify('线索不存在。');return}
 let chosen=t?[...(t.fragmentIds||[])].filter(id=>fragmentById(id)):seed?[seed]:[];
 const all=state.fragments||[];
 pop(t?'编辑线索':'新建线索',`<form id="thread-form" class="stack">
  <label class="field">线索标题<input id="thread-title" maxlength="200" required placeholder="例如：从机会成本到沉没成本" value="${h(t?.title||'')}"></label>
  <label class="field">这条线索想说什么<textarea id="thread-note" rows="3" maxlength="4000" placeholder="用自己的话写一句串起这些碎片的理由">${h(t?.note||'')}</textarea></label>
  <div class="thread-order-head between"><h3>串联顺序</h3><span class="dim" id="thread-count"></span></div>
  <ol class="thread-order" id="thread-order"></ol>
  <div class="thread-picker-head between"><h3>挑选碎片</h3><span class="dim">${all.length} 条可选</span></div>
  <div class="thread-pick-list" id="thread-pick-list"></div>
  <div class="actions">${btn('close','取消','','white')}<button class="btn primary" type="submit">保存线索</button></div>
 </form>`,'wide');
 const orderEl=$('#thread-order'),pickEl=$('#thread-pick-list');
 function renderOrder(){
  $('#thread-count').textContent=`${chosen.length} 条`;
  orderEl.innerHTML=chosen.map((id,i)=>{
   const f=fragmentById(id);if(!f)return '';
   return `<li class="thread-order-row"><span class="chain-num">${i+1}</span><span class="flex"><b>${h(f.quote)}</b><small>${h(fragmentPlace(f))}</small></span>
    <span class="inline order-actions">${iconBtn('thread-move','up','上移',`data-move="up" data-id="${h(id)}"`)}${iconBtn('thread-move','down','下移',`data-move="down" data-id="${h(id)}"`)}${iconBtn('thread-move','close','移出线索',`data-move="remove" data-id="${h(id)}"`)}</span></li>`;
  }).join('')||'<li class="order-empty dim">还没有碎片，从下面挑选。</li>';
  pickEl.querySelectorAll('input[data-pick]').forEach(cb=>{cb.checked=chosen.includes(cb.dataset.pick)});
 }
 function renderPick(){
  const byCourse=orderedCourses().map(c=>[c,all.filter(f=>f.courseId===c.id)]).filter(([,fs])=>fs.length);
  pickEl.innerHTML=byCourse.map(([c,fs])=>`<div class="thread-pick-group"><h4>${h(c.name)}</h4>${fs.map(f=>`<label class="thread-pick-row"><input type="checkbox" data-pick="${h(f.id)}" ${chosen.includes(f.id)?'checked':''}><span class="flex"><b>${h(f.quote)}</b><small>${h(fragmentPlace(f,false))}</small></span></label>`).join('')}</div>`).join('')||'<p class="muted">还没有碎片。先到原文里拾取一句，再回来创建线索。</p>';
 }
 renderPick();renderOrder();
 orderEl.onclick=e=>{
  const b=e.target.closest('button[data-move]');if(!b)return;
  const id=b.dataset.id,i=chosen.indexOf(id);if(i<0)return;
  if(b.dataset.move==='remove')chosen.splice(i,1);
  else{const j=b.dataset.move==='up'?i-1:i+1;if(j<0||j>=chosen.length)return;[chosen[i],chosen[j]]=[chosen[j],chosen[i]]}
  renderOrder();
 };
 pickEl.onchange=e=>{
  const cb=e.target.closest('input[data-pick]');if(!cb)return;
  if(cb.checked){if(!chosen.includes(cb.dataset.pick))chosen.push(cb.dataset.pick)}
  else chosen=chosen.filter(id=>id!==cb.dataset.pick);
  renderOrder();
 };
 $('#thread-form').onsubmit=async e=>{
  e.preventDefault();
  const title=$('#thread-title').value.trim();
  if(!title){notify('请填写线索标题。');$('#thread-title').focus();return}
  if(!chosen.length){notify('至少挑选一条碎片，再保存线索。');return}
  const body={title,note:$('#thread-note').value.trim(),fragmentIds:chosen};
  try{
   // 离线走队列（D4 threads）：PATCH 带 base 护栏待 409 裁决；POST 用客户端 id 先建本地线索，联网对账。
   const saved=t
    ?await apiWrite('PATCH','/api/threads/'+t.id,offlineSnapshot&&t.updated!=null?{...body,base:{updated:t.updated}}:body,()=>({...t,...body,updated:Date.now()}))
    :await apiWrite('POST','/api/threads',body,()=>({id:uid(),...body,created:Date.now(),updated:Date.now(),debates:[],open:[]}));
   state.threads=t?(state.threads||[]).map(x=>x.id===saved.id?saved:x):[saved,...(state.threads||[])];
   closeModal();render(false);notify(t?'线索已更新。':'线索已创建。');
  }catch(err){notify(err.message||'保存线索失败。',5000)}
 };
}

// ---- 主动回忆：遮词自测（样稿 25）与线索复述（样稿 26），全部本地规则 ----
function maskSpot(quote){
 const q=String(quote||'');
 const quoted=q.match(/「([^」]{2,12})」/);
 if(quoted)return {text:quoted[1],reason:'引号内优先'};
 const tail=q.match(/([\u4e00-\u9fa5]{2,4})[。！？]?$/);
 if(tail){let w=tail[1];while(w.length>2&&'的了在有和与就都还也只'.includes(w[0]))w=w.slice(1);return {text:w,reason:'句末关键词命中'}}
 let best='';
 for(const seg of q.match(/[\u4e00-\u9fa5]{3,}/g)||[]){if(seg.length>best.length)best=seg}
 if(best.length>=3)return {text:best.slice(0,4),reason:'最长中文段'};
 return null;
}
let selfQueue=null;
function selftestStart(){
 const due=selftestDue();
 const pool=due.length?due:(state.fragments||[]).filter(f=>!f.selfOk);
 if(!pool.length){notify('还没有碎片可以自测。');return}
 selfQueue={ids:pool.map(f=>f.id),i:0,skipped:[],kept:0,stuck:0};
 selftestRender();
}
function selftestAdvance(){
 selfQueue.i++;
 if(selfQueue.i>=selfQueue.ids.length)return selftestDone();
 return selftestRender();
}
function selftestRender(){
 const f=fragmentById(selfQueue.ids[selfQueue.i]);
 if(!f){selfQueue.skipped.push('missing');return selftestAdvance()}
 const spot=maskSpot(f.quote);
 if(!spot){selfQueue.skipped.push(f.id);return selftestAdvance()}
 selfQueue.spot=spot;selfQueue.revealed=false;
 pop('碎片自测',`<div class="stack selftest-view">
  <div class="dim">${selfQueue.i+1} / ${selfQueue.ids.length} 条 · 记住了 +3 天再来，还需练 +1 天再来</div>
  <p class="selftest-sentence pre">${h(f.quote).replace(h(spot.text),`<span class="self-blank">____<i>${spot.text.length} 字</i></span>`)}</p>
  <div class="dim selftest-rule">本机规则遮住 · ${h(spot.reason)} · 不联网选词</div>
  <div class="actions">${btn('self-reveal','回忆，点开核对','eye','white')}<span class="dim">想不起来也可以直接点开</span></div>
 </div>`);
}
function selftestReveal(){
 const f=fragmentById(selfQueue.ids[selfQueue.i]);
 pop('碎片自测',`<div class="stack selftest-view">
  <div class="dim">${selfQueue.i+1} / ${selfQueue.ids.length} 条 · 核对</div>
  <p class="selftest-sentence pre">${h(f.quote).replace(h(selfQueue.spot.text),`<mark class="self-hit">${h(selfQueue.spot.text)}</mark>`)}</p>
  <div class="dim selftest-rule">${h(fragmentPlace(f))}</div>
  <div class="actions">
   ${btn('self-rate','记住了','check','',`data-ok="1"`)}
   ${btn('self-rate','还需练','flag','white',`data-ok="0"`)}
  </div>
 </div>`);
}
async function selftestRate(ok){
 const f=fragmentById(selfQueue.ids[selfQueue.i]);
 try{
  // 离线走队列（D4 selftest）：回显按后端同款口径本地演算（记住 +3 天、还需练 +1 天；selfOk 1=记住 2=待练）。
  const saved=await apiWrite('POST','/api/fragments/'+f.id+'/selftest',{ok},()=>({...f,selfOk:ok?1:2,selfNext:Date.now()+(ok?3:1)*86400000}));
  state.fragments=(state.fragments||[]).map(x=>x.id===saved.id?saved:x);
  ok?selfQueue.kept++:selfQueue.stuck++;
  render(false);
  return selftestAdvance();
 }catch(e){notify(e.message||'记录失败。',5000)}
}
function selftestDone(){
 const q=selfQueue;selfQueue=null;
 pop('碎片自测 · 收尾',`<div class="stack selftest-view">
  <div class="selftest-done"><b>${q.kept}</b> 记住了 · <b>${q.stuck}</b> 还需练 · <b>${q.skipped.length}</b> 跳过（遮不了）</div>
  <p class="dim">还需练的明天再来，记住的 3 天后再见。没有打分，只有下次见面的时间。</p>
  <div class="actions">${btn('close','回到碎片','','white')}</div>
 </div>`);
}
let reciteState=null;
function reciteThread(tid){
 const t=threadById(tid);if(!t)return;
 reciteState={tid,i:0,revealed:false,done:false};
 reciteRender();
}
function reciteRender(){
 const t=threadById(reciteState.tid),ms=threadMembers(t),i=reciteState.i;
 if(reciteState.done){
  return pop('复述本线 · 收尾',`<div class="stack selftest-view">
   <p>整条线过完了。你自己判断：</p>
   <div class="actions">
    ${btn('recite-judge','说清了','check','',`data-ok="1"`)}
    ${btn('recite-judge','卡住了','flag','white',`data-ok="0"`)}
   </div>
  </div>`);
 }
 const m=ms[i];
 pop('复述本线',`<div class="stack selftest-view">
  <div class="dim">第 ${i+1} / ${ms.length} 环 · 先在心里说，再核对</div>
  ${reciteState.revealed?`<blockquote class="fragment-quote">${h(m.f.quote)}</blockquote><div class="dim selftest-rule">${h(fragmentPlace(m.f))}</div>
   <div class="actions">${btn('recite-next',i+1<ms.length?'下一环':'复述完了','arrow')}</div>`
  :`<p class="selftest-sentence pre">${h(m.f.quote.slice(0,6))}＿＿＿＿（第 ${i+1} 环 · ${h(fragmentPlace(m.f,false))}）</p>
   <div class="actions">${btn('recite-reveal','回忆，点开核对','eye','white')}</div>`}
 </div>`);
}
