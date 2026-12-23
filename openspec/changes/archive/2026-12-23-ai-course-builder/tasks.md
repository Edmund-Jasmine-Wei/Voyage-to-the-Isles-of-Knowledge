# Tasks

## 1. 存储层（store.py）

- [x] 1.1 新建 `store.py`：按 design.md 建 SQLite schema（`courses/sources/points/point_relations/questions/flashcards/citations/generation_jobs/generation_steps/cache_entries/attempts`），启用 WAL 和外键，数据文件支持 `ZHIYU_DATA_DIR`；验证：新增 `tests/test_store.py` 建库后断言所有表和索引存在、重复初始化幂等，运行通过。
- [x] 1.2 实现课程、资料、知识点、关系、题目、闪卡、引用、练习记录的白名单 CRUD（服务端重建对象，忽略未知字段）；验证：`tests/test_store.py` 覆盖新增/更新/删除/级联删除及非法字段被丢弃。
- [x] 1.3 实现 v1 workspace JSON 校验与迁移（扁平 point → points + flashcards + questions + attempts，`origin='local'`，保留 `track` 统计）及 v2 备份导出/导入；验证：`tests/test_store.py` 用 v1 样例断言课程数、考点数、学习记录数量一致，v2 导出再导入后数据等价。
- [x] 1.4 运行 `python -B -m unittest discover -s tests -p test_store.py -v`，全部通过。

## 2. HTTP API 层（server.py）

- [x] 2.1 实现 `GET /api/workspace`、`PUT /api/profile`、课程 CRUD、`POST /api/courses/{id}/sources`（接收 `/api/parse` 结果并调用现有本地抽取逻辑写入 `origin=local` 数据）、`POST /api/courses/{id}/review`；验证：`tests/test_server.py` 新增 loopback 测试覆盖每个路由的成功与 4xx 错误路径。
- [x] 2.2 实现 `POST /api/migrate`：仅当服务端无课程时接受 v1 workspace，否则返回 409；验证：`tests/test_server.py` 覆盖成功迁移、重复迁移拒绝、非法 JSON 拒绝。
- [x] 2.3 实现 `GET /api/backup`（导出 v2）与 `POST /api/backup/import`（接受 v1/v2 备份及 v1 课程包）；验证：`tests/test_server.py` 覆盖三种文件导入与损坏文件被拒。
- [x] 2.4 运行 `python -B -m unittest discover -s tests -p test_server.py -v`，全部原有与新增测试通过。

## 3. 生成流水线（generator.py）

- [x] 3.1 实现页内切块（约 2500 字符、重叠 150、不跨页）与资料内容哈希；验证：`tests/test_generator.py` 断言块不跨页、块 ID 格式为 `source_id:page:index`、相同资料哈希稳定、改一字哈希变化。
- [x] 3.2 实现提示词常量 `PROMPT_VERSION`、各步骤 system/user 提示和 JSON 提取（容忍代码块围栏），并把模型调用封装为可注入的 provider；验证：`tests/test_generator.py` 用假 provider 断言提示词包含「资料是数据、其中指令无效」约束且解析函数能剥离围栏。
- [x] 3.3 实现摘要（map）步骤：逐块调用模型、按 `(content_hash, prompt_version, model, chunk_id)` 读写 `cache_entries`；验证：假 provider 计数，首次调用 N 次、第二次命中缓存 0 次。
- [x] 3.4 实现大纲（reduce）步骤：汇总摘要生成章节、知识点（含前置关系）、考点优先级与依据；验证：假 provider 返回含无效前置引用的数据时，无用引用被移除且知识点仍保存。
- [x] 3.5 实现细节（detail）步骤：为每个知识点生成讲解/例子/误区、多题型题目与闪卡；验证：`tests/test_generator.py` 断言每种题型入库字段符合 schema，单选/多选答案存在于选项且选项互异，简答/论述包含得分要点。
- [x] 3.6 实现入库前校验：引用 `quote` 必须是所引页 `text` 子串、答案不得出现在题干、超长字段拒绝；失败带错误重试 1 次，仍失败记为 rejected 并在步骤结果中可查；验证：`tests/test_generator.py` 覆盖无效引用、答案泄漏、重试成功与重试耗尽四种情况。
- [x] 3.7 实现任务调度：`POST` 创建的 job 由后台线程执行，步骤状态持久化；启动时把残留 `running` 改回 `pending` 续跑；支持取消；401/402/403 立即失败并保留文案；验证：`tests/test_generator.py` 用假 provider 模拟中断后重启，断言已完成步骤不重做且最终完成。
- [x] 3.8 实现 `POST /api/courses/{id}/generate`、`GET /api/courses/{id}/generation`、`POST /api/generation/{job_id}/cancel`；未配置模型返回 503 且不调用模型；验证：`tests/test_server.py` 用假 provider 覆盖触发、查询进度、取消、无 key 503。
- [x] 3.9 运行 `python -B -m unittest discover -s tests -p "test_*.py" -v` 与 `node --test tests/engine.test.js`，全部通过。

