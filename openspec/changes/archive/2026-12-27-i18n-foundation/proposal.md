# Proposal

## Why
英文版调研（12-27 四路）定量：UI 词条 ~2000 条、281 处多插值模板——"填表式翻译"不存在，必须先立一个让翻译可以**分批渐进、永不阻塞中文用户**的地基。方案调研已否决双 SPA（发布链翻倍）与原教旨全量字典（中文用户白背载荷）；采纳融合路线：**中文原句即 key 的运行时 t()，en 词表按路由组分文件、仅英文态条件加载、失败静默回落中文**。前置依赖 honest-polish 先落地（键=定稿中文，防返工）。

## What Changes
- core.js 新增约 25 行机制：`t(s, vars)`——当前语言为 en 且词表命中才替换，否则原样返回（zh 恒等回落，中文用户零成本）；语言解析顺序 `zhiyu.lang` > `navigator.language`（zh 默认）
- 新增 `public/lang/en.core.js` + 按 route-assets 组的 `en.<组>.js`（独立表登记，**不进 GROUPS 形状钉**）；仅 LANG==='en' 时注入加载，任何失败=静默中文
- 设置页新增"语言/Language"切换（跟随系统/中文/English），切换即 `location.reload()`（复用登出全局态先例，顶层 const 烧文案天然免疫）
- 首批词条只覆盖 P0 三面：notify/toast 出口（notify 内套 t() 一点收口）、按钮/导航标签/aria、空态短句——≈可见面 60%，大模板留后续批次
- 门禁：新增"公共 JS 文件出现**未入表裸中文**即测试提示"渐进白名单机制（防翻译期文案继续扩散，白名单只减不增）
- sw PRECACHE 加语言文件、CACHE 滚 v8→v9（两处 sw 号测试钉同步）；后端、静态壳、manifest 保持中文（canary/CI 断言不动）

## Capabilities
### New Capabilities
- `interface-language`: 界面语言的选择、回落、渐进覆盖与门禁——英文是叠加层，中文永远是真相底层。

### Modified Capabilities
（无——后端消息与既有契约不涉语言变更）

## Impact
core.js/app.js/route-assets.js/sw.js + 新 lang/ 目录 + 新测试；i18n P0 后各批次（views/atlas/tide 等大模板）以独立变更滚动推进；英文用户首屏多加载 ~几十 KB 词表（组级拆分）；离线态语言切换依赖 PRECACHE 完整。
