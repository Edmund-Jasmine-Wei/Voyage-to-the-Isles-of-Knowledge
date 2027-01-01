'use strict';
/* ============================================================================
   每周航迹（样稿 47 实施 · 站长已批准进实施）
   ----------------------------------------------------------------------------
   ⚑ 接线清单（本文件零副作用、零首页改动，接上三步即生效）：
     1) public/index.html：在 <script src="fragments.js"></script> 之后加
        <script src="weekly.js"></script>（依赖 core 的 h/dateKey、tide 的
        tideSignals/ebb/addDaysKey、fragments 的 caseNo/caseNoText（缺了会优雅
        降级为不带案号），务必在 app.js 之前）。
     2) public/workspace.js 的 home()：在 `${homeGuide()}` 与 `<div class="ah-bottom">`
        之间插入 `${weeklyCardHtml(computeWeekly(state, dateKey()), {href:'#weekly'})}`
        ——即样稿 47 标注的「今日复习」与「我的课程」之间。
     3) public/route-assets.js 的 GROUPS：登记 weekly 路由组
        `weekly:{css:[],js:[]}`（样式已随 HTML 内嵌，无独立 css）；
        并在 app.js 路由里加 `if(route[0]==='weekly')return weeklyPageHtml(computeWeekly(state,dateKey()), computeWeekly(state, addDaysKey(weekKeyBounds(dateKey()).from,-1)))`。
   ----------------------------------------------------------------------------
   口径决定（诚实红线，见 openspec/specs/memory-tide/spec.md 同源约束）：
   · 周界 = 周日至周六（与样稿 47 的 12-20 周日对齐、日一二三四五六刻度一致）。
   · 五格 = 拾碎片 / 串新线 / 过堂 / 捞回沉没 / 稳住的考点。示例课程
     （c.sample!=null）的学习记录与碎片线索一律剔除——它们不是"你自己的记录"。
   · 过堂：threads[].debates 按 created 落周；won=「胜」、draw=「险胜」、
     休庭待考计入 total 但不计胜。
   · stable（稳住的考点）：复用 tideSignals()/ebb() 口径 —— lastDay 落在本周
     且 R≥0.8 且未到期。零新公式。
   · reclaimed（捞回沉没）：**当前数据字段不足，恒为 null，整格撤下（宁缺毋滥）。**
     样稿语义 = "本周被 schedulePoint 排过且现 R≥0.8"，但后端 Store.schedulePoint
     只覆写 track.next，无任何独立痕迹；而 mark() 练习后同样会把 next 写进本周
     （+1/+3/+7/+14 天），两种来源无法区分 → 任何现字段推导都会虚报。
     待后端给排期落一个痕迹字段（如 track.scheduled 日志）后，把本函数补上即可，
     渲染层已按 null→撤格设计，无需改动。
   · 布局自适应：weeklyCardHtml 按实际格数挂 cols-1..cols-5 类，reclaimed 为
     null 时五格自动收成四格，不留空位（对照区同理）。
   · 航季：优先 state.account.created（后端尚未下发，一行小改后即自动生效），
     无注册日回退最早 history.day 并标 seasonSource:'earliest-activity'
     （界面措辞随之改为"自最早记录周起算"）；两者皆无 → season 为 null。
   · 文案红线：只陈述真实计数与日期；禁分数、禁评级、禁打卡焦虑话术；
     缺席日只画空刻度，不写任何解释性文字（详情页时间线的"空着"一行是样稿
     原文，属陈述而非评判）。全部动态文本走 h() 转义。
   ============================================================================ */

// —— 小工具（纯函数，不触碰 DOM）——
function wkInt(v){ v = Number(v); return Number.isFinite(v) ? v : 0; }
function wkDate(key){ return new Date(+String(key).slice(0,4), +String(key).slice(5,7) - 1, +String(key).slice(8,10), 12); }
// dateKey 口径与 core 一致：本地时区、零填充
function wkKey(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function wkDayKey(ms){
  if (!ms) return '';
  const d = new Date(Number(ms) || 0);
  if (Number.isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// 星期字（数据值，测试按单字断言）：日一二三四五六；展示时经 wkWdFull / wkWdShort 走 t()
const WK_WD_CH = ['\u65e5', '\u4e00', '\u4e8c', '\u4e09', '\u56db', '\u4e94', '\u516d'];
const WK_WD = WK_WD_CH.join('');
const WK_WD_FULL = {};
WK_WD_CH.forEach(c => { WK_WD_FULL[c] = '\u5468' + c; });   // 单字 → 周日/周一/…（en.core 既有词条）
function wkWd(key){ return WK_WD[wkDate(key).getDay()] || ''; }
function wkWdFull(cn){ return t(WK_WD_FULL[cn] || cn); }
function wkWdShort(cn){
  const full = WK_WD_FULL[cn];
  if (!full) return cn;
  const tr = t(full);
  return tr === full ? cn : tr;   // zh 恒等：仍用单字（日/一/…）；en 态给 Sun/Mon/…
}
function wkM(key){ return Number(String(key).slice(5, 7)); }
function wkD(key){ return Number(String(key).slice(8, 10)); }

/* weekKeyBounds(today) → 含 today 那一周（周日~周六）的边界与七日 key 表。
   dateKey 口径与 core 一致；today 省略时取本机今天。 */
function weekKeyBounds(today){
  const key = /^\d{4}-\d{2}-\d{2}$/.test(String(today || '')) ? String(today) : dateKey();
  const d = wkDate(key);
  d.setDate(d.getDate() - d.getDay());          // 回退到本周日
  const from = wkKey(d);
  const days = [];
  for (let i = 0; i < 7; i++) days.push(addDaysKey(from, i));
  return { from, to: days[6], days, wdIndex: (wkDate(key) - wkDate(from)) / 86400000 | 0 };
}

// 真实课程（剔除示例课）
function wkRealCourses(state){ return (state && state.courses || []).filter(c => c && c.sample == null); }
// 注册日：state.account.created 尚未下发（后端一行小改），先容错读取
function wkSeasonStart(state){
  const acc = state && state.account;
  const raw = acc && acc.created;
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) return { day: raw.slice(0, 10), source: 'account' };
  if (typeof raw === 'number' && raw > 0) return { day: wkDayKey(raw), source: 'account' };
  let earliest = '';
  for (const c of wkRealCourses(state)) {
    for (const x of c.history || []) {
      if (x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.day)) && (!earliest || x.day < earliest)) earliest = x.day;
    }
  }
  return earliest ? { day: earliest, source: 'earliest-activity' } : null;
}

