/* 知屿 AE 主题共用工具：真实碎片、原文入口与设计稿中的 #kt 弹层。
   只在 #ae-atlas / #ae-darkroom 的 Shadow DOM 内使用；不加载示例课数据。 */
(function(){
'use strict';
const AE=window.AE=window.AE||{};
const MODAL_LOCK='ae-modal-open';

function norm(s){return String(s==null?'':s).replace(/\s+/g,' ').trim();}
function keyOf(s){return norm(s).replace(/\s+/g,'');}
function fragments(){return (state.fragments||[]).filter(f=>f&&f.id);}
function getCourseOf(f){return getCourse(f.courseId);}
function sourceFor(f){
 const c=getCourseOf(f);
 if(!c)return null;
 try{const s=fragmentSource(f);if(s)return s;}catch(e){}
 return (c.sources||[]).find(s=>s.id===f.sourceId)||null;
}
function pageFor(f){
 const s=sourceFor(f);if(!s)return null;
 const pg=(s.pages||[])[Number(f.page)];
 return pg||null;
}
function courseLabel(c){
 if(!c)return '';
 const dup=(state.courses||[]).some(x=>x.id!==c.id&&x.name===c.name);
 // honest-polish D1：示例课在任何选择器/索引处都必须带「示例」标识，不裸名冒充自己的课。
 return c.name+(c.sample!=null?' '+t('示例'):'')+(dup?' · '+String(c.id).slice(0,4):'');
}
function fragmentLabel(f,withCourse=true){
 const c=getCourseOf(f),s=sourceFor(f),pg=pageFor(f);
 return [withCourse&&c?c.name:'',s&&s.name?s.name:'',pg&&pg.label?pg.label:''].filter(Boolean).join(' · ')||t('资料原文');
}
function pointOfFragment(f){
 const c=getCourseOf(f);if(!c)return null;
 const fq=keyOf(f.quote);if(!fq)return null;
 let best=null,score=0;
 (c.points||[]).forEach((p,i)=>{
  if(p.sourceId&&f.sourceId&&p.sourceId!==f.sourceId)return;
  if(p.page!=null&&f.page!=null&&Number(p.page)!==Number(f.page))return;
  const pq=keyOf(p.quote);if(!pq)return;
  let s=0;
  if(fq===pq)s=10000000+pq.length;
  else if(fq.length>=3&&pq.length>=3){
   if(pq.includes(fq))s=fq.length;
   else if(fq.includes(pq))s=pq.length;
  }
  if(s>score){score=s;best={c,p,index:i};}
 });
 return best;
}
function hasPoint(c,p){
 if(!c||!p)return false;
 const pk=keyOf(p.quote);if(!pk)return false;
 return fragments().some(f=>{
  if(f.courseId!==c.id||f.sourceId!==p.sourceId)return false;
  if(p.page!=null&&f.page!=null&&Number(p.page)!==Number(f.page))return false;
  const fk=keyOf(f.quote);
  return fk===pk||(fk.length>=4&&pk.includes(fk))||(pk.length>=4&&fk.includes(pk));
 });
}
function fileNameOf(s){
 return s&&s.name?String(s.name).replace(/\.[^.]+$/,''):'';
}
function titleOfFragment(f){
 const m=pointOfFragment(f);
 if(m&&m.p.title)return m.p.title;
 const s=sourceFor(f);
 return fileNameOf(s)||norm(f.quote).slice(0,24)||t('未命名碎片');
}
function courseLabelForPair(a,b){
 const ca=getCourseOf(a),cb=getCourseOf(b);
 const la=courseLabel(ca),lb=courseLabel(cb);
 return [la,lb].filter((x,i,arr)=>x&&arr.indexOf(x)===i).join(' × ');
}
function pageLabelOf(p,s){
 return (s&&s.pages&&s.pages[p&&p.page]!=null&&s.pages[p.page].label)||'';
}
function notifyFragments(){
 try{document.dispatchEvent(new CustomEvent('ae:fragments'));}catch(e){}
}
async function savePoint(c,p){
 if(!c||!p)throw new Error(t('找不到这个考点。'));
 const s=(c.sources||[]).find(x=>x.id===p.sourceId);
 if(!s)throw new Error(t('这条考点没有关联的原文资料。'));
 const quote=String(p.quote||'').trim();
 if(!quote)throw new Error(t('这条考点没有可直接拾取的引文。打开原文划选一句。'));
 await ensureSourceText(c.id,s.id);
 const pages=s.pages||[];
 let pageNumber=Number.isInteger(p.page)?p.page:-1;
 if(pageNumber<0||pageNumber>=pages.length){
  pageNumber=pages.findIndex(pg=>typeof pg.text==='string'&&pg.text.includes(quote));
 }
 if(pageNumber<0)throw new Error(t('原文中没有找到这句话。'));
 const pg=pages[pageNumber];
 const start=typeof pg.text==='string'?pg.text.indexOf(quote):-1;
 if(start<0)throw new Error(t('原文中没有找到这句话。请打开原文重新划选。'));
 const fbody={courseId:c.id,sourceId:s.id,page:pageNumber,quote,start,end:start+quote.length};
 // 暗房拾取也走离线队列（D4 fragments POST）：断网时先落本地碎片，联网补传。
 const saved=await apiWrite('POST','/api/fragments',fbody,()=>({id:uid(),...fbody,created:Date.now(),note:'',tags:[]}));
 state.fragments=[...(state.fragments||[]),saved];
 notifyFragments();
 return saved;
}
function installCaptureBridge(){
 if(window.__aeCaptureBridge||typeof window.captureFragment!=='function')return;
 window.__aeCaptureBridge=true;
 const original=window.captureFragment;
 window.captureFragment=async function(){
  const out=await original.apply(this,arguments);
  notifyFragments();
  return out;
 };
}
function attachKt(shadow,accent){
 const dlg=shadow.querySelector('#kt');
 if(!dlg)return null;
 const host=shadow.host;
 let opener=null;
 if(accent){dlg.style.setProperty('--kt',accent);host.style.setProperty('--kt',accent);}
 if(!dlg.__aeBound){
  dlg.__aeBound=true;
  dlg.setAttribute('aria-modal','true');
  dlg.addEventListener('keydown',e=>{if(typeof trapFocusIn==='function')trapFocusIn(dlg,e)});
  dlg.addEventListener('click',e=>{
   if(e.target.closest('[data-ae-close]')){if(dlg.open)dlg.close();}
  });
  dlg.addEventListener('click',e=>{
   if(e.target===dlg&&dlg.open)dlg.close();
  });
  dlg.addEventListener('close',()=>{
   host.classList.remove(MODAL_LOCK);
   const back=opener;opener=null;
   if(back&&back.isConnected!==false&&typeof back.focus==='function'){try{back.focus({preventScroll:true})}catch{}}
  });
 }
 return {
  dialog:dlg,
  open(title,body,onMount){
   dlg.onclick=null;
   if(!dlg.open)opener=(shadow.activeElement||document.activeElement)||null;
   dlg.setAttribute('aria-labelledby','kt-title');
   dlg.innerHTML=`<div class="kt-top"><h2 id="kt-title">${h(title)}</h2><button type="button" data-ae-close aria-label="${h(t('关闭'))}">${ico('close',19)}</button></div><div class="kt-content">${body}</div>`;
   if(!dlg.open)dlg.showModal();else dlg.scrollTop=0;
   host.classList.add(MODAL_LOCK);
   if(typeof onMount==='function')onMount(dlg);
  },
  close(){if(dlg.open)dlg.close();else host.classList.remove(MODAL_LOCK);}
 };
}
function statusOf(tr){
 const st=tr&&tr.track||{};
 return st.ok===true?t('已练对'):st.ok===false?t('待重练'):t('未学习');
}
function matchesStatus(p,mode){
 const st=p&&p.track||{}; // 局部变量不得叫 t——会遮蔽全局 t()（i18n core.js:57 同款纪律）
 if(mode==='todo')return st.ok!==true;
 if(mode==='miss')return st.ok===false;
 if(mode==='ok')return st.ok===true;
 if(mode==='focus')return p.priority===3;
 return true;
}
function openSearch(kt,c,onPick){
 if(!kt||!c)return;
 kt.open(t('考点索引'),`<div class="kt-field">
  <input type="search" id="kt-search" aria-label="${h(t('搜索考点'))}" placeholder="${h(t('搜索考点、章节、正文或资料'))}">
  <select id="kt-status" aria-label="${h(t('筛选练对情况'))}">
   <option value="all">${h(t('全部考点'))}</option><option value="todo">${h(t('待学习'))}</option><option value="miss">${h(t('待重练'))}</option><option value="focus">${h(t('重点'))}</option><option value="ok">${h(t('已练对'))}</option>
  </select></div><div id="kt-hits"></div>`,dialog=>{
  const input=dialog.querySelector('#kt-search'),sel=dialog.querySelector('#kt-status'),hits=dialog.querySelector('#kt-hits');
  const render=()=>{
   const needle=input.value.trim().toLowerCase(),mode=sel.value;
   const rows=(c.points||[]).map((pt,i)=>({pt,i})).filter(({pt})=>{
    if(!matchesStatus(pt,mode))return false;
    if(!needle)return true;
    const s=sourceOf(c,pt);
    const place=s?(s.name+' '+(s.pages&&s.pages[pt.page]&&s.pages[pt.page].label||'')):'';
    return [pt.title,pt.section,pt.body,place].join(' ').toLowerCase().includes(needle);
   });
   hits.innerHTML=`<small>${h(c.name)}　·　${h(t('{n} 个考点',{n:rows.length}))}</small>`+rows.map(({pt,i})=>`<button type="button" class="kt-line" data-ae-point="${i}"><span><b>${h(pt.title||t('未命名考点'))}</b><small>${h(pt.section||t('未分章'))}　${h(statusOf(pt))}</small></span>${ico('right',16)}</button>`).join('')+(rows.length?'':`<p class="kt-note">${h(t('换个关键词或筛选条件试试。'))}</p>`);
  };
  input.addEventListener('input',render);
  sel.addEventListener('change',render);
  hits.addEventListener('click',e=>{
   const b=e.target.closest('[data-ae-point]');if(!b)return;
   const i=Number(b.dataset.aePoint);
   kt.close();
   if(Number.isFinite(i)&&typeof onPick==='function')onPick(i);
  });
  render();
  requestAnimationFrame(()=>input.focus());
 });
}
function openLibrary(kt,c){
 if(!kt||!c)return;
 const sources=c.sources||[];
 let html=sources.map(s=>{
  const pages=s.pages||[];
  if(!pages.length)return '';
  return `<h3>${h(s.name)}</h3>`+pages.map((pg,k)=>{
   const pts=(c.points||[]).map((p,i)=>({...p,i})).filter(p=>p.sourceId===s.id&&Number(p.page)===k);
   const title=pts.length?(pts[0].section||t('未分章')):(pg.label||t('原文'));
   return `<button type="button" class="kt-line" data-ae-src="${h(s.id)}" data-ae-page="${k}"><span><b>${h(title)}</b><small>${h(pg.label||'')}　·　${h(t('{n} 个考点',{n:pts.length}))}</small></span>${ico('right',16)}</button>`;
  }).join('');
 }).join('');
 html=`<p class="kt-note">${h(c.name)}　${h(t('点开一页原文，划选正文后点「拾为碎片」即可收进碎片夹。'))}</p>`+(html||`<p class="kt-note">${h(t('这门课还没有原始资料。'))}</p>`);
 kt.open(t('原始资料'),html,dialog=>{
  dialog.onclick=e=>{
   const b=e.target.closest('[data-ae-src]');if(!b)return;
   const s=sources.find(x=>x.id===b.dataset.aeSrc);
   if(!s)return;
   const page=Number(b.dataset.aePage);
   kt.close();
   showSource(c,null,s,page);
  };
 });
}
function openFragments(kt,opts){
 opts=opts||{};
 if(!kt)return;
 const list=fragments();
 const c=opts.courseId&&getCourse(opts.courseId);
 const actions=opts.actions!==false;
 const chosenPool=c?list.filter(f=>f.courseId===c.id):[];
 const pairSource=(chosenPool.length>=2?chosenPool:list).slice(0,2);
 const compareDisabled=list.length<2;
 const goAtlas=opts.atlasHref||'';
 const top=actions?`<div class="kt-field">
  <button type="button" class="kt-action" data-ae-thread>${ico('link',16)}${h(t('串成线索'))}</button>
  <button type="button" class="kt-action" data-ae-compare ${compareDisabled?'disabled':''} title="${compareDisabled?h(t('至少需要两条碎片')):''}">${ico('book',16)}${h(t('并排对读'))}</button>
 </div>`:'';
 const atlas=goAtlas?`<div class="kt-field"><button type="button" class="kt-action" data-ae-atlas>${ico('book',16)}${h(t('去群屿图志拾取碎片'))}</button></div>`:'';
 const body=`${top}<p class="kt-note">${h(t('按拾取顺序排列。点一条可以回到原文；并排对读会把两条碎片带进证据暗房。'))}</p>${atlas}`+list.map(f=>`<button type="button" class="kt-line" data-ae-frag="${h(f.id)}"><span><b>${h(f.quote)}</b><small>${h(fragmentLabel(f))}</small></span>${ico('book',16)}</button>`).join('')+(list.length?'':`<p class="kt-note">${h(t('还没有碎片。到原文里划选一句话，再回来。'))}</p>`);
 kt.open(opts.title||t('碎片夹 · {n}',{n:list.length}),body,dialog=>{
  dialog.onclick=e=>{
   const item=e.target.closest('[data-ae-frag]');
   if(item){kt.close();openFragmentSource(item.dataset.aeFrag);return;}
   if(e.target.closest('[data-ae-thread]')){kt.close();navigate('threads');return;}
   if(e.target.closest('[data-ae-compare]')){
    if(pairSource.length<2)return;
    kt.close();
    navigate('darkroom/'+pairSource.map(f=>encodeURIComponent(f.id)).join('/'));
    return;
   }
   if(e.target.closest('[data-ae-atlas]')){kt.close();navigate(goAtlas);}
  };
 });
}
AE.fragments=fragments;
AE.fragmentLabel=fragmentLabel;
AE.fragmentSource=sourceFor;
AE.fragmentPage=pageFor;
AE.pointOfFragment=pointOfFragment;
AE.hasPoint=hasPoint;
AE.titleOfFragment=titleOfFragment;
AE.courseLabel=courseLabel;
AE.courseLabelForPair=courseLabelForPair;
AE.savePoint=savePoint;
AE.notifyFragments=notifyFragments;
AE.attachKt=attachKt;
AE.openSearch=openSearch;
AE.openLibrary=openLibrary;
AE.openFragments=openFragments;
installCaptureBridge();
})();
