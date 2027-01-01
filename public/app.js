'use strict';
// Page-specific bundles can fail separately from the local service. Keep this apart
// from bootError so a missing script does not claim the database is broken.
let assetBootError='';
function hashPageName(){
 const parts=(location.hash.slice(1)||'home').split('/');
 if(parts[0]==='study'&&(typeof practice==='undefined'||!practice||practice.c.id!==parts[1]))return 'course';
 return parts[0];
}
async function ensureHashAssets(){
 if(typeof ensureRouteAssets==='function')await ensureRouteAssets(hashPageName());
}
// 学习助手抽屉与航线卡按需加载：脚本不再随首屏下发，首次触发时才取；失败如实提示，不假装已打开。
async function openTutorLazy(c,p){
 if(typeof openTutor!=='function'){
  try{await ensureRouteAssets('tutor')}
  catch(err){notify(err&&err.message?err.message:t('学习助手暂时无法打开，请检查网络后重试。'),5000);return}
 }
 if(typeof openTutor!=='function'){notify(t('学习助手暂时无法打开，请刷新页面后重试。'),5000);return}
 return openTutor(c,p);
}
async function openRouteCardLazy(tid){
 if(typeof openRouteCard!=='function'){
  try{await ensureRouteAssets('route')}
  catch(err){notify(err&&err.message?err.message:t('航线卡暂时无法打开，请检查网络后重试。'),5000);return}
 }
 if(typeof openRouteCard!=='function')return;
 return openRouteCard(tid);
}
async function openRouteImportLazy(){
 if(typeof openRouteImport!=='function'){
  try{await ensureRouteAssets('route')}
  catch(err){notify(err&&err.message?err.message:t('导入航线暂时无法打开，请检查网络后重试。'),5000);return}
 }
 if(typeof openRouteImport!=='function')return;
 return openRouteImport();
}
// 首屏第四轮：imports.js（导入弹窗/新建课程/校对，27KB）首次触发才加载，失败如实提示不假装已打开。
let importsLazyPromise=null;
function ensureImportsLazy(){
 if(typeof importDialog==='function'&&typeof courseSettings==='function'&&typeof editPoint==='function')return Promise.resolve(true);
 if(importsLazyPromise)return importsLazyPromise;
 importsLazyPromise=ensureRouteAssets('imports').then(
  ()=>{const ok=typeof importDialog==='function'&&typeof courseSettings==='function'&&typeof editPoint==='function';if(!ok){importsLazyPromise=null;notify(t('导入功能暂时无法打开，请刷新页面后重试。'),5000)}return ok},
  err=>{importsLazyPromise=null;notify(err&&err.message?err.message:t('导入功能暂时无法打开，请检查网络后重试。'),5000);return false}
 );
 return importsLazyPromise;
}
async function openImportsLazy(kind,el,arg1,arg2){
 if(el){if(el.disabled)return;el.disabled=true}
 try{
  if(!(await ensureImportsLazy()))return;
  if(kind==='settings')return courseSettings(arg1);
  return importDialog(!!arg1,arg2);
 }finally{if(el)try{el.disabled=false}catch{}}
}
// 首屏第四轮扩充：transfer.js（备份/导入备份/分享课程包）与 prism.js（棱镜对照）同样首次触发才加载。
let transferLazyPromise=null;
function ensureTransferLazy(){
 if(typeof exportBackup==='function'&&typeof chooseRestore==='function'&&typeof shareCourse==='function')return Promise.resolve(true);
 if(transferLazyPromise)return transferLazyPromise;
 transferLazyPromise=ensureRouteAssets('transfer').then(
  ()=>{const ok=typeof exportBackup==='function'&&typeof chooseRestore==='function'&&typeof shareCourse==='function';if(!ok){transferLazyPromise=null;notify(t('备份与分享功能暂时无法打开，请刷新页面后重试。'),5000)}return ok},
  err=>{transferLazyPromise=null;notify(err&&err.message?err.message:t('备份与分享功能暂时无法打开，请检查网络后重试。'),5000);return false}
 );
 return transferLazyPromise;
}
async function openTransferLazy(kind,el,arg){
 if(el){if(el.disabled)return;el.disabled=true}
 try{
  if(!(await ensureTransferLazy()))return;
  if(kind==='backup')return exportBackup();
  if(kind==='restore')return chooseRestore();
  return shareCourse(arg);
 }finally{if(el)try{el.disabled=false}catch{}}
}
async function openPrismLazy(tid){
 if(typeof openPrism!=='function'){
  try{await ensureRouteAssets('prism')}
  catch(err){notify(err&&err.message?err.message:t('棱镜暂时无法打开，请检查网络后重试。'),5000);return}
 }
 if(typeof openPrism!=='function'){notify(t('棱镜暂时无法打开，请刷新页面后重试。'),5000);return}
 return openPrism(tid);
}
// 首屏第四轮：weekly.js（45KB 周航迹）移出关键路径。#weekly 路由由 route-assets 组按需直载；
// 首页卡片在首屏渲染完成后的空闲帧补载脚本再填入占位槽（不挡首屏，也不丢首页航迹卡）。
let weeklyLazyScheduled=false;
function fxModeActive(){
 try{return !!(document.body&&document.body.classList&&typeof document.body.classList.contains==='function'&&document.body.classList.contains('fx-mode'))}catch{return false}
}
function applyWeeklyLazy(){
 if(typeof weeklyCardHtml!=='function'||typeof computeWeekly!=='function')return false;
 try{
  if(fxModeActive()){
   if(typeof modal!=='undefined'&&modal&&modal.open)return false;
   if(typeof render==='function')render(false);
   return true;
  }
  const slot=document.getElementById('weekly-slot');
  if(slot&&Array.isArray(route)&&route[0]==='home')slot.innerHTML=weeklyCardHtml(computeWeekly(state,dateKey()),{href:'#weekly',compact:true});
  return true;
 }catch{return false}
}
function scheduleWeeklyLazy(){
 if(typeof weeklyCardHtml==='function'||weeklyLazyScheduled||typeof ensureRouteAssets!=='function')return;
 if(!(Array.isArray(route)&&route[0]==='home')&&!fxModeActive())return;
 weeklyLazyScheduled=true;
 const run=()=>{ensureRouteAssets('weekly').then(()=>{weeklyLazyScheduled=false;applyWeeklyLazy()},()=>{weeklyLazyScheduled=false})};
 if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:1200});
 else setTimeout(run,200);
}
// 首屏第五轮：outbox.js（离线写队列/补传/设置页清单）与 focus 整组（focus.css+focus.js）移出关键路径。
// outbox 在 boot 一开始就并行预取，渲染后等它就绪再触发"打开即补"；交互写口 apiWrite 另有 ensureOutboxReady 兜底。
let outboxLazyPromise=null;
function ensureOutboxLazy(){
 if(typeof outboxBoot==='function')return Promise.resolve(true);
 if(outboxLazyPromise)return outboxLazyPromise;
 outboxLazyPromise=ensureRouteAssets('outbox').then(()=>typeof outboxBoot==='function',()=>{outboxLazyPromise=null;return false});
 return outboxLazyPromise;
}
function bootOutbox(){
 ensureOutboxLazy().then(ok=>{if(ok&&typeof outboxBoot==='function')try{outboxBoot()}catch{}});
}
// 首屏第八轮：offline.js（离线快照回灌/本课离线下载/SWR 后台刷新）移出关键路径，boot 并行预取；
// 离线下载入口先补载再执行，失败如实提示不假装开始下载；后台刷新等它就绪后再触发。
let offlineLazyPromise=null;
function ensureOfflineLazy(){
 if(typeof restoreOfflineStudy==='function'&&typeof downloadCourseOffline==='function'&&typeof swrRevalidate==='function')return Promise.resolve(true);
 if(offlineLazyPromise)return offlineLazyPromise;
 offlineLazyPromise=ensureRouteAssets('offline').then(
  ()=>{const ok=typeof restoreOfflineStudy==='function'&&typeof downloadCourseOffline==='function'&&typeof swrRevalidate==='function';if(!ok)offlineLazyPromise=null;return ok},
  ()=>{offlineLazyPromise=null;return false}
 );
 return offlineLazyPromise;
}
async function downloadOfflineLazy(c){
 if(typeof ensureOfflineReady!=='function'||!(await ensureOfflineReady())||typeof downloadCourseOffline!=='function'){
  notify(t('离线内容暂时无法下载，请检查网络后重试。'),5000);return;
 }
 return downloadCourseOffline(c);
}
// 专注偏好已开：boot 阶段先载入 focus 组再渲首屏，避免休闲页闪一下再切专注；
// 默认休闲模式：首屏渲染后的空闲帧再补载 focus 组，加载完成补挂入口按钮（已开专注则整页重渲套用）。
let focusLazyScheduled=false;
async function ensureFocusForPref(){
 try{
  if(typeof pref==='function'&&pref('focus')==='1'&&typeof ensureRouteAssets==='function')await ensureRouteAssets('focus');
 }catch{}
}
function focusLoaded(){
 try{return !!(typeof document!=='undefined'&&document.documentElement&&document.documentElement.dataset.fxBuild)}catch{return false}
}
function scheduleFocusLazy(){
 if(focusLoaded()||focusLazyScheduled||typeof ensureRouteAssets!=='function'||typeof document==='undefined')return;
 focusLazyScheduled=true;
 const run=()=>ensureRouteAssets('focus').then(()=>{
  focusLazyScheduled=false;
  if(!focusLoaded())return;
  try{
   if(typeof pref==='function'&&pref('focus')==='1'){if(typeof render==='function')render(false)}
   else if(typeof header==='function')header();
  }catch{}
 },()=>{focusLazyScheduled=false});
 if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:800});
 else setTimeout(run,200);
}
// A route swap repaints the whole work area in one turn. A screen (or a camera
// recording that screen) can still catch the old and new pages together, so cover
// the page with its own paper colour while the swap happens, then reveal the new one.
let routeVeilEl=null,routeVeilSeq=0;
function routeVeilBackground(){
 if(hashPageName()==='review')return '#0c1625';
 const stage=document.querySelector('#pr-room')?.shadowRoot?.querySelector('.pr-stage');
 if(stage){
  const mode=stage.dataset.prMode;
  if(mode==='mock')return '#081217';
  if(mode==='wrong')return '#d8ded3';
  if(mode==='mix')return '#edf4ee';
 }
 for(const el of [document.querySelector('#ae-darkroom'),document.querySelector('#ae-atlas'),document.querySelector('#zhujuan'),document.querySelector('#qingdeng'),document.querySelector('#tidepost')]){
  if(!el)continue;
  const bg=getComputedStyle(el).backgroundColor;
  if(bg&&bg!=='transparent'&&bg!=='rgba(0, 0, 0, 0)')return bg;
 }
 const bg=getComputedStyle(document.body).backgroundColor;
 return bg&&bg!=='transparent'&&bg!=='rgba(0, 0, 0, 0)'?bg:'#fbfaf5';
}
function routeVeilStart(){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return null;
 if(!routeVeilEl||!routeVeilEl.isConnected){
  routeVeilEl=document.createElement('div');
  routeVeilEl.id='route-veil';
  routeVeilEl.setAttribute('aria-hidden','true');
  routeVeilEl.hidden=true;
  document.body.appendChild(routeVeilEl);
 }
 routeVeilSeq++;
 routeVeilEl.style.backgroundColor=routeVeilBackground();
 routeVeilEl.hidden=false;
 void routeVeilEl.offsetWidth;
 routeVeilEl.classList.add('is-on');
 return new Promise(resolve=>setTimeout(resolve,140));
}
function routeVeilDone(){
 if(!routeVeilEl)return;
 const seq=++routeVeilSeq;
 routeVeilEl.classList.remove('is-on');
 setTimeout(()=>{
  if(seq===routeVeilSeq&&routeVeilEl)routeVeilEl.hidden=true;
 },200);
}
async function settings(){
 const local=localRuntime(), guest=guestMode;
 const profile=guest?'':`<form id="profile" class="inline"><label class="field flex">${h(t('你的称呼'))}<input id="name" value="${h(state.name)}" required maxlength="10"></label><button class="btn soft" style="align-self:end">${h(t('保存'))}</button></form>`;
 const dataCopy=(guest?h(t('当前为游客模式：只加载示例课程，自测记录留在内存中，刷新后会丢失。登录后可上传自己的资料、保存进度并使用 AI。')):accountMode?h(t('课程、资料、生成结果和学习记录保存在服务器的个人空间，账户之间相互隔离。换一个浏览器登录同一账户数据仍在。定期导出备份可防止误删。')):h(t('课程、资料、生成结果和学习记录保存在本机服务（项目 data 文件夹），换一个浏览器访问同一服务数据仍在。定期导出备份可防止误删。')))+(guest?'':offlineSnapshot?'<br>'+h(t('当前处于离线模式：展示的是这台设备上已缓存的真实数据，练习记录先存在本地，联网后自动补传。')):volatile?(local?'<br>'+h(t('当前为临时模式：未连接本机服务，数据只保存在内存中，刷新后会丢失。')):'<br>'+h(t('当前为临时模式：未连接服务器，数据只保存在内存中，刷新后会丢失。'))):'');
 const dataTools=guest?`<div class="inline wrapline">${btn('guest-login','登录 / 注册','','primary small')}</div>`:`<div class="inline wrapline">${btn('backup','导出备份','download','white small')}${btn('restore','导入备份或课程包','upload','white small')}</div>`;
 const dataNote=guest?h(t('游客模式不会写入服务器，也不需要账户。')):accountMode?h(t('服务器会按日保留最近几份快照，用于误删恢复；需要回滚时请联系站点管理员。日常仍建议使用“导出备份”。')):(local?h(t('每次启动会自动在数据目录的 backups 文件夹保留最近 5 份快照；关闭服务后可用它手动恢复，日常仍建议使用“导出备份”。')):h(t('备份由服务器保留，具体恢复方式请联系站点管理员。')));
 const cleanBtn=guest?'':(state.courses.some(c=>c.sample!=null)?btn('clean','移除示例课及其记录','trash','clear-danger small'):'');
 const modelCmdFile='接入模型.cmd';
 const modelCopy=guest?h(t('游客模式不调用模型服务。登录后可使用已配置的 AI 生成、答疑与出题。')):ai.ai?h(t('当前配置为 {model}（{provider}）。AI 生成、答疑与出题会把所选资料发送给该服务，可能产生费用；相同资料再次生成会命中缓存，不重复调用。',{model:ai.model,provider:ai.provider})):(accountMode?h(t('当前使用本地整理和检索，不会产生任何模型请求。需要 AI 生成、答疑与出题时，请联系站点管理员在服务器上配置模型；未配置前不影响错题、复习计划与资料检索。')):(local?h(t('当前使用本地整理和检索，不会产生任何模型请求。需要「AI 生成」、AI 答疑与出题时，请先关闭本机服务，再双击项目内的「{file}」。支持 DeepSeek、Ollama 和兼容服务。',{file:modelCmdFile})):h(t('当前使用本地整理和检索，不会产生任何模型请求。'))));
 const footerCopy=guest?h(t('游客模式，示例数据仅供体验。')):accountMode?h(t('数据保存在服务器个人空间，资料默认私有，无广告。')):h(t('数据保存在本机服务，资料默认私有，无广告，无需注册。'));
 const adminTools=accountAdmin?`<h3>${h(t('站点管理'))}</h3>${offlineSnapshot?`<p class="dim">${h(t('离线时不可用管理后台，联网后重试。'))}</p>`:`<div class="inline wrapline"><a class="btn soft small" href="/admin.html">${h(t('打开管理后台'))}</a></div>`}`:'';
 // 离线队列面板（tasks 3.5）：未同步计数 + "待处理"清单——quarantine 条目带中文原因与重试/丢弃，
 // 409 线索冲突给"用我的/用服务器版本"的裁决（spec：冲突交用户裁决，绝不自动合并或默默覆盖）。
 let queueCopy='';
 if(typeof ensureOutboxLazy==='function'&&!guest)await ensureOutboxLazy();
 try{
  if(!guest&&offlineAllowed()){
   const q=await outboxSummary();
   queueCopy=`<h3>${h(t('离线同步队列'))}</h3><p class="muted">${q.queued?h(t('有 {n} 条记录待同步，联网后会自动补传。',{n:q.queued})):h(t('没有待同步的记录。'))}${q.quarantine.length?h(t(' 其中 {n} 条补传被服务器拒绝，需要你处理：',{n:q.quarantine.length})):''}</p>${outboxQuarantineHtml(q.quarantine)}`;
  }
 }catch{}
 // 语言切换（i18n-foundation D2）：三态持久于本机 pref zhiyu.lang，change→reload——
 // 顶层 const 在加载期烧死文案（sections/MODES），整页重载天然免疫；任何状态（游客/账户/离线）可进设置页。
 const langRow=`<h3>${h(t('语言 · Language'))}</h3><label class="field">${h(t('界面语言 / Interface language'))}<select id="lang-pref">${pick([['auto','跟随系统 · Follow system'],['zh','中文'],['en','English']],pref('lang')||'auto')}</select></label><p class="dim">${h(t('切换语言将刷新页面；未翻译的部分保持中文。'))}</p>`;
 pop('设置与备份',`<div class="stack">
 ${profile}
 ${langRow}
 <h3>${h(t('个人数据'))}</h3><p class="muted">${dataCopy}</p>
 ${dataTools}
 <p class="dim">${dataNote}</p>
 ${queueCopy}
 ${cleanBtn}
 ${adminTools}
 <h3>${h(t('模型接入'))}</h3><div class="note">${modelCopy}</div>
 <p class="dim">${h(t('知屿行舟 Web'))}　${footerCopy}</p></div>`);
 applyOfflineGate();
 if(!guest)$('#profile').onsubmit=async e=>{
  e.preventDefault();
  try{
   const name=$('#name').value.trim()||'同学';
   const r=await apiWrite('PUT','/api/profile',{name},()=>({name})); // 离线：入队+本地生效，联网补传
   state.name=r.name;closeModal();render(false);notify('称呼已保存。')
  }catch(err){notify(err.message)}
 };
}
// Two different failures, two different banners. Volatile (no service) allows local editing that is
// honestly labelled as temporary; a server error must never let the user think their writes are saved.
function bootBanner(){
 const local=localRuntime();
 // i18n P0（评审 i18n-9）：涉数据安全的横幅文案走 txt() 出口（内套全局 t()；沙箱无 t 时原样回落，
 // zh 输出逐字不变）。本机「启动知屿行舟.cmd」指引含真实文件名，属本机中文世界——文件名用 {file} 占位保留原文，
 // 未覆盖面记入 docs/i18n-roadmap.md 债务账本（frontend.test 只桩 h/localRuntime，故这里必须 typeof 防护）。
 const txt=(s,v)=>typeof t==='function'?t(s,v):String(s==null?'':s).replace(/\{(\w+)\}/g,(m0,k)=>v&&Object.prototype.hasOwnProperty.call(v,k)?String(v[k]):m0);
 const launcherFile='启动知屿行舟.cmd';
 const retry='<button type="button" class="btn white small boot-retry" data-do="retry-boot">'+h(txt('重试连接'))+'</button>';
 if(typeof guestMode!=='undefined'&&guestMode)return `<div class="note guest-note">${txt('游客模式：正在浏览示例课程，可自测但不会保存。上传、AI 与个人空间请登录后使用。')}${btn('guest-login','登录 / 注册','','white small')}</div>`;
 if(assetBootError)return `<div class="note error">${txt(local?'页面资源加载失败：{err}。请检查本机服务连接后重试。':'页面资源加载失败：{err}。请检查网络连接后重试。',{err:h(assetBootError)})}${retry}</div>`;
 // offlineSnapshot（offline-mode D2）：中性提示而非"数据会丢"的红色警告——这里展示的是本人真实缓存数据。
 if(typeof offlineSnapshot!=='undefined'&&offlineSnapshot)return `<div class="note offline-note">${txt('离线模式：正在使用已缓存的 {n} 门课程，练习记录将联网后自动补传。',{n:typeof state!=='undefined'&&Array.isArray(state.courses)?state.courses.length:0})}${retry}</div>`;
 if(volatile)return local?'<div class="note error">'+txt('未连接本机服务，当前为临时模式，刷新后数据不会保留。请使用「{file}」打开。',{file:launcherFile})+retry+'</div>':'<div class="note error">'+txt('未连接服务器，当前为临时模式，刷新后数据不会保留。请检查网络后重试。')+retry+'</div>';
 if(bootError){const bootErrText=String(bootError==null?'':bootError).replace(/[。.！!？?]+$/,'');return `<div class="note error">${txt(local?'本机服务异常：{err}。为避免覆盖数据，写入操作会失败，请查看服务窗口日志后重启服务。':'服务器异常：{err}。为避免覆盖数据，写入操作会失败，请稍后重试或联系站点管理员。',{err:h(bootErrText)})}${retry}</div>`;}
 return '';
}
// 首屏已用本账号快照渲染时，再触发后台静默刷新（SWR）；失败/非快照启动时什么都不做。
async function swrAfterRender(){
 if(typeof swrPending==='undefined'||!swrPending)return;
 if(typeof ensureOfflineLazy==='function')await ensureOfflineLazy();
 if(typeof swrRevalidate==='function')swrRevalidate().catch(()=>{});
}
async function retryBoot(){
 volatile=false;bootError='';assetBootError='';offlineSnapshot=false;
 let assetFailure=null,bootFailure=null;
 ensureOutboxLazy();
 ensureOfflineLazy();
 try{
  await Promise.all([initDB({swr:true}),api('/api/status').then(res=>ai=res).catch(()=>{}),ensureHashAssets().catch(err=>{assetFailure=err}),ensureFocusForPref()]);
 }catch(err){bootFailure=err}
 if(assetFailure){assetBootError=(assetFailure&&assetFailure.message)||t('页面资源加载失败。');main.innerHTML=bootBanner();return}
 if(bootFailure){
  if(bootFailure.login)return; // 未登录（401）是正常状态：登录门已接管画面，绝不渲染「服务器异常」横幅
  bootError=(bootFailure&&bootFailure.message)||t('服务未能返回工作区数据。');main.innerHTML=bootBanner();return
 }
 render(false);
 bootOutbox(); // 重试连接成功后同样要"打开即补"（D7 三路触发之 boot），outbox 模块到齐后执行
 swrAfterRender();
 scheduleWeeklyLazy();
 scheduleFocusLazy();
}
function startGuestMode(){
 const gate=document.getElementById('auth-gate');if(gate)gate.remove();
 if(main)main.hidden=false;// 登录门卸载：恢复 #app 主地标可见（renderAuthGate 期间它被隐藏）
 if(typeof authRoot!=='undefined'){try{authRoot=null}catch{}}
 // 游客模式不写快照也不读快照（D1）：进游客态必须退出 offlineSnapshot，回到示例数据的游客语义。
 assetBootError='';bootError='';volatile=true;guestMode=true;offlineSnapshot=false;accountMode=false;accountAdmin=false;ai={ai:false};
 if(typeof swrPending!=='undefined')swrPending=false;
 outboxCountNow=0; // 游客徽标清零：outbox 只在登录账号下工作
 state=initial();
 document.body.classList.remove('locked');
 try{history.replaceState(null,'','#home')}catch{}
 route=['home'];
 render();
 // 游客语义由页面顶部常驻的提示条承担；不再叠一条 5 秒浮动 toast 压住首屏内容
}
function render(scroll=true){
 const prior=route;
 if(typeof timer!=='undefined')clearInterval(timer);closeModal();route=(location.hash.slice(1)||'home').split('/');
 if(route[0]!=='study')practice=null;
 if(route[0]!=='debate'&&typeof debate!=='undefined')debate=null;
 if(route[0]==='study'&&(!practice||practice.c.id!==route[1]))route[0]='course';
 if(route[0]==='debate'&&!threadById(route[1]))route[0]='threads';
 if(route[0]==='game')route=['lobby'];
 const page=route[0],learning=page==='course'||page==='sea'||page==='atlas';
 const hubPage=page==='learn'||page==='review';
 document.body.classList.toggle('hub-day-page',page==='learn');
 document.body.classList.toggle('hub-night-page',page==='review');
 if(learning&&!current())route=[page,selectedCourse()?.id];
 const changed=prior.join('/')!==route.join('/');
 const c=current();
 if(c)rememberCourse(c);
 if(page!=='sea'&&typeof seaVisit!=='undefined')seaVisit=null;
 if(page!=='course'||!c?.sources.some(s=>s.id===ui.src))ui.src='';
 if(learning&&page==='course'&&route[2]==='files'){
  ui.panel='sources';
 }else if(page==='course'&&route[2]==='fragments'){
  ui.panel='fragments';
 }else if(page==='course'&&route[2]==='from'&&c?.sources.some(s=>s.id===route[3])){
  ui.src=route[3];ui.panel='points';
 }
 document.title=(c?c.name+' · ':'')+t(sections[page]||'练习')+' · '+t('知屿行舟');
 if(changed){const live=document.getElementById('sr-status');if(live)live.textContent=document.title}
 main.className='wrap '+(page==='home'?'home':hubPage?'hub-shell':'inner');
 main.innerHTML=bootBanner()+
 (learning&&!c?empty('book','先添加一份学习资料','上传文件或从观澜添加示例课。',btn('import','上传资料','upload')):
 page==='course'?courseView(c):page==='sea'?seaView(c):page==='threads'?threadsView():page==='study'?studyView():page==='debate'?debateView():page==='lobby'?lobbyView():page==='tide'?tideView():page==='plan'?qingdengView():(page==='shelf'||page==='pack')?tidepostView():page==='inbox'?inboxView():page==='catalog'?catalogView(c):page==='atlas'?atlasView():page==='darkroom'?darkroomView():page==='weekly'?weeklyPageHtml(computeWeekly(state,dateKey()),computeWeekly(state,addDaysKey(weekKeyBounds(dateKey()).from,-1))):page==='methods'?methodsView():page==='wrong'?zhujuanView():page==='learn'?learnHub():page==='review'?reviewHub():home());
 header();
 if(page==='home')selectBook(selectedCourse(),true);
 if(hubPage)hubMount();
 if(page==='shelf'||page==='pack')tidepostMount();
 if(page==='inbox')inboxMount();
 if(page==='catalog')catalogMount();
 if(page==='atlas')atlasMount();
 if(page==='darkroom')darkroomMount();
 if(page==='plan')qingdengMount();
 if(page==='methods')methodsMount();
 if(page==='wrong'){workbookMount();zhujuanMount();}
 if(page==='sea')initVoyager();
 if(page==='study'&&practice?.compass&&typeof bindCompass==='function')bindCompass();
 if(page==='study'&&typeof practiceRoomMount==='function')practiceRoomMount();
 if(page==='debate'){if(!debate||debate.tid!==route[1])debate=dbInit(threadById(route[1]));renderDebate();}
 if(scroll&&!(page==='sea'&&prior[0]==='sea'&&prior[1]===route[1]))window.scrollTo(0,0);
 if(page==='course'&&route[2]&&scroll){
  const el=document.getElementById('point-'+route[2]);
  if(el){el.open=true;el.scrollIntoView({block:'start'})}
 }
 // 离线快照态不启动生成任务轮询（禁用面：生成系离线不发请求）。
 if(learning&&c&&!volatile&&!offlineSnapshot)checkGeneration(c);
 // 禁用面入口级置灰（tasks 3.4）：离线快照态下上传/粘贴/AI/生成/备份入口 disabled+中文原因。
 applyOfflineGate();
 // SPA 的 hash 切换不会触发浏览器原生的页面焦点重置；只在实际换页时移焦点，列表刷新不打断输入。
 if(scroll&&changed&&prior.length)main.focus?.({preventScroll:true});
 // 首屏第四轮：回首页时若周航迹脚本尚未到位，渲染后空闲补载并填卡。
 if(page==='home')scheduleWeeklyLazy();
 // 首屏第五轮：专注模式整组在首屏后的空闲帧补载（专注偏好已开则在 boot 阶段已载入并套用）。
 scheduleFocusLazy();
}
async function removeCourses(cs){
 try{
  // 离线走队列（D4 courses DELETE）：本地课程与镜像立刻移除，联网后补删；重放遇 404 视同已删。
  for(const c of cs)await apiWrite('DELETE','/api/courses/'+c.id,{},{});
  for(const c of cs){dropSourceText(c.id);dropPointStudy(c.id)}
  state.courses=state.courses.filter(c=>!cs.includes(c));ui.wrongCourse='all';navigate('home');
 }catch(e){notify(e.message,5000)}
}
async function addSampleCourse(i){
 try{
  const s=sampleCourse(i);
  const body={name:s.name,cover:s.cover,exam:s.exam,goal:s.goal,minutes:s.minutes,sample:i,sources:s.sources,points:s.points,history:s.history};
  const created=await apiWrite('POST','/api/courses',body,()=>({...body,id:uid(),updated:Date.now()})); // 撞"已存在"重放视同成功，对账以服务端为准
  state.courses.unshift(created);navigate('atlas/'+created.id);
 }catch(e){notify(e.message,5000)}
}
document.addEventListener('click',e=>{
 const jump=e.target.closest('a[href^="#"]');
 if(jump){
  if(modal.open&&modal.contains(jump))closeModal();
  if(jump.hash===location.hash){
   e.preventDefault();window.scrollTo(0,0);
   if(route[0]==='course'&&route[2]){
    const point=document.getElementById('point-'+route[2]);
    if(point){point.open=true;point.scrollIntoView({block:'start'})}
   }
  }
  return;
 }
 const el=e.target.closest('button[data-do]');if(!el||el.disabled||!state)return;
 const d=el.dataset, action=d.do,c=getCourse(d.c)||current(),p=c?.points.find(p=>p.id===d.p);
 // 禁用面兜底闸（tasks 3.4）：离线快照态下命中禁用清单的动作直接给中文原因，不发请求、不进假进度。
 if(offlineSnapshot&&OFFLINE_BLOCKED[action]){notify(offlineBlockReason(OFFLINE_BLOCKED[action]),6000);return}
 switch(action){
 case 'close':return closeModal();
 case 'skip-main':main.focus?.();window.scrollTo?.(0,0);return;
 case 'retry-boot':return retryBoot();
 case 'guest-login':return leaveGuestMode();
 case 'group-nav':return navigate(d.group==='learn'?'learn':'review');
 case 'menu':return mobileMenu();
 case 'theme':{
  const dark=document.documentElement.dataset.theme==='dark';
  document.documentElement.dataset.theme=dark?'light':'dark';pref('theme',document.documentElement.dataset.theme);syncThemeColor();header();closeModal();return;
 }
 case 'search-all':return searchAll();
 case 'jump-point':return navigate('atlas/'+c.id+'/'+p.id);
 case 'file-points':return navigate('course/'+c.id+'/from/'+d.s);
 case 'select-book':return selectBook(c);
 case 'home-prev':case 'home-next':{
  const cs=orderedCourses(),i=cs.indexOf(selectedCourse());
  return selectBook(cs[(i+cs.length+(action==='home-next'?1:-1))%cs.length]);
 }
 case 'book-prev':return cycleBook(-1);
 case 'book-next':return cycleBook(1);
 case 'all-files':ui.allFiles=!ui.allFiles;el.closest('section').outerHTML=recentSources();return;
 case 'open-sea':return navigate('sea/'+c.id);
 case 'outline-sea':return openOutline();
 case 'sea-study':return withQuizLoad(el,studyPath);
 case 'more-modes':return moreModes(c);
 case 'preview-sample':return turnGallery(+d.i);
 case 'sample-next':return turnGallery(ui.sample+1);
 case 'sample-prev':return turnGallery(ui.sample-1);
 case 'settings':return settings();
 case 'onboard-dismiss':onboardDismiss();return render(false);
 case 'home':return navigate('home');
 case 'grid':case 'list':ui.list=action==='list';pref('view',ui.list?'list':'grid');return render(false);
 case 'new':return openImportsLazy('settings',el);
 case 'course-menu':return openImportsLazy('settings',el,c);
 case 'remove':return confirmBox('删除课程',t('将移除「{name}」及全部资料和学习记录。删除后只能通过此前的备份恢复。',{name:h(c.name)}),()=>removeCourses([c]),'确认删除',true);
 case 'clean':return confirmBox('移除示例课',t('将移除示例课程、添加到示例课的资料及其学习记录。原始示例可从观澜重新添加。'),()=>removeCourses(state.courses.filter(c=>c.sample!=null)),'确认移除',true);
 case 'import':return openImportsLazy('dialog',el);
 case 'paste':return openImportsLazy('dialog',el,true);
 case 'add':return openImportsLazy('dialog',el,false,c);
 case 'open':return navigate('atlas/'+c.id);
 case 'source':case 'read':{
  // 原文按需加载要等一次请求：期间禁用按钮，避免等待中重复点击。
  el.disabled=true;
  const open=action==='source'?()=>showSource(c,p):()=>showSource(c,null,c.sources.find(s=>s.id===d.s),Number(d.page)||0);
  return Promise.resolve(open()).finally(()=>{el.disabled=false});
 }
 case 'capture-fragment':return captureFragment();
 case 'fragment-source':return openFragmentSource(d.f);
 case 'edit-fragment':return editFragment(d.f);
 case 'delete-fragment':return deleteFragment(d.f);
 case 'add-fragment-thread':return pickThread(d.f);
 case 'new-thread':return threadEditor();
 case 'new-thread-with':return threadEditor(null,d.f);
 case 'edit-thread':return threadEditor(d.t);
 case 'delete-thread':return deleteThread(d.t);
 case 'open-thread':return openThread(d.t);
 case 'thread-claim-edit':threadDraft={editClaim:true};return renderThreadModal(threadById(d.t));
 case 'thread-claim-cancel':threadDraft={};return renderThreadModal(threadById(d.t));
 case 'thread-claim-save':{
  // 局部线程变量改名 thr——t 已让给全局 i18n t()，遮蔽即地雷（core.js 注释同款纪律）。
  const thr=threadById(d.t),v=$('#claim-input')?.value.trim()||'';
  return saveThread(thr,{claim:v}).then(saved=>saved&&renderThreadModal(saved));
 }
 case 'thread-role':{
  const thr=threadById(d.t),m=threadMembers(thr).find(x=>x.id===d.f);if(!m)return;
  const role=m.role===d.r?'':d.r;
  return saveThread(thr,{fragmentIds:membersPayload(thr,d.f,{role})}).then(saved=>saved&&renderThreadModal(saved));
 }
 case 'thread-why-edit':threadDraft={...threadDraft,editWhy:d.f};return renderThreadModal(threadById(d.t));
 case 'thread-why-cancel':threadDraft={};return renderThreadModal(threadById(d.t));
 case 'thread-why-save':{
  const thr=threadById(d.t),v=$('#why-input')?.value.trim()||'';
  return saveThread(thr,{fragmentIds:membersPayload(thr,d.f,{why:v})}).then(saved=>saved&&renderThreadModal(saved));
 }
 case 'thread-why-cand':{
  const thr=threadById(d.t);
  return saveThread(thr,{fragmentIds:membersPayload(thr,d.f,{why:d.w})}).then(saved=>saved&&renderThreadModal(saved));
 }
 case 'thread-open-add':{
  const thr=threadById(d.t),v=$('#open-input')?.value.trim()||'';
  if(!v){notify('先写一个问题，哪怕只有一半。');return}
  return saveThread(thr,{open:[...(thr.open||[]),v]}).then(saved=>saved&&renderThreadModal(saved));
 }
 case 'open-prism':return openPrismLazy(d.t);
 case 'open-debate':{
  const thr=threadById(d.t);
  if(!dbCanFight(thr)){notify('还没有子弹——先把碎片串进线索，你才有弹药上膛。',6000);return openThread(d.t);}
  return navigate('debate/'+d.t);
 }
 case 'selftest-start':return selftestStart();
 case 'self-reveal':return selftestReveal();
 case 'self-rate':return selftestRate(d.ok==='1');
 case 'recite-open':return reciteThread(d.t);
 case 'recite-reveal':reciteState.revealed=true;return reciteRender();
 case 'recite-next':{
  reciteState.i++;reciteState.revealed=false;
  const ms=threadMembers(threadById(reciteState.tid));
  if(reciteState.i>=ms.length)reciteState.done=true;
  return reciteRender();
 }
 case 'recite-judge':{
  const stuck=d.ok==='0';
  const tid=reciteState.tid;reciteState=null;
  if(stuck){navigate('debate/'+tid);return}
  closeModal();return notify('说清了就好——下次答辩见。');
 }
 case 'prism-pick':{
  if(!prismState)return;
  if(d.r)prismState.picked[d.q]=d.r;else delete prismState.picked[d.q];
  return runPrism();
 }
 case 'prism-merge':return prismMerge(d.q,d.r);
 case 'route-open':return openRouteCardLazy(d.t);
 case 'route-import':return openRouteImportLazy();
 case 'route-parse':return routeParse();
 case 'route-choose':routeImport.choices[Number(d.i)]={mode:d.mode};return renderRouteImport();
 case 'route-build':return routeBuild();
 case 'route-download':return routeDownload();
 case 'route-copy':return routeCopy();
 case 'route-print':return window.print&&window.print();
 case 'tide-annot':tideAnnotate=!tideAnnotate;return render(false);
 case 'tide-open':return navigate('tide');
 case 'tide-schedule':return tideSchedule(d.c,d.p);
 case 'thread-open-del':{
  const thr=threadById(d.t),open=(thr.open||[]).filter((_,i)=>i!==Number(d.i));
  return saveThread(thr,{open}).then(saved=>saved&&renderThreadModal(saved));
 }
 case 'append-thread':return appendThread(d.t,d.f);
 case 'panel':{
  const suffix=d.key==='fragments'?'/fragments':d.key==='sources'?'/files':'';
  ui.panel=d.key;ui.src='';ui.scope='all';
  return navigate('course/'+c.id+suffix);
 }
 case 'points-more':return pointsMore();
 // 校对要先拿到真实题库：摘要形态下 p.questions 缺席，complex 判定会误走旧 PATCH 通道（丢题库）。
 case 'edit-point':return p&&withStudyLoad(el,()=>ensurePointStudy(c.id,p.id)
  .then(()=>ensureImportsLazy(),err=>{notify((err&&err.message)||t('校对内容加载失败，请稍后重试。'),5000);return false})
  .then(ok=>{if(ok)return editPoint(c,p)}),t('正在准备校对内容…'));
 case 'ai':return openTutorLazy(c,p);
 case 'study':return withQuizLoad(el,()=>launchStudy(c,d.mode,p));
 case 'study-type':return withQuizLoad(el,()=>launchTypeStudy(c,d.type));
 case 'exit':case 'retry':case 'answer':case 'flip':case 'knew':case 'forgot':case 'next':case 'skip':case 'submit':case 'variant':return quizAction(action,d);
 case 'download-offline':return withStudyLoad(el,()=>downloadOfflineLazy(c),t('正在下载离线内容…'));
 case 'backup':return openTransferLazy('backup',el);
 case 'restore':return openTransferLazy('restore',el);
 case 'share':return openTransferLazy('share',el,c);
 case 'sample':return addSampleCourse(+d.i);
 case 'generate':return startGeneration(c);
 case 'gen-cancel':return cancelGeneration(c);
 case 'gen-refresh':return checkGeneration(c);
 case 'model-guide':return modelGuide();
 case 'gen-rollback':return rollbackGeneration(c);
 // 待处理清单操作（tasks 3.5）：重试回队立即重放；丢弃需二次确认；409 冲突按用户裁决落定。
 case 'outbox-retry':return outboxRetry(+d.seq).then(()=>{closeModal();settings();notify('已重新入队，正在尝试同步。')});
 case 'outbox-drop':return confirmBox('丢弃这条记录','丢弃后这条记录将从本机永久删除，不会补传到服务器，也无法恢复。',()=>outboxSetStatus(+d.seq,'drop').then(()=>{closeModal();settings();notify('已丢弃该条记录。')}),'确认丢弃',true);
 case 'outbox-mine':return outboxResolveMine(+d.seq).then(()=>{closeModal();settings();notify('已按"用我的版本"重新入队，正在同步。')});
 case 'outbox-server':return outboxResolveServer(+d.seq).then(()=>{closeModal();settings();notify('已采用服务器版本，界面已刷新。')});
 }
});
function formEvent(e){
 const el=e.target;
 if(el.id==='choose-course')return navigate(route[0]+'/'+el.value);
 if(el.id==='sea-topic')return navigate('sea/'+current().id+'/'+el.value);
 if(el.id==='period'){ui.period=+el.value;pref('period',ui.period);$('#activity').innerHTML=activity();return}
 if(el.id==='sort'){ui.sort=el.value;pref('sort',ui.sort);render(false);return}
 if(el.id==='wrongCourse'){ui.wrongCourse=el.value;render(false)}
 // 语言三选：写 pref 即整页刷新（登出同款全局态语义）；change 通道与移动端 select 双通道一致。
 if(el.id==='lang-pref'){pref('lang',el.value);location.reload();return}
 if(['find','chapter','scope','source-filter'].includes(el.id)){ui.src=$('#source-filter').value;if(el.id==='source-filter'){history.replaceState(null,'','#course/'+current().id+(ui.src?'/from/'+ui.src:''));route=location.hash.slice(1).split('/')}ui.scope=$('#scope').value;$('#points').innerHTML=pointList(current(),$('#find').value,$('#chapter').value)}
}
// 微信 X5/iOS 等移动内核的 select 不触发 input——双通道：文本框走 input 实时，下拉走 change 收口
document.addEventListener('input',e=>{if(e.target.tagName!=='SELECT')formEvent(e)});
document.addEventListener('change',e=>{if(e.target.tagName==='SELECT')formEvent(e)});
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!modal.open&&state){e.preventDefault();return searchAll()}
 if(e.key==='Enter'&&e.target.id==='fill'&&!e.isComposing&&!e.repeat){e.preventDefault();quizAction('submit',{})}
});
let assetTicket=0;
window.addEventListener('hashchange',async()=>{
 const ticket=++assetTicket,target=hashPageName();
 const changePage=target!==(route[0]||'home');
 const veil=changePage?routeVeilStart():null;
 try{await ensureHashAssets()}
 catch(err){
  if(ticket===assetTicket){
   routeVeilDone();
   notify((err&&err.message)||t('页面资源加载失败。'),5000);
   history.replaceState(null,'','#'+((route||[]).join('/')||'home'));
  }
  return;
 }
 if(veil)await veil;
 if(ticket!==assetTicket||target!==hashPageName())return;
 ui.src='';ui.panel='points';ui.scope='all';ui.wrongCourse='all';
 try{render()}finally{routeVeilDone()}
});
(async()=>{
 try{document.documentElement.lang=lang()==='en'?'en':'zh-CN';const sk=document.querySelector('.skip-link');if(sk)sk.textContent=t(sk.textContent)}catch{} // 语言标记：供 CSS 英文窄屏适配（html[lang="en"]）与读屏；skip-link 在静态 HTML 里，boot 时套 t()
 let assetFailure=null,bootFailure=null;
 ensureOutboxLazy(); // 首屏第五轮：outbox.js 与 boot 并行预取，不挡首屏；到齐后再补传
 ensureOfflineLazy(); // 首屏第八轮：offline.js 与 boot 并行预取，不挡首屏；到齐后再做 SWR 刷新/离线下载
 try{
  await Promise.all([initDB({swr:true}),api('/api/status').then(res=>ai=res).catch(()=>{}),ensureHashAssets().catch(err=>{assetFailure=err}),ensureFocusForPref()]);
 }catch(err){bootFailure=err}
 if(assetFailure){assetBootError=(assetFailure&&assetFailure.message)||t('页面资源加载失败。');main.innerHTML=bootBanner();return}
 if(bootFailure){
  if(bootFailure.login)return; // 未登录（401）是正常状态：登录门已接管画面，绝不渲染「服务器异常」横幅
  bootError=(bootFailure&&bootFailure.message)||t('服务未能返回工作区数据。');main.innerHTML=bootBanner();return
 }
 // 回访瞬时打开：initDB({swr:true}) 命中本账号快照时先出首屏，渲染完再后台静默刷新最新数据。
 render();
 // D7 三路触发之一：boot 完成即尝试补传（内部先探测 /healthz，不在网/旧后端都安全跳过）。
 bootOutbox();
 swrAfterRender();
 scheduleWeeklyLazy();
 scheduleFocusLazy();
})();
