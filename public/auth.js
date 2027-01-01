'use strict';
// 账户模式登录/注册门（account-system）+ 找回中心（password-recovery 组 3）。
// index.html 不可新增 script 标签，本文件由 core.js 在判定需要登录时动态注入（ensureAuthScript），
// 样式走 core.js 注入的 auth.css。因此这里只定义函数、不做顶层副作用；
// 铁律：default 模式下本文件根本不会被加载。
// 注意：accountMode / authMail / main / modal / $ / h / notify / pop 等都是 core.js 的全局，
// 同一个页面里重复 let 会让两份脚本一起报错，所以这里只声明自己独有的名字。
let authMode='login';
let authNotice='';      // 视图间传递的一次性提示（重置成功跳回登录时带一句）
let authCodes=null;     // 一次性备用码明文：只有注册/找回/重生成的那一瞬拿得到
let authCodesAfter='close';   // 备用码层关掉之后做什么：回登录卡 / 刷新进主界面
let authRoot=null;      // 全屏层挂载点：真实 DOM 与测试沙箱都直接持引用，不回头查选择器
let authLayer=null;     // 备用码弹层挂载点

function authVal(id){return String($('#'+id)?.value||'')}
function authShowError(id,message){const el=$('#'+id);if(el){el.textContent=message;el.hidden=false}}
function authHideError(id){const el=$('#'+id);if(el){el.textContent='';el.hidden=true}}
function authBusy(el,text){if(el){el.disabled=true;el.textContent=text}}
function authDone(html){const el=$('#rc-done');if(!el)return;if(html===undefined){el.hidden=true;el.textContent='';return}el.textContent=html;el.hidden=false}
function authReady(el,text){if(el){el.disabled=false;el.textContent=text}}

// —— 邮件落地页的令牌：#reset?t=xxxx（hash 路由参数，服务端发的就是这个形状）——
function authResetToken(){
 const raw=String(location.hash||'');
 const at=raw.indexOf('?');
 if(at<0||!raw.slice(0,at).endsWith('reset'))return '';
 for(const pair of raw.slice(at+1).split('&')){
  const key=pair.split('=')[0];
  if(key!=='t')continue;
  const value=(pair.split('=')[1]||'').trim();
  // 只认 base64url 的字符集，别把脏东西插进请求体
  return /^[A-Za-z0-9_-]{8,200}$/.test(value)?value:'';
 }
 return '';
}

