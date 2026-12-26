'use strict';
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)];
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const h=escapeHTML, uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const clone=o=>JSON.parse(JSON.stringify(o));
const main=$('#app'), modal=$('#modal');
// 本机版与服务器版共用一套前端：只在本机地址或 file:// 下提示 .cmd 启动方式。
// 非浏览器环境（测试/嵌入）没有完整 location 时按本机处理，避免误报成云端。
function localRuntime(){
 if(typeof location==='undefined'||typeof location.hostname!=='string')return true;
 return location.protocol==='file:'||/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
}
function syncThemeColor(){const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=document.documentElement.dataset.theme==='dark'?'#0e1c26':'#fbfaf5'}
const dateKey=(n=0)=>{let d=new Date(); d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const remaining=c=>c.exam?Math.round((Date.parse(c.exam)-Date.parse(dateKey()))/86400000):99999;
const shortDate=s=>s?Number(s.slice(5,7))+' 月 '+Number(s.slice(-2))+' 日':'未设置';
const deadline=c=>!c.exam?'未设考期':remaining(c)<0?'考试已结束':remaining(c)===0?'<b class="urgent">今天考试</b>':remaining(c)<=3?`<b class="urgent">临考 · 距考试 ${remaining(c)} 天</b>`:`距考试 ${remaining(c)} 天`;
const pick=(items,value)=>items.map(([k,v])=>`<option value="${h(k)}" ${String(k)===String(value)?'selected':''}>${h(v)}</option>`).join('');
const types={notes:'课堂笔记',slides:'教材课件',focus:'老师划重点',exam:'历年试卷'};
const goals={60:'先保及格',80:'争取 80 分',90:'冲刺 90 分'};
const modes={mix:'综合练习',blank:'挖空练习',flash:'闪卡背诵',wrong:'错题重练',single:'考点练习',mock:'限时测验',today:'今日复习',type:'按题型练习'};
// volatile: no service at all, browser holds the data in memory (temporary mode).
// bootError: the service answered but failed (500, migration, corrupted db). Writes must fail loudly, never silently.
let state, volatile=false, guestMode=false, bootError='', route=[], practice, toastTimer;
let fragmentDraft=null, fragmentContext=null;
let ai={ai:false}, ui={list:false,sort:'recent',panel:'points',scope:'all',wrongCourse:'all'};
function notify(msg,ms=3000){
 const t=$('#toast'); (modal.open?modal:document.body).append(t); t.textContent=msg; t.className='visible';
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.className='',ms);
}
function iconBtn(action,icon,label,attrs='',cls='icon'){
 return `<button type="button" class="${cls}" data-do="${action}" ${attrs} title="${h(label)}" aria-label="${h(label)}">${ico(icon)}</button>`
}
function btn(action,label,icon='',cls='primary',attrs=''){
 return `<button type="button" class="btn ${cls}" data-do="${action}" ${attrs}>${icon?ico(icon,18):''}${h(label)}</button>`
}
function closeModal(){
 document.body.append($('#toast'));modal.close();modal.innerHTML='';document.body.classList.remove('locked');
 fragmentDraft=null;fragmentContext=null;
}
function pop(title,html,cls=''){
 document.body.append($('#toast'));modal.className=cls;modal.innerHTML=`<div class="modal-head"><h2 id="modal-title">${h(title)}</h2>${iconBtn('close','close','关闭')}</div><div class="modal-body">${html}</div>`;
 if(!modal.open)modal.showModal();
 document.body.classList.add('locked');modal.scrollTop=0;
 modal.querySelector('[autofocus]')?.focus();
}
modal.addEventListener('cancel',e=>{e.preventDefault();closeModal()});
function confirmBox(title,content,action,label='确认',danger=false){
 pop(title,`<div class="prose">${content}</div><div class="actions">${btn('close','取消','','soft')}<button class="btn ${danger?'danger':'primary'}" id="yes">${label}</button></div>`,'compact');
 $('#yes').onclick=()=>{closeModal();action()};
}
function empty(icon,title,desc,cta=''){
 return `<div class="empty"><span class="round">${ico(icon,28)}</span><h3>${h(title)}</h3><p>${h(desc)}</p>${cta}</div>`
}
function progress(n){return `<div class="meter"><i style="width:${n}%"></i></div>`}
function sampleCourse(i,seed=false){
 const s=clone(SAMPLES[i]), len=s.points.length, learned=seed?Math.round([.68,.42,.25][i]*len):0;
 const c={...s,id:uid(),sample:i,cover:i,exam:dateKey([3,5,8][i]),goal:80,minutes:30,updated:Date.now()-i*60000,history:[]};
 c.points.forEach((p,j)=>{
  p.id=uid();
  if(!seed||j>=learned+[2,3,1][i])return;
  let ok=j<learned, day=dateKey(-1-(j%6));
  p.track={tries:1,correct:+ok,miss:+!ok,ok,streak:+ok,next:dateKey(ok?1:0),day};
  c.history.push({day,point:p.id,ok});
 });
 return c;
}
function initial(){return {version:1,name:'同学',courses:SAMPLES.map((s,i)=>sampleCourse(i,true))}}

