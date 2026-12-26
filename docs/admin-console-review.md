# 管理控制台预审（DS 在途代码，2026-12-26）

对象：`AdminController.java` + `Accounts` 角色层 + `admin.html/admin.js`（均未提交，HEAD 无此代码，现网无风险）。

## 安全语义验证：全部通过

| 检查项 | 证据 | 结论 |
|---|---|---|
| 首管理员产生 | `register` 首账户自动 admin；存量库启动回填最早账户为 admin | ✅ 兼容已迁移 owner，无需手工 SQL |
| 防锁死 | 不能停用/自降；enabledAdmins≤1 时拒绝停用最后一个启用管理员 | ✅ |
| 权限判定 | `isAdmin` 要求 `role='admin' AND disabled=0` | ✅ 停用即失权 |
| 门禁链 | 默认模式 403「仅账户模式」；账户模式走 AuthFilter 会话门 + requireAdmin 三重 | ✅ 有测试（adminApisAreUnavailable） |
| CSRF/PII | SameSite=Lax + Sec-Fetch 沿用；email 仅 admin overview 可见 | ✅ |
| 前后端配套 | admin.html/admin.js 自成一页，4 端点全接线 | ✅ |

## 两条低优先建议（合并时口头带过即可，不阻塞）

1. `overview` 每次对每用户 `Files.walk` 算目录体积——百人级会慢；将来可缓存或懒算单行。
2. admin 端点目前无限流（依赖会话门兜底）；后续加 admin 操作令牌桶更稳。

## 结论

**预审通过，无需 DS 返工。** 这是 DS 会话迄今质量最高的一批交付，安全边界考虑得比多数成熟项目还细（"最后一个管理员"这种坑都堵了）。合并部署照常走：DS 提交 → 我全量验收 → jar+前端同版上云。owner 账户（zy-jdzlztnj）届时会被回填为首任管理员——上线后可用 `/admin.html` 管理账户。
