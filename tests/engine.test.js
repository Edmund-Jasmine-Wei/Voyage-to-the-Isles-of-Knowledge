'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const engine = require('../public/engine.js');

function source(id, type, ...texts) {
  return { id, type, name: id + '.pdf', pages: texts.map((text, i) => ({ label: '第 ' + (i + 1) + ' 页', text })) };
}
function run(...inputs) {
  const original = JSON.stringify(inputs);
  const cards = engine.extract(inputs);
  assert.equal(JSON.stringify(inputs), original, 'extract() must not mutate input documents');
  assert.ok(cards.length <= 200);
  for (const [index, item] of cards.entries()) {
    for (const name of ['title', 'body', 'section', 'sourceId', 'quote', 'reason', 'question', 'answer', 'blank', 'key']) {
      assert.equal(typeof item[name], 'string', name);
      assert.ok(item[name].trim(), name);
    }
    assert.ok([1, 2, 3].includes(item.priority));
    if (index > 0) assert.ok(cards[index - 1].priority >= item.priority);
    const page = inputs.find(s => s.id === item.sourceId).pages[item.page];
    assert.ok(page.text.includes(item.quote), 'quote must be a literal substring of its cited page');
    assert.ok(item.blank.includes('____'));
    assert.ok(!item.blank.includes(item.key), item.blank);
    assert.ok(item.body.includes(item.key), item.key);
    assert.ok(Array.isArray(item.choices));
    if (item.choices.length) {
      assert.ok(item.choices.includes(item.key));
      assert.equal(new Set(item.choices).size, item.choices.length);
    }
  }
  return cards;
}

test('both browser and Node entry points work without a DOM or dependencies', () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/engine.js'), 'utf8'), context);
  const docs = [source('笔记', 'notes', '成本是生产产品所耗费的资源。')];
  assert.equal(typeof context.StudyEngine.extract, 'function');
  assert.equal(JSON.stringify(context.StudyEngine.extract(docs)), JSON.stringify(engine.extract(docs)));
  assert.deepEqual(engine.extract(null), []);
  assert.deepEqual(engine.extract([null, {}, { pages: [null, {}, { text: 42 }] }]), []);
});

test('Chinese definitions, Markdown, chapter tracking and exact citations across pages', () => {
  const cards = run(source('课堂笔记', 'notes',
    '# 第一章 数据结构\r\n① **栈**是只允许在一端插入和删除的线性表。\r\n- 队列：遵循先进先出规则的线性表。',
    '【重点】散列表是依据关键字直接访问记录的数据结构。\n以链式方式存储的线性表称为链表。'));
  assert.equal(cards.length, 4);
  assert.equal(cards[0].title, '散列表');
  assert.equal(cards[0].priority, 3);
  assert.equal(cards[0].page, 1);
  assert.ok(cards.every(c => c.section === '第一章 数据结构'));
  assert.deepEqual(new Set(cards.map(c => c.key)), new Set(['栈', '队列', '散列表', '链表']));
  for (const item of cards) assert.equal(item.blank.replaceAll('____', item.key), item.body);
});

test('close distractors come from other extracted terms and stay stable', () => {
  const input = source('经济学', 'notes', [
    '机会成本是被放弃的最佳替代方案的价值。',
    '沉没成本是已经产生且无法收回的成本。',
    '边际成本是增加一单位产量所引起的成本增量。',
    '固定成本是短期内不随产量变化的成本。'
  ].join('\n'));
  const cards = run(input);
  assert.deepEqual(engine.extract([input]), cards);
  assert.ok(cards.every(c => c.choices.length === 4 && c.choices.every(key => cards.some(k => k.key === key))));
  assert.deepEqual(run(source('概念', 'notes', input.pages[0].text.split('\n')[0]))[0].choices, []);
});