function renderAuthGate(){
 if(document.querySelector('#auth-gate')&&authRoot)return;
 const header=$('#header'),foot=$('#foot');
 if(header)header.innerHTML='';
 if(foot)foot.innerHTML='';
 // 登录门接管画面：清空并隐藏 #app（<main>），登录门自身作为唯一 main 地标，读屏只读得到登录内容
 if(main){main.innerHTML='';main.hidden=true;}
 if(modal&&modal.close){try{modal.close();modal.innerHTML=''}catch{}}
 if(!authRoot){
  const root=document.createElement('div');
  root.id='auth-gate';root.className='ag-root';root.setAttribute('role','main');
  document.body.appendChild(root);
  authRoot=root;
 }
 authShowStart();
}
/** 换画面只重写挂载点的 innerHTML（真实 DOM 里就是 #auth-gate 本身）。 */
function authCard(){
 const el=authRoot||$('#auth-gate');
 if(!el)return null;
 el.innerHTML='';
 return el;
}
// 落地判据：带 #reset?t= 的邮件链接先进重设页，其余一律进登录卡。
function authShowStart(){
 const token=authResetToken();
 if(token){authRenderReset(token);return}
 authRenderGate();
}
function authRenderGate(){
 const root=authCard();
 if(!root)return;
 document.title=t('登录 · 知屿行舟');
 root.innerHTML=`<div class="ag-card">
 <img class="ag-mark" src="assets/logo-mark.png" alt="">
 <h1 class="ag-title">${h(t('知屿行舟'))}</h1>
 <p class="ag-sub">${h(t('把资料变成考点、练习和复习计划'))}</p>
 <ul class="ag-points">
  <li>${h(t('导入 PDF、讲义和笔记，拆成能回到原文的考点与练习'))}</li>
  <li>${h(t('AI 讲解答疑与出题，答案与结论尽量附回原文出处'))}</li>
  <li>${h(t('错题、复习计划与课程包都在个人空间，可随时导出备份'))}</li>
 </ul>
 ${authNotice?`<p class="ag-banner" role="status" id="ag-notice">${h(t(authNotice))}</p>`:''}
 ${typeof offlineSnapshot!=='undefined'&&offlineSnapshot?`<p class="ag-banner" role="status">${h(t('当前处于离线状态：登录、注册与找回密码需联网后使用。'))}</p>`:''}
 <div class="ag-tabs" role="tablist" aria-label="${h(t('登录或注册'))}"><button type="button" role="tab" class="ag-tab" id="ag-tab-login" aria-controls="ag-panel" aria-selected="true">${h(t('登录'))}</button><button type="button" role="tab" class="ag-tab" id="ag-tab-register" aria-controls="ag-panel" aria-selected="false" tabindex="-1">${h(t('注册'))}</button></div>
 <div id="ag-panel" role="tabpanel" aria-labelledby="ag-tab-login">
 <form id="auth-form" autocomplete="on">
  <label class="ag-field"><span>${h(t('用户名'))}</span><input id="ag-name" type="text" maxlength="24" autocomplete="username" placeholder="${h(t('2–24 个字符'))}"></label>
  <label class="ag-field"><span>${h(t('密码'))}</span><input id="ag-pass" type="password" maxlength="72" autocomplete="current-password" placeholder="${h(t('至少 8 位'))}"></label>
  <label class="ag-field" id="ag-pass2-row" hidden><span>${h(t('确认密码'))}</span><input id="ag-pass2" type="password" maxlength="72" autocomplete="new-password" placeholder="${h(t('再输一遍'))}"></label>
  <label class="ag-field ag-mail-row" id="ag-mail-row"><span>${h(t('找回邮箱'))}<span class="ag-opt">${h(t('选填'))}</span></span><input id="ag-mail" type="email" maxlength="254" autocomplete="email" placeholder="${h(t('忘记密码时发重置链接到这里'))}"></label>
  <label class="ag-show"><input type="checkbox" id="ag-pass-show">${h(t('显示密码'))}</label>
  <p class="ag-error" id="ag-error" role="alert" hidden></p>
  <button type="submit" class="ag-submit" id="ag-submit">${h(t('登录'))}</button>
 </form>
 </div>
 <p class="ag-guest"><button type="button" class="ag-ghost" id="ag-guest">${h(t('先以游客身份体验'))}</button></p>
 <p class="ag-links"><button type="button" class="ag-link" id="ag-forget">${h(t('忘记密码？'))}</button><a class="ag-link" href="privacy.html" target="_blank" rel="noopener">${h(t('隐私与数据说明'))}</a></p>
 <p class="ag-note">${h(t('数据存于本服务器，账户之间相互隔离。忘记口令可用备用码重设{extra}。',{extra:authMail?t('，也可让服务器发一封重置邮件'):''}))}</p></div>`;
 const t1=$('#ag-tab-login'),t2=$('#ag-tab-register'),form=$('#auth-form');
 if(t1)t1.onclick=()=>authSetTab('login');
 if(t2)t2.onclick=()=>authSetTab('register');
 // 页签键盘协议：← → 切换并移动焦点，Home / End 到首尾
 const tabKeys=e=>{let to='';if(e.key==='ArrowRight'||e.key==='ArrowLeft')to=authMode==='login'?'register':'login';else if(e.key==='Home')to='login';else if(e.key==='End')to='register';if(!to)return;e.preventDefault();authSetTab(to);const el=$('#ag-tab-'+to);if(el)el.focus();};
 if(t1)t1.addEventListener('keydown',tabKeys);
 if(t2)t2.addEventListener('keydown',tabKeys);
 if(form)form.onsubmit=e=>{if(e&&e.preventDefault)e.preventDefault();authSubmit()};
 const forget=$('#ag-forget');if(forget)forget.onclick=()=>authRenderRecover();
 const guest=$('#ag-guest');if(guest)guest.onclick=()=>{if(typeof startGuestMode==='function')startGuestMode();};
 const show=$('#ag-pass-show');
 if(show)show.onchange=()=>{const type=show.checked?'text':'password';for(const id of ['ag-pass','ag-pass2']){const el=$('#'+id);if(el)el.type=type}};
 const name=$('#ag-name');if(name)name.focus?.();
 authNotice='';
 authSetTab(authMode);
}
function authSetTab(mode){
 authMode=mode==='register'?'register':'login';
 const t1=$('#ag-tab-login'),t2=$('#ag-tab-register'),submit=$('#ag-submit'),pass=$('#ag-pass'),err=$('#ag-error');
 if(t1){t1.className='ag-tab'+(authMode==='login'?' on':'');t1.setAttribute('aria-selected',authMode==='login'?'true':'false');t1.tabIndex=authMode==='login'?0:-1}
 if(t2){t2.className='ag-tab'+(authMode==='register'?' on':'');t2.setAttribute('aria-selected',authMode==='register'?'true':'false');t2.tabIndex=authMode==='register'?0:-1}
 const pnl=$('#ag-panel');if(pnl)pnl.setAttribute('aria-labelledby',authMode==='register'?'ag-tab-register':'ag-tab-login');
 if(submit)submit.textContent=authMode==='register'?t('注册'):t('登录');
 if(pass&&pass.setAttribute)pass.setAttribute('autocomplete',authMode==='register'?'new-password':'current-password');
 const mrow=$('#ag-mail-row');if(mrow)mrow.hidden=authMode!=='register';// 邮箱只在注册时采集
 const p2row=$('#ag-pass2-row');if(p2row)p2row.hidden=authMode!=='register';
 const p2=$('#ag-pass2');if(p2&&authMode!=='register')p2.value='';
 if(err)err.hidden=true;
}
async function authSubmit(){
 const submit=$('#ag-submit');
 if(submit&&submit.disabled)return;// 防重复提交
 const name=(($('#ag-name')?.value)||'').trim(),pass=String($('#ag-pass')?.value||''),err=$('#ag-error');
 const fail=m=>{if(err){err.textContent=m;err.hidden=false}};
 // 离线禁用面（tasks 3.4）：断网时登录/注册即时给中文原因，不发请求；本机记录仍在，联网自动补传。
 if(typeof offlineSnapshot!=='undefined'&&offlineSnapshot)return fail(t('当前离线，登录与注册需联网后使用；已排队的记录仍在本机，联网后自动补传。'));
 if(name.length<2||name.length>24)return fail(t('用户名需为 2–24 个字符。'));
 if(!pass)return fail(t('请输入密码。'));
 if(authMode==='register'&&pass.length<8)return fail(t('密码至少 8 位。'));
 if(authMode==='register'&&pass!==String($('#ag-pass2')?.value||''))return fail(t('两次输入的密码不一致。'));
 if(err){err.textContent='';err.hidden=true}
 if(submit){submit.disabled=true;submit.textContent=authMode==='register'?t('注册中…'):t('登录中…')}
 try{
  const body={name,password:pass};
  if(authMode==='register'){const m=(($('#ag-mail')?.value)||'').trim();if(m)body.mail=m;}
  const r=await apiSend('POST','/api/auth/'+authMode,body);
  accountMode=true;
  try{localStorage.setItem('zhiyu.account','1')}catch{}
  const codes=Array.isArray(r&&r.codes)?r.codes:[];
  // 注册即发一套备用码：先让用户看完/存好，再刷新进主界面（刷新后服务端不再重复返回）
  if(authMode==='register'&&codes.length){
   authCodes=codes;authCodesAfter='reload';authNotice='';
   authRenderCodes();
   return;
  }
  location.reload();
 }catch(e){
  // 服务端返回的都是中文说明（错误口令、重名、限流…）；这里不落任何口令。
  fail((e&&e.message)||t('操作失败，请稍后重试。'));
  if(submit){submit.disabled=false;submit.textContent=authMode==='register'?t('注册'):t('登录')}
 }
}

