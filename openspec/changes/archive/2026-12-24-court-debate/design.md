# Design: court-debate

## Context

见 proposal.md。主线数据（claim/members/role/why/open）与入口挂点已就位；罗盘练习页（compass.js/css）验证了"深色全页 + 复用现有外壳隐藏法（body:has）"的模式，法庭页沿用。debates 是首张全新表，schema.sql 的 CREATE IF NOT EXISTS 天然免迁移。

## Goals / Non-Goals

**Goals:** 单页闭环：开庭→质询→作答→核对→扣血→判决书→留档；本地模板零 AI 依赖；AI 接入后仅替换题面文案生成（预留函数位）。

**Non-Goals:** 不做音效/立绘动画引擎（SVG 剪影 + CSS 动画足够）、不做多人对战、不做历史战绩统计页、不在本 change 接 AI 出题。

## Decisions

1. **路由与外壳**：`#debate/<tid>` 新 page；`body:has(#kraken)` 隐藏 header/foot（同 #dialrun 模式）；离开即销毁状态（route 切换时 `debate=null` 全局，仿 practice）。
2. **回合生成（本地模板）**：成员前 3 条 → 找证据/条件/串讲轮换模板；固定追加反例回合；每回合存 `{kind, fragId, question, keywords, quote, source}`。keywords：引文中文 bigram 按"出现次数×非常用词"排序取 4（停用字集：的是了在有和与对为只具有等）。*备选*：整句挖空——被否，与填空练习重复，法庭要的是"说出来"。
3. **命中计算**：keyword 为用户回答的子串即命中；判决书如实记"命中 x/y"，UI 全程标注"核对参考"。
4. **状态与持久**：对局态存内存（刷新即弃，与 practice 一致）；仅判决书落库。`debates(id,thread_id,created,rounds_json,outcome)`；POST 端点校验 rounds≤8、outcome∈{胜,险胜,休庭待考}；workspace threadDict 附 `debates`（最近 5 条）；backup import 走 validate 同形。
5. **视觉**：深色族令牌 + 弹丸论破构图（法庭横楣/论断板/作答区/核对分栏/判决书暖纸块）；证据弹沿预留航道带飞（样稿 35 审校的几何教训：弹道不得压任何文字）；reduced-motion 下弹改静态落点。
6. **代码落点**：`public/debate.js`（视图+状态机 ~300 行）、`public/debate.css`；`app.js` 路由/case；`fragments.js` 启用按钮 + 判决摘要行。

## Risks / Trade-offs

- 大段本地模板文案可能显生硬：文案集中在模板函数，AI 增强时整替换；先保证"人说话"的流程正确。
- debates 表增长：每线索只读最近 5 条，写入无上限但单条 <4KB，可接受。
- 刷新丢对局：刻意如此（防刷血），判决书才留档。

## Migration Plan

新表零迁移；回滚 = 前端入口改回 disabled，表留之无害。

## Open Questions

- 反例回合"记入未解决"是否直接 PATCH thread.open 追加——倾向是，实现时确认与棱镜并入不冲突。
