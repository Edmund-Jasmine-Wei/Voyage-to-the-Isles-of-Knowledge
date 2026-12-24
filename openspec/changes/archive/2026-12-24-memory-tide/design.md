# Design: memory-tide

## Context

见 proposal.md。point_progress 已有 next（dateKey 字符串 YYYY-MM-DD）、miss、last、day、mode 字段，todayPlan 以 `track.next<=day` 判定到期——"排进今日"只需把 next 写成今天。跨课程聚合在客户端完成（state.courses 全量已在内存）。

## Goals / Non-Goals

**Goals:** 一张 SVG 夜航海图 + 退潮计划列表 + schedule 端点；420 专属构图（非桌面裁切）。

**Non-Goals:** 不做逐日潮位预报（只画今天一条实线 + 明天/三天后两条按当日到期枚数推算的虚线，并注明推算规则）；不做历史潮汐回放；不做分享图导出（打印即可）。

## Decisions

1. **深度公式**（公示）：`沉没 = max(逾期天数+1（到期）, miss（答错）, (距上次天数−7)÷3 取整（久未碰）)`，≥1 即沉；y = 潮位线 + 深度 × 每层像素，深度同时驱动透明度/模糊（只糊字，注记不糊——样稿 34 审校教训）。
2. **排布**：横轴按课程分带（课程名衬线标签），同课程考点纵向错开槽位（SLOTS 复用样稿 34 的防叠字方案）；上限 24 个沉没点，超出折叠为"还有 N 个，按深度已排序"。
3. **注记**：每点一行小字 `到期 · 逾期 2 天` 等（取最强信号），开关按钮控制 class；纯氛围元素在图例声明。
4. **捞起**：`POST /api/points/{id}/schedule {day}`：Store.schedulePoint——UPDATE point_progress SET next=? WHERE point_id=?，无行则 INSERT 默认行 + next；返回 {ok}；幂等（重复写同值）。已排项（next==today）画金印不消失。
5. **路由与入口**：`#tide` 新 page（沉浸深色，body:has(#tidemap) 隐藏外壳）；plan 页头部与 home 空态区各加入口按钮。
6. **420 构图**：媒体查询切纵向剖面（潮位线横贯，深度向下 3 档压缩），注记默认关。

## Risks / Trade-offs

- next 语义复用：todayPlan 已按 next<=day 出队，捞起会同时影响计划与罗盘待复习显示——语义一致，可接受。
- 大量考点时 SVG 密度：24 上限 + 折叠说明。

## Migration Plan

无表结构变更（point_progress.next 已存在）；回滚 = 移除入口。

## Open Questions

- 明天/三天后虚线是否值得做：实现时若推算文案超过一行就砍掉，只留今天。
