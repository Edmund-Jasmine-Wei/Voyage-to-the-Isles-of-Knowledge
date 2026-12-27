# Tasks: milestone-streak

## 组 1 · 后端

- [x] 1.1 `schema.sql` 加 `milestones(key TEXT PRIMARY KEY, ref_id TEXT, at_ms INTEGER)`（IF NOT EXISTS，随 Store.init 落全部存量库）；`Store.workspace()` 载荷加 `milestones` 对象（三键→{day,ts}，未达成不出现；summary 同样带）
- [x] 1.2 三判定钩子（全部 INSERT OR IGNORE，既有事务内）：addDebate→`first-court-win`（outcome∈{胜,险胜}）与 `first-thread-close`（claim非空∧成员≥1∧debates≥1）；updateThread/createThread→再判 close；recordReview→`first-revival`（本次 ok 且答对前 R<0.6，Java 复刻 tide.js ebb 公式，剔除示例课）
- [x] 1.3 Store.init 空表时一次性回填（胜诉/闭环 SQL MIN 扫描 + attempts 逐日重放首个前沉后对；示例课剔除；静默不弹；过重则复活降级为"启用日起算"并在代码注释记录）
- [x] 1.4 Java 测试：首次唯一性（重复胜诉不改 at_ms）、同 opId 重放免疫、险胜计入休庭不计、R≥0.6 答对不算复活、示例课三键全免疫、回填后实时判定不重复、投影形状（新套件 MilestoneStoreTest / MilestoneRoutesTest）

## 组 2 · 前端

- [x] 2.1 core.js：`announceMilestone(kind,msg)`（state.milestones 真值门 + `zhiyu.ms.<accountKey>.<kind>` 抑制键，账户隔离）；boot/refresh/回填路径零调用点（代码注释+测试钉死）
- [x] 2.2 debate.js：判决保存成功回调处合并触发 close/win 到既有那句 notify（一条消息说清判决+里程碑，不双弹）
- [x] 2.3 mark 成功后（apiWrite resolve 携带新服务端投影字段时）检测 first-revival 首次出现→单条 toast"有考点重新练稳了"；前端不做 R 计算（真值全在服务端）
- [x] 2.4 weekly.js：`computeMilestones(state)` 纯推导 + `weeklyPageHtml`「航程里程碑」段（三键全空整段撤下；日期复用 wkMD 格式化；旧后端无字段=空态）
- [x] 2.5 连对链：core.js `longestOkRun(results)` 纯函数；practice summaryView/cdEnd/practice-room 结算/罗盘结算 展示"本轮最长连对 N 题"（未作答算断点；与服务端复习连对措辞分称）
- [x] 2.6 sw.js CACHE 滚 v7（本轮动了 public 壳文件）

## 组 3 · 测试

- [x] 3.1 weekly.test：computeMilestones 夹具（胜/险胜均计、休庭待考与示例剔除、全 null 空段撤下、回填 marks 与投影取更早）
- [x] 3.2 court 或新 test：announceMilestone 只弹一次/抑制键账户隔离/boot 不弹（捕获 notify）
- [x] 3.3 quiz.test：longestOkRun（全对=题数/中间断取最长段/未作答算断/对错对错=1）+ 收束 HTML 含数字；node 全绿
- [x] 3.4 mvn 全绿；openspec validate --strict 过

## 组 4 · 文档与上线

> 实施实况（12-27）：双对抗评审 13 发现（must-fix 1：备份还原丢首胜→exportBackup 携 milestones+校验白名单；should-fix：日期形答案误报/未来日自造/双击漏弹/旧后端每题回取放大——全修+钉桩测试）；mvn 194→node 161→validate 协调者亲跑复验。Dockerfile 钉 TZ=Asia/Shanghai（BE-5 移交项）。

> 部署实况（12-27 傍晚，用户点名批准）：干净树 @6d14292 打 jar 37,562,147B 上云（回滚点 zhiyu.jar.pre-milestone / public.pre-ms.tgz）；服务器系统时区本就是 Asia/Shanghai，day 口径无虞。公网验：milestones 投影 {} 且 summary≡全量、ts 合法——经逐租户库盘点系真值（owner 唯一判决"休庭待考"不该有胜诉回填，宁缺毋滥在现网第一跳就守住了）；其余账户里程碑表随各自下次访问自动落地（惰性架构既定）。前端同版：sw v7/longestOkRun/航程里程碑段公网实见，healthz 绿。

- [x] 4.1 positive-feedback-plan.md 修正两处事实（verdict→outcome 枚举；reclaimed 恒 null 表述）；第三波两行状态更新
- [x] 4.2 部署：后端先上（公网验投影 milestones 字段+回填生效）→ 前端同版 → 手机看收束页连对数字与 weekly 里程碑段
- [ ] 4.3 归档同步 progress-milestones 新主规格 + active-recall 增补
