# Design: route-card

## Context

见 proposal.md。线索数据（claim/members/why/open）与碎片出处（sourceId/page）已足够组卡；导入侧复用 POST /api/threads 与 POST /api/fragments（quote 逐字校验兜底）。样稿 33 的二维码被审校判为"假装"——本实现不做二维码，双通道 = .zyroute 文件 + 可复制文本。

## Goals / Non-Goals

**Goals:** 导出闸门三勾（两必一选）、纸卡预览、.zyroute 下载/文本复制/打印；导入逐站三选一建线索。

**Non-Goals:** 二维码、航线合并对比（样稿状态③，留后续）、封面裁切版、服务端分享链路。

## Decisions

1. **`.zyroute` 形状**：`{v:1, claim, why, stations:[{quote, source, page, role?}], exportedAt, author}`；author 取本机显示名且可清空（个人信息闸门对应它）。
2. **航线图**：内联 SVG，站=编号圆点，实线=阅读顺序，虚线=共享双字词对照（复用 sharedBigram），图例两句人话；与站列表编号一一对应。
3. **闸门状态**：内存态（不持久化），每次开导出弹窗重置；必勾未齐 → 按钮 disabled + 一句原因。
4. **导入候选**：对每站 quote，在本机所有页文本里找包含该 quote 的句子（精确）→ 直接可替换；否则共享双字词≥2 的句子为候选（标注"文本相似候选，不是判定"）；都没有 → 仅"保留外部/跳过"。
5. **代码落点**：`public/route.js`（组卡/闸门/下载/导入 ~200 行）、`public/route.css`（纸卡浅色 + 打印样式 @media print 只留卡）。

## Risks / Trade-offs

- 打印样式与弹窗层级冲突：@media print 隐藏 body 其余、只留 .route-card。
- .zyroute 体积：stations 上限 20，quote ≤ 500 字，文件 <50KB。

## Migration Plan

纯前端增量；回滚 = 去掉两个入口按钮。

## Open Questions

- 航线合并（样稿状态③）何时做：等真实分享发生后再定，本 change 不做。
