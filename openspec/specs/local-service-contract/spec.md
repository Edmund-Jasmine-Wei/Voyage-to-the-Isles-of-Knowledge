# local-service-contract Specification

## Purpose

定义知屿本机服务与实现语言无关的对外契约：启动与访问边界、REST API 与错误格式、SQLite 数据文件与备份版本兼容、资料解析上限、BYOK 配置的内存安全。后端从 Python 替换为 Java 时，本契约是逐条验收的基准。

## Requirements

### Requirement: 回环地址启动与同源访问保护
服务默认 SHALL 只监听 `127.0.0.1`，默认端口 8765，启动后可自动打开浏览器；请求的 Host 必须是本机地址与端口，Origin 与跨站提交 MUST 被拒绝。当且仅当显式配置云部署档案（`ZHIYU_BIND`、`ZHIYU_ALLOWED_HOST`、`ZHIYU_ACCESS_PASSWORD`）时 MAY 放宽绑定与主机名，且放宽后 MUST 强制访问口令（HTTP Basic，常量时间比较）。`GET /healthz` 作为探活路由 MUST 免口令、免主机名校验，且响应不含任何用户数据。账户模式（`ZHIYU_OPEN_REGISTRATION=1`）下，除认证端点、`/healthz` 与静态资源外的 `/api/*` MUST 要求有效会话 Cookie，未登录返回 401 与 `{"error": 中文, "login": true}`。

#### Scenario: 外部主机名访问被拒
- **WHEN** 请求携带非本机地址且不在 `ZHIYU_ALLOWED_HOST` 放行清单内的 Host
- **THEN** 服务返回 403 且带统一错误 JSON，不回显请求内容

#### Scenario: 跨站表单提交被拒
- **WHEN** POST 请求的 Sec-Fetch-Site 不是 same-origin 或 Origin 不匹配
- **THEN** 服务返回 403

#### Scenario: 默认仍是纯本机
- **WHEN** 未设置任何云部署档案环境变量
- **THEN** 服务只绑 127.0.0.1、无口令、非回环 Host 一律 403，行为与引入云档案前一致

#### Scenario: 设了口令全路由拦截
- **WHEN** 配置了 `ZHIYU_ACCESS_PASSWORD` 且请求未携带正确 Basic 凭据
- **THEN** 除 /healthz 外所有路由返回 401 与 `WWW-Authenticate`，携带正确口令后放行

#### Scenario: 主机名放行防伪装
- **WHEN** `ZHIYU_ALLOWED_HOST=app.example` 且请求 Host 为 `app.example.evil.com`
- **THEN** 仍然 403；Host 为 `app.example` 或 `app.example:端口` 才放行

#### Scenario: 探活免检且不泄露
- **WHEN** 任意 Host、无凭据访问 /healthz
- **THEN** 返回 `{"ok": true}`，不含课程、模型或配置信息

#### Scenario: 账户模式下未登录访问被拒
- **WHEN** `ZHIYU_OPEN_REGISTRATION=1` 且请求无有效会话 Cookie 访问 `/api/workspace`
- **THEN** 返回 401 且 JSON 含 `"login": true`，前端据此渲染登录页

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

### Requirement: 写操作去重与客户端口径
写端点 SHALL 接受可选的 `X-Op-Id` 请求头（客户端生成的操作标识）。同一 `uid + X-Op-Id` 重复到达时，服务 MUST NOT 二次产生增量效果（如 review 的 tries/streak/排期变化、attempts 插入、debates/fragments/threads 行复制），并 SHALL 返回与首次一致的成功响应。不带 `X-Op-Id` 的请求保持既有语义不变。`POST /api/courses/{id}/review` 既有的客户端 `day` 口径（按用户作答日排期）SHALL 作为契约固定：带 `day` 时排期以该日为准。`PATCH /api/threads/{id}` SHALL 支持可选 `base.updated`：与服务端当前值不一致时 MUST 返回 409 与中文错误，且数据不变。

#### Scenario: 重放不双计
- **WHEN** 同一 `X-Op-Id` 的 review 请求因网络重试被送达两次
- **THEN** 该考点的 tries/streak/下次复习日只按一次作答变化，两次响应一致

#### Scenario: 不带头即旧语义
- **WHEN** 客户端不带 `X-Op-Id` 调用写端点
- **THEN** 行为与本次扩展之前完全一致（既有测试全绿）

#### Scenario: 离线作答按作答日排期
- **WHEN** 离线攒下的 review 在两天后补传并携带原始 `day`
- **THEN** 该次作答计入原始日期而非补传当天，复习排期不因延迟而失真

#### Scenario: 线索乐观护栏 409
- **WHEN** `PATCH /api/threads/{id}` 携带的 `base.updated` 与库中当前值不一致
- **THEN** 返回 409 与中文错误，线索不被覆盖
