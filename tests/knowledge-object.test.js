'use strict';
/* 统一知识点对象（knowledge object）第一版契约：
   - core.js 派生共享字段：kp_id 稳定、掌握度随答题记录单调变化、关联计数兼容题库数组与旧扁平字段
   - 知屿考点行/展开区接线；行海自适应出题卡与回写；学习助手六个工具与无模型兜底
   - sw 滚号 v18 与新抽屉样式在位 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pub = n => fs.readFileSync(path.join(__dirname, '../public/' + n), 'utf8');

function sliceFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '\\([^)]*\\)\\{[\\s\\S]*?\\n\\}'));
  if (!m) throw new Error('缺少独立成段的纯函数 ' + name);
  return m[0];
}

const core = pub('core.js');
const koSrc = ['pointKpId', 'pointMastery', 'pointMasteryClass', 'pointCounts'].map(n => sliceFn(core, n)).join('\n');
const KO = vm.runInNewContext(koSrc + '\n({pointKpId,pointMastery,pointMasteryClass,pointCounts})');

test('kp_id：由持久 id 稳定派生、可读、跨模块同源', () => {
  const a = { id: '3f9a2c1b-77aa-4c9e-9d62-001122334455' };
  assert.equal(KO.pointKpId(a), 'kp-3f9a2c1b');
  assert.equal(KO.pointKpId({ ...a }), 'kp-3f9a2c1b');
  assert.equal(KO.pointKpId({ id: 'c83a5832d446e4176898ac7fa75821fc' }), 'kp-c83a5832');
  assert.equal(KO.pointKpId({}), 'kp-none');
  assert.match(KO.pointKpId(a), /^kp-[a-z0-9]+$/);
});

test('掌握度：未练=0；答对高于答错；连胜/正确率提高；边界 0-100', () => {
  assert.equal(KO.pointMastery({}), 0);
  assert.equal(KO.pointMastery({ track: { tries: 0 } }), 0);
  const wrong = KO.pointMastery({ track: { tries: 1, correct: 0, miss: 1, ok: false, streak: 0 } });
  const once = KO.pointMastery({ track: { tries: 1, correct: 1, miss: 0, ok: true, streak: 1 } });
  const twice = KO.pointMastery({ track: { tries: 2, correct: 2, miss: 0, ok: true, streak: 2 } });
  assert.ok(wrong >= 5 && wrong < 45, '首次答错应在低位但有基线：' + wrong);
  assert.ok(once >= 45 && once < 75, '首次答对应在中段：' + once);
  assert.ok(twice > once, '连续答对更高：' + twice + ' > ' + once);
  const mixed = KO.pointMastery({ track: { tries: 4, correct: 3, miss: 1, ok: true, streak: 2 } });
  assert.ok(mixed > once && mixed <= 100);
  const high = KO.pointMastery({ track: { tries: 20, correct: 20, miss: 0, ok: true, streak: 9 } });
  assert.ok(high <= 100 && high >= 90);
  assert.equal(KO.pointMasteryClass(70), '');
  assert.equal(KO.pointMasteryClass(69), 'mid');
  assert.equal(KO.pointMasteryClass(44), 'low');
});

test('关联计数：结构化题库取长度，旧扁平字段兜底为 1，错题取累计 miss', () => {
  const legacy = { blank: '甲是____。', key: '乙', question: '甲是什么？', answer: '乙', track: { miss: 2 } };
  assert.deepEqual({ ...KO.pointCounts(legacy) }, { questions: 1, cards: 1, wrong: 2 });
  const structured = {
    questions: [{}, {}, {}], flashcards: [{}, {}], blank: 'x', key: 'y', question: 'q', answer: 'a',
    track: { miss: 1 },
  };
  assert.deepEqual({ ...KO.pointCounts(structured) }, { questions: 3, cards: 2, wrong: 1 });
  assert.deepEqual({ ...KO.pointCounts({}) }, { questions: 0, cards: 0, wrong: 0 });
});

test('知屿接线：考点行掌握度条/百分数 + 展开区共享对象指标 + 在行海查看', () => {
  const atlas = pub('atlas.js');
  assert.match(atlas, /pointMastery\(/);
  assert.match(atlas, /pointKpId\(/);
  assert.match(atlas, /pointCounts\(/);
  assert.match(atlas, /class="k-bar"/);
  assert.match(atlas, /class="k-pct"/);
  assert.match(atlas, /aria-label="\$\{h\(t\('共享知识点指标'\)\)\}"/);
  for (const label of ['掌握度', '关联题目', '关联闪卡', '错题']) assert.ok(atlas.includes(label), '展开区指标 ' + label);
  assert.match(atlas, /class="kp-sea" href="#sea\//);
  assert.match(atlas, /ensurePointStudy\(course\.id,cur\.id\)/);
});

test('行海接线：本地出题兜底 + 回写 mark + 同步提示 + 分支提问复用 aiAsk', () => {
  const sea = pub('sea.js');
  const constellation = pub('constellation.js');
  for (const token of ['seaQuizHTML', 'seaQuizAnswer', 'seaQuizAdvance', 'seaQuizBranch', 'seaBranchAsk', 'aiAsk', "mark(v.c,v.p,ok,attempt,'single'", '掌握度', '错题本 +1', 'data-aq-opt', 'data-aq-form', 'data-aq-branch-form']) {
    assert.ok(sea.includes(token), 'sea.js 缺少 ' + token);
  }
  assert.match(constellation, /data-aq-opt/);
  assert.match(constellation, /data-aq-branch-form/);
  const css = pub('constellation.css');
  for (const cls of ['.ai-q', '.aq-fb', '.aq-opt', '.aq-sync', '.aq-branch']) assert.ok(css.includes(cls), '行海样式缺少 ' + cls);
});

test('行海本地出题：旧扁平考点产出填空题，带选项考点产出选择题', () => {
  const sea = pub('sea.js');
  const ctx = {
    h: s => String(s),
    questionsOf: p => {
      if (p.questions) return p.questions;
      if (p.blank && p.key) return [{ id: null, type: p.choices && p.choices.length ? 'single' : 'fill', stem: p.blank, answer: p.key, options: p.choices || [], explanation: '' }];
      return [];
    },
  };
  const code = ['seaAnswerText', 'seaBankQuestions', 'seaLocalQuestion'].map(n => sliceFn(sea, n)).join('\n') + '\n({seaLocalQuestion})';
  const S = vm.runInNewContext(code, ctx);
  const fill = S.seaLocalQuestion({ id: 'p1', blank: '甲是____。', key: '乙', choices: [] }, 1);
  assert.equal(fill.type, 'fill');
  assert.equal(fill.answer, '乙');
  assert.equal(fill.fromAI, false);
  const choice = S.seaLocalQuestion({ id: 'p2', blank: '甲是____。', key: '乙', choices: ['乙', '丙', '丁', '戊'] }, 1);
  assert.equal(choice.type, 'choice');
  assert.equal(choice.options.length, 4);
  assert.equal(S.seaLocalQuestion({ id: 'p3' }, 1), null);
});

test('学习助手：右侧抽屉 + 六个本地工具 + 无模型确定性兜底 + 免责声明保留', () => {
  const tutor = pub('tutor.js');
  for (const tool of ['search_kp', 'create_quiz', 'generate_flashcards', 'create_plan', 'get_wrong_book', 'search_source']) {
    assert.ok(tutor.includes(tool), '缺少工具 ' + tool);
  }
  for (const token of ['tutor-drawer', 'as-drawer', 'askModelPlan', 'localPlan', 'runTool', 'renderToolCard', 'renderTrace', "t('AI 可能出错，请对照原文核查。')"]) {
    assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  }
  // 第三轮拆分：AI 基础调用在首屏常驻 ai-client.js；抽屉通过全局别名复用。
  const aiClient = pub('ai-client.js');
  for (const token of ['globalThis.aiAsk = ask;', 'globalThis.aiAskStream = askStream;', 'globalThis.enrichPoint = async function enrichPoint(c, p) {']) {
    assert.ok(aiClient.includes(token), 'ai-client.js 缺少 ' + token);
  }
  assert.ok(tutor.includes('const ask = globalThis.aiAsk, askStream = globalThis.aiAskStream;'));
  const css = pub('shell.css');
  for (const cls of ['.as-drawer', '.as-status', '.as-chip', '.as-trace', '.as-card', '.as-form']) assert.ok(css.includes(cls), 'shell.css 缺少 ' + cls);
});

test('温故闪卡排序：错题对应闪卡优先，其余按掌握度从低到高', () => {
  const practice = pub('practice.js');
  const code = sliceFn(practice, 'flashPriority') + '\n({flashPriority})';
  const ctx = {
    missed: p => !!(p.track && p.track.ok === false),
    pointMastery: p => {
      const tr = p.track; const tries = Math.max(0, Number(tr && tr.tries) || 0);
      if (!tries) return 0;
      const correct = Math.min(tries, Math.max(0, Number(tr.correct) || 0));
      const ok = !!(tr && tr.ok === true);
      const streak = ok ? Math.min(3, Math.max(0, Number(tr.streak) || 0)) : 0;
      return Math.max(5, Math.min(100, Math.round((correct + streak * 0.5 + 0.8) / (tries + 2.8) * 100)));
    },
  };
  const S = vm.runInNewContext(code, ctx);
  const pts = [
    { id: 'ok-high', track: { tries: 4, correct: 4, miss: 0, ok: true, streak: 3 } },
    { id: 'new', },
    { id: 'wrong-low', track: { tries: 3, correct: 0, miss: 3, ok: false, streak: 0 } },
    { id: 'wrong-high', track: { tries: 2, correct: 1, miss: 1, ok: false, streak: 0 } },
  ];
  const order = S.flashPriority(pts).map(x => x.id);
  assert.equal(order[0], 'wrong-low');
  assert.ok(order.indexOf('wrong-high') < order.indexOf('new'));
  assert.ok(order.indexOf('new') < order.indexOf('ok-high'));
  assert.equal(order.length, pts.length);
  assert.match(practice, /flashPriority\(c\.points\)/);
  assert.match(practice, /if\(mode==='flash'&&!path\)pool=flashPriority\(pool\)/);
});

test('错题本绑定展示：朱卷勘误错题卡/列表与校记台面都带 kp_id 与掌握度', () => {
  const zj = pub('zhujuan.js');
  assert.match(zj, /data-kp="\$\{h\(kp\)\}"/);
  assert.match(zj, /class="error-card__kp"/);
  assert.match(zj, /pointKpId\(p\)/);
  assert.match(zj, /pointMastery\(p\)/);
  assert.match(zj, /pointKpId\(row\.p\)/);
  assert.match(zj, /pointKpId\(p\), p\.quote/);
  const wb = pub('workbook.js');
  assert.match(wb, /data-kp="\$\{h\(pointKpId\(x\.p\)\)\}"/);
  assert.match(wb, /pointKpId\(p\)/);
  assert.match(wb, /pointMastery\(p\)/);
  const wbCss = pub('workbook.css');
  void wbCss;
  assert.ok(pub('zhujuan.css').includes('.error-card__kp'));
});

test('学习助手今日课业落库：写入按钮走 /schedule 接口并同步 track.next', () => {
  const tutor = pub('tutor.js');
  for (const token of ['applyAssistantPlan', 'data-as-plan', "'/api/points/' + pt.id + '/schedule'", 'planWritable', 'ids:pending.map', 'pt.track = {...(pt.track || {}), next:day}', '已写入今日课业', '示例课仅预览 · 不写入计划']) {
    assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  }
  assert.match(tutor, /sample == null/);
});

test('sw 滚号 v20（静态资源改动后断网壳同步刷新）', () => {
  assert.match(pub('sw.js'), /const CACHE = 'zhiyu-static-v38'/);
});
