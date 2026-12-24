# Proposal: source-prism

## Why

线索论证化的两大缺口——"缺反例/缺限制"与"同一概念各资料说法不一致"——需要资料棱镜来补：把同一概念在多份资料里的原句并排对照，让人判断差异后以"支持/限制/反例"角色并入线索。claim-thread-backbone 已备好 role/why 数据结构与本入口挂点（data-slot="prism"）。

## What Changes

- 新增"资料棱镜"视图（宽弹窗，从线索详情"从棱镜找对照"进入）：输入/选择概念 → 在本机全部资料原文里检索命中句 → 按资料分列并排展示，每句带资料名与页码坐标。
- 每个命中句可标注意见（支持/限制/反例/仅对照），选"并入线索"经确认后创建碎片并挂入当前线索对应角色；未确认前不改动线索。
- 诚实空态：没有命中就说"资料中没有找到"，列出已扫描的资料清单，绝不编造相近句；文本相近但不同的句子作为"候选"降格展示、由人判断。
- 纯本地实现：检索与分词全部在前端对已加载的工作区数据完成，不调用 AI；AI 接入后仅作为可选增强（本 change 不做）。

## Capabilities

### New Capabilities

- `source-prism`: 同一概念跨资料对照、人工判定角色、确认后并入线索的行为契约。

### Modified Capabilities

- `claim-threads`: 线索详情的棱镜挂点从禁用态变为可用入口（新增场景，不改既有需求）。

## Impact

- 前端：新增 `public/prism.js`、`public/prism.css`；`fragments.js` 启用 data-slot="prism" 按钮；`index.html` 挂载。
- 后端：零改动（复用 POST /api/fragments 与 PATCH /api/threads 成员形状）。
- 测试：Node 新增 prism 用例；Java 无新增。
