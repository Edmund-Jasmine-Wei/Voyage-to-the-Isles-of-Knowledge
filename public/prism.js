'use strict';
// 资料棱镜：在本机资料原文里找同一概念的说法并排对照。
// 检索、切句、候选全部本地完成，不调用 AI；判定与并入由人确认。
let prismState = null;
function prismSplit(text) {
  return String(text || '').split(/(?<=[。！？；\n])/u);
}
function sharedBigram(q, term) {
  const T = new Set();
  for (let i = 0; i < term.length - 1; i++) {
    const g = term.slice(i, i + 2);
    if (/^[\u4e00-\u9fa5]{2}$/.test(g)) T.add(g);
  }
  for (let i = 0; i < q.length - 1; i++) {
    const g = q.slice(i, i + 2);
    if (T.has(g)) return g;
  }
  return '';
}
function prismSearch(term) {
  const hits = [], cands = [], scanned = [];
  if (!term || term.trim().length < 2) return { hits, cands, scanned };
  const key = term.trim();
  for (const c of state.courses || []) {
    for (const s of c.sources || []) {
      scanned.push({ courseId: c.id, sourceId: s.id, name: s.name });
      (s.pages || []).forEach((pg, pi) => {
        const seen = new Set();
        for (const raw of prismSplit(pg.text)) {
          const q = raw.trim();
          if (q.length < 6 || seen.has(q)) continue;
          seen.add(q);
          const base = { courseId: c.id, sourceId: s.id, page: pi, quote: q };
          if (q.includes(key)) hits.push(base);
          else {
            const sh = sharedBigram(q, key);
            if (sh) cands.push({ ...base, shared: sh });
          }
        }
      });
    }
  }
  return { hits, cands, scanned };
}
function prismSuggest(t) {
  const counts = new Map();
  const add = s => {
    const t = String(s);
    for (let i = 0; i < t.length - 1; i++) {
      const g = t.slice(i, i + 2);
      if (/^[\u4e00-\u9fa5]{2}$/.test(g)) counts.set(g, (counts.get(g) || 0) + 1);
    }
  };
  add(t.claim || '');
  add(t.title || '');
  threadMembers(t).forEach(m => add(m.f.quote));
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
  return ranked.length ? ranked[0][0] : '';
}
function prismSrcName(hit) {
  const c = getCourse(hit.courseId);
  const s = c?.sources.find(x => x.id === hit.sourceId);
  return `${s?.name || '资料'} · ${s?.pages?.[hit.page]?.label || '第 ' + (hit.page + 1) + ' 页'}`;
}
function prismMark(quote, term) {
  const esc = h(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return h(quote).replace(new RegExp(esc, 'g'), m => `<mark>${m}</mark>`);
}
function prismCard(hit, term, picked) {
  const role = picked[hit.quote] || '';
  const already = (state.fragments || []).some(f => f.sourceId === hit.sourceId && f.quote === hit.quote);
  return `<div class="prism-card${role ? ' picked' : ''}">
   <blockquote class="prism-quote">${prismMark(hit.quote, term)}</blockquote>
   <div class="dim prism-place">${h(prismSrcName(hit))}${already ? ' · 已是碎片' : ''}</div>
   <div class="prism-acts">
    ${['支持', '限制', '反例'].map(r => `<button type="button" class="role-chip${role === r ? ' on' : ''}" data-do="prism-pick" data-q="${h(hit.quote)}" data-r="${r}" aria-pressed="${role === r}">${r}</button>`).join('')}
    ${role ? `<button type="button" class="btn primary small" data-do="prism-merge" data-q="${h(hit.quote)}" data-r="${role}">并入线索 · 作${role}</button><button type="button" class="btn white small" data-do="prism-pick" data-q="${h(hit.quote)}" data-r="">取消</button>` : ''}
   </div>
  </div>`;
}
function prismHTML(t, res) {
  const picked = prismState.picked;
  const bySource = new Map();
  res.hits.forEach(hit => {
    const k = hit.sourceId;
    if (!bySource.has(k)) bySource.set(k, []);
    bySource.get(k).push(hit);
  });
  const cols = [...bySource.entries()].map(([sid, list]) => {
    const s = getCourse(list[0].courseId)?.sources.find(x => x.id === sid);
    const shown = list.slice(0, 6);
    return `<div class="prism-col"><h3>${h(getCourse(list[0].courseId)?.name || '')} · ${h(s?.name || '资料')}${list.length > shown.length ? ` <span class="dim prism-more">共 ${list.length} 句，先列 6 句</span>` : ''}</h3>${shown.map(x => prismCard(x, prismState.term, picked)).join('')}</div>`;
  }).join('');
  const cands = res.cands.slice(0, 8).map(x => `<div class="prism-card cand">
    <blockquote class="prism-quote">${h(x.quote)}</blockquote>
    <div class="dim prism-place">候选 · 共享词「${h(x.shared)}」 · ${h(prismSrcName(x))}</div></div>`).join('');
  return `<div class="stack prism-view">
   <div class="prism-head">
    <input id="prism-term" maxlength="20" value="${h(prismState.term)}" placeholder="输入一个概念，例如：资产" aria-label="对照概念">
    <span class="dim">全程在本机资料里查找，不调用 AI。</span>
   </div>
   <div class="prism-stat">${res.hits.length} 句精确命中 · ${res.cands.length} 句相近候选 · 已扫描 ${res.scanned.length} 份资料</div>
   ${res.hits.length ? `<div class="prism-cols">${cols}</div>`
    : res.cands.length ? '' : `<div class="prism-none"><p>资料中没有找到「${h(prismState.term)}」。</p><p class="dim">已扫描：${res.scanned.map(s => h(s.name)).join('、') || '（没有资料）'}。换个词，或先去原文里拾一句。</p></div>`}
   ${res.cands.length ? `<section class="prism-cands"><h3>说法相近的候选（不是精确命中，由你判断）</h3>${cands}</section>` : ''}
   <div class="actions">${btn('close', '关闭', '', 'white')}</div>
  </div>`;
}
async function openPrism(tid) {
  const t = threadById(tid);
  if (!t) return;
  prismState = { tid, term: prismSuggest(t), picked: {} };
  await runPrism();
}
async function runPrism() {
  const t = threadById(prismState.tid);
  // 摘要启动不带页面正文：先跨课补齐全部原文再扫描，期间弹出“正在装载资料…”并随进度刷新。
  let loading = false;
  const { failed } = await ensureAllText((done, total) => {
    if (!loading) {
      loading = true;
      pop('资料棱镜 · ' + t.title, '<div class="stack prism-view"><p class="dim prism-loading" role="status" aria-live="polite">正在装载资料…</p></div>', 'wide');
    }
    const el = modal.querySelector?.('.prism-loading');
    if (el) el.textContent = `正在装载资料… ${done} / ${total}`;
  });
  if (failed) notify(`${failed} 份资料装载失败，暂时不参与对照。`, 6000);
  const res = prismSearch(prismState.term);
  prismState.res = res;
  pop('资料棱镜 · ' + t.title, prismHTML(t, res), 'wide');
  const input = $('#prism-term');
  if (input?.addEventListener) {
    let timer = 0;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        prismState.term = input.value;
        await runPrism();
        const again = $('#prism-term');
        if (again?.focus) again.focus({ preventScroll: true });
      }, 30);
    });
  }
}
async function prismMerge(quote, role) {
  const t = threadById(prismState.tid);
  const hit = (prismState.res?.hits || []).find(x => x.quote === quote);
  if (!t || !hit) return;
  try {
    const fbody = { courseId: hit.courseId, sourceId: hit.sourceId, page: hit.page, quote: hit.quote };
    const f = await apiWrite('POST', '/api/fragments', fbody, () => ({ id: uid(), ...fbody, created: Date.now(), note: '', tags: [] })); // 离线入队（D4）
    const why = `棱镜对照：与「${prismState.term}」在《${prismSrcName(hit)}》的说法可能不同——由你改写`;
    const members = threadMembers(t).map(({ id, role: r, why: w }) => ({ id, role: r, why: w })).concat([{ id: f.id, role, why }]);
    const saved = await apiWrite('PATCH', '/api/threads/' + t.id, offlineSnapshot && t.updated != null ? { fragmentIds: members, base: { updated: t.updated } } : { fragmentIds: members }, () => ({ ...t, fragmentIds: members, updated: Date.now() }));
    state.threads = (state.threads || []).map(x => x.id === saved.id ? saved : x);
    state.fragments = [...(state.fragments || []), f];
    notify(`已并入线索 · 作${role}。理由是草稿，记得改成你的人话。`);
    render(false);
    renderThreadModal(saved);
  } catch (e) {
    notify(e.message || '并入失败。', 5000);
  }
}
