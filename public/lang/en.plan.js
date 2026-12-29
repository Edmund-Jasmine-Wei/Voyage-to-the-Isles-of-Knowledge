'use strict';
/* 知屿行舟 · 英文叠加词表（plan 组）—— 复习计划 #plan 页（青灯课历 qingdeng.js）
   纪律：值纯文本（无中文、无 HTML）；占位符 {x} 与 key 对称；未收录回落中文。
   en.core.js 已有的键（周日～周六 / 温故 / 主导航 / 知屿 / 行海 / 观澜 / 复习计划 / 错题本 /
   我的资料 / 看考点 / 未设考期 / 课程 / 示例课 / 记忆潮汐 / 今 等）直接复用，不在此重复登记。 */
registerLang('en',{
  /* —— 中文数字字符表（zh 拼写用数据串；en 态数字直接走阿拉伯数字，不查表） —— */
  '零一二三四五六七八九十':'zero one two three four five six seven eight nine ten',
  '壹贰叁肆伍陆柒捌玖拾':'one two three four five six seven eight nine ten',

  /* —— 日期与相对日 —— */
  '今日':'Today',
  '明日':'Tomorrow',
  '后日':'Day after tomorrow',
  '年':'Year',
  '月':'Month',
  '日':'days',
  '{m} 月':'{m}',
  '{date}，{n} 点今日课业':'{date}, {n} points due today',
  '{date}，{n} 点到期课业':'{date}, {n} points due',
  '{date}，暂无到期课业':'{date}, nothing due',

  /* —— 最近考期条（examCopy） —— */
  '最近考期':'Next exam',
  '距最近大考':'Until next big exam',
  '尚未排定':'Not scheduled yet',
  '开考':'is exam day',
  '已考完':'exam finished',
  '日后开考':'days to the exam',

  /* —— 任务行状态标签（kindOf） —— */
  '已批':'Graded',
  '勘误':'Fix',
  '新知':'New',
  '抽背':'Recall',

  /* —— 今日任务列表 —— */
  '这一日没有到期要温的课业。':'Nothing due for review on this day.',
  '先读今天这一页，到了日子，这里自会排上新的复习。':'Read today\'s page first — when the day comes, new reviews will appear here.',
  '今天还没有可读的课业。':'There is nothing to read today yet.',
  '先到':'Go to ',
  '添一门课，课历才会开始生长。':' and add a course — then the calendar will start to grow.',
  '未命名课程':'Untitled course',
  '{due} 点到期 · 每天 {min} 分':'{due} due · {min} min a day',
  '{done} / {total} 点已批 · 每天 {min} 分':'{done} / {total} graded · {min} min a day',
  '先练{name}的到期复习':'Practice the due review for {name}',
  '先练':'Practice',
  '再练{name}今日课业':'Redo today\'s tasks for {name}',
  '开始{name}今日课业':'Start today\'s tasks for {name}',
  '再练':'Redo',
  '开始':'Start',

  /* —— 课业表眉注（paperMetaHTML） —— */
  '这一日排下 {n} 门课、{m} 点到期复习。':'This day holds {n} courses and {m} points due for review.',
  '这一日还空着，先读今天这一页。':'This day is still blank — read today\'s page first.',
  '今日排下 {n} 门课业，共 {m} 点。':'Today holds {n} courses, {m} points in all.',
  '今日还没有排下课业。':'No tasks are scheduled for today yet.',
  '每日可读 {min} 分钟。完成一点，朱笔便落下一笔。':'About {min} minutes of reading a day. Finish one point and one red brushstroke follows.',

  /* —— 当日进度（dayParts） —— */
  '{n} 门课 · {m} 点到期':'{n} courses · {m} due',
  '这一日暂无到期':'Nothing due on this day',
  '{n} 门课业 · 已批 {done} / {total} 点':'{n} tasks · {done} / {total} points graded',
  '今日暂无课业':'No tasks today',
  '{label}课业':'{label} tasks',
  '预排':'Planned',
  '今日进度':'Progress today',
  '{n} 点':'{n} pts',
  '暂无到期':'Nothing due',
  '已批 {done} / {total} 点':'{done} / {total} points graded',
  '暂无可批':'Nothing to grade',
  '{n} 点到日再读':'{n} points to read on the day',
  '到那一天，课历会自己翻开':'On that day the calendar will open itself',
  '今日课业已毕 · 可去朱卷勘误再校错题':'All tasks for today are done · open Red-ink errata to review wrong answers',
  '余 {n} 点待读':'{n} points left to read',
  '今天没有要复习的课业':'Nothing to review today',

  /* —— 近七日温书（activityAria） —— */
  '近七日温书次数：{list}，共 {total} 次{sample}':'Study sessions over the last seven days: {list} — {total} in total{sample}',
  '（不含示例课）':' (sample courses excluded)',

  /* —— 试程日程牌（examPlaquesHTML / heroCourseRows） —— */
  '还没有课程。先去我的资料添一门课，日程牌才会一块块挂起来。':'No courses yet. Add your first course from My materials, and exam plaques will start hanging one by one.',
  '第':'Stage ',
  '程':'.',
  ' · 目标 {goal} 分':' · Goal {goal} pts',
  '已练对 {known}/{n}':'{known}/{n} correctly practiced',
  '每日 {min} 分':'Daily {min} min',
  '尚未排课':'No courses scheduled yet',
  '练对 {known}/{n}':'Correct {known}/{n}',

  /* —— 首屏装饰画与油灯 —— */
  '一页七日的课历，旁边搁着砚台与毛笔':'A seven-day calendar page, with an inkstone and brush beside it',
  '课':'C',
  '历':'L',
  '墨':'M',
  '海':'H',
  '墨海':'Mo Hai',
  '墨海书院 · 七日课':'Mo Hai Academy · Seven-day lessons',
  '七日课历':'Seven-day calendar',
  '把课业，匀进七盏灯下':'Spread the tasks under seven lamps',
  '七日课页':'Seven-day pages',
  '日课有常，温故知新。':'Daily lessons keep their rhythm: Review and Learn.',
  '— 墨海书院':'— Mo Hai Academy',
  '一盏点着的旧油灯':'A lit old oil lamp',

  /* —— 页头 / 导航 / 主视觉文案 —— */
  '知屿行舟 · 墨海书院':'ZhiYu Voyage · Mo Hai Academy',
  '墨海书院 · 青灯课历':'Mo Hai Academy · Qingdeng calendar',
  '复习计划 · 青灯课历':'Study plan · Qingdeng calendar',
  '把余下的日子，':'Turn the days that remain,',
  '排成一册课历。':'into a single study calendar.',
  '把要温的考点、要校的错题，按轻重分进七日课业。今天只读今天这一页，读完再把灯移到明日。':'Sort the review points to review and the wrong answers to fix into seven days of tasks by priority. Today, read only the page for today; when done, move the lamp to tomorrow.',
  '开始今日课业 →':'Start today\'s tasks →',
  '去朱卷勘误，先校几处 →':'Open Red-ink errata and fix a few first →',
  '课历概况':'Calendar overview',
  '今日可读':'Study time today',
  ' 分':' min',
  '待校错题':'Wrong answers to check',
  ' 道':' wrong answers',
  '余下课业':'Tasks remaining',
  ' 点':' pts',

  /* —— 七日课业表 —— */
  '七日课业表':'Seven-day task sheet',
  '把七日课业，':'Lay the seven days of tasks,',
  '匀进每一盏灯下。':'evenly under every lamp.',
  '先看七日':'The week ahead',
  '从今日起，一日一页。':'From today on, one page a day.',
  '点一页，翻到那一日的课业。今日读不完的，明日接着读。':'Tap a page to turn to that day\'s tasks. Whatever is left today, carry on tomorrow.',
  '选择七日中的一天':'Choose one of the seven days',
  '课业批改进度':'Grading progress',
  '去朱卷勘误再校一遍 →':'Open Red-ink errata and check again →',

  /* —— 灯下侧栏：灯下课业 / 温书节律 / 近七日 —— */
  '灯下的安排':'Under the lamp',
  '灯下课业':'Tasks by lamplight',
  '一盏灯，读完这一页。':'One lamp, one page to finish.',
  '分钟 · 每日可读':'min · daily study',
  '不求把整本书翻完，':'No need to finish the whole book,',
  '只求把今天这一页读透。':'just read the page for today through.',
  '温书节律':'Study rhythm',
  '隔一日，隔三日，再回看。':'A day apart, three days apart, then look back.',
  '复习间隔：一日、三日、七日、十四日':'Review intervals: 1, 3, 7 and 14 days',
  '日后':'days later',
  '练对一次，并不会立刻忘掉；':'Getting it right once does not mean you forget it at once;',
  '但要在快要忘的时候，正好再见一面。':'but meet it again just as it is about to fade.',
  '急不得，也断不得。':'No rush, and no breaking the chain.',
  '近七日':'Last 7 days',
  '每日温书，像竹节一样长。':'Study every day, and grow like bamboo joints.',
  '次温书':'study sessions',

  /* —— 纸页脚 / 试程 / 页脚 —— */
  '课业有定，心火不熄。':'Tasks have their order; the inner flame never dies.',
  '今日读完，明日这一页自会翻开。':'Finish today, and tomorrow\'s page will turn itself.',
  '试程':'Exam schedule',
  '{n}门课，{n2}块日程牌，':'{n} courses, {n2} exam plaques,',
  '悬在日子的檐下。':'hanging under the eaves of the days.',
  '课历还空着，':'The calendar is still empty,',
  '等添一门课。':'waiting for a first course.',
  '按开考先后排。每门课的目标、已练对与每日可读时长，都写在这块日程牌上。':'Ordered by exam date. Each course\'s goal, correctly practiced count and daily study time are written on its plaque.',
  '考试是日子的界碑，不是催命的鼓点。把每一页读完，比把每一天数完更要紧。':'Exams are milestones of the days, not a drumbeat of doom. Finishing each page matters more than counting each day.',
  '复习计划与错题本的真实工作台。考期、已练对和学习记录，都来自你的工作区。':'The working desk for your study plan and Wrong-answer book. Exam dates, correctly practiced counts and study records all come from your workspace.',
  '页脚导航':'Footer navigation',
  '青灯课历':'Qingdeng calendar',
  '朱卷勘误':'Red-ink errata',
});
