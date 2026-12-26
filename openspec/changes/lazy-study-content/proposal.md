# Proposal: lazy-study-content

## Why

workspace-summary-split 把首屏从 820KB 砍到 638KB（−22%），但剩余体积的大头已查明：**每个考点的 questions/flashcards 仍随摘要全量下发**（348 个考点的题目+闪卡约占摘要的 70%+）。用户打开网站时，绝大多数题目根本不会被立刻用到——练习时才需要。移动端弱网下这几百 KB 直接决定首屏速度。

## What Changes

- 摘要形态（`?summary=1`）进一步裁剪：`points` 不再含 `questions` 与 `flashcards`（`quote` 保留——它是线索/遮词/法庭的常驻引用，且体积小）
- 新增按需取端点：`GET /api/courses/{id}/points/{pid}/study` → `{questions, flashcards}`，与 source text 同规格（强 ETag、304、no-cache 回源校验）
- 前端 `ensurePointStudy(course, point)`：Promise 缓存、并发去重、失败不缓存、错误中文提示——完全复用 `ensureSourceText` 的成熟模式
- 消费点前置装载：练习开始（选择/挖空/闪卡）、罗盘、限时组卷、航线卡出题栏、棱镜的题目对照——凡读 `p.questions/p.flashcards` 的路径
- v2 备份/导出**不受影响**（全量形态是备份源，既有测试已锁）

## Capabilities

### Modified Capabilities

- `local-service-contract`: 摘要形态裁剪范围扩大 + 学习内容按需取的新需求

## Impact

- 后端：`Store.workspaceSummary` 摘要分支去 questions/flashcards；新 `pointStudyJson`；路由/ETag 复用现有件
- 前端：core.js 加 `pointStudyCache/ensurePointStudy`；practice.js/practice-room.js/compass.js/route.js/prism.js 消费点前置（DS 会话当前在改这些文件——**实施必须等 DS 提交后开工**）
- 体积预期：真实库首屏 638KB → 约 150–220KB（相对原始 820KB 累计 −73%~−82%）
- 测试：Java 摘要对账白名单扩充；Node 消费点装载断言
