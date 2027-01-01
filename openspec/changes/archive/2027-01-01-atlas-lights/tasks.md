# Tasks: atlas-lights

## 组 1 · 测试先行（与实现同批，先落契约）

- [x] 1.1 新建 `tests/atlas.test.js`：谓词真值表（空章不亮/全对亮/一错灭/无 track 灭）；`known`/`done`/`atlasIslandLit` 三处同源锁（夹具下逐岛一致）；四象限热区既有交互回归钉
- [x] 1.2 契约钉：`aria-label` 形状（第 N 章 · 已亮 n/m）、第 5 章"亮 n/m"注记数字、reduced-motion 媒体查询必含 `animation:none`、灯色令牌与 `.lit` 静态类与 pressed 伪元素分层（源码扫描）、`sw CACHE==='zhiyu-static-v8'`、BANNED 措辞扫描（掌握度/百分比/评级/连胜/断链惩罚）

## 组 2 · 实现（public 三件）

- [x] 2.1 `atlas.js`：抽 `atlasIslandLit(list, itemsOf)` 纯挂 window 导出；draw 内 placard 加 `lit` class + aria-label；`#places` 第 5 章起"亮 n/m"；图例一句话上屏；firstDraw 门 + `zhiyu.atlas.<accountKey>.<courseId>.<chapterIdx>` 抑制键（无账户键=无动效但灯照常）；灭→亮切换时按门控放 `.lit-enter`
- [x] 2.2 `atlas.css`：`:host` 灯色令牌（--lit:#e7c991，[data-theme=dark] #efd199）；`.placard.lit` 灯环层（实施改为 span box-shadow+暗铜缘，理由见 design D2 修正）（与 pressed 的 ::after/背景规则解耦）；`.lit-enter/.lit-breathe` keyframes（一次性、非 infinite）；reduced-motion 查询扩杀 animation；头注写类名契约声明
- [x] 2.3 `sw.js`：CACHE v7→v8（PRECACHE 清单不动）
- [x] 2.4 node --test 全绿（基线 161+新增）；无 Java 改动

## 组 3 · 验收与上线

> 实施/评审/收口实况：三代理交卷，评审确认同源/门控/降面无运行期缺陷；IG 实测揭穿 D2 对比虚标（金环对海图 1.32:1）→ 加 --lit-edge 暗铜缘修复并上"现算 WCAG"对比锁；reduced-motion 扩杀 animation 无连带伤害；node 175/175、strict valid、node --check 全过（协调者亲跑）。

- [ ] 3.1 双主题目检：纸/夜航两态截图，灯与底图对比、pressed+lit 叠印可辨（收口备注 2027-01-01：未留历史截图，现由 tests/atlas.test.js 的灯环 WCAG≥3 对比锁与图层解耦锁覆盖；保留未勾以诚实记账）
- [x] 3.2 部署 public 三件到 zhiyuxingzhou.online（需点名批准；静态热换零停机；回滚=备份件）；公网验 sw v8/atlas 契约串（实况 12-27：三件字节全等上线 atlas.js 13,593/atlas.css 17,421/sw 4,866，atlasIslandLit×3、v8×1、lit-edge×4 服务器与公网双确认，home 200 零停机）
- [ ] 3.3 手机实机：练完一章最后一颗→回图志看首亮动效；切章重绘不重播；减少动效开关验证（收口备注 2027-01-01：未做真机人工复验；firstDraw 门/抑制键 3 层降级/reduced-motion 动效关停均由 tests/atlas.test.js 契约锁覆盖，保留未勾以诚实记账）
- [x] 3.4 归档同步 atlas-lights 主规格；positive-feedback-plan.md 第二波状态刷新（2027-01-01 完成：主规格同步 + 状态刷新 + 归档）

> 收口实况（2027-01-01）：实现已于 12-27 随 v8 上线并延续至 v38；自动化任务全部完成，2 项历史人工目检/真机项（3.1/3.3）按原样保留未勾，随变更归档留痕。
