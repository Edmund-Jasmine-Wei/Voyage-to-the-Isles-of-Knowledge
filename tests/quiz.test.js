'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.join(__dirname, '../public/practice.js');
const source = fs.readFileSync(fs.existsSync(file) ? file : path.join(__dirname, 'practice.js'), 'utf8');

// All course data is synthetic. Keep time, dialogs and the review API local
// so the deadline can be tested without sleeping or touching a database.
function run() {
  let now = 0;
  let tick, onKey, yes;
  const input = {value: '', id: 'fill', focus() {}};
  const clock = {classList: {toggle() {}}};
  const ctx = {
    practice: null,
    main: {innerHTML: ''},
    modes: {mix: '综合练习', mock: '限时测验', blank: '挖空练习', type: '按题型练习'},
    window: {scrollTo() {}},
    document: {
      addEventListener(name, fn) { if (name === 'keydown') onKey = fn; },
      querySelector(selector) { return selector === '.quiz' || (selector === 'dialog[open]' && yes); }
    },
    Date: {now: () => now},
    setInterval(fn) { tick = fn; return fn; },
    clearInterval(fn) { if (tick === fn) tick = null; },
    advance(ms) { now += ms; tick?.(); },
    h: v => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'),
    ico: () => '',
    btn: (action, label, icon, cls, attrs) => '<button data-do="' + action + '" ' + (attrs || '') + '>' + label + '</button>',
    reference: () => '原文出处',
    progress: () => '',
    $(selector) { return ({'#fill': input, '#countdown': clock, '#yes': yes})[selector]; },
    $$: () => [],
    routes: [], notices: [], reviews: [],
    ranking: course => [...course.points],
    todayPlan: course => ({points: course.points}),
    missed: p => p.track?.ok === false,
    mark(...args) { ctx.reviews.push(args); },
    notify(msg) { ctx.notices.push(msg); },
    navigate(route) { ctx.routes.push(route); },
    confirmBox(title, text, callback) { yes = {callback}; },
    closeModal() { yes = null; },
    press(key, properties = {}) {
      let handled = false;
      onKey({key, target: {}, preventDefault: () => { handled = true; }, ...properties});
      return handled;
    }
  };
  vm.runInNewContext(source, ctx);
  return ctx;
}
function point(id) {
  return {id, questions: [{id: 'q' + id, type: 'single', stem: '请选择（ ）', answer: '甲', options: ['甲', '乙']}]};
}
function course(count) {
  return {id: 'demo', name: '示例', points: Array.from({length: count}, (_, i) => point(i + 1))};
}
function select(ctx, text) {
  const item = ctx.practice.items[ctx.practice.i];
  ctx.quizAction('answer', {i: item.choices.indexOf(text)});
}
function submit(ctx, answer) {
  select(ctx, answer);
  ctx.quizAction('submit');
}

test('行海按原顺序覆盖路径，错题重练后继续本组并可返回原路径', async () => {
  const t = run(), c = course(13), subset = c.points.slice(1).reverse();
  await t.launchStudy(c, 'mix', null, subset);
  t.practice.returnTo = 'sea/demo/13';
  assert.match(t.quizView(), /串联练习/);
  assert.equal(t.practice.items.length, 12);
  for (const p of subset) {
    assert.equal(t.practice.items[t.practice.i].p, p);
    submit(t, p.id === 5 ? '乙' : '甲');
    t.quizAction('next');
  }
  assert.match(t.main.innerHTML, /重练本轮错题/);
  t.quizAction('retry');
  assert.equal(t.practice.items.length, 1);
  assert.equal(t.practice.items[0].q.id, 'q5');
  assert.equal(t.practice.items[0].selected, undefined);
  submit(t, '甲');
  t.quizAction('next');
  assert.match(t.main.innerHTML, /再来一组/);
  await t.launchStudy(c, 'mix');
  assert.deepEqual(Array.from(t.practice.items, s => s.p), subset);
  t.quizAction('exit');
  assert.equal(t.routes.at(-1), 'sea/demo/13');
});

