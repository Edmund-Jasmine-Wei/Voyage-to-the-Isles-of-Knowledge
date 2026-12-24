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
  const lines = [`知屿行海 · 知识航线卡`, `主张：${p.claim}`, p.why ? `连线理由：${p.why}` : ''];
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
    <div class="rc-eyebrow">知屿行海 · ROUTE NO.${h(t.id.slice(-4).toUpperCase())} · ${fragmentWhen(Date.now())}</div>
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
   <div class="actions">${btn('close', '关闭', '', 'white')}</div>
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
function routeFindLocal(quote) {
  for (const c of state.courses || []) {
    for (const s of c.sources || []) {
      for (let pi = 0; pi < (s.pages || []).length; pi++) {
        const text = String(s.pages[pi].text || '');
        if (text.includes(quote)) return { exact: true, courseId: c.id, sourceId: s.id, page: pi, sentence: quote };
        for (const sent of prismSplit(text)) {
          const q = sent.trim();
          if (q.length >= 6 && q !== quote && routeShared(q, quote) >= 2) {
            return { exact: false, courseId: c.id, sourceId: s.id, page: pi, sentence: q };
          }
        }
      }
    }
  }
  return null;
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
function renderRouteImport() {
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
      const f = await api('/api/fragments', { courseId: local.courseId, sourceId: local.sourceId, page: local.page, quote });
      members.push({ id: f.id, role: '', why: ch.mode === 'cand' ? `航线卡候选替换：原句「${s.quote.slice(0, 40)}…」由我确认` : '航线卡导入：本机原文同句' });
      state.fragments = [...(state.fragments || []), f];
    } catch (e) { noteLines.push(`未能导入：${s.quote}（${e.message || ''}）`); }
  }
  if (!members.length) { notify('没有可成为成员的站——全部保留外部或跳过了。可先建空线索再手动补。', 6000); }
  try {
    const saved = await api('/api/threads', {
      title: p.claim.slice(0, 40), claim: p.claim, note: noteLines.join('\n'),
      fragmentIds: members,
    });
    state.threads = [saved, ...(state.threads || [])];
    routeImport = null;
    closeModal(); render(false);
    notify(`航线已导入为新线索「${saved.title}」。外部与跳过的站都在说明里。`);
    openThread(saved.id);
  } catch (e) { notify(e.message || '建线索失败。', 5000); }
}
if (typeof document !== 'undefined') {
  document.addEventListener('change', e => {
    const g = e.target.closest ? e.target.closest('[data-gate]') : null;
    if (!g || !routeState) return;
    routeState.author = routeAuthor();
    routeState.gate[g.dataset.gate] = g.checked;
    renderRouteCard();
  });
}
