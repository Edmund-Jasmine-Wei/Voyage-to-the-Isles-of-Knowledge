# Tasks: source-prism

## 1. 前端棱镜模块

- [x] 1.1 `public/prism.js`：句子切分与命中/候选分区（精确子串 vs 共享双字词标注）、按资料分组渲染、零命中诚实空态（含已扫描清单）
- [x] 1.2 概念预填：从当前线索成员标题/主张提取高频中文词，输入框可改，30ms 防抖重查
- [x] 1.3 意见与并入：支持/限制/反例/仅对照四态选择；并入 = POST fragment + PATCH thread 追加成员（role + 理由草稿），成功后关闭并刷新线索弹窗
- [x] 1.4 `public/prism.css`：浅色海岸令牌、分列卡片、候选区虚线降格、页码坐标样式；≤700px 单列
- [x] 1.5 入口：`fragments.js` 线索详情 data-slot="prism" 按钮启用为 open-prism；`app.js` 增加 case；`index.html` 挂载 js/css

## 2. 验证

- [x] 2.1 Node 测试：命中/候选分区、零命中文案、并入两步调用形状、仅对照不改动线索
- [x] 2.2 浏览器 E2E：真实数据开棱镜→检索"成本"→标反例并入→线索缺口带"缺反例"提示消失；截图
- [x] 2.3 全门禁：node --test、a11y_checks 19/19；mvn 不受影响仍跑一遍
