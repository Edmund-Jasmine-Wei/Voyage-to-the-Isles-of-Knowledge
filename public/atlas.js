/* 知屿 · 群屿图志（A 样稿落地）
   独立 Shadow DOM 页面；路由 #atlas/<courseId>；真实课程、考点、原文和碎片。 */
(function(){
'use strict';
const AE=window.AE;
const BRAND='<svg viewBox="0 0 46 43" fill="none" aria-hidden="true"><circle cx="34" cy="11" r="6" fill="#df612c"/><path d="M23 2 6 28l17-6zM26 12l12 14-12-4zM2 29q7 5 16 2c9-4 13 2 24-2l-6 6H10z" fill="#123c50"/><path d="M8 39q7-3 13 0t12 0 11-1" stroke-width="2.1" stroke="#123c50" stroke-linecap="round"/></svg>';
const MODES=[['mix','edit','综合练习'],['flash','flash','闪卡背诵'],['mock','clock','限时测验'],['wrong','wrong','错题重练']];
const TOP=[['search','search','考点索引'],['library','folder','原始资料'],['fragments','quote','碎片夹'],['full','book','完整知屿'],['thread','link','线索']];

function atlasView(){return '<div id="ae-atlas" class="ae-theme"></div>';}

function atlasMount(){
 const host=document.querySelector('#ae-atlas');if(!host)return;
 const course=current()||selectedCourse();
 if(!course)return;
 const shadow=host.shadowRoot||host.attachShadow({mode:'open'});
 shadow.innerHTML=`<link rel="stylesheet" href="atlas.css">
  <dialog id="kt" aria-labelledby="kt-title"></dialog><div id="kt-alert" role="status"></div>
  <header class="mast">
   <a class="brand" href="#home" title="回到我的资料">${BRAND}知屿行舟<small>知屿</small></a>
   <div class="mast-end" id="nav"></div>
  </header>
  <div class="atlas-main">
   <div class="titlebar"><div class="course"><h1>群屿图志</h1><label id="picker"></label></div><div class="progress" id="mastery"></div></div>
   <div class="spread">
    <section class="chart" aria-label="章节地图">
     <div class="map"><img alt="帆船港、瀑布山、灯塔和渔村组成的四座岛" src="assets/atlas-map.webp"><div id="pins"></div></div>
     <div class="atlas-key"><span class="key"><i></i>点击岛屿，切换章节</span><span id="places"></span></div>
    </section>
    <section class="folio" aria-label="考点手册" id="reader"></section>
   </div>
   <div class="strip" id="strip"></div>
  </div>`;
 window.RouteAssets?.styleShadow(host,shadow,'atlas.css');
 const q=sel=>shadow.querySelector(sel);
 const kt=AE.attachKt(shadow,'#105c66');
 const all=course.points||[];
 const sections=()=>[...new Set(all.map(x=>x.section||'未分章'))];
 const itemsOf=chapter=>all.map((_,i)=>i).filter(i=>(all[i].section||'未分章')===chapter);
 const known=pt=>pt&&pt.track&&pt.track.ok===true;
 const num=n=>String(n).padStart(2,'0');
 let p=initialPoint();
 let saving=false;

 function initialPoint(){
  if(typeof route!=='undefined'&&route[0]==='atlas'&&route[2]){
   const at=all.findIndex(x=>x.id===route[2]);if(at>=0)return at;
  }
  const at=all.findIndex(x=>!known(x));
  return at>=0?at:0;
 }
 function pName(pt){return pt&&pt.section?pt.section:'未分章';}

 function top(){
  if(!q('#nav'))return;
  q('#nav').innerHTML=TOP.map(([a,icon,t])=>`<button type="button" data-a="${a}" class="${a==='thread'?'to-thread':''}" aria-label="${t}" title="${t}">${ico(icon,17)}<span>${t}</span></button>`).join('');
  q('#picker').innerHTML=`${h(AE.courseLabel(course))}${ico('down',15)}<select aria-label="切换课程">${orderedCourses().map(x=>`<option value="${h(x.id)}" ${x.id===course.id?'selected':''}>${h(AE.courseLabel(x))}</option>`).join('')}</select>`;
  const sel=q('#picker select');
  if(sel)sel.addEventListener('change',e=>{const id=e.target.value;if(getCourse(id))location.hash='atlas/'+encodeURIComponent(id);});
 }

 function emptySubject(){
  q('#mastery').innerHTML=`<div><small>已掌握 0 / 0 个考点</small></div><b>0%</b>`;
  q('#pins').innerHTML='';
  q('#places').textContent='暂无章节';
  q('#reader').innerHTML=`<div class="topline"><span>${h(course.name)}</span><span class="attrib">${ico('file',15)} ${h(course.sources&&course.sources.length||0)} 份资料</span></div>
   <h2>还没有考点</h2><div class="insight"><p class="definition">这门课还没有可读的考点。点上方「完整知屿」可以直接整理考点，或在原文里拾一个碎片。</p></div>
   <button type="button" class="original" data-a="library">${ico('folder',15)} 原始资料 ${ico('right',12)}</button>`;
  q('#strip').innerHTML=`<span>${h(course.name)}　/　0 章</span>`;
 }

 function draw(){
  if(!all.length){emptySubject();return;}
  if(!Number.isInteger(p)||p<0||p>=all.length)p=initialPoint();
  const cur=all[p];
  const chapters=sections(),chapter=pName(cur),list=itemsOf(chapter),at=Math.max(0,chapters.indexOf(chapter));
  const n=all.filter(known).length,step=Math.max(1,Math.ceil(all.length/64));
  q('#mastery').innerHTML=`<div><small>已掌握 ${n} / ${all.length} 个考点</small><i aria-hidden="true">${all.filter((_,i)=>i%step===0).map(x=>`<s class="${known(x)?'filled':''}"></s>`).join('')}</i></div><b>${Math.round(n*100/all.length)}%</b>`;
  const positions=[[25,39],[75,42],[27,86],[75,85]];
  q('#pins').innerHTML=chapters.slice(0,4).map((s,i)=>{
   const [x,y]=positions[i],done=itemsOf(s).every(j=>known(all[j]));
   return `<button type="button" class="placard" style="left:${x}%;top:${y}%" data-chapter="${i}" aria-pressed="${at===i}" title="${h(s)} · 已掌握 ${itemsOf(s).filter(j=>known(all[j])).length} 个考点"><span><em>${num(i+1)}</em>${h(s)}${done?ico('circle',14):''}</span></button>`;
  }).join('');
  q('#places').textContent='第 '+num(at+1)+' 章  /  '+num(chapters.length)+(chapters.length>4?'　地图标出前四章':'');
  const source=sourceOf(course,cur);
  const sourceLabel=source?`${h(source.name)}　${h(source.pages&&source.pages[cur.page]&&source.pages[cur.page].label||'原文')}`:'';
  q('#reader').innerHTML=`<div class="topline"><span>第 ${num(at+1)} 章</span><span class="attrib">${ico('circle',15)} 已掌握 ${list.filter(i=>known(all[i])).length} / ${list.length}</span></div>
   <h2>${h(chapter)}</h2>${list.map((i,j)=>{const pt=all[i];return `<article class="item"><button type="button" class="row ${p===i?'active':''}" data-p="${i}" aria-pressed="${p===i}"><small>${num(j+1)}</small>${h(pt.title||'未命名考点')}${known(pt)?`<span class="status">${ico('check',14)}</span>`:''}${ico(p===i?'down':'right',15)}</button>
    ${p===i?`<div class="insight"><p class="definition">${h(pt.body||'')}</p></div>${source?`<button type="button" class="original" data-a="read">${ico('file',15)} ${sourceLabel} ${ico('right',12)}</button>`:''}
    <div class="clasp"><button type="button" class="action" data-a="quiz">练一题 ${ico('arrow',16)}</button><button type="button" data-a="save" class="keep ${AE.hasPoint(course,pt)?'kept':''}">${ico(AE.hasPoint(course,pt)?'check':'quote',14)} ${AE.hasPoint(course,pt)?'已拾取':'拾为碎片'}</button></div>`:''}</article>`;}).join('')}
   <div class="modes">${MODES.map(([a,icon,t])=>`<button type="button" data-mode="${a}">${ico(icon,15)}${t}</button>`).join('')}</div>`;
  q('#strip').innerHTML=`<button type="button" data-chapter="${(at+chapters.length-1)%chapters.length}">${ico('left',15)} 上一章</button><span>${h(course.name)}　/　${chapters.length} 章　·　${course.sources?course.sources.length:0} 份资料</span><button type="button" data-chapter="${(at+1)%chapters.length}">下一章 ${ico('right',15)}</button>`;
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
})();
