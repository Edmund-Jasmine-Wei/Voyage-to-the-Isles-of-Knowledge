/* 潮信邮局 · 我的资料收信台（#inbox）与知屿编目室（#catalog/<courseId>）
   只读取当前工作区的 state.courses / sources / points；不写入、不伪造演示数据。
   导出：window.inboxView() / window.inboxMount() / window.catalogView(c) / window.catalogMount() */
(function () {
  'use strict';

  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  var SEARCH_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
  var UPLOAD_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>';
  var PACK_ICON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>';

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return ESC_MAP[ch]; });
  }

  // D5 同族分版话术（与 tidepost.js mineZone 同口径）：账户版不说「本机工作区」。
  function mineZone() {
    try { if (typeof accountMode !== 'undefined' && accountMode) return '服务器上的个人空间'; } catch (e) {}
    return '本机工作区';
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function cleanText(value) {
    if (value == null) return '';
    if (Array.isArray(value)) return value.map(cleanText).filter(Boolean).join('、');
    return String(value).replace(/\s+/g, ' ').trim();
  }

  function getStateObj() {
    try { if (typeof state !== 'undefined' && state) return state; } catch (e) { /* not loaded */ }
    try { return window.state && typeof window.state === 'object' ? window.state : null; } catch (e) { return null; }
  }

  function allCourses() {
    var s = getStateObj();
    return s ? asArray(s.courses).filter(function (c) { return c && typeof c === 'object'; }) : [];
  }

  function pointsOf(c) {
    return c ? asArray(c.points) : [];
  }

  function sourcesOf(c) {
    return c ? asArray(c.sources) : [];
  }

  function getCourseById(id) {
    if (!id) return null;
    try { if (typeof getCourse === 'function') { var found = getCourse(id); if (found) return found; } } catch (e) { /* fall through */ }
    var list = allCourses();
    for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
    return null;
  }

  function chosenCourse() {
    try { if (typeof selectedCourse === 'function') return selectedCourse() || null; } catch (e) { /* not available */ }
    return null;
  }

  function hashParts() {
    return String(location.hash || '').replace(/^#/, '').split('/').filter(Boolean);
  }

  function courseFromRoute() {
    var parts = hashParts();
    return parts[0] === 'catalog' && parts[1] ? getCourseById(parts[1]) : null;
  }

  function firstUsefulCourse() {
    var list = allCourses();
    for (var i = 0; i < list.length; i++) if (pointsOf(list[i]).length) return list[i];
    return list[0] || null;
  }

  function resolveCatalogCourse(cArg) {
    return cArg || courseFromRoute() || chosenCourse() || firstUsefulCourse();
  }

  function pad2(n) {
    var v = Number(n);
    return isFinite(v) && v >= 0 ? String(Math.trunc(v)).padStart(2, '0') : '—';
  }

  function sampleCourse(c) {
    return c && c.sample != null && c.sample !== '' && Number.isFinite(Number(c.sample));
  }

  function packIdFor(c) {
    return sampleCourse(c) ? 's' + Number(c.sample) : 'c' + (c ? c.id : '');
  }

  function shortId(c) {
    return String(c && c.id || '').replace(/[^0-9a-zA-Z]/g, '').slice(0, 6);
  }

  function optionLabel(c, list) {
    var name = c.name || t('未命名课程');
    var dup = list.filter(function (x) { return x && x.name === c.name; }).length > 1;
    if (dup) name += ' · ' + shortId(c);
    if (sampleCourse(c)) name += ' · ' + t('示例');
    return name;
  }

  function listLabel(c, list) {
    return optionLabel(c, list);
  }

  function sourcePageLabel(c, p) {
    var s = null;
    try { if (typeof sourceOf === 'function') s = sourceOf(c, p); } catch (e) { /* fall through */ }
    if (!s) {
      var sources = sourcesOf(c);
      for (var i = 0; i < sources.length; i++) if (String(sources[i].id) === String(p.sourceId)) { s = sources[i]; break; }
    }
    if (!s) return '';
    var pages = asArray(s.pages);
    var page = p.page == null ? null : pages[Number(p.page)];
    var label = page && page.label ? cleanText(page.label) : '';
    return cleanText(s.name) + (label ? ' · ' + label : '');
  }

  function fileKindOf(source) {
    var name = cleanText(source && source.name);
    var m = name.match(/\.([a-zA-Z0-9]{1,8})$/);
    if (m) return m[1].toUpperCase();
    var tp = cleanText(source && source.type);
    return tp || t('资料');
  }

  function pointSearchText(c, p) {
    var source = null;
    try { if (typeof sourceOf === 'function') source = sourceOf(c, p); } catch (e) { /* fall through */ }
    return [
      p.title, p.section, p.body, p.quote, p.explanation, p.reason,
      p.question, p.answer, p.blank, p.key, source && source.name
    ].map(cleanText).filter(Boolean).join(' ').toLowerCase();
  }

  function sectionsOf(points) {
    var out = [];
    points.forEach(function (p) {
      var s = cleanText(p.section);
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }

  function previewFields(c, p, index, total) {
    var quoteText = cleanText(p.quote) || cleanText(p.body);
    var defText = cleanText(p.explanation);
    if (defText && (defText === quoteText || defText === cleanText(p.body))) defText = '';
    var sourceText = sourcePageLabel(c, p);
    return {
      label: cleanText(p.quote) ? t('原文摘录') : t('考点要点'),
      no: pad2(index + 1) + ' / ' + pad2(total),
      title: cleanText(p.title) || t('未命名考点'),
      role: cleanText(p.reason) || t('考点'),
      quote: quoteText,
      source: sourceText || t('未标原文出处'),
      def: defText
    };
  }

  function rowHtml(p, index, selected) {
    return '<button type="button" class="ledger-row" data-zp-index="' + index + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
      '<span class="ledger-row__no">' + pad2(index + 1) + '</span>' +
      '<span class="ledger-row__main"><strong>' + esc(cleanText(p.title) || t('未命名考点')) + '</strong><small>' + esc(cleanText(p.section) || t('未分章节')) + '</small></span>' +
      '<span class="ledger-row__role">' + esc(cleanText(p.reason) || t('考点')) + '</span>' +
      '</button>';
  }

  function navLinks(c, active, footer) {
    var catalogHref = c ? '#catalog/' + esc(c.id) : '#catalog';
    var seaHref = c ? '#sea/' + esc(c.id) : '#catalog';
    var items = [
      ['观澜', '#shelf', 'shelf'],
      ['我的资料', '#inbox', 'inbox'],
      ['知屿', catalogHref, 'catalog'],
      ['行海', seaHref, 'sea'],
      ['复习计划', '#plan', 'plan'],
      ['错题本', '#wrong', 'wrong']
    ];
    return items.map(function (item) {
      var current = !footer && active === item[2] ? ' aria-current="page"' : '';
      return '<a href="' + item[1] + '"' + current + '>' + h(t(item[0])) + '</a>';
    }).join('');
  }

  function headerHtml(active, c) {
    var sub = active === 'inbox' ? t('潮信邮局 · 我的资料') : t('潮信邮局 · 编目室');
    return '<header class="post-header">' +
      '<div class="wrap post-header__inner">' +
      '<a class="brand" href="#shelf" aria-label="' + h(t('知屿行舟 · 潮信邮局')) + '">' +
      '<img class="brand__logo" src="assets/logo-mark.png" alt="" width="38" height="38">' +
      '<span class="brand__copy"><span class="brand__name">' + h(t('知屿行舟')) + '</span><span class="brand__sub">' + esc(sub) + '</span></span>' +
      '</a>' +
      '<nav class="post-nav" aria-label="' + h(t('主导航')) + '">' + navLinks(c, active, false) + '</nav>' +
      '<div class="post-header__actions">' +
      '<button type="button" class="btn btn--seal btn--small" data-do="import" aria-label="' + h(t('上传资料')) + '">' + UPLOAD_ICON + '<span>' + h(t('上传资料')) + '</span></button>' +
      '</div>' +
      '</div>' +
      '</header>';
  }

  function footerHtml(c) {
    var note = t('资料与考点来自{zone}；示例课程由知屿内置，导入与导出均为课程包文件。', { zone: t(mineZone()) });
    return '<footer class="site-footer">' +
      '<div class="wrap site-footer__inner">' +
      '<div class="site-footer__brand">' +
      '<img src="assets/logo-mark.png" alt="" width="28" height="28">' +
      '<div><strong>' + h(t('知屿行舟')) + '</strong><span>' + h(t('潮信邮局 · 日间海图 × 纸质邮局')) + '<br>' + esc(note) + '</span></div>' +
      '</div>' +
      '<p class="site-footer__meta">TIDE POST / DAYLIGHT EDITION<br>' + h(t('日间海图 × 纸质邮局')) + '</p>' +
      '<nav class="site-footer__nav" aria-label="' + h(t('页脚导航')) + '">' + navLinks(c, '', true) + '</nav>' +
      '</div>' +
      '</footer>';
  }

  function renderPage(page, c, inner) {
    var root = '<div id="tidepost" data-page="' + esc(page) + '"' + (c ? ' data-course-id="' + esc(c.id) + '"' : '') + '>';
    return root + headerHtml(page, c) + inner + footerHtml(c) + '</div>';
  }

  /* ---------------- 38 · 我的资料 · 收信台 ---------------- */

  function inboxView() {
    var courses = allCourses();
    var files = [];
    courses.forEach(function (c) {
      sourcesOf(c).forEach(function (s) { files.push({ c: c, s: s }); });
    });
    var readyCourses = courses.filter(function (c) { return pointsOf(c).length > 0; }).length;
    var totalPages = files.reduce(function (n, entry) { return n + asArray(entry.s.pages).length; }, 0);
    var selected = chosenCourse() || firstUsefulCourse();
    var c = selected && files.some(function (entry) { return entry.c === selected; }) ? selected : (files[0] ? files[0].c : selected);
    document.title = t('我的资料 · 知屿行舟');

    var rows = files.map(function (entry, index) {
      var coursePoints = pointsOf(entry.c).length;
      var ready = coursePoints > 0;
      var meta = [fileKindOf(entry.s), t('{n} 处原文', { n: asArray(entry.s.pages).length }), listLabel(entry.c, courses), t('{n} 个考点', { n: coursePoints })].filter(Boolean).join(' · ');
      var action = ready
        ? '<span class="file-status is-ready">' + h(t('可寄出')) + '</span>' +
          '<button class="btn btn--small btn--ghost shareBtn" type="button" data-do="share" data-c="' + esc(entry.c.id) + '" aria-label="' + h(t('封成潮信：分享「{name}」课程包', { name: entry.c.name })) + '">' + h(t('封成潮信')) + '</button>'
        : '<span class="file-status">' + h(t('待编目')) + '</span>' +
          '<a class="btn btn--small btn--ghost" href="#catalog/' + esc(entry.c.id) + '">' + h(t('去编目')) + '</a>';
      return '<li class="file-row" data-ready="' + (ready ? 'true' : 'false') + '" data-pages="' + asArray(entry.s.pages).length + '">' +
        '<span class="file-row__no">' + pad2(index + 1) + '</span>' +
        '<div class="file-row__body">' +
        '<h3 class="file-row__name">' + esc(cleanText(entry.s.name) || t('未命名资料')) + '</h3>' +
        '<p class="file-row__meta">' + esc(meta) + '</p>' +
        '</div>' +
        '<div class="file-row__side">' + action + '</div>' +
        '</li>';
    }).join('');

    var fileList = rows
      ? '<ul class="file-list" id="fileList">' + rows + '</ul>'
      : '<p class="zp-empty">' + h(t('收信台里还没有资料。')) + '<br>' + h(t('从「上传资料」开始，把第一份课件或笔记放进来。')) + '</p>';

    var stats = '<dl class="inbox-stats" aria-label="' + h(t('收信台概况')) + '">' +
      '<div class="inbox-stat"><dt>' + h(t('收信台里的资料')) + '</dt><dd><span id="statReceived">' + pad2(files.length) + '</span><small>' + h(t('份')) + '</small></dd></div>' +
      '<div class="inbox-stat"><dt>' + h(t('可以封成潮信')) + '</dt><dd><span id="statReady">' + pad2(readyCourses) + '</span><small>' + h(t('门')) + '</small></dd></div>' +
      '<div class="inbox-stat"><dt>' + h(t('可回到的原文处')) + '</dt><dd><span id="statPages">' + pad2(totalPages) + '</span><small>' + h(t('处')) + '</small></dd></div>' +
      '</dl>';

    var inner = '<section class="inbox-page" aria-labelledby="inbox-title">' +
      '<section class="wrap inbox-hero">' +
      '<div>' +
      '<p class="eyebrow">' + h(t('我的资料 · 收信台')) + '</p>' +
      '<h1 id="inbox-title">' + h(t('先收信，')) + '<br>' + h(t('再')) + '<em>' + h(t('寄信')) + '</em>' + h(t('。')) + '</h1>' +
      '<p class="lede">' + h(t('上传不是终点。每一份资料都会先在这里落位，再被拆成碎片、编成考点，最后才成为一封可以寄出的潮信。')) + '</p>' +
      stats +
      '</div>' +
      '<div class="inbox-hero__scene" role="img" aria-label="' + h(t('一只绿色的邮筒，里面露出一封潮信')) + '">' +
      '<div class="mailbox" aria-hidden="true">' +
      '<span class="mailbox__post"></span><span class="mailbox__letter"></span>' +
      '<span class="mailbox__box"><span class="mailbox__label">' + h(t('收 信 台')) + '</span></span><span class="mailbox__flag"></span>' +
      '</div>' +
      '</div>' +
      '</section>' +
      '<section class="wrap inbox-grid" id="uploadPanel" aria-label="' + h(t('收信台上传与资料清单')) + '">' +
      '<div class="upload-panel">' +
      '<p class="eyebrow">' + h(t('投信 · 上传资料')) + '</p>' +
      '<h2>' + h(t('把资料投进来，')) + '<br>' + h(t('让潮水替你翻到')) + '<br>' + h(t('那一处。')) + '</h2>' +
      '<p class="upload-panel__sub">' + h(t('资料上岸后，会被拾成碎片、编进考点，再让观澜替你寄给下一位赶潮的人。')) + '</p>' +
      '<button class="mail-slot" type="button" data-do="import">' +
      '<span class="mail-slot__slot" aria-hidden="true"></span>' +
      '<strong>' + h(t('点一下，把资料投进来')) + '</strong>' +
      '<span>PDF / DOCX / PPTX / TXT / MD · ' + h(t('可一次放多份')) + '</span>' +
      '</button>' +
      '<p class="upload-panel__hint">' + h(t('会打开现有的导入窗口；资料保存在{zone}。', { zone: t(mineZone()) })) + '</p>' +
      '<div class="inbox-rules"><strong>' + h(t('入站规则')) + '</strong>' + h(t('资料上传后归属到所选课程；同一门课可以有多份资料。')) + '</div>' +
      '<p class="zp-more"><a class="text-link" href="#home">' + h(t('打开学习总览 →')) + '</a></p>' +
      '</div>' +
      '<div class="files-panel">' +
      '<div class="files-panel__head">' +
      '<div><p class="eyebrow">' + h(t('收信簿 · 已上岸')) + '</p><h2>' + h(t('已经寄到岸边的资料')) + '</h2></div>' +
      '<span class="files-panel__count" id="filesCount" aria-live="polite">' + h(t('{n} 份', { n: files.length })) + '</span>' +
      '</div>' +
      fileList +
      '<p class="files-panel__foot">' + h(t('「封成潮信」按整门课程打包，会带上本课程全部考点；分享前可逐条检查，原始文件名不会随课程包外传。')) + '</p>' +
      '</div>' +
      '</section>' +
      '</section>';

    return renderPage('inbox', c, inner);
  }

  function inboxMount() {
    /* 收信台的上传、分享、跳转均走现有全局 data-do / hash 路由；这里保留挂载接口。 */
  }

  /* ---------------- 39 · 知屿 · 编目室 ---------------- */

  function emptyCatalog(c) {
    return '<section class="zhiyu-page" aria-labelledby="zhiyu-title">' +
      '<div class="wrap">' +
      '<section class="zhiyu-hero">' +
      '<div><p class="eyebrow">' + h(t('知屿 · 编目室')) + '</p><h1 id="zhiyu-title">' + h(t('把散落的考点，')) + '<em>' + h(t('编成一册。')) + '</em></h1>' +
      '<p class="lede">' + h(t('这里是资料上岸后的第一站：先按课程归位，再把原文里真正值得留下的句子，一条一条编成考点。')) + '</p></div>' +
      '</section>' +
      '<p class="zp-empty">' + h(t('工作区里还没有课程。先去收信台导入资料，再回来编目。')) + '<br><a class="btn btn--seal btn--small" href="#inbox">' + h(t('去收信台 →')) + '</a></p>' +
      '</div>' +
      '</section>';
  }

  function catalogView(cArg) {
    var courses = allCourses();
    var c = resolveCatalogCourse(cArg);
    if (!c) {
      document.title = t('知屿 · 知屿行舟');
      return renderPage('catalog', null, emptyCatalog(null));
    }
    document.title = (c.name ? c.name + ' · ' : '') + t('知屿 · 知屿行舟');

    var points = pointsOf(c);
    var sources = sourcesOf(c);
    var sections = sectionsOf(points);
    var parts = hashParts();
    var wantedId = parts[0] === 'catalog' && parts[2] ? parts[2] : '';
    var initialIndex = 0;
    if (wantedId) {
      var found = points.findIndex(function (p) { return String(p.id) === String(wantedId); });
      if (found >= 0) initialIndex = found;
    }
    var initialPoint = points.length ? points[initialIndex] : null;
    var fields = initialPoint ? previewFields(c, initialPoint, initialIndex, points.length) : null;
    var duplicate = courses.filter(function (x) { return x && x.name === c.name; }).length > 1;
    var options = courses.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (String(x.id) === String(c.id) ? ' selected' : '') + '>' + esc(optionLabel(x, courses)) + '</option>';
    }).join('');
    var sectionOptions = '<option value="">' + h(t('全部章节')) + '</option>' + sections.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + '</option>';
    }).join('');
    var rows = points.length ? points.map(function (p, index) {
      return rowHtml(p, index, index === initialIndex);
    }).join('') : '<p class="zp-empty">' + h(t('这门课程还没有考点。先去完整知屿添加资料或生成考点。')) + '</p>';
    var quoteHtml = fields
      ? '<blockquote data-zhiyu="quote"' + (fields.quote ? '' : ' hidden') + '>' + esc(fields.quote) + '</blockquote>'
      : '<blockquote data-zhiyu="quote" hidden></blockquote>';
    var defHtml = fields && fields.def
      ? '<p class="excerpt-panel__def" data-zhiyu="def">' + esc(fields.def) + '</p>'
      : '<p class="excerpt-panel__def" data-zhiyu="def" hidden></p>';
    var sourceHtml = fields
      ? '<p class="excerpt-panel__source" data-zhiyu="source">' + esc(fields.source) + '</p>'
      : '<p class="excerpt-panel__source" data-zhiyu="source" hidden></p>';
    var packCta = points.length
      ? '<a class="btn btn--cream btn--small" id="sendPack" href="#pack/' + esc(packIdFor(c)) + '">' + PACK_ICON + h(t('带着这封去观澜')) + '</a>'
      : '';
    var hint = duplicate ? '<p class="zp-course-hint">' + h(t('同名课程以短编号区分；当前编号：{id}。', { id: shortId(c) })) + '</p>' : '';
    var note = h(t('本课程有')) + ' <b>' + points.length + '</b> ' + h(t('个考点、')) + '<b>' + sources.length + '</b> ' + h(t('份原文资料。')) +
      (sampleCourse(c) ? h(t('这是知屿内置示例课程。')) : h(t('数据来自当前工作区。')));

    var inner = '<section class="zhiyu-page" aria-labelledby="zhiyu-title">' +
      '<div class="wrap">' +
      '<section class="zhiyu-hero">' +
      '<div>' +
      '<p class="eyebrow">' + h(t('知屿 · 编目室')) + '</p>' +
      '<h1 id="zhiyu-title">' + h(t('把散落的考点，')) + '<em>' + h(t('编成一册。')) + '</em></h1>' +
      '<p class="lede">' + h(t('这里是资料上岸后的第一站：先按课程归位，再把原文里真正值得留下的句子，一条一条编成考点。')) + '</p>' +
      '</div>' +
      '<div class="zhiyu-hero__aside">' +
      '<label class="course-picker" for="courseSelect">' +
      '<span>' + h(t('正在编目 · 选择课程')) + '</span>' +
      '<select id="courseSelect">' + options + '</select>' +
      '</label>' +
      '<p class="zhiyu-hero__note">' + note + '</p>' +
      '<a class="text-link zp-full-link" href="#course/' + esc(c.id) + '">' + h(t('打开完整知屿 →')) + '</a>' +
      hint +
      '</div>' +
      '</section>' +
      '<div class="zhiyu-layout">' +
      '<section class="ledger" aria-labelledby="ledgerTitle">' +
      '<div class="ledger__head">' +
      '<div><p class="eyebrow">' + h(t('编目册 · 考点')) + '</p><h2 id="ledgerTitle">' + esc(c.name || t('未命名课程')) + ' · ' + h(t('编目册')) + '</h2></div>' +
      '<span class="ledger__count" id="ledgerCount" aria-live="polite">' + h(t('{n} 条', { n: points.length })) + '</span>' +
      '</div>' +
      '<div class="zp-ledger-tools">' +
      '<label class="search">' + SEARCH_ICON + '<input type="search" id="ledgerSearch" aria-label="' + h(t('搜索考点')) + '" placeholder="' + h(t('搜考点、章节或原文…')) + '"></label>' +
      '<select id="ledgerSection" aria-label="' + h(t('按章节筛选')) + '">' + sectionOptions + '</select>' +
      '</div>' +
      '<div class="ledger__list" id="ledgerRows" role="group" aria-label="' + h(t('课程考点')) + '">' + rows + '</div>' +
      '</section>' +
      '<aside class="excerpt-panel" aria-label="' + h(t('选中的原文摘录')) + '">' +
      '<p class="eyebrow" data-zhiyu="label">' + esc(fields ? fields.label : t('原文摘录')) + '</p>' +
      '<p class="excerpt-panel__no" data-zhiyu="no">' + esc(fields ? fields.no : '— / —') + '</p>' +
      '<h2 data-zhiyu="title">' + esc(fields ? fields.title : t('这门课程还没有考点')) + '</h2>' +
      '<p class="excerpt-panel__role" data-zhiyu="role">' + esc(fields ? fields.role : t('先去完整知屿添加资料或生成考点。')) + '</p>' +
      quoteHtml +
      sourceHtml +
      defHtml +
      '<div class="excerpt-panel__foot">' +
      '<span class="excerpt-panel__stamp">' + h(t('知屿已阅')) + '</span>' +
      packCta +
      '</div>' +
      '</aside>' +
      '</div>' +
      '<p class="zhiyu-note">' + h(t('编目只负责把原文对齐；是否值得记住，仍由你决定。')) + ' <a class="text-link" href="#course/' + esc(c.id) + '">' + h(t('打开完整知屿 →')) + '</a></p>' +
      '</div>' +
      '</section>';

    return renderPage('catalog', c, inner);
  }

  function catalogMount() {
    var root = document.querySelector('#tidepost[data-page="catalog"]');
    if (!root) return;
    var c = getCourseById(root.getAttribute('data-course-id'));
    if (!c) return;
    var courses = allCourses();
    var points = pointsOf(c);
    var rowsBox = root.querySelector('#ledgerRows');
    var countEl = root.querySelector('#ledgerCount');
    var search = root.querySelector('#ledgerSearch');
    var sectionSel = root.querySelector('#ledgerSection');
    var preview = root.querySelector('.excerpt-panel');
    var courseSelect = root.querySelector('#courseSelect');
    if (!rowsBox) return;

    var parts = hashParts();
    var wanted = parts[0] === 'catalog' && parts[2] ? parts[2] : '';
    var selectedIndex = -1;
    for (var i = 0; i < points.length; i++) {
      if (wanted && String(points[i].id) === String(wanted)) { selectedIndex = i; break; }
    }
    if (selectedIndex < 0 && points.length) selectedIndex = 0;

    function setText(sel, value) {
      var el = preview ? preview.querySelector(sel) : null;
      if (el) el.textContent = value;
    }
    function setHidden(sel, hidden) {
      var el = preview ? preview.querySelector(sel) : null;
      if (el) el.hidden = !!hidden;
    }
    function paint(entry) {
      if (!preview) return;
      if (!entry) {
        setText('[data-zhiyu="label"]', t('原文摘录'));
        setText('[data-zhiyu="no"]', '— / —');
        setText('[data-zhiyu="title"]', t('没有匹配的考点'));
        setText('[data-zhiyu="role"]', t('换一个关键词或章节再试。'));
        setHidden('[data-zhiyu="quote"]', true);
        setHidden('[data-zhiyu="source"]', true);
        setHidden('[data-zhiyu="def"]', true);
        return;
      }
      var f = previewFields(c, entry.p, entry.index, points.length);
      setText('[data-zhiyu="label"]', f.label);
      setText('[data-zhiyu="no"]', f.no);
      setText('[data-zhiyu="title"]', f.title);
      setText('[data-zhiyu="role"]', f.role);
      setText('[data-zhiyu="quote"]', f.quote);
      setHidden('[data-zhiyu="quote"]', !f.quote);
      setText('[data-zhiyu="source"]', f.source);
      setHidden('[data-zhiyu="source"]', !f.source);
      setText('[data-zhiyu="def"]', f.def);
      setHidden('[data-zhiyu="def"]', !f.def);
    }
    function renderRows(shown) {
      rowsBox.innerHTML = shown.length ? shown.map(function (x) {
        return rowHtml(x.p, x.index, x.index === selectedIndex);
      }).join('') : '<p class="zp-empty">' + h(t('没有符合条件的考点。换个关键词或章节试试。')) + '</p>';
    }
    function applyFilters() {
      var q = cleanText(search && search.value).toLowerCase();
      var section = sectionSel ? sectionSel.value : '';
      var shown = [];
      points.forEach(function (p, index) {
        if (section && cleanText(p.section) !== section) return;
        if (q && pointSearchText(c, p).indexOf(q) < 0) return;
        shown.push({ p: p, index: index });
      });
      var current = shown.filter(function (x) { return x.index === selectedIndex; })[0];
      if (!current) {
        selectedIndex = shown.length ? shown[0].index : -1;
        current = shown.length ? shown[0] : null;
      }
      renderRows(shown);
      if (countEl) countEl.textContent = (q || section) ? t('{n} / {m} 条', { n: shown.length, m: points.length }) : t('{n} 条', { n: points.length });
      paint(current);
    }

    if (courseSelect) {
      courseSelect.addEventListener('change', function () {
        if (courseSelect.value) location.hash = '#catalog/' + courseSelect.value;
      });
    }
    if (search) search.addEventListener('input', applyFilters);
    if (sectionSel) sectionSel.addEventListener('change', applyFilters);
    rowsBox.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('.ledger-row') : null;
      if (!target || !rowsBox.contains(target)) return;
      var index = Number(target.getAttribute('data-zp-index'));
      if (!isFinite(index) || index < 0 || index >= points.length) return;
      selectedIndex = index;
      Array.prototype.forEach.call(rowsBox.querySelectorAll('.ledger-row'), function (btn) {
        btn.setAttribute('aria-pressed', btn === target ? 'true' : 'false');
      });
      paint({ p: points[index], index: index });
    });

    applyFilters();
  }

  window.inboxView = inboxView;
  window.inboxMount = inboxMount;
  window.catalogView = catalogView;
  window.catalogMount = catalogMount;
})();
