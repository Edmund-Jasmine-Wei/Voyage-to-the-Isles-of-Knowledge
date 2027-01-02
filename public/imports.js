'use strict';

function courseFields(c={}){
 const minutes=[10,15,20,30,45,60,90,120,180,240];
 if(c.minutes&&!minutes.includes(c.minutes))minutes.push(c.minutes);
 return `<label class="field">${h(t('课程名称'))}<input id="courseName" required maxlength="${Math.max(36,c.name?.length||0)}" placeholder="${h(t('例如，大学物理'))}" value="${h(c.name||'')}"></label>
 <div class="form-row">
  <label class="field">${h(t('考试日期'))}<input type="date" id="exam" min="2000-01-01" max="2100-12-31" value="${h(c.exam??dateKey(7))}"></label>
  <label class="field">${h(t('目标成绩'))}<select id="goal">${pick(Object.entries(goals),c.goal||80)}</select></label>
  <label class="field">${h(t('每天复习'))}<select id="minutes">${pick(minutes.sort((a,b)=>a-b).map(m=>[m,t('{n} 分钟',{n:m})]),c.minutes||30)}</select></label>
 </div>`;
}
function readCourse(){
 const name=$('#courseName').value.trim();
 if(!name){$('#courseName').focus();throw Error(t('请填写课程名称。'))}
 if(!$('#exam').checkValidity()){$('#exam').focus();throw Error(t('请检查考试日期。'))}
 return {name,exam:$('#exam').value,goal:+$('#goal').value,minutes:+$('#minutes').value};
}
function courseCover(name){
 return /海|英语|船/.test(name)?0:/管理|历史|文|哲|马克思/.test(name)?2:/数|理|计算|化学/.test(name)?1:3;
}
function courseSettings(c){
 const createId=c?.id||uid();
 pop(c?t('课程设置'):t('新建课程'),`<form id="courseForm" class="stack">
  ${courseFields(c)}
  <fieldset class="covers"><legend>${h(t('课程封面'))}</legend><div>
   ${Array.from({length:4},(_,i)=>{const coverLabel=t('封面 {n}',{n:i+1});return `<label><input name="cover" type="radio" value="${i}" aria-label="${h(coverLabel)}" ${(c?.cover??3)===i?'checked':''}>
    <img src="${['assets/book0.svg','assets/book1.svg','assets/book2.svg','assets/book3.svg'][i]}" alt=""><span>${ico('check',14)}</span></label>`}).join('')}
  </div></fieldset>
  ${c?`<div class="course-tools">${btn('share','分享课程','download','white small',`data-c="${h(c.id)}"`)}
   ${btn('remove','删除课程','trash','clear-danger small',`data-c="${h(c.id)}"`)}</div>`:''}
  <div class="material-error" role="alert"></div>
  <div class="actions">${btn('close','取消','','white')}<button type="submit" class="btn primary">${h(c?t('保存设置'):t('创建课程'))}</button></div></form>`,'material-dialog');
 const form=$('#courseForm'),saveButton=form.querySelector('[type="submit"]');
 let verifyCreate=false;
 form.onsubmit=async e=>{
  e.preventDefault();
  if(saveButton.disabled)return;
  const error=form.querySelector('[role="alert"]');
  try{
   const fields=readCourse();
   fields.cover=+form.elements.cover.value;
   for(const field of form.elements)field.disabled=true;
   saveButton.textContent=t('正在保存…');
   error.textContent='';
   // A timeout can happen after the server has already created this course.
   let created;
   if(verifyCreate)created=(await apiGet('/api/workspace?summary=1')).courses.find(x=>x.id===createId);
   verifyCreate=!c;
   // 课程设置离线走队列（D4 courses POST/PATCH）；body 超 32KB 由 outbox 上限拒收并中文提示。
   const result=c||created?await apiWrite('PATCH','/api/courses/'+createId,fields,()=>({...(c||created),...fields,updated:Date.now()})):await apiWrite('POST','/api/courses',{...fields,id:createId},()=>({...fields,id:createId,sources:[],points:[],history:[],updated:Date.now()}));
   if(c)Object.assign(c,result);
   else if(!getCourse(result.id))state.courses.unshift(result);
   if(form.isConnected){if(route[0]==='plan')render();else navigate('course/'+result.id)}
  }catch(err){
   for(const field of form.elements)field.disabled=false;
   saveButton.textContent=c?t('保存设置'):t('创建课程');
   error.textContent=err.message;
  }
 };
}
function inferType(name){return /重点|范围|考纲|提纲/.test(name)?'focus':/真题|试题|试卷|习题/.test(name)?'exam':/\.pptx|课件|教材/i.test(name)?'slides':'notes'}

