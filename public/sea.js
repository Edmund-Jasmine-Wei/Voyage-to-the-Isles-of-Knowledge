'use strict';
// Reuse the grouping while paging. Reviewing a point only changes its track.
let seaCache, seaVisit;
function connectionsFor(c){
 const version=JSON.stringify(c.points.map(p=>[p.id,p.title,p.section,p.sourceId,p.page,p.body,p.explanation,p.quote,p.prerequisites]));
 if(c!==seaCache?.course||version!==seaCache.version){
  const graph=SeaGraph.build(c), byId=new Map(c.points.map(p=>[p.id,p]));
  seaCache={course:c,version,byId,...graph};
 }
 return seaCache;
}
const edgeLabels={prerequisite:'前置知识',mention:'文中提及',keyword:'共同关键词',context:'资料上下文'};
// Voyager atlas (C proposal): full-bleed night sky, in-place reading. Positions
// describe a reading path only; every line comes from the real relation graph.
const SEA_LAYOUT={
 1:[[50,45]],
 2:[[29,57],[71,33]],
 3:[[20,55],[49,31],[80,59]],
 4:[[16,55],[39,31],[59,65],[82,39]],
 5:[[16,57],[32,30],[49,48],[68,67],[82,31]],
 6:[[15,56],[29,29],[44,67],[57,37],[72,57],[85,27]]
};
const V_BEACON=`<svg class="v-beacon" aria-hidden="true" viewBox="0 0 90 90">
 <circle cx="45" cy="45" r="25.5" stroke="#f4d6a1" stroke-width=".8" opacity=".73" fill="#eece9524"/>
 <circle cx="45" cy="45" r="33" fill="none" stroke="currentColor" stroke-dasharray="1 4.17" stroke-width=".9" opacity=".75"/>
 <path d="M45 7v10m0 56v10M7 45h10m56 0h10" stroke="currentColor" opacity=".9"/>
 <path d="M30 30l15 10 15-10-10 15 10 15-15-10-15 10 10-15z" fill="#ffe1a8" opacity=".65"/>
 <path d="M45 17Q46 44 73 45 46 46 45 73 44 46 17 45 44 44 45 17Z" fill="currentColor"/>
 <circle cx="45" cy="45" r="5.2" fill="#fff9e4"/></svg>`;
