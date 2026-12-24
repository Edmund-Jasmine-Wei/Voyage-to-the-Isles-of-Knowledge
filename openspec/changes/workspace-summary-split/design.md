# Design

## Context

见 proposal.md 的 Why（实测：当前开发库全量响应 818,608 B，其中 pages 文本 127,990 B ≈ 15.6%，文本是唯一随导入量线性增长的成分）。现状约束：

- `Store.workspace()` → `courseDict()` 把 `sources.pages_json` 整列解码进响应；`Store.sourcePagesJson(courseId, sourceId)` 已有按单份资料取 `pages_json` 的私有读法。
- 后端写响应统一走 `ApiController.write()`，无 ETag；`StaticDispatcher` 已有成熟模式：对内容字节做 SHA-256 取前 8 字节十六进制作强 ETag + `If-None-Match → 304`。
- `GuardFilter.applyHeaders()` 对 `/api/*` 一律 `Cache-Control: no-store`，对静态资源 `no-cache`（靠 ETag 回源校验）。
- 前端 `core.js initDB()` 首屏拉全量；`refresh()` 在 `generate.js`（生成完成/回滚）与 `imports.js reconcile()` 重复拉全量。对 `pages[].text` 的重度消费者：`core.js showSource`（单份）、`prism.js prismSearch`（跨课全扫）、`route.js routeFindLocal`（跨课全扫）、`workspace.js` 全局搜索（跨课全扫）、`imports.js`（导入去重按全文比对）；只用 `label` 的轻消费者：`connections.js`、`sea.js`、`tutor.js`、`views.js`、`fragments.js`。
- 资料当前只有插入路径（`INSERT INTO sources`），无改写 `pages_json` 的 UPDATE/编辑端点——已存资料事实上不可变；重导入产生新 sourceId。
- v1/v2 备份（`exportBackup`/`importBackup`/`migrateV1`）内部直接复用 `workspace()` 全量结果。

## Goals / Non-Goals

**Goals:**
- 首屏与 `refresh()` 只传结构 + label，不传页面正文与考点 body/explanation。
- 原文按 (courseId, sourceId) 粒度取一次、内存缓存一份、HTTP 层 304 复用。
- 默认形态、备份、迁移、跨实现对等验收（fixture）零破坏。

**Non-Goals:**
- 不做服务端全文搜索端点（搜索仍在前端内存做，先补齐文本）。
- 不改 SQLite schema、不加列、不迁移数据文件。
- 不动对等验收资产：Python 实现已移出仓库，跨实现对等由 `CrossImplementationParityTest`（读 Python 写库的 fixture，见其类注释"the test stays valid after Python removal"）与 `node --test tests/*.test.js` 前端用例承担；默认形态未变，两者继续通过。
- 不做考点 body/explanation 的按需端点（本版仅裁剪，不单独取；量级远小于资料原文，留待后续变更）。

## Decisions

### D1 摘要在 Store 层生成，而非 HTTP 层裁剪
`Store.workspace()` 增加 `summary` 形态（新方法 `workspaceSummary()`，与 `courseDict` 共享骨架，`sources.pages` 仅投影 `label` + 输出 `pageCount`，`points` 跳过 `body/explanation` 的 put）。
- 备选：控制器拿到全量 Map 后深拷贝裁剪——实现快但每次请求白解码全部 `pages_json`，SQLite 读取与 JSON 解码成本没省；Store 层投影在序列化前就少建对象。
- `fragments/threads` 保持全量（体积是 quote 级，且法庭/航线/连接图直接用）。

### D2 文本路由复用既有取数与 ETag 思路，不新建缓存设施
新端点 `GET /api/courses/{id}/sources/{sid}/text`：`requireCourse` → 取 `sourcePagesJson`（升为公开读方法，404 语义与 `Problem` 一致）→ 解码后按 `from`/`count` 切片 → 经新 helper `ApiController.writeRevalidatable(response, request, payload)` 写出：对**最终响应字节**做 SHA-256 取强 ETag（与 `StaticDispatcher.etag()` 同一算法，抽公共工具类），`If-None-Match` 命中则 304 空正文。
- 备选 A：把 ETag/哈希存进 DB 列——需要 schema 迁移，违反 Non-Goals；且本机回环内对上传上限（30 MiB，`ParseService.maxUpload`）内的载荷做 SHA-256 是毫秒级，不值得持久化。
- 备选 B：Last-Modified/`mtime`——SQLite 行没有文件时间戳可用，内容哈希才可表达"改写即失效"。

