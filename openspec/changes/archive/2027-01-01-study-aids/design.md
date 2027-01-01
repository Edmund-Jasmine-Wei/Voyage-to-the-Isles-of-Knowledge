# Design

## Context
suxue.pro 对照后的三件"立刻可做"：AI 免责声明、新手教程、错题变式重练。现状：原文解读已有"可能出错"footer（core.js explainSource），其余 AI 面（学习助手对话框 / AI 生成面板 / 法庭 AI 增强）没有；产品无任何 onboarding（首次用户看空首页全靠自己摸）；错题本答错只有"再练一次（原题重来）"。i18n 批次 2 已收口：workspace.js 在 BATCH2 严格扫描面（所有中文字面量必须入 en 表），HELPERS 门禁扫描全 public（t/notify/btn/pop 等调用里的中文必须入表）。sw CACHE v15，三处测试钉。

## Goals / Non-Goals
**Goals:** 三件事各为最小诚实实现；新文案全部走 t() + en 词条；新测试钉住关键契约；不动 Java / 不新增端点 / 不新增文件。
**Non-Goals:** 不做多步分页式 tour（只做一张可关的引导卡）；不做 AI 变式题缓存/历史；不做"看完教程自动消失"以外的小动作绑定；不改题库数据。

## Decisions
### D1 AI 免责声明统一措辞
统一句：`AI 可能出错，请对照原文核查。`（t() 词条中英各一条）。落点三处（原文解读已有动宾措辞保持不动）：
- tutor.js openTutor：online 态在对话框头部加一行 muted 声明（scope note 已有"可能产生费用"，这里补"可能出错"）。
- generate.js genPanelContent：面板存在时在状态行下加一行 dim 声明。
- boost.js：db-boostback 按钮旁加可见 span「AI 改写可能出错，请对照原文核查。」（按钮文字本身不动，避免挤爆触屏行）。
### D2 新手三步引导（home 顶部一次性）
- localStorage 键 `zhiyu.onboard.<accountKey>`（沿用 currentAccountKey() 既有命名；无 accountKey 时用 'local'）；值 '1'=已看过。读失败（localStorage 不可用）=视为已看过（宁可不弹也不炸）。
- `onboardCard(cur)` 纯函数：guestMode 或已看过 → 返回 ''；否则返回引导卡（三步：①上传资料【btn import】②去知屿逐考点学【链到 #atlas/<cur.id>，无课不显示该链】③开始今日复习【btn study today，无课不显示】+「知道了」按钮 data-do="onboard-dismiss"）。
- app.js data-do switch 加 `case 'onboard-dismiss'`：写 localStorage 键 + `render(false)`。
- CSS 加在 home.css（.ah-onboard* 类），紧贴 .ah-guide 视觉家族；窄屏（mobile.css 的媒体块）不额外处理，用弹性布局自然换行。
- 放在 home() 的 hero 之后、homeGuide 之前。
### D3 错题变式重练
- workbook.js：result 存在且 `!result.ok` 时 actions 增加「变式一练」按钮（`data-wb="variant"` + ico('ai')）；答对不出现。
- 点击 `variant(row)`（异步，防重入变体级 variantBusy + row.busy）：
  1. 若接入模型（`ai.ai && ai.provider`、非 guest、非 offlineSnapshot、globalThis.variantQuestion 存在）→ `variantQuestion(c, p, q)`（tutor.js 内新导出，走既有 `ask()` 同款 live 校验）→ 结构校验（4 个互异选项、answer 在选项内、不带字母序号、不与原题同题干）通过才用；任何失败静默抛回 → 走本地兜底。
  2. 本地兜底 localVariant(row)：同考点题库里找一道与当前题不同（id/stem 不同）的题 → prepItem；没有则 `blankItem(p, qs)` 生成的挖空题，且题干与当前不同才算；再没有 → null。
  3. 有结果：`row.s=item; row.result=null; row.variant=true; row.aiVariant=fromAI;` → renderDesk()（题面变，重新作答，之后走原有 judge/mark 流程自然计分）。
  4. 全无 → `notify(t('这道题暂时没有可用的变式题。'))`，不假装成功。
- sheet()：row.variant 时在题头加「变式题」chip（并在 aiVariant 时附一句 dim 的 AI 免责声明）。
- judge()/resetRow/upgrade 兼容：variant 题 q.id 为 null 走既有 questionId||null；resetRow 用 row.s.q 重建即可。
### D4 i18n 与门禁
所有新中文走 t() 且 en.core.js 补词条（词条 key 与字面量逐字一致，否则扫描门禁红）；新测试 tests/study-aids.test.js：文案扫描（三处 AI 声明 / 引导卡字符串 / 变式按钮）、onboarding 可见性函数在 vm 沙箱内跑（localStorage 假件：空→显示、置键→不显示、游客→不显示）、localVariant 逻辑（同点另一题/无同题/挖空兜底），以及既有测试全绿。
### D5 sw 滚号
改 public 壳文件 → CACHE v15→v16；三处 sw 号钉（atlas/i18n/quiz 测试）同步改 v16。

## Risks / Trade-offs
- 新手引导只在 home() 渲染，其它路由进不来——首次用户落地就是 home，可接受；已看过的老用户不会被打扰。
- AI 变式题不计入题库（不落库），刷新即失——"变式一练"本就是即时练习，不写库是诚实选择（不污染题库）。
- 变式题用 mark() 记录时 questionId=null：与现有"派生题面"（无题库 id）同款路径，服务端已支持。
- 引导卡对"已有课程的老用户"也显示一次（除非之前点过）——可接受（一次性卡片、点掉即走）。
