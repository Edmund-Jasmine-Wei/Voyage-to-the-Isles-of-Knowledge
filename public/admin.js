'use strict';
(() => {
 const root=document.getElementById('admin-root');
 const toastEl=document.getElementById('adm-toast');
 const themeKey='zhiyu.theme';
 const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 let me=null;
 let overview=null;
 let busy=false;
 let toastTimer=null;

 function applyTheme(){
  const theme=localStorage.getItem(themeKey)==='dark'?'dark':'light';
  document.documentElement.dataset.theme=theme;
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.content=theme==='dark'?'#0e1c26':'#f7f5ef';
 }
 function toggleTheme(){
  const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  try{localStorage.setItem(themeKey,next)}catch{}
  applyTheme();
 }
 function toast(message,ms=2600){
  toastEl.textContent=message;
  toastEl.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{toastEl.hidden=true},ms);
 }
 async function api(path,{method='GET',body}={}){
  const opts={method,credentials:'same-origin',headers:{'Accept-Language':'zh-CN'}};
  if(body!==undefined){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body)}
  const response=await fetch(path,opts);
  const text=await response.text();
  let data=null;
  try{data=text?JSON.parse(text):null}catch{}
  if(!response.ok){
   const error=new Error((data&&data.error)||`请求失败（${response.status}）`);
   error.status=response.status;error.data=data;
   throw error;
  }
  return data;
 }
 function setRoot(html){
  root.innerHTML=html;
  root.focus({preventScroll:true});
 }
 function stateView(eyebrow,title,message,actions=''){
  setRoot(`<div class="adm-state"><div class="adm-state-inner">
   <p class="adm-eyebrow">${esc(eyebrow)}</p>
   <h1>${esc(title)}</h1>
   <p>${esc(message)}</p>
   <div class="adm-actions">${actions}</div>
  </div></div>`);
 }
 function renderUnavailable(message){
  stateView('管理后台','账户模式未开启',message,'<a class="adm-btn primary" href="/">返回知屿行舟</a>');
 }
 function renderDenied(name){
  stateView('访问受限','这个账号没有管理权限',
   `当前登录：${name}。管理后台只对管理员开放。`,
   '<button type="button" class="adm-btn primary" id="adm-switch">退出并切换账号</button><a class="adm-btn" href="/">返回学习</a>');
  document.getElementById('adm-switch').addEventListener('click',switchAccount);
 }
 function renderFatal(message){
  stateView('暂时无法打开','管理后台没有响应',message,
   '<button type="button" class="adm-btn primary" id="adm-retry">重新检查</button><a class="adm-btn" href="/">返回学习</a>');
  document.getElementById('adm-retry').addEventListener('click',boot);
 }
 function renderLogin(notice=''){
  document.title='管理后台登录 · 知屿行舟';
  setRoot(`<div class="adm-login-wrap"><section class="adm-login" aria-labelledby="adm-login-title">
   <img class="adm-mark" src="assets/logo-mark.png" alt="">
   <p class="adm-eyebrow">站点管理</p>
   <h1 id="adm-login-title">管理后台</h1>
   <p class="adm-login-sub">请使用管理员账户登录。普通账户无法进入后台。</p>
   <form class="adm-form" id="adm-login-form" autocomplete="on">
    <label class="adm-field"><span>用户名</span><input class="adm-input" id="adm-name" name="username" type="text" maxlength="24" autocomplete="username" required></label>
    <label class="adm-field"><span>密码</span><input class="adm-input" id="adm-password" name="password" type="password" maxlength="72" autocomplete="current-password" required></label>
    <p class="adm-error" id="adm-login-error" role="alert" ${notice?'':'hidden'}>${esc(notice)}</p>
    <button class="adm-btn primary block" type="submit" id="adm-login-submit">登录管理后台</button>
   </form>
   <p class="adm-login-links"><a href="/">返回知屿行舟</a><span>仅管理员可进入</span></p>
   <p class="adm-note">登录状态与学习站点共用一个安全会话；离开公共电脑前请退出登录。</p>
  </section></div>`);
  const form=document.getElementById('adm-login-form');
  const error=document.getElementById('adm-login-error');
  const submit=document.getElementById('adm-login-submit');
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(submit.disabled)return;
   const name=document.getElementById('adm-name').value.trim();
   const password=document.getElementById('adm-password').value;
   if(!name||!password){error.textContent='请填写用户名和密码。';error.hidden=false;return}
   submit.disabled=true;submit.textContent='正在登录…';error.hidden=true;
   try{
    await api('/api/auth/login',{method:'POST',body:{name,password}});
    await boot();
   }catch(err){
    error.textContent=err.message||'登录失败，请稍后再试。';error.hidden=false;
    submit.disabled=false;submit.textContent='登录管理后台';
   }
  });
  const nameInput=document.getElementById('adm-name');
  if(nameInput)nameInput.focus();
 }
 async function switchAccount(){
  try{await api('/api/auth/logout',{method:'POST',body:{}})}catch{}
  renderLogin();
 }
 function firstChar(name){
  return Array.from(String(name||'?'))[0]||'?';
 }
 function formatBytes(n){
  n=Number(n)||0;
  if(n<1024)return n+' B';
  if(n<1024*1024)return (n/1024).toFixed(1)+' KB';
  if(n<1024*1024*1024)return (n/1024/1024).toFixed(1)+' MB';
  return (n/1024/1024/1024).toFixed(2)+' GB';
 }
 function formatTime(value){
  return String(value||'未知').replace('T',' ').replace(/\.\d+$/,'');
 }
 function formatUptime(seconds){
  let total=Math.max(0,Number(seconds)||0);
  const days=Math.floor(total/86400);total-=days*86400;
  const hours=Math.floor(total/3600);total-=hours*3600;
  const minutes=Math.floor(total/60);
  if(days)return `${days} 天 ${hours} 小时`;
  if(hours)return `${hours} 小时 ${minutes} 分`;
  return `${Math.max(1,minutes)} 分钟`;
 }
 function renderDashboard(){
  document.title='管理后台 · 知屿行舟';
  const data=overview;
  const stats=[
   ['账户总数',esc(data.accounts),'个'],
   ['可用管理员',esc(data.admins),'位'],
   ['活跃会话',esc(data.activeSessions),'个'],
   ['已停用账户',esc(data.disabled),'个'],
   ['用户数据占用',esc(formatBytes(data.storage)),''],
   ['服务已运行',esc(formatUptime(data.uptimeSeconds)),'']
  ].map(([label,value,unit])=>`<div class="adm-stat"><dt>${label}</dt><dd>${value}${unit?` <small>${unit}</small>`:''}</dd></div>`).join('');
  const rows=data.users.length?data.users.map(user=>{
   const roleBadge=user.role==='admin'?'<span class="adm-badge">管理员</span>':'';
   const disabledBadge=user.disabled?'<span class="adm-badge off">已停用</span>':'';
   const selfBadge=user.self?'<span class="adm-badge self">当前账号</span>':'';
   const actions=user.self
    ? '<span class="adm-hint">这是当前登录账号，不能在这里停用或降级。</span>'
    : `<button type="button" class="adm-btn small" data-act="role" data-id="${esc(user.id)}" data-value="${user.role==='admin'?'0':'1'}">${user.role==='admin'?'取消管理员':'设为管理员'}</button>
       <button type="button" class="adm-btn small ${user.disabled?'':'danger'}" data-act="disable" data-id="${esc(user.id)}" data-value="${user.disabled?'0':'1'}">${user.disabled?'恢复账号':'停用账号'}</button>
       <button type="button" class="adm-btn small" data-act="logout" data-id="${esc(user.id)}" ${user.sessions>0?'':'disabled'}>强制下线</button>`;
   return `<article class="adm-user${user.self?' is-self':''}">
    <div class="adm-avatar" aria-hidden="true">${esc(firstChar(user.name))}</div>
    <div class="adm-user-main">
     <div class="adm-user-name">${esc(user.name)}${roleBadge}${disabledBadge}${selfBadge}</div>
     <div class="adm-user-meta"><span>注册于 <b>${esc(formatTime(user.created))}</b></span><span>邮箱 <b>${user.email?esc(user.email):'未绑定'}</b></span></div>
    </div>
    <dl class="adm-user-stats">
     <div><dt>身份</dt><dd>${user.role==='admin'?'管理员':'成员'}</dd></div>
     <div><dt>活跃会话</dt><dd>${esc(user.sessions)}</dd></div>
     <div><dt>资料空间</dt><dd>${esc(formatBytes(user.storage))}</dd></div>
    </dl>
    <div class="adm-user-actions">${actions}</div>
   </article>`;
  }).join(''):'<div class="adm-empty">还没有账户。第一个注册的账户会成为管理员。</div>';
  setRoot(`<section class="adm-hero">
   <div><p class="adm-eyebrow">站点管理</p><h1>管理后台</h1><p class="adm-sub">查看账户、会话与空间使用情况，管理账号权限和登录状态。操作会立即生效。</p></div>
   <div class="adm-actions"><button type="button" class="adm-btn" id="adm-refresh">刷新</button><a class="adm-btn" href="/">返回学习</a><button type="button" class="adm-btn" id="adm-logout">退出登录</button></div>
  </section>
  <dl class="adm-stat-grid">${stats}</dl>
  <p class="adm-status">
   <span><i class="adm-dot ${data.registration?'on':'off'}"></i>开放注册 ${data.registration?'已开启':'未开启'}</span>
   <span><i class="adm-dot ${data.mail?'on':'off'}"></i>邮件找回 ${data.mail?'可用':'未配置'}</span>
   <span>账户库 ${esc(formatBytes(data.accountsDb))}</span>
   <span>服务器时间 ${esc(formatTime(data.serverTime))}</span>
  </p>
  <div class="adm-section-head"><h2>账户</h2><p>共 ${esc(data.accounts)} 个账户</p></div>
  <div class="adm-users">${rows}</div>`);
  document.getElementById('adm-refresh').addEventListener('click',()=>loadOverview(true));
  document.getElementById('adm-logout').addEventListener('click',switchAccount);
  root.querySelectorAll('[data-act]').forEach(button=>{
   button.addEventListener('click',()=>runAction(button));
  });
 }
 async function loadOverview(showToast=false){
  try{
   overview=await api('/api/admin/overview');
   renderDashboard();
   if(showToast)toast('已刷新账户信息。');
  }catch(err){
   if(err.status===401){renderLogin('登录已过期，请重新登录。');return}
   if(err.status===403){await boot();return}
   renderFatal(err.message||'无法读取后台数据。');
  }
 }
 async function runAction(button){
  if(busy)return;
  const {act,id,value}=button.dataset;
  const user=overview&&overview.users.find(row=>row.id===id);
  if(!user)return;
  const name=user.name;
  let path,body,confirmText;
  if(act==='role'){
   const makeAdmin=value==='1';
   path=`/api/admin/users/${encodeURIComponent(id)}/role`;
   body={admin:makeAdmin};
   confirmText=makeAdmin?`把「${name}」设为管理员？对方将能进入管理后台并管理其他账户。`:`取消「${name}」的管理员身份？`;
  }else if(act==='disable'){
   const disable=value==='1';
   path=`/api/admin/users/${encodeURIComponent(id)}/disable`;
   body={disabled:disable};
   confirmText=disable?`停用「${name}」？该账号会立即退出所有设备，恢复后才能再次登录。`:`恢复「${name}」的登录权限？`;
  }else{
   path=`/api/admin/users/${encodeURIComponent(id)}/logout`;
   body={};
   confirmText=`让「${name}」在所有设备下线？`;
  }
  if(!confirm(confirmText))return;
  busy=true;
  button.disabled=true;
  try{
   await api(path,{method:'POST',body});
   toast(act==='role'?(body.admin?'已设为管理员。':'已取消管理员身份。'):act==='disable'?(body.disabled?'账号已停用。':'账号已恢复。'):'已强制下线。');
   if(id===me.id&&act==='logout'){await boot();return}
   await loadOverview(false);
  }catch(err){
   if(err.status===401){renderLogin('登录已过期，请重新登录。');return}
   if(err.status===403){await boot();return}
   toast(err.message||'操作没有完成。');
  }finally{
   busy=false;
   if(button.isConnected)button.disabled=false;
  }
 }
 async function boot(){
  root.innerHTML='<div class="adm-loading" role="status">正在检查登录状态…</div>';
  try{
   me=await api('/api/auth/me');
   if(me.account!==true){renderUnavailable('管理后台仅在账户模式下开放。');return}
   if(me.admin!==true){renderDenied(me.name);return}
   await loadOverview();
  }catch(err){
   if(err.status===401){renderLogin();return}
   renderFatal(err.message||'无法连接服务器。');
  }
 }
 applyTheme();
 document.getElementById('adm-theme').addEventListener('click',toggleTheme);
 boot();
})();
