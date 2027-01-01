'use strict';
const workbook = (() => {
const symbols=[
`<svg class="wb-art" viewBox="0 0 248 112" aria-hidden="true">
<defs><pattern id="wb-hatch" width="3" height="4" patternTransform="rotate(30)" patternUnits="userSpaceOnUse"><path d="M0 0V4" stroke="#247471" stroke-width="1.6"/></pattern></defs>
<circle fill="#f3d991" cx="172" cy="44" r="30"/><path d="M4 78l30-15 9 1 10-4 23 14 27 2 21-3 26 6 35-2 36-16 27 15v10H4Z" fill="#dcece4"/>
<g stroke="#245960" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" fill="none">
<path d="M26 25q6-2 10 3 1-6 9-6M131 22q6-1 10 5 4-6 10-6M116 13q4-1 6 3 3-3 7-3"/>
<path d="M50 75V51h14V41h-4v-5h34v6h-5v33" fill="#f8fbf0"/>
<path d="M68 36V23h10v13M73 22v-8M80 36V19m-5 3h10m-9 5h9M58 48V30h-7" />
<path d="M52 33h9v19h-9z" fill="#75a88b"/>
<path d="M67 45h5v4h-5zm9 0h5v4h-5zm-9 10h5v4h-5zm9 0h5v4h-5z" fill="#164151"/>
<path d="M95 51h31v17H95zm33 0h30v17h-30zm33 0h24v17h-24z" fill="#abd0af"/><path d="M95 51h31v16H95zm66 0h24v16h-24z" fill="url(#wb-hatch)"/>
<path d="M114 50V36h31v14zm33 0V36h25v14z" fill="#f9fcf3"/>
<path d="M119 40v6m5-6v6m5-6v6m5-6v6m5-6v6m14-6v6m5-6v6m5-6v6m-31 9v7m6-7v7m6-7v7m6-7v7"/>
<path d="M43 65h127l35-9-15 26-13 5H54Z" fill="#146b70"/>
<path d="M49 75h133l14-5-8 13-12 5H56Z" fill="#83b5ae"/>
<path d="M54 70h80m40 0 3-1" stroke="#f2f5de"/>
<path d="M190 59V35m-4 5h8m-5 1-16 20M209 84q11-3 19 0m-215 1h8m12 1h131m-72 4h103M43 91h30m87 6h13M59 96h50m16 6h19m-47 0h16" />
</g></svg>`,
`<svg class="wb-art" viewBox="0 0 248 112" fill="none" stroke="#646eaa" stroke-width="1.6" aria-hidden="true"><circle cx="160" cy="39" r="30" fill="#ecebf9" stroke="none"/><path d="M37 94H222M117 107V7m-5 6 5-6 5 6m94 76 6 5-6 5M57 17Q117 169 177 17" stroke-linecap="round"/><path d="M103 107 168 11" stroke="#ce9748"/><circle cx="143" cy="78" r="4" fill="#646eaa"/><path d="M67 30V94H168V35" stroke-dasharray="3,4" opacity=".6"/></svg>`,
`<svg class="wb-art" viewBox="0 0 248 112" fill="#faf1df" stroke="#956940" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><circle cx="158" cy="42" r="32" stroke="none" fill="#ffdc98"/><path d="M40 101h159M57 94h123M52 39l65-28 65 28zm9 0v6H175v-6M66 45v43h12V45M99 45v43h12V45M129 45v43h12V45M161 45v43h12V45M58 88h122v6H58zM50 94h138v7H50Z"/><path fill="none" d="M78 34h79l-40-16zM71 49v35m33-35v35m31-35v35m31-35v35"/></svg>`];

 // Keep a snapshot of the round. A correct answer leaves the main wrong list
 // immediately, but its explanation stays available until this view is left.
 const shades=['#4e9189','#8289bb','#d39a53'];
 let all,shown,item,folded,drawerReturn=null;
 const root=()=>$('#wb');
 const front=row=>row.s?questionWord(row.s):row.p.title;
 function prepare(p){
  const mode=p.track?.mode;
  return (['blank','flash'].includes(mode)&&pickForPoint(p,mode))||pickForPoint(p,'mix')||pickForPoint(p,'flash')||null;
 }
 function view(){
  const courses=state.courses.filter(c=>c.points.some(missed));
  if(!courses.length)return `<section class="panel wb-empty"><h1>${h(t('错题本'))}</h1>`+empty('circle','目前没有待练的错题','答错或没记住的考点会自动收在这里。',btn('home','查看课程','book'))+'</section>';
  folded=new Set();
  all=courses.flatMap((c,index)=>c.points.filter(missed).map(p=>({c,p,tint:index%3,last:p.track.last,s:prepare(p)})));
  all.forEach((v,i)=>{v.i=i});
  shown=all;
  const co=getCourse(route[1])||selectedCourse();
  item=all.find(v=>v.c===co&&v.p.id===route[2])||all.find(v=>v.c===co)||all[0];
  rememberCourse(item.c);
  return `<section id="wb" aria-label="${h(t('错题练习'))}">
    <aside class="wb-register">
     <div class="wb-row wb-head"><h1>${h(t('错题本'))}</h1><span id="wb-count"></span>
      <button class="icon wb-close" data-wb="close" aria-label="${h(t('关闭错题目录'))}">${ico('close')}</button></div>
     <div class="wb-tools">
      <label class="search">${ico('search',17)}<input type="search" id="wb-search" placeholder="${h(t('搜索错题'))}" aria-label="${h(t('搜索错题'))}"></label>
      <label class="wb-filter" title="${h(t('筛选课程'))}">${ico('sort',18)}<select id="wb-filter" aria-label="${h(t('筛选错题课程'))}">${pick([['','全部课程'],...courses.map(c=>[c.id,c.name])],'')}</select></label>
     </div>
     <div id="wb-list"></div>
     <div class="wb-row wb-progress"></div>
    </aside>
    <div class="wb-desk"><div id="wb-bar"></div><article class="wb-paper"></article></div>
    <dialog class="wb-drawer" aria-modal="true" aria-label="${h(t('错题目录'))}"></dialog>
  </section>`;
 }
 function directory(){
  const nav=$('#wb-list'),groups=new Map();
  for(const row of shown){
   if(!groups.has(row.c))groups.set(row.c,[]);
   groups.get(row.c).push(row);
  }
  nav.innerHTML=[...groups].map(([c,rows])=>`
   <button class="wb-group" data-wb="fold" data-key="${rows[0].i}" aria-expanded="${!folded.has(c)}">
    <i style="border-color:${shades[rows[0].tint]}"></i><b>${h(c.name)}</b><small>${rows.length}</small>${ico('down',15)}
   </button><div ${folded.has(c)?'hidden':''}>
    ${rows.map(x=>`<button class="wb-entry" data-wb="select" data-key="${x.i}" data-kp="${h(pointKpId(x.p))}" aria-current="${x===item}">
     <span class="wb-num ${x.result?(x.result.ok?'pass':'fail'):''}">${x.result?ico(x.result.ok?'check':'close',16):String(x.i+1).padStart(2,'0')}</span>
     <span><b>${h(x.p.title?.split(' · ')[0]||front(x))}</b><small>${h(x.p.section||sourceOf(c,x.p)?.name||'')} · ${h(pointKpId(x.p))} · ${h(t('掌握度 {n}%',{n:pointMastery(x.p)}))}</small></span>
     ${x.flag?ico('flag',15):''}</button>`).join('')}
   </div>`).join('')||`<p class="wb-none">${h(t('没有匹配的错题'))}</p>`;
  $('#wb-count').textContent=shown.length;
  const done=all.filter(x=>x.result).length;
  $('.wb-progress').innerHTML=`<span>${h(t('本轮已练 {done} / {total}',{done,total:all.length}))}</span>${progress(100*done/all.length)}`;
 }
 function ready(s){
  return s.format==='multi'?!!s.picked?.size:!!s.selected?.trim();
 }
 function sheet(row,idx){
  const {c,p,s,result}=row;
  const self=s?.format==='flash'||s?.format==='open';
  const stem=h(front(row)).replace(/([?!.])\s+(?=[\u4e00-\u9fff])/,'$1<br><span class="wb-translation">');
  let reply='',actions='';
  if(!s){
   reply=`<p class="pre">${h(p.body)}</p><a class="textlink" href="#atlas/${h(c.id)}/${h(p.id)}">${h(t('去知屿查看考点'))} ${ico('arrow',16)}</a>`;
  }else if(self){
   if(s.flipped)reply=quizAnswer(s);
   else reply=`<p class="muted">${h(t('先尝试回忆，再对照答案自评。'))}</p>`;
  }else if(s.choices){
   reply=quizOptions(s,result).replaceAll('data-do="answer"','data-wb="pick"');
  }else{
   reply=`<input id="wb-fill" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="${h(t('输入你的答案'))}" aria-label="${h(t('填写答案'))}" value="${h(s.selected||'')}" ${result?'disabled':''}>`;
  }
  if(result)actions=`${!result.ok?`<button class="btn white" data-wb="variant">${ico('ai',16)} ${h(t('变式一练'))}</button>`:''}<button class="btn white" data-wb="retry">${h(t('再练一次'))}</button><button class="btn primary" data-wb="forward">${idx===shown.length-1?h(t('本轮小结')):h(t('下一题'))} ${ico('arrow',16)}</button>`;
  else if(self)actions=s.flipped?`<button class="btn white" data-wb="forgot">${h(t('还需练习'))}</button><button class="btn primary" data-wb="knew">${s.format==='flash'?h(t('记住了')):h(t('答对了'))}</button>`:
   `<button class="btn primary" data-wb="flip">${ico('flip',16)} ${s.format==='flash'?h(t('翻看答案')):h(t('查看参考答案'))}</button>`;
  else if(s)actions=`<button class="btn white" data-wb="skip">${h(t('不会'))}</button><button class="btn primary" data-wb="submit" ${ready(s)?'':'disabled'}>${h(t('提交答案'))}</button>`;
  const art=c.sample??(/数学|物理|统计/.test(c.name)?1:/管理|政治|历史|法律/.test(c.name)?2:0);
  return `<div class="wb-row wb-intro">
    <div><b>${h(c.name)}　·　${s?h(t(formatName(s))):h(t('考点'))}${row.variant?` <span class="chip gray">${h(t('变式题'))}</span>`:''}</b><p>${h(p.section)}　·　${h(pointKpId(p))}　·　${h(t('掌握度 {n}%',{n:pointMastery(p)}))}</p></div>
    ${symbols[art]||symbols[0]}</div>
   <h2 class="wb-stem" tabindex="-1">${stem}${stem.includes('<br>')?'</span>':''}</h2>${row.aiVariant?`<p class="muted wb-variant-note">${h(t('AI 变式题，可能出错，请对照原文核查。'))}</p>`:''}${reply}
   ${result?`<div class="wb-feedback ${result.ok?'':'incorrect'}" role="status">
    <strong>${result.ok?h(t('答对了')):self?h(t('还需练习')):h(t('正确答案是 {answer}',{answer:keyOf(s)}))}</strong>
    <p class="pre">${h(s.q?.explanation||p.body||'')}</p>
    ${row.last?`<p class="dim">${h(t('上次作答'))}　${h(row.last)}</p>`:''}</div>`:''}
   <div class="actions">${actions}</div>
   <div class="wb-row wb-bottom">${sourceOf(c,p)?reference(c,p):''}
    ${cardOf(p)?`<button class="textlink" data-wb="card">${ico('flash',16)} ${h(t('闪卡背诵'))}</button>`:''}
   </div>
   ${s?`<div class="wb-tips">${quizHints(s,result,false,idx===shown.length-1)}</div>`:''}`;
 }
 function renderDesk(){
  directory();
  const paper=$('.wb-paper'),bar=$('#wb-bar'),j=shown.indexOf(item);
  bar.innerHTML=`<button class="wb-open" data-wb="open">${ico('list',17)} ${h(t('错题本'))}</button>`;
  if(!item){
   paper.innerHTML=empty('search','没有匹配的错题','试试别的关键词或课程。',`<button class="btn soft" data-wb="reset">${h(t('清除筛选'))}</button>`);
   return;
  }
  const {c,p}=item;
  bar.innerHTML+=`<button class="icon" data-wb="previous" ${j<=0?'disabled':''} aria-label="${h(t('上一题'))}">${ico('left',18)}</button>
    <span class="wb-position"><b>${j+1}</b> / ${shown.length}</span>
    <button class="icon" data-wb="next" ${j>=shown.length-1?'disabled':''} aria-label="${h(t('下一题'))}">${ico('right',18)}</button>
    <div class="wb-row wb-side">
     ${stats(c).wrong?btn('study','重练本课错题','flip','small white',`title="${h(t('重练本课错题'))}" aria-label="${h(t('重练本课错题'))}" data-c="${h(c.id)}" data-mode="wrong"`):''}
     <a class="wb-link" href="#sea/${h(c.id)}/${h(p.id)}" aria-label="${h(t('查看关联'))}" title="${h(t('查看关联'))}">${ico('link',17)}<span>${h(t('查看关联'))}</span></a>
     <button class="icon" data-wb="flag" title="${h(t('本轮标记'))}" aria-label="${h(t('本轮标记'))}" aria-pressed="${!!item.flag}">${ico('flag',18)}</button></div>`;
  paper.innerHTML=sheet(item,j);
 }


 function filter(){
  const q=$('#wb-search').value.toLowerCase().trim(),id=$('#wb-filter').value;
  $('.wb-filter').classList.toggle('active',!!id);
  $('.wb-filter').title=$('#wb-filter').selectedOptions[0].text;
  shown=all.filter(x=>(!id||x.c.id===id)&&[x.p.title,x.p.section,front(x),x.c.name].join(' ').toLowerCase().includes(q));
  folded.clear();item=shown[0];
  if(item&&item.c!==selectedCourse()){rememberCourse(item.c);header()}
  renderDesk();$('#wb-list').scrollTop=0;
 }
 function move(x){
  if(!x)return;
  item=x;folded.delete(x.c);rememberCourse(x.c);header();
  const drawer=$('.wb-drawer');
  if(drawer.open)drawer.close();
  renderDesk();
  $('.wb-stem')?.focus({preventScroll:true});
  revealEntry();
  if(root().getBoundingClientRect().top<0)window.scrollTo(0,0);
  upgrade(x);
 }
 // 摘要形态不带题库（lazy-study-content）：激活哪张工单就按需补哪张的题库。
 // 只在未作答、题面确实变了的时候换题并重排台面——不打断正在写的答案，也不无谓地抢焦点。
 async function upgrade(row){
  if(!row||typeof ensurePointStudy!=='function')return;
  const before=front(row);
  try{await ensurePointStudy(row.c.id,row.p.id)}catch(e){return}
  if(item!==row||row.result||row.busy)return;
  const s=row.s;
  if(s&&(s.selected||s.picked&&s.picked.size))return;
  const fresh=prepare(row.p);
  if(!fresh||front({...row,s:fresh})===before)return;
  row.s=fresh;
  renderDesk();
  $('.wb-stem')?.focus({preventScroll:true});
 }
 function revealEntry(){
  const entry=$('.wb-entry[aria-current=true]'),list=$('#wb-list');
  if(!entry)return;
  const box=list.getBoundingClientRect(),active=entry.getBoundingClientRect();
  if(active.top<box.top||active.bottom>box.bottom)list.scrollTop+=active.top-box.top-(box.height-active.height)/2;
 }
 function pickOption(k){
  if(item?.result||item?.busy||item?.s?.choices?.[k]===undefined)return;
  const s=item.s;
  if(s.format==='multi'){
   s.picked??=new Set();
   if(s.picked.has(k))s.picked.delete(k);else s.picked.add(k);
  }else s.selected=s.choices[k];
  $$('#wb .option').forEach((b,i)=>{
   const on=s.format==='multi'?s.picked.has(i):s.selected===s.choices[i];
   b.setAttribute('aria-pressed',on);b.classList.toggle('selected',on);
   b.querySelector('.q-mark').innerHTML=on?ico('check',16):'';
  });
  $('#wb [data-wb=submit]').disabled=!ready(s);
 }
 async function judge(action){
  const row=item;
  if(!row?.s||row.result||row.busy)return;
  const {s,p,c}=row;
  let ok=false,attempt='';
  if(s.format==='open'||s.format==='flash'){
   if(!s.flipped||!['knew','forgot'].includes(action))return;
   ok=action==='knew';attempt=ok?s.format==='flash'?'记住了':'答对了':'还需练习';
  }else if(action==='skip'){
   s.picked=s.selected=undefined;
  }else{
   if(action!=='submit'||!ready(s))return;
   const keys=answerList(s.q);
   if(s.format==='multi'){
    const choices=pickedLabels(s).sort(),right=[...keys].sort();
    attempt=choices.join('、');ok=choices.length===right.length&&choices.every((v,i)=>v===right[i]);
   }else{
    attempt=s.format==='choice'?s.selected:s.selected.trim();
    ok=s.format==='choice'?attempt===keys[0]:normalizeAnswer(attempt)===normalizeAnswer(keys[0]);
   }
  }
  const was=p.track,desk=root();
  row.busy=true;
  const mode=s.format==='flash'?'flash':s.format==='fill'&&s.q.type!=='fill'?'blank':'wrong';
  desk.querySelector('.wb-paper').setAttribute('aria-busy','true');
  await mark(c,p,ok,attempt,mode,s.q?.id||null);
  row.busy=false;
  // mark() reports API errors itself. Never label a failed write as completed.
  if(p.track!==was)row.result={ok,attempt};
  if(!desk||root()!==desk)return;
  $('.wb-paper').removeAttribute('aria-busy');
  header();
  if(item===row){
   renderDesk();
   const focus=$('#wb [data-wb=forward]');
   focus?.focus({preventScroll:true});focus?.scrollIntoView({block:'nearest'});
  }else directory();
 }
 function summary(){
  const done=shown.filter(x=>x.result),right=done.filter(x=>x.result.ok);
  $('.wb-paper').innerHTML=empty('circle',t('本轮答对 {right} / {done} 道题',{right:right.length,done:done.length}),
   t('已练 {done} 道，剩余 {left} 道。答对的考点已从待练错题移出。',{done:done.length,left:shown.length-done.length}),
   `<button class="btn primary" data-wb="again">${done.length===shown.length?h(t('再练本组')):h(t('继续未练题目'))}</button>`);
  $('#wb [data-wb=again]').focus({preventScroll:true});
 }
 function resetRow(row){
  row.result=null;
  row.s=prepItem(row.p,row.s.q,row.s.card,row.s.format);
 }
 // —— 错题变式重练（study-aids D3）：答错后为同一考点换一道题。
 // 接入模型：variantQuestion（tutor.js）生成同考点变式单选，严格校验（见 variantFromReply）；
 // 任何失败静默回落本地题库：另一道题库题 → 挖空派生；全无则如实提示，不假装成功。
 // 变式题不落库（q.id=null 走既有派生题面路径），作答经原有 judge/mark 正常计分。
 function localVariant(row){
  // 兜底逻辑与练习状态机同源：practice.js 的全局 localVariantItem（同考点另一题→挖空→填空转选择）。
  if(typeof localVariantItem==='function')return localVariantItem(row.p,row.s);
  return null;
 }
 async function variant(row){
  if(!row||!row.result||row.result.ok||row.busy)return;
  row.busy=true;
  try{
   let item=null,fromAI=false;
   const canAI=typeof ai!=='undefined'&&!!(ai.ai&&ai.provider)&&!(typeof guestMode!=='undefined'&&guestMode)&&!(typeof offlineSnapshot!=='undefined'&&offlineSnapshot)&&typeof globalThis.variantQuestion==='function';
   if(canAI){
    try{const q=await globalThis.variantQuestion(row.c,row.p,row.s&&row.s.q);if(q)item=prepItem(row.p,q)}catch{}
    fromAI=!!item;
   }
   if(!item)item=localVariant(row);
   if(!item){notify(t('这道题暂时没有可用的变式题。'));return}
   row.s=item;row.result=null;row.variant=true;row.aiVariant=fromAI;
   renderDesk();
   const stem=$('.wb-stem');if(stem)stem.focus({preventScroll:true});
  }finally{row.busy=false}
 }
 function click(e){
  const target=e.target.closest('[data-wb]');
  if(!target)return;
  const {wb,key,i}=target.dataset,drawer=$('.wb-drawer'),index=shown.indexOf(item);
  if(wb==='open'){
   if(!drawer.open)drawerReturn=document.activeElement&&document.activeElement!==document.body&&typeof document.activeElement.focus==='function'?document.activeElement:null;
   drawer.append($('.wb-register'));drawer.showModal();revealEntry();return;
  }
  if(wb==='close'){drawer.close();return}
  if(wb==='select')return move(all[+key]);
  if(wb==='fold'){
   const c=all[+key].c;
   if(folded.has(c))folded.delete(c);else folded.add(c);
   directory();$('#wb [data-wb=fold][data-key="'+key+'"]')?.focus({preventScroll:true});return;
  }
  if(wb==='reset'){
   $('#wb-filter').value='';$('#wb-search').value='';filter();return;
  }
  if(!item)return;
  if(wb==='previous')return move(shown[index-1]);
  if(wb==='next')return move(shown[index+1]);
  if(wb==='flag'){
   item.flag=!item.flag;target.setAttribute('aria-pressed',item.flag);directory();return;
  }
  if(item.busy)return;
  switch(wb){
   case 'card':return withQuizLoad(target,()=>launchStudy(item.c,'flash',item.p,[item.p]));
   case 'pick':return pickOption(+i);
   case 'flip':item.s.flipped=true;renderDesk();$('#wb [data-wb=knew]').focus({preventScroll:true});return;
   case 'submit':case 'skip':case 'knew':case 'forgot':return judge(wb);
   case 'retry':resetRow(item);return move(item);
   case 'variant':return variant(item);
   case 'forward':return index===shown.length-1?summary():move(shown[index+1]);
   case 'again':{
    const left=shown.find(x=>!x.result);
    if(!left)shown.forEach(resetRow);
    return move(left||shown[0]);
   }
  }
 }
 function shortcut(e){
  if(!root()||!item?.s||item.busy||e.defaultPrevented||e.repeat||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||$('dialog[open]'))return;
  const el=e.target,k=e.key;
  if(el.isContentEditable||el.closest('input:not(#wb-fill),textarea,select,a'))return;
  const button=el.closest('button');
  if(button&&!button.closest('.wb-paper'))return;
  if(button&&['Enter',' '].includes(k)&&!(k==='Enter'&&button.dataset.wb==='pick'&&button.getAttribute('aria-pressed')==='true'))return;
  const s=item.s;
  if(!item.result&&s.choices&&/^[a-h1-8]$/i.test(k)){
   const n=Number(k)?Number(k)-1:k.toUpperCase().charCodeAt(0)-65;
   if(n<s.choices.length){e.preventDefault();pickOption(n)}
   return;
  }
  const action=k==='Enter'?(item.result?'forward':'submit'):k===' '?'flip':k==='ArrowLeft'?'forgot':k==='ArrowRight'?'knew':null;
  const target=action&&$('#wb [data-wb='+action+']');
  if(target){e.preventDefault();target.click()}
 }
 function mount(){
  const desk=root();
  if(!desk)return;
  const drawer=$('.wb-drawer'),aside=$('.wb-register');
  drawer.onclose=()=>{
   desk.prepend(aside);
   const back=drawerReturn;drawerReturn=null;
   const active=document.activeElement;
   if(back&&back.isConnected!==false&&typeof back.focus==='function'&&(!active||active===document.body||active===drawer||drawer.contains(active))){
    try{back.focus({preventScroll:true})}catch{}
   }
  };
  drawer.onclick=e=>{if(e.target===drawer)drawer.close()};
  drawer.onkeydown=e=>{if(typeof trapFocusIn==='function')trapFocusIn(drawer,e)};
  desk.onclick=click;
  $('#wb-search').oninput=$('#wb-filter').onchange=filter;
  desk.oninput=e=>{
   if(e.target.id!=='wb-fill'||item.busy)return;
   item.s.selected=e.target.value;$('#wb [data-wb=submit]').disabled=!ready(item.s);
  };
  renderDesk();revealEntry();
  if(item)upgrade(item);
 }
 if(typeof document!=='undefined')document.addEventListener('keydown',shortcut);
 return {view,mount,localVariant,variant};
})();
function workbookView(){return workbook.view()}
function workbookMount(){workbook.mount()}