// A deselected auto-generated term must not return as another question's
// distractor. Leave original exam options (quoted in full) exactly as written.
function reviewedCards(cards,included){
 const blocked=new Set(cards.filter((_,i)=>!included.has(i)).map(p=>p.key));
 return cards.filter((_,i)=>included.has(i)).map(p=>{
  if(!p.choices.some(c=>blocked.has(c))||p.choices.every(c=>p.body.includes(c)))return p;
  const choices=p.choices.filter(c=>c===p.key||!blocked.has(c));
  return {...p,choices:choices.length>=2?choices:[]};
 });
}

function importDialog(asText=false,c){
 pop(c?t('添加资料'):t('导入复习资料'),`<form class="stack" id="importForm" novalidate>
  ${typeof guestLocked==='function'&&guestLocked()?`<div class="note" role="note">${h(t('导入会把资料写进你的个人空间——游客模式下不可用。请先登录后再上传。'))}<button type="button" class="btn white small" data-do="guest-login">${h(t('登录 / 注册'))}</button></div>`:''}
  <fieldset id="materialControls" class="material-controls">
   <div class="tabs" role="group" aria-label="${h(t('添加方式'))}">
    <button type="button" id="filesTab" aria-controls="fileArea">${ico('upload',17)}${h(t('上传文件'))}</button>
    <button type="button" id="textTab" aria-controls="textArea">${ico('paste',17)}${h(t('粘贴文本'))}</button>
   </div>
   <div id="fileArea">
    <input id="files" type="file" accept=".pdf,.docx,.pptx,.md,.txt" hidden multiple>
    <button class="drop" id="drop" type="button">
     <span class="material-upload">${ico('upload',22)}</span>
     <span><strong>${h(t('选择文件'))}</strong><span class="material-drag"> ${h(t('或拖放到这里'))}</span>
     <small>${h(t('PDF、DOCX、PPTX、TXT、MD　每份最多 30 MB，支持多选'))}</small></span>
    </button>
   </div>
   <div id="textArea">
    <label class="field">${h(t('复习资料'))}<textarea placeholder="${h(t('粘贴课堂笔记、概念定义，或带答案的题目。建议每行一条。'))}&#10;${h(t('例如，边际成本是增加一单位产量所增加的总成本。'))}" id="notes" rows="5" maxlength="500000"></textarea></label>
    <div class="between material-plaintext"><select aria-label="${h(t('文本资料类型'))}" id="textType">${pick(Object.entries(types),'notes')}</select><span id="textCount" class="dim">${h(t('{n} / 500,000 字',{n:'0'}))}</span></div>
   </div>
   <div id="fileIssues" role="alert" class="material-error"></div>
   <div id="selectedFiles"></div>
   <div class="destination">
    <label class="field">${h(t('导入到'))}<select id="target">${pick([['','新建课程'],...state.courses.map(x=>[x.id,x.name])],c?.id||'')}</select></label>
    <div id="newFields">${courseFields()}</div>
   </div>
   <label class="review-check"><input type="checkbox" id="checkBeforeSave">${h(t('保存前核对题目'))}</label>
  </fieldset>
  <section id="importReview" class="import-review" hidden></section>
  <div class="inline dim material-hint">${ico('lock',15)}<span>${h(t('在本机整理，每批最多 12 份资料、200 个考点。未提取出考点时保留原文，之后可选择 AI 生成。'))}</span></div>
  <div id="importProgress" hidden role="status"><div></div><progress max="100" value="0" aria-label="${h(t('导入进度'))}"></progress></div>
  <div role="alert" class="material-error" id="importError" tabindex="-1"></div>
  <div class="actions import-actions">
   <span id="importCount" class="dim" aria-live="polite"></span>
   ${btn('close','取消','','white')}
   <button type="button" id="reviewBack" class="btn white" hidden>${h(t('返回调整'))}</button>
   <button type="button" id="openImported" class="btn white" hidden>${h(t('查看课程'))}</button>
   <button type="submit" class="btn primary" id="generate">${ico('layers',17)}${h(t('导入并提取考点'))}</button>
  </div>
 </form>`,'wide material-dialog');
 const form=$('#importForm'), controls=$('#materialControls'), drop=$('#drop'), file=$('#files');
 const notes=$('#notes'),textType=$('#textType'),target=$('#target'),name=$('#courseName');
 const error=$('#importError'),issues=$('#fileIssues'),generate=$('#generate'),open=$('#openImported');
 const progressBox=$('#importProgress'),list=$('#selectedFiles'),cancel=form.querySelector('[data-do="close"]');
 const check=$('#checkBeforeSave'),reviewBox=$('#importReview'),back=$('#reviewBack'),excluded=new Set();
 let review=null;
 const files=[], draftId=uid(), rejected=[];
 let pasted=null, destination='', busy=false, attempted=false, suggested='', needsRefresh=false;
 const entries=()=>pasted?[...files,pasted]:files;
 const pending=()=>entries().filter(row=>!row.saved);
 const size=f=>f.size>=1048576?(f.size/1048576).toFixed(1)+' MB':Math.max(1,Math.ceil(f.size/1024))+' KB';
 const destinationChanged=()=>{
  $('#newFields').hidden=!!target.value;
  name.required=!target.value;
  if(!destination)for(const row of entries())row.error='';
  error.textContent='';
  updateList();
 };
 function toggle(text){
  asText=text;
  for(const [tab,active] of [[$('#filesTab'),!text],[$('#textTab'),text]]){
   tab.classList.toggle('active',active);
   tab.setAttribute('aria-pressed',String(active));
  }
  $('#fileArea').hidden=text;
  $('#textArea').hidden=!text;
  if(text)notes.focus();
 }
 $('#filesTab').onclick=()=>toggle(false);
 $('#textTab').onclick=()=>toggle(true);
 target.onchange=destinationChanged;
 function updateList(){
  const all=entries(), queue=pending();
  drop.classList.toggle('has-files',!!files.length);
  drop.querySelector('strong').textContent=files.length?t('继续添加文件'):t('选择文件');
  $('#importCount').textContent=all.length?t('待导入 {n} 份',{n:queue.length}):'';
  const guest=typeof guestLocked==='function'&&guestLocked();
  generate.disabled=busy||guest;
  if(guest&&!busy){generate.setAttribute('aria-disabled','true');generate.title=t('登录后使用');}
  if(!busy){
   generate.innerHTML=ico('layers',17)+(needsRefresh?t('确认保存结果'):attempted&&queue.some(x=>x.error)?t('重试未完成'):check.checked?t('提取并核对'):t('导入并提取考点'));
   generate.hidden=!!destination&&!queue.length&&!needsRefresh;
   open.hidden=!destination||needsRefresh;
   cancel.hidden=!open.hidden;
   target.disabled=!!destination;
   controls.disabled=needsRefresh||!!review;
   if(review){
    cancel.hidden=open.hidden=true;
    syncReview();
   }
  }
  issues.textContent=rejected.join('\n');
  list.innerHTML=all.map((row,i)=>{
   const label=row.file?row.file.name:t('粘贴的文本');
   const info=row.saved?(row.added?t('已保存 · {n} 个新考点',{n:row.added}):t('已保存原文 · 暂无新考点')):row.error||row.status||(row.file?size(row.file):t('将一同导入'));
   const tone=row.saved?'saved':row.error?'failed':'';
   return `<div class="file-row ${tone}">
    <span class="material-file">${ico(row.saved?'circle':row.file?'file':'paste',18)}</span>
    <div class="file-info"><b title="${h(label)}">${h(label)}</b><span>${h(info)}</span>${row.warning?`<small>${h(row.warning)}</small>`:''}</div>
    ${row.file&&!row.saved?`<select aria-label="${h(t('资料类型 · {label}',{label}))}" data-file="${i}">${pick(Object.entries(types),row.type)}</select>`:`<span class="dim">${h(t(types[row.type]))}</span>`}
    ${row.saved?'':iconBtn('unpick','close',row.file?'移除文件':'清空文本',`data-index="${i}"`)}
   </div>`;
  }).join('');
 }
 list.onchange=e=>{
  const index=e.target.dataset.file;
  if(index===undefined||busy)return;
  files[+index].type=e.target.value;
  if(files[+index].error){
   files[+index].error='';
   updateList();
   list.querySelector(`[data-file="${index}"]`)?.focus();
  }
 };
 list.onclick=e=>{
  const b=e.target.closest('[data-index]');
  if(!b||busy)return;
  const row=entries()[+b.dataset.index];
  if(!row||row.saved)return;
  if(row===pasted){notes.value='';notes.oninput()}
  else files.splice(+b.dataset.index,1);
  if(name.value===suggested)suggestName();
  error.textContent='';
  updateList();
 };
 function suggestName(){
  suggested=(files[0]?.file.name||'').replace(/\.[^.]+$/,'').slice(0,36);
  name.value=suggested;
 }
 function add(fileList){
  if(busy||needsRefresh)return;
  error.textContent='';
  rejected.length=0;
  for(const f of fileList){
   const issue=!/\.(pdf|docx|pptx|txt|md)$/i.test(f.name)?t('不支持该格式'):
    f.size>30*1024*1024?t('超过 30 MB'):!f.size?t('文件为空'):
    files.some(r=>r.file.name===f.name&&r.file.size===f.size&&r.file.lastModified===f.lastModified)?t('已在列表中'):
    pending().length>=12?t('本批已满，请分批导入'):'';
   if(issue){rejected.push(t('{name} 未添加，{issue}。',{name:f.name,issue})); continue}
   files.push({id:uid(),file:f,type:inferType(f.name)});
  }
  if(!name.value)suggestName();
  updateList();
 }
 file.onchange=()=>{add(file.files);file.value=''};
 drop.onclick=()=>file.click();
 form.ondragover=e=>{
  if(!e.dataTransfer.types.includes('Files'))return;
  e.preventDefault();
  if(!busy&&!review&&!asText&&!needsRefresh)drop.classList.add('over');
 };
 form.ondragleave=e=>{if(!form.contains(e.relatedTarget))drop.classList.remove('over')};
 form.ondrop=e=>{
  if(!e.dataTransfer.files.length)return;
  e.preventDefault();drop.classList.remove('over');
  if(!busy&&!review&&!needsRefresh){toggle(false);add(e.dataTransfer.files)}
 };
 notes.oninput=()=>{
  $('#textCount').textContent=t('{n} / 500,000 字',{n:notes.value.length.toLocaleString('zh-CN')});
  const text=notes.value.trim();
  if(!pasted?.saved)pasted=text?{id:uid(),type:textType.value,pages:[{label:t('正文'),text}]}:null;
  error.textContent='';
  updateList();
 };
 textType.onchange=()=>{if(pasted)pasted.type=textType.value;updateList()};
 // Native maxlength can silently truncate a long paste.
 notes.onpaste=e=>{
  const s=e.clipboardData?.getData('text/plain');
  if(s&&notes.value.length+notes.selectionStart-notes.selectionEnd+s.length>notes.maxLength){
   e.preventDefault();error.textContent=t('这段文字太长，未粘贴。请分成每份不超过 50 万字的资料。');
  }
 };
 destinationChanged();
 toggle(asText);

 // Pause before the first write, using the current dialog and parsed pages.
 // Cancelling here leaves both the course and its original documents untouched.
 function showReview(batch){
  review=batch;
  const byId=new Map(batch.sources.map(s=>[s.id,s]));
  reviewBox.innerHTML=`<div class="between">
   <strong tabindex="-1">${h(t('核对要导入的题目'))}</strong>
   <label class="review-check"><input type="checkbox" id="reviewAll" checked>${h(t('全选题目'))}</label>
  </div>
  <p class="dim">${h(t('取消勾选就不会生成对应考点和练习，资料原文仍会保留。'))}</p>
  <div class="review-items">${batch.remaining.map((p,i)=>{
   const s=byId.get(p.sourceId),where=[s.name,s.pages[p.page]?.label].filter(Boolean).join(' · ');
   return `<div class="review-item">
    <label><input type="checkbox" data-card="${i}" ${excluded.has(p.body)?'':'checked'}>
     <span>${h(p.question)}<small>${h(where)}</small></span></label>
    <details><summary>${h(t('查看原文'))}</summary><blockquote>${h(p.quote)}</blockquote></details>
   </div>`;
  }).join('')}</div>`;
  reviewBox.hidden=back.hidden=false;
  controls.hidden=form.querySelector('.material-hint').hidden=true;
  reviewBox.onchange=e=>{
   const all=$('#reviewAll');
   if(e.target===all)for(const box of reviewBox.querySelectorAll('[data-card]'))box.checked=all.checked;
   syncReview();
  };
  reviewBox.querySelector('strong').focus();
 }
 function syncReview(){
  const boxes=[...reviewBox.querySelectorAll('[data-card]')];
  const count=boxes.filter(b=>b.checked).length;
  const all=$('#reviewAll');
  all.checked=count===boxes.length;
  all.indeterminate=count>0&&count<boxes.length;
  $('#importCount').textContent=t('已选 {n} / {total} 题',{n:count,total:boxes.length});
  generate.textContent=count?t('确认导入'):t('仅保存原文');
 }
 function hideReview(){
  review=null;
  reviewBox.onchange=null;
  reviewBox.replaceChildren();
  reviewBox.hidden=back.hidden=true;
  controls.hidden=form.querySelector('.material-hint').hidden=false;
 }
 back.onclick=()=>{if(!busy){hideReview();updateList();check.focus()}};
 check.onchange=updateList;

 function showProgress(label,percent){
  progressBox.hidden=false;
  progressBox.firstElementChild.textContent=label;
  progressBox.querySelector('progress').value=percent;
 }
 function lock(on){
  busy=on;
  controls.disabled=on;
  generate.disabled=on;
  open.disabled=on;
  cancel.disabled=on;
  const close=modal.querySelector('.modal-head [data-do="close"]');
  if(close)close.disabled=on;
  form.setAttribute('aria-busy',String(on));
  if(on){
   generate.textContent=t('正在导入…');
   modal.addEventListener('cancel',protect,{capture:true});
  }else{
   modal.removeEventListener('cancel',protect,true);
   progressBox.hidden=true;
  }
 }
 function protect(e){
  if(!form.isConnected)return;
  e.preventDefault();e.stopImmediatePropagation();
  notify('正在处理资料，请稍候。');
 }
 function visit(){
  ui.panel='points';ui.scope='all';navigate('course/'+destination);
 }
 open.onclick=()=>{if(!busy&&destination)visit()};

 // The Java source endpoint commits one transaction per source. Keep stable
 // IDs through retries, including a write whose HTTP response was lost.
 function bindCourse(course){
  destination=course.id;
  if(![...target.options].some(o=>o.value===course.id))target.add(new Option(course.name,course.id));
  target.value=course.id;
  target.disabled=true;
  $('#newFields').hidden=true;
 }
 async function reconcile(){
  const workspace=await apiGet('/api/workspace?summary=1');
  state=workspace;
  const course=getCourse(destination||draftId);
  if(!course){
   if(destination)throw Error(t('找不到目标课程，请刷新后确认课程是否仍在。'));
   needsRefresh=false;
   return;
  }
  bindCourse(course);
  const ids=new Set(course.sources.map(s=>s.id));
  for(const row of entries()){
   if(!ids.has(row.id))continue;
   row.saved=true;
   row.error='';
   row.added=course.points.filter(p=>p.sourceId===row.id).length;
  }
  needsRefresh=false;
 }
 async function readSources(queue,courseName,old){
  const sources=[];
  // Match Store.sourceContent without changing the text used for citations.
  const content=pages=>pages.map(p=>p.text).join('\n').replace(/[\s\u0085\u200b\u2060]+/gu,' ').trim();
  // 摘要启动里旧资料只有 label：去重比对前先按需补齐旧资料正文（走文本缓存，不整包重传）。
  if(old?.sources?.length)await Promise.all(old.sources.map(s=>ensureSourceText(old.id,s.id).catch(()=>{})));
  const seen=new Set((old?.sources||[]).map(s=>content(s.pages)));
  let count=0;
  for(const [i,row] of queue.entries()){
   if(!form.isConnected)return [];
   row.error='';
   row.status=t('正在读取');
   updateList();
   showProgress(t('读取资料 {i} / {n}',{i:i+1,n:queue.length}),Math.round(55*i/queue.length));
   try{
    if(!row.pages){
     const f=row.file;
     const result=await api('/api/parse?name='+encodeURIComponent(f.name),f,true);
     row.pages=result.pages;
     row.warning=(result.warnings||[]).join(' ');
    }
    const text=content(row.pages||[]);
    if(text.includes('\0')||!/[\p{L}\p{Nd}]/u.test(text))throw Error(t('未读到有效文字，请改用可复制的文档或粘贴文字。'));
    if(seen.has(text))throw Error(t('课程或本批次中已有相同内容的资料。'));
    const length=row.pages.reduce((n,p)=>n+p.text.length,0);
    if(count+length>2000000)throw Error(t('本批合计超过 200 万字，请在本批完成后单独重试。'));
    seen.add(text);
    count+=length;
    const filename=row.file?.name||t('{name} · 笔记 {n}',{name:courseName,n:(old?.sources.length||0)+1});
    sources.push({id:row.id,name:filename,type:row.type,pages:row.pages});
    row.status=t('已读取');
   }catch(err){row.error=err.message;row.status=''}
  }
  return sources;
 }
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  if(typeof guestLocked==='function'&&guestLocked()){error.textContent=t('游客模式下不可用。请先登录后再上传资料。');return;}
  error.textContent='';
  if(!pending().length&&!needsRefresh){
   error.textContent=asText?t('请先粘贴复习资料。'):t('请先选择要导入的文件。');
   (asText?notes:drop).focus();
   return;
  }
  if(pending().length>12){error.textContent=t('每批最多 12 份，粘贴的文本也占一份。请移除部分文件。');return}
  let fields;
  // Check native date constraints before the enclosing fieldset is disabled.
  if(!target.value){
   try{fields=readCourse()}
   catch(err){error.textContent=err.message;return}
  }
  try{
   lock(true);
   if(needsRefresh){showProgress(t('正在核对上次保存结果'),5);await reconcile()}
   if(!form.isConnected)return;
   const old=getCourse(target.value);
   if(target.value&&!old)throw Error(t('目标课程已变更，请重新选择。'));
   const queue=pending();
   let sources,extracted,remaining;
   if(review){
    ({sources,extracted,remaining}=review);
    const selected=new Set([...reviewBox.querySelectorAll('[data-card]:checked')].map(box=>+box.dataset.card));
    remaining.forEach((p,i)=>{if(selected.has(i))excluded.delete(p.body);else excluded.add(p.body)});
    remaining=reviewedCards(remaining,selected);
    hideReview();
   }else{
    sources=await readSources(queue,old?.name||fields?.name,old);
    if(!form.isConnected)return;
    showProgress(t('正在整理考点和练习'),58);
    updateList();
    await new Promise(r=>setTimeout(r,0));
    let oldPoints=old?.points||[];
    if(oldPoints.length&&oldPoints.every(p=>p.body===undefined)){
     // 摘要态需要补齐正文，避免把已有考点重复列入核对和保存。
     const full=await apiGet('/api/workspace');
     oldPoints=(full.courses||[]).find(x=>x.id===old.id)?.points||[];
    }
    if(!form.isConnected)return;
    const existing=new Set(oldPoints.map(p=>p.body));
    extracted=StudyEngine.extract(sources);
    remaining=extracted.filter(p=>!existing.has(p.body));
    if(check.checked&&remaining.length){
     showReview({sources,extracted,remaining});
     return;
    }
   }
   const groups=[];
   for(const source of sources){
    const row=queue.find(x=>x.id===source.id);
    const cards=remaining.filter(x=>x.sourceId===source.id);
    groups.push({row,source,cards});
   }
   if(groups.length&&!destination){
    if(old)bindCourse(old);
    else{
     showProgress(t('正在创建课程'),62);
     needsRefresh=true;
     const created=await api('/api/courses',{...fields,id:draftId,cover:courseCover(fields.name)});
     state.courses.unshift(created);
     bindCourse(created);
    }
   }
   for(const [i,{row,source,cards}] of groups.entries()){
    if(!form.isConnected)return;
    row.status=t('正在保存');
    updateList();
    showProgress(t('保存资料 {i} / {n}',{i:i+1,n:groups.length}),Math.round(65+30*i/groups.length));
    needsRefresh=true;
    try{
     const payload=cards.length?{source,cards}:{source,cards,sourceOnly:true};
     const result=await api(`/api/courses/${destination}/sources`,payload);
     dropSourceText(destination,source.id); // 重试沿用同一 id：让可能的重写覆盖旧缓存
     dropPointStudy(destination); // 同理：重试重建的考点可能沿用旧 id，整课前缀清掉陈旧题库缓存
     row.saved=true;
     row.added=result.added;
    }catch(err){row.error=err.message}
    row.status='';
   }
   if(needsRefresh){
    showProgress(t('正在核对保存结果'),98);
    await reconcile();
   }
   if(!form.isConnected)return;
   const done=entries().filter(r=>r.saved), total=done.reduce((n,r)=>n+r.added,0);
   const cap=extracted.length===200?t('本批已达 200 个考点上限，完整原文已保留。'):'';
   if(pending().length){
    error.textContent=(done.length?t('已保存 {n} 份。',{n:done.length}):'')+t('{n} 份未导入，请检查上方提示。',{n:pending().length})+(done.length?t('重试只处理未完成的资料。'):'')+cap;
   }else if(done.length){
    const warnings=[...new Set(done.map(r=>r.warning).filter(Boolean))].join(' ');
    visit();
    const rawCount=done.filter(r=>!r.added).length;
    const summary=total?t('新增 {n} 个考点。',{n:total}):'';
    const deferred=rawCount&&excluded.size?t('{n} 份仅保留原文。',{n:rawCount}):rawCount?t('{n} 份暂未提取到新考点，已保留原文，可稍后选择 AI 生成。',{n:rawCount}):'';
    notify(t('已保存 {n} 份资料。',{n:done.length})+summary+deferred+cap+warnings+(rejected.length?t('另有 {n} 份未添加。',{n:rejected.length}):''),6000);
   }
  }catch(err){
   error.textContent=(needsRefresh?t('保存结果尚未核对，重试时会先检查已保存的资料。'):'')+err.message;
  }finally{
   attempted=true;
   modal.removeEventListener('cancel',protect,true);
   if(form.isConnected){
    lock(false);
    if(pasted?.saved){notes.disabled=true;textType.disabled=true;toggle(false)}
    for(const row of entries())row.status='';
    updateList();
    if(error.textContent)error.focus();
   }
  }
 };
}

