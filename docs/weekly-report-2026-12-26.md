# 知屿行舟 上线日报告（2026-12-25 深夜 → 12-26）

## 今天，知屿行舟有了网址

**`https://zhiyuxingzhou.online`** —— 从"本机双击"到"公网可达"，一天走完。

## 上云全程

1. **选型**：Oracle Always Free 注册失败（国际卡验证）→ 改阿里云海外轻量（支付宝付款，吉隆坡方向）
2. **摸底**：镜像是 Alibaba Cloud Linux 4 + 预装 Caddy/Let's Encrypt IP 证书（意外之喜：裸 IP 也有 HTTPS）
3. **部署**：Java 21（Dragonwell）→ jar+public 上传 → systemd 守护（崩溃自拉起、开机自启）→ Caddy 改接上游
4. **踩坑实录**（都已沉淀进 `java/tools/deploy-vps.sh`）：
   - 本地 8765 在跑时 `mvn package` 产出薄 jar → 部署脚本加了 20MB 尺寸门禁
   - Spring Boot 3.2+ 肥包内 codeSource 是 nested URI → `StaticDispatcher` 修复回退 `java.class.path`（这是真 bug，本地 CWD 恰好掩盖了它）
   - systemd 默认 CWD=/ → 加 `WorkingDirectory=/opt/zhiyu`
5. **安全**：访问口令门（Basic，22 位随机）→ 按用户要求摘除用于朋友演示（数据上云前需装回）；SSH 加固完成（密钥登录、禁密码、root 密码轮换）
6. **域名**：zhiyuxingzhou.online → 阿里云 DNS A 记录（www + @）→ Caddy 自动签 LE 证书 → 全通

## 窄屏与 PWA（为 App 铺路）

- 新建三档窄屏审计器（360/390/414 × 12 页面）：**72 条问题 → 3 条**（余为行海顶栏图标钮宽度告警，强加宽度会溢出，权衡保留）
- 横向溢出与 iOS 聚焦缩放清零；触点抬到 36px；审计器自身升级（祖先裁切识别，消灭误报）
- PWA 三件套上线：manifest（standalone/品牌图标/夜航蓝）+ Service Worker（SWR，**/api 数据永不缓存**）+ 双端 meta——手机"添加到主屏幕"即得独立 App
- 真机反馈两连修：微信内核 `<select>` 不发 input 事件（排序失灵）→ change 双通道；切页 logo 白闪 → 图片 5 分钟轻缓存（JS/CSS 仍即时、API 仍 no-store）

## 注册系统（进行中）

- OpenSpec 变更 `account-system` 立项并 validate 通过：每用户独立 SQLite 文件、PBKDF2 口令、SHA-256 会话令牌、IP 限流、`ZHIYU_OPEN_REGISTRATION` 开关（不设=本机行为逐字节不变）
- 三路工作流实施中：后端账户内核 ∥ 前端登录门 → 云端迁移部署
- 后续：邮件服务（Brevo 免费档）做密码找回——`password-recovery` 变更排队

## 质量门禁现状

- Java：全绿（新增 CloudProfileTest、BoostRoutesTest 等）；Node：73 用例（1 个失败属另一会话在途改动）
- GitHub Actions：java / node / docker（构建+容器公网模拟）/ pages 四 job
- 规格：9 个主规格全 valid；归档 8 个变更

## 数据与备份纪律（重要）

- 云端数据：`/opt/zhiyu/data`（迁移后在 `users/<uid>/`）；本机数据仍是主档
- **每周**在云版「导出备份」存回本地一份；忘密码=数据找不回（邮件找回排队中）
- 朋友演示期无口令：别把真实数据放云上，演示用示例课

## 晚间追加：注册系统上线 + 找回通道打通在即

- **account-system 已部署公网并归档**（第 10 个主规格）：zhiyuxingzhou.online 现为注册制；owner 旧数据经 `--migrate-single-user` 收编完好（3 课）；公网实测门禁/隔离/限流/销号全过；生产登录页目检通过
- **password-recovery 实施中**（工作流三路）：备用码找回（零依赖主线）+ DirectMail 邮件重置（叠加通道）
- **邮件基建已验证**：SPF 生效、SMTP 从服务器登录实测 OK（smtpdm.aliyun.com:465 SSL，发信地址 noreply@zhiyuxingzhou.online）；凭据存 env 待部署
- **待用户批准的运维项**：GitHub Releases v0.9.0（35.6MB 可运行包已打好）；服务器每日 SQLite 自动备份 cron（脚本已写好，在线备份+14 份保留）

## 深夜追加：邮件与生产加固实测

- **邮件通道端到端验证**：从服务器经 smtpdm.aliyun.com:465 实发测试邮件 → 用户 QQ 邮箱**已收到**（SPF/DKIM 生效）
- **生产安全补强**：域名块 HSTS 上线（踩坑：Caddy 需走 header 指令）；8080/3080/36809 端口面复测全收敛；CSP/nosniff/no-referrer 齐全
- **备份还原演练**：取最新自动备份副本重开验证——19 表 3 课完好，备份可信
- **生产登录链路浏览器实测**：页面内 fetch 登录 200 → me 返回 account:true → HttpOnly 不可读 → 带会话取工作区 200
- **官网**：FAQ 六问上线（安全/收费/找回/手机/BYOK/辩护哲学）；Release v0.9.0 发布并挂直链；仓库 topics 扩到 12
- **进行中**：password-recovery 集成段（组 1-3 已完成：备用码、邮件通道、找回中心）

## 凌晨补记：配额收官与 CI 修复

- user-storage-quota 实施+对抗审查闭环：9 条确认问题全落地（逻辑占用口径免 VACUUM、backupImport 门、debates 32KB 帽、createJob 门、@Value 容错解析、WAL checkpoint 后量、TOCTOU 记软上限）；QuotaRoutesTest+QuotaDefaultModeTest 全绿
- **揪出并修复两起"提交早于接线"事故**：① HEAD 曾引用未提交的 Store.logicalBytes（不可编译）② workspace.js 备用码入口漏提交致 CI 双红——均以最小补丁修复，CI 恢复全绿（5d59053）
- 配额 jar 已构建（HEAD 干净版 37.5MB，Temp/zhiyu-quota-release.jar），**部署被本地到服务器的 TCP 线路中断阻塞**（ICMP 通、22/443 不通；海外 Canary 确认服务器健康）——线路恢复即推
- 教训：并发会话共享工作区时，"提交的文件集合"必须与"测试引用的文件集合"对齐；提交前在隔离 worktree 跑一次干净 HEAD 测试