// ——————————————————————————————————————————— 找回中心（备用码恒在，邮件按开关显隐）

const authForgotMessage='若该用户名存在，重置邮件已发出，30 分钟内有效。请检查收件箱与垃圾箱。';

function authRenderRecover(){
 const root=authCard();
 if(!root)return;
 document.title=t('找回账户 · 知屿行舟');
 root.innerHTML=`<div class="ag-card">
 <img class="ag-mark" src="assets/logo-mark.png" alt="">
 <h1 class="ag-title">${h(t('找回账户'))}</h1>
 <p class="ag-sub">${h(t('用户名 + 备用码 + 新密码'))}</p>
 <form id="recover-form">
  <label class="ag-field"><span>${h(t('用户名'))}</span><input id="rc-name" type="text" maxlength="24" autocomplete="username" placeholder="${h(t('注册时用的名字'))}"></label>
  <label class="ag-field"><span>${h(t('备用码'))}</span><input id="rc-code" type="text" maxlength="24" autocomplete="off" spellcheck="false" placeholder="${h(t('XXXX-XXXX'))}"></label>
  <label class="ag-field"><span>${h(t('新密码'))}</span><input id="rc-pass" type="password" maxlength="72" autocomplete="new-password" placeholder="${h(t('至少 8 位'))}"></label>
  <p class="ag-error" id="rc-error" role="alert" hidden></p>
  <button type="submit" class="ag-submit" id="rc-submit">${h(t('用备用码重设'))}</button>
 </form>
 <p class="ag-done" role="status" id="rc-done" hidden></p>
 ${authMail?`<div class="ag-mail">
  <p class="ag-mail-head">${t('备用码不在手边？向该账户{mail}发一封重置链接',{mail:'<b>'+h(t('注册时绑定的邮箱'))+'</b>'})}</p>
  <label class="ag-field"><span>${h(t('用户名'))}</span><input id="rc-mail-name" type="text" maxlength="24" autocomplete="username" placeholder="${h(t('要找回的账户名'))}"></label>
  <button type="button" class="ag-ghost" id="rc-mail-btn">${h(t('发送重置邮件到绑定邮箱'))}</button>
 </div>`:''}
 <p class="ag-note">${h(t('备用码一次一个、用掉即整套换发；重设成功后原来的登录状态会全部退出。'))}</p>
 <p class="ag-links"><button type="button" class="ag-link" id="rc-back">${h(t('返回登录'))}</button></p></div>`;
 const form=$('#recover-form');
 if(form)form.onsubmit=e=>{if(e&&e.preventDefault)e.preventDefault();authRecoverSubmit()};
 const back=$('#rc-back');if(back)back.onclick=()=>authRenderGate();
 const send=$('#rc-mail-btn');
 if(send)send.onclick=()=>authForgot();
 const name=$('#rc-name');if(name)name.focus?.();
}
async function authRecoverSubmit(){
 const submit=$('#rc-submit');
 if(submit&&submit.disabled)return;
 const name=authVal('rc-name').trim(),code=authVal('rc-code'),pass=authVal('rc-pass');
 if(name.length<2||name.length>24)return authShowError('rc-error',t('用户名需为 2–24 个字符。'));
 if(!code.trim())return authShowError('rc-error',t('请输入备用码。'));
 if(pass.length<8)return authShowError('rc-error',t('密码至少 8 位。'));
 authHideError('rc-error');authDone();
 authBusy(submit,t('重设中…'));
 try{
  const r=await apiSend('POST','/api/auth/recover',{name,code,password:pass});
  const codes=Array.isArray(r&&r.codes)?r.codes:[];
  // 服务端把新一套随响应发下来，此后任何接口都不再返回——这里必须当场展示并可下载
  authCodes=codes;authCodesAfter='login';
  if(codes.length){authRenderCodes();return}
  authNotice='密码已重设，请用新密码登录。';
  authRenderGate();
 }catch(e){
  authShowError('rc-error',(e&&e.message)||t('重设失败，请核对备用码后重试。'));
  authReady(submit,t('用备用码重设'));
 }
}
async function authForgot(){
 const btn=$('#rc-mail-btn');
 if(btn&&btn.disabled)return;
 const name=authVal('rc-mail-name').trim();
 if(name.length<2||name.length>24)return authShowError('rc-error',t('请填写要找回的用户名（2–24 个字符）。'));
 authHideError('rc-error');authDone();
 authBusy(btn,t('发送中…'));
 try{
  // 只发 {name}：收件地址由服务端取该账户绑定的邮箱，申请人无从指定，杜绝邮箱劫持
  const r=await apiSend('POST','/api/auth/forgot',{name});
  authDone(t((r&&r.message)||authForgotMessage));
  authReady(btn,t('已发送，可再发一次'));
 }catch(e){
  authShowError('rc-error',(e&&e.message)||t('发送失败，请稍后重试。'));
  authReady(btn,t('发送重置邮件'));
 }
}

