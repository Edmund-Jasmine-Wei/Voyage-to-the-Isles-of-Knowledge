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

test('exam cover, score lines and proctor instructions never compete with answered questions', () => {
  const input = source('往年试卷', 'exam', [
    '东海大学 2026—2027 学年第一学期期末考试试卷（A卷）', '考试科目：管理学原理', '命题教师：王老师',
    '适用专业：工商管理', '考试地点：南教学楼 301', '电子邮箱：demo@example.edu',
    '课件下载：https://example.edu/a?key=42', '一、单项选择题（每小题2分，共20分）',
    '注意事项：请将正确答案填写在答题卡上。', '本试卷共 8 页，满分 100 分。',
    '1. 栈的基本特性是（ ）。', 'A. 先进先出', 'B. 后进先出', '答案：B',
    '2. 管理幅度是指直接向主管汇报的下属人数。', '仅供学习交流，未经许可不得转载。',
    '关注公众号获取更多复习资料', '温馨提示：本页为模拟试题，请勿外传', '版权所有，侵权必究。'
  ].join('\r\n'));
  const cards = run(input);
  assert.deepEqual(cards.map(c => c.key), ['后进先出', '管理幅度']);
  assert.deepEqual(cards[0].choices, ['先进先出', '后进先出']);
});

test('layout debris, contact cards, TOC rows and bibliography do not create practice material', () => {
  const input = source('课件', 'slides',
    ['教 学 目 标：掌握本章节相关知识。', '主讲教师：李老师', '学院：信息工程学院',
      '课程代码：CS-023', '联系电话 010-12345678', '课程QQ群：12345678', '考核比例：平时成绩占30%',
      '上课时间：周三下午三点', '教材版本：第三版', '目 录', '概念与原理的应用 …………… 13',
      '知识的本质与起源 .......... 24', 'Page 3 of 22', '扫描下方二维码获取完整讲义', '感谢大家的聆听！'].join('\n'),
    ['| 授课教师 | 李老师 |', '| 邮箱 | example@university.edu |', '下载地址：https://example.com/download?id=299',
      '【参考文献】', '[1] 张三. 高等数学基础[M]. 北京：高等教育出版社，2021.',
      '资料来源：百度文库', 'Copyright © 2025 College of Science', '本课件仅供内部教学使用，请勿转载。'].join('\n'));
  assert.deepEqual(run(input), []);
});

test('exclude orphaned option/answer and scoring rows even outside a labelled exam', () => {
  assert.deepEqual(run(source('摘录', 'notes', [
    '二、多项选择题（本大题共5小题，每小题3分，共15分）', '得分：________ 评卷人：________',
    '1. 下列叙述中正确的是（ ）', 'A. 线性表一定是顺序存储', 'B. 栈和队列都是线性表',
    '请在密封线内填写姓名、班级和学号。', '参考答案：1.A 2.B 3.C 4.D',
    '每小题只有一个正确答案，多选、错选或不选均不得分。', '考试结束后，请将试卷和答题卡一并交回。'
  ].join('\n'))), []);
});

test('metadata is a boundary, not part of the neighbouring citation or a reason to lose real facts', () => {
  const cards = run(source('讲义', 'notes', [
    '课程负责人：', '数据结构是带有特定关系的数据元素的集合。',
    '电子邮箱是用于收发电子邮件的地址。', 'IP 地址是互联网协议中的地址标识。',
    '什么是考试效应？ 答：提取练习能增强记忆。',
    '班级管理是组织协调班级活动的过程。', '课件下载：https://example.edu/slide',
    '电子邮件（email）', '第一章 力学', '牛顿第二定律：F = ma'
  ].join('\n')));
  assert.deepEqual(new Set(cards.map(c=>c.key)), new Set(['数据结构', '电子邮箱', 'IP 地址', '提取练习能增强记忆', '班级管理', 'email', 'ma']));
  assert.ok(cards.every(c => !/课程负责人|课件下载/.test(c.quote)));
});

