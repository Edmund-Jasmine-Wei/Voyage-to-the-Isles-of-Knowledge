'use strict';
/* 海难法庭 · 双席答辩。使用实际线索与碎片组织质询，留档仍使用原有轮次协议。 */
let debate = null, debateTimer, dbGuide = null;
// 关键规则触屏可见（honest-polish D4）：三套血条的一次性图例。
// 抑制键法抄 atlas.js 的 atlasMakeLitGate，代码独立放本文件；纯展示、可关闭、静态文本无动效（reduced-motion 天然无碍）。
// 收尾 } 顶格，供 tests/honesty.test.js 以 fnSlice 沙箱取用运行同一实现。
function dbMakeGuideGate(opts){
 const key='zhiyu.courtguide.'+(opts.accountKey()||'');
 let live=false,dismissed=false;
 return {
  show:function(){
   if(dismissed)return false;
   if(live)return true;
   try{
    if(!opts.accountKey())return false;
    if(opts.seen(key))return false;
    opts.mark(key);
    live=true;
    return true;
   }catch(e){return false}
  },
  dismiss:function(){dismissed=true},
  isLive:function(){return live&&!dismissed},
  key:key
 };
}
function dbGuideGate(){
 return dbMakeGuideGate({
  accountKey:function(){try{return (typeof currentAccountKey==='function'&&currentAccountKey())||''}catch(e){return ''}},
  seen:function(k){try{if(localStorage.getItem(k)==='1')return true}catch(e){return true}try{if(sessionStorage.getItem(k)==='1')return true}catch(e){}return false},
  mark:function(k){try{localStorage.setItem(k,'1')}catch(e){try{sessionStorage.setItem(k,'1')}catch(e2){}}}
 });
}
function dbGuideLegend(){
 return `<div class="db-guide" role="note"><span class="db-guide-txt"><b>第一次开庭？</b>翻看证据、用自己的话答辩，再对照原文自评。卡住一问会碎一枚心血贝。</span><button type="button" class="db-guide-x" data-do="db-guide-close" aria-label="关闭图例">知道了</button></div>`;
}
let dbTokenizer;
function dbKeywords(text) {
  // Only highlight whole words from the evidence. Joining overlapping pairs
  // would turn a boundary such as “组长|接收” into a spurious hint “长接”.
  const counts = new Map();
  const tokens = text.slice(0, 12000);
  if (!dbTokenizer && typeof Intl !== 'undefined' && Intl.Segmenter) {
    dbTokenizer = new Intl.Segmenter('zh', { granularity:'word' });
  }
  const words = dbTokenizer ? dbTokenizer.segment(tokens) : tokens.matchAll(/[A-Za-z][\w-]+|[\u3400-\u9fff]{2,6}/g);
  for (const word of words) {
    const k = word.segment ?? word[0];
    if (k.length < 2 || k.length > 14 || !/^[A-Za-z\u3400-\u9fff][\w\u3400-\u9fff-]+$/.test(k)) continue;
    if (/^(?:如果|例如|其中|称为|是指|包括|因此|需要|或者|通过|根据|以及|可以|我们|一个|一种|进行|没有|就是|发生|只有|其他|不能|the|an|of|to|and|is|are|for|in|on|by|this|that|with)$/i.test(k)) continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1] || b[0].length-a[0].length).slice(0,4).map(x=>x[0]);
}
function dbRounds(t) {
  const claim = t.claim || t.title;
  const ms = threadMembers(t);
  const rounds = [];
  ms.slice(0, 3).forEach((m, i) => {
    const kind = i === 0 ? '找证据' : i === 1 ? '条件' : '串讲';
    const brief = m.f.quote.length > 22 ? m.f.quote.slice(0, 21) + '…' : m.f.quote;
    rounds.push({
      kind, frag: m,
      q: kind === '找证据' ? `原文里哪一句支持「${claim}」？请用自己的话复述那句的意思。`
        : kind === '条件' ? `「${brief}」有没有适用条件或例外？说出来。`
        : '用两三句话，把这条线索讲给没学过这门课的同学。',
      keywords: kind === '串讲' ? dbKeywords([claim, ...ms.map(x=>x.f.quote)].join('\n')) : dbKeywords(m.f.quote),
    });
  });
  rounds.push({
    kind: '反例', frag: null,
    q: '有没有反例或限制？资料里没有就直说——"没有"也是回答。',
    keywords: dbKeywords(claim),
  });
  return rounds;
}
function dbInit(t) {
  const rounds = dbRounds(t), evidence = threadMembers(t);
  dbGuide = dbGuideGate(); // 每开一局重置图例门（首局放一次，之后设备级抑制键挡住）
  return { tid: t.id, rounds, i: 0, pHp: 3, mHp: rounds.length, hints: 0, log: [],
    evidence, badge: true, focus: false, browsing: false, doc: null,
    drafts: [], cites: [], notes: [], hinted: [], saving: false, saved: false,
    deferred: [], di: 0, reviewDefer: false,
    start: Date.now(), phase: 'ask', shownHint: false, answer: '', checked: null };
}
// 子弹 = 线索里的碎片。空线索不开庭。
function dbCanFight(t) { return t && threadMembers(t).length > 0; }
function dbThread() { return threadById(debate ? debate.tid : ''); }
function dbElapsed() {
  const s = Math.floor(((debate.ended || Date.now()) - debate.start) / 1000);
  return [Math.floor(s / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');
}
// 当前正在进行的回合对象（待补庭阶段指向被暂缓的那一问，其余指向 d.i）。
// reviewDefer：submit 把 phase 从 'defer' 切到 'review' 后，靠它记住这一场核对属于哪一问。
function dbCurIdx() {
  const d = debate;
  if (d.phase === 'defer' || (d.phase === 'review' && d.reviewDefer)) return d.deferred[Math.min(d.di, d.deferred.length - 1)];
  return Math.min(d.i, d.rounds.length - 1);
}
function dbCur() {
  const d = debate;
  return d ? d.rounds[dbCurIdx()] : null;
}
// 庭里的课程名：由线程碎片的 courseId 归并（跨课程用 / 连接），无线索碎片时回退线程名。
function dbCourse(t) {
  const ids = [...new Set(threadMembers(t).map(m => m.f.courseId).filter(Boolean))];
  const names = ids.map(id => (getCourse(id) || {}).name).filter(Boolean);
  return names.join(' / ');
}
// 每回合一条"终态"记录：暂缓被回面后取回面结果；血量中途耗尽未回面的暂缓，如实记未说清。
function dbFinals() {
  const d = debate;
  return d.rounds.map((r, k) => {
    const mk = d.log.find(x => x.idx === k && x.deferred);
    const done = d.log.find(x => x.idx === k && x.deferDone);
    const first = d.log.find(x => x.idx === k && !x.deferred && !x.deferDone);
    if (done) return { ...done, wasDeferred: !!mk };
    if (first) return { ...first, wasDeferred: false };
    if (mk) return { kind: r.kind, idx: k, ok: false, hits: 0, total: r.keywords.length, hint: !!mk.hint, text: '', wasDeferred: true, unresolved: true };
    return null;
  }).filter(Boolean);
}
function dbHits(round, answer) {
  return round.keywords.map(k => ({ k, hit: answer.includes(k) }));
}
function dbMark(text, kws) {
  // 样稿 .myans：命中词金色，未命中的行文压暗（dimw），让金色只落在"你真正说到的词"上。
  const spans = [];
  kws.filter(x => x.hit).forEach(({ k }) => {
    const at = text.indexOf(k);
    if (at >= 0) spans.push([at, at + k.length, k]);
  });
  spans.sort((a, b) => a[0] - b[0]);
  let out = '', last = 0;
  for (const [s, e, k] of spans) {
    if (s < last) continue;
    if (s > last) out += `<span class="db-dimw">${h(text.slice(last, s))}</span>`;
    out += `<mark class="db-hit">${h(k)}</mark>`;
    last = e;
  }
  if (last < text.length) out += `<span class="db-dimw">${h(text.slice(last))}</span>`;
  return out || h(text);
}
// 引文卡里把命中的参考词点成 dotted 强调（样稿 quote p em）
function dbEmph(text, kws) {
  let out = h(text);
  kws.filter(x => x.hit).forEach(({ k }) => {
    out = out.split(h(k)).join(`<em>${h(k)}</em>`);
  });
  return out;
}
// The illustration is decorative. All claims, prompts and sources use the live thread.
const DB_ICONS = {
  gavel: '<path d="m7.1 5.2 3.1-3.1 9 9-3.1 3.1zM5.5 6.8l6.3-6.3m2.7 15.3 6.3-6.3M10 8.1 2.5 15.6a1.55 1.55 0 1 0 2.2 2.2l7.5-7.5M11 21.5h11m-10-1V19h9v1.5"/>',
  book: '<path d="M12 6C9 3.6 5.7 3.4 2 4.5v14C6.2 17.2 9.7 18.2 12 20c2.3-1.8 5.8-2.8 10-1.5v-14C18.3 3.4 15 3.6 12 6Zm0 0v14"/>',
  folder: '<path d="M21.5 9V7a1 1 0 0 0-1-1h-8L10 3.8H3.5A1.5 1.5 0 0 0 2 5.3V18a1.5 1.5 0 0 0 1.5 1.5h16a1 1 0 0 0 1-1l2-8.5a1 1 0 0 0-1-1h-15a1.5 1.5 0 0 0-1.5 1.2L3 19"/>',
  feather: '<path d="M2 22 16 8M6 18c-1-5.5 2-10.5 6-13 2-1.3 6.2-2.5 10-3-.1 3-.6 5.5-1.8 8l-5.2 1.6 3.5.7c-2.9 4.1-6.2 5.4-12.5 5.7Z"/>',
  bulb: '<path d="M9.5 17C9 13.5 5.8 13.2 5.8 8.9a6.2 6.2 0 0 1 12.4 0c0 4.3-3.2 4.6-3.7 8.1zM10 20.5h4M12 17v-5m-2-2 2 2 2-2"/>',
  pause: '<path d="M5 3.5h14M5 20.5h14M7 3.5v3c0 3 5 5.5 5 5.5s5-2.5 5-5.5v-3M7 20v-3c0-2.5 5-5 5-5s5 2.5 5 5v3M9.5 7h5"/>',
  help: '<circle cx="12" cy="12" r="9.3"/><path d="M9 9a3 3 0 1 1 4.5 2.6c-1.4.9-1.5 1.4-1.5 2M12 17h.01" stroke-width="2"/>',
  more: '<path d="M4 12h.1M12 12h.1M20 12h.1" stroke-width="3.3"/>',
  prev: '<path d="m14.5 5-7 7 7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  redo: '<path d="M3 4v6h6M3 10a9 9 0 1 1 .7 6"/>',
  badge: '<path d="M12 2 20 5V11Q20 17.6 12 22 4 17.6 4 11V5zM8.5 11.5l2.5 2.6 4.8-5"/>',
  note: '<path d="m4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4m-7 11h10"/>',
  done: '<path stroke-width="2.4" d="m4.8 12 4.9 5 9.5-10"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  pin: '<path d="M14.5 6.5 7 14a2.1 2.1 0 0 0 3 3l8.5-8.5A3.9 3.9 0 0 0 13 3L3.7 12.3a5.7 5.7 0 0 0 8 8L21 11"/>',
  expand: '<path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6"/>',
  reduce: '<path d="M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6"/>',
  log: '<path d="M9 4h11v16H5V4h4M3 8h4m-4 4h4m-4 4h4M11 9h5m-5 4h5"/>',
  turn: '<path d="m5 9 7 7 7-7"/>'
};
function dbIcon(name) {
  return `<svg class="db-ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${DB_ICONS[name]}</svg>`;
}
function dbShell(i){
return `<svg class="db-shell ${i>=debate.pHp?'gone':''}" viewBox="0 0 36 34" aria-hidden="true">
<path fill="currentColor" stroke="var(--shell-edge)" stroke-width="1.2" d="M18 2c2-1 4 .5 5 2 3-1 6 1 6 4 3-.1 5 2 5 5 3 5-3 9-9 14l1 3a1 1 0 0 1-1 1H11a1 1 0 0 1-1-1l1-3C5 22-1 18 2 13c0-3 2-5 5-5 0-3 3-5 6-4 .8-1.5 3-3 5-2Z"/>
<path fill="none" d="m5 12 9 13M8 8l7.5 17M13 4l4 21m.9 0V3m13 9-9 13M28 8l-7.5 17M23 4l-4 21M10 28q8-3 16 0" stroke="var(--shell-edge)" stroke-width="1.25" stroke-linecap="round"/>
<path d="M5 10q0-2 3-1m2-2q0-2 3-1m3-2.5 2-.5m4 2q3-1 3 1" stroke="#fff" stroke-width="1.2" opacity=".75" fill="none"/></svg>`}

function dbDefs() {
  return `<svg aria-hidden="true" width="0" height="0" style="position:absolute"><defs>
   <symbol id="db-crest" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
<path d="M15 17Q32 24 49 17M11 19q3-6 8-3c7 4 9-3 13-2 4-1 6 6 13 2q5-3 8 3M32 8v39M14 19 5 35h18Zm36 0-9 16h18Z" stroke-width="1.8"/>
<path d="M4 35h20q-2 7-10 7T4 35m56 0H40q2 7 10 7t10-7M32 3l-4 8 4 2 4-2zM15 47q10 6 17-6 7 12 17 6L32 57z" fill="currentColor"/>
<path d="M29 25h6M29 28h6m-11 9 8 5 8-5-8 13zM13 51q7 0 11 4t8 5q4 0 8-5t11-4M2 26V16l11-8M62 26V16L51 8" stroke-width="1.25"/></symbol>
  </defs></svg>`;
}
function dbCrest() {
  return '<svg class="db-crest" viewBox="0 0 64 64" aria-hidden="true"><use href="#db-crest"/></svg>';
}

const DB_NUMS = ['一', '二', '三', '四'];
const DB_CUES = {
  找证据: ['你的主张，', '原文里有依据吗？', '请用自己的话说明，证据和结论之间有什么联系。', '这句话能支持我的主张，因为……', '先复述证据的意思，再把它和你的主张连起来。', '说清这条证据为什么有用了吗？'],
  条件: ['换个条件，', '结论还成立吗？', '指出这句话成立的前提，或说一个例外。', '这句话成立的前提是……', '说出一个成立的前提，再想想去掉它会怎样。', '适用条件讲清了吗？'],
  串讲: ['没学过这门课，', '也能听懂吗？', '把证据串成两三句话，讲给第一次听到这个概念的同学。', '换成日常的例子来说……', '从一个具体例子讲起，说明前后两条证据是什么关系。', '这几条证据之间的关系讲清了吗？'],
  反例: ['这条主张，', '经得起反例吗？', '试着找一个限制或反例。资料里找不到，可以明确说出证据的边界。', '如果换成这种情况……', '说明什么情况下主张需要修改。没找到反例时，说清你查过哪些证据。', '你说明主张的边界了吗？']
};
function dbShort(s, n = 21) {
  const chars = Array.from(String(s || '').replace(/\s+/g, ' ').trim());
  return chars.length > n ? chars.slice(0, n).join('') + '…' : chars.join('');
}
function dbBar(t) {
  const d = debate;
  return `<header class="db-bar">
   <button type="button" class="db-brand" data-do="db-log" title="${h(caseNoText(caseNo(t)))} · ${h(dbCourse(t) || t.title)}" aria-label="海难法庭，查看本案笔录">${dbCrest()}<b>海难法庭</b></button>
   ${dbFlow()}
   <nav class="db-tools" aria-label="庭审工具">
    <span class="db-lives" role="img" aria-label="还剩 ${d.pHp} 枚心血贝" title="卡住一问会碎一枚心血贝">${[0,1,2].map(dbShell).join('')}</span>
    <button type="button" data-do="db-log" aria-label="庭审笔录" title="庭审笔录">${dbIcon('log')}<span>庭审笔录</span></button>
    <button type="button" data-do="db-help" aria-label="庭审规则" title="庭审规则 · ${dbNetworkText()}">${dbIcon('help')}</button>
    <button type="button" data-do="db-exit" aria-label="退出庭审" title="退出庭审">${dbIcon('close')}</button>
   </nav>
  </header>`;
}

function dbFlow() {
  const d = debate;
  return `<div class="db-flow" role="group" aria-label="听证流程" title="ROUND ${String(d.phase==='verdict'?d.rounds.length:dbCurIdx()+1).padStart(2,'0')} / ${String(d.rounds.length).padStart(2,'0')}">${d.rounds.map((r, k) => {
    const mk = d.log.find(x => x.idx === k && x.deferred);
    const done = d.log.find(x => x.idx === k && x.deferDone);
    const first = d.log.find(x => x.idx === k && !x.deferred && !x.deferDone);
    const fin = done || first;
    const inDef = d.phase === 'defer' || (d.phase === 'review' && d.reviewDefer);
    const isCur = d.phase === 'verdict' ? false
      : inDef ? (d.deferred[Math.min(d.di, d.deferred.length - 1)] === k) : d.i === k;
    let cls = 'next', mark = String(k + 1);
    if (fin) { cls = 'done'; mark = fin.ok ? '✓' : fin.skipped ? '免' : '✕'; }
    else if (mk) { cls = isCur ? 'on' : 'hold'; mark = '缓'; }
    else if (isCur) { cls = 'on'; mark = String(k + 1); }
    const tags = (fin && fin.hint ? '<em title="本问借过提示">借</em>' : '')
      + (mk ? '<em title="暂缓，稍后答">缓</em>' : '');
    return `<button type="button" data-do="db-step" data-i="${k}" ${fin && !fin.ok ? 'data-miss' : ''} ${isCur ? 'aria-current="step"' : ''}><span class="db-fnode ${cls}" aria-label="${h(r.kind)}：${cls === 'done' ? '已过' : cls === 'on' ? '进行中' : cls === 'hold' ? '待补' : '未开始'}"><i>${mark}</i>${h(r.kind)}${tags}</span></button>`;
  }).join('<s aria-hidden="true"></s>')}</div>`;
}

function dbBoosted(i) {
  const d = debate;
  return d.boostOn && d.roundBoost?.[i]?.question ? d.roundBoost[i] : null;
}
function dbLead(t, r, cue) {
  const claim = String(t.claim || t.title || '').replace(/\s+/g,' ').trim().replace(/[。！.!?？]+$/,'');
  // Use short statements verbatim as the challenge. Long claims remain
  // accessible in the case file and never expand the heading over the image.
  if (r.kind==='找证据' && claim && !/[?？]/.test(claim)) {
    const parts = claim.split(/[，,；;]/).map(p=>p.trim());
    if (parts.length===2 && parts.every(p=>p.length>1 && p.length<=13)) {
      return [parts[0]+'，',parts[1]+'？','原文里哪一句能支持这个结论？'];
    }
    if (claim.length<=12) return [claim+'？','证据在哪一句？','请从证据夹里找出这条主张的依据。'];
  }
  const subject = r.kind==='条件' ? r.frag.f.quote : t.claim || t.title;
  return [cue[0],cue[1],`「${dbShort(subject,45)}」`];
}
function dbQuestion(t) {
  const d = debate, r = dbCur(), idx = dbCurIdx(), cue = DB_CUES[r.kind];
  const boost = dbBoosted(idx);
  const [first, second, explanation] = dbLead(t, r, cue);
  const title = boost ? h(boost.question) : `<span>${h(first)}</span><span>${h(second)}</span>`;
  const context = boost ? boost.taunt || '' : explanation;
  return `<section class="db-duel">
    <div class="db-lineup"><span class="db-adversary" aria-hidden="true"></span>
     <div class="db-pro-name">利维坦<small>检察官</small></div>
     <span class="db-call">第${DB_NUMS[idx]}问${d.phase==='defer' || d.reviewDefer ? ' · 待补庭' : ''}</span>
    </div>
    <h1 class="db-q${boost ? ' db-model-q' : ''}" tabindex="-1">${title}</h1>
    <p class="db-context">${h(context)}${!boost && context.endsWith('…」') ? ` <button type="button" class="db-read" data-do="db-step" data-i="${idx}">展开</button>` : ''}</p>
    ${boost ? `<div class="db-model-info"><button type="button" class="db-boostback" data-do="db-boost-back">模型改写 · 换回本地题面</button><small>${h(boostDisclaimer())}</small></div>` : `<p class="db-task">${cue[2]}</p>`}
   </section>`;
}
function dbEvidenceName(m) {
  return dbShort(m.why || m.f.quote, 22);
}
function dbEvidence() {
  const d = debate, ms = d.evidence, idx = dbCurIdx(), review = d.phase==='review';
  const pos = d.doc, m = ms[pos], cited = d.cites[idx] === pos;
  const paper = m ? `<div class="db-page-heading">
    <button type="button" class="db-back-evidence" data-do="db-sources">${dbIcon('prev')}证据夹</button>
    <div class="db-turnsheet">
     <button type="button" aria-label="上一条证据" data-do="db-prev" ${ms.length===1?'disabled':''}>${dbIcon('prev')}</button>
     <span>${pos+1} / ${ms.length}</span>
     <button type="button" aria-label="下一条证据" data-do="db-next" ${ms.length===1?'disabled':''}>${dbIcon('next')}</button>
    </div></div>
    <div class="db-paper-text" tabindex="0">
     <small>${h(fragmentPlace(m.f))}</small>
     <p>${dbEmph(m.f.quote,d.checked || [])}</p>
     ${m.why ? `<small>线索说明　${h(m.why)}</small>` : ''}
     ${m.f.note ? `<small>原有笔记　${h(m.f.note)}</small>` : ''}
     ${d.notes[pos] ? `<button type="button" class="db-annotated" data-do="db-memo">本庭批注　${h(d.notes[pos])}</button>` : ''}
    </div>
    <div class="db-paper-actions">
     <button type="button" data-do="db-memo">${dbIcon('note')}${d.notes[pos]?'改批注':'写批注'}</button>
     ${review ? `<button type="button" data-do="db-case">查阅卷宗${dbIcon('next')}</button>` :
     `<button type="button" class="db-cite-now" data-do="db-cite" data-i="${pos}">${dbIcon(cited?'done':'pin')}${cited?'已引用，取消':'引用到答辩'}</button>`}
    </div>` :
   `<div class="db-page-heading"><h3>证据夹</h3><button type="button" class="db-readall" data-do="db-case">全部 ${ms.length} 条${dbIcon('next')}</button></div>
    <div class="db-source-list">${ms.map((item,i)=>`<button type="button" class="db-entry" data-do="db-doc" data-i="${i}" title="${h(item.f.quote)}">
     <em>${h(item.role || '摘录')}</em><b>${h(dbEvidenceName(item))}</b>${dbIcon(d.cites[idx]===i?'pin':d.notes[i]?'note':'next')}</button>`).join('') || '<p>还没有可引用的原文。</p>'}</div>`;
  return `<button type="button" class="db-fold-btn" data-do="db-folder" aria-controls="db-folder" aria-expanded="${d.browsing}">${dbIcon('folder')}<b>证据夹</b><span>${ms.length} 条原文</span>${dbIcon('turn')}</button>
    <aside class="db-leaves" id="db-folder" aria-label="证据夹">${paper}</aside>`;
}
function dbCitation() {
  const d = debate, i = d.cites[dbCurIdx()], m = d.evidence[i];
  return !m ? '' : `<div class="db-attached-line">
   <button type="button" class="db-note-link" data-do="db-doc" data-i="${i}">${dbIcon('pin')}引用 · ${h(dbEvidenceName(m))}</button>
   ${d.phase==='review'?'':`<button type="button" class="db-remove-ref" data-do="db-cite" data-i="${i}" aria-label="取消引用">${dbIcon('close')}</button>`}
   </div>`;
}

function dbHint() {
  if (!debate.shownHint) return '';
  const keys = dbCur().keywords, model = dbBoosted(dbCurIdx())?.keywords || [];
  const chips = (list, cls) => list.map(k=>`<button type="button" class="db-chip${cls}" data-do="db-insert" data-k="${h(k)}">${h(k)}</button>`).join('');
  return `<div class="db-hintchips" role="group" aria-label="关键词提示">
    ${keys.length ? '<span class="db-clab">本地</span>'+chips(keys,'') : ''}
    ${model.length ? '<span class="db-clab">模型</span>'+chips(model,' model') : ''}
    ${!keys.length && !model.length ? '没有可提取的关键词，请翻看证据夹。' : ''}
    <small>本问已记提示</small></div>`;
}
function dbZoom() {
  const on = debate.focus;
  return `<button type="button" class="db-zoom-write" data-do="db-focus" aria-pressed="${on}" aria-label="${on ? '退出专注' : '专注作答'}">${dbIcon(on?'reduce':'expand')}${on?'退出专注':'专注'}</button>`;
}
function dbAsk(t) {
  const d = debate, def = d.phase==='defer';
  const course = dbCourse(t);
  return `<section class="db-defence" aria-label="我的答辩">
   <div class="db-write-label"><b>${dbIcon('feather')}我的答辩</b>
    <span title="${h(t.title)}">${h(dbShort(t.title,13))}${course?' · '+h(dbShort(course,14)):''}</span>${dbZoom()}</div>
   ${dbHint()}${dbCitation()}
   <div class="db-field">
    <textarea id="db-answer" rows="${d.focus?7:3}" maxlength="600" placeholder="${DB_CUES[dbCur().kind][3]}" aria-label="我的答辩" aria-describedby="db-count">${h(d.answer)}</textarea>
    <span id="db-count">${d.answer.length} / 600</span>
   </div>
   <div class="db-a-act"><div class="db-a-aids">
    <button type="button" class="db-soft" data-do="${d.shownHint?'db-hintclose':'db-hint'}" title="查看关键词，使用提示会记入笔录" aria-expanded="${d.shownHint}">${dbIcon('bulb')}${d.shownHint?'收起提示':'提示'}</button>
    ${def?'<span class="db-defnote">本问不可再缓</span>':`<button type="button" class="db-soft" data-do="db-defer" title="保留草稿，庭末回来补答">${dbIcon('pause')}稍后答</button>`}
    <details class="db-more">
     <summary class="db-soft">${dbIcon('more')}更多</summary>
     <div class="db-menu">
      <button type="button" data-do="db-skip">${dbIcon('book')}不知道，看证据</button>
      ${def?'':d.badge?`<button type="button" data-do="db-badge">${dbIcon('badge')}出示徽章 · 本庭可免答一次</button>`:'<small>徽章已使用</small>'}
      <span class="db-boost-slot"></span>
      <button type="button" data-do="db-exit">${dbIcon('close')}退出庭审</button>
     </div>
    </details>
   </div>
   <button type="button" class="db-primary" data-do="db-submit">${dbIcon('gavel')}提交答辩</button>
   </div>
  </section>`;
}
function dbReview() {
  const d = debate, r = dbCur(), c = d.checked || [], cue = DB_CUES[r.kind];
  const match = c.filter(k=>k.hit);
  return `<section class="db-review" aria-label="核对答辩">
   <div class="db-review-title"><b>${dbIcon('feather')}我的答辩</b>
    ${d.focus?dbZoom():''}
    <button type="button" class="db-edit" data-do="db-rewrite">${dbIcon('note')}${d.skipping?'补写答辩':'改一下'}</button>
   </div>
   <div class="db-reply" tabindex="0">${d.skipping?'还没写下答辩。':dbMark(d.answer,c)}</div>
   ${dbCitation()}
   <div class="db-standard">
    <div class="db-review-title"><b>${dbIcon('book')}参考思路</b></div>
    <p>${cue[4]}</p>
    ${c.length?`<div class="db-flight">${c.map(x=>`<span class="${x.hit?'hit':''}">${h(x.k)}</span>`).join('')}
    ${match.length?'<button type="button" data-do="db-replay">再看重合词</button>':''}</div>`:''}
   </div>
   <div class="db-ruling">
    <div class="db-self"><strong>${cue[5]}</strong><small>${c.length?'高亮仅表示用词相同。':''}本问由你自评。</small></div>
    <div class="db-judge-actions">
     <button type="button" class="db-secondary" data-do="db-stuck">卡住了</button>
     ${d.skipping?`<button type="button" class="db-primary" data-do="db-rewrite">${dbIcon('feather')}试着答一次</button>`:`<button type="button" class="db-primary" data-do="db-ok">${dbIcon('done')}说清了</button>`}
    </div>
   </div>
  </section>`;
}

function dbJudge(p, c) {
  if (!p) return c && c.ok ? '新立一环' : '仍在拉锯';
  if (c && c.ok) return p.ok ? '两度说清' : '说清了';
  return '仍在拉锯';
}
function dbAfterglow(t, finals) {
  const prev = (t.debates || []).slice().sort((a, b) => (a.created || 0) - (b.created || 0))[0];
  if (!prev || !Array.isArray(prev.rounds) || !prev.rounds.length) return '';
  const pv = {}, cur = {};
  prev.rounds.forEach(x => { if (x && x.kind) pv[x.kind] = x; });
  finals.forEach(f => { cur[f.kind] = f; });
  const kinds = [...new Set([...Object.keys(pv), ...Object.keys(cur)])];
  if (!kinds.length) return '';
  const when = ms => (ms ? fragmentWhen(ms) : '日期未记');
  return `<div class="db-dvs">
   <div class="db-dvs-h"><b>本案前后 · 你自己说过的话</b><span>不打分 · 不评百分比 · 只把两段原话摆在一起</span></div>
   ${kinds.map(kind => {
    const p = pv[kind], c = cur[kind];
    const oldSide = !p ? '<p class="db-dvs-miss">该案当时没有这一问</p>'
      : p.text ? `<details class="db-fold"><summary>展开第 1 次过堂的原话 · ${h(kind)}</summary><blockquote>「${h(String(p.text).slice(0, 180))}」</blockquote></details>`
      : '<p class="db-dvs-miss">该次未留原话</p>';
    const newSide = c && c.text ? `<blockquote>「${h(c.text)}」</blockquote>` : '<p class="db-dvs-miss">该次未留原话</p>';
    return `<div class="db-dvs-grid">
     <div class="db-dvs-col old"><small>首次过堂 · ${h(kind)} · ${h(when(prev.created))}</small>${oldSide}</div>
     <div class="db-dvs-mid"><span class="arr" aria-hidden="true">→</span><b>${h(dbJudge(p, c))}</b><i>左右都是你的原话，中间这句只是把它们放在一起</i></div>
     <div class="db-dvs-col"><small>本次听证 · ${h(kind)} · ${h(when(Date.now()))}</small>${newSide}</div>
    </div>`;
   }).join('')}
  </div>`;
}
function dbResultLabel(x) {
  return x.ok ? '说清了' : x.skipped ? '徽章豁免' : x.unresolved ? '待补答' : '卡住了';
}
function dbOutcome() {
  return debate.mHp === 0 ? (debate.pHp === 3 ? '胜' : '险胜') : '休庭待考';
}
function dbVerdict() {
  const d = debate, t = dbThread(), finals = dbFinals(), outcome = dbOutcome();
  const ok = finals.filter(x=>x.ok).length;
  const rows = finals.map(x=>`<button type="button" class="db-lrow" data-do="db-step" data-i="${x.idx}">
    <span class="db-lno">第${DB_NUMS[x.idx]}问</span><b>${h(x.kind)}</b>
    ${x.wasDeferred?'<span class="db-ldef" title="暂缓，稍后答">缓</span>':''}
    ${x.hint?'<span class="db-hstamp" role="img" aria-label="本问借助过提示">借</span>':''}
    <span class="db-lres ${x.ok?'w':x.skipped?'b':'l'}">${dbResultLabel(x)}</span>${dbIcon('next')}
   </button>`).join('');
  const pend = finals.filter(x=>x.wasDeferred&&!x.ok), prior = dbAfterglow(t,finals);
  const advice = !d.badge && finals.every(x=>x.ok||x.skipped) ? '还有一问用了豁免。下次试着自己把它讲完。'
    : ok===d.rounds.length ? '每一问你都说清了。下次合上笔记，试着讲给同学听。'
    : '点开下面的记录，看看还有哪些证据需要补充。';
  return `<article class="db-deed">
    <div class="db-dhead"><span class="db-dcrest">${dbCrest()}</span><h1 tabindex="-1">判决书</h1>
     <span class="db-seal">${outcome==='胜'?'胜诉':outcome}</span>
    </div>
    <div class="db-dclaim"><b>${h(t.title)}</b><strong>说清了 ${ok} / ${d.rounds.length} 问</strong></div>
    <p class="db-dline">${advice}</p>
    <div class="db-drows">${rows}</div>
    ${pend.length?`<p class="db-pends">${pend.map(x=>h(x.kind)).join('、')}　庭末仍未说清——下次开庭先回到它。</p>`:''}
    <details class="db-record">
     <summary>卷号 ${h(caseNoText(caseNo(t)))} · 答辩记录 · ${dbElapsed()}</summary>
     <p>${h(t.claim || t.title)}</p>
     <p>余心血贝 ${d.pHp} · 借助提示 ${d.hints} 问 · 借模型 ${d.boosts||0} 次 · 律师徽章${d.badge?'未用':'已用'}</p>
     <p>本案没有机器判分：每一轮的「说清了 / 卡住了」都出自你口，关键词命中仅作核对参考。</p>
    </details>
    ${prior?`<details class="db-record"><summary>对照第一次答辩</summary>${prior}</details>`:''}
    ${finals.some(x=>x.kind==='反例' && !x.ok && !x.skipped) ? `<button type="button" class="db-openq" data-do="db-openq" ${d.openSaved?'disabled':''}>${d.openSaved?'已记入 ✓':'把反例记进「还没想明白的」'}</button>`:''}
    <div class="db-final">
     <button type="button" class="db-save${d.saved?' saved':''}" data-do="db-save" title="把判决书存进线索" ${d.saved||d.saving?'disabled':''}>${dbIcon('save')}${d.saved?'已留档 ✓':d.saving?'留档中…':'保存判决书'}</button>
     <button type="button" class="db-return" data-do="db-exit">回线索</button>
     <button type="button" class="db-primary" data-do="db-again">${dbIcon('redo')}再开一庭</button>
    </div>
   </article>`;
}
function debateView() {
  const t = dbThread();
  if (!t) return empty('flag', '线索不存在', '它可能已被删除。');
  const d = debate, end = d.phase==='verdict', review = d.phase==='review';
  const pose = end ? (d.mHp===0?'smile':'pensive') : review || d.phase==='defer' ? 'pensive'
    : dbCur().kind==='串讲' ? 'proof' : dbCur().kind==='条件' ? 'pensive' : 'stance';
  return `<div class="db-court db-hearing${d.pHp<3&&!end?' dmg':''}${review?' db-checking':''}${d.focus&&!end?' db-silent':''}" id="kraken">
    ${dbDefs()}
    ${dbGuide && dbGuide.show() ? dbGuideLegend() : ''}
    ${dbBar(t)}
    <div class="db-scene">
     <div class="db-backdrop ${pose}" aria-hidden="true"></div>
     <div class="db-deck">
      ${end?dbVerdict():`${dbQuestion(t)}
      <div class="db-binding${d.browsing?' db-browsing':''}">
        ${dbEvidence()}
        ${review?dbReview():dbAsk(t)}
      </div>`}
     </div>
    </div>
   </div>`;
}
function renderDebate() {
  main.innerHTML = debateView();
  clearInterval(debateTimer);
  if (debate && debate.phase !== 'verdict') {
    debateTimer = setInterval(() => {
      if (!debate || !$('#kraken')) return clearInterval(debateTimer);
      const clock = $('#db-clock');
      if (clock) clock.textContent = dbElapsed();
    }, 1000);
  }
  const box = $('#db-answer');
  if (box && (debate.phase==='ask'||debate.phase==='defer')) {
    box.value = debate.answer;
    if (typeof window!=='undefined' && window.matchMedia?.('(pointer:fine)').matches) box.focus({preventScroll:true});
  }
}

// Reuse the application's native dialog and focus trap, including Escape.
function dbDialog(title, html) {
  pop(title, `<div class="db-dialog-body">${html}</div>`, 'db-dialog');
}
function dbJournal() {
  const d = debate, t = dbThread(), finals = dbFinals();
  const rows = d.rounds.map((r,i)=>{
    const item = finals.find(x=>x.idx===i);
    const mark = d.phase!=='verdict' && i===dbCurIdx() ? '当前' : item ? dbResultLabel(item) : d.drafts[i] ? '有草稿' : '未答';
    return `<button type="button" class="db-ledger" data-do="db-step" data-i="${i}">
     第${DB_NUMS[i]}问　${h(r.kind)}<b>${mark}</b>${dbIcon('next')}</button>`;
  }).join('');
  dbDialog('庭审笔录',`<div class="db-brief">
    <small>${h(caseNoText(caseNo(t)))} · ${h(dbCourse(t))} · <time id="db-clock">${dbElapsed()}</time></small>
    <h3>${h(t.title)}</h3>${t.claim?`<p>${h(t.claim)}</p>`:''}
    </div><p>已说清 ${finals.filter(x=>x.ok).length} 问，剩余 ${d.pHp} 枚心血贝。${d.badge?'律师徽章可用一次。':'律师徽章已用。'}</p>
    ${rows}<div class="db-dialog-actions"><button type="button" data-do="db-case">${dbIcon('folder')}查阅卷宗</button>
    <button type="button" class="db-primary" data-do="db-close">${d.phase==='verdict'?'返回判决书':'继续庭审'}</button></div>`);
}
function dbReadStep(i) {
  const d = debate, r = d.rounds[i];
  if (!r) return;
  const fin = dbFinals().find(x=>x.idx===i);
  const current = d.phase!=='verdict' && i===dbCurIdx();
  const canPick = d.phase==='ask'&&!current&&!fin;
  const answer = d.drafts[i] || fin?.text || '';
  const m = d.evidence[d.cites[i]];
  const prompt = dbBoosted(i)?.question || r.q;
  dbDialog(`第${DB_NUMS[i]}问　${r.kind}`,`<div class="db-brief"><small>${current?'当前':fin?dbResultLabel(fin):'未答'}</small>
    <h3>${h(prompt)}</h3><p>${h(r.kind==='条件'?r.frag.f.quote:dbThread().claim||dbThread().title)}</p></div>
    ${answer?`<div class="db-backlog"><b>${fin&&!fin.unresolved?'我的答辩':'已保留草稿'}</b><p>${h(answer)}</p></div>`:''}
    ${m?`<div class="db-backlog"><b>引用 · ${h(fragmentPlace(m.f))}</b><p>${h(m.f.quote)}</p></div>`:''}
    ${fin&&!fin.unresolved?`<p>命中 ${fin.hits} / ${fin.total} 个参考词${fin.hint?' · 使用过提示':''}</p>`:''}
    <div class="db-dialog-actions"><button type="button" data-do="db-log">${dbIcon('log')}庭审笔录</button>
    ${canPick?`<button type="button" class="db-primary" data-do="db-pick" data-i="${i}">先答这问</button>`:'<button type="button" class="db-primary" data-do="db-close">返回</button>'}</div>`);
}
function dbCase() {
  const d = debate, t = dbThread();
  dbDialog('原始卷宗',`<div class="db-brief"><small>${h(caseNoText(caseNo(t)))} · ${h(dbCourse(t))}</small>
    <h3>${h(t.title)}</h3><p>${h(t.claim)}</p></div>
    ${d.evidence.map((m,i)=>`<div class="db-backlog"><b>${h(m.role||'摘录')} · ${h(fragmentPlace(m.f))}</b>
      <p>${h(m.f.quote)}</p>${m.why?`<small>${h(m.why)}</small>`:''}
      ${d.notes[i]?`<p>本庭批注　${h(d.notes[i])}</p>`:''}
      ${d.phase==='verdict'?'':`<button type="button" class="db-paper-open" data-do="db-doc" data-i="${i}">在证据夹打开${dbIcon('next')}</button>`}</div>`).join('')}
    <div class="db-dialog-actions"><button type="button" data-do="db-log">庭审笔录</button><button type="button" class="db-primary" data-do="db-close">返回</button></div>`);
}
function dbRules() {
  dbDialog('庭审规则',`<div class="db-brief"><h3>从证据出发，试着讲明白</h3>
    <p>这场有 ${debate.rounds.length} 问，来自你串进线索的 ${debate.evidence.length} 条原文。点击顶部的步骤可以查看题目或换一问先答。</p></div>
    <p>提交后对照原文自评。说清一问就记一问，卡住一问碎一枚心血贝，三枚用完即休庭。</p>
    <p>稍后答会保留草稿，庭末再补一次。徽章每场只能免答一次。点开提示会记入本问笔录。</p>
    <p>草稿、批注和引用标记只保留到本次答辩结束。判决书手动留档，每问保存前 180 字。</p>
    <p>${dbNetworkText()}。${debate.boostOn?'增强仅使用当前质询的主张与引文。':''}</p>
    <div class="db-dialog-actions"><button type="button" class="db-primary" data-do="db-close">知道了</button></div>`);
}
function dbNetworkText() {
  return debate.boostOn || debate.boosts ? '已使用或启用 AI 增强，判定仍由你自评' : '题面与判定全在本地，未联网';
}
function dbConfirm(again) {
  const d = debate;
  if (d.saving) { notify('正在留档，请稍候。'); return; }
  if (d.saved || (!d.log.length && !d.answer && !d.drafts.some(Boolean) && !d.notes.some(Boolean))) {
    dbAction(again?'db-reset':'db-quit'); return;
  }
  const verdict = d.phase==='verdict';
  dbDialog(again?'再开一庭？':'退出庭审？',`<p>${verdict?'本次判决书还没有存进线索。':'离开后，本场的答辩、草稿和临时批注会清空。'}</p>
    <div class="db-dialog-actions"><button type="button" data-do="${again?'db-reset':'db-quit'}">${again?'重新开始':'退出庭审'}</button>
    <button type="button" class="db-primary" data-do="db-close">${verdict?'返回判决书':'继续庭审'}</button></div>`);
}

function dbShowRound() {
  const d = debate;
  d.skipping = false; d.checked = null; d.shownHint = false;
  d.browsing = false; d.reviewDefer = false; d.doc = null;
  d.answer = d.phase==='verdict'?'':d.drafts[dbCurIdx()] || '';
  if (d.phase==='verdict') { d.ended = Date.now(); d.focus = false; }
  renderDebate();
  if (typeof window!=='undefined') window.scrollTo?.(0,0);
}
// Index the current round independently of display order. A jump leaves the
// old question open, and only an explicit deferral moves it to the final pass.
function dbAdvance() {
  const d = debate;
  const next = d.rounds.findIndex((_,i)=>!d.log.some(x=>x.idx===i));
  if (d.pHp<=0 || d.mHp<=0) d.phase = 'verdict';
  else if (next>=0) { d.i = next; d.phase = 'ask'; }
  else {
    d.i = d.rounds.length;
    d.di = d.deferred.findIndex(i=>!d.log.some(x=>x.idx===i && x.deferDone));
    d.phase = d.di<0?'verdict':'defer';
  }
  dbShowRound();
}
function dbDraft(text) {
  const d = debate;
  d.drafts[dbCurIdx()] = d.answer = text.slice(0,600);
  const count = $('#db-count');
  if (count) count.textContent = d.answer.length+' / 600';
}
function dbAction(a, el) {
  const d = debate;
  if (!d || !a.startsWith('db-')) return;
  const idx = dbCurIdx(), r = dbCur(), n = Number(el?.dataset?.i);
  const asking = d.phase==='ask'||d.phase==='defer';
  if (asking && $('#db-answer')) dbDraft($('#db-answer').value);
  if (a === 'db-guide-close') { if (dbGuide) dbGuide.dismiss(); renderDebate(); return; }
  if (a === 'db-log') return dbJournal();
  if (a === 'db-step') return dbReadStep(n);
  if (a === 'db-case') return dbCase();
  if (a === 'db-help') return dbRules();
  if (a === 'db-memo' && d.evidence[d.doc]) {
    dbDialog('证据批注',`<div class="db-brief"><p>${h(d.evidence[d.doc].f.quote)}</p></div>
     <label>本庭临时批注<textarea id="db-annotation" maxlength="400" rows="5" placeholder="这句原文能支持什么？">${h(d.notes[d.doc]||'')}</textarea></label>
     <small>只在本次庭审中显示，原始笔记不会改变。</small>
     <div class="db-dialog-actions"><button type="button" data-do="db-close">取消</button><button type="button" class="db-primary" data-do="db-annotate">保存批注</button></div>`);
    return;
  }
  if (a === 'db-annotate' && d.evidence[d.doc]) d.notes[d.doc] = $('#db-annotation').value.trim();
  if (el?.closest?.('.db-dialog')) closeModal();
  if (a === 'db-close') return;
  if (a === 'db-exit' || a === 'db-again') return dbConfirm(a==='db-again');
  if (a === 'db-quit') { clearInterval(debateTimer); debate = null; navigate('threads'); return; }
  if (a === 'db-reset') { debate = dbInit(dbThread()); dbShowRound(); return; }
  if (a === 'db-pick' && d.phase==='ask' && d.rounds[n] && !d.log.some(x=>x.idx===n)) {
    d.i = n; dbShowRound(); return;
  }
  if (a === 'db-focus') {
    d.focus = !d.focus;
    renderDebate();
    if (asking) $('#db-answer')?.focus();
    return;
  }
  if (['db-doc','db-next','db-prev','db-sources','db-folder','db-cite','db-annotate'].includes(a)) {
    const len = d.evidence.length;
    if (!len) return;
    if (a==='db-folder') d.browsing = !d.browsing;
    if (a==='db-sources') d.doc = null;
    if (a==='db-doc' && d.evidence[n]) { d.doc = n; d.browsing = true; }
    if (a==='db-next'||a==='db-prev') d.doc = (d.doc+(a==='db-next'?1:-1)+len)%len;
    if (a==='db-cite' && asking && d.evidence[n]) {
      d.cites[idx] = d.cites[idx]===n?null:n;
      d.browsing = false;
    }
    renderDebate();
    if (a==='db-next'||a==='db-prev'||a==='db-annotate') {
      const action = a==='db-annotate'?'db-memo':a;
      $('#kraken [data-do="'+action+'"]')?.focus({preventScroll:true});
    } else if (a==='db-cite') $('#db-answer')?.focus();
    else if (d.browsing) $('#db-folder')?.scrollIntoView?.({block:'nearest'});
    return;
  }
  if (a === 'db-hint' && asking) {
    d.shownHint = true;
    if (!d.hinted[idx]) { d.hinted[idx] = true; d.hints += 1; }
    renderDebate(); return;
  }
  if (a === 'db-hintclose') { d.shownHint = false; renderDebate(); return; }
  if (a === 'db-insert' && asking) {
    const box = $('#db-answer');
    const add = (box.value?' ':'')+'【'+el.dataset.k+'】';
    if (box.value.length+add.length>600) { notify('最多写 600 字，请先精简答辩。'); return; }
    dbDraft(box.value+add);
    box.value = d.answer; box.focus(); return;
  }
  if (a === 'db-defer' && d.phase==='ask') {
    d.log.push({kind:r.kind, ok:null, deferred:1, text:'', hits:0, total:r.keywords.length, hint:!!d.hinted[idx], idx});
    d.deferred.push(idx);
    dbAdvance();
    notify(d.phase==='defer'?'已进入补答环节。':'已保留草稿，本庭最后再答。');
    return;
  }
  if (a === 'db-badge' && d.phase==='ask' && d.badge) {
    d.badge = false;
    d.log.push({kind:r.kind, ok:false, skipped:true, hits:0, total:r.keywords.length, hint:!!d.hinted[idx], text:'', idx});
    dbAdvance(); notify('已使用徽章，本问免答，不扣心血贝。'); return;
  }
  if ((a==='db-submit'||a==='db-skip') && asking) {
    const box = $('#db-answer'), text = d.answer.trim();
    if (a==='db-submit' && !text) {
      box.classList.add('refused'); box.focus();
      notify('空稿不受理：这一轮要由你自己说出来。'); return;
    }
    d.skipping = !text;
    d.answer = text;
    d.checked = dbHits(r, text);
    d.reviewDefer = d.phase==='defer';
    d.phase = 'review';
    d.doc = d.cites[idx] ?? Math.max(0, d.evidence.findIndex(m=>m.id===r.frag?.id));
    d.browsing = false;
    renderDebate();
    $('#kraken .db-review')?.scrollIntoView?.({block:'nearest'});
    return;
  }
  if (a === 'db-rewrite' && d.phase==='review') {
    d.phase = d.reviewDefer?'defer':'ask';
    d.reviewDefer = false;
    d.answer = d.drafts[idx] || ''; d.skipping = false; d.checked = null;
    d.browsing = false;
    renderDebate(); $('#db-answer')?.focus(); return;
  }
  if ((a==='db-ok'||a==='db-stuck') && d.phase==='review') {
    const ok = a==='db-ok';
    if (ok && d.skipping) return;
    const entry = {kind:r.kind, ok, hits:d.checked.filter(x=>x.hit).length, total:d.checked.length,
      hint:!!d.hinted[idx], text:d.answer.slice(0,180), idx};
    if (d.reviewDefer) entry.deferDone = 1;
    d.log.push(entry);
    if (ok) d.mHp -= 1; else d.pHp -= 1;
    dbAdvance(); return;
  }

  if (a === 'db-replay') {
    const f = document.querySelector('.db-flight');
    if (f) { f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
    return;
  }
  if (a === 'db-openq') {
    const t = dbThread();
    if (d.openSaved || el.disabled) return;
    el.disabled = true;
    const open = [...(t.open || []), '利维坦的质询我还没答上：' + r.q];
    // 离线走队列（D4 threads PATCH）：带 base 护栏，409 交"待处理"清单裁决。
    return apiWrite('PATCH', '/api/threads/' + t.id, offlineSnapshot && t.updated != null ? { open, base: { updated: t.updated } } : { open }, () => ({ ...t, open, updated: Date.now() }))
      .then(saved => {
        state.threads = (state.threads || []).map(x => x.id === saved.id ? saved : x);
        d.openSaved = true; el.textContent = '已记入 ✓';
      }).catch(e => { el.disabled = false; notify(e.message || '记录失败。', 5000); });
  }
  if (a === 'db-save') {
    if (d.saved || d.saving || el?.disabled || d.phase!=='verdict') return; // 对抗评审 FE-1：在途即拒——入口同步 disable 之后的二次点击不再发 POST
    const t = dbThread();
    const finals = dbFinals();
    const ok = finals.filter(x => x.ok).length;
    const outcome = dbOutcome();
    // 本次作答原话随 rounds 上行（text ≤180 本地截断；后端组随后补服务端截断，双保险）。
    const rounds = finals.map(x => ({ kind: x.kind, ok: !!x.ok, hits: x.hits, total: x.total, hint: !!x.hint, text: String(x.text || '').slice(0, 180) }));
    // 判决前快照：胜诉/闭环两个键若已在服务端投影里（含老账户静默回填的历史第一次），
    // 本次留档就不算"新出现"，绝不再加里程碑句（回填不当 toast 插播，design D7 红线）。
    const hadWin = !!(state.milestones && state.milestones['first-court-win']);
    const hadClose = !!(state.milestones && state.milestones['first-thread-close']);
    // 对抗评审 FE-1：按钮在整个 async 链（POST + 回取 GET）完成前同步锁死并改文案——
    // 此前留档中仍可点，双击会并发两次 POST，第二条裸判决句还会覆盖第一条合并里程碑句
    // （notify 单 toast 替换语义、抑制键已消费=本机永远见不到那次加冕）。失败路径恢复按钮。
    d.saving = true;
    const label0 = el ? el.textContent : '';
    if (el) { el.disabled = true; el.textContent = '留档中…'; }
    // 法庭留档离线入队（D4 debates POST）：判决书先按本地战况记进线索，联网补传后对账以服务端为准。
    return apiWrite('POST', '/api/threads/' + t.id + '/debates', { rounds, outcome, boosts: d.boosts || 0 }, () => ({
      ...t, debates: [{ created: Date.now(), outcome, rounds, boosts: d.boosts || 0 }, ...(t.debates || [])], updated: Date.now(),
    })).then(async saved => {
      state.threads = (state.threads || []).map(x => x.id === saved.id ? saved : x);
      // milestone-streak D7：胜诉/闭环的现场见证【合并】进这同一句判决通知——一条消息说清
      // 判决与第一次，不双弹。判定全在服务端事务（outcome∈{胜,险胜} 记胜诉；主张+碎片+判决书
      // 三样齐记闭环；示例课剔除），前端零口径：回取投影后只看两键是否【新出现】。
      // 离线入队态 syncMilestones 不回取（服务端尚未记账）→ 不弹，补传真值静默进航迹页。
      // msFresh（FE-3 同款因果防线）：跨端/他机先达成的历史键借本次留档浮现时不加冕——
      // "这是你的第一次"只说今天的真第一次，旧事件静默进航迹页、不写抑制键。
      let msTail = '';
      if (!hadWin || !hadClose) {
        await syncMilestones();
        const win = !hadWin && milestoneClaimable('first-court-win') && msFresh('first-court-win');
        const close = !hadClose && milestoneClaimable('first-thread-close') && msFresh('first-thread-close');
        if (win) msSetSuppressed('first-court-win');
        if (close) msSetSuppressed('first-thread-close');
        if (win && close) msTail = ' · 这是你的第一次庭上胜诉，也是第一条走通的线索';
        else if (win) msTail = ' · 这是你的第一次庭上胜诉';
        else if (close) msTail = ' · 这是你第一条走通的线索';
      }
      notify(`判决书已存进「${t.title}」· ${outcome} · 说清 ${ok}/${finals.length}${msTail}`, msTail ? 6000 : 3000);
      d.saved = true; d.saving = false;
      if (el) { el.textContent = '已留档 ✓'; el.classList?.add('saved'); el.disabled = true; }
    }).catch(e => {
      d.saving = false;
      if (el) { el.disabled = false; el.textContent = label0; } // 留档失败把按钮还给用户
      notify(e.message || '留档失败。', 5000);
    });
  }
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    if (!debate) return;
    const menu = $('#kraken .db-more[open]');
    if (menu && !menu.contains(e.target)) menu.open = false;
    const el = e.target.closest('[data-do]');
    if (!el || !el.dataset.do.startsWith('db-') || el.disabled || !el.closest('#kraken, .db-dialog')) return;
    e.preventDefault();
    dbAction(el.dataset.do, el);
  });
  document.addEventListener('input', e => {
    if (debate && e.target.id==='db-answer') {
      dbDraft(e.target.value);
      e.target.classList.remove('refused');
    }
  });
  document.addEventListener('keydown', e => {
    if (!debate || e.key!=='Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    const menu = $('#kraken .db-more[open]');
    if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
    else if (debate.focus) dbAction('db-focus');
  });
}

function lbDefs() {
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
   <linearGradient id="leviG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16283f"/><stop offset="1" stop-color="#0a1424"/></linearGradient>
   <radialGradient id="eyeG" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#eef8ff"/><stop offset=".55" stop-color="#c8e4ff"/><stop offset="1" stop-color="#c8e4ff" stop-opacity="0"/></radialGradient>
   <symbol id="lb-levi" viewBox="0 0 56 46">
    <path d="M6 44 C2 36 5 26 13 24 C10 17 15 10 22 11 C20 5 27 2 32 6 C38 3 45 8 43 15 C50 17 52 27 47 33 C52 37 52 41 50 44 Z" fill="url(#leviG)" stroke="#3d5570" stroke-width="1"/>
    <path d="M10 30 C4 27 3 19 8 16 C11.5 14 14.5 16.5 13.5 19.5 C12.6 22 9 21.6 9.6 19" fill="none" stroke="#16283f" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M46 28 C52 26 54 19 49 15.5 C46 13.5 43 15.5 44 18.3 C44.8 20.6 48 20.4 47.4 18" fill="none" stroke="#16283f" stroke-width="3.4" stroke-linecap="round"/>
    <ellipse cx="28" cy="27" rx="10.5" ry="6.4" fill="#0b1728" stroke="#5f7fa3" stroke-width="1.2"/>
    <circle cx="28" cy="27" r="6.5" fill="url(#eyeG)" class="lb-eye"/><circle cx="28" cy="27" r="4.1" fill="#c8e4ff"/>
    <rect x="27.1" y="22.6" width="1.9" height="8.8" rx=".95" fill="#061020"/>
    <circle cx="26.2" cy="25.4" r="1" fill="#eef8ff" opacity=".9"/>
    <circle cx="17" cy="38" r=".8" fill="#7fd3ff" opacity=".55"/><circle cx="38" cy="39" r=".9" fill="#7fd3ff" opacity=".5"/><circle cx="24" cy="16" r=".7" fill="#7fd3ff" opacity=".45"/>
   </symbol>
   <symbol id="lb-boat" viewBox="0 0 90 82">
    <path d="M44 6 L44 45 L20 45 Q31 26 44 6 Z" fill="#060e1c" stroke="#c8e4ff" stroke-opacity=".26"/>
    <path d="M48 14 L48 45 L70 45 Q58 31 48 14 Z" fill="#060e1c" stroke="#c8e4ff" stroke-opacity=".2"/>
    <path d="M14 47 L76 47 L64 58 Q45 63 26 58 Z" fill="#060e1c" stroke="#c8e4ff" stroke-opacity=".24"/>
   </symbol>
   <symbol id="lb-moon" viewBox="0 0 60 60">
    <circle cx="30" cy="30" r="24" fill="#bcdcf5" opacity=".07"/>
    <circle cx="30" cy="30" r="16" fill="#16283f" stroke="#a6bdda" stroke-opacity=".62"/>
    <path d="M30 14 A16 16 0 0 1 30 46 A12.5 16 0 0 0 30 14 Z" fill="#cfe6ff" opacity=".22"/>
    <circle cx="24" cy="25" r="3" fill="#101f34"/><circle cx="35" cy="34" r="2" fill="#101f34"/>
   </symbol>
  </defs></svg>`;
}
function lobbyView() {
  const ts = state.threads || [];
  const armed = ts.filter(t => threadMembers(t).length).length;
  const cards = ts.map(t => {
    const ammo = threadMembers(t).length;
    const last = (t.debates || [])[0];
    return `<div class="lb-file${ammo ? '' : ' dry'}">
     <span class="lb-no">卷宗 · ${h(caseNoText(caseNo(t)))}</span>
     <div class="lb-body">
      <h3>${h(t.title)}</h3>
      <p class="lb-claim">${h(t.claim || '还没有写下主张，将用线索标题进行答辩。')}</p>
      <div class="lb-gauge" aria-label="证据 ${ammo} 条">${Array.from({ length: Math.min(ammo, 8) }, () => '<i></i>').join('') || '<i class="empty"></i>'}<span>证据 ${ammo} 条</span></div>
     </div>
     <div class="lb-side">
      ${last ? `<span class="lb-stamp ${last.outcome === '休庭待考' ? 'lose' : ''}">${h(last.outcome)}</span>` : '<span class="lb-untried">从未开庭</span>'}
      ${ammo ? (typeof guestLock === 'function' ? guestLock(`<button type="button" class="lb-open" data-do="open-debate" data-t="${h(t.id)}">开庭 ▸</button>`) : `<button type="button" class="lb-open" data-do="open-debate" data-t="${h(t.id)}">开庭 ▸</button>`) : '<span class="lb-dry">无弹药</span>'}
     </div>
    </div>`;
  }).join('');
  return `<div class="db-court lobby" id="kraken">
   ${lbDefs()}
   <div class="lb-scene" aria-hidden="true">
    <svg class="lb-moon" viewBox="0 0 60 60" width="120" height="120"><use href="#lb-moon"/></svg>
    <div class="lb-shaft"></div>
    <svg class="lb-levi" viewBox="0 0 56 46"><use href="#lb-levi"/></svg>
    <svg class="lb-boat" viewBox="0 0 90 82" width="64" height="58"><use href="#lb-boat"/></svg>
    <div class="lb-waves"><i></i><i></i><i></i></div>
   </div>
   <header class="db-bar">
    <a class="db-quit" href="#threads">◀ 回线索页</a>
    <span class="db-rt">GAME · 01 · ADMIRALTY COURT</span>
    <h1 class="db-title">海难法庭<span class="db-badge">利维坦的法庭</span></h1>
   </header>
   <div class="lb-main-wrap">
    <div class="lb-hero">
     <h2>挑一条主张，<em>为它辩护。</em></h2>
     <p>从自己的资料里选一条线索，<b>找证据、辨条件，试着说服检察官利维坦。</b></p>
     <span class="lb-count">线索 ${ts.length} 条 · 可开庭 ${armed} 条</span>
    </div>
    ${cards || `<div class="lb-none"><p>${(typeof guestLocked==='function'&&guestLocked())?'登录后，港口才会为你亮起。':'港口空着——还没有线索。'}</p><p class="dim">${(typeof guestLocked==='function'&&guestLocked())?'拾取碎片、串成线索、登堂辩护都要先有自己的空间。注册后即可开庭。':'先去资料里拾取碎片，把它们串成一条线，法庭随时为你亮灯。'}</p>${(typeof guestLocked==='function'&&guestLocked())?'<button type="button" class="lb-open" data-do="guest-login">登录 / 注册 ▸</button>':'<a class="lb-open" href="#threads">去串线索 ▸</a>'}</div>`}
    ${ts.length && !armed ? '<p class="lb-hint">在线索中加入一条资料摘录，就可以开庭。</p>' : ''}
   </div>
  </div>`;
}
