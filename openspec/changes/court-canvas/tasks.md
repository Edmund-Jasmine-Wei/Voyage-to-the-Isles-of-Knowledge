# Tasks: court-canvas

## 组 1 · 后端

- [ ] 1.1 Store：threads.ensureColumn case_no；启动迁移回填（created 升序）；createThread 取 max+1；threadDict 输出 caseNo；存量旧库升级路径测试
- [ ] 1.2 Store.cleanRounds：round text 截断 180 字符（叠加既有 32KB 帽内）；Java 测试（案号递增/不复用/回填、text 截断、旧记录无 text 读出不变）

## 组 2 · 前端（debate.js/debate.css/fragments.js）

- [x] 2.1 案号贯穿：大厅卷宗、庭审页眉"第 N 案 · 课程名"、判决书卷号、线索卡与 peek
- [x] 2.2 流程条：页眉回合节点三态（已过盖章/当前亮/未到灰），数据源 dbRounds 现状
- [x] 2.3 暂缓与待补庭：defer 按钮→log 记 deferred、不扣血不进 review；末回合后 phase='defer' 逐问回面（禁再缓）；判决书待补区
- [x] 2.4 胜诉余晖：取线程最早 debates 记录 vs 本次逐 kind 并排 details；判词规则表（仅事实措辞）；无 text 诚实降级
- [x] 2.5 盖标与铜版画锚点：借提示红圆章 CSS；页眉/印章 SVG 剪影（摘样稿 46）
- [x] 2.6 Node 测试：案号渲染、defer 流转（暂缓→待补庭→作答/卡住）、血量不变断言、对比卡降级、判词表

## 组 3 · 集成

- [ ] 3.1 全门禁（mvn/node/validate）+ headless 实测：完整一局含暂缓路径 + 判决书余晖截图目检
- [ ] 3.2 随下一次合并部署上云；full_tour 回归；归档变更同步 court-debate 主规格
