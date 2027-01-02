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
  '跳到主要内容':'Skip to main content',     // 无障碍跳转按钮（index.html 静态 .skip-link，app.js boot 套 t）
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
  '正在留档，请稍候。':'Saving the record. Please wait.',
  '最多写 600 字，请先精简答辩。':'Shorten your answer to 600 characters before inserting more text.',
  '已进入补答环节。':'Time to answer your deferred questions.',
  '已保留草稿，本庭最后再答。':'Draft kept. You can finish this answer at the end of the hearing.',
  '已使用徽章，本问免答，不扣心血贝。':'Badge used. You skipped this question without losing a shell.',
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

  /* —— i18n-batch2 组 1：账户版首程三面（auth.js / views.js / imports.js） ——
     每一条均来自接线时收集的原句；未收录的仍由 t() 原样回落中文。 */
  /* auth.js：登录门 / 找回 / 重置 / 备用码五屏 */
  '把资料变成考点、练习和复习计划':'Turn materials into review points, practice and a study plan.', // [ glossary 资料+考点+复习计划 ]
  '导入 PDF、讲义和笔记，拆成能回到原文的考点与练习':'Import PDFs, handouts and notes, broken into review points and practice that link back to the source.', // [ glossary 考点 ]
  'AI 讲解答疑与出题，答案与结论尽量附回原文出处':'AI explanations, Q&A and question generation, with answers and conclusions tied back to the source wherever possible.',
  '错题、复习计划与课程包都在个人空间，可随时导出备份':'Wrong answers, your study plan and course packs all live in your personal space and can be exported as a backup at any time.', // [ glossary 错题+复习计划+课程 ]
  '当前处于离线状态：登录、注册与找回密码需联网后使用。':'You are offline: sign in, sign up and password recovery need a network connection.',
  '登录':'Sign in',
  '注册':'Sign up',
  '用户名':'Username',
  '2–24 个字符':'2–24 characters',
  '密码':'Password',
  '至少 8 位':'At least 8 characters',
  '确认密码':'Confirm password',
  '再输一遍':'Enter it again',
  '找回邮箱':'Recovery email',
  '选填':'Optional',
  '忘记密码时发重置链接到这里':'Where to send a reset link if you forget your password',
  '显示密码':'Show password',
  '先以游客身份体验':'Try it as a guest',
  '忘记密码？':'Forgot password?',
  '隐私与数据说明':'Privacy & data notice',
  '数据存于本服务器，账户之间相互隔离。忘记口令可用备用码重设{extra}。':'Data is stored on this server, isolated between accounts. You can reset a forgotten password with a backup code{extra}.',
  '，也可让服务器发一封重置邮件':', or have the server send a reset email',
  '当前离线，登录与注册需联网后使用；已排队的记录仍在本机，联网后自动补传。':'You are offline. Signing in and signing up need a network connection; queued records stay on this device and will sync automatically once you are online.',
  '用户名需为 2–24 个字符。':'Username must be 2–24 characters.',
  '请输入密码。':'Please enter your password.',
  '密码至少 8 位。':'Password must be at least 8 characters.',
  '两次输入的密码不一致。':'The two passwords do not match.',
  '注册中…':'Signing up…',
  '登录中…':'Signing in…',
  '操作失败，请稍后重试。':'The action failed. Please try again later.',
  '若该用户名存在，重置邮件已发出，30 分钟内有效。请检查收件箱与垃圾箱。':'If that username exists, a reset email has been sent and is valid for 30 minutes. Check your inbox and spam folder.',
  '找回账户 · 知屿行舟':'Recover account · ZhiYu Voyage', // [ glossary 知屿行舟 ]
  '找回账户':'Recover account',
  '用户名 + 备用码 + 新密码':'Username + backup code + new password',
  '注册时用的名字':'The name you signed up with',
  '备用码':'Backup code',
  '新密码':'New password',
  '用备用码重设':'Reset with backup code',
  '备用码不在手边？向该账户{mail}发一封重置链接':'No backup code at hand? Send a reset link to {mail}.',
  '注册时绑定的邮箱':'the email bound at registration',
  '要找回的账户名':'The account name to recover',
  '发送重置邮件到绑定邮箱':'Send reset email to bound address',
  '备用码一次一个、用掉即整套换发；重设成功后原来的登录状态会全部退出。':'Each backup code works once; using one reissues the whole set. After a successful reset, all existing sign-ins are signed out.',
  '返回登录':'Back to sign in',
  '请输入备用码。':'Please enter a backup code.',
  '重设中…':'Resetting…',
  '密码已重设，请用新密码登录。':'Password reset. Sign in with your new password.',
  '重设失败，请核对备用码后重试。':'Reset failed. Check the backup code and try again.',
  '请填写要找回的用户名（2–24 个字符）。':'Enter the username to recover (2–24 characters).',
  '发送中…':'Sending…',
  '已发送，可再发一次':'Sent — you can send again',
  '发送失败，请稍后重试。':'Sending failed. Please try again later.',
  '发送重置邮件':'Send reset email',
  '重设密码 · 知屿行舟':'Reset password · ZhiYu Voyage', // [ glossary 知屿行舟 ]
  '重设密码':'Reset password',
  '邮件链接 · 30 分钟内有效':'Email link · valid for 30 minutes',
  '确认新密码':'Confirm new password',
  '重设成功后，这台设备与其他设备上的登录状态都会退出，需要重新登录。':'After a successful reset, you will be signed out on this and all other devices and need to sign in again.',
  '重设失败，请重新申请一封重置邮件。':'Reset failed. Please request a new reset email.',
  '我的账户':'My account',
  '知屿行舟 备用码 · {name}':'ZhiYu Voyage backup codes · {name}', // [ glossary 知屿行舟 ]
  '生成时间：{time}':'Generated: {time}',
  '每个备用码只能用一次；用掉任意一个，整套五个立刻作废并换发新的一套。':'Each backup code can be used only once; using any one of the five immediately voids the whole set and issues a new one.',
  '拿着这份文件的人可以直接重设这个账户的密码——请像保管口令一样保管它。':'Anyone holding this file can reset this account\'s password — keep it as carefully as your password.',
  '只显示这一次':'Shown only this once',
  '下载文本':'Download text',
  '我已保存':'I have saved them',
  '这五个码是忘记口令时唯一零依赖的出路。下载后请放进你自己的保险处（密码管理器、抽屉里的纸条）；服务器只留它们的哈希，丢了谁也查不出来。':'These five codes are the only self-contained way back in if you forget your password. After downloading, store them somewhere safe of your own (a password manager, a slip of paper in a drawer); the server only keeps their hashes, so no one can look them up if lost.',
  '知屿行舟-备用码.txt':'ZhiYu-Voyage-backup-codes.txt', // [ glossary 知屿行舟 ]
  '备用码已换新一套，请收好刚才那份。':'A new set of backup codes has been issued — keep the copy just shown.',
  '备用码已下载，请立刻收好。':'Backup codes downloaded — put them somewhere safe right away.',
  '备用码是忘记口令时的第二条出路：在登录页点「忘记密码」，用「用户名 + 备用码 + 新密码」当场重设。每个码只能用一次，用掉即整套换发。':'Backup codes are the second way back if you forget your password: on the sign-in page, choose Forgot password and reset on the spot with username + backup code + new password. Each code works once; using one reissues the whole set.',
  '重新生成备用码':'Regenerate backup codes',
  '重新生成会让手上这一套立刻失效；新码只显示一次，请当场下载或抄存。':'Regenerating immediately invalidates the set you have; the new codes are shown only once, so download or copy them now.',
  '重置邮箱：忘记密码时，服务器只往这个地址发重置链接（不能临时填别人的，防劫持）。':'Reset email: if you forget your password, the server sends reset links only to this address (it cannot be set to someone else on the spot, to prevent hijacking).',
  '当前绑定':'Currently bound',
  '未绑定':'Not bound',
  '保存邮箱':'Save email',
  '解除绑定':'Unbind',
  '已绑定找回邮箱。':'Recovery email bound.',
  '已解除邮箱绑定。':'Recovery email unbound.',
  '保存失败，请稍后重试。':'Save failed. Please try again later.',
  '服务器没有返回备用码，请稍后重试。':'The server did not return backup codes. Please try again later.',
  '重新生成失败，请稍后重试。':'Regeneration failed. Please try again later.',

  /* views.js：首页课程卡 / 复习计划 / 错题本 / 观澜 / 完整知屿页 */
  '登录后使用':'Sign in to use',
  '服务器上的个人空间':'Personal space on the server',
  '本机服务':'Local service',
  '服务器':'Server',
  '联系站点管理员在服务器上开启模型后使用「AI 生成」':'ask the site administrator to enable models on the server and use Generate with AI',
  '配置模型后点击「AI 生成」':'configure a model and click Generate with AI',
  '由站点配置模型后使用「AI 生成」':'use Generate with AI once the site configures a model',
  '今日已完成':'Done for today',
  '先练 {wrong} 道错题':'Practice {wrong} wrong answers first', // [ glossary 错题 ]
  '考点回顾':'Review point recap', // [ glossary 考点 ]
  '{done} / {n} 个考点':'{done} / {n} review points', // [ glossary 考点 ]
  '每天 {minutes} 分钟':'{minutes} minutes per day',
  '调整计划':'Adjust plan',
  '再练一次':'Practice again',
  '根据考试日期、目标和每天可用时间安排练习，先复习答错的考点。':'Schedule practice around your exam date, goal and daily time budget, reviewing missed review points first.', // [ glossary 考点 ]
  '今日任务':'Today\'s tasks',
  '考试日程':'Exam schedule',
  '示例':'Sample',
  '未设置考试日期':'No exam date set',
  // 日期串 i18n（债务账 #9）：core.shortDate / deadline 提表；短月名与工作日缩写同一体系
  '未设置':'Not set',
  '未设考期':'No exam date',
  '考试已结束':'Exam has passed',
  '今天考试':'Exam today',
  '临考 · 距考试 {n} 天':'Exam soon · {n} days to go',
  '距考试 {n} 天':'{n} days until exam',
  '示例课':'Sample course', // [ glossary 示例课 ]
  '已练对 {known}/{n} 考点':'{known}/{n} review points correctly practiced', // [ glossary 考点 ]
  '编辑考试信息':'Edit exam info',
  '暂无课程':'No courses yet', // [ glossary 课程 ]
  '每天按时间预算分配考点。答对的考点依次间隔 1、3、7、14 天再练，考前一天可以提前复习。错题可立即重练。':'Review points are scheduled within your daily time budget. Correct review points come back at 1, 3, 7 and 14 day intervals; you can review early the day before an exam. Wrong answers can be re-practiced immediately.', // [ glossary 考点+错题 ]
  '答错或标记为没记住的题目会收在这里，练对后自动移出。':'Questions you answered wrong or marked as not remembered are collected here and removed once you practice them correctly.',
  '重练错题':'Redo wrong answers', // [ glossary 错题 ]
  '上次作答':'Last answer',
  '未记住':'Not remembered',
  '参考答案':'Reference answer',
  '再练这题':'Practice this question again',
  '与同学交换课程包，学习进度各自保存。':'Exchange course packs with classmates; learning progress is saved separately for each person.', // [ glossary 课程 ]
  '导入课程包':'Import course pack', // [ glossary 课程 ]
  '示例课程':'Sample course', // [ glossary 示例课程 ]
  '上一门':'Previous course',
  '下一门':'Next course',
  '分享我的课程':'Share my courses', // [ glossary 课程 ]
  '先检查题目、答案与引文，再下载 JSON 课程包，自行发送给同学。只分享有权分发的内容，原始文件和练习记录{where}。':'Review the questions, answers and quotes first, then download a JSON course pack to send to classmates yourself. Share only what you have the right to distribute; original files and practice records {where}.', // [ glossary 课程 ]
  '留在你的个人空间':'stay in your personal space',
  '留在本机':'stay on this device',
  '{n} 个考点':'{n} review points', // [ glossary 考点 ]
  '预览并分享':'Preview & share',
  '暂时没有可分享的考点。':'No review points to share yet.', // [ glossary 考点 ]
  '进入知屿':'Enter ZhiYu Isle', // [ glossary 知屿 ]
  '进入行海':'Enter Sail', // [ glossary 行海 ]
  '添加到书架':'Add to bookshelf',
  'AI 生成':'Generate with AI',
  '选择题':'Single choice',
  '多选题':'Multiple select',
  '判断题':'True / false',
  '填空题':'Fill in the blank',
  '闪卡':'Flashcard', // [ glossary 闪卡 ]
  '简答自评':'Short answer (self-assessed)',
  '下载本课离线内容':'Download offline content for this course',
  '考点梳理':'Review point overview', // [ glossary 考点 ]
  '原始资料':'Source materials', // [ glossary 资料 ]
  '碎片':'Fragments', // [ glossary 碎片 ]
  '课程答疑':'Course Q&A', // [ glossary 课程 ]
  '可以直接阅读原文，或{model}。':'You can read the source text directly, or {model}.',
  '查看原始资料':'View source materials', // [ glossary 资料 ]
  '{n} 个片段':'{n} pages',
  '已拾取 {n} 条碎片':'Picked {n} fragments', // [ glossary 碎片 ]
  '看考点':'View review points', // [ glossary 考点 ]
  '查看原文':'View source',
  '在行海中串联':'String together in Sail', // [ glossary 行海 ]
  '校对':'Proofread',
  '提问':'Ask',
  '单选':'Single choice',
  '多选':'Multiple select',
  '判断':'True / false',
  '填空':'Fill in the blank',
  '名词解释':'Define the term',
  '简答':'Short answer',
  '论述':'Essay',
  '计算':'Calculation',
  '本地整理':'Built locally',
  '题目（{n}）':'Questions ({n})',
  '答案：':'Answer: ',
  '得分要点：':'Key points: ',
  '解析：':'Explanation: ',
  '闪卡（{n}）':'Flashcards ({n})', // [ glossary 闪卡 ]
  '讲解':'Explanation',
  '例子':'Examples',
  '常见误区':'Common misconceptions',
  '前置知识点':'Prerequisite knowledge',
  '考点依据':'Review point source', // [ glossary 考点 ]
  '继续显示更多考点（余 {n} 个）':'Show more review points ({n} remaining)', // [ glossary 考点 ]
  '重点':'Key point',
  '未练习':'Not practiced',
  '题目加载失败，请稍后重试。':'Failed to load questions. Please try again later.',

  /* imports.js：导入对话框 / 课程设置 / 校对考点 */
  '课程名称':'Course name', // [ glossary 课程 ]
  '例如，大学物理':'e.g. University Physics',
  '考试日期':'Exam date',
  '目标成绩':'Target score',
  '每天复习':'Daily review',
  '{n} 分钟':'{n} min',
  '请填写课程名称。':'Please enter a course name.', // [ glossary 课程 ]
  '请检查考试日期。':'Please check the exam date.',
  '课程设置':'Course settings', // [ glossary 课程 ]
  '课程封面':'Course cover', // [ glossary 课程 ]
  '封面 {n}':'Cover {n}',
  '分享课程':'Share course', // [ glossary 课程 ]
  '保存设置':'Save settings',
  '创建课程':'Create course', // [ glossary 课程 ]
  '正在保存…':'Saving…',
  '导入复习资料':'Import study material', // [ glossary 资料 ]
  '导入会把资料写进你的个人空间——游客模式下不可用。请先登录后再上传。':'Importing saves materials to your personal space — not available in guest mode. Sign in before uploading.', // [ glossary 资料+游客模式 ]
  '添加方式':'How to add',
  '上传文件':'Upload file',
  '选择文件':'Choose files',
  '或拖放到这里':'or drop them here',
  'PDF、DOCX、PPTX、TXT、MD　每份最多 30 MB，支持多选':'PDF, DOCX, PPTX, TXT, MD — up to 30 MB each, multiple files allowed',
  '复习资料':'Study material', // [ glossary 资料 ]
  '粘贴课堂笔记、概念定义，或带答案的题目。建议每行一条。':'Paste class notes, concept definitions, or questions with answers. One item per line is recommended.',
  '例如，边际成本是增加一单位产量所增加的总成本。':'For example, marginal cost is the total cost added by producing one more unit.',
  '文本资料类型':'Text material type', // [ glossary 资料 ]
  '{n} / 500,000 字':'{n} / 500,000 characters',
  '导入到':'Import into',
  '在本机整理，每批最多 12 份资料、200 个考点。未提取出考点时保留原文，之后可选择 AI 生成。':'Processed on this device — up to 12 materials and 200 review points per batch. If no review points are extracted, the source text is kept so you can generate them with AI later.', // [ glossary 资料+考点 ]
  '导入进度':'Import progress',
  '保存前核对题目':'Review questions before saving',
  '核对要导入的题目':'Review questions to import',
  '取消勾选就不会生成对应考点和练习，资料原文仍会保留。':'Uncheck a question to skip its review point and practice. The original material will be kept.',
  '全选题目':'Select all questions',
  '返回调整':'Go back',
  '提取并核对':'Extract and review',
  '确认导入':'Confirm import',
  '仅保存原文':'Save source only',
  '已选 {n} / {total} 题':'{n} / {total} questions selected',
  '{n} 份仅保留原文。':'Saved the source text only for {n} documents.',
  '导入并提取考点':'Import and extract review points', // [ glossary 考点 ]
  '继续添加文件':'Add more files',
  '待导入 {n} 份':'{n} to import',
  '确认保存结果':'Confirm save results',
  '重试未完成':'Retry unfinished',
  '粘贴的文本':'Pasted text',
  '已保存 · {n} 个新考点':'Saved · {n} new review points', // [ glossary 考点 ]
  '已保存原文 · 暂无新考点':'Source text saved · no new review points', // [ glossary 考点 ]
  '将一同导入':'Will be imported together',
  '资料类型 · {label}':'Material type · {label}', // [ glossary 资料 ]
  '移除文件':'Remove file',
  '清空文本':'Clear text',
  '不支持该格式':'Unsupported format',
  '超过 30 MB':'Larger than 30 MB',
  '文件为空':'File is empty',
  '已在列表中':'Already in the list',
  '本批已满，请分批导入':'This batch is full — import in smaller batches',
  '{name} 未添加，{issue}。':'{name} was not added: {issue}.',
  '正文':'Body',
  '这段文字太长，未粘贴。请分成每份不超过 50 万字的资料。':'This text is too long to paste. Split it into materials of no more than 500,000 characters each.', // [ glossary 资料 ]
  '正在导入…':'Importing…',
  '找不到目标课程，请刷新后确认课程是否仍在。':'Target course not found. Refresh and check that the course still exists.', // [ glossary 课程 ]
  '正在读取':'Reading',
  '读取资料 {i} / {n}':'Reading materials {i} / {n}', // [ glossary 资料 ]
  '未读到有效文字，请改用可复制的文档或粘贴文字。':'No readable text found. Use a copyable document or paste the text instead.',
  '课程或本批次中已有相同内容的资料。':'This course or batch already contains a material with the same content.', // [ glossary 课程+资料 ]
  '本批合计超过 200 万字，请在本批完成后单独重试。':'This batch exceeds 2,000,000 characters in total. Retry it separately after this batch finishes.',
  '{name} · 笔记 {n}':'{name} · Notes {n}',
  '已读取':'Read',
  '游客模式下不可用。请先登录后再上传资料。':'Not available in guest mode. Sign in before uploading materials.', // [ glossary 游客模式+资料 ]
  '请先粘贴复习资料。':'Paste study material first.', // [ glossary 资料 ]
  '请先选择要导入的文件。':'Choose the files to import first.',
  '每批最多 12 份，粘贴的文本也占一份。请移除部分文件。':'At most 12 items per batch; pasted text counts as one. Remove some files first.',
  '正在核对上次保存结果':'Checking the previous save result',
  '目标课程已变更，请重新选择。':'The target course has changed. Please choose it again.', // [ glossary 课程 ]
  '正在整理考点和练习':'Organizing review points and practice', // [ glossary 考点 ]
  '正在创建课程':'Creating course', // [ glossary 课程 ]
  '正在保存':'Saving',
  '保存资料 {i} / {n}':'Saving materials {i} / {n}', // [ glossary 资料 ]
  '正在核对保存结果':'Checking the save result',
  '本批已达 200 个考点上限，完整原文已保留。':'This batch reached the 200 review point limit; the full source text was kept.', // [ glossary 考点 ]
  '已保存 {n} 份。':'Saved {n} items.',
  '{n} 份未导入，请检查上方提示。':'{n} items were not imported; check the notices above.',
  '重试只处理未完成的资料。':'A retry only processes unfinished materials.', // [ glossary 资料 ]
  '新增 {n} 个考点。':'Added {n} new review points.', // [ glossary 考点 ]
  '{n} 份暂未提取到新考点，已保留原文，可稍后选择 AI 生成。':'{n} items produced no new review points yet; their source text was kept so you can generate with AI later.', // [ glossary 考点 ]
  '已保存 {n} 份资料。':'Saved {n} materials.', // [ glossary 资料 ]
  '另有 {n} 份未添加。':'{n} more items were not added.',
  '保存结果尚未核对，重试时会先检查已保存的资料。':'The save result has not been verified; a retry will first check the saved materials.', // [ glossary 资料 ]
  '原文摘录':'Source excerpt',
  '此考点包含独立题型、闪卡或引文，当前仅可核对原文，保留原有题库。':'This review point has its own question types, flashcards or quotes. Only the source text can be checked here; the existing question bank is preserved.', // [ glossary 考点+闪卡 ]
  '闪卡 {n} · {front}':'Flashcard {n} · {front}', // [ glossary 闪卡 ]
  '练习 {n} · {stem}':'Question {n} · {stem}',
  '引文':'Quote',
  '考点名称':'Review point name', // [ glossary 考点 ]
  '考点讲解':'Review point explanation', // [ glossary 考点 ]
  '点击「AI 出题」会将考点标题及最多 1600 字摘录发送至 {provider}，可能产生费用。请核对草稿后再保存。':'Clicking Generate questions with AI sends the review point title and up to 1,600 characters of excerpt to {provider}; charges may apply. Review the draft before saving.', // [ glossary 考点 ]
  'AI 出题':'Generate questions with AI',
  '闪卡正面':'Flashcard front', // [ glossary 闪卡 ]
  '闪卡背面':'Flashcard back', // [ glossary 闪卡 ]
  '练习题干（用 ____ 表示空位）':'Question stem (use ____ for the blank)',
  '正确答案':'Correct answer',
  '选项（每行一个，填空题留空）':'Options (one per line; leave empty for fill-in questions)',
  '保存修改':'Save changes',
  '正在生成…':'Generating…',
  '除选项外，各项都要填写，每项最多 3000 字。':'All fields except options are required, up to 3,000 characters each.',
  '请填入 2 至 8 个不同选项，每项最多 3000 字，其中一项须与正确答案一致。':'Enter 2 to 8 distinct options, up to 3,000 characters each; one must match the correct answer.',

  /* i18n-batch2 组 2：workspace.js 首页 / 航卡 / 学习动态 / 搜索 / 侧栏余项
     原句为 key；zh 恒等直通，未命中回落中文。 */
  '搜索课程、资料、考点、碎片或线索 (Ctrl + K)':'Search courses, materials, review points, fragments or threads (Ctrl + K)', // [ glossary 课程+资料+考点+碎片+线索 ]
  '搜索课程、资料、碎片或线索':'Search courses, materials, fragments or threads', // [ glossary 课程+资料+碎片+线索 ]
  '切换浅色':'Switch to light',
  '切换深色':'Switch to dark',
  '切换到浅色':'Switch to light',
  '切换到深色':'Switch to dark',
  '游客模式':'Guest mode',                   // [ glossary ]
  '离线模式':'Offline mode',
  '临时模式':'Temporary mode',
  '服务异常':'Service error',
  '本机工作区':'Local workspace',
  '工作区':'Workspace',
  ' · {n} 条未同步':' · {n} unsynced',
  '下载安卓 App':'Download Android app',
  '输入课程、文件、原文、碎片或线索关键词':'Enter keywords for courses, files, source text, fragments or threads', // [ glossary 课程+碎片+线索 ]
  '{failed} 份资料装载失败，其原文暂不参与搜索。':'{failed} materials failed to load; their source text is not searched for now.', // [ glossary 资料 ]
  '最近打开':'Recently opened',
  '课程':'Courses',                          // [ glossary ]
  '{s} 份资料 · {p} 个考点':'{s} materials · {p} review points', // [ glossary 资料+考点 ]
  '待复习':'Due for review',
  '错题':'Wrong answers',                    // [ glossary ]
  '输入关键词可搜到原文段落、考点、碎片与线索。':'Type keywords to search source passages, review points, fragments and threads.', // [ glossary 考点+碎片+线索 ]
  '，第 {label}':', page {label}',
  '碎片 · {where}':'Fragment · {where}',     // [ glossary 碎片 ]
  '资料原文':'Source material',              // [ glossary 资料 ]
  '线索 · {n} 条碎片':'Thread · {n} fragments', // [ glossary 线索+碎片 ]
  '匹配结果 · {n}':'Matches · {n}',
  '，显示前 80 项':', showing the first 80',
  '先看怎么学':'First, how to study',
  '间隔复习、主动回忆、错题重练，都有研究依据。':'Spaced review, active recall and redoing wrong answers all have research behind them.', // [ glossary 错题 ]
  '还有 {n} 个考点待复习{wrong}。':'{n} review points left to review{wrong}.', // [ glossary 考点 ]
  '，先回顾 {n} 道错题':', review {n} wrong answers first', // [ glossary 错题 ]
  '今天的考点都复习完了，去行海串一串吧。':'All review points are done for today — go connect them in Sail.', // [ glossary 考点+行海 ]
  '为这门课添加资料，就能开始整理考点。':'Add material to this course to start organizing review points.', // [ glossary 课程+资料+考点 ]
  '翻阅资料':'Browse materials',             // [ glossary 资料 ]
  '上一门课':'Previous course',              // [ glossary 课程 ]
  '下一门课':'Next course',                  // [ glossary 课程 ]
  '我的课程':'My courses',                   // [ glossary 课程 ]
  '错题回顾':'Wrong-answer review',          // [ glossary 错题 ]
  '全部 {n} 道':'All {n} wrong answers',
  '暂时没有待重练的错题，继续保持。':'No wrong answers to redo right now — keep it up.', // [ glossary 错题 ]
  '这门课没有错题，其他课程的错题在错题本里。':'This course has no wrong answers; wrong answers from other courses are in the Wrong-answer book.', // [ glossary 课程+错题+错题本 ]
  '示例课程 · 可自测，不计入你的战绩':'Sample course · self-tests allowed, not counted in your record.', // [ glossary 示例课程 ]
  '{n} 份资料':'{n} materials',              // [ glossary 资料 ]
  '{n} 个待复习':'{n} to review',
  '进入 {name}':'Enter {name}',
  '我的第一门课':'My first course',
  '从一份资料开始':'Start with one material', // [ glossary 资料 ]
  '上传课件或粘贴笔记，整理考点和知识脉络。':'Upload slides or paste notes to organize review points and connections.', // [ glossary 考点 ]
  '添加课件或课堂笔记，开始整理考点。':'Add slides or class notes to start organizing review points.', // [ glossary 考点 ]
  '还有 {n} 个考点待复习{suffix}。':'{n} review points left to review{suffix}.', // [ glossary 考点 ]
  '，先巩固 {n} 道错题':', consolidate {n} wrong answers first', // [ glossary 错题 ]
  '，按计划继续吧':', keep going as planned',
  '今天的任务已完成，试试串联这些考点。':'Today\'s tasks are done — try connecting these review points.', // [ glossary 考点 ]
  '周日':'Sun',
  '周一':'Mon',
  '周二':'Tue',
  '周三':'Wed',
  '周四':'Thu',
  '周五':'Fri',
  '周六':'Sat',
  '今天':'Today',
  '今':'Today',
  '，':', ',
  '近 {period} 天答题统计：{days}，合计 {total} 次，答对 {correct} 次':'Answer activity over the last {period} days: {days}, {total} answers, {correct} correct',
  '{day} {n} 次':'{day} {n} answers',
  '{date}，{n} 次答题':'{date}, {n} answers',
  '学习动态':'Learning activity',
  '答题次数':'Answers',
  '答对次数':'Correct',
  '已排除示例课程的学习记录':'Sample-course records excluded', // [ glossary 示例课程 ]
  '按练习作答次数统计':'Counted by practice answers',
  '{n} 道错题':'{n} wrong answers',          // [ glossary 错题 ]
  '示例课程 · 不计入你的战绩':'Sample course · not counted toward your record.', // [ glossary 示例课程 ]
  '示例课程 · 不计入战绩':'Sample course · not counted in your record.', // [ glossary 示例课程 ]
  '上一本':'Previous book',
  '下一本':'Next book',
  '课程资料':'Course materials',             // [ glossary 课程+资料 ]
  '搜索全部':'Search all',
  '收起':'Collapse',
  '展开全部资料':'Show all materials',       // [ glossary 资料 ]
  '学考点':'Study review points',            // [ glossary 考点 ]
  '串知识':'Connect knowledge',
  /* —— study-aids：AI 免责声明 / 新手引导 / 变式重练 —— */
  'AI 可能出错，请对照原文核查。':'AI can make mistakes — check the original text.',
  'AI 生成的内容可能出错，请对照原文核查。':'AI-generated content can be wrong — check the original text.',
  'AI 改写可能出错，请对照原文核查。':'AI rewrites can be wrong — check the original text.',
  '三步开始':'Start in three steps',
  '上传你的第一份资料':'Upload your first material', // [ glossary 资料 ]
  '去知屿逐考点学':'Study review points in ZhiYu Isle', // [ glossary 知屿+考点 ]
  '变式一练':'Variant drill',
  '变式题':'Variant',
  '这道题暂时没有可用的变式题。':'No variant available for this question right now.',
  'AI 变式题，可能出错，请对照原文核查。':'AI-generated variant — can be wrong; check the original text.',
  '先写下你的答案，再核对。':'Write your answer first, then check it.',
  '先写下你想追问的问题。':'Write your follow-up question first.',
  '写入今日课业失败，请稍后重试。':'Failed to write today\'s tasks. Please try again later.',
  /* —— ae-kit：图志/暗房共用工具（#kt 弹层：考点索引 / 原始资料 / 碎片夹）与拾取校验错误 —— */
  '资料原文':'Source material',             // [ glossary 资料 ]
  '未命名碎片':'Untitled fragment',          // [ glossary 碎片 ]
  '找不到这个考点。':'Review point not found.', // [ glossary 考点 ]
  '这条考点没有关联的原文资料。':'This review point has no linked source material.', // [ glossary 考点+资料 ]
  '这条考点没有可直接拾取的引文。打开原文划选一句。':'This review point has no quotable line. Open the source and highlight a sentence.', // [ glossary 考点 ]
  '原文中没有找到这句话。':'That sentence was not found in the source.',
  '原文中没有找到这句话。请打开原文重新划选。':'That sentence was not found in the source. Open the source and highlight it again.',
  '未学习':'Not studied',
  '考点索引':'Review point index',           // [ glossary 考点 ]
  '搜索考点':'Search review points',          // [ glossary 考点 ]
  '搜索考点、章节、正文或资料':'Search review points, chapters, text or materials', // [ glossary 考点+资料 ]
  '筛选练对情况':'Filter by practice status',
  '待学习':'To learn',
  '未命名考点':'Untitled review point',      // [ glossary 考点 ]
  '未分章':'Unsorted',
  '换个关键词或筛选条件试试。':'Try another keyword or filter.',
  '原文':'Source text',
  '这门课还没有原始资料。':'This course has no source materials yet.', // [ glossary 资料 ]
  '点开一页原文，划选正文后点「拾为碎片」即可收进碎片夹。':'Open a source page, highlight the text and tap "Pick as fragment" to save it to the fragment tray.', // [ glossary 碎片 ]
  '串成线索':'Weave into a thread',          // [ glossary 线索 ]
  '至少需要两条碎片':'At least two fragments needed', // [ glossary 碎片 ]
  '并排对读':'Compare side by side',
  '去群屿图志拾取碎片':'Go to the island atlas to pick fragments', // [ glossary 群屿图志+碎片 ]
  '按拾取顺序排列。点一条可以回到原文；并排对读会把两条碎片带进证据暗房。':'Ordered by when you picked them. Tap one to return to the source; side-by-side reading takes two fragments into the evidence darkroom.', // [ glossary 碎片+证据暗房 ]
  '还没有碎片。到原文里划选一句话，再回来。':'No fragments yet. Highlight a sentence in the source, then come back.', // [ glossary 碎片 ]
  '碎片夹 · {n}':'Fragment tray · {n}',     // [ glossary 碎片 ]
  /* —— ai-client：模型调用错误（提示词属模型指令，不进界面词表） —— */
  '还未接入模型。':'No AI model is connected yet.',
  '模型配置已更改，资料未发送。请刷新网页后重新确认。':'The model configuration changed, so the material was not sent. Refresh the page and confirm again.', // [ glossary 资料 ]
  '模型未返回内容，请重试。':'The model returned no content. Please try again.',
  '连不上服务器。请检查网络连接后重试。':'Cannot reach the server. Check your connection and try again.',
  '服务返回了错误（{n}）。':'The service returned an error ({n}).',
  '浏览器不支持流式读取，请更新浏览器后重试。':'This browser does not support streaming reads. Update your browser and try again.',
  '模型连接中断，请重试。':'The model connection was interrupted. Please try again.',
  '请先补充考点内容。':'Please add review point content first.', // [ glossary 考点 ]
  '模型返回的题目不完整或格式有误，原题已保留。请重试或手动编辑。':'The model returned an incomplete or malformed question; the original question was kept. Try again or edit it manually.',
  '题干可能已包含答案或缺少必要条件，原题已保留。请重新生成。':'The stem may already reveal the answer or lack needed conditions; the original question was kept. Please regenerate.',
  '游客模式不调用模型。登录后可使用 AI 解读原文。':'Guest mode does not call the model. Sign in to use AI source explanations.', // [ glossary 游客模式 ]
  '当前未接入模型。登录后可使用 AI 解读原文。':'No AI model is connected right now. Sign in to use AI source explanations.',
  '这一页没有可解读的文本。':'This page has no text to interpret.',
  '模型返回的变式题不完整或格式有误。':'The model returned an incomplete or malformed variant question.',
  '游客模式不调用模型。':'Guest mode does not call the model.', // [ glossary 游客模式 ]
  /* —— tide.js：记忆潮汐页（首屏常驻脚本；潮汐/考点/资料/复习计划术语锁） —— */
  '到期':'Due',
  '遗忘中':'Fading',
  '记得':'Remembered',
  ' · 保持 {p}% · {n} 天未练':' · {p}% retained · {n} days without practice',
  ' · 答错 ×{n}':' · missed ×{n}',
  '潮汐播报':'Tide broadcast',               // [ glossary 潮汐 ]
  '个考点':'review points',                  // [ glossary 考点 ]
  '正在沉到':'sinking below',
  '60% 以下':'below 60%',
  '按艾宾浩斯曲线，今晚不捞，明早更深。':'By the Ebbinghaus curve, what is not salvaged tonight sinks deeper by morning.',
  '今夜海面平静——没有低于 60% 的考点。':'The sea is calm tonight — no review points are below 60%.', // [ glossary 考点 ]
  '保持':'Retention',
  '{n} 天未练':'{n} days without practice',
  '已到期':'Due',
  '已捞 ✓':'Salvaged ✓',
  '捞':'Salvage',
  '模型：':'Model: ',
  '（艾宾浩斯）。t=距上次练习天数；S=记忆强度：答对一次翻倍（封顶30天）、答错一次减半（封底0.5天）。':' (Ebbinghaus). t = days since last practice; S = memory strength: doubles after each correct answer (capped at 30 days), halves after each wrong answer (floored at 0.5 days).',
  '估算，不是测量；不预测分数。':'An estimate, not a measurement; no score predictions.',
  '浮出水面时刻':'Surfaced',
  '浮出水面':'Surfaced',
  '近两天亲手答对、保持率估算回到 80% 浮出线以上':'answered correctly in the last two days with estimated retention back above the 80% surfacing line',
  '共 {n} 个':'{n} total',
  '今天刚练过，已稳在安全线上':'practiced today — already steady above the safe line',
  '已稳在安全线上 {n} 天':'steady above the safe line for {n} days',
  '保持率':'Retention',
  '还有 {n} 个':'{n} more',
  '还没有考点浮上来——先去把沉着的捞一把。':'No review points have surfaced yet — salvage the sinking ones first.', // [ glossary 考点 ]
  '口径：按同一衰减模型':'Method: same decay model',
  '估算，与沉没带同源；只认今昨两天的练习。':'estimated the same way as the sunken band; only practice from today or yesterday counts.',
  '估算，不是测量 · 不打分不预测。':'An estimate, not a measurement · no scoring, no predictions.',
  '海面平静——还没有复习记录。':'The sea is calm — no review activity yet.',
  '潮汐要等你练过才有浪：每条练习记录都会变成一颗骑在遗忘曲线上的考点。先去练一组。':'The tide needs your practice to make waves: every practice record becomes a review point riding the forgetting curve. Go practice a round first.', // [ glossary 潮汐+考点 ]
  '去资料里练一组':'Go to your materials and practice a round', // [ glossary 资料 ]
  '返回青灯':'Back to Qingdeng',
  '夜航':'Night voyage',
  '信号注记':'Signal notes',
  '开':'On',
  '关':'Off',
  '三天后会丢什么':'What will fade in three days',
  '退潮前打捞':'Salvage before the ebb',
  '沉没线 = 保持率 60%；到期（排期≤今天）一律沉 · 本机计算 · 不上传 · 不预测分数':'Sink line = 60% retention; anything due (next ≤ today) sinks · computed locally · never uploaded · no score predictions',
  '天':'d',
  '·到期':' · due',
  '沉没带 · 保持率 < 60% 或到期（按危险度从左到右 · 共 {n} 个）':'Sunken band · retention below 60% or due (most dangerous first · {n} total)',
  '艾宾浩斯潮汐图：横轴距上次练习天数，纵轴记忆保持率；{drawn} 个考点沉在 60% 安全浪线以下，{afloat} 个仍在线上':'Ebbinghaus tide chart: x-axis is days since last practice, y-axis is memory retention; {drawn} review points are below the 60% safe wave line, {afloat} are still above', // [ glossary 潮汐+考点 ]
  '保持率 100% · 刚练过':'100% retention · just practiced',
  '60% 以下 · 遗忘区（水在涨）':'Below 60% · forgetting zone (water rising)',
  '沉没线 = 保持率 60% · 今天 {date}':'Sink line = 60% retention · today {date}',
  '月亮/星点为氛围元素，不携带数据；每个沉没点都有注记（可关）；虚线浪脊 = 不同记忆强度 S 的理论衰减':'Moon and stars are decorative and carry no data; every sunken point has a note (can be turned off); dashed wave ridges = theoretical decay for different memory strengths S',
  '还有 {n} 个没画出（槽位有限，播报始终取最危险的三个）。':'{n} more are not drawn (limited slots; the broadcast always shows the three most endangered).',
  '今夜没有会沉的东西——所有考点都在 60% 安全线以上。':'Nothing will sink tonight — every review point is above the 60% safe line.', // [ glossary 考点 ]
  '退潮计划 · 今晚先捞哪三个':'Ebb plan · which three to salvage tonight',
  '按保持率从低到高取前三 —— 点一个，就排进「复习计划 → 今日任务」置顶。':'Top three by lowest retention — tap one to pin it at the top of "Study plan → Today\'s tasks".', // [ glossary 复习计划 ]
  '已排进今日 ✓':'Added to today ✓',
  '排进今日 → 复习计划':'Add to today → Study plan', // [ glossary 复习计划 ]
  '已排 {done} / {total} 项 · 点一个即把它的下次复习排到今天，会出现在「复习计划 · 今日任务」，不打分、不吓唬人。':'{done} / {total} scheduled · Tap one to set its next review to today; it will appear in "Study plan · Today\'s tasks". No scores, no pressure.', // [ glossary 复习计划 ]
  '排期失败。':'Could not schedule it.',
  /* —— generate.js：AI 生成进度面板 / 接入引导（首屏常驻脚本） —— */
  '尚未生成':'Not generated yet',
  '排队中':'Queued',
  '生成中':'Generating',
  '已暂停':'Paused',
  '已完成':'Done',
  '生成失败':'Failed',
  '已取消':'Cancelled',
  '正在生成':'Generating',
  '已完成：资料与模型未变化，全部复用缓存，没有产生新的模型请求。':'Done: materials and model are unchanged, all results came from cache and no new model requests were made.', // [ glossary 资料 ]
  '已完成：{n} 个章节的知识点、题库与闪卡已保存。':'Done: knowledge points, question bank and flashcards for {n} chapters were saved.', // [ glossary 闪卡 ]
  '生成失败，请检查模型配置后重试。':'Generation failed. Check the model configuration and try again.',
  '未接入模型，任务已暂停。接入模型并重启服务后会自动继续。':'No model is connected, so the task is paused. It will resume automatically after you connect a model and restart the service.',
  '已取消。已完成的步骤会保留，可重新生成继续。':'Cancelled. Completed steps are kept; regenerate to continue.',
  '模型 {m}':'Model {m}',
  '未记录':'not recorded',
  '已调用模型 {n} 次':'model called {n} times',
  '{n} 条未通过校验被丢弃':'{n} dropped by validation',
  '章节 {done} / {total}':'Chapters {done} / {total}',
  '正在阅读资料并建立知识体系':'Reading materials and building the knowledge map', // [ glossary 资料 ]
  '步':'steps',
  '取消生成':'Cancel generation',
  '重新生成':'Regenerate',
  '查看接入方法':'How to connect a model',
  '回退到上一版 AI 内容':'Roll back to previous AI content',
  '刷新进度':'Refresh progress',
  '接入模型后使用 AI 生成':'Connect a model to use AI generation',
  '当前使用本地整理，未接入模型。AI 生成、答疑与出题需要站点管理员在服务器上配置模型。未配置模型时不会发出任何模型请求。':'Local organization is in use; no model is connected. AI generation, Q&A and question making require the site admin to configure a model on the server. No model requests are made while no model is configured.',
  '当前使用本地整理，未接入模型。AI 生成会用你自己的模型（BYOK，费用由你的 key 承担）阅读资料，产出章节、讲解、考点依据、多题型题库与闪卡。未配置模型时不会发出任何模型请求。':'Local organization is in use; no model is connected. AI generation uses your own model (BYOK, billed to your key) to read materials and produce chapters, explanations, review point evidence, a multi-question-type bank and flashcards. No model requests are made while no model is configured.', // [ glossary 资料+考点+闪卡 ]
  '请先联系站点管理员在服务器上配置模型；未配置前，本地整理、错题和复习功能仍可正常使用。':'Contact the site admin to configure a model on the server first; until then, local organization, wrong answers and review still work normally.', // [ glossary 错题 ]
  '关闭正在运行的知屿行舟服务窗口（Ctrl+C）。':'Close the running ZhiYu Voyage service window (Ctrl+C).', // [ glossary 知屿行舟 ]
  '启动服务并刷新此页面，再点击「AI 生成」。':'Start the service, refresh this page, then click "Generate with AI".',
  '资料只会发送给你配置的模型服务。':'Materials are only sent to the model service you configured.', // [ glossary 资料 ]
  '资料只会发送给已配置的模型服务。':'Materials are only sent to the configured model service.', // [ glossary 资料 ]
  '没有模型时，本地整理的结果仍可正常学习。':'Without a model, locally organized results can still be studied normally.',
  '未连接服务器，请稍后重试。':'Not connected to the server. Please try again later.',
  '已请求取消，当前步骤完成后停止。':'Cancel requested; it will stop after the current step finishes.',
  '将用上一版 AI 生成的知识点、题目和闪卡替换当前 AI 内容（本地整理内容不受影响）。确定回退吗？':'Replace the current AI content with the knowledge points, questions and flashcards from the previous AI generation (locally organized content is not affected). Continue?', // [ glossary 闪卡 ]
  '确认回退':'Confirm rollback',

  /* —— fragments.js：碎片夹 / 线索页 #threads / 线索引擎（首屏常驻脚本；碎片/线索/课程/资料/航线/利维坦/证据暗房术语锁） ——
     本区块为 fragments.js 接线时新增；en.core.js 既有键（资料原文、例子、复述本线、线索、
     新建线索、编辑线索、删除线索、加入线索、编辑碎片、删除碎片、碎片自测、证据暗房、导入航线、
     关闭、取消、上传资料、记住了等）直接复用，不在此重复登记。 */
  '第 {n} 案':'Case {n}',
  '第 {n} 页':'Page {n}',
  '{m} 月 {d} 日':'{m}/{d}',
  '✓ 记住了':'✓ Got it',
  '还需练':'Needs more practice',
  '{when}再来':'back {when}',
  '还没有碎片':'No fragments yet',
  '打开一份原始资料，划选一句重要的话，就能收进知屿；之后还可以把它们串成线索。':'Open a source material, highlight a sentence that matters, and it is saved to ZhiYu Isle; later you can string them into a thread.', // [ glossary 资料+知屿+线索 ]
  '打开原始资料':'Open source materials', // [ glossary 资料 ]
  '这里保存你从原文中拾取的句子。回到原文可以核对上下文，加入线索后就能跨资料串联。':'The sentences you pick from the source are kept here. Go back to the source to check the context; once added to a thread, they can be linked across materials.', // [ glossary 线索+资料 ]
  '开始自测 · {n} 条到期':'Start self-test · {n} due',
  '给第一条来次自测':'Self-test your first fragment',
  '规则：记住了 +3 天再来，还需练 +1 天再来':'Rule: got it → back in 3 days; needs more practice → back in 1 day',
  '继续从资料里拾取':'Keep picking from your materials', // [ glossary 资料 ]
  '已收进知屿。可在课程的「碎片」里看到它。':'Saved to ZhiYu Isle. You can find it under Fragments in the course.', // [ glossary 知屿+课程+碎片 ]
  '保存碎片失败。':'Could not save the fragment.', // [ glossary 碎片 ]
  '我的笔记':'My notes',
  '写下这句话为什么重要，或者它让你想到了什么':'Write down why this sentence matters, or what it makes you think of',
  '标签':'Tags',
  '用逗号分隔，例如：定义，常考':'Separate with commas, e.g. definition, key point',
  '保存':'Save',
  '将删除这句摘录及笔记，并把它从所有线索中移除。原始资料不受影响。':'This excerpt and its note will be deleted, and it will be removed from every thread. Source materials are not affected.', // [ glossary 线索+资料 ]
  '确认删除':'Confirm delete',
  '删除碎片失败。':'Could not delete the fragment.', // [ glossary 碎片 ]
  '选一条线索，把这条碎片接到末尾。':'Pick a thread to append this fragment to the end.', // [ glossary 线索+碎片 ]
  '{n} 条碎片':'{n} fragments', // [ glossary 碎片 ]
  '还没有线索。新建一条，把第一条碎片放进去。':'No threads yet. Create one and put your first fragment in it.', // [ glossary 线索+碎片 ]
  '新建线索并加入':'New thread and add it', // [ glossary 线索 ]
  '已加入线索「{title}」。':'Added to thread "{title}".', // [ glossary 线索 ]
  '加入线索失败。':'Could not add it to the thread.', // [ glossary 线索 ]
  ' · 来自 {n} 门课程':' · from {n} courses', // [ glossary 课程 ]
  ' · {when}更新':' · updated {when}',
  '还有 {n} 条碎片，打开查看全部':'And {n} more fragments — open to view them all', // [ glossary 碎片 ]
  '这条线索还没有碎片。':'This thread has no fragments yet.', // [ glossary 线索+碎片 ]
  '展开全文':'Expand',
  '再辩一场':'Debate again',
  '挑战':'Challenge',
  '观海 · 把散落在不同资料里的碎片，按自己的理解串成一条线。':'Watching the sea · String fragments scattered across different materials into one line of your own understanding.', // [ glossary 资料+碎片 ]
  '打开证据暗房':'Open evidence darkroom', // [ glossary 证据暗房 ]
  '{n} 条线索':'{n} threads', // [ glossary 线索 ]
  '，已收集 {n} 条碎片':', {n} fragments collected', // [ glossary 碎片 ]
  '去资料里拾取':'Pick from your materials', // [ glossary 资料 ]
  '还没有线索':'No threads yet', // [ glossary 线索 ]
  '打开一份资料，划选最打动你的句子；收藏几条之后，再把它们按自己的理解串起来。':'Open a material and highlight the sentences that move you most; once you have collected a few, weave them together in your own words.', // [ glossary 资料 ]
  '去资料里找碎片':'Find fragments in your materials', // [ glossary 资料+碎片 ]

  /* —— fragments.js：线索角色（THREAD_ROLES / roleGuess 数据值保持中文，仅渲染经 t()） —— */
  '定义':'Definition',
  '结论':'Conclusion',
  '支持':'Support',
  '限制':'Limitation',
  '反例':'Counterexample',
  '还缺一个例子——一句具体的，胜过十句抽象的。':'One example is still missing — one concrete sentence beats ten abstract ones.',
  '还缺反例或限制——想想这条主张什么时候会失效。':'A counterexample or limitation is still missing — think about when this claim would stop holding.',

  /* —— fragments.js：线索详情弹窗（主张 / 角色 / 缺口 / 未解决槽 / 动作区） —— */
  '给第 {n} 环标角色':'Label the role of link {n}',
  '候选 {role}？':'Suggest {role}?',
  '本地句式猜测 · 采纳才写入':'Local sentence-pattern guess · only saved if you adopt it',
  '这一环为什么接在上一环后面？':'Why does this link follow the previous one?',
  '与前一条共享词「{term}」——先记着，再改写成你的人话':'Shares the word "{term}" with the previous item — note it for now, then rewrite it in your own words',
  '本地共享词候选 · 采纳才写入':'Local shared-word suggestion · only saved if you adopt it',
  '候选 · 共享词「{term}」，采纳？':'Suggest · shared word "{term}" — adopt?',
  '为什么连？点右侧「改」补一句':'Why the link? Tap Edit on the right to add a line',
  '编辑连线理由':'Edit link reason',
  '改':'Edit',
  '这条线索的主张':'This thread\'s claim', // [ glossary 线索 ]
  '编辑':'Edit',
  '用一句你自己的话，写下这条线想证明什么':'In one sentence of your own, write what this line is trying to prove',
  '保存主张':'Save claim',
  '还没写下主张——点开写一句，说清你相信什么。':'No claim written yet — tap to write a line about what you believe.',
  '挑战这条主张':'Challenge this claim',
  '利维坦用你自己的资料反驳你':'Leviathan argues back using your own materials', // [ glossary 利维坦+资料 ]
  ' · 上次答辩 {when} · {outcome} · 说清 {ok}/{total}':' · Last defence {when} · {outcome} · explained {ok}/{total}',
  '这条线索还没有碎片。点「编辑」从资料里挑几句。':'This thread has no fragments yet. Tap Edit to pick a few from your materials.', // [ glossary 线索+碎片+资料 ]
  '这条线还缺':'Still missing from this thread',
  '空着也正常——缺口是邀请，不是错误。':'Leaving it empty is fine — a gap is an invitation, not a mistake.',
  '还没想明白的':'Still unresolved',
  '删掉这条未解决':'Delete this open question',
  '记一个还没解决的真问题（也可以留空）':'Note a real question that is still unresolved (optional)',
  '记下':'Note it',
  '把这条线打包成可分享的航线卡':'Pack this line into a shareable route card', // [ glossary 航线 ]
  '生成航线卡':'Generate route card', // [ glossary 航线 ]
  '按链序逐环回忆，检验说不说得出':'Recall link by link in order, and test whether you can say it aloud',
  '同一概念在各资料里的说法对照':'Compare how the same concept is described across your materials', // [ glossary 资料 ]
  '从棱镜找对照':'Find comparisons in the prism',

  /* —— fragments.js：线索编辑 / 删除 / 校验 —— */
  '将删除线索「{title}」。其中的碎片会保留，之后仍可重新串联。':'The thread "{title}" will be deleted. Its fragments are kept and can still be linked again later.', // [ glossary 线索+碎片 ]
  '删除线索失败。':'Could not delete the thread.', // [ glossary 线索 ]
  '线索标题':'Thread title', // [ glossary 线索 ]
  '例如：从机会成本到沉没成本':'e.g. From opportunity cost to sunk cost',
  '这条线索想说什么':'What this thread is about', // [ glossary 线索 ]
  '用自己的话写一句串起这些碎片的理由':'Write one line in your own words on why these fragments belong together', // [ glossary 碎片 ]
  '串联顺序':'Link order',
  '挑选碎片':'Pick fragments', // [ glossary 碎片 ]
  '{n} 条可选':'{n} available',
  '保存线索':'Save thread', // [ glossary 线索 ]
  '{n} 条':'{n} items',
  '上移':'Move up',
  '下移':'Move down',
  '移出线索':'Remove from thread', // [ glossary 线索 ]
  '还没有碎片，从下面挑选。':'No fragments yet — pick from the list below.', // [ glossary 碎片 ]
  '还没有碎片。先到原文里拾取一句，再回来创建线索。':'No fragments yet. Pick a sentence from the source first, then come back to create a thread.', // [ glossary 碎片+线索 ]
  '至少挑选一条碎片，再保存线索。':'Pick at least one fragment before saving the thread.', // [ glossary 碎片+线索 ]
  '线索已更新。':'Thread updated.', // [ glossary 线索 ]
  '线索已创建。':'Thread created.', // [ glossary 线索 ]
  '保存线索失败。':'Could not save the thread.', // [ glossary 线索 ]
  '线索不存在。':'Thread not found.', // [ glossary 线索 ]

  /* —— fragments.js：遮词自测与复述（maskSpot 的 reason 数据保持中文，仅展示处 t()） —— */
  '引号内优先':'quoted phrase first',
  '句末关键词命中':'end-of-sentence keyword',
  '最长中文段':'longest Chinese run',
  '{i} / {n} 条 · 记住了 +3 天再来，还需练 +1 天再来':'{i} / {n} · Got it → back in 3 days; needs more practice → back in 1 day',
  '{n} 字':'{n} chars',
  '本机规则遮住 · {reason} · 不联网选词':'Masked by local rules · {reason} · no network word picking',
  '回忆，点开核对':'Recall, then tap to check',
  '想不起来也可以直接点开':'If you cannot remember, just tap to reveal it',
  '{i} / {n} 条 · 核对':'{i} / {n} · Check',
  '记录失败。':'Could not record it.',
  '碎片自测 · 收尾':'Fragment self-test · Wrap-up', // [ glossary 碎片 ]
  '跳过（遮不了）':'Skipped (could not mask)',
  '还需练的明天再来，记住的 3 天后再见。没有打分，只有下次见面的时间。':'Those that need more practice come back tomorrow; the ones you remembered are back in 3 days. No scores here, only the time of your next meeting.',
  '回到碎片':'Back to fragments', // [ glossary 碎片 ]
  '复述本线 · 收尾':'Recite this thread · Wrap-up',
  '整条线过完了。你自己判断：':'You have gone through the whole thread. Your call:',
  '说清了':'Explained it',
  '卡住了':'Got stuck',
  '第 {i} / {n} 环 · 先在心里说，再核对':'Link {i} / {n} · Say it in your head first, then check',
  '下一环':'Next link',
  '复述完了':'Recitation done',
  '（第 {i} 环 · {where}）':' (Link {i} · {where})',

  /* —— core.js/app.js 余量：request/离线读与离线下载·离线队列、原文阅读器（reference/showSource/explainSource）、
     懒加载兜底提示、设置页（profile/dataCopy/dataNote/modelCopy/footerCopy/adminTools/queueCopy/langRow）、
     bootBanner 与启动错误兜底、确认框与校对/下载装载文案。
     本机中文文件名（启动知屿行舟.cmd / 接入模型.cmd）用 {file} 占位保留中文原文，值内无中文；
     `请使用「启动知屿行舟.cmd」打开完整版。` 属 allowlist 保留串（未在此登记）。
     摘录 / 拾为碎片 与 en.sea.js / en.atlas.js 同值，core 恒载故在 core 组再登记一次（始终可用，不依赖页面组）。 —— */
  '连不上本机服务。请双击「{file}」启动，并保持那个黑色窗口开着（关闭窗口服务就停了），然后刷新页面重试。':'Cannot reach the local service. Double-click {file} to start it and keep that black window open (closing the window stops the service), then refresh the page and try again.',
  '该功能离线时不可用，联网后重试。':'This feature is not available offline. Try again once you are online.',
  '服务返回了错误（{status}）。':'The service returned an error ({status}).',
  '服务返回的内容无法解析（{status}）。':'The service returned a response that could not be parsed ({status}).',
  '这份资料的正文尚未缓存，联网打开一次即可离线使用。':'The text of this material is not cached yet. Open it once while online to use it offline.',
  '本考点的题目尚未缓存，联网打开一次即可离线使用。':'The questions for this review point are not cached yet. Open it once while online to use it offline.',
  '正在准备题目…':'Preparing questions…',
  '题目模块暂时无法加载，请检查网络后重试。':'The quiz module could not load. Check your connection and try again.',
  '本轮最长连对 {n} 题':'Longest correct streak this round: {n} questions',
  '当前未连接服务，无法下载离线内容。':'Not connected to the service right now; offline content cannot be downloaded.',
  '离线内容暂时无法下载，请检查网络后重试。':'Offline content cannot be downloaded right now. Check your connection and try again.',
  '游客模式不写离线缓存，请登录后使用。':'Guest mode does not write the offline cache. Sign in to use it.',
  '已缓存本课 {points} 个考点题库、{sources} 份资料正文（约 {kb} KB）；{failed} 项失败，联网后可重试。':'Cached {points} review point question sets and {sources} material texts for this course (about {kb} KB); {failed} items failed and can be retried when online.',
  '离线内容已就绪：{points} 个考点题库、{sources} 份资料正文，约 {kb} KB。断网也能练习。':'Offline content is ready: {points} review point question sets and {sources} material texts, about {kb} KB. You can practice even without a network.',
  '离线队列尚未就绪，请稍后重试。':'The offline queue is not ready yet. Please try again later.',
  '该功能':'This feature',
  '粘贴文本导入':'Paste text to import',
  'AI 答疑':'AI Q&A',
  '导入备份':'Import backup',
  '{feature}离线时不可用，联网后重试。':'Not available offline: {feature}. Try again once you are online.',
  '有 {n} 条记录未同步，联网后会自动补传。':'{n} records have not been synced yet; they will be uploaded automatically once you are online.',
  '知屿行舟-迁移前备份-':'ZhiYu Voyage-pre-migration backup-',
  '刷新最新数据失败：{msg} 当前显示的是上次缓存的内容。':'Failed to refresh the latest data: {msg} Showing the last cached content for now.',
  '刷新最新数据失败，当前显示的是上次缓存的内容。':'Failed to refresh the latest data. Showing the last cached content for now.',
  '请先登录。':'Please sign in first.',
  '服务未能返回工作区数据。':'The service did not return workspace data.',
  '有考点重新练稳了，潮汐为你让路。':'A review point is steady again — the tide makes way for you.',
  '练习记录未能记入离线队列，请重试。':'The practice record could not be saved to the offline queue. Please try again.',
  '查看原文：{name} {page}':'View source: {name} {page}',
  '资料节选':'Material excerpt',
  '原文加载失败，请稍后重试。':'Failed to load the source text. Please try again later.',
  '上一页':'Previous page',
  '下一页':'Next page',
  '示例课原文可以随便读——':'Sample course text is free to read — ',
  '登录后':'after signing in',
  '就能把划选的句子收进知屿。':' you can save highlighted sentences to ZhiYu Isle.',
  '划选一句，或':'Highlight a sentence, or ',
  '双击任意一句':'double-click any sentence',
  '——立刻收进知屿；也可以让助手结合本页上下文解读。':' — save it to ZhiYu Isle right away; you can also ask the assistant to explain it in the context of this page.',
  '解读本页':'Explain this page',
  '导读本页':'Guide me through this page',
  '会把本页文本发送给当前模型，可能产生费用。':'This sends the text of this page to the current model; charges may apply.',
  '当前未接入模型：可查看本页关联考点；接入模型后可用 AI 解读。':'No model is connected right now: you can view the review points linked to this page; connect a model to use AI explanations.',
  '摘录':'Excerpt',
  '解读选段':'Explain selection',
  '拾为碎片':'Pick as fragment',
  '本页关联考点（点开可继续在知屿学习）：':'Review points on this page (open one to keep studying in ZhiYu Isle):',
  '这一页还没有对应的考点。':'This page has no review points yet.',
  '选段解读':'Selection walkthrough',
  '本页解读':'Page walkthrough',
  '已选段':'Passage selected',
  '已选中本页的一段文字，解读会尽量放回本页上下文中。':'A passage on this page is selected; the explanation will be placed in the context of this page as far as possible.',
  '先抓住这一页的主干，再决定哪些地方需要回到原文精读。':'First grasp the main line of this page, then decide where to go back to the source for close reading.',
  '当前未接入模型。':'No model is connected right now.',
  '接入模型后，这里会给出结合原文的解读。':'Once a model is connected, a reading grounded in the source text will appear here.',
  'AI 解读组件尚未加载。':'The AI explanation component has not loaded yet.',
  '正在读取本页并生成解读…':'Reading this page and generating an explanation…',
  'AI 解读只依据本页文本，可能出错，请以原文为准。':'The AI explanation relies only on the text of this page and may be wrong; trust the source text.',
  '解读失败，请稍后重试。':'The explanation failed. Please try again later.',
  '学习助手暂时无法打开，请检查网络后重试。':'The study assistant cannot open right now. Check your network and try again.',
  '学习助手暂时无法打开，请刷新页面后重试。':'The study assistant cannot open right now. Refresh the page and try again.',
  '航线卡暂时无法打开，请检查网络后重试。':'The route card cannot open right now. Check your network and try again.',
  '导入航线暂时无法打开，请检查网络后重试。':'Route import cannot open right now. Check your network and try again.',
  '导入功能暂时无法打开，请刷新页面后重试。':'Import cannot open right now. Refresh the page and try again.',
  '导入功能暂时无法打开，请检查网络后重试。':'Import cannot open right now. Check your network and try again.',
  '备份与分享功能暂时无法打开，请刷新页面后重试。':'Backup and sharing cannot open right now. Refresh the page and try again.',
  '备份与分享功能暂时无法打开，请检查网络后重试。':'Backup and sharing cannot open right now. Check your network and try again.',
  '棱镜暂时无法打开，请检查网络后重试。':'The prism cannot open right now. Check your network and try again.',
  '棱镜暂时无法打开，请刷新页面后重试。':'The prism cannot open right now. Refresh the page and try again.',
  '你的称呼':'Your name',
  '当前为游客模式：只加载示例课程，自测记录留在内存中，刷新后会丢失。登录后可上传自己的资料、保存进度并使用 AI。':'You are in guest mode: only sample courses are loaded, and self-test records stay in memory and are lost on refresh. Sign in to upload your own materials, save progress and use AI.',
  '课程、资料、生成结果和学习记录保存在服务器的个人空间，账户之间相互隔离。换一个浏览器登录同一账户数据仍在。定期导出备份可防止误删。':'Courses, materials, generated results and study records are stored in your personal space on the server, isolated between accounts. Sign in with the same account from another browser and your data is still there. Export backups regularly to guard against accidental deletion.',
  '课程、资料、生成结果和学习记录保存在本机服务（项目 data 文件夹），换一个浏览器访问同一服务数据仍在。定期导出备份可防止误删。':'Courses, materials, generated results and study records are stored in the local service (the project data folder). Opening the same service from another browser still shows your data. Export backups regularly to guard against accidental deletion.',
  '当前处于离线模式：展示的是这台设备上已缓存的真实数据，练习记录先存在本地，联网后自动补传。':'You are in offline mode: showing real data cached on this device; practice records are kept locally first and uploaded automatically once you are online.',
  '当前为临时模式：未连接本机服务，数据只保存在内存中，刷新后会丢失。':'Temporary mode: the local service is not connected, so data lives only in memory and is lost on refresh.',
  '当前为临时模式：未连接服务器，数据只保存在内存中，刷新后会丢失。':'Temporary mode: no server connection, so data lives only in memory and is lost on refresh.',
  '游客模式不会写入服务器，也不需要账户。':'Guest mode never writes to the server and does not need an account.',
  '服务器会按日保留最近几份快照，用于误删恢复；需要回滚时请联系站点管理员。日常仍建议使用“导出备份”。':'The server keeps the latest few daily snapshots for recovery from accidental deletion; contact the site administrator if you need a rollback. Using “Export backup” regularly is still recommended.',
  '每次启动会自动在数据目录的 backups 文件夹保留最近 5 份快照；关闭服务后可用它手动恢复，日常仍建议使用“导出备份”。':'On every start, the latest 5 snapshots are kept automatically in the backups folder of the data directory; after stopping the service you can use them for manual recovery. Using “Export backup” regularly is still recommended.',
  '备份由服务器保留，具体恢复方式请联系站点管理员。':'Backups are kept by the server; contact the site administrator for the exact recovery procedure.',
  '移除示例课及其记录':'Remove sample course and its records',
  '游客模式不调用模型服务。登录后可使用已配置的 AI 生成、答疑与出题。':'Guest mode does not call the model service. Sign in to use the configured AI for generation, Q&A and question writing.',
  '当前配置为 {model}（{provider}）。AI 生成、答疑与出题会把所选资料发送给该服务，可能产生费用；相同资料再次生成会命中缓存，不重复调用。':'Currently configured as {model} ({provider}). AI generation, Q&A and question writing send the selected materials to that service and may incur charges; generating from the same materials again hits the cache and does not call it twice.',
  '当前使用本地整理和检索，不会产生任何模型请求。需要 AI 生成、答疑与出题时，请联系站点管理员在服务器上配置模型；未配置前不影响错题、复习计划与资料检索。':'Local organization and retrieval are in use right now, with no model requests made. To use AI generation, Q&A and question writing, ask the site administrator to configure a model on the server; until then, wrong answers, the study plan and material search all keep working.',
  '当前使用本地整理和检索，不会产生任何模型请求。需要「AI 生成」、AI 答疑与出题时，请先关闭本机服务，再双击项目内的「{file}」。支持 DeepSeek、Ollama 和兼容服务。':'Local organization and retrieval are in use right now, with no model requests made. To use “AI generation”, AI Q&A and question writing, stop the local service first, then double-click {file} in the project folder. Supports DeepSeek, Ollama and compatible services.',
  '当前使用本地整理和检索，不会产生任何模型请求。':'Local organization and retrieval are in use right now, with no model requests made.',
  '游客模式，示例数据仅供体验。':'Guest mode — sample data is for trying things out only.',
  '数据保存在服务器个人空间，资料默认私有，无广告。':'Data is stored in your personal space on the server; materials are private by default, with no ads.',
  '数据保存在本机服务，资料默认私有，无广告，无需注册。':'Data is stored in the local service; materials are private by default, with no ads and no sign-up.',
  '站点管理':'Site administration',
  '离线时不可用管理后台，联网后重试。':'The admin console is not available offline. Try again once you are online.',
  '打开管理后台':'Open the admin console',
  '离线同步队列':'Offline sync queue',
  '有 {n} 条记录待同步，联网后会自动补传。':'{n} records are waiting to sync; they will be uploaded automatically once you are online.',
  '没有待同步的记录。':'No records waiting to sync.',
  ' 其中 {n} 条补传被服务器拒绝，需要你处理：':' Of these, {n} uploads were rejected by the server and need your attention:',
  '语言 · Language':'Language',
  '界面语言 / Interface language':'Interface language',
  '切换语言将刷新页面；未翻译的部分保持中文。':'Switching language reloads the page; untranslated parts stay in Chinese.',
  '个人数据':'Personal data',
  '模型接入':'Model access',
  '知屿行舟 Web':'ZhiYu Voyage Web',
  '重试连接':'Reconnect',
  '页面资源加载失败：{err}。请检查本机服务连接后重试。':'Page resources failed to load: {err}. Check the local service connection and try again.',
  '页面资源加载失败：{err}。请检查网络连接后重试。':'Page resources failed to load: {err}. Check your network connection and try again.',
  '离线模式：正在使用已缓存的 {n} 门课程，练习记录将联网后自动补传。':'Offline mode: using {n} cached courses; practice records will be uploaded automatically once you are online.',
  '未连接本机服务，当前为临时模式，刷新后数据不会保留。请使用「{file}」打开。':'The local service is not connected — temporary mode; data is lost on refresh. Open the app with {file}.',
  '页面资源加载失败。':'Page resources failed to load.',
  '将移除「{name}」及全部资料和学习记录。删除后只能通过此前的备份恢复。':'This will remove “{name}” and all its materials and study records. After deletion you can only recover from an earlier backup.',
  '将移除示例课程、添加到示例课的资料及其学习记录。原始示例可从观澜重新添加。':'This will remove the sample course, the materials added to that sample course, and their study records. The original sample can be added again from the Shelf.',
  '确认移除':'Confirm removal',
  '校对内容加载失败，请稍后重试。':'Failed to load the proofreading content. Please try again later.',
  '正在准备校对内容…':'Preparing proofreading content…',
  '正在下载离线内容…':'Downloading offline content…',
  '丢弃这条记录':'Discard this record',
  '丢弃后这条记录将从本机永久删除，不会补传到服务器，也无法恢复。':'Once discarded, this record is permanently deleted from this device, will not be uploaded to the server, and cannot be recovered.',
  '确认丢弃':'Confirm discard',
  '课程、资料、错题和页面':'Courses, materials, wrong answers and pages',
  '用出题来检验记忆':'Test what you remember by generating questions',
  '直接把讲义或笔记贴进来':'Paste handouts or notes straight in',
  '讲解、答疑、出题':'Explain, answer and generate questions',
  '把知屿行舟装进手机':'Install ZhiYu Voyage on Android',
  '浅色 / 深色':'Light / Dark',
  '导出课程包，管理账户':'Export course packs and manage your account',
  '保存你的资料和错题':'Save your materials and wrong answers',
  '循证 · 科学方法':'Evidence-based · scientific methods',
  '账户':'Account',
  '示例预览':'Sample preview',
  '你还没有自己的错题：上面 {n} 道来自示例课程，{tail}':'You have no wrong answers of your own: the {n} above are from sample courses. {tail}',
  '登录后会自动收进这里。':'Once you sign in, they will be collected here automatically.',
  '做错后会自动收进这里。':'Missed ones will be collected here automatically.',
});

