/* 潮信邮局 · 观澜潮信墙（#shelf）与拆信详情页（#pack/<id>）
   只使用生产站真实数据：SAMPLES 内置示例课程 + state.courses 中非示例且有考点的课程。
   导出的整合接口：
     window.tidepostView()   -> 返回 <div id="tidepost" data-page="guanlan|detail"> 的 HTML 字符串
     window.tidepostMount()  -> 渲染后绑定筛选、搜索、收进书架、随信一问等交互
   行内文本全部经 esc() 转义；不写全局数据、不改现有生产文件。 */
(function () {
  'use strict';

  var PACK_POINT_LIMIT = 6;
  // D5 同族分版话术（审计「本机字样」）：云端账户版不再对用户说「本机工作区」，
  // 口径与 views.js svcName() 一致；本机/临时态原样（无 accountMode 全局时保守走本机）。
  function mineZone() {
    try { if (typeof accountMode !== 'undefined' && accountMode) return t('服务器上的个人空间'); } catch (e) {}
    return t('本机工作区');
  }
  var STAMP_PALETTE = [
    ['#0D4A3E', '#FAF6E8'],
    ['#245B80', '#FAF6E8'],
    ['#B84125', '#FAF6E8'],
    ['#D8A752', '#0D2A25']
  ];
  var TILTS = ['-1.2deg', '0.9deg', '-0.6deg', '1.1deg'];
  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  var SEARCH_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
  var UPLOAD_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>';
  var ARROW_ICON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15"/><path d="m13 6 6 6-6 6"/></svg>';
  var MAIL_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>';
  function heroPostmarkSvg() {
    return '<svg class="hero__postmark" viewBox="0 0 620 620" aria-hidden="true"><g transform="rotate(-8 310 310)" fill="none" stroke="currentColor"><circle cx="310" cy="310" r="232" stroke-width="7"/><circle cx="310" cy="310" r="196" stroke-width="2"/><circle cx="310" cy="310" r="132" stroke-width="1.5" stroke-dasharray="4 8"/><text class="postmark-en" x="310" y="210" text-anchor="middle" font-size="42" letter-spacing="14" fill="currentColor" stroke="none">TIDE POST</text><text x="310" y="316" text-anchor="middle" font-size="88" fill="currentColor" stroke="none">' + h(t('潮信')) + '</text><text x="310" y="390" text-anchor="middle" font-size="30" letter-spacing="14" fill="currentColor" stroke="none">' + h(t('观澜邮局')) + '</text><g stroke-linecap="round" stroke-width="5"><path d="M110 428c46 34 92 34 138 0s92-34 138 0 92 34 138 0 92-34 138 0"/><path d="M110 458c46 34 92 34 138 0s92-34 138 0 92 34 138 0 92-34 138 0"/><path d="M110 488c46 34 92 34 138 0s92-34 138 0 92 34 138 0 92-34 138 0"/></g></g></svg>';
  }
  function envelopePostmarkSvg() {
    return '<svg class="envelope__postmark" viewBox="0 0 110 110" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="55" cy="55" r="38"/><circle cx="55" cy="55" r="29" stroke-width=".8" stroke-dasharray="3 4"/><path d="M30 44c10 10 40 10 50 0M30 64c10-10 40-10 50 0"/></g><text x="55" y="53" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor" style="font-family: var(--serif)">' + h(t('潮信')) + '</text><text x="55" y="69" text-anchor="middle" font-size="7" letter-spacing="1.2" fill="currentColor" style="font-family: var(--mono)">TIDE POST</text></svg>';
  }

  /* ---------------- 通用工具 ---------------- */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return ESC_MAP[ch]; });
  }

  function textOf(value) {
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join('、');
    return String(value).replace(/\s+/g, ' ').trim();
  }

  function firstText(values, fallback) {
    for (var i = 0; i < values.length; i++) {
      var tk = textOf(values[i]);
      if (tk) return tk;
    }
    return fallback;
  }

  function hasText(value) {
    return textOf(value) !== '';
  }

  function pad2(n) {
    var v = Number(n);
    if (!isFinite(v) || v < 0) return '—';
    return String(Math.trunc(v)).padStart(2, '0');
  }

  function clamp(value, min, max) {
    var v = Number(value);
    if (!isFinite(v)) v = min;
    return Math.max(min, Math.min(max, v));
  }

  function truncateText(value, max) {
    var clean = textOf(value);
    var chars = Array.from(clean);
    if (chars.length <= max) return clean;
    return chars.slice(0, max).join('').replace(/[\s，。；;、,.:：]+$/u, '') + '…';
  }

  function normalizeCompare(value) {
    var s = String(value == null ? '' : value);
    try { s = s.normalize('NFKC'); } catch (e) { /* older engines */ }
    return s.trim().replace(/\s+/g, '').replace(/[。．.，,；;：:、]+$/u, '');
  }

  function normalizeSearch(value) {
    var s = String(value == null ? '' : value).toLowerCase();
    try { s = s.normalize('NFKC').toLowerCase(); } catch (e) { /* older engines */ }
    return s;
  }

  function shortIdOf(id) {
    var s = String(id == null ? '' : id).replace(/[^0-9a-zA-Z]/g, '');
    return s.slice(0, 8);
  }

  function getSamples() {
    try {
      if (Array.isArray(globalThis.SAMPLES)) return globalThis.SAMPLES;
      if (typeof SAMPLES !== 'undefined' && Array.isArray(SAMPLES)) return SAMPLES;
    } catch (e) { /* not loaded */ }
    return [];
  }

  function getStateObj() {
    try {
      if (typeof state !== 'undefined' && state) return state;
    } catch (e) { /* not loaded */ }
    try { return window.state && typeof window.state === 'object' ? window.state : null; } catch (e) { return null; }
  }

  function getStateCourses() {
    var s = getStateObj();
    return s && Array.isArray(s.courses) ? s.courses.filter(function (c) { return c && typeof c === 'object'; }) : [];
  }

  function getStateName() {
    var s = getStateObj();
    var name = s && typeof s.name === 'string' ? s.name.trim() : '';
    return name || mineZone();
  }

  function getRouteParts() {
    try {
      if (typeof route !== 'undefined' && Array.isArray(route)) return route.slice();
    } catch (e) { /* not loaded */ }
    return String(location.hash || '').replace(/^#/, '').split('/').filter(Boolean);
  }

  function decodePackId(raw) {
    var s = String(raw == null ? '' : raw);
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function notifyMsg(message, ms) {
    try {
      if (typeof window.notify === 'function') { window.notify(message, ms || 3600); return; }
    } catch (e) { /* ignore */ }
    if (typeof console !== 'undefined' && console.warn) console.warn('[tidepost] ' + message);
  }

  function prefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }

  /* ---------------- 真实数据映射 ---------------- */

  function isSampleBacked(course, samples) {
    if (!course || course.sample === null || course.sample === undefined || course.sample === '') return false;
    var idx = Number(course.sample);
    return Number.isInteger(idx) && idx >= 0 && idx < samples.length;
  }

  function findSampleCourse(courses, index) {
    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (c && c.sample !== null && c.sample !== undefined && c.sample !== '') {
        var n = Number(c.sample);
        if (Number.isInteger(n) && n === index) return c;
      }
    }
    return null;
  }

  function collectSections(points) {
    var sections = [];
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      var s = p ? textOf(p.section) : '';
      if (s && sections.indexOf(s) < 0) sections.push(s);
    }
    return sections;
  }

  function glyphOf(title) {
    var s = String(title == null ? '' : title).replace(/\s+/g, '');
    var chars = Array.from(s);
    return chars[0] || t('信');
  }

  function chapterLabelOf(sections, sourceCount) {
    if (sections.length) {
      return sections[0] + (sections.length > 1 ? t(' 等 {n} 节',{n:sections.length}) : '');
    }
    if (sourceCount > 0) return t('{n} 份资料',{n:sourceCount});
    return t('未分章节');
  }

  function summaryOf(entry) {
    var n = entry.points.length;
    var m = entry.sources.length;
    if (!n) return t('暂时没有可展开的考点。');
    return m > 0 ? t('共 {n} 个考点，原文出自 {m} 份资料。',{n:n,m:m}) : t('共 {n} 个考点。',{n:n});
  }

  function coverSummaryOf(entry) {
    var n = entry.points.length;
    var m = entry.sources.length;
    var text = '';
    if (entry.sections.length) {
      var secText = entry.sections.slice(0, 3).join('、') + (entry.sections.length > 3 ? t(' 等 {n} 节',{n:entry.sections.length}) : '');
      text += t('章节：{sections}。',{sections:secText});
    }
    if (!n) {
      text += t('这门课程暂时没有考点。');
      return text;
    }
    text += m > 0 ? t('共 {n} 个考点，原文出自 {m} 份资料。',{n:n,m:m}) : t('共 {n} 个考点。',{n:n});
    return text;
  }

  function excerptOf(entry, max) {
    var points = entry.points;
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (!p) continue;
      var raw = firstText([p.quote, p.body], '');
      if (raw) return truncateText(raw, max);
    }
    return '';
  }

  function getMastery(course) {
    var points = course && Array.isArray(course.points) ? course.points : [];
    var n = points.length;
    var known = 0;
    var wrong = 0;
    for (var i = 0; i < points.length; i++) {
      var track = points[i] && points[i].track;
      if (track && track.ok === true) known++;
      if (track && track.ok === false) wrong++;
    }
    var percent = n ? Math.round(known * 100 / n) : 0;
    try {
      if (typeof window.stats === 'function') {
        var s = window.stats(course);
        if (s && typeof s === 'object') {
          if (isFinite(Number(s.known))) known = Math.max(0, Number(s.known));
          if (isFinite(Number(s.n))) n = Math.max(0, Number(s.n));
          if (isFinite(Number(s.wrong))) wrong = Math.max(0, Number(s.wrong));
          if (isFinite(Number(s.percent))) percent = clamp(Number(s.percent), 0, 100);
        }
      }
    } catch (e) { /* fall back to local track calculation */ }
    return { known: known, n: n, percent: percent, wrong: wrong };
  }

  function progressInner(course) {
    var m = getMastery(course);
    if (!m.n) return t('这门课程暂时没有考点。');
    var pct = clamp(m.percent, 0, 100);
    return t('已练对 {known} / {n} 个考点 · 待重练 {wrong} 个',{known:'<strong>' + esc(m.known) + '</strong>',n:esc(m.n),wrong:'<strong>' + esc(m.wrong) + '</strong>'}) +
      '<span class="cover__meter" role="progressbar" aria-label="' + h(t('练对进度')) + '" aria-valuemin="0" aria-valuemax="' + esc(m.n) + '" aria-valuenow="' + esc(m.known) + '" aria-valuetext="' + h(t('已练对 {known} / {n} 个考点',{known:esc(m.known),n:esc(m.n)})) + '"><span style="width:' + pct + '%"></span></span>';
  }

  function decorateEntry(entry) {
    entry.points = Array.isArray(entry.points) ? entry.points.filter(function (p) { return p && typeof p === 'object'; }) : [];
    entry.sources = Array.isArray(entry.sources) ? entry.sources.filter(function (s) { return s && typeof s === 'object'; }) : [];
    entry.title = firstText([entry.title], t('未命名课程'));
    entry.sections = collectSections(entry.points);
    entry.kindLabel = entry.kind === 'sample' ? t('示例潮信') : t('我的课程');
    entry.glyph = glyphOf(entry.title);
    entry.isOnShelf = entry.kind === 'sample' && !!entry.course;
    entry.hasCourse = !!entry.course;
    if (entry.kind === 'sample') {
      entry.sender = t('知屿示例');
      entry.senderNote = entry.course ? t('内置示例课程 · 已在书架') : t('内置示例课程');
    } else {
      entry.sender = getStateName();
      entry.senderNote = mineZone() + t(' · 我的课程') + (entry.course && entry.course.id ? t(' · 编号 {id}',{id:shortIdOf(entry.course.id)}) : '');
    }
    entry.chapterLabel = chapterLabelOf(entry.sections, entry.sources.length);
    entry.summary = summaryOf(entry);
    entry.coverSummary = coverSummaryOf(entry);
    entry.cardSummary = excerptOf(entry, 58) || entry.summary;
    entry.sheetQuote = excerptOf(entry, 64) || entry.summary;
    entry.facts = entry.sources.length ? t('{n} 个考点 · {m} 份资料',{n:entry.points.length,m:entry.sources.length}) : t('{n} 个考点',{n:entry.points.length});
    entry.mastery = entry.course ? getMastery(entry.course) : null;
    return entry;
  }

  function makeCourseEntry(course) {
    return decorateEntry({
      kind: 'course',
      packKey: 'c' + course.id,
      course: course,
      sampleIndex: null,
      title: firstText([course.name], t('未命名课程')),
      points: course.points,
      sources: course.sources
    });
  }

  function makeSampleEntry(index, sample, existing) {
    return decorateEntry({
      kind: 'sample',
      packKey: 's' + index,
      sample: sample,
      sampleIndex: index,
      course: existing || null,
      title: firstText([existing && existing.name, sample && sample.name], t('未命名课程')),
      points: existing ? existing.points : (sample && sample.points),
      sources: existing ? existing.sources : (sample && sample.sources)
    });
  }

  function placeEntry(entry, position) {
    entry.no = position + 1;
    var stamp = STAMP_PALETTE[position % STAMP_PALETTE.length];
    entry.stampBg = stamp[0];
    entry.stampInk = stamp[1];
    entry.tilt = TILTS[position % TILTS.length];
    return entry;
  }

  function buildWall() {
    var samples = getSamples();
    var courses = getStateCourses();
    var entries = [];
    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (!c.id) continue;
      if (isSampleBacked(c, samples)) continue;
      if (!Array.isArray(c.points) || !c.points.length) continue;
      entries.push(makeCourseEntry(c));
    }
    for (var j = 0; j < samples.length; j++) {
      var sample = samples[j];
      if (!sample || typeof sample !== 'object') continue;
      var existing = findSampleCourse(courses, j);
      var points = existing ? existing.points : sample.points;
      if (!Array.isArray(points) || !points.length) continue;
      entries.push(makeSampleEntry(j, sample, existing));
    }
    for (var k = 0; k < entries.length; k++) placeEntry(entries[k], k);
    return entries;
  }

  function resolvePack(packKey) {
    var key = String(packKey == null ? '' : packKey);
    if (!key) return null;
    var entries = buildWall();
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].packKey === key) return entries[i];
    }
    var samples = getSamples();
    var courses = getStateCourses();
    var match = /^s(\d+)$/.exec(key);
    if (match) {
      var idx = Number(match[1]);
      var sample = samples[idx];
      if (!sample || typeof sample !== 'object') return null;
      return placeEntry(makeSampleEntry(idx, sample, findSampleCourse(courses, idx)), entries.length);
    }
    if (key.charAt(0) === 'c') {
      var id = key.slice(1);
      var course = courses.find(function (c) { return c && String(c.id) === id; }) || null;
      if (!course) {
        try {
          if (typeof window.getCourse === 'function') course = window.getCourse(id) || null;
        } catch (e) { course = null; }
      }
      if (course) {
        if (isSampleBacked(course, samples)) {
          var n = Number(course.sample);
          var existing = findSampleCourse(courses, n) || course;
          return placeEntry(makeSampleEntry(n, samples[n], existing), entries.length);
        }
        return placeEntry(makeCourseEntry(course), entries.length);
      }
    }
    return null;
  }

  /* ---------------- 随信一问：从真实考点里选一道题 ---------------- */

  function validChoice(options, answer) {
    if (!Array.isArray(options) || options.length < 2) return null;
    if (typeof answer !== 'string') return null;
    var opts = options.map(function (v) { return String(v); });
    var correctIndex = opts.indexOf(answer);
    if (correctIndex < 0) return null;
    return { options: opts, answer: answer, correctIndex: correctIndex };
  }

  function chooseQuestion(entry) {
    var points = entry && Array.isArray(entry.points) ? entry.points : [];
    var i, j, p, qs, q, type, v, prompt, answer, questionId;

    // 1. 课程题库里的单选 / 判断题（最可靠，带真实 questionId）
    for (i = 0; i < points.length; i++) {
      p = points[i] || {};
      qs = Array.isArray(p.questions) ? p.questions : [];
      for (j = 0; j < qs.length; j++) {
        q = qs[j] || {};
        type = String(q.type || '').toLowerCase();
        if (type !== 'single' && type !== 'judge') continue;
        v = validChoice(q.options, typeof q.answer === 'string' ? q.answer : null);
        if (!v) continue;
        prompt = firstText([q.stem, q.question, q.text], '');
        if (!prompt) continue;
        return {
          kind: 'choice', point: p, pointIndex: i, questionId: q.id == null ? null : q.id,
          // review API practice modes include single, not judge; the eyebrow still labels judgment
          mode: 'single',
          eyebrow: type === 'judge' ? t('随信一问 · 判断') : t('随信一问 · 单选'),
          prompt: prompt, options: v.options, answer: v.answer, correctIndex: v.correctIndex,
          explanation: firstText([q.explanation, q.analysis], '')
        };
      }
    }

    // 2. 平铺字段里带有 p.choices 且包含 p.key 的考点
    for (i = 0; i < points.length; i++) {
      p = points[i] || {};
      qs = Array.isArray(p.questions) ? p.questions : [];
      if (qs.length) continue;
      v = validChoice(p.choices, typeof p.key === 'string' ? p.key : null);
      if (!v) continue;
      prompt = firstText([p.question, p.blank], '');
      if (!prompt) continue;
      return {
        kind: 'choice', point: p, pointIndex: i, questionId: null, mode: 'single',
        eyebrow: t('随信一问 · 单选'),
        prompt: prompt, options: v.options, answer: v.answer, correctIndex: v.correctIndex,
        explanation: firstText([p.explanation], '')
      };
    }

    // 3. 填空题（答案可做规范化比较）
    for (i = 0; i < points.length; i++) {
      p = points[i] || {};
      qs = Array.isArray(p.questions) ? p.questions : [];
      prompt = '';
      answer = null;
      questionId = null;
      if (qs.length) {
        for (j = 0; j < qs.length; j++) {
          q = qs[j] || {};
          type = String(q.type || '').toLowerCase();
          if ((type === 'fill' || type === 'term' || type === 'short') && typeof q.answer === 'string' && q.answer.trim()) {
            prompt = firstText([q.stem, q.question, q.text], '');
            if (!prompt) continue;
            answer = q.answer;
            questionId = q.id == null ? null : q.id;
            break;
          }
        }
      } else if (typeof p.key === 'string' && p.key.trim() && typeof p.blank === 'string' && p.blank.trim()) {
        prompt = textOf(p.blank);
        answer = p.key;
      }
      if (answer !== null && prompt) {
        return {
          kind: 'fill', point: p, pointIndex: i, questionId: questionId, mode: 'fill',
          eyebrow: t('随信一问 · 填空'),
          prompt: prompt, answer: String(answer),
          explanation: firstText([p.explanation], '')
        };
      }
    }

    // 4. 闪卡/翻看答案（没有可判定的客观题时）
    for (i = 0; i < points.length; i++) {
      p = points[i] || {};
      qs = Array.isArray(p.questions) ? p.questions : [];
      var flash = null;
      if (Array.isArray(p.flashcards)) {
        for (j = 0; j < p.flashcards.length; j++) {
          var card = p.flashcards[j];
          if (card && hasText(card.front) && hasText(card.back)) { flash = card; break; }
        }
      }
      var q0 = null;
      for (j = 0; j < qs.length; j++) {
        if (qs[j] && firstText([qs[j].stem, qs[j].question, qs[j].text], '') && hasText(qs[j].answer)) { q0 = qs[j]; break; }
      }
      prompt = '';
      var answerRaw = null;
      var explanation = '';
      if (flash) {
        prompt = textOf(flash.front);
        answerRaw = flash.back;
      } else if (q0) {
        prompt = firstText([q0.stem, q0.question, q0.text], '');
        answerRaw = q0.answer;
        explanation = firstText([q0.explanation, q0.analysis], '');
      }
      if (!prompt || !hasText(answerRaw)) {
        prompt = firstText([p.question, p.blank, p.title], '');
        answerRaw = hasText(p.answer) ? p.answer : (hasText(p.key) ? p.key : (hasText(p.body) ? p.body : (hasText(p.quote) ? p.quote : '')));
      }
      if (!prompt || !hasText(answerRaw)) continue;
      return {
        kind: 'reveal', point: p, pointIndex: i, questionId: null, mode: 'flash',
        eyebrow: t('随信一问 · 翻看答案'),
        prompt: prompt, answer: Array.isArray(answerRaw) ? answerRaw.map(textOf).join('、') : textOf(answerRaw),
        explanation: explanation
      };
    }
    return null;
  }

  function recordAttempt(entry, question, ok, attempt) {
    if (!entry || !entry.course || !question || !question.point) return null;
    if (typeof window.mark !== 'function') return null;
    try {
      var result = window.mark(
        entry.course, question.point, !!ok, attempt == null ? '' : String(attempt),
        question.mode || 'single', question.questionId == null ? null : question.questionId
      );
      return result && typeof result.then === 'function' ? result : Promise.resolve(result);
    } catch (e) {
      if (typeof console !== 'undefined' && console.error) console.error('[tidepost] failed to record answer', e);
      return Promise.resolve();
    }
  }

  function refreshProgress(root, entry) {
    if (!root || !entry || !entry.course) return;
    var box = root.querySelector('[data-tp="progress"]');
    if (box) box.innerHTML = '<span>' + progressInner(entry.course) + '</span>';
  }

  /* ---------------- 共用视觉片段 ---------------- */

  function stampSvg(glyph, maskId) {
    return '<svg class="postage-svg" viewBox="0 0 88 108" aria-hidden="true">' +
      '<defs><mask id="' + maskId + '" maskUnits="userSpaceOnUse" x="0" y="0" width="88" height="108">' +
      '<rect x="4" y="4" width="80" height="100" fill="#fff"/>' +
      '<g fill="#000">' +
      '<circle cx="12" cy="4" r="3.2"/><circle cx="28" cy="4" r="3.2"/><circle cx="44" cy="4" r="3.2"/><circle cx="60" cy="4" r="3.2"/><circle cx="76" cy="4" r="3.2"/>' +
      '<circle cx="12" cy="104" r="3.2"/><circle cx="28" cy="104" r="3.2"/><circle cx="44" cy="104" r="3.2"/><circle cx="60" cy="104" r="3.2"/><circle cx="76" cy="104" r="3.2"/>' +
      '<circle cx="4" cy="16" r="3.2"/><circle cx="4" cy="32" r="3.2"/><circle cx="4" cy="48" r="3.2"/><circle cx="4" cy="64" r="3.2"/><circle cx="4" cy="80" r="3.2"/><circle cx="4" cy="96" r="3.2"/>' +
      '<circle cx="84" cy="16" r="3.2"/><circle cx="84" cy="32" r="3.2"/><circle cx="84" cy="48" r="3.2"/><circle cx="84" cy="64" r="3.2"/><circle cx="84" cy="80" r="3.2"/><circle cx="84" cy="96" r="3.2"/>' +
      '</g></mask></defs>' +
      '<rect x="4" y="4" width="80" height="100" fill="var(--stamp-bg)" mask="url(#' + maskId + ')"/>' +
      '<rect x="13" y="13" width="62" height="56" fill="none" stroke="var(--stamp-ink)" stroke-opacity=".55"/>' +
      '<text x="44" y="50" text-anchor="middle" font-size="34" fill="var(--stamp-ink)">' + esc(glyph) + '</text>' +
      '<text class="postage-en" x="44" y="82" text-anchor="middle" font-size="9" letter-spacing="1.6" fill="var(--stamp-ink)">TIDE POST</text>' +
      '<text x="44" y="96" text-anchor="middle" font-size="11" letter-spacing="1" fill="var(--stamp-ink)">' + h(t('潮信')) + '</text>' +
      '</svg>';
  }

  function pickNavCourse(entries) {
    try {
      // 拆信页优先认当前这封信的课程目录；潮信墙仍跟随工作区里选中的课程。
      var parts = getRouteParts();
      if (parts && parts[0] === 'pack' && parts[1]) {
        var currentKey = decodePackId(parts[1]);
        for (var k = 0; k < entries.length; k++) {
          if (entries[k].packKey === currentKey && entries[k].course && entries[k].course.id) return entries[k].course;
        }
      }
    } catch (e) { /* fall through */ }
    try {
      if (typeof window.selectedCourse === 'function') {
        var selected = window.selectedCourse();
        if (selected && selected.id) return selected;
      }
    } catch (e) { /* fall through */ }
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].course && entries[i].course.id) return entries[i].course;
    }
    return null;
  }

  function navHrefs(entries) {
    var course = pickNavCourse(entries);
    var id = course && course.id ? esc(course.id) : '';
    var studyHref = id ? '#course/' + id : '#home';
    return {
      course: course,
      study: studyHref,
      catalog: id ? '#catalog/' + id : '#home',
      sea: id ? '#sea/' + id : '#home',
      inbox: '#inbox',
      home: '#home'
    };
  }

  function headerHtml(entries) {
    var nav = navHrefs(entries);
    return '<header class="post-header">' +
      '<div class="wrap post-header__inner">' +
      '<a class="brand" href="#shelf" aria-label="' + h(t('知屿行舟 · 回到观澜潮信墙')) + '">' +
      '<img class="brand__logo" src="assets/logo-mark.png" alt="" width="38" height="38">' +
      '<span class="brand__copy"><span class="brand__name">' + h(t('知屿行舟')) + '</span><span class="brand__sub">' + h(t('潮信邮局 · 观澜')) + '</span></span>' +
      '</a>' +
      '<nav class="post-nav" aria-label="' + h(t('主导航')) + '">' +
      '<a href="#shelf" aria-current="page">' + h(t('观澜')) + '</a>' +
      '<a href="' + nav.inbox + '">' + h(t('我的资料')) + '</a>' +
      '<a href="' + nav.catalog + '">' + h(t('知屿')) + '</a>' +
      '<a href="' + nav.sea + '">' + h(t('行海')) + '</a>' +
      '<a href="#plan">' + h(t('复习计划')) + '</a>' +
      '<a href="#wrong">' + h(t('错题本')) + '</a>' +
      '</nav>' +
      '<div class="post-header__actions">' +
      '<button type="button" class="btn btn--seal btn--small" data-do="import" aria-label="' + h(t('上传资料')) + '">' + UPLOAD_ICON + '<span>' + h(t('上传资料')) + '</span></button>' +
      '</div>' +
      '</div>' +
      '</header>';
  }

  function footerHtml(entries) {
    var nav = navHrefs(entries);
    return '<footer class="site-footer">' +
      '<div class="wrap site-footer__inner">' +
      '<div class="site-footer__brand">' +
      '<img src="assets/logo-mark.png" alt="" width="28" height="28">' +
      '<div><strong>' + h(t('知屿行舟')) + '</strong><span>' + h(t('潮信邮局 · 观澜潮信墙')) + '<br>' + h(t('数据来自{zone}与知屿内置示例课程；导入、导出均为课程包文件。',{zone:mineZone()})) + '</span></div>' +
      '</div>' +
      '<p class="site-footer__meta">TIDE POST / DAYLIGHT EDITION<br>' + h(t('日间海图 × 纸质邮局')) + '</p>' +
      '<nav class="site-footer__nav" aria-label="' + h(t('页脚导航')) + '">' +
      '<a href="#shelf">' + h(t('观澜')) + '</a>' +
      '<a href="' + nav.inbox + '">' + h(t('我的资料')) + '</a>' +
      '<a href="' + nav.catalog + '">' + h(t('知屿')) + '</a>' +
      '<a href="' + nav.sea + '">' + h(t('行海')) + '</a>' +
      '<a href="' + nav.study + '">' + h(t('完整学习页')) + '</a>' +
      '<a href="' + nav.home + '">' + h(t('资料首页')) + '</a>' +
      '<a href="#plan">' + h(t('复习计划')) + '</a>' +
      '<a href="#wrong">' + h(t('错题本')) + '</a>' +
      '</nav>' +
      '</div>' +
      '</footer>';
  }

  function wrapPage(page, innerHtml, entries) {
    return '<div id="tidepost" data-page="' + page + '">' + headerHtml(entries) + innerHtml + footerHtml(entries) + '</div>';
  }

  /* ---------------- 观澜 · 潮信墙 ---------------- */

  function envelopeStageHtml(entry) {
    var noLabel = pad2(entry.no);
    return '<div class="letter-stage" id="letterStage">' +
      '<div class="letter-stage__sheet" aria-hidden="true">' +
      '<span class="letter-stage__sheet-kicker" data-hero="sheetNo">' + h(t('TIDE POST · 第 {no} 封 · {kind}',{no:noLabel,kind:entry.kindLabel})) + '</span>' +
      '<p class="hand" data-hero="sheetQuote">“' + esc(entry.sheetQuote) + '”</p>' +
      '<span class="letter-stage__sheet-sign" data-hero="sheetSign">— ' + esc(entry.sender) + '</span>' +
      '</div>' +
      '<article class="envelope" role="group" aria-label="' + h(t('当前预览的潮信：{title}，寄自 {sender}',{title:entry.title,sender:entry.sender})) + '" style="--stamp-bg:' + esc(entry.stampBg) + ';--stamp-ink:' + esc(entry.stampInk) + '">' +
      '<div class="envelope__top">' +
      '<div class="letter-stage__index"><span data-hero="no">No. ' + noLabel + '</span><small data-hero="date">' + esc(entry.kindLabel) + '</small></div>' +
      stampSvg(entry.glyph, 'postageMask36') +
      '</div>' +
      envelopePostmarkSvg() +
      '<p class="envelope__to">' + h(t('致 下一个赶潮的人')) + '</p>' +
      '<h2 class="envelope__title" data-hero="title">' + esc(entry.title) + '</h2>' +
      '<p class="envelope__chapter" data-hero="chapter">' + esc(entry.chapterLabel) + '</p>' +
      '<div class="envelope__bottom">' +
      '<div class="envelope__from"><span>' + h(t('寄自')) + '</span><strong data-hero="sender">' + esc(entry.sender) + '</strong><small data-hero="senderNote">' + esc(entry.senderNote) + '</small></div>' +
      '<div class="envelope__facts" data-hero="facts">' + esc(entry.facts) + '</div>' +
      '</div>' +
      '<span class="envelope__stripe" aria-hidden="true"></span>' +
      '<span class="wax-seal" aria-hidden="true">' + h(t('潮')) + '</span>' +
      '</article>' +
      '</div>';
  }

  function emptyStageHtml() {
    return '<div class="letter-stage" id="letterStage">' +
      '<div class="letter-stage__sheet" aria-hidden="true">' +
      '<span class="letter-stage__sheet-kicker">' + h(t('TIDE POST · 等待第一封潮信')) + '</span>' +
      '<p class="hand">' + h(t('上传一份资料，编好考点以后，这里就会出现第一封潮信。')) + '</p>' +
      '<span class="letter-stage__sheet-sign">' + h(t('— 知屿 · 潮信邮局')) + '</span>' +
      '</div>' +
      '<article class="envelope" role="group" aria-label="' + h(t('潮信墙暂时没有可拆的潮信')) + '" style="--stamp-bg:#0D4A3E;--stamp-ink:#FAF6E8">' +
      '<div class="envelope__top">' +
      '<div class="letter-stage__index"><span>No. —</span><small>' + h(t('暂无潮信')) + '</small></div>' +
      stampSvg(t('信'), 'postageMask36') +
      '</div>' +
      envelopePostmarkSvg() +
      '<p class="envelope__to">' + h(t('致 下一个赶潮的人')) + '</p>' +
      '<h2 class="envelope__title">' + h(t('潮信墙还空着')) + '</h2>' +
      '<p class="envelope__chapter">' + h(t('有考点的课程会出现在这里')) + '</p>' +
      '<div class="envelope__bottom">' +
      '<div class="envelope__from"><span>' + h(t('寄自')) + '</span><strong>' + h(t('尚未上架')) + '</strong><small>' + h(t('等待你的第一门课程')) + '</small></div>' +
      '<div class="envelope__facts">' + h(t('{n} 个考点 · {m} 份资料',{n:0,m:0})) + '</div>' +
      '</div>' +
      '<span class="envelope__stripe" aria-hidden="true"></span>' +
      '<span class="wax-seal" aria-hidden="true">' + h(t('潮')) + '</span>' +
      '</article>' +
      '</div>';
  }

  function heroHtml(entries) {
    var nav = navHrefs(entries);
    var first = entries[0] || null;
    var statPoints = 0;
    var statSources = 0;
    for (var i = 0; i < entries.length; i++) {
      statPoints += entries[i].points.length;
      statSources += entries[i].sources.length;
    }
    var readLink = first
      ? '<a class="btn btn--seal" href="#pack/' + esc(first.packKey) + '">' + h(t('先拆一封潮信')) + ARROW_ICON + '</a>'
      : '<button class="btn btn--seal" type="button" disabled>' + h(t('先拆一封潮信')) + '</button>';
    return '<section class="hero" aria-labelledby="hero-title">' +
      heroPostmarkSvg() +
      '<div class="wrap hero__inner">' +
      '<div class="hero__copy">' +
      '<p class="eyebrow">' + h(t('观澜 · 日间邮局')) + '</p>' +
      '<h1 id="hero-title">' + t('把懂的{term}，',{term:'<em>' + h(t('脉络')) + '</em>'}) + '<br>' + h(t('寄给下一个人。')) + '</h1>' +
      '<p class="lede hero__lede">' + h(t('观澜是知屿的潮信墙：这里陈列内置示例课程，以及你在{zone}里已经编好考点的课程。拆开一封，读原文、看考点、做一道「随信一问」，再把示例课程收进书架。',{zone:mineZone()})) + '</p>' +
      '<div class="hero__actions">' +
      readLink +
      (entries.length ? '<button class="text-link" type="button" data-tp-action="scroll-wall">' + h(t('看全部 {n} 封潮信',{n:entries.length})) + '</button>' : '') +
      '<a class="text-link" href="' + nav.study + '">' + h(t('完整学习页')) + '</a>' +
      '</div>' +
      '<dl class="hero__stats" aria-label="' + h(t('潮信墙概况')) + '">' +
      '<div class="hero__stat"><dt>' + h(t('已上架潮信')) + '</dt><dd><span>' + entries.length + '</span><small>' + h(t('封')) + '</small></dd></div>' +
      '<div class="hero__stat"><dt>' + h(t('可以串起来的考点')) + '</dt><dd><span>' + statPoints + '</span><small>' + h(t('个')) + '</small></dd></div>' +
      '<div class="hero__stat"><dt>' + h(t('原文出处')) + '</dt><dd><span>' + statSources + '</span><small>' + h(t('份')) + '</small></dd></div>' +
      '</dl>' +
      '</div>' +
      '<div class="hero__scene">' + (first ? envelopeStageHtml(first) : emptyStageHtml()) + '</div>' +
      '</div>' +
      '</section>';
  }

  function cardHtml(entry) {
    var idHint = '';
    if (entry.kind === 'course' && entry.course && entry.course.id) {
      idHint = ' · #' + shortIdOf(entry.course.id);
    }
    var shelfHint = entry.isOnShelf ? t('，已在书架') : '';
    return '<a class="letter-card" href="#pack/' + esc(entry.packKey) + '" data-pack="' + esc(entry.packKey) + '" data-kind="' + esc(entry.kind) + '" style="--tilt:' + esc(entry.tilt) + ';--stamp-bg:' + esc(entry.stampBg) + ';--stamp-ink:' + esc(entry.stampInk) + '" aria-label="' + h(t('拆开 {title}，{kind}，{chapter}，寄自 {sender}{shelf}',{title:entry.title,kind:entry.kindLabel,chapter:entry.chapterLabel,sender:entry.sender,shelf:shelfHint})) + '">' +
      '<span class="letter-card__top">' +
      '<span class="letter-card__tag">No. ' + pad2(entry.no) + ' · ' + esc(entry.kindLabel) + '</span>' +
      '<span class="mini-stamp" aria-hidden="true"><span>' + esc(entry.glyph) + '</span></span>' +
      '</span>' +
      '<span class="letter-card__chapter">' + esc(entry.chapterLabel) + '</span>' +
      '<h3>' + esc(entry.title) + '</h3>' +
      '<span class="letter-card__summary">' + esc(entry.cardSummary) + '</span>' +
      '<span class="letter-card__foot">' +
      '<span>' + h(t('寄自 {sender}',{sender:entry.sender})) + idHint + '</span>' +
      '<span>' + h(entry.sources.length ? t('{n} 个考点 · {m} 份出处',{n:entry.points.length,m:entry.sources.length}) : t('{n} 个考点',{n:entry.points.length})) + '</span>' +
      (entry.isOnShelf ? '<span class="is-on-shelf">' + h(t('已在书架')) + '</span>' : '') +
      '</span>' +
      '</a>';
  }

  function wallHtml(entries) {
    var hasEntries = entries.length > 0;
    var hasMine = false;
    var hasSample = false;
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].kind === 'course') hasMine = true;
      if (entries[i].kind === 'sample') hasSample = true;
    }
    var tabs = ['<button class="tab" type="button" data-filter="all" aria-pressed="true">' + h(t('全部')) + '</button>'];
    if (hasMine) tabs.push('<button class="tab" type="button" data-filter="mine" aria-pressed="false">' + h(t('我的课程')) + '</button>');
    if (hasSample) tabs.push('<button class="tab" type="button" data-filter="sample" aria-pressed="false">' + h(t('示例潮信')) + '</button>');
    var cards = entries.map(cardHtml).join('');
    return '<section class="wall" id="packWall" tabindex="-1" aria-labelledby="wall-title">' +
      '<div class="wrap">' +
      '<div class="section-head">' +
      '<div>' +
      '<p class="eyebrow">' + h(t('潮信墙 · 真实课程包')) + '</p>' +
      '<h2 id="wall-title">' + h(t('只拆已经寄到岸边的信。')) + '</h2>' +
      '<p>' + h(t('示例潮信来自知屿内置示例课程，我的课程来自{zone}。每一封都对应一门真实课程，可在知屿编目室查看考点，也可到完整学习页继续练习；同名课程按课程编号区分，各有独立课程包。',{zone:mineZone()})) + '</p>' +
      '</div>' +
      '<p class="wall__count" id="wallCount" aria-live="polite">' + h(t('{n} 封潮信',{n:entries.length})) + '</p>' +
      '</div>' +
      (hasEntries
        ? '<div class="wall__tools">' +
          '<div class="tabs" id="subjectTabs" role="group" aria-label="' + h(t('按来源筛选潮信')) + '">' + tabs.join('') + '</div>' +
          '<label class="search" for="packSearch">' + SEARCH_ICON + '<span class="sr-only">' + h(t('搜课程、考点或原文')) + '</span>' +
          '<input id="packSearch" type="search" placeholder="' + h(t('搜课程、考点或原文')) + '" autocomplete="off" spellcheck="false"></label>' +
          '</div>' +
          '<div class="pack-grid" id="packGrid">' + cards + '</div>' +
          '<div class="empty-state no-results" id="noResults" hidden>' +
          '<p id="noResultsText">' + h(t('没有找到匹配的潮信。换一个词，或切回「全部」。')) + '</p>' +
          '<button class="btn btn--ghost btn--small" type="button" data-tp-action="reset-filters">' + h(t('清空筛选')) + '</button>' +
          '</div>'
        : '<div class="empty-state" id="emptyWall">' +
          '<p>' + h(t('潮信墙还没有可拆的课程：知屿内置示例暂未载入，{zone}里也还没有带考点的课程。',{zone:mineZone()})) + '</p>' +
          '<p><button class="btn btn--seal btn--small" type="button" data-do="import">' + h(t('上传资料')) + '</button> <button class="btn btn--ghost btn--small" type="button" data-do="restore">' + h(t('导入课程包')) + '</button></p>' +
          '</div>') +
      '</div>' +
      '</section>';
  }

  function dispatchHtml() {
    return '<section class="dispatch" aria-labelledby="dispatch-title">' +
      '<div class="wrap dispatch__inner">' +
      '<div class="dispatch__copy">' +
      '<p class="eyebrow">' + h(t('把课寄出去')) + '</p>' +
      '<h2 id="dispatch-title">' + h(t('整理好的课，')) + '<br>' + h(t('也可以寄给同学。')) + '</h2>' +
      '<p>' + h(t('观澜的分享是真实的课程包文件：在知屿整理好考点后导出课程包 JSON，由你自行保存或发给同学，对方在观澜导入。它不会上传到公开服务器，导入后会在对方的工作区里生成一门独立课程。')) + '</p>' +
      '<ol class="dispatch__steps">' +
      '<li><b>01</b>' + h(t('上传资料到收信台')) + '</li>' +
      '<li><b>02</b>' + h(t('在知屿拾起原文与考点')) + '</li>' +
      '<li><b>03</b>' + h(t('分享时导出课程包')) + '</li>' +
      '<li><b>04</b>' + h(t('同学在观澜导入')) + '</li>' +
      '</ol>' +
      '</div>' +
      '<div class="dispatch__side">' +
      '<button type="button" class="btn btn--cream" data-do="import">' + MAIL_ICON + h(t('上传资料')) + '</button>' +
      '<button type="button" class="btn btn--ghost" data-do="restore">' + h(t('导入课程包')) + '</button>' +
      '<small>' + h(t('导出的课程包会移除原始文件、文件名、个人计划与练习记录；原文与引文仍可能包含课程内容，请只发给你信任的人。')) + '</small>' +
      '</div>' +
      '</div>' +
      '</section>';
  }

  function wallView() {
    var entries = buildWall();
    var inner = heroHtml(entries) + wallHtml(entries) + dispatchHtml();
    return wrapPage('guanlan', inner, entries);
  }

  function updateHero(root, entry) {
    if (!root || !entry) return;
    var stage = root.querySelector('#letterStage');
    if (!stage) return;
    function setHero(name, value) {
      var nodes = stage.querySelectorAll('[data-hero="' + name + '"]');
      for (var i = 0; i < nodes.length; i++) nodes[i].textContent = value;
    }
    setHero('sheetNo', t('TIDE POST · 第 {no} 封 · {kind}',{no:pad2(entry.no),kind:entry.kindLabel}));
    var quote = stage.querySelector('.letter-stage__sheet .hand');
    if (quote) quote.textContent = '“' + entry.sheetQuote + '”';
    setHero('sheetSign', '— ' + entry.sender);
    setHero('no', 'No. ' + pad2(entry.no));
    setHero('date', entry.kindLabel);
    setHero('glyph', entry.glyph);
    setHero('title', entry.title);
    setHero('chapter', entry.chapterLabel);
    setHero('sender', entry.sender);
    setHero('senderNote', entry.senderNote);
    setHero('facts', entry.facts);
    var envelope = stage.querySelector('.envelope');
    if (envelope) {
      envelope.style.setProperty('--stamp-bg', entry.stampBg);
      envelope.style.setProperty('--stamp-ink', entry.stampInk);
      envelope.setAttribute('aria-label', t('当前预览的潮信：{title}，寄自 {sender}',{title:entry.title,sender:entry.sender}));
    }
  }

  function entrySearchText(entry) {
    var parts = [entry.title, entry.sender, entry.senderNote, entry.kindLabel, entry.chapterLabel, entry.packKey];
    if (entry.course && entry.course.id) parts.push(String(entry.course.id));
    var i, j, k, p, q, s;
    for (i = 0; i < entry.points.length; i++) {
      p = entry.points[i];
      if (!p) continue;
      parts.push(p.title, p.section, p.body, p.quote, p.question, p.blank, p.answer, p.key, p.explanation);
      if (Array.isArray(p.choices)) parts.push.apply(parts, p.choices);
      if (Array.isArray(p.flashcards)) {
        for (j = 0; j < p.flashcards.length; j++) {
          var card = p.flashcards[j];
          if (card) parts.push(card.front, card.back);
        }
      }
      if (Array.isArray(p.questions)) {
        for (j = 0; j < p.questions.length; j++) {
          q = p.questions[j];
          if (!q) continue;
          parts.push(q.stem, q.question, q.text, q.explanation, q.analysis);
          if (Array.isArray(q.answer)) parts.push.apply(parts, q.answer); else parts.push(q.answer);
          if (Array.isArray(q.options)) parts.push.apply(parts, q.options);
        }
      }
    }
    for (k = 0; k < entry.sources.length; k++) {
      s = entry.sources[k];
      if (!s) continue;
      parts.push(s.name, s.type);
      if (Array.isArray(s.pages)) {
        for (j = 0; j < s.pages.length; j++) {
          if (s.pages[j]) parts.push(s.pages[j].label);
        }
      }
    }
    return normalizeSearch(parts.filter(function (v) { return v !== null && v !== undefined && v !== ''; }).join('\n'));
  }

  function mountWall(root) {
    document.title = t('观澜 · 潮信邮局 · 知屿行舟');
    var entries = buildWall();
    var byKey = new Map();
    for (var i = 0; i < entries.length; i++) byKey.set(entries[i].packKey, entries[i]);
    var grid = root.querySelector('#packGrid');
    var search = root.querySelector('#packSearch');
    var tabs = Array.prototype.slice.call(root.querySelectorAll('#subjectTabs .tab'));
    var count = root.querySelector('#wallCount');
    var noResults = root.querySelector('#noResults');
    var noResultsText = root.querySelector('#noResultsText');
    var emptyWall = root.querySelector('#emptyWall');
    var wall = root.querySelector('#packWall');
    var cards = grid ? Array.prototype.slice.call(grid.querySelectorAll('.letter-card')) : [];
    var hayCache = new Map();
    var heroKey = entries.length ? entries[0].packKey : null;
    var filter = 'all';
    var heroByKey = byKey;

    function haystack(entry) {
      if (!hayCache.has(entry.packKey)) hayCache.set(entry.packKey, entrySearchText(entry));
      return hayCache.get(entry.packKey);
    }

    function applyFilters() {
      var query = normalizeSearch(search ? search.value : '');
      var tokens = query.split(/\s+/).filter(Boolean);
      var visible = 0;
      for (var n = 0; n < cards.length; n++) {
        var card = cards[n];
        var entry = heroByKey.get(card.getAttribute('data-pack'));
        var show = false;
        if (entry) {
          var kindOk = filter === 'all' ||
            (filter === 'mine' && entry.kind === 'course') ||
            (filter === 'sample' && entry.kind === 'sample');
          var searchOk = true;
          if (kindOk && tokens.length) {
            var hay = haystack(entry);
            for (var ti = 0; ti < tokens.length; ti++) {
              if (hay.indexOf(tokens[ti]) < 0) { searchOk = false; break; }
            }
          }
          show = kindOk && searchOk;
        }
        card.hidden = !show;
        if (show) visible++;
      }
      for (var a = 0; a < tabs.length; a++) {
        tabs[a].setAttribute('aria-pressed', tabs[a].getAttribute('data-filter') === filter ? 'true' : 'false');
      }
      if (count) {
        count.textContent = (filter === 'all' && !tokens.length)
          ? t('{n} 封潮信',{n:entries.length})
          : t('显示 {visible} / 共 {total} 封潮信',{visible:visible,total:entries.length});
      }
      if (noResults) noResults.hidden = !(entries.length > 0 && visible === 0);
      if (noResultsText && entries.length > 0 && visible === 0) {
        noResultsText.textContent = tokens.length
          ? t('没有找到匹配的潮信。换一个词，或切回「全部」。')
          : t('这个筛选下暂时没有潮信。');
      }
      if (emptyWall) emptyWall.hidden = entries.length !== 0;
      if (visible > 0) {
        var currentVisible = false;
        var firstVisible = null;
        for (var v = 0; v < cards.length; v++) {
          if (cards[v].hidden) continue;
          if (!firstVisible) firstVisible = cards[v];
          if (cards[v].getAttribute('data-pack') === heroKey) currentVisible = true;
        }
        if (!currentVisible && firstVisible) {
          var next = heroByKey.get(firstVisible.getAttribute('data-pack'));
          if (next) {
            heroKey = next.packKey;
            updateHero(root, next);
          }
        }
      }
    }

    for (var c = 0; c < cards.length; c++) {
      (function (card) {
        var entry = heroByKey.get(card.getAttribute('data-pack'));
        if (!entry) return;
        function showThis() {
          if (heroKey === entry.packKey) return;
          heroKey = entry.packKey;
          updateHero(root, entry);
        }
        card.addEventListener('mouseenter', showThis);
        card.addEventListener('focus', showThis);
      })(cards[c]);
    }

    for (var tb = 0; tb < tabs.length; tb++) {
      tabs[tb].addEventListener('click', function (event) {
        var target = event.currentTarget;
        filter = target.getAttribute('data-filter') || 'all';
        applyFilters();
      });
    }
    if (search) {
      search.addEventListener('input', applyFilters);
      search.addEventListener('search', applyFilters);
    }
    root.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || typeof target.closest !== 'function') return;
      var scrollBtn = target.closest('[data-tp-action="scroll-wall"]');
      if (scrollBtn && root.contains(scrollBtn)) {
        event.preventDefault();
        if (wall) {
          wall.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
          if (typeof wall.focus === 'function') wall.focus({ preventScroll: true });
        }
        return;
      }
      var resetBtn = target.closest('[data-tp-action="reset-filters"]');
      if (resetBtn && root.contains(resetBtn)) {
        event.preventDefault();
        filter = 'all';
        if (search) search.value = '';
        applyFilters();
        if (search) search.focus();
      }
    });
    applyFilters();
  }

  /* ---------------- 拆信详情页 ---------------- */

  function sourceInfoOf(entry, point) {
    var sources = entry && Array.isArray(entry.sources) ? entry.sources : [];
    var src = null;
    var i;
    for (i = 0; i < sources.length; i++) {
      var s = sources[i];
      if (s && point && point.sourceId !== null && point.sourceId !== undefined && s.id === point.sourceId) {
        src = s;
        break;
      }
    }
    var pageLabel = '';
    if (src && Array.isArray(src.pages) && point && Number.isInteger(point.page) && src.pages[point.page]) {
      pageLabel = textOf(src.pages[point.page].label);
    }
    return { source: src, pageLabel: pageLabel };
  }

  function sourceHtml(entry, point) {
    var info = sourceInfoOf(entry, point);
    if (!info.source && !info.pageLabel) return '';
    var label = firstText([info.source && info.source.name, info.pageLabel], '') ||
      firstText([info.source && info.source.name, info.pageLabel], '');
    if (info.source && info.pageLabel) label = textOf(info.source.name) + ' · ' + info.pageLabel;
    else if (info.source) label = textOf(info.source.name);
    else label = info.pageLabel;
    var canOpen = !!(entry.course && info.source && point && point.id !== null && point.id !== undefined && point.id !== '');
    if (canOpen) {
      return '<p class="point__source"><span class="point__source-label">' + h(t('原文出处')) + '</span>' +
        '<button type="button" class="source-link" data-do="source" data-c="' + esc(entry.course.id) + '" data-p="' + esc(point.id) + '" aria-label="' + h(t('查看原文出处：{label}',{label:label})) + '">' + esc(label) + '</button></p>';
    }
    return '<p class="point__source"><span class="point__source-label">' + h(t('原文出处')) + '</span><span>' + esc(label) + '</span></p>';
  }

  function pointHtml(entry, point, index) {
    var p = point || {};
    var title = firstText([p.title], t('未命名考点'));
    var section = textOf(p.section);
    var def = textOf(p.body);
    var quote = textOf(p.quote);
    var html = '<li class="point">' +
      '<span class="point__num" aria-hidden="true">' + pad2(index + 1) + '</span>' +
      '<div class="point__body">' +
      '<div class="point__top"><h3>' + esc(title) + '</h3>' + (section ? '<span class="point__role">' + esc(section) + '</span>' : '') + '</div>';
    if (def) html += '<p class="point__def">' + esc(def) + '</p>';
    if (quote && quote !== def) html += '<blockquote class="point__quote">“' + esc(quote) + '”</blockquote>';
    html += sourceHtml(entry, p);
    html += '</div></li>';
    return html;
  }

  function answerKeyLabel(index) {
    return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
  }

  function replyHtml(entry, question) {
    if (!question) return '';
    var pointTitle = firstText([question.point && question.point.title], t('这个考点'));
    var html = '<section class="reply" aria-labelledby="reply-title">' +
      '<div class="reply-head">' +
      '<p class="eyebrow">' + esc(question.eyebrow) + '</p>' +
      '<p class="reply-source">' + h(t('出自第 {n} 个考点「{title}」',{n:question.pointIndex + 1,title:pointTitle})) + '</p>' +
      '</div>' +
      '<h3 id="reply-title">' + esc(question.prompt) + '</h3>';
    if (question.kind === 'choice') {
      html += '<div class="reply-options" id="replyOptions" role="group" aria-labelledby="reply-title">';
      for (var i = 0; i < question.options.length; i++) {
        html += '<button type="button" class="reply-option" data-tp-option="' + i + '">' +
          '<span class="reply-option__key" aria-hidden="true">' + esc(answerKeyLabel(i)) + '</span>' +
          '<span class="reply-option__text">' + esc(question.options[i]) + '</span>' +
          '</button>';
      }
      html += '</div>';
    } else if (question.kind === 'fill') {
      html += '<form class="reply-fill" id="replyFill" novalidate>' +
        '<label class="sr-only" for="replyFillInput">' + h(t('填写随信一问的答案')) + '</label>' +
        '<div class="reply-fill__row">' +
        '<input class="reply-fill__input" id="replyFillInput" name="answer" type="text" autocomplete="off" spellcheck="false" placeholder="' + h(t('写下你的答案')) + '">' +
        '<button class="btn btn--seal btn--small" type="submit">' + h(t('对答案')) + '</button>' +
        '</div>' +
        '<p class="reply-fill__hint">' + h(t('不区分全半角、空格与首尾常见标点。')) + h(entry.course ? t('作答会写入这门课的练习记录。') : t('示例课程收进书架后，练习结果才会被保存。')) + '</p>' +
        '</form>';
    } else {
      html += '<p class="reply-fill__hint">' + h(t('这道考点暂无可判定的选择题或填空题，这里用闪卡自测，不计入练习记录。')) + '</p>' +
        '<div class="reply-actions"><button type="button" class="btn btn--ghost btn--small" id="revealBtn" data-tp-action="reveal" aria-controls="replyFlashAnswer" aria-expanded="false">' + h(t('翻看答案')) + '</button></div>' +
        '<div class="reply-flash__answer" id="replyFlashAnswer" tabindex="-1" hidden><strong>' + h(t('答案')) + '</strong>' + esc(question.answer) + '</div>';
    }
    html += '<p class="reply-result" id="replyResult" role="status" aria-live="polite" hidden></p>' +
      '</section>';
    return html;
  }

  function introTextOf(entry) {
    var n = entry.points.length;
    var m = entry.sources.length;
    if (!n) return t('这封信来自「{title}」，目前没有可展开的考点。',{title:entry.title});
    var lead = m > 0
      ? t('这封信来自「{title}」，共 {n} 个考点，原文出自 {m} 份资料。',{title:entry.title,n:n,m:m})
      : t('这封信来自「{title}」，共 {n} 个考点。',{title:entry.title,n:n});
    var sourceNote = entry.course ? t('引文与出处可在完整学习页里核对；') : t('收进书架后，引文与出处可在完整学习页里核对；');
    var listing = n > PACK_POINT_LIMIT
      ? t('下面先摆出前 {limit} 个，再做一道「随信一问」。',{limit:PACK_POINT_LIMIT})
      : t('下面列出了全部考点，并附一道「随信一问」。');
    return lead + sourceNote + listing;
  }

  function shelfActionsHtml(entry) {
    var course = entry.course;
    var canExport = !!(course && Array.isArray(course.sources) && entry.points.length > 0);
    if (entry.kind === 'sample') {
      if (course) {
        return '<a class="btn btn--cream" href="#course/' + esc(course.id) + '">' + h(t('已在书架 · 去完整学习页')) + '</a>' +
          (canExport ? '<button type="button" class="btn btn--line" data-do="share" data-c="' + esc(course.id) + '">' + h(t('导出课程包')) + '</button>' : '') +
          '<p class="cover__shelf-note is-ok" id="shelfNote">' + h(t('已在书架。打开完整学习页可继续练习；导出后可自行发给同学。')) + '</p>';
      }
      return '<button type="button" class="btn btn--cream" id="shelfBtn" data-tp-action="shelve" aria-pressed="false">' + h(t('收进我的书架')) + '</button>' +
        '<p class="cover__shelf-note" id="shelfNote">' + h(t('收进书架后，它会在「知屿」里留下目录，并保存你的学习记录。')) + '</p>';
    }
    return '<a class="btn btn--cream" href="#course/' + esc(course.id) + '">' + h(t('打开完整学习页 · 继续学习')) + '</a>' +
      (canExport ? '<button type="button" class="btn btn--line" data-do="share" data-c="' + esc(course.id) + '">' + h(t('导出课程包')) + '</button>' : '') +
      '<p class="cover__shelf-note is-ok" id="shelfNote">' + h(t('这是你自己的课程，已保存在{zone}；打开完整学习页可继续练习，导出后可自行发给同学。',{zone:mineZone()})) + '</p>';
  }

  function nextEntryFor(entries, entry) {
    if (!entries.length) return null;
    if (entries.length < 2) return null;
    var idx = -1;
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].packKey === entry.packKey) { idx = i; break; }
    }
    if (idx < 0) return entries[0];
    return entries[(idx + 1) % entries.length];
  }

  function detailBodyHtml(entry, entries, question) {
    var isSample = entry.kind === 'sample';
    var next = nextEntryFor(entries, entry);
    var tagFact = entry.no ? t('第 {no} 封',{no:'<span data-detail="noShort">' + pad2(entry.no) + '</span>'}) : t('这一封');
    var points = entry.points;
    var listHtml = points.slice(0, PACK_POINT_LIMIT).map(function (p, i) { return pointHtml(entry, p, i); }).join('');
    var moreHtml = '';
    if (points.length > PACK_POINT_LIMIT) {
      var moreAction = entry.course
        ? '<a class="btn btn--ghost btn--small" href="#course/' + esc(entry.course.id) + '">' + h(t('去完整学习页查看全部 {n} 个考点',{n:points.length})) + '</a>'
        : '<button type="button" class="btn btn--ghost btn--small" data-tp-action="shelve" data-sample="' + esc(entry.sampleIndex) + '">' + h(t('收进书架后查看全部 {n} 个考点',{n:points.length})) + '</button>';
      moreHtml = '<div class="point-more">' +
        '<p>' + t('这条潮信共 {total} 个考点，这里先摆出前 {limit} 个，没有悄悄省略。',{total:'<strong>' + points.length + '</strong>',limit:PACK_POINT_LIMIT}) + '</p>' +
        moreAction +
        '</div>';
    }
    var pointsHtml;
    if (!points.length) {
      pointsHtml = '<p class="letter-sheet__lead">' + h(t('这门课程暂时没有考点。')) +
        h(entry.course ? t('可以去完整学习页里添加或生成考点后再回来。') : t('收进书架后，可以在完整学习页里继续整理。')) + '</p>';
    } else {
      pointsHtml = '<ol class="point-list" id="pointList">' + listHtml + '</ol>' + moreHtml;
    }
    var progressHome = entry.course
      ? progressInner(entry.course)
      : t('尚未收进书架，暂无练对与错题记录。');
    return '<section class="detail-page">' +
      '<div class="wrap">' +
      '<nav class="breadcrumbs" aria-label="' + h(t('面包屑')) + '">' +
      '<a href="#shelf">' + h(t('观澜 · 潮信墙')) + '</a><span aria-hidden="true">/</span><span>' + h(t('拆信')) + '</span><span aria-hidden="true">/</span><span>' + esc(entry.title) + '</span>' +
      '</nav>' +
      '<div class="detail-layout">' +
      '<aside class="cover' + (isSample && entry.course ? ' is-shelved' : '') + '" id="detailCover" aria-label="' + h(t('课程包封面')) + '">' +
      '<div class="cover__top">' +
      '<p class="cover__kicker">' + h(t('封存于潮信邮局')) + '<br><strong>' + esc(entry.chapterLabel) + '</strong></p>' +
      stampSvg(entry.glyph, 'postageMask37') +
      '</div>' +
      '<p class="cover__from">' + h(t('寄自')) + ' <strong>' + esc(entry.sender) + '</strong><br><span>' + esc(entry.senderNote) + '</span></p>' +
      '<h1>' + esc(entry.title) + '</h1>' +
      '<p class="cover__chapter">' + esc(entry.chapterLabel) + '</p>' +
      '<p class="cover__summary">' + esc(entry.coverSummary) + '</p>' +
      '<dl class="cover__facts">' +
      '<div><dt>' + h(t('考点')) + '</dt><dd>' + points.length + '</dd></div>' +
      '<div><dt>' + h(t('随信问')) + '</dt><dd>' + (question ? 1 : 0) + '</dd></div>' +
      '<div><dt>' + h(t('原文出处')) + '</dt><dd>' + entry.sources.length + '</dd></div>' +
      '</dl>' +
      '<div class="cover__progress" data-tp="progress" aria-live="polite"><span>' + progressHome + '</span></div>' +
      '<p class="cover__sender">' + h(t('寄信人')) + ' <strong>' + esc(entry.sender) + '</strong><small>' + esc(entry.senderNote) + '</small></p>' +
      '<div class="cover__actions">' + shelfActionsHtml(entry) + '</div>' +
      '</aside>' +
      '<article class="letter-sheet" aria-labelledby="letter-title">' +
      '<header class="letter-sheet__head">' +
      '<div><p class="eyebrow">' + h(t('拆信')) + ' · ' + tagFact + '</p><h2 id="letter-title">' + h(t('这封信的考点')) + '</h2></div>' +
      '<p class="letter-sheet__tag">TIDE POST<br>' + h(t('真实考点 · 本页自测')) + '</p>' +
      '</header>' +
      '<p class="letter-sheet__greeting hand">' + h(t('写给下一个赶潮的人：')) + '</p>' +
      '<p class="letter-sheet__intro">' + esc(introTextOf(entry)) + '</p>' +
      pointsHtml +
      (points.length && !question ? '<p class="reply-no-quiz">' + h(t('这封信的考点暂时没有可用于随信一问的题目或答案。')) + '</p>' : '') +
      replyHtml(entry, question) +
      '<footer class="letter-sheet__foot">' +
      '<span>' + h(t('寄信人')) + ' <strong>' + esc(entry.sender) + '</strong> · ' + esc(entry.senderNote) + '</span>' +
      '<span class="letter-sheet__foot-actions">' +
      '<a class="text-link" href="#shelf">' + h(t('回到潮信墙')) + '</a>' +
      (next ? '<a class="text-link" href="#pack/' + esc(next.packKey) + '">' + h(t('继续拆下一封')) + '</a>' : '') +
      '</span>' +
      '</footer>' +
      '</article>' +
      '</div>' +
      '</div>' +
      '</section>';
  }

  function detailInvalidHtml() {
    return '<section class="detail-page">' +
      '<div class="wrap">' +
      '<nav class="breadcrumbs" aria-label="' + h(t('面包屑')) + '"><a href="#shelf">' + h(t('观澜 · 潮信墙')) + '</a><span aria-hidden="true">/</span><span>' + h(t('拆信')) + '</span></nav>' +
      '<div class="empty-state detail-empty">' +
      '<p class="eyebrow">' + h(t('信不在岸边')) + '</p>' +
      '<h1>' + h(t('没有找到这封潮信')) + '</h1>' +
      '<p class="lede">' + h(t('这封潮信可能来自已移除的示例或课程，也可能链接里的序号已经变化。可以回到潮信墙重新选择，或导入一个课程包。')) + '</p>' +
      '<p><a class="btn btn--seal" href="#shelf">' + h(t('回到潮信墙')) + '</a> <button type="button" class="btn btn--ghost" data-do="restore">' + h(t('导入课程包')) + '</button></p>' +
      '</div>' +
      '</div>' +
      '</section>';
  }

  function detailView(packId) {
    var entry = resolvePack(packId);
    var entries = buildWall();
    var holder = '<div hidden data-tp-page data-pack="' + esc(packId) + '"></div>';
    var inner;
    if (!entry) {
      inner = holder + detailInvalidHtml();
    } else {
      var question = chooseQuestion(entry);
      inner = holder + detailBodyHtml(entry, entries, question);
    }
    return wrapPage('detail', inner, entries);
  }

  function errorHtml(message) {
    return '<div id="tidepost" data-page="guanlan">' +
      '<section class="detail-page"><div class="wrap detail-empty">' +
      '<p class="eyebrow">' + h(t('潮信邮局')) + '</p>' +
      '<h1>' + h(t('潮信墙暂时没有展开')) + '</h1>' +
      '<p class="lede">' + h(t('读取{zone}课程数据时出错：{message}',{zone:mineZone(),message:message || t('未知错误')})) + '</p>' +
      '<p><a class="btn btn--seal" href="#shelf">' + h(t('重新加载观澜')) + '</a></p>' +
      '</div></section>' +
      '</div>';
  }

  /* ---------------- 交互挂载 ---------------- */

  function showResult(resultEl, question, ok, selectedText) {
    if (!resultEl || !question) return;
    resultEl.hidden = false;
    resultEl.classList.toggle('is-correct', !!ok);
    var html = '<strong>' + h(ok ? t('答对了') : t('再看一眼')) + '</strong>';
    if (question.kind === 'choice') {
      html += h(t('正确答案：')) + esc(answerKeyLabel(question.correctIndex)) + '. ' + esc(question.answer);
    } else if (question.kind === 'fill') {
      html += h(t('正确答案：')) + esc(question.answer) + (ok ? '' : '　' + h(t('你的答案：')) + esc(selectedText || t('（空）')));
    } else {
      html += h(t('答案：')) + esc(question.answer);
    }
    if (question.explanation) html += '<br>' + esc(question.explanation);
    resultEl.innerHTML = html;
  }

  function mountDetail(root) {
    var holder = root.querySelector('[data-tp-page]');
    var packId = holder ? holder.getAttribute('data-pack') : '';
    var entry = resolvePack(packId);
    document.title = (entry && entry.title ? entry.title + ' · ' : '') + t('拆信 · 知屿行舟');
    if (!packId || !entry) return;

    var question = chooseQuestion(entry);
    var optionsBox = null;
    var resultEl = null;
    var answered = false;
    var shelving = false;

    // 题目块可以被"随信一问按需装载"整块换掉（见下方 upgradeQuestion），
    // 所以所有节点引用都在 bindQuestion 里现查，换完 DOM 重新调用即可复挂。
    function bindQuestion() {
      optionsBox = root.querySelector('#replyOptions');
      resultEl = root.querySelector('#replyResult');
      answered = false;
      if (question && question.kind === 'fill') {
        var fillForm = root.querySelector('#replyFill');
        if (fillForm) fillForm.addEventListener('submit', onFillSubmit);
      }
    }

    function onFillSubmit(event) {
      event.preventDefault();
      if (answered) return;
      var form = event.currentTarget;
      var input = form.querySelector('#replyFillInput');
      var raw = input ? input.value : '';
      var normalized = normalizeCompare(raw);
      if (!normalized) {
        if (resultEl) {
          resultEl.hidden = false;
          resultEl.classList.remove('is-correct');
          resultEl.innerHTML = '<strong>' + h(t('还没有作答')) + '</strong>' + h(t('先写下你的答案，再点「对答案」。'));
        }
        if (input) {
          input.setAttribute('aria-invalid', 'true');
          input.focus();
        }
        return;
      }
      if (input) input.removeAttribute('aria-invalid');
      clearAnswered();
      var ok = normalized === normalizeCompare(question.answer);
      if (input) input.disabled = true;
      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      showResult(resultEl, question, ok, raw);
      var pending = recordAttempt(entry, question, ok, raw);
      if (pending) pending.then(function () { refreshProgress(root, entry); }, function () { /* mark() 自己会提示错误 */ });
    }

    function clearAnswered() { answered = true; }

    function answerChoice(option) {
      if (answered || !question || question.kind !== 'choice' || !optionsBox) return;
      var idx = Number(option.getAttribute('data-tp-option'));
      if (!Number.isInteger(idx) || idx < 0 || idx >= question.options.length) return;
      answered = true;
      var buttons = Array.prototype.slice.call(optionsBox.querySelectorAll('.reply-option'));
      var ok = idx === question.correctIndex;
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        var n = Number(btn.getAttribute('data-tp-option'));
        btn.disabled = true;
        if (n === question.correctIndex) btn.classList.add('is-correct');
        if (n === idx && !ok) btn.classList.add('is-wrong');
        if (n !== idx && n !== question.correctIndex) btn.classList.add('is-dim');
      }
      showResult(resultEl, question, ok, question.options[idx]);
      var pending = recordAttempt(entry, question, ok, question.options[idx]);
      if (pending) pending.then(function () { refreshProgress(root, entry); }, function () { /* mark() 自己会提示错误 */ });
    }

    function revealAnswer(button) {
      var answer = root.querySelector('#replyFlashAnswer');
      if (!answer) return;
      answer.hidden = false;
      button.disabled = true;
      button.setAttribute('aria-expanded', 'true');
      button.textContent = t('已翻看答案');
      if (typeof answer.focus === 'function') answer.focus({ preventScroll: false });
    }

    function shelf() {
      if (shelving || !entry || entry.kind !== 'sample' || entry.course) return;
      var buttons = Array.prototype.slice.call(root.querySelectorAll('[data-tp-action="shelve"]'));
      var original = buttons.map(function (b) { return b.textContent; });
      shelving = true;
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].disabled = true;
        buttons[i].textContent = t('正在收信…');
      }
      var add = window.addSampleCourse;
      if (typeof add !== 'function') {
        for (var j = 0; j < buttons.length; j++) {
          buttons[j].disabled = false;
          buttons[j].textContent = original[j];
        }
        shelving = false;
        notifyMsg('当前无法收进书架，请刷新页面后重试。'); // notify 出口内部已套 t()，此处不重复包裹
        return;
      }
      var promise;
      try { promise = Promise.resolve(add(entry.sampleIndex)); } catch (e) { promise = Promise.reject(e); }
      promise.then(function () {
        var courses = getStateCourses();
        var samples = getSamples();
        var added = null;
        for (var k = 0; k < courses.length; k++) {
          if (isSampleBacked(courses[k], samples) && Number(courses[k].sample) === entry.sampleIndex) { added = courses[k]; break; }
        }
        shelving = false;
        if (!added) {
          // addSampleCourse 失败时会自己 notify；这里只恢复按钮，避免假成功。
          for (var b = 0; b < buttons.length; b++) {
            buttons[b].disabled = false;
            buttons[b].textContent = original[b];
          }
          return;
        }
        for (var a = 0; a < buttons.length; a++) {
          buttons[a].disabled = true;
          buttons[a].textContent = t('已在书架');
          buttons[a].setAttribute('aria-pressed', 'true');
        }
        var note = root.querySelector('#shelfNote');
        if (note) {
          note.textContent = t('已收进书架。打开完整学习页可继续练习。');
          note.classList.add('is-ok');
        }
      }, function () {
        shelving = false;
        for (var b = 0; b < buttons.length; b++) {
          buttons[b].disabled = false;
          buttons[b].textContent = original[b];
        }
      });
    }

    root.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || typeof target.closest !== 'function') return;
      var shelfBtn = target.closest('[data-tp-action="shelve"]');
      if (shelfBtn && root.contains(shelfBtn)) {
        event.preventDefault();
        shelf();
        return;
      }
      var revealBtn = target.closest('[data-tp-action="reveal"]');
      if (revealBtn && root.contains(revealBtn)) {
        event.preventDefault();
        revealAnswer(revealBtn);
        return;
      }
      var option = target.closest('.reply-option[data-tp-option]');
      if (option && optionsBox && optionsBox.contains(option)) {
        event.preventDefault();
        answerChoice(option);
      }
    });

    bindQuestion();

    // 随信一问按需装载（lazy-study-content）：摘要形态的考点不带 questions/flashcards，
    // 首轮渲染走派生题面（question/blank/key/choices，仍是真实首题）。这里在挂载后逐点
    // 回源（上限 12 点，够第一道题为止），若从真题库挑出了不同的题、且用户还没作答，
    // 才整页重渲染并复挂绑定——绝不动已给出的作答。装载失败静默保留派生题（题是真的，只是浅）。
    if (entry.course && typeof ensurePointStudy === 'function' && typeof pointHasStudy === 'function') {
      (async function upgradeQuestion() {
        var pts = entry.points || [];
        var scanned = 0;
        for (var i = 0; i < pts.length && scanned < 12; i++) {
          var pt = pts[i];
          if (!pt || !pt.id || pointHasStudy(pt)) continue;
          scanned++;
          try { await ensurePointStudy(entry.course.id, pt.id); } catch (e) { return; }
        }
        if (answered) return;
        var next = chooseQuestion(entry);
        var same = (!next && !question) || !!next && !!question &&
          next.kind === question.kind && next.pointIndex === question.pointIndex && next.prompt === question.prompt;
        if (same) return;
        question = next;
        var tmp = document.createElement('div');
        tmp.innerHTML = detailView(packId);
        var fresh = tmp.querySelector('#tidepost');
        if (!fresh) return;
        root.innerHTML = fresh.innerHTML; // root 自身与挂在它上面的点击代理保留，只换页面内容
        bindQuestion();
      })();
    }
  }

  /* ---------------- 导出接口 ---------------- */

  function tidepostView() {
    try {
      var parts = getRouteParts();
      if (parts[0] === 'pack') return detailView(decodePackId(parts[1] || ''));
      return wallView();
    } catch (error) {
      if (typeof console !== 'undefined' && console.error) console.error('[tidepost] render failed', error);
      var page = 'guanlan';
      try { if (getRouteParts()[0] === 'pack') page = 'detail'; } catch (e) { /* ignore */ }
      var html = errorHtml(error && error.message ? error.message : String(error));
      return page === 'detail' ? html.replace('data-page="guanlan"', 'data-page="detail"') : html;
    }
  }

  function tidepostMount() {
    var root = document.getElementById('tidepost');
    if (!root) return;
    if (root.getAttribute('data-tidepost-mounted') === '1') return;
    root.setAttribute('data-tidepost-mounted', '1');
    try {
      if (root.getAttribute('data-page') === 'detail') mountDetail(root);
      else mountWall(root);
    } catch (error) {
      if (typeof console !== 'undefined' && console.error) console.error('[tidepost] mount failed', error);
    }
  }

  window.tidepostView = tidepostView;
  window.tidepostMount = tidepostMount;
})();
