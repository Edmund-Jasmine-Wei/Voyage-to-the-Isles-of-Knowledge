# Design

## Context
机制（t/registerLang/notify 出口）已在 foundation 批落地并线上验证。auth.js 是纯 JS 拼 innerHTML（无 i18n 接线），views.js/imports.js 部分已接（游客横幅、部分空态）。allowlist 现为外置 JSON+只减不增机器锁。后端错误消息仍是中文常量（P2 议题）——本批不动后端，策略：服务端消息原样透传（t() 对未命中键天然回落原文），同时给 3 个高频后端串（登录失败/用户名已存在/口令不符）在前端加**错误映射表**（原文→英文，命中才换），映射表随 en 词表同文件维护。

## Goals / Non-Goals
**Goals:** 三面全量 t() 接线；auth 错误映射表；allowlist 精确收缩；英文态登录门截图为证。
**Non-Goals:** 不动后端；不滚 sw（无新文件、词表体积变化经网络回读自然生效）；不碰 focus.* / app.js 焦点模式相关；注册协议性长文案按 glossary 直译、拿不准的留中文并计入 allowlist（宁缺毋滥）。

## Decisions
### D1 错误映射而非后端协商
`ERR_MAP={'用户名或密码不正确':'Invalid username or password', ...}` 放 en.core.js；core.js 的 request() 在LANG==='en' 且 j.error 命中映射时替换——中文态零开销（映射只在 en 分支查）。诚实注记：映射表覆盖不到的服务端消息显示原文（门禁清单可见，不装翻译完）。
### D2 接线手法
auth.js 顶层模板全部 `${t('...')}`；含变量句用命名占位（`t('Hi {name}','...')` 式）；placeholder/aria 同表。views.js 剩余卡面串、imports 对话框全部按钮+校验模板接线。
### D3 门禁升级
i18n.test 增"三面覆盖率"测试：枚举 auth.js/views.js/imports.js 内 t() 可识别字面量与 allowlist 差集为空；白名单条目须带 `#batch2` 之外理由注释。

## Risks
- 词表体积涨至 ~30KB（英文用户自担，预缓存一次）；
- 错误映射与后端定稿串耦合——后端改字面即映射失效（回落原文不炸），roadmap 里 P2 用错误码根治。
