# Proposal: cloud-deploy-profile

## Why

用户要求把知屿行舟部署到云服务器 7×24 在线。当前应用按纯本机设计：只绑 127.0.0.1、GuardFilter 拒绝一切非回环 Host、无任何登录。原样上公网等于把全部资料、数据与模型密钥向任何知道 URL 的人敞开（可读、可删、可烧钱）。

## What Changes

- 新增"云部署档案"三枚环境变量，默认全空 = 行为与今天逐字节一致（本地双击即用零变化）：
  - `ZHIYU_BIND`（默认 127.0.0.1）：容器/服务器内改 0.0.0.0 才可被外部访问
  - `ZHIYU_ALLOWED_HOST`：逗号分隔的公网主机名放行清单（去端口比对，防后缀伪装）
  - `ZHIYU_ACCESS_PASSWORD`：设置后除探活外所有路由必须通过 HTTP Basic（常量时间比较）
- 新增免检探活路由 `GET /healthz`（只回 `{"ok": true}`，免口令免主机名校验），供平台健康检查
- 放行主机名后 Origin 校验同时接受 `http://` 与 `https://` 前缀（反代以 https 终结）
- 交付 Dockerfile（多阶段：maven 构建 → temurin 运行）与 .dockerignore；澄清静态前端不内嵌 jar、按目录约定随镜像拷贝
- 文档：docs/deploy.md 部署手册（平台选择、环境变量、数据卷、备份纪律）

## Capabilities

### Modified Capabilities

- `local-service-contract`: 回环保护需求追加"云部署档案"例外场景（显式配置才放宽，默认不变）

## Impact

- 后端：application.properties、GuardFilter（构造注入 + checkAuth + checkOrigin 重载 + hostAllowed）、/healthz
- 测试：CloudProfileTest（401/放行/伪装拒绝/探活免检）+ RoutesTest 对等断言不变
- 运维：数据在容器卷、密钥在服务器环境变量——用户已知悉并接受"密钥出本机"仅发生于该档案
