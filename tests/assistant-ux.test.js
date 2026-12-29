'use strict';
// 学习助手体验：回答复制、引用回跳考点/原文、快捷追问、手机全屏 + 桌面宽度/全屏记忆、清空中止在途回答
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const pub = n => fs.readFileSync(path.join(__dirname, '../public/' + n), 'utf8');
const tutor = pub('tutor.js');
const css = pub('shell.css');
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

test('回答复制：Clipboard API + execCommand 兜底，复制按钮只出现在最终回答上', () => {
  for (const token of [
    'data-as-copy', "navigator.clipboard.writeText(text)", "document.execCommand('copy')",
    "btn.textContent = ok ? t('已复制') : t('复制失败');", "复制失败，请长按回答文字手动复制。",
    'const msg = btn.closest(\'.as-msg.ai\');', "think._out = out;"
  ]) assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  const R = vm.runInNewContext([
    'const h = s => String(s == null ? "" : s);',
    'const shortTitle = x => String(x || "");',
    'function renderTrace(){ return ""; }',
    'function renderToolCard(){ return ""; }',
    sliceIndented(tutor, 'citationsOf'),
    sliceIndented(tutor, 'followUpsOf'),
    sliceIndented(tutor, 'renderAssistantMessage'),
    '({renderAssistantMessage})'
  ].join('\n'), { t: tStub });
  const out = {note:'', intro:'答案是 A', results:[{name:'search_kp', result:{courseId:'c1', rows:[{id:'p1', title:'标题一'}]}}]};
  const html = R.renderAssistantMessage(out);
  assert.ok(html.includes('data-as-copy'), '最终回答有复制按钮');
  assert.ok(html.includes('href="#atlas/c1/p1"') && html.includes('考点 · 标题一'), '最终回答带引用回跳');
  assert.ok(html.includes('data-as-quick'), '最终回答带快捷追问');
  const pending = R.renderAssistantMessage({...out, pending:true});
  assert.ok(!pending.includes('data-as-copy') && !pending.includes('data-as-quick') && !pending.includes('as-cite"'), '流式生成中不显示复制/快捷追问/引用');
});

test('引用回跳：考点/原文/错题/题目汇总、去重、最多 4 条且带课程 id', () => {
  const C = vm.runInNewContext([sliceIndented(tutor, 'citationsOf'), '({citationsOf})'].join('\n'), {shortTitle: x => String(x || ''), t: tStub});
  const cites = C.citationsOf([
    {name:'search_kp', result:{courseId:'c1', rows:[{id:'p1', title:'甲一'}, {id:'p2', title:'甲二'}, {id:'p3', title:'甲三'}]}},
    {name:'search_source', result:{courseId:'c1', hits:[{id:'p1', title:'甲一'}, {id:'p4', title:'甲四'}]}},
    {name:'get_wrong_book', result:{courseId:'c1', rows:[{id:'p5', title:'甲五'}]}},
    {name:'create_quiz', result:{courseId:'c1', items:[{id:'p1', title:'甲一'}]}},
    {name:'search_kp', result:{rows:[{id:'x', title:'无课程'}]}}
  ]);
  assert.deepEqual(Array.from(cites, x => x.href), ['#atlas/c1/p1', '#atlas/c1/p2', '#atlas/c1/p4', '#atlas/c1/p5'], '去重、保持顺序、最多 4 条、缺课程 id 跳过');
  assert.equal(cites[0].label, '考点 · 甲一');
  assert.equal(cites[2].label, '原文 · 甲四');
  assert.equal(cites[3].label, '错题 · 甲五');
  const quiz = C.citationsOf([{name:'create_quiz', result:{courseId:'c2', items:[{id:'k9', title:'题一'}]}}]);
  assert.equal(quiz[0].href, '#sea/c2/k9');
  assert.equal(quiz[0].label, '题目 · 题一');
  // 点击引用链接触发已有抽屉规则：路由链接自动关闭抽屉（切到知屿/行海）
  assert.ok(tutor.includes("if (e.target.closest('a[href^=\"#\"]')) setTimeout(closeDrawer, 0);"), '引用回跳后关闭抽屉');
});

