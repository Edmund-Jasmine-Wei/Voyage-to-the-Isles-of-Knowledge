'use strict';
/* 学习助手卡片就地作答契约：
   —— renderToolCard 的诊断题（选择/填空）与闪卡可直接在抽屉内作答/翻面自评，状态挂在结果对象上（_ans / _flip / _rate）；
   —— 判定复用 NFKC + 去空白/标点 + 小写归一；答完仍走 mark 回写（single / flash），同步回执写明知屿掌握度变化与错题本/今日课业；
   —— 示例课、游客与只读模式只预览不写入（不调用 mark），如实给出「保持」说明；
   —— 点击/表单/翻面/自评都接到 ensureDrawer 委托，流式收尾与重绘不丢状态。 */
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
const PURE = ['inlineNormalize', 'inlineJudge', 'inlineSyncNote', 'inlinePreviewNote', 'inlineHoldNote', 'inlinePoint', 'inlinePreview', 'renderInlineExplain', 'renderQuizItem', 'renderFlashCard'];
function pureEnv(extra = {}) {
  const code = PURE.map(n => sliceIndented(tutor, n)).join('\n') + '\n({' + PURE.join(',') + '})';
  return vm.runInNewContext(code, {
    h: v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    t: tStub,
    shortTitle: s => String(s || '').split(' · ')[0].slice(0, 22),
    dctx: { course: { points: [{ id: 'p1', body: '这是解析' }] } },
    planWritable: c => !!c && c.sample == null,
    guestMode: false,
    ...extra,
  });
}

test('就地判定：选择/填空按归一化比对，空答案与越界选项返回 null', () => {
  const S = pureEnv();
  assert.equal(S.inlineNormalize('　ＡＢＣ，。 '), 'abc', 'NFKC + 去空白/标点 + 小写');
  assert.equal(S.inlineNormalize(null), '');
  const opts = ['借：银行存款', '贷：银行存款', '借：库存现金', '贷：库存现金'];
  assert.deepEqual({ ...S.inlineJudge('choice', opts, '借：银行存款', 0) }, { attempt: '借：银行存款', ok: true });
  const wrong = S.inlineJudge('choice', opts, '借：银行存款', 1);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.attempt, '贷：银行存款');
  assert.equal(S.inlineJudge('choice', opts, '借：银行存款', 9), null, '越界选项');
  assert.equal(S.inlineJudge('choice', opts, '借：银行存款', -1), null);
  assert.equal(S.inlineJudge('choice', opts, '借：银行存款', 1.5), null);
  assert.deepEqual({ ...S.inlineJudge('fill', [], '会计反映', ' 会计反映。 ') }, { attempt: '会计反映。', ok: true }, '填空去首尾空白并忽略标点大小写');
  assert.equal(S.inlineJudge('fill', [], '资产', '   '), null, '空填空不判定');
  assert.equal(S.inlineJudge('fill', [], 'Asset', 'asset').ok, true);
});

test('同步回执：答对写今日课业、答错写错题本 +1；预览与未写入如实说明保持', () => {
  const S = pureEnv();
  const right = S.inlineSyncNote(true, 'kp-abc', 40, 62);
  assert.equal(right, '已同步：知屿 · kp-abc 掌握度 40% → 62%　｜　今日课业已更新');
  const wrong = S.inlineSyncNote(false, 'kp-abc', 40, 18);
  assert.equal(wrong, '已同步：知屿 · kp-abc 掌握度 40% → 18%　｜　错题本 +1');
  assert.match(S.inlineSyncNote(true, 'kp-abc', 40, 40), /掌握度 40%　｜/, '掌握度不变时不重复箭头');
  const preview = S.inlinePreviewNote('示例课仅预览 · 不写入记录', 'kp-abc', 40);
  assert.equal(preview, '示例课仅预览 · 不写入记录　｜　知屿 · kp-abc 掌握度保持 40%');
  assert.equal(S.inlineHoldNote('kp-abc', 40), '练习记录未写入，知屿 · kp-abc 掌握度保持 40%');
});

test('写入门：示例课/游客/只读/无课只预览，真实课可写', () => {
  const real = { id: 'c1', sample: null, points: [] };
  const sample = { id: 's1', sample: 0, points: [] };
  let S = pureEnv();
  assert.equal(S.inlinePreview(real), '');
  assert.match(S.inlinePreview(sample), /示例课仅预览/);
  assert.match(S.inlinePreview(null), /未选择课程/);
  S = pureEnv({ guestMode: true });
  assert.match(S.inlinePreview(real), /游客模式仅预览/);
  S = pureEnv({ planWritable: () => false });
  assert.match(S.inlinePreview(real), /当前模式仅预览/);
});

