# Tasks: ai-debate-boost

## 1. 后端

- [ ] 1.1 ensureColumn debates.boosts；schema.sql 同步
- [ ] 1.2 POST /api/threads/{id}/boost：AI_SLOTS 限流、长度校验 400、未配置 503、响应校验失败返回 fallback:true
- [ ] 1.3 addDebate 接收 boosts 并落库；threadDict 透出
- [ ] 1.4 Java 测试：未配置 503、超长 400、fallback 形状、boosts 往返

## 2. 前端（等 fidelity 工作流释放 debate.js 后执行）

- [ ] 2.1 顶栏开关（默认关、localStorage 持久化、未接入置灰+指引）
- [ ] 2.2 回合生成先试 boost（3s 超时静默回退 + 一次 toast）；候选标注与"换回本地模板"
- [ ] 2.3 提示 chips 附模型候选词（来源标注）；boosts 计数进判决书"借模型 n 次"

## 3. 验证

- [ ] 3.1 Node 测试：开关默认关、回退路径、计数
- [ ] 3.2 全门禁 + 重打 jar
