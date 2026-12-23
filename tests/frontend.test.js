'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Practice helpers are pure functions; load them without a DOM and exercise them directly.
function loadPractice() {
  const context = { console };
  const source = fs.readFileSync(require.resolve('../public/practice.js'), 'utf8') +
    '\n;globalThis.__practice={formatOf,openTypes,questionsOf,cardOf,prepItem,pickForPoint,' +
    'questionWord,answerList,keyOf,normalizeAnswer};';
  vm.runInNewContext(source, context);
  return context.__practice;
}

test('question formats cover every supported type', () => {
  const p = loadPractice();
  assert.equal(p.formatOf({ type: 'single' }), 'choice');
  assert.equal(p.formatOf({ type: 'judge' }), 'choice');
  assert.equal(p.formatOf({ type: 'multi' }), 'multi');
  assert.equal(p.formatOf({ type: 'fill' }), 'fill');
  for (const type of ['term', 'short', 'essay', 'calc']) {
    assert.equal(p.formatOf({ type }), 'open', type);
    assert.equal(p.openTypes({ type }), true, type);
  }
});

test('legacy flat points and new structured points both produce practice items', () => {
  const p = loadPractice();
  const legacy = { title: '机会成本', blank: '机会成本是____的价值。', key: '被放弃', choices: ['被放弃', '已发生'],
    question: '什么是机会成本？', answer: '被放弃的最佳替代方案的价值。' };
  const legacyQuestions = p.questionsOf(legacy);
  assert.equal(legacyQuestions.length, 1);
  assert.equal(legacyQuestions[0].type, 'single');
  assert.equal(legacyQuestions[0].stem, legacy.blank);
  assert.equal(p.cardOf(legacy).front, legacy.question);

  const structured = {
    title: '机会成本',
    questions: [
      { id: 'q1', type: 'short', stem: '简述机会成本。', options: [], answer: '放弃的最佳替代方案的价值。', keyPoints: ['最佳替代方案'] },
      { id: 'q2', type: 'multi', stem: '下列说法正确的有？', options: ['甲', '乙', '丙'], answer: ['甲', '乙'], keyPoints: [] },
    ],
    flashcards: [{ front: '什么是机会成本？', back: '放弃的最佳替代方案的价值。' }],
  };
  assert.equal(p.questionsOf(structured).length, 2);
  const multi = p.pickForPoint(structured, 'mix');
  assert.equal(multi.format, 'multi');
  assert.deepEqual([...multi.choices].sort(), ['丙', '乙', '甲']);
  assert.equal(p.keyOf(multi), '甲、乙');
  const flash = p.pickForPoint(structured, 'flash');
  assert.equal(flash.format, 'flash');
  assert.equal(p.questionWord(flash), '什么是机会成本？');
  const openOnly = { questions: [structured.questions[0]] };
  assert.equal(p.pickForPoint(openOnly, 'mix').format, 'open');
});

test('answer normalization tolerates width and punctuation differences', () => {
  const p = loadPractice();
  assert.equal(p.normalizeAnswer(' 被放弃。 '), '被放弃');
  assert.equal(p.normalizeAnswer('ＡＢＣ'), p.normalizeAnswer('ABC'));
  assert.equal(p.normalizeAnswer('a b  c'), 'abc');
});
