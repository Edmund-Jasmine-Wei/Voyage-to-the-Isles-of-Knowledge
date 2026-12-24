# Proposal: review-loop-merge

## Why

样稿 25/26/27 三张复习闭环稿各做各的页面，用户判定"太庞杂"。定稿整合：角色标注已并入线索详情（已完成）；**碎片自测（遮词回忆）作为原子动作**挂在碎片页与线索页；**线索复述作为仪式**并入线索详情，卡住时引导"直接开庭"接法庭论辩。一条主线：拾取 → 串线（角色/理由）→ 自测（记没记住）→ 复述（说不说得出）→ 答辩（扛不扛得住质疑）。

## What Changes

- 后端：fragments 增 `self_ok`（0 未测/1 记住了/2 还需练）与 `self_next`（下次自测时间戳）两列（复用 ensureColumn）；新端点 `POST /api/fragments/<id>/selftest {ok}`，记住了 +3 天、还需练 +1 天；workspace/备份往返。
- 碎片页：到期的自测队列（"今日自测 N 条"入口）；自测弹窗 = 本地遮词（句末关键词/最长中文段/引号内优先，遮不了就跳过不硬出题）→ 回忆 → 点开核对 → 记住了/还需练。
- 线索详情：新增"复述本线"——按链序隐藏引文只留钩子，逐环回忆点开核对，末尾自评"说清了/卡住了"，卡住引导"直接开庭"（复用 #debate）。
- 不做：独立自测页、相似度算法、AI 判词、间隔重复的复杂调度（只用两条诚实规则）。

## Capabilities

### New Capabilities

- `active-recall`: 遮词自测与线索复述两个主动回忆仪式的行为契约。

### Modified Capabilities

- `claim-threads`: 线索详情新增"复述本线"入口（既有需求文本不变，追加场景到"缺口只邀请不打分"之外单列一条新需求不合适——归入本能力，claim-threads 无需求变更）。

## Impact

- 后端：schema.sql 无新表；Store ensureColumn+2 列、fragmentDict、selftest 方法、import 透传；WebApiController 一个端点。
- 前端：fragments.js（自测队列/弹窗/复述模式）、fragments.css、app.js case。
- 测试：Java 自测列往返；Node 遮词规则/队列/复述形状。
