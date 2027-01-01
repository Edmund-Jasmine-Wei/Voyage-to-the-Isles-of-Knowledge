'use strict';
// 离线写队列 outbox（offline-mode 组 3）：首屏第五轮从 core.js 拆出，按需懒加载（route-assets outbox 组）。
// 首屏只保留 outboxRoute 白名单与 outboxRows/offlineOutboxCount/badge 变量；本文件承接入队、重放、冲突裁决与设置页清单。
// 原有协议与注释随实现整体迁入，逻辑不变：状态机 pending→sending→删行/quarantine；Web Locks + IDB CAS 双保险。


// 入队即落盘（write-through）。超限/超体/白名单外一律抛中文错误——写点据此中止本地演算，绝不假装已存。
// opId 由调用方在【操作发起时】生成传入（FE-2）；缺省时现场生成仅兼容手动入队（如设置页重试路径）。
async function outboxPush(method,url,body,opId){
 if(!offlineAllowed())throw Error(t('离线队列需要已登录的账号，游客与本机模式不排队。'));
 const kind=outboxRoute(method,url);
 if(!kind)throw Error(t('该操作不在离线同步白名单内，请联网后重试。'));
 const payload=body===undefined?{}:body;
 let size;
 try{size=JSON.stringify(payload).length}catch{throw Error(t('这条记录无法离线保存，请联网后重试。'))}
 if(size>OUTBOX_BODY_MAX)throw Error(t('这条记录超过 {n} KB，离线不排队，请联网后重试。',{n:OUTBOX_BODY_MAX/1024}));
 const count=await offlineOutboxCount();
 if(count>=OUTBOX_MAX)throw Error(t('离线队列已满（上限 {n} 条），请先联网同步，再继续写入。',{n:OUTBOX_MAX}));
 const row={opId:opId||uid(),ak:currentAccountKey(),method:String(method).toUpperCase(),url:String(url),body:payload,status:'pending',kind,queued:Date.now()};
 const seq=await idbRun('outbox','readwrite',o=>o.add(row));
 if(seq===null||seq===undefined)throw Error(t('离线队列写入本地存储失败，这条记录未保存，请重试。'));
 swrEpoch++; // 本地队列新增写入：在途的后台刷新不得用旧摘要覆盖本地回显
 outboxBadgeChanged();
 return{...row,seq};
}
// D5（FE-1/FE-5 修正口径）：boot 与每轮重放前把本账号残留的 sending 回拨 pending——但仅当租约缺失
// 或已超过 2×发送超时。租约未超时=有窗口正发在途（后端同 opId 并发并不原子，前端必须替他让路）；
// 真死了的租约最多 30 秒后自然回队，宁可慢半拍，绝不漏发、绝不双发。
async function outboxRewind(){
 const now=Date.now();
 for(const r of await outboxRows())if(r.status==='sending'&&(!r.lease||now-r.lease>OUTBOX_LEASE_MS))await idbRun('outbox','readwrite',o=>o.put({...r,status:'pending'}));
}
// 认领（CAS）：在同一个 IDB readwrite 事务里"确认仍是 pending 才翻 sending 并盖租约"——
// 无 Web Locks 的旧内核开两个窗口，同一行也只有一个窗口认领成功，另一窗口直接跳过。
function outboxClaim(seq){
 return openOffline().then(db=>{
  if(!db)return null;
  return new Promise(resolve=>{
   try{
    const tx=db.transaction('outbox','readwrite'),os=tx.objectStore('outbox');
    let won=null;
    const g=os.get(seq);
    g.onsuccess=()=>{
     const row=g.result;
     if(row&&row.ak===currentAccountKey()&&row.status==='pending'){
      row.status='sending';row.lease=Date.now();row.owner=OUTBOX_OWNER;os.put(row);won=row;
     }
    };
    tx.oncomplete=()=>resolve(won);
    tx.onerror=tx.onabort=()=>resolve(null);
   }catch{resolve(null)}
  });
 });
}
// D7 前置在线探测：/healthz 3 秒超时。返回 null=不在线/门户假 Wi-Fi；无 offlineApi 能力=旧后端保险丝。
// cache:'no-store'（FE-6）：绝不吃 sw.js 影子缓存里的旧探活——断网命中缓存 200 会让"空烧防线"失效；
// sw.js 同步把 /healthz 直通不缓存，双层堵死。能力位读 X-Offline-Api 响应头（BE-1：/healthz 的 JSON
// body 必须逐字节保持 {"ok": true}——生产哨兵 canary.yml 做精确串比对，加字段会误报并掩盖真告警）。
async function outboxProbe(){
 let timer=null,ctl=null;
 try{
  if(typeof AbortController!=='undefined'){ctl=new AbortController();timer=setTimeout(()=>{try{ctl.abort()}catch{}},3000)}
  const opts={cache:'no-store'};
  if(ctl)opts.signal=ctl.signal;
  const r=await fetch('/healthz',opts);
  if(timer)clearTimeout(timer);
  if(!r||!r.ok)return null;
  const j=await r.json().catch(()=>({}));
  let cap=false;
  try{cap=!!(r.headers&&r.headers.get)&&r.headers.get('x-offline-api')==='1'}catch{}
  return{offlineApi:(cap||j.offlineApi===1)?1:0};
 }catch{if(timer)clearTimeout(timer);return null}
}
function outboxSend(row){
 let ctl=null,timer=null;
 const opts={method:row.method,headers:{'Content-Type':'application/json','X-Op-Id':row.opId,'Accept-Language':lang()==='en'?'en':'zh-CN'}};
 if(row.body!==undefined)opts.body=JSON.stringify(row.body);
 if(typeof AbortController!=='undefined'){ctl=new AbortController();opts.signal=ctl.signal;timer=setTimeout(()=>{try{ctl.abort()}catch{}},OUTBOX_SEND_TIMEOUT)}
 let job;
 try{job=fetch(row.url,opts)}catch(e){job=Promise.reject(e)}
 if(timer)job=job.finally(()=>clearTimeout(timer));
 return job;
}
async function outboxReason(res){
 try{const j=await res.json();return j&&j.error?String(j.error):''}catch{return ''}
}
function outboxBadgeChanged(){
 Promise.resolve(offlineOutboxCount()).then(n=>{
  if(n!==outboxCountNow){outboxCountNow=n;try{if(!guestMode&&typeof header==='function')header()}catch{}}
 },()=>{});
}
// 真值刷新（D7"每轮清空或每 25 条 refresh()"）。FE-3 修复：翻回在线渲染是【队列清空】才有的待遇——
// 本账号还有 pending/sending 行时只沉淀镜像（apiGet 成功路径已在 request 里落 workspace 快照），
// 不覆盖 state、不离开离线渲染：否则未补传的本地回显被真值抹掉（UI 谎报已同步），后发的写还会插到
// 队首之前烧坏全局 FIFO。只有清零那一刻才以服务端真值整体覆盖并重建界面。
async function outboxSyncUi(){
 try{
  const s=await apiGet('/api/workspace?summary=1');
  const rows=await outboxRows();
  if(rows.some(r=>r.status!=='quarantine'))return true; // 中途刷新=只镜像（quarantine 行是"明示待处置"，不挡翻转）
  state=s;offlineSnapshot=false;volatile=false;outboxDropNotice=false;outbox5xxNotice=false;outboxBackoff=0;
  swrPending=false;if(swrRetryTimer){clearTimeout(swrRetryTimer);swrRetryTimer=null}
  msProbe(s);// 补传清空后的真值整体覆盖：探针与投影同步换轨（FE-2）
  try{if(typeof render==='function')render(false)}catch{}
  try{if(typeof header==='function')header()}catch{}
  return true;
 }catch(e){return false}
}
function outboxGuideLogin(){
 notify('登录已过期。未同步的记录仍完好保存在本机，重新登录后会自动继续补传。',8000);
 if(accountMode){try{showAuthGate()}catch{}}
}
function outboxBackoffRetry(){
 outboxBackoff=Math.min(5,outboxBackoff+1);
 if(outboxRetryTimer)clearTimeout(outboxRetryTimer);
 outboxRetryTimer=setTimeout(()=>{outboxRetryTimer=null;outboxReplay()},outboxBackoff*4000);
}
// FIFO 单条串行（只动本账号的行，FE-1）。返回 {sent,stopped}：stopped=offline（传输失败，回队首留待下轮）
// /401/429/server（5xx 网关抖动，回队退避再试——FE-4：瞬时故障绝不永久出队）。
async function outboxDrain(){
 await outboxRewind();
 const rows=await outboxRows();
 let sent=0;
 for(const row of rows){
  if(row.status!=='pending')continue;
  const claimed=await outboxClaim(row.seq); // FE-5：认领成功才发——他窗口持有（或行已消失）就跳过，不抢不发
  if(!claimed)continue;
  let res=null;
  try{res=await outboxSend(claimed)}
  catch(e){ // 重放中途再断网：未确认的一条回队首，本轮停——已删的不重发，剩下的下轮继续，不重不漏
   await idbRun('outbox','readwrite',o=>o.put({...claimed,status:'pending'}));
   return{sent,stopped:'offline'};
  }
  const status=(res&&res.status)||0;
  if(status>=200&&status<300){await idbRun('outbox','readwrite',o=>o.delete(row.seq));sent++;if(sent%25===0)await outboxSyncUi();continue}
  if(status===404&&claimed.method==='DELETE'){await idbRun('outbox','readwrite',o=>o.delete(row.seq));sent++;continue} // 幂等删除
  if(status===401){await idbRun('outbox','readwrite',o=>o.put({...claimed,status:'pending'}));outboxPaused=401;outboxGuideLogin();return{sent,stopped:'401'}}
  if(status===429){await idbRun('outbox','readwrite',o=>o.put({...claimed,status:'pending'}));outboxBackoffRetry();return{sent,stopped:'429'}}
  if(status===0||status>=500){ // 网关/重启/磁盘忙——服务器重启与移动隧道抖动是常态：回队、停手、退避再来。
   // 连续失败计数只在撞满 5 次后提示一次，绝不因循环而搁置（隔离区只收 4xx，D7）。
   const next={...claimed,status:'pending',fails:(claimed.fails||0)+1};
   await idbRun('outbox','readwrite',o=>o.put(next));
   if(next.fails>=5&&!outbox5xxNotice){outbox5xxNotice=true;notify('服务器暂时无法接收补传，记录都安全保存在本机，会自动重试。',8000)}
   outboxBackoffRetry();
   return{sent,stopped:'server'};
  }
  const reason=await outboxReason(res);
  if(claimed.method==='POST'&&(status===400||status===409)&&/已存在|already exists/i.test(reason)){await idbRun('outbox','readwrite',o=>o.delete(row.seq));sent++;continue} // create 撞已存在视同成功，对账以服务端为准
  await idbRun('outbox','readwrite',o=>o.put({...claimed,status:'quarantine',reason:reason||t('服务器返回了状态 {n}。',{n:status})})); // 403/409/其余 4xx 显式出队到"待处理"，绝不静默丢
 }
 return{sent,stopped:null};
}
// 三路触发（boot / 回前台 / online）都汇到这唯一的闸口；Web Locks 单飞防多窗口重复重放。
function outboxReplay(force){
 if(!offlineAllowed())return Promise.resolve();
 if(outboxPaused&&!force)return Promise.resolve();
 if(outboxJob)return outboxJob;
 outboxJob=(async()=>{
  try{
   const n=await offlineOutboxCount();outboxCountNow=n;
   if(!n)return;
   const cap=await outboxProbe();
   if(!cap)return; // 探测不通=不在网/假 Wi-Fi：队列原样留着，绝不空烧
   if(!cap.offlineApi){
    if(!outboxOldBackend){outboxOldBackend=true;notify('已联网，但当前服务器尚不支持自动补传。记录已排队保存在本机，服务器升级后会自动补传。',9000)}
    return;
   }
   outboxOldBackend=false;
   const work=async()=>{
    const result=await outboxDrain();
    if(result&&result.sent)await outboxSyncUi(); // 每轮补传完成后以服务端真值覆盖界面
    return result;
   };
   try{
    if(typeof navigator!=='undefined'&&navigator.locks&&navigator.locks.request)return await navigator.locks.request(OUTBOX_LOCK,work);
    return await work();
   }finally{outboxBadgeChanged()}
  }finally{outboxJob=null}
 })();
 return outboxJob;
}
// boot 挂点（组 3.2 三路触发之一）：回拨 sending → 更新徽标 → 尝试补传。app.js 启动与重试连接后调用。
async function outboxBoot(){
 try{
  if(!offlineAllowed())return;
  outboxPaused=0;outboxBackoff=0;outbox5xxNotice=false;
  await outboxRewind();
  outboxBadgeChanged();
  outboxReplay();
 }catch{}
}
// 统一写口（tasks 3.3）：在线直走 request；离线快照态（或在线时遭遇传输层断线）的白名单写
// → 本地入队并返回调用方给的本机回显对象渲染成"已保存"；恢复联网重放后以服务端真值覆盖。
// echo 传函数则每次调用现算（多为闭包内局部变量的快照）。白名单外一律给中文原因，不发不排。
// FE-2：opId 在操作发起时生成——首次在线请求就带 X-Op-Id，中途断线入队携带同一个 opId 重放；
// 若首次其实已在服务端提交（只是响应断在线上），台账命中回放首次响应，绝不再执行一遍（不双计）。
// FE-9：volatile（临时模式）= "刷新后数据不会保留"的既有承诺，断线一律照旧抛错，绝不悄悄入队——
// 同一界面不许存在两种持久化语义（横幅说不保留、队列却保留）。排队口只在快照态与正常态中途断线。
function outboxEnterOffline(){
 if(outboxDropNotice)return;
 outboxDropNotice=true;
 notify('网络连接已断开。本次及之后的操作先记入离线队列，恢复联网后自动补传。',6000);
}
async function outboxSummary(){
 const rows=await outboxRows(); // FE-1：设置页清单同样只列本账号的行
 const out={queued:0,quarantine:[]};
 for(const r of rows){if(r.status==='quarantine')out.quarantine.push(r);else out.queued++}
 out.total=rows.length;
 return out;
}
const outboxIsConflict=r=>/别处被修改|冲突|已被修改|modified elsewhere|conflict/i.test(String((r&&r.reason)||''));
function outboxQuarantineHtml(rows){
 if(!rows||!rows.length)return `<p class="dim">${h(t('没有待处理的记录。'))}</p>`;
 return `<ul class="outbox-list">${rows.map(r=>`<li class="outbox-row"><div class="flex"><b>${h(t(OUTBOX_KINDS[r.kind]||'记录')+' · '+String(r.reason||t('补传失败。')))}</b><small class="dim">${h(String(r.url||''))}${r.queued?' · '+h(String(new Date(r.queued).toLocaleString())):''}</small></div>${
  outboxIsConflict(r)
   ?btn('outbox-mine','用我的','check','small',`data-seq="${r.seq}"`)+btn('outbox-server','用服务器版本','book','white small',`data-seq="${r.seq}"`)
   :btn('outbox-retry','重试','flash','small',`data-seq="${r.seq}"`)+btn('outbox-drop','丢弃','close','white small',`data-seq="${r.seq}"`)}
 </li>`).join('')}</ul>`;
}
async function outboxRowBySeq(seq){
 const rows=await outboxRows(); // 按 seq 定位也先过账号闸：换号后旧页面残留的按钮点不动别人的行
 return rows.find(r=>r.seq===seq)||null;
}
async function outboxSetStatus(seq,status){
 const row=await outboxRowBySeq(seq);
 if(!row)return null;
 if(status==='drop'){await idbRun('outbox','readwrite',o=>o.delete(seq));outboxBadgeChanged();return null}
 await idbRun('outbox','readwrite',o=>o.put({...row,status,reason:status==='pending'?'':row.reason}));
 outboxBadgeChanged();
 return row;
}
async function outboxRetry(seq){
 const row=await outboxSetStatus(seq,'pending');
 if(row){outboxPaused=0;outboxReplay(true)}
}
// 409 线索冲突"用我的"：拆掉 base 护栏重入队（以本地版强推，last-write-wins），随后立刻重放。
async function outboxResolveMine(seq){
 const row=await outboxRowBySeq(seq);
 if(!row)return;
 const body={...row.body};delete body.base;
 await idbRun('outbox','readwrite',o=>o.put({...row,body,status:'pending',reason:''}));
 outboxPaused=0;outboxReplay(true);
}
// "用服务器版本"：丢弃本机这条并立刻拉真值刷新。
async function outboxResolveServer(seq){
 await outboxSetStatus(seq,'drop');
 await outboxSyncUi();
}
// authLogout 的确认门（组 2.2 挂点转正）：队列非空时明示数量，用户确认才继续登出。
function askPendingOutbox(n){
 return new Promise(resolve=>{
  let settled=false;
  const finish=v=>{if(settled)return;settled=true;resolve(v)};
  pop('有未同步的记录',`<div class="prose">${h(t('本机还有'))} <b>${n}</b> ${h(t('条记录未同步到服务器。退出登录不会删除它们（保存在本机浏览器里），联网后会自动补传；'))}<br>${h(t('如果想先同步干净，请等待联网同步后再退出。'))}</div><div class="actions"><button type="button" class="btn soft" id="ob-wait">${h(t('等待同步'))}</button><button type="button" class="btn primary" id="ob-go">${h(t('仍要退出'))}</button></div>`,'compact');
  $('#ob-wait').onclick=()=>{closeModal();finish(false)};
  $('#ob-go').onclick=()=>{closeModal();finish(true)};
  try{modal.addEventListener('close',()=>finish(false),{once:true})}catch{}
 });
}


// D7 三路触发之二三：回前台与网络恢复事件。无第四路——绝不依赖 Background Sync（iOS 不保证）。
if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('visibilitychange',()=>{try{if(!document.hidden)outboxReplay()}catch{}});
if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('online',()=>{try{outboxReplay()}catch{}});
