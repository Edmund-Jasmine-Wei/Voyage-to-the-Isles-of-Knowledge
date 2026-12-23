# Tasks

## 0. 基线与脚手架

- [x] 0.1 在 `C:\Users\Yuyin\zhiyu` 执行 `git init`，把当前 Python 全绿状态整体提交为基线；验证：`git log` 有基线提交、`git status` 干净（node_modules、`__pycache__`、`data/`、`target/`、`.idea` 已进 `.gitignore`）。
- [x] 0.2 新建 `java/pom.xml`（Spring Boot 3.3.x / Java 21，依赖 starter-web、sqlite-jdbc、pdfbox 3.x、poi-ooxml 5.x）与 `ZhiyuApplication`：绑定 `127.0.0.1:8765`（`PORT` 覆盖）、`--open` 打开浏览器；验证：`mvn -q -f java/pom.xml package` 出 fat-jar，`java -jar` 后 `GET /` 返回 `public/index.html`、`GET /api/status` 返回 `{ai:false, model:"deepseek-flash", provider:"api.deepseek.com"}`。
- [x] 0.3 实现 `LoopbackGuardFilter` + CSP/no-store 响应头 + 全局错误处理（统一 `{"error": 中文}` 与状态码）；验证：JUnit 断言 Host 伪装 403、跨站 Origin/Sec-Fetch 404/403、未知路径 404 JSON 而非 HTML、路径穿越被拒。

## 1. 存储层（对齐 store.py）

- [x] 1.1 移植 schema.sql（逐字取自 store.py DDL 与索引）与连接管理（每连接 `foreign_keys=ON`、建库 `journal_mode=WAL`、busy_timeout、进程内写锁），数据文件遵循 `ZHIYU_DATA_DIR`；验证：JUnit 用同一目录重复初始化幂等，表/索引齐全，WAL 生效。
- [x] 1.2 移植白名单校验与课程/资料/知识点/题目/闪卡/关系/引用的 CRUD 与级联删除；验证：`test_store.py` 的 Schema/Crud 等价测试全部翻译为 JUnit 并转绿（含非法字段丢弃、重复 body 跳过、quote 子串校验）。
- [x] 1.3 移植练习记录（`point_progress` 1/3/7/14 间隔 + `attempts`/history）与 `PATCH /points` 同步闪卡/题目逻辑；验证：等价测试断言 track 字段与历史条数。
- [x] 1.4 移植 v1 workspace 校验/迁移、v2 备份导出导入、课程包 v1 导入与 AI 版本快照/回退；验证：`test_store.py` Migration/GenerationStorage 等价测试转绿。

## 2. 解析与模型代理（对齐 server.py）

- [x] 2.1 移植 TXT/MD 解析：UTF-16 BOM/UTF-8-sig/GB18030 解码链、「第 N–M 行」分组（2400 阈值）、上限（30 MiB/2000 页/100 万字）、空白页跳过与警告汇总；验证：等价测试覆盖编码样例与超限报错。
- [x] 2.2 移植 DOCX/PPTX（POI）与 PDF（PDFBox）解析：段落/幻灯片顺序（presentation.xml）、标签格式、加密/损坏/扫描件中文报错；验证：等价测试用内存构造的 docx/pptx 样例 + 两页小 PDF 断言页序与警告。
- [x] 2.3 移植 `AIConfig` 校验（HTTPS 强制/本机 HTTP、URL 形态检查）、`/api/ai` 代理（禁重定向、150s 超时、4 MiB 上限、`choices[0].message.content` 提取、finish_reason=length 报错、deepseek 附加参数、401/402/403/404/429 固定文案）；验证：JUnit 用本地假 HTTP 服务断言不跟随 302、日志与响应无密钥、错误映射逐条一致。

## 3. 生成流水线（对齐 generator.py）

