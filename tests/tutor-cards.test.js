'use strict';
/* 闪卡/课业卡闭环契约：
   —— 闪卡评「没记住」后就地展开原文/讲解（复用 renderInlineExplain，空考点如实兜底），
      评完（记住/没记住）都给「再来一张」；
   —— 「再来一张」复用多轮追问（generate_flashcards + offset+1、按「张」解析数量），
      无闪卡上下文时回落本地闪卡场景；
   —— 今日课业卡每项直接跳转行海练习（#sea/课程/考点），保留「写入今日课业」。 */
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

function cardEnv() {
  const PURE = ['inlinePoint', 'renderInlineExplain', 'renderFlashCard'];
  const code = PURE.map(n => sliceIndented(tutor, n)).join('\n') + '\n({' + PURE.join(',') + '})';
  return vm.runInNewContext(code, {
    h: v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    t: tStub,
    shortTitle: s => String(s || '').split(' · ')[0].slice(0, 22),
    dctx: {
      course: {
        points: [
          { id: 'p1', body: '资产的定义原文', explanation: '资产由过去交易形成。' },
          { id: 'p3', body: '' },
        ],
      },
    },
  });
}

test('闪卡「没记住」就地展开原文/讲解并给再来一张；记住了与未评不展开、不出现再来一张', () => {
  const S = cardEnv();
  const card = { kp: 'kp-p1', title: '资产 · 定义', front: '什么是资产？', back: '企业过去的交易形成的资源。', source: '笔记　第 1 页', id: 'p1' };
  const bare = S.renderFlashCard(card, 0, 0);
  assert.doesNotMatch(bare, /data-as-more/, '未评自评前不出现再来一张');
  assert.doesNotMatch(bare, /class="as-explain"/);

  card._flip = true;
  const faceUp = S.renderFlashCard(card, 0, 0);
  assert.doesNotMatch(faceUp, /data-as-more/, '翻面未自评不出现再来一张');
  assert.doesNotMatch(faceUp, /class="as-explain"/, '翻面未自评不展开讲解');

  card._rate = { ok: true, attempt: '记住了', sync: '已同步：知屿 · kp-p1 掌握度 17% → 40%　｜　今日课业已更新' };
  const okHtml = S.renderFlashCard(card, 0, 0);
  assert.match(okHtml, /data-as-more="card" data-r="0" data-i="0"/);
  assert.match(okHtml, /再来一张/);
  assert.match(okHtml, /✓ 记住了/);
  assert.doesNotMatch(okHtml, /class="as-explain"/, '记住了不需要展开讲解');

  card._rate = { ok: false, attempt: '没记住', sync: '已同步：知屿 · kp-p1 掌握度 40% → 18%　｜　错题本 +1' };
  const badHtml = S.renderFlashCard(card, 0, 0);
  assert.match(badHtml, /data-as-more="card" data-r="0" data-i="0"/);
  assert.match(badHtml, /再来一张/);
  assert.match(badHtml, /class="as-explain"/, '没记住后自动展开原文/讲解');
  assert.match(badHtml, /考点讲解 · 资产/);
  assert.match(badHtml, /资产由过去交易形成。/);
  assert.match(badHtml, /资产的定义原文/);
  assert.match(badHtml, /笔记　第 1 页/);
  assert.match(badHtml, /错题本 \+1/);

  const blank = { kp: 'kp-p3', title: '空考点', front: '空正面', back: '空背面', source: '笔记', id: 'p3', _flip: true, _rate: { ok: false, attempt: '没记住', sync: '已同步' } };
  const blankHtml = S.renderFlashCard(blank, 0, 0);
  assert.match(blankHtml, /这个考点暂无更多讲解，请对照原文出处核查。/, '空考点不编造讲解');
  assert.match(blankHtml, /再来一张/);
});