test('only unstructured recurring page furniture is removed, repeated definitions remain', () => {
  const first = '海风教育  学无止境 勇攀高峰';
  const last = '学而不厌  诲人不倦  与君共勉';
  const fact = '牛顿第一定律是惯性定律。';
  const cards = run(source('复习提纲', 'notes', first+'\n'+fact+'\n'+last, first+'\n'+fact+'\n动量是质量与速度的乘积。\n'+last));
  assert.deepEqual(cards.map(c => c.key), ['牛顿第一定律', '动量']);
});

test('exam instructions, isolated answer lists, slide covers and watermarks are not study content', () => {
  const docs = source('期末', 'exam',
    ['海城大学 信息工程学院', '2025-2026学年度第二学期', '微观经济学（上）期末复习资料',
      '2026年12月31日 星期四', '任课老师 李老师', '课程性质：专业基础课', '考场号：A101',
      '总评成绩=平时成绩×30%+期末成绩×70%', '上课地点 2号楼201室', '课后作业：完成教材第18页第1-5题。',
      '获取更多资料，请联系老师。', '本作品版权归原作者所有', '由扫描全能王扫描', '页脚：第1页，共2页'].join('\n'),
    ['考试时间为120分钟，卷面分值为100分。', '考生注意：', '考试时须携带校园卡和学生证。',
      '二、判断题（正确的打√，错误的打×）', '（共10小题，每小题2分，满分20分）',
      '每个小题有四个选项，其中只有一项符合题意。','选出一个正确答案，将字母填入括号内。',
      '请根据所给材料回答下列问题。', '下列说法正确的是（ ）。', 'A. 使用顺序存储', 'B. 随意存取',
      '参考答案：1.B 2.A 3.D', '说明：本答案仅供参考。','本题得分：根据答案酌情给分。',
      '命题人签字：任课老师','考试结束，请将试卷交给监考老师。'].join('\n'));
  assert.deepEqual(run(docs), []);
});

test('preserve an actual exam item with a score prefix, a fact after a footer, and subjects with metadata words', () => {
  const cards = run(source('专题', 'exam', [
    '一、单项选择题（每题3分）',
    '1.（3分）下列哪一项属于可变成本？', 'A. 固定租金', 'B. 原材料费用', '参考答案：B',
    '命题人：某某。机会成本是放弃的最佳替代方案的价值。',
    '考试效应是提取练习促进记忆的现象。', '著作权是作者对作品享有的权利。',
    '电话（telephone）', 'student 学生', 'email 电子邮件', '计算机网络是由多台计算机互联形成的系统。',
    '1. 根据题意计算总成绩。 答：略。'
  ].join('\n')));
  assert.deepEqual(new Set(cards.map(c=>c.key)),
    new Set(['原材料费用','机会成本','考试效应','著作权','telephone','student','email','计算机网络']));
  assert.ok(cards.every(c=>!c.quote.includes('命题人')));
});

test('unchecking a term removes generated distractors without editing authored question options', () => {
  const ctx = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/imports.js'), 'utf8'), ctx);
  const cards = run(source('笔记', 'notes', [
    '边际成本是增加一单位产量所引起的成本增量。', '固定成本是短期内不随产量变化的成本。',
    '沉没成本是已经产生且无法收回的成本。', '机会成本是被放弃的最佳替代方案的价值。',
    '哪项成本已经无法收回？ A. 固定成本 B. 沉没成本 答案：B'
  ].join('\n')));
  const keep = new Set(cards.map((c,i)=>c.key==='固定成本'?-1:i));
  const result = ctx.reviewedCards(cards,keep);
  assert.equal(result.length, 4);
  assert.deepEqual(result[0].choices, ['固定成本','沉没成本']);
  assert.ok(result.slice(1).every(c=>!c.choices.includes('固定成本') && c.choices.includes(c.key)));
  assert.equal(ctx.reviewedCards(cards,new Set()).length, 0);
});
