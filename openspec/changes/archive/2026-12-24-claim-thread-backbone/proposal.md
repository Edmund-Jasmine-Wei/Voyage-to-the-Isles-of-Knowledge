# Proposal: claim-thread-backbone

## Why

线索目前是"碎片的有序列表"，无法承载我们定下的旗舰方向：把线索升级为**可验证、可挑战的理解**（主张 → 证据 → 推理 → 反例/限制 → 未解决）。资料棱镜（并入反例/限制）、法庭论辩（对主张发起挑战）、复习闭环（按角色自测）都依赖这套数据结构；不先立主线，后续三个功能各自造轮子。

## What Changes

- `threads` 表新增：`claim`（主张，默认取 title）、`open_json`（未解决问题数组）。
- `thread_fragments` 表新增：`role`（定义/例子/结论/支持/限制/反例/空）、`why`（这条为什么连进来，用户可改）。
- 新增列迁移器：启动时按 `PRAGMA table_info` 幂等 `ALTER TABLE ... ADD COLUMN`（当前 schema.sql 只能建表，无法给存量库加列）。
- API：`PATCH /api/threads/<id>` 支持 claim/open；成员接口支持 role/why；workspace 负载透出这些字段。
- 前端线索详情页重写为样稿 28 的结构：主张大字 → 证据链（角色胶囊、连线理由、出处）→ 缺口提醒（缺例子/缺反例，只邀请不催促）→ 未解决槽；系统按共享词给出"候选推理/候选关联"，一律**人确认后**才写入。
- 不做（留给后续 change）：棱镜对照页、法庭论辩、自测列、潮汐、航线卡。本 change 只保证它们需要的字段与页面挂点已就位。

## Capabilities

### New Capabilities

- `claim-threads`: 线索作为论证单元的持久行为——主张、角色化证据、连线理由、缺口与未解决问题，以及"候选建议 + 人工确认"的编辑纪律。

### Modified Capabilities

（无。`local-service-contract` 现有需求不变；新增字段由 `claim-threads` Own。）

## Impact

- `java/src/main/resources/schema.sql`、`Store.java`（迁移器 + threads/成员读写）、`WebApiController.java`（PATCH 透传）。
- `public/fragments.js`（openThread 详情重写）、`public/fragments.css`、可能新增 `claim.css/js` 挂点。
- 测试：`StoreTest`/`FragmentThreadRoutesTest` 扩展；Java 与 Node 双端点一致性测试需同步。
- 数据兼容：旧库自动加列，旧线索 claim 为空时以 title 呈现，不强制填写。
