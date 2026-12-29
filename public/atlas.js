/* 知屿 · 群屿图志（A 样稿落地）
   独立 Shadow DOM 页面；路由 #atlas/<courseId>；真实课程、考点、原文和碎片。 */
(function(){
'use strict';
const AE=window.AE;
const BRAND='<svg viewBox="0 0 46 43" fill="none" aria-hidden="true"><circle cx="34" cy="11" r="6" fill="#df612c"/><path d="M23 2 6 28l17-6zM26 12l12 14-12-4zM2 29q7 5 16 2c9-4 13 2 24-2l-6 6H10z" fill="#123c50"/><path d="M8 39q7-3 13 0t12 0 11-1" stroke-width="2.1" stroke="#123c50" stroke-linecap="round"/></svg>';
const MODES=[['mix','edit','综合练习'],['flash','flash','闪卡背诵'],['mock','clock','限时测验'],['wrong','wrong','错题重练']];
const TOP=[['search','search','考点索引'],['library','folder','原始资料'],['fragments','quote','碎片夹'],['full','book','完整知屿'],['thread','link','线索']];

/* —— atlas-lights 纯函数层（D1/D5/D6/D3）——收尾 } 顶格是测试 fnSlice 的取法契约。
   岛灯谓词与整章完成勾、#mastery 计数三处同源：known 判定全文件只住在 atlasKnown 一处。 */
function atlasKnown(pt){
 return !!(pt&&pt.track&&pt.track.ok===true);
}

function atlasIslandLit(list,itemsOf){
 if(!list||!list.length)return false;
 return list.every(i=>atlasKnown(itemsOf(i)));
}

function atlasPlacardLabel(name,i,n,m,tr){
 const vars={no:String(i+1).padStart(2,'0'),name:name,n:n,m:m};
 const fmt=k=>typeof tr==='function'?tr(k,vars):k.replace(/\{(\w+)\}/g,(m0,x)=>Object.prototype.hasOwnProperty.call(vars,x)?String(vars[x]):m0);
 return fmt(n>0&&n===m?'第 {no} 章 {name} · 已亮 {n}/{m} 考点 · 已点亮':'第 {no} 章 {name} · 已亮 {n}/{m} 考点');
}

function atlasPlacesText(at,total,countOf,tr){
 const pad=x=>String(x).padStart(2,'0');
 const fmt=(k,v)=>typeof tr==='function'?tr(k,v):k.replace(/\{(\w+)\}/g,(m0,x)=>Object.prototype.hasOwnProperty.call(v,x)?String(v[x]):m0);
 let s=fmt('第 {no} 章  /  {total}',{no:pad(at+1),total:pad(total)});
 if(total>4)s+=fmt('　地图标出前四章');
 for(let i=4;i<total;i++){
  const c=countOf(i)||[0,0];
  s+=fmt('　第 {no} 章 亮 {a}/{b}',{no:pad(i+1),a:c[0],b:c[1]});
 }
 return s;
}

function atlasMakeLitGate(opts){
 const prev={};
 let firstDrawDone=false;
 return {
  shouldAnimate:function(i,lit){
   if(!lit)return false;
   if(firstDrawDone&&prev[i])return false;
   try{
    if(opts.reduced())return false;
    var ak=opts.accountKey();
    if(!ak)return false;
    var k='zhiyu.atlas.'+ak+'.'+opts.courseId+'.'+i;
    if(opts.seen(k))return false;
    opts.mark(k);
    return true;
   }catch(e){return false}
  },
  endFrame:function(flags){
   for(var i=0;i<flags.length;i++)prev[i]=!!flags[i];
   firstDrawDone=true;
  }
 };
}

function atlasView(){return '<div id="ae-atlas" class="ae-theme"></div>';}

function atlasMount(){
 const host=document.querySelector('#ae-atlas');if(!host)return;
 const course=current()||selectedCourse();
 if(!course)return;
 const shadow=host.shadowRoot||host.attachShadow({mode:'open'});
 // 夜航主题下灯色换 #efd199：host-context 在 FF 缺席，用宿主属性兜底（进页定格，切主题下次进页生效）
 if(document.documentElement&&document.documentElement.dataset&&document.documentElement.dataset.theme==='dark')host.setAttribute('data-theme','dark');
 // 英文文案迁移（v35）：shadow DOM 内选不中 html[lang]，与主题同款用宿主属性兜底（英文窄屏顶栏适配，见 atlas.css）
 if(document.documentElement&&document.documentElement.lang==='en')host.setAttribute('data-lang','en');
 shadow.innerHTML=`<link rel="stylesheet" href="atlas.css">
  <dialog id="kt" aria-labelledby="kt-title"></dialog><div id="kt-alert" role="status"></div>
  <header class="mast">
   <a class="brand" href="#home" title="${h(t('回到我的资料'))}">${BRAND}${h(t('知屿行舟'))}<small>${h(t('知屿'))}</small></a>
   <div class="mast-end" id="nav"></div>
  </header>
  <div class="atlas-main">
   <div class="titlebar"><div class="course"><h1>${h(t('群屿图志'))}</h1><label id="picker"></label></div><div class="progress" id="mastery"></div></div>
   <div class="spread">
    <section class="chart" aria-label="${h(t('章节地图'))}">
     <div class="map"><img alt="${h(t('帆船港、瀑布山、灯塔和渔村组成的四座岛'))}" src="assets/atlas-map.webp"><div id="pins"></div></div>
     <div class="atlas-key"><span class="key"><i></i>${h(t('点击岛屿，切换章节'))}</span><span class="lit-legend">${h(t('一座岛的每颗考点都练到末次答对，岛才亮。'))}</span><span id="places"></span></div>
    </section>
    <section class="folio" aria-label="${h(t('考点手册'))}" id="reader"></section>
   </div>
   <div class="strip" id="strip"></div>
  </div>`;
 window.RouteAssets?.styleShadow(host,shadow,'atlas.css');
 const q=sel=>shadow.querySelector(sel);
 const kt=AE.attachKt(shadow,'#105c66');
 const all=course.points||[];
 const sections=()=>[...new Set(all.map(x=>x.section||t('未分章')))];
 const itemsOf=chapter=>all.map((_,i)=>i).filter(i=>(all[i].section||t('未分章'))===chapter);
 const known=atlasKnown;
 const num=n=>String(n).padStart(2,'0');
 let p=initialPoint();
 let saving=false;
 // 详情里的「关联题目 / 关联闪卡」计数需要题库：摘要形态按需回灌一次（失败不重试、不打扰）。
 const studyTried=new Set();
 // D3 一次性见证门：reduced-motion / 游客无账户键 / 本机已见 → 不放动效（灯照常静态亮）。
 // seen 读失败按"已见过"处理：无键环境宁可不弹，不虚报首见。
 // 有意不对称于 milestoneClaimable（core.js 拦 guestMode/volatile/offlineSnapshot）：
 // 游客/volatile 走示例课，考点无 track→岛永不 lit，shouldAnimate 在 !lit 处即返回，
 // 根本摸不到抑制键；离线快照里的"亮"是派生状态而非刚发生的事件，本机首见即真首见。
 // localStorage 写失败（配额/隐私写阻断）时回退 sessionStorage 做会话级抑制，
 // 同标签页内切章重绘不再重播；两级全败只剩内存 firstDraw 门，最坏每次进页重播一次
 // 入场动效——纯观感降级，灯的真值从不依赖抑制键，可接受。
 const litGate=atlasMakeLitGate({
  courseId:course.id,
  reduced:()=>{try{return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}catch{return false}},
  accountKey:()=>{try{return (typeof currentAccountKey==='function'&&currentAccountKey())||''}catch{return ''}},
  seen:k=>{try{if(localStorage.getItem(k)==='1')return true}catch{return true}try{if(sessionStorage.getItem(k)==='1')return true}catch{}return false},
  mark:k=>{try{localStorage.setItem(k,'1')}catch{try{sessionStorage.setItem(k,'1')}catch{}}}
 });

 function initialPoint(){
  if(typeof route!=='undefined'&&route[0]==='atlas'&&route[2]){
   const at=all.findIndex(x=>x.id===route[2]);if(at>=0)return at;
  }
  const at=all.findIndex(x=>!known(x));
  return at>=0?at:0;
 }
 function pName(pt){return pt&&pt.section?pt.section:t('未分章');}

 function top(){
  if(!q('#nav'))return;
  // 解构参数不得叫 t——遮蔽全局 t()（core.js:57 同款地雷，i18n 门禁已扫 atlas.js）；顺手接线标签。
  q('#nav').innerHTML=TOP.map(([a,icon,lbl])=>`<button type="button" data-a="${a}" class="${a==='thread'?'to-thread':''}" aria-label="${h(t(lbl))}" title="${h(t(lbl))}">${ico(icon,17)}<span>${h(t(lbl))}</span></button>`).join('');
  q('#picker').innerHTML=`<span class="c-name">${h(AE.courseLabel(course))}</span>${ico('down',15)}<select aria-label="${h(t('切换课程'))}">${orderedCourses().map(x=>`<option value="${h(x.id)}" ${x.id===course.id?'selected':''}>${h(AE.courseLabel(x))}</option>`).join('')}</select>`;
  const sel=q('#picker select');
  if(sel)sel.addEventListener('change',e=>{const id=e.target.value;if(getCourse(id))location.hash='atlas/'+encodeURIComponent(id);});
 }

 function emptySubject(){
  q('#mastery').innerHTML=`<div><small>${h(t('考点 0 个——先把资料整理成考点'))}</small></div>`;
  q('#pins').innerHTML='';
  q('#places').textContent=t('暂无章节');
  q('#reader').innerHTML=`<div class="topline"><span>${h(course.name)}</span><span class="attrib">${ico('file',15)} ${h(t('{n} 份资料',{n:course.sources&&course.sources.length||0}))}</span></div>
   <h2>${h(t('还没有考点'))}</h2><div class="insight"><p class="definition">${h(t('这门课还没有可读的考点。点上方「完整知屿」可以直接整理考点，或在原文里拾一个碎片。'))}</p></div>
   <button type="button" class="original" data-a="library">${ico('folder',15)} ${h(t('原始资料'))} ${ico('right',12)}</button>`;
  q('#strip').innerHTML=`<span>${h(course.name)}　/　${h(t('{n} 章',{n:0}))}</span>`;
 }

 function draw(){
  if(!all.length){emptySubject();return;}
  if(!Number.isInteger(p)||p<0||p>=all.length)p=initialPoint();
  const cur=all[p];
  const chapters=sections(),chapter=pName(cur),list=itemsOf(chapter),at=Math.max(0,chapters.indexOf(chapter));
  const n=all.filter(known).length,step=Math.max(1,Math.ceil(all.length/64));
  // honest-polish D1：示例课的种子 track 不是你的战绩——与首页 courseRow/bookInfo 同款降级：
  // 头条换成示例声明、隐藏种子计数（#picker 课程名也经 AE.courseLabel 带「示例」）。
  q('#mastery').innerHTML=course.sample!=null
   ? `<div><small>${h(t('示例课程 · 不计入你的战绩'))}</small></div>`
   : `<div><small>${h(t('已练对 {known} / {n} 个考点',{known:n,n:all.length}))}</small><i aria-hidden="true">${all.filter((_,i)=>i%step===0).map(x=>`<s class="${known(x)?'filled':''}"></s>`).join('')}</i></div>`;
  const positions=[[25,39],[75,42],[27,86],[75,85]];
  const litFlags=[];
  q('#pins').innerHTML=chapters.slice(0,4).map((s,i)=>{
   const [x,y]=positions[i],idx=itemsOf(s),cn=idx.filter(j=>known(all[j])).length;
   const lit=atlasIslandLit(idx,j=>all[j]);
   litFlags[i]=lit;
   const anim=litGate.shouldAnimate(i,lit);
   const label=atlasPlacardLabel(s,i,cn,idx.length,t);
   return `<button type="button" class="placard${lit?' lit':''}${anim?' lit-enter lit-breathe':''}" style="left:${x}%;top:${y}%" data-chapter="${i}" aria-pressed="${at===i}" aria-label="${h(label)}" title="${h(label)}"><span><em>${num(i+1)}</em>${h(s)}${lit?ico('circle',14):''}</span></button>`;
  }).join('');
  litGate.endFrame(litFlags);
  q('#places').textContent=atlasPlacesText(at,chapters.length,i=>{const l=itemsOf(chapters[i]);return [l.filter(j=>known(all[j])).length,l.length];},t);
  const source=sourceOf(course,cur);
  const masteryOf=pt=>typeof pointMastery==='function'?pointMastery(pt):0;
  const kpIdOf=pt=>typeof pointKpId==='function'?pointKpId(pt):'kp-none';
  const countsOf=pt=>typeof pointCounts==='function'?pointCounts(pt):{questions:0,cards:0,wrong:0};
  // 当前考点若只有摘要形态，按需回灌题库以显示真实关联题目/闪卡数；只试一次，失败保持派生计数。
  if(cur&&typeof ensurePointStudy==='function'&&typeof pointHasStudy==='function'&&!pointHasStudy(cur)&&!studyTried.has(cur.id)){
   studyTried.add(cur.id);
   ensurePointStudy(course.id,cur.id).then(()=>{
    if(!host.isConnected)return;
    const now=all[p];
    if(now&&now.id===cur.id&&pointHasStudy(now))draw();
   }).catch(()=>{});
  }
  const sourceLabel=source?`${source.name}　${source.pages&&source.pages[cur.page]&&source.pages[cur.page].label||t('原文')}`:'';
  q('#reader').innerHTML=`<div class="topline"><span>${h(t('第 {no} 章',{no:num(at+1)}))}${course.sample!=null?` <span class="sample">${h(t('示例'))}</span>`:''}</span><span class="attrib">${ico('circle',15)} ${h(t('已练对 {known} / {n}',{known:list.filter(i=>known(all[i])).length,n:list.length}))}</span></div>
   <h2>${h(chapter)}</h2><div class="kp-rows">${list.map((i,j)=>{
    const pt=all[i],mst=masteryOf(pt),cnt=countsOf(pt),on=p===i;
    const pieces=String(pt.title||t('未命名考点')).split(' · ');
    const main=pieces.shift(),sub=pieces.join(' · ');
    const barCls=typeof pointMasteryClass==='function'?pointMasteryClass(mst):(mst>=70?'':mst>=45?'mid':'low');
    const ptSrc=sourceOf(course,pt);
    const ptSourceLabel=ptSrc?`${ptSrc.name}　${ptSrc.pages&&ptSrc.pages[pt.page]&&ptSrc.pages[pt.page].label||t('原文')}`:'';
    return `<article class="item kp-row${on?' open':''}"><button type="button" class="row kp-btn ${on?'active':''}" data-p="${i}" aria-pressed="${on}" aria-expanded="${on}" title="${h(t('{title} · 掌握度 {pct}%',{title:pt.title||t('未命名考点'),pct:mst}))}">
      <small class="k-idx">${num(j+1)}</small>
      <span class="k-name">${h(main)}${sub?`<small> · ${h(sub)}</small>`:''}</span>
      <span class="k-bar" aria-hidden="true"><i class="${barCls}" style="width:${mst}%"></i></span>
      <span class="k-pct">${mst}%</span>
      ${ico(on?'down':'right',15)}</button>
     ${on?`<div class="insight kp-body">
      <p class="definition">${h(pt.body||'')}</p>
      <div class="kp-meta">
       ${ptSrc?`<button type="button" class="original kp-src" data-a="read">${ico('file',15)}<span>${h(ptSourceLabel)}</span></button>`:''}
       <span class="kp-state${known(pt)?' on':''}">${h(t(known(pt)?'已练对':'未练对'))}</span>
       <span class="kp-id" title="${h(t('共享知识点 ID'))}">${h(kpIdOf(pt))}</span>
      </div>
      <div class="ko-metrics" aria-label="${h(t('共享知识点指标'))}">
       <div class="ko-m"><span>${h(t('掌握度'))}</span><b>${mst}<em>%</em></b></div>
       <div class="ko-m"><span>${h(t('关联题目'))}</span><b>${cnt.questions}<em>${h(t('道'))}</em></b></div>
       <div class="ko-m"><span>${h(t('关联闪卡'))}</span><b>${cnt.cards}<em>${h(t('张'))}</em></b></div>
       <div class="ko-m"><span>${h(t('错题'))}</span><b>${cnt.wrong}<em>${h(t('道'))}</em></b></div>
      </div>
      <div class="clasp"><button type="button" class="action" data-a="quiz">${h(t('练一题'))} ${ico('arrow',16)}</button>
       ${AE.hasPoint(course,pt)?`<button type="button" data-a="save" class="keep kept">${ico('check',14)} ${h(t('已拾取'))}</button>`:guestLock(`<button type="button" data-a="save" class="keep">${ico('quote',14)} ${h(t('拾为碎片'))}</button>`)}
       <a class="kp-sea" href="#sea/${h(course.id)}/${h(pt.id)}">${h(t('在行海查看 →'))}</a></div>
     </div>`:''}</article>`;}).join('')}</div>
   <div class="modes">${MODES.map(([a,icon,lbl])=>`<button type="button" data-mode="${a}">${ico(icon,15)}${h(t(lbl))}</button>`).join('')}</div>`;
  q('#strip').innerHTML=`<button type="button" data-chapter="${(at+chapters.length-1)%chapters.length}">${ico('left',15)} ${h(t('上一章'))}</button><span>${h(course.name)}　/　${h(t('{n} 章',{n:chapters.length}))}　·　${h(t('{n} 份资料',{n:course.sources?course.sources.length:0}))}</span><button type="button" data-chapter="${(at+1)%chapters.length}">${h(t('下一章'))} ${ico('right',15)}</button>`;
 }

 function select(n,go,reveal){
  if(!Number.isInteger(n)||n<0||n>=all.length)return;
  p=n;draw();
  if(reveal){const row=q('#reader .row.active');if(row)row.scrollIntoView({block:'nearest'});}
  if(go&&matchMedia('(max-width:900px)').matches&&q('#reader')&&q('#reader').getBoundingClientRect().bottom>innerHeight+40)q('#reader').scrollIntoView({block:'start'});
 }

 function currentPoint(){return all[p];}

 top();
 if(all.length){
  shadow.querySelector('.map>img')?.addEventListener('click',event=>{
   const box=event.currentTarget.getBoundingClientRect();
   const j=(event.clientX-box.left>=box.width/2?1:0)+(event.clientY-box.top>=box.height*.46?2:0);
   const pin=q('#pins [data-chapter="'+j+'"]');if(pin)pin.click();
  });
 }
 draw();

 shadow.addEventListener('click',async e=>{
  const link=e.target.closest('a[href^="#"]');
  if(link){e.preventDefault();navigate(link.getAttribute('href').slice(1));return;}
  const el=e.target.closest('button');if(!el||el.closest('#kt'))return;
  const d=el.dataset;
  if(d.chapter!=null){
   const list=itemsOf(sections()[Number(d.chapter)]||'');
   if(!list.length)return;
   select(list.find(i=>!known(all[i]))??list[0],true);
   return;
  }
  if(d.p!=null){
   select(Number(d.p),false);
   q('#reader .row.active')?.focus({preventScroll:true});
   return;
  }
  if(d.mode){withStudyLoad(el,()=>launchStudy(course,d.mode));return;}
  if(d.a==='full'){navigate('course/'+encodeURIComponent(course.id));return;}
  if(d.a==='thread'){navigate('darkroom');return;}
  if(d.a==='search'){AE.openSearch(kt,course,i=>{select(i,false,true);q('#reader .row.active')?.focus({preventScroll:true});});return;}
  if(d.a==='library'){AE.openLibrary(kt,course);return;}
  if(d.a==='fragments'){AE.openFragments(kt,{courseId:course.id,actions:true});return;}
  if(d.a==='read'){if(sourceOf(course,currentPoint()))showSource(course,currentPoint());return;}
  if(d.a==='quiz'){withStudyLoad(el,()=>launchStudy(course,'single',currentPoint()));return;}
  if(d.a==='save'){
   const pt=currentPoint();if(!pt)return;
   if(AE.hasPoint(course,pt)){AE.openFragments(kt,{courseId:course.id,actions:true});return;}
   if(saving)return;saving=true;
   try{await AE.savePoint(course,pt);notify('已收进碎片夹。');}
   catch(err){notify((err&&err.message)||'没能收进碎片夹。',5000);}
   finally{saving=false;}
  }
 });

 const onFragments=()=>{
  if(!host.isConnected){document.removeEventListener('ae:fragments',onFragments);return;}
  if(all.length)draw();
 };
 document.addEventListener('ae:fragments',onFragments);
}

window.atlasView=atlasView;
window.atlasMount=atlasMount;
window.atlasKnown=atlasKnown;
window.atlasIslandLit=atlasIslandLit;
window.atlasPlacardLabel=atlasPlacardLabel;
window.atlasPlacesText=atlasPlacesText;
window.atlasMakeLitGate=atlasMakeLitGate;
})();
