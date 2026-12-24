# Tasks: claim-thread-backbone

## 1. 后端：数据与迁移

- [x] 1.1 `schema.sql`：threads 增 `claim`/`open_json`，thread_fragments 增 `role`/`why`（新库直接带列）
- [x] 1.2 `Store.java`：新增 `ensureColumn(conn,table,columnDDL)` 迁移器，init 时对四列幂等执行；迁移失败记日志不阻断启动
- [x] 1.3 `Store.threads()/thread(id)`：SELECT 透出 claim/open/role/why（open_json 解析为数组，坏 JSON 按空数组）
- [x] 1.4 `Store` 创建/更新线索：POST/PATCH 支持 claim、open；成员写入支持 `fragmentIds` 元素为字符串或 `{id,role,why}`；role 白名单（定义/例子/结论/支持/限制/反例），非法值置空不报错
- [x] 1.5 `WebApiController`：PATCH 透传新字段；`migrateV1`/导入路径按同形状恢复
- [x] 1.6 Java 测试：`StoreTest` 加列迁移用例（旧形状库→启动后列存在、旧行默认值）；`FragmentThreadRoutesTest` 扩展 claim/open/role/why 读写与负载往返（含旧客户端纯字符串仍工作）

## 2. 前端：线索详情重写（样稿 28）

- [x] 2.1 `fragments.js`：`openThread()` 重写为 主张区 → 证据链 → 缺口带 → 未解决槽 四段结构；主张/why/未解决行内编辑并 PATCH 保存
- [x] 2.2 角色胶囊：六角色 + 未定，点击切换即保存；aria-pressed 与键盘可达
- [x] 2.3 候选建议（本地）：对未定角色/空 why 的成员算共享词候选，"候选 · 由你确认"样式，采纳才写入，忽略即消失；无 AI 调用
- [x] 2.4 缺口带：按角色统计出"缺例子/缺反例"邀请行 + 虚线空槽；确认无任何分数/百分比/红色告警元素
- [x] 2.5 `fragments.css`：新增 `.claim-*` 样式（浅色海岸令牌；主张 Georgia/宋体大字；角色胶囊六色；虚线邀请槽）；≤700px 单列
- [x] 2.6 兼容：claim 空显示标题占位 + 邀请文案；旧线索打开无异常

## 3. 挂点与验证

- [x] 3.1 为后续 change 留挂点（不实现）：详情页头部预留 `data-slot="prism"`（棱镜入口按钮位）与 `data-slot="debate"`（挑战入口位），当前渲染为"即将上线"禁用态或隐藏
- [x] 3.2 Node 测试：`tests/workspace.test.js` 或新增用例断言线程负载含新字段且纯字符串成员仍兼容
- [x] 3.3 浏览器实跑：真实数据建线索→标角色→改 why→记未解决→刷新持久；截图入 walkthrough
- [x] 3.4 全门禁：`mvn test` 全绿、`node --test tests/` 全绿、`python java/tools/walkthrough/a11y_checks.py` 19/19
- [x] 3.5 重新打包 jar 并恢复 8765 服务
