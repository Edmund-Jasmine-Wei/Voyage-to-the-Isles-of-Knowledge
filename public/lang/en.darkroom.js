'use strict';
/* 知屿行舟 · 英文叠加词表（darkroom 组）—— 覆盖证据暗房（#darkroom/<碎片A>/<碎片B>，public/darkroom.js）
   的页面壳、底片对照、笔记/自测面板与挑选对照碎片抽屉。
   en.core.js 已有的键（知屿行舟、线索、证据暗房、群屿图志、关闭、未命名碎片、去群屿图志拾取碎片）
   直接复用，不在此重复登记。
   纪律：值纯文本（无中文、无 HTML）；占位符 {x} 与 key 对称；未收录回落中文。 */
registerLang('en',{
  /* —— 对照角度页签与提示（TABS / PROMPTS 顶部常量，仅展示处经 t()） —— */
  '定义':'Definition',
  '区别':'Difference',
  '误区':'Misconception',
  '反例':'Counterexample',
  '用自己的话解释两张底片中的概念。':'Explain the concept in the two negatives in your own words.',
  '从参照、范围或条件入手，写下它们的区别。':'Start from the reference, scope or conditions, and write down how they differ.',
  '写下一种常见的错误理解，再解释错在哪里。':'Write down a common misunderstanding, then explain what is wrong with it.',
  '构造一个让原有判断不成立的具体例子。':'Construct a concrete example that makes the original judgment fail.',

  /* —— 页面壳（darkroomMount 的 Shadow DOM 模板） —— */
  '回到线索工坊':'Back to the thread workshop',
  '线索 · 证据暗房':'Threads · Evidence darkroom',
  '暗房灯亮':'Darkroom lamp on',
  '原文对照':'Source comparison',
  '选择对照碎片':'Choose a fragment to compare',
  '挑选对照碎片':'Pick a fragment to compare',
  '替换 A':'Replace A',
  '替换 B':'Replace B',
  '搜课程或关键词':'Search courses or keywords',
  '搜索碎片':'Search fragments',

  /* —— 对照问题（questionFor） —— */
  '「{a}」在两处证据里，说法有什么不同？':'What differs in how "{a}" is described in the two pieces of evidence?',
  '「{a}」和「{b}」有什么联系？':'How are "{a}" and "{b}" connected?',

  /* —— 问题编辑（heading）与底片帧（frame / photos） —— */
  '编辑问题':'Edit question',
  '保存问题':'Save question',
  '更换碎片 {slot}':'Replace fragment {slot}',
  '换片':'Swap',
  '显示原文':'Show source text',
  '交换左右两张':'Swap left and right',

  /* —— 笔记与自测面板（pad） —— */
  '重新自测':'Self-test again',
  '核对笔记':'Check notes',
  '保存笔记':'Save notes',
  '原文已展开，可以对照笔记检查回答。':'The source text is open; compare it with your notes to check your answer.',
  '先凭记忆作答，再展开原文。':'Answer from memory first, then reveal the source text.',
  '笔记保存在本机浏览器中。':'Notes are saved in this browser on this device.',
  '我的回答':'My answer',
  '对照笔记':'Comparison notes',
  '对照角度':'Comparison angle',
  '自测回答':'Self-test answer',
  '还没有笔记，可对照原文检查答案。':'No notes yet — check your answer against the source text.',
  '写完这页，去线索工坊串成线索':'When this page is done, go to the thread workshop to weave it into a thread',
  '草稿已保存在本机。':'Draft saved on this device.',
  '先写下你对这组碎片的理解。':'First write down your understanding of this pair of fragments.',
  '已保存在本机浏览器。':'Saved in this browser on this device.',
  '已保存到这组碎片的「{tab}」。':'Saved under "{tab}" for this pair of fragments.',

  /* —— 侧栏底片架（headCount / shelf）与空态（draw / showEmpty） —— */
  '我的碎片':'My fragments',
  '碎片底片':'Fragment negatives',
  '全部 {n} 张':'All {n} shots',
  '替换 {slot} 中的碎片':'Replace the fragment in {slot}',
  '放入 B 对照':'Place in B for comparison',
  '换一组':'Another pair',
  '结束自测':'End self-test',
  '遮住自测':'Cover and self-test',
  '先把证据收进暗房。':'Bring the evidence into the darkroom first.',
  '还差一片碎片。':'One more fragment is needed.',
  '暗房里还没有碎片。':'There are no fragments in the darkroom yet.',
  '至少要有两片，才能把证据并排放在灯下。':'At least two pieces are needed to lay the evidence side by side under the lamp.',
  '先去群屿图志，打开一条原文，划选一句收进碎片夹。':'Go to the island atlas first, open a source text, and highlight a sentence to save it to your fragment tray.',

  /* —— 挑选对照碎片抽屉（listDrawer） —— */
  ' · 已放入 {slot}':' · placed in {slot}',
  '没有找到匹配的碎片。':'No matching fragments found.',
  '还没有碎片。':'No fragments yet.',
  '去群屿图志拾取更多碎片':'Go to the island atlas to pick more fragments',
});
