# accounts Specification

## Purpose

让云端实例可以安全地服务多个用户：注册、登录、会话、数据物理隔离；同时保证未开启时系统行为与单用户时代逐字节一致。

## Requirements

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

### Requirement: 备用码找回
注册成功时，服务 SHALL 一次性下发 5 个备用码（仅当时可见，服务端只存哈希）；用户 MUST 能以"用户名 + 备用码 + 新密码"重置口令；重置成功 MUST 吊销该用户全部会话与剩余备用码并签发新一套。备用码通道 MUST NOT 依赖任何第三方服务。

#### Scenario: 备用码单次使用
- **WHEN** 某个备用码被用于重置
- **THEN** 该码与同套其余码全部作废，重设后仅新签发的一套有效

#### Scenario: 错码与不存在用户同响应
- **WHEN** 找回时用户名不存在或备用码错误
- **THEN** 返回相同状态码与相同文案，不泄露账号存在性

#### Scenario: 注册即得备用码
- **WHEN** 注册成功
- **THEN** 响应含 5 个明文备用码（此后任何接口不再返回），前端提供展示与下载

### Requirement: 邮件重置（可选通道）
配置 DirectMail SMTP 凭据后，服务 SHALL 提供 `POST /api/auth/forgot`（向该账户**注册时绑定的邮箱**签发 30 分钟一次性重置链接）与 `POST /api/auth/reset`（凭令牌设新密码并吊销全部会话）。重置链接 MUST 只发往账户绑定的邮箱，MUST NOT 接受申请人在 forgot 请求中指定的收件地址（否则任何人用他人用户名 + 自己邮箱即可劫持账户）。未配置 SMTP 时 forgot MUST 返回 503 且前端邮件入口 MUST 隐藏；账户未绑定邮箱时 forgot 仍返回统一 200 但不签发、不发信。邮件与令牌内容 MUST NOT 包含口令明文或哈希。

#### Scenario: 只发绑定邮箱（防劫持）
- **WHEN** forgot 请求携带一个与账户绑定地址不同的 mail 字段
- **THEN** 重置链接仍只发往账户绑定的邮箱，请求中的地址被忽略

#### Scenario: 邮件未配置优雅降级
- **WHEN** 未设置 SMTP 环境变量
- **THEN** `/api/auth/me` 返回 `mail:false`，直接调用 forgot 返回 503，备用码找回照常

#### Scenario: 未绑定邮箱不发信但响应一致
- **WHEN** 对一个未绑定邮箱的账户调用 forgot
- **THEN** 返回与正常相同的 200 文案，但不签发令牌、不发送任何邮件

#### Scenario: 令牌过期作废
- **WHEN** 重置令牌签发超过 30 分钟后使用
- **THEN** 返回 400 需重新申请；同一令牌第二次使用同样被拒

#### Scenario: 重置成功通知
- **WHEN** 经邮件令牌完成重置
- **THEN** 向该账户绑定的邮箱发送一封"密码已修改"通知

### Requirement: 找回邮箱绑定
账户 SHALL 支持注册时可选绑定邮箱，以及登录后在账户设置中绑定/更换/解绑（`POST /api/auth/email`，需有效会话，uid 取自 Cookie 而非请求体）。已绑邮箱 MUST 仅在该用户自己已登录的 `/api/auth/me` 响应中回显，MUST NOT 经任何未认证接口泄露。

#### Scenario: 换绑需登录且只改自己
- **WHEN** 已登录用户调用 `/api/auth/email` 提交新邮箱
- **THEN** 该账户绑定邮箱更新，`me` 随后回显新值；未登录调用返回 401

#### Scenario: 非法邮箱被拒
- **WHEN** 绑定值不含 @ 或含控制字符
- **THEN** 返回 400 中文提示，原绑定不变

### Requirement: 找回限流
recover 与 forgot MUST 按账户（5 分钟 1 次）与来源 IP（每小时 5 次）限流，超限 429；限流判定 MUST 先于账号存在性判断，杜绝计时侧信道枚举。

#### Scenario: 连续尝试被挡
- **WHEN** 同一 IP 一小时内第 6 次发起找回
- **THEN** 返回 429 与中文提示，不校验任何凭据

### Requirement: 每用户存储配额
账户模式下，服务 MUST 对每个账户的数据库占用（主文件+WAL+SHM）实施可配置上限（`ZHIYU_USER_QUOTA_MB`，默认 64）。三个可显著增长库的写入口（新增资料、导入备份、迁移导入）MUST 在受理前检查配额，超限返回 403 与中文说明；读取、导出、删除与小体量编辑 MUST NOT 被配额阻断。默认（本机单用户）模式下配额检查 MUST 不生效。

#### Scenario: 超限写入被拒
- **WHEN** 某账户库体积已达配额，再次导入课程包
- **THEN** 返回 403 与"存储空间已满"中文说明，库内容不变

#### Scenario: 瘦身永远可行
- **WHEN** 同一超限账户删除课程或导出备份
- **THEN** 操作正常成功，不受配额影响

#### Scenario: 本机模式不受限
- **WHEN** 未开启账户模式
- **THEN** 所有写入口不检查配额，行为与引入配额前一致

#### Scenario: 配额可配置
- **WHEN** 部署时设置 `ZHIYU_USER_QUOTA_MB=128`
- **THEN** 上限按 128MB 生效，无需改代码
