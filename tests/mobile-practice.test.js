'use strict';
// 手机练习室体验：安全区、≥44px 触控区、吸底操作条、切题滚动揭示、专注浮条室内避让
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, 'public', name), 'utf8');

test('手机练习三室：顶部/底部安全区与练台头部压缩，首题操作区更早入屏', () => {
  const mix = read('practice-mix.css');
  const mock = read('practice-mock.css');
  const wrong = read('practice-wrong.css');
  for (const [name, css] of [['mix', mix], ['mock', mock], ['wrong', wrong]]) {
    assert.match(css, /env\(safe-area-inset-top,\s*0px\)/, name + ' 顶栏需避让刘海安全区');
    assert.match(css, /env\(safe-area-inset-bottom,\s*0px\)/, name + ' 底部/操作条需避让手势条安全区');
  }
  // 综合练习：手机端藏掉练台顶部小标题、主标题收小、收紧间距，腾出约 60px 给题目与操作区
  assert.match(mix, /\.console-kicker\{display:none\}/);
  assert.match(mix, /\.console h1\{font-size:30px\}/);
  assert.match(mix, /\.console\{padding:15px 18px 13px/);
  assert.match(mix, /\.gauge-box\{margin-top:10px;padding-top:10px\}/);
  // 补帆坞：手机端压紧页头与来源卡、票签吸附滑动并收窄到两签可并排
  assert.match(wrong, /\.hero h1\{font-size:38px;margin-top:5px\}/);
  assert.match(wrong, /\.hero-meta\{display:flex;flex-wrap:wrap;align-items:baseline/);
  assert.match(wrong, /\.ticket-rack\{[^}]*scroll-snap-type:x proximity/);
  assert.match(wrong, /\.repair-ticket\{flex:0 0 172px;padding:10px 11px;scroll-snap-align:start\}/);
});

test('手机练习三室：触控热区 ≥44px，交卷/下一题等主操作不被手指漏点', () => {
  const mix = read('practice-mix.css');
  const mock = read('practice-mock.css');
  const wrong = read('practice-wrong.css');
  assert.match(mix, /\.brand\{min-height:44px\}/);
  assert.match(mix, /\.exit\{display:inline-flex;align-items:center;min-height:44px/);
  assert.match(mock, /\.handin\{min-height:44px/);
  assert.match(mock, /\.qcell\{height:44px/);
  assert.match(mock, /\.flag\{min-height:44px/);
  assert.match(mock, /\.pnav button\{min-height:44px;min-width:60px/);
  assert.match(mock, /\.opt\{grid-template-columns:30px minmax\(0,1fr\);gap:11px;min-height:48px/);
  assert.match(wrong, /\.btn\{min-height:44px;padding:10px 16px;font-size:13px\}/);
  assert.match(wrong, /\.brand\{min-height:44px\}/);
  assert.match(wrong, /\.backlink\{display:inline-flex;align-items:center;min-height:44px/);
});

test('手机练习三室：提交/下一题/标记操作条吸底并带安全区，反馈与切题自动回到视口', () => {
  const mix = read('practice-mix.css');
  const mock = read('practice-mock.css');
  const wrong = read('practice-wrong.css');
  const pr = read('practice-room.js');
  assert.match(mix, /\.sheet-actions\{\s*position:sticky;bottom:0;z-index:5;[\s\S]*?env\(safe-area-inset-bottom,0px\)/);
  assert.match(mock, /\.pr-stage\{overflow-x:hidden;overflow-x:clip\}/, '限时测验用 clip 避免 overflow-x:hidden 让吸底失效');
  assert.match(mock, /\.paper-actions\{\s*position:sticky;bottom:0;z-index:4;[\s\S]*?env\(safe-area-inset-bottom,0px\)/);
  assert.match(wrong, /\.wo-actions\{\s*position:sticky;bottom:0;z-index:6;[\s\S]*?env\(safe-area-inset-bottom,0px\)/);
  // 吸顶栏下的滚动落点余量
  assert.match(mix, /\.q-stem\{[^}]*scroll-margin-top:calc\(78px \+ env\(safe-area-inset-top,0px\)\)/);
  assert.match(mock, /\.q-stem\{[^}]*scroll-margin-top:calc\(76px \+ env\(safe-area-inset-top,0px\)\)/);
  assert.match(wrong, /\.wo-title\{[^}]*scroll-margin-top:calc\(76px \+ env\(safe-area-inset-top,0px\)\)/);
  // 仅在窄屏滚动揭示，桌面保持原布局与滚动位置
  assert.match(pr, /function narrowScreen\(\)\{try\{return typeof matchMedia==='function'&&matchMedia\('\(max-width:940px\)'\)\.matches\}catch\{return false\}\}/);
  assert.match(pr, /function revealOnNarrow\(el,block\)\{\s*if\(!el\|\|!narrowScreen\(\)\)return;\s*try\{el\.scrollIntoView\(\{block:block\|\|'nearest',behavior:'auto'\}\)\}catch\{\}\s*\}/);
  assert.match(pr, /const fb=q\(sheet,'#feedback'\);if\(fb\)\{fb\.focus\(\);revealOnNarrow\(fb,'center'\);\}/, '综合练习交卷后反馈居中可见');
  assert.match(pr, /const stem=q\(sheet,'#qStem'\);if\(stem\)\{stem\.focus\(\{preventScroll:true\}\);revealOnNarrow\(stem,'nearest'\);\}/, '综合练习下一题题干回到视口');
  assert.match(pr, /const stem=q\(paperMain,'#paperStemArea'\);[\s\S]{0,80}revealOnNarrow\(stem,'nearest'\);/, '限时测验切题题干回到视口');
  assert.match(pr, /const fb=q\(workorder,'#woFeedback'\);if\(fb\)\{fb\.focus\(\{preventScroll:true\}\);revealOnNarrow\(fb,'center'\);\}/, '错题重练核对后反馈居中可见');
  assert.match(pr, /const title=q\(workorder,'#woTitle'\);if\(title\)\{title\.focus\(\{preventScroll:true\}\);revealOnNarrow\(title,'nearest'\);\}/, '错题重练下一张回标题');
  assert.match(pr, /const inp=q\(workorder,'#fillInput'\);if\(inp\)\{inp\.focus\(\{preventScroll:true\}\);revealOnNarrow\(inp,'nearest'\);\}/, '填空题聚焦输入框并回到视口');
});

test('专注模式悬浮竖条在手机练习室内隐藏，离开练习室后恢复', () => {
  const focus = read('focus.css');
  assert.match(focus, /@media \(max-width: 940px\) \{[\s\S]*?body:has\(#pr-room\) \.fx-entry-fixed \{ display: none; \}[\s\S]*?\}/);
  assert.match(focus, /手机练习室：右侧悬浮「专注模式」竖条会压住题目\/答题签\/交卷区/);
});