// —— 航程里程碑（milestone-streak D7）——
/* computeMilestones(state, marks) → 「航程里程碑」段的纯推导。真值全在服务端：
   状态三键来自工作区投影 state.milestones（键名与库中 milestones 表逐字一致，
   值 {day,ts}，未达成的键不出现）；胜/险胜/休庭待考怎么判、示例课怎么剔、老账户
   怎么回填，全部发生在 Store 的事务里——本函数不读 courses/threads/history，
   零口径逻辑，前端想虚报都没有素材（design.md 风险段采纳的"判定全交给服务端"）。
   日期以可靠源为准（对抗评审 BE-5 前端侧）：ts 是 epoch 毫秒真值，本机折算不受服务端
   时区牵动；容器未钉 TZ 时投影 day 可能整体偏早一天，"认更早"旧口径恰好会选中这个
   错误日。故有合法 ts 时一律以 wkDayKey(ts) 本机日为准，服务端 day 仅在 ts 缺失/无效时兜底。
   marks 为可选的本地佐证数组（条目 {kind, day|ts}，kind 用同三键名）：同键给出
   更早的真实日期时并入取更早者（回填对账口径）；不传时行为不变。
   值缺日期又无有效 ts 的坏条目宁缺毋滥直接撤行；三键全无 → 空数组 → 整段不渲染
   （新账户、旧后端无字段、游客态都是这个空态）。返回按 day→ts 升序的 [{key,label,day,ts}]。 */
const WK_MILESTONES = [
  ['first-thread-close', '第一条走通的线索'],
  ['first-court-win', '第一次庭上胜诉'],
  ['first-revival', '考点第一次重新练稳'],
];
function computeMilestones(state, marks) {
  const src = (state && state.milestones) || {};
  const list = [];
  for (const m of WK_MILESTONES) {
    const v = src[m[0]];
    if (!v || typeof v !== 'object') continue;
    const fromTs = wkDayKey(v.ts);
    let day = fromTs || (/^\d{4}-\d{2}-\d{2}$/.test(String(v.day || '')) ? String(v.day) : '');
    if (!day) continue;
    let ts = Number(v.ts) > 0 ? Number(v.ts) : Date.parse(day + 'T12:00:00');
    for (const e of Array.isArray(marks) ? marks : []) {
      if (!e || e.kind !== m[0]) continue;
      const d = /^\d{4}-\d{2}-\d{2}$/.test(String(e.day || '')) ? String(e.day) : wkDayKey(e.ts);
      if (d && d < day) { day = d; ts = Math.min(ts, Number(e.ts) > 0 ? Number(e.ts) : Date.parse(d + 'T12:00:00')); }
    }
    list.push({ key: m[0], label: m[1], day, ts });
  }
  list.sort((a, b) => a.day !== b.day ? (a.day < b.day ? -1 : 1) : a.ts - b.ts);
  return list;
}
// 「航程里程碑」段（仅详情页）：三键全空整段撤下；日期复用 wkMD，样式沿用既有条目行。
function weeklyMilestonesHtml(stateRef, marks) {
  const list = computeMilestones(stateRef, marks);
  if (!list.length) return '';
  return `<div class="sect-h"><h2>${h(t('航程里程碑'))}</h2><s></s><em>${h(t('只记第一次 · 服务端留档，换设备不虚报'))}</em></div>
   <ol class="facts">${list.map(m => `<li class="fact"><span class="when"><b>${h(t('{m}月{d}日 达成',{m:wkM(m.day),d:wkD(m.day)}))}</b></span><span class="what">${h(t(m.label))}</span><span class="out aid">${h(t('第一次'))}</span></li>`).join('')}</ol>`;
}

/* 注脚模板选择（独立纯函数，computeWeekly 与测试共用）：
   有捞回 → '这周你把「X」从将沉捞到稳线'；无 → '这周新串了 N 条线索'；
   有活动但没线索 → 天数陈述；全零 → 空态句。 */
function pickWeeklyFootnote(o){
  if (o && o.reclaimed && o.reclaimed.count > 0 && (o.reclaimed.names || []).length)
    return t('这周你把「{name}」从将沉捞到稳线',{name:o.reclaimed.names[0]});
  if (o && o.threads > 0) return t('这周新串了 {n} 条线索',{n:o.threads});
  if (o && o.activeDays > 0) return t('这周有 {n} 天落了记录',{n:o.activeDays});
  return t('这周还没有记录，明天从一节开始');
}

/* computeWeekly(state, today) → 本周五格 + 七日刻度 + 注脚 + 航季 + 明细。
   R 的估算基准日 = 传入的 today（回看旧周时传那一周的任意一天即可）。 */
function computeWeekly(state, today){
  const b = weekKeyBounds(today);
  const from = b.from, to = b.to, inWeek = k => k >= from && k <= to;

  // —— 碎片（created 落周；示例课程剔除）——
  const sampleIds = new Set(((state && state.courses) || []).filter(c => c && c.sample != null).map(c => c.id));
  const frags = ((state && state.fragments) || []).filter(f => f && !sampleIds.has(f.courseId) && inWeek(wkDayKey(f.created)));
  const fragSources = new Set(frags.map(f => f.courseId + ':' + f.sourceId));

  // —— 线索（created 落周）与其包含碎片数 ——
  const threads = ((state && state.threads) || []).filter(th => th && inWeek(wkDayKey(th.created)));
  let threadFrags = 0;
  for (const th of threads) threadFrags += (th.members && th.members.length) || (th.fragmentIds || []).length;

  // —— 过堂：threads[].debates 按 created 落周；胜/险胜/休庭待考分列 ——
  const caseRows = [];
  for (const th of (state && state.threads) || []) {
    for (const d of th.debates || []) {
      const day = wkDayKey(d && d.created);
      if (!inWeek(day)) continue;
      caseRows.push({ day, title: (th && th.title) || '', outcome: (d && d.outcome) || '休庭待考', thread: th });
    }
  }
  const cases = {
    total: caseRows.length,
    won: caseRows.filter(r => r.outcome === '胜').length,
    draw: caseRows.filter(r => r.outcome === '险胜').length,
    hold: caseRows.filter(r => r.outcome === '休庭待考').length,
  };

  // —— 稳住的考点：复用 tideSignals（内含 ebb），lastDay 落周 + R≥0.8 + 未到期 ——
  let stable = null;
  if (typeof tideSignals === 'function') {
    const sig = tideSignals(wkRealCourses(state), /^\d{4}-\d{2}-\d{2}$/.test(String(today || '')) ? today : dateKey());
    const rows = sig.rows || sig.all || [];
    const keep = rows.filter(r => r && !r.due && r.R >= 0.8 && inWeek(String(r.last || '')));
    stable = { count: keep.length, names: keep.map(r => r.p && r.p.title).filter(Boolean) };
  }

  // —— 捞回沉没：见文件头口径决定——字段不足，宁缺毋滥，恒 null ——
  const reclaimed = null;

  // —— 七日刻度：history.day 落周 ——
  const hist = [];
  for (const c of wkRealCourses(state)) for (const x of c.history || []) if (x && inWeek(String(x.day))) hist.push({ ...x, course: c });
  const days = b.days.map(k => ({ key: k, hasActivity: hist.some(x => x.day === k), label: wkWd(k) }));
  const activeDays = days.filter(d => d.hasActivity).length;

  // —— 航季（=自锚点周起算的第几周；锚点周记为第 1 航季·第 1 周，与样稿一致）——
  const season = wkSeasonStart(state);
  let seasonWeek = null, seasonTotal = null, seasonStart = null, seasonSource = null;
  if (season) {
    seasonSource = season.source;
    seasonStart = season.day;
    const anchorWeek = weekKeyBounds(season.day).from;
    seasonWeek = Math.max(1, Math.floor((wkDate(from) - wkDate(anchorWeek)) / (7 * 86400000)) + 1);
    seasonTotal = seasonWeek;   // 航季按周计数，当前即累计到本周围——保留此名留给未来"整季回看"
  }

  const data = {
    from, to, days,
    fragments: { count: frags.length, sources: fragSources.size },
    threads: { count: threads.length, frags: threadFrags },
    cases,
    reclaimed, stable,
    seasonWeek, seasonTotal, seasonStart, seasonSource,
    footnoteKind: reclaimed && reclaimed.count > 0 ? 'reclaimed' : threads.length ? 'threads' : activeDays ? 'activity' : 'empty',
    // 明细：详情页画航线与时间线用
    fragDays: frags.map(f => ({ day: wkDayKey(f.created), title: String(f.quote || '').slice(0, 24), course: (f.courseId || ''), source: f.sourceId || '' })),
    caseRows, threadRows: threads.map(th => ({ day: wkDayKey(th.created), title: th.title || '', frags: (th.members && th.members.length) || (th.fragmentIds || []).length })),
    histRows: hist.map(x => ({ day: x.day, point: x.point, ok: !!x.ok, course: x.course.id, courseName: x.course.name || '' })),
    excludedSamples: sampleIds.size,
    todayOrdinal: days.findIndex(d => d.key === (b.days[b.wdIndex] || '')) >= 0 ? b.wdIndex + 1 : null,
  };
  data.footnote = pickWeeklyFootnote({ reclaimed, threads: threads.length, activeDays });
  return data;
}

