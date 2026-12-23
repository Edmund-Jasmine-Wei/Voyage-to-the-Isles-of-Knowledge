'use strict';
function settings(){
 pop('设置与备份',`<div class="stack">
 <form id="profile" class="inline"><label class="field flex">你的称呼<input id="name" value="${h(state.name)}" required maxlength="10"></label><button class="btn soft" style="align-self:end">保存</button></form>
 <h3>个人数据</h3><p class="muted">课程、资料、生成结果和学习记录保存在本机服务（项目 data 文件夹），换一个浏览器访问同一服务数据仍在。定期导出备份可防止误删。${volatile?'<br>当前为临时模式：未连接本机服务，数据只保存在内存中，刷新后会丢失。':''}</p>
 <div class="inline wrapline">${btn('backup','导出备份','download','white small')}${btn('restore','导入备份或课程包','upload','white small')}</div>
 ${state.courses.some(c=>c.sample!=null)?btn('clean','移除示例课及其记录','trash','clear-danger small'):''}
 <h3>模型接入</h3><div class="note">${ai.ai?`当前配置为 ${h(ai.model)}（${h(ai.provider)}）。AI 生成、答疑与出题会把所选资料发送给该服务，可能产生费用；相同资料再次生成会命中缓存，不重复调用。`:'当前使用本地整理和检索，不会产生任何模型请求。需要「AI 生成」、AI 答疑与出题时，请先关闭本机服务，再双击项目内的「接入模型.cmd」。支持 DeepSeek、Ollama 和兼容服务。'}</div>
 <p class="dim">知屿 Web　数据保存在本机服务，资料默认私有，无广告，无需注册。</p></div>`);
 $('#profile').onsubmit=async e=>{
  e.preventDefault();
  try{
   const r=await apiSend('PUT','/api/profile',{name:$('#name').value.trim()||'同学'});
   state.name=r.name;closeModal();render(false);notify('称呼已保存。')
  }catch(err){notify(err.message)}
 };
}
function render(scroll=true){
 clearInterval(timer);closeModal();route=(location.hash.slice(1)||'home').split('/');
 if(route[0]!=='study')practice=null;
 if(route[0]==='study'&&(!practice||practice.c.id!==route[1]))route[0]='course';
 if(route[0]==='course'&&!current())route=['home'];
 const page=route[0];header();
 document.title=(current()?.name||sections[page]||'学习首页')+' · 知屿';
 main.className='wrap '+(page==='home'?'home':'inner');
 main.innerHTML=(volatile?'<div class="note error">未连接本机服务，当前为临时模式，刷新后数据不会保留。请使用「启动知屿.cmd」打开。</div>':'')+
 (page==='course'?courseView(current()):page==='study'?quizView():page==='plan'?plan():page==='shelf'?shelf():page==='wrong'?wrongPage():home());
 if(scroll)window.scrollTo(0,0);
 if(page==='course'&&!volatile)checkGeneration(current());
}
async function removeCourses(cs){
 try{
  for(const c of cs)await apiSend('DELETE','/api/courses/'+c.id);
  state.courses=state.courses.filter(c=>!cs.includes(c));ui.wrongCourse='all';navigate('home');
 }catch(e){notify(e.message,5000)}
}
async function addSampleCourse(i){
 try{
  const s=sampleCourse(i);
  const created=await api('/api/courses',{name:s.name,cover:s.cover,exam:s.exam,goal:s.goal,minutes:s.minutes,sample:i,sources:s.sources,points:s.points,history:s.history});
  state.courses.unshift(created);navigate('course/'+created.id);
 }catch(e){notify(e.message,5000)}
}
document.addEventListener('click',e=>{
 const el=e.target.closest('button[data-do]');if(!el||el.disabled||!state)return;
 const d=el.dataset, action=d.do,c=getCourse(d.c)||current(),p=c?.points.find(p=>p.id===d.p);
 switch(action){
 case 'close':return closeModal();
 case 'settings':return settings();
 case 'home':return navigate('home');
 case 'grid':case 'list':ui.list=action==='list';return render(false);
 case 'new':return courseSettings();
 case 'course-menu':return courseSettings(c);
 case 'remove':return confirmBox('删除课程',`将移除「${h(c.name)}」及全部资料和学习记录。删除后只能通过此前的备份恢复。`,()=>removeCourses([c]),'确认删除',true);
 case 'clean':return confirmBox('移除示例课','将移除示例课程、添加到示例课的资料及其学习记录。原始示例可从共享课库重新添加。',()=>removeCourses(state.courses.filter(c=>c.sample!=null)),'确认移除',true);
 case 'import':return importDialog();
 case 'paste':return importDialog(true);
 case 'add':return importDialog(false,c);
 case 'open':return navigate('course/'+c.id);
 case 'source':return showSource(c,p);
 case 'read':return showSource(c,null,c.sources.find(s=>s.id===d.s));
 case 'panel':ui.panel=d.key;return render(false);
 case 'edit-point':return editPoint(c,p);
 case 'ai':return openTutor(c,p);
 case 'study':return launchStudy(c,d.mode,p);
 case 'study-type':return launchTypeStudy(c,d.type);
 case 'exit':case 'retry':case 'answer':case 'flip':case 'knew':case 'forgot':case 'next':case 'skip':case 'submit':return quizAction(action,d);
 case 'backup':return exportBackup();
 case 'restore':return chooseRestore();
 case 'share':return shareCourse(c);
 case 'sample':return addSampleCourse(+d.i);
 case 'generate':return startGeneration(c);
 case 'gen-cancel':return cancelGeneration(c);
 case 'gen-refresh':return checkGeneration(c);
 case 'gen-rollback':return rollbackGeneration(c);
 }
});
document.addEventListener('input',e=>{
 const el=e.target;
 if(el.id==='sort'){ui.sort=el.value;$('#courseGrid').innerHTML=coursesHTML()}
 if(el.id==='wrongCourse'){ui.wrongCourse=el.value;render(false)}
 if(['find','chapter','scope'].includes(el.id)){ui.scope=$('#scope').value;$('#points').innerHTML=pointList(current(),$('#find').value,$('#chapter').value)}
});
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.id==='fill'&&!e.isComposing&&!e.repeat){e.preventDefault();quizAction('submit',{})}
});
window.addEventListener('hashchange',()=>{ui.panel='points';ui.scope='all';ui.wrongCourse='all';render()});
(async()=>{
 await initDB();render();
 try{ai=await api('/api/status');if(route[0]==='course')render(false)}catch{}
})();
