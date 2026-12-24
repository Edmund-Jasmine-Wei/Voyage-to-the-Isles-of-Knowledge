# Design: review-loop-merge

## Context

见 proposal.md。主线三环（详情/棱镜/法庭）已上线；fragments 表无自测字段；ensureColumn 迁移器已就位；碎片页 fragmentList / fragmentCard 与线索弹窗 renderThreadModal 是落点。

## Goals / Non-Goals

**Goals:** 两个仪式（遮词自测、复述）+ 两个后端列 + 一个端点；把 25/26 的精华收进现有页面，不新增路由。

**Non-Goals:** 不做间隔重复算法（固定 +3/+1 天）、不做自测历史表、不做独立页面、不复述语音输入。

## Decisions

1. **遮点选择（本地规则，样稿 25）**：`maskSpot(quote)` 依次尝试：`「…」`引号内 ≥2 字词 → 句末（。！？前）2-4 字中文段 → 最长连续中文段（≥3 字）；都不满足返回 null → 该条计入跳过。渲染：原句中该子串替换为 `____（N 字）`；核对态用 mark 高亮。
2. **排期两规则**：ok → now+3d；stuck → now+1d。到期 = self_next>0 且 ≤now。规则原文写在队列头部一句话里。
3. **后端**：`fragments.self_ok INTEGER DEFAULT 0`、`self_next INTEGER DEFAULT 0`（ensureColumn）；`POST /api/fragments/{id}/selftest {ok:boolean}` → 返回更新后的 fragment；fragmentDict 输出 `selfOk/selfNext`；validateV2 fragments 透传两字段、insertFragment 写入。
4. **前端落点**：fragmentList 头部队列条（N 到期 / 引导文案）+ "开始自测" 打开自测弹窗（一次一条，自动推进）；renderThreadModal 动作区加"复述本线"→ 复用 pop 的复述视图（隐藏环卡 + 逐环 reveal + 自评 + 卡住→open-debate）。
5. **状态标记**：fragmentCard 底部 chip：`✓ 记住了 · M月D日再来` / `还需练 · 明天再来` / 无记录不显示。

## Risks / Trade-offs

- 遮点可能遮到无意义词：规则上限三条且可跳过，宁可少出题。
- self_next 与考点复习计划（point track）是两套时钟，页面文案明确"碎片的自测"不冒充课程计划。

## Migration Plan

ensureColumn 加列，旧库默认 0；回滚 = 前端隐藏入口。

## Open Questions

- 复述完成是否也写 debates？（否——复述无对抗，留白；答辩才立案。）