test('普通练习保留 10 题上限，今日复习覆盖全组，题型筛选保留题目 ID', async () => {
  const t = run(), c = course(12);
  await t.launchStudy(c, 'mix');
  assert.equal(t.practice.items.length, 10);
  await t.launchStudy(c, 'today');
  assert.equal(t.practice.items.length, 12);
  const q = {id: 'judge', type: 'judge', stem: '甲是甲', options: ['对', '错'], answer: '对'};
  c.points[0].questions.push(q);
  await t.launchTypeStudy(c, 'judge');
  assert.equal(t.practice.items.length, 1);
  submit(t, '错');
  t.quizAction('next');
  t.quizAction('retry');
  assert.equal(t.practice.items[0].q, q);
  submit(t, '对');
  assert.deepEqual(t.reviews.map(r => r.slice(2)), [[false, '错', 'type', 'judge'], [true, '对', 'wrong', 'judge']]);
  t.quizAction('exit');
  assert.equal(t.routes.at(-1), 'course/demo');
});

test('挖空不泄露选项，不修改题库，空答案会提示，重复提交只记一次', async () => {
  const t = run(), c = course(1), q = c.points[0].questions[0];
  const before = JSON.stringify(q);
  await t.launchStudy(c, 'blank');
  assert.equal(t.practice.items[0].format, 'fill');
  assert.match(t.quizView(), /id="fill"/);
  assert.doesNotMatch(t.quizView(), /甲|乙/);
  t.quizAction('submit');
  assert.equal(t.notices.length, 1);
  t.$('#fill').value = ' 甲， ';
  t.quizAction('submit');
  t.quizAction('submit');
  assert.equal(t.reviews.length, 1);
  assert.deepEqual(t.reviews[0].slice(2), [true, '甲，', 'blank', 'q1']);
  assert.equal(JSON.stringify(q), before);
  assert.match(t.main.innerHTML, /回答正确/);
  assert.equal(t.press('Enter'), true);
  assert.equal(t.practice.end, true);
});

test('无可用挖空、闪卡或题目时保留当前页面', async () => {
  const t = run(), c = course(1);
  c.points[0].questions[0].stem = '单选题';
  await t.launchStudy(c, 'blank');
  await t.launchStudy(c, 'flash');
  c.points[0].questions = [];
  await t.launchStudy(c, 'mix');
  assert.equal(t.notices.length, 3);
  assert.deepEqual(t.routes, []);
});

test('多选支持取消、顺序无关判分及跳过，不会把之前选择当成提交', async () => {
  const t = run(), c = course(1);
  const q = {id: 'm1', type: 'multi', stem: '选两项', options: ['甲', '乙', '丙'], answer: ['乙', '甲']};
  c.points[0].questions.push(q);
  await t.launchTypeStudy(c, 'multi');
  select(t, '乙');
  select(t, '乙');
  t.quizAction('submit');
  assert.equal(t.notices.length, 1);
  select(t, '丙');
  t.quizAction('skip');
  assert.deepEqual(t.reviews[0].slice(2), [false, '', 'type', 'm1']);
  t.quizAction('next');
  t.quizAction('retry');
  assert.equal(t.practice.items[0].picked, undefined);
  select(t, '甲');
  select(t, '乙');
  t.quizAction('submit');
  assert.equal(t.reviews[1][2], true);
  assert.deepEqual(q.answer, ['乙', '甲']);
});

test('闪卡和主观题看答案后才能自评，重练保留卡片，输出转义', async () => {
  const t = run(), c = course(1);
  c.points[0].flashcards = [{front: '<img src=x>', back: '<script>答案</script>'}];
  await t.launchStudy(c, 'flash');
  assert.doesNotMatch(t.quizView(), /<img|<script|&lt;script/);
  t.quizAction('knew');
  assert.equal(t.reviews.length, 0);
  assert.equal(t.press(' '), true);
  assert.match(t.main.innerHTML, /&lt;script&gt;答案/);
  assert.equal(t.press('ArrowLeft'), true);
  t.quizAction('retry');
  assert.equal(t.practice.items[0].flipped, undefined);
  assert.equal(t.practice.items[0].format, 'flash');
  t.quizAction('flip');
  t.press('ArrowRight');
  assert.deepEqual(t.reviews.map(r => r.slice(2)), [[false, '没记住', 'flash', null], [true, '记住了', 'wrong', null]]);
  c.points[0].questions.push({id: 'e1', type: 'essay', stem: '论述', answer: '说明', keyPoints: ['<b>要点</b>']});
  await t.launchTypeStudy(c, 'short');
  assert.doesNotMatch(t.quizView(), /说明/);
  t.quizAction('flip');
  assert.match(t.main.innerHTML, /&lt;b&gt;要点/);
  t.quizAction('knew');
  assert.deepEqual(t.reviews.at(-1).slice(2), [true, '答对了', 'type', 'e1']);
});

