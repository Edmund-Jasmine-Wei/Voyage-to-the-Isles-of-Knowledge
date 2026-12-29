'use strict';
/* 记忆潮汐 · 艾宾浩斯版：保持率 R = e^(−t/S)。
   t = 距上次练习天数（track.day / 日期形 last）；S = 记忆强度（天）：
   每答对一次翻倍（封顶 30 天），每答错一次减半（封底 0.5 天）。
   沉没线 = 保持率 60%；到期（next ≤ 今天）一律沉。模型估算，不是测量，不预测分数。
   呈现：衰减曲线画成浪——横轴天数、纵轴保持率；60% 安全线是会动的浪脊；
   考点骑在自己的衰减位置上，线下的字被水吞（越深越糊），线上的灯还亮。
   右侧大号播报面板负责"今晚先捞谁"，图里小字只是注记（可关）。
   播报下方是"浮出水面"榜（tide-surfacing）：近两天亲手答对、保持率估算回到 80% 浮出线
   以上且未到期的考点在此庆祝——同一 ebb() 输出、同一公式，与沉没带互斥，零新写。 */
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
      const sig = (due ? t('到期') : e.R < TIDE_SAFE ? t('遗忘中') : t('记得')) +
        t(' · 保持 {p}% · {n} 天未练',{p:Math.round(e.R * 100),n:e.t}) + ((Number(tr.miss) || 0) ? t(' · 答错 ×{n}',{n:tr.miss}) : '');
      rows.push({ p, c, due, miss: Number(tr.miss) || 0, stale: e.t, depth, sig, R: e.R, t: e.t, S: e.S,
        correct: Number(tr.correct) || 0,
        scheduled: tr.next === today, last: e.lastDay, next: tr.next || '' });
    }
  }
  const sunken = rows.filter(r => r.depth >= 1).sort((a, b) => a.R - b.R || (b.due ? 1 : 0) - (a.due ? 1 : 0));
  /* 浮出带：近两天亲手答对、R≥0.8（高于 60% 沉没线，留滞后带防榜单振荡）、且未到期。
     到期项留在沉没带待捞，练完排期推进后自然浮出——两榜互斥，同一考点不既催又恭喜。
     日期用字符串精确匹配今/昨，防未来脏日期借 t=max(0,…) 混入。 */
  const yest = addDaysKey(today, -1);
  const surfaced = rows.filter(r => r.R >= 0.8 && r.correct >= 1 && !r.due && (r.last === today || r.last === yest))
    .sort((a, b) => b.R - a.R || a.t - b.t);
  return { tracked, sunken, afloat: rows.filter(r => r.depth < 1).sort((a, b) => b.R - a.R), surfaced, all: rows };
}
function tideBroadcast(data, today) {
  const n = data.sunken.length;
  const top = data.sunken.slice(0, 3);
  return `<aside class="td-cast" aria-label="${h(t('潮汐播报'))}">
   <p class="td-cast-kick">TIDE BROADCAST · ${shortDate(today)}</p>
   <p class="td-cast-big"><b>${n}</b><span>${h(t('个考点'))}<br>${h(t('正在沉到'))}<br>${h(t('60% 以下'))}</span></p>
   <p class="td-cast-sub">${n ? h(t('按艾宾浩斯曲线，今晚不捞，明早更深。')) : h(t('今夜海面平静——没有低于 60% 的考点。'))}</p>
   ${top.length ? `<ol class="td-cast-list">${top.map((r, i) => `<li>
     <span class="td-cast-no">0${i + 1}</span>
     <span class="td-cast-body"><b>${h(r.p.title)}</b>
      <span class="td-cast-meta">${h(t('保持'))} <em class="${r.R < 0.2 ? 'deep' : ''}">${Math.round(r.R * 100)}%</em> · ${h(t('{n} 天未练',{n:r.t}))}${r.due ? ` · ${h(t('已到期'))}` : ''}</span></span>
     ${r.scheduled ? `<span class="td-stamp">${h(t('已捞 ✓'))}</span>`
      : `<button type="button" class="td-cast-btn" data-do="tide-schedule" data-c="${h(r.c.id)}" data-p="${h(r.p.id)}">${h(t('捞'))}</button>`}
    </li>`).join('')}</ol>` : ''}
   <p class="td-cast-model">${h(t('模型：'))}R = e<sup>−t/S</sup>${h(t('（艾宾浩斯）。t=距上次练习天数；S=记忆强度：答对一次翻倍（封顶30天）、答错一次减半（封底0.5天）。'))}<b>${h(t('估算，不是测量；不预测分数。'))}</b></p>
  </aside>`;
}
/* 浮出水面榜：镜像沉没带构图，金色向上。数据全部来自 tideSignals 的派生行，零新写。 */
function tideSurfacing(data, today) {
  const list = data.surfaced || [];
  const top = list.slice(0, 6);
  return `<section class="td-surface" aria-label="${h(t('浮出水面时刻'))}">
   <p class="td-surf-kick">SURFACED · ${h(t('浮出水面时刻'))}</p>
   <h3>${h(t('浮出水面'))}<span class="td-surf-sub">${h(t('近两天亲手答对、保持率估算回到 80% 浮出线以上'))}${list.length ? ` · ${h(t('共 {n} 个',{n:list.length}))}` : ''}</span></h3>
   ${top.length ? `<ul class="td-surf-list">${top.map(r => `<li class="td-surf-row">
     <span class="td-surf-bub" aria-hidden="true"></span>
     <button type="button" class="td-surf-go" data-do="jump-point" data-c="${h(r.c.id)}" data-p="${h(r.p.id)}">
      <b>${h(r.p.title)}</b>
      <span class="td-surf-meta">${h(r.c.name)} · ${r.last === today ? h(t('今天刚练过，已稳在安全线上')) : h(t('已稳在安全线上 {n} 天',{n:r.t}))} · ${h(t('保持率'))} <em>${Math.round(r.R * 100)}%</em></span>
     </button></li>`).join('')}</ul>
    ${list.length > top.length ? `<p class="td-surf-more">…${h(t('还有 {n} 个',{n:list.length - top.length}))}</p>` : ''}`
    : `<p class="td-surf-empty">${h(t('还没有考点浮上来——先去把沉着的捞一把。'))}</p>`}
   <p class="td-surf-note">${h(t('口径：按同一衰减模型'))} R = e<sup>−t/S</sup> ${h(t('估算，与沉没带同源；只认今昨两天的练习。'))}<b>${h(t('估算，不是测量 · 不打分不预测。'))}</b></p>
  </section>`;
}
function tideView() {
  const today = dateKey();
  // honest-polish D1：与侧栏徽标 navCount('tide') 同源同口径——示例课的种子记录不是你的战绩，
  // 沉没计数/播报/图/计划一律只算真实课（谓词唯一 c.sample==null，禁第二套判断名）。
  const data = tideSignals(state.courses.filter(c => c.sample == null), today);
  const body = data.tracked === 0
    ? `<div class="td-empty"><p class="td-calm">${h(t('海面平静——还没有复习记录。'))}</p>
       <p class="dim">${h(t('潮汐要等你练过才有浪：每条练习记录都会变成一颗骑在遗忘曲线上的考点。先去练一组。'))}</p>
       ${btn('home', '去资料里练一组', 'flash')}</div>`
    : `<div class="td-duo">${tideChart(data, today)}<div class="td-castcol">${tideBroadcast(data, today)}${tideSurfacing(data, today)}</div></div>${tidePlan(data.sunken.slice(0, 3), today)}`;
  return `<div class="td-page" id="tidemap">
   <header class="td-bar">
    <a class="td-back" href="#plan">${ico('left', 15)}${h(t('返回青灯'))}</a>
    <h1>${h(t('记忆潮汐'))} <span class="td-rev">EBBINGHAUS TIDE · ${h(t('夜航'))}</span></h1>
    <div class="td-tools">
     <button type="button" class="td-toggle" data-do="tide-annot" aria-pressed="${tideAnnotate}">${h(t('信号注记'))} · ${tideAnnotate ? h(t('开')) : h(t('关'))}</button>
     <span class="td-date">${shortDate(today)}</span>
    </div>
   </header>
   <main class="td-main">
    <h2 class="td-h2">${h(t('三天后会丢什么'))}<span class="td-sub">${h(t('退潮前打捞'))}</span></h2>
    <p class="td-rule">${h(t('沉没线 = 保持率 60%；到期（排期≤今天）一律沉 · 本机计算 · 不上传 · 不预测分数'))}</p>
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
     <text class="td-ref" x="${xT(S === 1 ? 3 : S === 4 ? 9 : 22)}" y="${yR(Math.exp(-(S === 1 ? 3 : S === 4 ? 9 : 22) / S)) - 8}" opacity="${op}">S=${S} ${h(t('天'))}</text>`;
  });
  /* 考点：骑在自己的 (t, R) 上；同 t 桶错开 */
  let nodes = '', drawn = 0;
  /* 所有沉没点一律进固定槽位带（两行 × 7 槽）：自由落位在密集数据下必叠，
     曲线与参考浪脊承担"位置"叙事，槽位承担"点名"——保持率仍按深浅排序与着色。 */
  const SL = { cols: MOB ? 4 : 7, x0: 80, y0: SAFE + 86, dy: 52 };
  const dx = (W - 170) / SL.cols;
  const CAP = SL.cols * 2;
  data.sunken.slice(0, CAP).forEach((r, i) => {
    const x = SL.x0 + dx * ((i % SL.cols) + 0.5) + ((Math.floor(i / SL.cols) % 2) * dx) / 2;
    const y = SL.y0 + Math.floor(i / SL.cols) * SL.dy;
    const ML = MOB ? 4 : 5;
    const raw = r.p.title, disp = raw.length > ML ? raw.slice(0, ML - 1) + '…' : raw;
    const op = Math.max(0.95 - r.depth * 0.16, 0.32).toFixed(2);
    const blur = r.depth >= 3 ? ' td-blur2' : r.depth === 2 ? ' td-blur1' : '';
    const kind = r.due ? 'due' : r.miss ? 'miss' : 'old';
    const note = tideAnnotate ? `<text class="td-note td-cap-${kind}" x="${x}" y="${y + 16}" text-anchor="middle">${Math.round(r.R * 100)}% · ${r.t}${h(t('天'))}${r.due ? h(t('·到期')) : ''}</text>` : '';
    const seal = r.scheduled ? `<circle class="td-seal" cx="${x + 38}" cy="${y - 10}" r="7"/><text class="td-sealtxt" x="${x + 38}" y="${y - 6.5}" text-anchor="middle">✓</text>` : '';
    drawn++;
    nodes += `<g class="td-node${r.scheduled ? ' sched' : ''}">
     <g class="td-sunk${blur}" opacity="${op}"><text class="td-sunken td-chip" x="${x}" y="${y}" text-anchor="middle">${h(disp)}</text></g>${note}${seal}</g>`;
  });
  const bandLab = data.sunken.length ? `<text class="td-abyssl" x="${SL.x0}" y="${SAFE + 54}">${h(t('沉没带 · 保持率 < 60% 或到期（按危险度从左到右 · 共 {n} 个）',{n:data.sunken.length}))}</text>
     <path d="M${SL.x0 - 14},${SAFE + 64} L${W - 60},${SAFE + 64}" stroke="#8a6a2f" stroke-width="1" stroke-dasharray="3 6" opacity=".5"/>` : '';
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
  [0, 5, 10, 15, 20, 25, 30].forEach(day => {
    axis += `<line x1="${xT(day)}" y1="${BOT + 8}" x2="${xT(day)}" y2="${BOT + 14}" stroke="#3d5f82"/>
     <text class="td-ax" x="${xT(day)}" y="${BOT + 30}" text-anchor="middle">${day}${h(t('天'))}</text>`;
  });
  [1, 0.8, TIDE_SAFE, 0.4, 0.2, 0].forEach(R => {
    axis += `<text class="td-ay" x="58" y="${yR(R) + 4}" text-anchor="end">${Math.round(R * 100)}%</text>`;
  });
  return `<div class="td-chartwrap">
   <div class="td-frame">
    <span class="td-corner tl" aria-hidden="true"></span><span class="td-corner tr" aria-hidden="true"></span>
    <span class="td-corner bl" aria-hidden="true"></span><span class="td-corner br" aria-hidden="true"></span>
    <svg class="td-chart" viewBox="${MOB ? '40 60 960 640' : '0 0 ' + W + ' ' + H}" role="img" aria-label="${h(t('艾宾浩斯潮汐图：横轴距上次练习天数，纵轴记忆保持率；{drawn} 个考点沉在 60% 安全浪线以下，{afloat} 个仍在线上',{drawn,afloat:data.afloat.length}))}">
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
     <text class="td-zone" x="70" y="${TOP - 34}">${h(t('保持率 100% · 刚练过'))}</text>
     <text class="td-zone" x="70" y="${SAFE + 40}">${h(t('60% 以下 · 遗忘区（水在涨）'))}</text>
     ${refs}
     <rect x="0" y="${SAFE}" width="${W}" height="${H - SAFE}" fill="url(#tdsea)"/>
     <rect x="0" y="${SAFE}" width="${W}" height="${H - SAFE}" fill="url(#tdshade)" opacity=".5"/>
     <path class="td-safewave" d="${safeWave}" fill="none"/>
     <path class="td-safewave2" d="${tideWaveD(SAFE + 3, 4, 340)}" fill="none"/>
     <text class="td-linelabel" x="${W - 70}" y="${SAFE - 12}" text-anchor="end">${h(t('沉没线 = 保持率 60% · 今天 {date}',{date:shortDate(today)}))}</text>
     ${axis}
     ${nodes}
     ${floats}
      ${bandLab}
     <text class="td-annot" x="${W / 2}" y="${H - 8}" text-anchor="middle">${h(t('月亮/星点为氛围元素，不携带数据；每个沉没点都有注记（可关）；虚线浪脊 = 不同记忆强度 S 的理论衰减'))}</text>
    </svg>
   </div>
   ${data.sunken.length > drawn ? `<p class="dim td-folded">${h(t('还有 {n} 个没画出（槽位有限，播报始终取最危险的三个）。',{n:Math.max(data.sunken.length - drawn, 0)}))}</p>` : ''}
  </div>`;
}
function tidePlan(plan, today) {
  if (!plan.length) return `<p class="td-calm dim">${h(t('今夜没有会沉的东西——所有考点都在 60% 安全线以上。'))}</p>`;
  const doneN = plan.filter(r => r.scheduled).length;
  return `<section class="td-salvage" aria-label="${h(t('退潮计划 · 今晚先捞哪三个'))}">
   <div class="td-ebbhead"><h3>${h(t('退潮计划 · 今晚先捞哪三个'))}</h3><span class="td-ebbsub">${h(t('按保持率从低到高取前三 —— 点一个，就排进「复习计划 → 今日任务」置顶。'))}</span></div>
   <div class="td-picks">${plan.map((r, i) => `<div class="td-pick${r.scheduled ? ' done' : ''}">
    <span class="td-pk">PICK 0${i + 1}</span>
    <b>${h(r.p.title)}</b>
    <span class="td-ps">${h(r.c.name)} · ${h(t('保持'))} ${Math.round(r.R * 100)}% · ${h(t('{n} 天未练',{n:r.t}))}${r.due ? ` · ${h(t('已到期'))}` : ''}</span>
    ${r.scheduled ? `<span class="td-stamp">${h(t('已排进今日 ✓'))}</span>`
      : `<button type="button" class="btn primary small" data-do="tide-schedule" data-c="${h(r.c.id)}" data-p="${h(r.p.id)}">${h(t('排进今日 → 复习计划'))}</button>`}
   </div>`).join('')}</div>
   <p class="dim">${h(t('已排 {done} / {total} 项 · 点一个即把它的下次复习排到今天，会出现在「复习计划 · 今日任务」，不打分、不吓唬人。',{done:doneN,total:plan.length}))}</p>
  </section>`;
}
async function tideSchedule(cid, pid) {
  try {
    await apiWrite('POST', '/api/points/' + pid + '/schedule', { day: dateKey() }, {}); // 离线入队，重放按客户端 day 排期（D7 时间口径）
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
