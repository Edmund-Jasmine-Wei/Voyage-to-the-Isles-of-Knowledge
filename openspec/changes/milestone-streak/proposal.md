# Proposal

## Why

正反馈第三波（规划 docs/positive-feedback-plan.md 排期项）：前两级"浮出水面/每周航迹"解决的是"被看见"，还缺"值得记住的时刻"——用户第一次把线索走成闭环、第一次在庭上把利维坦打到零触手、第一次把将沉的考点捞回来，这些**真实发生过却无声滑走**的时刻值得被轻地标记一次。同时练习收束页缺一个不施加压力的成就感数字（本轮最长连对）。三路调研已确认：三事件全部可从既有数据判定（threads.claim+thread_fragments+debates.outcome / attempts 逐日序列），连对链纯前端派生即可，零新写端点。

## What Changes

- 新增 **milestones 服务端真值表**（每账户库，schema.sql 建表，Store.init 自动落地存量库，零手工迁移）：`milestones(key, ref_id, at_ms)` 三键——`first-thread-close` / `first-court-win` / `first-revival`。在 **addDebate / createThread/updateThread / recordReview 三个既有事务内** INSERT OR IGNORE 判定写入，**不新增任何写端点**（离线 outbox/X-Op-Id/409 一概不动）。
- `/api/workspace` 投影（含 summary）新增 `milestones` 字段（三键的日期），前端离线快照天然带得走。
- **上线回填**：Store 启动时对老库做一次幂等回填扫描（debates MIN(created) where outcome='胜'、threads 闭环谓词、attempts 全量重放首个"前沉后对"），老用户的里程碑第一天就真实完整——回填只写表不弹 toast。
- **前端呈现（克制红线）**：事件发生的现场一次性 toast（闭环/胜诉合并进既有判决/保存文案；复活在 mark 答对且服务端首次落 first-revival 时单条），每账户每键每设备至多一次（localStorage 仅作本机抑制层）；`#weekly` 每周航迹页新增「航程里程碑」段回看，全空整段撤下；示例课一律剔除；boot/回填绝不弹。
- **连对链（纯前端，不落库）**：`longestOkRun(results)` 纯函数 + 五个收束出口（主练习 summary/卡片、限时组卷 endcard、三室 summary、罗盘结算）展示"本轮最长连对 N 题"；与服务端跨轮 `track.streak` 严格分称；无评价、无罚断话术、无徽章动效。
- **复活口径收紧**：`R_before < 0.6`（真遗忘风险）才算"沉"，排除"仅到期"的按时复习；文案如实"重新练稳"，不喊"从遗忘中夺回"。
- 修正规划文档两处事实错误：debates 无 `verdict` 列（真名 `outcome`，枚举 胜/险胜/休庭待考）；weekly `reclaimed` 恒 null 无可复用算法。

## Capabilities

### New Capabilities
- `progress-milestones`: 三个真实首次事件的判定、服务端去重与回填、投影、克制的现场见证与档案回看。

### Modified Capabilities
- `active-recall`: 练习收束面新增"本轮最长连对"事实展示（只记录不评价，与服务端复习连对计数分称）。

## Impact

- **后端**：`Store.java`（milestones 表读写 + 三事务钩子 + 启动回填 + workspace 投影）、`schema.sql`（建表）、Java 测试（判定谓词/幂等 IGNORE/回填/示例课剔除/险胜不算胜）。
- **前端**：`weekly.js`（里程碑段+computeMilestones）、`core.js`（announceMilestone+抑制键，账户隔离命名）、`debate.js`（判决文案合并）、`mark 路径`（复活检测，R<0.6 口径）、`practice.js/practice-room.js/sea.js`（连对链展示）、测试三件（weekly.test/court 捕获/offline 兼容零改动证明）。
- **部署**：jar+public 同版（既有铁律）；milestones 表由 schema.sql 自动落进全部存量库，无迁移窗口。
- **不动**：outbox 白名单、X-Op-Id 协议、sw 清单（改 public 文件照常滚 CACHE 号）、示例课数据、路线卡。
