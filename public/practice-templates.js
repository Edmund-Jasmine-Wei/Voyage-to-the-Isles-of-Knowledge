/* Generated from design-preview/12-练习三境 prototypes; production adaptations applied. */
/* Lazy getters: t() is only called when a room is mounted (core.js is always loaded by then). */
window.PRACTICE_TEMPLATES = {
 get mix() { return `
<a class="skip" href="#question-area" data-pr-skip>${h(t('跳到题目'))}</a>
<header class="topbar">
  <a class="brand" href="#atlas" data-pr-home aria-label="${h(t('知屿行舟 · 回到群屿图志'))}">
    <svg viewBox="0 0 50 48" aria-hidden="true">
      <path fill="#26b59b" d="M3 11Q14 10 23 19V40Q14 32 3 33Z"/>
      <path fill="#007e73" d="M47 11Q35 10 26 19V40Q36 32 47 33Z"/>
      <path fill="#007e73" d="M1 36Q13 35 23 42C16 41 9 39 1 40Z"/>
      <path fill="#26ad94" d="M49 36Q36 35 26 42C34 41 40 39 49 40Z"/>
      <circle cx="24.5" cy="8" r="6" fill="#ffb747"/>
      <path fill="#fff" d="M9 29Q18 28 29 19L37 14L30 27L27 25Q22 29 9 29Z"/>
    </svg>
    <b>${h(t('知屿行舟'))}</b>
  </a>
  <div class="top-route" aria-label="${h(t('当前范围'))}">
    <span class="course">${h(t('综合练习'))}</span>
    <span class="bar" aria-hidden="true"></span>
    <span id="topCourse">${h(t('高等数学'))}</span>
    <span class="bar" aria-hidden="true"></span>
    <span id="topTotal" class="more">${h(t('{n} 个考点',{n:20}))}</span>
  </div>
  <a class="exit" href="#atlas" data-pr-home>${h(t('退出本轮'))}</a>
</header>

<div class="stage">
  <aside class="console" aria-label="${h(t('本轮练习进度'))}">
    <p class="console-kicker">${h(t('综合练习'))}</p>
    <h1>${h(t('潮汐练台'))}</h1>
    <p class="console-lede">${h(t('十道题，边答边对读。'))}<br>${h(t('把还没站稳的地方，留在这片水面。'))}</p>

    <section class="gauge-box" aria-label="${h(t('本轮题目进度'))}">
      <div class="gauge-top">
        <span>${h(t('本轮进度'))}</span>
        <span class="answered"><b id="answeredCount">0</b><span>${h(t('/ {n} 已答',{n:10}))}</span></span>
      </div>
      <ol class="gauge" id="gauge"></ol>
      <div class="gauge-foot">
        <span id="positionText">${h(t('第 {index} / {total} 题',{index:'01',total:'10'}))}</span>
        <span id="gaugeStatus">${h(t('正在作答'))}</span>
      </div>
    </section>

    <div class="console-meta">
      <div class="meta-row"><span>${h(t('本轮范围'))}</span><b id="metaCourse">${h(t('高等数学'))}${h(t(' · 全课程'))}</b></div>
      <div class="meta-row"><span>${h(t('本轮节奏'))}</span><b id="metaRhythm">${h(t('{n} 题 · 不限时',{n:10}))}</b></div>
    </div>
  </aside>

  <section class="sheet" id="question-area" aria-label="${h(t('综合练习题目'))}" tabindex="-1">
    <div class="sheet-content" id="sheetContent">
      <div class="empty">${h(t('正在整理本轮题目…'))}</div>
    </div>
    <footer class="sheet-foot">
      <span>${h(t('题目取自本机工作区真实考点'))}</span>
      <span>${h(t('知屿行舟 · 综合练习'))}</span>
    </footer>
  </section>
</div>



`; },
 get mock() { return `
<header class="topbar">
  <a class="brand" href="#atlas" data-pr-home aria-label="${h(t('知屿行舟 · 回到群屿图志'))}">
    <svg viewBox="0 0 50 48" aria-hidden="true">
      <path fill="#d9c7a4" d="M3 11Q14 10 23 19V40Q14 32 3 33Z"/>
      <path fill="#cdb894" d="M47 11Q35 10 26 19V40Q36 32 47 33Z"/>
      <path fill="#c7b28e" d="M1 36Q13 35 23 42C16 41 9 39 1 40Z"/>
      <path fill="#d4c099" d="M49 36Q36 35 26 42C34 41 40 39 49 40Z"/>
      <circle cx="24.5" cy="8" r="6" fill="#ff9a5d"/>
      <path fill="#fff5e4" d="M9 29Q18 28 29 19L37 14L30 27L27 25Q22 29 9 29Z"/>
    </svg>
    <b>${h(t('知屿行舟'))}</b>
  </a>
  <div class="headmode">
    <h1>${h(t('限时测验'))}</h1>
    <span class="headmeta" id="headMeta">${h(t('航海英语'))} · ${h(t('{n} 题',{n:10}))} · ${h(t('{n} 分钟',{n:10}))}</span>
  </div>
  <button type="button" class="handin" id="handinTop">${h(t('交卷'))}</button>
</header>

<div class="stage">
  <div class="exam-layout" id="examLayout">
    <aside class="rail" aria-label="${h(t('本场计时与答题签'))}">
      <div class="rail-head">
        <div class="clock-line">
          <span class="rail-label">${h(t('本场余时'))}</span>
          <span class="clock" id="clock" role="timer" aria-label="${h(t('剩余时间'))}">10:00</span>
        </div>
        <div class="remaining-track" aria-hidden="true"><span id="fuel"></span></div>
        <p class="rail-note" id="clockNote">${h(t('一题一分钟，香尽即交卷。'))}</p>
      </div>

      <div class="incense-zone" aria-hidden="true">
        <div class="incense-wrap" id="incense">
          <div class="stick" id="stick">
            <svg class="smoke" viewBox="0 0 32 94">
              <path d="M16 91 C4 82 27 73 16 62 C5 51 24 44 17 33 C11 23 23 15 16 6"/>
            </svg>
          </div>
          <svg class="censer" viewBox="0 0 166 92">
            <defs>
              <linearGradient id="bronze" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#b78e58"/>
                <stop offset=".48" stop-color="#8f683e"/>
                <stop offset="1" stop-color="#3e2d1f"/>
              </linearGradient>
            </defs>
            <ellipse cx="83" cy="25" rx="53" ry="13" fill="#131c1c" stroke="#b58d57" stroke-width="1.5"/>
            <path d="M30 27 C35 51 46 72 83 78 C120 72 131 51 136 27 Z" fill="url(#bronze)"/>
            <path d="M31 27 C51 36 115 36 135 27" fill="none" stroke="#d9b274" stroke-opacity=".55" stroke-width="1"/>
            <path d="M55 77 L50 88 M111 77 L116 88" stroke="#775634" stroke-width="4" stroke-linecap="round"/>
            <path d="M27 31 C10 26 7 12 17 10 C24 8 29 14 30 23" fill="none" stroke="#9a7445" stroke-width="3" stroke-linecap="round"/>
            <path d="M139 31 C156 26 159 12 149 10 C142 8 137 14 136 23" fill="none" stroke="#9a7445" stroke-width="3" stroke-linecap="round"/>
            <path d="M55 43 C72 48 94 48 111 43" fill="none" stroke="#70532f" stroke-width="1" opacity=".7"/>
          </svg>
        </div>
        <span class="incense-name">${h(t('一炷香'))}</span>
      </div>

      <section class="answer-sheet" aria-label="${h(t('答题签'))}">
        <div class="sheet-head"><h2>${h(t('答题签'))}</h2><span id="answeredSoFar">${h(t('已答 {done} / {total}',{done:0,total:10}))}</span></div>
        <div class="grid" id="answerGrid" role="group" aria-label="${h(t('切换题目'))}"></div>
        <p class="sheet-note">${h(t('点题号可跳回。红色是已作答，金色圈是当前题。'))}</p>
      </section>
    </aside>

    <section class="exam-paper" aria-labelledby="paperStemArea">
      <div id="paperMain"></div>
      <footer class="paper-actions">
        <button type="button" class="flag" id="flagBtn" aria-pressed="false">${h(t('标记本题'))}</button>
        <div class="pnav">
          <button type="button" id="prevBtn">${h(t('上一题'))}</button>
          <button type="button" id="nextBtn">${h(t('下一题'))}</button>
        </div>
      </footer>
    </section>
  </div>

  <section class="exam-result" id="result" hidden tabindex="-1"></section>
</div>

<dialog id="handinDialog" aria-modal="true" aria-labelledby="handinTitle" aria-describedby="handinCopy">
  <div class="modal-card">
    <p class="modal-kicker">${h(t('限时测验'))}</p>
    <h2 id="handinTitle">${h(t('现在交卷？'))}</h2>
    <p id="handinCopy">${h(t('交卷后不再修改答案。'))}</p>
    <p class="modal-note">${h(t('交卷后统一显示正误与正确答案，并把本轮作答写入学习记录。'))}</p>
    <div class="modal-actions">
      <button type="button" class="btn ink" id="dialogBack">${h(t('继续检查'))}</button>
      <button type="button" class="btn red" id="dialogConfirm">${h(t('确认交卷'))}</button>
    </div>
  </div>
</dialog>



`; },
 get wrong() { return `
<a class="skip" href="#workorder" data-pr-skip>${h(t('跳到修补单'))}</a>
<header class="topbar">
  <a class="brand" href="#atlas" data-pr-home aria-label="${h(t('知屿行舟 · 回到群屿图志'))}">
    <svg viewBox="0 0 50 48" aria-hidden="true">
      <path fill="#d9c7a4" d="M3 11Q14 10 23 19V40Q14 32 3 33Z"/>
      <path fill="#cdb894" d="M47 11Q35 10 26 19V40Q36 32 47 33Z"/>
      <path fill="#c7b28e" d="M1 36Q13 35 23 42C16 41 9 39 1 40Z"/>
      <path fill="#d4c099" d="M49 36Q36 35 26 42C34 41 40 39 49 40Z"/>
      <circle cx="24.5" cy="8" r="6" fill="#ff9a5d"/>
      <path fill="#fff5e4" d="M9 29Q18 28 29 19L37 14L30 27L27 25Q22 29 9 29Z"/>
    </svg>
    <b>${h(t('知屿行舟'))}</b>
  </a>
  <div class="topmode"><i aria-hidden="true"></i><span>${h(t('错题重练'))}</span></div>
  <span class="top-course" id="topCourse"></span>
  <a class="backlink" href="#atlas" data-pr-home>${h(t('退出本轮'))}</a>
</header>

<div class="stage">
  <section class="hero" aria-labelledby="page-title">
    <div>
      <p class="hero-kicker">${h(t('错题重练'))}</p>
      <h1 id="page-title">${h(t('补帆坞'))}</h1>
      <p class="hero-copy">${h(t('漏掉的地方，一张一张补回来。'))}</p>
    </div>
    <div class="hero-meta">
      <span class="label">${h(t('本轮来源'))}</span>
      <b id="heroCourse"></b>
      <span class="meta-sub" id="heroMeta"></span>
    </div>
  </section>

  <div class="ticket-rack" id="ticketRack" aria-label="${h(t('本轮待补工单'))}"></div>

  <div class="work-area" id="workArea">
    <div class="workorder-wrap">
      <article class="workorder" id="workorder" tabindex="-1"></article>
      <p class="prototype-note">${h(t('题目来自本机错题本；每次核对都会写入真实复习记录。'))}</p>
    </div>
    <aside class="progress-board" aria-label="${h(t('修帆进度'))}">
      <div class="board-head"><h2>${h(t('修帆进度'))}</h2><b id="solveCount">0 / 5</b></div>
      <svg class="sail" viewBox="0 0 230 184" aria-hidden="true">
        <path class="sail-hull" d="M20 151 Q115 181 210 151"/>
        <path class="sail-mast" d="M62 17 L62 158"/>
        <path class="sail-jib" d="M56 55 C34 86 27 114 25 139 C39 133 50 124 57 114 Z"/>
        <path class="sail-main" d="M67 22 C127 51 169 104 185 144 C151 152 102 149 67 137 Z"/>
        <g id="sailPatches"></g>
      </svg>
      <p class="board-note">${h(t('每补对一题，就在帆上缝回一块。'))}</p>
      <div class="legend" aria-hidden="true"><span><i></i>${h(t('待补'))}</span><span><i class="is-done"></i>${h(t('已补'))}</span><span><i class="is-missed"></i>${h(t('还漏着'))}</span><span><i class="is-active"></i>${h(t('当前'))}</span></div>
    </aside>
  </div>

  <section class="done-view" id="doneView" hidden></section>
</div>



`; },
};
