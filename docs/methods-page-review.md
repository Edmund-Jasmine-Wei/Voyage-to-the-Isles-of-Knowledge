# 循证页预审（DS 在途代码，2026-12-26）

对象：`methods.js` / `methods.css` / 导航"循证"入口（未提交）。

## 引用真实性：逐条核对，全部为真实文献 ✅

提取练习（Roediger & Karpicke 2006 Psych Science；Karpicke & Roediger 2008 Science）、
间隔复习（Cepeda 2006 Psych Bulletin）、交错练习（Rohrer & Taylor 2007；Rohrer, Dedrick &
Stershic 2015 JEP）、自我解释（Chi et al. 1994 Cognitive Science）、重读警示
（Callender & McDaniel 2009）——作者/年份/期刊/DOI 均对得上真实论文，无一处编造。

## 证据分级诚实度 ✅

分级忠实对应 Dunlosky 等（2013）的效用评级：提取/间隔=强，交错/自我解释/精细提问=中等，
**重读划线明确标为"证据较弱"并放进"常见误区"类**。没有夸大，没有伪科学——与产品
"不假装测量"的魂一致。

## 接线 ✅

- route-assets 已登记 methods.css/js（懒加载路线正确）
- 每条策略的"去试试"动作链向真实功能（闪卡/练一组/错题本/记忆潮汐/复习计划）；
  `course/{id}/files` 子路由主页已在用（workspace.js:173），非虚构路径
- 分类 tab（全部/记忆/安排/练习/理解/提醒）与数据结构一致

## 结论

**通过，无需返工。** 这页让产品第一次能"讲出自己的方法论"——朋友问"凭什么这样复习有用"，
直接把循证页甩给他，比任何广告词都硬。
