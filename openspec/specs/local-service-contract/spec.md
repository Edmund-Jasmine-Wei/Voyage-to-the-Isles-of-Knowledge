# local-service-contract Specification

## Purpose

定义知屿本机服务与实现语言无关的对外契约：启动与访问边界、REST API 与错误格式、SQLite 数据文件与备份版本兼容、资料解析上限、BYOK 配置的内存安全。后端从 Python 替换为 Java 时，本契约是逐条验收的基准。

## Requirements

### Requirement: 回环地址启动与同源访问保护
服务 SHALL 只监听 `127.0.0.1`，默认端口 8765，启动后可自动打开浏览器；请求的 Host 必须是本机地址与端口，Origin 与跨站提交 MUST 被拒绝。

#### Scenario: 外部主机名访问被拒
- **WHEN** 请求携带非 `127.0.0.1:端口` / `localhost:端口` 的 Host
- **THEN** 服务返回 403 且带统一错误 JSON，不回显请求内容

#### Scenario: 跨站表单提交被拒
- **WHEN** POST 请求的 Sec-Fetch-Site 不是 same-origin 或 Origin 不匹配
- **THEN** 服务返回 403

### Requirement: REST API 行为契约
服务 SHALL 提供与现有实现逐一对应的路由与 JSON 结构；错误 MUST 使用状态码 + `{"error": 中文说明}` 格式；未知字段 MUST 被服务端丢弃（白名单重建）。

#### Scenario: 路由逐一对应
- **WHEN** 客户端调用 `/api/status`、`/api/workspace`、`/api/profile`、课程 CRUD、`/api/courses/{id}/sources`、`/api/courses/{id}/review`、`/api/points/{id}`、`/api/courses/{id}/generate`、`/api/courses/{id}/generation`、`/api/generation/{job_id}/cancel`、`/api/courses/{id}/generation/rollback`、`/api/backup`、`/api/backup/import`、`/api/migrate`、`/api/parse`、`/api/ai`
- **THEN** 每个路由的方法、响应 JSON 形状与错误语义均与 Python 实现一致

#### Scenario: 前端零改动可用
- **WHEN** 用现有 `public/` 前端连接 Java 后端完成「导入 → 练习 → 备份导出」全流程
- **THEN** 无需修改任何前端代码，所有页面行为与连接 Python 后端时一致

#### Scenario: 非法字段被丢弃
- **WHEN** 客户端提交的课程/考点 JSON 含契约外字段
- **THEN** 存储与响应中均不出现这些字段，且不报错

### Requirement: SQLite 数据文件跨实现兼容
后端实现替换时 SHALL 直接读写既有的 `data/zhiyu.db3`（可被 `ZHIYU_DATA_DIR` 覆盖）：schema、表名、列名、行格式与既有 Python 版本写入的数据完全兼容，旧课程、学习记录、备份历史在替换后立即可见。

#### Scenario: 用旧数据文件启动新后端
- **WHEN** Java 后端首次打开一个由 Python 版本写入且含课程与练习记录的数据库
- **THEN** `GET /api/workspace` 返回与原实现一致的课程、知识点、进度与历史，且无需迁移提示

#### Scenario: 新后端写入的数据旧前端可读
- **WHEN** Java 后端保存课程后导出 v2 备份
- **THEN** 该备份可被现有前端与 Python 后端的导入校验接受

### Requirement: 资料解析行为与上限
`POST /api/parse` SHALL 支持 PDF/DOCX/PPTX/TXT/MD，保持现有上限与输出：单文件 30 MiB、2000 页、100 万字；页标签沿用「第 N 页 / 第 N 张幻灯片 / 第 N–M 行 / 第 N–M 段」格式；空白页跳过并汇总为警告；扫描件提示先 OCR；解析失败返回对应 4xx 与中文原因。

#### Scenario: 乱码与加密文件的明确错误
- **WHEN** 上传加密 PDF、损坏 Office 文件或超 30 MiB 的文件
- **THEN** 分别返回带具体中文提示的 422/413 错误，服务不受影响

### Requirement: BYOK 配置的内存安全
模型配置 SHALL 仅来自进程环境（`ZHIYU_MODEL`、`ZHIYU_API_KEY`、`ZHIYU_BASE_URL`）：密钥 MUST 不写入磁盘、不出现在任何日志与 API 响应中；`GET /api/status` 只返回 `{ai, model, provider}`；外部地址要求 HTTPS，本机地址可用 HTTP；上游 401/402/403/404/429 MUST 映射为固定中文错误且不透传上游响应体。

#### Scenario: 响应与日志不含密钥
- **WHEN** 客户端读取状态或以错误密钥调用 AI
- **THEN** 所有响应体与日志文本中均检索不到密钥原文

### Requirement: 备份与课程包格式兼容
服务 SHALL 导出 v2 个人备份（`kind=zhiyu-backup, version=2`），并接受 v1 个人备份、v2 个人备份与 v1 课程包（`kind=zhiyu-course, version=1`）三种文件导入；课程包导出格式 MUST 保持 v1，可被 v0.1 的校验逻辑接受。

#### Scenario: 旧版备份文件恢复
- **WHEN** 用户导入 v0.1 导出的个人备份 JSON
- **THEN** 课程、考点与练习记录完整恢复并适配当前结构
