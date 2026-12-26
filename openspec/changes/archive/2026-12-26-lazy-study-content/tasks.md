# Tasks: lazy-study-content

## 组 1 · 后端

- [x] 1.1 `Store.pointDict` 摘要分支去 `questions/flashcards`；StoreTest 逐字段对账白名单同步扩充；摘要字节断言收紧（study 前体积 < 现摘要一半）
- [x] 1.2 `Store.pointStudyJson(courseId,pointId)`（考点不在课程/不存在 → 404）；`WebApiController` 新 GET 路由走 `writeRevalidatable`；GuardFilter 形状表加 study 路由 no-cache
- [x] 1.3 Java 测试：study 端点 200/304/404/ETag 形状、摘要不含题目闪卡、全量形态与备份零变化（既有对账不破）

## 组 2 · 前端

- [x] 2.1 core.js：`pointStudyCache/ensurePointStudy/dropPointStudy`（与 sourceText 同构：并发去重、回灌、失败不缓存、volatile 直读）
- [x] 2.2 消费点前置：startQuiz/quizAction 题面、闪卡 dealNextCard、罗盘 beginQuiz、限时组卷、航线卡挑战栏、校对 PATCH 与 review 写回后 drop（实况：罗盘/三室/行海全经 launchStudy 统一前置；route.js 现版无题目计数、review 端点核实只写进度不动题库故无需 drop；另按 grep 实况补上 views.js 详情折叠、workbook 工单升级、tidepost 随信一问回源）
- [x] 2.3 装载反馈：按钮禁用+"正在准备题目…"；失败中文 notify 停留原界面
- [x] 2.4 Node 测试：ensure 并发单请求、回灌、失败重试、drop 后重取、消费点装载断言

## 组 3 · 集成上线

- [x] 3.1 全门禁（mvn/node/validate）+ 重打 jar+public **同版**部署（回滚也同版，deploy.md 记一句）（实况：协调者亲跑 mvn exit 0 / node 122-122 pass 0 fail / openspec --strict valid；commit 1856acc 仅含本件 20 文件工作树干净；肥包 37,553,755B 上云字节校验等、旧 jar+public 备份 `zhiyu.jar.pre-lazy`/`public.pre-lazy.tgz` 可一键回滚；`systemctl restart zhiyu` → active + healthz `{"ok":true}`。**经用户显式点名批准后同版上线**）
- [x] 3.2 公网回归（zhiyuxingzhou.online HTTPS 实测）：登录 200、`?summary=1` 摘要 **57,179B**（owner 60 考点，**≤250KB 达标**）零题库键泄漏（quote=60/track=42 俱在）、全量 127,037B 仍含题库（裁剪比 45%）；study 端点 200 键序 `[questions,flashcards]` + 强 ETag `"2f13aaf6263a9282"`、If-None-Match→304 空正文同 ETag、真课假点 404「考点不存在。」no-cache、假课 404「课程不存在。」、未登录 401、首页/core.js(含 pointStudyCache)/sw(zhiyu-static-v3)/assetlinks/品牌 404 全过。**诚实边界**：API 契约级全中；浏览器点击级（进练习真点一次/罗盘/组卷）本机无工具链未做，前端接线以 node 122/122 + 线上 core.js 含 pointStudyCache 双证替代
- [x] 3.3 文档：deploy.md 同版部署注记见下；归档变更同步 local-service-contract
