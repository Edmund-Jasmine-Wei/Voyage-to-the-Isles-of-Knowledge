# Tasks: offline-mode

## 组 1 · 后端（可独立先上，纯增量）

- [x] 1.1 `Store`：`op_ledger(op_id, route, response, created)` 建表迁移 + `dedupRun(opId, route, supplier)` 帮助方法（命中回放缓存响应；空 opId 直过）；schema.sql 每次 Store init 执行=启动建表纪律。**实况修正**：①缓存帽按评审 BE-4 改为 **UTF-8 字节 512KB**（design D6 的 4KB 会砍断 threads 全量投影≈300KB 的真实路径）；②按 BE-2 整段持库实例 ReentrantLock 使查-执行-入账原子化（同 opId 并发双发必回放不双执行）；③按 BE-3 入账事务内顺带清 90 天前旧行+init 兜底清（防 op_ledger 无限增长挤配额）；④按 BE-5 SELECT 加 `AND route=?` 防同 opId 跨端点劫持
- [x] 1.2 十五个写端点全部经 dedupRun 接可选 `X-Op-Id`（review/selftest/schedule/fragments×3/threads×3/debates/points PATCH/courses×3/profile PUT），既有语义零动、非法 opId 按未携带走旧语义；threads PATCH `base.updated` 不一致→409「线索已在别处被修改，请刷新后重试。」、base 形状非法→400、不带→旧语义
- [x] 1.3 review 带 `day` 按 day 排期——核实 Store.recordReview(≈1899) 已支持，补测试钉死（day=2026-12-20→next=+1、隔天再对→day+3、两天后补传重放仍按原日只计一次）；能力位**偏离 design 落点**：/healthz body 逐字节还原线上原文（保 canary 精确断言），`offlineApi` 移至响应头 **X-Offline-Api: 1**（前端读头、兼读 body 兼容）
- [x] 1.4 Java 测试：OfflineDedupRoutesTest（HTTP 面 10 项：同 opId 双发 tries=1 且响应逐字节一致、attempts 不翻倍、无头/非法头旧语义、409 三态、DELETE 重放不回 404、create 重放不复制、healthz 头能力位、同 opId 跨 route 不劫持、台账留存清理、dedup 并发双线程 latch）+ OfflineDedupStoreTest（单元 5 项）；mvn 全绿即"不带头回归"证明

## 组 2 · 前端：快照与状态机

- [x] 2.1 core.js `zhiyu-offline` IDB（workspace/study/texts/outbox 四 store v1、write-through、全部触点经 idbRun 容错壳——无库/file:// 静默直通）；`request()` 成功路径 mirrorGet 按形状镜像 summary/text/study 连 ETag；`dropPointStudy/dropSourceText` 同步清账号前缀镜像（顺带修 dropSourceText 无参内存前缀 'undefined:' 既有暗伤）；transfer.js applyImport 补 dropSourceText()。**实况修正**：accountKey 不用 me.account（实为布尔，无法区分同设备先后两账号）——账户模式 'u:'+email（缺则 name）、默认模式 'local'；镜像键账号段 encodeURIComponent 防竖线越界（FE-8，不动存量键构成免孤儿化队列行）
- [x] 2.2 boot() 四态：网络层失败+有本人快照→**offlineSnapshot**（restoreOfflineStudy 灌回镜像使 pointHasStudy/sourceHasText 瞬真零请求、refresh 直返快照、mark 本地演算）；无快照仍 volatile；bootBanner 中性离线横幅（N 门课程+自动补传承诺+重连按钮）/顶栏小字"离线模式"/设置页 dataCopy 三处文案与 volatile 红色警告严格区分；游客/file:// 不写快照；登出先查 outbox 计数非空提示"有 N 条记录未同步"（队列跨登出保留，旧账号回来自动续传）
- [x] 2.3 views.js 课程模式行"下载本课离线内容"按钮（canCacheOffline=normal 在线态才渲染）→core.js downloadCourseOffline：逐资料 ensureSourceText+逐考点 ensurePointStudy 预热落镜像+体积估算，失败项如实报数；未缓存点离线练习走派生题面+『联网打开一次即可离线使用』精确提示（practice.js 按态分话术）
- [x] 2.4 sw.js v3→**v4**：PRECACHE 82 项逐文件核对（入口+首屏 CSS/JS+auth+GROUPS 全组含 shadowCss+图标；FE-7 补 coast/voyage/atlas-map 三壳图，实测总量 ≈3.3MB 超 design D8 估算 2.4MB——如实记录）；install 逐条 add 吞错、导航 network-first 失败回退缓存 `/`、`/api/` 与 `/sw.js`、`/healthz` 直通不缓存（FE-6 探活穿壳双层堵）；activate 清旧桶；controllerchange 首次接管静默、此后仅提示绝不自动 reload；boot `navigator.storage.persist()`

## 组 3 · 前端：写队列与补传

