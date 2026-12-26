# 知屿行舟


> **关于作者**：本项目的作者**没有任何技术基础**。这是纯粹的个人创意产品，全程由自然语言驱动 AI 协作完成（vibe coding）——从设计方法论、OpenSpec 规格到代码与测试，均由人定方向、AI 落地。如果你也在用 AI 造自己的东西，欢迎参考 `openspec/` 里的完整规格与归档。

<p align="center">
  <img src="site/assets/court.webp" width="49%" alt="海难法庭：利维坦检察官质询，答案必须自己写">
  <img src="site/assets/tide.webp" width="49%" alt="记忆潮汐：艾宾浩斯衰减曲线与沉没带播报">
  <img src="site/assets/thread.webp" width="49%" alt="线索详情：主张、证据链与角色标注">
  <img src="site/assets/route.webp" width="49%" alt="知识航线卡：可导出的理解凭证">
</p>

面向大学生的本地复习网站。上传一次资料，在「知屿」学单个考点、把原文里的重要句子收成碎片，切到「行海」看一组知识的自动关联，再到「线索」里把跨资料的碎片串成一条有主张、有证据、可被挑战的理解。课程、引文、碎片、线索与学习进度共用同一份数据；复习的最后一环是「海难法庭」——由海怪检察官利维坦质询你，答案必须由你用自己的话说出来。

- **我的资料**　支持 PDF、DOCX、PPTX、TXT、Markdown 和粘贴文本。点选书架上的封面会切换今日计划。按 Ctrl+K 可跨课程搜索资料、原文、考点、碎片和线索。
- **知屿**　按原始资料、章节和掌握程度筛选考点，查看原文，练习题目和闪卡。打开原始资料后划选句子或**双击任意一句**，点底部醒目的「拾为碎片」按钮即可收进知屿（碎片记住资料、页码和偏移）。碎片还能就地**遮词自测**：本机规则遮住一个关键词，你先回忆再核对，自评"记住了/还需练"驱动下次排期。可选用个人模型生成讲解、题库和闪卡。
- **行海**　按当前课程的前置知识、原文提及、共同关键词和上下文自动分组。每组最多六个考点，可逐页读、全组串讲、隐藏释义后复述，或只练本组。点击关联理由可切换考点，点击出处可核对原文。
- **线索**　跨课程、跨资料串联碎片，并升级为**论证单元**：一句主张、每条证据的角色（定义/例子/结论/支持/限制/反例）、每环"为什么连"的理由、还缺什么的诚实邀请、还没想明白的问题。系统建议永远只是候选，点采纳才写入。线索页还提供**资料棱镜**（同一概念在各资料原文里的说法对照，人判定后作支持/限制/反例并入）、**复述本线**（逐环隐藏再核对）与**生成航线卡**（导出 .zyroute 前必须逐句核对、确认无个人信息；同学可导入并逐站替换）。线索是个人资料，航线卡上的引文出处除外。
- **海难法庭**（侧栏「游戏」）　选一条已串好碎片的线索开庭：利维坦按你的资料出四道主观质询（找证据/条件/反例/串讲），弹匣=线索里的碎片数；回答必须自己写（空稿不受理），可"请求提示"（本机抽取关键词，用了几次记入档案），也可以全场一次「出示律师徽章」跳过一题。说清了扣怪血、卡住了扣你的心血贝——胜负由你自评，关键词命中只是核对参考。结算生成羊皮纸**判决书**，可存进线索留档。
- **记忆潮汐**（复习计划页入口）　"三天后会丢什么"的夜航海图：沉没深度只由到期、答错、久未碰三种真实信号推导，公式公示在页面上；每个元素带可开关的信号注记；"排进今日"会把考点真的置顶进今日任务。
- **观澜**　添加示例课，预览并导出课程包，或导入同学发来的课程包。分享由你决定，网站没有在线公共发布入口。
- **多账户（可选）**　本机版永远免登录；服务器版设 `ZHIYU_OPEN_REGISTRATION=1` 后启用注册/登录（PBKDF2 口令哈希、HttpOnly 会话 Cookie、登录限流），每个账户一份独立数据库，朋友之间课程与进度互不相通。详见 [docs/deploy.md](docs/deploy.md) 的「注册模式」。

资料默认保存在本机。无需注册或接入模型就能整理、串联和练习。[新版操作指南和设计参考](docs/zhiyu-xinghai.md)

后端目前为 **Java（Spring Boot）** 实现。此前的 Python 实现在通过全部对等测试后已退役，其行为契约保留在 `openspec/`（含归档），测试映射与已知偏差见 [docs/java-parity-map.md](docs/java-parity-map.md)。

## 在线体验

不想装，直接访问 <https://zhiyuxingzhou.online>（云服务器 7×24 在线，HTTPS，注册制，忘密码可用备用码或邮箱重置，手机可"添加到主屏幕"当 App 用）。数据存服务器；本地版数据只在你电脑。两者用「导出/导入备份」互通。

## 快速开始

