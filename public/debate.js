'use strict';
/* 法庭论辩（样稿 35）：以资料之名质疑你的主张。
   规则：作答必须自己说（空稿不受理）；提示本地抽取、用过记档；
   命中只作核对参考，"说清了/卡住了"由人自评；怪 HP=回合数，玩家 3 枚心血贝。 */
let debate = null, debateTimer;
const DB_STOP = '的是了在有和与对为只具有等其这那于以及并且但则都就很更最之也叫被将';
const DB_TAUNTS = {
  找证据: '你只是背下来了，没说清为什么。',
  条件: '别把话说死——它就没有例外？',
  串讲: '讲不明白，就是还没想明白。',
  反例: '你的主张，我一句话就能推翻。',
};
function dbKeywords(text) {
  const counts = new Map();
  for (let i = 0; i < text.length - 1; i++) {
    const g = text.slice(i, i + 2);
    if (!/^[\u4e00-\u9fa5]{2}$/.test(g)) continue;
    if (DB_STOP.includes(g[0]) && DB_STOP.includes(g[1])) continue;
    counts.set(g, (counts.get(g) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);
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
  return { tid: t.id, rounds, i: 0, pHp: 3, mHp: rounds.length, hints: 0, log: [],
    ammo: threadMembers(t).length, badge: true,
    start: Date.now(), phase: 'ask', shownHint: false, answer: '', checked: null };
}
// 子弹 = 线索里的碎片。空线索不开庭。
function dbCanFight(t) { return t && threadMembers(t).length > 0; }
function dbThread() { return threadById(debate ? debate.tid : ''); }
function dbElapsed() {
  const s = Math.floor((Date.now() - debate.start) / 1000);
  return [Math.floor(s / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');
}
function dbHits(round, answer) {
  return round.keywords.map(k => ({ k, hit: answer.includes(k) }));
}
function dbMark(text, kws) {
  let out = h(text);
  kws.filter(x => x.hit).forEach(({ k }) => {
    out = out.replace(h(k), `<mark class="db-hit">${h(k)}</mark>`);
  });
  return out;
}
function dbKraken() {
  return `<svg class="db-kraken${debate.phase === 'review' ? ' looming' : ''}" viewBox="0 0 120 96" aria-hidden="true">
   <path d="M18 88q-10-18 4-30t2-30" fill="none" stroke="#27405f" stroke-width="7" stroke-linecap="round"/>
   <path d="M102 88q10-18-4-30t-2-30" fill="none" stroke="#27405f" stroke-width="7" stroke-linecap="round"/>
   <path d="M36 88q-4-26 24-26t24 26" fill="none" stroke="#31507a" stroke-width="8" stroke-linecap="round"/>
   <ellipse cx="60" cy="52" rx="26" ry="22" fill="#31507a"/>
   <circle cx="60" cy="48" r="7" fill="#0c1625"/><circle cx="60" cy="48" r="3" fill="#e7c991"/>
   <path d="M40 66q20 10 40 0" fill="none" stroke="#0c1625" stroke-width="2.4"/>
  </svg>`;
}
function dbBar(t) {
  const d = debate;
  return `<header class="db-bar">
   <button type="button" class="db-quit" data-do="db-quit">◀ 退出挑战</button>
   <span class="db-rt">第 ${Math.min(d.i + 1, d.rounds.length)} 题 · ${d.rounds.length}</span>
   <h1 class="db-title">${h(t.title)}<span class="db-badge">本案主张</span></h1>
   <span class="db-ammo" title="子弹来自你串进线索的碎片">弹匣 ×${d.ammo}</span>
   <div class="db-hp" aria-label="利维坦剩余 ${d.mHp} 血，你剩余 ${d.pHp} 心血">
    <span class="db-mon">${d.rounds.map((_, k) => `<i class="tent${k < d.mHp ? '' : ' gone'}"></i>`).join('')}</span>
    <span class="db-you">${[0, 1, 2].map(k => `<i class="shell${k < d.pHp ? '' : ' broken'}">${k < d.pHp ? '◉' : '◌'}</i>`).join('')}</span>
   </div>
   <span class="db-clock" id="db-clock">${dbElapsed()}</span>
  </header>`;
}
function dbAsk() {
  const r = debate.rounds[debate.i];
  return `<section class="db-slab">
   ${dbKraken()}
   <div class="db-slabtext">
    <p class="db-taunt">利维坦 · ${DB_TAUNTS[r.kind]}</p>
    <h2 class="db-q">${h(r.q)}</h2>
    <textarea id="db-answer" rows="4" maxlength="600" placeholder="用你自己的话说，两三行就够。空稿不受理——这一轮必须你来说。" aria-label="你的辩护">${h(debate.answer)}</textarea>
    <div class="db-acts">
     ${debate.shownHint ? `<div class="db-hintchips" role="group" aria-label="关键词提示">${r.keywords.map(k => `<button type="button" class="db-chip" data-do="db-insert" data-k="${h(k)}">【${h(k)}】</button>`).join('')}<span class="dim">点一下插入作答（已记入档案）</span></div>`
      : r.keywords.length ? `<button type="button" class="db-hintbtn" data-do="db-hint">✦ 请求提示（记入档案）</button>` : ''}
     <span class="db-skip"><button type="button" data-do="db-skip">不知道，看证据</button></span>
     ${debate.badge ? `<button type="button" class="db-badge" data-do="db-badge" title="跳过当前质询，全场只有一次">🛡 出示律师徽章 · 跳过一次<span class="db-badge-note">仅一次</span></button>` : `<span class="db-badge gone">🛡 徽章已动用</span>`}
     <button type="button" class="db-fire" data-do="db-submit">提交反驳 ▸</button>
    </div>
   </div>
  </section>`;
}
function dbReview() {
  const r = debate.rounds[debate.i], c = debate.checked;
  const src = r.frag ? `${fragmentPlace(r.frag.f)} —— 「${r.frag.f.quote.length > 60 ? r.frag.f.quote.slice(0, 59) + '…' : r.frag.f.quote}」`
    : `本案主张：「${dbThread().claim || dbThread().title}」——资料里若找不到反例，直说也是证词。`;
  return `<section class="db-slab">
   ${dbKraken()}
   <div class="db-slabtext">
    <p class="db-taunt">利维坦 · ${DB_TAUNTS[r.kind]}</p>
    <div class="db-my"><h3>我的辩护 <span class="dim">金色为命中的参考词，只作核对，不替你判断</span></h3>
     <p class="db-mytext">${dbMark(debate.answer, c.map(x => x))}</p></div>
    <div class="db-chips">${c.map(x => `<span class="db-chip ${x.hit ? 'hit' : 'miss'}">${x.hit ? '✓' : '·'} ${h(x.k)}</span>`).join('') || '<span class="dim">本题没有参考词</span>'}</div>
    <div class="db-quote">${ico('file', 14)}<span>${h(src)}</span></div>
    <div class="db-acts db-judge">
     <span class="dim">胜负由你定：</span>
     <button type="button" class="db-good" data-do="db-ok">说清了 ▸ 刺它一滴</button>
     <button type="button" class="db-bad" data-do="db-stuck">卡住了 · 记入档案</button>
    </div>
   </div>
  </section>`;
}
function dbVerdict() {
  const d = debate, t = dbThread();
  const ok = d.log.filter(x => x.ok).length;
  const outcome = d.mHp === 0 && d.pHp === 3 ? '胜' : d.mHp === 0 ? '险胜' : '休庭待考';
  const rows = d.log.map((x, i) => `<div class="db-lrow"><span class="db-lno">${String(i + 1).padStart(2, '0')}</span>
    <span class="db-lkind">${h(x.kind)}</span><span class="db-lres ${x.ok ? 'w' : x.skipped ? 'b' : 'l'}">${x.ok ? '说清了' : x.skipped ? '徽章豁免' : '卡住了'}</span>
    <span class="dim">命中 ${x.hits}/${x.total || 0}${x.hint ? ' · 借提示' : ''}</span></div>`).join('');
  return `<section class="db-deed">
   <div class="db-deedhead"><span>判决书</span><em>本地卷宗 · 只根据你的资料 · ${dbElapsed()}</em></div>
   <h2>${h(t.claim || t.title)}</h2>
   <div class="db-tally">
    <b class="${outcome === '休庭待考' ? 'lose' : 'win'}">${outcome}</b>
    <span>说清 ${ok} / ${d.log.length} 回合 · 利维坦余 ${d.mHp} 滴 · 你余 ${d.pHp} 枚心血 · 借提示 ${d.hints} 次 · ${d.badge ? '律师徽章未用' : '律师徽章已豁免 1 次'}</span>
   </div>
   ${outcome === '休庭待考' ? '<p class="db-mercy">没说服它，不丢人——庭记录下了你说的每一句。回去把缺口带里的"缺反例"补上，再开庭。</p>' : ''}
   ${rows}
   ${d.log.some(x => x.kind === '反例' && !x.ok) ? `<div class="db-acts"><button type="button" class="db-openq" data-do="db-openq">把这条记进"还没想明白的"</button></div>` : ''}
   <div class="db-acts db-final">
    <button type="button" class="db-fire" data-do="db-save">存进线索 · 留档</button>
    <button type="button" data-do="db-again">再辩一场</button>
    <button type="button" data-do="db-quit">回线索</button>
   </div>
  </section>`;
}
function debateView() {
  const t = dbThread();
  if (!t) return empty('flag', '线索不存在', '它可能已被删除。');
  return `<div class="db-court" id="kraken">
   ${dbBar(t)}
   <main class="db-main">
    <p class="db-round">ROUND ${String(Math.min(debate.i + 1, debate.rounds.length)).padStart(2, '0')} / ${String(debate.rounds.length).padStart(2, '0')} · ${h(debate.rounds[Math.min(debate.i, debate.rounds.length - 1)].kind)}</p>
    ${debate.phase === 'verdict' ? dbVerdict() : debate.phase === 'review' ? dbReview() : dbAsk()}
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
  if (!d) return;
  const r = d.rounds[Math.min(d.i, d.rounds.length - 1)];
  if (a === 'db-quit') { clearInterval(debateTimer); debate = null; navigate('threads'); return; }
  if (a === 'db-hint') { d.shownHint = true; d.hints += 1; renderDebate(); return; }
  if (a === 'db-insert') {
    const box = $('#db-answer');
    d.answer = (box.value ? box.value + ' ' : '') + `【${el.dataset.k}】`;
    box.value = d.answer; box.focus(); return;
  }
  if (a === 'db-submit' || a === 'db-skip') {
    const box = $('#db-answer');
    const text = (box ? box.value : '').trim();
    if (a === 'db-submit' && !text) {
      box.classList.add('refused');
      box.focus();
      notify('空稿不受理：这一轮要由你自己说出来。');
      return;
    }
    d.answer = a === 'db-skip' ? (text || '（未辩，选择看证据）') : text;
    d.checked = dbHits(r, d.answer);
    d.phase = 'review';
    renderDebate();
    return;
  }
  if (a === 'db-ok' || a === 'db-stuck') {
    const ok = a === 'db-ok';
    d.log.push({ kind: r.kind, ok, hits: d.checked.filter(x => x.hit).length, total: d.checked.length, hint: d.shownHint });
    if (ok) d.mHp -= 1; else d.pHp -= 1;
    const krakenEl = document.querySelector('.db-kraken');
    if (krakenEl && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      krakenEl.classList.add(ok ? 'shaken' : 'gloat');
    }
    d.shownHint = false; d.answer = ''; d.checked = null;
    if (d.mHp <= 0 || d.pHp <= 0 || ++d.i >= d.rounds.length) { d.phase = 'verdict'; renderDebate(); return; }
    d.phase = 'ask';
    renderDebate();
    return;
  }
  if (a === 'db-badge') {
    if (!d.badge) return;
    d.badge = false;
    d.log.push({ kind: r.kind, ok: false, skipped: true, hits: 0, total: r.keywords.length, hint: false });
    notify('律师徽章生效——这一回合免答，双方都不掉血。徽章只有一枚。');
    if (d.i + 1 >= d.rounds.length) { d.i = d.rounds.length; d.phase = 'verdict'; renderDebate(); return; }
    d.i += 1; d.phase = 'ask'; d.shownHint = false; d.answer = ''; d.checked = null;
    renderDebate();
    return;
  }
  if (a === 'db-again') { debate = dbInit(dbThread()); renderDebate(); return; }
  if (a === 'db-openq') {
    const t = dbThread();
    return apiSend('PATCH', '/api/threads/' + t.id, { open: [...(t.open || []), '利维坦的质询我还没答上：' + r.q] })
      .then(saved => {
        state.threads = (state.threads || []).map(x => x.id === saved.id ? saved : x);
        el.disabled = true; el.textContent = '已记入 ✓';
      }).catch(e => notify(e.message || '记录失败。', 5000));
  }
  if (a === 'db-save') {
    const t = dbThread();
    const ok = d.log.filter(x => x.ok).length;
    const outcome = d.mHp === 0 && d.pHp === 3 ? '胜' : d.mHp === 0 ? '险胜' : '休庭待考';
    return api('/api/threads/' + t.id + '/debates', {
      rounds: d.log.map(x => ({ kind: x.kind, ok: x.ok, hits: x.hits, total: x.total, hint: !!x.hint })),
      outcome,
    }).then(saved => {
      state.threads = (state.threads || []).map(x => x.id === saved.id ? saved : x);
      notify(`判决书已存进「${t.title}」· ${outcome} · 说清 ${ok}/${d.log.length}`);
      el.textContent = '已留档 ✓'; el.disabled = true;
    }).catch(e => notify(e.message || '留档失败。', 5000));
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
  const cards = ts.map((t, i) => {
    const ammo = threadMembers(t).length;
    const last = (t.debates || [])[0];
    return `<div class="lb-file${ammo ? '' : ' dry'}">
     <span class="lb-no">卷宗 ${String(i + 1).padStart(2, '0')}</span>
     <div class="lb-body">
      <h3>${h(t.title)}</h3>
      <p class="lb-claim">${h(t.claim || '还没写下主张——先回线索页补一句，子弹才有针对性。')}</p>
      <div class="lb-gauge" aria-label="弹匣 ${ammo} 发">${Array.from({ length: Math.min(ammo, 8) }, () => '<i></i>').join('') || '<i class="empty"></i>'}<span>弹匣 ×${ammo}</span></div>
     </div>
     <div class="lb-side">
      ${last ? `<span class="lb-stamp ${last.outcome === '休庭待考' ? 'lose' : ''}">${h(last.outcome)}</span>` : '<span class="lb-untried">从未开庭</span>'}
      ${ammo ? `<button type="button" class="lb-open" data-do="open-debate" data-t="${h(t.id)}">开庭 ▸</button>` : '<span class="lb-dry">无弹药</span>'}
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
    ${cards || `<div class="lb-none"><p>港口空着——还没有线索。</p><p class="dim">先去资料里拾取碎片，把它们串成一条线，法庭随时为你亮灯。</p><a class="lb-open" href="#threads">去串线索 ▸</a></div>`}
    ${ts.length && !armed ? '<p class="lb-hint">所有弹匣都是空的——点开任意一条卷宗，把碎片串进来才能开庭。</p>' : ''}
   </main>
  </div>`;
}
