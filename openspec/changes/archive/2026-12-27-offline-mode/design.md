# Design

## Context

五路调研（API 面 / PWA 现状 / 状态架构 / 重放安全 / 移动坑）锁定的关键事实：

- 前端全部业务请求汇聚在 `core.js request()` 单点（41 个 JS 文件仅 4 处裸 fetch，其中 admin.js 自成一套且离线无关）；错误已有 `err.offline`（传输层失败）与 HTTP 语义分离——镜像与排队的天然挂钩点。
- SW 现状：`zhiyu-static-v3` 纯网络优先影子缓存，`/api/*` 与非 GET 一律直通（刻意纪律：缓存数据=造假）；无 install 预缓存、无导航兜底——今天断网"暖缓存可开壳、冷缓存白屏"。
- 启动态机现有三态（normal / volatile 示例 / bootError），volatile 分支已含一套完整的本地进度演算（streak/next/history）——离线可练的雏形。
- lazy-study 已上线：`ensurePointStudy/ensureSourceText` 是题目与正文的唯一回源口，带 drop 失效纪律；`pointStudyCache/sourceTextCache` 是内存 Promise 缓存——镜像层就在它们背后加一跳。
- 服务端：`POST /api/courses/{id}/review` 是唯一的强时序增量写（tries/streak/排期依赖写入顺序与次数），现无幂等机制；`PATCH /api/threads/{id}` 无版本护栏；SQLite 每用户独立库、busy_timeout 15s。
- 移动现实：iOS WebKit 7 天不使用清洗、无 Background Sync 保证；TWA 用 Chrome 内核共享 Profile（清 Chrome 数据=清离线+登录态）；`navigator.onLine` 不可信。

## Goals / Non-Goals

**Goals:**
- 断网可打开（壳）、可读（本人真实数据快照）、可练（题面/闪卡/法庭/自测）、进度不丢（持久队列）、联网自动补齐（保序、去重、显式失败）。
- 与既有纪律零冲突：`/api` SW 直通不动、no-store/no-cache 头不动、"不许静默丢数据"、"写后即读"语义。
- 渐进增强：SW 注册失败/老浏览器 → 完全保持现行为。

**Non-Goals:**
- 多设备并发离线合并（字段级冲突解决）——明示单设备承诺。
- file:// 桌面版离线增强（本机版天然离线，不动）。
- 后台 Sync 事件依赖、内容端到端加密、游客模式离线持久。
- "离线可用包"跨账号共享缓存。

## Decisions

### D1 分层：SW 管壳，IndexedDB 管数据
`sw.js` 继续只管静态资产（新增预缓存与导航兜底）；数据快照放 **IndexedDB `zhiyu-offline`**，四 store：`workspace`（键=accountKey）、`study`（accountKey|cid:pid → {questions,flashcards,etag}）、`texts`（同键构 → {pages,etag}）、`outbox`（自增 seq → {opId,method,url,body,day?,status(pending|sending|quarantine),reason?}）。
**理由**：让 SW 缓存 /api 会同时违反既有 spec（no-store 语义+8 处测试）并造成"假新鲜"；应用层自存可控、可按账号隔离、可精确失效（复用 ensure/drop 单点）。
**accountKey**：在线时 `/api/auth/me` 返回的 `account` 字段落 localStorage（`zhiyu.accountKey`）；离线启动先读它定位快照。游客/file:// 不写任何库。

### D2 启动态机扩为四态
`boot()` 顺序：`/api/auth/me` →（成功）`GET workspace?summary=1` → 成功 = **normal**；网络层失败且 IDB 有本人快照 = **offlineSnapshot**；无快照 = volatile（现行为）；HTTP 5xx = bootError。
offlineSnapshot 是只读渲染 + 白名单写（D4）可用态，横幅文案与 volatile 明确区分："离线模式：正在使用已缓存的 N 门课程，练习记录将联网后自动补传"。`refresh()` 在 offlineSnapshot 下渲染本地快照对象；ensurePointStudy/ensureSourceText 在离线时先查 IDB 镜像、未命中给"该内容尚未缓存，联网打开一次即可离线用"。

### D3 镜像写入点
`request()` 成功返回后按 URL 形状镜像：summary → `workspace`；text/study → `texts`/`study`（连同 ETag）。写入方失效动作同步扩到 IDB：`dropPointStudy/dropSourceText` 清内存缓存处顺带清镜像（一个函数两行）。备份恢复/导入整库动作清该账号全部镜像。

