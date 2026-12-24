# Proposal: court-debate

## Why

"资料答辩"是旗舰英雄功能：线索有了主张与证据（claim-thread-backbone）、能补反例（source-prism）之后，还缺"被质疑"的仪式。样稿 35 定稿形态：弹丸论破式夜航法庭——用户必须**用自己的话说**，AI/本地只给关键词提示且记入档案，与海怪利维坦互扣生命值，结算生成可留档的**答辩记录（判决书）**。

## What Changes

- 新增沉浸式深色页 `#debate/<tid>`（与罗盘练习同族外壳，脱离浅色壳）：从线索详情"挑战这条主张"进入。
- 回合制质询：本地模板按线索成员生成 找证据/条件/串讲 回合 + 固定反例回合（≤5 回合）；利维坦 HP=回合数，玩家 3 枚心血贝。
- 主观作答硬闸：空稿不受理；作答为自由文本；"请求提示"才展开关键词 chips（本地从碎片原文抽取），使用次数记入判决书；提示词可点入作答但只插入【】参考词。
- 核对态：我的回答中命中的关键词金色高亮为"证据弹"（飞行动画，reduced-motion 降级），资料引文卡带页码坐标；命中/未命中仅作核对参考——"说清了/卡住了"由人自评，自评决定扣怪血或玩家血。
- 结算判决书（羊皮纸卡）：主张/回合/双方余血/借提示次数/未解决新增；可"写入线索"——新增 debates 表持久化答辩记录，线索详情显示最近一次判决摘要。
- 后端：新增 `debates` 表与 `POST /api/threads/<id>/debates`；workspace 透出 `debates`；备份往返保留。

## Capabilities

### New Capabilities

- `court-debate`: 法庭论辩挑战仪式的行为契约（主观作答、提示记档、人自评定胜负、答辩记录留档）。

### Modified Capabilities

- `claim-threads`: 线索详情"挑战这条主张"挂点从禁用变为可用；线索可携带答辩记录摘要。

## Impact

- 前端：新增 `public/debate.js`、`public/debate.css`；`fragments.js` 启用 debate 按钮；`app.js` 路由与 case；`index.html` 挂载。
- 后端：`schema.sql` 新表（无迁移风险）、`Store.java` addDebate/debates 读取、`WebApiController` 一个 POST 端点、workspace/backup 透出。
- 测试：Java（debate 往返）+ Node（回合生成/提示抽取/空稿闸/判决形状）。
