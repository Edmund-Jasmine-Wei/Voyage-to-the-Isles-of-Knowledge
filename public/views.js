'use strict';
const sections={home:'学习首页',plan:'复习计划',wrong:'错题本',shelf:'共享课库'};
function header(){
 $('#header').innerHTML=`<div class="wrap top">
 <a class="brand" href="#home" aria-label="知屿首页"><img src="assets/logo.svg" alt="">知屿</a>
 <nav>${Object.entries(sections).map(([key,label])=>`<a href="#${key}" ${key===(sections[route[0]]?route[0]:'home')?'aria-current="page"':''}>${ico(key)}${label}</a>`).join('')}</nav>
 <div class="utilities">${btn('ai','AI 助手','ai','ai')}<i></i>${iconBtn('settings','gear','设置与备份')}<button class="avatar" aria-label="个人设置" data-do="settings" title="${h(state.name)}"></button></div></div>`;
 $('#foot').innerHTML=`<div class="wrap between"><span>知屿　免费使用 · 自愿共享</span><button data-do="settings" class="inline">${ico('lock',14)}${volatile?'临时模式，请及时备份':'数据保存在本机服务'}</button></div>`;
}
function cover(c,library=false){
 return `<div class="cover art${c.cover}"><div><h3 title="${h(c.name)}">${h(c.name)}</h3>
 <span class="deadline">${ico(library?'book':'date',14)}${library?'示例课程':deadline(c)}</span></div></div>`;
}
function courseCard(c){
 const t=stats(c);
 return `<article class="course tone${c.cover}">
 <a class="cardlink" href="#course/${c.id}" aria-label="进入${h(c.name)}">
 ${cover(c)}
 <div class="course-meta">
 <div class="counts"><span>${ico('file',16)}${c.sources.length} 份资料</span><span>${ico('layers',17)}${t.n} 个考点</span><span>${ico('wrong',16)}${t.wrong} 道错题</span></div>
 <div class="progress-label between"><span>掌握进度</span><b>${t.percent}%</b></div>${progress(t.percent)}
 </div></a>
 <div class="card-foot">${c.sample!=null?'<span class="sample">示例课程</span>':`<span class="dim">已掌握 ${t.known} / ${t.n}</span>`}
 <a href="#course/${c.id}" class="enter">${t.known?'继续学习':'进入课程'}${ico('arrow',17)}</a>
 ${iconBtn('course-menu','more','课程选项',`data-c="${c.id}"`)}</div></article>`;
}
function coursesHTML(){
 const order=[...state.courses].sort((a,b)=>ui.sort==='recent'?b.updated-a.updated:ui.sort==='mastered'?stats(b).percent-stats(a).percent:remaining(a)-remaining(b));
 if(!order.length)return empty('book','创建第一门课','导入老师发的课件，或从共享课库添加一门课。',btn('import','导入资料','upload'));
 return `<div class="cards ${ui.list?'rows':''}">${order.map(courseCard).join('')}</div>`
}
function home(){
 const d=new Date(),hour=d.getHours(),greet=hour<5?'夜深了':hour<11?'早上好':hour<14?'中午好':hour<18?'下午好':'晚上好';
 return `<section class="hero">
 <div class="hero-copy">
 <h1>${greet}，${h(state.name)}<svg class="rays" viewBox="0 0 39 38" fill="none" aria-hidden="true"><path d="M7 19 10 5M17 22 29 9M22 30 35 28" stroke="#ffb734" stroke-width="5.4" stroke-linecap="round"/></svg></h1>
 <p>导入课件、笔记或真题，生成专属考点、闪卡和练习题。</p>
 <div class="hero-btns inline">${btn('import','导入资料','upload')}${btn('paste','粘贴文本','paste','white')}</div></div></section>
 <section class="my"><div class="section-head between"><h2>我的课程<span class="count">${state.courses.length}</span></h2>
 <div class="inline toolbox"><label class="sort">${ico('sort',17)}<select id="sort" aria-label="课程排序">${pick([['recent','最近学习'],['exam','考试时间'],['mastered','掌握进度']],ui.sort)}</select>${ico('down',15)}</label>
 <div class="switch">${iconBtn('grid','grid','网格视图',`aria-pressed="${!ui.list}"`)}${iconBtn('list','list','列表视图',`aria-pressed="${ui.list}"`)}</div>
 ${btn('new','新建课程','plus','outline small')}</div></div>
 <div id="courseGrid">${coursesHTML()}</div></section>
 <div class="dashboard"><section class="panel"><div class="between"><h2>今日任务</h2><a class="textlink" href="#plan">查看计划 ${ico('right',15)}</a></div>${taskList()}</section>
 <section class="panel"><div class="between"><h2>学习动态</h2><span class="dim">近 7 天</span></div>${activity()}</section></div>`
}
function activeCourses(){return state.courses.filter(c=>c.points.length&&remaining(c)>=0).sort((a,b)=>remaining(a)-remaining(b))}
function taskList(full=false){
 const cs=activeCourses();
 if(!cs.length)return empty('plan','还没有复习任务','添加一门有考点的课程，自动安排今天的练习。');
 return cs.map(c=>{
  const t=todayPlan(c),wrong=t.points.filter(missed).length,finished=t.done===t.n;
  return `<div class="task tone${c.cover}"><span class="round">${ico(finished?'check':wrong?'wrong':'flash',21)}</span><div class="flex"><a href="#course/${c.id}"><b>${h(c.name)}</b></a>
  <div class="dim">${finished?'今日已完成':wrong?`先练 ${wrong} 道错题`:'考点回顾'}　${t.done} / ${t.n} 个考点</div>
  ${full?`<div class="dim">${deadline(c)}　每天 ${c.minutes} 分钟　${goals[c.goal]}</div>`:''}</div>
  ${full?iconBtn('course-menu','edit','调整计划',`data-c="${c.id}"`):''}
  ${btn('study',finished?'再练一次':'开始复习','','soft small',`data-c="${c.id}" data-mode="${finished?'mix':'today'}"`)}</div>`;
 }).join('')
}
function activity(){
 const log=state.courses.flatMap(c=>c.history);
 const days=Array.from({length:7},(_,i)=>dateKey(i-6)),n=days.map(s=>log.filter(x=>x.day===s).length);
 return `<div class="activity"><div>完成练习 <strong>${n.reduce((a,b)=>a+b,0)}</strong> 题次</div>
 <div class="bars">${n.map((v,i)=>`<div title="${shortDate(days[i])}，${v} 题次"><small>${v}</small><i style="height:${Math.max(3,v/Math.max(1,...n)*70)}px"></i><span>${i===6?'今天':'周'+'日一二三四五六'[new Date(days[i]+'T12:00:00').getDay()]}</span></div>`).join('')}</div></div>${state.courses.some(c=>c.sample!=null)?'<small class="dim">含示例进度，可在设置中移除示例课</small>':''}`
}
function pageTitle(title,desc,actions=''){
 return `<div class="page-title between"><div><h1>${h(title)}</h1><p>${h(desc)}</p></div><div class="inline">${actions}</div></div>`
}
function plan(){
 return pageTitle('复习计划','根据考试日期、目标和每天可用时间安排练习，先复习答错的考点。',btn('new','新建课程','plus'))+
 `<div class="dashboard"><section class="panel"><div class="between"><h2>今日任务</h2><span class="dim">${shortDate(dateKey())}</span></div>${taskList(true)}</section><section class="panel"><h2>学习动态</h2>${activity()}</section></div>
 <section class="panel"><h2>考试日程</h2>
 ${[...state.courses].sort((a,b)=>remaining(a)-remaining(b)).map(c=>`<div class="task tone${c.cover}"><span class="round">${ico('date')}</span><div class="flex"><b>${h(c.name)}</b><p class="dim">${h(c.exam)||'未设置考试日期'}　${deadline(c)}</p></div><span>${stats(c).percent}% 掌握</span>${iconBtn('course-menu','edit','编辑考试信息',`data-c="${c.id}"`)}</div>`).join('')||'<p class="muted">暂无课程</p>'}</section>
 <p class="muted">每天按时间预算分配考点。答对的考点依次间隔 1、3、7、14 天再练，考前一天可以提前复习。错题可立即重练。</p>`
}
function wrongPage(){
 const cs=state.courses.filter(c=>ui.wrongCourse==='all'||c.id===ui.wrongCourse);
 return pageTitle('错题本','答错或标记为没记住的题目会收在这里，练对后自动移出。',
 `<select aria-label="筛选错题课程" id="wrongCourse">${pick([['all','全部课程'],...state.courses.map(c=>[c.id,c.name])],ui.wrongCourse)}</select>`)+
 (cs.filter(c=>stats(c).wrong).map(c=>`<section class="panel"><div class="between"><h2>${h(c.name)}<span class="count">${stats(c).wrong}</span></h2>
 ${btn('study','重练错题','flip','primary small',`data-c="${c.id}" data-mode="wrong"`)}</div>
 ${c.points.filter(missed).map(p=>`<details><summary><strong>${h(p.track.mode==='flash'?p.question:p.blank)}</strong>${ico('down',17)}</summary><div class="detail-body"><p class="error">上次作答　${h(p.track.last||'未记住')}</p><p>参考答案　${h(p.track.mode==='flash'?p.answer:p.key)}</p><p>${h(p.body)}</p>${reference(c,p)}
 <div class="actions">${btn('study','再练这题','flip','soft small',`data-c="${c.id}" data-mode="single" data-p="${p.id}"`)}</div></div></details>`).join('')}</section>`).join('')||empty('circle','目前没有待练的错题','去课程中做一组练习，检验自己的掌握情况。',btn('home','查看课程','book')));
}
function shelf(){
 return pageTitle('共享课库','从示例课程开始，或导入同学分享的课程包。学习进度各自保存。',btn('restore','导入课程包','upload'))+
 `<div class="cards">${SAMPLES.map((s,i)=>{
 const exists=state.courses.find(c=>c.sample===i);
 return `<article class="course tone${i}">${cover({...s,cover:i},true)}<div class="course-meta"><p>${[...new Set(s.points.map(p=>p.section))].map(h).join('、')}</p><div class="between"><span class="dim">${s.points.length} 个考点</span>${exists?btn('open','进入课程','','soft small',`data-c="${exists.id}"`):btn('sample','添加课程','plus','primary small',`data-i="${i}"`)}</div></div></article>`
 }).join('')}</div>
 <section class="panel prose"><h2>怎样与同学共享？</h2><p>打开课程，选择「分享课程」。检查考点和答案后导出 JSON 课程包，再自行发送给同学。对方可在这里导入。</p><p>课程包含考点、题目和引用片段。请仅分享有权分发的内容。此版本没有在线发布或公共上传。</p></section>`;
}
function courseView(c){
 const t=stats(c);
 const typeButtons=[['single','选择题'],['multi','多选题'],['judge','判断题'],['fill','填空题'],['flash','闪卡'],['short','简答自评']];
 return `<a class="back" href="#home">${ico('left',16)}我的课程</a><section class="panel course-title tone${c.cover}">
 <div class="between"><div><h1>${h(c.name)}${c.sample!=null?'<span class="sample">示例课程</span>':''}</h1>
 <div class="dim inline">${ico('date',16)}${deadline(c)}　${goals[c.goal]}　每天 ${c.minutes} 分钟</div></div>
 <div class="inline">${btn('generate','AI 生成','ai','white small',`data-c="${c.id}" title="用你配置的模型生成章节、知识点、题库与闪卡"`)}${btn('add','添加资料','plus','soft small')}${btn('share','分享课程','download','white small')}${iconBtn('course-menu','more','课程选项')}</div></div>
 <div class="progress-label between"><span>已掌握 ${t.known} / ${t.n} 个考点</span><b>${t.percent}%</b></div>${progress(t.percent)}</section>
 <div id="gen-panel">${genJob&&genJob.courseId===c.id&&genJob.status!=='none'?`<section class="panel gen-panel">${genPanelContent(c,genJob)}</section>`:''}</div>
 ${t.n?`<div class="modes">${[['mix','edit'],['flash','flash'],['blank','layers'],['mock','clock'],['wrong','wrong']].map(([k,icon])=>btn('study',modes[k]+(k==='wrong'?` (${t.wrong})`:''),icon,k==='mix'?'primary':'white',`data-mode="${k}" ${k==='wrong'&&!t.wrong?'disabled':''}`)).join('')}</div>
 <div class="modes types"><span class="dim">按题型练习</span>${typeButtons.map(([k,label])=>btn('study-type',label,'','white small',`data-type="${k}" data-c="${c.id}"`)).join('')}</div>`:''}
 <section class="panel knowledge"><div class="between"><div class="tabs">${[['points','考点梳理',t.n],['sources','原始资料',c.sources.length]].map(([key,v,n])=>`<button class="${ui.panel===key?'active':''}" data-do="panel" data-key="${key}">${v} (${n})</button>`).join('')}</div>${iconBtn('ai','ai','课程答疑')}</div>
 ${ui.panel==='sources'?sourceList(c):t.n?`<div class="filters">
 <label class="search">${ico('search',17)}<input type="search" id="find" placeholder="搜索考点或内容"></label>
 <select aria-label="按章节筛选" id="chapter">${pick([['','全部章节'],...[...new Set(c.points.map(p=>p.section))].map(x=>[x,x])])}</select>
 <select id="scope" aria-label="按状态筛选">${pick([['all','全部考点'],['focus','优先复习'],['new','尚未练习'],['wrong','待重练'],['ok','已掌握']],ui.scope)}</select></div>
 <div id="points">${pointList(c)}</div>`:empty('book','为这门课添加资料','从课件、笔记或试卷中整理考点。',btn('add','添加资料','upload'))}</section>`
}
function sourceList(c){
 return c.sources.map(s=>`<div class="task"><span class="round">${ico('file')}</span><div class="flex"><b>${h(s.name)}</b><p class="dim">${types[s.type]}　${s.pages.length} 个片段</p></div>${btn('read','查看原文','','soft small',`data-s="${s.id}"`)}</div>`).join('')||empty('folder','还没有资料','可导入文件或粘贴课堂笔记。',btn('add','添加资料','plus'))
}
function pointDetail(c,p){
 const examples=p.examples||[], misconceptions=p.misconceptions||[], questions=p.questions||[], cards=p.flashcards||[];
 const names=Object.fromEntries(c.points.map(x=>[x.id,x.title]));
 const prereqs=(p.prerequisites||[]).map(id=>names[id]).filter(Boolean);
 const typeName={single:'单选',multi:'多选',judge:'判断',fill:'填空',term:'名词解释',short:'简答',essay:'论述',calc:'计算'};
 const answerText=q=>Array.isArray(q.answer)?q.answer.join('、'):q.answer;
 const badge=origin=>origin==='ai'?'<span class="chip">AI 生成</span>':'<span class="chip gray">本地整理</span>';
 const qhtml=questions.length?`<div class="gen-block"><h4>题目（${questions.length}）</h4>${questions.map(q=>`<details class="gen-q"><summary><span class="chip gray">${typeName[q.type]||q.type}</span> ${h(q.stem)}</summary>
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
function pointList(c,q='',chapter=''){
 const items=c.points.filter(p=>(!chapter||p.section===chapter)&&[p.title,p.body,p.section,p.explanation].join(' ').toLowerCase().includes(q.trim().toLowerCase())&&({all:true,new:!p.track,focus:p.priority===3,ok:p.track?.ok,wrong:missed(p)})[ui.scope]);
 return items.map(p=>`<details id="point-${p.id}"><summary>
 <div class="flex"><strong>${h(p.title)}</strong><div class="dim">${h(p.section)}　${h(p.reason)}</div></div>
 ${p.origin==='ai'?'<span class="chip">AI 生成</span>':'<span class="chip gray">本地整理</span>'}
 ${p.priority===3?'<span class="chip warm">优先复习</span>':''}<span class="chip ${missed(p)?'red':p.track?.ok?'':'gray'}">${missed(p)?'待重练':p.track?.ok?'已掌握':'未练习'}</span>${ico('down',17)}</summary>
 <div class="detail-body">${pointDetail(c,p)}
 <div class="actions">${btn('edit-point','校对','edit','white small',`data-p="${p.id}"`)}${btn('ai','提问','ai','white small',`data-p="${p.id}"`)}${btn('study','练习','flash','soft small',`data-mode="single" data-p="${p.id}"`)}</div></div></details>`).join('')||empty('search','没有符合条件的考点','请更换筛选条件或搜索词。')
}
