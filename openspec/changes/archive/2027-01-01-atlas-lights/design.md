# Design

## Context

调研三路的硬事实：atlas 是 Shadow DOM + 静态位图海图（assets/atlas-map.webp）+ 硬编码 4 个岛坐标，`chapters.slice(0,4)` 只画前四章；既有 `known = p.track && p.track.ok===true` 与 placard `done`（整章 every known）、#mastery 迷你条同谓词；`track` 在 summary 投影内（离线可用）；示例课 point 无 track；atlas.css 的 reduced-motion 现只杀 `transition` 不杀 `animation`，且 style.css 的全局杀跨不进 Shadow；`#pins` 每次 draw 全量 innerHTML 重建（动画会被重绘重播）；atlas 此前零逻辑测试。设计层冲突裁决记录：谓词路曾提"四档灯语（L0-L3）"，呈现路主张"二元、反对半亮渐变"——采纳**二元**（理由：与既有 done 逐字同源、零新公式、无第三份 R 计算漂移风险；"将沉"语义归潮汐页专属，atlas 不重复叙事）。

## Goals / Non-Goals

**Goals:**
- 岛灯两态（亮=整章 known，同源 done），金灯色双主题达标，与选中态图层解耦
- 每设备一次性首见动效 + reduced-motion 洞修复（本件必改）
- 第 5 章起"亮 n/m"注记、aria 等价、口径一句话上屏
- 测试先行补上 atlas 从未有过的逻辑/样式契约保护

**Non-Goals:**
- 不新增/替换美术资产（动 PRECACHE 一律避免）；不把图志改成无限星图；不做四档/渐变灯语
- 不重写旧屏"已掌握"措辞债（ae-kit/sea/qingdeng 另案）；不加首页入口；不做庆祝序列

## Decisions

### D1 谓词零新增：`islandLit(chapterPoints) = chapterPoints.length>0 && chapterPoints.every(known)`
直接复用/重命名 atlas.js 既有 `done` 计算为导出的纯函数 `atlasIslandLit(list, itemsOf)` 形态（供测试从源码切片进沙箱），与 #mastery、placard 勾三处**同一函数**——消灭并存的三份 every 拷贝。无 ebb 调用、无阈值。

### D2 灯色与图层
atlas.css `:host` 加令牌 `--lit:#e7c991`（纸白底图 3.27:1 过非文本 3:1）与 `--lit-glow`；夜航主题预留值（`[data-theme=dark]` 时 #efd199）。灯态走 `.placard.lit span` 的 box-shadow 独立层（**实施修正**：design 初稿写 ::before，落地时发现 pin rod 白吊杆已占 `.placard:before`，字面照搬互相覆盖；span 阴影层与 pressed 的 background/::after 零交叉，atlas.css 头注与测试双向锁死）。静态灯对比经 WCAG 实算补 1px 暗铜缘 --lit-edge:#654b1c（纯金环对海图实测仅 1.32:1，未证先于已证——新增"从 CSS 解析色值现算 WCAG≥3"的对比锁测试）；pressed+lit 叠印由测试锁对比（pressed 环与灯晕不同伪元素）。未亮岛不加任何警示色（L0=常态）。

### D3 一次性动效与抑制键
`.lit-enter`（入场 once，抄 db-stamp from-scale 模式）+ `.lit-breathe`（≤3.2s 呼吸一次，不 infinite）。`atlasMount` 内模块级 `firstDrawDone` 标志只门控"本次进页"，跨重绘不重播；持久抑制用 `localStorage zhiyu.atlas.<accountKey>.<courseId>.<chapterIdx>`（accountKey 取 offline-mode 的 currentAccountKey()，无键环境=不写不弹动效但灯照常亮）。同页会话内某岛由灭→亮（练完回来）时，若抑制键未置：放动效+置键；已置：静态亮。

### D4 reduced-motion 修复（必改项）
atlas.css 媒体查询扩为 `transition:none !important; animation:none !important`，且 `.lit-enter,.lit-breathe` 在该查询下直接 display 无关（灯态样式与动效样式分离——灯亮靠 .lit 静态类，动效只挂在入场类上，杀动画不杀灯）。

### D5 第 5 章注记与图例
`#places` 文案模板从"第 N 章 / 共 M 章　地图标出前四章"扩为每章行内"第 N 章 亮 n/m"；图例一行放 .chart 下缘（或 titlebar 右），措辞："一座岛的每颗考点都练到末次答对，岛才亮。"——过 BANNED 词表扫描（掌握度/百分比/评级/连胜）。

### D6 aria 与交互零回归
placard button aria-label 改为 `${章节} · 已亮 ${n}/${m} 考点`（点亮字样仅在 n===m>0 时追加"已点亮"）；装饰层 aria-hidden；既有四象限热区点击、select 流、`ae:fragments` 重绘路径不动——atlas.test 先钉"四象限命中仍 click 对应 pin"与"done 勾与灯同源"再动刀。

### D7 测试布局（tests/atlas.test.js 新建，先于实现或与实现同批）
1) 谓词真值表（空章/全对/一错/track 缺失=示例课）；2) 同源锁：placard 亮 class 与 done 勾在夹具下逐岛一致；3) firstDraw/抑制键：重绘不重播、二设备独立；4) 第5章注记数字；5) aria-label 形状；6) CSS 契约：reduced-motion 查询含 animation、灯色令牌在场、`.lit` 与 pressed 不同伪元素（源码扫描断言）；7) sw CACHE==='zhiyu-static-v8'。仿 weekly.test fnSlice 沙箱模式取纯函数。

### D8 部署与滚号
纯 public 改动（atlas.js/atlas.css/sw.js）→ sw v7→v8；无 jar 变更（前端单侧即可上线，不触同版铁律的耦合面——但照常同 commit 记录）；离线快照兼容无需代码。

## Risks / Trade-offs

- **二元灯"不够渐进"**：一座 10 点的章要全对才亮，前期无反馈——接受（图例给口径、迷你条已有逐点反馈、里程碑/tide 承担过程激励）；四档方案存档于此，若上线后朋友反馈"永远亮不了"再开变更升级灯语。
- **一错熄灯的挫败感**：与宪法"不罚断"有张力——缓解=注记只陈述事实（"待重练"归潮汐语义），灯区文案不出现失去/断链词；该风险为二元模型的固有代价，记录在案。
- **Shadow DOM 样式契约脆弱**：类名契约写进 atlas.css 头注 + 测试源码扫描双锁（tide.css 先例）。
- **抑制键膨胀**：每课每章一键存 localStorage，量级极小（几十 B/键）；清存储后重放一次动效无害。

## Open Questions

- 夜航（dark）主题下海图位图本身不换夜版，灯色 #efd199 在 #6fbdc9 亮底图上的对比是否达标——实施时在两主题下各截图目检，必要时仅调 .lit 光晕环不碰底图。
