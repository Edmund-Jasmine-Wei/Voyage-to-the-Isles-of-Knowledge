(function () {
  "use strict";

  const DAY = 86400000;
  const h = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
  const pad2 = (value) => String(value).padStart(2, "0");

  // D5 同族分版话术（评审 honest-6 同款）：账户版页脚不说「本机工作区」，本机原样。
  const zoneName = () => {
    try { if (typeof accountMode !== "undefined" && accountMode) return "服务器上的个人空间"; } catch (e) {}
    return "本机工作区";
  };

  function parseDay(value) {
    const parts = String(value || "").slice(0, 10).split("-").map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function currentDay() {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  }

  function diffDays(from, to) {
    return Math.round((to.getTime() - from.getTime()) / DAY);
  }

  function daysAgo(value) {
    const day = parseDay(value);
    return day ? Math.max(0, diffDays(day, currentDay())) : null;
  }

  function dueInfo(point) {
    const next = parseDay(point.track && point.track.next);
    if (!next) return { label: "待温", due: false };
    const diff = diffDays(currentDay(), next);
    if (diff <= 0) return { label: diff === 0 ? "今日" : `逾 ${-diff} 日`, due: true };
    return { label: diff === 1 ? "明日" : `${diff} 日后`, due: false };
  }

  function ageInfo(point) {
    const days = daysAgo(point.track && point.track.day);
    if (days === null) return { days: null, label: "" };
    return { days, label: days === 0 ? "今日" : `${days} 日前` };
  }

  function missedRows() {
    const rows = [];
    // honest-polish D1：#wrong 页本体与侧栏徽标 navCount('wrong') 同源——
    // 示例课的种子错题不是你的错题（统一谓词 c.sample==null，对齐周卡口径）。
    for (const course of state.courses.filter((course) => course.sample == null)) {
      for (const point of course.points.filter(missed)) {
        rows.push({ c: course, p: point, index: rows.length });
      }
    }
    return rows;
  }

  function dueTotal(rows) {
    return rows.filter((row) => dueInfo(row.p).due).length;
  }

  function wrongTotal(rows) {
    return rows.reduce((sum, row) => sum + (Number(row.p.track && row.p.track.miss) || 0), 0);
  }

  function oldestDays(rows) {
    return rows.reduce((max, row) => {
      const age = ageInfo(row.p);
      return age.days === null ? max : Math.max(max, age.days);
    }, 0);
  }

  function examTag() {
    let nearest = null;
    for (const course of state.courses) {
      if (!course.exam) continue;
      const left = remaining(course);
      if (left < 0) continue;
      if (nearest === null || left < nearest) nearest = left;
    }
    if (nearest === null) {
      return `<p class="zj-exam-tag" aria-label="还没安排考试">
        <span class="zj-exam-tag__ridge">最近考期</span>
        <span class="zj-exam-tag__days">尚未排定</span>
      </p>`;
    }
    if (nearest === 0) {
      return `<p class="zj-exam-tag" aria-label="最近大考今日开考">
        <span class="zj-exam-tag__ridge">距最近大考</span>
        <span class="zj-exam-tag__days"><b>今日</b> 开考</span>
      </p>`;
    }
    return `<p class="zj-exam-tag" aria-label="距最近大考 ${nearest} 日">
      <span class="zj-exam-tag__ridge">距最近大考</span>
      <span class="zj-exam-tag__days"><b data-head-days>${nearest}</b> 日</span>
    </p>`;
  }

  function headerMarkup() {
    const selected = selectedCourse();
    const courseHref = selected ? `#atlas/${h(selected.id)}` : "#home";
    const seaHref = selected ? `#sea/${h(selected.id)}` : "#home";
    return `<header class="zj-header">
      <div class="wrap zj-header__inner">
        <a class="brand" href="#home" aria-label="知屿行舟 · 朱卷勘误">
          <span class="brand__disc" aria-hidden="true"><img src="assets/logo-mark.png" alt=""></span>
          <span class="brand__text">
            <span class="brand__name">知屿行舟</span>
            <span class="zj-brand__sub">朱卷勘误 · 错题本</span>
          </span>
        </a>
        <nav class="site-nav" aria-label="主导航">
          <a href="${courseHref}">知屿</a>
          <a href="${seaHref}">行海</a>
          <a href="#shelf">观澜</a>
          <a href="#plan">复习计划</a>
          <a href="#wrong" aria-current="page">错题本</a>
        </nav>
        ${examTag()}
      </div>
    </header>`;
  }

  function footerMarkup() {
    return `<footer class="zj-footer">
      <div class="wrap zj-footer__inner">
        <p class="zj-footer__mark">朱卷勘误</p>
        <p class="zj-footer__note">题目、原文与作答记录，都来自${zoneName()}。练对一处，才从这一卷里移走一处。</p>
        <nav class="zj-footer__nav" aria-label="页脚导航">
          <a href="#plan">青灯课历</a>
          <a href="#wrong">错题本</a>
          <a href="#tide">记忆潮汐</a>
          <a href="#shelf">观澜</a>
          <a href="#home">我的资料</a>
        </nav>
      </div>
    </footer>`;
  }

  function titleOf(point) {
    return point.title || point.section || point.blank || point.question || "未名错题";
  }

  function sectionOf(point) {
    return point.section || "未分章";
  }

  function stemOf(point) {
    if (point.track && point.track.mode === "flash") return point.question || point.title || "";
    return point.blank || point.question || point.title || point.body || "";
  }

  function answerOf(point) {
    if (point.track && point.track.mode === "flash") return point.answer || point.key || point.body || "";
    return point.key || point.answer || point.body || "";
  }

  function lastOf(point) {
    const value = String((point.track && point.track.last) || "").trim();
    return value || "未记下";
  }

  function quoteOf(point) {
    return point.quote || point.body || "";
  }

  function sourceLabel(course, point) {
    const source = sourceOf(course, point);
    const parts = [source && source.name, source && source.pages && source.pages[point.page] && source.pages[point.page].label];
    return parts.filter(Boolean).join(" · ");
  }

  function missTimes(point) {
    return Number(point.track && point.track.miss) || 0;
  }

  function cardMarkup(row) {
    const { c, p } = row;
    const due = dueInfo(p);
    const age = ageInfo(p);
    const quote = quoteOf(p);
    const cite = sourceLabel(c, p);
    const hint = [`错 ${missTimes(p)} 次`];
    if (age.label) hint.push(`上次 ${age.label}`);
    const kp = pointKpId(p);
    const mastery = pointMastery(p);
    return `<article class="error-card" data-kp="${h(kp)}">
      <div class="error-card__top">
        <span class="due-chip${due.due ? " due-chip--today" : ""}">${h(due.label)}</span>
        <span class="error-card__course">${h(c.name)} · ${h(sectionOf(p))}</span>
        <span class="error-card__kp" title="共享知识点 ID 与掌握度">${h(kp)} · 掌握度 ${mastery}%</span>
      </div>
      <h3 class="error-card__title">${h(titleOf(p))}</h3>
      <p class="error-card__stem">${h(stemOf(p))}</p>
      <div class="error-card__answers">
        <p class="answer-row answer-row--wrong">
          <span class="answer-mark" aria-hidden="true">误</span>
          <span class="answer-row__label">上次作答</span>
          <b>${h(lastOf(p))}</b>
        </p>
        <p class="answer-row answer-row--right">
          <span class="answer-mark answer-mark--right" aria-hidden="true">正</span>
          <span class="answer-row__label">参考答案</span>
          <b>${h(answerOf(p))}</b>
        </p>
      </div>
      ${quote ? `<blockquote class="source-quote">${h(quote)}<cite>${h(cite || "原文出处")}</cite></blockquote>` : ""}
      <div class="error-card__actions">
        <a class="btn btn--ink" href="#wrong/${h(c.id)}/${h(p.id)}">展开校记 →</a>
        <span class="error-card__hint">${h(hint.join(" · "))}</span>
      </div>
    </article>`;
  }

  function rowSearchText(row) {
    const { c, p } = row;
    return [
      c.name, p.title, p.section, p.question, p.blank, p.key, p.answer,
      pointKpId(p), p.quote, p.body, p.track && p.track.last, sourceLabel(c, p),
    ].filter(Boolean).join(" ").toLowerCase();
  }

  function landingView(rows) {
    const due = dueTotal(rows);
    const wrong = wrongTotal(rows);
    const oldest = oldestDays(rows);
    const first = rows.find((row) => dueInfo(row.p).due) || rows[0] || null;
    const startHref = first ? `#wrong/${h(first.c.id)}/${h(first.p.id)}` : "#home";
    const startLabel = rows.length ? (due ? "从今日错题开始 →" : "从待温错题开始 →") : "回我的资料，添一门课 →";
    const heroSecondary = `<a class="text-link" href="#plan">回青灯课历，看七日安排 →</a>`;
    const tabs = [];
    const seen = new Map();
    for (const row of rows) {
      const entry = seen.get(row.c.id);
      if (entry) entry.count += 1;
      else {
        const item = { c: row.c, count: 1 };
        seen.set(row.c.id, item);
        tabs.push(item);
      }
    }
    const hasRows = rows.length > 0;
    return `<div id="zhujuan" data-page="errors">
      ${headerMarkup()}
      <section class="zj-hero" aria-labelledby="errors-hero-title">
        <div class="wrap zj-hero__inner">
          <div class="zj-hero__copy">
            <p class="zj-kicker">错题本 · 朱卷勘误</p>
            <h1 id="errors-hero-title">错处<span class="zj-red">圈出来</span>，<br>才算读过。</h1>
            <p class="zj-hero__lede">每道错题都先回到原文，核对上次作答，最后合卷重做。练对一处，才从这一卷里移走一处。</p>
            <div class="zj-actions">
              <a class="btn btn--ink" href="${startHref}">${h(startLabel)}</a>
              ${heroSecondary}
            </div>
            <dl class="zj-facts" aria-label="错题概况">
              <div><dt>待温错题</dt><dd><b data-fact="pending">${rows.length}</b> 道</dd></div>
              <div><dt>今日当温</dt><dd><b data-fact="due">${due}</b> 道</dd></div>
              <div><dt>错处合计</dt><dd><b data-fact="wrong">${wrong}</b> 次</dd></div>
              <div><dt>最久未温</dt><dd><b data-fact="oldest">${oldest}</b> 日</dd></div>
            </dl>
          </div>
          <div class="zj-hero__art">
            <div class="zj-art" role="img" aria-label="一册悬挂的朱红考卷封面，米白题签上写着朱卷，底部盖着勘印">
              <span class="zj-art__mount" aria-hidden="true"></span>
              <span class="zj-art__paper" aria-hidden="true"></span>
              <span class="zj-art__cord zj-art__cord--l" aria-hidden="true"></span>
              <span class="zj-art__cord zj-art__cord--r" aria-hidden="true"></span>
              <span class="zj-art__rod" aria-hidden="true"></span>
              <div class="zj-art__cover" aria-hidden="true">
                <span class="zj-art__school">知屿行舟 · 错题本</span>
                <span class="zj-art__no">共 ${rows.length} 则</span>
                <span class="zj-art__slip">朱卷</span>
                <span class="zj-art__vertical">勘误录</span>
                <span class="zj-art__seal">勘</span>
                <span class="zj-art__foot">错题重校</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="zj-archive" aria-labelledby="errors-paper-title">
        <div class="wrap">
          <article class="zj-paper">
            <header class="zj-paper__head">
              <div class="zj-paper__label">
                <span class="zj-seal-mark" aria-hidden="true">勘</span>
                <div>
                  <p class="zj-kicker">错题本 · 朱卷勘误</p>
                  <h2 id="errors-paper-title">把错处，<br>逐条编成勘误。</h2>
                </div>
              </div>
              <p class="zj-paper__meta">已收录 <b id="errorCount">${rows.length}</b> 道，今日当温 <b id="errorDueToday">${due}</b> 道。<br>原文出处一直留着，作答记录能记下的也收着。</p>
            </header>

            <div class="zj-section-head">
              <div>
                <p class="zj-kicker">按课程归置</p>
                <h2>先挑一门课，再翻这一册。</h2>
              </div>
              <p class="zj-section-note">答错或标记为没记住的题目，会收在这里。<br>练对一处，才从这里移走一处。</p>
            </div>

            ${hasRows ? `<div class="error-tools">
              <div class="filter-row">
                <div class="course-tabs" id="errorTabs" role="group" aria-label="按课程筛选错题"></div>
                <label class="search-box" for="errorSearch">
                  <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                    <circle cx="8.5" cy="8.5" r="5.2" fill="none" stroke="currentColor" stroke-width="1.5"/>
                    <path d="M12.5 12.5 L17 17" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                  </svg>
                  <span class="sr-only">搜索错题</span>
                  <input type="search" id="errorSearch" name="errorSearch" placeholder="搜考点、题目或原文…" autocomplete="off">
                </label>
              </div>
              <div class="error-batch" id="errorBatch">
                <p class="error-batch__info" id="errorBatchInfo" aria-live="polite">勾选同一门课的错题，可一次进练习室重练。</p>
                <div class="error-batch__actions">
                  <button class="error-batch__btn" type="button" id="errorPickAll" disabled>全选本课</button>
                  <button class="error-batch__btn" type="button" id="errorPickClear" disabled>清空选择</button>
                  <button class="btn btn--ink error-batch__go" type="button" id="errorBatchGo" disabled>重练所选</button>
                </div>
              </div>
            </div>

            <div class="error-layout">
              <ul class="error-list" id="errorList" aria-label="错题目录"></ul>
              <div class="error-empty" id="errorEmpty" hidden>
                <p class="zj-kicker">没有这一页</p>
                <h3>这一卷里，暂未找到。</h3>
                <p>换一个词，或把筛选放回“全部”。</p>
                <button class="btn btn--ink error-empty__reset" id="resetFilters" type="button">清空筛选</button>
              </div>
              <aside class="error-preview" aria-label="错题预览">
                <div id="errorPreview" aria-live="polite"></div>
              </aside>
            </div>` : `<div class="error-layout is-empty">
              <div class="error-empty">
                <p class="zj-kicker">尚未收错</p>
                <h3>这一卷，暂无可校。</h3>
                <p>答错或标记为没记住的题目，会自动收进这里。</p>
                <a class="btn btn--ink error-empty__reset" href="#home">去我的资料</a>
              </div>
            </div>`}

            <section class="scribe-method" aria-labelledby="method-title">
              <div class="zj-section-head">
                <div>
                  <p class="zj-kicker">校书之法</p>
                  <h2 id="method-title">先辨，再读，最后合卷。</h2>
                </div>
                <p class="zj-section-note">不是把答案多抄一遍，<br>而是把错的那一步找出来。</p>
              </div>
              <ol class="method-list">
                <li>
                  <span class="method-num" aria-hidden="true">一</span>
                  <h4>辨误</h4>
                  <p>看回题干与上次作答，找出没答对的那一步。</p>
                </li>
                <li>
                  <span class="method-num" aria-hidden="true">二</span>
                  <h4>对读</h4>
                  <p>翻回原文，找到出处，把正确的那句话读完整。</p>
                </li>
                <li>
                  <span class="method-num" aria-hidden="true">三</span>
                  <h4>复验</h4>
                  <p>合上答案，再选一次。练对，才让这一则从记里移走。</p>
                </li>
              </ol>
            </section>

            <footer class="zj-paper__foot">
              <p>错处不必藏，<br>逐条校过去，卷面自然清。</p>
              <span class="zj-seal" aria-hidden="true">朱卷</span>
            </footer>
          </article>
        </div>
      </section>
      ${footerMarkup()}
    </div>`;
  }

  function pickInitial(rows) {
    const course = getCourse(route[1]) || selectedCourse();
    return rows.find((row) => row.c === course && row.p.id === route[2])
      || rows.find((row) => row.c === course)
      || rows[0]
      || null;
  }

  function studyHeadMarkup(initial, total) {
    const index = initial ? initial.index + 1 : 1;
    const courseName = initial ? initial.c.name : "错题";
    const section = initial ? sectionOf(initial.p) : "未分章";
    const position = `第 ${index} 则 / 共 ${total} 则`;
    return `<section class="zj-studyhead" aria-labelledby="study-title">
      <div class="wrap zj-studyhead__inner">
        <div class="zj-studyhead__copy">
          <nav class="zj-crumbs" aria-label="位置">
            <a href="#wrong">错题本 · 勘误录</a>
            <span class="zj-crumbs__sep" aria-hidden="true">/</span>
            <span data-study-course>${h(courseName)}</span>
            <span class="zj-crumbs__sep" aria-hidden="true">/</span>
            <span data-study-chapter>${h(section)}</span>
            <span class="zj-crumbs__sep" aria-hidden="true">/</span>
            <span id="studyIndex">${position}</span>
          </nav>
          <p class="zj-kicker">错题本 · 校记</p>
          <h1 id="study-title">校记</h1>
          <p class="zj-studyhead__lede">一处错，不急着翻篇。先看上次作答，再对读原文，最后合卷重做。</p>
          <div class="zj-studyhead__meta">
            <span><em>课程</em><b data-study-course>${h(courseName)}</b></span>
            <span><em>章节</em><b data-study-chapter>${h(section)}</b></span>
            <span><em>本轮</em><b data-study-index>${position}</b></span>
          </div>
        </div>
        <div class="zj-studyhead__mark" aria-hidden="true">
          <span class="zj-big-seal">校</span>
        </div>
      </div>
    </section>`;
  }

  function studyView(rows) {
    const practice = workbookView();
    const initial = pickInitial(rows);
    return `<div id="zhujuan" data-page="study">
      ${headerMarkup()}
      ${studyHeadMarkup(initial, rows.length)}
      <section class="zj-archive" aria-label="校记正文">
        <div class="wrap">
          <article class="zj-paper zj-paper--study">
            <header class="zj-paper__head">
              <div class="zj-paper__label">
                <span class="zj-seal-mark" aria-hidden="true">校</span>
                <div>
                  <p class="zj-kicker">合卷复校</p>
                  <h2>把这一处，<br>重新校一遍。</h2>
                </div>
              </div>
              <p class="zj-paper__meta">先看上次作答，<br>再合上答案，自己重走一遍。</p>
            </header>

            <ol class="study-steps" id="studySteps" aria-label="校书步骤">
              <li class="study-step">
                <span class="study-step__no" aria-hidden="true">一</span>
                <span class="study-step__copy"><b>辨误</b><small>看上次作答</small></span>
              </li>
              <li class="study-step">
                <span class="study-step__no" aria-hidden="true">二</span>
                <span class="study-step__copy"><b>对读</b><small>查原文出处</small></span>
              </li>
              <li class="study-step is-current" aria-current="step">
                <span class="study-step__no" aria-hidden="true">三</span>
                <span class="study-step__copy"><b>重做</b><small>合卷再答</small></span>
              </li>
            </ol>

            <div class="zj-study-work">${practice}</div>

            <footer class="zj-paper__foot zj-paper__foot--nav">
              <a class="text-link" href="#wrong">← 回到勘误录</a>
              <span class="zj-seal" aria-hidden="true">朱卷</span>
            </footer>
          </article>
        </div>
      </section>
      ${footerMarkup()}
    </div>`;
  }

  function zhujuanView() {
    const rows = missedRows();
    if (route[1] && rows.length) return studyView(rows);
    return landingView(rows);
  }
  // 统一知识点对象绑定：错题行/预览卡/校记台面均用同一 kp_id 与掌握度（pointKpId/pointMastery 派生）。

  function mountLedger(root) {
    const tabsHost = root.querySelector("#errorTabs");
    const search = root.querySelector("#errorSearch");
    const list = root.querySelector("#errorList");
    const empty = root.querySelector("#errorEmpty");
    const layout = root.querySelector(".error-layout");
    const previewPane = root.querySelector(".error-preview");
    const preview = root.querySelector("#errorPreview");
    const batchInfo = root.querySelector("#errorBatchInfo");
    const pickAllBtn = root.querySelector("#errorPickAll");
    const pickClearBtn = root.querySelector("#errorPickClear");
    const pickGoBtn = root.querySelector("#errorBatchGo");
    if (!tabsHost || !search || !list || !empty || !layout || !previewPane || !preview) return;
    if (!batchInfo || !pickAllBtn || !pickClearBtn || !pickGoBtn) return;

    const rows = missedRows();
    const tabs = [];
    const seen = new Map();
    for (const row of rows) {
      const entry = seen.get(row.c.id);
      if (entry) entry.count += 1;
      else {
        const item = { id: row.c.id, c: row.c, count: 1 };
        seen.set(row.c.id, item);
        tabs.push(item);
      }
    }

    let activeCourse = "all";
    let query = "";
    let selectedIndex = rows.length ? rows[0].index : null;
    // 批量重练：一次只选同一门课的错题（launchStudy 的错题重练按单课组卷与记分）。
    const picked = new Set();
    let pickCourse = null;
    let batchBusy = false;

    function visibleRows() {
      const needle = query.trim().toLowerCase();
      return rows.filter((row) => {
        if (activeCourse !== "all" && row.c.id !== activeCourse) return false;
        return !needle || rowSearchText(row).includes(needle);
      });
    }

    function updateTabs() {
      for (const button of tabsHost.querySelectorAll("[data-filter]")) {
        button.setAttribute("aria-pressed", String(button.dataset.filter === activeCourse));
      }
    }

    function renderTabs() {
      tabsHost.innerHTML = [
        `<button class="course-tab" type="button" data-filter="all" aria-pressed="${activeCourse === "all"}" aria-controls="errorList">全部<span class="course-tab__count">${rows.length}</span></button>`,
        ...tabs.map((tab) => `<button class="course-tab" type="button" data-filter="${h(tab.id)}" aria-pressed="${activeCourse === tab.id}" aria-controls="errorList">${h(tab.c.name)}<span class="course-tab__count">${tab.count}</span></button>`),
      ].join("");
    }

    function renderList(visible) {
      if (!visible.length) {
        list.innerHTML = "";
        list.hidden = true;
        return;
      }
      list.hidden = false;
      list.innerHTML = visible.map((row) => {
        const due = dueInfo(row.p);
        const age = ageInfo(row.p);
        const tags = [
          `<span class="due-chip${due.due ? " due-chip--today" : ""}">${h(due.label)}</span>`,
          `<span>错 ${missTimes(row.p)} 次</span>`,
        ];
        if (age.label) tags.push(`<span>上次 ${h(age.label)}</span>`);
        const blocked = !!pickCourse && pickCourse !== row.c.id;
        const checked = picked.has(row.index);
        const pickLabel = blocked
          ? `选择「${titleOf(row.p)}」（一次重练只能选同一门课）`
          : `选择「${titleOf(row.p)}」用于批量重练`;
        return `<li class="error-item${checked ? " is-picked" : ""}">
          <label class="error-item__pick"${blocked ? ` title="一次批量重练只能选同一门课的错题"` : ""}>
            <input type="checkbox" data-pick="${row.index}"${checked ? " checked" : ""}${blocked ? " disabled" : ""} aria-label="${h(pickLabel)}">
            <span class="error-item__pickmark" aria-hidden="true"></span>
          </label>
          <button class="error-item__btn" type="button" data-error="${row.index}" aria-pressed="${row.index === selectedIndex}">
            <span class="error-item__no">${pad2(row.index + 1)}</span>
            <span class="error-item__body">
              <span class="error-item__title">${h(titleOf(row.p))}</span>
              <span class="error-item__meta">${h(row.c.name)} · ${h(sectionOf(row.p))} · ${h(pointKpId(row.p))} · 掌握度 ${pointMastery(row.p)}%</span>
              <span class="error-item__tags">${tags.join("")}</span>
            </span>
            <span class="error-item__arrow" aria-hidden="true">→</span>
          </button>
        </li>`;
      }).join("");
    }

    function batchCourse() {
      return pickCourse ? (rows.find((row) => row.c.id === pickCourse) || {}).c || null : null;
    }

    function paintBatch(visible) {
      const count = picked.size;
      const course = batchCourse();
      const target = pickCourse || (activeCourse !== "all" ? activeCourse : null);
      const visibleTarget = target ? visible.filter((row) => row.c.id === target) : [];
      const allPicked = visibleTarget.length > 0 && visibleTarget.every((row) => picked.has(row.index));
      batchInfo.textContent = count && course
        ? `已选「${course.name}」${count} 道；一次批量重练仅限同一门课。`
        : "勾选同一门课的错题，可一次进练习室重练。";
      pickAllBtn.disabled = batchBusy || !visibleTarget.length || allPicked;
      pickAllBtn.textContent = allPicked ? "已全选本课" : "全选本课";
      pickClearBtn.disabled = batchBusy || count === 0;
      pickGoBtn.disabled = batchBusy || count === 0;
      pickGoBtn.textContent = batchBusy ? "正在组卷…" : count ? `重练所选（${count}）` : "重练所选";
    }

    function syncPickUi(visible) {
      for (const box of list.querySelectorAll("[data-pick]")) {
        const index = Number(box.dataset.pick);
        const row = rows[index];
        if (!row) continue;
        const blocked = !!pickCourse && pickCourse !== row.c.id;
        box.checked = picked.has(index);
        box.disabled = blocked;
        const item = box.closest(".error-item");
        if (item) item.classList.toggle("is-picked", picked.has(index));
        const label = box.closest(".error-item__pick");
        if (label) {
          if (blocked) label.title = "一次批量重练只能选同一门课的错题";
          else label.removeAttribute("title");
        }
        const text = blocked
          ? `选择「${titleOf(row.p)}」（一次重练只能选同一门课）`
          : `选择「${titleOf(row.p)}」用于批量重练`;
        box.setAttribute("aria-label", text);
      }
      paintBatch(visible);
    }

    function renderPreview(row) {
      preview.innerHTML = row ? cardMarkup(row) : "";
    }

    function setListState(hasResults) {
      layout.classList.toggle("is-empty", !hasResults);
      empty.hidden = hasResults;
      previewPane.hidden = !hasResults;
    }

    function prunePicked(visible) {
      const visibleKeys = new Set(visible.map((row) => row.index));
      for (const index of [...picked]) if (!visibleKeys.has(index)) picked.delete(index);
      if (pickCourse && !picked.size) pickCourse = null;
      if (pickCourse && picked.size) {
        const first = rows.find((row) => picked.has(row.index));
        if (first && first.c.id !== pickCourse) pickCourse = first.c.id;
      }
    }

    function update() {
      const visible = visibleRows();
      prunePicked(visible);
      if (!visible.length) {
        selectedIndex = null;
        renderList(visible);
        setListState(false);
        renderPreview(null);
        paintBatch(visible);
        return;
      }
      const current = visible.find((row) => row.index === selectedIndex);
      const active = current || visible[0];
      selectedIndex = active.index;
      renderList(visible);
      setListState(true);
      renderPreview(active);
      paintBatch(visible);
    }

    tabsHost.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button || !tabsHost.contains(button)) return;
      activeCourse = button.dataset.filter;
      picked.clear();
      pickCourse = null;
      updateTabs();
      update();
    });

    search.addEventListener("input", () => {
      query = search.value;
      update();
    });

    list.addEventListener("click", (event) => {
      const button = event.target.closest("[data-error]");
      if (!button || !list.contains(button)) return;
      selectedIndex = Number(button.dataset.error);
      for (const item of list.querySelectorAll("[data-error]")) {
        item.setAttribute("aria-pressed", String(Number(item.dataset.error) === selectedIndex));
      }
      renderPreview(rows[selectedIndex] || null);
    });

    list.addEventListener("change", (event) => {
      const box = event.target.closest("[data-pick]");
      if (!box || !list.contains(box)) return;
      const index = Number(box.dataset.pick);
      const row = rows[index];
      if (!row) return;
      if (box.checked) {
        if (pickCourse && pickCourse !== row.c.id) {
          box.checked = false;
          notify(`一次批量重练只能选同一门课的错题；请先清空已选或切到该课程。`);
          return;
        }
        picked.add(index);
        pickCourse = row.c.id;
      } else {
        picked.delete(index);
        if (pickCourse === row.c.id && !picked.size) pickCourse = null;
      }
      syncPickUi(visibleRows());
    });

    pickAllBtn.addEventListener("click", () => {
      if (batchBusy) return;
      const visible = visibleRows();
      const target = pickCourse || (activeCourse !== "all" ? activeCourse : null);
      if (!target) return;
      for (const row of visible) if (row.c.id === target) picked.add(row.index);
      pickCourse = target;
      syncPickUi(visible);
    });

    pickClearBtn.addEventListener("click", () => {
      if (batchBusy) return;
      picked.clear();
      pickCourse = null;
      syncPickUi(visibleRows());
    });

    pickGoBtn.addEventListener("click", async () => {
      if (batchBusy || !picked.size) return;
      const chosen = rows.filter((row) => picked.has(row.index));
      const c = chosen[0] && chosen[0].c;
      if (!c || chosen.some((row) => row.c.id !== c.id)) {
        notify(`一次批量重练只能选同一门课的错题。`);
        return;
      }
      if (typeof launchStudy !== "function") {
        notify(`练习室暂时无法打开，请刷新页面后重试。`);
        return;
      }
      batchBusy = true;
      paintBatch(visibleRows());
      try {
        const ok = await launchStudy(c, "wrong", null, chosen.map((row) => row.p));
        if (!ok) {
          batchBusy = false;
          paintBatch(visibleRows());
        }
      } catch (err) {
        batchBusy = false;
        paintBatch(visibleRows());
        notify((err && err.message) || `组卷失败，请稍后重试。`);
      }
    });

    empty.addEventListener("click", (event) => {
      if (!event.target.closest("#resetFilters")) return;
      activeCourse = "all";
      query = "";
      search.value = "";
      picked.clear();
      pickCourse = null;
      updateTabs();
      update();
      search.focus();
    });

    renderTabs();
    updateTabs();
    update();
  }

  function mountStudy(root) {
    const courseNodes = root.querySelectorAll("[data-study-course]");
    const chapterNodes = root.querySelectorAll("[data-study-chapter]");
    const indexNodes = root.querySelectorAll("#studyIndex, [data-study-index]");
    const desk = root.querySelector("#wb .wb-desk");

    function sync() {
      const info = root.querySelector("#wb .wb-intro");
      if (info) {
        const title = info.querySelector("b");
        const raw = title ? title.textContent : "";
        const pieces = raw.split("　·　");
        const course = (pieces[0] || raw).trim();
        const section = (info.querySelector("p")?.textContent || "").split("·")[0].trim();
        if (course) for (const node of courseNodes) node.textContent = course;
        if (section) for (const node of chapterNodes) node.textContent = section;
      }
      const position = root.querySelector("#wb .wb-position");
      if (position) {
        const match = position.textContent.match(/(\d+)\s*\/\s*(\d+)/);
        if (match) {
          const label = `第 ${match[1]} 则 / 共 ${match[2]} 则`;
          for (const node of indexNodes) node.textContent = label;
        }
      }
    }

    if (desk) {
      const observer = new MutationObserver(sync);
      observer.observe(desk, { childList: true, subtree: true, characterData: true });
    }
    sync();
    requestAnimationFrame(sync);
  }

  function zhujuanMount() {
    const root = document.getElementById("zhujuan");
    if (!root) return;
    if (root.dataset.page === "study") mountStudy(root);
    else mountLedger(root);
  }

  window.zhujuanView = zhujuanView;
  window.zhujuanMount = zhujuanMount;
})();
