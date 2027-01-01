'use strict';
// 离线快照层（offline-mode D1/D3/D9 + 回访瞬时打开 SWR）：首屏第八轮从 core.js 拆出，按需懒加载（route-assets offline 组）。
// 首屏只保留公共底座：IndexedDB 壳（openOffline/idbRun/idbPut/idbGet/idbDelPrefix）、账号键与 encodeAk、
// 快照可读性判断（swrSnapshotUsable/swrLoadStale）、镜像写口 mirrorGet 与离线状态旗标。
// 本文件承接镜像成对读取、快照回灌（题库/正文）、课程离线下载，以及渲染后的 SWR 后台刷新编排。
// 原有协议与注释随实现整体迁入，逻辑不变；跨文件引用都是运行期才解析的 core 全局。

// 取"键+值"成对：getAll 与 getAllKeys 在同一只读事务内按同一范围取，返回 [key,value] 数组对。
// 不走 idbRun 的壳——那个壳只回单请求结果，这里需要两个请求一起收。
function idbPairEntries(store,prefix){
 if(typeof IDBKeyRange==='undefined'||!offlineAllowed())return Promise.resolve([]);
 return openOffline().then(db=>{
  if(!db)return [];
  return new Promise(resolve=>{
   try{
    const tx=db.transaction(store,'readonly'),os=tx.objectStore(store),range=IDBKeyRange.bound(prefix,prefix+KEY_MAX);
    const k=os.getAllKeys(range),v=os.getAll(range);
    tx.oncomplete=()=>{const keys=k.result||[],vals=v.result||[];resolve(keys.map((key,i)=>[key,vals[i]]))};
    tx.onerror=tx.onabort=()=>resolve([]);
   }catch{resolve([])}
  });
 });
}
// 内存已有但可能还没落过镜像（例如全量形态直接启动）：补一行镜像用的小门。
function offlineMirrorStudy(cid,pid,study){if(offlineAllowed())return idbPut('study',encodeAk()+'|'+cid+':'+pid,study);return Promise.resolve(false)}
function offlineMirrorText(cid,sid,text){if(offlineAllowed())return idbPut('texts',encodeAk()+'|'+cid+':'+sid,text);return Promise.resolve(false)}
// offlineSnapshot 启动：把已镜像的题库/正文直接灌回快照课程——pointHasStudy/sourceHasText 瞬真，零请求（D9）。
async function restoreOfflineStudy(){
 try{
  const ak=encodeAk(),head=ak.length+1;
  const [study,texts]=await Promise.all([idbPairEntries('study',ak+'|'),idbPairEntries('texts',ak+'|')]);
  for(const [key,val] of study){
   const rest=String(key).slice(head),i=rest.indexOf(':');
   if(i<0||!val)continue;
   const c=getCourse(rest.slice(0,i)),p=(c?.points||[]).find(x=>x.id===rest.slice(i+1));
   if(!p)continue;
   if(Array.isArray(val.questions))p.questions=val.questions;
   if(Array.isArray(val.flashcards))p.flashcards=val.flashcards;
  }
  for(const [key,val] of texts){
   const rest=String(key).slice(head),i=rest.indexOf(':');
   if(i<0||!val||!Array.isArray(val.pages))continue;
   const c=getCourse(rest.slice(0,i)),s=(c?.sources||[]).find(x=>x.id===rest.slice(i+1));
   if(s)s.pages=val.pages;
  }
 }catch{}
}
// 课程页"下载本课离线内容"（tasks 2.3）：逐资料 ensureSourceText+逐考点 ensurePointStudy 预热，
// request() 顺手落镜像；体积估算取本课镜像条目序列化长度（展示用途，配额账在组 3 的 D11）。
async function downloadCourseOffline(c){
 if(!c)return;
 if(!canCacheOffline()){
  notify(volatile||offlineSnapshot?'当前未连接服务，无法下载离线内容。':'游客模式不写离线缓存，请登录后使用。',6000);
  return;
 }
 let srcReady=0,ptReady=0,failed=0;
 for(const s of c.sources||[]){
  if(sourceHasText(s)){if(s.pages&&s.pages.length){srcReady++;offlineMirrorText(c.id,s.id,{pages:s.pages,etag:''})}}
  else try{await ensureSourceText(c.id,s.id);srcReady++}catch{failed++}
 }
 for(const p of c.points||[]){
  if(pointHasStudy(p)){ptReady++;offlineMirrorStudy(c.id,p.id,{questions:p.questions||[],flashcards:p.flashcards||[],etag:''})}
  else try{await ensurePointStudy(c.id,p.id);ptReady++}catch{failed++}
 }
 let kb=0;
 try{
  const [study,texts]=await Promise.all([idbPairEntries('study',encodeAk()+'|'+c.id+':'),idbPairEntries('texts',encodeAk()+'|'+c.id+':')]);
  let bytes=0;
  for(const [,v] of study)try{bytes+=JSON.stringify(v).length}catch{}
  for(const [,v] of texts)try{bytes+=JSON.stringify(v).length}catch{}
  kb=Math.max(1,Math.round(bytes/1024));
 }catch{}
 notify(failed
  ?t('已缓存本课 {points} 个考点题库、{sources} 份资料正文（约 {kb} KB）；{failed} 项失败，联网后可重试。',{points:ptReady,sources:srcReady,kb,failed})
  :t('离线内容已就绪：{points} 个考点题库、{sources} 份资料正文，约 {kb} KB。断网也能练习。',{points:ptReady,sources:srcReady,kb}),6500);
}
function swrCanSilentApply(){
 try{
  if(typeof document==='undefined')return true;
  if(typeof modal!=='undefined'&&modal&&modal.open)return false;
  const cl=document.body&&document.body.classList;
  if(cl&&typeof cl.contains==='function'&&(cl.contains('as-open')||cl.contains('locked')))return false;
  const ae=document.activeElement;
  if(ae){const tag=String(ae.tagName||'').toUpperCase();if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||ae.isContentEditable)return false}
  // 只在家页静默重绘：练习/法庭/航线等页持有进行中的内存态，不在用户操作中途整页换数据
  return Array.isArray(route)&&route[0]==='home';
 }catch{return false}
}
function swrScheduleRetry(){
 if(typeof setTimeout!=='function')return;
 if(swrRetryTimer)clearTimeout(swrRetryTimer);
 swrRetryTimer=setTimeout(()=>{swrRetryTimer=null;if(swrPending)swrRevalidate()},swrRetryMs);
}
async function swrRevalidateWork(){
 if(guestMode||offlineSnapshot||volatile||!offlineAllowed()){swrPending=false;return false}
 let pending=0;
 try{pending=await offlineOutboxCount()}catch{}
 if(pending){swrPending=false;return false} // 本地有未补传写入：本地状态优先，不拿服务端旧值覆盖
 const epochAt=swrEpoch;
 let ws=null,err=null;
 try{ws=await apiGet('/api/workspace?summary=1')}catch(e){err=e}
 if(err){
  swrPending=false;
  if(err.login||err.status===401){
   accountMode=true;
   try{await showAuthGate()}catch{}
   return false;
  }
  if(err.offline){
   // 后台刷新发现断网：转入离线快照态（离线横幅、禁用面与写队列照常工作），已渲染的快照继续可用
   offlineSnapshot=true;volatile=false;
   try{await restoreOfflineStudy()}catch{}
   try{if(typeof render==='function')render(false)}catch{}
   try{if(typeof header==='function')header()}catch{}
   return false;
  }
  // 服务端错误：保留上次缓存并如实提示，绝不假装刷新成功
  try{notify(err&&err.message?t('刷新最新数据失败：{msg} 当前显示的是上次缓存的内容。',{msg:err.message}):t('刷新最新数据失败，当前显示的是上次缓存的内容。'),6000)}catch{}
  return false;
 }
 if(swrEpoch!==epochAt){
  // 在途期间本地完成了写入：这份响应可能不含刚写入的变更，作废并稍后重试
  swrPending=true;swrScheduleRetry();return false;
 }
 const migrated=!ws.courses.length&&!ws.initialized;
 ws=await hydrateWorkspace(ws);
 if(!migrated&&swrEpoch!==epochAt){swrPending=true;swrScheduleRetry();return false}
 swrPending=false;
 if(!swrCanSilentApply())return false; // 非首页/弹窗/输入中：不打断当前操作（镜像已由 apiGet 落盘，下次进入即新）
 let changed=true;
 try{changed=JSON.stringify(state)!==JSON.stringify(ws)}catch{}
 state=ws;msProbe(ws);
 try{if(changed&&typeof render==='function')render(false);else if(typeof header==='function')header()}catch{}
 return true;
}
function swrRevalidate(){
 if(swrRunning||!swrPending)return Promise.resolve(false);
 swrRunning=true;
 return swrRevalidateWork().catch(()=>false).finally(()=>{swrRunning=false});
}
