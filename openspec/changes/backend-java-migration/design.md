# Design

## Context

见 proposal.md - Why。当前状态：Python 实现（`server.py` 594 行、`store.py`、`generator.py`）已通过 `ai-course-builder` 全部 28 项任务与 52 个 unittest + 18 个 Node 测试，行为契约已固化为 `openspec/specs/ai-course-generation/spec.md`（11 条）与本变更的 `local-service-contract`。前端 `public/` 为无构建原生 JS，通过 REST JSON 与后端解耦。约束：本地优先（双击启动、数据在本机文件）、BYOK、无账号、单机单用户；未来可能公开注册。本机已有 JDK 21 与 Maven 3.10。项目**尚未纳入 git**——大规模重写前必须先建版本控制基线。

## Goals / Non-Goals

**Goals:**

- Java 后端与 Python 后端在 `local-service-contract` 与 `ai-course-generation` 两份 spec 下逐条行为对等，前端零改动。
- 数据无缝衔接：同一个 `data/zhiyu.db3` 文件两种实现都能读写；旧任务续跑、旧缓存复用、不重复计费。
- 代码边界为未来在线版铺路：controller/service/repository 分层、存储与任务调度接口化、无状态 HTTP。

**Non-Goals:**

- 不做账号、多用户、JWT、Postgres、Docker、HTTPS 部署（后续变更）。
- 不改 `public/` 前端、`engine.js` 本地抽取、备份文件格式与课程包 v1。
- 不优化或重设计生成流水线（提示词、校验规则原样移植）。

## Decisions

### 1. Maven 单模块工程放在 `java/`，Spring Boot 3.3.x（Java 21）

```
java/
  pom.xml                     # spring-boot-starter-web, sqlite-jdbc, pdfbox, poi-ooxml
  src/main/java/com/zhiyu/
    ZhiyuApplication.java     # 启动、绑定 127.0.0.1、打开浏览器、.cmd 交互式配置入口
    api/                      # @RestController：workspace/courses/generation/backup/migrate/parse/ai
    store/                    # StoreService + schema.sql（逐字取自 store.py 的 DDL）
    gen/                      # Chunker, ContentHash, Prompts, Validators, JobRunner, GeneratorService
    parse/                    # PdfParser(PDFBox), OfficeParser(POI), PlainTextParser, Limits
    security/                 # LoopbackGuardFilter(Host/Origin/Sec-Fetch), CspFilter
  src/test/java/com/zhiyu/    # JUnit 5，对照移植四个 Python 测试文件
```

- 用 `spring-boot-starter-web` 而非 Javalin/裸 HttpServer：用户明确选 Spring Boot，且生态对后续在线版（安全、数据库、部署）收益直接。
- 持久层用 **JdbcTemplate + 原生 SQL + schema.sql**，不用 JPA/Hibernate：schema 必须与 Python 版逐字一致（TEXT 主键、JSON 字符串列、`point_progress` 等自造结构），JPA 会重塑造表逻辑并制造兼容陷阱；repository 仍写成接口，为将来换 Postgres 留缝。

### 2. 行为对等靠「先移植测试，再实现」

- 先把 `tests/test_store.py`、`test_generator.py`、`test_server.py`（Routes/Generate/Resume 部分）、`test_integration.py` 逐一翻译成 JUnit（含假 provider、临时 db、loopback 端口），允许暂时红；实现以转绿为完成标准。原有 16 个 parse/launch 类测试中纯 Python 行为（.cmd 文件、AIConfig 构造）另行翻译。
- 对等验收增加**差分测试**：同一 v1 workspace JSON 分别喂给 Python 与 Java 的迁移入口（Python 以子进程 `python -c` 调用 store.py），断言导出的 v2 备份 JSON 语义相等；Node `engine.test.js`/`frontend.test.js` 不动，作为前端未回归的证据。

### 3. 缓存键与内容哈希必须逐字节等价（最高风险点）

- `content_hash` 与 `cache_key` 的输入是 Python `json.dumps(..., ensure_ascii=False)` 的**精确字符串**（注意默认分隔符是 `", "`、冒号后带空格；哈希前还有 `\x1e`/`\x1f` 连接）。Java 侧不重新发明序列化：固定用相同分隔符手工拼接（`["a", "b"]` 形式），并用「Python 侧生成的真实 db fixture → Java 侧断言同一 chunk 算出同一 cache_key」的对拍测试锁定。
- 同理锁定：`PROMPT_VERSION="1"`、三阶段 system 提示全文（从 `generator.py` 逐字复制）、重试反馈前缀 `\n\n上一次输出`、切块参数 2500/150、`MATERIAL_LIMIT=8000`、各字段上限。
- 备选「换 Java 后重建缓存」被否：违反 `ai-course-generation` 缓存需求，直接产生重复计费。

### 4. 解析：PDFBox + POI，行为对齐上限与标签，不追求逐字文本一致

