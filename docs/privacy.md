# 隐私政策 / Privacy Policy

**知屿行舟（zhiyuxingzhou.online）** · 最近更新：2026-12-26

## 我们存什么

云端版为每个注册账户建立一个**独立的数据库文件**，内容包括：
- 你上传的课程、资料原文、碎片、线索、练习记录、答辩记录
- 你的登录口令（仅以不可逆哈希存储，服务器上不存明文）
- 你自愿绑定的找回邮箱（仅用于发送密码重置与"口令已修改"通知）

**我们不收集**：设备指纹、浏览行为、通讯录、位置，无任何第三方追踪或广告 SDK。

## 数据给谁看

- 每位用户的数据只有本人可见（账户间物理隔离，各存各的库文件）。
- 若管理员启用了 AI 模型：你主动点击"AI 增强/生成/提问"时，**该题相关的原文摘录**会发送给你配置的模型服务商（如 DeepSeek）。不点击则零外发。管理员未配置模型时，此功能整体关闭。
- 服务器管理员技术上可接触数据库文件，但产品定位是朋友间的自托管学习工具，管理员承诺不做主动查阅；对隐私有更高要求请使用**本地版**（数据完全在你自己的电脑上，见 README）。

## 你自己拥有什么

- **导出**：设置页随时可把全部数据导出为 JSON 文件（v2 备份格式，含全部原文）。
- **删除**：删除课程/线索即从你的库中移除；如需注销整个账户（含删除账户库与口令记录），联系管理员处理。
- **知情**：本页面 + README 说清楚所有数据的存与流。

## 安全做了什么

HTTPS 全站加密；会话 Cookie HttpOnly + SameSite + Secure；登录限流与找回限流；每用户存储配额防滥用；服务器每日自动备份（备份文件同样仅存你本人的数据）。

## 离线缓存（offline-mode）

为了断网可用，应用会把**你本人的课程摘要、已看过的原文与题目、未同步的操作队列**存放在你自己手机的浏览器/WebView 存储（IndexedDB）里——这些数据只在你设备上，不上传任何第三方；恢复联网后队列仅回传到你自己的账户数据库。清除入口：浏览器站点设置→删除数据，或 App 内退出登录可选择清空。注意：在他人设备上登录并用了离线模式，数据会留在那台设备，离开前请退出登录并清理。

## 联系方式

Issue 或 Discussions：<https://github.com/Edmund-Jasmine-Wei/Voyage-to-the-Isles-of-Knowledge>

---

# English Summary

Zhiyu Xingzhou stores only your study content, a salted hash of your password, and an
optional recovery email. Each account lives in a physically isolated database. We collect
no device fingerprint, no tracking, no ads. AI features (BYOK) send only the excerpt of the
item you explicitly act on, to the model provider *you* configure. You can export
everything (JSON) anytime; account deletion on request. Full local-first desktop version
available — your data never leaves your machine there.
