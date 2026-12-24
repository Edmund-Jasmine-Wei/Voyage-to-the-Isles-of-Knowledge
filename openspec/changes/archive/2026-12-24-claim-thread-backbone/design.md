# Design: claim-thread-backbone

## Context

见 proposal.md - Why。当前状态：`threads(id,title,note,created,updated,position)` 与 `thread_fragments(thread_id,fragment_id,position)`；`schema.sql` 每次启动幂等执行但只有 `CREATE TABLE IF NOT EXISTS`，**没有任何加列机制**（全库无 ADD COLUMN / user_version）。前端线索页在 `public/fragments.js` 的 `openThread()`：有序列表 + 拖拽排序，无角色/理由概念。跨实现一致性测试（`CrossImplementationParityTest`）只覆盖旧 Python 数据读取，线程逻辑无 JS 镜像，改动只需落在 Java 侧。

## Goals / Non-Goals

**Goals:** 论证字段一次立齐（主张/未解决/角色/连线理由），页面结构与样稿 28 对齐，为棱镜（并入带角色）、法庭论辩（对主张出题）、自测（按角色抽词）留好挂点而不实现它们。

**Non-Goals:** 不做棱镜对照页、不做挑战/法庭模式、不加 `fragments.self_ok/self_next` 列（属复习闭环 change）、不做打分/完成度算法、不动 `local-service-contract` 既有端点语义。

## Decisions

1. **加列迁移器**：`Store` 初始化时执行 `ensureColumn(conn, table, ddl)` —— `PRAGMA table_info(<table>)` 判断列缺失后 `ALTER TABLE ... ADD COLUMN`，逐列 try/catch 幂等。
   *备选*：引入 `PRAGMA user_version` 版本化迁移——被否：应用未发布，一次性基建成本高，且 schema.sql 里直接写 ADD COLUMN 会在旧库重复执行报错。后续 change（自测列、潮汐信号）复用此迁移器。
2. **列布局**：`threads.claim TEXT NOT NULL DEFAULT ''`、`threads.open_json TEXT NOT NULL DEFAULT '[]'`；`thread_fragments.role TEXT NOT NULL DEFAULT ''`、`thread_fragments.why TEXT NOT NULL DEFAULT ''`。
   理由放连接（成员行）而不是独立连接表：现有链是**线性顺序**（position），"这一环为什么接上一环"天然属于成员行；将来若出现分支链再拆表。角色用裸文本枚举而非数字码，导出可读。
3. **API 形状**：`PATCH /api/threads/<id>` 新增可选 `claim`、`open`（字符串数组，整体替换）；成员更新沿用现有 `fragmentIds` 数组端点，**扩展为兼容两种元素**：字符串（旧行为）或 `{id,role,why}` 对象（新行为）。GET workspace 的 thread 对象透出 `claim/open`，成员对象带 `role/why`。`migrateV1`/导入按同形状恢复，缺字段视为空。
   *备选*：新开 `/api/threads/<id>/members` PUT——被否：现有 PATCH 已在改成员顺序，拆两个端点会让前端两处竞态。
4. **前端结构**：重写 `openThread()` 为四段：主张区（衬线大字 + 行内编辑）→ 证据链（每环：角色胶囊六选一、引文、出处、该环 why 行内编辑）→ 缺口带（按角色统计的邀请式提示，虚线空槽）→ 未解决槽（列表 + 输入）。候选建议（角色/理由）由**本地共享词匹配**即时计算，只在当前会话显示，采纳才 PATCH——与既有"候选+人确认"纪律一致（connections.js 关键词逻辑可借用其词集）。
   样式并入 `fragments.css`，浅色海岸令牌；不新增全局文件，避免再膨胀 index.html。
5. **兼容呈现**：claim 空 → 标题占位 + "还没写下主张"；role 全空 → 缺口带只出现一次温和统计，不逐行催促。

## Risks / Trade-offs

- ALTER TABLE 在旧库上首次执行：列都有 DEFAULT ''，SQLite 加列不重写表，风险低；但若用户库被旧版只读打开过（WAL 兼容），迁移失败时 MUST 保持服务可用（try/catch 记录、页面按无字段渲染）。
- `fragmentIds` 端点双形态增加解析分支：以类型判断收敛在 Store 一处，路由层不感知。
- 缺口统计依赖角色枚举拼写：枚举集中在前端常量 + 后端校验白名单（非法值按空处理，返回 200 不 500，避免旧客户端炸）。

## Migration Plan

无数据搬运，只加列；回滚 = 忽略新列（旧版本代码 SELECT * 不受影响，因新列均有默认值且旧代码按名取键）。发布顺序：后端先合入（前端未改时新字段仅透出不渲染），前端随后。

## Open Questions

- 候选理由的共享词算法是否直接复用 `connections.js` 的 `connectionsFor` 词集——实现时看耦合成本，允许先用简化版（标题+正文 bigram 交集）。