- PDF 用 PDFBox 3.x 文本提取，DOCX/PPTX 用 POI（段落顺序、幻灯片以 presentation.xml 顺序编号）。页标签格式、30 MiB/2000 页/100 万字上限、空白页跳过+警告汇总、加密/扫描件报错，全部照 `server.py` 移植。
- pypdf 与 PDFBox 对同页文本可能有细微差异——**可接受**：引用校验针对「入库时实际存下的页文本」，两实现各自自洽；已解析入库的历史数据原样保留。这是对 `ai-course-generation` 不产生破坏的行为等价，不是字等价。
- TXT/MD：UTF-16 BOM → UTF-8-sig → GB18030 回退链（Java 原生支持 GB18030）；沿用「第 N–M 行」分组（2400 字符阈值）。

### 5. 服务边界与安全过滤器

- `server.address=127.0.0.1`、`server.port` 由 `PORT` 环境变量覆盖（默认 8765）；启动后可选打开浏览器。
- 一个 Servlet Filter 复刻 Python 的 `check_origin`（单 Host、本机白名单、Origin 匹配、写操作 Sec-Fetch-Site）与 CSP/no-store 响应头；日志经 logback 配置只记录方法与状态码，不落请求体与密钥。
- `/api/ai` 用 `java.net.http.HttpClient`，禁重定向、150s 超时、4 MiB 响应上限、401/402/403/404/429 → 固定中文 502 文案，`deepseek` 主机附 `thinking:{type:"disabled"}, max_tokens:16384`——错误映射表从 `server.py` 逐字复制。

### 6. 任务调度：内存 ExecutorService + SQLite 状态表（沿用现 schema）

- 单机形态不需要队列：`JobRunner`（接口）默认实现用单线程 executor 串行跑 job（避免模型并发超发），步骤状态全部落 `generation_jobs/steps` 表；启动时 `reset_interrupted`（running→pending 续跑）与取消语义（当前步骤后停止）照 Python 移植。将来在线版把接口换成持久队列即可，表结构已就绪。
- SQLite 写路径统一过一把进程内 `ReentrantLock` + `busy_timeout`，WAL 读放开——与 Python 的「单写锁 + WAL」同构。

### 7. 配置与启动脚本切换

- `ZhiyuApplication` 读同样的 `ZHIYU_MODEL/ZHIYU_API_KEY/ZHIYU_BASE_URL/ZHIYU_DATA_DIR`；「接入模型.cmd」改为交互式收集（复用 Python 版的校验文案与规则）后以环境变量注入启动 jar。
- 「启动知屿.cmd」：检测 `java -version`（缺失时中文提示安装 JDK 21+），然后 `java -jar zhiyu.jar --open`；保留 `pushd "%~dp0"`。
- cutover 顺序：Java 全绿 + 手动浏览器走查 → 更新两个 .cmd 与 README → 删除 Python 后端文件与 unittest 测试（`launch.py` 逻辑并入 Java main）。回滚 = 恢复 .cmd（git 分步提交保证可回退）。

### 8. 先 git init 建立基线（工程前置）

- 项目无版本控制，重写期间误删/回退无保险。任务 0 即在 `C:\Users\Yuyin\zhiyu` `git init` + 首次提交（Python 全绿状态），此后按任务分组提交。

## Risks / Trade-offs

- [提示词/哈希输入有任何一个字符差异 → 缓存全灭或行为漂移] → 从 `generator.py` 复制而非重写常量；对拍测试（第 3 节）在 CI 里持续把关。
- [PDFBox 与 pypdf 文本差异导致旧引用「看似失效」] → 引用只与「入库时的页文本」比对，历史数据不重解析；文档明示这一设计。
- [SQLite JDBC 驱动与 Python sqlite3 行为差异（类型亲和、时区）] → schema 全 TEXT/INTEGER，读写均显式转换；迁移/备份等价测试用真实 Python 生成的 fixture db。
- [Spring 默认行为污染契约（错误页 HTML、JSON 字段命名）] → 全局 `@ControllerAdvice` 输出 `{"error":...}`+原状态码；Jackson 命名不改。
- [双实现并存期用户误用旧启动方式] → cutover 前 README 顶部标注「开发中，Python 仍是正式版」；切换 PR 一并改 .cmd。
- [重写周期内 Python 侧修 bug 造成分叉] → 迁移期间冻结 Python 功能开发（本变更完成后 Python 代码即删除，风险窗口短）。
- [Maven 首次构建需要网络下载依赖] → 一次性成本，记录于 README；无法离线则暂缓 cutover。

## Migration Plan

1. git init 基线 → `java/` 脚手架 + 过滤器/静态文件/status（可打开首页）。
2. store 层 + schema.sql 移植，跑通 test_store 等价测试。
3. 解析层 + `/api/ai` 代理 + 错误契约，跑通 parse/Routes 等价测试。
4. 生成流水线 + 任务调度 + 提示词/哈希对拍测试。
5. 全部 API controller + 迁移/备份 + 差分测试（Python fixture db 对拍）。
6. 真实浏览器走查（无头 Edge：导入、练习、AI 生成假 provider、进度、回退）+ README/.cmd 切换 + 删除 Python 后端，最终全量回归（mvn test + node --test + openspec validate）。

回滚：任一阶段 .cmd 与 git 历史可随时切回 Python 实现；数据文件两实现通用，无迁移即无回滚成本。

## Open Questions

- 最终交付形态是裸 jar + .cmd，还是 jpackage 自带 JRE 的安装包？——cutover 后用户实测再定，不影响本变更。
- 在线版何时立项（账号/Postgres/队列）——后续独立变更处理。
