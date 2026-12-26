# Tasks: offline-mode

## 组 1 · 后端（可独立先上，纯增量）

- [ ] 1.1 `Store`：`op_ledger(op_id, route, response, created)` 建表迁移 + `dedupRun(opId, route, supplier)` 帮助方法（命中回放缓存响应 ≤4KB；空 opId 直过）；`ensureColumn` 同款启动建表纪律
- [ ] 1.2 写端点接 `X-Op-Id`：review / fragments selftest / points schedule / fragments 与 threads 的 POST/PATCH/DELETE / debates POST / points PATCH / courses POST/PATCH/DELETE / profile PUT——全部经 dedupRun，不改各端点既有语义；threads PATCH 加 `base.updated` 不一致→409 中文（不带则旧语义）
- [ ] 1.3 `review` 带 `day` 时按 `day` 排期（核实现有实现已支持，缺则补）；`/healthz` 响应加 `offlineApi: 1` 能力位
- [ ] 1.4 Java 测试：同 X-Op-Id 双发 review 只计一次且响应一致、不带头的请求行为与既有一致（回归全绿即证）、threads 409、day 口径、healthz 新字段

## 组 2 · 前端：快照与状态机

- [ ] 2.1 `core.js`：`zhiyu-offline` IDB 封装（四 store、write-through、accountKey=me 的 account 落 localStorage）；`request()` 按形状镜像 summary/text/study（连 ETag）；`dropPointStudy/dropSourceText` 同步清镜像；`transfer.js applyImport` 补 `dropSourceText()`（顺手修既有缺口）
- [ ] 2.2 `boot()` 四态：me/workspace 网络层失败→读本人快照进 offlineSnapshot（新全局标志，与 volatile 正交）；横幅/头部小字/设置页三处文案按态区分；登出时队列非空提示"有 N 条未同步"
- [ ] 2.3 课程页"下载本课离线内容"按钮（ensureAllText+逐点 study 预热落镜像+体积估算）；未缓存点的派生题面浅练+精确提示话术
- [ ] 2.4 `sw.js` v4：install 预缓存全清单（index+CSS+JS+GROUPS+图标）、导航兜底回退缓存 `/`、activate 清旧桶、controllerchange 仅提示不自动刷新；boot 调 `navigator.storage.persist()`

## 组 3 · 前端：写队列与补传

- [ ] 3.1 outbox 核心：入队白名单（D4 清单，32KB 上限、500 条上限）、opId=uuid、pending/sending/quarantine 状态机、Web Locks `zhiyu-outbox` 单飞、启动回拨 sending
- [ ] 3.2 重放器：三路触发（boot/visibility/online）、healthz 3s 探测+`offlineApi` 能力位判定（旧后端→"已排队，服务器升级后补传"不盲重放）、FIFO 串行、401 停队引导重登、403/4xx→quarantine、每轮完成 refresh()
- [ ] 3.3 写点改造：mark() 五入口+practice 两处 fire-and-forget 纳入 outbox；fragments/threads/debates/schedule/selftest 写通道离线走队列；DELETE 404 视同成功、create 撞"已存在"视同成功
- [ ] 3.4 禁用面：auth 页离线提示、AI/生成/导入/备份/admin 入口离线置灰+中文原因（不发请求）；boost 离线路径直落本地模板
- [ ] 3.5 设置页"待处理"清单：quarantine 列表（中文原因+重试/丢弃）、未同步计数徽标

## 组 4 · 测试

- [ ] 4.1 Node：IDB 最小垫片下测 入队/重放顺序/sending 回拨/401 暂停续放/403 出队/500 上限/白名单外拒入队/离线四态切换/镜像 drop 联动（新文件 tests/offline.test.js）
- [ ] 4.2 Node 既有套件回归全绿；quiz/fragments 中受影响断言按新通道修正（不许删断言）
- [ ] 4.3 Java 套件全绿（含 1.4 新用例）

## 组 5 · 部署与真机验收

- [ ] 5.1 后端先上（独立部署+公网验 X-Op-Id/409/healthz 字段），前端后上（public 同版纪律延续）；回滚演练一遍
- [ ] 5.2 真机清单（飞行模式）：TWA 冷启开壳见快照、离线练 10 题杀进程重开不丢、恢复联网自动补传且服务端只计一次、双窗口不重复重放、华为/小米 ROM 各一台、iOS 主屏添加后断网重开；结果如实记录（不达标项开后续变更，不放水）
- [ ] 5.3 文档：app-plan.md 改写"数据层无法离线"旧口径 + deploy.md 缓存滚动纪律一句 + privacy.md 补"离线数据存在你手机浏览器/WebView 里"；归档同步 offline-continuity 主规格
