'use strict';
// AI generation panel: trigger, poll progress, cancel and rollback.
let genPoll=null, genJob=null;
const genStatus={none:'尚未生成',pending:'排队中',running:'生成中',paused:'已暂停',done:'已完成',failed:'生成失败',cancelled:'已取消'};
function genPanelContent(c,job){
 if(!job||job.status==='none')return '';
 const active=job.status==='pending'||job.status==='running';
 const pct=job.totalSteps?Math.round(100*job.doneSteps/job.totalSteps):0;
 let status='',cls='note';
 if(active)status=job.currentLabel||t(genStatus[job.status]||'正在生成');
 else if(job.status==='done'){
  status=job.cached?t('已完成：资料与模型未变化，全部复用缓存，没有产生新的模型请求。')
   :t('已完成：{n} 个章节的知识点、题库与闪卡已保存。',{n:job.chaptersTotal});
 }else if(job.status==='failed'){status=job.error||t('生成失败，请检查模型配置后重试。');cls='note error'}
 // paused 是后端在缺模型时留下的可恢复状态，不是失败，也不该长得像失败。
 else if(job.status==='paused')status=job.error||t('未接入模型，任务已暂停。接入模型并重启服务后会自动继续。');
 else if(job.status==='cancelled')status=t('已取消。已完成的步骤会保留，可重新生成继续。');
 const meta=[t('模型 {m}',{m:job.model||t('未记录')}),job.modelCalls?t('已调用模型 {n} 次',{n:job.modelCalls}):'',job.rejectedCount?t('{n} 条未通过校验被丢弃',{n:job.rejectedCount}):''].filter(Boolean).join('　·　');
 return `<div class="between"><strong class="inline">${ico('ai',18)} ${h(t('AI 生成'))}</strong><span class="chip ${job.status==='failed'?'red':job.status==='done'?'':'gray'}">${h(t(genStatus[job.status]||job.status))}</span></div>
 <div class="${cls}">${h(status)}${job.status==='done'&&job.error?'<br>'+h(job.error):''}</div>
 <div class="dim">${h(t('AI 生成的内容可能出错，请对照原文核查。'))}</div>
 ${active||job.status==='done'?`<div class="progress-label between"><span>${job.chaptersTotal?h(t('章节 {done} / {total}',{done:job.chaptersDone,total:job.chaptersTotal})):h(t('正在阅读资料并建立知识体系'))}</span><b>${job.doneSteps} / ${job.totalSteps} ${h(t('步'))}</b></div>${progress(pct)}`:''}
 <div class="dim">${h(meta)}</div>
 <div class="actions">${active?btn('gen-cancel','取消生成','close','white small',`data-c="${c.id}"`):''}
 ${job.status==='failed'||job.status==='cancelled'?btn('generate','重新生成','ai','primary small',`data-c="${c.id}"`):''}
 ${job.status==='paused'?btn('model-guide','查看接入方法','ai','white small'):''}
 ${job.hasPreviousVersion?btn('gen-rollback','回退到上一版 AI 内容','flip','white small',`data-c="${c.id}"`):''}
 ${btn('gen-refresh','刷新进度','flip','white small',`data-c="${c.id}"`)}</div>`;
}
function renderGenPanel(c){
 const host=$('#gen-panel');if(!host)return;
 host.innerHTML=genJob&&genJob.courseId===c.id&&genJob.status!=='none'?`<section class="panel gen-panel">${genPanelContent(c,genJob)}</section>`:'';
}
function stopGenPoll(){if(genPoll){clearInterval(genPoll);genPoll=null}}
function startGenPolling(c){
 stopGenPoll();
 genPoll=setInterval(async()=>{
  if(!$('#gen-panel')||route[1]!==c.id||!current()){stopGenPoll();return}
  try{
   const before=genJob&&genJob.courseId===c.id?genJob.status:'';
   const job=await apiGet(`/api/courses/${c.id}/generation`);
   if(!$('#gen-panel')||route[1]!==c.id)return;
   genJob=job;renderGenPanel(c);
   if(job.status!=='pending'&&job.status!=='running'){
    stopGenPoll();
    if(job.status==='done'&&before!==job.status){
     dropPointStudy(c.id); // 生成会重写题库且考点 id 可能沿用：先弃缓存再取新摘要
     await refresh();
     if(route[1]===c.id){render(false);notify('AI 生成完成，已保存新的知识点、题目和闪卡。',4500)}
    }
   }
  }catch{stopGenPoll()}
 },1500);
}
async function checkGeneration(c){
 if(volatile||!c||!$('#gen-panel'))return;
 try{
  const job=await apiGet(`/api/courses/${c.id}/generation`);
  if(!$('#gen-panel')||route[1]!==c.id)return;
  genJob=job;renderGenPanel(c);
  if(job.status==='pending'||job.status==='running')startGenPolling(c);else stopGenPoll();
 }catch{}
}
function modelGuide(){
 const local=localRuntime();
 pop('接入模型后使用 AI 生成',`<div class="stack"><p>${accountMode?h(t('当前使用本地整理，未接入模型。AI 生成、答疑与出题需要站点管理员在服务器上配置模型。未配置模型时不会发出任何模型请求。')):h(t('当前使用本地整理，未接入模型。AI 生成会用你自己的模型（BYOK，费用由你的 key 承担）阅读资料，产出章节、讲解、考点依据、多题型题库与闪卡。未配置模型时不会发出任何模型请求。'))}</p>
 ${accountMode?`<p class="note">${h(t('请先联系站点管理员在服务器上配置模型；未配置前，本地整理、错题和复习功能仍可正常使用。'))}</p>`:`<ol class="prose"><li>${h(t('关闭正在运行的知屿行舟服务窗口（Ctrl+C）。'))}</li><li>双击项目目录下的「接入模型.cmd」，按提示选择 DeepSeek、本机 Ollama 或兼容服务并填写密钥。</li><li>${h(t('启动服务并刷新此页面，再点击「AI 生成」。'))}</li></ol>
 <p class="note">${local?h(t('资料只会发送给你配置的模型服务。')):h(t('资料只会发送给已配置的模型服务。'))}${h(t('没有模型时，本地整理的结果仍可正常学习。'))}</p>`}
 <div class="actions">${btn('close','知道了','','primary')}</div></div>`,'compact');
}
async function startGeneration(c){
 if(volatile)return notify(localRuntime()?'请使用「启动知屿行舟.cmd」打开完整版。':t('未连接服务器，请稍后重试。'));
 if(!c)return;
 if(!ai.ai)return modelGuide();
 try{
  genJob=await api(`/api/courses/${c.id}/generate`,{});
  renderGenPanel(c);
  if(genJob.status==='pending'||genJob.status==='running')startGenPolling(c);
  else if(genJob.status==='done'){dropPointStudy(c.id);await refresh();render(false)}
 }catch(e){notify(e.message,6000)}
}
async function cancelGeneration(c){
 if(!genJob||genJob.courseId!==c.id)return;
 try{
  genJob=await apiSend('POST',`/api/generation/${genJob.id}/cancel`,{});
  renderGenPanel(c);stopGenPoll();
  notify('已请求取消，当前步骤完成后停止。');
 }catch(e){notify(e.message)}
}
async function rollbackGeneration(c){
 if(!c)return;
 confirmBox('回退 AI 内容',t('将用上一版 AI 生成的知识点、题目和闪卡替换当前 AI 内容（本地整理内容不受影响）。确定回退吗？'),async()=>{
  try{
   await apiSend('POST',`/api/courses/${c.id}/generation/rollback`,{});
   dropPointStudy(c.id); // 回退换掉同 id 考点的题目内容：旧缓存必须作废
   await refresh();render(false);notify('已回退到上一版 AI 内容。');
  }catch(e){notify(e.message,5000)}
 },'确认回退',true);
}
