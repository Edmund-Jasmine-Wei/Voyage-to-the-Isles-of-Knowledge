# 知屿行舟 · i18n 批次路线与债务账本

> i18n-foundation P0 收口批（集成）落笔。机制与门禁住在 `tests/i18n.test.js` +
> `tests/untranslated.allowlist.json`；本文件是「未覆盖面」的显式账本——评审 i18n-2/5/9
> 要求的『可枚举的账、不是盲区』。每批交付 = 一批词条 + 一个门禁收紧（tasks 3.3 口径）。

## 已接线面（en 态即时生效，zh 恒等直通）

- core.js 出口：`notify / btn / iconBtn / pop / empty / confirmBox / pick` 内套 `t()`；
  直接 `t()` 与 app.js `bootBanner` 的 `txt()` 通道同受门禁扫描（HELPERS 九名）。
- workspace.js：侧栏 `navLink`（sections + navNotes）、移动底栏标签、nav-title、品牌名。
- app.js：`document.title`、语言三选、启动横幅（游客说明 / 未连接服务器 / 服务异常×2）。
- core.js 登录门：`document.title` 与 auth 加载失败兜底卡片文案。
- atlas.js：顶栏 TOP、模式钮 MODES 标签（解构参数已让名给 t()）。

## P1 · 未覆盖面债务账（按文件点名，含批次归属）

| # | 位置 | 内容 | 处置 |
|---|------|------|------|
| 1 | auth.js 整文件 | 登录/注册/口令表单文案、错误提示 | 下一批第一单（评审 i18n-3 指名的「en 用户第一屏」）；P0 验收截图如实标注登录页暂留中文 |
| 2 | workspace.js `const navNotes` / 顶层 `sections`/`navIcons` | 加载期烧中文 | 值已全部入表且渲染处已套 t()；常量本体不改名（中文即 key 是设计） |
| 3 | views.js / workspace.js / qingdeng.js 等 `const t=todayPlan/stats(...)` 局部 | 遮蔽全局 t() 的地雷（评审 i18n-7 同款） | shadow 页（core/atlas/app/darkroom）已被门禁封死；views/workspace 各 6 处在 P1 接线这些屏前必须先改名（st/tp 等），随后把两文件加入门禁名单 |
| 4 | 模板字面量整体 | `${}` 拼的中文（select aria-label、bootBanner note 串等）不在扫描面 | 扫描器盲区如实声明（i18n.test 头注）；接线批次把高危串提进 helper/t() 出口，其余按文件批次转 allowlist→词表 |
| 5 | app.js 设置页正文 | `dataCopy`/`modelCopy`/`footerCopy`/`queueCopy`/离线横幅长文案 | 评审 i18n-9 已收口安全警告三条；长文案 P1 整段提表（语序模板，占位符通道已备好） |
| 6 | bootBanner 本机 volatile 串 | 含真实文件名「启动知屿行舟.cmd」 | 有意不入表：文件名是本机中文世界产物，英译=坏译；en 用户走 127.0.0.1 属边缘场景，保持中文（宁缺毋滥） |
| 7 | 示例课程内容（SAMPLES） | 航海英语/高等数学/管理学原理正文 | 后续批「重写英文版」而非翻译（honest 纪律：示例数据不许机翻伪装） |
| 8 | 后端消息 / 官网英文版 | ApiErrorAdvice 等 6 处已中性化；未 i18n | 路线图最后阶段再议（Accept-Language 协商），本变更 Non-Goal |
| 9 | core.js `shortDate` / `deadline` 动态日期串 | views 页与 workspace 首页/航卡/学习动态仍拼出「12 月 27 日 / 距考试 N 天」中文 | 已收口：日期模板提入 en.core.js（含未设置/未设考期/考试已结束/今天考试/距考试），en 态短日期用短月名（Dec 28），zh 原样 |

## 批次计划（每批：词条文件 + 一个门禁收紧）

1. **P1a** auth.js 屏 + 登录门全量；门禁：把 `auth.js` 纳入 BANNED/裸中文双扫描白名单归零。
2. **P1b** views.js 主壳（课程面板/计划/筛选 aria）；门禁：`views.js` 加入 t-遮蔽名单；helper 出口内模板串提表。
3. **P1c** workspace.js home（学习动态/课程行/底栏）；同上门禁。
4. **P1d** qingdeng / weekly / transfer / imports。
5. **P1e** practice-room / quiz 屏（含 i18n.test 顶部「六出口」注释已更新为九出口）。
6. **P2** 后端消息协商 + 官网 EN（另立变更）。

> 语言文件按组拆分：`public/lang/en.<group>.js` 随批新增 `LANG_GROUPS` 行 +
> sw PRECACHE 收录 + CACHE 滚号（deploy.md 七步纪律）。白名单只减不增：
> `tests/untranslated.allowlist.json` 的 `_meta.ceiling` 与 git 基线双重锁死。
