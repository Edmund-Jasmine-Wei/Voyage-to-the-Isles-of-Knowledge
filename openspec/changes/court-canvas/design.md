# Design: court-canvas

## Context

法庭既有状态机（debate.js）：dbRounds（按线索碎片动态生成回合）→ ask/review 循环 → verdict 判决书 → db-save 存 debates（rounds 数组经 cleanRounds 透传，DS 已加 32KB 帽）。样稿 46 四屏已定稿，站长批准"暂缓"进一期。

## Goals / Non-Goals

**Goals:** 办案仪式感 + 积累感 + 真实原话的自我见证；全部复用既有数据语义。
**Non-Goals:** 不引入分数/等级/连击；不做回合引擎重构；不动 AI 增强路径；利维坦美术只做 SVG 锚点升级（完整蚀刻重绘留给视觉专项）。

## Decisions

1. **案号**：threads 增列 `case_no INTEGER`（ensureColumn）。创建线程时 `case_no = max(case_no)+1`（无则 1）；ensureColumn 后一次性回填存量（按 created 升序赋号）。案号**永不复用**（删除不回收），大厅卷宗 NN 直接读该列。
2. **round text**：`rounds` 条目新增可选 `text`（本次作答原话）。前端 db-save 时带上；`cleanRounds` 对 text 截 180 字符（防借道塞大文本，叠加在 DS 的 32KB 总帽内）。旧辩论记录无 text → 对比卡显示"该次未留原话"。
3. **流程条**：庭审页眉渲染 `dbRounds` 全部回合为节点（名称=回合 kind），三态：已过（盖 ✓/借/缓 小标）、当前（亮）、未到。纯展示，不改状态机。
4. **暂缓（defer）**：
   - ask 态新按钮「暂缓，稍后答」→ 该回合记 `{kind, ok:null, deferred:1, text:''}` 入 log，**不扣任何 HP、不进 review**
   - 正常末回合完成后若 `deferredRounds.length>0` → phase='defer'（待补庭）：逐问重现（题面+作答框），此时作答正常计 ok 并扣怪血；此问**不可再暂缓**（按钮隐藏），不答/自评卡住按既有规则入账
   - 判决书"待补"区：列出待补庭中被转"卡住"的问（ok:false 且 deferred 转的），文案"庭末仍未说清，下次开庭先回到它"
   - 律师徽章与暂缓互不干扰（徽章跳过=skip 记录，语义不同，保留）
5. **余晖对比卡**：判决书 stats 下新增"本案前后"：取本线程**最早一场** debates 记录（首次）与**本次**，逐 kind 并排原话折叠（details），中间判词由规则生成（仅事实映射：首次无 ok:true 本次有 → "说清了"；首次缺该 kind 本次有 → "新立一环"；全无 → "仍在拉锯"），零评价形容词零数字评级。
6. **盖标视觉**：判决书行内"借提示"由文字 tag 升级为红色圆章（CSS ::after 印章，数据仍 hint 字段）。
7. **铜版画锚点**：庭审页眉利维坦头像与判决书印章处嵌简化 SVG 剪影（金线，从样稿 46 摘取），不动整体版式基座。

## Risks / Trade-offs

- 案号回填与并发创建：ensureColumn+回填在服务启动事务内完成，单机无竞态。
- text 增大 debates 体积：180 字/回合 ×≤8 回合 ×≤5 场/线程，上限 ~720KB/线程理论值，实际远小于此（32KB 帽+归档 L5 条限制），可接受。
- "暂缓不可再暂缓"是刻意的闭环保护（样稿文案"最后仍要回到这一问"）。

## Migration Plan

后端先行（列+回填+截断），前端 debate/fragments 层后接；旧数据无 case_no/text 全部优雅降级。部署随下一次合并上云。

## Open Questions

- 待补庭是否允许"全部放弃直接归档"？v1 不允许（必须逐问面对），观察后定。