### D4 写队列白名单（入队）与禁用清单（不排、置灰）
- **入队（小 JSON、可幂等化）**：review、fragments selftest、points schedule、fragments POST/PATCH/DELETE、threads POST/PATCH/DELETE、debates POST、points PATCH（校对）、courses POST(示例)/PATCH/DELETE、profile PUT。单条 body 上限 32KB，超限不入队。
- **禁用清单（离线即时灰+中文原因，不发请求）**：auth 全家、/api/ai、/api/status 探测、generate 系、parse、sources POST（导入大 body）、backup 导出/导入、migrate、admin。boost 已有本地模板回退——离线直接走模板路径，不算禁用。
- DELETE 重放遇 404 视同成功（幂等删除）；"已存在"类 400/409 对 create 族视同成功（对账后以服务端为准）。

### D5 队列属主与并发
页面属主 + **Web Locks（锁名 `zhiyu-outbox`）**保证同源多标签/多窗口只有一个重放者；SW 完全不碰 outbox。状态机 pending→sending→done：发送前置 sending（即时落盘 write-through），收到 2xx 才删行；**boot 与每次重放开始前**把残留 sending 无条件回拨 pending（宁可重发由 opId 兜底，绝不可漏发）。

### D6 幂等：X-Op-Id + 服务端 op_ledger
每条入队时生成 uuid `opId`；重放带 `X-Op-Id` 头。后端每用户库新增 `op_ledger(op_id TEXT PRIMARY KEY, route, response, created)`：写端点入口处查头→命中→直接回放缓存 response（不改任何业务表）；未命中→执行并把响应体（≤4KB）写入 ledger。不带 `X-Op-Id` 行为完全不变（既有测试零改动即证明）。
**备选否决**：按内容哈希去重（误杀合法重复作答）；客户端时间戳窗口去重（不可靠）。

### D7 重放协议
- 触发三路：boot 完成、`visibilitychange` 回前台、`online` 事件；无第四路（不依赖 SW sync）。
- 前置在线探测：`GET /healthz`（AbortController 3s）成功才开闸——防门户假 Wi-Fi 空烧。
- 探测响应加字段 `offlineApi: 1`（后端能力位）：前端见旧后端（无此字段）则**自动重放降级为"已排队，服务器升级后补传"提示**，review 类不盲目重放——这是 jar/public 未同版时的保险丝。
- 全局 FIFO 单条串行；401 → 停队 + 登录页引导，成功后自动续；429 → 指数退避（复用现有 RateLimit 语义）；403（配额）/409/4xx → 移入 quarantine 状态 + 设置页"待处理"列表（中文原因 + 手动重试/丢弃）。
- 每轮队列清空（或每 25 条）后 `refresh()` 以服务端真值覆盖界面；streak/next 以服务端重算为准。
- 时间口径：业务展示类时间戳用客户端原值（review `day`、fragment `created` 已支持）；`updated`/`case_no` 接受补传时刻，UI 文档注明"案号按补传顺序"。

### D8 SW 壳改造
`zhiyu-static-v3` → **v4**：install 期 `addAll` 预缓存清单=index.html+17 CSS+26 JS+manifest+图标+GROUPS 全部按需组（总量≈2.4MB）；fetch 处理器：导航请求 network-first→失败回退缓存 `/`；非导航 GET 保持现有影子缓存 + 未命中回退缓存（route-assets 的 js/css 自动吃到）。activate 清旧桶。skipWaiting/clientsClaim 保留，但 `controllerchange` 改为**仅提示"可获得新版本"，绝不自动 reload**（保护练习中/编辑中状态）。缓存名滚动纪律进 deploy.md 发布七步（手改 sw 一行常量，同 jar 版本心智）。boot 首屏 `navigator.storage.persist()` 一次。

### D9 离线渲染兜底与练习完整性
restore 快照时对已镜像 study 的点直接置上 questions/flashcards（`pointHasStudy` 瞬真，零请求）；未镜像点用摘要派生题面浅练 + 精确提示（D2）。课程页新增"下载本课离线内容"按钮：ensureAllText + 逐点 ensurePointStudy 预热并落镜像，展示估算体积（单课实测≈200-350KB）。tidepost 观澜搜索在离线快照下只搜已缓存题库+派生字段，接受轻度收窄（调研已论证，文档写明）。

### D10 既有缺口顺手修
`transfer.js applyImport` 补 `dropSourceText()`（调研 C 发现的残留 bug）；`practice.js:243/329` 两处 fire-and-forget mark 纳入 outbox（断网模拟考成绩不许静默丢）。

### D11 存储保全与配额自卫
LRU 只逐出 status=done 的镜像（永不清 pending/quarantine outbox）；outbox 总量上限 500 条，超限拒绝新写并提示"先联网同步"；重放前用摘要里的体量字段估算大条目撞配额风险，宁可提前告知。

