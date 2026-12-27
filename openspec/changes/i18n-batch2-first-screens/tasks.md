# Tasks: i18n-batch2-first-screens

> 实况（12-28 凌晨）：两棒子代理接力（第一棒 auth/views/imports，第二棒补真首页 workspace.js）；词条 207→≈560（+350 级），ERR_MAP 23 条，allowlist 215→164，workspace 局部 t 遮蔽 5 处全改名（searchAll/home/courseRow/spotlight/bookInfo），t-shadow 扫描面加入 workspace.js。协调者清掉两处"注释/占位骗源码钉"：honesty 断言正改为 t() 新形态、features 的 常用入口 钉正改并删词表占位 key。实拍：英文登录门 617 lat/14 cjk、错口令 Invalid username or password.、英文首页 732 lat/243 cjk（余量=课程名+core 日期串 + weekly 卡 + DS focus.js 专注钮，均为明账）。node 227/227 亲跑绿。

## 组 1 · 接线
- [x] 1.1 auth.js 五屏全 t()（标题/标签/按钮/校验/说明/备用码弹层），错误经 ERR_MAP
- [x] 1.2 views.js 首页卡/欢迎/完整知屿剩余串 + imports.js 导入对话框与校验模板全 t()
- [x] 1.3 en.core.js 补词条（三面预估 180-260 条）+ ERR_MAP 首批（≥10 条高频后端串）；core.js request() en 分支套映射（中文态零开销）

## 组 2 · 门禁
- [x] 2.1 i18n.test 三面覆盖率测试 + allowlist 精确收缩（每条删除有出处）+ 术语锁过
- [x] 2.2 node 全绿；中文态恒等回归（215 基线+新增）

## 组 3 · 交付
- [x] 3.1 干净树起实例，英文态截图：登录门/注册校验错/首页/导入框 四屏（表单本体必须见英文）；中文态对照一张
- [x] 3.2 部署（点名批准后，仅 public 面）；公网回读 + 手机切英看登录页（实况 12-28：用户点名批准后六件热覆盖 auth/core/imports/lang-en/views/workspace 字节全等，公网回读 lang Sign in 命中、auth.js t()×86、首页 200、healthz 绿）
- [ ] 3.3 归档：interface-language 增补条款入主规格；roadmap 批次 2 划勾
