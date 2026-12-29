(function () {
  "use strict";

  const WEEKDAY_KEYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const DAY_CHAR = WEEKDAY_KEYS.map((s) => s.slice(-1));
  const CN_DIGITS = "零一二三四五六七八九十".split("");
  const UPPER_DIGITS = "壹贰叁肆伍陆柒捌玖拾".split("");
  const BAND_ACCENTS = ["#A93322", "#214C59", "#B58A4B"];
  const isEnLang = () => typeof lang === "function" && lang() === "en";
  const h = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));

  const pad2 = (value) => String(value).padStart(2, "0");

  function dateAt(offset) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return date;
  }

  function parseDay(value) {
    const parts = String(value || "").slice(0, 10).split("-").map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function weekday(date) {
    return t(WEEKDAY_KEYS[date.getDay()]);
  }

  function dayTitle(date) {
    return `${date.getMonth() + 1}.${pad2(date.getDate())} · ${weekday(date)}`;
  }

  function fullDateLabel(date) {
    if (isEnLang()) return `${monthShortEn[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function whenLabel(index, date) {
    if (index === 0) return t("今日");
    if (index === 1) return t("明日");
    if (index === 2) return t("后日");
    return weekday(date);
  }

  function cnNumber(count) {
    if (isEnLang()) return String(count);
    if (count <= 10) return CN_DIGITS[count];
    if (count < 20) return CN_DIGITS[10] + CN_DIGITS[count - 10];
    if (count < 100) return CN_DIGITS[Math.floor(count / 10)] + CN_DIGITS[10] + (count % 10 ? CN_DIGITS[count % 10] : "");
    return String(count);
  }

  function ordinal(index) {
    if (isEnLang()) return String(index + 1);
    return UPPER_DIGITS[index] || CN_DIGITS[index + 1] || String(index + 1);
  }

  function clipText(value, max) {
    const chars = Array.from(String(value || ""));
    return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : chars.join("");
  }

  function activePlanCourses() {
    return activeCourses();
  }

  function planMinutes(courses) {
    return courses.reduce((sum, course) => sum + (Number(course.minutes) || 0), 0);
  }

  function totalWrong() {
    return state.courses.reduce((sum, course) => sum + stats(course).wrong, 0);
  }

  function nearestExamDays() {
    let best = null;
    for (const course of state.courses) {
      if (!course.exam) continue;
      const left = remaining(course);
      if (left < 0) continue;
      if (best === null || left < best) best = left;
    }
    return best;
  }

  function examCopy(days) {
    if (days === null) {
      return {
        head: `<span class="head-note__ridge">${h(t('最近考期'))}</span><span class="head-note__days">${h(t('尚未排定'))}</span>`,
        fact: `<dt>${h(t('最近考期'))}</dt><dd>${h(t('尚未排定'))}</dd>`
      };
    }
    if (days === 0) {
      return {
        head: `<span class="head-note__ridge">${h(t('最近考期'))}</span><span class="head-note__days"><b>${h(t('今日'))}</b> ${h(t('开考'))}</span>`,
        fact: `<dt>${h(t('距最近大考'))}</dt><dd><b data-fact="exam">${h(t('今日'))}</b></dd>`
      };
    }
    return {
      head: `<span class="head-note__ridge">${h(t('距最近大考'))}</span><span class="head-note__days"><b data-head-days>${days}</b> ${h(t('日'))}</span>`,
      fact: `<dt>${h(t('距最近大考'))}</dt><dd><b data-fact="exam">${days}</b> ${h(t('日'))}</dd>`
    };
  }

  function kindOf(rows, complete) {
    if (complete) return { label: t("已批"), cls: "" };
    const points = rows.points || [];
    if (points.some((point) => point.track && point.track.ok === false)) return { label: t("勘误"), cls: "fix" };
    if (points.some((point) => !point.track)) return { label: t("新知"), cls: "new" };
    if (points.some((point) => point.track && point.track.mode === "flash")) return { label: t("抽背"), cls: "recall" };
    return { label: t("温故"), cls: "recall" };
  }

  function dayModel(index) {
    const courses = activePlanCourses();
    const date = dateAt(index);
    const minutes = planMinutes(courses);

    if (index === 0) {
      const rows = courses.map((course) => {
        const plan = todayPlan(course);
        const total = Number(plan.n) || 0;
        const done = Math.min(total, Number(plan.done) || 0);
        return { course, points: plan.points || [], total, done, complete: total > 0 && done >= total };
      }).filter((row) => row.total > 0);
      const total = rows.reduce((sum, row) => sum + row.total, 0);
      const done = rows.reduce((sum, row) => sum + row.done, 0);
      return { index, date, label: whenLabel(index, date), rows, total, done, minutes, future: false };
    }

    const key = dateKey(index);
    const rows = courses.map((course) => {
      const points = (course.points || []).filter((point) => point.track && point.track.next === key);
      return { course, points, total: points.length, done: 0, complete: false };
    }).filter((row) => row.total > 0);
    return {
      index,
      date,
      label: whenLabel(index, date),
      rows,
      total: rows.reduce((sum, row) => sum + row.total, 0),
      done: 0,
      minutes,
      future: true
    };
  }

  function taskListHTML(model) {
    if (!model.rows.length) {
      if (model.future) {
        return `<li class="qd-empty">${h(t('这一日没有到期要温的课业。'))}<br>${h(t('先读今天这一页，到了日子，这里自会排上新的复习。'))}</li>`;
      }
      return `<li class="qd-empty">${h(t('今天还没有可读的课业。'))}<br>${h(t('先到'))}<a class="task__go" href="#home">${h(t('我的资料'))}</a>${h(t('添一门课，课历才会开始生长。'))}</li>`;
    }

    return model.rows.map((row, index) => {
      const kind = kindOf(row, row.complete);
      const name = row.course.name || t("未命名课程");
      const minutes = Number(row.course.minutes) || 0;
      const meta = model.future
        ? t('{due} 点到期 · 每天 {min} 分', { due: row.total, min: minutes })
        : t('{done} / {total} 点已批 · 每天 {min} 分', { done: row.done, total: row.total, min: minutes });
      let action;
      if (model.future) {
        const point = row.points[0];
        action = `<button type="button" class="btn btn--ink task-btn" data-do="study" data-c="${h(row.course.id)}" data-mode="single" data-p="${h(point.id)}" aria-label="${h(t('先练{name}的到期复习', { name }))}">${h(t('先练'))}</button>`;
      } else {
        const mode = row.complete ? "mix" : "today";
        action = `<button type="button" class="btn btn--ink task-btn" data-do="study" data-c="${h(row.course.id)}" data-mode="${mode}" aria-label="${h(row.complete ? t('再练{name}今日课业', { name }) : t('开始{name}今日课业', { name }))}">${h(row.complete ? t('再练') : t('开始'))}</button>`;
      }
      return `<li class="task${row.complete ? " is-done" : ""}">
        <span class="task-check__ring" aria-hidden="true"><span class="task-check__no">${ordinal(index)}</span></span>
        <div class="task__body">
          <div class="task__heading">
            <span class="task-kind${kind.cls ? " task-kind--" + kind.cls : ""}">${h(kind.label)}</span>
            <span class="task-title" title="${h(name)}">${h(name)}</span>
          </div>
          <p class="task__meta">${h(meta)}<a class="task__go" href="#atlas/${h(row.course.id)}">${h(t('看考点'))}</a></p>
        </div>
        ${action}
      </li>`;
    }).join("");
  }

  function paperMetaHTML(model) {
    const dayCount = model.rows.length;
    const note = model.future
      ? (model.total ? t('这一日排下 {n} 门课、{m} 点到期复习。', { n: dayCount, m: model.total }) : t("这一日还空着，先读今天这一页。"))
      : (model.total ? t('今日排下 {n} 门课业，共 {m} 点。', { n: dayCount, m: model.total }) : t("今日还没有排下课业。"));
    return `${h(t('每日可读 {min} 分钟。完成一点，朱笔便落下一笔。', { min: model.minutes }))}<br>${h(note)}`;
  }

  function dayParts(index) {
    const model = dayModel(index);
    const progressMax = Math.max(1, model.total);
    const progressNow = Math.min(progressMax, model.done);
    const allDone = !model.future && model.total > 0 && model.done >= model.total;
    let summary;
    if (model.future) summary = model.total ? t('{n} 门课 · {m} 点到期', { n: model.rows.length, m: model.total }) : t("这一日暂无到期");
    else summary = model.total ? t('{n} 门课业 · 已批 {done} / {total} 点', { n: model.rows.length, done: model.done, total: model.total }) : t("今日暂无课业");

    return {
      model,
      kicker: t('{label}课业', { label: model.label }),
      title: dayTitle(model.date),
      summary,
      taskListLabel: t('{label}课业', { label: model.label }),
      taskListHTML: taskListHTML(model),
      paperMetaHTML: paperMetaHTML(model),
      progressFuture: model.future,
      progressComplete: allDone,
      progressLabel: model.future ? t("预排") : t("今日进度"),
      progressText: model.future
        ? (model.total ? t('{n} 点', { n: model.total }) : t("暂无到期"))
        : (model.total ? t('已批 {done} / {total} 点', { done: model.done, total: model.total }) : t("暂无可批")),
      remainingText: model.future
        ? (model.total ? t('{n} 点到日再读', { n: model.total }) : t("到那一天，课历会自己翻开"))
        : (allDone ? t("今日课业已毕 · 可去朱卷勘误再校错题") : (model.total ? t('余 {n} 点待读', { n: Math.max(0, model.total - model.done) }) : t("今天没有要复习的课业"))),
      progressMax,
      progressNow,
      progressPercent: model.total ? Math.max(0, Math.min(100, (model.done / model.total) * 100)) : 0
    };
  }

  function weekStripHTML() {
    return Array.from({ length: 7 }, (_, index) => {
      const model = dayModel(index);
      const date = model.date;
      const count = model.total;
      const label = index === 0 ? t("今日") : weekday(date);
      const monthLabel = isEnLang() ? monthShortEn[date.getMonth()] : t('{m} 月', { m: date.getMonth() + 1 });
      const aria = count
        ? (index === 0
          ? t('{date}，{n} 点今日课业', { date: fullDateLabel(date), n: count })
          : t('{date}，{n} 点到期课业', { date: fullDateLabel(date), n: count }))
        : t('{date}，暂无到期课业', { date: fullDateLabel(date) });
      return `<button class="leaf-day" type="button" data-day="${index}" aria-pressed="${index === 0}" aria-controls="taskList" aria-label="${h(aria)}">
        <span class="leaf-day__week">${label}</span>
        <span class="leaf-day__date">${pad2(date.getDate())}</span>
        <span class="leaf-day__month">${h(monthLabel)}</span>
        <span class="leaf-day__count">${h(t('{n} 点', { n: count }))}</span>
      </button>`;
    }).join("");
  }

  function activityData() {
    const counts = [];
    for (let offset = -6; offset <= 0; offset += 1) {
      const key = dateKey(offset);
      counts.push(state.courses
        .filter((course) => course.sample == null)
        .reduce((sum, course) => sum + (course.history || []).filter((item) => item.day === key).length, 0));
    }
    return { counts, total: counts.reduce((sum, count) => sum + count, 0) };
  }

  function activityHTML() {
    const { counts } = activityData();
    const max = Math.max(1, ...counts);
    return counts.map((count, index) => {
      const date = dateAt(index - 6);
      const height = Math.max(2, Math.round((count / max) * 62));
      const label = index === 6 ? t("今") : (isEnLang() ? t(WEEKDAY_KEYS[date.getDay()]) : DAY_CHAR[date.getDay()]);
      return `<div class="bamboo-day${index === 6 ? " is-today" : ""}">
        <span class="bamboo-day__value">${count}</span>
        <span class="bamboo-day__bar" style="height:${height}px"></span>
        <span class="bamboo-day__label">${h(label)}</span>
      </div>`;
    }).join("");
  }

  function activityAria() {
    const { counts, total } = activityData();
    const hasSample = state.courses.some((course) => course.sample != null);
    const list = counts.join(isEnLang() ? ", " : "、");
    return t('近七日温书次数：{list}，共 {total} 次{sample}', {
      list,
      total,
      sample: hasSample ? t("（不含示例课）") : "",
    });
  }

  function examPlaquesHTML() {
    const courses = [...state.courses].sort((a, b) => remaining(a) - remaining(b));
    if (!courses.length) {
      return `<p class="qd-band-empty">${h(t('还没有课程。先去我的资料添一门课，日程牌才会一块块挂起来。'))}</p>`;
    }
    return courses.map((course, index) => {
      const left = remaining(course);
      const date = course.exam ? parseDay(course.exam) : null;
      const st = stats(course);
      const mastery = st.percent;
      const dateText = date ? `${pad2(date.getMonth() + 1)}.${pad2(date.getDate())} · ${weekday(date)}` : t("未设考期");
      let count = "—";
      let unit = t("未设考期");
      if (course.exam) {
        if (left < 0) {
          count = "—";
          unit = t("已考完");
        } else if (left === 0) {
          count = t("今日");
          unit = t("开考");
        } else {
          count = String(left);
          unit = t("日后开考");
        }
      }
      const goal = course.goal ? t(' · 目标 {goal} 分', { goal: course.goal }) : "";
      return `<article class="exam-plaque" style="--accent:${BAND_ACCENTS[index % BAND_ACCENTS.length]}">
        <div class="exam-plaque__top">
          <p class="kicker">${h(t("第"))}${ordinal(index)}${h(t("程"))}</p>
          <span class="exam-plaque__date">${h(dateText)}</span>
        </div>
        <h3>${h(course.name || t("未命名课程"))}</h3>
        <p class="exam-plaque__chapter">${h(t('{n} 个考点', { n: (course.points || []).length }))}${h(goal)}</p>
        <p class="exam-plaque__count"><b>${h(count)}</b><span>${h(unit)}</span></p>
        <div class="exam-meter" role="progressbar" aria-label="${h(course.name || t("课程"))}${h(t('已练对 {known}/{n} 考点', { known: st.known, n: st.n }))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${mastery}">
          <span style="--w:${mastery}%"></span>
        </div>
        <div class="exam-meter__meta">
          <span>${h(t('已练对 {known}/{n}', { known: st.known, n: st.n }))}</span>
          <span>${h(t('每日 {min} 分', { min: Number(course.minutes) || 0 }))}</span>
        </div>
      </article>`;
    }).join("");
  }

  function heroCourseRows(courses) {
    const top = courses.slice(0, 3);
    if (!top.length) {
      return `<text x="345" y="274" text-anchor="middle" fill="#6B6659" font-family="Noto Serif SC, STZhongsong, SimSun, serif" font-size="16">${h(t("尚未排课"))}</text>`;
    }
    return top.map((course, index) => {
      const y = 238 + index * 42;
      const st = stats(course);
      const mastery = Math.max(0, Math.min(100, st.percent));
      const width = (210 * mastery / 100).toFixed(1);
      const name = clipText(course.name, 11);
      return `<text x="224" y="${y}" fill="#8B271A" font-family="KaiTi, STKaiti, serif" font-size="11">${ordinal(index)}</text>
        <text x="246" y="${y}" fill="#1A211D" font-family="Noto Serif SC, STZhongsong, SimSun, serif" font-size="15">${h(name)}</text>
        <text x="456" y="${y}" text-anchor="end" fill="#6B6659" font-family="Noto Sans SC, Microsoft YaHei, sans-serif" font-size="11">${h(t('练对 {known}/{n}', { known: st.known, n: st.n }))}</text>
        <rect x="246" y="${y + 11}" width="210" height="3" fill="#1A211D" opacity=".1"/>
        <rect x="246" y="${y + 11}" width="${width}" height="3" fill="${BAND_ACCENTS[index % BAND_ACCENTS.length]}"/>`;
    }).join("");
  }

  function heroArt(courses) {
    return `<div class="hero__art">
      <svg viewBox="0 0 600 560" role="img" aria-labelledby="plan-art-title">
        <title id="plan-art-title">${h(t('一页七日的课历，旁边搁着砚台与毛笔'))}</title>
        <defs>
          <filter id="planShadow" x="-30%" y="-24%" width="160%" height="160%">
            <feDropShadow dx="0" dy="20" stdDeviation="16" flood-color="#020C09" flood-opacity=".5"/>
          </filter>
          <filter id="planSmallShadow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="12" stdDeviation="10" flood-color="#020C09" flood-opacity=".45"/>
          </filter>
          <radialGradient id="planInkWell" cx=".44" cy=".42" r=".64">
            <stop offset="0" stop-color="#173C32"/>
            <stop offset=".58" stop-color="#07140F"/>
            <stop offset="1" stop-color="#020806"/>
          </radialGradient>
          <linearGradient id="planHandle" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stop-color="#4B3521"/>
            <stop offset=".45" stop-color="#87643B"/>
            <stop offset=".7" stop-color="#B58A4B"/>
            <stop offset="1" stop-color="#5B4025"/>
          </linearGradient>
        </defs>

        <circle cx="317" cy="267" r="236" fill="none" stroke="#D9C08A" stroke-opacity=".2" stroke-width="1"/>
        <circle cx="317" cy="267" r="215" fill="none" stroke="#D9C08A" stroke-opacity=".09" stroke-width="1"/>
        <path d="M96 124 A252 252 0 0 1 478 92" fill="none" stroke="#D9C08A" stroke-opacity=".22" stroke-width="1.2"/>
        <path d="M469 142 C519 199 545 262 541 335" fill="none" stroke="#C24A32" stroke-opacity=".32" stroke-width="2.6" stroke-linecap="round" pathLength="1" class="ink-draw ink-draw--later"/>

        <g transform="rotate(4.5 338 286)">
          <rect x="214" y="94" width="280" height="382" fill="#D8C5A1" opacity=".55" filter="url(#planShadow)"/>
          <path d="M214 126 H494 M214 196 H494 M214 266 H494" stroke="#8B6A3D" stroke-opacity=".35" stroke-width="1"/>
        </g>

        <g transform="rotate(-3.3 334 286)">
          <rect x="200" y="92" width="282" height="386" rx="1.5" fill="#F2E7D2" filter="url(#planShadow)"/>
          <rect x="200" y="92" width="282" height="386" rx="1.5" fill="none" stroke="#B58A4B" stroke-opacity=".42"/>
          <path d="M202 94 H480" stroke="#FAF4E6" stroke-width="2" opacity=".72"/>
          <path d="M214 102 V468" stroke="#8B271A" stroke-opacity=".46" stroke-width="1"/>
          <g fill="#1A211D" opacity=".72">
            <circle cx="214" cy="132" r="2.5"/>
            <circle cx="214" cy="198" r="2.5"/>
            <circle cx="214" cy="264" r="2.5"/>
            <circle cx="214" cy="330" r="2.5"/>
            <circle cx="214" cy="396" r="2.5"/>
            <circle cx="214" cy="456" r="2.5"/>
          </g>

          <g transform="rotate(-1.8 239 144)">
            <rect x="222" y="104" width="34" height="82" fill="#A93322"/>
            <path d="M228 112 V180" stroke="#F6EEDF" stroke-opacity=".28" stroke-width="1"/>
            <text x="239" y="139" text-anchor="middle" fill="#F6EEDF" font-family="Noto Serif SC, STZhongsong, SimSun, serif" font-size="23">${h(t('课'))}</text>
            <text x="239" y="174" text-anchor="middle" fill="#F6EEDF" font-family="Noto Serif SC, STZhongsong, SimSun, serif" font-size="23">${h(t('历'))}</text>
          </g>

          <text x="274" y="128" fill="#8B271A" font-family="Noto Sans SC, Microsoft YaHei, sans-serif" font-size="9.5" letter-spacing=".14em">${h(t('墨海书院 · 七日课'))}</text>
          <text x="274" y="169" fill="#1A211D" font-family="Noto Serif SC, STZhongsong, SimSun, serif" font-size="31" letter-spacing=".06em">${h(t('七日课历'))}</text>
          <text x="276" y="191" fill="#6B6659" font-family="FangSong, STFangsong, serif" font-size="12" letter-spacing=".08em">${h(t('把课业，匀进七盏灯下'))}</text>

          <g transform="rotate(2.5 448 128)">
            <rect x="437" y="104" width="28" height="46" fill="#A93322"/>
            <text x="451" y="124" text-anchor="middle" fill="#F6EEDF" font-family="Noto Serif SC, STZhongsong, SimSun, serif" font-size="12">${h(t('墨'))}</text>
            <text x="451" y="141" text-anchor="middle" fill="#F6EEDF" font-family="Noto Serif SC, STZhongsong, SimSun, serif" font-size="12">${h(t('海'))}</text>
          </g>

          <path d="M222 211 H456" stroke="#1A211D" stroke-opacity=".22" stroke-width="1"/>

          <g font-family="Noto Serif SC, STZhongsong, SimSun, serif">
            ${heroCourseRows(courses)}
          </g>

          <path d="M222 360 H456" stroke="#1A211D" stroke-opacity=".16" stroke-width="1"/>

          <text x="224" y="386" fill="#8B271A" font-family="Noto Sans SC, Microsoft YaHei, sans-serif" font-size="9.5" letter-spacing=".14em">${h(t('七日课页'))}</text>
          <g transform="translate(224 398)">
            <rect x="0" y="0" width="22" height="27" fill="#A93322"/>
            <path d="M5 14 L10 19 L17 9" fill="none" stroke="#F6EEDF" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
            <g fill="none" stroke="#1A211D" stroke-opacity=".38" stroke-width="1">
              <rect x="31" y="0" width="22" height="27"/>
              <rect x="62" y="0" width="22" height="27"/>
              <rect x="93" y="0" width="22" height="27"/>
              <rect x="124" y="0" width="22" height="27"/>
              <rect x="155" y="0" width="22" height="27"/>
              <rect x="186" y="0" width="22" height="27"/>
            </g>
            <g fill="#1A211D" opacity=".26">
              <circle cx="42" cy="13" r="1.4"/>
              <circle cx="73" cy="13" r="1.4"/>
              <circle cx="104" cy="13" r="1.4"/>
              <circle cx="135" cy="13" r="1.4"/>
              <circle cx="166" cy="13" r="1.4"/>
              <circle cx="197" cy="13" r="1.4"/>
            </g>
          </g>

          <text x="224" y="449" fill="#6B6659" font-family="FangSong, STFangsong, serif" font-size="12" letter-spacing=".06em">${h(t('日课有常，温故知新。'))}</text>
          <text x="456" y="449" text-anchor="end" fill="#8B271A" font-family="KaiTi, STKaiti, serif" font-size="11">${h(t('— 墨海书院'))}</text>
        </g>

        <g filter="url(#planSmallShadow)">
          <path d="M43 447 C48 410 92 392 144 395 C194 398 236 414 238 444 C240 478 196 498 142 499 C87 500 39 482 43 447Z" fill="#0B1512" stroke="#D9C08A" stroke-opacity=".34" stroke-width="1"/>
          <ellipse cx="143" cy="441" rx="74" ry="34" fill="url(#planInkWell)" stroke="#D9C08A" stroke-opacity=".28"/>
          <ellipse cx="122" cy="432" rx="21" ry="7" fill="#D9C08A" opacity=".1"/>
          <path d="M74 468 C98 459 115 460 133 466 C153 473 174 477 202 464" fill="none" stroke="#D9C08A" stroke-opacity=".78" stroke-width="1.7" stroke-linecap="round" pathLength="1" class="ink-draw"/>
          <path d="M88 484 C112 475 129 477 147 482 C166 488 182 488 197 481" fill="none" stroke="#D9C08A" stroke-opacity=".4" stroke-width="1.2" stroke-linecap="round" pathLength="1" class="ink-draw ink-draw--late"/>
          <path d="M90 421 C105 413 117 412 130 416" fill="none" stroke="#B58A4B" stroke-opacity=".42" stroke-width="1.2" stroke-linecap="round" pathLength="1" class="ink-draw ink-draw--later"/>
        </g>

        <g transform="translate(268 512) rotate(75)" filter="url(#planSmallShadow)">
          <path d="M-6 -68 L-8 -264 Q0 -272 8 -264 L6 -68Z" fill="url(#planHandle)"/>
          <path d="M-2 -82 L-3 -260" stroke="#E4C99A" stroke-opacity=".55" stroke-width="1.2" pathLength="1" class="ink-draw"/>
          <path d="M0 -265 C13 -283 19 -281 22 -270" fill="none" stroke="#B58A4B" stroke-width="2" stroke-linecap="round"/>
          <rect x="-15" y="-76" width="30" height="28" rx="3" fill="#0E2722" stroke="#D9C08A" stroke-opacity=".55"/>
          <path d="M-15 -48 C-21 -27 -8 -8 0 2 C8 -8 21 -27 15 -48Z" fill="#0B1512"/>
          <path d="M0 2 C-6 -20 -5 -36 0 -48 C5 -36 6 -20 0 2Z" fill="#05100C"/>
          <path d="M-11 -46 Q0 -30 11 -46" fill="none" stroke="#D9C08A" stroke-opacity=".32"/>
        </g>

        <g fill="#D9C08A" opacity=".55">
          <circle cx="84" cy="106" r="1.6"/>
          <circle cx="112" cy="76" r="1"/>
          <circle cx="502" cy="230" r="1.3"/>
          <circle cx="548" cy="204" r="1"/>
          <circle cx="38" cy="354" r="1.1"/>
        </g>
      </svg>
    </div>`;
  }

  function lampFigure() {
    return `<svg viewBox="0 0 200 156" role="img" aria-labelledby="lamp-title">
      <title id="lamp-title">${h(t('一盏点着的旧油灯'))}</title>
      <defs>
        <radialGradient id="lampGlow" cx=".5" cy=".5" r=".5">
          <stop offset="0" stop-color="#F1CA82" stop-opacity=".34"/>
          <stop offset="1" stop-color="#F1CA82" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="100" cy="59" r="58" fill="url(#lampGlow)"/>
      <path d="M100 63 C88 75 91 91 100 97 C109 91 112 75 100 63Z" fill="#E9B866" stroke="#F6EEDF" stroke-opacity=".5" class="lamp-flame"/>
      <path d="M100 73 C95 81 96 89 100 93 C104 89 105 81 100 73Z" fill="#F6EEDF" opacity=".82"/>
      <path d="M101 96 C101 101 95 101 95 105" fill="none" stroke="#432C1C" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M58 103 C62 91 143 91 148 103 L141 116 C133 122 71 122 63 116Z" fill="#9F793E" stroke="#D9C08A" stroke-opacity=".55"/>
      <ellipse cx="103" cy="103" rx="45" ry="8.5" fill="#C49A58" opacity=".58"/>
      <path d="M78 120 C83 133 92 138 100 138 C108 138 117 133 122 120Z" fill="#6C4E29" stroke="#B58A4B" stroke-opacity=".65"/>
      <ellipse cx="100" cy="139" rx="38" ry="6.5" fill="#57401F" stroke="#D9C08A" stroke-opacity=".55"/>
      <path d="M136 98 C154 98 159 112 151 121 C146 126 140 125 135 122" fill="none" stroke="#D9C08A" stroke-width="4" stroke-linecap="round" opacity=".8"/>
      <path d="M63 132 H137" stroke="#B58A4B" stroke-opacity=".25"/>
      <path d="M68 147 H132" stroke="#B58A4B" stroke-opacity=".18"/>
    </svg>`;
  }

  function qingdengView() {
    const courses = activePlanCourses();
    const firstDay = dayParts(0);
    const exam = examCopy(nearestExamDays());
    const minutes = planMinutes(courses);
    const pending = Math.max(0, firstDay.model.total - firstDay.model.done);
    const wrong = totalWrong();
    const selected = selectedCourse();
    const courseHref = selected ? `#atlas/${h(selected.id)}` : "#home";
    const seaHref = selected ? `#sea/${h(selected.id)}` : "#home";
    const activity = activityData();
    const courseCount = state.courses.length;
    const examHeading = courseCount
      ? `${t('{n}门课，{n2}块日程牌，', { n: cnNumber(courseCount), n2: cnNumber(courseCount) })}<br>${t('悬在日子的檐下。')}`
      : `${t('课历还空着，')}<br>${t('等添一门课。')}`;

    return `<div id="qingdeng" data-page="plan">
      <header class="site-head">
        <div class="wrap site-head__inner">
          <a class="brand" href="#home" aria-label="${h(t('知屿行舟 · 墨海书院'))}">
            <span class="brand__disc" aria-hidden="true"><img src="assets/logo-mark.png" alt=""></span>
            <span class="brand__text">
              <span class="brand__name">${h(t('知屿行舟'))}</span>
              <span class="brand__sub">${h(t('墨海书院 · 青灯课历'))}</span>
            </span>
          </a>
          <nav class="site-nav" aria-label="${h(t('主导航'))}">
            <a href="${courseHref}">${h(t('知屿'))}</a>
            <a href="${seaHref}">${h(t('行海'))}</a>
            <a href="#shelf">${h(t('观澜'))}</a>
            <a href="#plan" aria-current="page">${h(t('复习计划'))}</a>
            <a href="#wrong">${h(t('错题本'))}</a>
          </nav>
          <p class="head-note">${exam.head}</p>
        </div>
      </header>

      <section class="hero" aria-labelledby="plan-hero-title">
        <div class="wrap hero__inner">
          <div class="hero__copy">
            <p class="kicker">${h(t('复习计划 · 青灯课历'))}</p>
            <h1 id="plan-hero-title">${h(t('把余下的日子，'))}<br>${h(t('排成一册课历。'))}</h1>
            <p class="hero__lede">${h(t('把要温的考点、要校的错题，按轻重分进七日课业。今天只读今天这一页，读完再把灯移到明日。'))}</p>
            <div class="hero__actions">
              <button type="button" class="btn btn--seal" data-qing="today">${h(t('开始今日课业 →'))}</button>
              <a class="text-link" href="#wrong">${h(t('去朱卷勘误，先校几处 →'))}</a>
            </div>
            <dl class="hero__facts" aria-label="${h(t('课历概况'))}">
              ${exam.fact}
              <div>
                <dt>${h(t('今日可读'))}</dt>
                <dd><b data-fact="minutes">${minutes}</b>${h(t(' 分'))}</dd>
              </div>
              <div>
                <dt>${h(t('待校错题'))}</dt>
                <dd><b data-fact="errors">${wrong}</b>${h(t(' 道'))}</dd>
              </div>
              <div>
                <dt>${h(t('余下课业'))}</dt>
                <dd><b data-fact="remaining">${pending}</b>${h(t(' 点'))}</dd>
              </div>
            </dl>
          </div>
          ${heroArt(courses)}
        </div>
      </section>

      <section class="leaf-section" aria-labelledby="plan-paper-title">
        <div class="paper-wrap">
          <article class="paper">
            <span class="paper__binding" aria-hidden="true"></span>
            <header class="paper__head">
              <div class="paper__label">
                <span class="red-tab" aria-hidden="true">${h(t('课'))}</span>
                <div>
                  <p class="kicker">${h(t('七日课业表'))}</p>
                  <h2 id="plan-paper-title">${h(t('把七日课业，'))}<br>${h(t('匀进每一盏灯下。'))}</h2>
                </div>
              </div>
              <p class="paper__meta" id="planPaperMeta">${firstDay.paperMetaHTML}</p>
            </header>

            <section class="week-block" aria-labelledby="week-title">
              <div class="section-head">
                <div>
                  <p class="kicker">${h(t('先看七日'))}</p>
                  <h2 id="week-title">${h(t('从今日起，一日一页。'))}</h2>
                </div>
                <p class="section-note">${h(t('点一页，翻到那一日的课业。今日读不完的，明日接着读。'))}</p>
              </div>
              <div class="week-strip" id="weekStrip" role="group" aria-label="${h(t('选择七日中的一天'))}">${weekStripHTML()}</div>
            </section>

            <div class="plan-grid">
              <section id="today" aria-labelledby="today-heading">
                <div class="section-head">
                  <div>
                    <p class="kicker" id="todayKicker">${firstDay.kicker}</p>
                    <h2 id="today-heading" tabindex="-1"><span id="todayTitle">${firstDay.title}</span></h2>
                  </div>
                  <p class="section-note"><span id="todaySummary">${firstDay.summary}</span></p>
                </div>
                <ul class="task-list" id="taskList" aria-label="${h(firstDay.taskListLabel)}">${firstDay.taskListHTML}</ul>
                <div class="day-progress${firstDay.progressFuture ? " is-future" : ""}${firstDay.progressComplete ? " is-complete" : ""}" id="dayProgress">
                  <div class="day-progress__head">
                    <span id="dayProgressLabel">${firstDay.progressLabel}</span>
                    <span id="dayProgressText">${firstDay.progressText}</span>
                  </div>
                  <div class="progress-rail" role="progressbar" aria-label="${h(t('课业批改进度'))}" aria-valuemin="0" aria-valuemax="${firstDay.progressMax}" aria-valuenow="${firstDay.progressNow}" aria-valuetext="${h(firstDay.progressText)}"${firstDay.progressFuture ? " hidden" : ""}>
                    <span id="progressFill" style="width:${firstDay.progressPercent}%"></span>
                  </div>
                  <div class="day-progress__foot">
                    <span id="dayRemaining">${firstDay.remainingText}</span>
                    <a class="quiet-link" href="#wrong">${h(t('去朱卷勘误再校一遍 →'))}</a>
                  </div>
                </div>
              </section>

              <aside class="plan-side" aria-label="${h(t('灯下的安排'))}">
                <article class="lamp-card">
                  <p class="kicker">${h(t('灯下课业'))}</p>
                  <h3>${h(t('一盏灯，读完这一页。'))}</h3>
                  <div class="lamp-card__figure">${lampFigure()}</div>
                  <p class="lamp-card__time"><b data-plan-minutes>${minutes}</b><span>${h(t('分钟 · 每日可读'))}</span></p>
                  <p class="lamp-card__note">${h(t('不求把整本书翻完，'))}<br>${h(t('只求把今天这一页读透。'))}</p>
                </article>

                <article class="rhythm-card">
                  <p class="kicker">${h(t('温书节律'))}</p>
                  <h3>${h(t('隔一日，隔三日，再回看。'))}</h3>
                  <ol class="rhythm-line" aria-label="${h(t('复习间隔：一日、三日、七日、十四日'))}">
                    <li><b>1</b><span>${h(t('日后'))}</span></li>
                    <li><b>3</b><span>${h(t('日后'))}</span></li>
                    <li><b>7</b><span>${h(t('日后'))}</span></li>
                    <li><b>14</b><span>${h(t('日后'))}</span></li>
                  </ol>
                  <p>${h(t('练对一次，并不会立刻忘掉；'))}<br>${h(t('但要在快要忘的时候，正好再见一面。'))}</p>
                  <p class="rhythm-card__motto">${h(t('急不得，也断不得。'))}</p>
                </article>

                <article class="activity-card">
                  <div class="activity-card__head">
                    <div>
                      <p class="kicker">${h(t('近七日'))}</p>
                      <h3>${h(t('每日温书，像竹节一样长。'))}</h3>
                    </div>
                    <p class="activity-card__total"><b id="activityTotal">${activity.total}</b><span>${h(t('次温书'))}</span></p>
                  </div>
                  <div class="bamboo-chart bars" id="activityChart" role="img" aria-label="${h(activityAria())}">${activityHTML()}</div>
                </article>
              </aside>
            </div>

            <footer class="paper__foot">
              <p>${h(t('课业有定，心火不熄。'))}<br>${h(t('今日读完，明日这一页自会翻开。'))}</p>
              <span class="seal" aria-hidden="true">${h(t('墨海'))}</span>
            </footer>
          </article>
        </div>
      </section>

      <section class="exam-band" aria-labelledby="exam-title">
        <div class="wrap">
          <div class="band-head">
            <div>
              <p class="kicker">${h(t('试程'))}</p>
              <h2 id="exam-title">${examHeading}</h2>
            </div>
            <p class="band-head__note">${h(t('按开考先后排。每门课的目标、已练对与每日可读时长，都写在这块日程牌上。'))}</p>
          </div>
          <div class="exam-plaques" id="examPlaques">${examPlaquesHTML()}</div>
          <p class="band-note">${h(t('考试是日子的界碑，不是催命的鼓点。把每一页读完，比把每一天数完更要紧。'))}</p>
        </div>
      </section>

      <footer class="site-foot">
        <div class="wrap site-foot__inner">
          <p class="site-foot__mark">${h(t('墨海书院 · 青灯课历'))}</p>
          <p class="site-foot__note">${h(t('复习计划与错题本的真实工作台。考期、已练对和学习记录，都来自你的工作区。'))}</p>
          <nav class="site-foot__nav" aria-label="${h(t('页脚导航'))}">
            <a href="#plan">${h(t('青灯课历'))}</a>
            <a href="#wrong">${h(t('朱卷勘误'))}</a>
            <a href="#tide">${h(t('记忆潮汐'))}</a>
            <a href="#shelf">${h(t('观澜'))}</a>
            <a href="#home">${h(t('我的资料'))}</a>
          </nav>
        </div>
      </footer>
    </div>`;
  }

  function paintDay(root, index) {
    const parts = dayParts(index);
    const text = (selector, value) => {
      const node = root.querySelector(selector);
      if (node) node.textContent = value;
    };
    text("#todayKicker", parts.kicker);
    text("#todayTitle", parts.title);
    text("#todaySummary", parts.summary);
    text("#dayProgressLabel", parts.progressLabel);
    text("#dayProgressText", parts.progressText);
    text("#dayRemaining", parts.remainingText);

    const list = root.querySelector("#taskList");
    if (list) {
      list.innerHTML = parts.taskListHTML;
      list.setAttribute("aria-label", parts.taskListLabel);
    }
    const meta = root.querySelector("#planPaperMeta");
    if (meta) meta.innerHTML = parts.paperMetaHTML;

    const progress = root.querySelector("#dayProgress");
    if (progress) {
      progress.classList.toggle("is-future", parts.progressFuture);
      progress.classList.toggle("is-complete", parts.progressComplete);
    }
    const rail = root.querySelector(".progress-rail");
    if (rail) {
      rail.hidden = parts.progressFuture;
      rail.setAttribute("aria-valuemax", String(parts.progressMax));
      rail.setAttribute("aria-valuenow", String(parts.progressNow));
      rail.setAttribute("aria-valuetext", parts.progressText);
    }
    const fill = root.querySelector("#progressFill");
    if (fill) fill.style.width = `${parts.progressPercent}%`;
  }

  function qingdengMount() {
    const root = document.querySelector("#qingdeng");
    if (!root) return;
    let selectedDay = 0;
    const weekStrip = root.querySelector("#weekStrip");

    function selectDay(index) {
      selectedDay = index;
      if (weekStrip) {
        weekStrip.querySelectorAll(".leaf-day").forEach((button) => {
          button.setAttribute("aria-pressed", String(Number(button.dataset.day) === index));
        });
      }
      paintDay(root, index);
    }

    root.addEventListener("click", (event) => {
      const todayButton = event.target.closest?.('[data-qing="today"]');
      if (todayButton) {
        const target = root.querySelector("#today");
        const heading = root.querySelector("#today-heading");
        if (target) {
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
          if (heading) heading.focus({ preventScroll: true });
        }
        return;
      }
      const dayButton = event.target.closest?.(".leaf-day");
      if (!dayButton || !weekStrip || !weekStrip.contains(dayButton)) return;
      const index = Number(dayButton.dataset.day);
      if (!Number.isInteger(index) || index < 0 || index > 6) return;
      if (index !== selectedDay) selectDay(index);
    });
  }

  window.qingdengView = qingdengView;
  window.qingdengMount = qingdengMount;
})();