# Tasks: i18n-foundation

> 收口备注（12-27）：机制 30 行上线，中文态零注入零行为差（215 测+沙箱逐字断言）；en 首批 180 词条全部取自 honest-polish 定稿中文（防 key 返工）；allowlist 外置 215 条带只减不增机器锁；评审 i18n-4"zh 恒零载荷"口径按 spec 钉死的 PRECACHE 条款统一为"页面态零注入，装机预取 ~15KB 断网切英代价"（design D6 措辞协调者归档时随记）。

## 组 1 · 机制
- [x] 1.1 core.js：LANG 解析（pref zhiyu.lang/navigator）、registerLang、t(s,vars 命名占位、缺失原样)；notify() 内套 t()
- [x] 1.2 public/lang/en.core.js 首批词条（P0 三面：高频按钮/导航/标签 aria 抽串、空态短句、notify 高频 30 条）；LANG_GROUPS 独立表 + 仅 en 态注入加载、onerror 静默
- [x] 1.3 设置页 Language 三选（跟随系统/中文/English），change→reload；文案注明刷新语义

## 组 2 · 门禁与发版联动
- [x] 2.1 tests/i18n.test.js：恒等/填充/回落/幂等/术语表一致性/白名单扫描（新增裸中文未登记即红）
- [x] 2.2 sw PRECACHE+lang 文件、CACHE v9、quiz/atlas 两处号钉同步；deploy.md 滚号纪律补语言文件条目
- [x] 2.3 node 全绿 + strict valid

## 组 3 · 交付
- [ ] 3.1 英文态走查截图（登录→首页→图志→练习四屏，未覆盖处=中文不空白）；中文态 ETag/字节回归证明零变化
- [x] 3.2 部署（点名批准）；归档同步 interface-language 主规格
- [ ] 3.3 后续批次路线写入 docs/i18n-roadmap.md（按文件 6-8 批、每批一批词条+一个门禁收紧）