// Thin API layer. All persistent data lives in the local service (SQLite).
// Errors carry err.offline so callers can tell "no service" from "service failed".
// Only offline may switch the app into volatile mode; a server error must surface its reason instead of hiding data loss.
async function request(method,url,body,raw=false){
 if(guestMode&&String(url).startsWith('/api/')){
  const e=Error('游客模式仅可浏览示例课程；请登录后上传、保存或使用 AI。');e.guest=true;throw e;
 }
 if(location.protocol==='file:'){
  const e=Error('请使用「启动知屿行舟.cmd」打开完整版。');e.offline=true;throw e;
 }
 const opts={method,headers:{}};
 if(body!==undefined){opts.headers['Content-Type']=raw?'application/octet-stream':'application/json';opts.body=raw?body:JSON.stringify(body)}
 let r;
 try{r=await fetch(url,opts)}
 catch(e){
  const err=Error(localRuntime()?'连不上本机服务。请双击「启动知屿行舟.cmd」启动，并保持那个黑色窗口开着（关闭窗口服务就停了），然后刷新页面重试。':'连不上服务器。请检查网络连接后重试。');
  err.offline=true;err.cause=e;throw err;
 }
 if(!r.ok){
  // mail 只有登录门那条 401 会带（= 邮件找回通道是否开通），登录页据此显隐“发送重置邮件”。
  let reason='',login=false,mail=false;
  try{const j=await r.json();reason=j&&j.error?String(j.error):'';login=!!(j&&j.login===true);mail=!!(j&&j.mail===true)}catch{}
  const err=Error(reason||'服务返回了错误（'+r.status+'）。');
  err.offline=false;err.status=r.status;if(login){err.login=true;err.mail=mail}throw err;
 }
 let json;
 try{json=await r.json()}
 catch(e){
  const err=Error('服务返回的内容无法解析（'+r.status+'）。');
  err.offline=false;err.status=r.status;err.cause=e;throw err;
 }
 return json;
}
const apiGet=url=>request('GET',url);
const apiSend=(method,url,body)=>request(method,url,body===undefined?{}:body);
async function api(url,body,raw=false){
 if(raw)return request('POST',url,body,true);
 return request(body===undefined?'GET':'POST',url,body);
}
async function refresh(){state=await apiGet('/api/workspace?summary=1');return state}
// 资料原文按需取：摘要启动不含页面正文，按 (courseId:sourceId) 取一次、内存缓存 Promise。
// 并发调用共享同一 Promise（全扫不会重复请求）；失败绝不留在缓存里，下次调用自然重试。
// 失效依据是"内容变必换 id"：重导入产生新 sourceId（键不同），删课程按前缀清（dropSourceText），
// 同名 id 被重写时先 drop 再缓存。volatile（无服务/临时模式）直接读内存 state，不发请求也不缓存失败。
const sourceTextCache=new Map();
const sourceHasText=s=>(s?.pages||[]).every(p=>p&&typeof p.text==='string');
function dropSourceText(courseId,sourceId){
 const prefix=sourceId==null?courseId+':':courseId+':'+sourceId;
 for(const key of [...sourceTextCache.keys()])if(key.startsWith(prefix))sourceTextCache.delete(key);
}
function ensureSourceText(courseId,sourceId){
 const c=getCourse(courseId),s=c?.sources.find(x=>x.id===sourceId);
 if(!s)return Promise.resolve([]);
 if(volatile)return Promise.resolve(s.pages||[]);
 if(sourceHasText(s))return Promise.resolve(s.pages);
 const key=courseId+':'+sourceId;
 let job=sourceTextCache.get(key);
 if(!job){
  job=apiGet(`/api/courses/${courseId}/sources/${sourceId}/text`).then(r=>(r&&r.pages)||[]);
  job.catch(()=>sourceTextCache.delete(key));
  sourceTextCache.set(key,job);
 }
 return job.then(pages=>{if(s.pages!==pages)s.pages=pages;return s.pages});
}
// 学习内容按需取：摘要形态的考点不带 questions/flashcards（派生字段 question/answer/blank/key/choices 仍在），
// 按 (courseId:pointId) 取一次、内存缓存 Promise——与 sourceTextCache 同构：并发共享、失败不留缓存、
// resolve 时把 questions/flashcards 回灌到 state 里那个考点对象（!== 才赋值，避免重复挂引用）。
// volatile（无服务/临时模式）直读内存，不发请求也不缓存。
// 失效依据：校对 PATCH 重写题库后由写入方 dropPointStudy（review 端点只写进度、不动题库，无需清）；
// 删课按课程前缀清，导入恢复整表清；AI 生成完成/回退题目内容会换、考点 id 可能沿用，也要清。
const pointStudyCache=new Map();
const pointHasStudy=p=>!!p&&(Array.isArray(p.questions)||Array.isArray(p.flashcards));
function dropPointStudy(courseId,pointId){
 const prefix=courseId==null?'':pointId==null?courseId+':':courseId+':'+pointId;
 for(const key of [...pointStudyCache.keys()])if(key.startsWith(prefix))pointStudyCache.delete(key);
}
function ensurePointStudy(courseId,pointId){
 const c=getCourse(courseId),p=c?.points.find(x=>x.id===pointId);
 if(!p)return Promise.resolve(null);
 if(volatile)return Promise.resolve(p);
 if(pointHasStudy(p))return Promise.resolve(p);
 const key=courseId+':'+pointId;
 let job=pointStudyCache.get(key);
 if(!job){
  job=apiGet(`/api/courses/${courseId}/points/${pointId}/study`)
   .then(r=>({questions:(r&&r.questions)||[],flashcards:(r&&r.flashcards)||[]}));
  job.catch(()=>pointStudyCache.delete(key));
  pointStudyCache.set(key,job);
 }
 return job.then(study=>{
  if(p.questions!==study.questions)p.questions=study.questions;
  if(p.flashcards!==study.flashcards)p.flashcards=study.flashcards;
  return p;
 });
}
// 装载反馈壳（与 showSource 同纪律）：准备题目期间禁用按钮并挂中文进度文案，按钮已随页面
// 销毁就不动它；作业本身负责失败时的中文 notify 与原地停留（不弹半道题面）。
function withStudyLoad(el,job,text='正在准备题目…'){
 if(!el)return Promise.resolve().then(job);
 const label=el.innerHTML;
 el.disabled=true;el.textContent=text;
 return Promise.resolve().then(job).finally(()=>{if(el.isConnected){el.disabled=false;el.innerHTML=label}});
}
// 跨课全扫（棱镜/搜索/航线卡）入口：并行（限 4）补齐全部缺文本的资料，onProgress(已完成,总数)。
async function ensureAllText(onProgress){
 const queue=[];
 for(const c of state?.courses||[])for(const s of c.sources||[])if(!sourceHasText(s))queue.push([c.id,s.id]);
 const total=queue.length;let done=0,failed=0;
 if(onProgress&&total)onProgress(0,total);
 async function worker(){
  while(queue.length){
   const [cid,sid]=queue.pop();
   try{await ensureSourceText(cid,sid)}catch{failed++}
   done++;if(onProgress)onProgress(done,total);
  }
 }
 await Promise.all(Array.from({length:Math.min(4,total)},worker));
 return {total,failed};
}
// Read-only look at the v0.1 IndexedDB workspace so old browser data can be migrated once.
function readLegacy(){
 return new Promise(resolve=>{
  try{
   const r=indexedDB.open('zhiyu-review');
   r.onupgradeneeded=()=>{};
   r.onsuccess=()=>{
    const db=r.result;
    if(!db.objectStoreNames.contains('workspace')){db.close();return resolve(null)}
    const req=db.transaction('workspace').objectStore('workspace').get('v1');
    req.onsuccess=()=>{db.close();resolve(req.result||null)};
    req.onerror=()=>{db.close();resolve(null)};
   };
   r.onerror=()=>resolve(null);
  }catch{resolve(null)}
 });
}
// —— 账户模式门（account-system）——
// ZHIYU_OPEN_REGISTRATION 未设时 /api/auth/me 恒 200 且不带 account 字段，accountMode 永远为 false，
// 下面所有函数都不会有可见效果；离线（file://、服务未启动）与旧服务（404）同样直通。行为与引入账户体系前一致。
// authMail：邮件找回通道是否开通（/api/auth/me 的 mail 字段）。默认模式后端不发这个字段，
// 它永远是 false，找回中心的邮件按钮也就不存在——登录页在默认模式下根本不会被渲染。
let accountMode=false,accountAdmin=false,authMail=false,authScriptJob=null,authEmail='';
function ensureAuthCss(){
 try{
  if(typeof document==='undefined'||!document.head||!document.createElement)return;
  const kids=document.head.children||[];
  for(const k of kids)if(k.href==='auth.css')return;
  const l=document.createElement('link');l.rel='stylesheet';l.href='auth.css';
  document.head.appendChild(l);
 }catch{}
}
function ensureAuthScript(){
 if(typeof renderAuthGate==='function')return Promise.resolve(true);
 if(authScriptJob)return authScriptJob;
 if(typeof document==='undefined'||!document.createElement||!document.body)return Promise.resolve(false);
 authScriptJob=new Promise(resolve=>{
  const s=document.createElement('script');
  s.src='auth.js';s.async=false;
  s.onload=()=>resolve(typeof renderAuthGate==='function');
  s.onerror=()=>{authScriptJob=null;resolve(false)};
  document.body.appendChild(s);
 });
 return authScriptJob;
}
async function showAuthGate(){
 ensureAuthCss();
 try{const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content='#0e1c26';document.title='登录 · 知屿行舟'}catch{}
 try{await ensureAuthScript()}catch{}
 try{
  if(typeof renderAuthGate==='function'){renderAuthGate();return}
 }catch{}
 // auth.js 取不到（半截部署等）：给出可见原因，不留白屏黑洞。
 try{
  const d=document.createElement('div');
  d.id='auth-gate';d.className='ag-root';
  d.innerHTML='<div class="ag-card"><h1 class="ag-title">知屿行舟</h1><p class="ag-sub">登录界面加载失败，请刷新页面重试。</p></div>';
  document.body.appendChild(d);
 }catch{}
}
async function authLogout(){
 try{await apiSend('POST','/api/auth/logout',{})}catch{}// 服务端清 Cookie；即便报错也照样退回登录页
 try{localStorage.removeItem('zhiyu.account')}catch{}
 accountMode=false;accountAdmin=false;
 try{location.reload()}catch{}
}
function leaveGuestMode(){
 guestMode=false;volatile=false;
 try{location.hash='';location.reload()}catch{location.reload()}
}
async function initDB(){
 try{
  volatile=false;bootError='';
  // 登录门：账户模式未登录时 me 返回 401+login:true → 渲染登录页并中止本次 boot；
  // 默认模式 me 恒 200（无 account 字段），离线/旧服务同样直通，下面的原有流程原样执行。
  let me=null;
  try{me=await apiGet('/api/auth/me')}
  catch(e){
   if(e&&e.status===401&&e.login===true){
    accountMode=true;accountAdmin=false;
    authMail=e.mail===true;   // 登录页据此显隐“发送重置邮件”（默认模式走不到这里）
    await showAuthGate();
    const stop=Error('请先登录。');stop.login=true;throw stop;
   }
  }
  if(me){
   accountAdmin=me.admin===true;
   if(typeof me.mail==='boolean')authMail=me.mail;
   if(typeof me.email==='string')authEmail=me.email;
   if(me.account===true)accountMode=true;
   else if(me.account===false){accountMode=false;try{localStorage.removeItem('zhiyu.account')}catch{}}
   else{try{if(localStorage.getItem('zhiyu.account')==='1')accountMode=true}catch{}}// 仅旧服务（无 account 字段）走本地推断
   if(accountMode){
    try{localStorage.setItem('zhiyu.account','1')}catch{}
    ensureAuthCss();
    // 邮件里的重置链接可能落在「已经登录」的那台设备上：重设本来就会吊销全部会话，
    // 所以先退出登录，把画面交回登录门按 #reset?t= 渲染重设页。
    // 哈希不是 reset 时这段整体跳过，正常启动路径逐字不变；默认模式走不到 accountMode 分支。
    if(/^#reset\?/.test(String(location.hash||''))){
     await ensureAuthScript().catch(()=>{});
     if(typeof authResetToken==='function'&&authResetToken()){
      await authLogout();
      const stop=Error('请先登录。');stop.login=true;throw stop;
     }
    }
    ensureAuthScript().catch(()=>{});// 预载 auth.js 的样式依赖与后续扩展，失败静默（退出逻辑在 core 内，不依赖它）
   }
  }
  let ws=await apiGet('/api/workspace?summary=1');
  if(!ws.courses.length&&!ws.initialized){
   const legacy=await readLegacy();
   if(legacy){
    try{download('知屿行舟-迁移前备份-'+dateKey(),{kind:'zhiyu-backup',version:1,data:legacy})}catch{}
    ws=await api('/api/migrate',legacy);
   }else ws=await api('/api/migrate',initial());
  }
  state=ws;
 }catch(e){
  if(e&&e.login)throw e;// 登录门已接管画面：交给 app.js 的 boot 失败分支收口，不进临时模式、不设 bootError
  // 断网才允许临时模式；服务报错时保留示例数据可浏览，但把原因挂出来，写入仍会真实失败。
  if(e&&e.offline)volatile=true;
  else{volatile=false;bootError=(e&&e.message)||'服务未能返回工作区数据。'}
  state=initial();
 }
}
const getCourse=id=>state.courses.find(c=>c.id===id);
const current=()=>getCourse(route[1]), missed=p=>p.track?.ok===false;
function stats(c){
 const n=c.points.length,known=c.points.filter(p=>p.track?.ok).length;
 return {known,n,percent:n?Math.round(100*known/n):0,wrong:c.points.filter(missed).length};
}
function ranking(c){
 const score=p=>missed(p)?100:!p.track?65+p.priority*5:p.track.next<=dateKey()?50+p.priority*4:0;
 return [...c.points].sort((a,b)=>score(b)-score(a));
}
function todayPlan(c){
 const day=dateKey(),days=remaining(c),done=new Set(c.history.filter(x=>x.day===day).map(x=>x.point));
 const pinnedIds=new Set(c.points.filter(p=>p.track&&p.track.next===day).map(p=>p.id));
 const eligible=ranking(c).filter(p=>!done.has(p.id)&&(!p.track?.ok||p.track.next<=day||days<=1)||pinnedIds.has(p.id));
 // 潮汐"排进今日"的点置顶，且一定进今日任务（不受时间预算截断）
 const pinned=eligible.filter(p=>p.track&&p.track.next===day);
 const pool=[...pinned,...eligible.filter(p=>!pinned.includes(p))];
 const target=Math.min(Math.max(1,Math.floor(c.minutes/({60:4,80:3,90:2}[c.goal]||3))),Math.max(1,Math.ceil(c.points.length/Math.max(1,Math.min(5,days)))+stats(c).wrong+(c.goal>=90?3:c.goal>=80?1:0)));
 const n=Math.max(done.size+pinned.length,Math.min(target,done.size+pool.length));
 return {n,done:done.size,points:pool.slice(0,n-done.size)};
}
// Practice records are written through the API; the response carries the updated track summary.
async function mark(c,p,ok,attempt,mode,questionId){
 if(volatile){
  // 临时模式没有可写服务：保留本轮的内存进度，练习过程不再每题弹一次连接失败。
  const day=dateKey(),prev=p.track||{},streak=ok?(prev.streak||0)+1:0;
  const next=ok?dateKey([1,3,7,14][Math.min(3,Math.max(0,streak-1))]):day;
  p.track={tries:(prev.tries||0)+1,correct:(prev.correct||0)+(ok?1:0),miss:(prev.miss||0)+(ok?0:1),
   ok,streak,next,day,...(ok?{}:{last:String(attempt??'').slice(0,180),mode})};
  c.updated=Date.now();c.history.push({point:p.id,day,ok,mode});
  return;
 }
 try{
  const r=await api(`/api/courses/${c.id}/review`,{pointId:p.id,questionId:questionId||null,ok,answer:String(attempt??'').slice(0,180),mode});
  p.track=r.track;c.updated=Date.now();c.history.push({point:p.id,day:r.track.day,ok,mode});
 }catch(e){notify(e.message||'学习记录保存失败。',5000)}
}
function navigate(to){
 closeModal();
 if(location.hash==='#'+to)render();else location.hash=to;
}
function sourceOf(c,p){return c.sources.find(s=>s.id===p.sourceId)}
function reference(c,p){
 const s=sourceOf(c,p);
 return `<button class="source-link" data-do="source" data-c="${c.id}" data-p="${p.id}" aria-label="${h('查看原文：'+(s?.name||'资料节选')+' '+(s?.pages[p.page]?.label||''))}">${ico('file',15)}<span>${h(s?.name||'资料节选')}　${h(s?.pages[p.page]?.label||'')}</span>${ico('right',14)}</button>`
}
async function showSource(c,p,s=sourceOf(c,p),page=p?.page||0,highlight='',start=null){
 if(!s)return;
 // 懒加载：先补齐该资料正文再弹窗；失败只提示，绝不弹出没有正文的空窗（翻页失败时停留在当前页）。
 try{await ensureSourceText(c.id,s.id)}
 catch(e){notify((e&&e.message)||'原文加载失败，请稍后重试。',5000);return}
 const pg=s.pages?.[page];
 if(!pg||typeof pg.text!=='string'){notify('这一页的原文缺失。',5000);return}
 const q=p?.quote||highlight;
 let idx=q?pg.text.indexOf(q):-1;
 // A saved fragment carries the exact offset where it was picked; use it so repeated
 // sentences in the same page don't jump back to the first occurrence.
 if(q&&Number.isInteger(start)&&start>=0&&pg.text.slice(start,start+q.length)===q)idx=start;
 const text=idx<0?h(pg.text):h(pg.text.slice(0,idx))+'<mark>'+h(q)+'</mark>'+h(pg.text.slice(idx+q.length));
 const canAI=sourceCanAI();
 const pagePicker=s.pages.length>1?`<select id="source-page" aria-label="选择原文页码">${s.pages.map((x,i)=>`<option value="${i}"${i===page?' selected':''}>${h(x.label)}</option>`).join('')}</select>`:`<strong>${h(pg.label)}</strong>`;
 fragmentDraft=null;fragmentContext={c,s,page};
 pop(s.name,`<div class="between"><span class="chip">${h(types[s.type])}</span><div class="inline source-nav">
 ${iconBtn('prev-page','left','上一页',page?'':'disabled')}${pagePicker}${iconBtn('next-page','right','下一页',page>=s.pages.length-1?'disabled':'')}</div></div>
 <p class="dim fragment-hint">划选一句，或<b>双击任意一句</b>——立刻收进知屿；也可以让助手结合本页上下文解读。</p>
 <div class="source-tools"><button type="button" class="btn soft" id="source-explain">${ico('ai',17)}${canAI?'解读本页':'导读本页'}</button><span class="dim">${canAI?'会把本页文本发送给当前模型，可能产生费用。':'当前未接入模型：可查看本页关联考点；接入模型后可用 AI 解读。'}</span></div>
 <section class="source-reading" id="source-reading" hidden aria-live="polite"></section>
 <article class="original">${text}</article>${q&&idx<0&&(!p||page===p.page)?`<div class="note">摘录<br>${h(q)}</div>`:''}
 <div class="selection-bar" id="fragment-draft" hidden><span class="selection-preview"></span><button type="button" class="btn soft small" id="explain-selection">${ico('ai',15)}解读选段</button><button type="button" class="btn primary small" data-do="capture-fragment">${ico('plus',16)}拾为碎片</button></div>
 <button type="button" class="btn primary capture-cta" data-do="capture-fragment">${ico('plus',18)}拾为碎片</button>`,'wide');
 $('[data-do="prev-page"]').onclick=()=>showSource(c,p,s,page-1);
 $('[data-do="next-page"]').onclick=()=>showSource(c,p,s,page+1);
 const pageSelect=$('#source-page');if(pageSelect)pageSelect.onchange=()=>showSource(c,p,s,Number(pageSelect.value));
 $('#source-explain').onclick=()=>explainSource(c,s,page,'');
 $('#explain-selection').onclick=()=>{
  const draft=selectionInOriginal()||fragmentDraft;
  if(!draft){notify('先选中原文中的一段，再点解读。');return}
  explainSource(c,s,page,draft.quote,true);
 };
 $('.original')?.addEventListener('dblclick',()=>{
  const draft=selectionInOriginal();
  if(draft){fragmentDraft=draft;captureFragment();}
  else notify('先点一下句子里任意处，再双击即可拾取。');
 });
 modal.querySelector('mark')?.scrollIntoView({block:'center'});
}
function sourceCanAI(){
 return !(typeof guestMode!=='undefined'&&guestMode)&&typeof ai!=='undefined'&&!!(ai.ai&&ai.provider)&&typeof globalThis.aiInterpretSource==='function';
}
let sourceExplainSeq=0;
async function explainSource(c,s,page,quote,scroll=false){
 const panel=$('#source-reading');if(!panel)return;
 const pg=s.pages?.[page];if(!pg)return;
 const seq=++sourceExplainSeq,text=String(pg.text||'');
 const related=(c.points||[]).filter(pt=>pt.sourceId===s.id&&pt.page===page);
 const points=related.length?`<p class="dim">本页关联考点（点开可继续在知屿学习）：</p><div class="source-reading-points">${related.map(pt=>`<a class="chip" href="#atlas/${h(c.id)}/${h(pt.id)}">${h(pt.title)}</a>`).join('')}</div>`:'<p class="dim source-reading-foot">这一页还没有对应的考点。</p>';
 panel.hidden=false;
 panel.innerHTML=`<div class="source-reading-head"><div><p class="source-reading-kicker">${quote?'选段解读':'本页解读'}</p><h3>${h(s.name)} · ${h(pg.label)}</h3></div><button type="button" class="textlink" id="source-reading-close">收起</button></div>
  <p class="source-reading-meta"><span>${h(pg.label)}</span><span>${text.length} 字</span>${quote?'<span>已选段</span>':''}</p>
  ${quote?`<blockquote class="source-reading-quote">${h(quote)}</blockquote>`:''}
  <p class="source-reading-lead">${quote?'已选中本页的一段文字，解读会尽量放回本页上下文中。':'先抓住这一页的主干，再决定哪些地方需要回到原文精读。'}</p>
  ${points}
  <div class="source-reading-model" id="source-reading-model"></div>`;
 $('#source-reading-close').onclick=()=>{panel.hidden=true;panel.innerHTML='';};
 if(scroll)panel.scrollIntoView({block:'nearest'});
 const model=$('#source-reading-model');
 if(!sourceCanAI()){
  model.innerHTML=`<p class="dim">${typeof guestMode!=='undefined'&&guestMode?'游客模式不调用模型。':'当前未接入模型。'}接入模型后，这里会给出结合原文的解读。</p>`;
  return;
 }
 if(typeof globalThis.aiInterpretSource!=='function'){model.innerHTML='<p class="dim">AI 解读组件尚未加载。</p>';return}
 model.innerHTML='<p class="dim">正在读取本页并生成解读…</p>';
 const triggers=[$('#source-explain'),$('#explain-selection')].filter(Boolean);triggers.forEach(b=>b.disabled=true);
 try{
  const reply=await globalThis.aiInterpretSource(c,s,pg,quote);
  if(seq!==sourceExplainSeq||!panel.isConnected)return;
  model.innerHTML=`<p class="source-reading-answer">${h(reply)}</p><p class="source-reading-foot">AI 解读只依据本页文本，可能出错，请以原文为准。</p>`;
 }catch(err){
  if(seq!==sourceExplainSeq||!panel.isConnected)return;
  model.innerHTML=`<p class="dim source-reading-error">${h((err&&err.message)||'解读失败，请稍后重试。')}</p>`;
 }finally{
  triggers.forEach(b=>{if(seq===sourceExplainSeq&&b.isConnected)b.disabled=false});
 }
}
// Keep the selected passage even when the pointer moves to the action button: selectionchange
// updates the preview, but never clears the last valid draft just because focus left the article.
function selectionInOriginal(){
 const article=modal.querySelector('.original');
 if(!article||!modal.open)return null;
 const sel=window.getSelection();
 if(!sel||!sel.rangeCount||sel.isCollapsed)return null;
 const range=sel.getRangeAt(0);
 if(!article.contains(range.startContainer)||!article.contains(range.endContainer))return null;
 const pre=document.createRange();pre.selectNodeContents(article);pre.setEnd(range.startContainer,range.startOffset);
 const startRaw=pre.toString().length,raw=range.toString(),quote=raw.trim();
 if(!quote)return null;
 const lead=raw.length-raw.trimStart().length,start=startRaw+lead;
 return {quote,start,end:start+quote.length};
}
function updateFragmentDraft(){
 const bar=$('#fragment-draft');if(!bar||!modal.open)return;
 const draft=selectionInOriginal();if(!draft)return;
 fragmentDraft=draft;bar.hidden=false;
 bar.querySelector('.selection-preview').textContent=draft.quote;
}
document.addEventListener('selectionchange',()=>{if(modal.open)updateFragmentDraft()});
function download(name,obj){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}

// PWA 地基：注册服务线程（仅浏览器 http/https；file:// 与无 navigator 的沙箱环境跳过）。失败静默——它只是加速器，不是依赖。
if(typeof navigator!=='undefined' && typeof location!=='undefined' && 'serviceWorker' in navigator && location.protocol.startsWith('http')){
 addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
}
