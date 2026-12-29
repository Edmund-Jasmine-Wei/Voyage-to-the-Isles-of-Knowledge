'use strict';
/* 助手检索/原文卡就地联动契约：
   —— 考点检索行（search_kp）直接「出诊断题 / 做成闪卡」，展开区挂在行下，复用 renderQuizItem / renderFlashCard；
   —— 原文命中（search_source）直接「做成闪卡 / 问一句」：做卡优先用所属考点的卡片种子，纯页码命中用摘录兜底；
   —— 作答/自评仍走 mark 回写并更新检索行掌握度与状态；没有可写考点时如实说明不写入；
   —— inlineTarget 按 data-as-slot 区分同一行上的 _quiz / _fc；「问一句」复用 dSubmit('…', 'explain')。 */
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
  'cardSeed', 'inlineNormalize', 'inlineJudge', 'inlineSyncNote', 'inlinePreviewNote', 'inlineHoldNote', 'inlinePoint',
  'inlinePreview', 'inlineRecord', 'inlineSyncRow', 'inlineRetryBuild', 'inlineCardFromPoint', 'inlineCardFromHit',
  'inlineKpOpen', 'inlineAskHit', 'inlineTarget', 'inlinePaint', 'renderInlineExplain', 'renderQuizItem',
  'renderFlashCard', 'renderToolCard', 'renderAssistantMessage', 'citationsOf', 'followUpsOf', 'inlineQuizSubmit', 'inlineRate',
];

function env() {
  const pts = [
    { id: 'p1', kp: 'kp-p1', title: '会计科目', body: '会计科目是对会计要素分类核算的项目。', explanation: '按经济内容分类是基本分类。',
      flashcards: [{ front: '会计科目的定义？', back: '对会计要素的具体内容进行分类核算的项目。' }],
      track: { tries: 1, correct: 0, miss: 2, ok: false }, _m: 17 },
    { id: 'p2', kp: 'kp-p2', title: '资产', body: '资产是企业过去的交易形成的资源。', question: '资产的定义？', answer: '过去的交易形成的资源。',
      track: { tries: 2, correct: 2, miss: 1, ok: true }, _m: 80 },
    { id: 'p3', kp: 'kp-p3', title: '空考点', body: '', _m: 0 },
    { id: 'p4', kp: 'kp-p4', title: '仅讲解考点', explanation: '只有讲解内容。', body: '', quote: '', _m: 0 },
  ];
  const calls = [], submits = [];
  const bag = {
    calls, submits,
    h: v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    shortTitle: s => String(s || '').split(' · ')[0].slice(0, 22),
    t: tStub,
    dctx: { course: { id: 'c1', name: '基础会计', points: pts }, busy: false, last: null },
    planWritable: c => !!c && c.sample == null,
    guestMode: false,
    missed: p => !!(p && p.track && p.track.ok === false),
    kpOf: pt => pt.kp || ('kp-' + pt.id),
    masteryOf: pt => pt._m || 0,
    countsOf: pt => ({ questions: 1, cards: 1, wrong: pt.track ? (Number(pt.track.miss) || 0) : 0 }),
    isKnown: pt => !!(pt && pt.track && pt.track.ok === true),
    sourceLabel: () => '笔记　第 1 页',
    quizItemFromPoint: pt => pt.id === 'p1'
      ? { type: 'choice', stem: '会计科目是对什么进行分类核算的项目？', options: ['要求', '会计科目', '财务报表', '商品成本'], answer: '会计科目' }
      : null,
    mark: async (c, p, ok, attempt, mode, qid) => {
      calls.push({ ok, attempt, mode, qid });
      const prev = p.track || {};
      const tries = (Number(prev.tries) || 0) + 1;
      p.track = ok
        ? { tries, correct: (Number(prev.correct) || 0) + 1, miss: Number(prev.miss) || 0, ok: true }
        : { tries, correct: Number(prev.correct) || 0, miss: (Number(prev.miss) || 0) + 1, ok: false };
      p._m = ok ? 57 : 10;
    },
    dSubmit: (q, hint) => submits.push([q, hint]),
    renderTrace: () => '',
  };
  bag.__code = HELPERS.map(n => sliceIndented(tutor, n)).join('\n') + '\n({' + HELPERS.join(',') + '})';
  const S = vm.runInNewContext(bag.__code, bag);
  return { S, bag, pts };
}

