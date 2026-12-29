'use strict';
/* 知屿行舟 · 英文叠加词表（catalog 组）—— tidepost-pages.js 覆盖的两屏：
   潮信邮局 · 我的资料收信台（#inbox）与知屿 · 编目室（#catalog/<courseId>）。
   纪律：值纯文本（无中文、无 HTML）；占位符 {x} 与 key 对称；未收录回落中文。
   与 en.core.js 重合的键（导航、原文摘录、全部章节、{n} 个考点、示例等）直接复用，不在此重复登记。 */
registerLang('en',{
  /* —— 页头 / 页脚 / 页面标题 —— */
  '知屿行舟 · 潮信邮局':'ZhiYu Voyage · Tide Post',                          // [ glossary 知屿行舟 ]
  '潮信邮局 · 我的资料':'Tide Post · My materials',                          // [ glossary 资料 ]
  '潮信邮局 · 编目室':'Tide Post · Catalog room',
  '潮信邮局 · 日间海图 × 纸质邮局':'Tide Post · Daylight chart × Paper post',
  '日间海图 × 纸质邮局':'Daylight chart × Paper post',
  '页脚导航':'Footer navigation',
  '我的资料 · 知屿行舟':'My materials · ZhiYu Voyage',                       // [ glossary 资料+知屿行舟 ]
  '知屿 · 知屿行舟':'ZhiYu Isle · ZhiYu Voyage',                             // [ glossary 知屿+知屿行舟 ]
  '资料与考点来自{zone}；示例课程由知屿内置，导入与导出均为课程包文件。':'Materials and review points come from {zone}; sample courses are built into ZhiYu Isle, and imports and exports are course pack files.', // [ glossary 资料+考点+示例课程+知屿+课程 ]

  /* —— 通用短标签 / 空名回落 —— */
  '未命名课程':'Untitled course',                                            // [ glossary 课程 ]
  '未命名资料':'Untitled material',                                          // [ glossary 资料 ]
  '未分章节':'No chapter',
  '资料':'Material',                                                         // [ glossary 资料·恰为 key ]
  '考点':'Review point',                                                     // [ glossary 考点·恰为 key ]
  '考点要点':'Review point summary',                                         // [ glossary 考点 ]
  '未标原文出处':'Source not noted',

  /* —— 38 · 我的资料 · 收信台 —— */
  '我的资料 · 收信台':'My materials · Receiving desk',                       // [ glossary 资料 ]
  '先收信，':'Receive first,',
  '再':'then',
  '寄信':'send',
  '。':'.',
  '上传不是终点。每一份资料都会先在这里落位，再被拆成碎片、编成考点，最后才成为一封可以寄出的潮信。':'Uploading is not the finish line. Every material lands here first, then is broken into fragments and organized into review points, and only then becomes a tide letter you can send.', // [ glossary 资料+碎片+考点 ]
  '一只绿色的邮筒，里面露出一封潮信':'A green mailbox with a tide letter peeking out',
  '收 信 台':'MAIL DESK',
  '收信台概况':'Receiving desk overview',
  '收信台里的资料':'Materials in the receiving desk',                       // [ glossary 资料 ]
  '份':'items',
  '可以封成潮信':'Ready to seal into tide letters',
  '门':'courses',
  '可回到的原文处':'Source passages you can return to',
  '处':'passages',
  '{n} 处原文':'{n} source passages',
  '可寄出':'Ready to send',
  '封成潮信':'Seal into a tide letter',
  '封成潮信：分享「{name}」课程包':'Seal into a tide letter: share the "{name}" course pack', // [ glossary 课程 ]
  '待编目':'Awaiting cataloging',
  '去编目':'Go to catalog',
  '收信台里还没有资料。':'No materials in the receiving desk yet.',          // [ glossary 资料 ]
  '从「上传资料」开始，把第一份课件或笔记放进来。':'Start with "Upload material" and bring in your first slides or notes.', // [ glossary 资料 ]
  '收信台上传与资料清单':'Receiving desk upload and material list',         // [ glossary 资料 ]
  '投信 · 上传资料':'Post a letter · Upload material',                       // [ glossary 资料 ]
  '把资料投进来，':'Drop your materials in,',                                // [ glossary 资料 ]
  '让潮水替你翻到':'let the tide flip to',
  '那一处。':'that very passage.',
  '资料上岸后，会被拾成碎片、编进考点，再让观澜替你寄给下一位赶潮的人。':'Once a material lands ashore, it is picked up into fragments and organized into review points, then Shelf sends it on to the next tide chaser.', // [ glossary 资料+碎片+考点+观澜 ]
  '点一下，把资料投进来':'Click to drop your materials in',                 // [ glossary 资料 ]
  '可一次放多份':'Multiple files at once',
  '会打开现有的导入窗口；资料保存在{zone}。':'This opens the existing import dialog; materials are saved in {zone}.', // [ glossary 资料 ]
  '入站规则':'Intake rules',
  '资料上传后归属到所选课程；同一门课可以有多份资料。':'A material belongs to the selected course once uploaded; one course can hold multiple materials.', // [ glossary 资料+课程 ]
  '打开学习总览 →':'Open study overview →',
  '收信簿 · 已上岸':'Receiving log · Landed',
  '已经寄到岸边的资料':'Materials that have reached the shore',             // [ glossary 资料 ]
  '{n} 份':'{n} items',
  '「封成潮信」按整门课程打包，会带上本课程全部考点；分享前可逐条检查，原始文件名不会随课程包外传。':'"Seal into a tide letter" packs the whole course and includes all of its review points; you can check them one by one before sharing, and original file names are not exposed with the course pack.', // [ glossary 课程+考点 ]

  /* —— 39 · 知屿 · 编目室 —— */
  '知屿 · 编目室':'ZhiYu Isle · Catalog room',                               // [ glossary 知屿 ]
  '把散落的考点，':'Gather the scattered review points,',                   // [ glossary 考点 ]
  '编成一册。':'bind them into one volume.',
  '这里是资料上岸后的第一站：先按课程归位，再把原文里真正值得留下的句子，一条一条编成考点。':'This is the first stop after materials land: sort them by course first, then take the sentences in the source text that are truly worth keeping and organize them into review points, one by one.', // [ glossary 资料+课程+考点 ]
  '工作区里还没有课程。先去收信台导入资料，再回来编目。':'There are no courses in the workspace yet. Go to the receiving desk to import materials, then come back to catalog.', // [ glossary 课程+资料 ]
  '去收信台 →':'Go to the receiving desk →',
  '正在编目 · 选择课程':'Cataloging · Choose a course',                      // [ glossary 课程 ]
  '本课程有':'This course has',                                              // [ glossary 课程 ]
  '个考点、':'review points and',                                            // [ glossary 考点 ]
  '份原文资料。':'source materials. ',                                       // [ glossary 资料·尾空格为句间分隔，见 本课程有/数据来自当前工作区。 ]
  '这是知屿内置示例课程。':'This is a sample course built into ZhiYu Isle.', // [ glossary 知屿+示例课程+课程 ]
  '数据来自当前工作区。':'Data comes from the current workspace.',
  '打开完整知屿 →':'Open the full ZhiYu Isle →',                             // [ glossary 知屿 ]
  '这门课程还没有考点。先去完整知屿添加资料或生成考点。':'This course has no review points yet. Open the full ZhiYu Isle to add materials or generate review points.', // [ glossary 课程+考点+知屿+资料 ]
  '带着这封去观澜':'Take this letter to Shelf',                             // [ glossary 观澜 ]
  '同名课程以短编号区分；当前编号：{id}。':'Courses with the same name are told apart by a short ID; current ID: {id}.', // [ glossary 课程 ]
  '编目册 · 考点':'Catalog · Review points',                                 // [ glossary 考点 ]
  '编目册':'Catalog',
  '{n} 条':'{n} items',
  '搜考点、章节或原文…':'Search review points, chapters or source text…',   // [ glossary 考点 ]
  '课程考点':'Course review points',                                         // [ glossary 课程+考点 ]
  '选中的原文摘录':'Selected source excerpt',
  '这门课程还没有考点':'This course has no review points yet',              // [ glossary 课程+考点 ]
  '先去完整知屿添加资料或生成考点。':'Open the full ZhiYu Isle to add materials or generate review points.', // [ glossary 知屿+资料+考点 ]
  '知屿已阅':'ZhiYu Isle reviewed',                                          // [ glossary 知屿 ]
  '编目只负责把原文对齐；是否值得记住，仍由你决定。':'Cataloging only aligns the source text; whether it is worth remembering is still up to you.',
  '没有匹配的考点':'No matching review points',                              // [ glossary 考点 ]
  '换一个关键词或章节再试。':'Try another keyword or chapter.',
  '没有符合条件的考点。换个关键词或章节试试。':'No review points match. Try a different keyword or chapter.', // [ glossary 考点 ]
  '{n} / {m} 条':'{n} / {m} entries',
});