test('再来一张/再来一道路由：按卡片类型与上一轮上下文选择追问或回落本地场景', () => {
  const src = sliceIndented(tutor, 'inlineMore');
  const make = (last, busy = false) => {
    const calls = [];
    const S = vm.runInNewContext(src + '\n({inlineMore})', {
      dctx: { busy, last },
      dSubmit: (q, hint) => calls.push([q, hint]),
    });
    return { S, calls };
  };
  const cardBtn = { dataset: { asMore: 'card' } };
  const quizBtn = { dataset: {} };

  let env = make({ names: ['generate_flashcards'], kps: ['kp-p1'], offset: 0 });
  env.S.inlineMore(cardBtn);
  assert.deepEqual(env.calls, [['再来一张', '']], '闪卡上下文下点再来一张走多轮追问');

  env = make({ names: ['create_quiz'], kps: ['kp-p1'], offset: 0 });
  env.S.inlineMore(cardBtn);
  assert.deepEqual(env.calls, [['做成闪卡', 'fc']], '上一轮不是闪卡时回落本地闪卡场景');

  env = make({ names: ['create_quiz'], kps: ['kp-p1'], offset: 0 });
  env.S.inlineMore(quizBtn);
  assert.deepEqual(env.calls, [['再来一道', '']], '诊断题上下文仍走再来一道');

  env = make({ names: ['create_plan'], kps: [], offset: 0 });
  env.S.inlineMore(quizBtn);
  assert.deepEqual(env.calls, [['出几道题', 'quiz']]);

  env = make(null);
  env.S.inlineMore(quizBtn);
  assert.deepEqual(env.calls, [['出几道题', 'quiz']], '无上下文回落本地出题');

  env = make({ names: ['generate_flashcards'], kps: [], offset: 0 }, true);
  env.S.inlineMore(cardBtn);
  assert.equal(env.calls.length, 0, '忙碌时不重复提交');
});

test('本地追问「再来一张」：识别为 more 并按张数出 1 张闪卡、offset+1', () => {
  const S = vm.runInNewContext(
    [sliceIndented(tutor, 'followUpKind'), sliceIndented(tutor, 'followUpPlan'), '({followUpKind, followUpPlan})'].join('\n'),
    { kpOf: x => x.kp || ('kp-' + x.id) }
  );
  assert.equal(S.followUpKind('再来一张', ''), 'more');
  const course = { points: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }] };
  const last = { names: ['generate_flashcards'], kps: ['kp-p1', 'kp-p2'], offset: 0 };
  const one = S.followUpPlan(course, '再来一张', last, 'more');
  assert.equal(one[0].name, 'generate_flashcards');
  assert.deepEqual([...one[0].args.kp_ids], ['kp-p1', 'kp-p2']);
  assert.equal(one[0].args.count, 1, '一张就是一张');
  assert.equal(one[0].args.offset, 1);
  const many = S.followUpPlan(course, '换一批', last, 'more');
  assert.equal(many[0].args.count, 4, '未指定数量仍默认 4 张');
});

test('今日课业卡每项直接跳转对应行海练习，并保留写入课业按钮', () => {
  const S = vm.runInNewContext([sliceIndented(tutor, 'renderToolCard'), '({renderToolCard})'].join('\n'), {
    h: v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    t: tStub,
    shortTitle: s => String(s || '').split(' · ')[0].slice(0, 22),
  });
  const result = {
    name: 'create_plan',
    result: {
      courseId: 'c1', course: '基础会计', minutes: 30, writable: true, sample: false, ids: ['p1', 'p2'],
      plan: {
        n: 5, done: 2,
        top: [
          { kp: 'kp-p1', title: '资产 · 定义', section: '第一章', mastery: 17, ok: false, id: 'p1' },
          { kp: 'kp-p2', title: '负债', section: '第一章', mastery: 80, ok: true, id: 'p2' },
          { kp: 'kp-p3', title: '无编号考点', section: '第二章', mastery: 0, ok: false, id: '' },
        ],
      },
    },
  };
  const html = S.renderToolCard(result, 0);
  assert.match(html, /href="#sea\/c1\/p1"/, '今日课业第一项直接进行海该考点练习');
  assert.match(html, /href="#sea\/c1\/p2"/);
  assert.match(html, /href="#sea\/c1"/, '无考点编号时退回课程行海入口');
  assert.doesNotMatch(html, /href="#atlas\//, '不再绕知屿详情');
  assert.match(html, /去行海作答/);
  assert.match(html, /data-as-plan="c1"/);
  assert.match(html, /写入今日课业（2 项）/);
  assert.match(html, /打开复习计划 →/);
});

test('接线：闪卡再来一张与课业卡跳转的代码/文案在位', () => {
  for (const token of [
    'if (!rated.ok) why = renderInlineExplain(x);',
    'data-as-more="card"', '再来一张', '做成闪卡',
    "if (names.includes('generate_flashcards')) dSubmit('再来一张', '');",
    "else dSubmit('做成闪卡', 'fc');",
    "if (names.includes('create_quiz')) dSubmit('再来一道', '');",
    'match(/([1-5]|[一二两三四五])\\s*[道张]/)',
    'href="#sea/${h(cid)}${x.id ? \'/\' + h(x.id) : \'\'}"',
    '· 去行海作答',
  ]) {
    assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  }
});
