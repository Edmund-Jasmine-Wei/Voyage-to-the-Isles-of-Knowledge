'use strict';
/* 知屿行舟 · 英文叠加词表（weekly 组）—— 每周航迹 #weekly 详情页 + 首页周航迹卡
   纪律：值纯文本（无中文、无 HTML）；占位符 {x} 与 key 对称；未收录回落中文。 */
registerLang('en',{
  /* —— 通用小词 / 领域口径（与 en.core 不重复；碎片/练习 复用 en.core） —— */
  '、':', ',
  ' —— ':' — ',
  '考点':'Review point', // [ glossary 考点·恰为 key ]
  '胜':'Won',
  '险胜':'Narrow win',
  '休庭待考':'Adjourned',
  '案':'cases',
  '过堂':'Court',
  '拾碎片':'Fragments picked', // [ glossary 碎片 ]
  '串新线':'New threads', // [ glossary 线索 ]
  '捞回沉没':'Salvaged',
  '稳住的考点':'Stable review points', // [ glossary 考点 ]

  /* —— 周注脚（pickWeeklyFootnote 四态） —— */
  '这周你把「{name}」从将沉捞到稳线':'This week you pulled 「{name}」 from sinking back to the stable line',
  '这周新串了 {n} 条线索':'You strung together {n} new threads this week', // [ glossary 线索 ]
  '这周有 {n} 天落了记录':'You have records on {n} days this week',
  '这周还没有记录，明天从一节开始':'No records this week yet — start with one section tomorrow',

  /* —— 航程里程碑（仅详情页） —— */
  '航程里程碑':'Voyage milestones',
  '只记第一次 · 服务端留档，换设备不虚报':'Firsts only · recorded server-side, so a new device never overstates',
  '第一条走通的线索':'First thread followed through', // [ glossary 线索 ]
  '第一次庭上胜诉':'First court win',
  '考点第一次重新练稳':'First review point back on stable ground', // [ glossary 考点 ]
  '{m}月{d}日 达成':'{m}/{d} reached',
  '第一次':'First',

  /* —— 航季与日期（zh 原样，en 用数字短日期） —— */
  '第 {n} 航季':'Season {n}',
  '第 {n} 航季 · 第 {n} 周':'Season {n} · Week {n}',
  '第一周':'Week 1',
  '（自注册周起算）':'(counted from your sign-up week)',
  '（自最早记录周起算）':'(counted from the earliest recorded week)',
  '注册于':'registered on',
  '最早记录在':'earliest record on',
  '{fm}月{fd}日 — {tm}月{td}日':'{fm}/{fd} — {tm}/{td}',
  '{fm}月{fd}日（周日）— {tm}月{td}日（周六）':'{fm}/{fd} (Sun) — {tm}/{td} (Sat)',
  '{fm}月{fd}日（周日）— {tm}月{td}日（周六）· {src} {y}年{sm}月{sd}日，那一周记为第 1 航季':'{fm}/{fd} (Sun) — {tm}/{td} (Sat) · {src} {y}-{sm}-{sd}; that week counts as Season 1',

  /* —— 屏 A · 周航迹卡（首页） —— */
  '本周航迹':'This week\'s voyage',
  '本周五项计数':'This week\'s five counts',
  '查看完整航线':'View the full route', // [ glossary 航线 ]
  '返回首页':'Back to home',
  '本周没有拾取':'Nothing picked this week',
  '来自 {n} 份资料':'from {n} materials', // [ glossary 资料 ]
  '含 {n} 条碎片':'{n} fragments', // [ glossary 碎片 ]
  '本周没有新线':'No new threads this week', // [ glossary 线索 ]
  '{n} 案胜':'{n} won',
  '{n} 险胜':'{n} narrow win',
  '{n} 休庭':'{n} adjourned',
  '本周没有开庭':'No court sessions this week',
  '排期已推进':'Schedule advanced',
  '按潮汐估算在安全线上':'Above the safety line by tide estimate', // [ glossary 潮汐 ]
  '周末':'Weekend',
  ' —— 今天是第 {n} 天。':' — today is day {n}.',
  '所有数字来自你自己的学习记录':'All numbers come from your own study records',
  '（示例课程不计入）':' (sample courses excluded)', // [ glossary 示例课程+课程 ]
  '计数按练习与判决记录如实汇总；「稳住」按记忆潮汐模型 R = e':'Counts are summed faithfully from practice and verdict records; 「Stable」 is estimated with the memory tide model R = e', // [ glossary 潮汐 ]
  ' 估算，与记忆潮汐页同源 —— 估算，不是测量。':' estimated the same way as the Memory tide page — an estimate, not a measurement.', // [ glossary 潮汐 ]

  /* —— 周航迹卡 · 七日航程条 aria —— */
  '七日航程条：{fm}月{fd}日至{tm}月{td}日中，':'Seven-day voyage bar: {fm}/{fd} to {tm}/{td}, ',
  '{days}有练习记录':'practice recorded on {days}',
  '还没有练习记录':'no practice recorded yet',
  '，{days}没有记录':'; no record on {days}',
  '。缺席的日子只留空刻度。':'. Days with no activity keep only an empty tick.',

  /* —— 屏 B · 本周航线图 —— */
  '日 · 出发':'Sun · Departure',
  '{when} 线索「{title}」串成':'{when} thread 「{title}」 closed', // [ glossary 线索 ]
  '线『{title}』':'Thread 「{title}」',
  '{when} 捞回「{title}」':'{when} salvaged 「{title}」',
  '捞回『{title}』':'Salvaged 「{title}」',
  '本周航线示意图：共 {n} 处站点 —— ':'This week\'s route map: {n} stops — ', // [ glossary 航线 ]
  '没有站点。':' no stops.',
  '本周航线：这一周还没有站点。':'This week\'s route: no stops yet.', // [ glossary 航线 ]
  '本周航线':'This week\'s route', // [ glossary 航线 ]
  '{cases} 案过堂 · {threads} 线串成':'{cases} cases heard · {threads} threads strung', // [ glossary 线索 ]
  ' · {n} 处打捞':' · {n} salvaged',
  ' · 站点为案卷与线索，波浪为氛围':' · stops are cases and threads, waves are atmosphere', // [ glossary 线索 ]
  '这一周还没有站点 · 波浪为氛围':'No stops this week · waves are atmosphere',

  /* —— 屏 B · 说过的事实（按日归并） —— */
  '拾碎片 {n} 条':'Picked {n} fragments', // [ glossary 碎片 ]
  ' 答对 {n}':' {n} correct',
  '答错 {n}':'{n} wrong',
  '练习「{title}」':'Practice 「{title}」',
  '{no}「{title}」开庭':'{no} 「{title}」 heard',
  '线索「{title}」串成 · 含 {n} 条碎片':'Thread 「{title}」 closed · {n} fragments', // [ glossary 线索+碎片 ]
  '串线':'Threaded',
  '—— 没有记录的日子，航迹上就空着':'— days without records stay blank on the track',
  '说过的事实':'Things that happened',
  '每条记录一行 · 只写日期、名称与结果':'One row per record · only the date, name and outcome',

  /* —— 屏 B · 对照上周 —— */
  '计数 · 本周对上周':'Counts · this week vs last week',
  '差值只写 ±，不加「更好 / 更努力」一类词':'Differences show only ±, never words like "better" or "harder"',
  '首周无上周数据':'First week — no last-week data',
  '未提供上周数据':'No last-week data provided',
  '持平':'No change',
  '/ 上 {n}':'/ last {n}',
  '对照上周':'Compared with last week',
  '{fm}月{fd}日 — {tm}月{td}日 · 只有数字差，没有评判':'{fm}/{fd} — {tm}/{td} · numbers only, no judgement',
  '本周暂无上周对照':'No last-week comparison yet',

  /* —— 屏 B · 图例 / 首周空态 / 口径脚注 —— */
  '过堂 · 胜（实点）':'Court · won (solid dot)',
  '险胜（金点）':'Narrow win (gold dot)',
  '休庭待考（空点）':'Adjourned (hollow dot)',
  '周末 · 罗盘旗':'Weekend · compass flag',
  '空航迹：一条虚线从出发锚点延伸向远方，末端是金罗盘旗，中间没有站点。':'Empty voyage: a dashed line runs from the departure anchor toward the horizon, ending at a golden compass flag, with no stops along the way.',
  '这是你的第一段航程，还没有历史可对照。':'This is your first voyage — no history to compare yet.',
  '练习记录攒下第一条之后，航线图上就会多出第一个站点；':'Once your first practice record is saved, a first stop appears on the route map;', // [ glossary 航线 ]
  '到第二周，这里会出现与上周的数字对照。':'in the second week, a numeric comparison with last week appears here.',
  '今天还没有记录 —— 空着就是空着':'No record today yet — blank stays blank',
  '。计数口径：过堂 = 答辩判决按时间落入本周；碎片 / 线索按拾取与串成时间；稳住按记忆潮汐模型（R = e':'. How counts work: court = debate verdicts that fall in this week by time; fragments / threads by the time they were picked and strung; stability estimated for this week with the memory tide model (R = e', // [ glossary 碎片+线索+潮汐 ]
  '）在本周内的状态估算，与「记忆潮汐」页同源 —— 估算，不是测量；不打分，不预测。':') from each point\'s state this week, same source as the Memory tide page — an estimate, not a measurement; no scoring, no predicting.', // [ glossary 潮汐 ]
  '本周没有拾取 · 收进笔记的碎片':'No fragments collected this week — snippets saved from your notes.',
  '本周没有新线 · 把碎片连成线索':'No new threads this week — connect fragments into a line of inquiry.',
  '本周没有开庭 · 闭卷自测':'No closed-book review this week.',
  '按潮汐估算在安全线上 · 还记得住的考点':'Estimated above the safe line by the memory-tide model — review points you still remember.',
  '今天是第 {n} 天。':'Day {n} of the week.',
  '这周还没有记录，从一节课开始吧。':'No records this week — start with one course.',
  '展开明细':'Show details',
});
