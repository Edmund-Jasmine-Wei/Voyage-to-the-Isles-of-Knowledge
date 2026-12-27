# Proposal

## Why

正反馈第二波收尾项"航线点亮夜空"：群屿图志（atlas）当前是固定四岛海图，岛只有"选中"与"全章完成打勾"两态，用户练习的成果在空间上没有生长感。规划表承诺"随掌握进度逐岛亮灯"。三路调研裁定出最小诚实实现：亮灯谓词与 atlas 既有 `done`（整章考点全部末次答对）**逐字同源**——零新公式、零新端点、零美术资产；同时修掉一个既有缺陷：reduced-motion 在 atlas 的 Shadow DOM 里只杀 transition 不杀 animation（宪法洞）。

## What Changes

- **岛灯两态**：某章节的**全部**考点均"练过且末次答对"（`track.ok===true`）→ 该岛亮金灯；否则熄灭。灯色走独立层（不与 aria-pressed 选中态互相覆盖），点亮口径以图例一句话明示（"每颗都练稳了才亮"）。
- **新亮入场动效（一次性）**：本机首次见证某岛点亮时播放一次入场动画+呼吸光环；同会话/后续重绘不再重播（firstDraw 门 + 每账户每课每章抑制键）；`prefers-reduced-motion` 下全部动画直接不出现。
- **第 5 章起的如实注记**：地图外章节列表文字带上亮灯进度（"第 N 章 亮 n/m"），延续"只画前四章"的既有诚实提示，不扩图不新增素材。
- **修 reduced-motion 洞（必改）**：atlas.css 的媒体查询从 `transition:none` 扩为 animation 一并关停，并为亮灯入场类单撤。
- **无障碍**：placard `aria-label` 含"第 N 章 · 已亮 n/m 考点"；装饰光晕一律 aria-hidden；灯态不引入新交互。
- **措辞红线**：新灯语屏不使用"掌握度/百分比/评级"；旧屏"已掌握"用词列为待迁移债务，不在本件整屏重写。
- sw CACHE 随 public 改动滚号（v7→v8）；PRECACHE 清单不动（无新素材）。

## Capabilities

### New Capabilities
- `atlas-lights`: 群屿图志的岛灯语义（两态、与练习真值同源）、一次性见证动效、口径呈现与无障碍等价。

### Modified Capabilities
（无——不改既有规格的既有条款；atlas 此前无主规格覆盖）

## Impact

- **代码**：`public/atlas.js`（灯态 class、firstDraw/抑制键、aria、第5章注记）、`public/atlas.css`（灯色令牌分层、动效、reduced-motion 修复）、`public/sw.js`（滚号）；服务端**零改动**。
- **测试**：新建 `tests/atlas.test.js`（谓词真值表/同源断言/动效门控/类名契约/reduced-motion 规则在场），实现与测试同批。
- **兼容**：离线快照下灯按快照真值点亮（track 在 summary 里，调研已证）；旧后端无影响；示例课无 track → 全岛暗属正常。
- **不做**：新地图素材/夜版 webp、逐章无限扩岛、四档渐变灯语、点亮仪式动画、首页新入口。