已打包版本解压后双击「启动知屿行舟.cmd」（[最新可运行包下载](https://zhiyuxingzhou.online/dl/zhiyu-latest.zip) · 安卓 App [zhiyu-latest.apk](https://zhiyuxingzhou.online/dl/zhiyu-latest.apk)，海外镜像见 [GitHub Releases](https://github.com/Edmund-Jasmine-Wei/Voyage-to-the-Isles-of-Knowledge/releases/latest)）。通过 Git 获取源码时请先构建。

- 运行环境：**JDK 21+**（`java -version` 检查）；构建需要 Maven。解析 PDF 无需额外软件。
- 构建：`mvn -f java/pom.xml package`，产物为 `java/target/zhiyu.jar`。
- 启动：双击「启动知屿行舟.cmd」，或运行 `java -jar java/target/zhiyu.jar --open`。
- 浏览器打开 <http://127.0.0.1:8765/>。使用期间保留服务窗口，按 Ctrl+C 退出。
- 数据保存在本机服务：默认文件为项目目录下的 `data/zhiyu.db3`（SQLite，WAL 模式），可用环境变量 `ZHIYU_DATA_DIR` 指定其它目录；端口用 `PORT` 覆盖。换一个浏览器访问同一服务，课程、生成结果和学习记录仍然可见。

首次启动时如果本浏览器里还有 v0.1 的 IndexedDB 数据且服务端为空，会自动先导出一份 v1 备份再迁移；旧数据仍保留在浏览器中作为兜底。全新环境会预置三门示例课。

## 接入模型（AI 生成 / 答疑 / 出题）

1. 关闭正在运行的知屿行舟服务（Ctrl+C）。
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
- 知屿页「更多练习」可按单选/多选/判断/填空/闪卡/简答（含名词解释、论述、计算）抽题；主观题展示参考答案与得分要点，由你自评是否记住。

## 从原文拾取碎片，串成线索

1. 在知屿打开一份原始资料，划选一句重要的话，点「拾为碎片」。碎片会保存资料、页码、起止偏移和摘录，也能补上笔记和标签；同一句话在原文里出现两次时，仍能回到你当时选中的那一次。
2. 回到知屿的「碎片」标签，可以查看上下文、编辑笔记和标签，或把碎片加入线索。已经加入的线索会显示在碎片卡片上。
3. 进入「线索」（移动端在顶部菜单里），新建一条线索，写下这些碎片为什么放在一起，再从不同课程挑选碎片并用上移/下移排好顺序。线索详情按顺序展示每条碎片及出处。
4. 碎片和线索随 v2 个人备份保存与恢复；课程包和观澜分享不包含它们。删除课程会删除该课程的碎片并自动从线索中移除；删除碎片不会改动原始资料。

## 备份、恢复与共享

- 设置 → 导出备份：导出 v2 个人备份（含资料原文、知识点、碎片、线索、生成结果与全部学习记录）。
- 设置 → 导入备份或课程包：接受 v1（v0.1）备份、v2 备份以及 v1 课程包；损坏或不兼容的文件会被拒绝并提示。
- 分享课程：导出的课程包仍是 v1 格式，可被 v0.1 校验逻辑接受；只包含考点、题目、答案与引用摘录，不包含原始文件、碎片、线索、个人笔记或学习进度。
- 自动快照：每次启动会在数据目录的 `backups` 文件夹保留最近 5 份 SQLite 快照；关闭服务后可用于手动恢复。它只防意外，不替代上面的导出备份。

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
  tools/walkthrough/     浏览器可用性与碎片/线索端到端验收脚本
public/                  原生 JS 前端（无构建，包含知识串联、碎片、线索与动效）
tests/                   Node 测试（engine.js、前端纯函数与界面接线）
scripts/                 对拍夹具再生脚本（仅维护者、需要 python）
openspec/                规格与变更档案（spec-driven）
docs/java-parity-map.md  Python→Java 测试映射与已保留偏差
docs/user-guide.md  给新用户的五分钟上手指南（可直接发给同学）
docs/app-plan.md  App 化路线（TWA 优先，含成本诚实账）
docs/privacy.md  隐私政策（App 与商店上架用）
docs/practice-rooms-review.md  练习三室与主线的数据闭环评估
docs/deploy.md  上云部署手册（云档案/注册模式/备份/邮件找回）
```

## 接口一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/status` | 模型配置状态（不含密钥） |
| GET | `/api/workspace` | 全量状态：称呼、课程、资料、碎片、线索、知识点、题目、闪卡、进度；`?summary=1` 为首屏摘要形态（页面只留 `label` 与页数、考点不含正文），原文经 `GET /api/courses/{id}/sources/{sid}/text` 按需装载（强 ETag，304 复用） |
| PUT | `/api/profile` | 保存称呼 |
| POST / PATCH / DELETE | `/api/courses[/{id}]` | 课程新增 / 修改 / 删除（级联清理资料、碎片与记录） |
| POST | `/api/courses/{id}/sources` | 提交已解析资料与本机引擎整理的考点（`origin=local`） |
| PATCH | `/api/points/{id}` | 校对单个考点（同步更新关联闪卡与题目） |
| POST | `/api/fragments` | 从资料原文保存碎片（校验页码、起止偏移与摘录） |
| PATCH / DELETE | `/api/fragments/{id}` | 修改碎片笔记/标签；删除碎片并从线索中移除 |
| POST | `/api/threads` | 创建跨资料线索（按给定顺序保存碎片 ID） |
| PATCH / DELETE | `/api/threads/{id}` | 修改线索标题、说明与顺序；删除线索 |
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
node --test tests/*.test.js
python java/tools/walkthrough/a11y_checks.py  # 浏览器可用性/响应式/缓存回归
python java/tools/walkthrough/fragments_walkthrough.py  # 碎片/线索端到端回归（需先构建 jar）
openspec validate --specs         # 规格校验（维护者）
```

AI 生成与对拍测试全部使用注入的假模型，不访问外网、不需要真实密钥。
`scripts/dump_parity_fixtures.py` 与 `scripts/dump_parity_db.py` 用于重新生成
`java/src/test/resources/parity/` 的字节级对拍夹具。仅在调整提示词/哈希时运行，
且需要先用 git 检出 Python 后端退役前的版本（`git log --diff-filter=D --name-only`
找到删除提交，取其父版本）作为生成端；普通开发无需运行。
