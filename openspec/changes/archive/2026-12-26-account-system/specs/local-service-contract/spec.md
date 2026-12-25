# Spec Delta

## MODIFIED Requirements

### Requirement: 回环地址启动与同源访问保护
服务默认 SHALL 只监听 `127.0.0.1`，默认端口 8765，启动后可自动打开浏览器；请求的 Host 必须是本机地址与端口，Origin 与跨站提交 MUST 被拒绝。当且仅当显式配置云部署档案（`ZHIYU_BIND`、`ZHIYU_ALLOWED_HOST`、`ZHIYU_ACCESS_PASSWORD`）时 MAY 放宽绑定与主机名，且放宽后 MUST 强制访问口令（HTTP Basic，常量时间比较）。`GET /healthz` 作为探活路由 MUST 免口令、免主机名校验，且响应不含任何用户数据。账户模式（`ZHIYU_OPEN_REGISTRATION=1`）下，除认证端点、`/healthz` 与静态资源外的 `/api/*` MUST 要求有效会话 Cookie，未登录返回 401 与 `{"error": 中文, "login": true}`。

#### Scenario: 外部主机名访问被拒
- **WHEN** 请求携带非本机地址且不在 `ZHIYU_ALLOWED_HOST` 放行清单内的 Host
- **THEN** 服务返回 403 且带统一错误 JSON，不回显请求内容

#### Scenario: 跨站表单提交被拒
- **WHEN** POST 请求的 Sec-Fetch-Site 不是 same-origin 或 Origin 不匹配
- **THEN** 服务返回 403

#### Scenario: 默认仍是纯本机
- **WHEN** 未设置任何云部署档案环境变量
- **THEN** 服务只绑 127.0.0.1、无口令、非回环 Host 一律 403，行为与引入云档案前一致

#### Scenario: 设了口令全路由拦截
- **WHEN** 配置了 `ZHIYU_ACCESS_PASSWORD` 且请求未携带正确 Basic 凭据
- **THEN** 除 /healthz 外所有路由返回 401 与 `WWW-Authenticate`，携带正确口令后放行

#### Scenario: 主机名放行防伪装
- **WHEN** `ZHIYU_ALLOWED_HOST=app.example` 且请求 Host 为 `app.example.evil.com`
- **THEN** 仍然 403；Host 为 `app.example` 或 `app.example:端口` 才放行

#### Scenario: 探活免检且不泄露
- **WHEN** 任意 Host、无凭据访问 /healthz
- **THEN** 返回 `{"ok": true}`，不含课程、模型或配置信息

#### Scenario: 账户模式下未登录访问被拒
- **WHEN** `ZHIYU_OPEN_REGISTRATION=1` 且请求无有效会话 Cookie 访问 `/api/workspace`
- **THEN** 返回 401 且 JSON 含 `"login": true`，前端据此渲染登录页
