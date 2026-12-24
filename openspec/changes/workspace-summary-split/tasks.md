# Tasks

顺序即依赖：第 1–3 组是后端（可独立发布，前端未改时行为不变，对应 design D7 步骤 1）；第 4–6 组是前端消费者改造（对应 D7 步骤 2）。

## 1. Store 层：摘要投影与单资料取文

- [ ] 1.1 在 `java/src/main/java/com/zhiyu/store/Store.java` 增加 `workspaceSummary()`（与 `workspace()` 共享 `courseDict` 骨架：`sources.pages` 仅投影 `label` 并输出页数，`points` 不 put `body/explanation`；顶层字段与 `fragments/threads` 全量），验证：`java/src/test/java/com/zhiyu/store/StoreTest.java` 新增用例断言 summary 与 full 的逐字段投影关系（同一 fixture，summary 中出现而 full 中缺失的字段仅限被裁剪集合）。
- [ ] 1.2 把 `sourcePagesJson(courseId, sourceId)` 升为公开的只读方法并补 404 语义（课程/资料不存在返回 `Problem`），验证：`StoreTest` 覆盖命中、缺资料、缺课程三种返回。

## 2. HTTP 层：文本路由 + ETag/304

- [ ] 2.1 抽出 `StaticDispatcher.etag()` 为共享工具（对响应字节 SHA-256 前 8 字节），`ApiController` 新增 `writeRevalidatable(response, request, body)`：设强 ETag、`If-None-Match` 命中写 304 空正文，验证：`java/src/test/java/com/zhiyu/WebApiRoutesTest.java` 新增条件请求用例（同内容两次请求 ETag 稳定；带匹配的 `If-None-Match` 得 304 且无正文）。
- [ ] 2.2 在 `java/src/main/java/com/zhiyu/web/WebApiController.java` 新增 `GET /api/courses/{id}/sources/{sid}/text`（`from`/`count` 分页，缺省全量；走 1.2 与 2.1），验证：`WebApiRoutesTest` 覆盖全量取文、分页切片、未知课程/资料 404、非法分页参数 400。
- [ ] 2.3 `GET /api/workspace` 支持 `?summary=1`（其余参数忽略），默认路径继续调 `workspace()`，验证：`WebApiRoutesTest` 断言默认形态逐字段等于拆分前形状、摘要形态无 `pages[].text`/`points.body`。
- [ ] 2.4 `java/src/main/java/com/zhiyu/web/GuardFilter.java` 对 URI 模式 `/api/courses/*/sources/*/text` 输出 `Cache-Control: no-cache`，其余 `/api/*` 保持 `no-store`，验证：`WebApiRoutesTest` 检查文本路由与其他 API 路由的响应头各如其分。

## 3. 后端兼容性回归（发布门槛）

- [ ] 3.1 跑 `java/src/test/java/com/zhiyu/gen/CrossImplementationParityTest.java`、备份链路测试（`WebApiRoutesTest` 备份导入导出用例）与前端 JS 用例（`node --test tests/*.test.js`，见 README 测试一节；Python 实现已移出仓库，对等验收基于 fixture 与这些用例），确认默认形态、`/api/backup` 全量、迁移端点零变化；记录一次实测：`curl` 对比 `?summary=1` 与默认形态字节数并写入 PR 描述。

## 4. 前端核心：boot 摘要化 + 文本缓存设施

- [ ] 4.1 在 `public/core.js` 新增文本缓存（`Map<"courseId:sourceId", Promise>`，`ensureSourceText` / `ensureAllText(onProgress)`，volatile 模式直接读内存 `state`、失败不缓存 Promise），验证：无服务直开 `file://` 与临时模式走查 reader 正常。
- [ ] 4.2 `initDB()` 与 `refresh()` 改拉 `/api/workspace?summary=1`（`generate.js` 三处 `refresh()` 调用随之自动摘要化）；`imports.js` 两处直连 `apiGet('/api/workspace')` 显式改造：`reconcile()`（旧资料全文比对改走 `ensureSourceText`）与导入后 `verifyCreate` 的 `courses.find`（只需课程清单，直接吃摘要），验证：浏览器网络面板确认首屏无全文、生成完成刷新与导入核对不再传全文。
- [ ] 4.3 `showSource` 转 async：先 `await ensureSourceText` 再 `pop()`，加载失败 `notify` 且不落空弹窗；prev/next 翻页与双击拾句沿用已缓存文本，验证：手动走查「考点引用 → 打开原文 → 翻页 → 双击拾句 → 收碎片」全链路（含碎片弹窗 `fragments.js` 入口）。

## 5. 前端全扫消费者

- [ ] 5.1 `public/prism.js`：`openPrism/runPrism` 前 `await ensureAllText`（带"正在装载资料"进度提示），验证：导入两份资料后首次开棱镜命中句数与拆分前一致。
- [ ] 5.2 `public/workspace.js` 全局搜索与 `public/route.js` `routeFindLocal` 调用点前置 `await ensureAllText`（`route.js` 三处调用改异步），验证：搜索命中、航线卡回查定位行为与拆分前一致。

## 6. 集成验证与文档

- [ ] 6.1 全链路手测（服务在跑 + 空库各一遍）：新建课程 → 导入 50 页级资料 → 生成完成刷新 → reader/棱镜/搜索/航线卡 → v2 备份导出并导入回读，确认摘要上线后备份仍含全文；验证：导出 JSON 中检索到原文片段、重导入后 reader 可读。
- [ ] 6.2 更新 `docs/zhiyu-xinghai.md` 与 README 的 API 一节（摘要形态与按需取文，一句话级），验证：文档描述与 `WebApiRoutesTest` 场景一致。
- [ ] 6.3 运行 `openspec validate workspace-summary-split --strict` 与 `mvn -f java/pom.xml test`，确认全绿后提交。

## Workflow follow-up

- 实现通过评审后归档本变更（归档会把这些 delta 合入主 spec）。
- 归档后确认主 spec `local-service-contract` 含新需求且 MODIFIED 段落完整。