// —— 内嵌样式（只随本模块 HTML 出现；令牌全部来自 style.css 海岸画册系）——
function weeklyStyle(){ return `
<style>
.wk-card,.wk-page{--serif:var(--serif,"Songti SC","STSong","SimSun","Noto Serif CJK SC",serif);--wk-gold:#a8792f;--mono:Consolas,"SFMono-Regular","Cascadia Mono",Menlo,monospace}
[data-theme=dark] .wk-card,[data-theme=dark] .wk-page{--wk-gold:#d9a05b}
.wk-card{display:block;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:18px 22px 14px;box-shadow:0 2px 8px #11303f08;margin:0 0 18px}
.wc-head{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:12px}
.wc-head h2{font-size:17px;letter-spacing:.08em;margin:0}
.wc-period{font-size:12.5px;color:var(--muted)}
.wc-period b{color:var(--warm);font-weight:600}
.wc-more{margin-left:auto;font-size:12.5px;color:var(--accent);font-weight:550;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.wc-more:hover{text-decoration:underline;text-underline-offset:3px}
.wc-cells{display:grid;grid-template-columns:repeat(5,minmax(0,1fr))}
/* layout adapts: columns follow the actual cell count (no fifth cell while reclaimed is null) */
.wc-cells.cols-1{grid-template-columns:repeat(1,minmax(0,1fr))}
.wc-cells.cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.wc-cells.cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.wc-cells.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.wc-cell{padding:14px 6px 12px;text-align:center;min-width:0}
.wc-cell+.wc-cell{border-left:1px solid var(--line)}
.wc-cell .n{font:700 30px/1.15 var(--serif);color:var(--ink);letter-spacing:.02em}
.wc-cell .n small{font-size:14px;font-weight:600;color:var(--muted);margin-left:2px}
.wc-cell .lab{font-size:12px;color:var(--muted);margin-top:2px;letter-spacing:.05em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wc-cell .sub{font-size:11px;color:var(--dim);margin-top:1px;font-family:var(--mono)}
.wc-cell.hl .n{color:var(--warm)}
.wc-track{margin-top:14px;padding:0 2px}
.track-svg{height:auto}
.tk-day{font-size:11.5px;fill:var(--dim)}
.tk-date{font-size:10px;font-family:var(--mono);fill:var(--dim)}
.tk-lab{font-size:11px;font-family:var(--serif);font-weight:600;fill:var(--wk-gold);letter-spacing:.06em}
.wc-foot{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;margin-top:10px;padding-top:11px;border-top:1px solid var(--line)}
.wc-quote{font:600 13.5px/1.7 var(--serif);color:var(--text);display:flex;gap:8px;align-items:baseline;min-width:0;margin:0}
.wc-true{margin-left:auto;font-size:11px;color:var(--dim);white-space:nowrap}
.wc-note{font-size:10.5px;color:var(--dim);margin:8px 2px 0;line-height:1.6}
/* inline svg fills the container by default (zero percent signs, keeps the no-percent copy rule) */
.wk-page .route-svg,.wk-page .track-svg{height:auto}
.wk-page .blank .art{display:block;height:auto;width:min(300px,58dvw);margin:0 auto 22px}
.wk-page{padding:clamp(18px,3vw,34px) clamp(16px,3.4vw,44px) clamp(24px,3vw,38px);background:var(--bg);border:1px solid var(--line);border-radius:16px}
.dt-bar{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;padding-bottom:14px;border-bottom:2px solid var(--ink);margin-bottom:22px}
.dt-back{font-size:12.5px;color:var(--muted);display:inline-flex;gap:5px;align-items:center}
.dt-back:hover{color:var(--accent)}
.dt-bar h2,.dt-bar h1{font-size:22px;letter-spacing:.06em;margin:0}
.dt-bar .period{font-size:12.5px;color:var(--muted);margin-left:auto}
.dt-bar .period b{color:var(--warm);font-weight:600}
.sect-h{display:flex;align-items:baseline;gap:10px;margin:26px 0 4px}
.sect-h:first-of-type{margin-top:0}
.sect-h h3,.sect-h h2{font-size:15.5px;letter-spacing:.1em;margin:0}
.sect-h s{flex:1;height:1px;background:var(--line);min-width:14px}
.sect-h em{font-style:normal;font-size:11px;color:var(--dim);letter-spacing:.05em}
.s-sea{fill:var(--soft)}.s-wave{fill:none;stroke:var(--line)}
.s-trail{fill:none;stroke:var(--accent)}.s-tick{stroke:var(--muted);fill:none}
.s-tick-off{stroke:var(--dim);fill:none}.s-hollow{fill:none;stroke:var(--line)}
.dot-gold{fill:var(--wk-gold)}.dot-open{fill:var(--surface);stroke:var(--muted)}
.rt-line{fill:none;stroke:var(--accent);stroke-width:1.4;stroke-dasharray:1 5;stroke-linecap:round;opacity:.85}
.rt-halo{fill:var(--accent);opacity:.09}
.st-name{font-size:11px;font-weight:600;fill:var(--muted)}
.st-when{font-size:9.5px;font-family:var(--mono);fill:var(--dim)}
.st-out{font-size:10px;font-weight:600;letter-spacing:.06em}
.legend{display:flex;gap:8px 20px;flex-wrap:wrap;font-size:11.5px;color:var(--dim);margin-top:2px;padding:0 4px}
.legend span{display:inline-flex;align-items:center;gap:6px}
.facts{margin:6px 0 0;padding:0;list-style:none}
.fact{display:flex;align-items:baseline;gap:14px;padding:9px 6px;border-bottom:1px solid var(--line);font-size:13px;list-style:none}
.fact:last-child{border-bottom:0}
.fact .when{flex:none;width:118px;font:11.5px/1.6 var(--mono);color:var(--dim)}
.fact .when b{display:block;font:600 12px/1.5 var(--serif);color:var(--muted);letter-spacing:.08em}
.fact .what{flex:1;min-width:0;color:var(--text)}
.fact .out{flex:none;font:600 12px/1 var(--serif);letter-spacing:.1em;padding:4px 9px;border-radius:5px;white-space:nowrap}
.out.win{color:var(--success);background:var(--soft)}
.out.narrow{color:var(--warm);background:var(--warm-bg)}
.out.hold{color:var(--dim);border:1px dashed var(--line);background:none}
.out.aid{color:var(--accent);border:1px solid var(--accent);background:none;font-size:11px}
.fact.rest{color:var(--dim)}
.vs{margin-top:8px;border:1px solid var(--line);border-radius:12px;background:var(--surface);overflow:hidden}
.vs-h{display:flex;align-items:baseline;gap:10px;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--hover);font-size:12px;color:var(--muted);letter-spacing:.1em;font-weight:600}
.vs-h em{margin-left:auto;font-style:normal;font-size:11px;color:var(--dim);letter-spacing:.03em;font-weight:400}
.vs-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr))}
.vs-grid.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.vs-grid.cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.vs-cell{padding:13px 8px;text-align:center;min-width:0}
.vs-cell+.vs-cell{border-left:1px solid var(--line)}
.vs-cell .lab{font-size:11.5px;color:var(--muted);letter-spacing:.05em}
.vs-cell .pair{font:700 20px/1.4 var(--serif);color:var(--ink);margin-top:2px}
.vs-cell .pair i{font-style:normal;font-size:11px;font-family:var(--mono);color:var(--dim);margin-left:5px}
.vs-cell .diff{font-size:12.5px;font-family:var(--mono);margin-top:1px;color:var(--dim)}
.vs-cell .diff.up{color:var(--success)}
.vs-cell .diff.down{color:var(--danger)}
.dt-note{margin-top:20px;font-size:11.5px;color:var(--dim);line-height:1.8}
.blank{padding:clamp(30px,6vw,64px) 24px;text-align:center}
.blank h4{font:700 clamp(18px,2.4vw,23px)/1.7 var(--serif);color:var(--ink);letter-spacing:.06em;margin:18px 0 0}
.blank p{font-size:13px;color:var(--muted);margin-top:8px;line-height:1.9}
@media(max-width:760px){
 .wc-cells,.wc-cells.cols-4{grid-template-columns:repeat(3,minmax(0,1fr))}
 .wc-cells.cols-5 .wc-cell:nth-child(4),.wc-cells.cols-5 .wc-cell:nth-child(5){border-top:1px solid var(--line)}
 .wc-cells.cols-5 .wc-cell:nth-child(4){border-left:0}
 .vs-grid,.vs-grid.cols-4{grid-template-columns:repeat(2,minmax(0,1fr))}
 .vs-cell:nth-child(n+3){border-top:1px solid var(--line)}
 .fact{flex-wrap:wrap;gap:4px 12px}
 .fact .when{width:auto}
 .dt-bar .period{margin-left:0}
 .wc-true{margin-left:0;white-space:normal}
}
@media(prefers-reduced-motion:reduce){.wk-card *,.wk-page *{transition:none!important;animation:none!important}}
</style>`; }

