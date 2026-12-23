# 知屿

面向大学生的本地复习系统：导入课件、笔记或真题，先用本地规则整理出考点，再用你自己的模型（BYOK）把资料变成结构化的课程——章节、知识点讲解、考点依据、多题型题库与闪卡。

资料默认只保存在本机，无广告、无需注册；不配置模型也能完整使用本地整理、练习、闪卡、错题本与复习计划。

后端目前为 **Java（Spring Boot）** 实现。此前的 Python 实现在通过全部对等测试后已退役，其行为契约保留在 `openspec/`（含归档），测试映射与已知偏差见 [docs/java-parity-map.md](docs/java-parity-map.md)。

## 快速开始

- 运行环境：**JDK 21+**（`java -version` 检查）；构建需要 Maven。解析 PDF 无需额外软件。
- 构建：`mvn -f java/pom.xml package`，产物为 `java/target/zhiyu.jar`。
- 启动：双击「启动知屿.cmd」，或运行 `java -jar java/target/zhiyu.jar --open`。
- 浏览器打开 <http://127.0.0.1:8765/>。使用期间保留服务窗口，按 Ctrl+C 退出。
- 数据保存在本机服务：默认文件为项目目录下的 `data/zhiyu.db3`（SQLite，WAL 模式），可用环境变量 `ZHIYU_DATA_DIR` 指定其它目录；端口用 `PORT` 覆盖。换一个浏览器访问同一服务，课程、生成结果和学习记录仍然可见。

首次启动时如果本浏览器里还有 v0.1 的 IndexedDB 数据且服务端为空，会自动先导出一份 v1 备份再迁移；旧数据仍保留在浏览器中作为兜底。全新环境会预置三门示例课。

## 接入模型（AI 生成 / 答疑 / 出题）

1. 关闭正在运行的知屿服务（Ctrl+C）。
2. 双击「接入模型.cmd」（等价于 `java -jar java/target/zhiyu.jar --configure`），按提示选择 DeepSeek、本机 Ollama 或兼容 Chat Completions 的服务，填写模型名与密钥。
3. 密钥只在本次进程的内存中使用，不会写入文件，也不出现在日志和任何接口响应里；启动后刷新页面。

也可以不交互，直接设置环境变量 `ZHIYU_MODEL`、`ZHIYU_API_KEY`、`ZHIYU_BASE_URL` 后启动。未接入模型时，界面会说明如何配置，不会发出任何模型请求。

## AI 生成怎么用

1. 导入资料（解析后本地整理立即生效，可先正常学习）。
2. 进入课程，点击「AI 生成」。只有你主动点击才会调用模型，费用由你配置的 key 承担。
3. 面板实时显示当前步骤、章节完成数（已完成 / 总数）、步数和已调用模型次数，可随时取消（当前步骤完成后停止）。关闭页面或重启服务后，未完成的任务会自动续跑，已完成的步骤不会重做。
4. 完成后课程里会出现带「AI 生成」徽标的知识点，本地整理的考点保留并标记为「本地整理」。打开知识点可查看：讲解、例子、常见误区、前置知识点、考点依据、各题型题目、闪卡与原文引用跳转。

生成内容与约束：

- 结构：章节 → 知识点（名称、讲解、例子、常见误区、前置知识、重要度）→ 考点优先级（高/中/低）与文字依据 → 题库（单选、多选、判断、填空、名词解释、简答、论述、计算）→ 闪卡。
- 引用校验：每条知识点、考点、题目、闪卡都必须带原文摘录，且摘录必须是对应页码原文的连续子串；模型只给片段编号和摘录，出处由服务端反查。
- 答案校验：答案不得出现在题干中；单选/多选答案必须在选项中且选项互异；简答等主观题必须带参考要点。校验不通过的条目会带错误信息重试 1 次，仍不通过则丢弃，并在进度面板计入「未通过校验」。
- 缓存与费用：按「资料内容哈希 + 提示词版本 + 模型」缓存每一步结果。资料和模型都没变时再次点击「AI 生成」会直接复用缓存并提示「没有产生新的模型请求」。更换模型后会按新模型重新生成，旧版 AI 内容会保留，可在面板里点击「回退到上一版 AI 内容」。
- 降级：未配置模型时返回说明且不发起调用；遇到密钥无效或余额不足（401/402/403）会立即停止并显示原因；超时、限流等只让对应步骤失败，不影响其它步骤，也不影响已有的本地整理结果。

