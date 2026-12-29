'use strict';
/* 知屿行舟 · 英文叠加词表（hub 组）—— 覆盖手机端两个入口页：知新 #learn · 晨岸 / 温故 #review · 夜航（public/hub.js）。
   纪律：值纯文本（无中文、无 HTML）；占位符 {x} 与 key 对称；未收录回落中文；
   与 en.core.js 已有键重名的一律不重复登记（知新/温故/知屿/行海/线索/观澜/复习计划/错题本/记忆潮汐/
   '{n} 份资料' / '{n} 个考点' / 还没有资料 直接复用 core 词条）。
   术语唯一对译见 docs/i18n-glossary.md（资料=material(s)、考点=review point(s)、课程=course(s)、知新=Learn、温故=Review）。 */
registerLang('en',{
  /* —— 入口数据（HUB_PLACES / HUB_REVIEW_ROWS 顶层数据保持中文，渲染处经 t()） —— */
  '一':'1',
  '二':'2',
  '三':'3',
  '四':'4',
  '课程与考点':'Courses and review points',
  '把知识连成线':'Connect knowledge into a line',
  '跨资料追问':'Ask follow-up questions across materials',
  '看大家分享的资料':'Browse materials shared by everyone',
  '按考试节奏，排到每天':'Paced to your exam, planned day by day',
  '做错的题，再看一眼':'Questions you got wrong — take another look',
  '快忘的，趁现在回看':'What is fading fast — look back now',

  /* —— 续读卡（hubResumeHTML） —— */
  '海面还空着。':'The sea is still empty.',
  '放一份资料进来，从第一门课开始。':'Add a material and start with your first course.',
  '上传一份资料':'Upload a material',
  '读':'Read',
  '接着读':'Continue reading',

  /* —— 知新 · 晨岸（learnHub） —— */
  '卷一 · 晨岸':'Volume I · Morning Shore',
  '读一点新的，就好。':'Just read something new — that is enough.',
  '四处可去':'Four places to go',
  '按你此刻想做的事':'What you feel like doing right now',
  '知新去处':'Learn destinations',

  /* —— 温故 · 夜航（reviewHub） —— */
  '卷二 · 夜航':'Volume II · Night Voyage',
  '今晚，只看一处也好。':'Tonight, even one place is enough.',
  '没有要回看的。今晚很静，也很好。':'Nothing to look back on. Tonight is quiet, and that is good too.',
  '去知新':'Go to Learn',
  '三处都在':'All three are here',
  '今夜可去':'Places open tonight',
  '可以慢慢来':'Take your time',
  '挑一处就好':'Just pick one',
  '温故去处':'Review destinations',
  '潮水会记得你停在哪里。':'The tide remembers where you stopped.',
});
