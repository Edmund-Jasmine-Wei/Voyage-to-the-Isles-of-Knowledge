'use strict';
// Route-level assets: only load a page's styles/scripts when that page is opened.
// Shared assets are cached by URL; failed loads are removed from the cache so the Retry button can run again.
(function(){
 const GROUPS={
  plan:{css:['qingdeng.css'],js:['qingdeng.js']},
  wrong:{css:['workbook.css','zhujuan.css'],js:['practice.js','workbook.js','zhujuan.js']},
  shelf:{css:['tidepost.css'],js:['tidepost.js']},
  pack:{css:['tidepost.css'],js:['tidepost.js']},
  inbox:{css:['tidepost.css'],js:['tidepost-pages.js']},
  catalog:{css:['tidepost.css'],js:['tidepost-pages.js']},
  atlas:{css:[],js:['generate.js','ae-kit.js','atlas.js'],shadowCss:['atlas.css']},
  darkroom:{css:[],js:['ae-kit.js','darkroom.js'],shadowCss:['darkroom.css']},
  practice:{css:['quiz.css'],js:['practice.js']},
  study:{css:['quiz.css','compass.css','folio.css'],js:['practice.js','compass.js','folio.js','practice-templates.js','practice-room.js'],shadowCss:['practice-mix.css','practice-mock.css','practice-wrong.css']},
  methods:{css:['methods.css'],js:['methods.js']},
  // 首屏减重：行海与法庭/大厅（含 AI 增强补丁）只在对应路由按需加载；
  // 航线卡与学习助手抽屉分别在首次点开时按需加载（AI 基础函数已拆到首屏 ai-client.js）。
  sea:{css:['sea.css','constellation.css'],js:['generate.js','practice.js','connections.js','sea.js','constellation.js']},
  // 课程页（#course/<id>）的页头与课程卡样式全在 sea.css（study-title / course-title / course-progress / modes）；
  // 行海样式改路由懒加载时漏挂本组，课程页失去样式（英文 390 封面与标题元信息重叠）。
  course:{css:['sea.css'],js:['generate.js']},
  debate:{css:['debate.css','boost.css'],js:['debate.js','boost.js']},
  lobby:{css:['debate.css','boost.css'],js:['debate.js','boost.js']},
  game:{css:['debate.css','boost.css'],js:['debate.js','boost.js']},
  tide:{css:['tide.css'],js:[]},
  route:{css:['route.css'],js:['prism.js','route.js']},
  tutor:{css:[],js:['tutor.js']},
  prism:{css:['prism.css'],js:['prism.js']},
  transfer:{css:[],js:['transfer.js']},
  // 首屏第五轮：专注模式整组（样式+脚本）与离线写队列 outbox 移出首屏，按需/首屏后补载。
  focus:{css:['focus.css'],js:['focus.js']},
  outbox:{css:[],js:['outbox.js']},
  // 首屏第八轮：离线快照层 offline.js（快照回灌/离线下载/SWR 后台刷新）移出首屏，按需/首屏后补载；文案仍在 en.core.js。
  offline:{css:[],js:['offline.js']},
 weekly:{css:[],js:['weekly.js']},
 imports:{css:['imports.css'],js:['imports.js']},
  learn:{css:['hub.css'],js:['hub.js']},
  review:{css:['hub.css'],js:['hub.js']}
 };
 // i18n-foundation D3：语言包组表独立于 GROUPS（features/weekly 的号钉只认 GROUPS 行，语言表旁路不并入）。
 // 内页批起词表按组注入：core 恒载（首屏常驻脚本），其余组随页面/懒加载对话框按需追加（zh 态零请求）。
 const LANG_GROUPS={core:'lang/en.core.js',plan:'lang/en.plan.js',wrong:'lang/en.wrong.js',shelf:'lang/en.shelf.js',pack:'lang/en.shelf.js',inbox:'lang/en.catalog.js',catalog:'lang/en.catalog.js',atlas:'lang/en.atlas.js',darkroom:'lang/en.darkroom.js',sea:'lang/en.sea.js',methods:'lang/en.methods.js',study:'lang/en.study.js',practice:'lang/en.study.js',learn:'lang/en.hub.js',review:'lang/en.hub.js',weekly:'lang/en.weekly.js',transfer:'lang/en.transfer.js',tutor:'lang/en.tutor.js',route:'lang/en.route.js',prism:'lang/en.route.js',focus:'lang/en.focus.js',outbox:'lang/en.outbox.js'};
 const cssCache=new Map(),jsCache=new Map(),shadowCssCache=new Map(),shadowCssText=new Map();
 // 语言预载：仅 en 态发起请求——中文态这里一步不进（spec「切回中文零成本」=页面态零注入零执行；
 // 词表在 sw.js PRECACHE 的装机期预取是「断网切英」的既定代价，中文页面从不执行它）。
 // 词表是可失败的叠加层：任一语言文件加载失败=静默保持中文，绝不 reject 路由、绝不报错横幅连发（只提示一次）。
 let langNoticeShown=false;
 async function ensureLang(page){
  if(typeof lang!=='function'||lang()!=='en')return;
  // loadJs 按 URL 去重：成功后恒瞬时；失败会被逐出缓存，下次路由切换自然重试（网络恢复即自愈）。
  try{await loadJs(LANG_GROUPS.core)}
  catch(err){
   if(!langNoticeShown){langNoticeShown=true;try{if(typeof notify==='function')notify('英文文案稍后可用，界面暂以中文继续。')}catch{}}
   return; // core 表没到位，本组表翻了也白搭——静默回中文
  }
  const file=LANG_GROUPS[page];
  if(file&&file!==LANG_GROUPS.core){try{await loadJs(file)}catch{if(!langNoticeShown){langNoticeShown=true;try{if(typeof notify==='function')notify('英文文案稍后可用，界面暂以中文继续。')}catch{}}}}
 }
 function loadShadowCss(href){
  if(shadowCssText.has(href))return Promise.resolve(shadowCssText.get(href));
  if(shadowCssCache.has(href))return shadowCssCache.get(href);
  const pending=fetch(href).then(res=>{
   if(!res.ok)throw new Error('样式加载失败：'+href);
   return res.text();
  }).then(text=>{
   shadowCssText.set(href,text);shadowCssCache.delete(href);return text;
  }).catch(err=>{shadowCssCache.delete(href);throw err});
  shadowCssCache.set(href,pending);
  return pending;
 }
 // Shadow DOM stylesheets load asynchronously after innerHTML. If the CSS text was
 // already fetched by the route loader, inject it synchronously (no unstyled flash).
 // Otherwise hide the host until its stylesheet link has loaded; failing that, reveal after 2.5s.
 function styleShadow(host,shadow,href){
  if(!host||!shadow)return;
  const text=shadowCssText.get(href),link=shadow.querySelector('link[rel~="stylesheet"]');
  if(text){
   if(link)link.remove();
   if(!shadow.querySelector('style[data-route-css]')){
    const style=document.createElement('style');
    style.dataset.routeCss=href;style.textContent=text;
    shadow.insertBefore(style,shadow.firstChild);
   }
   host.style.display='';
   return;
  }
  if(!link)return;
  host.style.display='none';
  let revealed=false;
  const reveal=()=>{if(revealed)return;revealed=true;if(host.isConnected)host.style.display='';};
  link.addEventListener('load',reveal,{once:true});
  link.addEventListener('error',reveal,{once:true});
  try{if(link.sheet&&link.sheet.cssRules&&link.sheet.cssRules.length)reveal();}catch(_){}
  if(!revealed)setTimeout(reveal,2500);
 }
 function loadCss(href){
  if(cssCache.has(href))return cssCache.get(href);
  const pending=new Promise((resolve,reject)=>{
   const existing=Array.from(document.head.querySelectorAll('link[rel~="stylesheet"]')).find(l=>l.getAttribute('href')===href);
   if(existing){resolve();return;}
   const link=document.createElement('link');
   link.rel='stylesheet';link.href=href;
   link.onload=()=>resolve();
   link.onerror=()=>{link.remove();cssCache.delete(href);reject(new Error('样式加载失败：'+href));};
   const bridge=document.getElementById('theme-bridge-css');
   if(bridge&&bridge.parentNode)bridge.parentNode.insertBefore(link,bridge);
   else document.head.appendChild(link);
  });
  cssCache.set(href,pending);
  return pending;
 }
 function loadJs(src){
  if(jsCache.has(src))return jsCache.get(src);
  const pending=new Promise((resolve,reject)=>{
   if(Array.from(document.scripts).some(s=>s.getAttribute('src')===src)){resolve();return;}
   const script=document.createElement('script');
   script.src=src;script.async=false;
   script.onload=()=>resolve();
   script.onerror=()=>{script.remove();jsCache.delete(src);reject(new Error('脚本加载失败：'+src));};
   document.body.appendChild(script);
  });
  jsCache.set(src,pending);
  return pending;
 }
 async function ensureRouteAssets(page){
  await ensureLang(page||'home'); // 语言先行：首帧渲染前词表就位（en 态才有这一步；失败已在内部吞掉）
  const group=GROUPS[page||'home'];
  if(!group)return;
  const shadowPending=Promise.all((group.shadowCss||[]).map(loadShadowCss));
  for(const href of group.css)await loadCss(href);
  await shadowPending;
  for(const src of group.js)await loadJs(src);
 }
 window.ensureRouteAssets=ensureRouteAssets;
 window.RouteAssets={groups:GROUPS,langGroups:LANG_GROUPS,cssText:href=>shadowCssText.get(href)||'',styleShadow};
})();
