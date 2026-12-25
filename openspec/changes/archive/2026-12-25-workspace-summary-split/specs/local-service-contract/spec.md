# Spec Delta

## MODIFIED Requirements

### Requirement: REST API 行为契约
服务 SHALL 提供与现有实现逐一对应的路由与 JSON 结构；错误 MUST 使用状态码 + `{"error": 中文说明}` 格式；未知字段 MUST 被服务端丢弃（白名单重建）。本契约允许增量扩展：新增路由或查询参数 MUST NOT 改变既有路由的默认形态。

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

## ADDED Requirements

### Requirement: 首屏工作区摘要形态
`GET /api/workspace` SHALL 支持 `?summary=1`：`sources` 只保留 `id/name/type` 与每页的 `label` 及页数（不含页面正文）；`points` 不含 `body` 与 `explanation`；顶层字段、`fragments`、`threads` 与全量形态一致。页面首屏启动 SHALL 采用摘要形态而非全量形态。

#### Scenario: 摘要字段裁剪
- **WHEN** 客户端请求 `GET /api/workspace?summary=1`
- **THEN** 响应中不出现任何 `pages[].text` 与 `points.body/explanation`，而课程与考点清单、页面 `label`、练习进度、碎片与线索数据与全量形态一致

#### Scenario: 全量形态仍是默认
- **WHEN** 客户端请求 `GET /api/workspace` 未带 `summary` 参数
- **THEN** 返回全量内容，既有调用方（含 Python 对等验收）无需感知本次扩展

#### Scenario: 备份不受摘要影响
- **WHEN** 摘要形态上线后用户导出 v2 备份
- **THEN** 备份文件仍含全量资料原文与考点正文，导入该备份不丢失任何文本

#### Scenario: 首屏不再全量拉文本
- **WHEN** 用户打开页面且已导入大体量资料
- **THEN** 首屏仅以摘要形态拉取工作区；未打开任何资料原文前，不产生该资料正文的网络请求

### Requirement: 资料原文按需取与条件复用
服务 SHALL 提供 `GET /api/courses/{id}/sources/{sid}/text`，按 `from`/`count` 分页参数（`from` 为 0 起始页下标，`count` 为页数）返回该资料部分或全部 `pages`（含 `label` 与 `text`）。响应 MUST 携带内容强 ETag，`If-None-Match` 命中时 MUST 返回 304 且无正文；该路由的 `Cache-Control` SHALL 为 `no-cache`（必须回源校验），其余 `/api/*` 保持 `no-store`。课程或资料不存在时 MUST 返回 404 与中文错误。

#### Scenario: 单份资料全量取文
- **WHEN** 客户端调用 `GET /api/courses/{id}/sources/{sid}/text` 且不带分页参数
- **THEN** 返回该资料全部页（`label` + `text`）与强 ETag

#### Scenario: 分页取文
- **WHEN** 客户端带 `from=2&count=3` 请求文本路由
- **THEN** 只返回第 3 至第 5 页的文本，响应结构不变

#### Scenario: 非法分页参数 400
- **WHEN** `from` 或 `count` 不是非负整数
- **THEN** 返回 400 与 `{"error": 中文说明}`，不返回正文

#### Scenario: 条件复用 304
- **WHEN** 请求携带 `If-None-Match` 且与当前内容 ETag 一致
- **THEN** 服务返回 304 且不发送正文

#### Scenario: 内容变化 ETag 随之变化
- **WHEN** 某资料的内容被重写后（如未来的资料编辑能力）再次请求文本路由
- **THEN** ETag 与新内容一致，旧的 `If-None-Match` 不再命中

#### Scenario: 未知资源 404
- **WHEN** 请求中的课程 id 或资料 id 不存在
- **THEN** 返回 404 与 `{"error": 中文说明}`，服务不受影响