const seaAbbr=p=>String((p.title||'')+' '+(p.body||'')).match(/\b[A-Z]{2,7}\b/)?.[0]||'';
const seaPad=n=>String(n).padStart(2,'0');
function seaWires(pts,edges,current){
 const pos=new Map(pts.map((x,i)=>[x.id,i]));
 const lines=[],joined=new Set();
 for(const e of edges){
  const a=pos.get(e.from),b=pos.get(e.to);
  if(a==null||b==null)continue;
  const pair=Math.min(a,b)+'/'+Math.max(a,b);
  if(joined.has(pair))continue;
  const direct=a===current||b===current,along=Math.abs(a-b)===1;
  if(!along&&!direct)continue;
  joined.add(pair);
  const [x,y]=SEA_LAYOUT[pts.length][a],[u,v]=SEA_LAYOUT[pts.length][b];
  lines.push(`<line data-a="${a}" data-b="${b}" class="${direct?'lit':''}${along?'':' shortcut'}" x1="${x}" y1="${y}" x2="${u}" y2="${v}"/>`);
 }
 return lines.join('');
}
function seaNodes(pts,current){
 return pts.map((x,i)=>{
  const [left,top]=SEA_LAYOUT[pts.length][i];
  const pieces=String(x.title||'未命名考点').split(' · ');
  const name=pieces.shift(),sub=pieces.join(' · ');
  const abbr=seaAbbr(x);
  const status=x.track?.ok?'已练对':missed(x)?'待重练':'待复习';
  return `<button type="button" class="v-node${top<42?' north':''}${x.track?.ok?'':' unread'}${i===current?' sel':''}"
   style="--x:${left}%;--y:${top}%" data-vi="${i}" aria-pressed="${i===current}" title="${h(x.title)} · ${status}"
   aria-label="第 ${i+1} 个，${h(x.title)}，${status}">
   <span class="v-core" aria-hidden="true"></span>${V_BEACON}
   <span class="v-label">${h(name)}${(sub||abbr)?`<small>${h(sub||abbr)}</small>`:''}</span></button>`;
 }).join('');
}
function seaRelations(c,edges,byId,p,pts){
 const related=edges.filter(e=>e.from===p.id||e.to===p.id);
 const other=e=>byId.get(e.from===p.id?e.to:e.from);
 const out=[];
 for(const e of related){
  const x=other(e);if(!x)continue;
  const idx=pts.indexOf(x);
  const weak=e.kind==='keyword'||e.kind==='context';
  const why=e.kind==='prerequisite'?(e.to===p.id?'先理解这个':'它建立在这个之上'):e.reason;
  out.push({idx,title:x.title,why,weak,order:idx>=0?(idx===pts.indexOf(p)+1||idx===pts.indexOf(p)-1?0:weak?2:1):3});
 }
 out.sort((a,b)=>a.order-b.order);
 return out.slice(0,6).map(r=>`<button type="button" class="v-link${r.weak?' weak':''}" data-vrel="${r.idx}">
  <svg class="v-dot" aria-hidden="true" viewBox="0 0 10 10"><path d="M5 0 10 5 5 10 0 5Z"/></svg>
  <span>${h(r.title)}<small>${h(r.why)}</small></span>${ico('right',15)}</button>`).join('');
}
function seaPracticeHTML(c,p){
 const q=(p.questions||[])[0];
 const prompt=q?String(q.stem||''):(p.blank?'填空：'+p.blank:'');
 if(!prompt)return '';
 const answer=q?(Array.isArray(q.answer)?q.answer.join('、'):String(q.answer??''))+(q.explanation?'　'+q.explanation:''):(p.key||p.body||'');
 return `<button class="v-mini" aria-expanded="false" aria-controls="v-exercise"><span>${ico('flash',17)}试做一道题</span>${ico('down',15)}</button>
  <div class="v-practice" id="v-exercise" hidden><p>${h(prompt)}</p>
  <button type="button" data-vcheck aria-expanded="false" aria-controls="v-answer">核对答案</button>
  <p class="v-key" id="v-answer" hidden>${h(answer)}</p></div>`;
}
function seaReadingHTML(c,pts,edges,byId,p,index){
 const src=sourceOf(c,p),ex=p.explanation&&p.explanation!==p.body?p.explanation:'';
 const abbr=seaAbbr(p);
 return `<div class="v-order"><span>考点 <b>${seaPad(index+1)}</b> / ${seaPad(pts.length)}</span>
  <div class="v-step"><a class="v-back" href="#atlas/${h(c.id)}/${h(p.id)}" title="在知屿查看这个考点">回到知屿</a>
  <button type="button" data-vstep="-1" aria-label="上一个考点">${ico('left',16)}</button>
  <button type="button" data-vstep="1" aria-label="下一个考点">${ico('right',16)}</button></div></div>
 <article class="v-term"><div aria-live="polite">
  <h2 class="v-name">${h(p.title)}${abbr&&p.title.toUpperCase().includes(abbr)?`<span class="v-abbr">${abbr}</span>`:''}</h2>
  ${p.section?`<i class="v-latin">${h(p.section)}</i>`:''}
  <p class="v-desc">${h(p.body)}</p>${ex?`<p class="v-desc">${h(ex)}</p>`:''}</div>
  ${p.quote||src?`<button type="button" class="v-source" aria-expanded="false" aria-controls="v-quote">${ico('file',15)}${h(src?.name||'资料摘录')}　${h(src?.pages?.[p.page]?.label||'')} ${ico('down',14)}</button>
  <p class="v-excerpt" id="v-quote" hidden>${h(p.quote||'这一段没有单独摘录，点开资料可看上下文。')}</p>`:''}
 </article>
 <section class="v-relations"><h3 class="v-topic">${ico('link',17)}关联考点</h3>
  <div class="v-links">${seaRelations(c,edges,byId,p,pts)||'<p class="v-none">暂时没有发现可靠关联，可以继续补充同一主题的资料。</p>'}</div></section>
 <div class="v-action">${seaPracticeHTML(c,p)}
  <button type="button" class="v-study" data-do="sea-study">${ico('flash',17)}${pts.length>1?'开始串联练习':'开始考点练习'}</button>
  ${pts.length>1?`<button type="button" class="v-outline" data-do="outline-sea">${ico('book',16)}全组串讲</button>`:''}</div>
 <p class="v-note">星图顺序按前置知识、原文提及、共同关键词整理；虚线为同组快捷方式，可点开出处核对。</p>`;
}
function seaView(c){
 if(!c.points.length)return studyTitle(c,true)+`<section class="panel">${noPoints(c)}</section>`;
 const {byId,topics,edges}=connectionsFor(c);
 const fromRoute=byId.get(route[2]);
 const weakest=ranking(c).find(p=>missed(p)||!p.track?.ok);
 const topic=topics.find(t=>t.ids.includes((fromRoute||weakest)?.id))||topics[0];
 const pts=topic.ids.map(id=>byId.get(id)),p=fromRoute||pts[0],index=Math.max(0,pts.indexOf(p));
 seaVisit={c,topic,index,pts,p,topics,byId,edges};
 const position=topics.indexOf(topic);
 const labels=topics.map((t,i)=>[t.ids[0],`${i+1}. ${t.title}（${t.ids.length} 个考点）`]);
 const known=pts.filter(x=>x.track?.ok).length;
 const wrongAll=state.courses.filter(x=>x.sample==null).reduce((a,x)=>a+stats(x).wrong,0);
 return `<div id="voyager">
 <header class="v-nav">
  <a class="v-mark" href="#home"><svg viewBox="0 0 42 46" aria-hidden="true"><path d="M20 4 3 30l17-4Z" fill="#dbeafe"/><path d="m23 13 14 17-14-4z" fill="#91b4da"/><path d="M1 32q20 6 40 0l-8 9H10z" fill="#eacc9a"/><path d="M32 1q.6 7.2 8 8-7.4.8-8 8-.8-7.2-8-8 7.2-.8 8-8" fill="#f3d89e"/></svg>知屿行舟</a>
  <div class="v-navlist" id="v-navlist">
   <nav aria-label="知新"><span>知新</span><a href="#home">我的资料</a><a href="#atlas/${h(c.id)}">知屿</a><a href="#sea/${h(c.id)}" aria-current="page">行海</a><a href="#darkroom">线索</a><a href="#shelf">观澜</a></nav>
   <nav aria-label="温故"><span>温故</span><a href="#plan">复习计划</a><a href="#wrong">错题本${wrongAll?` <em>${wrongAll}</em>`:''}</a></nav>
   <button type="button" class="v-nav-settings" data-do="settings" aria-label="设置与备份">${ico('gear',16)}设置与备份</button>
  </div>
  <div class="v-tools">
   <button type="button" data-do="search-all" aria-label="搜索资料" title="搜索资料">${ico('search',19)}</button>
   ${guestLock(`<button type="button" data-do="generate" data-c="${h(c.id)}" class="v-upload" aria-label="AI 生成考点" title="AI 生成考点">${ico('ai',18)}<span>AI 生成</span></button>`)}
   ${guestLock(`<button type="button" data-do="add" aria-label="添加资料" title="添加资料">${ico('plus',19)}<span>添加资料</span></button>`)}
   <button type="button" data-do="course-menu" data-c="${h(c.id)}" aria-label="课程选项" title="课程选项">${ico('more',19)}</button>
   <button type="button" class="v-user" data-do="settings" aria-label="设置与备份" title="设置与备份">${h(Array.from(state.name)[0]||'同')}</button>
   <button type="button" class="v-menu" aria-label="学习导航" aria-expanded="false" aria-controls="v-navlist">${ico('menu',20)}</button>
  </div>
 </header>
 <main class="v-atlas">
  <section class="v-sky" aria-label="知识星图">
   <canvas id="v-field" aria-hidden="true"></canvas>
   <div class="v-top">
    <div><div class="v-meta">${ico('book',17)}<label class="v-course"><select id="choose-course" aria-label="切换课程">${pick(orderedCourses().map(x=>[x.id,x.name]),c.id)}</select></label><i>/</i>
     <label class="v-topic-select" title="${h(topic.title)}"><span aria-hidden="true">第 ${position+1} 组 · ${h(topic.title)}</span>${ico('down',14)}<select id="sea-topic" aria-label="切换学习主题">${pick(labels,topic.ids[0])}</select></label></div>
     <h1>${h(topic.title)}</h1></div>
    <div class="v-progress"><div>已练对 <strong>${known} / ${pts.length}</strong></div><progress max="${pts.length}" value="${known}" aria-label="本组已练对进度"></progress></div>
   </div>
   <div class="v-map" role="group" aria-label="知识星图，选择考点查看讲解">
    <svg class="v-wire" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">${seaWires(pts,edges,index)}</svg>
    ${seaNodes(pts,index)}</div>
   <div class="v-colophon">
    <div class="v-legend"><span>${ico('target',15)}当前考点</span><span><i></i>已练对</span><span><i class="dim"></i>待复习</span></div>
    <button type="button" class="v-modes" aria-pressed="true" title="显示或隐藏星图刻度与经纬线">${ico('compass',17)}<span>隐藏网格</span></button>
   </div>
  </section>
  <aside class="v-reading" aria-label="考点讲解">${seaReadingHTML(c,pts,edges,byId,p,index)}</aside>
 </main>
</div>`;
}
// In-place selection: the sky stays put, only the reading column and wires move.
function seaSelect(i){
 const v=seaVisit;if(!v)return;
 const n=v.pts.length,k=((i%n)+n)%n;
 v.index=k;v.p=v.pts[k];
 const root=document.getElementById('voyager');if(!root)return;
 root.querySelectorAll('.v-node').forEach((el,j)=>el.setAttribute('aria-pressed',String(j===k)));
 root.querySelector('.v-wire').innerHTML=seaWires(v.pts,v.edges,k);
 const rd=root.querySelector('.v-reading');
 rd.innerHTML=seaReadingHTML(v.c,v.pts,v.edges,v.byId,v.p,k);
 history.replaceState(null,'','#sea/'+v.c.id+'/'+v.p.id);
}
function reflectText(p,edge,x){
 const a='「'+h(p.title)+'」', b='「'+h(x.title)+'」';
 if(edge.kind==='prerequisite')return `解释${edge.to===p.id?a:b}时，用到了${edge.to===p.id?b:a}的哪个条件？`;
 if(edge.kind==='mention')return `${edge.to===p.id?a:b}的原文为什么要提到${edge.to===p.id?b:a}？`;
 if(edge.kind==='keyword')return `${a}与${b}用到了相同的词，在两处的含义有什么区别？`;
 return `用自己的话说说，${a}和${b}分别解决了什么问题？`;
}
async function studyPath(){
 const {c,pts,p}=seaVisit;
 // launchStudy 现在先逐点装载题库再成组；罗盘皮肤要在确认开组后才贴上去，
 // 否则会误贴到上一轮的旧 practice 对象。
 const started=await launchStudy(c,'mix',null,pts);
 if(started&&practice){practice.returnTo='sea/'+c.id+'/'+p.id;practice.compass=true}
}
// A compact, source-grounded outline. Use a sentence from the point itself,
// and label the actual evidence on each link instead of inferring causality.
function topicOutline(points,edges){
 const members=new Set(points.map(x=>x.id));
 const local=edges.filter(e=>members.has(e.from)&&members.has(e.to));
 const weight={prerequisite:6,mention:4,keyword:2,context:1};
 const neighbors=id=>local.filter(e=>e.from===id||e.to===id);
 const importance=x=>neighbors(x.id).reduce((sum,e)=>sum+weight[e.kind],0);
 const center=points.reduce((a,b)=>importance(a)>=importance(b)?a:b);
 const rows=points.map((p,i)=>{
  const previous=points[i-1];
  const link=previous&&neighbors(p.id).find(e=>e.from===previous.id||e.to===previous.id);
  const text=String(p.body||p.quote||'').trim();
  const sentences=text.match(/[^。！？\n]+[。！？]?/gu)||[];
  const focus=sentences.find(x=>x.includes(p.title)&&x.trim().length>p.title.length+2)||sentences[0]||text;
  return {p,link,focus:focus.length>180?focus.slice(0,180)+'…':focus};
 });
 const ties=neighbors(center.id).filter(e=>e.kind==='prerequisite'||e.kind==='mention');
 return {center,rows,ties};
}
function openOutline(){
 const {c,pts}=seaVisit;
 const {byId,edges}=connectionsFor(c);
 const {center,rows,ties}=topicOutline(pts,edges);
 const title=x=>'「'+h(x.title)+'」';
 const anchor=ties.length?`以${title(center)}为线索，重点对照${[...new Set(ties.map(e=>title(byId.get(e.from===center.id?e.to:e.from))))].join('、')}。`:
 `按本组内容逐项对照，从${title(pts[0])}读到${title(pts.at(-1))}。`;
 const passage=rows.map(({p,link,focus},i)=>`<div class="outline-item">
 ${link?`<div class="outline-bridge">${ico('link',14)}<b>${h(edgeLabels[link.kind])}</b><span>${h(link.reason)}</span></div>`:''}
 <div class="outline-title"><span>${i+1}</span><a href="#sea/${h(c.id)}/${h(p.id)}">${h(p.title)} ${ico('right',14)}</a></div>
 <div class="outline-fact"><p>${h(focus)}</p>${reference(c,p)}</div></div>`).join('');
 pop('全组串讲',`<div class="outline-view"><p class="note">${anchor}</p>
 <div class="between"><b>${pts.length} 个考点 · ${new Set(pts.map(x=>x.sourceId)).size} 份资料</b>
 <button class="textlink" id="recall" aria-pressed="false">隐藏释义，试着复述</button></div>
 ${passage}<div class="actions">${btn('close','返回阅读','','white')}${btn('sea-study','串联练习','flash')}</div></div>`,'wide');
 $('#recall').onclick=e=>{
  const hidden=$('.outline-view').classList.toggle('recalling');
  e.currentTarget.setAttribute('aria-pressed',hidden);
  e.currentTarget.textContent=hidden?'显示全部释义':'隐藏释义，试着复述';
 };
}
