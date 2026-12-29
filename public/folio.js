'use strict';
// Flashcards keep the original quiz state machine. Only the visual shell and
// card-specific browser notes live here. No notes enter shared course data.
const folioView=(()=>{
 const puffin=`<svg class="d-puffin" viewBox="0 0 159 151" fill="none" aria-hidden="true">
 <g stroke-linejoin="round" stroke-linecap="round">
 <path d="M54 34 49 14 68 18 89 4l1 13 17-5-7 21c14 9 19 24 14 44 7 8 14 17 19 27l13 6-14 6c-3 10-14 14-22 16l11 9-29 2-8-9-11-1-7 9-28-2 17-10c-12-8-16-15-15-30l-13 8-1-12-9-2c5-10 11-15 20-16l-8-10-19-2C16 50 31 44 44 44Z" fill="#fffef8" stroke="#fffef8" stroke-width="8"/>
 <path d="M58 126q-3 5-16 10-6 4 1 4l20 1 8-12m16 1 5 10 24-1c4 0 4-3-3-6l-12-7" fill="#f5a346" stroke="#324455" stroke-width="2.5"/>
 <path d="M56 136l-7 3m47-4 5 4" stroke="#ba5f32" stroke-width="1.7"/>
 <path d="M44 51C58 9 113 17 115 58l-2 19q15 15 18 28l13 6-14 5q-8 19-46 17-42-1-42-28 0-13 9-21-14-17-7-33Z" fill="#233f54" stroke="#1b3547" stroke-width="2.8"/>
 <path d="M83 82C111 69 109 45 93 42q-11-4-19 3-9-13-23-2Q39 53 47 69q9 17 36 13Z" fill="#fffdf2"/>
 <path d="M61 44q-4-2-8 1" stroke="#3c4b58" stroke-width="1.8"/>
 <path d="M58 48q6 0 7 8l-4 9q-8-3-8-10 0-6 5-7Z" fill="#ec8751"/>
 <ellipse cx="59" cy="55.5" rx="5.5" ry="6.6" fill="#142c3c"/><circle cx="57.4" cy="53" r="1.9" fill="#fff"/>
 <ellipse cx="78" cy="63" rx="8.5" ry="4.5" fill="#f4b397" opacity=".78"/>
 <path d="M48 45Q21 44 11 66q15-2 26 4l10 1Q40 55 48 45Z" fill="#f9ab43" stroke="#283e4a" stroke-width="2.4"/>
 <path d="M12 65q11-6 26-3l8 9q-12 0-17-3-8-4-17-3Z" fill="#e26937" stroke="#283e4a" stroke-width="1.9"/>
 <path d="M35 47q-7 5-8 14m13-15q-6 6-7 16" stroke="#df6032" stroke-width="3.5"/>
 <path d="M47 47q-9 6-8 16l7 6" stroke="#405767" stroke-width="2"/>
 <path d="M56 83q-20 22-5 37 14 14 51 9 10-32-17-44Z" fill="#fffdf3"/>
 <path d="M45 77q-15-1-27 16l9 2 1 11q10-16 33-20" fill="#408f9d" stroke="#1f465d" stroke-width="2.3"/>
 <path d="m29 82 10 12m-4-15 9 11" stroke="#f5faf2" stroke-width="3.2"/>
 <path d="M46 68q34 20 64 2l4 12q-39 20-68-2Z" fill="#4b98ad" stroke="#19394e" stroke-width="2.5"/>
 <path d="M47 74q31 20 64 2" stroke="#fffdf6" stroke-width="3.4"/>
 <path d="M97 89q-5 28 27 31l-5-8 8 1q-7-21-22-24" fill="#284e64" stroke="#19394e" stroke-width="2"/>
 <path d="m107 99 7 9m-5-13 10 11" stroke="#658698" stroke-width="2"/>
 <path d="m52 18 16 2L88 5l1 12 17-5-7 21q-27-9-44 2Z" fill="#fffdf3" stroke="#254253" stroke-width="2.6"/>
 <path d="m52 17 19 10 35-14m-35 14 17-22-1 17" stroke="#567b8c" stroke-width="2.2"/>
 <path d="M55 28q18-8 46-1l-2 7q-24-6-44 2Z" fill="#9bcad0" stroke="#254253" stroke-width="2.1"/>
 <path d="m131 45 3 9 8 2-8 3-3 9-3-9-8-3 8-2Zm13 33 1 5 5 2-5 1-1 5-2-5-5-1 5-2Z" fill="#f3b455" stroke="#fffdf7" stroke-width="3"/>
 </g>
</svg>`;
 const underline=`<svg class="d-stroke" viewBox="0 0 197 26" preserveAspectRatio="none" fill="none" aria-hidden="true">
 <path d="M5 15q11-8 23-2t21 0q12-6 23-1t22-1q12-6 22 0t20 0q10-6 21-1t19 0l13-5" stroke="#68b4ba" stroke-width="4" stroke-linecap="round"/><path d="M34 22q10-5 20-2t19-1 20 0 21 0 21-1 18-1" stroke="#65a5b0" stroke-width="1.8" stroke-linecap="round"/>
 </svg>`;
 const sketch=`<svg class="d-sketch" viewBox="0 0 102 49" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="M9 36q9 3 14 0t12 1q8 3 14-1 3-2 9 0 9 4 17 0 6-4 17 0M21 43q4-3 10 0 8 4 15-1m24 2q6-4 16 0M37 26q18 2 38-3l-9 10-21 1Zm19-1-1-22-13 20 13-2M59 6l10 14-10 1Zm-34 8q4-2 7 2 1-4 6-5m-30 11q3-2 6 2 2-5 5-5"/><circle cx="81" cy="13" r="6" fill="#ffc66a" stroke="none"/></svg>`;
 const marker=`<svg class="d-marker" viewBox="0 0 161 18" aria-hidden="true"><path d="M1 6Q53 1 160 4l-3 11Q84 12 5 17Z" fill="#98d7d1"/></svg>`;
 const noteKey=(c,item)=>'note.'+c.id+'.'+item.p.id;
 const readNote=(c,item)=>pref(noteKey(c,item))||'';
 function noteText(c,item){
  return readNote(c,item)||t('这一张，最容易和什么混淆？写下你的记忆提示。');
 }
 function noteEditor(c,item){
  pop('这张闪卡的随手记',`<form class="stack" id="folio-editor">
   <label class="field">${h(questionWord(item))}<textarea name="memo" rows="5" autofocus maxlength="600" placeholder="${h(t('写下记忆方法，或容易混淆的地方'))}">${h(readNote(c,item))}</textarea></label>
   <p class="dim">${h(t('笔记仅保存在当前浏览器，清空后保存即可删除内容。'))}</p>
   <div class="actions">${btn('close','取消','','white')}<button type="submit" class="btn primary">${h(t('保存笔记'))}</button></div>
  </form>`);
  $('#folio-editor').onsubmit=e=>{
   e.preventDefault();
   const key=noteKey(c,item),text=e.currentTarget.elements.memo.value.trim();
   pref(key,text);
   if(pref(key)!==text)return notify('浏览器未能保存，请复制笔记后再关闭。');
   closeModal();
   const note=$('#folio .d-note-text');
   if(note)note.textContent=noteText(c,item);
   $('#folio [data-folio-edit]')?.focus({preventScroll:true});
  };
 }
 // Never print the answer or a revealing course title on the front.
 // Only use terms already present in the question as the large type.
 function lead(text){
  return text.match(/\b[A-Z]{2,7}\b|\b[A-Z]\/[A-Z]\b/g)?.slice(0,2).join(' / ')||'';
 }
 function face(item){
  const question=questionWord(item), back=item.flipped;
  const display=back?keyOf(item):question,term=back?'':lead(question),retry=missed(item.p);
  const label=back?t('翻回问题'):t('翻看答案');
  const title=back?t('参考答案'):retry?t('错题重练'):t('考点回顾');
  return `<button class="q-flash d-plane ${back?'d-side-b':''}" type="button" data-do="flip" aria-label="${h(label)}" aria-describedby="folio-text">
    <span class="d-card-tag ${back||!retry?'d-fresh':''}">${ico(!back&&retry?'flag':'book',16)}${h(title)}</span>
    ${back?`<span class="d-reminder">${h(question)}</span>`:''}
    ${term?`<span class="d-term ${term.length>4?'d-long':''}">${h(term)}${underline}</span>`:''}
    <span id="folio-text" class="${term?'d-prompt':'d-subject'} ${display.length>75?'long':''}" aria-live="polite">${h(display)}</span>
    ${!term&&!back?`<span class="d-rule">${underline}</span>`:''}
    <span class="d-turn">${ico('flip',15)}${back?h(t('翻回问题')):h(t('点击翻面'))}</span>
   </button>`;
 }
 function row(a,item,index){
  const result=a.results[index], mark=result?.ok?'ok':result?'again':'todo',current=index===a.i;
  const label=result?result.ok?t('已记住，查看回顾'):t('未记住，查看回顾'):current?t('查看当前卡片'):t('先练这张');
  const text=questionWord(item);
  return `<button type="button" data-folio-card="${index}" data-mark="${mark}" ${current?'aria-current="step"':''} title="${h(text)}" aria-label="${h(label)}${h(t('，'))}${h(text)}">
   <span class="d-bubble">${result?ico(result.ok?'check':'flip',13):''}</span>
   <span class="d-item-text">${h(text)}</span>${current?`<span class="d-current">${ico('right',16)}</span>`:''}
  </button>`;
 }
 function selectCard(a,k){
  if(!Number.isInteger(k)||!a.items[k])return;
  const result=a.results[k];
  if(result){
   pop(result.ok?'已记住':'还需练习',`<div class="stack">
    <strong class="pre">${h(questionWord(result))}</strong>${quizAnswer(result)}${reference(a.c,result.p)}
    <div class="actions">${btn('close','继续背诵','','soft')}</div>
   </div>`);
   return;
  }
  // Move only pending cards. The scored prefix and all review IDs stay intact.
  if(k!==a.i){
   a.items[a.i].flipped=false;
   const [chosen]=a.items.splice(k,1);
   a.items.splice(a.i,0,chosen);
   redrawQuiz();
  }
  $('#folio .q-flash')?.focus();
  $('#folio .d-book')?.scrollIntoView({block:'nearest'});
 }
 if(typeof document!=='undefined')document.addEventListener('click',event=>{
  const button=event.target.closest('#folio button[data-folio-card],#folio button[data-folio-edit]');
  if(!button||!practice||practice.end||practice.turning)return;
  if(button.hasAttribute('data-folio-edit'))noteEditor(practice.c,practice.items[practice.i]);
  else selectCard(practice,Number(button.dataset.folioCard));
 });
 return function renderFolio(a){
  const {c,items,i,results}=a,item=items[i],last=i===items.length-1;
  return `<div class="quiz" id="folio">
   <div class="d-desk">
    <section class="d-book" aria-label="${h(t('闪卡背诵'))}">
     <div class="d-sheet">
      <div class="d-coils" aria-hidden="true">${'<i></i>'.repeat(11)}</div>
      <div class="d-course">
       <div class="d-title-block">
        ${iconBtn('exit','left',a.returnTo?'返回行海':'返回课程')}
        <h1><span title="${h(c.name)}">${h(c.name)}</span>${marker}</h1>
        ${c.exam?`<span class="d-deadline">${deadline(c)}</span>`:''}
       </div>
       <div class="d-counts" role="progressbar" aria-label="${h(t('当前闪卡'))}" aria-valuemin="1" aria-valuemax="${items.length}" aria-valuenow="${i+1}"><b>${i+1}</b> / ${items.length}</div>
      </div>
      <div class="d-stack">${face(item)}<div class="d-tape" aria-hidden="true"></div>${puffin}</div>
      <div class="d-card-tools">${quizControls(item,c,null,false,last)}</div>
      <div class="d-sheet-foot">${reference(c,item.p)}<div class="q-hints">${quizHints(item,null,false,last)}</div></div>
     </div>
    </section>
    <aside class="d-aside">
     <section class="d-sticky">
      <div class="d-tape" aria-hidden="true"></div>
      <div class="d-note-head"><h2>${h(t('随手记'))}</h2><button type="button" data-folio-edit aria-label="${h(t('编辑本张笔记'))}" title="${h(t('编辑本张笔记'))}">${ico('edit')}</button></div>
      <p class="d-note-text">${h(noteText(c,item))}</p>${sketch}
     </section>
     <section class="d-queue">
      <div class="d-listhead"><h2>${h(t('本轮闪卡'))}</h2><span aria-live="polite">${h(t('已复习 {done} / {total}',{done:results.length,total:items.length}))}</span></div>
      <div class="d-items">${items.map((entry,index)=>row(a,entry,index)).join('')}</div>
     </section>
    </aside>
   </div>
  </div>`;
 };
})();
