# Design: lazy-study-content

## Context

summary-split 已落地：`workspace(boolean summary)` 骨架、`sourcePagesJson` 取文、`Etag.of` 强 ETag、GuardFilter 按 URI 形状 no-cache、前端 `sourceTextCache/ensureSourceText` Promise 缓存。本变更是同一骨架上的第二个"按需件"。

## Goals / Non-Goals

**Goals:** 首屏摘要再砍题目/闪卡；练习/罗盘/组卷等消费点按需装载；备份零影响；复用全部既有件。
**Non-Goals:** 不动 `quote`（线索/遮词/法庭常驻依赖且小）；不做题目分页（单考点题目量级小）；不改校对写路径的即时可见性语义。

## Decisions

1. **裁剪面**：摘要分支 `pointDict(...,summary)` 不 put `questions/flashcards`；`track`、`quote`、`title/source/section` 等全部保留。全量形态逐字段不变（既有 field-by-field 对账测试白名单同步扩充这两个键）。
2. **study 端点**：`GET /api/courses/{id}/points/{pid}/study` → `{questions, flashcards}`；Store 加 `pointStudyJson(courseId, pointId)`（考点不在该课程 → 404 "考点不存在。"）；路由经 `writeRevalidatable`（ETag/304 现成）；GuardFilter 形状表加一条 `^/api/courses/[^/]+/points/[^/]+/study$` → no-cache。
3. **前端缓存**：`pointStudyCache`（键 `courseId:pointId`）+ `ensurePointStudy(c,p)`：并发去重、resolve 时回灌 `p.questions/p.flashcards`（`!==` 才赋值）、失败不缓存、volatile 直读内存。与 ensureSourceText 完全同构，可抽公共工厂 `lazyCache()` 但**不过度抽象**——两处语义有差（回灌字段不同），保持两份实现+共享测试模式。
4. **消费点前置**（全部 await 后再渲染/计算）：`startQuiz/quizAction` 选题面、闪卡模式 dealNextCard、罗盘 beginQuiz、限时组卷 mock 抽题、航线卡"可挑战"栏题目计数、棱镜题目对照（若有）、`practice.js` 旧入口。校对 PATCH 成功后 `dropPointStudy(cid,pid)`（内容变→缓存废，与 dropSourceText 同理）。
5. **装载反馈**：题目装载中按钮禁用 + 文案"正在准备题目…"；失败 notify 中文且停留原界面（与 showSource 同纪律）。
6. **迁移顺序**：后端先行（旧前端拿新摘要会缺题目 → **必须同版部署**，不像 summary-split 可独立回滚）；因此部署 = jar + public 一起上，回滚 = 两个一起回。

## Risks / Trade-offs

- 同版耦合：前后端必须一起部署（记入 deploy 手册；canary 的认证门探测顺带盯活）。
- 校对后缓存失效依赖 PATCH 路径全覆盖：review 端点也要 drop（题目可能经 review 写回）。
- 摘要对账测试的白名单扩充必须同步，否则 StoreTest 逐字段对账即红（这是保护网，不是障碍）。

## Migration Plan

后端（裁剪+端点+测试）∥ 前端（缓存+消费点+测试）→ 集成全门禁 → jar+public 同版上云 → 公网回归（首屏体积对比、练习开始、罗盘、组卷、校对后重进）。

## Open Questions

- `quote` 未来是否也下沉？等本件落地测得真实体积再定。