const kpResult = () => ({
  name: 'search_kp',
  result: {
    courseId: 'c1', courseName: '基础会计',
    rows: [
      { kp: 'kp-p1', title: '会计科目', section: '第一章', mastery: 17, wrong: 2, ok: false, id: 'p1' },
      { kp: 'kp-p3', title: '空考点', section: '第一章', mastery: 0, wrong: 0, ok: false, id: 'p3' },
    ],
  },
});

function elFor(msgEl, r = '0', i = '0', slot = '') {
  return {
    dataset: { r, i },
    closest: sel => sel === '.as-msg' ? msgEl : (slot && sel === '[data-as-slot]') ? { dataset: { asSlot: slot } } : null,
  };
}

test('考点检索行：按钮不嵌进链接，点出诊断题/做成闪卡行下展开并可收起', () => {
  const { S } = env();
  const result = kpResult();
  const html = S.renderToolCard(result, 0);
  assert.match(html, /class="as-kprow"/);
  assert.match(html, /data-as-kpquiz data-r="0" data-i="0" aria-expanded="false">出诊断题<\/button>/);
  assert.match(html, /data-as-kpfc data-r="0" data-i="0" aria-expanded="false">做成闪卡<\/button>/);
  assert.match(html, /可就地出题\/做闪卡/);
  assert.doesNotMatch(html, /<a class="as-row"[^>]*>(?:(?!<\/a>)[\s\S])*<button/, '按钮不得嵌进链接');

  const out = { results: [result] };
  const msgEl = { _out: out, innerHTML: '' };
  const btn = elFor(msgEl);

  S.inlineKpOpen(btn, 'quiz');
  const row = result.result.rows[0];
  assert.equal(row._extra, 'quiz');
  assert.equal(row._quiz.id, 'p1');
  assert.equal(row._quiz.answer, '会计科目');
  assert.match(msgEl.innerHTML, /class="as-kp-extra" data-as-slot="quiz"/);
  assert.match(msgEl.innerHTML, /data-as-opt="0" data-r="0" data-i="0"/);
  assert.match(msgEl.innerHTML, /aria-expanded="true">收起题目<\/button>/);

  S.inlineKpOpen(btn, 'fc');
  assert.equal(row._extra, 'fc');
  assert.equal(row._fc.front, '会计科目的定义？');
  assert.equal(row._fc.back, '对会计要素的具体内容进行分类核算的项目。');
  assert.equal(row._fc.source, '笔记　第 1 页');
  assert.match(msgEl.innerHTML, /data-as-slot="fc"/);
  assert.match(msgEl.innerHTML, /data-as-flip data-r="0" data-i="0"/);
  assert.match(msgEl.innerHTML, /翻面看答案/);
  assert.doesNotMatch(msgEl.innerHTML, /data-as-slot="quiz"/, '同一行只展开当前一种');

  S.inlineKpOpen(btn, 'fc');
  assert.equal(row._extra, '');
  assert.doesNotMatch(msgEl.innerHTML, /as-kp-extra/);
  assert.ok(row._fc && row._quiz, '收起保留已生成内容与作答状态');

  // 空考点/无内容：如实说明
  const noRow = result.result.rows[1];
  const btn2 = elFor(msgEl, '0', '1');
  S.inlineKpOpen(btn2, 'quiz');
  assert.match(msgEl.innerHTML, /这个考点暂时没有可用于出题的题目，可去知屿查看。/);
  S.inlineKpOpen(btn2, 'fc');
  assert.match(msgEl.innerHTML, /这个考点暂时没有可用的闪卡内容，可去知屿查看。/);
  assert.equal(noRow._extra, 'fc');
});

test('data-as-slot 解析：同一行同时有 _quiz 与 _fc 时各走各的对象', () => {
  const { S } = env();
  const result = kpResult();
  const out = { results: [result] };
  const msgEl = { _out: out, innerHTML: '' };
  const row = result.result.rows[0];
  row._quiz = S.inlineRetryBuild(row);
  row._fc = S.inlineCardFromPoint({ id: 'c1', name: '基础会计', points: [
    { id: 'p1', kp: 'kp-p1', title: '会计科目', flashcards: [{ front: 'F1', back: 'B1' }] },
  ] }, row);
  const hitQ = S.inlineTarget(elFor(msgEl, '0', '0', 'quiz'), false);
  const hitF = S.inlineTarget(elFor(msgEl, '0', '0', 'fc'), false);
  assert.equal(hitQ.x, row._quiz);
  assert.equal(hitF.x, row._fc);
  assert.equal(S.inlineTarget(elFor(msgEl, '0', '0', ''), true).x, row);
});

