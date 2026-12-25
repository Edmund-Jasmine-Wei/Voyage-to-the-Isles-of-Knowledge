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
