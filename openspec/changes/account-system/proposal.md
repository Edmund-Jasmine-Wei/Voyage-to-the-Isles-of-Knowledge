# Proposal: account-system

## Why

知屿行舟已部署到云服务器（zhiyuxingzhou.online），但目前是"单租户裸奔"：任何人访问都共用同一份数据，无法区分用户。要给朋友真正各用各的，需要一套注册/登录系统——同时**绝不破坏本地优先**：本机版仍是零登录、双击即用。

## What Changes

- 新增**账户能力**：注册、登录、登出、当前身份查询；密码 PBKDF2 加盐哈希，会话用 HttpOnly Cookie。
- 新增**多租户数据隔离**：每个用户一个独立 SQLite 文件（`data/users/<uid>/zhiyu.db3`），Store/Generator 按请求上下文解析。用户之间数据物理隔离，备份/删除互不影响。
- **模式开关**：`ZHIYU_OPEN_REGISTRATION=1` 才启用账户体系与登录门；不设则完全等同今天（单用户、无登录、行为逐字节不变）。
- 新增 `accounts.db3`（独立于用户数据）：存 users 与 sessions 两张表。
- 前端新增登录/注册页与顶栏身份菜单；`/api/auth/me` 判定当前态。
- 迁移脚本：把现有云端单库数据并入首个账户。

## Capabilities

### New Capabilities

- `accounts`: 注册/登录/会话/多租户隔离契约（默认关，开启后强制登录）。

### Modified Capabilities

- `local-service-contract`: 回环保护需求追加"账户模式下的会话门"场景（默认关，行为不变）。

## Impact

- 后端：新增 `Accounts`（accounts.db3 + PBKDF2 + 会话）、`AuthFilter`、`AuthController`；`Beans` 按请求作用域提供 Store/Generator；`WebApiController`/`ApiController` 经上下文取当前用户库；`GuardFilter` 增加 auth 短路。
- 前端：新增 `auth.js`/`auth.css`；`core.js` 启动流程加 me 判定；`workspace.js` 顶栏加身份菜单。
- 数据：新增 `accounts.db3` 与 `data/users/` 目录；老库经 `--migrate-single-user` 一次性并入。
- 安全：会话令牌服务端只存哈希；SameSite=Lax + 既有 Sec-Fetch 防 CSRF；登录限流；口令强度下限。
- 文档：docs/deploy.md 增注册模式；README 增多用户说明。
