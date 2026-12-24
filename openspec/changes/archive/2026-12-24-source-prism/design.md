# Design: source-prism

## Context

见 proposal.md。工作区负载已含每份资料每页全文（sources[].pages[].text）与全部碎片；claim-thread-backbone 已提供 members {id,role,why} 与 POST /api/fragments（quote 必须逐字存在于资料页文本，服务端校验）。棱镜需要的一切数据都已在客户端内存里。

## Goals / Non-Goals

**Goals:** 一个宽弹窗完成"检索→对照→判定→并入"闭环；零后端改动；离线可用。

**Non-Goals:** 不做 AI 语义扩展检索、不做相似度算法、不做跨课程概念库沉淀、不做棱镜独立路由页。

## Decisions

1. **命中句提取**：对每个 source page 文本按 `[。！？；\n]` 切句，逐句判断是否包含概念词（精确子串）→ 命中区；否则计算与概念词的最长共享双字中文词（≥2 字）→ 候选区并标注共享词。*备选*：整段上下文展示——被否，句子级并排才是"说法对照"的最小可比单元。
2. **分组展示**：列 = 资料（含课程名），行内卡片 = 命中句 + 页码 + 意见按钮组；不做样稿 30 的"定义/组成/例子"行矩阵（那需要语义抽取，超出本地能力边界，避免假结构）。
3. **并入即两步 API**：POST /api/fragments（courseId/sourceId/page/quote 用命中句原文与偏移）→ PATCH /api/threads 追加成员 {id,role,why:草稿}；理由草稿模板"棱镜对照：与『<概念>』在《<资料名>》第 N 页的说法可能不同——由你改写"，用户可再编辑。
4. **预填概念**：打开时取线索成员标题/引文里出现次数最多的双字以上中文词 + 线索主张里的候选词，用户可改。
5. **代码落点**：新 `public/prism.js`（视图+逻辑，约 150 行）与 `public/prism.css`；fragments.js 的 disabled 按钮改为 `data-do="open-prism" data-t=...`；app.js 加两个 case。

## Risks / Trade-offs

- 大资料全量切句的耗时：页面文本总量在 MB 级以内，一次性 split+includes 在百毫秒级；仍加 30ms 防抖与"已扫描 N 份资料"进度文案。
- 切句误伤（缩写句点）：可接受——展示用途，并入时 quote 用原句子串且服务端逐字校验兜底。
- 同句重复命中：按 (sourceId,page,offset) 去重。

## Migration Plan

纯增量前端文件 + 一处按钮替换；无数据迁移。回滚 = 恢复 disabled 按钮。

## Open Questions

- 并入时是否自动滚动定位到线索链尾部——实现时看弹窗层级体验决定。
