# Tasks: lazy-study-content

## 组 1 · 后端

- [ ] 1.1 `Store.pointDict` 摘要分支去 `questions/flashcards`；StoreTest 逐字段对账白名单同步扩充；摘要字节断言收紧（study 前体积 < 现摘要一半）
- [ ] 1.2 `Store.pointStudyJson(courseId,pointId)`（考点不在课程/不存在 → 404）；`WebApiController` 新 GET 路由走 `writeRevalidatable`；GuardFilter 形状表加 study 路由 no-cache
- [ ] 1.3 Java 测试：study 端点 200/304/404/ETag 形状、摘要不含题目闪卡、全量形态与备份零变化（既有对账不破）

## 组 2 · 前端

- [ ] 2.1 core.js：`pointStudyCache/ensurePointStudy/dropPointStudy`（与 sourceText 同构：并发去重、回灌、失败不缓存、volatile 直读）
- [ ] 2.2 消费点前置：startQuiz/quizAction 题面、闪卡 dealNextCard、罗盘 beginQuiz、限时组卷、航线卡挑战栏、校对 PATCH 与 review 写回后 drop
- [ ] 2.3 装载反馈：按钮禁用+"正在准备题目…"；失败中文 notify 停留原界面
- [ ] 2.4 Node 测试：ensure 并发单请求、回灌、失败重试、drop 后重取、消费点装载断言

## 组 3 · 集成上线

- [ ] 3.1 全门禁（mvn/node/validate）+ 重打 jar+public **同版**部署（回滚也同版，deploy.md 记一句）
- [ ] 3.2 公网回归：首屏字节对比（目标 ≤250KB）、练习开始/闪卡/罗盘/组卷/校对后重进、canary 绿
- [ ] 3.3 文档：deploy.md 同版部署注记；归档变更同步 local-service-contract
