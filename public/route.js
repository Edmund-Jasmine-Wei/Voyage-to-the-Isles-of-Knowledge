'use strict';
/* 知识航线卡（样稿 33）：导出带确认闸门，导入逐站三选一，全程本地。
   双通道 = .zyroute 文件 + 可复制文本（不做二维码：容量装不下就是假装）。 */
let routeState = null;   // {tid, gate:{a,b,c}}
let routeImport = null;  // {payload, choices}
function routeSourceName(f) {
  const c = getCourse(f.courseId);
  const s = c?.sources.find(x => x.id === f.sourceId);
  return s?.name || '资料';
}
function routeStations(t) {
  return threadMembers(t).map((m, i) => ({
    i: i + 1, quote: m.f.quote, source: routeSourceName(m.f),
    page: m.f.page, pageLabel: fragmentPage(m.f), role: m.role || '', why: m.why || '',
  }));
}
function routePayload(t, author) {
  const why = threadMembers(t).map(m => m.why).filter(Boolean).join(' / ') || t.note || '';
  return {
    v: 1, claim: t.claim || t.title, why, author: author || '',
    stations: routeStations(t).slice(0, 20).map(s => ({
      quote: String(s.quote).slice(0, 500), source: s.source, page: s.page,
      role: s.role || undefined, why: s.why || undefined,
    })),
    exportedAt: Date.now(),
  };
}
function routeGateOk(g) { return !!(g && g.a && g.b); }
function routeText(p) {
  const lines = [`知屿行舟 · 知识航线卡`, `主张：${p.claim}`, p.why ? `连线理由：${p.why}` : ''];
  p.stations.forEach((s, i) => lines.push(`${i + 1}. ${s.quote}（${s.source} · 第 ${s.page + 1} 页${s.role ? ' · ' + s.role : ''}）`));
  lines.push(p.author ? `作者：${p.author}` : '作者：（未署名）');
  lines.push('导出物只含引文与页码，不含原文文件、笔记与学习记录。');
  return lines.filter(Boolean).join('\n');
}
function routeMapSVG(stations) {
  const n = Math.max(stations.length, 1);
  const w = 640, h = 120, pad = 40;
  const pts = stations.map((s, i) => [pad + i * ((w - pad * 2) / Math.max(n - 1, 1)), h / 2]);
  let lines = '';
  for (let i = 0; i < n - 1; i++) {
    lines += `<line x1="${pts[i][0]}" y1="${pts[i][1]}" x2="${pts[i + 1][0]}" y2="${pts[i + 1][1]}" stroke="#145867" stroke-width="1.6"/>`;
  }
  for (let i = 0; i < n - 1; i++) {
    if (sharedBigram(stations[i].quote, stations[i + 1].quote)) {
      lines += `<path d="M${pts[i][0]} ${pts[i][1] - 26} Q ${(pts[i][0] + pts[i + 1][0]) / 2} ${h / 2 - 52} ${pts[i + 1][0]} ${pts[i + 1][1] - 26}" fill="none" stroke="#9e522e" stroke-width="1" stroke-dasharray="3 4"/>`;
    }
  }
  const dots = pts.map((p, i) => `<g><circle cx="${p[0]}" cy="${p[1]}" r="9" fill="#fffef9" stroke="#145867" stroke-width="1.6"/><text x="${p[0]}" y="${p[1] + 3.5}" text-anchor="middle" font-size="10" fill="#145867" font-weight="700">${String(i + 1).padStart(2, '0')}</text></g>`).join('');
  return `<svg class="rc-map" viewBox="0 0 ${w} ${h}" role="img" aria-label="航线图：${n} 站，实线为阅读顺序，虚线为共享词对照">${lines}${dots}</svg>
  <p class="rc-legend">实线＝你排定的阅读顺序 · 虚线＝两站有共同词，仅作对照，非因果</p>`;
}
function openRouteCard(tid) {
  const t = threadById(tid);
  if (!t) return;
  routeState = { tid, gate: { a: false, b: false, c: false } };
  renderRouteCard();
}
function renderRouteCard() {
  const t = threadById(routeState.tid);
  const st = routeStations(t);
  const has = r => st.some(s => s.role === r);
  const payload = routePayload(t, routeState.author ?? state.name ?? '');
  const g = routeState.gate, ok = routeGateOk(g);
  pop('知识航线卡 · 导出预览', `<div class="stack route-view">
   <div class="route-card" id="route-card">
    <div class="rc-eyebrow">知屿行舟 · ROUTE NO.${h(t.id.slice(-4).toUpperCase())} · ${fragmentWhen(Date.now())}</div>
    <h2 class="rc-claim">${h(payload.claim)}</h2>
    ${payload.why ? `<p class="rc-why">连线理由：${h(payload.why)}</p>` : ''}
    ${routeMapSVG(st)}
    <ol class="rc-stations">${st.map(s => `<li><span class="rc-no">${String(s.i).padStart(2, '0')}</span>
      <div><blockquote>${h(s.quote)}</blockquote>
      <div class="rc-src">${h(s.source)} · ${h(s.pageLabel)}${s.role ? ` · <b>${h(s.role)}</b>` : ''}</div>
      ${s.why ? `<div class="rc-swhy">为什么连：${h(s.why)}</div>` : ''}</div></li>`).join('')}</ol>
    <div class="rc-stub">
     <div class="rc-stub-row"><span>作者</span><b>${h(payload.author || '（未署名）')}</b></div>
     <div class="rc-stub-row"><span>角色清单</span><b>${['主张', '连线理由', '逐站出处'].map(k => `✓${k}`).join(' ')}${has('反例') ? ' 反例✓' : ' 反例·未收'}</b></div>
     <div class="rc-stub-row"><span>可挑战</span><b>依据上面三勾，不是一个分数</b></div>
     <p class="rc-boundary">卡里只有引文与页码；对方拿不到你的原文文件、笔记和学习记录。</p>
    </div>
   </div>
   <section class="rc-gate">
    <h3>导出前确认</h3>
    <label class="rc-check"><input type="checkbox" data-gate="a" ${g.a ? 'checked' : ''}><span>${st.length} 句引文已逐句回原文核对</span></label>
    <label class="rc-check"><input type="checkbox" data-gate="b" ${g.b ? 'checked' : ''}><span>卡中没有我的个人信息（署名可在下方清空）</span></label>
    <label class="rc-check"><input type="checkbox" data-gate="c" ${g.c ? 'checked' : ''}><span>我有权分享这些引文</span></label>
    <p class="dim">第三项故意留空也能导出——系统读不出版权，不代你打勾。</p>
    <div class="inline rc-gate-acts">
     <input id="rc-author" maxlength="40" value="${h(payload.author)}" placeholder="署名（可清空）" aria-label="署名">
     <button type="button" class="btn primary" data-do="route-download" ${ok ? '' : 'disabled'}>下载 .zyroute</button>
     <button type="button" class="btn white" data-do="route-copy" ${ok ? '' : 'disabled'}>复制卡文本</button>
     <button type="button" class="btn white" data-do="route-print" ${ok ? '' : 'disabled'}>打印卡</button>
    </div>
    ${ok ? '' : '<p class="dim rc-why-not">先勾前两项，导出才会解锁。</p>'}
   </section>
   <div class="actions">${btn('close', '关闭', '', 'white')}${btn('route-merge', '与另一条航线对比', 'book', 'white')}</div>
  </div>`, 'wide');
}
function routeAuthor() { return ($('#rc-author')?.value ?? state.name ?? '').trim(); }
function routeDownload() {
  const t = threadById(routeState.tid);
  const payload = routePayload(t, routeAuthor());
  const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `zhiyu-route-${t.id.slice(-6)}.zyroute`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  notify('航线卡文件已下载。对方导入时只会看到引文与页码。');
}
function routeCopy() {
  const t = threadById(routeState.tid);
  const text = routeText(routePayload(t, routeAuthor()));
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => notify('卡文本已复制。'), () => notify('复制失败，可改用下载。', 5000));
  } else notify('此环境不支持复制，请改用下载。', 5000);
}
// ---------------- 导入 ----------------
function routeValidate(raw) {
  let p;
  try { p = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return { error: '不是合法的 JSON 文件。' }; }
  if (!p || p.v !== 1) return { error: '不是 v1 航线卡。' };
  if (typeof p.claim !== 'string' || !p.claim.trim()) return { error: '卡里没有主张。' };
  if (!Array.isArray(p.stations) || !p.stations.length) return { error: '卡里一个站都没有。' };
  if (p.stations.length > 20) return { error: '站数超过 20，先让对方拆卡。' };
  const stations = p.stations.map(s => ({
    quote: String(s.quote || '').slice(0, 500).trim(),
    source: String(s.source || '外部资料'), page: Number.isFinite(s.page) ? s.page : 0,
    role: typeof s.role === 'string' ? s.role : '',
  })).filter(s => s.quote);
  if (!stations.length) return { error: '站里都没有引文。' };
  return { payload: { claim: String(p.claim).slice(0, 200), why: String(p.why || '').slice(0, 500), author: String(p.author || ''), stations } };
}
/** 共享双字词计数：≥2 个才算"文本相似候选"，单字面重合太廉价不做候选。 */
function routeShared(q, quote) {
  const seen = new Set();
  let n = 0;
  for (let i = 0; i < quote.length - 1; i++) {
    const g = quote.slice(i, i + 2);
    if (!seen.has(g) && /^[\u4e00-\u9fa5]{2}$/.test(g) && q.includes(g)) { seen.add(g); n++; }
  }
  return n;
}
/** 全扫消费者前置：摘要启动不带页面正文，先补齐全部资料原文（已缓存则瞬时返回，不打扰）。 */
async function routeLoadText() {
  let told = false;
  const { failed } = await ensureAllText(() => { if (!told) { told = true; notify('正在装载资料…', 8000); } });
  if (failed) notify(`${failed} 份资料装载失败，其原文暂不参与比对。`, 6000);
}
function routeFindLocal(quote) {
  // 先扫完全部原文找精确命中；相似句候选只留一个，避免前面的候选页遮住后面的精确页。
  let cand = null;
  for (const c of state.courses || []) {
    for (const s of c.sources || []) {
      for (let pi = 0; pi < (s.pages || []).length; pi++) {
        const text = String(s.pages[pi].text || '');
        if (text.includes(quote)) return { exact: true, courseId: c.id, sourceId: s.id, page: pi, sentence: quote };
        if (!cand) {
          for (const sent of prismSplit(text)) {
            const q = sent.trim();
            if (q.length >= 6 && q !== quote && routeShared(q, quote) >= 2) {
              cand = { exact: false, courseId: c.id, sourceId: s.id, page: pi, sentence: q };
              break;
            }
          }
        }
      }
    }
  }
  return cand;
}
function openRouteImport() {
  routeImport = { payload: null, choices: {} };
  pop('导入航线', `<div class="stack route-view">
   <p class="dim">粘贴 .zyroute 内容，或选择文件。导入不会替你改写：每一站由你决定替换、保留外部或跳过。</p>
   <textarea id="rc-import" rows="6" placeholder='{"v":1,"claim":"…","stations":[…]}' aria-label="航线卡 JSON"></textarea>
   <input type="file" id="rc-file" accept=".zyroute,.json,application/json">
   <div class="actions">${btn('route-parse', '解析', 'search')}<button type="button" class="btn white" data-do="close">取消</button></div>
  </div>`, 'wide');
  const file = $('#rc-file');
  if (file?.addEventListener) file.addEventListener('change', () => {
    const f = file.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => { const ta = $('#rc-import'); if (ta) ta.value = String(reader.result || ''); };
    reader.readAsText(f);
  });
}
function routeParse() {
  const raw = $('#rc-import')?.value || '';
  const res = routeValidate(raw);
  if (res.error) { notify(res.error, 5000); return; }
  routeImport = { payload: res.payload, choices: {} };
  renderRouteImport();
}
async function renderRouteImport() {
  await routeLoadText();
  const p = routeImport.payload;
  const rows = p.stations.map((s, i) => {
    const local = routeFindLocal(s.quote);
    const ch = routeImport.choices[i];
    return `<div class="rc-imp-row">
     <span class="rc-no">${String(i + 1).padStart(2, '0')}</span>
     <div class="rc-imp-main">
      <blockquote>${h(s.quote)}</blockquote>
      <div class="rc-src">卡上出处：${h(s.source)} · 第 ${s.page + 1} 页</div>
      ${local ? (local.exact
        ? `<div class="rc-imp-cand exact">本机原文里有这句（${h(routeSrcLabel(local))}）<button type="button" class="btn white small" data-do="route-choose" data-i="${i}" data-mode="exact">用我资料里的这句</button></div>`
        : `<div class="rc-imp-cand">文本相似候选，不是判定：「${h(local.sentence)}」（${h(routeSrcLabel(local))}）<button type="button" class="btn white small" data-do="route-choose" data-i="${i}" data-mode="cand">用候选句替换</button></div>`)
        : '<div class="rc-imp-cand dim">本机资料里没有相似句。</div>'}
      ${ch ? `<div class="rc-imp-picked">已选：${{ exact: '用本机原文', cand: '用候选句', external: '保留外部引文', skip: '跳过此站' }[ch.mode]}</div>` : ''}
     </div>
     <div class="rc-imp-side">
      <button type="button" class="btn white small" data-do="route-choose" data-i="${i}" data-mode="external">保留外部</button>
      <button type="button" class="btn white small" data-do="route-choose" data-i="${i}" data-mode="skip">跳过</button>
     </div>
    </div>`;
  }).join('');
  pop('导入航线 · 逐站确认', `<div class="stack route-view">
   <h3 class="rc-imp-claim">${h(p.claim)}</h3>
   ${p.why ? `<p class="dim">卡上连线理由：${h(p.why)}</p>` : ''}
   ${rows}
   <div class="actions">${btn('route-build', '按以上选择建线索', 'check')}<button type="button" class="btn white" data-do="close">取消</button></div>
  </div>`, 'wide');
}
function routeSrcLabel(local) {
  const c = getCourse(local.courseId);
  const s = c?.sources.find(x => x.id === local.sourceId);
  return `${s?.name || '资料'} · 第 ${local.page + 1} 页`;
}
async function routeBuild() {
  await routeLoadText();
  const p = routeImport.payload;
  const members = [], noteLines = [`导入自 ${p.author || '外部'} 的航线卡（${fragmentWhen(Date.now())}）`];
  for (let i = 0; i < p.stations.length; i++) {
    const s = p.stations[i], ch = routeImport.choices[i];
    if (!ch || ch.mode === 'skip') { noteLines.push(`跳过：${s.quote}`); continue; }
    if (ch.mode === 'external') { noteLines.push(`外部引文：${s.quote}（${s.source} · 第 ${s.page + 1} 页）`); continue; }
    const local = routeFindLocal(s.quote);
    if (!local || (ch.mode === 'exact' && !local.exact) || (ch.mode === 'cand' && local.exact === undefined)) continue;
    const quote = ch.mode === 'exact' ? local.sentence : local.sentence;
    try {
      const fbody = { courseId: local.courseId, sourceId: local.sourceId, page: local.page, quote };
      const f = await apiWrite('POST', '/api/fragments', fbody, () => ({ id: uid(), ...fbody, created: Date.now(), note: '', tags: [] })); // 航线导入的建碎片离线也入队（D4）
      members.push({ id: f.id, role: '', why: ch.mode === 'cand' ? `航线卡候选替换：原句「${s.quote.slice(0, 40)}…」由我确认` : '航线卡导入：本机原文同句' });
      state.fragments = [...(state.fragments || []), f];
    } catch (e) { noteLines.push(`未能导入：${s.quote}（${e.message || ''}）`); }
  }
  if (!members.length) { notify('没有可成为成员的站——全部保留外部或跳过了。可先建空线索再手动补。', 6000); }
  try {
    const tbody = {
      title: p.claim.slice(0, 40), claim: p.claim, note: noteLines.join('\n'),
      fragmentIds: members,
    };
    const saved = await apiWrite('POST', '/api/threads', tbody, () => ({ id: uid(), ...tbody, created: Date.now(), updated: Date.now(), debates: [], open: [] }));
    state.threads = [saved, ...(state.threads || [])];
    routeImport = null;
    closeModal(); render(false);
    notify(`航线已导入为新线索「${saved.title}」。外部与跳过的站都在说明里。`);
    openThread(saved.id);
  } catch (e) { notify(e.message || '建线索失败。', 5000); }
}
// ---------------- 航线合并对比（样稿 33 状态③） ----------------
// 对齐只是文本层面的候选：同名并排、相似标注、缺站留白。每一步都由人点头才写库。
let routeMerge = null; // {tid, mode:'thread'|'paste', theirName, rows, picked}