/* 后端中文错误映射表（i18n-batch2 D1；只在 en 态 request() 命中时替换）。
   键照 java/ 的 Problem/Controller 定稿原句逐字收集；带 {used}/{limit} 的键由 core.js 做占位匹配。
   后端改字面 => 映射失效并回落原文，绝不空白/乱译。 */
var ERR_MAP={
  '请先登录。':'Please sign in first.',
  '用户名或密码不正确。':'Invalid username or password.',
  '用户名或备用码不正确。':'Invalid username or backup code.',
  '该用户名已被占用。':'That username is already taken.',
  '用户名需为 2–24 个字符。':'Username must be 2–24 characters.',
  '用户名不能包含控制字符。':'Username cannot contain control characters.',
  '密码至少 8 个字符。':'Password must be at least 8 characters.',
  '密码过长（最多 256 个字符）。':'Password is too long (maximum 256 characters).',
  '密码不能包含控制字符。':'Password cannot contain control characters.',
  '操作太频繁，请稍后再试。':'Too many attempts. Please try again later.',
  '操作太频繁，请一分钟后再试。':'Too many attempts. Please try again in a minute.',
  '重置链接无效或已过期，请重新申请。':'This reset link is invalid or has expired. Please request a new one.',
  '重置链接无效或已过期。':'This reset link is invalid or has expired.',
  '邮件找回尚未开通，请改用备用码找回。':'Email recovery is not enabled. Use a backup code instead.',
  '请填写用户名、备用码和新密码。':'Please enter your username, backup code and new password.',
  '请填写用户名和密码。':'Please enter your username and password.',
  '该账号已被停用，请联系站点管理员。':'This account is disabled. Contact the site administrator.',
  '账户不存在。':'Account not found.',
  '邮箱格式不正确。':'That email address is not valid.',
  '绑定邮箱失败。':'Could not bind the recovery email.',
  '当前任务较多，请稍后再试。':'The service is busy right now. Please try again later.',
  '模型请求过于频繁，请稍后重试。':'The model is receiving too many requests. Please try again later.',
  '账户存储空间已满，已用 {used} MB / 上限 {limit} MB，请先删除不需要的课程或资料后重试。':'Storage is full: {used} MB used of {limit} MB. Delete courses or materials you no longer need and try again.',
};
