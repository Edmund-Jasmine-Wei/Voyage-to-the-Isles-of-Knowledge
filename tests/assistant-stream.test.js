'use strict';
/* 学习助手：SSE 流式回答 + 多轮上下文契约：
   —— tutor.js 走 /api/ai/stream 逐段渲染（工具卡先落地，回答文字 onPartial 增量刷新）；
   —— 在线时规划与总结都带 history（最近 4 轮问题/工具/kp_ids/回答摘要）；
   —— 离线/模型失败时本地追问（再来几道/换一批/为什么）复用上一轮场景与考点，不伪造模型输出；
   —— 出题/闪卡支持 offset 轮换，「再来几道」不会原样复读。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pub = n => fs.readFileSync(path.join(__dirname, '../public/' + n), 'utf8');
const tutor = pub('tutor.js');

function sliceIndented(src, name) {
  const m = src.match(new RegExp('(?:async )?function ' + name + '\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n  \\}'));
  if (!m) throw new Error('tutor.js 缺少独立成段的函数 ' + name);
  return m[0];
}

test('流式接线：askStream 走 /api/ai/stream 解析 SSE，总结作答用流式、工具规划仍走 JSON', () => {
  // 第三轮首屏拆分：SSE 客户端在首屏常驻 ai-client.js，抽屉 tutor.js 通过 globalThis.aiAskStream 复用。
  const aiClient = pub('ai-client.js');
  for (const token of [
    "fetch('/api/ai/stream'", 'async function askStream(', "startsWith('data:')", "ev.delta", "ev.error", "failure",
    'globalThis.aiAskStream = askStream;'
  ]) {
    assert.ok(aiClient.includes(token), 'ai-client.js 缺少 ' + token);
  }
  for (const token of [
    'const ask = globalThis.aiAsk, askStream = globalThis.aiAskStream;',
    'askStream(ctx.target, system, payload, onDelta)',
    'onTools(results, note)', 'onPartial(text)', "think.querySelector('.as-answer')",
    '正在生成回答…', '模型回答未完成，已改用本地概要。'
  ]) {
    assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  }
  // 工具规划保持非流式 JSON（需要解析 tool_calls），不被误改成流式
  const plan = sliceIndented(tutor, 'askModelPlan');
  assert.ok(plan.includes('const reply = await ask(ctx.target, system, payload);'), 'askModelPlan 仍用一次性 JSON');
  assert.ok(!plan.includes('askStream'), 'askModelPlan 不应改成流式');
  const summary = sliceIndented(tutor, 'askModelSummary');
  assert.ok(summary.includes('askStream(ctx.target, system, payload, onDelta)'), '总结在有回调时走流式');
  assert.ok(summary.includes('ask(ctx.target, system, payload)'), '无回调时保留非流式入口');
});

test('多轮上下文：规划与总结都带 history（最近 4 轮问题/工具/kp_ids/回答摘要）', () => {
  assert.ok(tutor.includes('history: historyOf(ctx)'), 'payload 带 history');
  assert.ok((tutor.match(/history:\s*historyOf\(ctx\)/g) || []).length >= 2, '规划与总结两处都带 history');
  assert.ok(tutor.includes('history 是前几轮的问题'), '系统提示说明 history 用途');
  const ctx = {
    messages: [1, 2, 3, 4, 5].map(i => ({
      q: '问题' + i + '是什么',
      out: {
        intro: '回答' + i,
        results: [{ name: 'create_quiz', result: { items: [{ kp: 'kp-p' + i, id: 'p' + i }] } }]
      }
    }))
  };
  const S = vm.runInNewContext(
    [sliceIndented(tutor, 'resultKps'), sliceIndented(tutor, 'historyOf'), '({historyOf})'].join('\n'),
    { }
  );
  const hist = S.historyOf(ctx);
  assert.equal(hist.length, 4, '只带最近 4 轮');
  assert.equal(hist[0].question, '问题2是什么');
  assert.deepEqual([...hist[3].kp_ids], ['kp-p5']);
  assert.deepEqual([...hist[3].tools], ['create_quiz']);
  assert.equal(hist[3].answer, '回答5');
  assert.deepEqual([...S.historyOf({ messages: [] })], []);
});

test('追问识别：再来几道/换一批/继续归 more，为什么/怎么理解归 why，显式场景与普问题不误判', () => {
  const S = vm.runInNewContext([sliceIndented(tutor, 'followUpKind'), '({followUpKind})'].join('\n'), {});
  for (const q of ['再来几道', '换一批', '继续', '再来5道', '还有吗', '再出几道题']) {
    assert.equal(S.followUpKind(q, ''), 'more', q);
  }
  for (const q of ['为什么', '怎么理解', '详细说说', '然后呢']) {
    assert.equal(S.followUpKind(q, ''), 'why', q);
  }
  assert.equal(S.followUpKind('出几道题', ''), '', '普问题不误判为追问');
  assert.equal(S.followUpKind('再来几道', 'quiz'), '', '带场景提示不当作追问');
  assert.equal(S.followUpKind('为什么错题这么多', ''), 'why');
});

test('本地追问兜底：复用上一轮 kp_ids 并轮换 offset；why 转向原文出处', () => {
  const S = vm.runInNewContext(
    [sliceIndented(tutor, 'followUpPlan'), '({followUpPlan})'].join('\n'),
    { kpOf: x => x.kp || ('kp-' + x.id) }
  );
  const course = { points: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }] };
  const lastQuiz = { names: ['create_quiz'], kps: ['kp-p1', 'kp-p2'], query: '动量', offset: 0 };
  const more = S.followUpPlan(course, '再来几道', lastQuiz, 'more');
  assert.equal(more[0].name, 'create_quiz');
  assert.deepEqual([...more[0].args.kp_ids], ['kp-p1', 'kp-p2']);
  assert.equal(more[0].args.count, 3);
  assert.equal(more[0].args.offset, 1, '下一轮轮换偏移 +1');

  const five = S.followUpPlan(course, '再来5道', { ...lastQuiz, offset: 2 }, 'more');
  assert.equal(five[0].args.count, 5);
  assert.equal(five[0].args.offset, 3);

  const cn = S.followUpPlan(course, '再来两道', lastQuiz, 'more');
  assert.equal(cn[0].args.count, 2);

  const fc = S.followUpPlan(course, '换一批', { names: ['generate_flashcards'], kps: ['kp-p3'], offset: 0 }, 'more');
  assert.equal(fc[0].name, 'generate_flashcards');
  assert.equal(fc[0].args.count, 4);
  assert.equal(fc[0].args.offset, 1);

  const why = S.followUpPlan(course, '为什么', lastQuiz, 'why');
  assert.equal(why[0].name, 'search_source');
  assert.equal(why[0].args.kp_id, 'kp-p1');
  assert.equal(why[0].args.query, '动量');

  assert.equal(S.followUpPlan(course, '再来几道', null, 'more'), null, '无上一轮不硬猜');
  assert.equal(S.followUpPlan({ points: [] }, '再来几道', { names: ['create_plan'], kps: [] }, 'more'), null, '无考点可复用时交回普通计划');
});

test('工具轮换：rotateList 纯函数与出题/闪卡接入 offset', () => {
  const S = vm.runInNewContext([sliceIndented(tutor, 'rotateList'), '({rotateList})'].join('\n'), {});
  assert.deepEqual([...S.rotateList([1, 2, 3], 1)], [2, 3, 1]);
  assert.deepEqual([...S.rotateList([1, 2, 3], 4)], [2, 3, 1], '偏移取模');
  assert.deepEqual([...S.rotateList([1, 2, 3], 0)], [1, 2, 3]);
  assert.deepEqual([...S.rotateList([], 2)], []);
  const quiz = sliceIndented(tutor, 'toolQuiz');
  assert.ok(quiz.includes('pool = rotateList(pool, offset)'), '出题池按 offset 轮换');
  assert.ok(quiz.includes('rotateList((c.points || []).filter'), '补齐池同样轮换');
  assert.ok(sliceIndented(tutor, 'toolFlashcards').includes('rotateList(pool'), '闪卡池按 offset 轮换');
  const run = sliceIndented(tutor, 'runAssistant');
  assert.ok(run.includes('followUpPlan(ctx.course, q, ctx.last, kind)'), '本地兜底先尝试追问复用');
  assert.ok(run.includes('rememberTurn(ctx, q, results, offset)'), '每轮记住工具与考点');
  assert.ok(run.includes('ui.onTools(results, note)'), '工具结果先落地渲染再流式回答');
  // 清空对话/换课时追问上下文一并清掉
  assert.ok(tutor.includes('ctx.last = null;'), 'resetChat 清理 last');
  assert.ok((tutor.match(/last:null/g) || []).length >= 2, '新开抽屉/换课重置 last');
});
