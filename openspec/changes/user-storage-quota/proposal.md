# Proposal: user-storage-quota

## Why

云端已开放注册（`ZHIYU_OPEN_REGISTRATION=1`），任何人都能注册并上传资料、导入大备份。当前只有单次请求体上限（资料 64MB/备份 128MB），**没有每用户累计上限**——恶意或无心者反复导入即可写满 29G 磁盘，拖垮所有人的服务。服务器是站长自费，配额是公平也是自保。

## What Changes

- 每用户 SQLite 库文件（含 WAL）体积配额：默认 64MB，env `ZHIYU_USER_QUOTA_MB` 可调
-  enforcement 点：`POST /api/courses/{id}/sources`、`POST /api/backup/import`、`POST /api/migrate`（三个能显著增长库的写入口）——超限回 403 中文说明，**只拦新增写入，读/删/导出永远放行**（用户总能瘦身）
- 仅账户模式生效；本机默认模式零变化（自己的电脑自己管）
- deploy.md 补配额说明与调整方法

## Capabilities

### Modified Capabilities

- `accounts`: 新增"每用户存储配额"需求

## Impact

- 后端：`UserEnvs` 加 `usedBytes(uid)`（db+wal+shm 求和）；`WebApiController` 三端点前置检查（经 `Current.uid()`，null=默认模式跳过）；`Beans`/`application.properties` 加配置项
- 预期：单用户 64MB ≈ 数百门重课程，正常学生用量碰不到边；恶意刷盘被硬顶
- 不做：碎片/线索条数级细配额（文件体积已是足够代理指标，细配额需记账系统，过度设计）
