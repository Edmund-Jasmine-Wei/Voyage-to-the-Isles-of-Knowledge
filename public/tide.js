'use strict';
/* 记忆潮汐 · 艾宾浩斯版：保持率 R = e^(−t/S)。
   t = 距上次练习天数（track.day / 日期形 last）；S = 记忆强度（天）：
   每答对一次翻倍（封顶 30 天），每答错一次减半（封底 0.5 天）。
   沉没线 = 保持率 60%；到期（next ≤ 今天）一律沉。模型估算，不是测量，不预测分数。
   呈现：衰减曲线画成浪——横轴天数、纵轴保持率；60% 安全线是会动的浪脊；
   考点骑在自己的衰减位置上，线下的字被水吞（越深越糊），线上的灯还亮。
   右侧大号播报面板负责"今晚先捞谁"，图里小字只是注记（可关）。 */
let tideAnnotate = true;
const TIDE_SAFE = 0.6;
function dayNum(key) { const [y, m, d] = String(key || '').split('-').map(Number); return y * 372 + m * 31 + d; }
function ebb(track, today) {
  const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const lastDay = isDay(track.last) ? track.last : (isDay(track.day) ? track.day : '');
  if (!lastDay) return null;
  const t = Math.max(0, dayNum(today) - dayNum(lastDay));
  const correct = Math.min(Number(track.correct) || 0, 5);
  const miss = Math.min(Number(track.miss) || 0, 3);
  const S = Math.max(0.5, Math.min(30, Math.pow(2, correct)) / Math.pow(2, miss));
  const R = Math.exp(-t / S);
  return { t, S, R, lastDay };
}
function tideSignals(courses, today) {
  const rows = []; let tracked = 0;
  for (const c of courses || []) {
    for (const p of c.points || []) {
      const tr = p.track;
      if (!tr || (!tr.next && !tr.day && !tr.last && !tr.miss)) continue;
      const e = ebb(tr, today);
      if (!e) continue;
      tracked++;
      const due = !!(tr.next && tr.next <= today);
      const depth = due ? Math.max(1, e.R < 0.2 ? 3 : e.R < 0.4 ? 2 : 1)
        : e.R < TIDE_SAFE ? (e.R < 0.2 ? 3 : e.R < 0.4 ? 2 : 1) : 0;
      const sig = (due ? '到期' : e.R < TIDE_SAFE ? '遗忘中' : '记得') +
        ` · 保持 ${Math.round(e.R * 100)}% · ${e.t} 天未练` + ((Number(tr.miss) || 0) ? ` · 答错 ×${tr.miss}` : '');
      rows.push({ p, c, due, miss: Number(tr.miss) || 0, stale: e.t, depth, sig, R: e.R, t: e.t, S: e.S,
        scheduled: tr.next === today, last: e.lastDay, next: tr.next || '' });
    }
  }
  const sunken = rows.filter(r => r.depth >= 1).sort((a, b) => a.R - b.R || (b.due ? 1 : 0) - (a.due ? 1 : 0));
  return { tracked, sunken, afloat: rows.filter(r => r.depth < 1).sort((a, b) => b.R - a.R), all: rows };
}
function tideBroadcast(data, today) {
  const n = data.sunken.length;
  const top = data.sunken.slice(0, 3);
  return `<aside class="td-cast" aria-label="潮汐播报">
   <p class="td-cast-kick">TIDE BROADCAST · ${shortDate(today)}</p>
   <p class="td-cast-big"><b>${n}</b><span>个考点<br>正在沉到<br>60% 以下</span></p>
   <p class="td-cast-sub">${n ? '按艾宾浩斯曲线，今晚不捞，明早更深。' : '今夜海面平静——没有低于 60% 的考点。'}</p>
   ${top.length ? `<ol class="td-cast-list">${top.map((r, i) => `<li>
     <span class="td-cast-no">0${i + 1}</span>
     <span class="td-cast-body"><b>${h(r.p.title)}</b>
      <span class="td-cast-meta">保持 <em class="${r.R < 0.2 ? 'deep' : ''}">${Math.round(r.R * 100)}%</em> · ${r.t} 天未练${r.due ? ' · 已到期' : ''}</span></span>
     ${r.scheduled ? '<span class="td-stamp">已捞 ✓</span>'
      : `<button type="button" class="td-cast-btn" data-do="tide-schedule" data-c="${h(r.c.id)}" data-p="${h(r.p.id)}">捞</button>`}
    </li>`).join('')}</ol>` : ''}
   <p class="td-cast-model">模型：R = e<sup>−t/S</sup>（艾宾浩斯）。t=距上次练习天数；S=记忆强度：答对一次翻倍（封顶30天）、答错一次减半（封底0.5天）。<b>估算，不是测量；不预测分数。</b></p>
  </aside>`;
}
function tideView() {
  const today = dateKey();
  const data = tideSignals(state.courses, today);
  const body = data.tracked === 0
    ? `<div class="td-empty"><p class="td-calm">海面平静——还没有复习记录。</p>
       <p class="dim">潮汐要等你练过才有浪：每条练习记录都会变成一颗骑在遗忘曲线上的考点。先去练一组。</p>
       ${btn('home', '去资料里练一组', 'flash')}</div>`
    : `<div class="td-duo">${tideChart(data, today)}${tideBroadcast(data, today)}</div>${tidePlan(data.sunken.slice(0, 3), today)}`;
  return `<div class="td-page" id="tidemap">
   <header class="td-bar">
    <a class="td-back" href="#plan">${ico('left', 15)}返回青灯</a>
    <h1>记忆潮汐 <span class="td-rev">EBBINGHAUS TIDE · 夜航</span></h1>
    <div class="td-tools">
     <button type="button" class="td-toggle" data-do="tide-annot" aria-pressed="${tideAnnotate}">信号注记 · ${tideAnnotate ? '开' : '关'}</button>
     <span class="td-date">${shortDate(today)}</span>
    </div>
   </header>
   <main class="td-main">
    <h2 class="td-h2">三天后会丢什么<span class="td-sub">退潮前打捞</span></h2>
    <p class="td-rule">沉没线 = 保持率 60%；到期（排期≤今天）一律沉 · 本机计算 · 不上传 · 不预测分数</p>
    ${body}
   </main>
  </div>`;
}
/* —— 波浪路径：周期 720 无缝循环 —— */
function tideWaveD(y0, a, wl) {
  let d = 'M-1440,' + y0;
  for (let x = -1440; x < 2880; x += wl) d += ' Q' + (x + wl / 4) + ',' + (y0 - a) + ' ' + (x + wl / 2) + ',' + y0 + ' Q' + (x + 3 * wl / 4) + ',' + (y0 + a) + ' ' + (x + wl) + ',' + y0;
  return d;
}
function addDaysKey(key, n) {
  const d = new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10) + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function tideChart(data, today) {
  const W = 1040, H = 720, TOP = 90, BOT = 660;      // 保持率 100%→TOP, 0%→BOT
  const yR = R => TOP + (1 - R) * (BOT - TOP);
  const xT = t => 70 + Math.min(t, 30) / 30 * (W - 140); // 横轴 0..30 天
  const SAFE = yR(TIDE_SAFE);
  const MOB = typeof matchMedia === 'function' && matchMedia('(max-width:700px)').matches;
  /* 参考衰减浪脊：S=1/4/16 三条虚线浪 */
  let refs = '';
  [[1, '.5'], [4, '.38'], [16, '.26']].forEach(([S, op]) => {
    let d = '';
    for (let t = 0; t <= 30; t += 1) {
      const y = yR(Math.exp(-t / S)) + Math.sin(t * 1.7) * 3;
      d += (t ? ' L' : 'M') + xT(t).toFixed(0) + ',' + y.toFixed(0);
    }
    refs += `<path d="${d}" fill="none" stroke="#7fb6dd" stroke-width="1.1" stroke-dasharray="5 7" opacity="${op}"/>
     <text class="td-ref" x="${xT(S === 1 ? 3 : S === 4 ? 9 : 22)}" y="${yR(Math.exp(-(S === 1 ? 3 : S === 4 ? 9 : 22) / S)) - 8}" opacity="${op}">S=${S} 天</text>`;
  });
  /* 考点：骑在自己的 (t, R) 上；同 t 桶错开 */
  let nodes = '', drawn = 0;
  /* R<5% 一律收进底部单行深渊槽（固定槽位永不叠字）；5%~60% 按真实 (t,R) 落位，最多 8 个 */
  const abyss = data.sunken.filter(r => r.R < 0.05);
  const rest = data.sunken.filter(r => r.R >= 0.05).slice(0, MOB ? 4 : 8);
  const mk = (r, x, y, kind) => {
    const raw = r.p.title, disp = raw.length > (MOB ? 6 : 7) ? raw.slice(0, (MOB ? 6 : 7) - 1) + '…' : raw;
    const op = Math.max(0.95 - r.depth * 0.16, 0.3).toFixed(2);
    const blur = r.depth >= 3 ? ' td-blur2' : r.depth === 2 ? ' td-blur1' : '';
    const bub = r.R >= 0.05 ? [0, 1, 2].map(j => `<circle class="td-bub" cx="${x + 16 + j * 15}" cy="${y + 4}" r="${(2 + j * .7).toFixed(1)}" fill="none" stroke="#a8d0ec" stroke-width="1" opacity=".6" style="animation-duration:${(5.6 + j * 1.4).toFixed(1)}s;animation-delay:-${(j * 2.1 + 1).toFixed(1)}s"/>`).join('') : '';
    const note = tideAnnotate ? `<text class="td-note td-cap-${kind}" x="${x}" y="${y + 17}" text-anchor="middle">${Math.round(r.R * 100)}% · ${r.t}天${r.due ? ' · 到期' : ''}</text>` : '';
    const seal = r.scheduled ? `<circle class="td-seal" cx="${x + (MOB ? 52 : 44)}" cy="${y - 10}" r="8"/><text class="td-sealtxt" x="${x + (MOB ? 52 : 44)}" y="${y - 6.5}" text-anchor="middle">✓</text>` : '';
    drawn++;
    return `<g class="td-node${r.scheduled ? ' sched' : ''}">
     <g class="td-sunk${blur}" opacity="${op}"><text class="td-sunken" x="${x}" y="${y}" text-anchor="middle">${h(disp)}</text></g>${bub}${note}${seal}</g>`;
  };
  const bucket = {};
  rest.forEach(r => {
    const k = Math.min(r.t, 30);
    const off = (bucket[k] = (bucket[k] || 0) + 1);
    const x = xT(k) + ((off - 1) % 2) * 150 - 75;
    const y = Math.min(Math.max(yR(r.R), SAFE + 46), BOT - 96);
    nodes += mk(r, x, y, r.due ? 'due' : r.miss ? 'miss' : 'old');
  });
  const AB_N = MOB ? 4 : 7, AB_X0 = 80, AB_DX = (W - 170) / AB_N, AB_Y = BOT - 40;
  abyss.slice(0, AB_N).forEach((r, i) => {
    nodes += mk(r, AB_X0 + AB_DX * (i + 0.5), AB_Y, r.due ? 'due' : r.miss ? 'miss' : 'old');
  });
  if (abyss.length > AB_N) nodes += `<text class="td-abyssl" x="${W - 66}" y="${AB_Y + 17}" text-anchor="end">+${abyss.length - AB_N} 个更深</text>`;
  const abyssLab = abyss.length ? `<text class="td-abyssl" x="${AB_X0}" y="${AB_Y - 30}">深渊带 · 保持率 &lt; 5%（槽位不再对应天数 · 共 ${abyss.length} 个）</text>
     <path d="M${AB_X0 - 14},${AB_Y - 18} L${W - 60},${AB_Y - 18}" stroke="#8a6a2f" stroke-width="1" stroke-dasharray="3 6" opacity=".5"/>` : '';
  /* 浮标：安全线以上的考点，灯在 (t,R) 位置呼吸 */
  let floats = '';
  data.afloat.slice(0, MOB ? 4 : 7).forEach((r, i) => {
    const k = Math.min(r.t, 30);
    const x = xT(k) + (i % 3) * 22 - 22, y = yR(r.R) - 10;
    floats += `<g class="td-node"><circle class="td-halo" cx="${x}" cy="${y}" r="13" fill="url(#tdlamp)"/>
     <circle class="td-buoy td-lamp" cx="${x}" cy="${y}" r="4.5"/>
     ${tideAnnotate ? `<text class="td-note" x="${x}" y="${y - 14}" text-anchor="middle">${h(r.p.title.length > 6 ? r.p.title.slice(0, 5) + '…' : r.p.title)} ${Math.round(r.R * 100)}%</text>` : ''}</g>`;
  });
  /* 60% 安全浪线（会动）+ 轴 */
  const safeWave = tideWaveD(SAFE, 5, 260);
  let axis = '';
  [0, 5, 10, 15, 20, 25, 30].forEach(t => {
    axis += `<line x1="${xT(t)}" y1="${BOT + 8}" x2="${xT(t)}" y2="${BOT + 14}" stroke="#3d5f82"/>
     <text class="td-ax" x="${xT(t)}" y="${BOT + 30}" text-anchor="middle">${t}天</text>`;
  });
  [1, 0.8, TIDE_SAFE, 0.4, 0.2, 0].forEach(R => {
    axis += `<text class="td-ay" x="58" y="${yR(R) + 4}" text-anchor="end">${Math.round(R * 100)}%</text>`;
  });
  return `<div class="td-chartwrap">
   <div class="td-frame">
    <span class="td-corner tl" aria-hidden="true"></span><span class="td-corner tr" aria-hidden="true"></span>
    <span class="td-corner bl" aria-hidden="true"></span><span class="td-corner br" aria-hidden="true"></span>
    <svg class="td-chart" viewBox="${MOB ? '40 60 960 640' : '0 0 ' + W + ' ' + H}" role="img" aria-label="艾宾浩斯潮汐图：横轴距上次练习天数，纵轴记忆保持率；${drawn} 个考点沉在 60% 安全浪线以下，${data.afloat.length} 个仍在线上">
     <defs>
      <linearGradient id="tdsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1424"/><stop offset=".7" stop-color="#0e2036"/><stop offset="1" stop-color="#14304c"/></linearGradient>
      <linearGradient id="tdsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173752" stop-opacity=".85"/><stop offset=".5" stop-color="#0e2740" stop-opacity=".9"/><stop offset="1" stop-color="#071523"/></linearGradient>
      <linearGradient id="tdshade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#040d1a" stop-opacity="0"/><stop offset="1" stop-color="#020813" stop-opacity=".8"/></linearGradient>
      <radialGradient id="tdlamp" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#c8e4ff" stop-opacity=".7"/><stop offset="1" stop-color="#c8e4ff" stop-opacity="0"/></radialGradient>
      <radialGradient id="tdhalo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#dceaff" stop-opacity=".5"/><stop offset="1" stop-color="#bcd6f4" stop-opacity="0"/></radialGradient>
      <linearGradient id="tdmdisk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6faff"/><stop offset="1" stop-color="#c7d7ec"/></linearGradient>
      <mask id="tdmmask" maskUnits="userSpaceOnUse" x="836" y="20" width="112" height="112"><rect x="836" y="20" width="112" height="112" fill="#000"/><circle cx="890" cy="74" r="40" fill="#fff"/><circle cx="913" cy="58" r="36" fill="#000"/></mask>
     </defs>
     <rect x="0" y="0" width="${W}" height="${SAFE}" fill="url(#tdsky)"/>
     <g class="td-moong"><circle cx="890" cy="74" r="120" fill="url(#tdhalo)"/>
      <g mask="url(#tdmmask)"><circle cx="890" cy="74" r="40" fill="url(#tdmdisk)"/></g></g>
     <text class="td-zone" x="70" y="${TOP - 34}">保持率 100% · 刚练过</text>
     <text class="td-zone" x="70" y="${SAFE + 40}">60% 以下 · 遗忘区（水在涨）</text>
     ${refs}
     <rect x="0" y="${SAFE}" width="${W}" height="${H - SAFE}" fill="url(#tdsea)"/>
     <rect x="0" y="${SAFE}" width="${W}" height="${H - SAFE}" fill="url(#tdshade)" opacity=".5"/>
     <path class="td-safewave" d="${safeWave}" fill="none"/>
     <path class="td-safewave2" d="${tideWaveD(SAFE + 3, 4, 340)}" fill="none"/>
     <text class="td-linelabel" x="${W - 70}" y="${SAFE - 12}" text-anchor="end">沉没线 = 保持率 60% · 今天 ${shortDate(today)}</text>
     ${axis}
     ${nodes}
     ${floats}
      ${abyssLab}
     <text class="td-annot" x="${W / 2}" y="${H - 8}" text-anchor="middle">月亮/星点为氛围元素，不携带数据；每个沉没点都有注记（可关）；虚线浪脊 = 不同记忆强度 S 的理论衰减</text>
    </svg>
   </div>
   ${data.sunken.length > drawn ? `<p class="dim td-folded">还有 ${data.sunken.length - drawn} 个没画出（槽位有限，播报始终取最危险的三个）。</p>` : ''}
  </div>`;
}
function tidePlan(plan, today) {
  if (!plan.length) return '<p class="td-calm dim">今夜没有会沉的东西——所有考点都在 60% 安全线以上。</p>';
  const doneN = plan.filter(r => r.scheduled).length;
  return `<section class="td-salvage" aria-label="退潮计划 · 今晚先捞哪三个">
   <div class="td-ebbhead"><h3>退潮计划 · 今晚先捞哪三个</h3><span class="td-ebbsub">按保持率从低到高取前三 —— 点一个，就排进「复习计划 → 今日任务」置顶。</span></div>
   <div class="td-picks">${plan.map((r, i) => `<div class="td-pick${r.scheduled ? ' done' : ''}">
    <span class="td-pk">PICK 0${i + 1}</span>
    <b>${h(r.p.title)}</b>
    <span class="td-ps">${h(r.c.name)} · 保持 ${Math.round(r.R * 100)}% · ${r.t} 天未练${r.due ? ' · 已到期' : ''}</span>
    ${r.scheduled ? '<span class="td-stamp">已排进今日 ✓</span>'
      : `<button type="button" class="btn primary small" data-do="tide-schedule" data-c="${h(r.c.id)}" data-p="${h(r.p.id)}">排进今日 → 复习计划</button>`}
   </div>`).join('')}</div>
   <p class="dim">已排 ${doneN} / ${plan.length} 项 · 点一个即把它的下次复习排到今天，会出现在「复习计划 · 今日任务」，不打分、不吓唬人。</p>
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
/* 断点跨越时重渲染 */
if (typeof window !== 'undefined' && !window.__tideMqBound) {
  window.__tideMqBound = true;
  let wide = !window.matchMedia('(max-width:700px)').matches;
  window.addEventListener('resize', () => {
    const w = !window.matchMedia('(max-width:700px)').matches;
    if (w !== wide) { wide = w; if (document.getElementById('tidemap')) render(false); }
  });
}
