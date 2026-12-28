'use strict';
/* 日期串 i18n（docs/i18n-roadmap.md 债务账 #9）：
   —— zh 态 shortDate / deadline 输出与旧实现逐字一致（含 urgent 标记）；
   —— en 态短日期用短月名（Dec 28），deadline 四条模板全部英文、不再拼出中文；
   —— 非法日期串原样回落不崩；与 en.core.js 的日期占位模板（{date}，{n} 次答题）衔接无中文。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = p => path.join(__dirname, '..', 'public', p);
const read = n => fs.readFileSync(PUB(n), 'utf8');
const CJK = /[\u4e00-\u9fff]/;

function coreApp(options = {}) {
  const node = () => ({
    innerHTML: '', textContent: '', className: '', open: false, scrollTop: 0, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    append() {}, addEventListener() {}, close() {}, showModal() {}, focus() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
  });
  const nodes = new Map();
  const querySelector = q => { if (!nodes.has(q)) nodes.set(q, node()); return nodes.get(q); };
  const store = options.prefs || {};
  const context = {
    console, nodes, crypto: require('node:crypto').webcrypto,
    fetch: async () => { throw new TypeError('fetch failed'); },
    document: {
      documentElement: { dataset: {} }, body: node(),
      querySelector, querySelectorAll: () => [], addEventListener() {}, createElement: node,
    },
    location: { protocol: 'http:', hostname: '127.0.0.1', hash: '#home' },
    history: { replaceState() {} },
    window: { scrollTo() {}, addEventListener() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
  };
  if (options.navigator) context.navigator = options.navigator;
  context.localStorage = {
    getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  vm.createContext(context);
  vm.runInContext(read('core.js'), context);
  return { run: js => vm.runInContext(js, context) };
}

function loadTable() {
  let table = null;
  const ctx = { registerLang: (c, t) => { if (c === 'en') table = Object.assign(table || {}, t); } };
  vm.createContext(ctx);
  vm.runInContext(read('lang/en.core.js'), ctx);
  return table;
}

test('zh 态：shortDate / deadline 与旧实现逐字一致', () => {
  const { run } = coreApp();
  assert.equal(run(`shortDate('2026-12-28')`), '12 月 28 日');
  assert.equal(run(`shortDate('2026-01-05')`), '1 月 5 日');
  assert.equal(run(`shortDate('')`), '未设置');
  assert.equal(run(`deadline({})`), '未设考期');
  assert.equal(run(`deadline({exam:dateKey(-1)})`), '考试已结束');
  assert.equal(run(`deadline({exam:dateKey(0)})`), '<b class="urgent">今天考试</b>');
  assert.equal(run(`deadline({exam:dateKey(2)})`), '<b class="urgent">临考 · 距考试 2 天</b>');
  assert.equal(run(`deadline({exam:dateKey(3)})`), '<b class="urgent">临考 · 距考试 3 天</b>');
  assert.equal(run(`deadline({exam:dateKey(4)})`), '距考试 4 天');
  assert.equal(run(`deadline({exam:dateKey(10)})`), '距考试 10 天');
});

test('en 态：短日期用短月名，deadline 四种状态与缺考期全部英文', () => {
  const en = coreApp({ prefs: { 'zhiyu.lang': 'en' } });
  en.run(read('lang/en.core.js'));
  assert.equal(en.run('lang()'), 'en');
  assert.equal(en.run(`shortDate('2026-12-28')`), 'Dec 28');
  assert.equal(en.run(`shortDate('2026-01-05')`), 'Jan 5');
  assert.equal(en.run(`shortDate('')`), 'Not set');
  const map = [
    [`deadline({})`, 'No exam date'],
    [`deadline({exam:dateKey(-1)})`, 'Exam has passed'],
    [`deadline({exam:dateKey(0)})`, '<b class="urgent">Exam today</b>'],
    [`deadline({exam:dateKey(2)})`, '<b class="urgent">Exam soon · 2 days to go</b>'],
    [`deadline({exam:dateKey(10)})`, '10 days until exam'],
  ];
  for (const [expr, want] of map) {
    const got = en.run(expr);
    assert.equal(got, want, expr);
    assert.ok(!CJK.test(got), 'en 输出不得残留中文：' + got);
  }
  // 非法日期串不崩、不吐中文，原样回落
  assert.equal(en.run(`shortDate('2026-13-40')`), '2026-13-40');
  assert.equal(en.run(`shortDate('bad')`), 'bad');
  // 与学习动态柱状图占位模板衔接：日期 + 次数
  assert.equal(en.run(`t('{date}，{n} 次答题',{date:shortDate('2026-12-28'),n:3})`), 'Dec 28, 3 answers');
  // 中文态仍不受 en 词表影响（即使表在场）
  const zh = coreApp({ prefs: { 'zhiyu.lang': 'zh' } });
  zh.run(read('lang/en.core.js'));
  assert.equal(zh.run(`shortDate('2026-12-28')`), '12 月 28 日');
  assert.equal(zh.run(`deadline({exam:dateKey(2)})`), '<b class="urgent">临考 · 距考试 2 天</b>');
});

test('词表与接线：日期串六条词条在位、占位对称，core.js 已提表', () => {
  const table = loadTable();
  const want = {
    '未设置': 'Not set',
    '未设考期': 'No exam date',
    '考试已结束': 'Exam has passed',
    '今天考试': 'Exam today',
    '临考 · 距考试 {n} 天': 'Exam soon · {n} days to go',
    '距考试 {n} 天': '{n} days until exam',
  };
  for (const [k, v] of Object.entries(want)) {
    assert.equal(table[k], v, '词条不符：' + k);
    assert.ok(!CJK.test(table[k]) && !/[<>]/.test(table[k]), '词条值必须纯英文：' + k);
    const kp = (k.match(/\{(\w+)\}/g) || []).sort().join();
    const vp = (v.match(/\{(\w+)\}/g) || []).sort().join();
    assert.equal(kp, vp, '占位符必须对称：' + k);
  }
  const core = read('core.js');
  for (const token of [
    'const monthShortEn=', "if(lang()==='en')return m>=1&&m<=12&&d>=1&&d<=31?monthShortEn[m-1]+' '+d:String(s)",
    "if(!c.exam)return t('未设考期')", "if(n<0)return t('考试已结束')",
    "return '<b class=\"urgent\">'+t('今天考试')+'</b>'",
    "return '<b class=\"urgent\">'+t('临考 · 距考试 {n} 天',{n})+'</b>'",
    "return t('距考试 {n} 天',{n})",
  ]) {
    assert.ok(core.includes(token), 'core.js 缺少 ' + token);
  }
});
