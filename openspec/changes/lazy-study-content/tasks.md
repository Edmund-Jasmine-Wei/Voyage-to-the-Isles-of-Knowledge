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

- [ ] 3.1 全门禁（mvn/node/validate）+ 重打 jar+public **同版**部署（回滚也同版，deploy.md 记一句）（实况：mvn exit 0 / node 122-122 exit 0 / openspec --strict 通过；新肥包已本机同版复岗 8765；彩排实例（220 点×6 题 3 卡，临时目录 8899）摘要 314KB 对一期形态 2.42MB（−87%）、study 200/304/404/ETag/no-cache 全中、备份仍全量。**云侧同版部署+回归被本机 auto 权限门拦下（生产部署需用户点头），待批后勾**）
- [ ] 3.2 公网回归：首屏字节对比（目标 ≤250KB）、练习开始/闪卡/罗盘/组卷/校对后重进、canary 绿（实况：本机真实库先行对账——摘要 293.4KB vs 一期形态 595.5KB（−50.7%）、全量 801.4KB；公网段随 3.1 云部署一起补）
- [ ] 3.3 文档：deploy.md 同版部署注记；归档变更同步 local-service-contract
