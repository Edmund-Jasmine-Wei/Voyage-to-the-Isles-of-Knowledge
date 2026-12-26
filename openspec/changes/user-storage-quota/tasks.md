# Tasks: user-storage-quota

- [x] 1.1 `UserEnvs.usedBytes(uid)`：db+wal+shm 求和（文件不存在=0）；`application.properties` 加 `zhiyu.user-quota-mb=${ZHIYU_USER_QUOTA_MB:64}`，Beans 透出
- [x] 1.2 `WebApiController` 三写入口（addSource / backupImport / migrate）前置检查：仅当 `Current.uid()!=null`（账户模式）且 usedBytes>配额 → 403 中文；小体量端点不加检（避免误伤）
- [x] 1.3 Java 测试（独立数据目录+账户模式）：超限导入 403 且库未变、删课/导出在超限后仍可用、默认模式大写入不受限、配额 env 可调生效
- [ ] 1.4 全门禁 + 部署（jar 上云 + env 加配额行）+ 公网实测（大文件导入撞限）
- [ ] 1.5 deploy.md 配额说明；归档变更同步 accounts 主规格