## 练习模式

- 综合练习、挖空练习、闪卡背诵、限时测验、错题重练、今日复习：间隔复习 1/3/7/14 天，记录写入 SQLite（`/api/courses/{id}/review`）。
- 课程页「按题型练习」可按单选/多选/判断/填空/闪卡/简答（含名词解释、论述、计算）抽题；主观题展示参考答案与得分要点，由你自评是否记住。

## 备份、恢复与共享

- 设置 → 导出备份：导出 v2 个人备份（含资料原文、知识点、生成结果与全部学习记录）。
- 设置 → 导入备份或课程包：接受 v1（v0.1）备份、v2 备份以及 v1 课程包；损坏或不兼容的文件会被拒绝并提示。
- 分享课程：导出的课程包仍是 v1 格式，可被 v0.1 校验逻辑接受；只包含考点、题目、答案与引用摘录。

## 目录结构

```
java/                    Spring Boot 工程（Maven，唯一运行时后端）
  pom.xml
  src/main/java/com/zhiyu/
    ZhiyuApplication     启动、--open、--configure
    ZhiyuConfig          BYOK 模型配置（环境变量解析）
    Problem / PyJson     错误类型 / 与 python json.dumps 逐字节一致的序列化
    store/               Store（SQLite schema + 白名单 CRUD + 迁移 + 备份）
    parse/               ParseService（PDF/DOCX/PPTX/TXT/MD）
    ai/                  AiProxy + ConfigHolder（模型代理，密钥仅内存）
    gen/                 Pipeline + Generator（切块、提示词、校验、缓存、任务）
    web/                 路由、守卫过滤器、统一错误输出
    cli/                 ConfigureCli（--configure 交互）
  src/test/java/         JUnit 对等测试（含 parity 夹具）
  src/test/resources/parity/  python 生成的字节级对拍夹具
public/                  原生 JS 前端（无构建，迁移期间未改动）
tests/                   Node 测试（engine.js 与前端纯函数）
scripts/                 对拍夹具再生脚本（仅维护者、需要 python）
openspec/                规格与变更档案（spec-driven）
docs/java-parity-map.md  Python→Java 测试映射与已保留偏差
```

## 接口一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/status` | 模型配置状态（不含密钥） |
| GET | `/api/workspace` | 全量状态：称呼、课程、资料、知识点、题目、闪卡、进度 |
| PUT | `/api/profile` | 保存称呼 |
| POST / PATCH / DELETE | `/api/courses[/{id}]` | 课程新增 / 修改 / 删除（级联清理资料与记录） |
| POST | `/api/courses/{id}/sources` | 提交已解析资料与本机引擎整理的考点（`origin=local`） |
| PATCH | `/api/points/{id}` | 校对单个考点（同步更新关联闪卡与题目） |
| POST | `/api/courses/{id}/review` | 提交一次练习结果 |
| POST | `/api/courses/{id}/generate` | 创建 AI 生成任务（未配置模型返回 503） |
| GET | `/api/courses/{id}/generation` | 当前/最近任务与步骤进度 |
| POST | `/api/generation/{job_id}/cancel` | 取消任务 |
| POST | `/api/courses/{id}/generation/rollback` | 回退到上一版 AI 内容 |
| GET | `/api/backup` / POST `/api/backup/import` | v2 备份导出；v1/v2 备份与 v1 课程包导入 |
| POST | `/api/migrate` | 一次性导入 v1 工作区（仅服务端无课程时） |
| POST | `/api/parse`、`/api/ai` | 资料解析与模型代理接口 |

## 开发与测试

```bash
mvn -f java/pom.xml test          # Java 全量对等测试
node --test tests/engine.test.js tests/frontend.test.js
openspec validate --specs         # 规格校验（维护者）
```

AI 生成与对拍测试全部使用注入的假模型，不访问外网、不需要真实密钥。
`scripts/dump_parity_fixtures.py` 与 `scripts/dump_parity_db.py` 用于重新生成
`java/src/test/resources/parity/` 的字节级对拍夹具。仅在调整提示词/哈希时运行，
且需要先用 git 检出 Python 后端退役前的版本（`git log --diff-filter=D --name-only`
找到删除提交，取其父版本）作为生成端；普通开发无需运行。