// 样稿 47 的航海字形（内嵌 defs，id 加前缀防与页面其他 SVG 冲突）
function weeklyGlyphs(prefix){
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
 <path id="${prefix}a" d="M0 -10 a2 2 0 1 0 .02 0 M0 -6.2 V7 M-7 0 A7 7 0 0 1 7 0 M-7 0 L-4.6 -3.6 M7 0 L4.6 -3.6 M-3.5 -4.2 h7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
 <path id="${prefix}c" d="M0 -6 L1.6 -1.6 L6 0 L1.6 1.6 L0 6 L-1.6 1.6 L-6 0 L-1.6 -1.6 Z" fill="currentColor" stroke="none"/>
 <path id="${prefix}h" d="M0 -6 C-3 -6 -4.2 -3.8 -3.6 -1.6 C-3.1 0.3 -0.8 0.6 -0.3 -0.8 M0 -6 L0 6.5 M-2.2 6.5 L2.2 6.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
 <path id="${prefix}d" d="M0 -4.6 L4.6 0 L0 4.6 L-4.6 0 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
 <path id="${prefix}b" d="M-9 3 L9 3 L6.5 7 L-6.5 7 Z M-1 -1 V-9 L6 -1 Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
 <path id="${prefix}q" d="M3 9.5C3 6 5 3.5 7.5 3 6.8 4.2 6.5 5.2 6.5 6.2 7.6 6.4 8.3 7.2 8.3 8.3 8.3 9.5 7.3 10.5 5.9 10.5 4.2 10.5 3 9.7 3 9.5Z M9 9.5C9 6 11 3.5 13.5 3 12.8 4.2 12.5 5.2 12.5 6.2 13.6 6.4 14.3 7.2 14.3 8.3 14.3 9.5 13.3 10.5 11.9 10.5 10.2 10.5 9 9.7 9 9.5Z" fill="currentColor"/>
 <path id="${prefix}i" d="M8 1.4a6.6 6.6 0 1 0 0 13.2 6.6 6.6 0 0 0 0-13.2ZM8 7v4.2M8 4.8v1.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
 <path id="${prefix}r" d="M2 8h11M9 3.5 13.5 8 9 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
</defs></svg>`;
}
function wkGlyph(p, g, tr){ return `<use href="#${p}${g}"${tr ? ` transform="${tr}"` : ''}/>`; }
// 「」片段加粗（先整体转义，再只在安全字符处包标签）
function wkQuoteHtml(text){
  const esc = h(text);
  return esc.replace(/「[^」]*」/g, m => '<b>' + m + '</b>');
}
function wkPeriodText(data){
  const season = data.seasonWeek
    ? ` · <b>${h(t('第 {n} 航季',{n:data.seasonWeek}))}</b>${h(t(data.seasonSource === 'account' ? '（自注册周起算）' : '（自最早记录周起算）'))}`
    : '';
  return t('{fm}月{fd}日 — {tm}月{td}日',{fm:wkM(data.from),fd:wkD(data.from),tm:wkM(data.to),td:wkD(data.to)}) + season;
}

/* —— 屏 A · 周航迹卡（首页嵌入式）——
   reclaimed/stable 为 null 时整格撤下、列数随类自适应（见 .cols-N 注释）。
   opts: {href 详情链接, current 是否本周（决定"今天是第 N 天"尾注）} */
function weeklyCardHtml(data, opts){
  opts = opts || {};
  const p = 'wkg-';
  const cells = [];
  cells.push({ n: wkInt(data.fragments && data.fragments.count), lab: t('拾碎片'),
    sub: data.fragments && data.fragments.count ? t('来自 {n} 份资料',{n:wkInt(data.fragments.sources)}) : t('本周没有拾取 · 收进笔记的碎片') });
  cells.push({ n: wkInt(data.threads && data.threads.count), lab: t('串新线'),
    sub: data.threads && data.threads.count ? t('含 {n} 条碎片',{n:wkInt(data.threads.frags)}) : t('本周没有新线 · 把碎片连成线索') });
  const cs = data.cases || {};
  const caseSub = [cs.won ? t('{n} 案胜',{n:cs.won}) : '', cs.draw ? t('{n} 险胜',{n:cs.draw}) : '', cs.hold ? t('{n} 休庭',{n:cs.hold}) : ''].filter(Boolean).join(' · ');
  cells.push({ n: wkInt(cs.total), unit: t('案'), lab: t('过堂'), sub: caseSub || t('本周没有开庭 · 闭卷自测') });
  if (data.reclaimed != null) cells.push({ n: wkInt(data.reclaimed.count), lab: t('捞回沉没'), sub: t('排期已推进') });
  if (data.stable != null) cells.push({ n: wkInt(data.stable.count), lab: t('稳住的考点'), sub: t('按潮汐估算在安全线上 · 还记得住的考点'), hl: true });

  const gridW = 900, x0 = 70, dx = 130;
  const act = [], miss = [];
  let ticks = '';
  data.days.forEach((d, i) => {
    const x = x0 + i * dx;
    if (d.hasActivity) {
      act.push(wkWdFull(d.label));
      ticks += `<g style="color:var(--accent)"><line class="s-tick" x1="${x}" y1="58" x2="${x}" y2="66" stroke-width="1.4"/>${wkGlyph(p, 'a', `translate(${x} 40) scale(.85)`)}</g>`;
    } else {
      miss.push(wkWdFull(d.label));
      ticks += `<g><line class="s-tick-off" x1="${x}" y1="59" x2="${x}" y2="65" stroke-width="1" opacity=".55"/><circle class="s-hollow" cx="${x}" cy="42" r="3.4" stroke-width="1.2"/></g>`;
    }
  });
  const lastX = x0 + 6 * dx;
  const trackAria = t('七日航程条：{fm}月{fd}日至{tm}月{td}日中，',{fm:wkM(data.from),fd:wkD(data.from),tm:wkM(data.to),td:wkD(data.to)})
    + (act.length ? t('{days}有练习记录',{days:act.join(t('、'))}) : t('还没有练习记录'))
    + (miss.length ? t('，{days}没有记录',{days:miss.join(t('、'))}) : '') + t('。缺席的日子只留空刻度。');
  const labels = data.days.map((d, i) => `<text class="tk-day" x="${x0 + i * dx}" y="86" text-anchor="middle">${h(wkWdShort(d.label))}</text>`).join('')
    + data.days.map((d, i) => `<text class="tk-date" x="${x0 + i * dx}" y="102" text-anchor="middle">${Number(String(d.key).slice(8, 10))}</text>`).join('');
  const flag = `<g style="color:var(--wk-gold)"><line x1="${lastX + 20}" y1="58" x2="${lastX + 20}" y2="14" stroke="currentColor" stroke-width="1.5"/><path d="M${lastX + 20} 14 L${lastX + 46} 20.5 L${lastX + 20} 27 Z" fill="currentColor" opacity=".88"/>${wkGlyph(p, 'c', `translate(${lastX + 20} 36) scale(.72)`)}</g><text class="tk-lab" x="${lastX + 34}" y="102" text-anchor="middle">${h(t('周末'))}</text>`;

  const footSuffix = (opts.current !== false && data.todayOrdinal) ? t(' —— 今天是第 {n} 天。',{n:data.todayOrdinal}) : '。';
 const idle = !cells.some(c => Number(c.n) > 0);
 const wcHead = `<div class="wc-head"><h2>${h(t('本周航迹'))}</h2>
  <span class="wc-period">${wkPeriodText(data)}</span>
  <a class="wc-more" href="${h(opts.href || '#weekly')}">${h(t('查看完整航线'))}<svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">${wkGlyph(p, 'r')}</svg></a></div>`;
 const wcBody = `<div class="wc-cells cols-${cells.length}" role="list" aria-label="${h(t('本周五项计数'))}">
  ${cells.map(c => `<div class="wc-cell${c.hl ? ' hl' : ''}" role="listitem"><div class="n">${c.n}${c.unit ? '<small>' + h(c.unit) + '</small>' : ''}</div><div class="lab">${h(c.lab)}</div><div class="sub">${h(c.sub)}</div></div>`).join('')}
 </div>
 <div class="wc-track">
  <svg class="track-svg" viewBox="0 0 900 118" role="img" aria-label="${h(trackAria)}">
   <path class="s-sea" d="M0 74 C120 68 220 80 340 73 C470 65 590 80 720 72 C800 68 860 74 900 70 L900 118 L0 118 Z" opacity=".5"/>
   <path class="s-wave" d="M0 78 C130 72 230 84 350 77 C480 69 600 84 730 76 C810 72 870 78 900 74" stroke-width="1"/>
   <path class="s-wave" d="M0 92 C150 86 260 96 380 90 C520 83 640 95 760 89 C840 85 880 90 900 88" stroke-width=".8" opacity=".7"/>
   <path class="s-trail" d="M70 62 C180 44 280 66 385 52 C500 38 610 62 720 50 C790 43 830 47 855 44" stroke-width="1.1" stroke-dasharray="1 6" stroke-linecap="round" opacity=".7"/>
   ${ticks}
   ${flag}
   ${labels}
  </svg>
 </div>
 <div class="wc-foot">
  <p class="wc-quote"><svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" style="color:var(--accent)">${wkGlyph(p, 'q')}</svg><span>${wkQuoteHtml(data.footnote)}${footSuffix}</span></p>
  <span class="wc-true">${h(t('所有数字来自你自己的学习记录'))}${data.excludedSamples ? h(t('（示例课程不计入）')) : ''}</span>
 </div>
 <p class="wc-note">${h(t('计数按练习与判决记录如实汇总；「稳住」按记忆潮汐模型 R = e'))}<sup>−t/S</sup>${h(t(' 估算，与记忆潮汐页同源 —— 估算，不是测量。'))}</p>`;
 // 2027-01 修复：首页遇到「零状态」（四项计数全为 0）时，整张卡收成一行——标题 / 周期 / 一句空态 / 展开明细；
 // 七日航程条、口径说明、计数格收进 <details>，展开后与原来完全一致。详情页（不传 compact）不折叠。
 if (idle && opts.compact) {
  const dayNote = data.todayOrdinal ? ' ' + t('今天是第 {n} 天。',{n:data.todayOrdinal}) : '';
  return `<article class="wk-card wk-idle" aria-label="${h(t('本周航迹'))}">
 ${weeklyStyle()}${weeklyGlyphs(p)}
 ${wcHead}
 <details class="wc-fold">
  <summary><span class="wc-fold-msg">${h(t('这周还没有记录，从一节课开始吧。'))}${h(dayNote)}</span><span class="wc-fold-act">${h(t('展开明细'))}<svg class="wc-fold-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span></summary>
  <div class="wc-fold-body">${wcBody}</div>
 </details>
</article>`;
 }
 return `<article class="wk-card" aria-label="${h(t('本周航迹'))}">
 ${weeklyStyle()}${weeklyGlyphs(p)}
 ${wcHead}
 ${wcBody}
</article>`;
}
/* —— 屏 B · 单周详情页 ——
   航线 SVG：站点 = 案卷（点）与线索（菱形）；捞回站待 reclaimed 有数据后自动出现。
   「说过的事实」：history + debates（外加串线行）按日归并，每行日期 / 名称 / 结果。
   对照上周：纯 ± 数字差。prevData 为 null 且是首周且全零 → 第一周空态。 */