- [x] 3.1 移植切块与哈希：`chunk_pages`（2500/150/不跨页、`source:page:index`）、`content_hash`、`cache_key`；验证：等价断言 + **Python 对拍**——脚本用 store.py/generator.py 生成含缓存的 fixture db，Java 断言相同输入得出相同哈希与 cache_key（含 json.dumps `", "` 分隔符细节）。
- [x] 3.2 逐字复制三阶段 system 提示、`PROMPT_VERSION`、反馈前缀与字段上限常量；验证：JUnit 从 `generator.py` 读源文件比对字符串常量完全一致（迁移期锁定，删除 Python 前有效）。
- [x] 3.3 移植摘要 map/大纲 reduce/细节 detail 的解析与校验（围栏容忍 JSON 提取、引用子串反查、无效前置剔除、无据 reason 降级、答案泄漏/选项互异/主观题要点、失败重试 1 次与 rejected 记录）；验证：`test_generator.py` 全部等价测试转绿（假 provider 注入）。
- [x] 3.4 移植任务调度：ExecutorService + 步骤表、`reset_interrupted` 续跑、取消、401/402/403 立即失败保留文案、`replace_ai_points` 版本快照；验证：中断重启不重做已完成步骤、缓存二次运行 0 调用、fatal 即停等场景转绿。

## 4. API 层（对齐全部路由）

- [ ] 4.1 实现 workspace/profile/courses CRUD/sources/review/points PATCH 控制器；验证：`test_server.py` WorkspaceRoutes 等价测试转绿（成功 + 4xx 路径，含 415/411/413）。
- [ ] 4.2 实现 migrate（仅空库，否则 409）与 backup 导出/v1/v2/课程包导入；验证：等价测试转绿。
- [ ] 4.3 实现 generate（无模型 503 且不调用）/generation 状态（含 chaptersDone、modelCalls、cached、hasPreviousVersion）/cancel/rollback；验证：等价 GenerateRoutes 与取消测试转绿。
- [ ] 4.4 差分测试：同一 v1 workspace 分别经 Python 与 Java 迁移，断言导出的 v2 备份语义相等（课程数、考点/题目/闪卡/attempt 数与关键字段）；验证：CI 一条 `mvn test` 内完成（Python 以子进程调用）。

## 5. 前端联调与切换

- [ ] 5.1 无头浏览器全走查（Java 后端 + 原 `public/` 零改动）：首启示例数据、旧 IndexedDB 迁移提示备份、粘贴导入 → 本地整理、练习（选择/多选/判断/填空/闪卡/简答自评）、错题本、假 provider 的 AI 生成进度/取消/重开恢复/缓存命中/回退、备份导出导入、课程包分享预览；验证：无 console 错误，流程与 Python 版录屏/断言一致。
- [ ] 5.2 「启动知屿.cmd」改为 java -jar（缺 JDK 时中文提示）、「接入模型.cmd」交互式收集后注入环境变量启动 jar（校验文案沿用 Python 版规则）；验证：双脚本在干净环境可完成启动与接入。
- [ ] 5.3 README 改写：环境要求（JDK 21+、Maven 构建出 jar）、启动方式、开发与测试命令（`mvn -f java/pom.xml test` + `node --test`）、数据/缓存/降级说明保留；验证：按文档从零启动可走通。
- [ ] 5.4 删除 Python 后端（server.py/store.py/generator.py/launch.py/tests/test_*.py、requirements.txt），git 提交切换点；验证：删除后 `mvn test` 与 Node 测试仍全绿、浏览器走查无回归、`openspec validate backend-java-migration --strict` 通过。

## 6. 集成验收

- [ ] 6.1 全量回归：`mvn -f java/pom.xml test` 等价覆盖 Python 的 52 项断言域（记录映射表）；`node --test tests/engine.test.js tests/frontend.test.js` 通过。
- [ ] 6.2 用真实 DeepSeek 或 Ollama 配置（可选，用户在场时）跑一门 ≥10 页资料的生成：进度、断点、缓存 0 调用、引用均为原文子串、计费可见；无真 key 时以假 provider 集成测试替代并在验收记录注明。
- [ ] 6.3 确认 `ai-course-generation` 原 11 条行为需求在新实现上逐条复验通过（以现有 JUnit/浏览器断言为证据列表）。
