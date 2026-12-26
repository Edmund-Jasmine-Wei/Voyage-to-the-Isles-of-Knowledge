# Spec Delta

## ADDED Requirements

### Requirement: 写操作去重与客户端口径
写端点 SHALL 接受可选的 `X-Op-Id` 请求头（客户端生成的操作标识）。同一 `uid + X-Op-Id` 重复到达时，服务 MUST NOT 二次产生增量效果（如 review 的 tries/streak/排期变化、attempts 插入、debates/fragments/threads 行复制），并 SHALL 返回与首次一致的成功响应。不带 `X-Op-Id` 的请求保持既有语义不变。`POST /api/courses/{id}/review` 既有的客户端 `day` 口径（按用户作答日排期）SHALL 作为契约固定：带 `day` 时排期以该日为准。`PATCH /api/threads/{id}` SHALL 支持可选 `base.updated`：与服务端当前值不一致时 MUST 返回 409 与中文错误，且数据不变。

#### Scenario: 重放不双计
- **WHEN** 同一 `X-Op-Id` 的 review 请求因网络重试被送达两次
- **THEN** 该考点的 tries/streak/下次复习日只按一次作答变化，两次响应一致

#### Scenario: 不带头即旧语义
- **WHEN** 客户端不带 `X-Op-Id` 调用写端点
- **THEN** 行为与本次扩展之前完全一致（既有测试全绿）

#### Scenario: 离线作答按作答日排期
- **WHEN** 离线攒下的 review 在两天后补传并携带原始 `day`
- **THEN** 该次作答计入原始日期而非补传当天，复习排期不因延迟而失真

#### Scenario: 线索乐观护栏 409
- **WHEN** `PATCH /api/threads/{id}` 携带的 `base.updated` 与库中当前值不一致
- **THEN** 返回 409 与中文错误，线索不被覆盖
