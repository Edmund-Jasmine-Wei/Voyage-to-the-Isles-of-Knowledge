# Proposal: ai-debate-boost

## Why

样稿 35 审校指出：基准写明"AI 是可选增强路径"，但落地只有本地模板一种口径。海难法庭的质询与提示词应可在用户接入模型后选择增强，且**默认关闭、使用记入档案**——与 tutor 的"只有用户主动动作才发送摘录"纪律一致。

## What Changes

- 法庭页顶栏新增「AI 增强 · 关/开」开关（默认关，偏好持久化在 localStorage）。
- 开启且已接入模型时：质询题面与利维坦台词可请求模型改写（POST /api/threads/{id}/boost），payload 只含该回合对应碎片的引文与主张，不含学习记录；未接入模型时开关置灰并说明。
- 增强结果仅作候选：题面旁标注"模型改写 · 可换回本地模板"，一键回退；每次增强调用次数写入判决书（"借模型 n 次"）。
- 后端新增 boost 端点：复用 AiProxy 与 AI_SLOTS 限流；模型未配置返回 503；响应校验（长度/字段）失败回退本地模板并不报错。

## Capabilities

### New Capabilities

- `ai-debate-boost`: 法庭论辩的可选模型增强契约（默认关、最小摘录、可回退、记档）。

### Modified Capabilities

- `court-debate`: 提示与题面来源新增"模型增强候选"路径，但主观作答与自评纪律不变（追加场景）。

## Impact

- 后端：WebApiController 一个端点 + Store/Generator 无改动；Java 测试（未配置 503、限流复用）。
- 前端：debate.js 开关与 boost 调用（等 fidelity 工作流释放文件后接）、debate.css 开关样式。
- 文档：判决书字段新增"借模型 n 次"。