function editPoint(c,p){
 const source=c.sources.find(s=>s.id===p.sourceId);
 const location=[source?.name,source?.pages[p.page]?.label].filter(Boolean).join(' · ');
 const excerpt=p.quote?`<div class="proof-source">
  <b>${ico('file',16)}<span>${h(location||t('原文摘录'))}</span></b>
  <blockquote tabindex="0">${h(p.quote)}</blockquote>
 </div>`:'';
 const questions=p.questions||[],flashcards=p.flashcards||[];
 const complex=questions.length>1||flashcards.length>1||questions.some(q=>
  !['single','fill'].includes(q.type)||Array.isArray(q.answer)||
  q.sourceId!==p.sourceId||q.page!==p.page||q.quote!==p.quote
 );
 // The legacy PATCH endpoint rewrites the first question and its citations.
 // Preserve richer question banks and their separate references.
 if(complex){
  pop('核对考点',`<div class="stack proof-review">
   ${excerpt}
   <div class="note">${h(t('此考点包含独立题型、闪卡或引文，当前仅可核对原文，保留原有题库。'))}</div>
   <section><b>${h(p.title)}</b><p>${h(p.body)}</p></section>
   ${flashcards.map((f,i)=>`<details><summary>${h(t('闪卡 {n} · {front}',{n:i+1,front:f.front}))}</summary><p>${h(f.back)}</p></details>`).join('')}
   ${questions.map((q,i)=>`<details><summary>${h(t('练习 {n} · {stem}',{n:i+1,stem:q.stem}))}</summary>
    ${q.options?.length?`<ol type="A">${q.options.map(s=>`<li>${h(s)}</li>`).join('')}</ol>`:''}
    <p>${h(t('参考答案'))}　${h(Array.isArray(q.answer)?q.answer.join('、'):q.answer)}</p>
    ${q.explanation?`<p>${h(q.explanation)}</p>`:''}
    ${q.quote&&q.quote!==p.quote?`<p class="muted">${h(t('引文'))}　${h(q.quote)}</p>`:''}
   </details>`).join('')}
   <div class="actions">${btn('close','完成')}</div>
  </div>`,'wide material-dialog');
  return;
 }
 const field=(key,label,rows)=>`<label class="field">${h(t(label))}
  <textarea name="${key}" rows="${rows}" ${key==='choices'?'':'maxlength="3000" required'}>${h(key==='choices'?(p.choices||[]).join('\n'):p[key])}</textarea></label>`;
 pop('校对考点',`<form id="correct" class="stack">
  ${excerpt}
  <fieldset class="proof-fields">
   ${field('title','考点名称',1)}${field('body','考点讲解',3)}
   ${ai.ai?`<div class="proof-ai"><span class="dim">${h(t('点击「AI 出题」会将考点标题及最多 1600 字摘录发送至 {provider}，可能产生费用。请核对草稿后再保存。',{provider:ai.provider}))}</span>${btn('enrich','AI 出题','ai','soft')}</div>`:''}
   <div class="proof-pair">${field('question','闪卡正面',2)}${field('answer','闪卡背面',2)}</div>
   ${field('blank','练习题干（用 ____ 表示空位）',2)}
   <div class="proof-pair">
    ${field('key','正确答案',2)}
    ${field('choices','选项（每行一个，填空题留空）',4)}
   </div>
  </fieldset>
  <div role="alert" class="material-error" tabindex="-1"></div>
  <div class="actions">${btn('close','取消','','white')}<button type="submit" class="btn primary">${h(t('保存修改'))}</button></div>
 </form>`,'wide material-dialog');
 const form=$('#correct'),enrich=form.querySelector('[data-do="enrich"]');
 const alert=form.querySelector('[role="alert"]'),fields=form.querySelector('fieldset'),save=form.querySelector('[type="submit"]');
 function working(on){
  fields.disabled=on;
  save.disabled=on;
  form.setAttribute('aria-busy',String(on));
  if(on)alert.textContent='';
 }
 if(enrich)enrich.onclick=async()=>{
  if(save.disabled)return;
  working(true);
  const label=enrich.innerHTML;
  enrich.textContent=t('正在生成…');
  try{
   const data=await enrichPoint(c,p);
   if(!form.isConnected)return;
   for(const k of ['question','answer','blank','key','choices']){
    form.elements.namedItem(k).value=k==='choices'?data[k].join('\n'):data[k];
   }
   notify('已生成草稿，请核对后再保存。');
  }catch(err){alert.textContent=err.message;alert.focus()}
  finally{working(false);enrich.innerHTML=label}
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  if(save.disabled)return;
  const data=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));
  for(const [key,value] of Object.entries(data)){
   if(key==='choices')continue;
   if(!value||value.length>3000){
    alert.textContent=t('除选项外，各项都要填写，每项最多 3000 字。');
    form.elements.namedItem(key).focus();
    return;
   }
  }
  const options=data.choices.split('\n').map(v=>v.trim()).filter(Boolean);
  if(options.length&&(options.length<2||options.length>8||options.some(v=>v.length>3000)||
    new Set(options).size!==options.length||!options.includes(data.key))){
   alert.textContent=t('请填入 2 至 8 个不同选项，每项最多 3000 字，其中一项须与正确答案一致。');
   form.elements.namedItem('choices').focus();
   return;
  }
  working(true);
  save.textContent=t('正在保存…');
  try{
   const updated=await apiWrite('PATCH','/api/points/'+p.id,{...data,choices:options},()=>({...p,...data,choices:options})); // 校对离线入队（D4 points PATCH）：本地先按编辑内容更新，旧题库镜像随即作废
   dropPointStudy(c.id,p.id); // 题库被重写而考点 id 不变：旧缓存作废，下次按需回源（连离线镜像一起清，D3）
   Object.assign(p,updated);
   if(form.isConnected){closeModal();render(false);notify('已更新考点和练习。')}
  }catch(err){alert.textContent=err.message;alert.focus()}
  finally{working(false);save.textContent=t('保存修改')}
 };
}
