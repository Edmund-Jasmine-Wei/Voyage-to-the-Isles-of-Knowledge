# Tasks: account-system

## 组 1 · 后端账户内核

- [x] 1.1 新增 `Accounts` 类：accounts.db3（users + sessions 表，独立连接）；PBKDF2WithHmacSHA256（120000 迭代/16 字节盐/32 字节输出）哈希与恒时校验；注册（用户名 2-24 字符、大小写不敏感唯一、密码 ≥8）、登录、登出、按令牌哈希查 uid
- [x] 1.2 新增 `UserEnv` 注册表：`ConcurrentHashMap<uid,{Store,Generator}>` 惰性建 `<data>/users/<uid>/zhiyu.db3`；ThreadLocal `Current` 上下文（AuthFilter 写、finally 清）；控制器入口经上下文解析 store/generator，未设上下文回落单例（默认模式零变化）
- [x] 1.3 新增 `AuthController`：POST /api/auth/register、POST /api/auth/login、POST /api/auth/logout、GET /api/auth/me；会话 Cookie（zhiyu_session，HttpOnly+SameSite=Lax+Path=/，账户模式加 Secure）；me 在默认模式恒 200
- [x] 1.4 新增 `AuthFilter`（或在 GuardFilter 后挂链）：仅 ZHIYU_OPEN_REGISTRATION=1 生效；放行 /api/auth/*、/healthz、静态；其余 /api/* 无有效会话 → 401 `{"error":"请先登录。","login":true}`；IP 令牌桶限流（注册+登录 10/分钟 → 429）
- [x] 1.5 迁移命令：`--migrate-single-user <名字> <口令>` 建首账户并把 `<data>/zhiyu.db3` 复制进其目录
- [x] 1.6 Java 测试：注册/登录/登出/重复名/弱密码/错误口令同文案、双账户数据隔离（甲建课乙不可见、备份只含本人）、会话伪造 401、限流 429、默认模式全端点行为不变

## 组 2 · 前端登录门

- [x] 2.1 新增 `auth.js`/`auth.css`：登录/注册双 tab 页（品牌风格、错误中文提示、提交禁用防重复）；ES5 全局函数风格
- [x] 2.2 `core.js` 启动流程：先 GET /api/auth/me；401（含 login:true）→ 渲染 auth 页；成功 → 现有 initDB 流程；默认模式 me 恒 200 无感通过
- [x] 2.3 `workspace.js` 顶栏身份区加"退出登录"（仅账户模式显示）；logout 后清 UI 回登录页
- [x] 2.4 Node 测试：me 401 时渲染登录页不进 initDB、默认模式直通、logout 调用与回退

## 组 3 · 集成与上线

- [x] 3.1 全门禁：mvn test、node --test、openspec validate --strict 全绿
- [x] 3.2 重打 jar 部署云端：设 ZHIYU_OPEN_REGISTRATION=1、跑迁移收编现有云数据、重启；公网实测注册→登录→建课→第二账户隔离→登出
- [ ] 3.3 文档：docs/deploy.md 注册模式章节、README 多用户说明；归档本变更并同步主规格