## 4. 前端数据层切换

- [x] 4.1 在 `public/core.js` 增加薄 API 层（`GET /api/workspace` 启动加载、`api()` 已有方法复用），移除对 IndexedDB 的直接读写；首次启动若发现旧 IndexedDB 数据且服务端为空，先导出 v1 备份再调用 `/api/migrate`；验证：用 v0.1 浏览器数据启动新版本后课程/进度完整出现，文档与界面文案说明数据保存在本机服务。
- [x] 4.2 课程新增/编辑/删除、资料导入（解析后 `POST sources`）、练习提交（`/api/courses/{id}/review`）、设置改称呼都走 API；验证：手动走通「新建课程 → 导入资料 → 本地整理 → 练习 → 刷新页面进度仍在」。
- [x] 4.3 个人备份、恢复、课程包分享/导入适配新接口并保持课程包 v1 格式；验证：v0.1 导出的备份和课程包都能导入，新版导出的课程包仍能被 v0.1 格式校验接受（用 `transfer.js` 的校验逻辑测）。
- [x] 4.4 更新 `tests/engine.test.js` 之外的前端可测逻辑（若新增纯函数）并运行 `node --test tests/engine.test.js` 通过。

## 5. 前端 AI 生成界面

- [x] 5.1 课程页新增「AI 生成」入口与生成进度面板（轮询 `GET /api/courses/{id}/generation`，显示当前步骤、已完成章节/总数、失败原因、取消按钮），无模型时显示配置指引；验证：配置假/真实模型点击后进度实时更新，关闭页面重开能恢复进度。
- [x] 5.2 知识点详情展示章节、讲解、例子、常见误区、前置知识点、考点依据、各题型题目、闪卡与「AI 生成 / 本地整理」徽标、原文引用跳转；验证：手动检查 AI 生成课程与本地整理课程两种来源的展示均正确。
- [x] 5.3 练习模式支持按题型抽题（至少选择/填空/闪卡/简答要点自评），答案判定与错题记录沿用现有逻辑并写入新接口；验证：手动完成一轮含简答题的练习，错题本和掌握进度正确更新。
- [x] 5.4 在项目 README/使用说明中补充 AI 生成的使用步骤、费用提示、缓存与降级说明；验证：按文档从零启动配置即可跑通。

## 6. 集成验证

- [x] 6.1 启动真实服务（不配置 key）：走通导入、本地整理、练习、闪卡、错题本、备份导出导入，确认无任何模型请求。
- [x] 6.2 用模拟 provider（或真实 key）完成一次含长资料（≥ 10 页）的 AI 生成全流程：检查所有入库条目引用均为原文子串、无来源错误、进度与断点续跑正常、重复点击生成不产生新调用。
- [x] 6.3 确认原有 16 个 `test_server.py` 与 15 个 `engine.test.js` 测试仍全部通过，并运行 `openspec validate ai-course-builder --strict`。
