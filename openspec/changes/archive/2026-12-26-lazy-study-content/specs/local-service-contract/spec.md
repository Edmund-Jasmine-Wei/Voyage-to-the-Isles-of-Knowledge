# Spec Delta

## MODIFIED Requirements

### Requirement: 首屏工作区摘要形态
`GET /api/workspace` SHALL 支持 `?summary=1`：`sources` 只保留 `id/name/type` 与每页的 `label` 及页数（不含页面正文）；`points` 不含 `body`、`explanation`、`questions` 与 `flashcards`（`quote` 与进度字段保留）；顶层字段、`fragments`、`threads` 与全量形态一致。页面首屏启动 SHALL 采用摘要形态而非全量形态。

#### Scenario: 摘要字段裁剪
- **WHEN** 客户端请求 `GET /api/workspace?summary=1`
- **THEN** 响应中不出现任何 `pages[].text`、`points.body/explanation/questions/flashcards`，而课程与考点清单、页面 `label`、`quote`、练习进度、碎片与线索数据与全量形态一致

#### Scenario: 全量形态仍是默认
- **WHEN** 客户端请求 `GET /api/workspace` 未带 `summary` 参数
- **THEN** 返回全量内容，既有调用方（含备份导出）无需感知本次扩展

#### Scenario: 备份不受摘要影响
- **WHEN** 摘要形态上线后用户导出 v2 备份
- **THEN** 备份文件仍含全量资料原文、考点正文、题目与闪卡，导入不丢失任何内容

#### Scenario: 首屏不再全量拉文本
- **WHEN** 用户打开页面且已导入大体量资料
- **THEN** 首屏仅以摘要形态拉取工作区；未打开任何资料原文前，不产生该资料正文的网络请求

### Requirement: 资料原文按需取与条件复用
服务 SHALL 提供 `GET /api/courses/{id}/sources/{sid}/text`（分页取资料正文）与 `GET /api/courses/{id}/points/{pid}/study`（返回该考点的 `questions` 与 `flashcards`）。两者响应 MUST 携带内容强 ETag，`If-None-Match` 命中时 MUST 返回 304 且无正文；两者的 `Cache-Control` SHALL 为 `no-cache`（必须回源校验），其余 `/api/*` 保持 `no-store`。目标不存在时 MUST 返回 404 与中文错误。

#### Scenario: 单份资料全量取文
- **WHEN** 客户端调用 `GET /api/courses/{id}/sources/{sid}/text` 且不带分页参数
- **THEN** 返回该资料全部页（`label` + `text`）与强 ETag

#### Scenario: 分页取文
- **WHEN** 客户端带 `from=2&count=3` 请求文本路由
- **THEN** 只返回第 3 至第 5 页的文本，响应结构不变

#### Scenario: 考点学习内容按需取
- **WHEN** 客户端调用 `GET /api/courses/{id}/points/{pid}/study`
- **THEN** 返回该考点的 `questions` 与 `flashcards` 数组（与全量形态逐字段一致）与强 ETag；考点不属于该课程或不存在时 404

#### Scenario: 非法分页参数 400
- **WHEN** `from` 或 `count` 不是非负整数
- **THEN** 返回 400 与 `{"error": 中文说明}`，不返回正文

#### Scenario: 条件复用 304
- **WHEN** 请求携带 `If-None-Match` 且与当前内容 ETag 一致
- **THEN** 服务返回 304 且不发送正文

#### Scenario: 内容变化 ETag 随之变化
- **WHEN** 考点题目被校对修改后再次请求 study 路由
- **THEN** ETag 与新内容一致，旧的 `If-None-Match` 不再命中

#### Scenario: 未知资源 404
- **WHEN** 请求中的课程 id、资料 id 或考点 id 不存在
- **THEN** 返回 404 与 `{"error": 中文说明}`，服务不受影响