test('exclude synonyms with the same clue and avoid unrelated distractors across chapters', () => {
  const cards = run(source('词汇', 'notes',
    '# Chapter 1\ncargo 货物\nfreight 货物\nvessel 船舶\n# Chapter 2\norange 橙子\ncarrot 胡萝卜'));
  assert.equal(cards.length, 5);
  assert.deepEqual(cards.find(c => c.title === 'cargo').choices, []);
  assert.deepEqual(cards.find(c => c.title === 'orange').choices, []);
});

test('priority comes from source roles and duplicate evidence, not a claimed exam probability', () => {
  const fact = '条件概率指的是在事件 B 已经发生的条件下，事件 A 发生的概率。';
  const cards = run(source('笔记', 'notes', fact + '\n' + fact + '\n随机变量是从样本空间到实数的函数。'),
    source('讲义', 'slides', '第一章 概率论\n• ' + fact),
    source('复习范围', 'focus', '样本空间是由全部可能结果组成的集合。'));
  assert.equal(cards.length, 3);
  const evt = cards.find(c => c.title === '条件概率');
  assert.match(evt.reason, /2 份资料/);
  assert.equal(evt.key, '条件概率');
  assert.equal(evt.priority, 3);
  assert.equal(cards.find(c => c.title === '样本空间').priority, 3);
  assert.equal(cards.at(-1).priority, 2);
  assert.ok(cards.every(c => !/必考|%/.test(c.reason)));
});

test('mathematical and physical quantities retain notation, units and exact right side', () => {
  const rules = [
    ['牛顿第二定律：F = ma', 'ma'],
    ['动能公式 Ek=½mv²', '½mv²'],
    ['勾股定理：a²+b²=c²', 'c²'],
    ['热力学第一定律：ΔU = Q + W。', 'Q + W'],
    ['贝叶斯公式 P(A|B) = P(B|A)P(A)/P(B)', 'P(B|A)P(A)/P(B)'],
    ['重力加速度 g = 9.8 m/s²', '9.8 m/s²'],
    ['概率：P(A) = n(A)/n(S)，其中 n 表示事件数。', 'n(A)/n(S)']
  ];
  const cards = run(source('公式表', 'notes', rules.map(x => x[0]).join('\n')));
  assert.deepEqual(cards.map(c => c.key), rules.map(x => x[1]));
  for (const card of cards) {
    assert.equal(card.blank.replaceAll('____', card.key), card.body);
    assert.deepEqual(card.choices, []);
  }
});

test('English vocabulary, part-of-speech labels and English definitions', () => {
  const cards = run(source('词汇', 'notes', [
    'hypothesis n. 假说', 'resilient adj. 有韧性的', 'coherent\t连贯的', 'evidence — 证据',
    'Algorithm is a finite sequence of instructions to solve a problem.'
  ].join('\n')));
  assert.deepEqual(cards.map(c => c.key), ['hypothesis', 'resilient', 'coherent', 'evidence', 'Algorithm']);
  assert.equal(cards[1].answer, '有韧性的');
  assert.equal(cards[2].answer, '连贯的');
  assert.equal(cards[4].choices.length, 0);
});

test('bilingual terminology accepts either direction, IPA, and multiword phrases', () => {
  const cards = run(source('航海英语', 'slides', [
    '左舷 · port side', '右舷（starboard side）', '船首 bow',
    'stern /stɜːn/ n. 船尾；尾部', 'draught [drɑːft] n. 吃水', 'bill of lading — 提单'
  ].join('\n')));
  assert.deepEqual(cards.map(c => c.key), ['port side', 'starboard side', 'bow', 'stern', 'draught', 'bill of lading']);
  assert.deepEqual(cards.map(c => c.answer), ['左舷', '右舷', '船首', '船尾；尾部', '吃水', '提单']);
});

test('stand-alone emphasis is carried to the next facts without becoming a term', () => {
  const cards = run(source('笔记', 'notes', [
    '第 1 章  经济学导论', '高频考点：', '1. 需求价格弹性=需求量变化的百分比/价格变化的百分比',
    '2. 生产函数是反映投入与产出关系的函数。',
    '第 2 章 市场价格', '供给定律是其他条件不变时价格与供给量同向变动的规律。'
  ].join('\n')));
  assert.deepEqual(cards.map(c => c.priority), [3, 3, 2]);
  assert.equal(cards[0].key, '需求量变化的百分比/价格变化的百分比');
  assert.equal(cards[1].title, '生产函数');
  assert.equal(cards[2].section, '第 2 章 市场价格');
});