/** 站名键：引文前 12 字，去空白与标点后的归一化串。 */
function routeNormKey(quote) {
  return String(quote || '').replace(/[\p{P}\p{S}\s]/gu, '').slice(0, 12);
}
/** 第一个不同字的下标；两句相同返回 -1。 */
function routeFirstDiff(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : n;
}
/** 差异位置前后各 6 字，用 │ 标出分歧点——不写相似度百分比。 */
function routeCtx(s, i) {
  const pre = s.slice(Math.max(0, i - 6), i), post = s.slice(i, i + 6);
  return (i > 6 ? '…' : '') + pre + '│' + post + (i + 6 < s.length ? '…' : '');
}
function routeSameNote(m, t) {
  if (m.quote === t.quote) {
    return (m.source === t.source && m.page === t.page) ? '同句 · 同出处' : '同句 · 出处不同';
  }
  const i = routeFirstDiff(m.quote, t.quote);
  const parts = [`措辞不同 · 核对：第 ${i + 1} 字起，我「${routeCtx(m.quote, i)}」／对方「${routeCtx(t.quote, i)}」`];
  if (m.source !== t.source || m.page !== t.page) parts.push('出处也不同');
  return parts.join('；');
}
/** 纯函数：把两条航线按站名对齐成矩阵行。kind: same|similar|only-mine|only-theirs */
function routeAlign(mine, theirs) {
  const rows = [], taken = new Set();
  for (const m of mine) {
    const key = routeNormKey(m.quote);
    let hit = -1, best = 0, exact = false;
    for (let j = 0; j < theirs.length; j++) {
      if (taken.has(j)) continue;
      if (routeNormKey(theirs[j].quote) === key) { hit = j; exact = true; break; }
      const sc = routeShared(m.quote, theirs[j].quote);
      if (sc >= 2 && sc > best) { hit = j; best = sc; }
    }
    if (hit >= 0) {
      taken.add(hit);
      const t = theirs[hit];
      rows.push(exact
        ? { mine: m, theirs: t, kind: 'same', note: routeSameNote(m, t) }
        : { mine: m, theirs: t, kind: 'similar', note: '文本相似候选 · 逐站由你确认' });
    } else {
      rows.push({ mine: m, theirs: null, kind: 'only-mine', note: '对方缺这一站' });
    }
  }
  theirs.forEach((t, j) => { if (!taken.has(j)) rows.push({ mine: null, theirs: t, kind: 'only-theirs', note: '我缺这一站' }); });
  return rows;
}
function openRouteMerge(tid) {
  const t = threadById(tid);
  if (!t) { notify('先打开一条线索，再找对比对象。', 5000); return; }
  routeMerge = { tid, mode: 'thread', rows: null, picked: {} };
  renderRouteMergePick();
}
function routeOthers(tid) { return (state.threads || []).filter(x => x.id !== tid); }
function renderRouteMergePick() {
  const others = routeOthers(routeMerge.tid);
  const opts = others.map(x => `<option value="${h(x.id)}">${h(x.title || '（无标题）')} · ${threadMembers(x).length} 站</option>`).join('');
  const paste = routeMerge.mode === 'paste';
  pop('航线合并 · 选择对比对象', `<div class="stack route-view rm-view">
   <p class="dim">与你自己的另一条航线（或对方发来的 .zyroute）逐站对齐。对比全在本机进行，不上传任何内容。</p>
   ${paste
    ? `<textarea id="rm-paste" rows="6" placeholder='{"v":1,"claim":"…","stations":[…]}' aria-label="对方 .zyroute 内容"></textarea>
       <div class="actions">${btn('route-merge-go', '解析并对比', 'search')}${btn('route-merge-mode', '改选我的线索', '', 'white')}</div>`
    : others.length
      ? `<div class="inline rm-pick">
          <select id="rm-target" aria-label="选择另一条线索">${opts}</select>
          <button type="button" class="btn primary" data-do="route-merge-go">开始对比</button>
          <button type="button" class="btn white" data-do="route-merge-mode">粘贴 .zyroute</button>
        </div>`
      : `<p class="dim">你还没有第二条线索。可以让对方把航线卡（.zyroute）发过来，切到粘贴模式对比。</p>
         <div class="actions">${btn('route-merge-mode', '粘贴 .zyroute', 'search', 'white')}</div>`}
   <div class="actions">${btn('close', '取消', '', 'white')}</div>
  </div>`, 'wide');
}
function routeMergeGo(rawOverride) {
  const m = routeMerge;
  const t = threadById(m.tid);
  if (!t) return;
  let theirs = null, theirName = '';
  if (m.mode === 'paste') {
    const res = routeValidate(rawOverride ?? $('#rm-paste')?.value ?? '');
    if (res.error) { notify(res.error, 5000); return; }
    theirs = res.payload.stations.map(s => ({ ...s, pageLabel: `第 ${s.page + 1} 页` }));
    theirName = res.payload.author || '外部航线卡';
    m.payload = res.payload;
  } else {
    const other = threadById($('#rm-target')?.value);
    if (!other) { notify('先选择另一条线索。', 4000); return; }
    theirs = routeStations(other);
    theirName = other.title || '另一条线索';
  }
  if (!theirs.length) { notify('对方那条线一个站都没有，没有可对比的内容。', 5000); return; }
  m.theirName = theirName;
  m.rows = routeAlign(routeStations(t), theirs);
  m.picked = {};
  renderRouteMerge();
}
function renderRouteMerge() {
  const m = routeMerge;
  const t = threadById(m.tid);
  const done = Object.keys(m.picked).length;
  const cell = (s, voidText) => s
    ? `<div class="rm-cell"><blockquote>${h(s.quote)}</blockquote><span class="rm-pag">${h(s.source)} · ${h(s.pageLabel || `第 ${Number(s.page) + 1} 页`)}</span></div>`
    : `<div class="rm-cell rm-void">${voidText}</div>`;
  const rows = m.rows.map((r, i) => {
    const p = m.picked[i];
    const cut = r.note.indexOf('：');
    const chip = cut >= 0 ? r.note.slice(0, cut) : r.note;
    const detail = cut >= 0 ? r.note.slice(cut + 1) : '';
    const chipCls = { same: 'rm-ok', similar: 'rm-cand', 'only-mine': 'rm-mine', 'only-theirs': 'rm-miss' }[r.kind];
    const acts = p
      ? `<span class="rm-seal">${{ take: '已并入', keep: '已保留我方', skip: '已跳过' }[p.mode]}${p.mode === 'take' ? (p.wrote === 'note' ? '（写入说明）' : '（建了碎片）') : ''}</span>`
      : `${r.theirs ? `<button type="button" class="btn white small" data-do="route-merge-take" data-i="${i}">并入对方这站</button>` : ''}
         ${r.mine ? `<button type="button" class="btn white small" data-do="route-merge-keep" data-i="${i}">保留我方</button>` : ''}
         <button type="button" class="btn white small" data-do="route-merge-skip" data-i="${i}">跳过</button>`;
    return `<div class="rm-row ${p ? 'rm-done' : ''}">
     ${cell(r.mine, '你的航线尚未收这一站。')}
     <div class="rm-mid"><span class="rm-chip ${chipCls}">${h(chip)}</span>${detail ? `<p class="rm-detail">${h(detail)}</p>` : ''}</div>
     ${cell(r.theirs, '对方的卡上没有这一站。TA 的资料里读过什么，这张卡看不到，也不替你猜。')}
     <div class="rm-acts">${acts}</div>
    </div>`;
  }).join('');
  pop('航线合并 · 逐站确认', `<div class="stack route-view rm-view">
   <div class="rm-head">
    <div class="rm-side">我方 · ${h(t.title || '（无标题）')}<small>${routeStations(t).length} 站</small></div>
    <span class="rm-x">×</span>
    <div class="rm-side r">对方 · ${h(m.theirName)}<small>${m.rows.filter(r => r.theirs).length} 站</small></div>
   </div>
   <div class="rm-matrix">${rows}</div>
   <p class="rm-honest">对齐按站名文本匹配得出，是<b>候选</b>，逐站由你确认；合并不会替你补写引文，并入时最多留一句来源草稿，连线理由要你自己写。<span class="dim">已处理 ${done} / ${m.rows.length} 行。</span></p>
   <div class="actions">${btn('route-merge-back', '换对比对象', '', 'white')}${btn('close', '完成', '', 'white')}</div>
  </div>`, 'wide');
}
async function routeMergeTake(i) {
  const m = routeMerge;
  const row = m.rows && m.rows[i];
  if (!row || !row.theirs || m.picked[i]) return;
  const t = threadById(m.tid);
  if (!t) return;
  const s = row.theirs;
  await routeLoadText();
  const local = routeFindLocal(s.quote);
  try {
    if (local && local.exact) {
      const fbody = { courseId: local.courseId, sourceId: local.sourceId, page: local.page, quote: local.sentence };
      const f = await apiWrite('POST', '/api/fragments', fbody, () => ({ id: uid(), ...fbody, created: Date.now(), note: '', tags: [] }));
      const members = threadMembers(t).map(({ id, role, why }) => ({ id, role, why })).concat([{ id: f.id, role: '', why: `航线合并：来自${m.theirName}` }]);
      const saved = await apiWrite('PATCH', '/api/threads/' + t.id, offlineSnapshot && t.updated != null ? { fragmentIds: members, base: { updated: t.updated } } : { fragmentIds: members }, () => ({ ...t, fragmentIds: members, updated: Date.now() }));
      state.threads = (state.threads || []).map(x => x.id === saved.id ? saved : x);
      state.fragments = [...(state.fragments || []), f];
      m.picked[i] = { mode: 'take', wrote: 'fragment' };
      notify('对方这句在本机原文精确命中——已建碎片并挂进线索。理由是草稿，记得改成你的人话。', 6000);
    } else {
      const line = `外部引文（航线合并，来自${m.theirName}）：${s.quote}（${s.source} · 第 ${s.page + 1} 页）`;
      const note = [(t.note || '').trim(), line].filter(Boolean).join('\n');
      const saved = await apiWrite('PATCH', '/api/threads/' + t.id, offlineSnapshot && t.updated != null ? { note, base: { updated: t.updated } } : { note }, () => ({ ...t, note, updated: Date.now() }));
      state.threads = (state.threads || []).map(x => x.id === saved.id ? saved : x);
      m.picked[i] = { mode: 'take', wrote: 'note' };
      notify('本机原文没有精确命中——没有替你建碎片，已把这条外部引文原样写进线索说明。', 6000);
    }
    renderRouteMerge();
  } catch (e) { notify(e.message || '并入失败。', 5000); }
}
function routeMergeMark(i, mode) {
  if (!routeMerge || !routeMerge.rows || routeMerge.picked[i]) return;
  routeMerge.picked[i] = { mode };
  renderRouteMerge();
}
if (typeof document !== 'undefined') {
  // 线索详情弹窗动作区注入同款对比入口：锚点是 fragments.js 生成的 route-open 按钮，
  // 不动 fragments.js 本体；无真实 DOM 的环境（测试）里静默跳过。
  const origPop = pop;
  pop = function (title, html, cls) {
    origPop(title, html, cls);
    try {
      const anchor = modal.querySelector('.claim-actions [data-do="route-open"]');
      if (anchor && !modal.querySelector('[data-do="route-merge"]') && typeof state !== 'undefined' && state) {
        anchor.insertAdjacentHTML('afterend', btn('route-merge', '与另一条航线对比', 'book', 'white small', `data-t="${h(anchor.dataset.t || '')}"`));
      }
    } catch (e) { /* 桩 DOM 没有 querySelector，忽略 */ }
  };
  document.addEventListener('change', e => {
    const g = e.target.closest ? e.target.closest('[data-gate]') : null;
    if (!g || !routeState) return;
    routeState.author = routeAuthor();
    routeState.gate[g.dataset.gate] = g.checked;
    renderRouteCard();
  });
  // app.js 的大 switch 没有 route-merge 分支（也不许动它），合并相关的动作在本文件自接线。
  document.addEventListener('click', e => {
    const el = e.target.closest ? e.target.closest('button[data-do]') : null;
    if (!el || el.disabled) return;
    const d = el.dataset, act = d.do;
    if (act === 'route-merge') return openRouteMerge(d.t || routeState?.tid);
    if (!routeMerge) return;
    if (act === 'route-merge-mode') { routeMerge.mode = routeMerge.mode === 'paste' ? 'thread' : 'paste'; return renderRouteMergePick(); }
    if (act === 'route-merge-go') return routeMergeGo();
    if (act === 'route-merge-back') { routeMerge.rows = null; return renderRouteMergePick(); }
    if (!routeMerge.rows) return;
    const i = Number(d.i);
    if (act === 'route-merge-take') return routeMergeTake(i);
    if (act === 'route-merge-keep') return routeMergeMark(i, 'keep');
    if (act === 'route-merge-skip') return routeMergeMark(i, 'skip');
  });
}
