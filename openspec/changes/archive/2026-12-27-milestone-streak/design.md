# Design

## Context

三路调研（事件源/连对通路/呈现持久化）关键结论：三里程碑事件都能从既有服务端表判定（threads.claim+thread_fragments+debates.outcome / attempts 逐日 history），无需新写端点。库中 `debates.outcome` 枚举为 {胜,险胜,休庭待考}（不是规划文档误写的 verdict）；`weekly.reclaimed` 现恒 null 不可复用为"复活"算法；服务端 `track.streak` 是"每考点跨轮"计数，与"本轮最长连对"是两个口径不可混。localStorage 因内核壳与 www PWA 是两套 origin、清存储即复活旧庆祝，只能当本机抑制层不能当真值。

## Goals / Non-Goals

**Goals:**
- 三事件服务端幂等记录 + 进 workspace 投影 + 上线回填老账户
- 前端现场一次性见证 + 每周航迹页回看，克制不轰炸
- 本轮最长连对纯前端展示
- 与 offline-mode 协议（outbox 白名单/X-Op-Id/快照）零冲突

**Non-Goals:**
- 不做成就系统/徽章墙/等级、不做连续打卡、不做"宇宙第一"式夸张
- 不新增独立里程碑写端点（全搭既有事务的车）
- 连对链不落库、不做历史最长（留 round_id 痕迹方案给未来）
- 不改 debates/threads/point_progress 既有列语义

## Decisions

### D1 真值在服务端，localStorage 仅抑制层
新表 `milestones(key TEXT PRIMARY KEY, ref_id TEXT, at_ms INTEGER)`（每账户库，schema.sql `CREATE TABLE IF NOT EXISTS`，Store.init 每次启动跑→存量库自动落地，零迁移）。三键判定全部服务端 SQL 可查，杜绝跨端/清存储虚报。前端 localStorage 键 `zhiyu.ms.<accountKey>.<kind>` 仅决定"本机这一次要不要弹 toast"。

### D2 三个判定挂既有事务，不新增端点
- **first-court-win**：`addDebate` 事务内，若 outcome∈{胜,险胜} 则 `INSERT OR IGNORE first-court-win`。
- **first-thread-close**：`addDebate` 与 `updateThread` 事务内都判（覆盖"先判决后补主张"与反向）：`SELECT` 该线程 claim 非空 ∧ thread_fragments≥1 ∧ 该线程 debates≥1 → INSERT OR IGNORE。
- **first-revival**：`recordReview` 事务内，本次 ok=true 且答对前该点 R<0.6 → INSERT OR IGNORE。R 由 point_progress 现有字段推（与 tide.js ebb 同式，Java 侧等价实现并单测对齐）。
全部 INSERT OR IGNORE → op_ledger 超期二次执行、并发、反复开庭天然免疫。

### D3 复活口径收紧为 R<0.6
调研 A（事件时）：mark 前用旧 track 跑 ebb 口径判 wasSunk，Java 侧 recordReview 内用 point_progress 的 last/next/day 复刻 ebb，前置 R_before<0.6（排除"仅到期"）才算沉——避免"点捞→答对=复活"的廉价自造。

### D4 workspace 投影带 milestones
`Store.workspace()` 载荷加 `milestones` 对象（三键→{day,ts}，未达成不出现）。summary 与非 summary 都带（数据量极小）。离线快照 mirrorGet 已镜像 summary→离线可回看。

### D5 上线回填（幂等，静默）
Store.init 建表后，若 milestones 表为空，跑一次回填：
- first-court-win：`SELECT MIN(created) FROM debates WHERE outcome IN('胜','险胜')`
- first-thread-close：join threads/thread_fragments/debates 找最早满足闭环谓词的线程与时刻
- first-revival：对每 point 按 day 升序重放 attempts 复刻 ebb 找首个"前沉后对"
写入即真值，**不产 toast**。之后实时判定继续 INSERT OR IGNORE。示例课通过 course.sample 标记在 SQL join 里剔除。

### D6 连对链纯前端
`core.js` 加纯函数 `longestOkRun(results)`（扫 ok 取最长连续 true 段）。五收束出口各加一行：practice summaryView、cdEnd endcard、practice-room renderSummary、罗盘结算、（wrong 室视语义定）。不落库、不动 review 载荷。措辞钉死"本轮最长连对 N 题"。

### D7 前端呈现复用 notify + weekly 段
- announceMilestone(kind,msg)：查 `state.milestones[kind]` 存在（服务端真值）且本机抑制键未置 → notify + 置抑制键。触发点：debate 判决保存成功回调（闭环/胜诉，合并进判决那句）、mark 答对后 state.milestones 新出现 first-revival（tide 浮出带首次非空时）。boot/回填/投影刷新路径**绝不调用**。
- `weeklyPageHtml` 新增「航程里程碑」段（复用 wkMD/日期格式化），三键全空整段撤下；示例课用 wkRealCourses 同款剔除。
- sw CACHE 随本次 public 改动滚号（v6→v7）。

## Risks / Trade-offs

- **Java 侧复刻 ebb 与前端 tide.js 双实现漂移**：里程碑复活口径若两端口径不一致会前后矛盾。缓解：Java 单测用与 tide.test 相同的时间序列夹具断言 R 值对齐；或 first-revival 判定完全交给回填+服务端 SQL（不让前端算），前端只读 state.milestones 呈现——采纳后者：判定与去重全在服务端，前端零口径逻辑，天然一致。
- **回填 SQL 复杂度**：闭环/复活历史重放回填是页面级一次性成本，个人库 attempts 量级小可接受；过慢则 D5 复活回填可降级为"只回填胜诉/闭环，复活从启用日起算"（记入 tasks 备选）。
- **险胜算不算"胜诉"**：规划写"庭上胜诉"。决策取 outcome∈{胜,险胜}（险胜也是把利维坦打空、只是自己也碎过贝）；若产品想更纯可收窄为仅"胜"，改一处枚举即可。
- **多端 toast 抑制独立**：A 手机弹过、B 手机首次打开仍会各弹一次（抑制键是本机 localStorage）——可接受（各自"首次见证"），服务端只有一行不影响档案。
- **first-thread-close 可被回退**（409 用我的覆盖 claim 回空）：里程碑一旦 INSERT 不因后续回退删除（"历史发生过"语义），符合克制与真实。
- **示例课/游客**：D2/D5 SQL join 剔 sample；游客态 volatile 不写库天然不触发。

## Migration Plan

1. 后端先行（独立可上）：建表+三判定+投影+回填。旧前端读不到 milestones 字段无害（不显示）。
2. 前端后上：weekly 里程碑段 + announceMilestone + 连对链。对旧后端（无 milestones 字段）优雅降级为"无里程碑可展"。
3. 回滚：前端回退=换 public；后端回退=换 jar，milestones 表闲置无害。单向可退。
4. 文档：修正 positive-feedback-plan.md 的 verdict→outcome 与 reclaimed 复用两处口径；本变更 specs 进主规格。

## Open Questions

- wrong 室（补帆坞）"首答连过"要不要纳入本轮最长连对（语义是否算"一轮"）——实施时按 practice-room 现有结构定，倾向纳入。
- first-revival 回填若实测偏慢，是否长期采用"复活从启用日起算"降级——上线看数据。