// ————————————————————————————————— 邮件链接落地页（#reset?t=）

function authRenderReset(token){
 const root=authCard();
 if(!root)return;
 document.title=t('重设密码 · 知屿行舟');
 root.innerHTML=`<div class="ag-card">
 <img class="ag-mark" src="assets/logo-mark.png" alt="">
 <h1 class="ag-title">${h(t('重设密码'))}</h1>
 <p class="ag-sub">${h(t('邮件链接 · 30 分钟内有效'))}</p>
 <form id="reset-form">
  <label class="ag-field"><span>${h(t('新密码'))}</span><input id="rs-pass" type="password" maxlength="72" autocomplete="new-password" placeholder="${h(t('至少 8 位'))}"></label>
  <label class="ag-field"><span>${h(t('确认新密码'))}</span><input id="rs-pass2" type="password" maxlength="72" autocomplete="new-password" placeholder="${h(t('再输一遍'))}"></label>
  <p class="ag-error" id="rs-error" role="alert" hidden></p>
  <button type="submit" class="ag-submit" id="rs-submit">${h(t('重设密码'))}</button>
 </form>
 <p class="ag-note">${h(t('重设成功后，这台设备与其他设备上的登录状态都会退出，需要重新登录。'))}</p></div>`;
 const form=$('#reset-form');
 if(form)form.onsubmit=e=>{if(e&&e.preventDefault)e.preventDefault();authResetSubmit(token)};
 const pass=$('#rs-pass');if(pass)pass.focus?.();
}
async function authResetSubmit(token){
 const submit=$('#rs-submit');
 if(submit&&submit.disabled)return;
 const pass=authVal('rs-pass'),again=authVal('rs-pass2');
 if(pass.length<8)return authShowError('rs-error',t('密码至少 8 位。'));
 if(pass!==again)return authShowError('rs-error',t('两次输入的密码不一致。'));
 authHideError('rs-error');
 authBusy(submit,t('重设中…'));
 try{
  await apiSend('POST','/api/auth/reset',{token,password:pass});
  authCodes=null;
  // 令牌已随这次重设烧掉，地址栏不该再留着它（replaceState 不触发路由）
  try{history.replaceState(null,'','#home')}catch{}
  authNotice='密码已重设，请用新密码登录。';
  authRenderGate();
 }catch(e){
  authShowError('rs-error',(e&&e.message)||t('重设失败，请重新申请一封重置邮件。'));
  authReady(submit,t('重设密码'));
 }
}

