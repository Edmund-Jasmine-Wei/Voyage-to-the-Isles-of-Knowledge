# 知屿行舟 · i18n 批次路线与债务账本

> i18n-foundation P0 收口批（集成）落笔；内页批（v34/v35）完成后更新。
> 机制与门禁住在 `tests/i18n.test.js` + `tests/untranslated.allowlist.json`；本文件是「未覆盖面」
> 的显式账本——评审 i18n-2/5/9 要求的『可枚举的账、不是盲区』。每批交付 = 一批词条 + 一个门禁收紧。

## 已接线面（en 态即时生效，zh 恒等直通）

- core.js 出口：`notify / btn / iconBtn / pop / empty / confirmBox / pick` 内套 `t()`；
  直接 `t()` 与 app.js `bootBanner` 的 `txt()` 通道同受门禁扫描（HELPERS 九名）。
- 第一批（P0 + 外壳）：core.js 登录门、workspace.js 侧栏/底栏/品牌、app.js 标题/启动横幅、
  auth.js、views.js、imports.js、workspace.js 首页。
- 内页批（v34/v35）：全部内页 UI 文案迁移完成——按路由组拆表，en 态随页面/懒加载弹层按需注入
  （`public/route-assets.js` 的 `LANG_GROUPS`，zh 态零请求）：
  - en.core.js（恒载：外壳/首页/碎片线索/原文阅读器/离线/设置页/生成引导/ai-client 错误等）
  - en.plan.js（qingdeng.js）· en.wrong.js（workbook.js + zhujuan.js）· en.shelf.js（tidepost.js，
    shelf/pack 两组共用）· en.catalog.js（tidepost-pages.js，inbox/catalog 共用）
  - en.atlas.js（atlas.js / ae-kit）· en.darkroom.js（darkroom.js）· en.sea.js（sea.js + connections.js
    + constellation.js）· en.methods.js（methods.js）
  - en.study.js（practice-room.js + compass.js + folio.js + practice-templates.js + practice.js）
  - en.hub.js（hub.js，learn/review 共用）· en.focus.js（focus.js）
  - en.weekly.js（weekly.js）· en.transfer.js（transfer.js）· en.tutor.js（tutor.js）
  - en.route.js（route.js + prism.js，prism 组共用）· en.outbox.js（outbox.js）
- 上下文键：`t(s, vars, ctx)` 第三参查 `LANGS.en['ctx|中文原句']`（未登记回退普通键，zh 态忽略 ctx）。
  用于同字异义：`route|解析` = Parse（航线导入按钮）与 `解析` = Explanation（题目解析标题）共存不覆盖。

## 未覆盖面 / 有意不译债务账（已枚举，非盲区）

| # | 位置 | 内容 | 处置 |
|---|------|------|------|
| 1 | 示例课程内容（SAMPLES） | 航海英语/高等数学/管理学原理正文 | 后续批「重写英文版」而非翻译（honest 纪律：示例数据不许机翻伪装） |
| 2 | engine.js 生成的题面/模板数据 + 顶层中文数据常量 | 出题引擎与示例生成器内置数据；各页面顶层 `typeNames/modes/OFFLINE_BLOCKED/...` 常量本体 | 中文即 key（数据原值不译）；所有展示出口已套 t()；生成题面内容属示例数据同 #1 |
| 3 | AI 模型提示词：ai-client.js 16 条 + tutor.js 18 条 | 发给模型的 system/user prompt | 有意不译：提示词是给模型的指令而非界面文案；界面壳/错误提示均已入表 |
| 4 | 海难法庭：debate.js / boost.js（及 lobby/game） | 庭审 UI、AI 增强补丁 | 按既定约束本批不动；`untranslated.allowlist.json` 兜底 7 条（只减不增） |
| 5 | 管理后台 admin.js | 站点管理界面 | 有意不译（管理员工具，独立于学习站）；不在内页覆盖门禁名单 |
| 6 | 非文案数据：connections.js 9 组中文停用词表、fragments.js maskSpot 字符集 `的了在有和与就都还也只` | 分词/挖空算法数据 | 不译（译了算法坏）；覆盖门禁逐条登记例外 |
| 7 | 本机中文文件名：`启动知屿行舟.cmd` / `接入模型.cmd`（core.js/app.js/generate.js） | 「请使用『启动知屿行舟.cmd』打开完整版。」等 | 文件名是本机中文世界产物，英译=坏译；整句保留中文。allowlist 留 1 条 + 覆盖门禁逐条例外 |
| 8 | route-assets.js 3 条内部加载 Error（样式/脚本加载失败） | `new Error('样式加载失败：'+href)` | 只用于 reject 判重试，从不渲染；覆盖门禁登记例外 |
| 9 | 后端消息 / 官网英文版 | ApiErrorAdvice 等 6 处已中性化；ERR_MAP 只覆盖前端高频错误 | 路线图最后阶段再议（Accept-Language 协商），本变更 Non-Goal |
| 10 | 页内不同路由同字异义：`份`（shelf=sources / catalog=items）、`道`（atlas= items / wrong=wrong answers） | 两页词表不会同页加载 | 各自按页面语境分译；同会话跨页导航时后载组会覆盖（影响可忽略），如成问题再升格上下文键 |

## 门禁（tests/i18n.test.js）

- 词表质量：`public/lang/en.*.js` 全量合并校验（core 先载、每文件恰好一次 `registerLang(`），
  值无中文/无 HTML、占位与 key 对称、key 在中文源码真实存在（上下文键按 `|` 后中文部分核）。
- 术语锁：`docs/i18n-glossary.md` 定稿行术语，key 含术语则值必含官方英译，key 恰为术语则值等于官方英译。
- D5 白名单：helper 调用点裸中文必须入表或入 `tests/untranslated.allowlist.json`；
  `_meta.ceiling` 已从 175 降到 8（7 条海难法庭 + 1 条本机中文文件名），git 基线逐条锁死只减不增。
- 内页批覆盖门禁：已迁移 UI 文件（core/app/views/workspace/auth/imports + 全部内页组脚本）中
  含中文字符串字面量必须入合并词表；例外仅限本节债务账 #6/#7/#8 逐条登记的串。
- sw：全部 `lang/en.*.js` 进 PRECACHE；CACHE 与本文件批注随发版滚号（当前 `zhiyu-static-v35`）。

## 批次进度

1. **P1a** auth.js 屏 + 登录门全量 —— 完成（v34）。
2. **P1b** views.js 主壳 —— 完成（v34）。
3. **P1c** workspace.js 首页/底栏 —— 完成（v34）。
4. **P1d** qingdeng / weekly / transfer / imports / methods / atlas / darkroom / sea / wrong-book / shelf / catalog —— 完成（v34）。
5. **P1e** practice-room / quiz / compass / folio / hub / focus / tutor / route / outbox / core 余量 / app 设置页 —— 完成（v35）。
6. **P2** 后端消息协商 + 官网 EN（另立变更）—— 未开始。

> 语言文件按组拆分：`public/lang/en.<group>.js` 随批新增 `LANG_GROUPS` 行 +
> sw PRECACHE 收录 + CACHE 滚号（deploy.md 七步纪律）。
