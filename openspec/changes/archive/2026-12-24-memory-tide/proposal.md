# Proposal: memory-tide

## Why

三个传播亮点的最后一块：记忆潮汐（样稿 34 美工升级版）。它把"三天后会丢什么"画成一张夜航潮汐海图——不是倒计时焦虑器，而是由到期/答错/久未碰三种真实信号推导的状态镜像，兼作海报级分享画面。主线其他四环都已上线，缺这块，复习的"为什么是现在"就看不见。

## What Changes

- 新增页面 `#tide`（深色夜航族，与行海/罗盘同血统）：跨课程聚合考点 track，潮位线=今天，沉没区手写体字随深度变糊，浮标灯=安全考点。
- 每个视觉元素带信号注记（可开关），页面公示推导规则原文（"规则，非预言"）。
- 退潮计划：按沉没深度取前三，"排进今日"→ 后端新增 schedule 端点把 track.next 置为今天，考点进入今日计划；已排项盖金印。
- 空态诚实：复习记录不足时不画假潮位，说明需要哪三种信号。
- 入口：复习计划页与首页各一个"记忆潮汐"入口。

## Capabilities

### New Capabilities

- `memory-tide`: 潮汐海图的状态推导、诚实标注与捞起动作契约。

### Modified Capabilities

（无。）

## Impact

- 后端：`POST /api/points/{id}/schedule {day}`（写 point_progress.next，无行则建）；Java 测试。
- 前端：新增 `public/tide.js`、`public/tide.css`；app.js 路由与 case；plan/home 入口；index.html 挂载。