test('快捷追问：按工具结果生成，不重复且最多 3 个', () => {
  const F = vm.runInNewContext([sliceIndented(tutor, 'followUpsOf'), '({followUpsOf})'].join('\n'), {t: tStub});
  assert.deepEqual(Array.from(F.followUpsOf({results:[{name:'create_quiz'}]}), x => x.q), ['再来几道', '详细说说']);
  assert.deepEqual(Array.from(F.followUpsOf({results:[{name:'generate_flashcards'}]}), x => x.q), ['再来几张', '详细说说']);
  assert.deepEqual(Array.from(F.followUpsOf({results:[{name:'search_kp'}, {name:'search_source'}]}), x => x.q), ['详细说说']);
  assert.deepEqual(Array.from(F.followUpsOf({results:[{name:'get_wrong_book'}]}), x => x.q), ['根据错题排今天的课业']);
  assert.deepEqual(Array.from(F.followUpsOf({results:[{name:'get_wrong_book'}, {name:'create_plan'}]}), x => x.q), ['把最弱的考点出几道题']);
  assert.equal(F.followUpsOf({results:[]}).length, 0);
  assert.ok(tutor.includes("const quickBtn = e.target.closest('[data-as-quick]');"), '快捷追问点击接线');
  assert.ok(tutor.includes("for (const b of chat.querySelectorAll('[data-as-quick]')) b.disabled = true;"), '在途时禁点旧快捷追问');
});

test('全屏与尺寸记忆：桌面可拖拽/键盘调宽并记住，手机强制全屏 + 安全区 + 触控区 ≥44px', () => {
  const S = vm.runInNewContext('const AS_W_MIN = 340, AS_W_MAX = 820;' + sliceIndented(tutor, 'clampDrawerWidth') + '({clampDrawerWidth})', {innerWidth: 1200});
  assert.equal(S.clampDrawerWidth(200), 340);
  assert.equal(S.clampDrawerWidth(2000), 820);
  assert.equal(S.clampDrawerWidth(520), 520);
  const narrow = vm.runInNewContext('const AS_W_MIN = 340, AS_W_MAX = 820;' + sliceIndented(tutor, 'clampDrawerWidth') + '({clampDrawerWidth})', {innerWidth: 600});
  assert.equal(narrow.clampDrawerWidth(700), 568, '窄桌面不超出视口');
  for (const token of [
    "prefGet('tutorW', '')", "prefSet('tutorW'", "prefSet('tutorFull'", "d.classList.toggle('as-full', full)",
    'data-as-size', 'data-as-grip', "grip.addEventListener('pointerdown', startResize)", "e.key !== 'ArrowLeft'", "e.key !== 'ArrowRight'",
    'resizeByKey(e.key === \'ArrowLeft\' ? 24 : -24)', 'applyDrawerPrefs(d)', 'd.style.setProperty(\'--as-w\'', 'lastOpener'
  ]) assert.ok(tutor.includes(token), 'tutor.js 缺少 ' + token);
  for (const token of [
    'width:min(var(--as-w,430px),100vw)', '.as-drawer.as-full{width:100vw', 'body.as-open{overflow:hidden}',
    '.as-grip{', '.as-size{', '.as-top-acts{', '.as-act{', '.as-cite{', '.as-quick{',
    '@media(max-width:520px){', 'height:100dvh', 'env(safe-area-inset-top,0px)', 'env(safe-area-inset-bottom,0px)',
    '.as-grip,.as-size{display:none}', '.as-close{width:44px;height:44px', '.as-form input{height:44px}', '.as-form button{height:44px',
    '.as-clear{min-height:44px;min-width:44px', '.as-row{min-height:44px', '.as-mini{display:inline-flex;align-items:center;justify-content:center;min-height:44px}',
    '.as-card-f a,.as-hit a,.as-linkbtn{display:inline-flex;align-items:center;min-height:44px}'
  ]) assert.ok(css.includes(token), 'shell.css 缺少 ' + token);
});

test('清空对话：中止在途回答并复位输入框，防止流式回来后污染已清空的对话', () => {
  const reset = sliceIndented(tutor, 'resetChat');
  assert.ok(reset.includes('ctx.turn = (ctx.turn || 0) + 1;'), '清空推进回合号');
  assert.ok(reset.includes('ctx.busy = false;'), '清空释放忙碌态');
  assert.ok(reset.includes('ctx.last = null;'), '清空重置追问上下文');
  assert.ok(reset.includes('chat.scrollTop = 0;'), '清空回到顶部');
  assert.ok(reset.includes('inp.focus({preventScroll:true})'), '清空后聚焦输入框');
  assert.ok(tutor.includes("aria-label=\"${h(t('清空当前对话'))}\""), '清空按钮 aria 经 t() 接线');
  assert.ok((tutor.match(/ctx\.turn !== turn/g) || []).length >= 4, '流式回调/结果/异常/finally 都检查回合号');
  assert.ok(tutor.includes('turn:0'), '新开抽屉初始化回合号');
});
