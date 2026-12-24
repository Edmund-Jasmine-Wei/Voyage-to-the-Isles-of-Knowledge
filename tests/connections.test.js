const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const path = existsSync(join(__dirname, '../public/connections.js'))
  ? join(__dirname, '../public/connections.js') : join(__dirname, 'connections.js');
const { build } = require(path);

function verify(points, sources = []) {
  const graph = build({ points, sources });
  const { topics, edges } = graph;
  const ids = new Set(points.map(p => p.id));
  const order = topics.flatMap(t => t.ids);
  assert.deepEqual([...order].sort(), [...ids].sort());
  assert.equal(new Set(topics.map(t => t.id)).size, topics.length);
  const adj = new Map([...ids].map(id => [id, new Set()]));
  const positions = new Map(order.map((id, i) => [id, i]));
  for (const e of edges) {
    assert.ok(ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
    assert.ok(e.reason && ['prerequisite', 'mention', 'keyword', 'context'].includes(e.kind));
    adj.get(e.from).add(e.to);
    adj.get(e.to).add(e.from);
    if (e.kind === 'prerequisite' && !e.reason.includes('存在循环')) {
      assert.ok(positions.get(e.from) < positions.get(e.to), e.reason);
    }
  }
  for (const topic of topics) {
    assert.ok(topic.title && topic.summary && topic.ids.length > 0 && topic.ids.length <= 6);
    for (let i = 1; i < topic.ids.length; i++) {
      assert.ok(adj.get(topic.ids[i - 1]).has(topic.ids[i]), 'Each step should explain the connection to the next');
    }
  }
  return graph;
}

test('runs as a browser script with no module loader, network or Intl.Segmenter', () => {
  const context = { Intl: {} };
  vm.runInNewContext(readFileSync(path, 'utf8'), context);
  assert.equal(typeof context.SeaGraph.build, 'function');
  const { edges } = context.SeaGraph.build({ points: [
    { id: 'a', title: '极限' }, { id: 'b', title: '连续', body: '函数在一点处的极限' }
  ] });
  assert.equal(edges[0].kind, 'mention');
});

test('empty inputs and unrelated fragments stay separate, duplicate ids are ignored', () => {
  assert.deepEqual(build(), { topics: [], edges: [] });
  verify([]);
  const result = verify([{ id: 'p' }, { id: 'p' }, { id: 'q', title: '光合作用' }]);
  assert.equal(result.topics.length, 2);
  assert.equal(result.edges.length, 0);
});

test('explicit prerequisites take precedence across chapters, and the input is unchanged', () => {
  const points = [
    { id: 'c', title: '链式法则', section: '应用', prerequisites: ['b', 'b', 'c', 'missing'], quote: '求导数' },
    { id: 'b', title: '导数', section: '微分', prerequisites: ['a'] },
    { id: 'a', title: '函数极限', section: '基础' }
  ];
  const old = JSON.stringify(points);
  const result = verify(points);
  assert.deepEqual(result.topics.flatMap(t => t.ids), ['a', 'b', 'c']);
  assert.equal(result.edges.length, 2);
  assert.ok(result.edges.every(e => e.kind === 'prerequisite'));
  assert.equal(JSON.stringify(points), old);
  assert.deepEqual(build({ points }), result);
});

test('keeps both reciprocal prerequisites, marking just the edge that breaks the ordering', () => {
  const { edges } = verify([
    { id: 'a', title: '集合', prerequisites: ['b'] },
    { id: 'b', title: '映射', prerequisites: ['a'] },
    { id: 'c', title: '双射', prerequisites: ['a', 'b'] }
  ]);
  assert.equal(edges.length, 4);
  assert.equal(edges.filter(e => e.reason.includes('循环')).length, 1);
});

test('full bilingual reference wins over nested names, ambiguous aliases and substrings', () => {
  const { edges } = verify([
    { id: 'a', title: '左舷 · port' }, { id: 'b', title: '吃水 · draught' },
    { id: 'c', title: '水面以上高度 · air draught' },
    { id: 'd', title: '航运', quote: 'Transport AIR DRAUGHT 安全' },
    { id: 'e', title: '甲类（ABC）' }, { id: 'f', title: '乙类（ABC）' },
    { id: 'g', title: '验证', explanation: 'ABC 代表什么？' },
    { id: 'h', title: '首部', explanation: '面向船头，左舷在左侧。' }
  ]);
  const mentions = edges.filter(e => e.kind === 'mention');
  assert.deepEqual(mentions.map(e => [e.from, e.to]), [['c', 'd'], ['a', 'h']]);
  assert.match(mentions[0].reason, /摘录.*air draught/);
  assert.match(mentions[1].reason, /讲解.*左舷/);
});

test('links uncommon shared vocabulary and omits boilerplate', () => {
  const result = verify([
    { id: 'a', title: '短日照', quote: '植物花期受光周期和温度影响。' },
    { id: 'b', title: '长日照', quote: '光周期和温度会改变植物花期。' },
    { id: 'c', title: '举例', body: '内容 重点 讲解 知识点 方法 公式' },
    { id: 'd', title: '问题', body: '方法 公式 内容 重点 讲解 知识点' }
  ]);
  assert.equal(result.edges.length, 1);
  assert.equal(result.edges[0].kind, 'keyword');
  assert.match(result.edges[0].reason, /植物|花期|温度|周期/);
});

test('page and section context respects source identity and never implies prerequisites', () => {
  const { edges } = verify([
    { id: '1', sourceId: 's', section: '第一章', page: 0, title: '鼠标' },
    { id: '2', sourceId: 's', section: '第一章', page: 1, title: '键盘' },
    { id: '3', sourceId: 's', section: '第二章', page: 1, title: '显示器' },
    { id: '4', sourceId: 't', section: '第一章', page: 1, title: '电源' }
  ], [{ id: 's', pages: [{ label: '扉页' }, { label: '第二页' }] }]);
  assert.equal(edges.length, 2);
  assert.ok(edges.every(e => e.kind === 'context' && !e.reason.includes('前置')));
  assert.ok(edges.some(e => e.reason.includes('第一章')));
  assert.ok(edges.some(e => e.reason.includes('第二页')));
  assert.ok(edges.every(e => e.to !== '4' && e.from !== '4'));
});

test('balances long sections, even when the last batch would have a single fragment', () => {
  for (const size of [2, 6, 7, 13, 23, 55]) {
    const points = Array.from({ length: size }, (_, i) => ({
      id: String(i), title: '条目' + i, section: '同一章', sourceId: '讲义', page: Math.floor(i / 3)
    }));
    const { topics, edges } = verify(points);
    assert.equal(topics.length, Math.ceil(size / 6));
    assert.ok(topics.every(t => t.ids.length >= 2));
    assert.ok(edges.every(e => e.kind === 'context'));
  }
});

test('large courses keep a sparse graph and honor long prerequisite chains', () => {
  const points = Array.from({ length: 720 }, (_, i) => ({
    id: 'p' + i, title: '考点' + i, section: '章' + (i % 7), quote: '共有摘录 重点 资料 公式 方法',
    prerequisites: i ? ['p' + (i - 1)] : []
  })).reverse();
  const result = verify(points);
  assert.equal(result.edges.filter(e => e.kind === 'prerequisite').length, points.length - 1);
  assert.ok(result.edges.length < points.length * 3);
  assert.ok(result.topics.length < points.length / 3);
});