function weeklyPageHtml(data, prevData){
  const p = 'wkd-';
  const cs = data.cases || {};
  const back = `<a class="dt-back" href="#home"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M14 8H3M7 3.5 2.5 8 9 12.5"/></svg>${h(t('返回首页'))}</a>`;
  const seasonTitle = data.seasonWeek ? t('第 {n} 航季 · 第 {n} 周',{n:data.seasonWeek}) : t('第一周');
  const periodNote = data.seasonStart
    ? t('{fm}月{fd}日（周日）— {tm}月{td}日（周六）· {src} {y}年{sm}月{sd}日，那一周记为第 1 航季',{fm:wkM(data.from),fd:wkD(data.from),tm:wkM(data.to),td:wkD(data.to),src:t(data.seasonSource === 'account' ? '注册于' : '最早记录在'),y:data.seasonStart.slice(0, 4),sm:Number(data.seasonStart.slice(5, 7)),sd:Number(data.seasonStart.slice(8, 10))})
    : t('{fm}月{fd}日（周日）— {tm}月{td}日（周六）',{fm:wkM(data.from),fd:wkD(data.from),tm:wkM(data.to),td:wkD(data.to)});

  const totalAct = (data.fragments.count || 0) + (data.threads.count || 0) + (cs.total || 0) + (data.histRows || []).length;
  const isBlank = !prevData && (data.seasonWeek == null || data.seasonWeek <= 1) && !totalAct;

  // —— 航线图 ——
  const colX = i => 32 + i * 143;
  const colY = i => Math.round(150 + Math.sin(i * 1.05 + 0.4) * 38);
  const dayStations = data.days.map(() => []);
  (data.caseRows || []).forEach(r => { const i = data.days.findIndex(d => d.key === r.day); if (i >= 0) dayStations[i].push({ kind: 'case', r }); });
  (data.threadRows || []).forEach(r => { const i = data.days.findIndex(d => d.key === r.day); if (i >= 0) dayStations[i].push({ kind: 'line', r }); });
  (data.reclaimed && data.reclaimed.rows || []).forEach(r => { const i = data.days.findIndex(d => d.key === r.day); if (i >= 0) dayStations[i].push({ kind: 'salvage', r }); });
  let stCount = 0; const stDesc = [];
  let stations = '';
  dayStations.forEach((list, i) => {
    // 同日多站：56px 一层垂直车道、标签统一挪到点上方、判决改为点侧小标——
    // 否则 26px 的旧车道会让上下两站的两行 10-11px 文字互相压字。
    const stacked = list.length > 1;
    list.forEach((s, j) => {
      stCount++;
      const x = colX(i) + (j % 3) * 14 - 14, y = Math.max(74, colY(i) - j * 56);
      // 周六列（x≈890）紧贴罗盘旗（892），居中长标签会撞旗杆并出画（viewBox 920）：文字一律夹进安全区
      const lx = Math.max(118, Math.min(x, 800));
      const dateTxt = `${wkWdShort(data.days[i].label)} · ${String(data.days[i].key).slice(5, 7).replace('-', '.')}.${String(data.days[i].key).slice(8, 10)}`;
      if (s.kind === 'case') {
        const fill = s.r.outcome === '胜' ? `<circle cx="${x}" cy="${y}" r="4.2" fill="currentColor"/>`
          : s.r.outcome === '险胜' ? `<circle class="dot-gold" cx="${x}" cy="${y}" r="4.2"/>`
          : `<circle class="dot-open" cx="${x}" cy="${y}" r="4.2" stroke-width="1.3"/>`;
        const outCls = s.r.outcome === '胜' ? 'var(--success)' : 'var(--warm)';
        const caseLabel = typeof caseNoText === 'function' && typeof caseNo === 'function' ? caseNoText(caseNo(s.r.thread)) : t('案');
        stDesc.push(dateTxt + ' ' + caseLabel + '「' + s.r.title + '」' + t(s.r.outcome));
        const outNode = stacked
          ? `<text class="st-out" x="${x + 13}" y="${y + 4}" text-anchor="start" style="fill:${outCls}">${h(t(s.r.outcome))}</text>`
          : `<text class="st-out" x="${lx}" y="${y + 22}" text-anchor="middle" style="fill:${outCls}">${h(t(s.r.outcome))}</text>`;
        stations += `<g style="color:var(--accent)"><circle class="rt-halo" cx="${x}" cy="${y}" r="11"/>${fill}
         <text class="st-when" x="${lx}" y="${y - (stacked ? 28 : 26)}" text-anchor="middle">${h(dateTxt)}</text><text class="st-name" x="${lx}" y="${y - (stacked ? 14 : 12)}" text-anchor="middle">${h(caseLabel + ' · ' + String(s.r.title).slice(0, 12))}</text>
         ${outNode}</g>`;
      } else if (s.kind === 'line') {
        stDesc.push(t('{when} 线索「{title}」串成',{when:dateTxt,title:s.r.title}));
        const dy1 = stacked ? -28 : 24, dy2 = stacked ? -14 : 38;
        stations += `<g style="color:var(--accent)"><circle class="rt-halo" cx="${x}" cy="${y}" r="11"/>${wkGlyph(p, 'd', `translate(${x} ${y}) scale(.9)`)}
         <text class="st-when" x="${lx}" y="${y + dy1}" text-anchor="middle">${h(dateTxt)}</text><text class="st-name" x="${lx}" y="${y + dy2}" text-anchor="middle">${h(t('线『{title}』',{title:String(s.r.title).slice(0, 12)}))}</text></g>`;
      } else {
        stDesc.push(t('{when} 捞回「{title}」',{when:dateTxt,title:s.r.title || ''}));
        const dy1 = stacked ? -28 : 24, dy2 = stacked ? -14 : 38;
        stations += `<g style="color:var(--warm)">${wkGlyph(p, 'h', `translate(${x} ${y}) scale(.75)`)}
         <text class="st-when" x="${lx}" y="${y + dy1}" text-anchor="middle">${h(dateTxt)}</text><text class="st-name" x="${lx}" y="${y + dy2}" text-anchor="middle">${h(t('捞回『{title}』',{title:String(s.r.title || '').slice(0, 10)}))}</text></g>`;
      }
    });
  });
  const restIdx = dayStations.map((l, i) => [l, i]).filter(([l]) => !l.length).map(([, i]) => wkWdFull(data.days[i].label));
  const routeAria = stCount
    ? t('本周航线示意图：共 {n} 处站点 —— ',{n:stCount}) + stDesc.join(t('、')) + '。' + (restIdx.length ? restIdx.join(t('、')) + t('没有站点。') : '')
    : t('本周航线：这一周还没有站点。');
  const routeAxis = [26, 172, 318, 464, 610, 756, 886].map((ax, i) => `<text class="st-when" x="${ax}" y="248">${h(wkWdShort(WK_WD_CH[i]))}</text>`).join('');
  const routeSvg = isBlank ? '' : `<svg class="route-svg" viewBox="0 0 920 250" role="img" aria-label="${h(routeAria)}">
   <path class="rt-sea s-sea" d="M0 190 C140 178 240 198 380 186 C540 172 640 200 780 186 C850 180 890 186 920 182 L920 250 L0 250 Z" opacity=".65"/>
   <path class="s-wave" d="M0 202 C150 192 260 208 400 196 C560 182 660 206 800 194 C860 189 900 194 920 191" stroke-width=".9"/>
   <path class="s-wave" d="M0 222 C170 214 300 226 440 218 C600 208 720 224 850 216 C890 214 910 217 920 216" stroke-width=".8" opacity=".7"/>
   <path class="rt-line" d="M32 168 C130 112 220 150 320 128 C420 106 452 66 548 92 C648 119 750 146 892 82"/>
   <g style="color:var(--accent)"><circle class="rt-halo" cx="32" cy="${colY(0)}" r="11"/><circle cx="32" cy="${colY(0)}" r="4" fill="currentColor"/>${wkGlyph(p, 'b', `translate(32 ${colY(0) - 22}) scale(.9)`)}
    <text class="st-name" x="32" y="${colY(0) + 28}" text-anchor="middle">${h(t('日 · 出发'))}</text></g>
   ${stations}
   <g style="color:var(--wk-gold)"><line x1="892" y1="82" x2="892" y2="30" stroke="currentColor" stroke-width="1.6"/><path d="M892 30 L917 38 L892 46 Z" fill="currentColor" opacity=".9"/><circle cx="892" cy="82" r="3.6" fill="currentColor"/></g>
   <g class="s-hollow" stroke-width="1"><path d="${data.days.map((d, i) => `M${colX(i)} 236v8`).join('')}"/></g>
   ${routeAxis}
  </svg>`;

  // —— 说过的事实（按日归并）——
  const courseById = {};
  for (const c of ((typeof state !== 'undefined' && state && state.courses) || wkRealCourses(data._state || {}))) courseById[c.id] = c;
  const fragDay = {};
  (data.fragDays || []).forEach(f => { fragDay[f.day] = (fragDay[f.day] || 0) + 1; (fragDay[f.day + '_c'] = fragDay[f.day + '_c'] || []).push(f); });
  const histDay = {};
  (data.histRows || []).forEach(x => { const k = x.day + '|' + x.point; (histDay[k] = histDay[k] || []).push(x); });
  let facts = '';
  data.days.forEach(d => {
    const wd = wkWdFull(d.label), md = String(d.key).slice(5, 7).replace('-', '.') + '.' + String(d.key).slice(8, 10);
    const when = `<span class="when"><b>${h(wd + ' · ' + md)}</b></span>`;
    let n = 0;
    if (fragDay[d.key]) {
      const src = (fragDay[d.key + '_c'] || []).map(f => { const c = courseById[f.course]; const s = c && (c.sources || []).find(x => x.id === f.source); return [c && c.name, s && s.name].filter(Boolean).join(' · '); }).filter(Boolean)[0];
      facts += `<li class="fact">${when}<span class="what">${h(t('拾碎片 {n} 条',{n:fragDay[d.key]}))}${src ? h(t(' —— ')) + h(String(src).slice(0, 40)) : ''}</span><span class="out aid">${h(t('碎片'))}</span></li>`; n++;
    }
    Object.keys(histDay).filter(k => k.split('|')[0] === d.key).forEach(k => {
      const rows = histDay[k]; const c = courseById[rows[0].course];
      const title = c && (c.points || []).find(pt => pt.id === rows[0].point);
      const m = rows.filter(x => x.ok).length, x2 = rows.length - m;
      const ans = (m ? t(' 答对 {n}',{n:m}) : '') + (m && x2 ? ' · ' : '') + (x2 ? t('答错 {n}',{n:x2}) : '');
      facts += `<li class="fact">${when}<span class="what">${h(t('练习「{title}」',{title:String(title && title.title || t('考点')).slice(0, 30)}))}${ans}</span><span class="out aid">${h(t('练习'))}</span></li>`; n++;
    });
    (data.caseRows || []).filter(r => r.day === d.key).forEach(r => {
      const label = typeof caseNoText === 'function' && typeof caseNo === 'function' ? caseNoText(caseNo(r.thread)) : '';
      const cls = r.outcome === '胜' ? 'win' : r.outcome === '险胜' ? 'narrow' : 'hold';
      facts += `<li class="fact">${when}<span class="what">${h(t('{no}「{title}」开庭',{no:label,title:String(r.title).slice(0, 40)}))}</span><span class="out ${cls}">${h(t(r.outcome))}</span></li>`; n++;
    });
    (data.threadRows || []).filter(r => r.day === d.key).forEach(r => {
      facts += `<li class="fact">${when}<span class="what">${h(t('线索「{title}」串成 · 含 {n} 条碎片',{title:String(r.title).slice(0, 40),n:wkInt(r.frags)}))}</span><span class="out aid">${h(t('串线'))}</span></li>`; n++;
    });
    if (!n) facts += `<li class="fact rest">${when}<span class="what">${h(t('—— 没有记录的日子，航迹上就空着'))}</span></li>`;
  });

  // —— 对照上周（纯数字差；reclaimed/stable 为 null 时同格撤下）——
  const cur5 = [['过堂', wkInt(cs.total)], ['拾碎片', wkInt(data.fragments.count)], ['串新线', wkInt(data.threads.count)]];
  if (data.reclaimed != null) cur5.push(['捞回沉没', wkInt(data.reclaimed.count)]);
  if (data.stable != null) cur5.push(['稳住的考点', wkInt(data.stable.count)]);
  const prev5 = prevData ? [['过堂', wkInt((prevData.cases || {}).total)], ['拾碎片', wkInt(prevData.fragments && prevData.fragments.count)], ['串新线', wkInt(prevData.threads && prevData.threads.count)]] : [];
  if (prevData && prevData.reclaimed != null) prev5.push(['捞回沉没', wkInt(prevData.reclaimed.count)]);
  if (prevData && prevData.stable != null) prev5.push(['稳住的考点', wkInt(prevData.stable && prevData.stable.count)]);
  const vsCells = cur5.map(([lab, v], i) => {
    const hasPrev = prevData && prev5[i] && prev5[i][0] === lab;
    const pv = hasPrev ? prev5[i][1] : null;
    const diff = pv == null ? '<div class="diff">—</div>'
      : v === pv ? `<div class="diff">${h(t('持平'))}</div>`
      : v > pv ? `<div class="diff up">+${v - pv}</div>`
      : `<div class="diff down">−${pv - v}</div>`;
    return `<div class="vs-cell"><div class="lab">${h(t(lab))}</div><div class="pair">${v}${pv != null ? `<i>${h(t('/ 上 {n}',{n:pv}))}</i>` : ''}</div>${diff}</div>`;
  }).join('');
  const vsBlock = `<div class="vs">
   <div class="vs-h">${h(t('计数 · 本周对上周'))}<em>${h(prevData ? t('差值只写 ±，不加「更好 / 更努力」一类词') : (data.seasonWeek == null || data.seasonWeek <= 1) ? t('首周无上周数据') : t('未提供上周数据'))}</em></div>
   <div class="vs-grid cols-${cur5.length}">${vsCells}</div>
  </div>`;

  const sectRoute = `<div class="sect-h"><h2>${h(t('本周航线'))}</h2><s></s><em>${h(stCount ? t('{cases} 案过堂 · {threads} 线串成',{cases:wkInt(cs.total),threads:wkInt(data.threads.count)}) + (data.reclaimed != null ? t(' · {n} 处打捞',{n:wkInt(data.reclaimed.count)}) : '') + t(' · 站点为案卷与线索，波浪为氛围') : t('这一周还没有站点 · 波浪为氛围'))}</em></div>`;
  const blankArt = `<svg class="art" viewBox="0 0 420 150" role="img" aria-label="${h(t('空航迹：一条虚线从出发锚点延伸向远方，末端是金罗盘旗，中间没有站点。'))}">
   <path class="s-trail" d="M28 118 C120 108 180 112 240 104 C300 96 340 92 388 80" stroke-width="1.3" stroke-dasharray="1 7" stroke-linecap="round" opacity=".65"/>
   <path class="s-wave" d="M0 128 C80 122 150 130 230 124 C310 118 370 126 420 121" stroke-width="1"/>
   <path class="s-wave" d="M0 138 C90 133 170 140 260 135 C340 131 390 136 420 133" stroke-width=".8" opacity=".7"/>
   <g style="color:var(--accent)">${wkGlyph(p, 'a', 'translate(28 106) scale(1.15)')}</g>
   <g style="color:var(--wk-gold)"><line x1="388" y1="80" x2="388" y2="44" stroke="currentColor" stroke-width="1.5"/><path d="M388 44 L410 50.5 L388 57 Z" fill="currentColor" opacity=".85"/></g>
  </svg>`;

  const legend = `<div class="legend">
   <span><svg width="14" height="14" viewBox="-8 -8 16 16" style="color:var(--accent)"><circle r="4" fill="currentColor"/></svg>${h(t('过堂 · 胜（实点）'))}</span>
   <span><svg width="14" height="14" viewBox="-8 -8 16 16" style="color:var(--wk-gold)"><circle r="4" fill="currentColor"/></svg>${h(t('险胜（金点）'))}</span>
   <span><svg width="14" height="14" viewBox="-8 -8 16 16" style="color:var(--muted)"><circle class="dot-open" r="4" stroke="currentColor" stroke-width="1.3"/></svg>${h(t('休庭待考（空点）'))}</span>
   <span><svg width="14" height="14" viewBox="-8 -8 16 16" style="color:var(--accent)">${wkGlyph(p, 'd')}</svg>${h(t('串成线索'))}</span>
   ${data.reclaimed != null ? '<span><svg width="14" height="14" viewBox="-10 -10 20 20" style="color:var(--warm)">' + wkGlyph(p, 'h') + '</svg>' + h(t('捞回沉没')) + '</span>' : ''}
   <span><svg width="14" height="14" viewBox="0 0 14 14" style="color:var(--wk-gold)"><path d="M3 12 V2 L11 4.5 L3 7 Z" fill="currentColor"/></svg>${h(t('周末 · 罗盘旗'))}</span>
  </div>`;

  const note = `<p class="dt-note"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">${wkGlyph(p, 'i')}</svg>${h(t('所有数字来自你自己的学习记录'))}${data.excludedSamples ? h(t('（示例课程不计入）')) : ''}${h(t('。计数口径：过堂 = 答辩判决按时间落入本周；碎片 / 线索按拾取与串成时间；稳住按记忆潮汐模型（R = e'))}<sup>−t/S</sup>${h(t('）在本周内的状态估算，与「记忆潮汐」页同源 —— 估算，不是测量；不打分，不预测。'))}</p>`;
  // 航程里程碑：读服务端投影（state 顶层 milestones 字段）；三键全空整段撤下。
  const msBlock = weeklyMilestonesHtml(typeof state !== 'undefined' ? state : null);

  if (isBlank) {
    return `<div class="wk-page">
 ${weeklyStyle()}${weeklyGlyphs(p)}
 <div class="dt-bar">${back}<h1>${h(seasonTitle)}</h1><span class="period">${h(periodNote)}</span></div>
 <div class="blank">${blankArt}
  <h4>${h(t('这是你的第一段航程，还没有历史可对照。'))}</h4>
  <p>${h(t('练习记录攒下第一条之后，航线图上就会多出第一个站点；'))}<br>${h(t('到第二周，这里会出现与上周的数字对照。'))}</p>
  <ol class="facts" style="max-width:520px;margin:22px auto 0;text-align:left">
   <li class="fact"><span class="when"><b>${h(wkWdFull(wkWd(data.to)) + ' · ' + String(data.to).slice(5, 7).replace('-', '.') + '.' + String(data.to).slice(8, 10))}</b></span><span class="what">${h(t('今天还没有记录 —— 空着就是空着'))}</span><span class="out hold">—</span></li>
  </ol>
  ${vsBlock}
 </div>
 ${note}
</div>`;
  }
  return `<div class="wk-page">
 ${weeklyStyle()}${weeklyGlyphs(p)}
 <div class="dt-bar">${back}<h1>${h(seasonTitle)}</h1><span class="period">${h(periodNote)}</span></div>
 ${sectRoute}
 <div style="padding:8px 0 2px">${routeSvg}</div>
 ${legend}
 <div class="sect-h"><h2>${h(t('说过的事实'))}</h2><s></s><em>${h(t('每条记录一行 · 只写日期、名称与结果'))}</em></div>
 <ol class="facts">${facts}</ol>
 ${msBlock}
 <div class="sect-h"><h2>${h(t('对照上周'))}</h2><s></s><em>${h(prevData ? t('{fm}月{fd}日 — {tm}月{td}日 · 只有数字差，没有评判',{fm:wkM(prevData.from),fd:wkD(prevData.from),tm:wkM(prevData.to),td:wkD(prevData.to)}) : t('本周暂无上周对照'))}</em></div>
 ${vsBlock}
 ${note}
</div>`;
}
