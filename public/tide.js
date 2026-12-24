'use strict';
/* 记忆潮汐（样稿 34）：潮位线=今天。沉没深度只由三种真实信号推导——
   到期（逾期天数+1）、答错（miss）、久未碰（(距上次−7)÷3 取整），取最大值。
   规则，非预言：不预测分数，只排今天该先捞什么。月亮/帆船/星点为氛围元素，不携带数据。 */
let tideAnnotate = true;
function dayNum(key) { const [y, m, d] = String(key || '').split('-').map(Number); return y * 372 + m * 31 + d; }
function tideSignals(courses, today) {
  const rows = []; let tracked = 0;
  for (const c of courses || []) {
    for (const p of c.points || []) {
      const t = p.track;
      if (!t || (!t.next && !t.last && !t.miss)) continue;
      tracked++;
      let due = 0, miss = Number(t.miss) || 0, stale = 0, sig = '';
      if (t.next && t.next <= today) due = dayNum(today) - dayNum(t.next) + 1;
      if (t.last) { const gap = dayNum(today) - dayNum(t.last); if (gap > 7) stale = Math.floor((gap - 7) / 3); }
      const depth = Math.max(due, miss, stale);
      if (depth >= 1) sig = due === depth ? `到期 · 逾期 ${due - 1} 天` : miss === depth ? `答错 ×${miss}` : `久未碰 · ${Math.floor((dayNum(today) - dayNum(t.last)))} 天`;
      rows.push({ p, c, due, miss, stale, depth, sig, scheduled: t.next === today,
        last: t.last || '', next: t.next || '' });
    }
  }
  const sunken = rows.filter(r => r.depth >= 1).sort((a, b) => b.depth - a.depth);
  return { tracked, sunken, afloat: rows.filter(r => r.depth < 1), all: rows };
}
function tideView() {
  const today = dateKey();
  const data = tideSignals(state.courses, today);
  const plan = data.sunken.slice(0, 3);
  const body = data.tracked === 0
    ? `<div class="td-empty"><p class="td-calm">海面平静——还没有复习记录。</p>
       <p class="dim">潮汐需要三种信号才会点亮：到期、答错、久未碰。先去练一组，海图就有料了。</p>
       ${btn('home', '去资料里练一组', 'flash')}</div>`
    : tideChart(data, today) + tidePlan(plan, today);
  return `<div class="td-page" id="tidemap">
   <header class="td-bar">
    <a class="td-back" href="#plan">${ico('left', 15)}返回计划</a>
    <h1>记忆潮汐 <span class="td-rev">TIDE CHART · 夜航</span></h1>
    <div class="td-tools">
     <button type="button" class="td-toggle" data-do="tide-annot" aria-pressed="${tideAnnotate}">信号注记 · ${tideAnnotate ? '开' : '关'}</button>
     <span class="td-date">${shortDate(today)}</span>
    </div>
   </header>
   <main class="td-main">
    <h2 class="td-h2">三天后会丢什么<span class="td-sub">退潮前打捞</span></h2>
    <p class="td-rule">沉没 = max(逾期+1（到期）, 答错次数, (距上次−7)÷3（久未碰)）· 命中至少 1 层即沉 · 本机计算 · 不上传 · 不预测分数</p>
    ${body}
   </main>
  </div>`;
}
function tideChart(data, today) {
  const W = 1000, H = 760, LINE = 250;
  const shown = data.sunken.slice(0, 16);
  let nodes = '';
  shown.forEach((r, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = 100 + col * 255;
    // 行槽保证不重叠；深度只加有限下沉与模糊
    const y = Math.min(LINE + 52 + row * 84 + Math.min(r.depth, 4) * 6, H - 44);
    const op = Math.max(0.92 - r.depth * 0.13, 0.28);
    const blur = r.depth >= 3 ? ' td-blur2' : r.depth === 2 ? ' td-blur1' : '';
    nodes += `<g class="td-node${r.scheduled ? ' sched' : ''}">
     <text class="td-sunken${blur}" x="${x}" y="${y}" text-anchor="middle" opacity="${op.toFixed(2)}">${h(r.p.title)}</text>
     ${tideAnnotate ? `<text class="td-note" x="${x}" y="${y + 17}" text-anchor="middle">${h(r.sig)} · 沉 ${r.depth} 层</text>` : ''}
     ${r.scheduled ? `<circle class="td-seal" cx="${x + 58}" cy="${y - 12}" r="9"/><text class="td-sealtxt" x="${x + 58}" y="${y - 8.5}" text-anchor="middle">✓</text>` : ''}
    </g>`;
  });
  let floats = '';
  data.afloat.slice(0, 8).forEach((r, i) => {
    const x = 120 + i * 110, y = LINE - 34 - (i % 3) * 20;
    floats += `<g><circle class="td-buoy" cx="${x}" cy="${y}" r="5"/><text class="td-flabel" x="${x}" y="${y - 12}" text-anchor="middle">${h(r.p.title.length > 8 ? r.p.title.slice(0, 7) + '…' : r.p.title)}</text></g>`;
  });
  return `<div class="td-chartwrap">
   <svg class="td-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="记忆潮汐图：${shown.length} 个考点沉在潮位线下，${data.afloat.length} 个仍记得">
    <defs><linearGradient id="tdsea" x1="0" y1="0" x2="0" y2="1">
     <stop offset="0" stop-color="#3f658300"/><stop offset=".18" stop-color="#61829c30"/>
     <stop offset=".2" stop-color="#1e344d"/><stop offset=".7" stop-color="#102139"/><stop offset="1" stop-color="#091526"/>
    </linearGradient></defs>
    <rect x="0" y="${LINE}" width="${W}" height="${H - LINE}" fill="url(#tdsea)"/>
    <path class="td-wave" d="M0 ${LINE} Q 60 ${LINE - 7} 125 ${LINE} T 250 ${LINE} T 375 ${LINE} T 500 ${LINE} T 625 ${LINE} T 750 ${LINE} T 875 ${LINE} T 1000 ${LINE}" />
    <line class="td-line" x1="0" y1="${LINE}" x2="${W}" y2="${LINE}"/>
    <text class="td-linelabel" x="24" y="${LINE - 10}">潮位线 = 今天（${shortDate(today)}）· 线下即进入遗忘区</text>
    <text class="td-ruler" x="${W - 24}" y="${LINE + 46}" text-anchor="end">−1 层</text>
    <text class="td-ruler" x="${W - 24}" y="${LINE + 92}" text-anchor="end">−2 层</text>
    <text class="td-ruler" x="${W - 24}" y="${LINE + 138}" text-anchor="end">−3 层 · 越深越模糊</text>
    ${floats}${nodes}
    <circle class="td-moon" cx="852" cy="86" r="34"/><circle class="td-moonglow" cx="852" cy="86" r="52"/>
    <text class="td-annot" x="${W / 2}" y="${H - 14}" text-anchor="middle">月亮 / 帆船 / 星点为氛围元素，不携带数据；每个数据点均有注记（可用上方开关）</text>
   </svg>
   ${data.sunken.length > 24 ? `<p class="dim td-folded">按深度还有 ${data.sunken.length - 16} 个未画出，退潮计划始终取最深的三个。</p>` : ''}
  </div>`;
}
function tidePlan(plan, today) {
  if (!plan.length) return '<p class="td-calm dim">今夜没有会沉的东西——全部考点都在潮位线上。</p>';
  return `<section class="td-salvage">
   <h3>退潮计划 · 今晚先捞哪三个</h3>
   ${plan.map(r => `<div class="td-pick${r.scheduled ? ' done' : ''}">
    <div><b>${h(r.p.title)}</b><span class="dim">${h(r.c.name)} · ${h(r.sig)}</span></div>
    ${r.scheduled ? '<span class="td-stamp">已排进今日 ✓</span>'
      : `<button type="button" class="btn primary small" data-do="tide-schedule" data-c="${h(r.c.id)}" data-p="${h(r.p.id)}">排进今日 → 复习计划</button>`}
   </div>`).join('')}
   <p class="dim">点一个即把它的下次复习排到今天，会出现在「复习计划 · 今日任务」，不打分、不吓唬人。</p>
  </section>`;
}
async function tideSchedule(cid, pid) {
  try {
    await apiSend('POST', '/api/points/' + pid + '/schedule', { day: dateKey() });
    const c = getCourse(cid), p = c?.points.find(x => x.id === pid);
    if (p) p.track = { ...(p.track || {}), next: dateKey() };
    notify('已排进今日任务。');
    render(false);
  } catch (e) { notify(e.message || '排期失败。', 5000); }
}
