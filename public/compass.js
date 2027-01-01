'use strict';
/* 罗盘刻度 · 串联练习页（提案 23）。
   刻度环即进度：一颗题星代表一道题；答对亮绿光，答错标红，当前题是金色信标。
   与 quizAction 同一套状态机：答题、提交、偏航记录、盖章、结算都走原流程。 */
let compassTimer;
const CD_NUM = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const CD_CX = 450, CD_CY = 400, CD_R = 312;
const cdLabel = raw => {
  const s = String(raw || t('考点')).replace(/\s+/g, ' ').trim();
  return s.length > 10 ? s.slice(0, 9) + '…' : s;
};
// cdEnd runs inside a bare vm sandbox in tests (no core.js): go through t() only when it exists.
const cdT = (s, v) => typeof t === 'function' ? t(s, v) : s;
function cdPoint(k, n, r = CD_R) {
  const a = (k * 360 / n) * Math.PI / 180;
  return [CD_CX + Math.sin(a) * r, CD_CY - Math.cos(a) * r];
}
function cdTicks() {
  let out = '';
  for (let i = 0; i < 360; i++) {
    const m30 = i % 30 === 0, m10 = i % 10 === 0, a = i * Math.PI / 180;
    const s = Math.sin(a), c = Math.cos(a), r2 = m30 ? 343 : m10 ? 338 : 334;
    out += `<line class="${m30 ? 'cd-tm' : m10 ? 'cd-td' : 'cd-tl'}" x1="${(CD_CX + s * 330).toFixed(1)}" y1="${(CD_CY - c * 330).toFixed(1)}" x2="${(CD_CX + s * r2).toFixed(1)}" y2="${(CD_CY - c * r2).toFixed(1)}"/>`;
    if (m30) out += `<line class="cd-sp" x1="${(CD_CX + s * 268).toFixed(1)}" y1="${(CD_CY - c * 268).toFixed(1)}" x2="${(CD_CX + s * 326).toFixed(1)}" y2="${(CD_CY - c * 326).toFixed(1)}"/>`;
  }
  return out;
}
function cdBeacon(x, y) {
  return `<svg class="cd-beacon" x="${(x - 42).toFixed(1)}" y="${(y - 42).toFixed(1)}" width="84" height="84" viewBox="0 0 90 90" aria-hidden="true">
   <path d="M45 7v10m0 56v10M7 45h10m56 0h10" stroke="currentColor" stroke-width="1.4" opacity=".9"/>
   <path d="M30 30l15 10 15-10-10 15 10 15-15-10-15 10 10-15z" fill="#ffe1a8" opacity=".55"/>
   <path d="M45 17Q46 44 73 45 46 46 45 73 44 46 17 45 44 44 45 17Z" fill="currentColor"/></svg>`;
}
function cdDial(items, results, i, end) {
  const n = items.length, C = 2 * Math.PI * CD_R, done = Math.min(results.length, n);
  const P = items.map((_, k) => cdPoint(k, n));
  let chords = '', nodes = '', labels = '';
  for (let k = 0; k < n - (n > 2 ? 0 : 1); k++) {
    if (n === 2 && k > 0) break;
    const a = P[k], b = P[(k + 1) % n];
    const cls = end || k < done ? 'cd-ch' : k === done ? 'cd-chd' : 'cd-chf';
    chords += `<line class="${cls}" x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}"/>`;
  }
  items.forEach((s, k) => {
    const [x, y] = P[k], r = s.p ? s.p.title : '';
    if (k < results.length) {
      const ok = results[k].ok;
      nodes += `<g class="cd-node"><title>${h(`${CD_NUM[k] || k + 1} ${r} · ${ok ? t('已答对') : t('答错，见偏航记录')}`)}</title>
       <circle class="${ok ? 'cd-halo-g' : 'cd-halo-r'}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14"/>
       <circle class="${ok ? 'cd-good' : 'cd-bad'}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8"/></g>`;
    } else if (!end && k === i) {
      nodes += `<g class="cd-node"><title>${h(`${CD_NUM[k] || k + 1} ${r}` + t(' · 当前题'))}</title>${cdBeacon(x, y)}</g>`;
    } else {
      nodes += `<g class="cd-node"><title>${h(`${CD_NUM[k] || k + 1} ${r}` + t(' · 未答'))}</title>
       <circle class="cd-todo" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/></g>`;
    }
    const [lx, ly] = cdPoint(k, n, CD_R + 48);
    // 标签沿半径向外伸：左半环右对齐（文字向左延伸），右半环左对齐（向右），避免压星
    const anchor = lx < CD_CX - 150 ? 'end' : lx > CD_CX + 150 ? 'start' : 'middle';
    labels += `<text class="cd-label${!end && k === i ? ' cur' : ''}" x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}">${h(`${CD_NUM[k] || k + 1} ${cdLabel(r)}`)}</text>`;
  });
  const band = done > 0
    ? `<circle class="cd-band" cx="${CD_CX}" cy="${CD_CY}" r="${CD_R}" transform="rotate(-90 ${CD_CX} ${CD_CY})" stroke-dasharray="${(done / n * C).toFixed(1)} ${(C - done / n * C).toFixed(1)}"/>` : '';
  return `<svg class="cd-dial" viewBox="-80 -10 1060 820" role="img" aria-label="${h(t('本组进度罗盘：{n} 颗题星，已答 {done} 题', {n, done}) + (end ? '' : t('，当前第 {index} 题', {index: i + 1})))}">
   <g class="cd-ticks">${cdTicks()}</g>
   <circle class="cd-ring" cx="${CD_CX}" cy="${CD_CY}" r="330"/>
   <circle class="cd-ring2" cx="${CD_CX}" cy="${CD_CY}" r="258"/>
   ${chords}
   <text class="cd-nesw" x="${CD_CX}" y="24" text-anchor="middle">N</text>
   <text class="cd-nesw" x="832" y="406" text-anchor="middle">E</text>
   <text class="cd-nesw" x="${CD_CX}" y="788" text-anchor="middle">S</text>
   <text class="cd-nesw" x="68" y="406" text-anchor="middle">W</text>
   <circle class="cd-track" cx="${CD_CX}" cy="${CD_CY}" r="${CD_R}"/>${band}
   ${nodes}${labels}</svg>`;
}
function cdBoat() {
  return `<svg class="cd-boat" viewBox="0 0 42 46" width="42" height="46" aria-hidden="true">
   <path d="M20 4 3 30l17-4Z" fill="#dbeafe"/><path d="m23 13 14 17-14-4z" fill="#91b4da"/>
   <path d="M1 32q20 6 40 0l-8 9H10z" fill="#c9b083"/><circle cx="24.6" cy="11.4" r="1.3" fill="#edd3a1"/></svg>`;
}
function cdQuestion() {
  const { c, i, items, results } = practice;
  const s = items[i], result = results[i], last = i === items.length - 1;
  const flash = s.format === 'flash', open = s.format === 'open';
  let body;
  if (flash) body = quizFlash(s, c);
  else if (open) body = s.flipped ? `<div class="feedback" tabindex="-1">${quizAnswer(s)}${reference(c, s.p)}</div>`
    : `<p class="q-instruction">${h(t('请先在纸上作答，再对照参考答案与得分要点自评。'))}</p>`;
  else if (s.choices) body = quizOptions(s, result);
  else body = `<input id="fill" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="${h(t('输入你的答案'))}" aria-label="${h(t('填写答案'))}" value="${h(result?.attempt || s.selected || '')}" ${result ? 'disabled' : ''}>`;
  const stem = flash ? '' : `<h1 class="qtext pre" tabindex="-1" id="cd-qtext">${h(questionWord(s)).replace(/_{3,}/g, '<span class="q-gap">____</span>')}</h1>`;
  return `<section class="cd-card${result ? ' recorded' : ''}" aria-label="${h(t('当前题目'))}">
   ${result ? `<span class="cd-seal" aria-hidden="true"><svg viewBox="0 0 90 90" fill="currentColor"><path d="M45 17Q46 44 73 45 46 46 45 73 44 46 17 45 44 44 45 17Z"/></svg>${h(t('已记录'))}</span>` : ''}
   <div class="cd-qhead">
    <span class="cd-qno"><b>${String(i + 1).padStart(2, '0')}</b> / ${String(items.length).padStart(2, '0')}</span>
    <span class="cd-qpoint">${h(t(formatName(s)))} · ${h(t('考点'))} ${h(cdLabel(s.p.title))}</span>
   </div>
   ${stem}${s.format === 'multi' ? `<p class="cd-multi">${h(t('多选题 · 选出所有正确项'))}</p>` : ''}
   ${body}${result && !flash && !open ? quizFeedback(s, c, result) : ''}
   ${!result ? `<div class="cd-src">${reference(c, s.p)}</div>` : ''}
   <div class="actions cd-actions">${quizControls(s, c, result, false, last)}</div>
  </section>`;
}
function cdEnd() {
  const { c, results } = practice, n = results.length;
  const ok = results.filter(r => r.ok).length, pct = Math.round(ok / n * 100);
  return `<section class="cd-card cd-endcard">
   <div class="cd-score" style="--percent:${pct}%"><b>${pct}<small>%</small></b></div>
   <h1 class="cd-outcome" tabindex="-1">${h(cdT('本轮答对 {right} / {total} 题', {right: ok, total: n}))}</h1>
   <p class="cd-endnote">${n - ok ? h(cdT('还有 {n} 道题偏航，可重练或回行海星图查看。', {n: n - ok})) : h(cdT('全组航线走通，下一次复习会按间隔安排。'))}</p>
   ${streakLineHtml(results, 'cd-endnote')/* 行海·罗盘结算（D6）：sea.js 串联组卷经 studyPath 走的就是这张 cd-endcard */}
   <div class="actions cd-actions">${btn('exit', practice.returnTo ? '返回行海' : '返回课程', 'book', 'white')}${n - ok ? btn('retry', '重练本轮错题', 'flip') : btn('study', '再来一组', 'flip', '', `data-mode="mix"`)}</div>
  </section>`;
}
function cdDrawer() {
  const { c, items, results } = practice;
  const wrong = results.map((r, k) => ({ r, k })).filter(x => !x.r.ok);
  if (!wrong.length) return '';
  const rows = wrong.map(({ r, k }) => `<div class="cd-dw-item">
    <span class="cd-dw-no">${h(t('第 {n} 题 · ', {n: k + 1}) + t(formatName(r)))}</span>
    <h3 class="pre">${h(cdLabel(r.p.title))}</h3>
    <div class="cd-dw-row"><span>${h(t('你的答案'))}</span><b class="cd-miss">${h(r.attempt || t('未作答'))}</b></div>
    <div class="cd-dw-row"><span>${h(t('参考答案'))}</span><b class="cd-hit">${h(keyOf(r))}</b></div>
    ${r.q && r.q.explanation ? `<p class="cd-dw-exp pre">${h(r.q.explanation)}</p>`
      : r.p && r.p.body ? `<p class="cd-dw-exp pre">${h(String(r.p.body).slice(0, 150))}</p>` : ''}
    <a class="cd-dw-link" href="#sea/${h(c.id)}/${h(r.p.id)}">${h(t('重看这个考点 →'))}</a></div>`).join('');
  return `<p class="cd-dw-note">${h(t('偏航 = 本次串联答错的题。回到行海后，该考点会以待复习状态留在星图上。'))}</p>${rows}`;
}
function compassView() {
  const { c, items, results, end, i } = practice;
  const wrong = results.filter(r => !r.ok).length;
  const dial = cdDial(items, results, i, end);
  const card = end ? cdEnd() : cdQuestion();
  return `<div class="quiz compass-run" id="dialrun">
   <div class="cd-sky" aria-hidden="true"></div><div class="cd-sea" aria-hidden="true"></div>${cdBoat()}
   <header class="cd-bar">
    <button type="button" class="cd-back" data-do="exit">
     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5.5 16H12z" fill="#dbeafe"/><path d="M13.5 7.5 19 16h-5.5z" fill="#91b4da"/><path d="M4 17.5h16l-2.4 3.5H6.4z" fill="#c9b083"/></svg>
     ${h(t(practice.returnTo ? '返回行海' : '返回课程'))}</button>
    <span class="cd-sep" aria-hidden="true">|</span>
    <span class="cd-crs">${h(c.name)}</span>
    <span class="cd-sep" aria-hidden="true">·</span>
    <span class="cd-grp">${h(t('串联练习 · 共 {n} 题', {n: items.length}))}</span>
    <div class="cd-stat">
     <span>${h(t('已答'))} <b>${Math.min(results.length, items.length)}</b> / ${items.length}</span>
     ${end ? '' : `<span class="cd-time" id="cd-time" role="timer" aria-label="${h(t('已用时间'))}">--:--</span>`}
     <span class="cd-keys">${t('{k1}选项{k2}提交', {k1: '<kbd>1-4</kbd>', k2: '<kbd>Enter</kbd>'})}</span>
    </div>
   </header>
   <div class="cd-main">
    <div class="cd-dialwrap">${dial}${card}</div>
    ${wrong ? `<button type="button" class="cd-drift" id="cd-drift-btn" aria-expanded="false" aria-controls="cd-drift">
     <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.6 2.2" aria-hidden="true"><circle cx="7" cy="7" r="5.6"/></svg>
     ${wrong}${h(t(' 处偏航 · 回看错题'))}</button>` : ''}
   </div>
   ${wrong ? `<div class="cd-veil" id="cd-veil"></div>
   <aside class="cd-drawer" id="cd-drift" role="dialog" aria-modal="true" aria-label="${h(t('偏航记录'))}" aria-hidden="true">
    <div class="cd-dw-head"><span class="cd-dw-eyebrow">${h(t('DRIFT LOG · 偏航记录'))}</span>
     <button type="button" class="cd-dw-close" id="cd-drift-close" aria-label="${h(t('关闭偏航记录'))}">
      <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2 2l10 10M12 2 2 12"/></svg></button></div>
    <h2>${h(t('答错的 {n} 颗航星', {n: wrong}))}</h2>
    ${cdDrawer()}
   </aside>` : ''}
  </div>`;
}
function bindCompass() {
  clearInterval(compassTimer);
  const clock = typeof $ === 'function' ? $('#cd-time') : null;
  if (clock && practice && !practice.end) {
    const fmt = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - (practice.start || Date.now())) / 1000));
      clock.textContent = [Math.floor(elapsed / 60), elapsed % 60].map(x => String(x).padStart(2, '0')).join(':');
    };
    fmt();
    compassTimer = setInterval(() => {
      if (!document.getElementById('cd-time')) return clearInterval(compassTimer);
      fmt();
    }, 1000);
  }
  const btnEl = document.getElementById('cd-drift-btn'), drawer = document.getElementById('cd-drift'),
    veil = document.getElementById('cd-veil'), close = document.getElementById('cd-drift-close');
  if (!btnEl || !drawer) return;
  if (!drawer.__trapBound) {
    drawer.__trapBound = 1;
    drawer.addEventListener('keydown', e => { if (typeof trapFocusIn === 'function') trapFocusIn(drawer, e); });
  }
  const setOpen = open => {
    drawer.classList.toggle('open', open);
    veil.classList.toggle('on', open);
    btnEl.setAttribute('aria-expanded', String(open));
    drawer.setAttribute('aria-hidden', String(!open));
    (open ? close : btnEl).focus({ preventScroll: true });
  };
  btnEl.onclick = () => setOpen(!drawer.classList.contains('open'));
  veil.onclick = () => setOpen(false);
  close.onclick = () => setOpen(false);
  if (!bindCompass.esc) {
    bindCompass.esc = 1;
    document.addEventListener('keydown', e => {
      const d = document.getElementById('cd-drift');
      if (e.key === 'Escape' && d && d.classList.contains('open')) {
        e.stopPropagation();
        d.classList.remove('open');
        document.getElementById('cd-veil')?.classList.remove('on');
        const b = document.getElementById('cd-drift-btn');
        b?.setAttribute('aria-expanded', 'false');
        d.setAttribute('aria-hidden', 'true');
        b?.focus({ preventScroll: true });
      }
    });
  }
}
