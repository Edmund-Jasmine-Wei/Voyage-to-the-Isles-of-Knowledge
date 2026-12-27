'use strict';
/* 知屿行舟 · 英文叠加词表（core 组）—— i18n-foundation D1/D3/D4
   key = honest-polish 定稿后的中文原句（措辞=已练对/答题·答对口径，无裸%），value = 官方英译。
   术语唯一对译见 docs/i18n-glossary.md（标注 [ glossary ] 的条目受 tests/i18n.test.js 对照锁）。
   纪律：值必须是纯文本（渲染前还要过 h() 转义，勿放 HTML 标签）；占位符用 {n} 命名形式且与 key 一致；
   未收录的中文由 t() 原样回落——宁缺毋滥，绝不机翻。本文件仅 en 态由 route-assets.js 注入
   （zh 页面态零注入、零执行；sw.js PRECACHE 收录本文件是「断网切英」的既定代价——spec 钉死
   词表进离线预缓存，中文用户仅在装机时被后台预取这一份 ~15KB，页面从不执行它）。 */
registerLang('en',{
  /* —— 品牌与栏目导航（workspace.js sections/navNotes 已接线 t()（集成批）、页面标题 app.js:159） —— */
  '知屿行舟':'ZhiYu Voyage',                 // [ glossary ]
  '知屿':'ZhiYu Isle',                       // [ glossary ]
  '我的资料':'My materials',                 // [ glossary 资料 ]
  '知新':'Learn',                            // [ glossary ]
  '温故':'Review',                           // [ glossary ]
  '行海':'Sail',                             // [ glossary ]
  '线索':'Threads',                          // [ glossary thread·导航复数 ]
  '观澜':'Shelf',                            // [ glossary ]
  '拆信':'Unpack',
  '群屿图志':'Island atlas',                 // [ glossary ]
  '证据暗房':'Evidence darkroom',            // [ glossary ]
  '复习计划':'Study plan',                   // [ glossary ]
  '错题本':'Wrong-answer book',              // [ glossary 错题 ]
  '记忆潮汐':'Memory tide',                  // [ glossary 潮汐 ]
  '循证':'Evidence-based',
  '每周航迹':'Weekly voyage',
  '海难法庭':'Shipwreck court',              // [ glossary ]
  '练习':'Practice',

  /* —— 高频按钮（btn/iconBtn 出口已收口 t()，英文态即时生效） —— */
  '关闭':'Close',
  '取消':'Cancel',
  '确认':'Confirm',
  '完成':'Done',
  '登录 / 注册':'Sign in / Sign up',
  '登录或注册':'Sign in or register',
  '退出登录':'Sign out',
  '设置与备份':'Settings & backup',          // [ glossary 备份未锁形，仅栏目一致 ]
  '导出备份':'Export backup',
  '导入备份或课程包':'Import backup or course pack', // [ glossary 课程 ]
  '恢复个人备份':'Restore personal backup',
  '上传资料':'Upload material',              // [ glossary ]
  '添加资料':'Add material',                 // [ glossary ]
  '上传资料开始':'Upload material to start', // [ glossary ]
  '粘贴文本':'Paste text',
  '新建课程':'New course',                   // [ glossary 课程 ]
  '查看课程':'View course',                  // [ glossary 课程 ]
  '返回课程':'Back to course',               // [ glossary 课程 ]
  '返回行海':'Back to Sail',                 // [ glossary ]
  '课程选项':'Course options',               // [ glossary 课程 ]
  '切换课程':'Switch course',                // [ glossary 课程 ]
  '更多功能':'More',
  '更多练习':'More practice',                // [ glossary ]
  '搜索全部资料':'Search all materials',     // [ glossary 资料 ]
  '开始复习':'Start review',
  '再来一组':'Another round',
  '下一题':'Next question',
  '记住了':'Got it',
  '还需练习':'Still needs practice',
  '重练本课错题':'Redo this course\'s wrong answers',      // [ glossary 课程+错题 ]
  '重练本轮错题':'Redo this round\'s wrong answers',       // [ glossary 错题 ]
  '加入线索':'Add to thread',                // [ glossary 线索 ]
  '新建线索':'New thread',                   // [ glossary 线索 ]
  '编辑线索':'Edit thread',                  // [ glossary 线索 ]
  '删除线索':'Delete thread',                // [ glossary 线索 ]
  '删除课程':'Delete course',                // [ glossary 课程 ]
  '删除碎片':'Delete fragment',              // [ glossary 碎片 ]
  '编辑碎片':'Edit fragment',                // [ glossary 碎片 ]
  '碎片自测':'Fragment self-test',           // [ glossary 碎片 ]
  '复述本线':'Recite this thread',           // [ glossary 线索(线)语境见备注：此处短形 Recite 不违术语表 ]
  '核对考点':'Check review points',          // [ glossary 考点 ]
  '校对考点':'Proofread review points',      // [ glossary 考点 ]
  '导入航线':'Import route',                 // [ glossary 航线 ]
  '导入共享课程':'Import shared course',     // [ glossary 课程 ]
  '与另一条航线对比':'Compare with another route', // [ glossary 航线 ]
  '回到原文':'Back to source',
  '移除示例课':'Remove sample courses',      // [ glossary 示例课 ]
  '全组串讲':'Walk through the whole group',
  '退出限时测验':'Exit timed test',
  '回退 AI 内容':'Roll back AI content',
  '学习助手':'Study assistant',
  '正在装载资料…':'Loading materials…',      // [ glossary 资料 ]
  '正在处理资料，请稍候。':'Processing materials, please wait.', // [ glossary 资料 ]

  /* —— 标签 / aria（iconBtn 与 aria-label 串；渲染接线随批，先锁译名） —— */
  '主导航':'Main navigation',
  '常用入口':'Quick links',
  '打开设置与备份':'Open settings & backup',
  '备用码与口令找回':'Backup codes & password recovery',
  '搜索结果':'Search results',
  '课程排序':'Course sort order',            // [ glossary 课程 ]
  '统计周期':'Stats period',
  '筛选错题课程':'Filter wrong answers by course', // [ glossary 错题+课程 ]
  '搜索课程、资料、考点、碎片与线索':'Search courses, materials, review points, fragments & threads', // [ glossary ]
  '搜索课程、资料、原文、碎片或线索':'Search courses, materials, sources, fragments or threads', // [ glossary ]
  '搜索考点或内容':'Search review points or content', // [ glossary 考点 ]
  '按资料筛选':'Filter by material',         // [ glossary 资料 ]
  '按章节筛选':'Filter by chapter',
  '按状态筛选':'Filter by status',
  '打开群屿图志':'Open island atlas',        // [ glossary ]
  '章节地图':'Chapter map',
  '考点手册':'Review point handbook',        // [ glossary 考点 ]
  '本组已练对进度':'Practice progress for this group',
  '选择原文页码':'Choose a page in the source',
  '循证：先看怎么学':'Evidence-based: first, how to study',
  '最近学习':'Most recent',
  '考试时间':'Exam date',
  '按已练对':'By correctly practiced',
  '关闭图例':'Close legend',
  '知道了':'Got it',

  /* —— 空态短句（empty() 出口已收口 t()） —— */
  '还没有课程':'No courses yet',             // [ glossary 课程 ]
  '没有找到相关内容':'Nothing found',
  '先添加一份学习资料':'Add your first material', // [ glossary 资料 ]
  '上传文件或从观澜添加示例课。':'Upload a file or add a sample course from Shelf.', // [ glossary ]
  '还没有复习任务':'No review tasks yet',
  '添加一门有考点的课程，自动安排今天的练习。':'Add a course with review points and today\'s practice is scheduled automatically.', // [ glossary ]
  '目前没有待练的错题':'No wrong answers to practice right now', // [ glossary 错题 ]
  '去课程中做一组练习，检验自己练得怎么样。':'Run a practice round in a course to see how you are doing.', // [ glossary 课程 ]
  '资料已保存，暂无考点':'Material saved — no review points yet', // [ glossary ]
  '为这门课添加资料':'Add material to this course', // [ glossary 资料+课程 ]
  '从课件、笔记或试卷中整理考点。':'Pull review points from slides, notes or past papers.', // [ glossary 考点 ]
  '还没有资料':'No materials yet',           // [ glossary 资料 ]
  '可导入文件或粘贴课堂笔记。':'Import a file or paste class notes.',
  '没有符合条件的考点':'No matching review points', // [ glossary 考点 ]
  '请更换筛选条件或搜索词。':'Try different filters or search terms.',
  '试试更短的关键词，或先上传资料。':'Try shorter keywords, or upload material first.', // [ glossary 资料 ]
  '还没有碎片可以自测。':'No fragments to self-test yet', // [ glossary 碎片 ]
  '当前没有可练的考点。':'No review points are ready to practice right now.', // [ glossary 考点 ]
  '这门课尚无可分享的考点。':'This course has no shareable review points yet.', // [ glossary ]
  '从一份资料开始：上传课件或粘贴笔记，会自动建课并安排今天的练习。也可以先从观澜添加示例课。':'Start with one material: upload slides or paste notes to auto-create a course and schedule today\'s practice. You can also add a sample course from Shelf first.', // [ glossary ]
  '上传一份资料就会自动建课；也可以先从观澜添加示例课。':'Upload one material and a course is created automatically; you can also add a sample course from Shelf first.', // [ glossary ]

  /* —— notify 高频（notify 出口已收口 t()，英文态即时生效） —— */
  '英文文案稍后可用，界面暂以中文继续。':'English copy will be available shortly — continuing in Chinese for now.',
  '称呼已保存。':'Name saved.',
  '已收进碎片夹。':'Saved to your fragment tray.',         // [ glossary 碎片 ]
  '已排进今日任务。':'Scheduled into today\'s tasks.',
  '已生成草稿，请核对后再保存。':'Draft generated — review it before saving.',
  'AI 生成完成，已保存新的知识点、题目和闪卡。':'AI generation finished: new points, questions and flashcards saved.', // [ glossary 闪卡 ]
  '已更新考点和练习。':'Review points and practice updated.', // [ glossary 考点 ]
  '已回退到上一版 AI 内容。':'Rolled back to the previous AI content.',
  '已换回本地模板题面。':'Local template wording restored.',
  '游客模式：可浏览示例课程与自测，记录不会保存。':'Guest mode: sample courses and self-tests are browsable, but nothing is saved.', // [ glossary ]
  '游客模式仅可浏览示例课程；请登录后上传、保存或使用 AI。':'Guest mode only browses sample courses. Sign in to upload, save or use AI.', // [ glossary ]
  '登录已过期。未同步的记录仍完好保存在本机，重新登录后会自动继续补传。':'Your session expired. Unsynced records are safe on this device and will keep syncing after you sign in again.',
  '网络连接已断开。本次及之后的操作先记入离线队列，恢复联网后自动补传。':'Connection lost. Actions are queued on this device and will sync automatically once you are back online.',
  '服务器暂时无法接收补传，记录都安全保存在本机，会自动重试。':'The server cannot accept syncs right now. Records are safe on this device and will retry automatically.',
  '已联网，但当前服务器尚不支持自动补传。记录已排队保存在本机，服务器升级后会自动补传。':'You are online, but this server does not support auto-sync yet. Records are queued on this device and will sync after the server updates.',
  '可获得新版本，下次打开或手动刷新后生效。':'A new version is ready — it takes effect next time you open or refresh.',
  '已丢弃该条记录。':'That record was discarded.',
  '已重新入队，正在尝试同步。':'Re-queued — attempting to sync.',
  '已按"用我的版本"重新入队，正在同步。':'Re-queued using your version — syncing.',
  '已采用服务器版本，界面已刷新。':'Server version adopted; the view refreshed.',
  '请填写不超过 36 个字的课程名。':'Course name must be no more than 36 characters.', // [ glossary 课程 ]
  '请填写线索标题。':'Please give the thread a title.',     // [ glossary 线索 ]
  '先写一个问题，哪怕只有一半。':'Write a question first — even half-formed is fine.',
  '邮箱格式不正确。':'That email address is not valid.',
  '浏览器未能保存，请复制笔记后再关闭。':'The browser could not save it. Copy the note before closing.',
  '复制失败，可改用下载。':'Copy failed — use download instead.',
  '此环境不支持复制，请改用下载。':'Copying is not supported here — use download instead.',
  '下载失败，请照屏幕手抄一份再收好。':'Download failed — transcribe it from the screen and keep it safe.',
  '这一页的原文缺失。':'The source text for this page is missing.',
  '请先在原文里划选一段文字。':'Select a passage in the source text first.',
  '先选中原文中的一段，再点解读。':'Select a passage in the source text, then tap Explain.',
  '先点一下句子里任意处，再双击即可拾取。':'Click anywhere in a sentence first, then double-click to pick it up.',
  '还没有子弹——先把碎片串进线索，你才有弹药上膛。':'No ammunition yet — string fragments into a thread first.', // [ glossary ]
  '说清了就好——下次答辩见。':'Glad it made sense — see you at the next defence.',
  '空稿不受理：这一轮要由你自己说出来。':'An empty draft does not count — say it in your own words this round.',
  '线索不存在。':'This thread no longer exists.',           // [ glossary 线索 ]
  '线索已删除。':'Thread deleted.',                         // [ glossary 线索 ]
  '碎片已删除。':'Fragment deleted.',                       // [ glossary 碎片 ]
  '碎片已更新。':'Fragment updated.',                       // [ glossary 碎片 ]
  '这条碎片已经在这条线索里了。':'This fragment is already in that thread.', // [ glossary ]
  '找不到这条碎片对应的资料了。':'The material for this fragment is gone.', // [ glossary ]
  '请先作答，或选择「不会」。':'Answer first, or tap Can\'t recall.',
  '请至少选择一项，或选择「不会」。':'Pick at least one option, or tap Can\'t recall.',

  /* —— 资料类型/目标/练习模式（core.js 顶部映射，经 pick() 出口即时生效） —— */
  '课堂笔记':'Class notes',
  '教材课件':'Textbook slides',
  '老师划重点':'Teacher highlights',
  '历年试卷':'Past papers',
  '先保及格':'Aim to pass',
  '争取 80 分':'Aim for 80 points',
  '冲刺 90 分':'Push for 90 points',
  '综合练习':'Mixed practice',
  '挖空练习':'Fill-in practice',
  '闪卡背诵':'Flashcard drill',                 // [ glossary 闪卡 ]
  '错题重练':'Wrong-answer redo',               // [ glossary 错题 ]
  '考点练习':'Review-point practice',           // [ glossary 考点 ]
  '限时测验':'Timed test',
  '今日复习':'Today\'s review',
  '按题型练习':'Practice by question type',

  /* —— 集成批补录（评审 i18n-1/2/3/9）：pick 出口下拉标签、侧栏注脚、登录门、启动横幅 —— */
  // pick() 出口（i18n.test HELPERS 已收录 pick/t/txt，裸中文当场必须入表）
  '跟随系统 · Follow system':'Follow system',
  '中文':'Chinese',
  '全部课程':'All courses',                     // [ glossary 课程 ]
  '全部资料':'All materials',                   // [ glossary 资料 ]
  '全部章节':'All chapters',
  '全部考点':'All review points',               // [ glossary 考点 ]
  '优先复习':'Priority review',
  '尚未练习':'Not practiced yet',
  '待重练':'Needs a redo',
  '已练对':'Correctly practiced',
  '近 7 天':'Last 7 days',
  '近 14 天':'Last 14 days',
  // 侧栏注脚（workspace.js navNotes，navLink 已接线 t()）
  '游戏':'Games',
  '上传':'Upload',
  '更多':'More',
  '考点学习':'Review-point study',              // [ glossary 考点 ]
  '知识串联':'Connect what you know',
  '跨资料串联':'Cross-material links',          // [ glossary 资料 ]
  '资料共享':'Shared materials',                // [ glossary 资料 ]
  '科学方法':'Scientific methods',
  // 登录门（core.js showAuthGate；auth.js 本体接线见 docs/i18n-roadmap.md P1）
  '登录 · 知屿行舟':'Sign in · ZhiYu Voyage',    // [ glossary 知屿行舟 ]
  '登录界面加载失败，请刷新页面重试。':'The sign-in screen failed to load. Refresh the page to try again.',
  // 游客原文阅读器（core.js showSource 双击守卫 toast）
  '登录后就能把这句收进知屿。':'Sign in to collect this sentence into your ZhiYu Isle.', // [ glossary 知屿 ]
  // 启动横幅数据安全警告（app.js bootBanner 经本地 txt() 出口；本机 .cmd 指引串属中文世界，不入表）
  '游客模式：正在浏览示例课程，可自测但不会保存。上传、AI 与个人空间请登录后使用。':'Guest mode: browsing sample courses; self-tests work but nothing is saved. Sign in to upload, use AI, or open your personal space.', // [ glossary 示例课程 ]
  '未连接服务器，当前为临时模式，刷新后数据不会保留。请检查网络后重试。':'No server connection — temporary mode; data is lost on refresh. Check your network and retry.',
  '本机服务异常：{err}。为避免覆盖数据，写入操作会失败，请查看服务窗口日志后重启服务。':'Local service error: {err}. To avoid overwriting data, writes will fail — check the service window log and restart the service.',
  '服务器异常：{err}。为避免覆盖数据，写入操作会失败，请稍后重试或联系站点管理员。':'Server error: {err}. To avoid overwriting data, writes will fail — try again later or contact the site administrator.',

  /* —— 命名占位模板示例（D1 正解：语序可重排；调用点接线随各页面批次） —— */
  '已练对 {known} / {n} 个考点':'{known} of {n} review points correctly practiced', // [ glossary 考点；honest 口径 ]
  '已练对 {known} / {n}':'{known} of {n} correctly practiced',
  '第 {n} 章':'Chapter {n}',
  '近 {period} 天答题统计':'Answer activity over the last {period} days', // honest：答题/答对原始计数，无百分比评价
  '答题 {x} 次 · 答对 {y} 次':'Answered {x} times · correct {y} times',
});
