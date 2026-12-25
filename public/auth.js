'use strict';
// 账户模式登录/注册门（account-system）。index.html 不可新增 script 标签，
// 本文件由 core.js 在判定需要登录时动态注入（ensureAuthScript），样式走 core.js 注入的 auth.css。
// 因此这里只定义函数、不做顶层副作用；铁律：default 模式下本文件根本不会被加载。
let authMode='login';
function renderAuthGate(){
 if(document.querySelector('#auth-gate'))return;
 const header=$('#header'),foot=$('#foot');
 if(header)header.innerHTML='';
 if(foot)foot.innerHTML='';
 if(main)main.innerHTML='';
 if(modal&&modal.close){try{modal.close();modal.innerHTML=''}catch{}}
 const root=document.createElement('div');
 root.id='auth-gate';root.className='ag-root';
 root.innerHTML=`<div class="ag-card">
 <img class="ag-mark" src="assets/logo-mark.png" alt="">
 <h1 class="ag-title">知屿行舟</h1>
 <p class="ag-sub">海上书桌 · 登录后开始</p>
 <div class="ag-tabs"><button type="button" class="ag-tab" id="ag-tab-login">登录</button><button type="button" class="ag-tab" id="ag-tab-register">注册</button></div>
 <form id="auth-form" autocomplete="on">
  <label class="ag-field"><span>用户名</span><input id="ag-name" type="text" maxlength="24" autocomplete="username" placeholder="2–24 个字符"></label>
  <label class="ag-field"><span>密码</span><input id="ag-pass" type="password" maxlength="72" autocomplete="current-password" placeholder="至少 8 位"></label>
  <p class="ag-error" id="ag-error" role="alert" hidden></p>
  <button type="submit" class="ag-submit" id="ag-submit">登录</button>
 </form>
 <p class="ag-note">数据存于本服务器，仅本人可见。口令请妥善保管——没有邮箱找回，忘记即无法取回。</p></div>`;
 document.body.appendChild(root);
 const t1=$('#ag-tab-login'),t2=$('#ag-tab-register'),form=$('#auth-form');
 if(t1)t1.onclick=()=>authSetTab('login');
 if(t2)t2.onclick=()=>authSetTab('register');
 if(form)form.onsubmit=e=>{if(e&&e.preventDefault)e.preventDefault();authSubmit()};
 const name=$('#ag-name');if(name)name.focus?.();
 authSetTab(authMode);
}
function authSetTab(mode){
 authMode=mode==='register'?'register':'login';
 const t1=$('#ag-tab-login'),t2=$('#ag-tab-register'),submit=$('#ag-submit'),pass=$('#ag-pass'),err=$('#ag-error');
 if(t1)t1.className='ag-tab'+(authMode==='login'?' on':'');
 if(t2)t2.className='ag-tab'+(authMode==='register'?' on':'');
 if(submit)submit.textContent=authMode==='register'?'注册':'登录';
 if(pass&&pass.setAttribute)pass.setAttribute('autocomplete',authMode==='register'?'new-password':'current-password');
 if(err)err.hidden=true;
}
async function authSubmit(){
 const submit=$('#ag-submit');
 if(submit&&submit.disabled)return;// 防重复提交
 const name=(($('#ag-name')?.value)||'').trim(),pass=String($('#ag-pass')?.value||''),err=$('#ag-error');
 const fail=m=>{if(err){err.textContent=m;err.hidden=false}};
 if(name.length<2||name.length>24)return fail('用户名需为 2–24 个字符。');
 if(!pass)return fail('请输入密码。');
 if(authMode==='register'&&pass.length<8)return fail('密码至少 8 位。');
 if(err){err.textContent='';err.hidden=true}
 if(submit){submit.disabled=true;submit.textContent=authMode==='register'?'注册中…':'登录中…'}
 try{
  await apiSend('POST','/api/auth/'+authMode,{name,password:pass});
  accountMode=true;
  try{localStorage.setItem('zhiyu.account','1')}catch{}
  location.reload();
 }catch(e){
  // 服务端返回的都是中文说明（错误口令、重名、限流…）；这里不落任何口令。
  fail((e&&e.message)||'操作失败，请稍后重试。');
  if(submit){submit.disabled=false;submit.textContent=authMode==='register'?'注册':'登录'}
 }
}