test('a highlighted term on its own line has one source with its explanation', () => {
  const cards = run(source('讲义', 'notes', '【重点】机会成本\n机会成本是做出选择时所放弃的最佳替代方案的价值。'));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].key, '机会成本');
  assert.equal(cards[0].priority, 3);
  assert.ok(cards[0].quote.includes('\n'));
});

test('slide headings, list boundaries and slide numbering', () => {
  const cards = run(source('课件', 'slides',
    '市场营销学\n市场三大要素：\n① 人口\n② 购买力\n③ 购买欲望',
    '基本概念\n• 生产要素分为土地、劳动、资本和企业家才能。\n• 队列的特点是先进先出。'));
  assert.equal(cards.length, 3);
  assert.equal(cards[0].section, '市场营销学');
  assert.equal(cards[0].key, '人口');
  assert.equal(cards[1].section, '基本概念');
  assert.equal(cards[1].key, '土地');
  assert.equal(cards[2].key, '先进先出');
});

test('answered exam questions reuse the provided key, no invented answer for missing ones', () => {
  const cards = run(source('往年卷', 'exam', [
    '1. 什么是机会成本？', '答：在多种选择中所放弃的最佳替代方案的价值。',
    '2. 栈的基本特性是（ ）。', 'A. 先进先出', 'B. 后进先出', 'C. 只能出', '答案：B',
    '3. 简述需求规律。', '4. 下列哪项是先进先出结构？', 'A. 栈', 'B. 队列'
  ].join('\r\n')));
  assert.equal(cards.length, 2);
  assert.ok(cards.every(c => c.priority === 3));
  assert.equal(cards[0].question, '什么是机会成本？');
  assert.ok(cards[0].key.length < cards[0].answer.length / 2);
  assert.equal(cards[1].key, '后进先出');
  assert.deepEqual(cards[1].choices, ['先进先出', '后进先出', '只能出']);
  assert.ok(!cards[1].question.includes('答案'));
});

test('paragraphs, line wrapping and Markdown tables yield anchored excerpts', () => {
  const cards = run(source('笔记', 'notes', [
    '需求定律是指在其他条件不变的情况下，某种商品的需求数量与该商品的价格',
    '之间存在反向变化的关系。',
    '当市场的需求超过供给时，价格会逐步上涨。市场均衡是供给量等于需求量的状态。'.repeat(30),
    '| 术语 | 含义 |', '| --- | --- |', '| 均衡价格 | 市场供求相等时的价格 |'
  ].join('\n')));
  assert.equal(cards.length, 4);
  assert.match(cards.find(c => c.title === '需求定律').quote, /\n/);
  assert.equal(cards.find(c => c.title === '均衡价格').key, '均衡价格');
  assert.ok(cards.some(c => c.priority === 1));
});

test('reject administrative metadata, bare headings, serial numbers and blank pages', () => {
  assert.deepEqual(run(source('页眉', 'notes', '', ' \n  ', [
    '第 1 页', '# 第一章 基本原理', '授课教师：某某某', '姓名：李老师', '1.', '●', '第 5 页 / 40',
    '考试时间：2026 年 12 月 18 日', '不考：第七章所有内容。', '目录', '谢谢大家！'
  ].join('\n'))), []);
});

test('limit is applied after ranking, retaining high-priority material at the end', () => {
  const lines = Array.from({ length: 260 }, (_, k) => '实验方案' + k + '：通过观测仪器测量液面高度。');
  const cards = run(source('笔记', 'notes', lines.join('\n')), source('重点', 'focus', '比热容是单位质量物质升高单位温度所需的热量。'));
  assert.equal(cards.length, 200);
  assert.equal(cards[0].sourceId, '重点');
});
