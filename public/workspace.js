'use strict';
const sections={home:'我的资料',learn:'知新',review:'温故',course:'知屿',sea:'行海',threads:'线索',shelf:'观澜',pack:'拆信',inbox:'我的资料',catalog:'知屿',atlas:'群屿图志',darkroom:'证据暗房',plan:'复习计划',wrong:'错题本',tide:'记忆潮汐',methods:'循证',weekly:'每周航迹',game:'海难法庭',lobby:'海难法庭'};
const navIcons={home:'home',learn:'island',review:'plan',course:'island',sea:'compass',threads:'link',shelf:'waves',plan:'plan',wrong:'wrong',tide:'moon',methods:'flask',game:'shipwreck'};
const navNotes={course:'考点学习',sea:'知识串联',threads:'跨资料串联',shelf:'资料共享',methods:'科学方法'};
const pref=(key,value)=>{
 try{
  if(value===undefined)return localStorage.getItem('zhiyu.'+key);
  localStorage.setItem('zhiyu.'+key,value);
 }catch{}
};
document.documentElement.dataset.theme=pref('theme')==='dark'?'dark':'light';syncThemeColor();
ui.selected=pref('course');ui.sample=0;
ui.list=pref('view')==='list';
ui.sort=['recent','exam','mastered'].includes(pref('sort'))?pref('sort'):'recent';
ui.period=pref('period')==='14'?14:7;
function orderedCourses(){
 return [...state.courses].sort((a,b)=>ui.sort==='exam'?remaining(a)-remaining(b):ui.sort==='mastered'?stats(b).percent-stats(a).percent:b.updated-a.updated);
}
function selectedCourse(){
 const cs=orderedCourses();
 return getCourse(ui.selected)||cs.find(c=>c.sample==null)||cs[0];
}
function recentCourseIds(){
 try{const ids=JSON.parse(pref('recent')||'[]');return Array.isArray(ids)?ids:[]}catch{return []}
}
function recentCourses(){
 const found=recentCourseIds().map(getCourse).filter(Boolean);
 return found.length?found:orderedCourses();
}
function rememberCourse(c){
 if(!c)return;
 ui.selected=c.id;pref('course',c.id);
 const ids=[c.id,...recentCourseIds().filter(id=>id!==c.id)].slice(0,5);
 pref('recent',JSON.stringify(ids));
}
function navView(){
 const raw=route[0]==='study'?(practice?.returnTo?'sea':'course'):route[0]==='lobby'?'game':route[0];
 return raw==='atlas'?'course':raw==='darkroom'?'threads':raw;
}
function navTarget(k){
 const c=selectedCourse();
 let target=k;
 if(k==='course')target=c?'atlas/'+c.id:'atlas';
 else if(k==='sea'&&c)target='sea/'+c.id;
 else if(k==='threads')target='darkroom';
 return target;
}
function navCount(k){
 // 徽标与点进去的列表同口径：示例课不是"你自己的战绩"，一律排除（对齐周卡 c.sample==null）。
 const real=state.courses.filter(c=>c.sample==null);
 return k==='wrong'?real.reduce((a,c)=>a+stats(c).wrong,0)
  :k==='tide'&&typeof tideSignals==='function'?tideSignals(real,dateKey()).sunken.length:0;
}
function navLink(k){
 const view=navView(), target=navTarget(k), n=navCount(k);
 // i18n P0「导航」面接线：栏目名/注脚经 t()（zh 恒等直通；顶层 const 在加载期烧文案，切语言走 reload 免疫）。
 return `<a href="#${target}" ${view===k?'aria-current="page"':''}>${ico(navIcons[k],21)}<span>${h(t(sections[k]))}</span>${navNotes[k]?`<small>${h(t(navNotes[k]))}</small>`:''}${n?`<em class="${k==='tide'?'em-risk':''}">${n}</em>`:''}</a>`;
}
function mobileTab(key,label,icon){
 const view=navView();
 const active=key==='learn'?['learn','course','sea','threads','shelf','catalog'].includes(view)
  :key==='review'?['review','plan','wrong','tide'].includes(view):view===key;
 return `<a href="#${navTarget(key)}"${active?' aria-current="page"':''}>${ico(icon,21)}<span>${h(t(label))}</span></a>`; // i18n P0：底栏标签随词表切换（zh 恒等）
}
function header(){
 const dark=document.documentElement.dataset.theme==='dark';
 const slot=$('.study-tools');
 const tools=`<div id="tools"><button data-do="search-all" class="omni" title="${h(t('搜索课程、资料、考点、碎片或线索 (Ctrl + K)'))}">${ico('search',17)}<span>${h(t('搜索课程、资料、碎片或线索'))}</span><kbd>Ctrl K</kbd></button>
 ${iconBtn('theme',dark?'sun':'moon',dark?'切换浅色':'切换深色')}${btn('ai','学习助手','ai','white small')}</div>`;
 if(slot)slot.innerHTML=tools;
 const tasking=['course','sea','study'].includes(route[0]);
 $('#header').innerHTML=`<div class="rail"><a class="brand" href="#home"><img src="assets/logo-mark.png" alt="">${h(t('知屿行舟'))}</a>
 <div class="upload-pair${tasking?' minor':''}">${btn('import','上传资料','upload','primary',`title="${h(t('上传资料'))}" aria-label="${h(t('上传资料'))}"`)}${iconBtn('paste','paste','粘贴文本')}</div>
 <nav aria-label="${h(t('常用入口'))}">${navLink('home')}${navLink('methods')}</nav>
 <nav aria-labelledby="nav-learn"><div class="nav-title" id="nav-learn">${h(t('知新'))}</div>
  ${['course','sea','threads','shelf'].map(navLink).join('')}</nav>
 <nav aria-labelledby="nav-review"><div class="nav-title" id="nav-review">${h(t('温故'))}</div>
  ${navLink('plan')}${navLink('wrong')}${navLink('tide')}</nav>
 <nav aria-labelledby="nav-game"><div class="nav-title" id="nav-game">${h(t('游戏'))}</div>
  ${navLink('game')}</nav>
 <div class="rail-base"><button class="profile" data-do="settings" title="${h(t('设置与备份'))}" aria-label="${h(t('打开设置与备份'))}"><span class="avatar">${h(Array.from(state.name)[0])}</span><span>${h(state.name)}<small>${guestMode?t('游客模式'):offlineSnapshot?t('离线模式'):volatile?t('临时模式'):bootError?t('服务异常'):accountMode?t('我的账户'):localRuntime()?t('本机工作区'):t('工作区')}${outboxCountNow?t(' · {n} 条未同步',{n:outboxCountNow}):''}</small></span>${ico('gear')}</button>${guestMode?`<button type="button" class="profile-logout" data-do="guest-login" title="${h(t('登录或注册'))}" aria-label="${h(t('登录或注册'))}">${h(t('登录 / 注册'))}</button>`:accountMode?`<button type="button" class="profile-logout" id="codes-btn" title="${h(t('备用码与口令找回'))}" aria-label="${h(t('备用码与口令找回'))}">${h(t('备用码'))}</button><button type="button" class="profile-logout" id="logout-btn" title="${h(t('退出登录'))}" aria-label="${h(t('退出登录'))}">${h(t('退出登录'))}</button>`:''}</div></div>
 <div class="mobile-top"><a class="brand" href="#home"><img src="assets/logo-mark.png" alt="">${h(t('知屿行舟'))}</a>${iconBtn('search-all','search','搜索全部资料')}${iconBtn('menu','menu','更多功能')}</div>
 ${slot?'':tools}`;
 $('#foot').innerHTML=`<nav aria-label="${h(t('主导航'))}">${mobileTab('home','我的资料','home')}${mobileTab('learn','知新','island')}<button type="button" class="mobile-add" data-do="import" title="${h(t('上传资料'))}" aria-label="${h(t('上传资料'))}">${ico('plus',22)}<span>${h(t('上传'))}</span></button>${mobileTab('review','温故','plan')}<button type="button" class="mobile-more" data-do="menu" title="${h(t('更多功能'))}" aria-label="${h(t('更多功能'))}">${ico('menu',21)}<span>${h(t('更多'))}</span></button></nav>`;
 // 退出登录与备用码只在账户模式出现（app.js 不在本变更改动范围，故直接绑 onclick，不走 data-do 分发）。
 const lb=$('#logout-btn');if(lb)lb.onclick=()=>authLogout();
 const cb=$('#codes-btn');if(cb)cb.onclick=()=>{if(typeof authOpenCodes==='function')authOpenCodes()};
 applyOfflineGate(); // 顶栏/底栏的上传、粘贴、AI 入口在离线快照态置灰（tasks 3.4）
}
function mobileMenu(){
 const dark=document.documentElement.dataset.theme==='dark';
 const chev=ico('right',16);
 const row=(action,label,icon,desc='')=>`<button type="button" class="mm-row" data-do="${action}">${ico(icon,19)}<span class="mm-copy"><b>${h(t(label))}</b>${desc?`<small>${h(t(desc))}</small>`:''}</span>${chev}</button>`;
 const link=(href,label,icon,attrs='',desc='')=>`<a class="mm-row" href="${href}" ${attrs}>${ico(icon,19)}<span class="mm-copy"><b>${h(t(label))}</b>${desc?`<small>${h(t(desc))}</small>`:''}</span>${chev}</a>`;
 const accountRows=accountMode
  ?`<button type="button" class="mm-row" id="m-codes">${ico('lock',19)}<span class="mm-copy"><b>${h(t('备用码'))}</b></span>${chev}</button><button type="button" class="mm-row" id="m-logout">${ico('left',19)}<span class="mm-copy"><b>${h(t('退出登录'))}</b></span>${chev}</button>`
  :(guestMode?row('guest-login','登录 / 注册','lock','保存你的资料和错题'):'');
 // 2027-01 修复：原面板把操作按钮（btn white 大胶囊）与导航行（裸行）混排。统一成「图标 + 名称 + 白话说明 + 箭头」的两组列表。
 pop('更多功能',`<div class="mm-wrap">
  <p class="mm-group" id="mm-g-tools">${h(t('工具'))}</p>
  <nav class="mm-list" aria-labelledby="mm-g-tools">${row('search-all','搜索全部资料','search','课程、资料、错题和页面')}${link('#methods','循证 · 科学方法','flask','','先看怎么学')}${link('#game','海难法庭','flag','','用出题来检验记忆')}${row('paste','粘贴文本','paste','直接把讲义或笔记贴进来')}${row('ai','学习助手','ai','讲解、答疑、出题')}${link('https://zhiyuxingzhou.online/dl/zhiyu-latest.apk','下载安卓 App','download','target="_blank" rel="noopener"','把知屿行舟装进手机')}</nav>
  <p class="mm-group" id="mm-g-account">${h(t('账户'))}</p>
  <nav class="mm-list" aria-labelledby="mm-g-account">${row('theme',dark?'切换到浅色':'切换到深色',dark?'sun':'moon','浅色 / 深色')}${row('settings','设置与备份','gear','导出课程包，管理账户')}${accountRows}</nav>
 </div>`,'compact');
 const ml=$('#m-logout');if(ml)ml.onclick=()=>authLogout();
 const mc=$('#m-codes');if(mc)mc.onclick=()=>{closeModal();if(typeof authOpenCodes==='function')authOpenCodes()};
 applyOfflineGate(); // 更多功能面板里的上传/粘贴/AI 同样受离线置灰（authApp 测试桩 querySelectorAll 返回 []，无副作用）
}
async function searchAll(){
 pop('搜索课程、资料、考点、碎片与线索',`<label class="search">${ico('search')}<input id="omni-query" type="search" autofocus aria-label="${h(t('搜索课程、资料、原文、碎片或线索'))}" enterkeyhint="search" placeholder="${h(t('输入课程、文件、原文、碎片或线索关键词'))}"></label><div id="results" aria-label="${h(t('搜索结果'))}"></div>`);
 const field=$('#omni-query');
 // 原文段落命中依赖页面正文：摘要启动后先补齐，进度写进结果区，样式沿用现有 dim status 行。
 const { failed } = await ensureAllText((done,total)=>{
  const el=$('#results');
  if(el)el.innerHTML=`<p class="dim" role="status">${h(t('正在装载资料…'))} ${done} / ${total}</p>`;
 });
 if(failed)notify(t('{failed} 份资料装载失败，其原文暂不参与搜索。',{failed}),6000);
 const buttons=()=>[...$('#results').querySelectorAll('button')];
 const hit=(text,q)=>{
  const i=String(text||'').toLowerCase().indexOf(q);
  if(!q||i<0)return '';
  const a=Math.max(0,i-22),b=Math.min(String(text).length,i+q.length+40);
  return (a?'…':'')+h(String(text).slice(a,i))+'<mark>'+h(String(text).slice(i,i+q.length))+'</mark>'+h(String(text).slice(i+q.length,b))+(b<String(text).length?'…':'');
 };
 const item=(icon,title,note,attrs,snip='')=>`<button ${attrs}>${ico(icon)}<span class="flex">${h(title)}<small>${h(note)}</small>${snip?`<small class="hit">${snip}</small>`:''}</span>${ico('right',16)}</button>`;
 function update(){
  const q=field.value.trim().toLowerCase(),matches=x=>String(x||'').toLowerCase().includes(q);
  const list=[];
  if(!q){
   const recent=recentCourses();
   $('#results').innerHTML=`<p class="dim">${recentCourseIds().length?h(t('最近打开')):h(t('课程'))}</p>`+
    recent.slice(0,5).map(c=>item('book',c.name,t('{s} 份资料 · {p} 个考点',{s:c.sources.length,p:c.points.length}),`data-do="open" data-c="${h(c.id)}"`)).join('')+
    `<div class="inline wrapline" style="margin:12px 0 2px"><a class="chip" href="#plan">${h(t('待复习'))} ${state.courses.filter(c=>c.sample==null).reduce((a,c)=>a+todayPlan(c).points.length,0)}</a><a class="chip" href="#wrong">${h(t('错题'))} ${state.courses.filter(c=>c.sample==null).reduce((a,c)=>a+stats(c).wrong,0)}</a></div><p class="dim" style="margin-top:8px">${h(t('输入关键词可搜到原文段落、考点、碎片与线索。'))}</p>`;
   return;
  }
  for(const c of orderedCourses()){
   if(matches(c.name))list.push(item('book',c.name,t('{s} 份资料 · {p} 个考点',{s:c.sources.length,p:c.points.length}),`data-do="open" data-c="${h(c.id)}"`));
   for(const s of c.sources){
    const i=s.pages.findIndex(pg=>matches(pg.text));
    if(i!==-1||matches(s.name))list.push(item('file',s.name,c.name+' · '+t('原始资料')+(i!==-1?t('，第 {label}',{label:s.pages[i].label}):''),`data-do="read" data-c="${h(c.id)}" data-s="${h(s.id)}" data-page="${Math.max(0,i)}"`,i!==-1?hit(s.pages[i].text,q):''));
   }
   for(const p of c.points){
    const inBody=matches(p.body)||matches(p.explanation);
    if(matches(p.title)||inBody)list.push(item('island',p.title,c.name+' · '+p.section,`data-do="jump-point" data-c="${h(c.id)}" data-p="${h(p.id)}"`,inBody?hit(matches(p.body)?p.body:p.explanation,q):hit(p.title,q)));
   }
  }
  for(const f of state.fragments||[]){
   const hay=[f.quote,f.note||'',...(f.tags||[])].join('\n');
   if(!matches(hay))continue;
   const course=state.courses.find(c=>c.id===f.courseId),source=course?.sources.find(s=>s.id===f.sourceId);
   list.push(item('quote',f.quote,t('碎片 · {where}',{where:[course?.name,source?.name].filter(Boolean).join(' · ')||t('资料原文')}),`data-do="fragment-source" data-f="${h(f.id)}"`,hit(matches(f.quote)?f.quote:(f.note||''),q)));
  }
  for(const th of state.threads||[]){
   const quotes=(th.fragmentIds||[]).map(id=>(state.fragments||[]).find(f=>f.id===id)).filter(Boolean).map(f=>f.quote+' '+(f.note||'')).join('\n');
   if(!matches([th.title,th.note||'',quotes].join('\n')))continue;
   list.push(item('link',th.title,t('线索 · {n} 条碎片',{n:(th.fragmentIds||[]).length}),`data-do="open-thread" data-t="${h(th.id)}"`,hit(matches(th.title)?th.title:matches(th.note||'')?th.note:quotes,q)));
  }
  $('#results').innerHTML=`<p class="dim" role="status">${h(t('匹配结果 · {n}',{n:list.length}))}${list.length>80?h(t('，显示前 80 项')):''}</p>`+list.slice(0,80).join('')+(list.length?'':empty('search','没有找到相关内容','试试更短的关键词，或先上传资料。'));
 }
 // 大段资料逐字扫描会拖慢输入；短暂停顿后再搜，Enter/方向键则立即刷新。
 let queued;
 const updateNow=()=>{clearTimeout(queued);update()};
 field.oninput=()=>{clearTimeout(queued);queued=setTimeout(update,90)};
 field.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Enter'){e.preventDefault();updateNow();buttons()[0]?.click()}
  else if(e.key==='ArrowDown'){e.preventDefault();updateNow();buttons()[0]?.focus()}
  else if(e.key==='ArrowUp'){e.preventDefault();updateNow();buttons().slice(-1)[0]?.focus()}
 };
 $('#results').addEventListener('keydown',e=>{
  if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
  const bs=buttons();if(!bs.length)return;
  const at=bs.indexOf(document.activeElement),next=(at+(e.key==='ArrowDown'?1:-1)+bs.length)%bs.length;
  e.preventDefault();bs[next].focus();
 });
 update();
}
// —— 新手三步引导（study-aids）：首页一次性卡片，按账户键本机记忆；游客不显示。
// 读失败（localStorage 不可用）=视为已看过（宁可不弹也不炸）；dismiss 由 app.js data-do 分发。
function onboardSeen(){try{return localStorage.getItem('zhiyu.onboard.'+(currentAccountKey()||'local'))==='1'}catch{return true}}
function onboardDismiss(){try{localStorage.setItem('zhiyu.onboard.'+(currentAccountKey()||'local'),'1')}catch{}}
function onboardCard(cur){
 if(typeof guestMode!=='undefined'&&guestMode)return '';
 if(onboardSeen())return '';
 const n=cur&&cur.points?cur.points.length:0;
 const b2=cur?`<a class="ah-ob-step" href="#atlas/${h(cur.id)}">${ico('island',18)}<span>${h(t('去知屿逐考点学'))}</span></a>`:'';
 const b3=n?`<button type="button" class="ah-ob-step" data-do="study" data-c="${h(cur.id)}" data-mode="today">${ico('flash',18)}<span>${h(t('开始复习'))}</span></button>`:'';
 return `<section class="ah-onboard"><div class="ah-ob-head"><b>${h(t('三步开始'))}</b><button type="button" class="textlink" data-do="onboard-dismiss">${h(t('知道了'))}</button></div>
  <div class="ah-ob-steps"><button type="button" class="ah-ob-step" data-do="import">${ico('upload',18)}<span>${h(t('上传你的第一份资料'))}</span></button>${b2}${b3}</div></section>`;
}
function homeGuide(){
 return `<a class="ah-guide" href="#methods" aria-label="${h(t('循证：先看怎么学'))}"><span class="ah-guide-icon">${ico('flask',22)}</span><span class="ah-guide-copy"><b><span class="ah-guide-tag">${h(t('循证'))}</span>${h(t('先看怎么学'))}</b><small>${h(t('间隔复习、主动回忆、错题重练，都有研究依据。'))}</small></span><span class="ah-guide-go">${ico('right',18)}</span></a>`;
}
function home(){
 const order=orderedCourses(),cur=selectedCourse();
 if(!cur)return empty('book','还没有课程','从一份资料开始：上传课件或粘贴笔记，会自动建课并安排今天的练习。也可以先从观澜添加示例课。',`<div class="inline">${btn('import','上传资料开始','upload')}${btn('new','新建课程','','white small')}</div>`)+onboardCard(null)+homeGuide();
 const tp=todayPlan(cur),wrongPts=cur.points.filter(missed),allWrong=state.courses.filter(x=>x.sample==null).reduce((a,x)=>a+stats(x).wrong,0);
 const at=order.indexOf(cur);
 return `<h1 class="sr-only">${h(t('我的资料'))}</h1>
 <div class="home-flow">
 <section class="ah-bay hf-hero" aria-label="${h(t('今日复习'))}"><div class="ah-banner">
  <div class="ah-metric">${h(t('今日复习'))}<i></i><span>${deadline(cur)}</span></div>
  <div class="ah-live" aria-live="polite" aria-atomic="true">
  <h2 class="ah-title" title="${h(cur.name)}">${h(cur.name)}</h2>
  <p>${cur.points.length?tp.points.length?h(t('还有 {n} 个考点待复习{wrong}。',{n:tp.points.length,wrong:wrongPts.length?t('，先回顾 {n} 道错题',{n:wrongPts.length}):''})):h(t('今天的考点都复习完了，去行海串一串吧。')):h(t('为这门课添加资料，就能开始整理考点。'))}</p>
  </div>
  <div class="ah-btns">${btn('study',cur.points.length?'开始复习':'添加资料','flash','start',`data-c="${h(cur.id)}" data-mode="${cur.points.length?'today':'add'}"`)}<a class="ah-browse" href="#course/${h(cur.id)}/files">${ico('book',17)}${h(t('翻阅资料'))}</a></div>
 </div>${order.length>1?`<div class="ah-control">${iconBtn('home-prev','left','上一门课')}<b>${at+1}</b><span>/ ${order.length}</span>${iconBtn('home-next','right','下一门课')}</div>`:''}</section>
 <div class="hf-onboard">${onboardCard(cur)}</div>
 <div class="hf-guide">${homeGuide()}</div>
 <div id="weekly-slot">${typeof weeklyCardHtml==='function'?weeklyCardHtml(computeWeekly(state,dateKey()),{href:'#weekly',compact:true}):''}</div>
 <div class="ah-bottom hf-cols">
  <section><div class="ah-head"><h2>${h(t('我的课程'))}</h2><label class="sort">${ico('sort',15)}<select id="sort" aria-label="${h(t('课程排序'))}">${pick([['recent','最近学习'],['exam','考试时间'],['mastered','按已练对']],ui.sort)}</select>${ico('down',14)}</label></div>
   ${order.map(c=>courseRow(c,c===cur)).join('')}</section>
  <section class="ah-pad"><div class="ah-head"><h2>${h(t('错题回顾'))}</h2>${allWrong===0&&wrongPts.length?`<span class="ah-preview">${h(t('示例预览'))}</span>`:`<a class="ah-link" href="#wrong">${h(t('全部 {n} 道',{n:allWrong}))} ${ico('right',15)}</a>`}</div>
   ${wrongPts.length?wrongPts.slice(0,4).map(p=>`<a class="ah-note" href="#atlas/${h(cur.id)}/${h(p.id)}"><b>${h(p.blank||p.title)}</b><span class="ah-src">${ico('book',14)}${h(p.section)}</span></a>`).join(''):!allWrong?`<p class="dim">${h(t('暂时没有待重练的错题，继续保持。'))}</p>`:`<p class="dim">${h(t('这门课没有错题，其他课程的错题在错题本里。'))}</p>`}
   ${allWrong===0&&wrongPts.length?`<p class="ah-preview-note">${h(t('你还没有自己的错题：上面 {n} 道来自示例课程，{tail}',{n:wrongPts.length,tail:(typeof guestMode!=='undefined'&&guestMode)?t('登录后会自动收进这里。'):t('做错后会自动收进这里。')}))}</p>`:''}
   ${stats(cur).wrong?btn('study','重练本课错题','flip','ah-retest',`data-c="${h(cur.id)}" data-mode="wrong"`):''}</section>
 </div>
 <div class="hf-sources">${recentSources()}</div>
 </div>`;
}
function courseRow(c,cur){
 const st=stats(c),tp=todayPlan(c),sample=c.sample!=null;
 return `<article class="ah-course${cur?' current':''}${sample?' is-sample':''}">
  <button type="button" class="ah-co-main" data-do="select-book" data-c="${h(c.id)}" aria-pressed="${cur}" title="${h(c.name)}">${bookArt(c)}
   <span class="ah-subject"><b>${h(c.name)}${sample?`<span class="sample">${h(t('示例'))}</span>`:''}</b>
   <span class="ah-faded">${sample?h(t('示例课程 · 不计入你的战绩')):`${t('{n} 份资料',{n:c.sources.length})}　${tp.points.length?t('{n} 个待复习',{n:tp.points.length}):t('今日已完成')}`}</span></span></button>
  ${sample?`<span class="ah-prog"><span class="ah-prog-name chip gray">${h(t('示例'))}</span></span>`:`<span class="ah-prog"><span class="ah-prog-name">${h(t('已练对'))} <strong>${st.known}/${st.n}</strong></span><span class="track" style="--pct:${st.percent}%"><i></i></span></span>`}
  <a class="ah-shortcut" href="#atlas/${h(c.id)}" aria-label="${h(t('进入 {name}',{name:c.name}))}">${ico('arrow',17)}</a></article>`;
}
function spotlight(c){
 if(!c)return `<div class="focus-copy"><span>${h(t('我的第一门课'))}</span><h2>${h(t('从一份资料开始'))}</h2><p>${h(t('上传课件或粘贴笔记，整理考点和知识脉络。'))}</p>${btn('import','上传资料','upload')}</div>`;
 const tp=todayPlan(c),n=tp.points.length,wrong=tp.points.filter(missed).length;
 const tip=!c.points.length?t('添加课件或课堂笔记，开始整理考点。'):n?t('还有 {n} 个考点待复习{suffix}。',{n,suffix:wrong?t('，先巩固 {n} 道错题',{n:wrong}):t('，按计划继续吧')}):t('今天的任务已完成，试试串联这些考点。');
 const target=!c.points.length?'add':n?'study':'open-sea';
 return `<div class="focus-copy"><div class="focus-tag">${ico('flag',16)}${h(t('今日复习'))} <i></i>${deadline(c)}</div>
 <h2 title="${h(c.name)}">${h(c.name)}</h2><p>${tip}</p>
 <button class="btn primary" data-do="${target}" data-c="${h(c.id)}" data-mode="today">${!c.points.length?t('添加资料'):n?t('开始复习'):t('进入行海')} ${ico('arrow',18)}</button></div>`;
}
function activity(){
 const period=ui.period, days=Array.from({length:period},(_,i)=>dateKey(i-period+1));
 const log=state.courses.filter(c=>c.sample==null).flatMap(c=>c.history).filter(x=>days.includes(x.day)),n=days.map(s=>log.filter(x=>x.day===s).length);
 const correct=log.filter(x=>x.ok).length;
 const weekdayKeys=['周日','周一','周二','周三','周四','周五','周六'];
 const weekday=d=>t(weekdayKeys[new Date(d+'T12:00:00').getDay()]);
 const dayLabel=(d,i)=>i===period-1?t('今天'):period===7?weekday(d):shortDate(d);
 // 柱子是纯 div，读屏拿不到高度；整张图按一张图片播报，逐日数值写进 aria-label，柱内标签保留作可见补充。
 // 措辞只陈述原始事实：答题 x 次 · 答对 y 次（不再折算成百分比评价）。
 const barsLabel=t('近 {period} 天答题统计：{days}，合计 {total} 次，答对 {correct} 次',{period,days:days.map((d,i)=>t('{day} {n} 次',{day:dayLabel(d,i),n:n[i]})).join(t('，')),total:log.length,correct});
 return `<div class="between"><h2>${h(t('学习动态'))}</h2><label class="period"><select aria-label="${h(t('统计周期'))}" id="period">${pick([[7,'近 7 天'],[14,'近 14 天']],period)}</select>${ico('down',14)}</label></div>
 <div class="metric"><span><b>${log.length}</b> ${h(t('答题次数'))}</span><span><b>${correct}</b> ${h(t('答对次数'))}</span></div>
 <div class="bars" role="img" aria-label="${h(barsLabel)}">${n.map((v,i)=>`<div title="${h(t('{date}，{n} 次答题',{date:shortDate(days[i]),n:v}))}" aria-label="${h(t('{date}，{n} 次答题',{date:shortDate(days[i]),n:v}))}"><i class="${v?'':'zero'}" style="height:${Math.max(4,v/Math.max(1,...n)*100)}%"></i><small>${i===period-1?h(t('今')):period===7?h(weekday(days[i])):Number(days[i].slice(-2))}</small></div>`).join('')}</div>
 <div class="stat-note">${state.courses.some(c=>c.sample!=null)?h(t('已排除示例课程的学习记录')):h(t('按练习作答次数统计'))}</div>`;
}
function bookArt(c){
 return `<img src="${['assets/book0.svg','assets/book1.svg','assets/book2.svg','assets/book3.svg'][Number(c.cover)%4||0]}" draggable="false" alt="">`;
}
function studyLinks(c){
 return `<div class="study-links"><a class="btn soft" href="#atlas/${h(c.id)}">${ico('island',18)}${h(t('知屿'))}<span>${h(t('学考点'))}</span></a>
 <a class="btn sea-btn" href="#sea/${h(c.id)}">${ico('compass',18)}${h(t('行海'))}<span>${h(t('串知识'))}</span></a></div>`;
}
function bookInfo(c){
 const st=stats(c);
 return `<div class="between"><h3>${h(c.name)}${c.sample!=null?`<span class="sample">${h(t('示例'))}</span>`:''}</h3>${iconBtn('course-menu','more','课程选项',`data-c="${h(c.id)}"`)}</div>
 <div class="book-counts">${t('{n} 份资料',{n:c.sources.length})}　·　${t('{n} 个考点',{n:st.n})}${c.sample!=null?'':`　·　${t('{n} 道错题',{n:st.wrong})}`}</div>
 <div class="between progress-label"><span>${c.sample!=null?h(t('示例课程 · 不计入你的战绩')):t('已练对 {known} / {n}',{known:st.known,n:st.n})}</span></div>${c.sample!=null?'':progress(st.percent)}
 ${studyLinks(c)}`;
}
function coursesHTML(){
 const order=orderedCourses(),cur=selectedCourse();
 if(!cur)return empty('book','还没有课程','上传一份资料就会自动建课；也可以先从观澜添加示例课。',`<div class="inline">${btn('import','上传资料开始','upload')}${btn('new','新建课程','','white small')}</div>`);
 if(ui.list)return order.map(c=>`<article class="book-row">${bookArt(c)}<div class="flex"><a href="#atlas/${h(c.id)}"><b>${h(c.name)}${c.sample!=null?`<span class="sample">${h(t('示例'))}</span>`:''}</b></a><div class="dim">${t('{n} 份资料',{n:c.sources.length})} · ${c.sample!=null?h(t('示例课程 · 不计入战绩')):t('已练对 {known}/{n} 考点',{known:stats(c).known,n:stats(c).n})}</div></div>${studyLinks(c)}${iconBtn('course-menu','more','课程选项',`data-c="${h(c.id)}"`)}</article>`).join('');
 return `<div class="rack"><div class="shelf-space">${order.length>1?iconBtn('book-prev','left','上一本'):''}
 <div class="books">${order.map(c=>`<button class="book" data-do="select-book" data-c="${h(c.id)}" aria-pressed="${c===cur}" title="${h(c.name)}"><span class="binding">${bookArt(c)}</span><span class="book-caption">${h(c.name)}</span></button>`).join('')}</div>${order.length>1?iconBtn('book-next','right','下一本'):''}</div>
 <div class="book-info" aria-live="polite">${bookInfo(cur)}</div></div>`;
}
function selectBook(c,initial=false){
 if(!c||initial)return;
 rememberCourse(c);render(false);
 if(window.scrollY>100)window.scrollTo({top:0,behavior:reducedMotion()?'instant':'smooth'});
}
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function cycleBook(delta){
 const cs=orderedCourses();selectBook(cs[(cs.indexOf(selectedCourse())+cs.length+delta)%cs.length]);
}
function recentSources(){
 const src=orderedCourses().sort((a,b)=>b.updated-a.updated).flatMap(c=>c.sources.map(s=>({c,s})));
 if(!src.length)return '';
 return `<section><div class="section-head between"><h2>${h(t('课程资料'))}<span class="count">${src.length}</span></h2><button class="textlink" data-do="search-all">${h(t('搜索全部'))} ${ico('search',16)}</button></div>
 <div class="panel files">${src.slice(0,ui.allFiles?src.length:5).map(({c,s})=>{
 const points=c.points.filter(p=>p.sourceId===s.id);
 return `<div class="file-row"><button data-do="read" data-c="${h(c.id)}" data-s="${h(s.id)}"><span class="file-icon f-${h(s.type)}">${ico('file',18)}</span><b>${h(s.name)}</b></button><a href="#atlas/${h(c.id)}">${h(c.name)}</a><span>${h(t(types[s.type]))}</span><button class="textlink" data-do="file-points" data-c="${h(c.id)}" data-s="${h(s.id)}">${h(t('{n} 个考点',{n:points.length}))} ${ico('right',15)}</button></div>`;
 }).join('')}${src.length>5?btn('all-files',ui.allFiles?'收起':'展开全部资料','down','small'):''}</div></section>`;
}
