# progress-milestones Specification


## Purpose
在用户真正达成"首次线索闭环 / 首次庭上胜诉 / 首次考点复活"三个时刻时，服务端以幂等方式记录为账户里程碑并纳入工作区投影，前端仅在事件发生的现场做一次克制的见证（一条 toast + 每周航迹页回看），不制造连续打卡压力、不虚报、不重复轰炸。

## Requirements

### Requirement: 里程碑服务端真值与幂等
每个账户库 SHALL 持有 `milestones(key, ref_id, at_ms)` 表，键固定为 `first-thread-close`、`first-court-win`、`first-revival` 三种。写入 MUST 发生在 `POST /api/threads/{id}/debates`、线程的创建/更新、`POST /api/courses/{id}/review` 三类既有事务内部，以 INSERT OR IGNORE 完成——同一键重复请求 MUST NOT 产生第二行、MUST NOT 覆盖首次的 `at_ms`。系统 MUST NOT 为此新增任何独立写端点。示例课（sample）与游客态数据 MUST NOT 触发或写入里程碑。

#### Scenario: 首次胜诉只记一次
- **WHEN** 用户第一次存入 `outcome` 为「胜」或「险胜」的判决书，随后又多次胜诉
- **THEN** `milestones` 仅在首次那一笔事务里写入 `first-court-win` 一行，`at_ms` 固定为首次时刻，后续胜诉不新增、不改写该键

#### Scenario: 并发重放不产生重复
- **WHEN** 同一操作因网络重试或 op_ledger 超期被服务端二次执行
- **THEN** INSERT OR IGNORE 保证该里程碑键至多一行，去重强度不受重放影响

### Requirement: 三事件的判定谓词
`first-thread-close` SHALL 在线索同时满足"有主张、≥1 个有效碎片成员、≥1 份判决书留档"时成立（任一时刻由后补字段触发亦可）。`first-court-win` SHALL 在存入的判决 `outcome ∈ {胜, 险胜}` 时成立；「休庭待考」MUST NOT 计入胜诉。`first-revival` SHALL 在 `mark()` 记为答对、且该考点答对前处于"真沉没"（保持率 R < 0.6，而非仅到期）时成立——按时复习 MUST NOT 误报为复活。三事件 MUST NOT 采信示例课与复述自评。

#### Scenario: 险胜算胜诉休庭不算
- **WHEN** 判决书 outcome 分别为「险胜」与「休庭待考」被留档
- **THEN** 「险胜」那次触发 `first-court-win`（若尚未有）；「休庭待考」不触发胜诉里程碑

#### Scenario: 按时复习不算复活
- **WHEN** 一个保持率仍 ≥0.6、仅因到期的考点被复习答对
- **THEN** 不写入 `first-revival`；只有答对前 R<0.6 的考点答对才成立

#### Scenario: 示例课不骗里程碑
- **WHEN** 用户在示例课程里走完闭环/胜诉/复活流程
- **THEN** 三键均不因示例课写入

### Requirement: 里程碑进工作区投影
`GET /api/workspace`（含 `?summary=1` 形态）SHALL 返回 `milestones` 对象，携带已达成键与其首次时刻（`at_ms`），未达成的键不出现或值为空。前端离线快照 MUST 能带得走该字段，使离线态仍能回看已达成里程碑（现场 toast 除外）。

#### Scenario: 首屏带出已达成里程碑
- **WHEN** 账户已达成 `first-thread-close` 后请求工作区
- **THEN** 响应 `milestones.first-thread-close` 含其首次日期，客户端无需额外请求

### Requirement: 上线回填老账户
系统 SHALL 在服务端首次为某账户库启用里程碑能力时，对该库存量数据做一次幂等回填（扫描既有 threads/debates 的 `outcome` 与 attempts 逐日序列），把历史上**确实发生过**的三事件写入 `milestones`，`at_ms` 取历史首次时刻。回填 MUST NOT 触发任何 toast，且与后续实时写入共用 INSERT OR IGNORE 保证不重复。

#### Scenario: 老用户首次开新页见完整档案
- **WHEN** 一个升级前早已胜诉过的账户在启用里程碑后打开每周航迹页
- **THEN** 「航程里程碑」段如实显示其首次胜诉（日期为历史真值），且这次打开不弹"首次胜诉"toast

### Requirement: 克制的现场见证与档案回看
每个里程碑在其**事件发生的现场**至多触发一次全局 toast（复用既有单条通知组件），同一账户同一键在同一设备 MUST NOT 重复弹（本机抑制层记录，与账户身份隔离）；boot 加载、投影刷新、回填 MUST NOT 弹。`#weekly` 每周航迹页 SHALL 新增「航程里程碑」段回看三事件日期，全部未达成时该段整体不出现（宁缺毋滥）；复活文案 MUST 用"重新练稳"一类如实措辞，不得夸称"从遗忘中夺回"或声称"宇宙第一"。

#### Scenario: 每键每设备只弹一次
- **WHEN** 用户达成 first-revival 后当天又触发一次同类答对
- **THEN** 只有首次那一笔弹 toast，之后不再弹（服务端也只有一行，本机抑制层再兜一层）

#### Scenario: 全空时档案段撤下
- **WHEN** 一个全新账户尚未达成任何里程碑
- **THEN** 每周航迹页不出现「航程里程碑」空壳段
