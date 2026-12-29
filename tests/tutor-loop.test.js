'use strict';
/* 学习助手错题闭环契约：
   —— 诊断题答错后出现「讲这道题」（就地展开考点讲解 + 原文出处）与「再来一道」（复用多轮追问/本地出题）；
   —— 错题本卡片行内「就地重练」：复用 renderQuizItem 作答与 mark 回写，答完更新该行掌握度/错题计数与待重练数，答对标 ✓ 已练对；
   —— 无题可练/无讲解时如实说明，不编造内容。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pub = n => fs.readFileSync(path.join(__dirname, '../public/' + n), 'utf8');
const tutor = pub('tutor.js');
// i18n 内页批：tutor.js 文案已接 t()（core.js t 的 zh 恒等直通语义）；裸 vm 沙箱按同款补恒等桩。
const tStub = (s, vars) => {
  let out = String(s == null ? '' : s);
  if (vars) out = out.replace(/\{(\w+)\}/g, (m0, k) => Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m0);
  return out;
};

function sliceIndented(src, name) {
  const m = src.match(new RegExp('(?:async )?function ' + name + '\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n  \\}'));
  if (!m) throw new Error('tutor.js 缺少独立成段的函数 ' + name);
  return m[0];
}

const HELPERS = [
  'inlineNormalize', 'inlineJudge', 'inlineSyncNote', 'inlinePreviewNote', 'inlineHoldNote', 'inlinePoint',
  'inlinePreview', 'inlineRecord', 'inlineSyncRow', 'renderInlineExplain', 'renderQuizItem', 'renderFlashCard',
  'inlineWrongPending', 'inlineRetryBuild', 'renderToolCard', 'renderAssistantMessage', 'citationsOf', 'followUpsOf', 'inlineTarget',
  'inlinePaint', 'inlineQuizSubmit',
];

function loopEnv() {
  const pts = [
    { id: 'p1', kp: 'kp-p1', title: '会计科目', body: '会计科目是对会计要素的具体内容进行分类核算的项目。', explanation: '按经济内容分类是基本分类。', quote: '会计科目是对会计要素的具体内容进行分类核算的项目。', track: { tries: 1, correct: 0, miss: 2, ok: false }, _m: 17 },
    { id: 'p2', kp: 'kp-p2', title: '资产', body: '资产是企业过去的交易形成的资源。', track: { tries: 2, correct: 2, miss: 1, ok: true }, _m: 80 },
    { id: 'p3', kp: 'kp-p3', title: '空考点', body: '' },
  ];
  const calls = [];
  const bag = {
    calls,
    h: v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    shortTitle: s => String(s || '').split(' · ')[0].slice(0, 22),
    t: tStub,
    dctx: { course: { id: 'c1', name: '基础会计', points: pts }, busy: false, last: null },
    planWritable: c => !!c && c.sample == null,
    guestMode: false,
    missed: p => !!(p && p.track && p.track.ok === false),
    kpOf: pt => pt.kp || ('kp-' + pt.id),
    masteryOf: pt => pt._m || 0,
    sourceLabel: () => '笔记　第 1 页',
    quizItemFromPoint: pt => pt.id === 'p1'
      ? { type: 'choice', stem: '会计科目是对什么进行分类核算的项目？', options: ['要求', '会计科目', '财务报表', '商品成本'], answer: '会计科目' }
      : null,
    mark: async (c, p, ok, attempt, mode, qid) => {
      calls.push({ ok, attempt, mode, qid });
      p.track = ok ? { tries: 2, correct: 1, miss: 2, ok: true } : { tries: 2, correct: 0, miss: 3, ok: false };
      p._m = ok ? 57 : 10;
    },
    renderTrace: () => '',
  };
  bag.__code = HELPERS.map(n => sliceIndented(tutor, n)).join('\n') + '\n({' + HELPERS.join(',') + '})';
  const S = vm.runInNewContext(bag.__code, bag);
  return { S, bag, pts };
}

test('答错后就地讲题与再来一道：按钮仅在作答后出现，讲题展开考点讲解与出处、空考点如实兜底', () => {
  const { S } = loopEnv();
  const q = { kp: 'kp-p1', title: '会计科目', stem: '会计科目是？', type: 'choice', options: ['要求', '会计科目', '财务报表', '商品成本'], answer: '会计科目', source: '笔记　第 1 页', id: 'p1' };
  const bare = S.renderQuizItem(q, 0, 0);
  assert.doesNotMatch(bare, /data-as-explain|data-as-more/, '未作答不显示后续动作');

  q._ans = { ok: true, attempt: '会计科目', sync: '已同步' };
  const right = S.renderQuizItem(q, 0, 0);
  assert.match(right, /data-as-more/, '答对也提供再来一道');
  assert.doesNotMatch(right, /data-as-explain/, '答对不需要讲题');
  assert.match(right, /再来一道/);

  q._ans = { ok: false, attempt: '要求', sync: '已同步' };
  const wrong = S.renderQuizItem(q, 0, 0);
  assert.match(wrong, /data-as-explain data-r="0" data-i="0"/);
  assert.match(wrong, /讲这道题/);
  assert.match(wrong, /data-as-more data-r="0" data-i="0"/);
  assert.match(wrong, /再来一道/);
  assert.doesNotMatch(wrong, /class="as-explain"/, '未点开讲题时不展开讲解');

  q._explain = true;
  const open = S.renderQuizItem(q, 0, 0);
  assert.match(open, /class="as-explain"/);
  assert.match(open, /考点讲解 · 会计科目/);
  assert.match(open, /按经济内容分类是基本分类。/);
  assert.match(open, /笔记　第 1 页/);
  assert.match(open, /收起讲解/);

  const blank = { kp: 'kp-p3', title: '空考点', stem: '空题', type: 'fill', options: [], answer: 'x', source: '', id: 'p3', _ans: { ok: false, attempt: 'y', sync: '' }, _explain: true };
  const empty = S.renderQuizItem(blank, 0, 0);
  assert.match(empty, /这个考点暂无更多讲解，请对照原文出处核查。/, '无讲解内容时不编造');

  const rc = { kp: 'kp-p1', title: '会计科目', front: '正面', back: '背面', source: '笔记', id: 'p1', _flip: true, _rate: { ok: false, attempt: '没记住', sync: '已同步' } };
  const card = S.renderFlashCard(rc, 0, 0);
  assert.doesNotMatch(card, /data-as-explain/, '闪卡不混入诊断题讲题按钮');
  assert.match(card, /data-as-more="card"/, '闪卡使用卡片型再来一张');
});

test('错题本卡片：行内就地重练、待重练数随掌握状态同源计算、无题如实说明', () => {
  const { S } = loopEnv();
  const result = {
    name: 'get_wrong_book',
    result: {
      courseId: 'c1', courseName: '基础会计', total: 2,
      rows: [
        { kp: 'kp-p1', title: '会计科目', section: '第一章', mastery: 17, miss: 2, stem: '上次答错', id: 'p1' },
        { kp: 'kp-p2', title: '资产', section: '第一章', mastery: 80, miss: 1, stem: '', id: 'p2' },
        { kp: 'kp-p9', title: '无题考点', section: '第二章', mastery: 0, miss: 1, stem: '', id: 'p9' },
      ],
    },
  };
  const open = S.renderToolCard(result, 0);
  assert.match(open, /2 道/, '待重练数按当前 track.ok===false 实时计算（资产已练对不计，课程外考点按行内 miss 兜底）');
  assert.match(open, /data-as-retry data-r="0" data-i="0" aria-expanded="false">就地重练<\/button>/);
  assert.match(open, /已错 2 次/);
  assert.match(open, /✓ 已练对/, '已练对的错题行如实标注');
  assert.doesNotMatch(open, /<a class="as-row"[^>]*>(?:(?!<\/a>)[\s\S])*<button/, '按钮不得嵌进链接里');

  // 点开就地重练：按考点题库构建题目并渲染选项
  const row0 = result.result.rows[0];
  const built = S.inlineRetryBuild(row0);
  assert.equal(built.id, 'p1');
  assert.equal(built.type, 'choice');
  assert.equal(built.answer, '会计科目');
  assert.equal(built.source, '笔记　第 1 页');
  assert.equal(S.inlineRetryBuild({ id: 'p9', kp: 'kp-p9', title: '无题考点' }), null, '无题考点构建返回 null');
  row0._retryOpen = true;
  row0._quiz = built;
  const opened = S.renderToolCard(result, 0);
  assert.match(opened, /class="as-retry"/);
  assert.match(opened, /data-as-opt="0" data-r="0" data-i="0"/);
  assert.match(opened, /data-as-retry data-r="0" data-i="0" aria-expanded="true">收起<\/button>/);
  const row2 = result.result.rows[2];
  row2._retryOpen = true;
  row2._quiz = null;
  const noQuiz = S.renderToolCard(result, 0);
  assert.match(noQuiz, /这个考点暂时没有可用于重练的题目，可去知屿查看。/);

  // 无 clip 的错题本（无当前课程）：按行内 miss 计数兜底
  assert.equal(S.inlineWrongPending(result.result.rows, null), 3);
});

test('错题重练回写：答对走 mark、更新行掌握度并给出讲题/再来一道与已练对状态', async () => {
  const { S, bag, pts } = loopEnv();
  const row = { kp: 'kp-p1', title: '会计科目', section: '第一章', mastery: 17, miss: 2, stem: '上次答错', id: 'p1' };
  row._retryOpen = true;
  row._quiz = S.inlineRetryBuild(row);
  const out = { results: [{ name: 'get_wrong_book', result: { courseId: 'c1', courseName: '基础会计', total: 1, rows: [row] } }] };
  const msgEl = { _out: out, innerHTML: '' };
  const btn = { dataset: { r: '0', i: '0', asOpt: '0' }, closest: sel => sel === '.as-msg' ? msgEl : null };
  await S.inlineQuizSubmit(btn, 1);
  assert.equal(bag.calls.length, 1);
  assert.deepEqual(bag.calls[0], { ok: true, attempt: '会计科目', mode: 'single', qid: null });
  assert.equal(row._quiz._ans.ok, true);
  assert.equal(row._quiz._ans.sync, '已同步：知屿 · kp-p1 掌握度 17% → 57%　｜　今日课业已更新');
  assert.equal(row.mastery, 57, '错题行掌握度随回写更新');
  assert.equal(row.miss, 2, '累计错题数保留真实 track.miss');
  assert.equal(pts[0].track.ok, true, '统一知识点对象已更新');
  assert.match(msgEl.innerHTML, /✓ 回答正确/);
  assert.match(msgEl.innerHTML, /0 道/, '答对后待重练数归零');
  assert.match(msgEl.innerHTML, /✓ 已练对/);
  assert.match(msgEl.innerHTML, /data-as-more/, '重练答完可继续再来一道');
  assert.doesNotMatch(msgEl.innerHTML, /data-as-retry[^>]*data-i="0"/, '已作答的重练行不再显示重练按钮');

  row._quiz._explain = true;
  row._quiz._ans = { ok: false, attempt: '要求', sync: '已同步' };
  const html = S.renderAssistantMessage(out);
  assert.match(html, /考点讲解 · 会计科目/);
  assert.match(html, /data-as-explain/);
});

test('接线：讲题/再来一道/就地重练接到抽屉委托，样式与文案在位', () => {
  for (const token of [
    'renderInlineExplain', 'data-as-explain', 'data-as-more', 'data-as-retry', 'inlineExplain', 'inlineMore', 'inlineRetry', 'inlineRetryBuild', 'inlineWrongPending',
    '讲这道题', '收起讲解', '再来一道', '就地重练', '来自错题本真实记录 · 可就地重练', "t('已错 {n} 次',{n:x.miss})",
    '这个考点暂无更多讲解，请对照原文出处核查。', '这个考点暂时没有可用于重练的题目，可去知屿查看。',
    'quizItemFromPoint(pt)', 'sourceLabel(c, pt)', "if (names.includes('create_quiz')) dSubmit('再来一道', '');", "else dSubmit('出几道题', 'quiz');",
    "if (name !== 'get_wrong_book' && name !== 'search_kp') return;", 'hit.row.miss = Math.max(0, Number(pt.track && pt.track.miss) || 0)', 'hit.row.mastery = masteryOf(pt)',
  ]) {
    assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  }
  const click = tutor.slice(tutor.indexOf("drawer.addEventListener('click'"), tutor.indexOf("drawer.addEventListener('submit'"));
  for (const token of ["closest('[data-as-explain]')", 'inlineExplain(explainBtn)', "closest('[data-as-more]')", 'inlineMore(moreBtn)', "closest('[data-as-retry]')", 'inlineRetry(retryBtn)']) {
    assert.ok(click.includes(token), '点击委托缺少 ' + token);
  }
  const css = pub('shell.css');
  for (const cls of ['.as-fb-acts', '.as-fb-act', '.as-explain', '.as-explain-q', '.as-wrow', '.as-wrow-h', '.as-mini', '.as-retry']) {
    assert.ok(css.includes(cls), 'shell.css 缺少 ' + cls);
  }
});
