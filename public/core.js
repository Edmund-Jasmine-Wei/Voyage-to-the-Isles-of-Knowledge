'use strict';
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)];
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const h=escapeHTML, uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const clone=o=>JSON.parse(JSON.stringify(o));
const main=$('#app'), modal=$('#modal');
const dateKey=(n=0)=>{let d=new Date(); d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const remaining=c=>c.exam?Math.round((Date.parse(c.exam)-Date.parse(dateKey()))/86400000):99999;
const shortDate=s=>s?Number(s.slice(5,7))+' 月 '+Number(s.slice(-2))+' 日':'未设置';
const deadline=c=>!c.exam?'未设考期':remaining(c)<0?'考试已结束':remaining(c)===0?'今天考试':`距考试 ${remaining(c)} 天`;
const pick=(items,value)=>items.map(([k,v])=>`<option value="${h(k)}" ${String(k)===String(value)?'selected':''}>${h(v)}</option>`).join('');
const types={notes:'课堂笔记',slides:'教材课件',focus:'老师划重点',exam:'历年试卷'};
const goals={60:'先保及格',80:'争取 80 分',90:'冲刺 90 分'};
const modes={mix:'综合练习',blank:'挖空练习',flash:'闪卡背诵',wrong:'错题重练',single:'考点练习',mock:'限时测验',today:'今日复习',type:'按题型练习'};
let state, volatile=false, route=[], practice, toastTimer;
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
async function request(method,url,body,raw=false){
 if(location.protocol==='file:')throw Error('请使用「启动知屿.cmd」打开完整版。');
 const opts={method,headers:{}};
 if(body!==undefined){opts.headers['Content-Type']=raw?'application/octet-stream':'application/json';opts.body=raw?body:JSON.stringify(body)}
 let r;
 try{r=await fetch(url,opts)}
 catch{throw Error('连不上本机服务。请双击「启动知屿.cmd」启动，并保持那个黑色窗口开着（关闭窗口服务就停了），然后刷新页面重试。')}
 let json;try{json=await r.json()}catch{throw Error('服务暂不可用。')}
 if(!r.ok)throw Error(json.error||'服务暂不可用。');return json;
}
const apiGet=url=>request('GET',url);
const apiSend=(method,url,body)=>request(method,url,body===undefined?{}:body);
async function api(url,body,raw=false){
 if(raw)return request('POST',url,body,true);
 return request(body===undefined?'GET':'POST',url,body);
}
async function refresh(){state=await apiGet('/api/workspace');return state}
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
async function initDB(){
 try{
  let ws=await apiGet('/api/workspace');
  if(!ws.courses.length&&!ws.initialized){
   const legacy=await readLegacy();
   if(legacy){
    try{download('知屿-迁移前备份-'+dateKey(),{kind:'zhiyu-backup',version:1,data:legacy})}catch{}
    ws=await api('/api/migrate',legacy);
   }else ws=await api('/api/migrate',initial());
  }
  state=ws;
 }catch{volatile=true;state=initial()}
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
 const pool=ranking(c).filter(p=>!done.has(p.id)&&(!p.track?.ok||p.track.next<=day||days<=1));
 const target=Math.min(Math.max(1,Math.floor(c.minutes/({60:4,80:3,90:2}[c.goal]||3))),Math.max(1,Math.ceil(c.points.length/Math.max(1,Math.min(5,days)))+stats(c).wrong+(c.goal>=90?3:c.goal>=80?1:0)));
 const n=Math.max(done.size,Math.min(target,done.size+pool.length));
 return {n,done:done.size,points:pool.slice(0,n-done.size)};
}
// Practice records are written through the API; the response carries the updated track summary.
async function mark(c,p,ok,attempt,mode,questionId){
 try{
  const r=await api(`/api/courses/${c.id}/review`,{pointId:p.id,questionId:questionId||null,ok,answer:String(attempt??'').slice(0,180),mode});
  p.track=r.track;c.updated=Date.now();c.history.push({point:p.id,day:r.track.day,ok});
 }catch(e){notify(e.message||'学习记录保存失败。',5000)}
}
function navigate(to){
 closeModal();
 if(location.hash==='#'+to)render();else location.hash=to;
}
function sourceOf(c,p){return c.sources.find(s=>s.id===p.sourceId)}
function reference(c,p){
 const s=sourceOf(c,p);
 return `<button class="source-link" data-do="source" data-c="${c.id}" data-p="${p.id}">${ico('file',15)}<span>${h(s?.name||'资料节选')}　${h(s?.pages[p.page]?.label||'')}</span>${ico('right',14)}</button>`
}
function showSource(c,p,s=sourceOf(c,p),page=p?.page||0){
 if(!s)return;
 const pg=s.pages[page], q=p?.quote,idx=q?pg.text.indexOf(q):-1;
 const text=idx<0?h(pg.text):h(pg.text.slice(0,idx))+'<mark>'+h(q)+'</mark>'+h(pg.text.slice(idx+q.length));
 pop(s.name,`<div class="between"><span class="chip">${h(types[s.type])}</span><div class="inline">
 ${iconBtn('prev-page','left','上一页',page?'':'disabled')}<strong>${h(pg.label)}</strong>${iconBtn('next-page','right','下一页',page>=s.pages.length-1?'disabled':'')}</div></div>
 <article class="original">${text}</article>${q&&idx<0&&page===p.page?`<div class="note">考点摘录<br>${h(q)}</div>`:''}`,'wide');
 $('[data-do="prev-page"]').onclick=()=>showSource(c,p,s,page-1);
 $('[data-do="next-page"]').onclick=()=>showSource(c,p,s,page+1);
 modal.querySelector('mark')?.scrollIntoView({block:'center'});
}
function download(name,obj){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
