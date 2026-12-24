# Tasks: court-debate

## 1. 后端：答辩记录

- [x] 1.1 `schema.sql`：新增 debates 表
- [x] 1.2 `Store.java`：addDebate(threadId,rounds,outcome) 校验并落库；threadDict 附最近 5 条 debates；import/backup 往返
- [x] 1.3 `WebApiController`：POST /api/threads/{id}/debates
- [x] 1.4 Java 测试：写入/读取/往返/非法 outcome 拒绝

## 2. 前端：法庭页

- [x] 2.1 `debate.js` 状态机：回合生成（模板+关键词抽取）、空稿不受理、提示记档、自评扣血、终局判决书
- [x] 2.2 `debate.js` 视图：法庭横楣（怪 HP 触手/玩家心血贝/计时）、论断板、作答区、核对分栏（证据弹带+引文卡）、判决书卡
- [x] 2.3 `debate.css`：深色族令牌、弹道带几何（不压文字）、reduced-motion 降级、≤640 单列
- [x] 2.4 路由与入口：app.js `#debate/<tid>`；fragments.js 启用"挑战这条主张"；判决摘要行显示
- [x] 2.5 "存进线索"：POST debates + 反例回合可一键追加 thread.open；返回线索见摘要

## 3. 验证

- [x] 3.1 Node 测试：回合生成形状、关键词停用、空稿闸、命中计算、判决 payload 形状
- [x] 3.2 Java 全量测试绿
- [x] 3.3 浏览器 E2E：真实线索开庭→拒空稿→用提示→作答→自评双向→判决书存线索→回详情见摘要；截图
- [x] 3.4 a11y 19/19 + 重打 jar 恢复服务
