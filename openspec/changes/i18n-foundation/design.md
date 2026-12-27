# Design

## Context
调研钉死的现实：前端是"整串模板重渲染"模型（对 t() 极友好）；41 文件实为无模块的现代语法全局脚本（ES5 指风格非年份）；顶层 const 在加载期烧死文案（sections/MODES 等）——纯重渲染切语言会漏，reload 免疫；route-assets GROUPS 有三处形状钉，语言表须旁路；canary/CI 逐字断言中文串，后端与壳不许动。

## Goals / Non-Goals
**Goals:** 25 行机制、中文零载荷、英文分批渐进、门禁防漂移、P0 三面（notify/标签 aria/空态）可用。
**Non-Goals:** 不追 100% 覆盖（大模板后续批）；不做后端 i18n；不做 RTL；不机翻；不引第三方库。

## Decisions
### D1 t(s, vars) 中文即 key
`t('登录')`、`t('{n} 个考点 · 已练对 {m}', {n, m})`——en 表查不到原样返回；vars 用命名占位（解决 281 个语序模板的正解）；实现纯 ES5 风格全局函数，置于 core.js 顶部，notify() 出口内套 t()（151 条一次收口）。
### D2 语言解析与持久
`LANG = pref('lang') || 'auto'`；auto 时 `navigator.language` 以 zh 开头→zh 否则 en（保守：默认仍 zh，仅显式非中文系统走 en）；设置页三选下拉，change→setPref+location.reload()（authLogout 先例）。
### D3 词表文件形态与加载
`public/lang/en.core.js`（骨架+高频）与 `public/lang/en.<group>.js`，每文件 `registerLang('en', {...})`；app 启动按 LANG==='en' 顺序注入 script 标签，onerror 静默；组名表独立 `LANG_GROUPS`（不并入 GROUPS 形状钉），route-assets 就绪钩子里挂语言预载；shadow 页（atlas 等）与主壳共用全局 t()。
### D4 术语表
`docs/i18n-glossary.md`：知屿行舟=ZhiYu Voyage（品牌保留拼音+英文副名）、考点=review point、线索=thread、碎片=fragment、潮汐=Tide、利维坦=Leviathan、温故=Review、知新=Learn、观澜=Shelf、行海=Sail——初版 30 词，词条文件注释引用；测试对照 en 表值与术语表一致（仅术语条目）。
### D5 门禁与白名单
tests/i18n.test.js：t() 恒等（zh 直通）、vars 填充、en 缺失回落、registerLang 幂等；`untranslated.allowlist.json` 列出已审过的"本批未覆盖"含中文调用点，扫描测试仅对白名单外新条目红灯——白名单只减不增。
### D6 发版联动
PRECACHE + lang 文件、CACHE v9；quiz.test/atlas.test 两号钉同步；deploy.md 发布流程加"改语言文件必滚号"。

## Risks / Trade-offs
- 中英混排过渡期观感（半翻半中）：接受——宁缺毋滥原则下"未翻=中文"优于机翻；P0 后覆盖面肉眼可感再放语音。
- reload 切语言丢当前滚动/编辑态：与登出同语义，可接受；设置页文案注明"切换将刷新页面"。
- 词表体积随批次增长：按组拆分天然限流；英文用户自担（zh 恒零载荷）。

## Migration Plan
机制先行（本变更）→ 各页面批次（后续变更引用本机制）→ P2 再议后端消息协商与官网 EN。回滚=换回 public 即全中文。
