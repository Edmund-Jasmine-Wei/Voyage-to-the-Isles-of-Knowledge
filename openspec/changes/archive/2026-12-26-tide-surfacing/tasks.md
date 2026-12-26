# Tasks: tide-surfacing

## 1. 规格

- [x] 1.1 本变更目录四件套 + `openspec validate tide-surfacing --strict` 通过

## 2. 判定（tide.js）

- [x] 2.1 `tideSignals` 行对象补 `correct` 字段；新增派生 `surfaced`（R≥0.8、correct≥1、lastDay ∈ {今天, 昨天} 的字符串日期精确匹配、非到期；R 降序、同 R 按 t 升序）
- [x] 2.2 `tideSurfacing(data, today)`：≤6 条 + "…还有 N 个" + 空态 + 口径行；`tideView` 挂到 `.td-duo` 右列 `.td-cast` 下方

## 3. 呈现（tide.css）

- [x] 3.1 `.td-surface` 组样式：金色镜像沉没带构图、`td-surf-up` 气泡上浮动画、reduced-motion 隐藏气泡、≤900px 单列时 `order:-1` 紧跟播报

## 4. 验证

- [x] 4.1 Node 测试（fragments.test.js 追加）：口径四判（入榜/78% 不入/3 天不入/到期不入）+ 与沉没带互斥 + 空态文案 + 8 条截断出"…还有 2 个" + 无 NaN + 既有潮汐测试原样通过
- [x] 4.2 全门禁 `node --test "tests/*.test.js"` 无新增失败（基线 88 条；工作区含 DS 在途文件，如本就红则如实报告）
- [x] 4.3 浏览器目检（用户环境 8765 在跑时）：桌面/窄屏布局、气泡动画、reduced-motion、点击跳考点详情