test('检索行就地作答：答对走 mark、行掌握度/状态刷新为已练对；闪卡自评也刷新行', async () => {
  const { S, bag, pts } = env();
  const result = kpResult();
  const out = { results: [result] };
  const msgEl = { _out: out, innerHTML: '' };
  const row = result.result.rows[0];
  row._extra = 'quiz';
  row._quiz = S.inlineRetryBuild(row);

  await S.inlineQuizSubmit(elFor(msgEl, '0', '0', 'quiz'), 1);
  assert.equal(bag.calls.length, 1);
  assert.deepEqual(bag.calls[0], { ok: true, attempt: '会计科目', mode: 'single', qid: null });
  assert.equal(row.mastery, 57);
  assert.equal(row.ok, true);
  assert.equal(row._quiz._ans.sync, '已同步：知屿 · kp-p1 掌握度 17% → 57%　｜　今日课业已更新');
  assert.match(msgEl.innerHTML, /✓ 回答正确/);
  assert.match(msgEl.innerHTML, /已练对/);

  // 换到闪卡自评（同一行已有 _quiz，按 slot 取 _fc）
  row._extra = 'fc';
  row._fc = S.inlineCardFromPoint(pts.course || { points: pts }, row);
  const rateBtn = Object.assign(elFor(msgEl, '0', '0', 'fc'), { dataset: { r: '0', i: '0', asRate: '0' } });
  await S.inlineRate(rateBtn);
  assert.equal(bag.calls.length, 2);
  assert.deepEqual(bag.calls[1], { ok: false, attempt: '没记住', mode: 'flash', qid: null });
  assert.equal(row.mastery, 10);
  assert.equal(row.ok, false);
  assert.equal(row.wrong, 3);
  assert.equal(row._fc._rate.sync, '已同步：知屿 · kp-p1 掌握度 57% → 10%　｜　错题本 +1');
  assert.match(msgEl.innerHTML, /没记住/);
  assert.match(msgEl.innerHTML, /待重练/, '答错后检索行状态回到待重练');
});

test('原文命中：渲染做成闪卡/问一句，「问一句」按原文追问', () => {
  const { S, bag } = env();
  const result = {
    name: 'search_source',
    result: {
      courseId: 'c1', courseName: '基础会计',
      hits: [
        { kp: 'kp-p1', title: '会计科目 · 分类', source: '笔记　第 1 页', text: '会计科目是对会计要素分类核算的项目。', id: 'p1', kind: 'point' },
        { kp: '原文', title: '基础会计.pdf', source: '基础会计.pdf　第 2 页', text: '所有者权益是指企业资产扣除负债后由所有者享有的剩余权益。', term: '所有者权益', id: null, kind: 'page' },
      ],
    },
  };
  const html = S.renderToolCard(result, 0);
  assert.equal((html.match(/data-as-kpfc/g) || []).length, 2, '每条原文都可做成闪卡');
  assert.equal((html.match(/data-as-ask/g) || []).length, 2, '每条原文都可问一句');
  assert.match(html, /在知屿查看 →/);
  assert.match(html, /可就地做闪卡或追问/);
  assert.match(html, /aria-label="问助手这段原文是什么意思">问一句<\/button>/);

  const out = { results: [result] };
  const msgEl = { _out: out, innerHTML: '' };
  S.inlineAskHit(elFor(msgEl, '0', '0'));
  assert.equal(bag.submits.length, 1);
  assert.equal(bag.submits[0][1], 'explain');
  assert.equal(bag.submits[0][0], '解释一下「会计科目」的这段原文：会计科目是对会计要素分类核算的项目。');

  bag.dctx.busy = true;
  S.inlineAskHit(elFor(msgEl, '0', '1'));
  assert.equal(bag.submits.length, 1, '忙碌时不重复提交');
  bag.dctx.busy = false;
});

