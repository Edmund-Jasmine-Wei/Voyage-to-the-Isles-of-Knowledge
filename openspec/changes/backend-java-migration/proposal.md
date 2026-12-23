# Proposal

## Why

知屿确定要走「本地优先网页 → 以后可能公开注册在线版 → App」的路线，团队/维护栈定为 Java。当前后端是 Python 标准库实现（`server.py`/`store.py`/`generator.py`），继续演进到在线版时，Spring Boot 生态在账号、多用户、部署、安全与团队技能上更顺手，因此把后端整体重写为 Java Spring Boot，并保持行为不变、数据无缝衔接。

## What Changes

- 后端重写为 Java 21 + Spring Boot（Maven 构建，fat-jar 运行），替换 Python 服务：
  - `store.py` → Java 持久层（JDBC/SQLite，同一 schema、同一数据文件）
  - `generator.py` → Java 生成流水线（切块、摘要 map、大纲 reduce、细节 detail、校验、缓存、任务调度、断点续跑、取消、回退）
  - `server.py` → Spring Boot HTTP 层（静态文件、`/api/parse`、`/api/ai` 及全部本机 REST API）
- **对外行为保持不变**：API 路径、JSON 结构、错误格式与状态码、中文提示文案、解析上限与页标签、备份格式（v1/v2、课程包 v1）全部逐一对齐现有实现，`public/` 前端**一行不改**。
- **数据兼容**：Java 后端直接读取现有 `data/zhiyu.db3`；旧的未完成生成任务继续跑、已有缓存命中不重复计费、AI 历史版本仍可回退。
- 新增第三方依赖（不可避免）：`spring-boot-starter-web`、`sqlite-jdbc`、`pdfbox`（PDF）、`poi-ooxml`（DOCX/PPTX）、Jackson；启动方式从「python launch.py」改为「java -jar + 同名 .cmd」。
- BYOK 配置方式保持：环境变量 `ZHIYU_MODEL` / `ZHIYU_API_KEY` / `ZHIYU_BASE_URL` / `ZHIYU_DATA_DIR`，密钥仅存内存、不落盘、不写日志。
- Python 实现（`server.py`、`store.py`、`generator.py`、`tests/test_*.py`）在 Java 通过全部对等测试并切换启动脚本后删除；切换前两套实现共存可回退。
- 为后续公开注册在线版预留架构（不实现账号）：分层清晰的 controller/service/repository 边界、无状态 REST、存储层接口化（SQLite 实现，未来可换 Postgres）、生成任务调度抽象（本机线程，未来可换队列）。
- **BREAKING（仅对维护者）**：开发/测试入口从 `python -m unittest` 改为 `mvn test`；面向最终用户无破坏。

## Capabilities

### New Capabilities

- `local-service-contract`: 本机服务对外契约——回环地址启动与访问限制、同源请求校验、SQLite 数据文件与版本兼容、REST API 与 JSON 错误契约、资料解析行为上限、BYOK 配置与密钥安全、备份/恢复文件格式。这些行为与实现语言无关，是 Python → Java 重写的验收基准。

### Modified Capabilities

- `ai-course-generation`: 新增「后端实现替换的数据与计费连续性」需求——替换实现不得丢失任务、重复计费或使旧数据失效（原 11 条行为需求全部保持有效，本变更只补充实现替换场景）。

## Impact

- 代码：新增 `java/`（Maven 工程：controller、service、store、generator、parse 模块 + JUnit 测试）；`server.py`/`store.py`/`generator.py`/`tests/test_*.py` 验证对等后删除；`launch.py` 与两个 `.cmd` 改为启动 jar；`public/` 不动。
- 数据：沿用 `data/zhiyu.db3`（WAL、schema 不变）；`requirements.txt` 随 Python 侧删除，PDF 解析依赖由 pypdf 换为 PDFBox。
- 依赖与产物：需 JDK 21（本机已具备）与 Maven；发布物为 fat-jar，可选 jpackage 自带运行时（后续决定）。
- 文档：README 启动/开发章节改写。
- 风险：行为对等面大（API 契约、提示词、校验规则、迁移逻辑都是逐字对齐的），以「先移植测试再实现 + 双实现对照」兜底；前端不改即回归面可控。
