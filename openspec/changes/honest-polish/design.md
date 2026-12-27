# Design

## Context
四路审计的 27 条发现收敛为本变更；文件归属已按"样式路 / 措辞与游客路 / Java 路"三面切净供并行。措辞替换的谓词源唯一（track.ok），全部是展示层改名不动计算。i18n-foundation 依赖本变更先行的原因：英文键=中文原句，措辞定稿后再抽词条不返工。

## Goals / Non-Goals
**Goals:** 审计清单全闭环（每项修或不修有据）；示例口径统一；游客劳动不被浪费；一次变更把 BANNED 词物理清零。
**Non-Goals:** 不改任何判定算法/阈值；不动数据模型；不做游客内存闭环（C 决策采纳"前置告知"，放开路线留档 i18n 后议）；不滚 sw（与 i18n 批合并一次滚号，若本批先部署则单独 v9）。

## Decisions
### D1 示例排除统一走一个助手
`wkRealCourses` 的 `c.sample!=null` 口径提为 core 可用形态（或直接各点内联同谓词，禁止新增第二套判断名），首页行/图志题栏/徽标/潮汐/计划五处接入；徽标数字与列表页同源重算。
### D2 措辞替换表（定稿）
"已掌握 n/m" → "已练对 n/m"；裸 % 大字删除（迷你条保留视觉不带 %）；"正确率"卡 → "答题 x 次 · 答对 y 次"；排序"掌握进度"→"按已练对"；qingdeng 日程牌同理；atlas 空课 `emptySubject` 撤 0/0·0% 改"考点 0 个——先把资料整理成考点"。
### D3 游客前置
`guestMode` 时 render 层给写入口加 disabled+角标（纯展示层判定，不改 core.js apiWrite 兜底 throw——双保险保留）；导入对话框打开即带"登录后使用"横幅；toast 内登录钮复用 showAuthGate。
### D4 法庭图例复用 litGate 模式
atlasMakeLitGate 泛化或直接抄其抑制键法：`zhiyu.courtguide.<accountKey>` 一次性可见图例（可关闭），aria 保留现状。
### D5 Java 文案 6 处
ApiErrorAdvice 兜底 → "服务处理失败，请稍后重试。"（不含"本机"）；同名测试逐字钉翻转；配额 403 拼入 `已用 X MB / 上限 Y MB`（usedBytes/quotaMb 现成）。

## Risks / Trade-offs
- 用户习惯了"已掌握"一词，改名"已练对"初期需适应——换来全站口径唯一、宪法零违例，值得。
- 游客前置只挡入口不改后端兜底，老收藏 URL 直达仍可触发 throw→toast 兜底路径，双层无冲突。
- 审计"不修"项（周历 9.5px 微字、iOS visualViewport 避让）单列二期，避免本批失焦。

## Migration Plan
纯 public+java 文案层，无迁移；部署走常规同版；sw 号随 i18n 批或部署时定。
