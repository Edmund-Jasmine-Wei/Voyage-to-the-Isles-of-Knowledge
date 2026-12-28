'use strict';
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)];
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const h=escapeHTML, uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const clone=o=>JSON.parse(JSON.stringify(o));
const main=$('#app'), modal=$('#modal');
// i18n-foundation D1/D2 —— 中文原句即 key 的运行时叠加层。
// t(s,vars)：仅当界面语言为 en 且词表命中才替换；vars 为命名占位（{n} 等，解决语序模板），
// 未命中的占位原样保留；查不到词条原样返回中文（未翻=中文，绝不空白/机翻）。
// 中文态恒等直通——这是红线：现有测试全绿即证。registerLang 由 public/lang/*.js 调用；
// 词表文件只在 en 态页面注入（route-assets.js ensureLang），中文页面态零注入零执行
// （SW 预缓存收录词表是「断网切英」的既定代价，spec 钉死词表进离线缓存，约 15KB）。
// 语言包加载失败提示必须 en 用户也能读懂——词表恰是失败的主角，故内置一条 bootstrap 兜底译文，
// 随 core 加载即在表内（en.core.js 到位后以表为准覆盖，两处必须逐字一致）。
const LANG_BOOTSTRAP={'英文文案稍后可用，界面暂以中文继续。':'English copy will be available shortly — continuing in Chinese for now.'};
const LANGS={en:Object.assign({},LANG_BOOTSTRAP)};
let LANG_RESOLVED=null;
function registerLang(code,table){LANGS[code]=Object.assign(LANGS[code]||{},table||{})}
function lang(){
 if(LANG_RESOLVED)return LANG_RESOLVED;
 // 三态 auto/zh/en：zhiyu.lang 偏好优先。pref() 在 workspace.js 里、晚于本文件加载，
 // 运行期已就绪；测试沙箱（只载 core）没有 pref/localStorage，typeof 防护后一律落 auto。
 let prefVal='auto';
 try{if(typeof pref==='function')prefVal=pref('lang')||'auto';else prefVal=(typeof localStorage!=='undefined'&&localStorage.getItem('zhiyu.lang'))||'auto'}catch{}
 if(prefVal==='zh'||prefVal==='en'){LANG_RESOLVED=prefVal;return LANG_RESOLVED}
 // auto 保守判定：仅显式非中文系统语言才走 en；navigator 缺失/异常一律 zh（中文用户维持现状）。
 let nav='';try{nav=(typeof navigator!=='undefined'&&navigator.language)||''}catch{}
 LANG_RESOLVED=nav&&!/^zh([-_]|$)/i.test(nav)?'en':'zh';
 return LANG_RESOLVED;
}
function t(s,vars){
 let out=String(s??'');
 const table=lang()==='en'?LANGS.en:null;
 if(table&&Object.prototype.hasOwnProperty.call(table,out))out=table[out];
 if(vars)out=out.replace(/\{(\w+)\}/g,(m0,k)=>Object.prototype.hasOwnProperty.call(vars,k)?String(vars[k]):m0);
 return out;
}
// 本机版与服务器版共用一套前端：只在本机地址或 file:// 下提示 .cmd 启动方式。
// 非浏览器环境（测试/嵌入）没有完整 location 时按本机处理，避免误报成云端。
function localRuntime(){
 if(typeof location==='undefined'||typeof location.hostname!=='string')return true;
 return location.protocol==='file:'||/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
}
function syncThemeColor(){const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=document.documentElement.dataset.theme==='dark'?'#0e1c26':'#fbfaf5'}
const dateKey=(n=0)=>{let d=new Date(); d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const remaining=c=>c.exam?Math.round((Date.parse(c.exam)-Date.parse(dateKey()))/86400000):99999;
// 日期串 i18n（债务账 #9）：zh 维持「M 月 D 日」原样；en 用短月名与提表模板，不再拼中文。
const monthShortEn=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const shortDate=s=>{if(!s)return t('未设置');const m=Number(s.slice(5,7)),d=Number(s.slice(-2));if(lang()==='en')return m>=1&&m<=12&&d>=1&&d<=31?monthShortEn[m-1]+' '+d:String(s);return m+' 月 '+d+' 日'};
const deadline=c=>{if(!c.exam)return t('未设考期');const n=remaining(c);if(n<0)return t('考试已结束');if(n===0)return '<b class="urgent">'+t('今天考试')+'</b>';if(n<=3)return '<b class="urgent">'+t('临考 · 距考试 {n} 天',{n})+'</b>';return t('距考试 {n} 天',{n})};
// 选项文字经 t()（i18n P0）：下拉/单选标签随词表切换；value 恒为原始中文键不动数据。
const pick=(items,value)=>items.map(([k,v])=>`<option value="${h(k)}" ${String(k)===String(value)?'selected':''}>${h(t(v))}</option>`).join('');
const types={notes:'课堂笔记',slides:'教材课件',focus:'老师划重点',exam:'历年试卷'};
const goals={60:'先保及格',80:'争取 80 分',90:'冲刺 90 分'};
const modes={mix:'综合练习',blank:'挖空练习',flash:'闪卡背诵',wrong:'错题重练',single:'考点练习',mock:'限时测验',today:'今日复习',type:'按题型练习'};
// volatile: no service at all, browser holds the data in memory (temporary mode).
// bootError: the service answered but failed (500, migration, corrupted db). Writes must fail loudly, never silently.
// offlineSnapshot（offline-mode D2）：网络层失败但本账号有离线快照 → 用真实缓存数据启动，可浏览可练习；
// 与 volatile 语义严格区分：volatile 是示例数据+刷新即丢，offlineSnapshot 是本人数据+记录联网补传。
let state, volatile=false, guestMode=false, bootError='', offlineSnapshot=false, route=[], practice, toastTimer;
let fragmentDraft=null, fragmentContext=null;
let ai={ai:false}, ui={list:false,sort:'recent',panel:'points',scope:'all',wrongCourse:'all'};
// 出口内套 t()：151 条 toast 一次收口（i18n-foundation D1）。局部变量不得再叫 t——会遮蔽全局 t()。
function notify(msg,ms=3000){
 const el=$('#toast'); (modal.open?modal:document.body).append(el); el.textContent=t(msg); el.className='visible';
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='',ms);
}
// 钮名/悬浮名/读屏名统一经 t()（i18n P0「标签 aria」面收口；zh 恒等直通）
function iconBtn(action,icon,label,attrs='',cls='icon'){
 const name=t(label);
 return `<button type="button" class="${cls}" data-do="${action}" ${attrs} title="${h(name)}" aria-label="${h(name)}">${ico(icon)}</button>`
}
function btn(action,label,icon='',cls='primary',attrs=''){
 return `<button type="button" class="btn ${cls}" data-do="${action}" ${attrs}>${icon?ico(icon,18):''}${h(t(label))}</button>`
}
function closeModal(){
 document.body.append($('#toast'));modal.close();modal.innerHTML='';document.body.classList.remove('locked');
 fragmentDraft=null;fragmentContext=null;
}
function pop(title,html,cls=''){
 document.body.append($('#toast'));modal.className=cls;modal.innerHTML=`<div class="modal-head"><h2 id="modal-title">${h(t(title))}</h2>${iconBtn('close','close','关闭')}</div><div class="modal-body">${html}</div>`;
 if(!modal.open)modal.showModal();
 document.body.classList.add('locked');modal.scrollTop=0;
 modal.querySelector('[autofocus]')?.focus();
}
modal.addEventListener('cancel',e=>{e.preventDefault();closeModal()});
function confirmBox(title,content,action,label='确认',danger=false){
 pop(title,`<div class="prose">${content}</div><div class="actions">${btn('close','取消','','soft')}<button class="btn ${danger?'danger':'primary'}" id="yes">${t(label)}</button></div>`,'compact');
 $('#yes').onclick=()=>{closeModal();action()};
}
function empty(icon,title,desc,cta=''){
 return `<div class="empty"><span class="round">${ico(icon,28)}</span><h3>${h(t(title))}</h3><p>${h(t(desc))}</p>${cta}</div>`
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
// opId（对抗验收 FE-2 修复）：白名单写【发起时】就带 X-Op-Id——若请求已在服务端提交、只是响应断在线上，
// 重放带着同一个 opId 命中 op_ledger 回放首次响应，绝不二次计入（评审实测的"tries=2"就这么修掉）。
// 账户版首程错误映射（i18n-batch2 D1）：仅 en 态调用；ERR_MAP 由 lang/en.core.js 登记，
// 词表未加载时 typeof 守卫回落原文。精确命中优先，再试带 {n} 占位的模板键（如存储配额）。
function errLang(msg){
 if(Object.prototype.hasOwnProperty.call(ERR_MAP,msg))return ERR_MAP[msg];
 for(const key of Object.keys(ERR_MAP)){
  if(key.indexOf('{')<0)continue;
  const names=[];let re='^';
  for(const part of key.split(/(\{\w+\})/)){
   const m=/^\{(\w+)\}$/.exec(part);
   if(m){names.push(m[1]);re+='(.+?)'}
   else re+=part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  }
  re+='$';
  const hit=new RegExp(re).exec(msg);
  if(hit){let out=ERR_MAP[key];for(let i=0;i<names.length;i++)out=out.split('{'+names[i]+'}').join(hit[i+1]);return out}
 }
 return msg;
}
async function request(method,url,body,raw=false,opId){
 if(guestMode&&String(url).startsWith('/api/')){
  const e=Error('游客模式仅可浏览示例课程；请登录后上传、保存或使用 AI。');e.guest=true;throw e;
 }
 if(location.protocol==='file:'){
  const e=Error('请使用「启动知屿行舟.cmd」打开完整版。');e.offline=true;throw e;
 }
 // 离线禁用面（offline-mode D4）：快照态下非白名单、非 GET 的写一律不发请求，入口级给中文原因。
 // 白名单写应由 apiWrite 走队列，不经这里裸打网络。
 if(offlineSnapshot&&method!=='GET'&&!outboxRoute(method,url)){
  const e=Error('该功能离线时不可用，联网后重试。');e.offline=true;e.disabled=true;throw e;
 }
 const opts={method,headers:{}};
 if(opId)opts.headers['X-Op-Id']=String(opId);
 if(body!==undefined){opts.headers['Content-Type']=raw?'application/octet-stream':'application/json';opts.body=raw?body:JSON.stringify(body)}
 const isWrite=String(method).toUpperCase()!=='GET',epochAt=swrEpoch;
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
  if(reason&&lang()==='en'&&typeof ERR_MAP!=='undefined')reason=errLang(reason);
  const err=Error(reason||'服务返回了错误（'+r.status+'）。');
  err.offline=false;err.status=r.status;if(login){err.login=true;err.mail=mail}throw err;
 }
 let json;
 try{json=await r.json()}
 catch(e){
  const err=Error('服务返回的内容无法解析（'+r.status+'）。');
  err.offline=false;err.status=r.status;err.cause=e;throw err;
 }
 // 镜像写入点（offline-mode D3）：GET 成功路径按 URL 形状沉淀到 zhiyu-offline——summary 落工作区快照，
 // text/study 连同 ETag 落对应镜像。游客/file:///无账号键一律不写；镜像失败绝不影响请求本身。
 // SWR 一致性（回访瞬时打开）：写成功推进 swrEpoch；GET 工作区若在途期间已有写成功，响应可能不含刚写入的
 // 变更，跳过落盘以免旧摘要覆盖本地快照（后台刷新由调用方按代号作废重试）。
 if(isWrite)swrEpoch++;
 if(String(url)==='/api/workspace?summary=1'&&swrEpoch!==epochAt)return json;
 mirrorGet(method,url,json,r);
 return json;
}
const apiGet=url=>request('GET',url);
const apiSend=(method,url,body)=>request(method,url,body===undefined?{}:body);
async function api(url,body,raw=false){
 if(raw)return request('POST',url,body,true);
 return request(body===undefined?'GET':'POST',url,body);
}
async function refresh(){
 // offlineSnapshot 态不发无望的网络请求（D2）：界面渲染的就是本地快照对象；补传完成后的真值刷新在组 3。
 if(offlineSnapshot)return state;
 state=await apiGet('/api/workspace?summary=1');
 swrPending=false; // 已拿到真值并覆盖 state，在途/待触发的后台刷新不再需要
 msProbe(state);// 服务端在场/缺失 milestones 字形的权威读数（FE-2 探针复位线）
 return state;
}
// 资料原文按需取：摘要启动不含页面正文，按 (courseId:sourceId) 取一次、内存缓存 Promise。
// 并发调用共享同一 Promise（全扫不会重复请求）；失败绝不留在缓存里，下次调用自然重试。
// 失效依据是"内容变必换 id"：重导入产生新 sourceId（键不同），删课程按前缀清（dropSourceText），
// 同名 id 被重写时先 drop 再缓存。volatile（无服务/临时模式）直接读内存 state，不发请求也不缓存失败。
const sourceTextCache=new Map();
const sourceHasText=s=>(s?.pages||[]).every(p=>p&&typeof p.text==='string');
function dropSourceText(courseId,sourceId){
 // 与 dropPointStudy 同规：无参=整表清（恢复备份/导入后内存与镜像一起作废），单参=整课前缀清。
 const prefix=courseId==null?'':sourceId==null?courseId+':':courseId+':'+sourceId;
 for(const key of [...sourceTextCache.keys()])if(key.startsWith(prefix))sourceTextCache.delete(key);
 offlineDrop('texts',prefix); // 镜像与内存缓存同步作废（D3：一个失效动作清两处）
}
function ensureSourceText(courseId,sourceId){
 const c=getCourse(courseId),s=c?.sources.find(x=>x.id===sourceId);
 if(!s)return Promise.resolve([]);
 if(volatile)return Promise.resolve(s.pages||[]);
 if(sourceHasText(s))return Promise.resolve(s.pages);
 // 离线快照态不发必败请求：boot 已把镜像过的正文灌进 s.pages，走到这里就是未缓存——给精确中文提示（D2）。
 if(offlineSnapshot){const e=Error('这份资料的正文尚未缓存，联网打开一次即可离线使用。');e.offline=true;return Promise.reject(e)}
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
 offlineDrop('study',prefix); // 镜像与内存缓存同步作废（D3）
}
function ensurePointStudy(courseId,pointId){
 const c=getCourse(courseId),p=c?.points.find(x=>x.id===pointId);
 if(!p)return Promise.resolve(null);
 if(volatile)return Promise.resolve(p);
 if(pointHasStudy(p))return Promise.resolve(p);
 // 离线快照态不发必败请求：boot 已把镜像过的题库灌进考点对象，走到这里就是未缓存——精确中文提示（D2/D9）。
 if(offlineSnapshot){const e=Error('本考点的题目尚未缓存，联网打开一次即可离线使用。');e.offline=true;return Promise.reject(e)}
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
// —— 离线快照层（offline-mode D1/D3）——
// IndexedDB `zhiyu-offline` 四表：workspace（键=accountKey，存工作区摘要）、study（accountKey|cid:pid →
// {questions,flashcards,etag}）、texts（同键构 → {pages,etag}）、outbox（自增 seq，写队列归组 3）。
// SW 继续只管壳、绝不碰 /api——数据镜像放应用层：可按账号隔离、可随 ensure/drop 单点精确失效、write-through 落盘。
// 渐进增强：游客、file://、无 indexedDB 的环境（测试沙箱/老浏览器）一律静默直通，行为与引入本层前一致。
const OFFLINE_DB='zhiyu-offline',ACCOUNT_KEY_STORE='zhiyu.accountKey',KEY_MAX='￿';
let offlineDB=null,offlineOpenJob=null,accountKey='';
// 回访瞬时打开（SWR）：二次进入先渲染本账号 IndexedDB 工作区快照，后台再拉最新摘要静默替换。
// swrPending=本次启动走了快照优先、尚待后台刷新；swrEpoch=写操作代号（在途刷新遇写即作废重试）。
let swrPending=false,swrEpoch=0,swrRunning=false,swrRetryTimer=null,swrRetryMs=800;
function currentAccountKey(){
 if(accountKey)return accountKey;
 try{accountKey=localStorage.getItem(ACCOUNT_KEY_STORE)||''}catch{}
 return accountKey;
}
function setAccountKey(k){
 accountKey=k||'';
 try{if(k)localStorage.setItem(ACCOUNT_KEY_STORE,k);else localStorage.removeItem(ACCOUNT_KEY_STORE)}catch{}
}
// design.md D1 说 accountKey 取 /api/auth/me 的 account 字段；实测该字段是布尔（AuthController.identity），
// 无法区分同设备先后登录的两个账号，满足不了 spec「多账号快照隔离」。落地口径：账户模式用邮箱（缺则称呼）
// 作账号身份 'u:'+email，默认模式是单人工作区用固定键 'local'；无 account 字段的旧服务沿用已存的键不更新。
function setAccountKeyFrom(me){
 if(me.account===true)setAccountKey('u:'+String(me.email||me.name||'default'));
 else if(me.account===false)setAccountKey('local');
 else currentAccountKey();
}
// 对抗验收 FE-8 修复：study/texts 镜像键以 accountKey+'|' 为前缀边界做范围扫，
// 称呼可含 '|'（'u:al' 的前缀会扫过 'u:al|ce' 的行）。encodeURIComponent 对任意输入单射，
// 编码段内不可能出现裸 '|'——前缀边界从此严格。仅用于"前缀扫"的镜像键；workspace 精确键、
// outbox 的 ak 归属字段（精确比对）都保持原值，不改写存量、不牵连登出恢复。
function encodeAk(ak){return encodeURIComponent(String(ak==null?currentAccountKey():ak))}
// —— 里程碑见证层（milestone-streak D1/D7）——
// 真值全在服务端：三个「第一次」由 Store 在既有事务里 INSERT OR IGNORE 判定、去重、回填，
// 随工作区投影以顶层字段 milestones（键 first-thread-close / first-court-win / first-revival，
// 值 {day,ts}；未达成的键不出现）下发。本机的 localStorage 抑制键 zhiyu.ms.<accountKey>.<kind>
// 只回答"这台设备这个账户要不要弹这一次"——它不是真值：清掉存储至多多见一次见证，
// 绝不虚报（达成与否一律过投影真值门）。accountKey 与离线快照同源（currentAccountKey），
// 抑制天然按账户隔离；游客/volatile 没有可写服务也没有真投影，一律不弹、不写键。
// 调用红线：announceMilestone 只允许出现在【事件发生的现场】（mark 答对后的复活检测、
// debate.js 判决保存回调的合并见证）；boot / initDB / refresh / 回填等加载路径绝不许调——
// 老账户回填的历史第一次静默进每周航迹页，不许当 toast 插播。
function msSuppressed(kind){
 try{return localStorage.getItem('zhiyu.ms.'+currentAccountKey()+'.'+kind)==='1'}catch{return true}
}
function msSetSuppressed(kind){
 try{localStorage.setItem('zhiyu.ms.'+currentAccountKey()+'.'+kind,'1')}catch{}
}
// 现场见证资格：真实账户身份 + 服务端真值在场 + 本机该键尚未弹过。
// 对抗评审 FE-4：offlineSnapshot 同样是第四道闸——快照态的 state.milestones 是旧镜像真值，
// 凭它弹庆祝会烧掉抑制键、真值到货后本机永不复现见证（漏弹+键污染），宁缺毋滥。
let msNoField=false;// 旧后端探针（FE-2）：summary 回包不含 milestones 字段时置位，mark 处停发
// 每题回取的放大风；任何带字段的服务端回包（syncMilestones/refresh/outboxSyncUi/initDB）复位。
function msProbe(s){if(s&&typeof s==='object')msNoField=!('milestones'in s);}
// 陈旧事件闸（FE-3，design D7"每设备首次见证"的措辞因果防线）：投影 ts 有效时折本机日
// （epoch 毫秒不受服务端时区影响），否则退投影 day；早于本机今天的属于历史事件——
// 静默进每周航迹页，不当"刚才这一答"的见证插播。不写抑制键（与"未见证的旧里程碑不写键"红线一致），
// 且键并入投影后写前快照即在场，后续不再回取，天然自收敛。
function msFresh(kind){
 const v=(state&&state.milestones&&state.milestones[kind])||null;
 if(!v||typeof v!=='object')return true;
 const num=Number(v.ts);
 let d=num>0&&!Number.isNaN(num)?dayKeyOf(num):'';
 if(!d&&/^\d{4}-\d{2}-\d{2}$/.test(String(v.day||'')))d=String(v.day);
 if(!d)return true;
 return d>=dateKey();
}
function dayKeyOf(ts){
 const d=new Date(ts);
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function milestoneClaimable(kind){
 if(guestMode||volatile||offlineSnapshot||!currentAccountKey())return false;// 游客/volatile/快照/无账户键：不弹也不写抑制键
 if(!(state&&state.milestones&&state.milestones[kind]))return false;
 return !msSuppressed(kind);
}
// 一次性见证：弹 toast 并即刻置抑制键（同键同账户同设备不再弹）。返回是否真的弹了。
function announceMilestone(kind,msg){
 if(!milestoneClaimable(kind))return false;
 msSetSuppressed(kind);
 notify(msg,6000);
 return true;
}
// 事件现场写成功后回取 summary 投影，只并入 state.milestones 这一个字段：
// 整体换 state 会让练习进行中的课程/考点对象引用失焦，闭环保守；volatile/游客/快照态
// 或没有账户键时不回取（拿不到服务端新真值也就不弹，宁缺毋滥）；请求失败静默吞掉。
async function syncMilestones(){
 if(volatile||guestMode||offlineSnapshot||!currentAccountKey())return;
 try{
  const s=await apiGet('/api/workspace?summary=1');
  msProbe(s);// 旧后端（字段整体缺失）→ 探针置位，mark 处止风；新后端在场即复位
  if(s&&s.milestones&&typeof s.milestones==='object')state.milestones=s.milestones;
 }catch{}
}
// —— 本轮最长连对（milestone-streak D6）——
// 纯前端、纯展示：顺序扫本轮 results 的 ok，取最长一段连续答对；未作答（null/undefined/
// 缺 ok/ok 非 true）一律算断点，绝不注水。不落库、不跨轮累积——与服务端每考点【跨轮】的
// 复习连对（track.streak）是两个口径，措辞严格分称：这里只说"本轮最长连对"。
// 入参兼容三种元素：{ok:true/false} 结果对象（summaryView/cdEnd/练台/一炷香）、
// null 空洞（跳题/未提交位），以及裸布尔（补帆坞的"首答即过"记录）。
function longestOkRun(results){
 if(!Array.isArray(results))return 0;
 let best=0,run=0;
 for(const r of results){
  if(r===true||(r&&r.ok===true)){run+=1;if(run>best)best=run}
  else run=0;
 }
 return best;
}
// 收束句的唯一出处：五处收束出口（practice summaryView、cdEnd 结算卡、综合练习/
// 限时测验/错题重练三室结算）一律经此拼句，措辞钉死"本轮最长连对 N 题"，无评价、
// 无动效、无催办。N=0（本轮没有一题答对/全部未作答）整行撤下——宁缺毋滥，断链不渲染
// 成一句丧气话；N=1 如实平淡展示（spec：如实展示、不伪装成更高，且 MUST NOT 附带评价）。
function streakLineHtml(results,cls){
 const n=longestOkRun(results);
 if(n<1)return '';
 return `<p class="${cls}">本轮最长连对 ${n} 题</p>`;
}
function offlineAllowed(){
 if(guestMode)return false;
 if(typeof location==='undefined'||!location.protocol||!location.protocol.startsWith('http'))return false;
 if(typeof indexedDB==='undefined'||!indexedDB)return false;
 return !!currentAccountKey();
}
// 只有壳+快照都可用的环境才允许"下载本课离线内容"（normal 态在线预热用）。
function canCacheOffline(){return offlineAllowed()&&!volatile&&!offlineSnapshot}
function openOffline(){
 if(typeof indexedDB==='undefined'||!indexedDB)return Promise.resolve(null);
 if(offlineDB)return Promise.resolve(offlineDB);
 if(offlineOpenJob)return offlineOpenJob;
 offlineOpenJob=new Promise(resolve=>{
  try{
   const req=indexedDB.open(OFFLINE_DB,1);
   req.onupgradeneeded=()=>{
    const db=req.result;
    if(!db.objectStoreNames.contains('workspace'))db.createObjectStore('workspace');
    if(!db.objectStoreNames.contains('study'))db.createObjectStore('study');
    if(!db.objectStoreNames.contains('texts'))db.createObjectStore('texts');
    // outbox：seq 自增主键=全局 FIFO 序；行内 opId/method/url/body/status（组 3 已接线，见下方写队列段）。
    if(!db.objectStoreNames.contains('outbox'))db.createObjectStore('outbox',{keyPath:'seq',autoIncrement:true});
   };
   req.onsuccess=()=>{offlineDB=req.result;resolve(offlineDB)};
   req.onerror=()=>{offlineOpenJob=null;resolve(null)};
   req.onblocked=()=>{offlineOpenJob=null;resolve(null)};
  }catch{offlineOpenJob=null;resolve(null)}
 });
 return offlineOpenJob;
}
// 所有 IDB 触点都汇到这一个壳：环境缺库、事务报错一律吞成 null——快照层永远只是加速，不许把页面带崩。
function idbRun(store,mode,fn){
 return openOffline().then(db=>{
  if(!db)return null;
  return new Promise(resolve=>{
   try{
    const tx=db.transaction(store,mode),req=fn(tx.objectStore(store));
    tx.oncomplete=()=>resolve(req&&'result'in req?req.result:null);
    tx.onerror=tx.onabort=()=>resolve(null);
   }catch{resolve(null)}
  });
 });
}
function idbPut(store,key,value){return idbRun(store,'readwrite',o=>o.put(value,key)).then(()=>true,()=>false)}
function idbGet(store,key){return idbRun(store,'readonly',o=>o.get(key))}
function idbDelPrefix(store,prefix){
 return idbRun(store,'readwrite',o=>{
  if(typeof IDBKeyRange==='undefined')return null; // 键范围不可用时宁可不清，绝不越界误删他账号数据
  const r=o.getAllKeys(IDBKeyRange.bound(prefix,prefix+KEY_MAX));
  r.onsuccess=()=>r.result.forEach(k=>o.delete(k));
  return r;
 });
}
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
// 对抗验收 FE-1 修复（账号归属）：outbox 行入队即记 ak；本设备的读写、重放、计数一律只认
// 当前账号的行。登出不清队列（spec「仍要退出=放行且不清队列」），换号登录后前一号的行原样留存、
// 一条不代发——旧账号重新登录时自动补传。跨账号静默丢数据/串号写入这条路从机制上封死。
async function outboxRows(){
 const rows=await idbRun('outbox','readonly',o=>o.getAll());
 const ak=currentAccountKey();
 return(rows||[]).filter(r=>r&&r.ak===ak); // outbox 以 seq 为主键，getAll 按 key 升序=入队序（D7 全局 FIFO）
}
function offlineOutboxCount(){
 // pending/sending/quarantine 都计数（本账号）——未同步的数据一条都不许被无视；徽标与队列同口径。
 return outboxRows().then(rows=>rows.length,()=>0);
}
// request() 成功路径的镜像写：按 URL 形状分发，write-through 交给 IDB 事务本身，这里只排队不等待。
function mirrorGet(method,url,json,r){
 try{
  if(method!=='GET'||!offlineAllowed())return;
  const ak=encodeAk(),u=String(url),etag=(r&&r.headers&&r.headers.get)?(r.headers.get('etag')||''):'';
  if(u==='/api/workspace?summary=1'){idbPut('workspace',accountKey,json);return}
  let m=u.match(/^\/api\/courses\/([^/?]+)\/sources\/([^/?]+)\/text(?:\?|$)/);
  if(m){idbPut('texts',ak+'|'+m[1]+':'+m[2],{pages:(json&&json.pages)||[],etag});return}
  m=u.match(/^\/api\/courses\/([^/?]+)\/points\/([^/?]+)\/study(?:\?|$)/);
  if(m){idbPut('study',ak+'|'+m[1]+':'+m[2],{questions:(json&&json.questions)||[],flashcards:(json&&json.flashcards)||[],etag});return}
 }catch{}
}
// 内存已有但可能还没落过镜像（例如全量形态直接启动）：补一行镜像用的小门。
function offlineMirrorStudy(cid,pid,study){if(offlineAllowed())return idbPut('study',encodeAk()+'|'+cid+':'+pid,study);return Promise.resolve(false)}
function offlineMirrorText(cid,sid,text){if(offlineAllowed())return idbPut('texts',encodeAk()+'|'+cid+':'+sid,text);return Promise.resolve(false)}
function offlineDrop(store,prefix){
 // 与 dropPointStudy/dropSourceText 连动：内存缓存作废，账号镜像同步清（D3）。整店清也限定本账号前缀。
 try{if(!offlineAllowed())return;idbDelPrefix(store,prefix?encodeAk()+'|'+prefix:encodeAk()+'|')}catch{}
}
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
  ?`已缓存本课 ${ptReady} 个考点题库、${srcReady} 份资料正文（约 ${kb} KB）；${failed} 项失败，联网后可重试。`
  :`离线内容已就绪：${ptReady} 个考点题库、${srcReady} 份资料正文，约 ${kb} KB。断网也能练习。`,6500);
}
// —— 离线写队列 outbox（offline-mode 组 3，design D4/D5/D7/D11）——
// 白名单小 JSON 写离线入队、write-through 即时落盘；联网后"打开即补"：全局 FIFO 单条串行重放，
// 每条带 X-Op-Id 供服务端 op_ledger 去重。禁用面（auth/AI/生成/导入/备份/admin）不排队——
// request() 直接拒发+中文原因（上面那道门），入口另有置灰（applyOfflineGate）。
// 状态机 pending→sending→(2xx|DELETE 404|create 撞已存在)→删行 / (4xx)→quarantine；5xx/瞬断=瞬时故障
// 回队退避重试、绝不永久搁置（对抗验收 FE-4）；boot 与每轮重放前把【租约超时/无主】的 sending 回拨
// pending（宁可晚 30 秒补发，绝不漏发；租约未超时=另一窗口正发在途，翻掉它就是双发——FE-5）。
// Web Locks 'zhiyu-outbox' + IDB 事务内 CAS 认领（pending→sending 同事务判型）双保险：锁缺失的旧内核
// 多窗口并发也只会出现"一次认领一次发送"；SW 绝不碰 outbox；不依赖 Background Sync。
const OUTBOX_MAX=500,OUTBOX_BODY_MAX=32*1024,OUTBOX_LOCK='zhiyu-outbox',OUTBOX_SEND_TIMEOUT=15000,OUTBOX_LEASE_MS=2*OUTBOX_SEND_TIMEOUT;
const OUTBOX_OWNER=uid(); // 本页面一次加载一个身份：CAS 认领写进 lease/owner，供排障与未来合并提示
let outboxPaused=0,outboxJob=null,outboxCountNow=0,outboxOldBackend=false,outboxDropNotice=false,outboxBackoff=0,outboxRetryTimer=null,outbox5xxNotice=false;
const OUTBOX_KINDS={review:'练习记录',selftest:'碎片自测',schedule:'潮汐排期',fragments:'碎片',threads:'线索',debates:'法庭留档',points:'考点校对',courses:'课程',profile:'称呼设置'};
// D4 白名单逐条对应：POST review / selftest / schedule / debates、fragments+threads 的 POST/PATCH/DELETE、
// points PATCH（校对）、courses POST/PATCH/DELETE、profile PUT。generate/rollback/sources/parse/backup/auth/ai 均不在列。
function outboxRoute(method,url){
 const M=String(method||'').toUpperCase(),u=String(url||'').split('?')[0];
 if(M==='POST'&&/^\/api\/courses\/[^/]+\/review$/.test(u))return 'review';
 if(M==='POST'&&/^\/api\/fragments\/[^/]+\/selftest$/.test(u))return 'selftest';
 if(M==='POST'&&/^\/api\/points\/[^/]+\/schedule$/.test(u))return 'schedule';
 if(M==='POST'&&/^\/api\/threads\/[^/]+\/debates$/.test(u))return 'debates';
 if(M==='POST'&&u==='/api/fragments')return 'fragments';
 if((M==='PATCH'||M==='DELETE')&&/^\/api\/fragments\/[^/]+$/.test(u))return 'fragments';
 if(M==='POST'&&u==='/api/threads')return 'threads';
 if((M==='PATCH'||M==='DELETE')&&/^\/api\/threads\/[^/]+$/.test(u))return 'threads';
 if(M==='PATCH'&&/^\/api\/points\/[^/]+$/.test(u))return 'points';
 if(M==='POST'&&u==='/api/courses')return 'courses';
 if((M==='PATCH'||M==='DELETE')&&/^\/api\/courses\/[^/]+$/.test(u))return 'courses';
 if(M==='PUT'&&u==='/api/profile')return 'profile';
 return null;
}
// 入队即落盘（write-through）。超限/超体/白名单外一律抛中文错误——写点据此中止本地演算，绝不假装已存。
// opId 由调用方在【操作发起时】生成传入（FE-2）；缺省时现场生成仅兼容手动入队（如设置页重试路径）。
async function outboxPush(method,url,body,opId){
 if(!offlineAllowed())throw Error('离线队列需要已登录的账号，游客与本机模式不排队。');
 const kind=outboxRoute(method,url);
 if(!kind)throw Error('该操作不在离线同步白名单内，请联网后重试。');
 const payload=body===undefined?{}:body;
 let size;
 try{size=JSON.stringify(payload).length}catch{throw Error('这条记录无法离线保存，请联网后重试。')}
 if(size>OUTBOX_BODY_MAX)throw Error('这条记录超过 '+(OUTBOX_BODY_MAX/1024)+' KB，离线不排队，请联网后重试。');
 const count=await offlineOutboxCount();
 if(count>=OUTBOX_MAX)throw Error('离线队列已满（上限 '+OUTBOX_MAX+' 条），请先联网同步，再继续写入。');
 const row={opId:opId||uid(),ak:currentAccountKey(),method:String(method).toUpperCase(),url:String(url),body:payload,status:'pending',kind,queued:Date.now()};
 const seq=await idbRun('outbox','readwrite',o=>o.add(row));
 if(seq===null||seq===undefined)throw Error('离线队列写入本地存储失败，这条记录未保存，请重试。');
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
 const opts={method:row.method,headers:{'Content-Type':'application/json','X-Op-Id':row.opId}};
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
  if(claimed.method==='POST'&&(status===400||status===409)&&/已存在/.test(reason)){await idbRun('outbox','readwrite',o=>o.delete(row.seq));sent++;continue} // create 撞已存在视同成功，对账以服务端为准
  await idbRun('outbox','readwrite',o=>o.put({...claimed,status:'quarantine',reason:reason||('服务器返回了状态 '+status+'。')})); // 403/409/其余 4xx 显式出队到"待处理"，绝不静默丢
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
async function apiWrite(method,url,body,echo){
 const M=String(method).toUpperCase();
 const done=()=>typeof echo==='function'?echo():echo;
 const opId=uid();
 if(!offlineSnapshot){
  try{return await request(M,url,body,false,opId)}
  catch(e){
   if(!e||!e.offline||!outboxRoute(M,url)||volatile)throw e;
   await outboxPush(M,url,body,opId); // 操作做到一半断网：不静默丢，入队待补（同 opId）
   outboxEnterOffline();
   return done();
  }
 }
 if(!outboxRoute(M,url)){const e=Error('该功能离线时不可用，联网后重试。');e.offline=true;e.disabled=true;throw e}
 await outboxPush(M,url,body,opId);
 return done();
}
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
const outboxIsConflict=r=>/别处被修改|冲突|已被修改/.test(String((r&&r.reason)||''));
function outboxQuarantineHtml(rows){
 if(!rows||!rows.length)return '<p class="dim">没有待处理的记录。</p>';
 return `<ul class="outbox-list">${rows.map(r=>`<li class="outbox-row"><div class="flex"><b>${h((OUTBOX_KINDS[r.kind]||'记录')+' · '+String(r.reason||'补传失败。'))}</b><small class="dim">${h(String(r.url||''))}${r.queued?' · '+h(String(new Date(r.queued).toLocaleString())):''}</small></div>${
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
  pop('有未同步的记录',`<div class="prose">本机还有 <b>${n}</b> 条记录未同步到服务器。退出登录不会删除它们（保存在本机浏览器里），联网后会自动补传；<br>如果想先同步干净，请等待联网同步后再退出。</div><div class="actions"><button type="button" class="btn soft" id="ob-wait">等待同步</button><button type="button" class="btn primary" id="ob-go">仍要退出</button></div>`,'compact');
  $('#ob-wait').onclick=()=>{closeModal();finish(false)};
  $('#ob-go').onclick=()=>{closeModal();finish(true)};
  try{modal.addEventListener('close',()=>finish(false),{once:true})}catch{}
 });
}
// 禁用面入口级置灰（tasks 3.4）：渲染后统一扫一遍 data-do，命中的按钮 disabled+中文 title，不发请求。
const OFFLINE_BLOCKED={import:'上传资料',paste:'粘贴文本导入',add:'添加资料',ai:'AI 答疑',generate:'AI 生成',backup:'导出备份',restore:'导入备份'};
function offlineBlockReason(label){return (label||'该功能')+'离线时不可用，联网后重试。'}
function applyOfflineGate(){
 try{
  if(!offlineSnapshot||typeof document==='undefined'||!document.querySelectorAll)return;
  for(const el of document.querySelectorAll('[data-do]')){
   const a=el&&el.dataset?el.dataset.do:'';
   if(a&&OFFLINE_BLOCKED[a]){try{el.disabled=true;el.title=offlineBlockReason(OFFLINE_BLOCKED[a])}catch{}}
  }
 }catch{}
}
// D7 三路触发之二三：回前台与网络恢复事件。无第四路——绝不依赖 Background Sync（iOS 不保证）。
if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('visibilitychange',()=>{try{if(!document.hidden)outboxReplay()}catch{}});
if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('online',()=>{try{outboxReplay()}catch{}});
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
 try{const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content='#0e1c26';document.title=t('登录 · 知屿行舟')}catch{}
 try{await ensureAuthScript()}catch{}
 try{
  if(typeof renderAuthGate==='function'){renderAuthGate();return}
 }catch{}
 // auth.js 取不到（半截部署等）：给出可见原因，不留白屏黑洞。
 try{
  const d=document.createElement('div');
  d.id='auth-gate';d.className='ag-root';
  d.innerHTML=`<div class="ag-card"><h1 class="ag-title">${h(t('知屿行舟'))}</h1><p class="ag-sub">${h(t('登录界面加载失败，请刷新页面重试。'))}</p></div>`;
  document.body.appendChild(d);
 }catch{}
}
async function authLogout(){
 // 登出前的未同步确认（offline-mode spec「登出前有未同步提示」）：askPendingOutbox 弹"有 N 条记录未同步"，
 // 选"等待同步"直接中止登出。队列本身存于 IndexedDB，登出与刷新都不清 outbox，记录绝不静默丢。
 try{
  const n=await offlineOutboxCount();
  if(n){
   if(typeof askPendingOutbox==='function'){if(!(await askPendingOutbox(n)))return}
   else notify('有 '+n+' 条记录未同步，联网后会自动补传。',6000);
  }
 }catch{}
 try{await apiSend('POST','/api/auth/logout',{})}catch{}// 服务端清 Cookie；即便报错也照样退回登录页
 // SWR/离线快照的隐私收口：登出即清本账号的工作区快照与题库/正文镜像，共享设备换人打开不会看到上一位用户的缓存；
 // outbox 写队列按既定协议保留（同账号重新登录后继续补传，跨账号不代发）。
 try{
  const ak=currentAccountKey();
  if(ak){
   await idbRun('workspace','readwrite',o=>o.delete(ak));
   await idbDelPrefix('study',encodeAk(ak)+'|');
   await idbDelPrefix('texts',encodeAk(ak)+'|');
  }
 }catch{}
 swrPending=false;if(swrRetryTimer){clearTimeout(swrRetryTimer);swrRetryTimer=null}swrEpoch++;
 try{setAccountKey('')}catch{}
 try{localStorage.removeItem('zhiyu.account')}catch{}
 accountMode=false;accountAdmin=false;
 try{location.reload()}catch{}
}
function leaveGuestMode(){
 guestMode=false;volatile=false;
 try{location.hash='';location.reload()}catch{location.reload()}
}
// 工作区首建迁移（legacy 导入或示例初始数据）：boot 与后台刷新共用，避免两条路径各写一份。
async function hydrateWorkspace(ws){
 if(!ws.courses.length&&!ws.initialized){
  const legacy=await readLegacy();
  if(legacy){
   try{download('知屿行舟-迁移前备份-'+dateKey(),{kind:'zhiyu-backup',version:1,data:legacy})}catch{}
   ws=await api('/api/migrate',legacy);
  }else ws=await api('/api/migrate',initial());
 }
 return ws;
}
// —— 回访瞬时打开（SWR）——
// 二次进入：/api/auth/me 确认身份后，先拿本账号的 IndexedDB 工作区快照渲染首屏（与离线镜像同一份，按账号键隔离），
// 再在后台拉最新 summary 静默替换。只有「非游客 + 快照有效 + 本账号无待补传写入」才走快照优先；
// 后台回包若在本地写入之后抵达即作废重试（swrEpoch），绝不拿旧响应覆盖刚做的变更；断网转 offlineSnapshot，
// 会话过期转登录门，服务端报错保留缓存并如实提示。
function swrSnapshotUsable(snap){
 return !!(snap&&Array.isArray(snap.courses)&&(snap.initialized||snap.courses.length>0));
}
async function swrLoadStale(){
 if(!offlineAllowed())return null;
 let pending=0;
 try{pending=await offlineOutboxCount()}catch{}
 if(pending)return null;
 let snap=null;
 try{snap=await idbGet('workspace',currentAccountKey())}catch{}
 return swrSnapshotUsable(snap)?snap:null;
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
  try{notify(err&&err.message?`刷新最新数据失败：${err.message} 当前显示的是上次缓存的内容。`:`刷新最新数据失败，当前显示的是上次缓存的内容。`,6000)}catch{}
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
async function initDB(opts){
 try{
  volatile=false;bootError='';offlineSnapshot=false;swrPending=false;
  if(swrRetryTimer){clearTimeout(swrRetryTimer);swrRetryTimer=null}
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
   setAccountKeyFrom(me);// offline-mode D1：账号身份键落 localStorage，镜像与快照都挂在这个键下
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
   // 回访瞬时打开：仅在调用方显式开启（app.js boot/retryBoot）、身份已由 /me 确认时，
   // 用本账号快照先出首屏；后台刷新由 app.js 渲染后调 swrRevalidate() 完成。
   if(opts&&opts.swr){
    const snap=await swrLoadStale();
    if(snap){
     state=snap;offlineSnapshot=false;volatile=false;swrPending=true;
     msProbe(snap);
     await restoreOfflineStudy();
     return;
    }
   }
  }
  const ws=await hydrateWorkspace(await apiGet('/api/workspace?summary=1'));
  state=ws;
  msProbe(ws);// boot 首读服务端投影：字段在场即复位探针（FE-2），旧后端则从源头止风
 }catch(e){
  if(e&&e.login)throw e;// 登录门已接管画面：交给 app.js 的 boot 失败分支收口，不进临时模式、不设 bootError
  // 四态启动机（offline-mode D2）：网络层失败≠没有数据。本账号有工作区快照就以 offlineSnapshot 启动——
  // 渲染本人真实数据、可浏览可练习，练习记录联网后补传（队列本体归组 3）；没有快照才回落 volatile 示例态，
  // 两者的横幅文案与语义严格区分，互不冒充。服务报错（非网络层）仍是 bootError，绝不伪装成离线。
  if(e&&e.offline){
   let snap=null;
   try{if(offlineAllowed())snap=await idbGet('workspace',accountKey)}catch{}
   if(snap&&Array.isArray(snap.courses)){
    state=snap;offlineSnapshot=true;volatile=false;
    msProbe(snap);// 镜像自旧后端时同样没有字段：探针如实反映，回线补传后由真值刷新复位
    await restoreOfflineStudy();
    return;
   }
   volatile=true;offlineSnapshot=false;
  }
  else{volatile=false;offlineSnapshot=false;bootError=(e&&e.message)||'服务未能返回工作区数据。'}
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
// —— 统一知识点对象（knowledge object）共享字段 ——
// 同一份考点对象被知屿、行海、温故、错题本与复习计划引用：kp_id 稳定可展示，掌握度由答题记录派生，
// 关联题目/闪卡/错题计数随题库与 track 同步变化。全部为纯派生值，不新增后端字段。
function pointKpId(p){
 const raw=String((p&&p.id)||'').replace(/[^a-zA-Z0-9]/g,'');
 return 'kp-'+(raw?raw.slice(0,8):'none');
}
function pointMastery(p){
 const tr=p&&p.track;
 const tries=Math.max(0,Number(tr&&tr.tries)||0);
 if(!tries)return 0;
 const correct=Math.min(tries,Math.max(0,Number(tr.correct)||0));
 const ok=!!(tr&&tr.ok===true);
 const streak=ok?Math.min(3,Math.max(0,Number(tr.streak)||0)):0;
 const raw=(correct+streak*0.5+0.8)/(tries+2.8);
 return Math.max(5,Math.min(100,Math.round(raw*100)));
}
function pointMasteryClass(m){return m>=70?'':m>=45?'mid':'low'}
function pointCounts(p){
 const qs=Array.isArray(p&&p.questions)?p.questions.length:((p&&p.blank&&p.key)?1:0);
 const cards=Array.isArray(p&&p.flashcards)?p.flashcards.length:((p&&p.question&&p.answer)?1:0);
 const wrong=Math.max(0,Number(p&&p.track&&p.track.miss)||0);
 return {questions:qs,cards:cards,wrong:wrong};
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
// 离线（offline-mode D2/D4/D7）：快照态与"练习中途断网"都做同一件事——先入队（入队失败绝不假装已存），
// 成功后立刻本地演算进度显示；恢复联网 FIFO 重放（带客户端 day 口径与 X-Op-Id 去重），refresh 以服务端真值覆盖。
// volatile/游客模式没有可写服务也不落盘：保留现行为的纯内存演算。
async function mark(c,p,ok,attempt,mode,questionId){
 const computeLocal=day=>{
  const prev=p.track||{},streak=ok?(prev.streak||0)+1:0;
  const next=ok?dateKey([1,3,7,14][Math.min(3,Math.max(0,streak-1))]):day;
  p.track={tries:(prev.tries||0)+1,correct:(prev.correct||0)+(ok?1:0),miss:(prev.miss||0)+(ok?0:1),
   ok,streak,next,day,...(ok?{}:{last:String(attempt??'').slice(0,180),mode})};
  c.updated=Date.now();c.history.push({point:p.id,day,ok,mode});
 };
 if(volatile){computeLocal(dateKey());return}
 // FE-2：练习走 apiWrite 统一写口——opId 在发起时生成、首击就带 X-Op-Id；"服务端已计数、响应断在
 // 线上"的极端场景，恢复后的重放命中台账回放首次响应，绝不二次计入（此前现场新生成 uuid 会双计）。
 // day 口径（D7）：payload 恒定携带客户端作答日——在线直发同样按作答日排期，与补传后口径一致。
 const day=dateKey();
 const body={pointId:p.id,questionId:questionId||null,ok,answer:String(attempt??'').slice(0,180),mode,day};
 // 复活见证取"写前快照 vs 写后投影"比较：回填的历史 first-revival 在写前就已躺在投影里，
 // 不会因这次答对被当成"新出现"插播 toast（老账户静默回填红线，见上方调用注释）。
 const hadRevival=!!(state.milestones&&state.milestones['first-revival']);
 try{
  const r=await apiWrite('POST',`/api/courses/${c.id}/review`,body,()=>{computeLocal(day);return null});
  if(r&&r.track){p.track=r.track;c.updated=Date.now();c.history.push({point:p.id,day:r.track.day,ok,mode})}
  // milestone-streak D7：答对且服务端确实回包（r.track 在场=在线写成功；离线入队的 echo 是
  // null，重放后的真值刷新路径永不弹）才回取投影；R<0.6 的沉没判定全在 recordReview 事务里，
  // 前端零 R 计算，只见证 first-revival 是否【新】出现。announceMilestone 再过真值+抑制双门。
  // 对抗评审 FE-2 双闩：msNoField（旧后端永远给不出字段，杜绝每题一发的回取放大）与
  // msSuppressed（本机已见证过，覆盖 state 被 outboxSyncUi 整体换回旧快照的窗口）。
  if(ok&&r&&r.track&&!hadRevival&&!msNoField&&!msSuppressed('first-revival')){
   await syncMilestones();
   if(msFresh('first-revival'))announceMilestone('first-revival','有考点重新练稳了，潮汐为你让路。');
  }
 }catch(e){notify(e&&e.message||'练习记录未能记入离线队列，请重试。',6000)}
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
 <p class="dim fragment-hint">${typeof guestLocked==='function'&&guestLocked()?'示例课原文可以随便读——<b>登录后</b>就能把划选的句子收进知屿。':'划选一句，或<b>双击任意一句</b>——立刻收进知屿；也可以让助手结合本页上下文解读。'}</p>
 <div class="source-tools"><button type="button" class="btn soft" id="source-explain">${ico('ai',17)}${canAI?'解读本页':'导读本页'}</button><span class="dim">${canAI?'会把本页文本发送给当前模型，可能产生费用。':'当前未接入模型：可查看本页关联考点；接入模型后可用 AI 解读。'}</span></div>
 <section class="source-reading" id="source-reading" hidden aria-live="polite"></section>
 <article class="original">${text}</article>${q&&idx<0&&(!p||page===p.page)?`<div class="note">摘录<br>${h(q)}</div>`:''}
 <div class="selection-bar" id="fragment-draft" hidden><span class="selection-preview"></span><button type="button" class="btn soft small" id="explain-selection">${ico('ai',15)}解读选段</button>${typeof guestLock==='function'?guestLock(`<button type="button" class="btn primary small" data-do="capture-fragment">${ico('plus',16)}拾为碎片</button>`):`<button type="button" class="btn primary small" data-do="capture-fragment">${ico('plus',16)}拾为碎片</button>`}</div>
 ${typeof guestLock==='function'?guestLock(`<button type="button" class="btn primary capture-cta" data-do="capture-fragment">${ico('plus',18)}拾为碎片</button>`):`<button type="button" class="btn primary capture-cta" data-do="capture-fragment">${ico('plus',18)}拾为碎片</button>`}`,'wide');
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
  // honest-polish D3 游客前置：双击拾取同样是写入口，游客在劳动前就得知道要登录——
  // 不给「点了才被 toast 拒绝」留缝（apiWrite throw 兜底原样保留，双层保险）。
  if(typeof guestLocked==='function'&&guestLocked()){notify('登录后就能把这句收进知屿。');return}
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
 // offline-mode D8：controllerchange 只提示"可获得新版本"，绝不自动刷新——练习做到一半、表单填到一半
 // 都不许被热更新打断。首次被接管的 controllerchange（原来没有 controller）不是新版本，也不提示。
 try{
  let swControlled=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
   if(!swControlled){swControlled=true;return}
   if(typeof notify==='function')notify('可获得新版本，下次打开或手动刷新后生效。',8000);
  });
 }catch{}
 // D8：首屏申请持久存储，降低离线快照被系统清理的概率；拒绝/不支持都静默（渐进增强，不是依赖）。
 try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().then(()=>{},()=>{})}catch{}
}
