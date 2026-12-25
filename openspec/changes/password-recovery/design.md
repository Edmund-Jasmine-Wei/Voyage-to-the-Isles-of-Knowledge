# Design: password-recovery

## Context

account-system 已定：accounts.db3（users/sessions，PBKDF2 口令）、AuthFilter 会话门、UserEnv 每用户库。本变更在 accounts.db3 上增量，不触用户数据文件。

## Goals / Non-Goals

**Goals:** 无第三方也能找回（备用码）；有 DirectMail 时体验更好（邮件链接）；两条路互不依赖。
**Non-Goals:** 不做邮箱注册/验证；不用海外 API（Brevo 已证伪）；不做短信。

## Decisions

1. **备用码**：5 个/套，`secrets` 生成 8 字符（去易混淆字母），显示格式 `XXXX-XXXX`；存 SHA-256 哈希（recovery_codes(code_hash,uid,used,created)）。注册成功响应体带 `codes:[...]` 仅此一次；前端弹层展示 + "下载文本"。重新生成=旧码全废。找回表单：用户名+码+新密码 → 校验（恒时、单次、用后标记 used）→ 改密 → 吊销该用户全部 sessions 与剩余 codes（防止旧泄露码继续有效）→ 发新码一套。
2. **Mailer（DirectMail SMTP）**：pom 加 `spring-boot-starter-mail`；env `ZHIYU_SMTP_HOST`(smtpdm.aliyun.com)/`ZHIYU_SMTP_PORT`(465)/`ZHIYU_SMTP_USER`/`ZHIYU_SMTP_PASS`/`ZHIYU_MAIL_FROM`；任一缺失 → `Mailer.enabled()==false`。发送超时 10s，失败静默记日志（forgot 响应恒 ok）。
3. **邮件令牌流**：forgot（存在则签发 32B 令牌，reset_tokens(token_hash,uid,expires) 30 分钟，旧令牌作废）→ 邮件正文含 `https://<首个 ALLOWED_HOST>/#reset?t=<token>` → reset 端点校验（哈希/过期/单次）→ 改密 → 吊销全部 sessions 与 tokens → 再发一封"密码已修改"通知邮件。
4. **不泄露存在性 + 时序安全**：forgot 对不存在用户名同样 200 且不签发；recover 对不存在用户名与错码同文案同状态；限流计数在存在性判断之前。
5. **me 扩展**：`{name, mail:Mailer.enabled()}`；前端据此显隐邮件按钮。备用码按钮恒在。
6. **DirectMail 域名验证**（运维步骤写进 deploy.md）：控制台加发信域名 zhiyuxingzhou.online → 回填 SPF/DKIM/MX TXT 到阿里云解析（用户已会加记录）→ 建 SMTP 账号 noreply@ → 凭据进 /etc/zhiyu.env。

## Risks / Trade-offs

- 备用码=知道即可重置的口令：8 字符随机 + 限流 10/时兜底；下载 txt 的保管责任在用户（文案明说）。
- SMTP 从海外 IP 连 smtpdm.aliyun.com：可达（阿里云国际线路），若被墙改 API 通道（预留 Mailer 接口）。
- 邮件进垃圾箱：DKIM 已配 + 主题朴素（"知屿行舟 密码重置"）+ 文案提示查垃圾箱。

## Migration Plan

后端增量（新表 ensure 迁移）→ 前端找回中心 → 云端先只开备用码（零配置）→ DirectMail 开通后加 env 重启即点亮邮件通道。

## Open Questions

- 注册页是否强制"已保存备用码"勾选才能继续？v1 不强制，仅醒目提示 + 下载按钮。
