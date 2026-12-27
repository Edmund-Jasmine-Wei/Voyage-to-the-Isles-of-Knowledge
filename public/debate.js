'use strict';
/* 法庭论辩（样稿 35）：以资料之名质疑你的主张。
   规则：作答必须自己说（空稿不受理）；提示本地抽取、用过记档；
   命中只作核对参考，"说清了/卡住了"由人自评；怪 HP=回合数，玩家 3 枚心血贝。
   视觉血统 = design-preview/…/35-法庭论辩.html：夜航深色令牌、Georgia+宋体展示字、
   金色只给行动/当前/印章；利维坦矢量、弦月、孤帆、满幅夜海均为纯氛围装饰。 */
let debate = null, debateTimer, dbAnimT = null, dbGuide = null;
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
 return `<div class="db-guide" role="note"><span class="db-guide-txt"><b>三条计数怎么读：</b>利维坦的触手＝还没被你说清的问；你胸前三枚心血贝＝容错，一题卡住碎一枚；弹匣＝你已串进线索的碎片。</span><button type="button" class="db-guide-x" data-do="db-guide-close" aria-label="关闭图例">知道了</button></div>`;
}
const DB_STOP = '的是了在有和与对为只具有等其这那于以及并且但则都就很更最之也叫被将';
const DB_TAUNTS = {
  找证据: '你只是背下来了，没说清为什么。',
  条件: '别把话说死——它就没有例外？',
  串讲: '讲不明白，就是还没想明白。',
  反例: '你的主张，我一句话就能推翻。',
};
const DB_OUTLINE = {
  胜: '「四罪尽折，本案成立。下一次，网会更密。」',
  险胜: '「这次，你说清了为什么。但血贝上的裂，你自己看得见。」',
  休庭待考: '「还没到说服我的程度——海不替人记犹豫。卷宗留下，择日再审。」',
};
function dbKeywords(text) {
  // 二元组关键词：标点/外文切段，含虚词（的/是/了…）的组直接丢弃；重复出现的词优先。
  const counts = new Map();
  for (const run of text.split(/[^\u4e00-\u9fa5]+/)) {
    for (let i = 0; i + 1 < run.length; i++) {
      const g = run.slice(i, i + 2);
      if (DB_STOP.includes(g[0]) || DB_STOP.includes(g[1])) continue;
      counts.set(g, (counts.get(g) || 0) + 1);
    }
  }
  const entries = [...counts.entries()];
  const ranked = [...entries.filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]), ...entries.filter(x => x[1] === 1)];
  return ranked.slice(0, 4).map(x => x[0]);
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
      keywords: kind === '串讲' ? dbKeywords(claim + ms.map(x => x.f.quote).join('')) : dbKeywords(m.f.quote),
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
  const rounds = dbRounds(t);
  dbGuide = dbGuideGate(); // 每开一局重置图例门（首局放一次，之后设备级抑制键挡住）
  return { tid: t.id, rounds, i: 0, pHp: 3, mHp: rounds.length, hints: 0, log: [],
    ammo: threadMembers(t).length, badge: true,
    deferred: [], di: 0, reviewDefer: false,
    start: Date.now(), phase: 'ask', shownHint: false, answer: '', checked: null };
}
// 子弹 = 线索里的碎片。空线索不开庭。
function dbCanFight(t) { return t && threadMembers(t).length > 0; }
function dbThread() { return threadById(debate ? debate.tid : ''); }
function dbElapsed() {
  const s = Math.floor((Date.now() - debate.start) / 1000);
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
/* ---- 样稿 35 矢量库：利维坦 / 触手 / 心血贝 / 弦月 / 孤帆 / 小图标 ---- */
function dbDefs() {
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
   <linearGradient id="dbLeviG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16283f"/><stop offset="1" stop-color="#0a1424"/></linearGradient>
   <symbol id="db-tent" viewBox="0 0 16 22">
    <path d="M8 21 C2.6 17.4 2.4 10 7 6.4 C10.6 3.8 13.8 6.6 12.7 9.6 C11.9 11.9 8.7 11.6 9.3 9" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
    <circle cx="4.4" cy="13.6" r="1" fill="currentColor"/><circle cx="6" cy="9.4" r=".85" fill="currentColor"/><circle cx="10.4" cy="5.7" r=".8" fill="currentColor"/>
   </symbol>
   <symbol id="db-shell" viewBox="0 0 24 24">
    <path d="M12 21 C5 18 2.5 12 4.5 7.5 Q5 5 6.6 5.6 Q7.2 3.6 9 4.4 Q10.4 2.6 12 3.6 Q13.6 2.6 15 4.4 Q16.8 3.6 17.4 5.6 Q19 5 19.5 7.5 C21.5 12 19 18 12 21 Z" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.4"/>
    <path d="M12 21 L5.4 9.4 M12 21 L8.4 5.7 M12 21 L12 4.3 M12 21 L15.6 5.7 M12 21 L18.6 9.4" stroke="currentColor" stroke-width="1" opacity=".65"/>
   </symbol>
   <symbol id="db-shell-broken" viewBox="0 0 24 24">
    <path d="M12 21 C5 18 2.5 12 4.5 7.5 Q5 5 6.6 5.6 Q7.2 3.6 9 4.4 L11 8 L9.6 12.5 L11.5 17 Z" fill="#d9766a" fill-opacity=".10" stroke="#8fa4bd" stroke-width="1.3"/>
    <path d="M12 3.6 Q13.6 2.6 15 4.4 Q16.8 3.6 17.4 5.6 Q19 5 19.5 7.5 C21.5 12 19 18 12 21 L11.5 17 L13.4 12.8 L11.8 8.4 L13.2 5.2 Z" fill="#d9766a" fill-opacity=".16" stroke="#d9766a" stroke-width="1.3" transform="translate(1.6 -.6) rotate(7 15 12)"/>
    <path d="M12 3.4 L10.7 8.2 L12.9 12.6 L11.2 17.4" stroke="#d9766a" stroke-width="1.1" fill="none" opacity=".9"/>
    <circle cx="6.2" cy="19.4" r=".9" fill="#8fa4bd" opacity=".8"/><circle cx="18.8" cy="20" r=".7" fill="#d9766a" opacity=".8"/><circle cx="8.6" cy="21.4" r=".55" fill="#8fa4bd" opacity=".6"/>
   </symbol>
   <symbol id="db-levi" viewBox="0 0 56 46">
    <path d="M6 44 C2 36 5 26 13 24 C10 17 15 10 22 11 C20 5 27 2 32 6 C38 3 45 8 43 15 C50 17 52 27 47 33 C52 37 52 41 50 44 Z" fill="url(#dbLeviG)" stroke="#3d5570" stroke-width="1"/>
    <path d="M10 30 C4 27 3 19 8 16 C11.5 14 14.5 16.5 13.5 19.5 C12.6 22 9 21.6 9.6 19" fill="none" stroke="#16283f" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M46 28 C52 26 54 19 49 15.5 C46 13.5 43 15.5 44 18.3 C44.8 20.6 48 20.4 47.4 18" fill="none" stroke="#16283f" stroke-width="3.4" stroke-linecap="round"/>
    <ellipse cx="28" cy="27" rx="10.5" ry="6.4" fill="#0b1728" stroke="#5f7fa3" stroke-width="1.2"/>
    <circle cx="28" cy="27" r="4.1" fill="#c8e4ff"/><circle cx="28" cy="27" r="4.1" fill="none" stroke="#7fa8cf" stroke-width=".8" class="db-eye-ring"/>
    <rect x="27.1" y="22.6" width="1.9" height="8.8" rx=".95" fill="#061020"/>
    <circle cx="26.2" cy="25.4" r="1" fill="#eef8ff" opacity=".9"/>
    <circle cx="17" cy="38" r=".8" fill="#7fd3ff" opacity=".55"/><circle cx="38" cy="39" r=".9" fill="#7fd3ff" opacity=".5"/><circle cx="24" cy="16" r=".7" fill="#7fd3ff" opacity=".45"/>
   </symbol>
   <symbol id="db-boat" viewBox="0 0 90 82">
    <path d="M44 6 L44 45 L20 45 Q31 26 44 6 Z" fill="#060e1c" stroke="#c8e4ff" stroke-opacity=".26"/>
    <path d="M48 14 L48 45 L70 45 Q58 31 48 14 Z" fill="#060e1c" stroke="#c8e4ff" stroke-opacity=".2"/>
    <path d="M44 4 L44 45" stroke="#0a1526" stroke-width="1.6"/>
    <path d="M14 47 L76 47 L64 58 Q45 63 26 58 Z" fill="#060e1c" stroke="#c8e4ff" stroke-opacity=".24"/>
    <path d="M22 63 Q45 68 68 63" stroke="#c8e4ff" stroke-opacity=".2" fill="none"/>
    <path d="M28 68 Q45 72 62 68" stroke="#9fc8e8" stroke-opacity=".16" fill="none"/>
    <path d="M34 74 Q45 77 56 74" stroke="#9fc8e8" stroke-opacity=".1" fill="none"/>
   </symbol>
   <symbol id="db-moon" viewBox="0 0 60 60">
    <circle cx="30" cy="30" r="24" fill="#bcdcf5" opacity=".07"/>
    <circle cx="30" cy="30" r="16" fill="#16283f" stroke="#a6bdda" stroke-opacity=".62"/>
    <path d="M30 14 A16 16 0 0 1 30 46 A12.5 16 0 0 0 30 14 Z" fill="#cfe6ff" opacity=".2"/>
    <circle cx="24" cy="25" r="3" fill="#101f34"/><circle cx="35" cy="34" r="2" fill="#101f34"/><circle cx="33" cy="22" r="1.4" fill="#101f34"/>
    <circle cx="30" cy="30" r="20" fill="none" stroke="#c8e4ff" stroke-opacity=".22"/>
   </symbol>
   <symbol id="db-ic-info" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 7 L8 11.2 M8 4.8 L8 5.9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></symbol>
   <symbol id="db-ic-hook" viewBox="0 0 16 16"><path d="M8 2.6 C5 2.6 3.6 4.6 4.2 6.8 C4.7 8.6 7.2 8.9 7.7 7.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M8 2.6 L8 13.4 M6.2 13.4 L9.8 13.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></symbol>
   <symbol id="db-ic-fire" viewBox="0 0 16 16"><path d="M8 1.8 C10.4 4.6 12.6 6.4 12.6 9 A4.6 4.6 0 0 1 3.4 9 C3.4 6.9 5 5.6 5.6 3.6 C6.4 4.9 6.6 6 6 7.2 C7.4 6.4 8.2 4 8 1.8 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></symbol>
   <symbol id="db-ic-anchor" viewBox="0 0 16 16"><circle cx="8" cy="3" r="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 4.8 L8 13.6 M4.5 11.6 C3 13.6 4.6 14.4 6 13.9 C7.4 13.4 8 12.4 8 11.2 M11.5 11.6 C13 13.6 11.4 14.4 10 13.9 C8.6 13.4 8 12.4 8 11.2 M5.4 6.6 L10.6 6.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></symbol>
   <symbol id="db-ic-book" viewBox="0 0 16 16"><path d="M8 3.4 C6.6 2.2 4.4 2 2.4 2.6 L2.4 12.8 C4.4 12.2 6.6 12.4 8 13.6 C9.4 12.4 11.6 12.2 13.6 12.8 L13.6 2.6 C11.6 2 9.4 2.2 8 3.4 Z M8 3.4 L8 13.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></symbol>
   <symbol id="db-ic-replay" viewBox="0 0 16 16"><path d="M13.4 8 A5.4 5.4 0 1 1 8 2.6 C10.2 2.6 12 3.9 12.8 5.7 M12.8 2.9 L12.8 5.8 L9.9 5.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></symbol>
   <symbol id="db-ic-shield" viewBox="0 0 16 16"><path d="M8 1.8 L13.4 4 V8 C13.4 11.4 10.6 13.6 8 14.6 C5.4 13.6 2.6 11.4 2.6 8 V4 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M8 4.6 L9.4 7.2 L12 7.6 L10 9.6 L10.5 12.2 L8 11 L5.5 12.2 L6 9.6 L4 7.6 L6.6 7.2 Z" fill="currentColor" opacity=".8"/></symbol>
   <!-- 铜版画锚点（摘样稿 46 levi-art）：天平悬于利维坦之首上的金线剪影，只作徽记不动版式 -->
   <symbol id="db-crest" viewBox="0 0 64 64">
    <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
     <circle cx="32" cy="9" r="4.2"/>
     <path d="M32 13.2 V20 M12 22 Q32 16.4 52 22 M12 22 L7.6 29.6 M12 22 L16.4 29.6 M52 22 L47.6 29.6 M52 22 L56.4 29.6" stroke-width="1.1"/>
     <path d="M7.6 29.6 Q12 34 16.4 29.6 M47.6 29.6 Q52 34 56.4 29.6" stroke-width="1.1"/>
    </g>
    <path d="M32 27 C21 27 13.4 34.6 12.8 44.4 C12.4 51.6 16 57.4 21 60.8 C25.2 63.4 28.8 64 32 64 C35.2 64 38.8 63.4 43 60.8 C48 57.4 51.6 51.6 51.2 44.4 C50.6 34.6 43 27 32 27 Z" fill="none" stroke="currentColor" stroke-width="1.6"/>
    <g fill="none" stroke="currentColor" stroke-width="1.1" opacity=".9">
     <path d="M18 46 Q24.4 40.4 30.6 45.4 Q24.6 51.2 18 46 Z"/><path d="M33.4 45.4 Q39.6 40.4 46 46 Q39.4 51.2 33.4 45.4 Z"/>
    </g>
    <g fill="currentColor"><ellipse cx="24.2" cy="45.9" rx="1.5" ry="3.1"/><ellipse cx="39.8" cy="45.9" rx="1.5" ry="3.1"/></g>
   </symbol>
  </defs></svg>`;
}
/* 利维坦巨像（样稿 open-stage 矢量）：核对态压近 looming，命中瞬间 shaken + 裂纹 */
function dbKraken() {
  const d = debate;
  const cls = ['db-kraken'];
  if (d.phase === 'review') cls.push('looming');
  const lost = d.rounds.length - d.mHp;
  const gone = Math.min(4, Math.round(lost / d.rounds.length * 4));
  const arms = [1, 2, 3, 4].map(n => `db-t${n}${n > 4 - gone ? ' gone' : ''}`).join(' ');
  return `<svg class="${cls.join(' ')} ${arms}" viewBox="0 0 220 176" role="img" aria-label="利维坦从海面升起，独眼，触手环列，余 ${d.mHp} 条触手">
   <path class="db-t db-t1" d="M30 106 C10 96 8 70 26 60 C38 53 50 62 46 72 C43 80 32 78 34 70" fill="none" stroke="url(#dbLeviG)" stroke-width="11" stroke-linecap="round"/>
   <path class="db-t db-t4" d="M192 104 C212 96 214 72 198 60 C186 51 173 60 177 70 C180 78 191 77 189 69" fill="none" stroke="url(#dbLeviG)" stroke-width="11" stroke-linecap="round"/>
   <path class="db-t db-t2" d="M56 66 C44 46 52 26 72 24 C86 23 92 34 85 42 C79 49 69 44 73 36" fill="none" stroke="url(#dbLeviG)" stroke-width="9" stroke-linecap="round"/>
   <path class="db-t db-t3" d="M166 64 C178 46 172 24 152 22 C138 21 132 32 139 40 C145 47 155 43 151 35" fill="none" stroke="url(#dbLeviG)" stroke-width="9" stroke-linecap="round"/>
   <circle cx="55" cy="48" r="2" fill="#7fd3ff" opacity=".5"/><circle cx="169" cy="47" r="2.2" fill="#7fd3ff" opacity=".45"/><circle cx="92" cy="34" r="1.6" fill="#7fd3ff" opacity=".4"/><circle cx="133" cy="32" r="1.6" fill="#7fd3ff" opacity=".4"/>
   <path d="M40 176 C34 138 44 112 66 100 C60 78 74 60 96 60 C104 48 128 48 136 60 C158 60 172 78 166 100 C188 112 198 138 192 176 Z" fill="url(#dbLeviG)" stroke="#4b6a8a" stroke-width="1.4"/>
   <path d="M78 130 Q82 138 78 146 M92 150 Q96 157 92 164 M146 132 Q142 140 146 148 M132 152 Q128 158 132 166" stroke="#2a4159" stroke-width="2" fill="none" opacity=".8"/>
   <ellipse cx="116" cy="112" rx="30" ry="17" fill="#0b1728" stroke="#7fa8cf" stroke-width="1.6"/>
   <path d="M86 112 C98 99 134 99 146 112 C134 125 98 125 86 112 Z" fill="none" stroke="#c8e4ff" stroke-width="1" opacity=".35"/>
   <circle class="db-eye" cx="116" cy="112" r="10.5" fill="#c8e4ff"/>
   <circle cx="116" cy="112" r="10.5" fill="none" stroke="#5f8db3" stroke-width="1.4"/>
   <rect x="114.4" y="101" width="3.2" height="22" rx="1.6" fill="#061020"/>
   <circle cx="110.5" cy="107.5" r="2.4" fill="#eef8ff" opacity=".95"/>
   <path d="M98 86 Q116 78 134 86" fill="none" stroke="#5f7fa3" stroke-width="2" stroke-linecap="round" opacity=".7"/>
   <g class="db-cracks" aria-hidden="true">
    <path d="M96 74 L104 92 L94 108 L104 128 L98 146" fill="none" stroke="#c8e4ff" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M140 80 L132 96 L142 112 L136 128" fill="none" stroke="#c8e4ff" stroke-width="1.2" stroke-linecap="round"/>
   </g>
  </svg>`;
}
function dbBar(t) {
  const d = debate, n = d.rounds.length;
  const tents = d.rounds.map((_, k) => `<svg class="tent${k < d.mHp ? '' : ' gone'}" viewBox="0 0 16 22" aria-hidden="true"><use href="#db-tent"/></svg>`).join('');
  const shells = [0, 1, 2].map(k => `<span class="db-shellslot${k < d.pHp ? '' : ' broken'}">
    <svg class="g-ok" viewBox="0 0 24 24" aria-hidden="true"><use href="#db-shell"/></svg>
    <svg class="g-br" viewBox="0 0 24 24" aria-hidden="true"><use href="#db-shell-broken"/></svg></span>`).join('');
  return `<header class="db-bar">
   <div class="db-acc">
    <span class="db-face"><svg viewBox="0 0 56 46" role="img" aria-label="海怪检察官利维坦"><use href="#db-levi"/></svg><svg class="db-crest" viewBox="0 0 64 64" aria-hidden="true"><use href="#db-crest"/></svg></span>
    <span class="db-who"><b>利维坦</b><small>本案检察官</small></span>
    <span class="db-tents" role="img" aria-label="利维坦余血 ${d.mHp}/${n}，触手数即回合数">${tents}<span class="db-hnum">${d.mHp}/${n}</span></span>
   </div>
   <div class="db-claim">
    <small>本案主张 · 罪名</small>
    <h1 class="db-title">${h(t.claim || t.title)}</h1>
    <p class="db-cmeta"><span class="db-ammo" title="子弹来自你串进线索的碎片">弹匣 ×${d.ammo}</span><i>·</i><span class="db-caseno">${h(caseNoText(caseNo(t)))}</span><i>·</i>${h(dbCourse(t) || t.title)}<i>·</i>本地卷宗</p>
   </div>
   <div class="db-hearts" role="img" aria-label="你的心血贝 ${d.pHp}/3，卡住一题碎一枚">${shells}<span class="db-hcount">×${d.pHp}</span></div>
  </header>`;
}
// 流程条（样稿 46 .steps / design §3）：把 dbRounds 全回合渲染为程序节点，纯展示不改状态机。
// 三态：已过（盖 ✓/免/✕ + 借/缓 小标）、当前（亮）、未到（灰）。暂缓未回面的节点挂「缓」。
function dbFlow() {
  const d = debate;
  return `<div class="db-flow" role="list" aria-label="听证流程">${d.rounds.map((r, k) => {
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
    return `<span class="db-fnode ${cls}" role="listitem" aria-label="${h(r.kind)}：${cls === 'done' ? '已过' : cls === 'on' ? '进行中' : cls === 'hold' ? '待补' : '未开始'}"><i>${mark}</i>${h(r.kind)}${tags}</span>`;
  }).join('<s aria-hidden="true"></s>')}</div>`;
}
function dbAsk(defMode) {
  const d = debate, r = defMode ? dbCur() : d.rounds[d.i];
  const src = r.frag ? `出处 · ${fragmentPlace(r.frag.f)}` : '出处 · 本案主张（卷宗首页）';
  return `<section class="db-stage">
   ${defMode ? `<div class="db-defbanner"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-hook"/></svg>待补庭 · 这一问此前暂缓过——现在回到它面前。本问不再可缓，最后仍要回到这一问。</div>` : ''}
   <div class="db-say from-l"><span class="db-whorow">${defMode ? '利维坦 · 候问席重询' : '利维坦 · 质询'}</span><p>${h(DB_TAUNTS[r.kind])}</p></div>
   <div class="db-qcard">
    <div class="db-qmeta"><span class="db-qtype hot">${defMode ? '待补 · ' : ''}${h(r.kind)}题</span><span class="db-qlocal"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-anchor"/></svg>题面 · 本地模板</span></div>
    <p class="db-q">${h(r.q).replace(/「([^」]{2,60})」/g, '<span class="db-mk">「$1」</span>')}</p>
    <p class="db-qask">用自己的话复述<b>那句的意思</b>，不是背原话。<span class="db-qsrc">${h(src)}</span></p>
   </div>
   <div class="db-plead">
    <div class="db-lab"><b>用你自己的话说</b><small>两三行即可 · 说人话，不说条文</small></div>
    <textarea id="db-answer" rows="4" maxlength="600" placeholder="在此写下你的辩护……空稿不受理——这一轮必须你来说。" aria-label="你的辩护">${h(d.answer)}</textarea>
    <div class="db-hintrow">
     ${d.shownHint
       ? `<button type="button" class="db-hintbtn" data-do="db-hintclose" aria-expanded="true"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-hook"/></svg>收起提示</button>`
       : `<button type="button" class="db-hintbtn" data-do="db-hint" aria-expanded="false"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-hook"/></svg>请求提示（记入档案）</button>`}
     ${d.hints ? `<span class="db-usedtag">借助提示 ×${d.hints} · 已记档</span>` : ''}
     <span class="db-hintnote">提示词＝从你的碎片本地抽取的关键词，只给词，不给句</span>
    </div>
    ${d.shownHint ? `<div class="db-hintchips open" role="group" aria-label="关键词提示"><span class="db-clab">本地</span>${r.keywords.map(k => `<button type="button" class="db-chip" data-do="db-insert" data-k="${h(k)}">${h(k)}</button>`).join('')}${(((typeof debate !== 'undefined' && debate.roundBoost) || {})[debate.i] || {}).keywords && debate.roundBoost[debate.i].keywords.length ? `<span class="db-clab">模型</span>${debate.roundBoost[debate.i].keywords.map(k => `<button type="button" class="db-chip model" data-do="db-insert" data-k="${h(k)}">${h(k)}</button>`).join('')}` : ''}</div>` : ''}
    <div class="db-qbtns">
     <button type="button" class="db-fire" data-do="db-submit"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-fire"/></svg>提交反驳 ▸</button>
     ${defMode ? `<span class="db-defnote" title="待补庭不再提供暂缓"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-anchor"/></svg>本问不可再缓</span>`
       : `<button type="button" class="db-deferbtn" data-do="db-defer" title="不计败、不掉血——但庭末必须回到这一问"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-anchor"/></svg>暂缓，稍后答</button>`}
     <button type="button" class="db-skipbtn" data-do="db-skip">不知道，看证据</button>
     ${defMode ? '' : d.badge ? `<button type="button" class="db-badgebtn" data-do="db-badge" title="跳过当前质询，全场只有一次"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-shield"/></svg>出示律师徽章 · 跳过一次<span class="db-badge-note">仅一次</span></button>` : `<span class="db-badgebtn gone"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-shield"/></svg>徽章已动用</span>`}
     <p class="db-rulehint"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-info"/></svg>${defMode ? '待补庭中作答照既有规则计自评与血量。' : '提交后进入核对态：命中情况只作参考，最终由你自评「说清了 / 卡住了」。'}</p>
    </div>
   </div>
  </section>`;
}
function dbReview() {
  const d = debate, r = dbCur(), c = d.checked || [];
  const hitsN = c.filter(x => x.hit).length;
  const bullets = c.filter(x => x.hit).slice(0, 4).map(x => x.k);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const roleTxt = r.frag ? r.frag.role || '碎片' : '主张';
  const quoteTxt = r.frag ? r.frag.f.quote
    : `本案主张：「${dbThread().claim || dbThread().title}」——资料里若找不到反例，直说也是证词。`;
  const srcTxt = r.frag ? fragmentPlace(r.frag.f) : '本地卷宗 · 卷首';
  const flight = bullets.length ? `<div class="db-flight${reduce ? '' : ' go'}">
   <svg class="db-flight-arc" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M7 88 C26 79 40 58 52 40 C62 25 71 13 80 7" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/></svg>
   ${bullets.map(k => `<span class="db-bullet">${h(k)}</span>`).join('')}
  </div>` : '';
  return `<section class="db-stage db-vstage">
   ${dbKraken()}
   <div class="db-slab">
    <p class="db-slab-who">利维坦 · 论断（靶）</p>
    <p class="db-slab-say">${h(DB_TAUNTS[r.kind])}</p>
    <svg class="db-slabcrack" viewBox="0 0 46 34" aria-hidden="true"><path d="M23 0 L18 12 L27 18 L20 34" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
   </div>
   ${flight}
   <div class="db-vgrid">
    <div class="db-panel">
     <div class="db-pk"><b>我的回答</b><span class="db-ptag">◆ 金色＝命中的参考词 · 只作核对，不替你判断</span></div>
     <p class="db-myans">${dbMark(d.answer, c)}</p>
     <div class="db-refstrip">
      <div class="db-rk"><b>核对参考</b><small>命中 ${hitsN} · 未命中 ${c.length - hitsN} — 只作参考，不作判分</small></div>
      <div class="db-refchips">${c.map(x => `<span class="db-rf ${x.hit ? 'hit' : 'miss'}">${h(x.k)}</span>`).join('') || '<span class="dim">本题没有参考词</span>'}</div>
      <p class="db-vnote"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-info"/></svg>机器不开口判分。这一轮算不算说清，由你亲口定夺。</p>
     </div>
     <div class="db-qbtns">
      <button type="button" class="db-fire" data-do="db-ok"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-fire"/></svg>说清了 — 折它一触</button>
      <button type="button" class="db-bad" data-do="db-stuck"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-hook"/></svg>卡住了 · 碎我一贝</button>
     </div>
    </div>
    <div class="db-quotes">
     <div class="db-qquote">
      <div class="db-qtop"><span class="db-role ccl">${h(roleTxt)}</span><span class="db-qsrc2">${h(srcTxt)}</span></div>
      <p>「${dbEmph(quoteTxt, c)}」</p>
     </div>
     ${r.frag ? `<div class="db-qquote">
      <div class="db-qtop"><span class="db-role">主张</span><span class="db-qsrc2">本地卷宗 · 卷首</span></div>
      <p>「${h(dbThread().claim || dbThread().title)}」——你说你懂。</p>
     </div>` : ''}
    </div>
   </div>
  </section>`;
}
/* ---- 胜诉余晖（样稿 46 屏 C / design §5）：首次 vs 本次，只引你说过的话 ----
   判词表只允许事实措辞，禁一切评价形容词与数字评级：
   首次缺该 kind 本次立住 → 新立一环；首次没立本次立了 → 说清了；两边都立 → 两度说清；其余 → 仍在拉锯。 */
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
function dbVerdict() {
  const d = debate, t = dbThread();
  const finals = dbFinals();
  const ok = finals.filter(x => x.ok).length;
  const outcome = d.mHp === 0 && d.pHp === 3 ? '胜' : d.mHp === 0 ? '险胜' : '休庭待考';
  const rows = finals.map((x, i) => `<div class="db-lrow"><span class="db-lno">${String(i + 1).padStart(2, '0')}</span>
    <span class="db-lkind">${h(x.kind)}</span>${x.wasDeferred ? '<span class="db-ldef" title="暂缓，稍后答">缓</span>' : ''}<span class="db-lres ${x.ok ? 'w' : x.skipped ? 'b' : 'l'}">${x.ok ? '说清了' : x.skipped ? '徽章豁免' : '卡住了'}</span>${x.hint ? '<span class="db-hstamp" role="img" aria-label="本问借助过提示">借</span>' : ''}
    <span class="dim">命中 ${x.hits}/${x.total || 0}</span></div>`).join('');
  const pend = finals.filter(x => x.wasDeferred && !x.ok);
  return `<section class="db-stage db-deedstage">
   <article class="db-deed${outcome === '休庭待考' ? ' bruise' : ''}">
    <span class="db-dedge" aria-hidden="true"></span>
    <div class="db-dhead">
     <span class="db-dcrest" aria-hidden="true"><svg viewBox="0 0 64 64"><use href="#db-crest"/></svg></span>
     <h3>判 决 书</h3>
     <span class="db-dno">卷号 ${h(caseNoText(caseNo(t)))} · 答辩记录 · ${dbElapsed()}</span>
    </div>
    <p class="db-dclaim">${h((t.claim || t.title).replace(/[。．.]+$/, ''))}。</p>
    <div class="db-dstats">
     <div><b>${finals.length}</b><span>回合数</span></div>
     <div><b>${ok}<small> / ${finals.length - ok}</small></b><span>说清 / 卡住</span></div>
     <div><b>${d.mHp}</b><span>怪物余血</span></div>
     <div><b>${d.pHp}</b><span>余心血贝</span></div>
     <div><b>${d.hints}</b><span>借助提示</span></div>
     <div><b>${d.boosts || 0}</b><span>借模型</span></div>
     <div><b class="${d.badge ? '' : 'used'}">${d.badge ? '未用' : '×1'}</b><span>律师徽章</span></div>
    </div>
    ${dbAfterglow(t, finals)}
    <p class="db-dline"><span class="db-dwho">利维坦 · 退庭词</span>${outcome === '休庭待考' ? '<b class="outc l">' + outcome + '</b>' : '<b class="outc w">' + outcome + '</b>'} ${DB_OUTLINE[outcome]}</p>
    ${outcome === '休庭待考' ? '<p class="db-mercy">没说服它，不丢人——庭记录下了你说的每一句。回去把缺口带里的"缺反例"补上，再开庭。</p>' : ''}
    <div class="db-drows">${rows}</div>
    ${pend.length ? `<div class="db-pends"><span class="db-dwho">待 补</span>${pend.map(x => `<div class="db-pendrow"><b>${h(x.kind)}</b><span>庭末仍未说清——下次开庭先回到它。</span></div>`).join('')}</div>` : ''}
    <p class="db-dtrue"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-info"/></svg>本案没有机器判分：每一轮的「说清了 / 卡住了」都出自你口；关键词命中仅作核对参考。</p>
    ${finals.some(x => x.kind === '反例' && !x.ok) ? `<div class="db-acts"><button type="button" class="db-openq" data-do="db-openq"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-hook"/></svg>把这条记进"还没想明白的"</button></div>` : ''}
    <div class="db-acts db-final">
     <button type="button" class="db-fire" data-do="db-save"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-book"/></svg>把判决书存进线索 · 留档</button>
     <button type="button" class="db-dbtn" data-do="db-again"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-anchor"/></svg>再辩一场</button>
     <button type="button" class="db-dbtn" data-do="db-quit"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-anchor"/></svg>回线索</button>
    </div>
   </article>
  </section>`;
}
function debateView() {
  const t = dbThread();
  if (!t) return empty('flag', '线索不存在', '它可能已被删除。');
  const d = debate;
  const i = Math.min(d.i, d.rounds.length - 1);
  const rnd = `ROUND ${String(Math.min(d.i + 1, d.rounds.length)).padStart(2, '0')} / ${String(d.rounds.length).padStart(2, '0')}`;
  const label = d.phase === 'verdict' ? `${rnd} · 审结 · 判决书已出`
    : d.phase === 'defer' ? `${rnd} · 待补庭 ${Math.min(d.di + 1, d.deferred.length)}/${d.deferred.length} · ${h(dbCur().kind)}题`
    : d.phase === 'review' ? `${rnd} · ${h(dbCur().kind)}题 · 核对中${(d.checked || []).filter(x => x.hit).length ? ` · 证据弹 ×${Math.min(4, d.checked.filter(x => x.hit).length)}` : ''}`
    : `${rnd} · ${h(d.rounds[i].kind)}题`;
  // 样稿 s6：判决态海面回到深蓝（败诉的瘀红由判决书 .bruise 承担），瘀红只留在对局中。
  const bruised = d.pHp < 3 && d.phase !== 'verdict';
  return `<div class="db-court${bruised ? ' dmg' : ''}" id="kraken">
   ${dbDefs()}
   <div class="db-dust" aria-hidden="true"><i></i><i></i><i></i></div>
   ${dbGuide && dbGuide.show() ? dbGuideLegend() : ''}
   ${dbBar(t)}
   ${dbFlow()}
   <div class="db-roundline">
    <span class="db-rl-l"><span class="db-round">${label}</span><span class="db-sep">·</span><small>题面与判定全在本地，未联网</small></span>
    <span class="db-rl-r">
     ${d.phase === 'review' ? `<button type="button" class="db-quietbtn" data-do="db-replay"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#db-ic-replay"/></svg>重播证据弹</button>` : ''}
     <span class="db-clock" id="db-clock">${dbElapsed()}</span>
     <span class="db-filetag">本地卷宗</span>
     <button type="button" class="db-quit" data-do="db-quit">◀ 退出挑战</button>
    </span>
   </div>
   <div class="db-sea" aria-hidden="true"></div>
   <svg class="db-boat" viewBox="0 0 90 82" aria-hidden="true"><use href="#db-boat"/></svg>
   <svg class="db-moon" viewBox="0 0 60 60" aria-hidden="true"><use href="#db-moon"/></svg>
   <main class="db-main">
    ${d.phase === 'verdict' ? dbVerdict() : d.phase === 'review' ? dbReview() : d.phase === 'defer' ? dbAsk(true) : dbAsk()}
   </main>
  </div>`;
}
function renderDebate() {
  main.innerHTML = debateView();
  const clock = $('#db-clock');
  clearInterval(debateTimer);
  if (clock && debate && debate.phase !== 'verdict') {
    debateTimer = setInterval(() => {
      const el = $('#db-clock');
      if (!el || !debate) return clearInterval(debateTimer);
      el.textContent = dbElapsed();
    }, 1000);
  }
  const box = $('#db-answer');
  if (box) box.focus({ preventScroll: true });
}
function dbAction(a, el) {
  const d = debate;
  if (!d || dbAnimT) return;
  if (a === 'db-guide-close') { if (dbGuide) dbGuide.dismiss(); renderDebate(); return; }
  const r = dbCur();
  if (a === 'db-quit') { clearInterval(debateTimer); debate = null; navigate('threads'); return; }
  if (a === 'db-hint') { d.shownHint = true; d.hints += 1; renderDebate(); return; }
  if (a === 'db-hintclose') { d.shownHint = false; renderDebate(); return; }
  // 暂缓（design §4）：不扣任何 HP、不进 review；记 {kind, ok:null, deferred:1} 入 log，庭末待补庭回面。
  if (a === 'db-defer') {
    if (d.phase !== 'ask') return;
    d.log.push({ kind: r.kind, ok: null, deferred: 1, text: '', hits: 0, total: r.keywords.length, hint: !!d.shownHint, idx: d.i });
    d.deferred.push(d.i);
    d.shownHint = false; d.answer = ''; d.checked = null;
    if (d.i + 1 >= d.rounds.length) { d.i = d.rounds.length; d.di = 0; d.phase = 'defer'; renderDebate(); return; }
    d.i += 1; d.phase = 'ask';
    renderDebate();
    notify('已记「本问暂缓」——不计败，庭末仍要回到这一问。');
    return;
  }
  if (a === 'db-insert') {
    const box = $('#db-answer');
    d.answer = (box.value ? box.value + ' ' : '') + `【${el.dataset.k}】`;
    box.value = d.answer; box.focus(); return;
  }
  if (a === 'db-submit' || a === 'db-skip') {
    const box = $('#db-answer');
    const text = (box ? box.value : '').trim();
    if (a === 'db-submit' && !text) {
      box.classList.remove('refused');
      void box.offsetWidth;
      box.classList.add('refused');
      box.focus();
      if (typeof setTimeout === 'function') setTimeout(() => box.classList.remove('refused'), 1200);
      notify('空稿不受理：这一轮要由你自己说出来。');
      return;
    }
    d.answer = a === 'db-skip' ? (text || '（未辩，选择看证据）') : text;
    d.checked = dbHits(r, d.answer);
    d.reviewDefer = d.phase === 'defer';
    d.phase = 'review';
    renderDebate();
    return;
  }
  if (a === 'db-ok' || a === 'db-stuck') {
    const ok = a === 'db-ok';
    const idx = dbCurIdx();
    const entry = { kind: r.kind, ok, hits: d.checked.filter(x => x.hit).length, total: d.checked.length, hint: d.shownHint,
      text: String(d.answer || '').slice(0, 180), idx };
    if (d.reviewDefer) entry.deferDone = 1;
    d.log.push(entry);
    if (ok) d.mHp -= 1; else d.pHp -= 1;
    const krakenEl = document.querySelector('.db-kraken');
    const courtEl = document.querySelector('.db-court');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (krakenEl && !reduce) {
      krakenEl.classList.add(ok ? 'shaken' : 'gloat');
      if (courtEl && !ok) courtEl.classList.add('dmg');
    }
    const finish = () => {
      dbAnimT = null;
      const wasDefer = d.reviewDefer;
      d.shownHint = false; d.answer = ''; d.checked = null; d.reviewDefer = false;
      if (wasDefer) {
        d.di += 1;
        d.phase = (d.di >= d.deferred.length || d.pHp <= 0 || d.mHp <= 0) ? 'verdict' : 'defer';
        renderDebate(); return;
      }
      const bled = d.mHp <= 0 || d.pHp <= 0;
      if (!bled) d.i += 1;
      if (!bled && d.i >= d.rounds.length && d.deferred.length) { d.di = 0; d.phase = 'defer'; renderDebate(); return; }
      if (bled || d.i >= d.rounds.length) { d.phase = 'verdict'; renderDebate(); return; }
      d.phase = 'ask';
      renderDebate();
    };
    if (krakenEl && !reduce && typeof setTimeout === 'function') {
      dbAnimT = setTimeout(finish, 480);
    } else finish();
    return;
  }
  if (a === 'db-badge') {
    if (!d.badge) return;
    d.badge = false;
    d.log.push({ kind: r.kind, ok: false, skipped: true, hits: 0, total: r.keywords.length, hint: false, text: '', idx: d.i });
    notify('律师徽章生效——这一回合免答，双方都不掉血。徽章只有一枚。');
    if (d.i + 1 >= d.rounds.length) {
      d.i = d.rounds.length;
      if (d.deferred.length) { d.di = 0; d.phase = 'defer'; } else d.phase = 'verdict';
      renderDebate(); return;
    }
    d.i += 1; d.phase = 'ask'; d.shownHint = false; d.answer = ''; d.checked = null;
    renderDebate();
    return;
  }
  if (a === 'db-replay') {
    const f = document.querySelector('.db-flight');
    if (f) { f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
    return;
  }
  if (a === 'db-again') { debate = dbInit(dbThread()); renderDebate(); return; }
  if (a === 'db-openq') {
    const t = dbThread();
    const open = [...(t.open || []), '利维坦的质询我还没答上：' + r.q];
    // 离线走队列（D4 threads PATCH）：带 base 护栏，409 交"待处理"清单裁决。
    return apiWrite('PATCH', '/api/threads/' + t.id, offlineSnapshot && t.updated != null ? { open, base: { updated: t.updated } } : { open }, () => ({ ...t, open, updated: Date.now() }))
      .then(saved => {
        state.threads = (state.threads || []).map(x => x.id === saved.id ? saved : x);
        el.disabled = true; el.textContent = '已记入 ✓';
      }).catch(e => notify(e.message || '记录失败。', 5000));
  }
  if (a === 'db-save') {
    if (el && el.disabled) return; // 对抗评审 FE-1：在途即拒——入口同步 disable 之后的二次点击不再发 POST
    const t = dbThread();
    const finals = dbFinals();
    const ok = finals.filter(x => x.ok).length;
    const outcome = d.mHp === 0 && d.pHp === 3 ? '胜' : d.mHp === 0 ? '险胜' : '休庭待考';
    // 本次作答原话随 rounds 上行（text ≤180 本地截断；后端组随后补服务端截断，双保险）。
    const rounds = finals.map(x => ({ kind: x.kind, ok: !!x.ok, hits: x.hits, total: x.total, hint: !!x.hint, text: String(x.text || '').slice(0, 180) }));
    // 判决前快照：胜诉/闭环两个键若已在服务端投影里（含老账户静默回填的历史第一次），
    // 本次留档就不算"新出现"，绝不再加里程碑句（回填不当 toast 插播，design D7 红线）。
    const hadWin = !!(state.milestones && state.milestones['first-court-win']);
    const hadClose = !!(state.milestones && state.milestones['first-thread-close']);
    // 对抗评审 FE-1：按钮在整个 async 链（POST + 回取 GET）完成前同步锁死并改文案——
    // 此前留档中仍可点，双击会并发两次 POST，第二条裸判决句还会覆盖第一条合并里程碑句
    // （notify 单 toast 替换语义、抑制键已消费=本机永远见不到那次加冕）。失败路径恢复按钮。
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
      if (el) { el.textContent = '已留档 ✓'; el.disabled = true; }
    }).catch(e => {
      if (el) { el.disabled = false; el.textContent = label0; } // 留档失败把按钮还给用户
      notify(e.message || '留档失败。', 5000);
    });
  }
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-do]');
    if (!el || !el.closest('#kraken') || !debate) return;
    e.preventDefault();
    dbAction(el.dataset.do, el);
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'db-answer') {
      debate.answer = e.target.value;
      e.target.classList.remove('refused');
    }
  });
}
/* 海难法庭 · 入口页：满幅夜海 + 浮出的利维坦 + 卷宗牌，对齐样稿 35 的场面。 */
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
      <p class="lb-claim">${h(t.claim || '还没写下主张——先回线索页补一句，子弹才有针对性。')}</p>
      <div class="lb-gauge" aria-label="弹匣 ${ammo} 发">${Array.from({ length: Math.min(ammo, 8) }, () => '<i></i>').join('') || '<i class="empty"></i>'}<span>弹匣 ×${ammo}</span></div>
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
   <main class="lb-main-wrap">
    <div class="lb-hero">
     <h2>沉船之上，<em>只剩你的嘴替你辩护。</em></h2>
     <p>你的每一次「串成线索」，都是装进弹匣的一颗子弹。<b>线索越厚，利维坦越难把你问倒。</b></p>
     <span class="lb-count">在册战线 ${ts.length} 条 · 有弹药 ${armed} 条</span>
    </div>
    ${cards || `<div class="lb-none"><p>${(typeof guestLocked==='function'&&guestLocked())?'登录后，港口才会为你亮起。':'港口空着——还没有线索。'}</p><p class="dim">${(typeof guestLocked==='function'&&guestLocked())?'拾取碎片、串成线索、登堂辩护都要先有自己的空间。注册后即可开庭。':'先去资料里拾取碎片，把它们串成一条线，法庭随时为你亮灯。'}</p>${(typeof guestLocked==='function'&&guestLocked())?'<button type="button" class="lb-open" data-do="guest-login">登录 / 注册 ▸</button>':'<a class="lb-open" href="#threads">去串线索 ▸</a>'}</div>`}
    ${ts.length && !armed ? '<p class="lb-hint">所有弹匣都是空的——点开任意一条卷宗，把碎片串进来才能开庭。</p>' : ''}
   </main>
  </div>`;
}