test('回写：真实课走 mark（single/flash），示例/游客不调用 mark；写入失败如实回落保持', async () => {
  const env = extra => {
    const fnSrc = ['inlineRecord', 'inlinePreview', 'inlinePreviewNote', 'inlineSyncNote', 'inlineHoldNote'].map(n => sliceIndented(tutor, n)).join('\n');
    const bag = {
      kpOf: pt => pt.kp || 'kp-none',
      masteryOf: pt => pt._m || 0,
      planWritable: c => !!c && c.sample == null,
      guestMode: false,
      t: tStub,
      ...extra,
    };
    bag.__code = fnSrc + '\n({inlineRecord})';
    return bag;
  };
  const calls = [];
  const mark = async (c, p, ok, attempt, mode, qid) => {
    calls.push({ ok, attempt, mode, qid });
    p.track = { tries: (p.track && p.track.tries || 0) + 1 };
    p._m = ok ? 80 : 20;
  };
  const real = { id: 'c1', sample: null, points: [] };
  const pt = { id: 'p1', kp: 'kp-p1', _m: 10 };
  let bag = env({ mark });
  let S = vm.runInNewContext(bag.__code, bag);
  let note = await S.inlineRecord(real, pt, true, '借：银行存款', 'single');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { ok: true, attempt: '借：银行存款', mode: 'single', qid: null });
  assert.equal(note, '已同步：知屿 · kp-p1 掌握度 10% → 80%　｜　今日课业已更新');

  const pt2 = { id: 'p2', kp: 'kp-p2', _m: 50 };
  note = await S.inlineRecord(real, pt2, false, '没记住', 'flash');
  assert.deepEqual(calls[1], { ok: false, attempt: '没记住', mode: 'flash', qid: null });
  assert.equal(note, '已同步：知屿 · kp-p2 掌握度 50% → 20%　｜　错题本 +1');

  calls.length = 0;
  const sample = { id: 's1', sample: 0, points: [] };
  pt._m = 10;
  note = await S.inlineRecord(sample, pt, true, '对', 'single');
  assert.equal(calls.length, 0, '示例课不写 mark');
  assert.equal(note, '示例课仅预览 · 不写入记录　｜　知屿 · kp-p1 掌握度保持 10%');

  bag = env({ mark });
  S = vm.runInNewContext(bag.__code, bag);
  bag.guestMode = true;
  note = await S.inlineRecord(real, pt, true, '对', 'single');
  assert.equal(calls.length, 0, '游客不写 mark');
  assert.match(note, /游客模式仅预览/);

  bag = env({ mark: async () => { throw Error('网络错误'); } });
  S = vm.runInNewContext(bag.__code, bag);
  note = await S.inlineRecord(real, pt, true, '对', 'single');
  assert.equal(note, '练习记录未写入，知屿 · kp-p1 掌握度保持 10%', 'mark 抛错不假装已同步');
});

