# Tasks: study-aids

## 组 1 · AI 免责声明
- [x] 1.1 tutor.js openTutor（online 头部一行声明）；generate.js genPanelContent（状态行下 dim 声明）；boost.js db-boostback 旁可见声明
- [x] 1.2 en.core.js 补词条（统一句 + 各自落点句）

## 组 2 · 新手三步引导
- [x] 2.1 workspace.js：onboardSeen/onboardDismiss/onboardCard；home() 挂载（hero 后 homeGuide 前）；home.css 样式
- [x] 2.2 app.js：case 'onboard-dismiss'（写键 + render(false)）
- [x] 2.3 en.core.js 补词条

## 组 3 · 错题变式重练
- [x] 3.1 tutor.js：导出 globalThis.variantQuestion(c,p,q)（system prompt + ask + 严格校验）（收口核对：已随首屏拆分迁至 ai-client.js，globalThis.variantQuestion 与 variantFromReply 校验同源，tests/study-aids.test.js 覆盖）
- [x] 3.2 workbook.js：'variant' 按钮（仅答错时）、variant(row)（AI→本地兜底→提示）、localVariant、题头「变式题」chip + AI 声明
- [x] 3.3 en.core.js 补词条

## 组 4 · 测试与收口
- [x] 4.1 tests/study-aids.test.js：声明扫描 / onboarding 可见性沙箱 / localVariant 逻辑 / variantQuestion 校验纯函数（可抽则抽）
- [x] 4.2 sw.js CACHE v15→v16 + 三处测试钉同步；node --test 全绿；openspec validate --strict
- [x] 4.3 部署（点名批准后）→ 公网回读 → 归档（收口核对 2027-01-01：功能已随 v16 批次上线并延续至 v38；本次归档）

> 收口实况（2027-01-01）：实现提交 `64e9c11` / `90a8152`，测试 `tests/study-aids.test.js` 持续全绿；11/11 任务核对完成，随主规格同步归档。
