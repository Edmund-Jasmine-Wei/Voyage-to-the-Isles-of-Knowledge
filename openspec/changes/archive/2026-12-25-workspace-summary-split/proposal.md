# Proposal

## Why

`GET /api/workspace` 一次性返回全部课程结构 + 全部资料原文 + 全部考点正文，启动（`core.js initDB`）与每次 `refresh()`（生成完成、导入核对等）都要整包重传。实测本机开发库（5 门课 / 10 份资料 / 112 页 / 348 考点）响应体 **818,608 字节**（gzip 传输 122,086 字节），其中 `sources[].pages[].text` 占 **127,990 字节（15.6%）**——这是唯一随导入量线性增长的成分：解析上限为单文件 100 万字、单批文字总量同为 100 万字（`ParseService.maxChars`，两处共用同一常量），单份 50 页资料已实测 59,399 字节（占总响应 7.3%），资料越多首屏越重。拆分后首屏只取结构，原文按需加载并复用 HTTP 缓存，启动与切课不再为“可能一辈子不看第二遍”的原文买单。

## What Changes

- `GET /api/workspace` 新增 `?summary=1` 形态：`sources` 只保留 `id/name/type` 与每页 `label` + 页数（不含 `text`）；`points` 不含 `body/explanation`。默认形态（不带参数）保持全量不变，供备份、迁移与跨实现对等验收（`CrossImplementationParityTest`，基于 Python 写库的 fixture）继续使用。
- 新增 `GET /api/courses/{id}/sources/{sid}/text`：返回该资料的完整 `pages`（label+text），支持分页参数；响应带强 ETag（内容哈希）并支持 `If-None-Match → 304`，复用 `StaticDispatcher` 的静态缓存思路；`fragments/threads` 已自带 quote，摘要形态下保持全量。
- 前端 `boot`（`core.js initDB`）改用 `?summary=1`；reader（`showSource`）、棱镜（`prismSearch`）、航线卡回查（`routeFindLocal`）、全局搜索（`workspace.js`）首次访问某资料原文时懒加载并内存缓存；`v1/v2` 备份导出导入与迁移不受影响（仍走全量形态）。
- 无 **BREAKING**：默认形态、备份、迁移、对等契约的响应形状全部不变；仅新增参数、新增路由与前端取数策略。

## Capabilities

### New Capabilities

（无——原文按需取与摘要形态同属"本机服务对外契约"，不另立门户。）

### Modified Capabilities

- `local-service-contract`：
  - MODIFIED「REST API 行为契约」——路由清单纳入 `/api/workspace?summary=1` 与新文本路由；明确默认形态仍为全量（Python 对等场景不变）。
  - ADDED「首屏工作区摘要形态」——`?summary=1` 的字段裁剪规则、boot 采用摘要、备份不受摘要影响。
  - ADDED「资料原文按需取与条件复用」——文本路由的分页、ETag/304 语义、与 `GuardFilter` no-store 策略的边界（该路由改为 `no-cache` + 必须回源校验）。

## Impact

- 后端：`java/src/main/java/com/zhiyu/store/Store.java`（新增 `workspaceSummary()`、`sourcePagesJson()` 已有、对外文本读取方法）、`web/WebApiController.java`（workspace 参数 + 新 GET 路由）、`web/GuardFilter.java`（`/api/…/text` 的 Cache-Control 例外）；`ApiController` 新增 `writeRevalidatable` 助手（强 ETag/304 写出，见 design D2；`write` 本身不动）。
- 前端：`public/core.js`（boot/refresh 摘要化、`showSource` 懒加载、文本缓存）、`public/prism.js`、`public/route.js`、`public/workspace.js`（全量扫描类消费者先补齐文本）、`public/imports.js`（reconcile 去重需要旧资料内容 → 走文本路由）、`public/generate.js`（refresh 摘要化）。
- 测试：`java/src/test/java/com/zhiyu/WebApiRoutesTest.java`（契约）、`java/src/test/java/com/zhiyu/store/StoreTest.java`（摘要形状）、`java/src/test/java/com/zhiyu/gen/CrossImplementationParityTest.java`（验证默认形态与备份不受影响）。
- 数据：无 schema 迁移；`sources.pages_json` 本就以独立列存储，摘要只是少读出。
