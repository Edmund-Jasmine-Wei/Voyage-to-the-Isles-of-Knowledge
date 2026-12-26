# Proposal

## Why

App（TWA/PWA）用户断网时现在只能看到静态壳甚至白屏，数据层完全不可用；而复习练习恰恰是通勤、宿舍断网、地下图书馆等离线场景需求最强的时刻。lazy-study-content 上线后，题目/闪卡已有按需回源单点（`ensurePointStudy`），把"用过的内容"沉淀成本地副本的成本极低——现在做离线，架构顺风。

## What Changes

- Service Worker 从"纯网络优先的影子缓存"升级为**可靠的离线壳**：安装期预缓存全部静态资产（≈2.4MB）、导航请求离线兜底、缓存版本随发版自动滚动、申请持久存储。
- 新增**离线数据快照层**（IndexedDB `zhiyu-offline`：workspace / study / texts / outbox 四表）：前端在 `request()` 单点镜像 GET 响应；断网启动从"volatile 示例数据"升级为**第四种启动态 offlineSnapshot**——本人真实数据，可浏览、可练习。
- 新增**写操作离线队列与自动补传**：练习记录、碎片自测、潮汐排期、碎片/线索编辑、法庭留档等小 JSON 写离线入队（FIFO、write-through 落盘、客户端 operationId），联网后"打开即补"重放；401 暂停等重登、403/4xx 列明待处理清单，绝不静默丢数据。
- 后端配套（**BREAKING 无**，纯新增）：`op_ledger` 去重表 + 写端点接受 `X-Op-Id`（命中重复返回首次结果）；review 接受客户端 `day` 口径（已有能力，纳入契约）；`PATCH /api/threads/{id}` 支持 `base.updated` 乐观护栏（409）。
- 离线**功能级禁用清单**（置灰+中文原因，不排队）：登录/注册/找回、AI 答疑、题库生成、资料解析导入、备份导入导出、管理面板。
- 明确语义边界：离线写为**单设备队列**模型；多设备并发离线不在本件范围（409 护栏只防覆盖，不做字段级合并）。
- 同步改写 `docs/app-plan.md` 的旧口径（"数据层无法离线"→ 本能力）。

## Capabilities

### New Capabilities
- `offline-continuity`: 断网时的可打开、可读、可练与联网后的自动补传行为——壳资产、数据快照、启动态机（normal/volatile/offlineSnapshot/bootError）、写队列与重放协议、离线禁用面与用户告知。

### Modified Capabilities
- `local-service-contract`: 新增写端点操作去重（`X-Op-Id` + `op_ledger`）与线索乐观并发护栏（`base.updated`→409）的契约要求。

## Impact

- **代码**：`public/sw.js`、`public/core.js`（request 单点+快照层+outbox）、`public/app.js`（启动态与横幅）、`public/auth.js`（离线登录提示）、`imports/generate/transfer` 等禁用面小改；`java` 侧 `Store`（op_ledger 迁移）、`WebApiController`/`ApiController`（去重与 409）。
- **测试**：Node 侧新增离线态测试（vm 沙箱模拟 fetch 失败/IndexedDB 垫片）；Java 侧 op_ledger 去重、409、day 口径测试。
- **硬前提**：lazy-study-content 已于 2026-12-26 上线归档，`ensurePointStudy/dropPointStudy` 单点已就绪——本件全部挂点成立。
- **部署**：jar+public 同版（延续 lazy-study 纪律）；旧后端+新前端可运行（队列仅在新后端才启用去重，需按 design.md 降级路径）。
- **风险面**：TWA/WebView 存储持久性、iOS 清洗、重放风暴撞限流——见 design.md 缓解条款；真机实测项列入 tasks。
