# Spec Delta

## ADDED Requirements

### Requirement: 每用户存储配额
账户模式下，服务 MUST 对每个账户的数据库占用（主文件+WAL+SHM）实施可配置上限（`ZHIYU_USER_QUOTA_MB`，默认 64）。三个可显著增长库的写入口（新增资料、导入备份、迁移导入）MUST 在受理前检查配额，超限返回 403 与中文说明；读取、导出、删除与小体量编辑 MUST NOT 被配额阻断。默认（本机单用户）模式下配额检查 MUST 不生效。

#### Scenario: 超限写入被拒
- **WHEN** 某账户库体积已达配额，再次导入课程包
- **THEN** 返回 403 与"存储空间已满"中文说明，库内容不变

#### Scenario: 瘦身永远可行
- **WHEN** 同一超限账户删除课程或导出备份
- **THEN** 操作正常成功，不受配额影响

#### Scenario: 本机模式不受限
- **WHEN** 未开启账户模式
- **THEN** 所有写入口不检查配额，行为与引入配额前一致

#### Scenario: 配额可配置
- **WHEN** 部署时设置 `ZHIYU_USER_QUOTA_MB=128`
- **THEN** 上限按 128MB 生效，无需改代码
