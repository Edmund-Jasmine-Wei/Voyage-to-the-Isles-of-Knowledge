# Spec Delta: accounts

## Purpose

让云端实例可以安全地服务多个用户：注册、登录、会话、数据物理隔离；同时保证未开启时系统行为与单用户时代逐字节一致。

## ADDED Requirements

### Requirement: 注册与登录
账户模式（`ZHIYU_OPEN_REGISTRATION=1`）下，服务 SHALL 提供注册与登录端点；用户名 2–24 字符且不区分大小写唯一，密码至少 8 字符；密码 MUST 以 PBKDF2 加盐哈希存储，任何响应与日志 MUST NOT 出现密码明文或哈希。

#### Scenario: 注册即登录
- **WHEN** 用户以合法用户名密码注册成功
- **THEN** 响应携带会话 Cookie，后续请求即为已登录态

#### Scenario: 重复用户名被拒
- **WHEN** 注册用户名与既有账户仅大小写不同
- **THEN** 返回 400 与中文错误，不创建账户

#### Scenario: 弱密码被拒
- **WHEN** 注册密码少于 8 字符
- **THEN** 返回 400 与中文说明

#### Scenario: 错误口令不泄露存在性差异
- **WHEN** 登录时用户名不存在或密码错误
- **THEN** 两者返回相同状态码与相同文案

### Requirement: 会话与登出
登录成功 MUST 下发 `zhiyu_session` Cookie（HttpOnly、SameSite=Lax、Path=/）；服务端 MUST 只存储会话令牌的 SHA-256；登出 MUST 使当前会话立即失效。

#### Scenario: 登出后访问被拒
- **WHEN** 登出后用原 Cookie 访问受保护 API
- **THEN** 返回 401，需重新登录

#### Scenario: 伪造 Cookie 无效
- **WHEN** 请求携带未经服务端登记的会话值
- **THEN** 返回 401

### Requirement: 数据按用户物理隔离
每个账户的数据 MUST 存放于独立的 SQLite 文件（`<data>/users/<uid>/zhiyu.db3`）；任一用户的 API 响应与备份 MUST NOT 包含其他用户的任何数据。

#### Scenario: 双账户互不可见
- **WHEN** 甲注册并创建课程，随后乙注册登录
- **THEN** 乙的工作区为空，看不到甲的任何课程、碎片或线索

#### Scenario: 备份只含本人
- **WHEN** 任一用户导出 v2 备份
- **THEN** 备份文件仅含该用户的数据

### Requirement: 未开启时行为不变
未设置 `ZHIYU_OPEN_REGISTRATION` 时，系统 SHALL 保持单用户模式：无登录门、`/api/auth/me` 返回已登录、既有路由行为与引入账户体系前一致。

#### Scenario: 本地双击即用
- **WHEN** 本机不设任何账户环境变量启动服务
- **THEN** 打开首页无需登录，全部功能照常

### Requirement: 登录限流
账户模式下，同一来源 IP 的注册+登录尝试 MUST 受速率限制，超限返回 429 与中文提示。

#### Scenario: 暴力尝试被挡
- **WHEN** 同一 IP 一分钟内登录失败超过阈值
- **THEN** 后续尝试返回 429，不再校验口令