test('原文做闪卡：所属考点用卡片种子，纯页码命中用摘录兜底；无考点不写入', async () => {
  const { S, bag, pts } = env();
  const result = {
    name: 'search_source',
    result: {
      courseId: 'c1', courseName: '基础会计',
      hits: [
        { kp: 'kp-p1', title: '会计科目 · 分类', source: '笔记　第 1 页', text: '会计科目是对会计要素分类核算的项目。', id: 'p1', kind: 'point' },
        { kp: '原文', title: '基础会计.pdf', source: '基础会计.pdf　第 2 页', text: '所有者权益是指企业资产扣除负债后由所有者享有的剩余权益。', term: '所有者权益', id: null, kind: 'page' },
        { kp: '原文', title: '基础会计.pdf', source: '基础会计.pdf　第 3 页', text: '收入是指企业在日常活动中形成的经济利益的总流入。', id: null, kind: 'page' },
      ],
    },
  };
  const out = { results: [result] };
  const msgEl = { _out: out, innerHTML: '' };
  const hits = result.result.hits;

  S.inlineKpOpen(elFor(msgEl, '0', '0'), 'fc');
  assert.equal(hits[0]._fc.title, '会计科目 · 分类');
  assert.equal(hits[0]._fc.front, '会计科目的定义？', '所属考点有卡片种子时沿用');
  assert.equal(hits[0]._fc.id, 'p1');
  assert.match(msgEl.innerHTML, /data-as-slot="fc"/);

  // 给 p1 评「没记住」：走 flash 回写
  const rate0 = Object.assign(elFor(msgEl, '0', '0', 'fc'), { dataset: { r: '0', i: '0', asRate: '0' } });
  await S.inlineRate(rate0);
  assert.equal(bag.calls.length, 1);
  assert.deepEqual(bag.calls[0], { ok: false, attempt: '没记住', mode: 'flash', qid: null });

  // 纯页码命中：摘录兜底成卡，自评时如实说明未写入
  S.inlineKpOpen(elFor(msgEl, '0', '1'), 'fc');
  assert.equal(hits[1]._extra, 'fc');
  assert.equal(hits[1]._fc.front, '原文中「所有者权益」出现在哪里？');
  assert.equal(hits[1]._fc.back, hits[1].text);
  assert.equal(hits[1]._fc.kp, '原文');
  assert.equal(hits[1]._fc.id, null);
  assert.match(msgEl.innerHTML, /原文中「所有者权益」出现在哪里？/);
  const rate1 = Object.assign(elFor(msgEl, '0', '1', 'fc'), { dataset: { r: '0', i: '1', asRate: '1' } });
  await S.inlineRate(rate1);
  assert.equal(bag.calls.length, 1, '无对应考点不调用 mark');
  assert.match(msgEl.innerHTML, /未找到对应考点 · 不写入记录/);
  assert.match(msgEl.innerHTML, /知屿 · 原文 掌握度保持 0%/);

  S.inlineKpOpen(elFor(msgEl, '0', '2'), 'fc');
  assert.equal(hits[2]._fc.front, '原文摘录 · 基础会计.pdf');
  assert.equal(hits[2]._fc.back, hits[2].text);
});

test('接线：行内动作按钮/委托/样式与共享卡片种子在位', () => {
  for (const token of [
    'data-as-kpquiz', 'data-as-kpfc', 'data-as-ask', 'as-kprow', 'as-kp-extra', 'data-as-slot',
    '出诊断题', '收起题目', '做成闪卡', '收起闪卡', '问一句', '可就地出题/做闪卡', '可就地做闪卡或追问',
    '这个考点暂时没有可用的闪卡内容，可去知屿查看。', '这条原文暂时做不出闪卡，可在知屿查看上下文。',
    'function inlineKpOpen(btn, kind) {', 'function inlineAskHit(btn) {', 'function inlineCardFromHit(c, hit) {',
    'const seed = cardSeed(x);', "r.name === 'get_wrong_book' || r.name === 'search_kp' ? res.rows : r.name === 'search_source' ? res.hits : null",
    "const slot = slotEl && slotEl.dataset ? slotEl.dataset.asSlot : '';",
    "dSubmit(t('解释一下「{title}」的这段原文：{quote}',{title:shortTitle(hit.row.title || ''),quote}), 'explain');",
  ]) {
    assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  }
  const click = tutor.slice(tutor.indexOf("drawer.addEventListener('click'"), tutor.indexOf("drawer.addEventListener('submit'"));
  for (const token of ["closest('[data-as-kpquiz]')", "inlineKpOpen(kpQuizBtn, 'quiz')", "closest('[data-as-kpfc]')", "inlineKpOpen(kpFcBtn, 'fc')", "closest('[data-as-ask]')", 'inlineAskHit(askBtn)']) {
    assert.ok(click.includes(token), '点击委托缺少 ' + token);
  }
  const css = pub('shell.css');
  for (const cls of ['.as-kprow', '.as-kprow .as-row', '.as-kprow-acts', '.as-hit-acts', '.as-kp-extra', '.as-kp-empty']) {
    assert.ok(css.includes(cls), 'shell.css 缺少 ' + cls);
  }
});
