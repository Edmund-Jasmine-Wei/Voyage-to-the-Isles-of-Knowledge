'use strict';
/* 知屿行舟 · 英文叠加词表（methods 组）—— 循证 #methods 页（methods.js）：
   科学方法页头 / 图例 / 三条原则 / 方法库卡片（METHODS 六条方法）/ 研究链接条 / 空态与计数。
   顶层数据常量 METHODS / METHOD_CATEGORIES 保持中文原文（裸 vm 测试要读数据结构），渲染时逐字段 t()。
   与 en.core.js 重合的键（科学方法、常见误区、练习、错题本、记忆潮汐、复习计划、综合练习、线索）
   直接复用，不在此重复登记。
   纪律：值纯文本（无中文、无 HTML）；占位符 {x} 与 key 对称；未收录回落中文。 */
registerLang('en',{
  /* —— 类别筛选项（METHOD_CATEGORIES 第二列）与卡片类别徽标（m.category） —— */
  '全部':'All',
  '记忆巩固':'Memory consolidation',
  '复习安排':'Review scheduling',
  '练习方式':'Practice formats',
  '理解加工':'Comprehension processing',
  '记忆':'Memory',
  '安排':'Scheduling',
  '理解':'Comprehension',
  '提醒':'Caution',

  /* —— 证据等级（卡片徽标 + 页头图例） —— */
  '强证据':'Strong evidence',
  '中等证据':'Moderate evidence',
  '证据较弱':'Weaker evidence',

  /* —— 方法 1：提取练习 —— */
  '提取练习':'Retrieval practice',
  '合上资料，先试着把答案从记忆里取出来，再打开核对。':'Close your materials and try to pull the answer from memory first, then open them to check.', // [ glossary 资料 ]
  '学完一小节，合上书，用一张白纸写下能想起的要点或做几道自测题。':'After studying a short section, close the book and write down on a blank sheet the points you can recall, or do a few self-test questions.',
  '再打开资料核对，把答错、漏掉或说不清的地方标出来。':'Open your materials to check, and mark what you got wrong, missed or could not explain clearly.', // [ glossary 资料 ]
  '隔一段时间重新自测一次，而不是只重读标出来的内容。':'Self-test again after a while instead of only rereading the parts you marked.',
  '反复重读会让内容看起来“眼熟”，但考试和实际应用要求在没有提示时把知识调出来。先回忆再核对，练的正是这一步。':'Repeated rereading makes content look familiar, but exams and real-world use require pulling knowledge out without a cue. Recalling first and then checking is exactly the skill this practices.',
  '多项实验显示，测试带来的长期保持常优于等时长的重读；对事实性知识和概念理解都有效。':'Many experiments show that testing often produces better long-term retention than rereading for the same amount of time; it works for both factual knowledge and conceptual understanding.',
  '闪卡自测':'Flashcard self-test',           // [ glossary 闪卡 ]
  '练一组':'Practice a round',

  /* —— 方法 2：间隔复习 —— */
  '间隔复习':'Spaced review',
  '把复习摊到多天，而不是一次把同一份材料重复很多遍。':'Spread review across several days instead of repeating the same material many times in one sitting.',
  '先确定一个短间隔（比如当天或第二天）做一次回忆。':'First pick a short interval (such as later today or tomorrow) and do one recall.',
  '随着记得越来越稳，逐步拉长到几天、一周，再回看。':'As your recall becomes steadier, stretch the interval to several days, then a week, before looking again.',
  '如果某次想不起来，就把间隔缩短，并把这一点放进错题或闪卡。':'If you cannot recall something, shorten the interval and add that point to your wrong answers or flashcards.', // [ glossary 错题+闪卡 ]
  '记忆在开始遗忘后又成功取回，会变得更稳定。把同样的复习次数分散到不同时间，通常比集中突击保持得更久。':'A memory becomes more stable when it is successfully retrieved after it begins to fade. Spreading the same number of reviews across different times usually retains longer than cramming.',
  '元分析发现，间隔安排的效果取决于材料难度与保持时间；短间隔适合新学内容，长间隔适合已经初步掌握的内容。':'Meta-analyses find that the effect of spacing depends on material difficulty and the retention interval; short gaps suit newly learned content, and long gaps suit content you have begun to master.',

  /* —— 方法 3：交错练习 —— */
  '交错练习':'Interleaved practice',
  '把不同题型或不同小节混在一起练，逼自己先判断“这题该用哪一招”。':'Mix different question types or sections in the same practice session, forcing yourself to judge first which approach this question calls for.',
  '学完两三个相关小节后，不要只做同一类题。':'After studying two or three related sections, do not practice only one kind of question.',
  '把不同题型、章节或解法混着练，并在每道题前先说出它属于哪一类。':'Mix different question types, chapters or methods, and say which category each question belongs to before solving it.',
  '每次练完，专门记录“我错在选方法，还是错在计算或细节”。':'After each session, note specifically whether the mistake was in choosing the method or in calculation or detail.',
  '同一类题连着做时，你会顺着上一题的思路往下套；交错后必须每次重新辨别条件、选择方法，这种辨别能力在考试混合出题时更常用。':'When questions of one type come back to back, you carry the previous approach forward; with interleaving you must re-identify the conditions and choose a method each time, and that discrimination is what mixed exams demand most.',
  '在数学等需要选择解法的材料中效果较明显；学习全新的概念时，先做少量同类型练习打底，再交错，通常更顺。':'The effect is most visible in material such as mathematics where you must choose a method; when learning a brand-new concept, a small amount of same-type practice first and interleaving after usually goes more smoothly.',
  '行海串联':'Connect in Sail',               // [ glossary 行海 ]
  '去知屿':'Go to ZhiYu Isle',                // [ glossary 知屿 ]

  /* —— 方法 4：自我解释 —— */
  '自我解释':'Self-explanation',
  '每读完一个关键段落，合上原文，用自己的话解释它为什么成立。':'After each key passage, close the source and explain in your own words why it holds.',
  '读完一段或一道例题后，停一下，先不看原文。':'After reading a paragraph or a worked example, pause and look away from the source first.',
  '用自己的话说明：这一步在做什么？为什么要这样做？和前一步什么关系？':'Explain in your own words: what is this step doing? Why do it this way? How does it relate to the previous step?',
  '卡住的地方回到原文，只补那一处，而不是从头再读一遍。':'When you get stuck, go back to the source just for that spot instead of rereading from the start.',
  '能背出结论，不代表知道结论怎么来的。尝试补上中间的因果和步骤，会把“看起来懂了”推进到“能讲清楚”。':'Being able to recite a conclusion does not mean you know how it was reached. Trying to fill in the causal steps in between moves you from looking like you understand to being able to explain it clearly.',
  '研究通常在例题或说明性文本上观察到理解提升，效果依赖训练和反馈；它不能替代必要的练习。':'Studies usually observe comprehension gains with worked examples or explanatory texts, and the effect depends on training and feedback; it does not replace necessary practice.',
  '浏览原文':'Browse source',
  '用题目检验':'Check with questions',

  /* —— 方法 5：精细提问 —— */
  '精细提问':'Elaborative questioning',
  '对知识追问“为什么是这样”“它和我知道的哪件事有关”。':'Keep asking of what you learn: "Why is it this way?" and "What do I already know that relates to it?"',
  '看到一条结论，先问一句：为什么会这样？它和已有知识有什么关系？':'When you see a conclusion, first ask: why is it so? How does it connect to what I already know?',
  '把能想到的联系写下来，哪怕只是举一个自己的例子。':'Write down the connections you can think of, even if it is only an example of your own.',
  '用一道自测或一段复述检查：这些联系是否真的能帮你推出答案。':'Check with a self-test question or a short retelling: do these connections really help you derive the answer?',
  '把新知识接进旧知识的网络里，回忆时能多出几条线索；但只做“联想”不做检验，容易把顺口的解释当成真正理解。':'Linking new knowledge into your existing web gives you more threads to pull on when recalling; but if you only make associations and never check, it is easy to mistake a smooth explanation for real understanding.', // [ glossary 线索 ]
  '在事实性材料上常与提问和自测结合使用；对复杂技能，仍需要练习和反馈。':'With factual material it is often combined with questioning and self-testing; complex skills still need practice and feedback.',

  /* —— 方法 6：重读与划线当主方法 —— */
  '重读与划线当主方法':'Rereading and highlighting as the main method',
  '划线和重读能帮助你熟悉材料，但通常不足以单独形成稳定记忆。':'Highlighting and rereading help you become familiar with the material, but they are usually not enough on their own to build lasting memory.',
  '把划线当作“稍后要处理”的标记，而不是复习本身。':'Treat highlighting as a "deal with this later" mark, not as reviewing in itself.',
  '划完一段后，改成合上资料做一次回忆或自测。':'After highlighting a passage, close your materials and do a recall or self-test instead.', // [ glossary 资料 ]
  '下次复习优先做自测；只在核对或卡住时回看原文。':'Next time you review, self-test first; look back at the source only to check or when you get stuck.',
  '重读带来的熟悉感很容易被误认为掌握；多项研究发现，在相同时间里，单纯重读或划线的长期收益通常低于测试与间隔安排。':'The familiarity that rereading brings is easily mistaken for mastery; several studies find that, for the same time spent, plain rereading or highlighting usually yields less long-term benefit than testing and spacing.',
  '这里不是说重读无用：初次理解、核对和查漏都需要回看；问题在于把它当作唯一的复习方式。':'This does not mean rereading is useless: first-time understanding, checking and finding gaps all need another look; the problem is treating it as the only way to review.',
  '改成自测':'Switch to self-test',

  /* —— 研究出处的期刊/年份行（sources[].where：全角标点与「等」转英文引用体例） —— */
  'Roediger & Karpicke（2006），Psychological Science，17(3)':'Roediger & Karpicke (2006), Psychological Science, 17(3)',
  'Karpicke & Roediger（2008），Science，319(5865)':'Karpicke & Roediger (2008), Science, 319(5865)',
  'Dunlosky 等（2013），Psychological Science in the Public Interest，14(1)':'Dunlosky et al. (2013), Psychological Science in the Public Interest, 14(1)',
  'Cepeda 等（2006），Psychological Bulletin，132(3)':'Cepeda et al. (2006), Psychological Bulletin, 132(3)',
  'Rohrer & Taylor（2007），Instructional Science，35(6)':'Rohrer & Taylor (2007), Instructional Science, 35(6)',
  'Rohrer, Dedrick & Stershic（2015），Journal of Educational Psychology，107(3)':'Rohrer, Dedrick & Stershic (2015), Journal of Educational Psychology, 107(3)',
  'Chi 等（1994），Cognitive Science，18(3)':'Chi et al. (1994), Cognitive Science, 18(3)',
  'Callender & McDaniel（2009），Contemporary Educational Psychology，34(1)':'Callender & McDaniel (2009), Contemporary Educational Psychology, 34(1)',

  /* —— 方法卡片壳（methodCardHtml / methodActionsHtml） —— */
  '先添加一门示例课':'Add a sample course first', // [ glossary 示例课 ]
  '怎么做':'How to do it',
  '依据与出处':'Evidence and sources',
  '{n} 条':'{n} items',

  /* —— 研究链接条（methodLinksHtml） —— */
  '{title}：{source}（外部研究来源）':'{title}: {source} (external research source)',
  '有研究支持的学习方法':'Learning methods backed by research',
  '点开方法名，直达研究出处':'Open a method name to go straight to the research source',

  /* —— 页头 / 图例 / 三条原则（methodsView） —— */
  '学习科学':'Learning science',
  '把“怎么学”也当成一门可以检验的知识：先看证据强度，再选适合当前材料的方法。':'Treat "how to learn" as testable knowledge too: look at the strength of the evidence first, then pick the method that suits your current material.',
  '证据等级说明':'Evidence level key',
  '证据强度描述总体研究结果，不是对下一次考试的保证。':'Evidence strength describes overall research results, not a guarantee for your next exam.',
  '先做三次判断':'Make three checks first',
  '同一套方法不必对所有人、所有材料都有效。下面的原则比“记住一个技巧”更重要。':'One set of methods need not work for everyone or every material. The principles below matter more than memorizing a single technique.',
  '合上资料，能想起来吗？':'Close your materials — can you recall it?', // [ glossary 资料 ]
  '先自测，再决定要不要重读。不要把“看懂了”当作“记住了”。':'Self-test first, then decide whether to reread. Do not take "I understood it" for "I remembered it".',
  '这次隔了多久？':'How long has it been since last time?',
  '把复习分散到多天，并根据每次回忆的结果缩短或拉长间隔。':'Spread review across several days, and shorten or lengthen the interval based on each recall result.',
  '题目混在一起，还认得出来吗？':'When questions are mixed together, can you still tell which is which?',
  '交错练习会暴露“知道方法但选不出来”的问题；这恰恰是它有用的时候。':'Interleaving exposes the "I know the methods but cannot pick one" problem — and that is exactly when it is useful.',

  /* —— 方法库工具条与页尾说明（methodsView / methodsMount） —— */
  '方法库':'Method library',
  '按证据强度列出；点开“依据与出处”可以看到具体研究和适用边界。':'Listed by evidence strength; open "Evidence and sources" to see the specific studies and where each method applies.',
  '搜方法，比如“间隔”“自测”“交错”':'Search methods, e.g. "spacing", "self-test", "interleaving"',
  '搜索学习方法':'Search learning methods',
  '按类别筛选':'Filter by category',
  '这些结论应该怎么读？':'How should you read these conclusions?',
  '这里优先列入有公开出处、在多项研究中被比较过的学习策略。研究通常报告的是群体平均效果，材料、基础、练习时长和测量方式都会改变结果。把它当作选择学习方式的证据，而不是保证；如果你试了两三周仍不合适，可以换一种，并记录自己是在什么材料、什么间隔下测的。':'This list prioritizes learning strategies with public sources that have been compared across multiple studies. Research usually reports average effects across a group; the material, your prior knowledge, practice time and how you measure results all change the outcome. Treat it as evidence for choosing how to study, not a guarantee; if a method still does not suit you after two or three weeks, switch to another one and note what material and what interval you tested it with.',
  '{n} / {total} 种':'{n} / {total} methods',
  '没有匹配的方法':'No matching methods',
  '换个关键词，或清除类别筛选。':'Try another keyword, or clear the category filter.',
});
