/* 线索 · 证据暗房（E 样稿落地）
   独立 Shadow DOM 页面；路由 #darkroom（可带 /<碎片A>/<碎片B>）；只读真实碎片 + 本机笔记。 */
(function(){
'use strict';
const AE=window.AE;
if(!AE)return;
const BRAND='<svg width="36" height="36" viewBox="0 0 40 40" aria-hidden="true"><circle fill="#ff814d" cx="30" cy="10" r="5"/><path fill="currentColor" d="M19 3L5 24l14-5zm3 9v7l11 5zM2 28l18-6 18 6-7 5H10z"/><path stroke="currentColor" stroke-width="1.5" fill="none" d="M4 36q5-3 10 0t10 0 11 0"/></svg>';
const EYE='<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.9" stroke-linecap="round"><path d="M3 3l18 18M2 12c1-2 3-4 5-5m3-2c5-1 9 2 12 7l-3 4m-3 2c-5 2-10 0-14-6"/><circle cx="12" cy="12" r="3"/></svg>';
const SWAP='<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="M3 8h17l-4-4M21 16H4l4 4"/></svg>';
const TABS=['定义','区别','误区','反例'];
const PROMPTS=['用自己的话解释两张底片中的概念。','从参照、范围或条件入手，写下它们的区别。','写下一种常见的错误理解，再解释错在哪里。','构造一个让原有判断不成立的具体例子。'];
const STORE='zhiyu.darkroom.v1:';
const curve=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');

function darkroomView(){return '<div id="ae-darkroom" class="ae-theme"></div>';}

function darkroomMount(){
 const host=document.querySelector('#ae-darkroom');if(!host)return;
 const shadow=host.shadowRoot||host.attachShadow({mode:'open'});
 shadow.innerHTML=`<link rel="stylesheet" href="darkroom.css">
  <dialog id="kt" aria-labelledby="kt-title"></dialog><div id="kt-alert" role="status"></div>
  <div id="darkroom">
   <header><div class="limit top">
    <a class="identity" href="#threads" title="${h(t('回到线索工坊'))}"><b>${BRAND}${h(t('知屿行舟'))}</b><i>/</i>${h(t('线索 · 证据暗房'))}</a>
    <div class="tools"><span class="lamp">${h(t('暗房灯亮'))}</span><button class="library" id="library" type="button"></button></div>
   </div></header>
   <div class="limit dr-main">
    <div class="decktop"><div class="headcopy"><div class="eyebrow" id="subject"></div><div class="editline" id="heading"></div></div>
     <div class="tools"><button class="btn" id="shuffle" type="button"></button><button class="btn flash" id="test" type="button"></button></div></div>
    <div class="darkroom-empty" id="dr-empty" hidden><h1 id="dr-empty-title"></h1><p id="dr-empty-copy"></p><button type="button" class="btn" data-go="atlas">${ico('book',16)} ${h(t('去群屿图志拾取碎片'))}</button></div>
    <section class="reel" aria-label="${h(t('原文对照'))}"><div class="shots" id="shots"></div><i class="neg"></i><span class="tick a">01 A ▸</span><span class="tick b">02 B ▸</span></section>
    <section class="bench"><div id="pad"></div>
     <aside><div class="striphead"><h2 id="roll"></h2><button id="all" type="button"></button></div><div id="shelf"></div></aside></section>
   </div>
   <dialog id="drawer" aria-modal="true" aria-label="${h(t('选择对照碎片'))}"><div class="striphead"><h2>${h(t('挑选对照碎片'))}</h2><button class="square" id="quit" type="button" aria-label="${h(t('关闭'))}"></button></div>
    <div class="tools"><button id="seta" type="button">${h(t('替换 A'))}</button><button id="setb" type="button">${h(t('替换 B'))}</button><input type="search" placeholder="${h(t('搜课程或关键词'))}" id="query" aria-label="${h(t('搜索碎片'))}"></div>
    <div id="picks"></div></dialog>
  </div>`;
 window.RouteAssets?.styleShadow(host,shadow,'darkroom.css');
 const q=sel=>shadow.querySelector(sel);
 const dr=q('#darkroom'), drawer=q('#drawer');
 const deckTools=q('.decktop>.tools');
 const kt=AE.attachKt(shadow,'#b7522f');
 let rack=[],pair=[],mode=1,testing=false,seen=[],checked=false,slot=0,drawerReturn=null;
 let draft=null,draftKey='',pulseTimer=0;

 function flash(text){
  const box=q('#kt-alert');if(!box)return;
  box.textContent=text;box.className='live';
  clearTimeout(pulseTimer);pulseTimer=setTimeout(()=>{box.className='';},2400);
 }

 function motifOf(c,idx){
  const n=String(c.name||'');
  if(/航海|轮机|英语|船|港|航运/.test(n))return 0;
  if(/数学|物理|化学|计算|会计|财务|经济/.test(n))return 1;
  if(/管理|领导|组织|人力|法|历史|政治/.test(n))return 2;
  return Math.abs(idx)%3;
 }
 function makeItem(f,idx){
  const c=getCourse(f.courseId);if(!c)return null;
  const s=AE.fragmentSource(f);if(!s)return null;
  const quote=String(f.quote||'').trim();if(!quote)return null;
  const hit=AE.pointOfFragment(f),pt=hit&&hit.p?hit.p:null;
  const pg=AE.fragmentPage(f)||{};
  const ci=(state.courses||[]).indexOf(c);
  const pIndex=hit&&Number.isInteger(hit.index)?hit.index:idx;
  return {
   id:f.id,f,c,source:s,pt,title:AE.titleOfFragment(f),
   courseId:c.id,courseName:c.name,courseLabel:AE.courseLabel(c),
   section:pt&&pt.section?pt.section:c.name,
   pageLabel:pg.label||'',
   text:quote,motifC:motifOf(c,ci<0?idx:ci),motifP:pIndex
  };
 }
 function partsOf(item){
  const parts=String(item&&item.title||'').split(' · ');
  return {name:parts[0]||t('未命名碎片'),en:parts.length>1?parts.slice(1).join(' · '):''};
 }
 function bareTitle(item){return partsOf(item).name;}
 function readRack(){return AE.fragments().map(makeItem).filter(Boolean);}
 function pairIds(items){return new Set(items.map(v=>v.id));}
 function samePair(a,b){return a.length===b.length&&a.every(v=>b.includes(v));}
 function pairKeyOf(items){return items.map(v=>v.id).sort().join('|');}

 function allPairs(){
  const out=[];
  for(let i=0;i<rack.length;i++)for(let j=i+1;j<rack.length;j++)out.push([rack[i],rack[j]]);
  out.sort((a,b)=>{
   const sa=a[0].courseId===a[1].courseId?0:1,sb=b[0].courseId===b[1].courseId?0:1;
   if(sa!==sb)return sa-sb;
   return rack.indexOf(a[0])-rack.indexOf(b[0])||rack.indexOf(a[1])-rack.indexOf(b[1]);
  });
  return out;
 }
 function fromRoute(){
  if(typeof route==='undefined'||route[0]!=='darkroom'||!route[1]||!route[2])return null;
  const dec=s=>{try{return decodeURIComponent(s)}catch(e){return s}};
  const a=rack.find(v=>v.id===dec(route[1])),b=rack.find(v=>v.id===dec(route[2]));
  return a&&b&&a.id!==b.id?[a,b]:null;
 }
 function firstPair(){
  const sel=typeof selectedCourse==='function'?selectedCourse():null;
  if(sel){const group=rack.filter(v=>v.courseId===sel.id);if(group.length>=2)return [group[0],group[1]];}
  return allPairs()[0]||[];
 }

 function questionFor(a,b){
  const ta=bareTitle(a),tb=bareTitle(b);
  if(ta===tb)return t('「{a}」在两处证据里，说法有什么不同？',{a:ta});
  return t('「{a}」和「{b}」有什么联系？',{a:ta,b:tb});
 }
 function ensureDraft(){
  const key=pairKeyOf(pair);
  if(draft&&draftKey===key)return;
  draftKey=key;
  let saved=null;
  try{saved=JSON.parse(localStorage.getItem(STORE+key)||'null');}catch(e){}
  const notes=Array.isArray(saved&&saved.notes)?saved.notes.slice(0,4).map(x=>String(x==null?'':x)):[];
  while(notes.length<4)notes.push('');
  const answers=Array.isArray(saved&&saved.answers)?saved.answers.slice(0,4).map(x=>String(x==null?'':x)):[];
  while(answers.length<4)answers.push('');
  draft={
   question:(saved&&typeof saved.question==='string'&&saved.question.trim())||questionFor(pair[0],pair[1]),
   notes,answers
  };
 }
 function storeDraft(){
  if(!draft||!draftKey)return;
  try{localStorage.setItem(STORE+draftKey,JSON.stringify({question:draft.question,notes:draft.notes,answers:draft.answers}));}catch(e){}
 }

 function heading(){
  ensureDraft();
  const names=[];pair.forEach(v=>{if(!names.includes(v.courseLabel))names.push(v.courseLabel);});
  q('#subject').textContent=names.join(' × ');
  q('#heading').innerHTML=`<h1>${h(draft.question)}</h1>${testing?'':`<button type="button" class="square" id="rename" aria-label="${h(t('编辑问题'))}" title="${h(t('编辑问题'))}">${ico('edit',16)}</button>`}`;
  if(testing)return;
  const rename=q('#rename');
  if(!rename)return;
  rename.onclick=()=>{
   q('#heading').innerHTML=`<input aria-label="${h(t('编辑问题'))}" maxlength="100" id="question" value="${h(draft.question)}"><button type="button" class="square" id="done" aria-label="${h(t('保存问题'))}">${ico('check',18)}</button>`;
   const input=q('#question');
   const save=()=>{const next=input.value.trim();if(next)draft.question=next;storeDraft();heading();};
   q('#done').onclick=save;
   input.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'){e.preventDefault();save();}if(e.key==='Escape'){e.preventDefault();heading();}};
   input.select();
  };
 }

 function engraving(item,suffix){
  const v={c:item.motifC,p:item.motifP};
  const id='etch'+suffix, n=v.c===0?v.p:v.c===1?30+v.p:50+v.p;
  const drift=n===11;
  const base=`<defs>
  <pattern id="${id}" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(22)"><path d="M0 0V3" stroke="#473e30" stroke-width=".95"/></pattern>
  <pattern id="${id}b" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-43)"><path d="M0 0V4" stroke="#473e30" stroke-width="1.1"/></pattern>
  </defs>
  <g stroke="#403d2f" stroke-width=".9" fill="none" stroke-linejoin="round" stroke-linecap="round">
  <circle cx="110" cy="113" r="77" opacity=".53"/><circle cx="110" cy="113" r="81" opacity=".55"/>
  <circle cx="110" cy="113" r="65" stroke-dasharray="1 3" opacity=".65"/>
  ${curve(72,i=>`<path transform="rotate(${i*5} 110 113)" d="M110 32v${i%9?i%3?4:8:14}" opacity=".72"/>`)}
  <path d="M13 113H208M110 22V204" stroke-dasharray="3 5" opacity=".65"/>
  <text x="${n===10?129:104}" y="23" font-family="Georgia" font-size="15" fill="#443622" stroke="none">N</text></g>`;
  const boat=`<g stroke="#393931" stroke-linejoin="round" stroke-linecap="round" fill="none" transform="translate(${drift?-15:0},0)">
  ${curve(17,i=>`<path d="M${38+i*3} ${161-i*2}q10 6 22 0M${148-i*3} ${161-i*2}q12 6 22 0" stroke-width=".8" opacity=".55"/>`)}
  <path d="M109 47Q86 71 85 95V151Q87 165 109 174Q131 165 133 151V95Q132 71 109 47Z" fill="#453f30" stroke-width="2"/>
  <path d="M109 50Q90 70 89 96V151Q94 166 109 168Q124 166 129 151V96Q128 70 109 50Z" fill="#f7e8c9"/>
  <path d="M109 54Q92 78 92 99v48q4 15 17 18 13-3 17-18V99Q126 78 109 54Z" fill="url(#${id})"/>
  <path d="M104 64v11l5 3 5-3V64M98 79h22l4 7H94ZM98 144h23v12H98z" fill="#eaddbb"/>
  <circle cx="109" cy="72" r="2.6" fill="#55442f"/>
  ${curve(3,i=>`<g transform="translate(0,${i*10})"><path d="M94 89h30v9H94z" fill="#eaddbb"/>${curve(6,j=>`<path d="M${97+j*5} 91v5"/>`)}</g>`)}
  <path d="M88 124h42v6h-4v12H92v-12h-4Z" fill="#eaddbb" stroke-width="1.5"/>
  <path d="M96 126h26v12H96z" fill="url(#${id}b)"/><path d="M109 119v25m-12-10h24" stroke-width="1.9"/>
  <path d="M107 175l-4 16m9-16 6 11m-16-17-24 22m41-21 16 17m-44-21-12 12m45-12 23 20" opacity=".55"/>
  </g>`;
  const arrow=drift?`<path d="M53 182Q134 94 191 33M189 37L69 168M168 38l24-7-5 26"/><path d="M111 90q17-16 28 1" stroke-width="1.8"/>`:`<path d="M108 84q3-29-1-71M110 66l-1-52M94 39q11-15 13-28l16 26"/>`;
  let subject=boat;
  if(v.c===1)subject=`<g fill="none" stroke="#372f23" stroke-width="1.5">
  <path d="M20 143H204m-8-5 8 5-8 5M95 189V29l-5 8m5-8 5 8"/>
  ${n===36?'<path d="M35 57 95 143 170 36" stroke-width="3"/><path d="M60 93 116 173M65 186 141 77" stroke="#be4520" stroke-width="2"/>':'<path d="M35 46Q123 240 187 44" stroke-width="3"/><path d="M102 170 201 61" stroke="#be4520" stroke-width="2"/><circle cx="150" cy="116" r="5" fill="#fff2c7"/>'}</g>`;
  if(v.c===2)subject=`<g stroke="#493b26" stroke-width="2" fill="#efdfba"><path d="M38 85l73-37 73 37ZM46 85v9h130v-9m-124 9v57h15V94m37 0v57h15V94m37 0v57h15V94m-125 0M42 151h137v10H42zM34 161h153v9H34Z"/><path fill="url(#${id})" d="M56 78l55-23 55 23zM51 94h11v56H51zm53 0h10v56h-10zm52 0h10v56h-10z"/></g>`;
  if(v.c===0&&n>=12)subject=`<g fill="none" stroke="#353729"><circle cx="110" cy="113" r="55" fill="url(#${id})"/><circle cx="110" cy="113" r="45" fill="#f1e3c3"/><path d="M110 75V113L141 121" stroke-width="4"/><circle cx="110" cy="113" r="5" fill="#564934"/></g>`;
  return `<svg viewBox="0 0 220 220" aria-hidden="true">${base}${subject}
  <g fill="none" stroke="#c84826" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" opacity=".93">
  ${subject===boat?arrow:'<path d="M55 147Q112 193 183 131"/>'}</g></svg>`;
 }

 function frame(item,i){
  const shut=testing&&!seen[i];
  const {name,en}=partsOf(item);
  const head=`<div class="caption"><span><b>${'AB'[i]}</b>${h(item.section)}</span>${testing?'':`<button type="button" data-change="${i}" title="${h(t('更换碎片 {slot}',{slot:'AB'[i]}))}" aria-label="${h(t('更换碎片 {slot}',{slot:'AB'[i]}))}">${ico('flip',16)}${h(t('换片'))}</button>`}</div>`;
  if(shut)return `<article class="frame shut">${head}<div class="shutter"><h2>${h(name)}</h2><button type="button" class="btn" data-show="${i}">${ico('book',16)} ${h(t('显示原文'))}</button></div></article>`;
  const origin=item.source?`<button type="button" class="origin" data-read="${i}">${ico('file',15)}${h(item.source.name)}　${h(item.pageLabel)}${ico('right',15)}</button>`:'';
  return `<article class="frame">${head}<div class="print">${engraving(item,i)}</div>
   <div class="photo"><h2>${h(name)}${en?`<em>${h(en)}</em>`:''}</h2><blockquote>${h(item.text)}</blockquote></div>
   ${origin}</article>`;
 }
 function photos(){
  q('#shots').innerHTML=pair.map(frame).join('')+(testing?'':`<button type="button" class="swap" data-swap title="${h(t('交换左右两张'))}" aria-label="${h(t('交换左右两张'))}">${SWAP}</button>`);
 }

 function pad(){
  ensureDraft();
  const d=draft, memo=d.notes[mode]||'', written=memo.trim();
  const send=testing?(checked?t('重新自测'):t('核对笔记')):t('保存笔记');
  const status=testing?(checked?t('原文已展开，可以对照笔记检查回答。'):t('先凭记忆作答，再展开原文。')):t('笔记保存在本机浏览器中。');
  q('#pad').innerHTML=`<div class="boxhead"><h2>${ico(testing?'flash':'edit',18)}${h(t(testing?'我的回答':'对照笔记'))}</h2>
   <div class="bookhead" role="tablist" aria-label="${h(t('对照角度'))}">${TABS.map((tab,i)=>`<button type="button" role="tab" aria-selected="${i===mode}" data-tab="${i}">${h(t(tab))}</button>`).join('')}</div></div>
   <textarea aria-label="${h(t(testing?'自测回答':'对照笔记'))}" rows="2" id="${testing?'answer':'notes'}" placeholder="${h(t(PROMPTS[mode]))}">${h(testing?d.answers[mode]||'':memo)}</textarea>
   <div class="testline"><span id="status">${h(status)}</span><button type="button" id="apply">${ico(testing?'flip':'check',15)}${h(send)}</button></div>
   ${testing&&checked?`<div class="testcopy">${written?h(written):h(t('还没有笔记，可对照原文检查答案。'))}</div>`:''}
   ${testing?'':`<a class="dr-next" href="#threads">${h(t('写完这页，去线索工坊串成线索'))}${ico('right',15)}</a>`}`;
  const input=q(testing?'#answer':'#notes');
  if(input){
   input.oninput=()=>{
    if(testing)d.answers[mode]=input.value;
    else{d.notes[mode]=input.value;const st=q('#status');if(st)st.textContent=t('草稿已保存在本机。');}
    storeDraft();
   };
  }
  const apply=q('#apply');
  if(apply)apply.onclick=()=>{
   if(testing){
    checked=!checked;seen=[checked,checked];
    if(!checked)d.answers[mode]='';
    storeDraft();photos();pad();return;
   }
   if(!input||!input.value.trim()){flash(t('先写下你对这组碎片的理解。'));if(input)input.focus();return;}
   d.notes[mode]=input.value;storeDraft();
   const st=q('#status');if(st)st.textContent=t('已保存在本机浏览器。');
   flash(t('已保存到这组碎片的「{tab}」。',{tab:t(TABS[mode])}));
  };
 }

 function headCount(){
  const lib=q('#library');if(lib)lib.innerHTML=ico('layers',17)+h(t('我的碎片'))+' <span>'+rack.length+'</span>';
 }

 function shelf(){
  headCount();
  q('#roll').innerHTML=ico('grid',17)+h(t('碎片底片'));
  q('#all').innerHTML=h(t('全部 {n} 张',{n:rack.length}))+' '+ico('right',15);
  const entry=pairIds(pair);
  const previews=[...pair,...rack.filter(v=>!entry.has(v.id))].slice(0,4);
  q('#shelf').innerHTML=previews.map((v,i)=>`<button type="button" class="tile" data-thumb="${rack.indexOf(v)}" aria-pressed="${i<2}" title="${i<2?h(t('替换 {slot} 中的碎片',{slot:'AB'[i]})):h(t('放入 B 对照'))}">
   <span class="thumb">${engraving(v,'t'+i)}<i>${i<2?'AB'[i]:'+'}</i></span><span>${h(bareTitle(v))}</span></button>`).join('');
 }

 function draw(){
  if(rack.length<2){showEmpty();return;}
  if(pair.length<2){
   const next=firstPair();
   if(next.length<2){showEmpty();return;}
   pair=next;
  }
  ensureDraft();
  dr.classList.remove('is-empty');
  q('.reel').hidden=false;q('.bench').hidden=false;q('#dr-empty').hidden=true;deckTools.hidden=false;
  q('#shuffle').disabled=false;q('#test').disabled=false;
  q('#shuffle').innerHTML=ico('flip',16)+h(t('换一组'));
  q('#test').innerHTML=testing?ico('close',16)+h(t('结束自测')):EYE+h(t('遮住自测'));
  heading();photos();pad();shelf();
 }

 function showEmpty(){
  testing=false;checked=false;seen=[];deckTools.hidden=true;
  dr.classList.add('is-empty');
  q('.reel').hidden=true;q('.bench').hidden=true;q('#dr-empty').hidden=false;
  q('#shuffle').disabled=true;q('#test').disabled=true;
  q('#shuffle').innerHTML=ico('flip',16)+h(t('换一组'));q('#test').innerHTML=EYE+h(t('遮住自测'));
  q('#subject').textContent=t('线索 · 证据暗房');
  q('#heading').innerHTML='<h1>'+h(t('先把证据收进暗房。'))+'</h1>';
  q('#dr-empty-title').textContent=rack.length?t('还差一片碎片。'):t('暗房里还没有碎片。');
  q('#dr-empty-copy').textContent=rack.length?t('至少要有两片，才能把证据并排放在灯下。'):t('先去群屿图志，打开一条原文，划选一句收进碎片夹。');
  q('#shots').innerHTML='';q('#pad').innerHTML='';q('#shelf').innerHTML='';headCount();
 }

 function reset(){testing=false;checked=false;seen=[];draw();}

 function next(){
  if(rack.length<2)return;
  const choices=allPairs();
  if(choices.length>1){
   const ix=choices.findIndex(c=>samePair(c,pair));
   pair=choices[(ix+1)%choices.length];
  }else if(pair.length===2)pair=[...pair].reverse();
  reset();
 }
 function choose(v,i){
  if(pairIds(pair).has(v.id)){
   if(pair[i]&&pair[i].id===v.id)return;
   pair=[...pair].reverse();
  }else pair[i]=v;
  if(drawer.open)drawer.close();
  reset();
 }

 function listDrawer(){
  q('#seta').setAttribute('aria-pressed',String(slot===0));
  q('#setb').setAttribute('aria-pressed',String(slot===1));
  const needle=q('#query').value.trim().toLowerCase();
  const rows=rack.map((v,i)=>{
   const hay=[v.courseName,bareTitle(v),v.title,v.text,v.section,v.f&&v.f.note||''].join(' ').toLowerCase();
   if(!hay.includes(needle))return '';
   const inPair=pair.findIndex(x=>x.id===v.id),lock=pair[slot]&&pair[slot].id===v.id;
   return `<button type="button" data-pick="${i}" ${lock?'disabled':''}><small>${h(v.courseLabel)}　${h(v.section)} ${inPair>=0?h(t(' · 已放入 {slot}',{slot:'AB'[inPair]})):''}</small><b>${h(v.title)}</b><span>${h(v.text)}</span></button>`;
  }).filter(Boolean);
  q('#picks').innerHTML=rows.join('')+(rows.length?'':`<p class="dr-pick-empty">${h(t(needle?'没有找到匹配的碎片。':'还没有碎片。'))}</p>`)+`<button type="button" data-go="atlas" class="dr-pick-go">${ico('plus',16)}${h(t('去群屿图志拾取更多碎片'))}</button>`;
 }
 function openDrawer(i){
  slot=i;q('#query').value='';listDrawer();
  if(!drawer.open){
   const active=shadow.activeElement||document.activeElement;
   drawerReturn=active&&active!==document.body&&active!==shadow.host&&typeof active.focus==='function'?active:null;
   drawer.showModal();
  }
 }
 drawer.addEventListener('keydown',e=>{if(typeof trapFocusIn==='function')trapFocusIn(drawer,e)});
 drawer.addEventListener('close',()=>{
  const back=drawerReturn;drawerReturn=null;
  const active=shadow.activeElement||document.activeElement;
  if(back&&back.isConnected!==false&&typeof back.focus==='function'&&(!active||active===document.body||active===shadow.host||active===drawer||drawer.contains(active))){
   try{back.focus({preventScroll:true})}catch{}
  }
 });
 function atlasHref(){
  const sel=typeof selectedCourse==='function'?selectedCourse():null;
  const cid=(pair[0]&&pair[0].courseId)||(sel&&sel.id)||(rack[0]&&rack[0].courseId)||(state.courses&&state.courses[0]&&state.courses[0].id);
  return 'atlas'+(cid?'/'+encodeURIComponent(cid):'');
 }
 function openLibrary(){
  AE.openFragments(kt,{title:t('我的碎片'),actions:true,atlasHref:atlasHref()});
 }
 function openOriginal(item){
  if(!item)return;
  const f=item.f;
  if(typeof openFragmentSource==='function')openFragmentSource(f.id);
  else if(item.source)showSource(item.c,item.pt,item.source,Number(f.page)||0,f.quote,f.start);
 }
 function toggleTest(){
  if(rack.length<2)return;
  testing=!testing;checked=false;seen=[];draw();
  if(testing){const a=q('#answer');if(a)a.focus({preventScroll:true});}
 }

 function sync(){
  const old=pair.map(v=>v.id);
  rack=readRack();
  let next=[];
  if(old.length)next=old.map(id=>rack.find(v=>v.id===id)).filter(Boolean);
  if(next.length<2){
   if(!old.length){
    const rp=fromRoute();
    if(rp)next=rp;
   }
   if(next.length<2){
    if(!next.length)next=firstPair();
    else{
     const ids=pairIds(next);
     next=next.concat(rack.filter(v=>!ids.has(v.id))).slice(0,2);
    }
   }
  }
  const ids=new Set();
  pair=next.filter(v=>!ids.has(v.id)&&ids.add(v.id)).slice(0,2);
  draw();
  if(drawer.open)listDrawer();
 }

 /* static controls */
 q('#quit').innerHTML=ico('close',18);
 q('#seta').onclick=()=>{slot=0;listDrawer();};
 q('#setb').onclick=()=>{slot=1;listDrawer();};
 q('#query').oninput=listDrawer;
 q('#quit').onclick=()=>{if(drawer.open)drawer.close();};
 q('#all').onclick=()=>openDrawer(1);
 q('#library').onclick=openLibrary;
 q('#shuffle').onclick=next;
 q('#test').onclick=toggleTest;

 dr.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]');
  if(a){e.preventDefault();if(drawer.open)drawer.close();kt.close();navigate(a.getAttribute('href').slice(1));return;}
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.change!=null){openDrawer(Number(d.change));return;}
  if(d.read!=null){const item=pair[Number(d.read)];if(item){if(drawer.open)drawer.close();openOriginal(item);}return;}
  if(d.show!=null){seen[Number(d.show)]=true;photos();return;}
  if(d.pick!=null){choose(rack[Number(d.pick)],slot);return;}
  if(d.thumb!=null){
   const item=rack[Number(d.thumb)];if(!item)return;
   const at=pair.findIndex(v=>v.id===item.id);
   if(at>=0)openDrawer(at);else choose(item,1);
   return;
  }
  if(d.swap!=null){pair=[...pair].reverse();draw();return;}
  if(d.tab!=null){mode=Number(d.tab);checked=false;seen=[];pad();if(testing)photos();return;}
  if(d.go==='atlas'){if(drawer.open)drawer.close();navigate(atlasHref());return;}
 });

 const onFragments=()=>{
  if(!host.isConnected){document.removeEventListener('ae:fragments',onFragments);return;}
  sync();
 };
 document.addEventListener('ae:fragments',onFragments);
 sync();
}

window.darkroomView=darkroomView;
window.darkroomMount=darkroomMount;
})();
