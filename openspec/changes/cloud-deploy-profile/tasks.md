# Tasks: cloud-deploy-profile

- [x] 1.1 application.properties：server.address 改 `${ZHIYU_BIND:127.0.0.1}`，新增 zhiyu.access.password / zhiyu.allowed.host 映射
- [x] 1.2 GuardFilter：构造注入两属性；doFilterInternal 增加 /healthz 免检短路 + checkAuth；401 带 WWW-Authenticate
- [x] 1.3 checkOrigin 三参重载：loopback ∪ hostAllowed；Origin 接受 http/https 前缀
- [x] 1.4 hostAllowed：逗号清单、去端口比对、`*` 应急全放行、后缀伪装拒绝
- [x] 2.1 CloudProfileTest：探活免检、无/错口令 401、对口令 200、放行主机 200、未放行 403、hostAllowed 单元断言
- [x] 2.2 全量回归：mvn 全绿（含 RoutesTest 对等）、node 73/73
- [x] 3.1 Dockerfile（多阶段）+ .dockerignore；修正"jar 内嵌 public"旧认知（实为目录约定）
- [x] 3.2 docs/deploy.md 部署手册
- [ ] 4.1 选定平台实机部署 + 公网实测（口令拦截、数据持久、备份导出）