// ——————————————————————————————————————————— 备用码展示层（只此一次）

function authCodesText(codes){
 const name=(state&&state.name)||t('我的账户');
 return [t('知屿行舟 备用码 · {name}',{name}),
  t('生成时间：{time}',{time:new Date().toLocaleString()}),
  '',
  t('每个备用码只能用一次；用掉任意一个，整套五个立刻作废并换发新的一套。'),
  t('拿着这份文件的人可以直接重设这个账户的密码——请像保管口令一样保管它。'),
  '',
  ...(Array.isArray(codes)?codes:[]).map(c=>'　　'+c),
  ''].join('\n');
}
function authRenderCodes(){
 const codes=Array.isArray(authCodes)?authCodes:[];
 if(!codes.length){authCodesClosed();return}
 if(authLayer){try{authLayer.remove()}catch{}}
 const layer=document.createElement('div');
 layer.id='auth-codes';layer.className='ag-root ag-layer';
 layer.innerHTML=`<div class="ag-card">
 <h2 class="ag-title ag-codes-title">${h(t('备用码'))}</h2>
 <p class="ag-sub">${h(t('只显示这一次'))}</p>
 <ul class="ag-codes">${codes.map(c=>`<li>${h(c)}</li>`).join('')}</ul>
 <div class="ag-row"><button type="button" class="ag-ghost" id="ac-download">${h(t('下载文本'))}</button></div>
 <button type="button" class="ag-submit" id="ac-close">${h(t('我已保存'))}</button>
 <p class="ag-note">${h(t('这五个码是忘记口令时唯一零依赖的出路。下载后请放进你自己的保险处（密码管理器、抽屉里的纸条）；服务器只留它们的哈希，丢了谁也查不出来。'))}</p></div>`;
 document.body.appendChild(layer);
 authLayer=layer;
 const dl=$('#ac-download');
 if(dl)dl.onclick=()=>authDownloadText(t('知屿行舟-备用码.txt'),authCodesText(codes));
 const close=$('#ac-close');
 if(close)close.onclick=()=>authCodesClosed();
}
function authCodesClosed(){
 if(authLayer){try{authLayer.remove()}catch{}}
 authLayer=null;
 authCodes=null;
 const after=authCodesAfter;
 authCodesAfter='close';
 if(after==='reload'){location.reload();return}
 if(after==='login'){authNotice='密码已重设，请用新密码登录。';authRenderGate();return}
 // 登录态里重生成：层收掉就回到原画面，不去动登录卡
 if(after==='none'){notify('备用码已换新一套，请收好刚才那份。');return}
 authRenderGate();
}
function authDownloadText(filename,text){
 try{
  const blob=new Blob([text],{type:'text/plain;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(()=>{try{URL.revokeObjectURL(url)}catch{};try{a.remove()}catch{}},1000);
  notify('备用码已下载，请立刻收好。');
 }catch{
  notify('下载失败，请照屏幕手抄一份再收好。',5000);
 }
}

// ————————————————————— 主界面里的入口：设置/侧栏“备用码”（登录后重新生成）

const authCodesEndpoint='/api/auth/codes';
function authOpenCodes(){
 const unbound=t('未绑定');
 pop('备用码',`<div class="stack">
 <p class="muted">${h(t('备用码是忘记口令时的第二条出路：在登录页点「忘记密码」，用「用户名 + 备用码 + 新密码」当场重设。每个码只能用一次，用掉即整套换发。'))}</p>
 <div class="inline wrapline">${btn('codes-regen','重新生成备用码','lock','white small')}</div>
 <p class="dim">${h(t('重新生成会让手上这一套立刻失效；新码只显示一次，请当场下载或抄存。'))}</p>
 ${authMail?`<hr class="ag-sep">
 <p class="muted">${h(t('重置邮箱：忘记密码时，服务器只往这个地址发重置链接（不能临时填别人的，防劫持）。'))}</p>
 <label class="ag-field"><span>${h(t('当前绑定'))}</span><input id="ac-mail" type="email" maxlength="254" placeholder="${h(unbound)}" value="${h(authEmail||'')}"></label>
 <div class="inline wrapline">${btn('codes-mail-save','保存邮箱','check','white small')}${authEmail?btn('codes-mail-clear','解除绑定','close','white small'):''}</div>`:''}</div>`,'compact');
 const b=$('[data-do="codes-regen"]');
 if(b)b.onclick=()=>authRegenCodes();
 const save=$('[data-do="codes-mail-save"]');
 if(save)save.onclick=()=>authSaveEmail(authVal('ac-mail').trim());
 const clr=$('[data-do="codes-mail-clear"]');
 if(clr)clr.onclick=()=>authSaveEmail('');
}
async function authSaveEmail(mail){
 if(mail&&mail.indexOf('@')<0)return notify('邮箱格式不正确。',4000);
 try{
  await apiSend('POST','/api/auth/email',{mail});
  authEmail=mail;closeModal();
  notify(mail?t('已绑定找回邮箱。'):t('已解除邮箱绑定。'));
 }catch(e){notify((e&&e.message)||t('保存失败，请稍后重试。'),5000)}
}
async function authRegenCodes(){
 try{
  const r=await apiSend('POST',authCodesEndpoint,{});
  const codes=Array.isArray(r&&r.codes)?r.codes:[];
  closeModal();
  if(!codes.length){notify('服务器没有返回备用码，请稍后重试。',5000);return}
  authCodes=codes;authCodesAfter='none';
  authRenderCodes();
 }catch(e){
  notify((e&&e.message)||t('重新生成失败，请稍后重试。'),5000);
 }
}
