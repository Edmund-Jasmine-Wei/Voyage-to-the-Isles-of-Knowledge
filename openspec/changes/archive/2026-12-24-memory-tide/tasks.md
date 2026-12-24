# Tasks: memory-tide

## 1. 后端

- [x] 1.1 `Store.schedulePoint(pointId, day)`：更新/补建 point_progress.next；touchCourse
- [x] 1.2 `POST /api/points/{id}/schedule`（day 必须 YYYY-MM-DD）；Java 测试（幂等、无行补建、非法 400）

## 2. 前端

- [x] 2.1 `tide.js`：信号聚合与深度公式（纯函数 tideSignals(courses) 可测）、SVG 海图（潮位线/沉没字/浮标/月/船/刻度）、注记开关、退潮计划前三 + 捞起
- [x] 2.2 `tide.css`：深色族血统、只糊字不糊注记、420 纵向剖面、reduced-motion
- [x] 2.3 路由 `#tide` + 外壳隐藏 + plan/home 入口 + index.html 挂载

## 3. 验证

- [x] 3.1 Node 测试：深度公式三信号、零记录空态、已排幂等显示
- [x] 3.2 浏览器 E2E：捞起→计划页出现→刷新仍在；注记开关；420 无溢出；截图
- [x] 3.3 全门禁 + 重打 jar 恢复服务
