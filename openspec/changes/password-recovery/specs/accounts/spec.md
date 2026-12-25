# Spec Delta

## ADDED Requirements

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
配置 DirectMail SMTP 凭据后，服务 SHALL 提供 `POST /api/auth/forgot`（签发 30 分钟一次性令牌并发送重置链接）与 `POST /api/auth/reset`（凭令牌设新密码并吊销全部会话）；未配置时 forgot MUST 返回 503 且前端邮件入口 MUST 隐藏，备用码通道不受影响。邮件与令牌内容 MUST NOT 包含口令明文或哈希。

#### Scenario: 邮件未配置优雅降级
- **WHEN** 未设置 SMTP 环境变量
- **THEN** `/api/auth/me` 返回 `mail:false`，直接调用 forgot 返回 503，备用码找回照常

#### Scenario: 令牌过期作废
- **WHEN** 重置令牌签发超过 30 分钟后使用
- **THEN** 返回 400 需重新申请；同一令牌第二次使用同样被拒

#### Scenario: 重置成功通知
- **WHEN** 经邮件令牌完成重置
- **THEN** 向该账户预留发信地址之外的本人邮箱发送一封"密码已修改"通知

### Requirement: 找回限流
recover 与 forgot MUST 按账户（5 分钟 1 次）与来源 IP（每小时 5 次）限流，超限 429；限流判定 MUST 先于账号存在性判断，杜绝计时侧信道枚举。

#### Scenario: 连续尝试被挡
- **WHEN** 同一 IP 一小时内第 6 次发起找回
- **THEN** 返回 429 与中文提示，不校验任何凭据
