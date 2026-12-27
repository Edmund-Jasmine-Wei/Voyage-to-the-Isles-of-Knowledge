# Proposal

## Why
i18n-foundation 只铺了机制与 P0 面（导航/按钮/aria/空态/高频 toast）。英文态实测截图暴露最大破相：账户版第一屏——登录/注册/找回整页表单仍全中文；其次首页课程卡与导入对话框。按 docs/i18n-roadmap.md 第二批吃下这三面，英文用户的核心旅程（打开→登录→看到首页→导入）全程有英文。

## What Changes
- `auth.js` 全接线：登录/注册/找回/重置/备用码五屏的标题、字段标签、按钮、错误提示、说明文案进 t()；en 词表补 auth 批词条
- `views.js` 首页课程卡/欢迎区/完整知屿页剩余可见串进 t()；`imports.js` 导入对话框（含游客横幅、校验错误模板）进 t()
- allowlist 相应收缩（这三文件的已接线条目摘除，机器锁保证只减不增不破）
- 品牌词按 glossary 定稿（登录=Sign in 等 8 词入表转正）

## Capabilities
### New Capabilities
（无）
### Modified Capabilities
- `interface-language`: 新增"账户版首程英文覆盖"要求（登录门→首页→导入 三面用户可见串 100% 走 t()，未入表即门禁红）。

## Impact
public/auth.js、views.js、imports.js、public/lang/en.core.js（增词条）、tests/i18n.test.js（allowlist 减条目+覆盖面断言）；零 Java、零新文件、sw 滚号 v11→注意与 DS 的 v11 撞号——部署时统一协调（本批只加词条不新增文件则无需滚号；若 en.core.js 体积变化不影响 PRECACHE 清单文件名，**不滚号**，靠网络回读刷新）。
