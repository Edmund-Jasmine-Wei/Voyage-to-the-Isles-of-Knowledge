'use strict';
function courseFields(c={}){
 return `<label class="field">课程名称<input id="courseName" required maxlength="36" placeholder="例如，大学物理" value="${h(c.name||'')}"></label>
 <div class="form-row">
 <label class="field">考试日期<input type="date" id="exam" min="2000-01-01" max="2100-12-31" value="${h(c.exam??dateKey(7))}"></label>
 <label class="field">目标成绩<select id="goal">${pick(Object.entries(goals),c.goal||80)}</select></label>
 <label class="field">每天可用时间<select id="minutes">${pick([10,15,20,30,45,60,90,120,180,240].map(m=>[m,m+' 分钟']),c.minutes||30)}</select></label>
 </div>`
}
function readCourse(){
 const name=$('#courseName').value.trim();
 if(!name)throw Error('请填写课程名称。');
 if(!$('#exam').checkValidity())throw Error('请检查考试日期。');
 return {name,exam:$('#exam').value,goal:+$('#goal').value,minutes:+$('#minutes').value}
}
function courseCover(name){
 return /海|英语|船/.test(name)?0:/数|理|计算|化学/.test(name)?1:/管理|历史|文|哲|马克思/.test(name)?2:3;
}
function courseSettings(c){
 pop(c?'课程设置':'新建课程',`<form id="courseForm" class="stack">${courseFields(c)}
 <label class="field">课程封面</label><div class="covers">${['远航','曲面','学府','灯塔'].map((s,i)=>`<label title="${s}" class="art${i}"><input name="cover" type="radio" value="${i}" aria-label="${s}" ${(c?.cover??3)===i?'checked':''}></label>`).join('')}</div>
 ${c?`<div class="inline wrapline">${btn('share','分享课程','download','soft small',`data-c="${c.id}"`)}
 ${btn('remove','删除课程','trash','clear-danger small',`data-c="${c.id}"`)}</div>`:''}
 <div class="actions">${btn('close','取消','','white')}<button class="btn primary">${c?'保存设置':'创建课程'}</button></div></form>`);
 $('#courseForm').onsubmit=async e=>{
  e.preventDefault();
  let fields;try{fields=readCourse()}catch(err){return notify(err.message)}
  fields.cover=+$('#courseForm').elements.cover.value;
  const submit=$('#courseForm').querySelector('button.primary');submit.disabled=true;
  try{
   if(c){const updated=await apiSend('PATCH','/api/courses/'+c.id,fields);Object.assign(c,updated);closeModal();if(route[0]==='plan')render();else navigate('course/'+c.id)}
   else{const created=await api('/api/courses',{...fields,cover:fields.cover});state.courses.unshift(created);closeModal();if(route[0]==='plan')render();else navigate('course/'+created.id)}
  }catch(err){submit.disabled=false;notify(err.message,5000)}
 };
}
function inferType(name){return /重点|范围|考纲|提纲/.test(name)?'focus':/真题|试题|试卷|习题/.test(name)?'exam':/\.pptx|课件|教材/i.test(name)?'slides':'notes'}
function importDialog(asText=false,c){
 let files=[];
 pop(c?'添加资料':'导入复习资料',`<form class="stack" id="importForm">
 <div class="tabs"><button type="button" id="filesTab">${ico('upload',17)}上传文件</button><button type="button" id="textTab">${ico('paste',17)}粘贴文本</button></div>
 <div id="fileArea"><input id="files" type="file" accept=".pdf,.docx,.pptx,.md,.txt" hidden multiple>
 <button class="drop" id="drop" type="button">${ico('upload',28)}<b>点击选择文件，或拖放到这里</b>
 <span>${location.protocol==='file:'?'TXT、MD。使用启动器可导入 PDF 和 Office 文档':'PDF、DOCX、PPTX、TXT、MD · 单个文件不超过 30 MB'}</span></button>
 <div id="selectedFiles"></div></div>
 <div id="textArea" class="stack"><label class="field">复习资料<textarea placeholder="粘贴课堂笔记、定义或带答案的题目。建议每行一个考点。&#10;例如，边际成本是增加一单位产量所增加的总成本。" id="notes" rows="5" maxlength="500000"></textarea></label>
 <label class="field">资料类型<select id="textType">${pick(Object.entries(types),'notes')}</select></label></div>
 <label class="field">导入到<select id="target">${pick([['','新建课程'],...state.courses.map(x=>[x.id,x.name])],c?.id||'')}</select></label>
 <div class="stack" id="newFields">${courseFields()}</div>
 <div class="dim inline">${ico('lock',15)}在本机整理，不会自动发送给 AI。每批最多整理 200 个考点；导入后可选择「AI 生成」获得更完整的讲解与题库。</div>
 <div role="alert" class="error" id="importError"></div><div class="actions">${btn('close','取消','','white')}<button class="btn primary" id="generate">${ico('layers',17)}生成复习资料</button></div></form>`,'wide');
 const form=$('#importForm'),drop=$('#drop'),target=$('#target'),file=$('#files'),name=$('#courseName'),generate=$('#generate'),error=$('#importError');
 function toggle(text){
  asText=text;$('#filesTab').classList.toggle('active',!text);$('#textTab').classList.toggle('active',text);
  $('#fileArea').hidden=text;$('#textArea').hidden=!text;error.textContent='';if(text)$('#notes').focus()
 }
 $('#filesTab').onclick=()=>toggle(false);$('#textTab').onclick=()=>toggle(true);toggle(asText);
 target.onchange=()=>{$('#newFields').hidden=!!target.value;name.required=!target.value};target.onchange();
 function list(){
  $('#selectedFiles').innerHTML=files.map(({file,type},i)=>`<div class="file-row"><span class="flex">${h(file.name)}</span><select aria-label="资料类型" data-file="${i}">${pick(Object.entries(types),type)}</select>${iconBtn('unpick','close','移除文件',`data-index="${i}"`)}</div>`).join('');
  $$('[data-file]').forEach(el=>el.onchange=()=>files[+el.dataset.file].type=el.value);
  $$('[data-do="unpick"]').forEach(el=>el.onclick=()=>{files.splice(+el.dataset.index,1);list()})
 }
 function add(fs){
  error.textContent='';
  for(const f of fs){
   if(!/\.(pdf|docx|pptx|txt|md)$/i.test(f.name)||f.size>30*1024*1024||!f.size){error.textContent='请检查文件格式、大小或内容是否为空。';continue}
   if(files.some(x=>x.file.name===f.name&&x.file.size===f.size))continue;
   if(files.length>=12){error.textContent='每次最多导入 12 份资料。';break}
   files.push({file:f,type:inferType(f.name)})
   if(!name.value)name.value=f.name.replace(/\.[^.]+$/,'').slice(0,36);
  }list()
 }
 file.onchange=()=>{add(file.files);file.value=''};drop.onclick=()=>file.click();
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};drop.ondragleave=()=>drop.classList.remove('over');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');add(e.dataTransfer.files)};
 form.onsubmit=async e=>{
  e.preventDefault();if(generate.disabled)return;
  const old=getCourse(target.value);
  const input=$('#notes').value.trim(),messages=[];
  try{
   if(asText?!input:!files.length)throw Error(asText?'请先粘贴复习内容。':'请先选择文件。');
   const fields=old?null:readCourse();
   generate.disabled=true;error.textContent='';
   const sources=[];
   if(asText)sources.push({id:uid(),name:`${old?old.name:fields.name} · 笔记 ${(old?.sources.length||0)+1}`,type:$('#textType').value,pages:[{label:'正文',text:input}]});
   else for(const {file:f,type} of [...files]){
    generate.textContent=`正在解析 ${sources.length+1} / ${files.length}`;
    let result;
    if(location.protocol==='file:'&&/\.(txt|md)$/i.test(f.name))result={pages:[{label:'正文',text:await f.text()}]};
    else try{result=await api('/api/parse?name='+encodeURIComponent(f.name),f,true)}catch(err){throw Error(f.name+'　'+err.message)}
    if(!form.isConnected)return;
    messages.push(...(result.warnings||[]));
    sources.push({id:uid(),name:f.name,type,pages:result.pages})
   }
   if(sources.reduce((n,s)=>n+s.pages.reduce((a,b)=>a+b.text.length,0),0)>2000000)throw Error('合计超过 200 万字，请分批导入。');
   generate.textContent='正在整理考点…';
   const existing=new Set((old?.points||[]).map(p=>p.body));
   const cards=StudyEngine.extract(sources).filter(p=>!existing.has(p.body));
   if(!cards.length)throw Error('没有提取到新的考点。请检查内容是否重复，或尝试粘贴「概念：定义」或带答案的完整句子。');
   if(!form.isConnected)return;
   let dest=old;
   if(!dest){
    dest=await api('/api/courses',{...fields,cover:courseCover(fields.name)});
    if(!form.isConnected)return;
    state.courses.unshift(dest);
   }
   let added=0;
   for(const s of sources){
    const mine=cards.filter(x=>x.sourceId===s.id);
    if(!mine.length)continue;
    generate.textContent=`正在保存 ${s.name}`;
    const result=await api(`/api/courses/${dest.id}/sources`,{source:s,cards:mine});
    added+=result.added;
   }
   state=await apiGet('/api/workspace');
   ui.panel='points';ui.scope='all';navigate('course/'+dest.id);
   notify(`已生成 ${added} 个本地整理考点和配套练习。${added===200?'已达本批上限。':''}${messages.join(' ')}`,5500)
  }catch(err){error.textContent=err.message;generate.disabled=false;generate.innerHTML=ico('layers',17)+'生成复习资料'}
 }
}
function editPoint(c,p){
 const fields=[['title','考点名称'],['body','讲解'],['question','闪卡问题'],['answer','闪卡答案'],['blank','练习题干（用 ____ 表示空位）'],['key','正确答案'],['choices','选项（每行一个，留空为填空题）']];
 pop('校对考点',`<form id="correct" class="stack">
 <div class="note">原文摘录<br>${h(p.quote)}</div>
 ${ai.ai?`<p class="muted">点击「AI 出题」会把考点标题及最多 1600 字摘录发至 ${h(ai.provider)}，可能产生费用。检查题目后再保存。</p>${btn('enrich','AI 出题','ai','soft')}`:''}
 ${fields.map(([k,v])=>`<label class="field">${v}<textarea name="${k}" rows="${k==='choices'?4:k==='title'||k==='key'?1:2}" maxlength="3000" ${k==='choices'?'':'required'}>${h(k==='choices'?(p.choices||[]).join('\n'):p[k])}</textarea></label>`).join('')}
 <div class="actions">${btn('close','取消','','white')}<button class="btn primary">保存修改</button></div></form>`,'wide');
 const form=$('#correct'),enrich=form.querySelector('[data-do="enrich"]');
 if(enrich)enrich.onclick=async()=>{
  enrich.disabled=true;enrich.textContent='正在生成…';
  try{
   const result=await enrichPoint(c,p);
   if(form.isConnected){
    for(const [k,v] of Object.entries(result))form.elements.namedItem(k).value=Array.isArray(v)?v.join('\n'):v;
    notify('已生成草稿，请核对后再保存。')
   }
  }catch(e){if(form.isConnected)notify(e.message)}
  finally{enrich.disabled=false;enrich.textContent='AI 出题'}
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  const data=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));
  if(fields.some(([k])=>k!=='choices'&&!data[k]))return notify('除选项外，各项都要填写。');
  data.choices=data.choices.split('\n').map(s=>s.trim()).filter(Boolean);
  if(data.choices.length&&(!data.choices.includes(data.key)||data.choices.length<2||data.choices.length>8||new Set(data.choices).size!==data.choices.length))return notify('请填写 2 到 8 个不同选项，其中一项与正确答案一致。');
  try{
   const updated=await apiSend('PATCH','/api/points/'+p.id,data);
   Object.assign(p,updated);closeModal();render(false);notify('已更新考点和练习。')
  }catch(err){notify(err.message,5000)}
 };
}