- [x] 3.1 outbox：D4 白名单入队（单条 body 32KB 帽、全队列 500 条帽，超限拒入中文提示）、opId=uuid **发起即生成**且断线入队复用同一 opId（FE-2）、pending/sending/quarantine 即时落盘、Web Locks 'zhiyu-outbox' 单飞 + **CAS 租约**（FE-5：outboxClaim 同事务翻 sending 盖 lease/owner，rewind 只回拨无租约/超 30s 行，无 Web Locks 环境双窗口仍互斥）；行带 ak 账号归属（FE-1），全部消费路径按 currentAccountKey 过滤
- [x] 3.2 重放器：boot/visibilitychange/online 三路触发（无 Background Sync 依赖）；先 GET /healthz（3s 超时、no-store）校验 **X-Offline-Api** 头——旧后端则队列只存不重放并提示"服务器升级后自动补传"；全局 FIFO 单条串行；401→停队引导重登成功后自动续；403/409/4xx→quarantine（409 给"用我的/用服务器的"裁决）；5xx/网络错→回拨 pending 退避重试本轮停手（FE-4，fails 连撞 5 次仅提示一次不搁置）；每 25 条与收尾 refresh()——**FE-3 门槛**：本账号仍有 pending/sending 时只沉淀镜像不覆盖 state 不离离线渲染，清零才整体翻转
- [x] 3.3 写点改造：mark() 并入 apiWrite 统一写口（在线首击即带 opId 进台账；volatile 态一律不排队守"刷新不保留"横幅语义，FE-9 口径归一）；practice 两处 fire-and-forget 纳入；fragments/threads/debates/schedule/selftest/points PATCH/courses/profile 通道离线走队列；DELETE 重放 404 视同成功、create 撞"已存在"视同成功
- [x] 3.4 禁用面：request() 对 auth 全家/ai/status 探测/parse/sources/generate/backup/migrate 离线直接拒发+中文原因，入口另有 applyOfflineGate 置灰（app/workspace 渲染后调用）；boost 离线直落本地模板不发请求
- [x] 3.5 设置页"待处理"清单：quarantine 列表（中文原因+手动重试/丢弃）+顶栏"· N 条未同步"徽标

## 组 4 · 测试

- [x] 4.1 tests/offline.test.js（IDB 最小垫片）：入队/重放顺序/中途断网不重不漏（sending 回拨+opId 台账回放兜底）/401 暂停续放/403 出队/32KB 与 500 上限/白名单外拒入/旧后端（无能力位）不重放/四态切换/镜像 drop 联动/跨账号队列隔离（登出→换号→旧队列不消耗→回来自行补传）/CAS 无锁双窗互斥/healthz 不穿壳
- [x] 4.2 node --test 142/142 全绿（基线 122→142，净增 20：组 2/3/4 新用例；既有所改仅为 apiSend→apiWrite 通道适配，零删除）
- [x] 4.3 mvn 全绿：29 套件 181 用例 0F0E（含组 1.4 新 15 项；协调者独立复跑确认）

## 组 5 · 部署与真机验收

- [x] 5.1 后端先上（独立部署+公网验 X-Op-Id/409/X-Offline-Api 头），前端后上（public 同版纪律延续）；回滚演练一遍（实况 12-27：干净 worktree @0e79385 打肥包 37,556,564B→上传字节校验→备份 `zhiyu.jar.pre-offline`→重启 active。公网实证：healthz 体逐字节不变且 X-Offline-Api:1 穿 Caddy 可见、**同 opId 换 body 重放库值不动=首击生效**（回放铁证）、threads 假 base→409/真 base→200、自检线索+称呼全还原零残留。前端 public 同版换上（备份 `public.pre-offline.tgz`），sw v4+PRECACHE+offlineSnapshot 层公网实见，home 200。破坏性回滚演练未做（双回滚点在位，夜间避免无谓停机——如实记录此取舍））
- [ ] 5.2 真机清单（飞行模式）：TWA 冷启开壳见快照、离线练 10 题杀进程重开不丢、恢复联网自动补传且服务端只计一次、双窗口不重复重放、华为/小米 ROM 各一台、iOS 主屏添加后断网重开；结果如实记录（不达标项开后续变更，不放水）
- [ ] 5.3 文档：app-plan.md 改写"数据层无法离线"旧口径 + deploy.md 缓存滚动纪律（sw CACHE 名+PRECACHE 清单增删同步）+ privacy.md 补"离线数据存在你手机浏览器/WebView 里"；归档同步 offline-continuity 主规格（实况：三个文档已改完入库；剩"归档同步主规格"随部署验收后执行）

**对抗评审记录**：前端 9 条 + 后端 6 条发现全部 FIXED（裁决见各条实况注）；两处有意偏离 design.md（能力位落头、512KB 字节帽）与一处超估算（预缓存 3.3MB）已在对应条目标注，design.md 已同步勘正。
