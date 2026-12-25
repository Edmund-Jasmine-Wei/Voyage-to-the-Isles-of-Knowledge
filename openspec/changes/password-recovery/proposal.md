# Proposal: password-recovery

## Why

account-system 的诚实警告"忘记口令 = 数据找不回"对单机无妨，但云端开放注册后忘密码必然发生。Brevo 注册失败（海外服务对国内不友好），改双轨：**备用码**（零第三方依赖，立即可做）+ **阿里云 DirectMail**（同账号生态、支付宝、中文控制台，可选叠加）。

## What Changes

- **备用码找回（主线）**：注册成功即生成 5 个一次性备用码（形如 `QK4F-9ZTB`，只显示一次，可下载 txt）；设置页可"重新生成"；忘密码时"用户名 + 任一备用码 + 新密码"直接重置，旧会话全部吊销。服务端只存码的 SHA-256。
- **邮件找回（叠加，可选）**：Mailer 走 DirectMail SMTP（spring-boot-starter-mail），发件 `noreply@zhiyuxingzhou.online`；forgot 发 30 分钟一次性重置链接；未配置 SMTP 凭据时邮件入口自动隐藏，备用码通道不受影响。
- 前端：登录页"忘记密码"进找回中心——备用码表单恒在，邮件按钮按 `mail` 标志显隐；`#reset?t=` 邮件落地页。
- 限流：recover/forgot 按账户 5 分钟 1 次、按 IP 每小时 5 次；不泄露账号存在性。

## Capabilities

### Modified Capabilities

- `accounts`: 新增"口令找回"（备用码 + 可选邮件）需求

## Impact

- 后端：`Accounts` 加 recovery_codes 表与签发/校验；`AuthController` 加 recover/forgot/reset 三端点、me 加 mail 标志、注册响应带一次性 codes；新 Mailer（DirectMail SMTP，env 门控）
- 前端：找回中心视图（auth 扩展）+ 设置页备用码管理
- 运维（仅邮件需要）：开通 DirectMail → 域名验证（DNS 记录）→ SMTP 凭据进 env
- 数据：迁移首账户（account-system 的 --migrate-single-user）后需补发一套备用码（设置页生成即可）
