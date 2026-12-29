'use strict';
// 科学方法页：只列出有公开研究出处、且能直接落到“怎么学”这一层的策略。
// 证据强度参考 Dunlosky 等（2013）对十种常见学习技巧的效用评级，并补充具体实验。
const METHOD_CATEGORIES=[['all','全部'],['记忆','记忆巩固'],['安排','复习安排'],['练习','练习方式'],['理解','理解加工'],['提醒','常见误区']];
const METHODS=[
 {
  id:'retrieval', title:'提取练习', category:'记忆', tone:'strong', evidence:'强证据',
  summary:'合上资料，先试着把答案从记忆里取出来，再打开核对。',
  steps:['学完一小节，合上书，用一张白纸写下能想起的要点或做几道自测题。','再打开资料核对，把答错、漏掉或说不清的地方标出来。','隔一段时间重新自测一次，而不是只重读标出来的内容。'],
  why:'反复重读会让内容看起来“眼熟”，但考试和实际应用要求在没有提示时把知识调出来。先回忆再核对，练的正是这一步。',
  note:'多项实验显示，测试带来的长期保持常优于等时长的重读；对事实性知识和概念理解都有效。',
  actions:[{kind:'study-type',type:'flash',label:'闪卡自测'},{kind:'study',mode:'mix',label:'练一组'},{href:'wrong',label:'错题本'}],
  sources:[
   {title:'Test-enhanced learning: Taking memory tests improves long-term retention', where:'Roediger & Karpicke（2006），Psychological Science，17(3)', url:'https://doi.org/10.1111/j.1467-9280.2006.01693.x'},
   {title:'The critical importance of retrieval for learning', where:'Karpicke & Roediger（2008），Science，319(5865)', url:'https://doi.org/10.1126/science.1152408'},
   {title:'Improving students’ learning with effective learning techniques', where:'Dunlosky 等（2013），Psychological Science in the Public Interest，14(1)', url:'https://doi.org/10.1177/1529100612453266'}
  ]
 },
 {
  id:'spaced', title:'间隔复习', category:'安排', tone:'strong', evidence:'强证据',
  summary:'把复习摊到多天，而不是一次把同一份材料重复很多遍。',
  steps:['先确定一个短间隔（比如当天或第二天）做一次回忆。','随着记得越来越稳，逐步拉长到几天、一周，再回看。','如果某次想不起来，就把间隔缩短，并把这一点放进错题或闪卡。'],
  why:'记忆在开始遗忘后又成功取回，会变得更稳定。把同样的复习次数分散到不同时间，通常比集中突击保持得更久。',
  note:'元分析发现，间隔安排的效果取决于材料难度与保持时间；短间隔适合新学内容，长间隔适合已经初步掌握的内容。',
  actions:[{href:'tide',label:'记忆潮汐'},{href:'plan',label:'复习计划'},{kind:'study-type',type:'flash',label:'闪卡自测'}],
  sources:[
   {title:'Distributed practice in verbal recall tasks: A review and quantitative synthesis', where:'Cepeda 等（2006），Psychological Bulletin，132(3)', url:'https://doi.org/10.1037/0033-2909.132.3.354'},
   {title:'Improving students’ learning with effective learning techniques', where:'Dunlosky 等（2013），Psychological Science in the Public Interest，14(1)', url:'https://doi.org/10.1177/1529100612453266'}
  ]
 },
 {
  id:'interleave', title:'交错练习', category:'练习', tone:'moderate', evidence:'中等证据',
  summary:'把不同题型或不同小节混在一起练，逼自己先判断“这题该用哪一招”。',
  steps:['学完两三个相关小节后，不要只做同一类题。','把不同题型、章节或解法混着练，并在每道题前先说出它属于哪一类。','每次练完，专门记录“我错在选方法，还是错在计算或细节”。'],
  why:'同一类题连着做时，你会顺着上一题的思路往下套；交错后必须每次重新辨别条件、选择方法，这种辨别能力在考试混合出题时更常用。',
  note:'在数学等需要选择解法的材料中效果较明显；学习全新的概念时，先做少量同类型练习打底，再交错，通常更顺。',
  actions:[{kind:'study',mode:'mix',label:'综合练习'},{href:'sea',course:true,label:'行海串联'},{href:'atlas',course:true,label:'去知屿'}],
  sources:[
   {title:'The shuffling of mathematics problems improves learning', where:'Rohrer & Taylor（2007），Instructional Science，35(6)', url:'https://doi.org/10.1007/s11251-007-9015-8'},
   {title:'Interleaved practice improves mathematics learning', where:'Rohrer, Dedrick & Stershic（2015），Journal of Educational Psychology，107(3)', url:'https://doi.org/10.1037/edu0000001'},
   {title:'Improving students’ learning with effective learning techniques', where:'Dunlosky 等（2013），Psychological Science in the Public Interest，14(1)', url:'https://doi.org/10.1177/1529100612453266'}
  ]
 },
 {
  id:'self-explain', title:'自我解释', category:'理解', tone:'moderate', evidence:'中等证据',
  summary:'每读完一个关键段落，合上原文，用自己的话解释它为什么成立。',
  steps:['读完一段或一道例题后，停一下，先不看原文。','用自己的话说明：这一步在做什么？为什么要这样做？和前一步什么关系？','卡住的地方回到原文，只补那一处，而不是从头再读一遍。'],
  why:'能背出结论，不代表知道结论怎么来的。尝试补上中间的因果和步骤，会把“看起来懂了”推进到“能讲清楚”。',
  note:'研究通常在例题或说明性文本上观察到理解提升，效果依赖训练和反馈；它不能替代必要的练习。',
  actions:[{href:'atlas',course:true,label:'去知屿'},{href:'course-files',course:true,label:'浏览原文'},{kind:'study',mode:'mix',label:'用题目检验'}],
  sources:[
   {title:'Eliciting self-explanations improves understanding', where:'Chi 等（1994），Cognitive Science，18(3)', url:'https://doi.org/10.1207/s15516709cog1803_3'},
   {title:'Improving students’ learning with effective learning techniques', where:'Dunlosky 等（2013），Psychological Science in the Public Interest，14(1)', url:'https://doi.org/10.1177/1529100612453266'}
  ]
 },
 {
  id:'elaborate', title:'精细提问', category:'理解', tone:'moderate', evidence:'中等证据',
  summary:'对知识追问“为什么是这样”“它和我知道的哪件事有关”。',
  steps:['看到一条结论，先问一句：为什么会这样？它和已有知识有什么关系？','把能想到的联系写下来，哪怕只是举一个自己的例子。','用一道自测或一段复述检查：这些联系是否真的能帮你推出答案。'],
  why:'把新知识接进旧知识的网络里，回忆时能多出几条线索；但只做“联想”不做检验，容易把顺口的解释当成真正理解。',
  note:'在事实性材料上常与提问和自测结合使用；对复杂技能，仍需要练习和反馈。',
  actions:[{href:'threads',label:'线索'},{kind:'study',mode:'mix',label:'用题目检验'},{href:'atlas',course:true,label:'去知屿'}],
  sources:[
   {title:'Improving students’ learning with effective learning techniques', where:'Dunlosky 等（2013），Psychological Science in the Public Interest，14(1)', url:'https://doi.org/10.1177/1529100612453266'}
  ]
 },
 {
  id:'rereading', title:'重读与划线当主方法', category:'提醒', tone:'caution', evidence:'证据较弱',
  summary:'划线和重读能帮助你熟悉材料，但通常不足以单独形成稳定记忆。',
  steps:['把划线当作“稍后要处理”的标记，而不是复习本身。','划完一段后，改成合上资料做一次回忆或自测。','下次复习优先做自测；只在核对或卡住时回看原文。'],
  why:'重读带来的熟悉感很容易被误认为掌握；多项研究发现，在相同时间里，单纯重读或划线的长期收益通常低于测试与间隔安排。',
  note:'这里不是说重读无用：初次理解、核对和查漏都需要回看；问题在于把它当作唯一的复习方式。',
  actions:[{href:'wrong',label:'错题本'},{kind:'study',mode:'mix',label:'改成自测'},{kind:'study-type',type:'flash',label:'闪卡自测'}],
  sources:[
   {title:'The limited benefits of rereading educational texts', where:'Callender & McDaniel（2009），Contemporary Educational Psychology，34(1)', url:'https://doi.org/10.1016/j.cedpsych.2008.07.001'},
   {title:'Improving students’ learning with effective learning techniques', where:'Dunlosky 等（2013），Psychological Science in the Public Interest，14(1)', url:'https://doi.org/10.1177/1529100612453266'}
  ]
 }
];
let methodFilter='all';
function methodActionHtml(a,c){
 if(a.href){
  let target='#'+a.href;
  if(a.course){
   if(!c)return '';
   target='#'+(a.href==='atlas'?'atlas/'+c.id:a.href==='sea'?'sea/'+c.id:a.href==='course-files'?'course/'+c.id+'/files':a.href);
  }
  return `<a class="btn soft small" href="${h(target)}">${h(t(a.label))}</a>`;
 }
 if(!c)return '';
 if(a.kind==='study')return `<button type="button" class="btn soft small" data-do="study" data-mode="${h(a.mode)}" data-c="${h(c.id)}">${h(t(a.label))}</button>`;
 if(a.kind==='study-type')return `<button type="button" class="btn soft small" data-do="study-type" data-type="${h(a.type)}" data-c="${h(c.id)}">${h(t(a.label))}</button>`;
 return '';
}
function methodActionsHtml(m,c){
 const html=m.actions.map(a=>methodActionHtml(a,c)).filter(Boolean).join('');
 return html||`<a class="btn soft small" href="#shelf">${h(t('先添加一门示例课'))}</a>`;
}
function methodCardHtml(m,c){
 return `<article class="method-card method-${m.tone}">
  <div class="method-top"><span class="method-evidence">${h(t(m.evidence))}</span><span class="method-cat">${h(t(m.category))}</span></div>
  <h2>${h(t(m.title))}</h2>
  <p class="method-summary">${h(t(m.summary))}</p>
  <div class="method-body">
   <h3>${h(t('怎么做'))}</h3><ol>${m.steps.map(x=>`<li>${h(t(x))}</li>`).join('')}</ol>
   <p class="method-why">${h(t(m.why))}</p>
  </div>
  <div class="method-actions">${methodActionsHtml(m,c)}</div>
  <details class="method-sources"><summary>${h(t('依据与出处'))} <span class="dim">${h(t('{n} 条',{n:m.sources.length}))}</span></summary>
   <p class="dim">${h(t(m.note))}</p>
   <ul>${m.sources.map(s=>`<li><a href="${h(s.url)}" target="_blank" rel="noopener noreferrer">${h(s.title)}</a><span>${h(t(s.where))}</span></li>`).join('')}</ul>
  </details>
 </article>`;
}
function methodLinksHtml(){
 const links=METHODS.filter(m=>m.tone!=='caution').map(m=>{
  const src=m.sources[0];
  return `<a class="method-link" href="${h(src.url)}" target="_blank" rel="noopener noreferrer" title="${h(src.title+' · '+t(src.where))}" aria-label="${h(t('{title}：{source}（外部研究来源）',{title:t(m.title),source:src.title}))}">${h(t(m.title))}<span aria-hidden="true">↗</span></a>`;
 }).join('');
 return `<section class="methods-links" aria-labelledby="methods-links-title">
  <div class="methods-links-head"><h2 id="methods-links-title">${h(t('有研究支持的学习方法'))}</h2><span class="dim">${h(t('点开方法名，直达研究出处'))}</span></div>
  <div class="methods-link-row">${links}</div>
 </section>`;
}
function methodsView(){
 return `<div class="methods-page">
  <header class="methods-head">
   <div><p class="kicker">${h(t('学习科学'))}</p><h1>${h(t('科学方法'))}</h1><p class="lead">${h(t('把“怎么学”也当成一门可以检验的知识：先看证据强度，再选适合当前材料的方法。'))}</p></div>
   <div class="methods-legend" aria-label="${h(t('证据等级说明'))}"><span class="legend-strong">${h(t('强证据'))}</span><span class="legend-moderate">${h(t('中等证据'))}</span><span class="legend-caution">${h(t('证据较弱'))}</span><small>${h(t('证据强度描述总体研究结果，不是对下一次考试的保证。'))}</small></div>
  </header>
  ${methodLinksHtml()}
  <section class="panel methods-principles" aria-labelledby="methods-principles-title">
   <div class="section-head"><div><h2 id="methods-principles-title">${h(t('先做三次判断'))}</h2><p class="dim">${h(t('同一套方法不必对所有人、所有材料都有效。下面的原则比“记住一个技巧”更重要。'))}</p></div></div>
   <div class="methods-steps">
    <div><b>${h(t('合上资料，能想起来吗？'))}</b><p>${h(t('先自测，再决定要不要重读。不要把“看懂了”当作“记住了”。'))}</p></div>
    <div><b>${h(t('这次隔了多久？'))}</b><p>${h(t('把复习分散到多天，并根据每次回忆的结果缩短或拉长间隔。'))}</p></div>
    <div><b>${h(t('题目混在一起，还认得出来吗？'))}</b><p>${h(t('交错练习会暴露“知道方法但选不出来”的问题；这恰恰是它有用的时候。'))}</p></div>
   </div>
  </section>
  <section class="panel methods-panel" aria-labelledby="methods-list-title">
   <div class="section-head"><div><h2 id="methods-list-title">${h(t('方法库'))}</h2><p class="dim">${h(t('按证据强度列出；点开“依据与出处”可以看到具体研究和适用边界。'))}</p></div><span class="dim" id="method-count"></span></div>
   <div class="methods-tools">
    <label class="search">${ico('search',17)}<input id="method-search" type="search" placeholder="${h(t('搜方法，比如“间隔”“自测”“交错”'))}" aria-label="${h(t('搜索学习方法'))}" enterkeyhint="search" autocomplete="off"></label>
    <div class="methods-chips" role="group" aria-label="${h(t('按类别筛选'))}">${METHOD_CATEGORIES.map(([v,label])=>`<button type="button" class="method-chip${methodFilter===v?' is-on':''}" data-cat="${v}" aria-pressed="${methodFilter===v}">${h(t(label))}</button>`).join('')}</div>
   </div>
   <div id="method-results" class="methods-grid" aria-live="polite"></div>
  </section>
  <details class="methods-note"><summary>${h(t('这些结论应该怎么读？'))}</summary><p>${h(t('这里优先列入有公开出处、在多项研究中被比较过的学习策略。研究通常报告的是群体平均效果，材料、基础、练习时长和测量方式都会改变结果。把它当作选择学习方式的证据，而不是保证；如果你试了两三周仍不合适，可以换一种，并记录自己是在什么材料、什么间隔下测的。'))}</p></details>
 </div>`;
}
function methodsMount(){
 const results=$('#method-results'),input=$('#method-search'),count=$('#method-count'),chips=$$('.method-chip');
 if(!results)return;
 function paint(){
  const c=current();
  const list=matched();
  count.textContent=t('{n} / {total} 种',{n:list.length,total:METHODS.length});
  results.innerHTML=list.length?list.map(m=>methodCardHtml(m,c)).join(''):empty('search','没有匹配的方法','换个关键词，或清除类别筛选。');
  for(const chip of chips){const on=chip.dataset.cat===methodFilter;chip.classList.toggle('is-on',on);chip.setAttribute('aria-pressed',String(on));}
 }
 function matched(){
  const q=(input?.value||'').trim().toLowerCase();
  return METHODS.filter(m=>{
   if(methodFilter!=='all'&&m.category!==methodFilter)return false;
   if(!q)return true;
   return [m.title,m.summary,m.why,m.category,m.evidence,m.steps.join(' '),m.sources.map(s=>s.title+' '+s.where).join(' ')].join(' ').toLowerCase().includes(q);
  });
 }
 if(input){input.oninput=paint}
 for(const chip of chips)chip.addEventListener('click',()=>{methodFilter=chip.dataset.cat;paint();});
 paint();
}