test('卡片渲染：诊断题选项/填空可作答并显示判定与回执；闪卡翻面后自评', () => {
  const S = pureEnv();
  const q = {
    kp: 'kp-p1', title: 'T', stem: '借记银行存款对应的贷方是？', type: 'choice',
    options: ['银行存款', '应付账款', '库存现金', '实收资本'], answer: '银行存款', source: '笔记　第 1 页', id: 'p1',
  };
  const bare = S.renderQuizItem(q, 1, 0);
  assert.match(bare, /Q2/, '题号沿用 Q${i+1}');
  assert.match(bare, /data-as-opt="0" data-r="0" data-i="1"/);
  assert.doesNotMatch(bare, / disabled/, '未作答时选项可点');
  assert.doesNotMatch(bare, /as-fb-box/);
  // 答错态：正确项标绿、所选错项标红、给出正确答案与考点解析、回执展示
  q._ans = { ok: false, attempt: '应付账款', sync: '已同步：知屿 · kp-p1 掌握度 10% → 20%　｜　错题本 +1' };
  const fb = S.renderQuizItem(q, 1, 0);
  assert.match(fb, /class="as-opt locked right"[^>]*data-as-opt="0"[^>]*disabled/);
  assert.match(fb, /class="as-opt locked wrong mine"[^>]*data-as-opt="1"[^>]*disabled/);
  assert.match(fb, /正确答案：银行存款/);
  assert.match(fb, /这是解析/);
  assert.match(fb, /错题本 \+1/);
  assert.match(fb, /再想一想/);
  // 答对态：不再展示正确答案行
  q._ans = { ok: true, attempt: '银行存款', sync: '已同步：知屿 · kp-p1 掌握度 10% → 70%　｜　今日课业已更新' };
  const okHtml = S.renderQuizItem(q, 1, 0);
  assert.match(okHtml, /✓ 回答正确/);
  assert.doesNotMatch(okHtml, /正确答案：/);
  assert.match(okHtml, /class="as-opt locked right mine"[^>]*data-as-opt="0"/);

  const fill = { kp: 'kp-p1', title: 'T', stem: '资产等于____加所有者权益。', type: 'fill', options: [], answer: '负债', source: '笔记', id: 'p1' };
  const fillBare = S.renderQuizItem(fill, 0, 2);
  assert.match(fillBare, /data-as-fill data-r="2" data-i="0"/);
  assert.match(fillBare, /<input type="text"/);
  assert.match(fillBare, /核对/);
  assert.match(fillBare, /data-r="2" data-i="0"/);
  fill._ans = { ok: true, attempt: '负债', sync: '已同步' };
  const fillDone = S.renderQuizItem(fill, 0, 2);
  assert.doesNotMatch(fillDone, /<input/, '作答后表单收起');

  const card = { kp: 'kp-p1', title: '资产 · 定义', front: '什么是资产？', back: '企业过去的交易形成的资源。', source: '笔记', id: 'p1' };
  const faceDown = S.renderFlashCard(card, 0, 0);
  assert.match(faceDown, /data-as-flip data-r="0" data-i="0"/);
  assert.match(faceDown, /翻面看答案/);
  assert.doesNotMatch(faceDown, /企业过去的交易形成的资源/, '未翻面不剧透背面');
  card._flip = true;
  const faceUp = S.renderFlashCard(card, 0, 0);
  assert.match(faceUp, /as-fc flipped/);
  assert.match(faceUp, /企业过去的交易形成的资源/);
  assert.match(faceUp, /data-as-rate="1"/);
  assert.match(faceUp, /data-as-rate="0"/);
  assert.match(faceUp, /记住了/);
  assert.match(faceUp, /没记住/);
  card._rate = { ok: false, attempt: '没记住', sync: '已同步：知屿 · kp-p1 掌握度 50% → 20%　｜　错题本 +1' };
  const rated = S.renderFlashCard(card, 0, 0);
  assert.doesNotMatch(rated, /data-as-rate=/, '自评后不再重复打分');
  assert.match(rated, /企业过去的交易形成的资源/);
  assert.match(rated, /错题本 \+1/);
});

test('接线：抽屉委托点击/提交/翻面/自评，结果对象挂状态、流式收尾保留 _out', () => {
  for (const token of [
    'renderQuizItem', 'renderFlashCard', 'inlineAnswerPick', 'inlineAnswerFill', 'inlineFlip', 'inlineRate', 'inlineRecord',
    'data-as-opt', 'data-as-fill', 'data-as-flip', 'data-as-rate', 'x._ans', 'x._rate', 'hit.x._flip = !hit.x._flip',
    "mark(c, pt, ok, attempt, mode, null)", "'single'", "'flash'", '记住了', '没记住',
    "t('已同步：知屿 · {kp} 掌握度 {delta}　｜　今日课业已更新',{kp,delta})", '错题本 +1', '示例课仅预览 · 不写入记录', '游客模式仅预览 · 不写入记录',
    '练习记录未写入', '正在写入记录…',
    "out.results.map((r, ri) => renderToolCard(r, ri))", 'think._out = out', 'think._out = {', 'delete think._out',
  ]) {
    assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  }
  const click = tutor.slice(tutor.indexOf("drawer.addEventListener('click'"), tutor.indexOf("drawer.addEventListener('submit'"));
  for (const token of ["closest('[data-as-opt]')", 'inlineAnswerPick(optBtn)', "closest('[data-as-flip]')", 'inlineFlip(flipBtn)', "closest('[data-as-rate]')", 'inlineRate(rateBtn)']) {
    assert.ok(click.includes(token), '点击委托缺少 ' + token);
  }
  const submit = tutor.slice(tutor.indexOf("drawer.addEventListener('submit'"), tutor.indexOf("window.addEventListener('hashchange'"));
  assert.ok(submit.includes("const fill = e.target.closest('[data-as-fill]')"), '提交委托先识别就地作答题');
  assert.ok(submit.includes('inlineAnswerFill(fill)'), '填空提交走就地作答');
  // 就地作答题不会误触发送消息：仅当不是 data-as-fill 时才读 #as-input
  assert.ok(submit.indexOf("closest('[data-as-fill]')") < submit.indexOf("querySelector('#as-input')"), '就地表单早于聊天发送处理');
  const css = pub('shell.css');
  for (const cls of ['.as-qbody', '.as-opts', '.as-opt', '.as-opt.right', '.as-opt.wrong', '.as-fill', '.as-fb-box', '.as-fb-sync', '.as-fc-acts', '.as-fc-btn', '.as-fc.flipped']) {
    assert.ok(css.includes(cls), 'shell.css 缺少 ' + cls);
  }
});
