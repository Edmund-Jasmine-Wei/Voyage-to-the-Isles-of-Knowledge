# Spec Delta

## MODIFIED Requirements

### Requirement: REST API 行为契约
服务 SHALL 提供与现有实现逐一对应的路由与 JSON 结构；错误 MUST 使用状态码 + `{"error": 中文说明}` 格式；未知字段 MUST 被服务端丢弃（白名单重建）。本契约允许增量扩展：新增路由或查询参数 MUST NOT 改变既有路由的默认形态。未捕获异常的兜底错误消息 SHALL 为不绑定部署形态的版本中性表述（不得要求云端用户"重启本机服务"），指路补充由前端按运行形态分版呈现；配额 403 响应 SHOULD 携带上限与已用量数字以支持用户行动。

#### Scenario: 路由逐一对应
- **WHEN** 客户端调用 `/api/status`、`/api/workspace`、`/api/profile`、课程 CRUD、`/api/courses/{id}/sources`、`/api/courses/{id}/review`、`/api/points/{id}`、`/api/courses/{id}/generate`、`/api/courses/{id}/generation`、`/api/generation/{job_id}/cancel`、`/api/courses/{id}/generation/rollback`、`/api/backup`、`/api/backup/import`、`/api/migrate`、`/api/parse`、`/api/ai`
- **THEN** 每个路由的方法、响应 JSON 形状与错误语义均与 Python 实现一致（新增的摘要形态与文本路由属增量扩展，由各自需求定义，不在对等清单内）

#### Scenario: 前端零改动可用
- **WHEN** 用现有 `public/` 前端连接 Java 后端完成「导入 → 练习 → 备份导出」全流程
- **THEN** 无需修改任何前端代码，所有页面行为与连接 Python 后端时一致

#### Scenario: 非法字段被丢弃
- **WHEN** 客户端提交的课程/考点 JSON 含契约外字段
- **THEN** 存储与响应中均不出现这些字段，且不报错

#### Scenario: 新增形态不改默认形态
- **WHEN** `/api/workspace` 不带任何查询参数被调用
- **THEN** 响应仍为拆分前的全量形态，字段、语义与错误行为完全不变

#### Scenario: 云端 500 不再指错机器
- **WHEN** 云端账户版请求触发未捕获异常
- **THEN** 返回的中性文案不含"本机"字样，前端按 localRuntime() 自行补充指引

#### Scenario: 配额满报数字
- **WHEN** 写操作触发配额 403
- **THEN** 消息含上限与已用容量（MB），用户知道该删什么量级的东西
