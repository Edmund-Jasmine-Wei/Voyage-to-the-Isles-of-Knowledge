'use strict';
// Route-level assets: only load a page's styles/scripts when that page is opened.
// Shared assets are cached by URL; failed loads are removed from the cache so the Retry button can run again.
(function(){
 const GROUPS={
  plan:{css:['qingdeng.css'],js:['qingdeng.js']},
  wrong:{css:['workbook.css','zhujuan.css'],js:['workbook.js','zhujuan.js']},
  shelf:{css:['tidepost.css'],js:['tidepost.js']},
  pack:{css:['tidepost.css'],js:['tidepost.js']},
  inbox:{css:['tidepost.css'],js:['tidepost-pages.js']},
  catalog:{css:['tidepost.css'],js:['tidepost-pages.js']},
  atlas:{css:[],js:['ae-kit.js','atlas.js'],shadowCss:['atlas.css']},
  darkroom:{css:[],js:['ae-kit.js','darkroom.js'],shadowCss:['darkroom.css']},
  study:{css:[],js:['practice-templates.js','practice-room.js'],shadowCss:['practice-mix.css','practice-mock.css','practice-wrong.css']},
  methods:{css:['methods.css'],js:['methods.js']},
 weekly:{css:[],js:[]},
  learn:{css:['hub.css'],js:['hub.js']},
  review:{css:['hub.css'],js:['hub.js']}
 };
 const cssCache=new Map(),jsCache=new Map(),shadowCssCache=new Map(),shadowCssText=new Map();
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
  const group=GROUPS[page||'home'];
  if(!group)return;
  const shadowPending=Promise.all((group.shadowCss||[]).map(loadShadowCss));
  for(const href of group.css)await loadCss(href);
  await shadowPending;
  for(const src of group.js)await loadJs(src);
 }
 window.ensureRouteAssets=ensureRouteAssets;
 window.RouteAssets={groups:GROUPS,cssText:href=>shadowCssText.get(href)||'',styleShadow};
})();
