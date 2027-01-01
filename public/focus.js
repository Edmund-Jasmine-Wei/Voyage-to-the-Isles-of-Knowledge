/* 知屿行舟 · 专注模式
 * 默认界面（休闲模式）、原版 logo 与首页完全沿用现有实现；本文件只在用户主动开启专注模式时接管。
 * 自定义页面：我的资料 / 循证 / 知屿 / 知新 / 温故 / 行海 / 线索 / 观澜 / 复习计划 / 错题本 / 记忆潮汐 / 海难法庭；
 * 原版全屏作品页（如星图、法庭等）在进入专注模式后同样改用之前的简化页面，点击“进入”再进入完整作品；
 * 其它普通页面沿用原版内容与交互，仍使用专注模式导航壳。
 * 桌面端专注模式只在首页保留完整左栏，其余页面收起左栏，通过左侧把手点击或拖出。
 */
(() => {
  'use strict';

  // 首屏第五轮：focus.css 已随 focus 组懒加载（不再进 index 首屏），加载到本脚本时样式已就位，无需再切 media。
  const FX_BUILD = 'focus-2026-12-27-06';
  document.documentElement.dataset.fxBuild = FX_BUILD;
  const FX_PREF = 'focus';
  const FX_CUSTOM = new Set(['home', 'methods', 'atlas', 'learn', 'review', 'sea', 'threads', 'darkroom', 'shelf', 'pack', 'plan', 'wrong', 'tide', 'game', 'lobby']);
  const FX_TITLES = {
    home: '我的资料', methods: '循证', atlas: '群屿图志',
    sea: '行海', tide: '记忆潮汐', game: '海难法庭', lobby: '海难法庭',
    plan: '复习计划', wrong: '错题本', darkroom: '证据暗房', threads: '线索',
    shelf: '观澜', pack: '拆信', weekly: '每周航迹', course: '知屿',
    study: '练习', debate: '练习', learn: '知新', review: '温故', inbox: '我的资料', catalog: '知屿',
  };
  // 导航分组、名称与顺序以原版 workspace.js 为准。
  const FX_VIEW_GROUPS = {
    home: 'common', methods: 'common', inbox: 'common',
    course: 'learn', sea: 'learn', threads: 'learn', shelf: 'learn', pack: 'learn',
    catalog: 'learn', learn: 'learn', debate: 'learn',
    review: 'review', plan: 'review', wrong: 'review', tide: 'review',
    game: 'game', lobby: 'game',
  };
  const FX_NAV_GROUPS = [
    { key: 'common', label: '', title: '常用入口', items: ['home', 'methods'] },
    { key: 'learn', label: '知新', title: '知新', items: ['course', 'sea', 'threads', 'shelf'] },
    { key: 'review', label: '温故', title: '温故', items: ['plan', 'wrong', 'tide'] },
    { key: 'game', label: '游戏', title: '游戏', items: ['game'] },
  ];
  const FX_ISLAND_POSITIONS = [
    { x: 27, y: 33 }, { x: 74, y: 32 }, { x: 51, y: 55 },
    { x: 26, y: 75 }, { x: 75, y: 74 }, { x: 51, y: 19 }, { x: 16, y: 54 },
  ];
  const FX_SHORTCUT = /Mac|iPhone|iPad/i.test(navigator.platform || '') ? '⌘ K' : 'Ctrl K';

  const FX_METHODS = [
    {
      id: 'retrieval', no: '01', title: '提取练习', strength: 'strong', strengthLabel: '强证据',
      summary: '合上资料，先回忆，再看答案。回忆本身，就是一次学习。',
      steps: ['读一小段后合上资料。', '用空白纸写下能想起的关键词、公式或例子。', '再对照原文，只补写漏掉和写错的部分。', '隔一天再来一次，而不是立刻重读。'],
      why: '每一次主动提取，都会让下一次想起来更容易。只看书，常常只是获得“已经会了”的熟悉感。',
      caution: '开始时会不顺畅，这是提取在起作用，不是方法失败。',
      source: 'Dunlosky 等（2013）· Psychological Science in the Public Interest',
    },
    {
      id: 'spacing', no: '02', title: '分散练习', strength: 'strong', strengthLabel: '强证据',
      summary: '把同一内容拆到几天里，每次忘掉一点，再把它找回来。',
      steps: ['第一次学完后，当天做一次快速回忆。', '第二天、第四天、第七天各留 10 分钟。', '每次先做题或自测，再决定要不要重看。', '记不起来的地方，下一次间隔缩短，而不是从头再学。'],
      why: '间隔让记忆经历一次轻微的遗忘和再次提取，比连续重复更能留下长期痕迹。',
      caution: '间隔不是拖到考试前，而是在还能想起来的时候提前复习。',
      source: 'Dunlosky 等（2013）· Cepeda 等（2006）',
    },
    {
      id: 'interleaving', no: '03', title: '交错练习', strength: 'moderate', strengthLabel: '中等证据',
      summary: '把相似但不相同的题型混在一起练，先判断“这是哪一类”，再动笔。',
      steps: ['一次练习中安排 2–3 种相关题型。', '每道题先写下题型或方法名，再开始算。', '做错后，比较正确题和它差在哪个条件。', '同类题连续做 2–3 道后，再换回混合。'],
      why: '交错会让题目更难，但也迫使你练习“辨认条件”和“选择方法”，而不是只看字面提示。',
      caution: '刚学新方法时先集中练熟，再进入交错；否则容易变成无意义的碰撞。',
      source: 'Rohrer 等（2020）· 交错练习研究综述',
    },
    {
      id: 'explain', no: '04', title: '自我解释', strength: 'moderate', strengthLabel: '中等证据',
      summary: '每一步不只问“怎么做”，再问一句“为什么这样做”。',
      steps: ['读一道例题，遮住下一步。', '自己写出下一步，并说明理由。', '对照原解，只找出“理由写错”的地方。', '合上书，把这一步讲给一个假想的人听。'],
      why: '解释会逼你暴露“照着做”与“真的理解”之间的缝隙，尤其是条件为什么成立。',
      caution: '如果只是把答案换一种说法抄一遍，没有产生联系，就不能算自我解释。',
      source: 'Chi 等（1994）· 自我解释研究',
    },
    {
      id: 'elaboration', no: '05', title: '追问为什么', strength: 'moderate', strengthLabel: '中等证据',
      summary: '把新知识和你已经知道的东西连起来，问它为什么成立。',
      steps: ['学一个新概念时，问一句“它解决什么问题”。', '找一条它和旧知识的相似处与相反处。', '用自己的例子解释，而不是照抄书上的例子。', '写一句“如果……会怎样”的推论。'],
      why: '有联系的记忆更容易被线索找到；孤立的名词只能靠反复背诵维持。',
      caution: '别把“举个例子”变成“再抄一个例子”，例子要能解释原理。',
      source: 'Dunlosky 等（2013）· 精细询问研究',
    },
    {
      id: 'reread', no: '06', title: '划线与重读', strength: 'weak', strengthLabel: '弱证据',
      summary: '读第二遍本身没有错，但它更适合用来定位，不适合单独承担记忆。',
      steps: ['把划线当作“下次自测的索引”，不是终点。', '划完一页后，合上书，用空白纸写出这页的结构。', '只重读那些自测暴露出来、仍想不起的段落。', '把复习时间分一半给提取练习，而不是全部给重读。'],
      why: '熟悉感很容易被误认为掌握；重读能帮助定位，却很少主动检查“我能不能想起”。',
      caution: '如果你花的时间比做自测还多，就该换一种方式了。',
      source: 'Dunlosky 等（2013）· 学习技术评估',
    },
  ];
  const FX_METHOD_FILTERS = [
    { id: 'all', label: '全部' },
    { id: 'strong', label: '强证据' },
    { id: 'moderate', label: '中等证据' },
    { id: 'weak', label: '弱证据' },
  ];
  const FX_JUDGMENTS = [
    '方法不是护身符。同一方法，用在你已经能判断自己哪里不会的地方，才是它最强的样子。',
    '“强证据”说的是平均效果更稳定，不是每个人、每门课都必须照做。先试一条，再按结果调整。',
    '最值得警惕的，不是方法太简单，而是把“看过了”误当成“想起来了”。',
  ];
  /* 下面是专注模式的简化页。内容沿用之前导航原型，数据仍放在本文件内，不依赖原版的全屏作品脚本。 */
  const FX_HUBS = {
    learn: {
      kicker: '知新 · 分组页', title: '知新',
      lead: '新学的东西放进四个抽屉：知屿看考点，行海看关系，线索看跨资料的呼应，观澜看别人整理好的资料。功能名一个不改，只是把大页面下的入口收进二级导航。',
      items: {
        course: '把一章，连成一座屿。按章翻看考点，再决定先学哪一个。',
        sea: '概念不是孤岛。从一张星图里看见它们之间的牵引。',
        threads: '把两段长得像的话放在一起，找出那一处错位。',
        shelf: '别人递来的信，收进自己的海图。',
      },
    },
    review: {
      kicker: '温故 · 分组页', title: '温故',
      lead: '复习计划、错题本、记忆潮汐，各盯住一件容易忘的事：什么时候看、哪一处总混、哪条记忆快沉下去。功能名一个不改。',
      items: {
        plan: '今天只做三件事。做完一件，海面就亮一格。',
        wrong: '错题不是废纸，是下一次想起的线索。',
        tide: '有些记忆，会在快忘的时候自己浮上来。',
      },
    },
  };
  const FX_ITEM_NOTES = {
    course: '考点学习', sea: '知识串联', threads: '跨资料串联', shelf: '资料共享',
    plan: '今日安排', wrong: '易混与失误', tide: '遗忘曲线',
  };
  const FX_TODAY_TASKS = [
    { id: 't1', title: '权责发生制：一笔收入该记在哪一年？', meta: '基础会计 · 第二章', initialDone: true },
    { id: 't2', title: '海图标题栏里的四个关键信息', meta: '航海英语 · 第一章', initialDone: false },
    { id: 't3', title: '会计基本假设：主体、持续经营、分期、货币计量', meta: '基础会计 · 第一章', initialDone: false },
  ];
  const FX_SEA_CONCEPTS = [
    { id: 'asset', label: '资产', x: 20, y: 24, desc: '企业过去交易或事项形成、由企业拥有或控制、预期会给企业带来经济利益的资源。', links: ['liability', 'equity', 'income'] },
    { id: 'liability', label: '负债', x: 51, y: 18, desc: '过去交易或事项形成、预期会导致经济利益流出企业的现时义务。', links: ['asset', 'equity', 'expense'] },
    { id: 'equity', label: '所有者权益', x: 82, y: 28, desc: '资产扣除负债后由所有者享有的剩余权益。', links: ['asset', 'liability', 'profit'] },
    { id: 'income', label: '收入', x: 21, y: 54, desc: '日常活动中形成、会导致所有者权益增加的、与所有者投入资本无关的经济利益总流入。', links: ['asset', 'profit', 'expense'] },
    { id: 'expense', label: '费用', x: 51, y: 54, desc: '日常活动中发生、会导致所有者权益减少的、与向所有者分配利润无关的经济利益总流出。', links: ['liability', 'income', 'profit'] },
    { id: 'profit', label: '利润', x: 82, y: 59, desc: '一定会计期间的经营成果，等于收入减费用后的净额，加上直接计入当期利润的利得和损失。', links: ['income', 'expense', 'equity'] },
    { id: 'equation', label: '会计恒等式', x: 51, y: 84, desc: '资产 = 负债 + 所有者权益。它是复式记账和编制资产负债表的基石。', links: ['asset', 'liability', 'equity'] },
  ];
  const FX_SEA_BY_ID = Object.fromEntries(FX_SEA_CONCEPTS.map(item => [item.id, item]));
  const FX_SEA_EDGES = (() => {
    const map = new Map();
    FX_SEA_CONCEPTS.forEach(concept => concept.links.forEach(other => {
      const key = [concept.id, other].sort().join('|');
      if (!map.has(key)) map.set(key, [concept.id, other]);
    }));
    return Array.from(map.values()).map(([a, b]) => ({ a, b }));
  })();
  const FX_THREADS = [
    { id: 'w1', course: '基础会计', title: '权责发生制 vs 收付实现制', left: '收到一笔两年的服务费，今年全部确认为收入。', right: '收到一笔两年的服务费，今年只确认属于今年的那部分。', note: '甲是收付实现制，按“钱有没有到账”确认；乙是权责发生制，按“收入是不是今年赚到的”确认。前者进的是合同负债，后面期间再慢慢确认。' },
    { id: 'w2', course: '航海英语', title: '海图标题栏 vs 潮汐表', left: '海图标题栏里写着比例尺、基准面和出版日期。', right: '海图标题栏里可以查到某港明天的潮高。', note: '标题栏回答的是“这张图是什么、比例尺多少、基准面在哪”；某港某天的潮高要去查潮汐表。两句话长得像，是因为都在海图桌边出现。' },
  ];
  const FX_PACKS = [
    { id: 'acc-1', title: '基础会计 · 第一章 总论', meta: '12 页 · 共学资料', tag: '共学资料', cover: 'assets/book0.svg' },
    { id: 'mar-1', title: '航海英语 · 海图标题栏与潮汐表', meta: '8 页 · 共学资料', tag: '共学资料', cover: 'assets/book1.svg' },
    { id: 'acc-2', title: '基础会计 · 第二章 会计等式', meta: '10 页 · 共学资料', tag: '共学资料', cover: 'assets/book3.svg' },
  ];
  const FX_WRONGS = [
    { id: 'w1', course: '基础会计', tag: '权责发生制', question: '收到一笔两年的服务费，今年全部确认为收入。', answer: '这是收付实现制。权责发生制下，今年只能确认属于今年的那部分收入，剩下的先记合同负债，等以后期间再确认。' },
    { id: 'w2', course: '航海英语', tag: '航海图书资料', question: '海图标题栏里能查到某港明天的潮高。', answer: '潮高要去查潮汐表。海图标题栏说明的是图名、比例尺、基准面、出版日期等，不能回答“明天几点涨潮”。' },
  ];
  const FX_TIDES = [
    { name: '大圆航线', retention: 46, when: '明天晚上', meta: '航海英语 · 第二章' },
    { name: '权责发生制', retention: 58, when: '明天上午', meta: '基础会计 · 第二章' },
    { name: '会计基本假设', retention: 72, when: '后天下午', meta: '基础会计 · 第一章' },
    { name: '海图标题栏', retention: 81, when: '4 天后', meta: '航海英语 · 第一章' },
  ];

  const fxUi = {
    atlasCourseId: '', atlasIndex: 0, atlasView: 'map', methodFilter: 'all',
    seaId: 'asset', planDone: Object.fromEntries(FX_TODAY_TASKS.map(task => [task.id, task.initialDone])),
  };
  let inOriginalRender = false;
  let fxDrag = null;
  let fxSuppressDrawerClick = false;
  const origRender = window.render;
  const origHeader = window.header;

  function fxH(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function fxIco(name, size = 18) { return `<span class="fx-ico" aria-hidden="true">${ico(name, size)}</span>`; }
  function fxOn() { return pref(FX_PREF) === '1'; }
  function fxPage() { return (route && route[0]) || 'home'; }
  /* 专注模式中的海难法庭先显示简化页；#lobby/full 才进入原版全屏法庭。 */
  function fxIsCustomPage(page) {
    return FX_CUSTOM.has(page) && !(page === 'lobby' && route && route[1] === 'full');
  }
  function fxTodayLabel() {
    const d = new Date();
    return t('{m} 月 {d} 日 · {wd}',{m:d.getMonth() + 1,d:d.getDate(),wd:t(['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()])});
  }
  function fxCurrentCourse() {
    try { return selectedCourse() || null; } catch { return null; }
  }
  function fxChapters(course) {
    const chapters = [], index = new Map();
    for (const point of (course && course.points) || []) {
      const title = String((point && point.section) || '').trim() || t('其他章节');
      let chapter = index.get(title);
      if (!chapter) { chapter = { title, points: [] }; index.set(title, chapter); chapters.push(chapter); }
      chapter.points.push(point);
    }
    return chapters;
  }
  function fxStats(chapter) {
    const points = chapter.points || [];
    const known = points.filter(p => p.track && p.track.ok).length;
    return { known, n: points.length, percent: points.length ? Math.round(100 * known / points.length) : 0 };
  }
  function fxWrongCount() {
    try {
      return state.courses.filter(c => c.sample == null).reduce((sum, c) => sum + stats(c).wrong, 0);
    } catch { return 0; }
  }
  function fxWeekly() {
    try { return computeWeekly(state, dateKey()); } catch { return null; }
  }
  function fxActiveDays(week) {
    if (!week || !Array.isArray(week.days)) return 0;
    return week.days.filter(day => day && day.hasActivity).length;
  }
  function fxNavView(page) {
    if (page === 'atlas') return 'course';
    if (page === 'darkroom') return 'threads';
    if (page === 'lobby') return 'game';
    if (page === 'pack') return 'shelf';
    if (page === 'debate') return 'threads';
    if (page === 'inbox') return 'home';
    if (page === 'catalog') return 'course';
    if (page === 'study') { try { return navView(); } catch { return 'course'; } }
    return page;
  }
  function fxPageLabel(page) {
    if (FX_TITLES[page]) return typeof t === 'function' ? t(FX_TITLES[page]) : FX_TITLES[page];
    const label = typeof sections === 'object' && sections[page] ? sections[page] : page;
    try { return typeof t === 'function' ? t(label) : label; } catch { return label; }
  }
  function fxNavLabel(key) {
    const label = typeof sections === 'object' && sections[key] ? sections[key] : key;
    try { return typeof t === 'function' ? t(label) : label; } catch { return label; }
  }
  function fxHrefFor(key) {
    try { return '#' + navTarget(key); } catch { return '#' + key; }
  }
  function fxNavBadge(key) {
    try { return typeof navCount === 'function' ? navCount(key) : 0; } catch { return 0; }
  }
  function fxGroupFor(page) { return FX_VIEW_GROUPS[fxNavView(page)] || ''; }
  function fxGroupDef(key) {
    if (!key) return null;
    return FX_NAV_GROUPS.find(group => group.key === key) || null;
  }
  function fxHubHref(key) { return key === 'learn' || key === 'review' ? '#' + key : ''; }
  function fxBackHref(page) {
    const group = fxGroupFor(page);
    if (group === 'learn' || group === 'review') return page === group ? '#home' : '#' + group;
    return '#home';
  }

  /* ---------- 岛与海图绘制 ---------- */
  const FX_BLOB = 'M31 95C9 81 13 59 31 51 37 29 61 20 83 28 101 15 131 18 143 38 165 41 176 63 160 82 152 100 123 105 104 96 87 110 57 109 42 99 36 101 33 99 31 95Z';
  function fxIslandArt(index) {
    const variant = ((index % 5) + 5) % 5;
    let art = '';
    if (variant === 0) {
      art = `<path d="M40 83C53 67 79 66 102 71 122 75 143 81 139 90 119 100 67 101 44 92 38 89 37 85 40 83Z" fill="#4e7265"/>
        <path d="M78 46H95L100 81H73Z" fill="#f7eedb" stroke="#1b3c45" stroke-width="1.6"/>
        <path d="M76 56H97M74 67H99" stroke="#b6513a" stroke-width="5"/>
        <path d="M76 46 86 29 97 46Z" fill="#173c46"/><rect x="80" y="22" width="13" height="8" rx="2" fill="#d9a55b"/>
        <path d="M86 22V15" stroke="#173c46" stroke-width="1.5"/><path d="M86 15l8 3-8 3Z" fill="#b6513a"/>`;
    } else if (variant === 1) {
      art = `<path d="M40 84C53 69 80 67 102 72 122 76 144 82 140 91 119 101 68 101 44 92 38 89 37 86 40 84Z" fill="#4c7062"/>
        <path d="M50 85 82 42 109 85Z" fill="#2f5a56"/><path d="M74 54 82 42 90 54 82 51Z" fill="#f2e6cf"/>
        <path d="M98 85 120 55 143 85Z" fill="#3d685e"/><path d="M114 63 120 55 127 64 120 61Z" fill="#ece1cc"/>
        <path d="M130 85V70M130 74l-8-4M130 78l7-4" stroke="#234b47" stroke-width="2" fill="none"/>`;
    } else if (variant === 2) {
      art = `<path d="M38 85C52 70 78 67 101 72 122 76 144 82 140 91 120 101 66 102 42 93 37 90 36 87 38 85Z" fill="#527366"/>
        <path d="M57 54H90V84H57Z" fill="#f7eedb" stroke="#1b3c45" stroke-width="1.6"/><path d="M52 54 73.5 36 95 54Z" fill="#b8543b"/>
        <rect x="67" y="64" width="11" height="12" fill="#e5d2ac" stroke="#1b3c45" stroke-width="1.2"/>
        <path d="M98 60H127V85H98Z" fill="#f4ead4" stroke="#1b3c45" stroke-width="1.5"/><path d="M94 60 112.5 45 131 60Z" fill="#4d7164"/>
        <path d="M108 69H117V79H108Z" fill="#caa46f"/><path d="M132 86V68" stroke="#234b47" stroke-width="2"/><circle cx="132" cy="64" r="9" fill="#315a50"/>`;
    } else if (variant === 3) {
      art = `<path d="M38 85C52 70 78 67 101 72 122 76 144 82 140 91 120 101 66 102 42 93 37 90 36 87 38 85Z" fill="#4d7164"/>
        <path d="M60 87V58" stroke="#234b47" stroke-width="2.5"/><path d="M60 59 85 64 60 72Z" fill="#b8543b"/>
        <path d="M92 86 108 59 124 86Z" fill="#2f5a56"/><path d="M108 69 125 86H111Z" fill="#3e685d"/>
        <path d="M119 86 130 67 141 86Z" fill="#315a50"/><circle cx="76" cy="82" r="10" fill="#365f56"/>`;
    } else {
      art = `<path d="M38 83C52 68 78 66 101 71 122 75 144 81 140 90 120 100 66 101 42 92 37 89 36 86 38 83Z" fill="#4a7065"/>
        <path d="M79 81C92 70 120 71 135 82 124 95 93 95 79 81Z" fill="#3a8796" opacity=".8"/>
        <path d="M103 83V49M103 50 123 66H103Z" fill="#f8edda" stroke="#f8edda" stroke-width="1.2"/><path d="M103 51V83" stroke="#234b47" stroke-width="1.6"/>
        <path d="M69 63 98 61 92 76H73Z" fill="#e9d3ad"/><path d="M69 63 98 61" stroke="#234b47" stroke-width="1.3"/>`;
    }
    return `<svg class="fx-island-svg" viewBox="0 0 180 110" aria-hidden="true" focusable="false">
      <path class="fx-island-sand" d="${FX_BLOB}"/>${art}
    </svg>`;
  }
  function fxMapArt(chapters) {
    const positions = chapters.map((_, i) => FX_ISLAND_POSITIONS[i % FX_ISLAND_POSITIONS.length]);
    const contours = positions.map((p, i) => {
      const cx = p.x * 10, cy = p.y * 6.4 + 20;
      return `<g transform="translate(${cx} ${cy})" fill="none" stroke="rgba(151,201,194,.17)" stroke-width="1.2" vector-effect="non-scaling-stroke">
        <ellipse rx="${150 + (i % 3) * 14}" ry="${78 + (i % 2) * 8}"/>
        <ellipse rx="${108 + (i % 2) * 12}" ry="${54 + (i % 3) * 5}" stroke="rgba(151,201,194,.11)"/>
      </g>`;
    }).join('');
    const route = positions.map((p, i) => `${i ? 'L' : 'M'}${p.x * 10} ${p.y * 6.4 + 20}`).join(' ');
    return `<svg class="fx-map-art" viewBox="0 0 1000 640" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="${route}" fill="none" stroke="rgba(226,189,141,.34)" stroke-width="1.5" stroke-dasharray="4 8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      ${contours}
    </svg>`;
  }
  function fxCompassSvg() {
    return `<svg viewBox="0 0 480 480" fill="none" aria-hidden="true" focusable="false">
      <g stroke="#285f69" stroke-opacity=".34" stroke-width="1">
        <circle cx="240" cy="240" r="208"/><circle cx="240" cy="240" r="166"/><circle cx="240" cy="240" r="104" stroke-dasharray="3 7"/>
        <path d="M240 18V462M18 240H462" stroke-opacity=".2"/>
        <path d="M88 88 392 392M392 88 88 392" stroke-opacity=".18"/>
      </g>
      <g fill="#1f5963" fill-opacity=".68">
        <path d="M240 70 254 226 240 240 226 226Z"/><path d="M240 410 254 254 240 240 226 254Z"/>
        <path d="M70 240 226 226 240 240 226 254Z" fill-opacity=".38"/><path d="M410 240 254 226 240 240 254 254Z" fill-opacity=".38"/>
      </g>
      <g fill="#a55237" fill-opacity=".72"><path d="M240 70 246 234 240 240 234 234Z"/></g>
      <circle cx="240" cy="240" r="14" fill="#f4efe3" stroke="#1f5963" stroke-opacity=".4"/>
      <circle cx="240" cy="240" r="4" fill="#a55237"/>
      <g fill="#285f69" fill-opacity=".7" font-family="Georgia,serif" font-size="15" text-anchor="middle">
        <text x="240" y="40">N</text><text x="240" y="458">S</text><text x="34" y="246">W</text><text x="446" y="246">E</text>
      </g>
    </svg>`;
  }
  function fxCompassMark() {
    return `<svg class="fx-compass-mark" viewBox="0 0 72 72" fill="none" aria-hidden="true" focusable="false">
      <circle cx="36" cy="36" r="26" stroke="currentColor" stroke-opacity=".5"/>
      <circle cx="36" cy="36" r="19" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="2 4"/>
      <path d="M36 12 40 33 36 36 32 33Z" fill="currentColor"/><path d="M36 60 40 39 36 36 32 39Z" fill="currentColor" fill-opacity=".35"/>
      <path d="M12 36 33 32 36 36 33 40Z" fill="currentColor" fill-opacity=".35"/><path d="M60 36 39 32 36 36 39 40Z" fill="currentColor" fill-opacity=".35"/>
      <circle cx="36" cy="36" r="2.6" fill="#f3eee2"/>
    </svg>`;
  }

  /* ---------- 通用组件 ---------- */
  function fxModeText() {
    return fxOn()
      ? { long: '休闲模式', short: '休闲', aria: '切换到休闲模式' }
      : { long: '专注模式', short: '专注', aria: '进入专注模式' };
  }
  function fxEntryButton(compact) {
    const text = fxModeText();
    const label = compact ? '专注' : text.long;
    return `<button type="button" class="fx-entry${compact ? ' fx-entry-compact' : ''}" data-fx-toggle aria-label="${fxH(t(text.aria))}" title="${fxH(t(text.aria))}">${fxIco('target', 18)}<span>${fxH(t(label))}</span></button>`;
  }
  function fxEntryFixedButton() {
    return `<button type="button" class="fx-entry fx-entry-fixed" data-fx-toggle aria-label="${fxH(t('进入专注模式'))}" title="${fxH(t('进入专注模式'))}">${fxIco('target', 17)}<span>${fxH(t('专注模式'))}</span></button>`;
  }
  function fxModeButton() {
    const text = fxModeText();
    return `<button type="button" class="fx-mode-btn" data-fx-toggle aria-label="${fxH(t(text.aria))}" title="${fxH(t(text.aria))}">${fxIco('target', 17)}<span class="fx-mode-full">${fxH(t(text.long))}</span><span class="fx-mode-short">${fxH(t(text.short))}</span></button>`;
  }
  function fxLogoMini() {
    return `<span class="fx-logo-mini"><img src="assets/logo-mark.png" alt="" width="36" height="36"></span>`;
  }
  function fxLogoPlate() {
    return `<span class="fx-logo-plate"><img src="assets/logo-mark.png" alt="" width="42" height="42"></span>`;
  }
  function fxBrand() {
    return `<a class="fx-rail-brand" href="#home" aria-label="${fxH(t('知屿行舟 · 我的资料'))}">${fxLogoPlate()}<span><strong>${fxH(t('知屿行舟'))}</strong><small>ZHIYU · XINGZHOU</small></span></a>`;
  }
  function fxBtn(label, attrs, kind = '') {
    return `<button type="button" class="fx-btn ${kind}" ${attrs}>${label}</button>`;
  }
  function fxLink(label, href, cls = 'fx-link') {
    return `<a class="${cls}" href="${fxH(href)}">${label}</a>`;
  }
  function fxTrack(percent, light = false) {
    return `<span class="fx-track${light ? ' is-light' : ''}" aria-hidden="true"><i style="--p:${Math.max(0, Math.min(100, percent))}%"></i></span>`;
  }
  function fxMobileNav(page, courseId) {
    const hrefAtlas = '#atlas' + (courseId ? '/' + courseId : '');
    const group = fxGroupFor(page);
    const activeHome = page === 'home' || page === 'methods' || page === 'inbox';
    const activeAtlas = group === 'learn';
    const activePlan = group === 'review';
    const activeMore = !activeHome && !activeAtlas && !activePlan;
    const item = (label, icon, href, active) => `<a class="fx-mob-item${active ? ' is-current' : ''}" href="${fxH(href)}"${active ? ' aria-current="page"' : ''}>${fxIco(icon, 20)}<span>${fxH(t(label))}</span></a>`;
    return `<nav class="fx-mobile-nav" aria-label="${fxH(t('专注模式移动导航'))}">
      ${item('我的资料', 'home', '#home', activeHome)}
      ${item('知屿', 'island', hrefAtlas, activeAtlas)}
      <button type="button" class="fx-mob-item fx-mob-up" data-do="import" aria-label="${fxH(t('上传资料'))}">${fxIco('upload', 22)}<span>${fxH(t('上传'))}</span></button>
      ${item('复习计划', 'plan', '#plan', activePlan)}
      <button type="button" class="fx-mob-item${activeMore ? ' is-current' : ''}" data-do="menu" aria-label="${fxH(t('打开更多功能'))}">${fxIco('menu', 20)}<span>${fxH(t('更多'))}</span></button>
    </nav>`;
  }
  function fxMobileContextHtml(page) {
    if (page === 'home') return '';
    const key = fxGroupFor(page);
    const def = fxGroupDef(key);
    if (!def || def.items.length < 2) return '';
    const view = fxNavView(page);
    const root = fxHubHref(key)
      ? `<a class="fx-mob-ctx-root" href="${fxH(fxHubHref(key))}">${fxH(t(def.title))}</a>`
      : `<span class="fx-mob-ctx-root">${fxH(t(def.title))}</span>`;
    return `<nav class="fx-mob-context" aria-label="${fxH(t('{title}二级导航',{title:t(def.title)}))}">${root}<span class="fx-mob-ctx-rule" aria-hidden="true"></span><div class="fx-mob-ctx-tabs">${def.items.map(item => `<a class="fx-mob-ctx-tab${view === item ? ' is-current' : ''}" href="${fxH(fxHrefFor(item))}"${view === item ? ' aria-current="page"' : ''}>${fxH(fxNavLabel(item))}</a>`).join('')}</div></nav>`;
  }
  function fxFooter(page, courseId) {
    const hrefAtlas = '#atlas' + (courseId ? '/' + courseId : '');
    return `<footer class="fx-foot">
      <span>© ${new Date().getFullYear()} ${fxH(t('知屿行舟 · 把今天，想明白一点。'))}</span>
      <nav aria-label="${fxH(t('页脚导航'))}"><a href="#home">${fxNavLabel('home')}</a><a href="#methods">${fxNavLabel('methods')}</a><a href="${fxH(hrefAtlas)}">${fxNavLabel('course')}</a><a href="#weekly">${fxNavLabel('weekly')}</a></nav>
    </footer>`;
  }

  /* ---------- 侧栏与顶栏 ---------- */
  function fxRailGroup(label, title, items) {
    if (!items.length) return '';
    const hub = fxHubHref(label === '知新' ? 'learn' : label === '温故' ? 'review' : '');
    const headText = label ? t(label) : '';
    const head = label ? (hub ? `<a class="fx-rail-title" href="${fxH(hub)}">${fxH(headText)}</a>` : `<span class="fx-rail-title">${fxH(headText)}</span>`) : '';
    return `<div class="fx-rail-group">${head}<nav aria-label="${fxH(t(title))}">${items.join('')}</nav></div>`;
  }
  function fxRailItem(href, label, icon, active, badge = 0) {
    return `<a class="fx-rail-link${active ? ' is-current' : ''}" href="${fxH(href)}"${active ? ' aria-current="page"' : ''}>${fxIco(icon, 18)}<span>${fxH(label)}</span>${badge > 0 ? `<em class="fx-rail-badge">${badge}</em>` : ''}</a>`;
  }
  function fxRailItemFor(key, view) {
    const icon = (typeof navIcons === 'object' && navIcons[key]) || 'file';
    return fxRailItem(fxHrefFor(key), fxNavLabel(key), icon, view === key, fxNavBadge(key));
  }
  function fxRailHtml(page) {
    const cur = fxCurrentCourse();
    const cid = cur ? cur.id : '';
    const week = fxWeekly();
    const active = fxActiveDays(week);
    const view = fxNavView(page);
    return `<div class="fx-rail" id="fx-rail">
      <button type="button" class="fx-rail-close" data-fx-drawer-close aria-label="${fxH(t('收起导航'))}" title="${fxH(t('收起导航'))}">${fxIco('close', 16)}</button>
      ${fxBrand()}
      <div class="fx-rail-tools">
        <button type="button" class="fx-rail-tool is-primary" data-do="import">${fxIco('upload', 16)}<span>${fxH(t('上传资料'))}</span></button>
        <button type="button" class="fx-rail-tool" data-do="ai"${cid ? ` data-c="${fxH(cid)}"` : ''}>${fxIco('ai', 16)}<span>${fxH(t('学习助手'))}</span></button>
      </div>
      <p class="fx-rail-intro"><b>${fxH(t('把今天，想明白一点。'))}</b><span>${fxH(t('资料、错题、记忆和节奏，放回同一片海域。'))}</span></p>
      ${fxRailGroup('', '常用入口', ['home', 'methods'].map(k => fxRailItemFor(k, view)))}
      ${fxRailGroup('知新', '知新', ['course', 'sea', 'threads', 'shelf'].map(k => fxRailItemFor(k, view)))}
      ${fxRailGroup('温故', '温故', ['plan', 'wrong', 'tide'].map(k => fxRailItemFor(k, view)))}
      ${fxRailGroup('游戏', '游戏', ['game'].map(k => fxRailItemFor(k, view)))}
      <div class="fx-rail-end">
        <div class="fx-rail-status">${fxCompassMark()}<span>${fxH(t('本周留下'))} <b>${active}</b> ${fxH(t('天航迹'))}<br><small>${fxH(t(active ? '按真实作答记录统计 · 示例课不计' : '从今天开始，留下第一条航迹'))}</small></span></div>
        <a class="fx-rail-quote" href="#methods"><b>${fxH(t('“先想起，再看书。”'))}</b><span>${fxNavLabel('methods')} · ${fxH(t('{n} 条 · 从可靠的那条开始',{n:FX_METHODS.length}))}</span><em>${fxH(t('打开方法手册 →'))}</em></a>
      </div>
    </div>`;
  }
  function fxCrumbHtml(page, collapsed) {
    if (!collapsed) {
      return `<div class="fx-crumb"><b>${fxH(fxPageLabel(page))}</b></div>`;
    }
    const view = fxNavView(page);
    const def = fxGroupDef(fxGroupFor(page));
    if (def) {
      const links = def.items.map(key => `<a class="fx-sec-link${view === key ? ' is-current' : ''}" href="${fxH(fxHrefFor(key))}"${view === key ? ' aria-current="page"' : ''}>${fxH(fxNavLabel(key))}</a>`).join('');
      const groupHub = fxHubHref(def.key);
      return `<div class="fx-crumb fx-crumb-sec">
        ${def.label ? (groupHub ? `<a class="fx-sec-group" href="${fxH(groupHub)}">${fxH(t(def.label))}</a>` : `<span class="fx-sec-group">${fxH(t(def.label))}</span>`) : ''}
        <nav class="fx-sec-nav" aria-label="${fxH(t(def.title))}">${links}</nav>
      </div>`;
    }
    return `<div class="fx-crumb fx-crumb-sec">
      <a class="fx-crumb-link" href="#home">${fxH(fxNavLabel('home'))}</a><i aria-hidden="true"></i><b>${fxH(fxPageLabel(page))}</b>
    </div>`;
  }
  function fxTopbarHtml(page, collapsed = false) {
    const subpage = page !== 'home';
    return `<div class="fx-topbar${subpage ? ' is-subpage' : ''}">
      ${subpage ? `<a class="fx-top-back" href="${fxH(fxBackHref(page))}" aria-label="${fxH(t('返回上一级'))}">${fxIco('left', 18)}</a>` : ''}
      <a class="fx-topbar-brand" href="#home" aria-label="${fxH(t('知屿行舟 · 我的资料'))}">${fxLogoMini()}<strong>${fxH(t('知屿行舟'))}</strong>${subpage ? `<span class="fx-top-page">${fxH(fxPageLabel(page))}</span>` : ''}</a>
      ${fxCrumbHtml(page, collapsed)}
      <span class="fx-date">${fxH(fxTodayLabel())}</span>
      ${fxModeButton()}
      <button type="button" class="fx-search" data-do="search-all" aria-label="${fxH(t('搜索课程、资料、碎片或线索'))}" title="${fxH(t('搜索课程、资料、碎片或线索'))}"><span class="fx-ico" aria-hidden="true">${ico('search', 17)}</span><span class="fx-search-text">${fxH(t('搜索课程、资料、碎片或线索'))}</span><kbd>${fxH(FX_SHORTCUT)}</kbd></button>
      <button type="button" class="fx-top-upload" data-do="import" aria-label="${fxH(t('上传资料'))}" title="${fxH(t('上传资料'))}">${ico('upload', 17)}</button>
      <button type="button" class="fx-avatar" data-do="settings" aria-label="${fxH(t('设置与备份'))}" title="${fxH(t('设置与备份'))}"><span aria-hidden="true">${fxH(t('舟'))}</span></button>
    </div>`;
  }
  function fxDrawerHtml() {
    return `<div class="fx-scrim" data-fx-drawer-close aria-hidden="true"></div>
      <button type="button" class="fx-edge" data-fx-drawer-open aria-label="${fxH(t('打开导航'))}" title="${fxH(t('打开导航'))}" aria-controls="fx-rail" aria-expanded="false">${fxIco('menu', 17)}<span aria-hidden="true">${fxH(t('导航'))}</span></button>`;
  }
  function fxHeaderHtml(page, collapsed = false) {
    return fxRailHtml(page) + fxTopbarHtml(page, collapsed) + fxMobileContextHtml(page) + (collapsed ? fxDrawerHtml() : '');
  }

  /* ---------- 我的资料 ---------- */
  function fxHomeHtml() {
    const cur = fxCurrentCourse();
    const week = fxWeekly();
    const active = fxActiveDays(week);
    if (!cur) {
      const empty = `<div class="fx-empty fx-empty-home">${fxIco('book', 34)}<h1>${fxH(t('还没有课程'))}</h1><p>${fxH(t('从一份资料开始：上传课件或粘贴笔记，系统会自动建课，并把今天该做的事情排进航程。'))}</p><div class="fx-empty-actions">${fxBtn(fxH(t('上传资料开始')), 'data-do="import"', 'fx-btn-primary')}${fxBtn(fxH(t('新建课程')), 'data-do="new"')}</div></div>`;
      return `<div class="fx-page fx-home"><div class="fx-page-inner">${empty}</div>${fxFooter('home', '')}</div>`;
    }
    const plan = todayPlan(cur);
    const st = stats(cur);
    const wrongPts = cur.points.filter(missed);
    const allWrong = fxWrongCount();
    const remaining = plan.points.length;
    const planned = plan.n;
    const done = plan.done;
    const complete = planned > 0 && remaining === 0;
    const progress = planned > 0 ? Math.min(100, Math.round(100 * done / planned)) : 0;
    let desc;
    if (!cur.points.length) desc = t('这门课还没有资料。先添加一份资料，今天的路就会显现。');
    else if (complete) desc = t('今天排定的任务已经完成。可以去错题本看一眼，或让记忆潮汐再回来一次。');
    else if (planned > 0) desc = t('把今天的 {n} 件事放在眼前。点开，就只做眼前这一件。',{n:planned});
    else desc = t('今天没有排定任务，给自己留一点空白，也很好。');

    let primary;
    if (!cur.points.length) primary = fxBtn(`${fxH(t('添加资料'))} ${fxIco('upload', 16)}`, 'data-do="import"', 'fx-btn-primary');
    else if (complete) primary = fxBtn(`${fxH(t('今天的任务已完成'))} ${fxIco('check', 16)}`, 'disabled', 'fx-btn-primary');
    else if (planned > 0) primary = fxBtn(`${fxH(t('继续今天的航程'))} ${fxIco('arrow', 16)}`, `data-do="study" data-c="${fxH(cur.id)}" data-mode="today"`, 'fx-btn-primary');
    else primary = fxBtn(fxH(t('今天没有排定任务')), 'disabled', 'fx-btn-primary');

    const tasks = plan.points.slice(0, 6).map((p, i) => `
      <li class="fx-task">
        <button type="button" class="fx-task-main" data-do="study" data-c="${fxH(cur.id)}" data-mode="single" data-p="${fxH(p.id)}" aria-label="${fxH(t('开始考点：{title}',{title:p.title || p.blank || t('未命名考点')}))}">
          <span class="fx-task-no">${String(i + 1).padStart(2, '0')}</span>
          <span class="fx-task-copy"><b>${fxH(p.title || p.blank || t('未命名考点'))}</b><small>${fxH(p.section || t('未分章节'))}</small></span>
          <span class="fx-task-go">${fxH(t('开始 →'))}</span>
        </button>
      </li>`).join('');
    const moreTasks = plan.points.length > 6 ? `<li class="fx-task-more"><a href="#plan">${fxH(t('还有 {n} 个考点，查看完整计划 →',{n:plan.points.length - 6}))}</a></li>` : '';

    const courses = orderedCourses();
    const courseRows = courses.map(c => {
      const tk = stats(c);
      const tp = todayPlan(c);
      const sample = c.sample != null;
      const isCur = c.id === cur.id;
      return `<article class="fx-course${isCur ? ' is-current' : ''}${sample ? ' is-sample' : ''}">
        <button type="button" class="fx-course-select" data-do="select-book" data-c="${fxH(c.id)}" aria-pressed="${isCur}" title="${fxH(c.name)}">
          <span class="fx-course-cover">${bookArt(c)}</span>
          <span class="fx-course-info">
            <span class="fx-course-name">${fxH(c.name)}${sample ? `<span class="fx-course-tag">${fxH(t('示例'))}</span>` : ''}</span>
            <span class="fx-course-meta">${sample ? fxH(t('示例课程 · 可自测，不计入你的战绩')) : `${fxH(t('{n} 份资料',{n:c.sources.length}))} · ${tp.points.length ? fxH(t('{n} 个待复习',{n:tp.points.length})) : fxH(t('今日已完成'))}`}</span>
          </span>
        </button>
        ${sample
          ? `<span class="fx-course-tail"><span class="fx-course-chip">${fxH(t('示例'))}</span><a class="fx-course-arrow" href="#atlas/${fxH(c.id)}" aria-label="${fxH(t('进入 {name}',{name:c.name}))}">${fxIco('arrow', 16)}</a></span>`
          : `<span class="fx-course-progress"><span class="fx-course-pct"><b>${tk.known}/${tk.n}</b><small>${fxH(t('已练对'))}</small></span>${fxTrack(tk.percent, true)}</span><a class="fx-course-arrow" href="#atlas/${fxH(c.id)}" aria-label="${fxH(t('进入 {name}',{name:c.name}))}">${fxIco('arrow', 16)}</a>`}
      </article>`;
    }).join('');

    const weekCard = week ? `<section class="fx-side-card fx-week-card">
      <div class="fx-side-head"><h3>${fxH(t('本周航迹'))}</h3><a href="#weekly">${fxH(t('完整航迹 →'))}</a></div>
      <div class="fx-week-days">${week.days.map(d => `<span class="fx-week-day${d.hasActivity ? ' is-on' : ''}" title="${fxH(d.label)}${fxH(t(d.hasActivity ? ' · 有学习记录' : ' · 还没有记录'))}"><i></i><small>${fxH(d.label)}</small></span>`).join('')}</div>
      <p class="fx-week-copy">${fxH(t('本周留下'))} <b>${active}</b> ${fxH(t('天航迹，记下 {fragments} 条碎片与 {threads} 条线索。',{fragments:week.fragments.count,threads:week.threads.count}))}</p>
      <div class="fx-week-foot"><span>${week.cases.total ? fxH(t('过堂 {n} 次',{n:week.cases.total})) : fxH(t('本周还没有过堂'))}</span><span>${week.stable && week.stable.count ? fxH(t('稳住 {n} 个考点',{n:week.stable.count})) : fxH(t('稳住的考点会留在这里'))}</span></div>
    </section>` : '';

    const wrongCard = `<section class="fx-side-card fx-wrong-card">
      <div class="fx-side-head"><h3>${fxH(t('错题回顾'))}</h3><a href="#wrong">${fxH(t('全部 {n} 道 →',{n:allWrong}))}</a></div>
      ${wrongPts.length ? wrongPts.slice(0, 3).map(p => `<button type="button" class="fx-wrong-item" data-do="study" data-c="${fxH(cur.id)}" data-mode="single" data-p="${fxH(p.id)}" aria-label="${fxH(t('重练错题：{title}',{title:p.title || p.blank || t('未命名考点')}))}"><span><b>${fxH(p.title || p.blank || t('未命名考点'))}</b><small>${fxH(p.section || t('未分章节'))}</small></span><span>${fxH(t('重练 →'))}</span></button>`).join('') : `<p class="fx-side-empty">${fxH(t(allWrong ? '这门课没有错题。其它课程的错题，还在错题本里等你。' : '暂时没有待重练的错题，继续保持。'))}</p>`}
      ${wrongPts.length > 3 ? `<p class="fx-side-more">${fxH(t('还有 {n} 道，去错题本里慢慢看。',{n:wrongPts.length - 3}))}</p>` : ''}
    </section>`;

    const methodStrip = `<section class="fx-method-strip" aria-label="${fxH(t('科学方法'))}">
      <div class="fx-method-strip-head"><span class="fx-eyebrow">${fxH(t('方法手册 · 先想起，再看书'))}</span><h2>${fxH(t('把方法，放在书页之间。'))}</h2></div>
      <div class="fx-method-chips">${FX_METHODS.slice(0, 3).map(m => `<span class="fx-method-chip"><i>${m.no}</i>${fxH(t(m.title))}</span>`).join('')}<a href="#methods" class="fx-link">${fxH(t('六条方法'))} ${fxIco('right', 14)}</a></div>
    </section>`;

    return `<div class="fx-page fx-home">
      <div class="fx-page-inner">
        <section class="fx-hero" aria-labelledby="fx-home-title">
          <div class="fx-hero-copy">
            <p class="fx-eyebrow">${fxH(t('我的资料'))} · ${fxH(fxTodayLabel())}</p>
            <h1 id="fx-home-title">${fxH(t('先想起，'))}<br>${fxH(t('再看书'))}<span class="fx-dot">${fxH(t('。'))}</span></h1>
            <p class="fx-hero-lede">${fxH(desc)}</p>
            <div class="fx-hero-actions">${primary}<a class="fx-hero-plan" href="#plan">${fxH(t('查看完整计划'))} ${fxIco('arrow', 15)}</a></div>
            <div class="fx-hero-meta"><span>${fxH(cur.name)}</span><i></i><span>${fxH(t('已练对 {known} / {n} 个考点',{known:st.known,n:st.n}))}</span></div>
          </div>
          <span class="fx-hero-seal" aria-hidden="true">${fxH(t('行'))}<br>${fxH(t('舟'))}</span>
          <div class="fx-hero-art" aria-hidden="true">${fxCompassSvg()}</div>
          <aside class="fx-today-panel" aria-labelledby="fx-today-title">
            <div class="fx-today-head">
              <h2 id="fx-today-title">${planned > 0 ? fxH(t('今天的 {n} 件事',{n:planned})) : fxH(t('今天的事'))}</h2>
              <span class="fx-today-kind">${planned > 0 ? fxH(t('已完成 {done} / {planned}',{done,planned})) : fxH(t('暂无任务'))}<br>${fxH(fxTodayLabel().split(' · ')[1] || '')}</span>
            </div>
            <div class="fx-today-progress">${fxTrack(progress)}</div><!-- D2: the done/planned count above already states the fact; this mini bar is visual only -->
            ${tasks ? `<ol class="fx-today-list">${tasks}${moreTasks}</ol>` : `<div class="fx-today-empty">
              <p>${fxH(t(complete ? '今天的任务都已靠岸。剩下的时间，留给回忆和休息。' : !cur.points.length ? '这门课还没有可复习的考点。先上传一份资料。' : '今天没有排定任务。'))}</p>
              <div class="fx-today-empty-actions">
                ${wrongPts.length && complete ? fxBtn(`${fxH(t('重做昨天的错题'))} ${fxIco('flip', 15)}`, `data-do="study" data-c="${fxH(cur.id)}" data-mode="wrong"`, 'fx-btn-coral') : ''}
                <a class="fx-today-link" href="#plan">${fxH(t('查看完整计划'))}</a>
              </div>
            </div>`}
            <div class="fx-today-foot"><span>${fxH(t('按回忆结果排，不按页数。'))}</span><a href="#plan">${fxH(t('完整计划'))} ${fxIco('arrow', 14)}</a></div>
          </aside>
        </section>

        <section class="fx-voyage" aria-label="${fxH(t('今日一航'))}">
          <div>
            <p class="fx-eyebrow">${fxH(t('今日一航 · 帆船与灯塔'))}</p>
            <h2>${fxH(t('把今天不会的，'))}<br>${fxH(t('留给明天再想起。'))}</h2>
            <a class="fx-voyage-link" href="#plan">${fxH(t('查看今天的完整计划'))} ${fxIco('arrow', 15)}</a>
          </div>
        </section>

        <div class="fx-columns">
          <section class="fx-courses" aria-labelledby="fx-courses-title">
            <div class="fx-section-head">
              <div><h2 id="fx-courses-title">${fxH(t('我的资料'))}</h2><p>${fxH(t('{materials} 份资料 · {courses} 门课程 · 三种读法',{materials:courses.length,courses:courses.length}))}</p></div>
              <a class="fx-link" href="#atlas/${fxH(cur.id)}">${fxH(t('去图志里看章'))} ${fxIco('arrow', 14)}</a>
            </div>
            <div class="fx-course-list">${courseRows || `<p class="fx-side-empty">${fxH(t('还没有课程。从观澜添加示例课，或上传一份自己的资料。'))}</p>`}</div>
            ${methodStrip}
          </section>
          <aside class="fx-col-side" aria-label="${fxH(t('本周与错题'))}">${weekCard}${wrongCard}</aside>
        </div>
      </div>
      ${fxFooter('home', cur.id)}
      ${fxMobileNav('home', cur.id)}
    </div>`;
  }

  /* ---------- 科学方法 ---------- */
  function fxMethodsHtml() {
    const filter = fxUi.methodFilter;
    const methods = FX_METHODS.filter(m => filter === 'all' || m.strength === filter);
    const items = methods.map((m, i) => `<details class="fx-method" data-strength="${m.strength}"${i === 0 ? ' open' : ''}>
      <summary>
        <span class="fx-method-no">${m.no}</span>
        <span class="fx-method-main">
          <span class="fx-method-line"><h3>${fxH(t(m.title))}</h3><span class="fx-strength fx-strength-${m.strength}">${fxH(t(m.strengthLabel))}</span></span>
          <span class="fx-method-summary">${fxH(t(m.summary))}</span>
        </span>
        <span class="fx-method-chev" aria-hidden="true">${fxIco('down', 18)}</span>
      </summary>
      <div class="fx-method-body">
        <div class="fx-method-grid">
          <div><h4>${fxH(t('怎么做'))}</h4><ol>${m.steps.map(s => `<li>${fxH(t(s))}</li>`).join('')}</ol></div>
          <div>
            <h4>${fxH(t('为什么有效'))}</h4><p>${fxH(t(m.why))}</p>
            <h4>${fxH(t('需要注意'))}</h4><p class="fx-method-caution">${fxH(t(m.caution))}</p>
          </div>
        </div>
        <p class="fx-method-source">${fxH(t('依据'))} · ${fxH(t(m.source))}</p>
      </div>
    </details>`).join('');
    const cur = fxCurrentCourse();
    return `<div class="fx-page fx-methods">
      <div class="fx-page-inner">
        <header class="fx-page-head">
          <a class="fx-back" href="#home">← ${fxH(t('我的资料'))}</a>
          <p class="fx-eyebrow">${fxH(t('科学方法 · LEARNING SCIENCE'))}</p>
          <h1>${fxH(t('把方法，'))}<br>${fxH(t('放在书页之间。'))}</h1>
          <p class="fx-lede">${fxH(t('六条有证据的学习方法，按“强、中、弱”排开。弱证据不等于没用，只是别让它独自承担记忆。点开一条，看它具体怎么做。'))}</p>
        </header>
        <div class="fx-method-filters" role="group" aria-label="${fxH(t('按证据强度筛选方法'))}">
          ${FX_METHOD_FILTERS.map(f => `<button type="button" class="fx-filter-btn${f.id === filter ? ' is-on' : ''}" data-fx-method-filter="${f.id}" aria-pressed="${f.id === filter}">${fxH(t(f.label))}<span>${f.id === 'all' ? FX_METHODS.length : FX_METHODS.filter(m => m.strength === f.id).length}</span></button>`).join('')}
        </div>
        <div class="fx-methods-list" aria-live="polite">${items || `<p class="fx-empty-line">${fxH(t('这一组暂时没有方法。'))}</p>`}</div>
        <section class="fx-judgments" aria-labelledby="fx-judgments-title">
          <div><p class="fx-eyebrow">${fxH(t('使用之前'))}</p><h2 id="fx-judgments-title">${fxH(t('方法不是护身符。'))}</h2></div>
          <ul>${FX_JUDGMENTS.map(j => `<li>${fxH(t(j))}</li>`).join('')}</ul>
        </section>
      </div>
      ${fxFooter('methods', cur ? cur.id : '')}
      ${fxMobileNav('methods', cur ? cur.id : '')}
    </div>`;
  }

  /* ---------- 群屿图志 ---------- */
  function fxAtlasContext() {
    const course = fxCurrentCourse();
    if (!course) return { course: null, chapters: [], index: 0 };
    const chapters = fxChapters(course);
    if (fxUi.atlasCourseId !== course.id) { fxUi.atlasCourseId = course.id; fxUi.atlasIndex = 0; }
    let index = Number(fxUi.atlasIndex) || 0;
    if (index < 0 || index >= chapters.length) index = 0;
    fxUi.atlasIndex = index;
    return { course, chapters, index };
  }
  function fxAtlasDetailHtml(ctx) {
    const { course, chapters, index } = ctx;
    if (!chapters.length) return `<aside class="fx-atlas-detail"><p class="fx-empty-line">${fxH(t('这门课还没有可以分章的考点。先去上传一份资料，或从观澜添加示例课。'))}</p></aside>`;
    const chapter = chapters[index];
    const st = fxStats(chapter);
    const sample = course.sample != null;
    return `<aside class="fx-atlas-detail" aria-labelledby="fx-chapter-title">
      <p class="fx-detail-kicker">${fxH(course.name)} · ${sample ? fxH(t('示例课程')) : fxH(t('第 {n} 章',{n:index + 1}))}</p>
      <h2 id="fx-chapter-title" class="fx-detail-title">${fxH(chapter.title)}</h2>
      <p class="fx-detail-desc">${chapter.points.length ? fxH(t('这一章有 {total} 个考点。已经能回忆起来 {known} 个，剩下的 {left} 个还在岸边。',{total:chapter.points.length,known:st.known,left:st.n - st.known})) : fxH(t('这一章还没有可复习的考点。'))}</p>
      <div class="fx-detail-meta"><span>${fxH(t('已练对'))} <b>${st.known}</b> / ${st.n} ${fxH(t('个考点'))}</span></div>
      ${fxTrack(st.percent, true)}
      <ul class="fx-point-list">${chapter.points.slice(0, 5).map(p => `<li>${fxH(p.title || p.blank || t('未命名考点'))}</li>`).join('')}${chapter.points.length > 5 ? `<li>${fxH(t('还有 {n} 个考点，进入学习后可见',{n:chapter.points.length - 5}))}</li>` : ''}</ul>
      <div class="fx-detail-actions">
        ${fxBtn(`${fxH(t('开始这章的自测'))} ${fxIco('arrow', 15)}`, `data-fx-chapter-test="${index}"`, 'fx-btn-primary')}
        <a class="fx-btn fx-btn-soft" href="#sea/${fxH(course.id)}">${fxH(t('看概念星图'))}</a>
      </div>
      <p class="fx-detail-note">${fxH(t('进度只是按最近作答的估算，不是分数。'))}<br>${sample ? fxH(t('示例课程不计入你的战绩。')) : fxH(t('错题会回到错题本，明天再见。'))}</p>
    </aside>`;
  }
  function fxAtlasMapHtml(ctx) {
    const { course, chapters, index } = ctx;
    const positions = chapters.map((_, i) => FX_ISLAND_POSITIONS[i % FX_ISLAND_POSITIONS.length]);
    const buttons = chapters.map((chapter, i) => {
      const st = fxStats(chapter);
      const active = i === index;
      return `<button type="button" class="fx-island${active ? ' is-current' : ''}" style="--x:${positions[i].x}%;--y:${positions[i].y}%" data-fx-island="${i}" aria-pressed="${active}" aria-label="${fxH(t('{title}，已练对 {known} / {n} 个考点',{title:chapter.title,known:st.known,n:st.n}))}">
        <span class="fx-island-art">${fxIslandArt(i)}</span>
        <span class="fx-island-label"><b>${fxH(chapter.title)}</b><span>${st.known}/${st.n}</span></span>
      </button>`;
    }).join('');
    return `<div class="fx-atlas-main">
      <div class="fx-sea-map" role="group" aria-label="${fxH(t('{course} 群屿海图',{course:course.name}))}">
        ${fxMapArt(chapters)}
        <div class="fx-sea-head">
          <div><p class="fx-eyebrow">GROUP ISLANDS · ${fxH(t('群屿海图'))}</p><h2>${fxH(course.name)}</h2></div>
          <span class="fx-sea-meta">${fxH(t('{n} 座岛',{n:chapters.length}))}<br>${fxH(t('{n} 个考点',{n:course.points.length}))}</span>
        </div>
        ${buttons}
        <div class="fx-sea-foot"><span><i class="fx-legend-dot"></i>${fxH(t('已经靠岸'))}</span><span><i class="fx-legend-dot is-empty"></i>${fxH(t('尚未开始'))}</span></div>
        <span class="fx-map-compass" aria-hidden="true">${ico('compass', 24)}</span>
      </div>
      <p class="fx-map-caption">${fxH(t('点选岛屿，右侧展开本章。未选中的岛，不是空白，是还没靠岸。'))}</p>
    </div>`;
  }
  function fxAtlasListHtml(ctx) {
    const { chapters, index } = ctx;
    return `<div class="fx-atlas-main">
      <div class="fx-atlas-list" role="group" aria-label="${fxH(t('章节列表'))}">
        ${chapters.map((chapter, i) => {
          const st = fxStats(chapter);
          const active = i === index;
          return `<button type="button" class="fx-chapter-row${active ? ' is-current' : ''}" data-fx-island="${i}" aria-pressed="${active}">
            <span class="fx-chapter-no">${String(i + 1).padStart(2, '0')}</span>
            <span class="fx-chapter-copy"><b>${fxH(chapter.title)}</b><small>${fxH(t('{known} / {n} 个考点已练对',{known:st.known,n:st.n}))}</small></span>
          </button>`;
        }).join('') || `<p class="fx-empty-line">${fxH(t('这门课还没有可复习的章节。'))}</p>`}
      </div>
      <p class="fx-map-caption">${fxH(t('点选一行，右侧展开本章。进度只是按最近作答的估算，不是分数。'))}</p>
    </div>`;
  }
  function fxAtlasHtml() {
    const ctx = fxAtlasContext();
    const { course, chapters, index } = ctx;
    const cur = fxCurrentCourse();
    const courses = orderedCourses();
    if (!course) {
      return `<div class="fx-page fx-atlas"><div class="fx-page-inner">
        <header class="fx-page-head"><a class="fx-back" href="#home">← ${fxH(t('我的资料'))}</a><p class="fx-eyebrow">${fxH(t('知识图谱 · ZHĪ YǓ TÚ ZHÌ'))}</p><h1>${fxH(t('把一章，'))}<br>${fxH(t('连成一座屿。'))}</h1><p class="fx-lede">${fxH(t('每座岛是一章，岛上的数字是你已经能回忆起来的部分。先去添加一份资料，或者从观澜带回一门示例课。'))}</p></header>
        <div class="fx-empty">${fxIco('island', 34)}<h2>${fxH(t('海图还是空的'))}</h2><p>${fxH(t('上传一份资料，就会自动分章；也可以先从观澜添加示例课，看看一座岛怎么长出来。'))}</p>${fxBtn(fxH(t('去观澜看看')), 'data-do="shelf"', 'fx-btn-primary')}<a class="fx-btn" href="#home">${fxH(t('回到我的资料'))}</a></div>
      </div>${fxFooter('atlas', '')}${fxMobileNav('atlas', '')}</div>`;
    }
    const st = stats(course);
    const sample = course.sample != null;
    const map = fxUi.atlasView === 'list' ? fxAtlasListHtml(ctx) : fxAtlasMapHtml(ctx);
    const detail = fxAtlasDetailHtml(ctx);
    return `<div class="fx-page fx-atlas">
      <div class="fx-page-inner">
        <header class="fx-page-head">
          <a class="fx-back" href="#home">← ${fxH(t('我的资料'))}</a>
          <p class="fx-eyebrow">${fxH(t('知识图谱 · ZHĪ YǓ TÚ ZHÌ'))}</p>
          <h1>${fxH(t('把一章，'))}<br>${fxH(t('连成一座屿。'))}</h1>
          <p class="fx-lede">${fxH(t('每座岛是一章，岛上的数字是你已经能回忆起来的部分。点选一个，看看它离岸边还有多远。'))}</p>
        </header>
        <div class="fx-atlas-toolbar">
          <div class="fx-course-tabs" role="group" aria-label="${fxH(t('选择课程'))}">
            ${courses.map(c => `<button type="button" class="${c.id === course.id ? 'is-on' : ''}" data-fx-atlas-course="${fxH(c.id)}" aria-pressed="${c.id === course.id}">${fxH(c.name)}</button>`).join('')}
          </div>
          <div class="fx-view-switch" role="group" aria-label="${fxH(t('切换图志视图'))}">
            <button type="button" data-fx-atlas-view="map" aria-pressed="${fxUi.atlasView !== 'list'}">${fxIco('grid', 15)}${fxH(t('海图'))}</button>
            <button type="button" data-fx-atlas-view="list" aria-pressed="${fxUi.atlasView === 'list'}">${fxIco('list', 15)}${fxH(t('列表'))}</button>
          </div>
        </div>
        <div class="fx-atlas-summary"><span>${fxH(course.name)}</span><i></i><span>${fxH(t('{islands} 座岛 · 已练对 {known} / {n} 个考点',{islands:chapters.length,known:st.known,n:st.n}))}${sample ? fxH(t(' · 示例课程')) : ''}</span></div>
        <div class="fx-atlas-layout">
          ${map}
          ${detail}
        </div>
      </div>
      ${fxFooter('atlas', course.id)}
      ${fxMobileNav('atlas', course.id)}
    </div>`;
  }

  /* ---------- 专注模式简化页：知新 / 温故 / 线索 / 观澜等 ---------- */
  function fxSimpleBack(page) {
    const group = fxGroupFor(page);
    const def = fxGroupDef(group);
    if ((group === 'learn' || group === 'review') && page !== group) return { href: '#' + group, label: def.title };
    return { href: '#home', label: '我的资料' };
  }
  function fxSimpleHead(page, kicker, title, lead) {
    const back = fxSimpleBack(page);
    return `<header class="fx-page-head">
      <a class="fx-back" href="${fxH(back.href)}">← ${fxH(t(back.label))}</a>
      <p class="fx-eyebrow">${fxH(kicker)}</p>
      <h1>${title}</h1>
      <p class="fx-lede">${fxH(lead)}</p>
    </header>`;
  }
  function fxSimplePage(page, inner) {
    const cur = fxCurrentCourse();
    const cid = cur ? cur.id : '';
    return `<div class="fx-page fx-simple fx-simple-${page}">
      <div class="fx-page-inner">${inner}</div>
      ${fxFooter(page, cid)}
      ${fxMobileNav(page, cid)}
    </div>`;
  }
  function fxHubHtml(key) {
    const def = fxGroupDef(key);
    const hub = FX_HUBS[key];
    if (!def || !hub) return '';
    const cards = def.items.map(item => `<a class="fx-hub-card" href="${fxH(fxHrefFor(item))}">
      <span class="fx-hub-icon">${fxIco((typeof navIcons === 'object' && navIcons[item]) || 'file', 23)}</span>
      <span class="fx-hub-copy">
        <strong>${fxH(fxNavLabel(item))}</strong>
        <p>${fxH(t(hub.items[item] || ''))}</p>
        <small>${fxH(t(FX_ITEM_NOTES[item] || ''))}</small>
      </span>
      <span class="fx-hub-arrow" aria-hidden="true">${fxIco('right', 18)}</span>
    </a>`).join('');
    return fxSimplePage(key, `${fxSimpleHead(key, t(hub.kicker), fxH(t(hub.title)), t(hub.lead))}<div class="fx-hub-grid">${cards}</div>`);
  }
  function fxSeaHtml() {
    const selected = FX_SEA_BY_ID[fxUi.seaId] || FX_SEA_CONCEPTS[0];
    fxUi.seaId = selected.id;
    const lines = FX_SEA_EDGES.map(({ a, b }) => {
      const from = FX_SEA_BY_ID[a];
      const to = FX_SEA_BY_ID[b];
      return `<line class="${selected.id === a || selected.id === b ? 'is-on' : ''}" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" />`;
    }).join('');
    const nodes = FX_SEA_CONCEPTS.map(concept => `<button type="button" class="fx-star-node${concept.id === selected.id ? ' is-current' : ''}" data-fx-sea="${fxH(concept.id)}" aria-pressed="${concept.id === selected.id}" style="--x:${concept.x}%;--y:${concept.y}%">
      <span class="fx-star-dot" aria-hidden="true"></span><span class="fx-star-label">${fxH(t(concept.label))}</span>
    </button>`).join('');
    const chips = selected.links.map(id => FX_SEA_BY_ID[id]).filter(Boolean).map(other => `<button type="button" class="fx-sea-chip" data-fx-sea="${fxH(other.id)}">${fxH(t(other.label))} ${fxIco('right', 13)}</button>`).join('');
    const body = `${fxSimpleHead('sea', t('知新 · 知识串联'), `${fxH(t('概念不是孤岛，'))}<br>${fxH(t('它们彼此牵航。'))}`, t('点一个概念，看看它和哪些考点牵着线。真正要记的，不是七颗孤立的星，而是它们之间的路。'))}
      <div class="fx-star-layout">
        <section class="fx-simple-card fx-star-panel" aria-label="${fxH(t('行海星图：七个会计概念及它们之间的联系'))}">
          <div class="fx-star-field" aria-hidden="true"></div>
          <svg class="fx-star-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
          ${nodes}
          <span class="fx-star-caption">${fxH(t('点选一颗星，查看它和其它考点的关系。'))}</span>
        </section>
        <section class="fx-simple-card fx-star-detail" aria-live="polite">
          <p class="fx-detail-kicker">${fxH(t('行海 · 知识串联'))}</p>
          <h2>${fxH(t(selected.label))}</h2>
          <p>${fxH(t(selected.desc))}</p>
          ${chips ? `<div class="fx-sea-chips">${chips}</div>` : ''}
        </section>
      </div>`;
    return fxSimplePage('sea', body);
  }
  function fxThreadsHtml(page) {
    const cards = FX_THREADS.map((thread, i) => `<article class="fx-simple-card fx-thread-card">
      <p class="fx-detail-kicker">${fxH(t('第 {n} 对 · {course}',{n:i + 1,course:t(thread.course)}))}</p>
      <h2>${fxH(t(thread.title))}</h2>
      <div class="fx-thread-pair">
        <blockquote><span>${fxH(t('甲'))}</span>${fxH(t(thread.left))}</blockquote>
        <span class="fx-thread-link" aria-hidden="true">${fxIco('link', 15)}</span>
        <blockquote><span>${fxH(t('乙'))}</span>${fxH(t(thread.right))}</blockquote>
      </div>
      <p class="fx-thread-note">${fxH(t(thread.note))}</p>
    </article>`).join('');
    const body = `${fxSimpleHead(page, t('知新 · 跨资料串联'), `${fxH(t('两段话，'))}<br>${fxH(t('到底差在哪？'))}`, t('把两段长得像的话放在一起，只追问那一处错位。你学的不只是答案，是下一次能想起的线索。'))}
      <div class="fx-thread-grid">${cards}</div>`;
    return fxSimplePage(page, body);
  }
  function fxShelfHtml(page) {
    const cards = FX_PACKS.map((pack, i) => `<button type="button" class="fx-simple-card fx-pack-card" data-do="sample" data-i="${i}" aria-label="${fxH(t('把《{title}》收进我的资料',{title:t(pack.title)}))}">
      <span class="fx-pack-cover"><img src="${fxH(pack.cover)}" alt="" width="64" height="80"></span>
      <span class="fx-pack-copy">
        <strong>${fxH(t(pack.title))}</strong>
        <small>${fxH(t(pack.meta))}</small>
        <em>${fxH(t(pack.tag))}</em>
      </span>
      <span class="fx-pack-arrow" aria-hidden="true">${fxIco('right', 18)}</span>
    </button>`).join('');
    const body = `${fxSimpleHead(page, t('知新 · 资料共享'), `${fxH(t('把别人递来的信，'))}<br>${fxH(t('收进自己的海图。'))}`, t('这里是「观澜」：先看别人整理好的资料包，再决定要不要收进自己的复习。'))}
      <div class="fx-shelf-grid">${cards}</div>
      <p class="fx-simple-note">${fxH(t('点开一份资料包，会把它作为示例课程收进「我的资料」，不会上传或公开你的内容。'))}</p>`;
    return fxSimplePage(page, body);
  }
  function fxPlanHtml() {
    const done = FX_TODAY_TASKS.filter(task => fxUi.planDone[task.id]).length;
    const total = FX_TODAY_TASKS.length;
    const percent = total ? Math.round(done / total * 100) : 0;
    const rows = FX_TODAY_TASKS.map(task => {
      const isDone = !!fxUi.planDone[task.id];
      return `<button type="button" class="fx-plan-row${isDone ? ' is-done' : ''}" data-fx-task="${fxH(task.id)}" aria-pressed="${isDone}">
        <span class="fx-plan-check" aria-hidden="true">${isDone ? fxIco('check', 13) : ''}</span>
        <span class="fx-plan-copy"><strong>${fxH(t(task.title))}</strong><small>${fxH(t(task.meta))}</small></span>
      </button>`;
    }).join('');
    const body = `${fxSimpleHead('plan', t('温故 · 复习计划'), fxH(t('今天，只做三件事。')), t('别把整本书都摊开。把今天该想起来的三件事做完，剩下的交给间隔。'))}
      <section class="fx-simple-card fx-plan-board">
        <div class="fx-plan-summary">
          <div class="fx-plan-ring" style="--p:${percent}" role="img" aria-label="${fxH(t('今日完成 {pct}%',{pct:percent}))}"><span><strong>${percent}%</strong><small>${fxH(t('今日完成'))}</small></span></div>
          <div><h2>${fxH(t('今天的三件事'))}</h2><p>${fxH(t('{done} / {total} 件已完成。做完一件，海面就亮一格。',{done,total}))}</p></div>
        </div>
        <div class="fx-plan-list">${rows}</div>
      </section>`;
    return fxSimplePage('plan', body);
  }
  function fxWrongHtml() {
    const cards = FX_WRONGS.map((wrong, i) => `<details class="fx-simple-card fx-wrong-sheet">
      <summary>
        <span class="fx-wrong-no">${i + 1}</span>
        <span class="fx-wrong-q"><strong>${fxH(t(wrong.question))}</strong><small>${fxH(t(wrong.course))} · ${fxH(t(wrong.tag))}</small></span>
        <span class="fx-wrong-chevron" aria-hidden="true">${fxIco('right', 17)}</span>
      </summary>
      <div class="fx-wrong-answer"><strong>${fxH(t('要点'))}</strong><p>${fxH(t(wrong.answer))}</p></div>
    </details>`).join('');
    const body = `${fxSimpleHead('wrong', t('温故 · 错题本'), `${fxH(t('错题不是废纸，'))}<br>${fxH(t('是下一次想起的线索。'))}`, t('这里只留下最容易混的几对。先分清它们差在哪里，再回去做题。'))}
      <div class="fx-wrong-list">${cards}</div>`;
    return fxSimplePage('wrong', body);
  }
  function fxTideHtml() {
    const rows = FX_TIDES.map(tide => `<article class="fx-tide-row">
      <div class="fx-tide-copy"><strong>${fxH(t(tide.name))}</strong><small>${fxH(t(tide.meta))}</small></div>
      <div class="fx-tide-bar" role="img" aria-label="${fxH(t('记忆强度 {pct}%',{pct:tide.retention}))}"><i style="width:${tide.retention}%"></i></div>
      <div class="fx-tide-state"><strong>${tide.retention}%</strong><small>${fxH(t('{when}浮上来',{when:t(tide.when)}))}</small></div>
    </article>`).join('');
    const body = `${fxSimpleHead('tide', t('温故 · 记忆潮汐'), `${fxH(t('有些记忆，'))}<br>${fxH(t('会自己浮上来。'))}`, t('每一次想起，都会把那条记忆曲线往上抬一点。这里是「记忆潮汐」：按快忘的程度排一排。'))}
      <div class="fx-tide-list">${rows}</div>`;
    return fxSimplePage('tide', body);
  }
  function fxGameHtml(page) {
    const body = `${fxSimpleHead(page, t('游戏 · 海难法庭'), `${fxH(t('沉船之上，'))}<br>${fxH(t('只剩你的嘴替你辩护。'))}`, t('把最像的两个选项带上法庭，说清楚它们到底差在哪。这里是海难法庭的简化入口，完整庭审仍在原版里。'))}
      <section class="fx-court">
        <div class="fx-court-copy">
          <p class="fx-eyebrow">${fxH(t('海难法庭 · 第 07 案'))}</p>
          <h2>${fxH(t('不是背错，'))}<br>${fxH(t('是还没想清楚。'))}</h2>
          <p>${fxH(t('被告：会计基本假设。控方说，它只是四个背下来的词；辩方说，没有它，账根本无法开始记。'))}</p>
          <a class="fx-btn fx-btn-primary" href="#lobby/full">${fxH(t('进入完整海难法庭'))} ${fxIco('arrow', 15)}</a>
          <div class="fx-court-meta"><span>${fxH(t('3 个待审案件'))}</span><span>${fxH(t('证据来自你的错题'))}</span></div>
        </div>
        <div class="fx-court-art" aria-hidden="true"></div>
      </section>`;
    return fxSimplePage(page, body);
  }

  /* ---------- 页面分发与焦点刷新 ---------- */
  function fxPageHtml(page) {
    if (page === 'home') return fxHomeHtml();
    if (page === 'methods') return fxMethodsHtml();
    if (page === 'atlas') return fxAtlasHtml();
    if (page === 'learn' || page === 'review') return fxHubHtml(page);
    if (page === 'sea') return fxSeaHtml();
    if (page === 'threads' || page === 'darkroom') return fxThreadsHtml(page);
    if (page === 'shelf' || page === 'pack') return fxShelfHtml(page);
    if (page === 'plan') return fxPlanHtml();
    if (page === 'wrong') return fxWrongHtml();
    if (page === 'tide') return fxTideHtml();
    if (page === 'game' || page === 'lobby') return fxGameHtml(page);
    return '';
  }
  function fxRefreshFocus(focusSelector) {
    const page = fxPage();
    const app = document.getElementById('app');
    if (!app || !fxOn() || !fxIsCustomPage(page)) return;
    app.innerHTML = fxPageHtml(page);
    if (typeof applyOfflineGate === 'function') applyOfflineGate();
    if (focusSelector) {
      const target = app.querySelector(focusSelector);
      if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
    }
  }
  function fxApplyTheme() {
    const custom = fxOn() && fxIsCustomPage(fxPage());
    const want = custom ? 'light' : (pref('theme') === 'dark' ? 'dark' : 'light');
    if (document.documentElement.dataset.theme !== want) {
      document.documentElement.dataset.theme = want;
      if (typeof syncThemeColor === 'function') syncThemeColor();
    }
  }
  function fxSyncBody(immersive = false) {
    const page = fxPage();
    const on = fxOn();
    const custom = on && fxIsCustomPage(page);
    const collapsed = on && !immersive && page !== 'home';
    fxCloseDrawer(false);
    document.body.classList.toggle('fx-mode', on);
    document.body.classList.toggle('fx-shell', on && !immersive);
    document.body.classList.toggle('fx-fallback', on && !custom && !immersive);
    document.body.classList.toggle('fx-focus-collapsed', collapsed);
    if (!collapsed) {
      document.body.classList.remove('fx-drawer-open', 'fx-rail-dragging');
      document.body.style.removeProperty('--fx-drag-x');
    }
  }
  function fxDrawerAvailable() {
    try { return window.matchMedia('(min-width: 861px)').matches; } catch { return false; }
  }
  function fxDrawerCollapsed() {
    return document.body.classList.contains('fx-focus-collapsed');
  }
  function fxSetDrawerAria(open = false) {
    const edge = document.querySelector('.fx-edge');
    if (edge) edge.setAttribute('aria-expanded', open ? 'true' : 'false');
    const rail = document.getElementById('fx-rail');
    if (!rail) return;
    if (open) {
      rail.setAttribute('role', 'dialog');
      rail.setAttribute('aria-modal', 'true');
      rail.setAttribute('aria-label', t('主导航'));
    } else {
      rail.removeAttribute('role');
      rail.removeAttribute('aria-modal');
      rail.removeAttribute('aria-label');
    }
    if (fxDrawerCollapsed() && !open) rail.setAttribute('aria-hidden', 'true');
    else rail.removeAttribute('aria-hidden');
  }
  function fxOpenDrawer() {
    if (!fxDrawerCollapsed() || !fxDrawerAvailable() || document.body.classList.contains('fx-drawer-open')) return;
    fxDrag = null;
    document.body.classList.remove('fx-rail-dragging');
    document.body.style.removeProperty('--fx-drag-x');
    document.body.classList.add('fx-drawer-open');
    fxSetDrawerAria(true);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!document.body.classList.contains('fx-drawer-open')) return;
      const close = document.querySelector('.fx-rail-close');
      if (close && typeof close.focus === 'function') close.focus({ preventScroll: true });
    }));
  }
  function fxCloseDrawer(restoreFocus = true) {
    const had = document.body.classList.contains('fx-drawer-open') || document.body.classList.contains('fx-rail-dragging');
    document.body.classList.remove('fx-drawer-open', 'fx-rail-dragging');
    document.body.style.removeProperty('--fx-drag-x');
    fxDrag = null;
    fxSetDrawerAria(false);
    if (restoreFocus && had) {
      const focusEdge = () => {
        if (document.body.classList.contains('fx-drawer-open')) return;
        const edge = document.querySelector('.fx-edge');
        if (edge && typeof edge.focus === 'function') edge.focus({ preventScroll: true });
      };
      window.setTimeout(focusEdge, 60);
    }
  }
  function fxDrawerPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    const target = event.target instanceof Element ? event.target.closest('[data-fx-drawer-open]') : null;
    if (!target || !fxDrawerAvailable() || !fxDrawerCollapsed() || document.body.classList.contains('fx-drawer-open')) return;
    const rail = document.getElementById('fx-rail');
    const width = rail ? rail.getBoundingClientRect().width : 258;
    fxDrag = { handle: target, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, dx: 0, width, moved: false, cleanup: null };
    try { target.setPointerCapture(event.pointerId); } catch {}
    const move = ev => {
      if (!fxDrag || ev.pointerId !== fxDrag.pointerId) return;
      const dx = Math.max(0, Math.min(fxDrag.width, ev.clientX - fxDrag.startX));
      const dy = Math.abs(ev.clientY - fxDrag.startY);
      if (!fxDrag.moved && dx > 6 && dx > dy) {
        fxDrag.moved = true;
        document.body.classList.add('fx-rail-dragging');
        fxSetDrawerAria(true);
      }
      if (fxDrag.moved) {
        fxDrag.dx = dx;
        document.body.style.setProperty('--fx-drag-x', dx + 'px');
        ev.preventDefault();
      }
    };
    const end = ev => {
      if (!fxDrag || ev.pointerId !== fxDrag.pointerId) return;
      const state = fxDrag;
      const moved = state.moved;
      const dx = state.dx;
      state.handle.removeEventListener('pointermove', move);
      state.handle.removeEventListener('pointerup', end);
      state.handle.removeEventListener('pointercancel', end);
      try { if (state.handle.hasPointerCapture(state.pointerId)) state.handle.releasePointerCapture(state.pointerId); } catch {}
      fxDrag = null;
      if (!moved) return;
      fxSuppressDrawerClick = true;
      setTimeout(() => { fxSuppressDrawerClick = false; }, 120);
      if (ev.type === 'pointerup' && dx >= Math.min(110, state.width * 0.34)) fxOpenDrawer();
      else fxCloseDrawer(false);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
    fxDrag.cleanup = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
    };
  }
  function fxApplyAtlasDeepLink() {
    if (!fxOn() || fxPage() !== 'atlas' || !route[2]) return;
    const course = fxCurrentCourse();
    if (!course) return;
    const chapters = fxChapters(course);
    const index = chapters.findIndex(ch => ch.points.some(p => p.id === route[2]));
    if (index < 0) return;
    fxUi.atlasCourseId = course.id;
    fxUi.atlasIndex = index;
    const clean = 'atlas/' + course.id;
    history.replaceState(null, '', '#' + clean);
    route = clean.split('/');
  }
  function fxInjectEntry() {
    if (fxOn()) return;
    const header = document.getElementById('header');
    if (!header || header.querySelector('.fx-topbar')) return;
    const hiddenHeader = getComputedStyle(header).display === 'none';
    if (hiddenHeader) {
      if (!document.querySelector('.fx-entry-fixed')) document.body.insertAdjacentHTML('beforeend', fxEntryFixedButton());
      return;
    }
    const fixed = document.querySelector('.fx-entry-fixed');
    if (fixed) fixed.remove();
    const rail = header.querySelector('.rail');
    if (rail) {
      const pair = rail.querySelector('.upload-pair');
      const existing = rail.querySelector('.fx-entry');
      if (existing) existing.remove();
      if (pair) pair.insertAdjacentHTML('afterend', fxEntryButton(false));
      else {
        const base = rail.querySelector('.rail-base');
        if (base) base.insertAdjacentHTML('beforeend', fxEntryButton(false));
      }
    }
    const mobile = header.querySelector('.mobile-top');
    if (mobile && !mobile.querySelector('.fx-entry')) {
      const firstBtn = mobile.querySelector('button');
      if (firstBtn) firstBtn.insertAdjacentHTML('beforebegin', fxEntryButton(true));
      else mobile.insertAdjacentHTML('beforeend', fxEntryButton(true));
    }
  }
  function fxAfterRender() {
    const page = fxPage();
    const on = fxOn();
    const custom = on && fxIsCustomPage(page);
    fxApplyAtlasDeepLink();
    fxApplyTheme();
    if (!on) {
      fxSyncBody(false);
      fxInjectEntry();
      return;
    }
    const header = document.getElementById('header');
    const app = document.getElementById('app');
    if (!header || !app) return;
    document.querySelectorAll('.fx-entry-fixed').forEach(node => node.remove());
    // 有些原版页面（星图、潮汐、海难法庭、暗房、观澜等）自带全屏页头并故意隐藏全局 header。
    // 专注模式尊重这些完整作品：原样保留它们的页头与布局，不叠加专注侧栏/顶栏。
    const immersive = !custom && getComputedStyle(header).display === 'none';
    fxSyncBody(immersive);
    if (immersive) {
      app.classList.remove('fx-app', 'fx-fallback');
      return;
    }
    header.innerHTML = fxHeaderHtml(page, page !== 'home');
    fxSetDrawerAria(false);
    if (custom) {
      app.className = 'fx-app';
      app.innerHTML = fxPageHtml(page);
      document.title = t(FX_TITLES[page]) + ' · ' + t('知屿行舟');
    } else {
      app.classList.add('fx-app', 'fx-fallback');
      if (!app.querySelector('.fx-mobile-nav')) {
        const cur = fxCurrentCourse();
        app.insertAdjacentHTML('beforeend', fxMobileNav(page, cur ? cur.id : ''));
      }
    }
    if (typeof applyOfflineGate === 'function') applyOfflineGate();
    // 首屏第四轮：weekly.js 改为按需加载；专注侧栏若已渲染但周数据脚本尚未到位，补载后由 applyWeeklyLazy 刷新。
    if (typeof scheduleWeeklyLazy === 'function') scheduleWeeklyLazy();
  }
  function fxToggleMode() {
    const next = !fxOn();
    pref(FX_PREF, next ? '1' : '0');
    if (typeof closeModal === 'function') closeModal();
    fxApplyTheme();
    if (typeof render === 'function') render(false);
    else window.location.reload();
  }
  function fxChooseAtlasCourse(id) {
    const course = getCourse(id);
    if (!course) return;
    fxUi.atlasCourseId = course.id;
    fxUi.atlasIndex = 0;
    const same = fxCurrentCourse() && fxCurrentCourse().id === course.id;
    if (!same) {
      rememberCourse(course);
      const target = 'atlas/' + course.id;
      if (location.hash.slice(1) !== target) { location.hash = target; return; }
    }
    fxRefreshFocus(`[data-fx-atlas-course="${CSS.escape(course.id)}"]`);
  }
  function fxClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (fxSuppressDrawerClick && target.closest('[data-fx-drawer-open]')) {
      fxSuppressDrawerClick = false;
      event.preventDefault();
      return;
    }
    const closeDrawerBtn = target.closest('[data-fx-drawer-close]');
    if (closeDrawerBtn) {
      event.preventDefault();
      fxCloseDrawer();
      return;
    }
    const openDrawerBtn = target.closest('[data-fx-drawer-open]');
    if (openDrawerBtn) {
      event.preventDefault();
      fxOpenDrawer();
      return;
    }
    if (document.body.classList.contains('fx-drawer-open') && target.closest('.fx-rail a, .fx-rail button')) {
      fxCloseDrawer(false);
    }
    const toggle = target.closest('[data-fx-toggle]');
    if (toggle) { event.preventDefault(); fxToggleMode(); return; }
    const seaBtn = target.closest('[data-fx-sea]');
    if (seaBtn) {
      event.preventDefault();
      const id = seaBtn.dataset.fxSea || 'asset';
      fxUi.seaId = FX_SEA_BY_ID[id] ? id : 'asset';
      fxRefreshFocus(`[data-fx-sea="${CSS.escape(fxUi.seaId)}"]`);
      return;
    }
    const taskBtn = target.closest('[data-fx-task]');
    if (taskBtn) {
      event.preventDefault();
      const id = taskBtn.dataset.fxTask || '';
      if (id) {
        fxUi.planDone[id] = !fxUi.planDone[id];
        fxRefreshFocus(`[data-fx-task="${CSS.escape(id)}"]`);
      }
      return;
    }
    const viewBtn = target.closest('[data-fx-atlas-view]');
    if (viewBtn) {
      event.preventDefault();
      fxUi.atlasView = viewBtn.dataset.fxAtlasView === 'list' ? 'list' : 'map';
      fxRefreshFocus(`[data-fx-atlas-view="${fxUi.atlasView}"]`);
      return;
    }
    const islandBtn = target.closest('[data-fx-island]');
    if (islandBtn) {
      event.preventDefault();
      const next = Number(islandBtn.dataset.fxIsland) || 0;
      fxUi.atlasIndex = next;
      fxRefreshFocus(`[data-fx-island="${next}"]`);
      return;
    }
    const courseBtn = target.closest('[data-fx-atlas-course]');
    if (courseBtn) {
      event.preventDefault();
      fxChooseAtlasCourse(courseBtn.dataset.fxAtlasCourse);
      return;
    }
    const filterBtn = target.closest('[data-fx-method-filter]');
    if (filterBtn) {
      event.preventDefault();
      fxUi.methodFilter = filterBtn.dataset.fxMethodFilter || 'all';
      fxRefreshFocus(`[data-fx-method-filter="${fxUi.methodFilter}"]`);
      return;
    }
    const testBtn = target.closest('[data-fx-chapter-test]');
    if (testBtn) {
      event.preventDefault();
      const course = fxCurrentCourse();
      const chapters = fxChapters(course);
      const chapter = chapters[Number(testBtn.dataset.fxChapterTest)] || chapters[fxUi.atlasIndex];
      if (!course || !chapter || !chapter.points.length) return;
      if (typeof withQuizLoad === 'function') {
        withQuizLoad(testBtn, () => launchStudy(course, 'single', null, chapter.points));
      } else if (typeof withStudyLoad === 'function') {
        withStudyLoad(testBtn, () => launchStudy(course, 'single', null, chapter.points));
      } else {
        launchStudy(course, 'single', null, chapter.points);
      }
    }
  }

  if (typeof origRender === 'function') {
    window.render = function (scroll = true) {
      inOriginalRender = true;
      let result;
      try { result = origRender.call(this, scroll); }
      finally { inOriginalRender = false; }
      fxAfterRender();
      return result;
    };
  }
  if (typeof origHeader === 'function') {
    window.header = function () {
      if (!inOriginalRender && fxOn()) {
        const header = document.getElementById('header');
        if (header) {
          const custom = fxIsCustomPage(fxPage());
          const hidden = !custom && getComputedStyle(header).display === 'none';
          if (!hidden) {
            fxApplyTheme();
            fxCloseDrawer(false);
            header.innerHTML = fxHeaderHtml(fxPage(), fxPage() !== 'home');
            fxSetDrawerAria(false);
            if (typeof applyOfflineGate === 'function') applyOfflineGate();
            return;
          }
        }
      }
      const result = origHeader.apply(this, arguments);
      if (!fxOn()) fxInjectEntry();
      return result;
    };
  }
  document.addEventListener('click', fxClick);
  document.addEventListener('pointerdown', fxDrawerPointerDown);
  document.addEventListener('keydown', event => {
    if (!document.body.classList.contains('fx-drawer-open')) return;
    if (event.key === 'Tab') {
      const rail = document.getElementById('fx-rail');
      if (rail && typeof trapFocusIn === 'function') trapFocusIn(rail, event);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      fxCloseDrawer();
    }
  });
  window.addEventListener('resize', () => {
    if (!fxDrawerAvailable() && document.body.classList.contains('fx-drawer-open')) fxCloseDrawer(false);
  });
  // 自定义页以浅色呈现，避免深色主题把纸面配色打乱；其它页保留用户自己的主题。
  if (fxOn() && fxIsCustomPage(fxPage())) {
    document.documentElement.dataset.theme = 'light';
    if (typeof syncThemeColor === 'function') syncThemeColor();
  }
})();
