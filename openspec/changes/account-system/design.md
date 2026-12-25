# Design: account-system

## Context

现有架构：`Store` 按 `dataDir` 每次调用开连接（无长连接单例负担）；`Generator` 的 job 状态持久化在 Store 自己的库里；控制器注入单例 Store/Generator。这使"每用户一库"成为最小侵入路线。

## Goals / Non-Goals

**Goals:** 注册/登录/会话/数据隔离；默认关；本地零改变；可部署到现云实例。
**Non-Goals:** 不做邮箱验证/找回密码（无邮件服务）、不做付费/角色权限、不做每用户 BYOK（后续变更）、不做水平扩展（单实例 SQLite）。

## Decisions

1. **每用户独立 SQLite 文件**：`<data>/users/<uid>/zhiyu.db3`。放弃"单库加 user_id 列"（侵入全部查询）与"schema-per-db"（SQLite 无 schema）。文件级隔离让备份/删除/迁移保持现有工具原样可用。
2. **UserEnv 注册表**：`ConcurrentHashMap<uid, UserEnv{Store, Generator}>` 惰性创建；Store 本身每调用开连接，无泄漏之虞；Generator 的 job 线程按用户库恢复。控制器入口经 `Current`（ThreadLocal，AuthFilter 写入、finally 清除）解析，未登录路径走单例（默认模式零变化）。
3. **accounts.db3 独立**：users(id,name,pw_salt,pw_hash,created) + sessions(token_hash,uid,created,expires)。会话 Cookie `zhiyu_session`：32 字节随机，HttpOnly+SameSite=Lax+Path=/+Max-Age 30 天；服务端只存 SHA-256(token)。
4. **口令**：PBKDF2WithHmacSHA256，120000 迭代，16 字节随机盐，32 字节输出；`MessageDigest.isEqual` 恒时比较；密码 ≥8 字符，用户名 2–24 字符（不区分大小写唯一）。
5. **模式门**：`ZHIYU_OPEN_REGISTRATION=1` → AuthFilter 生效：`/api/auth/*`、`/healthz`、静态资源放行；其余 `/api/*` 无有效会话 → 401 `{"error":"请先登录。","login":true}`（前端据此弹登录页）。未设置 → AuthFilter 直通，行为与今天逐字节一致。
6. **限流**：登录/注册按 IP 令牌桶（内存，10 次/分钟），超限 429。
7. **迁移**：`java -jar zhiyu.jar --migrate-single-user <名字> <口令>` 一次性：建首个账户并把 `<data>/zhiyu.db3` 复制到其用户目录。云端现有数据由此收编。
8. **前端**：boot 流程先 `GET /api/auth/me`；401 → 渲染登录/注册页（auth.js，ES5 全局风格）；成功后进主渲染。顶栏身份菜单加"退出登录"。默认模式下 me 恒 200（返回单例身份），流程无感。

## Risks / Trade-offs

- ThreadLocal + 线程池：必须 finally 清除，否则串号。测试覆盖并发两用户交替。
- 无邮件找回：口令丢失=数据丢失（本地软件的传统权衡，文档写明）。
- 明文 HTTP 场景：本部署走 Caddy HTTPS，Cookie 加 Secure。
- 单实例内存注册表：重启后 Generator 线程由 resume() 恢复，无状态丢失。

## Migration Plan

后端先行（默认关）→ 前端 me 判定 → 云端开 ZHIYU_OPEN_REGISTRATION + 跑迁移命令 → 验证隔离。本地用户完全无感（不设变量即旧行为）。

## Open Questions

- 注册是否需要邀请码防滥用？v1 先开放注册 + 限流，观察后再定。