## Risks / Trade-offs

- **vm 沙箱测不了真 IndexedDB/ServiceWorker**：Node 测试用最小 IDB 垫片（Map 模拟四 store+write-through 断言）；真实行为靠 tasks 里的人工真机清单（飞行模式冷启、国产 ROM 杀后台、iOS 主屏 7 天清洗）兜底——两者结论不等价，验收以真机项为准。
- **重放顺序与业务因果**：FIFO 保证"先建课后答题"；但离线删课又重建同 id（uuid 不重）极端场景会撞对账——refresh 后以服务端为准，quarantine 明示。
- **单设备承诺的暴露面**：两手机同时离线练习会交叉污染 streak。409 护栏只护 threads 编辑；review 类接受"先到先得+后到重算"的现实，文案不承诺跨设备实时合并。
- **镜像与服务端漂移**：study 镜像无修订号（摘要不带版本），他端校对后本机离线仍出旧题——接受（窗口短、离线只读旧题不损坏数据），联网 refresh+drop 自愈；彻底解要后端修订号，超本件范围。
- **旧后端保险丝依赖 healthz 字段**：若 healthz 被中间层吞改，探测失败=不重放，安全侧下沉（队列还在，不丢数据）。
- **417KB→581KB→更大 APK**：预缓存清单变化要重打 APK 吗——不需要，SW 由站点滚动，APK 只是壳。
- **工作量**：约后端 3 文件+迁移、前端 8-10 文件、测试 3 层——比 lazy-study 大，组间按 tasks 分前后端并行，部署仍同版铁律。

## Migration Plan

1. 后端先上（op_ledger + X-Op-Id + 409 + healthz `offlineApi`）：纯增量，旧前端零感知——**可独立部署，无同版耦合**。
2. 前端后上（SW v4 + IDB 层 + outbox + 四态 + UI）：对旧后端安全（探测不到 offlineApi 则排队不重放）。
3. 回滚：前端回退=换 public（快照表多余无害）；后端回退=换 jar，op_ledger 表闲置。任意单向可退，无双写窗口。
4. `docs/app-plan.md` 风险红线段同步改写"数据层无法离线"旧口径；robots/sitemap 无涉。

## Open Questions

- TWA `navigator.storage.persist()` 免弹窗授予率与国产 ROM 清库策略——真机清单实测后若普遍差，考虑"重要镜像双写 localStorage 摘要头"降级（暂不做）。
- outbox 是否需要跨标签实时合并提示（Web Locks 已防重放，UI 暂不加"另一窗口正在同步"微文案，测了再说）。

## 实施勘误（组 1-4 落地时修订，2026-12-26）

- **D1 accountKey**：`/api/auth/me` 的 `account` 实为布尔标记，无法区分同设备先后账号——落地改用 `'u:'+email（缺则 name）` / 默认模式 `'local'`；镜像键账号段 `encodeURIComponent` 防分隔符越界（不改存量键构成，避免孤儿化已入队数据）。
- **D6 台账帽**：响应缓存从"4KB"改为 **512KB·UTF-8 字节**口径——白名单真实最大响应（threads 全量投影≈300KB）必须能完整回放，4KB 会砍断 spec"两次响应一致"场景；超限占位行重放**绝不重算**，回 ok 回执由前端 refresh 兜真值。另：dedupRun 整段持库 ReentrantLock 原子化；入账事务内清 90 天旧行；台账查询 `AND route=?` 防跨端点劫持。
- **D7 能力位落点**：`/healthz` body 保持逐字节原样（canary 哨兵做精确体比较，加字段=部署即误报），`offlineApi` 移至响应头 **`X-Offline-Api: 1`**（前端读头兼读 body 兼容）。refresh 对齐加门槛：本账号队列未清空只沉淀镜像不覆盖 state；5xx/网络错回拨 pending 退避重试，quarantine 只收 4xx。
- **D5 补强**：Web Locks 之外增 **CAS 租约**（claim 同事务翻 sending+lease 30s，rewind 只回拨过期行），无 Locks 内核双窗口互斥同样成立。
- **D8 体积**：预缓存实测定格 **≈3.3MB**（补 coast/voyage/atlas-map 壳图后），非 2.4MB 估算；`/healthz` 加入 SW 直通名单防探活命中影子缓存假在线。
- **D4 边界**：volatile 态一律不排队（守"刷新不保留"横幅语义）；离线入队仅发生在 offlineSnapshot 态与 normal 态中途断线。