test('闪卡离场后才显示下一张，连续按键不重复评分，减弱动态效果时直接切换', async () => {
  const t = run(), c = course(2);
  c.points.forEach(p => { p.flashcards = [{front: '问题' + p.id, back: '答案' + p.id}]; });
  let finish;
  const card = {
    focus() {},
    animate() { return {finished: new Promise(resolve => { finish = resolve; })}; }
  };
  t.$ = selector => selector === '.quiz .q-flash' ? card : null;
  await t.launchStudy(c, 'flash');
  t.quizAction('flip');
  t.quizAction('forgot');
  t.quizAction('knew');
  assert.equal(t.reviews.length, 1);
  assert.match(t.main.innerHTML, /答案1/);
  assert.doesNotMatch(t.main.innerHTML, /问题2/);
  finish();
  await Promise.resolve();
  assert.match(t.main.innerHTML, /问题2/);
  t.window.matchMedia = query => ({matches: query.includes('prefers-reduced-motion')});
  t.quizAction('flip');
  t.quizAction('knew');
  assert.equal(t.practice.end, true);
  assert.equal(t.reviews.length, 2);
});

test('键盘选择和提交尊重文本输入、弹窗、组合键与原生按钮', async () => {
  const t = run();
  await t.launchStudy(course(1), 'mix');
  for (const key of ['isComposing', 'repeat', 'ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'defaultPrevented']) {
    assert.equal(t.press('a', {[key]: true}), false);
  }
  const input = {closest: selector => selector.includes('input')};
  const button = {dataset: {do: 'exit'}, closest: selector => selector.includes('button') ? button : selector === '.quiz'};
  assert.equal(t.press('Enter', {target: button}), false);
  assert.equal(t.press('1', {target: input}), false);
  t.confirmBox();
  assert.equal(t.press('a'), false);
  t.closeModal();
  assert.equal(t.practice.items[0].selected, undefined);
  assert.equal(t.press('A'), true);
  assert.equal(t.press('2'), true);
  assert.equal(t.practice.items[0].selected, t.practice.items[0].choices[1]);
  t.press('Enter');
  assert.equal(t.reviews.length, 1);
  t.press('Enter');
  assert.equal(t.practice.end, true);
  assert.equal(t.press('Enter'), false);
});

test('限时模式交卷前不显示客观题答案、写入记录，超时自动交卷且只保存一次', async () => {
  const t = run();
  await t.launchStudy(course(2), 'mock');
  assert.match(t.quizView(), /02:00/);
  submit(t, '甲');
  assert.equal(t.reviews.length, 0);
  assert.doesNotMatch(t.main.innerHTML, /正确答案|回答正确/);
  t.advance(119000);
  assert.equal(t.examTime(), '00:01');
  t.quizAction('exit');
  assert.ok(t.$('#yes'));
  t.advance(1000);
  assert.equal(t.$('#yes'), null);
  assert.ok(t.practice.end);
  assert.deepEqual(t.reviews.map(r => r.slice(2, 5)), [[true, '甲', 'mock'], [false, '', 'mock']]);
  t.advance(1000);
  t.quizAction('submit');
  t.finishExam();
  assert.equal(t.reviews.length, 2);
  assert.match(t.main.innerHTML, /未作答/);
});

test('限时模式确认退出不会保存，手动交卷完整保存', async () => {
  const t = run();
  await t.launchStudy(course(2), 'mock');
  t.quizView();
  submit(t, '甲');
  t.quizAction('exit');
  t.$('#yes').callback();
  t.advance(121000);
  assert.equal(t.routes.at(-1), 'course/demo');
  assert.equal(t.reviews.length, 0);
  await t.launchStudy(course(1), 'mock');
  submit(t, '甲');
  assert.equal(t.practice.end, true);
  assert.equal(t.reviews.length, 1);
});
