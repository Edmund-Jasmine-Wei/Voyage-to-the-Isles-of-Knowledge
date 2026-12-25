# Design: ai-debate-boost

## Context

见 proposal.md。AiProxy.complete 已带 503（未配置）与共享 HttpClient；ApiController 的 /api/ai 已有 AI_SLOTS 信号量限流可复用；tutor.js 的 ask() 提供了"先核 /api/status 再发送"的前端纪律范本；court-debate 的回合结构（kind/frag/keywords）已就位。

## Goals / Non-Goals

**Goals:** 一个 boost 端点 + 前端开关与候选回退；判决书加一列计数。

**Non-Goals:** 不做模型判分、不做整局 AI 出题、不做流式输出、不改本地模板逻辑。

## Decisions

1. **端点**：POST /api/threads/{id}/boost {round:{kind,quote,claim}} → AiProxy.complete(system 固定四行纪律 prompt, prompt=JSON)；响应解析 {question,taunt,keywords[]}，逐字段校验（question≤120 字、taunt≤40 字、keywords≤3 且均为≤6 字中文串），任一不合规 → 返回 {fallback:true} 由前端用本地模板。限流复用 AI_SLOTS（429 同 /api/ai）。
2. **前端开关**：localStorage 'zhiyu.debate.boost' = '1' 才开；顶栏胶囊按钮显示「AI 增强 · 关/开」；开时每次生成回合先试 boost（3s 超时），失败静默回退并 toast 一次。
3. **记档**：debate.boosts 计数；db-save payload rounds 不变、新增 boosts 字段 → debates.rounds_json 内每场存 {boosts:n}（rounds 数组外加包装对象会破坏既有读取，故把 boosts 放进 outcome 字符串？否——新增列 debates.boosts INTEGER DEFAULT 0，ensureColumn 迁移）。
4. **摘录最小化**：quote 截断 800 字；claim 截断 200 字；服务端再校验一次长度，超长直接 400（不发送）。

## Risks / Trade-offs

- 模型台词可能破坏"中二但克制"的语气：system prompt 明写语气约束 + 长度上限 + 前端可换回。
- boosts 新列需 ensureColumn：已有迁移器，零风险。

## Migration Plan

后端先行（端点+列），前端开关随后；开关默认关使行为对老用户零变化。

## Open Questions

- 增强是否也用于棱镜的"差异注记"？本 change 不做，留观察。
