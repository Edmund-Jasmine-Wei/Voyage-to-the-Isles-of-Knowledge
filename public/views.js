'use strict';
// —— honest-polish 组 2 公共件（措辞/示例/游客/分版话术）——
// 游客前置（D3）：写入口在 guestMode 下置 disabled + 「登录后使用」角标，纯展示层。
// 不碰 core.js 的 apiWrite throw 兜底——双层保险：即便老入口绕过展示层，写请求仍会失败并给 toast。
function guestLocked(){return typeof guestMode!=='undefined'&&guestMode}
function guestLock(buttonHtml){
 if(!guestLocked())return buttonHtml;
 return `<span class="ah-guestlock" style="position:relative;display:inline-flex">${buttonHtml.replace(/<button\b/,'<button disabled aria-disabled="true"')}<span class="guest-lock-badge" role="note" style="position:absolute;top:-.45em;right:-.6em;z-index:1;font:600 11px/1.4 system-ui,sans-serif;color:#fff;background:#8b271a;border-radius:999px;padding:1px 6px;white-space:nowrap;pointer-events:none">登录后使用</span></span>`;
}
// 版本中性话术（D2 收尾/审计 ④）：云端账户不再说"本机服务"，本地不误导成云端。
function svcName(){return (typeof accountMode!=='undefined'&&accountMode)?'服务器上的个人空间':((typeof localRuntime==='function'&&localRuntime())?'本机服务':'服务器')}
function modelHint(){return (typeof accountMode!=='undefined'&&accountMode)?'联系站点管理员在服务器上开启模型后使用「AI 生成」':((typeof localRuntime==='function'&&localRuntime())?'配置模型后点击「AI 生成」':'由站点配置模型后使用「AI 生成」')}
function activeCourses(){return state.courses.filter(c=>c.points.length&&remaining(c)>=0).sort((a,b)=>remaining(a)-remaining(b))}
function taskList(full=false){
 const cs=activeCourses();
 if(!cs.length)return empty('plan','还没有复习任务','添加一门有考点的课程，自动安排今天的练习。');
 return cs.map(c=>{
  const t=todayPlan(c),wrong=t.points.filter(missed).length,finished=t.done===t.n;
  return `<div class="task tone${c.cover}"><span class="round">${ico(finished?'check':wrong?'wrong':'flash',21)}</span><div class="flex"><a href="#course/${c.id}"><b>${h(c.name)}</b></a>
  <div class="dim">${finished?'今日已完成':wrong?`先练 ${wrong} 道错题`:'考点回顾'}　${t.done} / ${t.n} 个考点</div>
  ${full?`<div class="dim plan-meta"><span>${deadline(c)}</span><span>每天 ${c.minutes} 分钟　${goals[c.goal]}</span></div>`:''}</div>
  ${full?iconBtn('course-menu','edit','调整计划',`data-c="${c.id}"`):''}
  ${btn('study',finished?'再练一次':'开始复习','','soft small',`data-c="${c.id}" data-mode="${finished?'mix':'today'}"`)}</div>`;
 }).join('')
}
function pageTitle(title,desc,actions=''){
 return `<div class="page-title between"><div><h1>${h(title)}</h1><p>${h(desc)}</p></div><div class="inline">${actions}</div></div>`
}
function plan(){
 return pageTitle('复习计划','根据考试日期、目标和每天可用时间安排练习，先复习答错的考点。',`<span class="inline">${btn('tide-open','记忆潮汐','compass','white small')}${btn('new','新建课程','plus')}</span>`)+
 `<div class="dashboard"><section class="panel"><div class="between"><h2>今日任务</h2><span class="dim">${shortDate(dateKey())}</span></div>${taskList(true)}</section><section id="activity" class="panel activity">${activity()}</section></div>
 <section class="panel"><h2>考试日程</h2>
 ${[...state.courses].sort((a,b)=>remaining(a)-remaining(b)).map(c=>`<div class="task tone${c.cover}"><span class="round">${ico('date')}</span><div class="flex"><b>${h(c.name)}${c.sample!=null?'<span class="sample">示例</span>':''}</b><p class="dim">${c.exam?shortDate(c.exam)+'　'+deadline(c):'未设置考试日期'}</p></div>${c.sample!=null?'<span class="chip gray">示例课</span>':`<span>已练对 ${stats(c).known}/${stats(c).n} 考点</span>`}${iconBtn('course-menu','edit','编辑考试信息',`data-c="${c.id}"`)}</div>`).join('')||'<p class="muted">暂无课程</p>'}</section>
 <p class="muted">每天按时间预算分配考点。答对的考点依次间隔 1、3、7、14 天再练，考前一天可以提前复习。错题可立即重练。</p>`
}
function wrongPage(){
 // honest-polish D1：与 navCount('wrong') 徽标同源——示例课错题不计入"你的错题"，列表与筛选下拉都剔除（c.sample==null）。
 const cs=state.courses.filter(c=>c.sample==null&&(ui.wrongCourse==='all'||c.id===ui.wrongCourse));
 return pageTitle('错题本','答错或标记为没记住的题目会收在这里，练对后自动移出。',
 `<select aria-label="筛选错题课程" id="wrongCourse">${pick([['all','全部课程'],...state.courses.filter(c=>c.sample==null).map(c=>[c.id,c.name])],ui.wrongCourse)}</select>`)+
 (cs.filter(c=>stats(c).wrong).map(c=>`<section class="panel"><div class="between"><h2>${h(c.name)}<span class="count">${stats(c).wrong}</span></h2>
 ${btn('study','重练错题','flip','primary small',`data-c="${c.id}" data-mode="wrong"`)}</div>
 ${c.points.filter(missed).map(p=>`<details><summary><strong>${h(p.track.mode==='flash'?p.question:p.blank)}</strong>${ico('down',17)}</summary><div class="detail-body"><p class="error">上次作答　${h(p.track.last||'未记住')}</p><p>参考答案　${h(p.track.mode==='flash'?p.answer:p.key)}</p><p>${h(p.body)}</p>${reference(c,p)}
 <div class="actions">${btn('study','再练这题','flip','soft small',`data-c="${c.id}" data-mode="single" data-p="${p.id}"`)}</div></div></details>`).join('')}</section>`).join('')||empty('circle','目前没有待练的错题','去课程中做一组练习，检验自己练得怎么样。',btn('home','查看课程','book')));
}
function shelf(){
 const s=SAMPLES[ui.sample],exists=state.courses.find(c=>c.sample===ui.sample);
 return pageTitle('观澜','与同学交换课程包，学习进度各自保存。',btn('restore','导入课程包','upload'))+
 `<section class="panel gallery"><h2>示例课程</h2>
 <div class="arc-nav">${iconBtn('sample-prev','left','上一门')}
 <div class="arc">${SAMPLES.map((x,i)=>`<button data-do="preview-sample" data-i="${i}" aria-pressed="${i===ui.sample}" title="${h(x.name)}">${bookArt({cover:i})}<span>${h(x.name)}</span></button>`).join('')}</div>
 ${iconBtn('sample-next','right','下一门')}</div>
 <div class="dots">${SAMPLES.map((x,i)=>`<button data-do="preview-sample" data-i="${i}" aria-label="${h(x.name)}" aria-pressed="${i===ui.sample}"></button>`).join('')}</div>
 <div id="preview-info">${previewCourse(s,exists)}</div></section>
 <section class="panel"><h2>分享我的课程</h2><p class="muted">先检查题目、答案与引文，再下载 JSON 课程包，自行发送给同学。只分享有权分发的内容，原始文件和练习记录${accountMode?'留在你的个人空间':'留在本机'}。</p>
 ${state.courses.filter(x=>x.points.length).map(c=>`<div class="book-row">${bookArt(c)}<div class="flex"><b>${h(c.name)}</b><p class="dim">${c.points.length} 个考点</p></div>${btn('share','预览并分享','share','white small',`data-c="${h(c.id)}"`)}</div>`).join('')||'<p class="dim">暂时没有可分享的考点。</p>'}</section>`;
}
function previewCourse(s,exists){
 return `<div class="stack"><h2>${h(s.name)}</h2><p class="muted">${s.points.length} 个考点　·　${[...new Set(s.points.map(p=>p.section))].map(h).join('、')}</p>
 <div>${exists?btn('open','进入知屿','island','soft',`data-c="${h(exists.id)}"`)+' '+btn('open-sea','进入行海','compass','sea-btn',`data-c="${h(exists.id)}"`):btn('sample','添加到书架','plus','primary',`data-i="${ui.sample}"`)}</div></div>`;
}
function turnGallery(index){
 ui.sample=(index+SAMPLES.length)%SAMPLES.length;
 $$('.arc button').forEach((el,i)=>{
  const k=(i-ui.sample+4)%3-1,angle=k*.42;
  el.setAttribute('aria-pressed',!k);
  el.style.setProperty('--dx',Math.sin(angle)*290+'%');
  el.style.setProperty('--dy',(1-Math.cos(angle))*175+'%');
  el.style.setProperty('--angle',k*10+'deg');
  el.style.setProperty('--scale',k?.85:1);
  el.style.zIndex=k?'1':'2';
 });
 $$('.dots button').forEach((el,i)=>el.setAttribute('aria-pressed',i===ui.sample));
 $('#preview-info').innerHTML=previewCourse(SAMPLES[ui.sample],state.courses.find(c=>c.sample===ui.sample));
}
function studyTitle(c,sea=false){
 return `<div class="study-title"><h1>${sea?'行海':'知屿'}</h1><label> <select id="choose-course" aria-label="切换课程">${pick(orderedCourses().map(x=>[x.id,x.name]),c.id)}</select>${ico('down',16)}</label>
 <div class="inline study-actions">${guestLock(btn('generate','AI 生成','ai','white small',`data-c="${h(c.id)}"`))}${guestLock(btn('add','添加资料','plus','white small'))}<a class="btn white small atlas-entry" href="#atlas/${h(c.id)}" title="打开群屿图志" aria-label="打开群屿图志">${ico('island',16)}<span>群屿图志</span></a>${iconBtn('course-menu','more','课程选项')}</div>
 <div class="study-tools"></div></div>
 <div id="gen-panel">${genJob&&genJob.courseId===c.id&&genJob.status!=='none'?`<section class="panel gen-panel">${genPanelContent(c,genJob)}</section>`:''}</div>`;
}
function moreModes(c){
 const buttons=[['single','选择题'],['multi','多选题'],['judge','判断题'],['fill','填空题'],['flash','闪卡'],['short','简答自评']];
 pop('更多练习',`<div class="stack">${btn('study','挖空练习','layers','white','data-mode="blank"')}<h3>按题型练习</h3>
 <div class="type-grid">${buttons.map(([k,label])=>btn('study-type',label,'','soft',`data-type="${k}" data-c="${h(c.id)}"`)).join('')}</div></div>`,'compact');
}
function courseView(c){
 const t=stats(c),fcount=(state.fragments||[]).filter(f=>f.courseId===c.id).length;
 return studyTitle(c)+`<section class="panel course-title">
 <div class="between"><div class="inline">${bookArt(c)}<div><h2>${h(c.name)}${c.sample!=null?'<span class="sample">示例课程</span>':''}</h2>
 <div class="dim">${deadline(c)}　${h(goals[c.goal])}　每天 ${c.minutes} 分钟</div></div></div>
 <div class="course-progress"><div class="progress-label between"><span>已练对 ${t.known} / ${t.n} 个考点</span></div>${progress(t.percent)}</div></div>
 ${t.n?`<div class="modes">${[['mix','edit'],['flash','flash'],['mock','clock'],['wrong','wrong']].map(([k,icon])=>btn('study',modes[k]+(k==='wrong'?` (${t.wrong})`:''),icon,k==='mix'?'primary':'white',`data-mode="${k}" ${k==='wrong'&&!t.wrong?'disabled':''}`)).join('')}${btn('more-modes','更多练习','down','white')}${typeof canCacheOffline==='function'&&canCacheOffline()?btn('download-offline','下载本课离线内容','download','white'):''}</div>`:''}</section>
 <section class="panel knowledge"><div class="between"><div class="tabs">${[['points','考点梳理',t.n],['sources','原始资料',c.sources.length],['fragments','碎片',fcount]].map(([key,v,n])=>`<button class="${ui.panel===key?'active':''}" data-do="panel" data-key="${key}">${v} (${n})</button>`).join('')}</div>${iconBtn('ai','ai','课程答疑')}</div>
 ${ui.panel==='fragments'?fragmentList(c):ui.panel==='sources'?sourceList(c):t.n?`<div class="filters">
 <label class="search">${ico('search',17)}<input type="search" id="find" placeholder="搜索考点或内容" aria-label="搜索考点或内容" enterkeyhint="search"></label>
 <select aria-label="按资料筛选" id="source-filter">${pick([['','全部资料'],...c.sources.map(x=>[x.id,x.name])],ui.src)}</select>
 <select aria-label="按章节筛选" id="chapter">${pick([['','全部章节'],...[...new Set(c.points.map(p=>p.section))].map(x=>[x,x])])}</select>
 <select id="scope" aria-label="按状态筛选">${pick([['all','全部考点'],['focus','优先复习'],['new','尚未练习'],['wrong','待重练'],['ok','已练对']],ui.scope)}</select></div>
 <div id="points">${pointList(c)}</div>`:noPoints(c)}</section>`;
}
function noPoints(c){
 return c.sources.length?empty('file','资料已保存，暂无考点',`可以直接阅读原文，或${modelHint()}。`,btn('panel','查看原始资料','file','soft','data-key="sources"')):empty('book','为这门课添加资料','从课件、笔记或试卷中整理考点。',guestLock(btn('add','添加资料','upload')));
}
function sourceList(c){
 const fragmentCount=s=>(state.fragments||[]).filter(f=>f.courseId===c.id&&f.sourceId===s.id).length;
 return c.sources.map(s=>{
  const n=fragmentCount(s);
  return `<div class="task"><span class="round">${ico('file')}</span><div class="flex"><b>${h(s.name)}</b><p class="dim">${types[s.type]}　${s.pages.length} 个片段${n?`　已拾取 ${n} 条碎片`:''}</p></div>${btn('file-points','看考点','','white small',`data-s="${h(s.id)}"`)}${btn('read','查看原文','','soft small',`data-s="${s.id}"`)}</div>`;
 }).join('')||empty('folder','还没有资料','可导入文件或粘贴课堂笔记。',btn('add','添加资料','plus'))
}
function pointActions(c,p){
 return `<div class="actions"><a class="btn sea-btn small" href="#sea/${h(c.id)}/${h(p.id)}">${ico("compass",16)}在行海中串联</a>${btn('edit-point','校对','edit','white small',`data-p="${p.id}"`)}${btn('ai','提问','ai','white small',`data-p="${p.id}"`)}${btn('study','练习','flash','soft small',`data-mode="single" data-p="${p.id}"`)}</div>`;
}
function pointDetail(c,p){
 const examples=p.examples||[], misconceptions=p.misconceptions||[], questions=p.questions||[], cards=p.flashcards||[];
 const names=Object.fromEntries(c.points.map(x=>[x.id,x.title]));
 const prereqs=(p.prerequisites||[]).map(id=>names[id]).filter(Boolean);
 const typeName={single:'单选',multi:'多选',judge:'判断',fill:'填空',term:'名词解释',short:'简答',essay:'论述',calc:'计算'};
 const answerText=q=>Array.isArray(q.answer)?q.answer.join('、'):q.answer;
 const badge=origin=>origin==='ai'?'<span class="chip">AI 生成</span>':'<span class="chip gray">本地整理</span>';
 const qhtml=questions.length?`<div class="gen-block"><h4>题目（${questions.length}）</h4>${questions.map(q=>`<details class="gen-q"><summary><span class="chip gray">${h(typeName[q.type]||q.type)}</span> ${h(q.stem)}</summary>
  <div class="prose">${q.options&&q.options.length?`<p>${q.options.map((o,k)=>`${'ABCDEFGH'[k]||k+1}. ${h(o)}`).join('　')}</p>`:''}
  <p><strong>答案：</strong>${h(answerText(q))}</p>${(q.keyPoints||[]).length?`<p><strong>得分要点：</strong>${q.keyPoints.map(h).join('；')}</p>`:''}${q.explanation?`<p class="muted">解析：${h(q.explanation)}</p>`:''}${badge(q.origin)}</div></details>`).join('')}</div>`:'';
 const fhtml=cards.length?`<div class="gen-block"><h4>闪卡（${cards.length}）</h4>${cards.map(f=>`<details class="gen-q"><summary><span class="chip gray">闪卡</span> ${h(f.front)}</summary><div class="prose"><p>${h(f.back)}</p>${badge(f.origin)}</div></details>`).join('')}</div>`:'';
 return `<p class="pre">${h(p.body)}</p>
 ${p.explanation&&p.explanation!==p.body?`<div class="gen-block"><h4>讲解</h4><p class="pre">${h(p.explanation)}</p></div>`:''}
 ${examples.length?`<div class="gen-block"><h4>例子</h4><ul>${examples.map(x=>`<li>${h(x)}</li>`).join('')}</ul></div>`:''}
 ${misconceptions.length?`<div class="gen-block"><h4>常见误区</h4><ul>${misconceptions.map(x=>`<li>${h(x)}</li>`).join('')}</ul></div>`:''}
 ${prereqs.length?`<div class="gen-block"><h4>前置知识点</h4><p>${prereqs.map(h).join('、')}</p></div>`:''}
 ${p.reason?`<div class="gen-block"><h4>考点依据</h4><p>${h(p.reason)}</p></div>`:''}
 ${reference(c,p)}${qhtml}${fhtml}`;
}
const MOBILE_POINT_PAGE=20;
let pointPageKey='',pointPageLimit=MOBILE_POINT_PAGE;
function pointList(c,q='',chapter=''){
 const items=c.points.filter(p=>(!ui.src||p.sourceId===ui.src)&&(!chapter||p.section===chapter)&&[p.title,p.body,p.section,p.explanation].join(' ').toLowerCase().includes(q.trim().toLowerCase())&&({all:true,new:!p.track,focus:p.priority===3,ok:p.track?.ok,wrong:missed(p)})[ui.scope]);
 const allLocal=c.points.every(p=>p.origin!=='ai');
 const mobile=typeof window!=='undefined'&&window.matchMedia&&window.matchMedia('(max-width:700px)').matches;
 const activeRoute=typeof route!=='undefined'&&Array.isArray(route)?route:[];
 if(!mobile){pointPageKey='';pointPageLimit=MOBILE_POINT_PAGE;}
 else{
  const key=[c.id,ui.src,ui.scope,q,chapter,activeRoute[0]==='course'?activeRoute[2]||'':''].join('|');
  if(key!==pointPageKey){pointPageKey=key;pointPageLimit=MOBILE_POINT_PAGE;}
  if(activeRoute[0]==='course'&&activeRoute[2]){
   const target=items.findIndex(p=>p.id===activeRoute[2]);
   if(target>=0)pointPageLimit=Math.max(pointPageLimit,target+1);
  }
 }
 const shown=mobile?items.slice(0,pointPageLimit):items;
 const more=mobile&&shown.length<items.length?`<div class="points-more"><button type="button" class="btn white" data-do="points-more">继续显示更多考点（余 ${items.length-shown.length} 个）</button></div>`:'';
 return shown.map(p=>`<details id="point-${p.id}"><summary>
 <div class="flex"><strong>${h(p.title)}</strong><div class="dim">${h(p.section)}　${h(p.reason)}</div></div>
 ${p.origin==='ai'?'<span class="chip">AI 生成</span>':allLocal?'':'<span class="chip gray">本地整理</span>'}
 ${p.priority===3?'<span class="chip warm">重点</span>':''}<span class="chip ${missed(p)?'red':p.track?.ok?'':'gray'}">${missed(p)?'待重练':p.track?.ok?'已练对':'未练习'}</span>${ico('down',17)}</summary>
 <div class="detail-body">${pointDetail(c,p)}${pointActions(c,p)}</div></details>`).join('')+more||empty('search','没有符合条件的考点','请更换筛选条件或搜索词。')
}
// 摘要形态不带题目/闪卡：考点详情折叠首次展开时按需回灌，随后只重渲染详情体。
// 折叠本身不被阻塞（引文、例子、误区都在手）；装载失败中文提示、原地留旧内容，下次展开可重试。
if(typeof document!=='undefined')document.addEventListener('toggle',e=>{
 const d=e.target;
 if(!d||d.tagName!=='DETAILS'||!d.open||!String(d.id).startsWith('point-')||d.dataset.studyLoad)return;
 if(typeof ensurePointStudy!=='function'||typeof pointHasStudy!=='function'||typeof current!=='function')return;
 const c=current();if(!c)return;
 const p=c.points.find(x=>x.id===d.id.slice(6));if(!p||pointHasStudy(p))return;
 d.dataset.studyLoad='1';
 ensurePointStudy(c.id,p.id).then(()=>{
  const body=d.querySelector('.detail-body');
  if(body&&d.isConnected)body.innerHTML=pointDetail(c,p)+pointActions(c,p);
 }).catch(err=>{
  d.dataset.studyLoad='';
  notify((err&&err.message)||'题目加载失败，请稍后重试。',5000);
 });
},true);
function pointsMore(){
 const host=$('#points');if(!host)return;
 const before=pointPageLimit;
 pointPageLimit+=MOBILE_POINT_PAGE;
 host.innerHTML=pointList(current(),$('#find').value,$('#chapter').value);
 const rows=[...host.children].filter(x=>x.tagName==='DETAILS');
 const row=rows[before];
 if(row){const sum=row.querySelector('summary');if(sum)sum.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}
}
