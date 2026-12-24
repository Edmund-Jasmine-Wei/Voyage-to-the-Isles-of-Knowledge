# Tasks: review-loop-merge

## 1. 后端

- [x] 1.1 ensureColumn 增 fragments.self_ok/self_next；schema.sql 同步
- [x] 1.2 fragmentDict 输出 selfOk/selfNext；POST /api/fragments/{id}/selftest（ok→+3d，stuck→+1d，非法 id 404）
- [x] 1.3 import/备份往返透传两字段；Java 测试（自评落库、到期字段、往返）

## 2. 前端

- [x] 2.1 `maskSpot` 遮词规则 + 自测弹窗（遮位渲染、点开核对、记住了/还需练、自动推进、跳过说明）
- [x] 2.2 碎片页队列头部（到期 N / 引导文案 / 两条规则一句话）+ fragmentCard 状态 chip
- [x] 2.3 线索详情"复述本线"：逐环隐藏/核对/继续，末尾自评，卡住→"直接开庭"入口
- [x] 2.4 Node 测试：遮点规则、跳过、队列到期、复述形状

## 3. 验证

- [x] 3.1 全门禁：mvn、node --test、a11y 19/19
- [x] 3.2 浏览器 E2E：自测一条记住了（chip 出现、+3 天）→ 复述一条线索 → 卡住进法庭 → 截图
- [x] 3.3 重打 jar 恢复服务
