# Tasks: password-recovery

## 组 1 · 备用码（主线，零依赖）

- [x] 1.1 `Accounts` 加 recovery_codes(code_hash,uid,used,created) 表（ensure 迁移）；签发一套（5 个 8 字符去易混淆码，返回明文+存哈希）、校验（恒时、单次、用后作废同套）、重新生成（旧套全废）
- [x] 1.2 注册成功响应带一次性 `codes`；新增 `POST /api/auth/recover`（用户名+码+新密码 → 改密 → 吊销全部 sessions 与剩余码 → 回发新一套）；me 不变
- [x] 1.3 Java 测试（独立数据目录）：注册得 5 码、码找回成功且旧会话 401、码单次、错码与不存在用户同响应、重新生成作废旧套、限流 429

## 组 2 · 邮件通道（可选叠加）

- [x] 2.1 pom 加 spring-boot-starter-mail；`Mailer` 类（DirectMail SMTP 465 SSL，env 任一缺失=disabled，10s 超时静默失败）
- [x] 2.2 `Accounts` 加 reset_tokens 表；`AuthController` 加 forgot（未配 SMTP 503；存在则签发 30 分钟令牌发邮件，恒 200 统一文案）、reset（校验→改密→吊销 sessions/tokens→发"已修改"通知）；me 加 mail 标志
- [x] 2.3 Java 测试（假 Mailer 注入）：未配 SMTP→503+mail:false、forgot 恒 200 不泄露存在性、令牌单次/过期 400、重置后旧 Cookie 401

## 组 3 · 前端找回中心

- [x] 3.1 登录页"忘记密码"→ 找回中心：备用码表单恒在；"收重置邮件"按钮按 mail 显隐；提交统一成功文案（含"查垃圾箱"）
- [x] 3.2 注册成功后备用码弹层（展示 5 码 + 下载 txt + "我已保存"确认）；设置页"重新生成备用码"
- [x] 3.3 `#reset?t=` 邮件落地页（新密码两栏 → reset → 跳登录提示）
- [x] 3.4 Node 测试：注册响应渲染备用码弹层、mail:false 隐藏邮件按钮、recover/forgot 提交形状、reset 跳转

## 组 4 · 上线

- [x] 4.0 安全收口：forgot 只发账户绑定邮箱（拒绝申请人指定收件人，堵邮箱劫持）；注册可选绑邮箱 + 登录后 /api/auth/email 换绑/解绑；me 登录态回显 email；新增 3 条 Java 回归 + 前端找回中心改绑定的邮箱

- [x] 4.1 全门禁（mvn 139 / node 88 / openspec validate 全绿）+ 本地彩排 65 项全绿（默认模式铁律、注册得 5 码、备用码重置吊销会话与旧套、错码与不存在用户同响应、forgot 未配 SMTP 503、me mail 标志、双桶限流、headless Edge 走查登录页/找回中心/备用码弹层，截图 Temp/zhiyu-audit/）；正式 jar 已产出 37,533,537 字节（Temp/zhiyu-audit/build/java/target/zhiyu.jar，前端不打包进 jar，随 public/ 分发）——上传云端与替换 java/target/zhiyu.jar（被本机 8765 占用）交协调者；备用码通道零配置即刻可用
- [ ] 4.2 DirectMail 开通（用户操作，我给步骤）：加发信域名→贴 SPF/DKIM→建 SMTP 账号→env 加 ZHIYU_SMTP_*→重启；公网实测 forgot 收信→reset→旧会话吊销
- [ ] 4.3 文档：deploy.md 加"备用码与邮件找回"；README 在线体验行更新"忘密码可用备用码/邮件找回"；归档变更同步 accounts 主规格