### D3 缓存失效策略：内容哈希天然失效
ETag 是响应内容的函数，不存状态：资料内容变（未来编辑、回滚重写、删后重建同 id）→ 字节变 → ETag 变 → 旧 `If-None-Match` 自然不命中；304 只在内容逐字节相同时返回，不存在脏读。浏览器侧 `no-cache` 保证每次回源校验，永不使用过期副本。前端内存缓存（D4）在 sourceId 变化、课程删除、导入新资料时按 key 丢弃，同样以"内容变必换 id 或换 ETag"为失效依据。

### D4 GuardFilter：仅文本路由开例外，其余 no-store 不动
`applyHeaders()` 按 URI 模式 `/api/courses/*/sources/*/text` 将 `Cache-Control` 由 `no-store` 放宽为 `no-cache`（仍每次回源校验，只省正文传输）。`/api/workspace`（含摘要形态）保持 `no-store`：摘要里含练习进度，写后即读必须即时可见，且其体积已经是小头。安全面不变：GuardFilter 的 Host/Origin/Sec-Fetch 校验先于路由，`no-cache` 不引入任何跨源可读性。

### D5 前端懒加载：Promise 去重的内存缓存 + 两类入口
`core.js`（或新增 `sourcetext.js`）维护 `Map<"courseId:sourceId", Promise<pages>>`：
- `ensureSourceText(courseId, sourceId)`：命中缓存直接返回；未命中经文本路由拉全部分页并缓存。并发调用共享同一 Promise（防 prism 全扫触发 N 次重复请求）。
- `ensureAllText(onProgress)`：对 `state` 中所有缺文本的 source 并行（限 4）执行 `ensureSourceText`，供 `prismSearch`、`routeFindLocal`、`workspace.js` 搜索、`imports.js reconcile` 这类跨课全扫消费者在首次使用前 await 一次；完成后内存里等效于旧全量，检索逻辑零改动。
- `showSource` 改为 async：先 `await ensureSourceText` 再 `pop()`，加载期间保持按钮可感知的等待态；`initDB` 改拉 `?summary=1`。
- 备选：虚拟滚动按需取单页——reader 翻页确实只读一页，但双击拾句/quote 定位需要整页文本，按页取会把一次导入变成几十次往返；以"资料"为粒度更贴合使用模式（一节课通常反复读同一份资料）。

### D6 离线/临时模式行为
`volatile` 模式没有服务，也不走 `?summary=1`：`initDB()` 失败回退 `initial()` 示例数据时文本已内嵌，`ensureSourceText` 在 volatile 下直接从 `state` 读、不发网络请求——reader/棱镜在临时模式行为与现在一致。服务在但文本请求失败（500/断连中途）：`ensureSourceText` 不缓存失败 Promise，`showSource` 走 `notify(e.message)` 并停留在当前弹窗，绝不静默显示空原文；boot 拉摘要失败沿用现有 offline/bootError 分支。

### D7 迁移顺序：后端先、前端后、双形态并存一个版本
1. 后端落地（摘要参数、文本路由、GuardFilter 例外、契约测试全绿）——此时前端未改，行为与今天完全一致，问题可单独回滚后端提交而不影响用户。
2. 前端切换（boot 摘要化 + 懒加载消费者逐个改造）——每改一个消费者独立可验证；若出问题整体回滚前端提交即可，后端双形态继续服务旧前端。
3. 并存期至少一个发布版本：默认形态不删除（备份/迁移/对等验收/`imports.js` 兼容路径都依赖它）。回滚策略：任一步发现阻塞问题，仅回滚上一步提交，无数据迁移需要逆向。

## Risks / Trade-offs

- [首次开棱镜/搜索要等全量文本补齐] → `ensureAllText` 带进度提示 + 并行分片拉取；本机回环 + gzip 下 MB 级文本为一次性成本，之后全在内存。
- [双形态漂移：某天全量形态加了字段、摘要忘了裁/漏了字段] → 契约测试用同一 fixture 断言 summary == full 的逐字段投影，字段集从全量形态机械推导。
- [showSource 及关联流程转 async 引发时序 bug（autofocus、prev/next 回调、双击拾句竞态）] → 改造集中在一个提交里，手动走查「引用跳转 → 翻页 → 双击拾句 → 收碎片」全链路。
- [304 依赖内容哈希，若未来 sources 出现 UPDATE 且序列化顺序不稳定，ETag 会假性失效] → 投影/序列化用固定键序（LinkedHashMap 已保证），契约测试覆盖"同内容重复请求 ETag 稳定"。
- [摘要仍含 348 考点的 flashcards/quotes（本库占 ~20%）] → 本版不动（Non-Goal），数据支持后续再开"考点内容按需"变更。

## Migration Plan

后端先（D7 步骤 1，纯增量提交）→ 前端后（D7 步骤 2，按消费者分提交）→ 双形态并存一个版本后，才允许规划移除任何兼容路径；全程无 schema 迁移、无数据重写，任一步回滚只看代码提交。
