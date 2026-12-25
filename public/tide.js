'use strict';
/* 记忆潮汐（样稿 34 · 升级版美工）：潮位线=今天。沉没深度只由三种真实信号推导——
   到期（逾期天数+1）、答错（miss）、久未碰（(距上次−7)÷3 取整），取最大值。
   规则，非预言：不预测分数，只排今天该先捞什么。月亮/帆船/星点为氛围元素，不携带数据。
   美工血统：多层 painterly 波浪（远海三层+表层两带+水下慢涌）、mask 抠出的矢量弦月
   与月光井反光、楷体水下手写字（模糊只吞字不吞注记）、发光浮标灯、−1/−2/−3 层
   深度网格与右缘潮位尺共用同一推导 y = 潮位线 + 层数 × DEPK。 */
let tideAnnotate = true;
function dayNum(key) { const [y, m, d] = String(key || '').split('-').map(Number); return y * 372 + m * 31 + d; }
function tideSignals(courses, today) {
  const rows = []; let tracked = 0;
  for (const c of courses || []) {
    for (const p of c.points || []) {
      const t = p.track;
      if (!t || (!t.next && !t.day && !t.last && !t.miss)) continue;
      tracked++;
      // 上次练习日期：真实库里 track.day 存日期、track.last 存上次作答原文（views.js 同语义）；
      // 旧夹具/样稿数据里 last 直接是日期串——两种都认，但绝不把作答文本当日期渲染（NaN 教训）。
      const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
      const lastDay = isDay(t.last) ? t.last : (isDay(t.day) ? t.day : '');
      let due = 0, miss = Number(t.miss) || 0, stale = 0, sig = '';
      if (t.next && t.next <= today) due = dayNum(today) - dayNum(t.next) + 1;
      if (lastDay) { const gap = dayNum(today) - dayNum(lastDay); if (gap > 7) stale = Math.floor((gap - 7) / 3); }
      const depth = Math.max(due, miss, stale);
      if (depth >= 1) sig = due === depth ? `到期 · 逾期 ${due - 1} 天` : miss === depth ? `答错 ×${miss}` : `久未碰 · ${dayNum(today) - dayNum(lastDay)} 天`;
      rows.push({ p, c, due, miss, stale, depth, sig, scheduled: t.next === today,
        last: lastDay, next: t.next || '' });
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
    <a class="td-back" href="#plan">${ico('left', 15)}返回青灯</a>
    <h1>记忆潮汐 <span class="td-rev">TIDE CHART · 夜航</span></h1>
    <div class="td-tools">
     <button type="button" class="td-toggle" data-do="tide-annot" aria-pressed="${tideAnnotate}">信号注记 · ${tideAnnotate ? '开' : '关'}</button>
     <span class="td-date">${shortDate(today)}</span>
    </div>
   </header>
   <main class="td-main">
    <h2 class="td-h2">三天后会丢什么<span class="td-sub">退潮前打捞</span></h2>
    <p class="td-tag">这不是一个倒计时，是一张海图：潮位线就是今天。线下的字正在被水吞掉，线上的灯还亮着 —— 今晚来得及的，只有三件。</p>
    ${data.tracked ? `<ul class="td-counts" aria-label="信号统计">
     <li class="due"><b>${data.all.filter(r => r.due >= 1).length}</b> 到期</li>
     <li class="miss"><b>${data.all.filter(r => r.miss > 0).length}</b> 答错过</li>
     <li class="old"><b>${data.all.filter(r => r.stale >= 1).length}</b> 久未碰</li>
     <li class="safe"><b>${data.afloat.length}</b> 安全</li></ul>` : ''}
    <p class="td-rule">沉没 = max(逾期+1（到期）, 答错次数, (距上次−7)÷3（久未碰)）· 命中至少 1 层即沉 · 本机计算 · 不上传 · 不预测分数</p>
    ${body}
   </main>
  </div>`;
}
/* —— 波浪路径生成：周期 720，横向平铺 −1440..2880，配合 drift 动画（平移一个周期）无缝循环 —— */
function tideWaveD(y0, a, wl) {
  let d = 'M-1440,' + y0;
  for (let x = -1440; x < 2880; x += wl) d += ' Q' + (x + wl / 4) + ',' + (y0 - a) + ' ' + (x + wl / 2) + ',' + y0 + ' Q' + (x + 3 * wl / 4) + ',' + (y0 + a) + ' ' + (x + wl) + ',' + y0;
  return d;
}
function tideWaveBody(y0, a, wl, bottom) { return tideWaveD(y0, a, wl) + ' L2880,' + bottom + ' L-1440,' + bottom + ' Z'; }
function tideWaveBand(y0, a, wl, h) { return tideWaveD(y0, a, wl) + ' L2880,' + (y0 + h) + ' L-1440,' + (y0 + h) + ' Z'; }
function addDaysKey(key, n) {
  const d = new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10) + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5); }
function tideChart(data, today) {
  const W = 1440, H = 800, LINE = 470, DEPK = 68;   // 1 层沉没 = DEPK 用户单位；网格线与考点 y 同一推导
  const MOB = typeof matchMedia === 'function' && matchMedia('(max-width:700px)').matches;
  const nCols = MOB ? 3 : 4;
  // MOB 列位内收：viewBox 左缘裁到 150，x=210 的 5 字标题（±100）会被切掉左半
  const COLS = MOB ? [310, 570, 830] : [190, 500, 810, 1120];
  const COLS4 = MOB ? [300, 660] : [190, 420, 650, 880, 1110];
  const gridY = d => LINE + d * DEPK;               // −1/−2/−3 层刻度 = 考点落位线
  // 每带只排一行、每列一枚：带距 68 < 字号+注记高度，再挤第二行必然压字（1440 审校教训）。
  // 超出的考点不画，图下折行注记如实报数。
  const CAP = nCols * 3 + COLS4.length;
  const shown = data.sunken.slice(0, CAP);
  /* 星空：固定种子 LCG，渲染确定不闪烁 */
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let stars = '';
  for (let i = 0; i < 58; i++) {
    const x = (rnd() * 1440).toFixed(0), y = (rnd() * 330).toFixed(0), rad = (.5 + rnd() * 1.1).toFixed(2);
    const op = (.12 + rnd() * .5).toFixed(2), fill = rnd() < .82 ? '#cfe0f2' : '#c8e4ff', tw = rnd() < .22;
    stars += `<circle cx="${x}" cy="${y}" r="${rad}" fill="${fill}" opacity="${op}"${tw ? ` class="td-tw" style="animation-delay:${(-(rnd() * 4)).toFixed(1)}s;--o:${op}"` : ''}/>`;
  }
  [[520, 70], [920, 44], [300, 160]].forEach(([x, y]) => {
    stars += `<circle cx="${x}" cy="${y}" r="1.8" fill="#eaf6ff"/><path d="M${x - 6},${y} L${x + 6},${y} M${x},${y - 6} L${x},${y + 6}" stroke="#c8e4ff" stroke-width=".7" opacity=".4"/>`;
  });
  /* 波层：远海三层（潮位线以上）+ 表层两带渐隐 + 水下两道慢涌 */
  let wbg = '';
  [[376, 5, '#35688f', .34, 66], [406, 7, '#28567e', .46, 48], [438, 9, '#1f4c74', .6, 34]].forEach(([y, a, fill, op, dur], i) => {
    wbg += `<path d="${tideWaveBody(y, a, 720, LINE)}" fill="${fill}" opacity="${op}" class="td-wv" style="animation-duration:${dur}s;animation-delay:-${i * 7}s"/>`;
    wbg += `<path d="${tideWaveD(y, a, 720)}" fill="none" stroke="rgba(191,224,245,${(.16 + i * .07).toFixed(2)})" stroke-width="1" stroke-dasharray="58 30 18 40" class="td-wv" style="animation-duration:${dur}s;animation-delay:-${i * 7}s"/>`;
  });
  let wfg = '';
  [[474, 9, 170, 'url(#tdsurf)', 26, 'rgba(208,236,253,.52)', 1.4, '46 22 14 30'],
   [492, 12, 210, 'url(#tdsurf2)', 42, 'rgba(150,200,235,.3)', 1, '30 44 10 60']].forEach(([y, a, bh, fill, dur, foam, fw, da], i) => {
    wfg += `<path d="${tideWaveBand(y, a, 720, bh)}" fill="${fill}" class="td-wv" style="animation-duration:${dur}s;animation-delay:-${i * 11}s"/>`;
    wfg += `<path d="${tideWaveD(y, a, 720)}" fill="none" stroke="${foam}" stroke-width="${fw}" stroke-dasharray="${da}" stroke-linecap="round" class="td-wv" style="animation-duration:${dur}s;animation-delay:-${i * 11}s"/>`;
  });
  [[560, 7, .14, 86], [648, 10, .09, 116]].forEach(([y, a, op, dur]) => {
    wfg += `<path d="${tideWaveD(y, a, 900)}" fill="none" stroke="rgba(140,190,228,${op})" stroke-width="1" stroke-dasharray="70 60" class="td-wv" style="animation-duration:${dur}s"/>`;
  });
  /* 沉没考点：字在沉（手写体+旋转+模糊），注记永不糊（样稿审校教训） */
  const bands = {};
  let nodes = ''; let drawn = 0;
  shown.forEach((r, i) => {
    const band = Math.min(Math.max(Math.round(r.depth), 1), 4);
    const b4 = band === 4, nC = b4 ? COLS4.length : nCols;
    const idx = bands[band] || 0;
    if (idx >= nC) return;                 // 本带列位已满：留给折行注记报数
    bands[band] = idx + 1; drawn++;
    const col = (idx + band * 2) % nC;
    const x = (b4 ? COLS4 : COLS)[col];
    // 带 1-3 落在对应深度线上（gridY 同一推导）；带 4 进深渊区单行排布
    const y = b4 ? 730 : gridY(band);
    const op = Math.max(0.92 - r.depth * 0.13, 0.28).toFixed(2);
    const blur = r.depth >= 3 ? ' td-blur2' : r.depth === 2 ? ' td-blur1' : '';
    const raw = r.p.title;
    const maxLen = b4 ? (MOB ? 4 : 6) : (MOB ? 5 : 8);
    const disp = raw.length > maxLen ? raw.slice(0, maxLen - 1) + '…' : raw;
    const rot = ((i * 7) % 9) - 4;
    const kind = r.sig.indexOf('到期') === 0 ? 'due' : r.sig.indexOf('答错') === 0 ? 'miss' : 'old';
    let bub = '';
    for (let j = 0; j < 3; j++) bub += `<circle class="td-bub" cx="${x + 14 + j * 17}" cy="${y + 6}" r="${(2 + j * .8).toFixed(1)}" fill="none" stroke="#a8d0ec" stroke-width="1" opacity=".7" style="animation-duration:${(5.6 + j * 1.4).toFixed(1)}s;animation-delay:-${(j * 2.1 + 1).toFixed(1)}s"/>`;
    const sealX = x + Math.min(raw.length, maxLen) * (MOB ? 20 : 13) + 20;
    nodes += `<g class="td-node${r.scheduled ? ' sched' : ''}">
     <g class="td-sunk${blur}" opacity="${op}"><text class="td-sunken" x="${x}" y="${y}" text-anchor="middle" transform="rotate(${rot} ${x} ${y})">${h(disp)}</text></g>
     ${bub}
     ${tideAnnotate && y <= 730 ? `<path class="td-lead" d="M${x - 64},${y + 2} L${x - 64},${y + 18} L${x - 44},${y + 18}"/>
     <circle class="td-leaddot" cx="${x - 64}" cy="${y + 2}" r="2"/>
     <text class="td-note td-cap-${kind}" x="${x - 40}" y="${y + 22}">${h(r.c.name.length > 8 ? r.c.name.slice(0, 8) + '…' : r.c.name)} · ${h(r.sig)}</text>
     ${y <= 640 ? `<text class="td-note2" x="${x - 40}" y="${y + 37}">沉 ${r.depth} 层${r.last ? ' · 上次 ' + shortDate(r.last) : ''}</text>` : ''}` : ''}
     ${r.scheduled ? `<circle class="td-seal" cx="${sealX}" cy="${y - 14}" r="9"/><text class="td-sealtxt" x="${sealX}" y="${y - 10.5}" text-anchor="middle">✓</text>` : ''}
    </g>`;
  });
  /* 浮标（仍记得的考点）：桅高编码距到期天数，灯为呼吸光 */
  let floats = '';
  data.afloat.slice(0, MOB ? 3 : 5).forEach((r, i) => {
    const x = MOB ? 300 + i * 200 : 560 + i * 150;
    const dueIn = r.next ? daysBetween(today, r.next) : null;
    const mast = dueIn == null ? 40 : Math.max(30, Math.min(84, 22 + Math.max(dueIn, 0) * 10));
    const lampY = LINE - mast;
    const cap = r.next ? (dueIn <= 0 ? '今天到期' : dueIn + ' 天后到期') : (r.last ? shortDate(r.last) + ' 碰过' : '待安排');
    const raw = r.p.title, disp = raw.length > 7 ? raw.slice(0, 6) + '…' : raw;
    floats += `<g role="img" aria-label="${h(r.p.title)}（${h(r.c.name)}）：仍记得，${h(cap)}，桅杆高度对应距到期时间">
     <line x1="${x}" y1="${LINE - 2}" x2="${x}" y2="${lampY + 8}" stroke="#55779a" stroke-width="1.2" stroke-dasharray="3 3" opacity=".85"/>
     <path d="M${x - 9},${LINE} L${x},${LINE - 8} L${x + 9},${LINE} L${x},${LINE + 8} Z" fill="#17304c" stroke="#7fa8cf" stroke-opacity=".7" stroke-width="1"/>
     <circle class="td-halo" cx="${x}" cy="${lampY}" r="14" fill="url(#tdlamp)"/>
     <circle class="td-buoy td-lamp" cx="${x}" cy="${lampY}" r="4.5"/>
     <line x1="${x}" y1="${LINE + 12}" x2="${x}" y2="${LINE + 34}" stroke="#c8e4ff" stroke-width="1.2" stroke-dasharray="2 4" opacity=".4"/>
     <text class="td-flabel" x="${x}" y="${lampY - 16}" text-anchor="middle">${h(disp)}</text>
     <text class="td-bcap" x="${x}" y="${lampY - 34}" text-anchor="middle">${h(r.c.name)} · ${h(cap)}</text>
    </g>`;
  });
  /* 深度网格 + 左缘短刻度（与节点 y 同一 gridY 推导） */
  let grid = '';
  for (let d = 1; d <= 3; d++) {
    const y = gridY(d);
    grid += `<line x1="90" y1="${y}" x2="1310" y2="${y}"/>`;
    grid += `<line class="td-bandtick" x1="36" y1="${y}" x2="62" y2="${y}" stroke="#3d5f82" stroke-width="1"/>`;
    grid += `<text class="td-band" x="58" y="${y - 5}" text-anchor="end">−${d} 层</text>`;
  }
  /* 未来到期线：只数排期里真实的条数，不是水位预测 */
  const t1 = addDaysKey(today, 1), t3 = addDaysKey(today, 3);
  const n1 = data.all.filter(r => r.next && r.next > today && r.next <= t1).length;
  const n3 = data.all.filter(r => r.next && r.next > t1 && r.next <= t3).length;
  const glint = `M0,${LINE} C240,${LINE - 7} 480,${LINE + 7} 720,${LINE} C960,${LINE - 8} 1200,${LINE + 7} ${W},${LINE - 1}`;
  const shims = [[1112, 489, -.6, 4.6], [1101, 519, -1.8, 4.6], [1114, 552, -3, 4.6], [1094, 598, -.2, 5.8], [1120, 646, -2.4, 4.6], [1103, 702, -4, 6.4], [1131, 726, -1.2, 7]];
  let shimmer = '';
  shims.forEach(([x1, y, dl, du]) => { shimmer += `<line class="td-shim" x1="${x1}" y1="${y}" x2="${x1 + (y < 560 ? 58 : 76)}" y2="${y}" style="animation-delay:${dl}s;animation-duration:${du}s"/>`; });
  return `<div class="td-chartwrap">
   <div class="td-frame">
    <span class="td-corner tl" aria-hidden="true"></span><span class="td-corner tr" aria-hidden="true"></span>
    <span class="td-corner bl" aria-hidden="true"></span><span class="td-corner br" aria-hidden="true"></span>
    <svg class="td-chart" viewBox="${MOB ? '150 120 950 680' : '0 0 1440 800'}" role="img" aria-label="记忆潮汐图：${shown.length} 个考点沉在潮位线下，${data.afloat.length} 个仍记得；月亮、帆船、星点为氛围元素，不携带数据">
     <defs>
      <linearGradient id="tdsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1424"/><stop offset=".62" stop-color="#0e2036"/><stop offset="1" stop-color="#14304c"/></linearGradient>
      <linearGradient id="tdseag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173752"/><stop offset=".45" stop-color="#0e2740"/><stop offset="1" stop-color="#071523"/></linearGradient>
      <linearGradient id="tdshade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#040d1a" stop-opacity="0"/><stop offset="1" stop-color="#020813" stop-opacity=".82"/></linearGradient>
      <linearGradient id="tdawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efd199" stop-opacity="0"/><stop offset="1" stop-color="#efd199" stop-opacity=".07"/></linearGradient>
      <radialGradient id="tdhalo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#dceaff" stop-opacity=".58"/><stop offset=".42" stop-color="#bcd6f4" stop-opacity=".18"/><stop offset="1" stop-color="#bcd6f4" stop-opacity="0"/></radialGradient>
      <linearGradient id="tdmdisk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6faff"/><stop offset="1" stop-color="#c7d7ec"/></linearGradient>
      <linearGradient id="tdrefl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dbe9fb" stop-opacity=".38"/><stop offset="1" stop-color="#dbe9fb" stop-opacity="0"/></linearGradient>
      <radialGradient id="tdlamp" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#c8e4ff" stop-opacity=".72"/><stop offset="1" stop-color="#c8e4ff" stop-opacity="0"/></radialGradient>
      <linearGradient id="tdsurf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a76a4" stop-opacity=".62"/><stop offset=".55" stop-color="#255a86" stop-opacity=".26"/><stop offset="1" stop-color="#173a5a" stop-opacity="0"/></linearGradient>
      <linearGradient id="tdsurf2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173a5a" stop-opacity=".55"/><stop offset="1" stop-color="#0d2440" stop-opacity="0"/></linearGradient>
      <mask id="tdmmask" maskUnits="userSpaceOnUse" x="1086" y="96" width="112" height="112"><rect x="1086" y="96" width="112" height="112" fill="#000"/><circle cx="1140" cy="150" r="46" fill="#fff"/><circle cx="1167" cy="131" r="42" fill="#000"/></mask>
     </defs>
     <rect x="0" y="0" width="${W}" height="356" fill="url(#tdsky)"/>
     <ellipse class="td-soft" cx="280" cy="110" rx="330" ry="170" fill="#1a3f63" opacity=".26"/>
     <ellipse class="td-soft" cx="900" cy="70" rx="380" ry="150" fill="#24506e" opacity=".2"/>
     <rect x="0" y="246" width="${W}" height="110" fill="url(#tdawn)"/>
     ${stars}
     <g class="td-moong">
      <circle cx="1140" cy="150" r="176" fill="url(#tdhalo)"/>
      <ellipse class="td-soft" cx="1140" cy="344" rx="250" ry="52" fill="url(#tdhalo)" opacity=".55"/>
      <circle cx="1140" cy="150" r="46" fill="#c9d9ee" opacity=".1"/>
      <g mask="url(#tdmmask)">
       <circle class="td-moonglow" cx="1140" cy="150" r="46" fill="url(#tdmdisk)"/>
       <circle cx="1140" cy="150" r="46" fill="url(#tdmdisk)"/>
       <circle cx="1121" cy="171" r="6" fill="#b3c7e0" opacity=".42"/>
       <circle cx="1113" cy="151" r="3.2" fill="#b3c7e0" opacity=".34"/>
       <circle cx="1128" cy="184" r="2.4" fill="#b3c7e0" opacity=".3"/>
      </g>
     </g>
     <g class="td-boat" aria-hidden="true">
      <line x1="205" y1="352" x2="205" y2="314" stroke="#16283c" stroke-width="1.6"/>
      <path d="M205,317 L205,347 L183,347 Z" fill="#0b1a2b" stroke="#1d3350" stroke-width=".8"/>
      <path d="M207,323 L207,347 L227,347 Z" fill="#0d1f33"/>
      <path d="M176,350 Q205,362 234,350 L226,346 L184,346 Z" fill="#050d19"/>
      <circle class="td-boatlamp" cx="205" cy="313" r="2" fill="#c8e4ff"/>
     </g>
     <rect x="0" y="356" width="${W}" height="${H - 356}" fill="url(#tdseag)"/>
     ${wbg}
     <g class="td-refl" opacity=".9">
      <ellipse class="td-soft2" cx="1140" cy="486" rx="150" ry="26" fill="#dbe9fb" opacity=".12"/>
      <path class="td-soft2" d="M1116,470 L1164,470 L1224,742 L1056,742 Z" fill="url(#tdrefl)" opacity=".62"/>
      <g stroke="#e6f1ff" stroke-width="2.1" stroke-linecap="round">${shimmer}</g>
     </g>
     <rect x="0" y="${LINE}" width="${W}" height="${H - LINE}" fill="url(#tdshade)" opacity=".55" pointer-events="none"/>
     <g class="td-grid">${grid}</g>
     ${nodes}
     ${wfg}
     <g>
      <path class="td-line" d="${glint}"/>
      <path class="td-line td-linecrisp" d="${glint}"/>
      <path class="td-gline td-glint" d="${glint}"/>
      <text class="td-linelabel" x="170" y="${LINE - 24}">潮位线 = 今天 · ${shortDate(today)}</text>
      <text class="td-linelabel2" x="172" y="${LINE - 7}">线下即进入遗忘区 · 由三个真实信号推出，不是预言</text>
     </g>
     <g class="td-future">
      <path d="M0,424 C260,418 520,430 780,423 C1040,416 1240,428 ${W},422" fill="none" stroke="#7fb6dd" stroke-width="1.1" stroke-dasharray="5 8" opacity=".32"/>
      <path d="M0,372 C300,366 620,378 900,371 C1140,365 1300,376 ${W},370" fill="none" stroke="#7fb6dd" stroke-width="1.1" stroke-dasharray="4 9" opacity=".24"/>
      <text class="td-fline" x="30" y="419">明天 · ${shortDate(t1)} 到期线 —— ${n1} 条在排期</text>
      <text class="td-fline" x="30" y="367">三天内 · ${shortDate(t3)} 到期线 —— ${n3} 条在排期</text>
     </g>
     ${floats}
     <g class="td-rulerG" pointer-events="none">
      <line x1="1362" y1="366" x2="1362" y2="750" stroke="#3d5f82" stroke-width="1.4"/>
      <path d="M1358,746 L1362,758 L1366,746" fill="none" stroke="#3d5f82" stroke-width="1.4"/>
      <text class="td-rcap" x="1362" y="356" text-anchor="middle">潮位尺</text>
      <g stroke="#3d5f82" stroke-width="1.2">
       <line x1="1348" y1="372" x2="1362" y2="372"/>
       <line x1="1348" y1="424" x2="1362" y2="424"/>
       <line x1="1342" y1="${LINE}" x2="1362" y2="${LINE}" stroke="#d7b478" stroke-width="1.8"/>
       <line x1="1348" y1="${gridY(1)}" x2="1362" y2="${gridY(1)}"/>
       <line x1="1348" y1="${gridY(2)}" x2="1362" y2="${gridY(2)}"/>
       <line x1="1348" y1="${gridY(3)}" x2="1362" y2="${gridY(3)}"/>
      </g>
      <text class="td-ruler" x="1338" y="${LINE - 4}" text-anchor="end">今天 · 潮位</text>
      <text class="td-ruler" x="1338" y="420" text-anchor="end">明天到期线</text>
      <text class="td-ruler" x="1338" y="368" text-anchor="end">三天内到期线</text>
      <text class="td-ruler td-ruler-deep" x="1338" y="${gridY(1) - 4}" text-anchor="end">−1 层</text>
      <text class="td-ruler td-ruler-deep" x="1338" y="${gridY(2) - 4}" text-anchor="end">−2 层</text>
      <text class="td-ruler td-ruler-deep" x="1338" y="${gridY(3) - 4}" text-anchor="end">−3 层</text>
      <text class="td-ruler td-ruler-deep" x="1338" y="754" text-anchor="end">深渊</text>
     </g>
     <text class="td-zone" x="24" y="396">潮位线以上 · 仍记得</text>
     <text class="td-zone" x="24" y="500">潮位线以下 · 越深越模糊</text>
     <text class="td-annot" x="${MOB ? 625 : W / 2}" y="${H - 12}" text-anchor="middle">${MOB ? '月亮 / 帆船 / 星点为氛围元素，不携带数据' : '月亮 / 帆船 / 星点为氛围元素，不携带数据；每个数据点均有注记（可用上方开关）'}</text>
    </svg>
   </div>
   <ul class="td-legend" aria-label="信号图例">
    <li><svg width="18" height="10" aria-hidden="true"><line x1="0" y1="5" x2="18" y2="5" stroke="#bfe0f5" stroke-width="2"/></svg><span><b>实亮线</b> = 今天潮位</span></li>
    <li><svg width="18" height="10" aria-hidden="true"><line x1="0" y1="5" x2="18" y2="5" stroke="#7fb6dd" stroke-dasharray="4 3"/></svg><span><b>虚线</b> = 明天 / 三天内到期线条数（真实排期，不是水位预测）</span></li>
    <li><svg width="18" height="12" aria-hidden="true"><text x="0" y="10" font-size="11" fill="#dce9f7" font-family="KaiTi,STKaiti,serif">字</text></svg><span><b>水下手写字</b> = 沉没考点，深度与模糊 = 信号强度</span></li>
    <li><svg width="18" height="12" aria-hidden="true"><line x1="0" y1="3" x2="18" y2="3" stroke="#5d84ab" stroke-dasharray="2 3"/><line x1="0" y1="9" x2="18" y2="9" stroke="#5d84ab" stroke-dasharray="2 3"/></svg><span><b>深度网格</b> = −1 / −2 / −3 层刻度（考点落在线上）</span></li>
    <li><svg width="14" height="12" aria-hidden="true"><circle cx="7" cy="6" r="4" fill="#c8e4ff"/></svg><span><b>浮标灯</b> = 仍记得 · 桅高 = 距到期天数</span></li>
    <li><svg width="14" height="12" aria-hidden="true"><circle cx="7" cy="6" r="5" fill="none" stroke="#efd199" stroke-width="1.3"/><text x="7" y="9.5" text-anchor="middle" font-size="7" fill="#efd199">✓</text></svg><span><b>金色印章</b> = 已排进今日</span></li>
   </ul>
   ${data.sunken.length > drawn ? `<p class="dim td-folded">按深度还有 ${data.sunken.length - drawn} 个未画出（每层只排一列，避免压字），退潮计划始终取最深的三个。</p>` : ''}
  </div>`;
}
function tidePlan(plan, today) {
  if (!plan.length) return '<p class="td-calm dim">今夜没有会沉的东西——全部考点都在潮位线上。</p>';
  const doneN = plan.filter(r => r.scheduled).length;
  return `<section class="td-salvage" aria-label="退潮计划 · 今晚先捞哪三个">
   <div class="td-ebbhead"><h3>退潮计划 · 今晚先捞哪三个</h3><span class="td-ebbsub">按沉没深度取前三 —— 点一个，就排进「复习计划 → 今日任务」置顶，明早退潮前它们该在船上。</span></div>
   <div class="td-picks">${plan.map((r, i) => `<div class="td-pick${r.scheduled ? ' done' : ''}">
    <span class="td-pk">PICK 0${i + 1}</span>
    <b>${h(r.p.title)}</b>
    <span class="td-ps">${h(r.c.name)} · ${h(r.sig)} · 沉 ${r.depth} 层</span>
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
/* 断点跨越时重渲染：MOB 的 viewBox 裁切与槽位密度在渲染期定型（同 constellation 的 resize 先例） */
if (typeof window !== 'undefined' && !window.__tideMqBound) {
  window.__tideMqBound = true;
  let wide = !window.matchMedia('(max-width:700px)').matches;
  window.addEventListener('resize', () => {
    const w = !window.matchMedia('(max-width:700px)').matches;
    if (w !== wide) { wide = w; if (document.getElementById('tidemap')) render(false); }
  });
}
