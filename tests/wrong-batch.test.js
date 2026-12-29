'use strict';
// 功能体验：错题本批量重练（#wrong 列表勾选、同一门课约束、按所选考点直进错题重练练习室）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, 'public', name), 'utf8');

function fullApp() {
  const document = { documentElement: { dataset: {} }, querySelector: () => ({ addEventListener() {} }), addEventListener() {} };
  const context = vm.createContext({ document, crypto, matchMedia: () => ({ matches: false }) });
  const run = js => vm.runInContext(js, context);
  for (const name of ['samples.js', 'icons.js', 'core.js', 'views.js', 'workspace.js', 'tide.js']) run(read(name));
  run('let genJob;state=initial();window={};');
  run(read('zhujuan.js'));
  return run;
}

const seed = run => run(`state.courses=[
  {id:'r1',name:'真课甲',sample:null,cover:0,exam:'',goal:80,minutes:30,updated:1,sources:[],history:[],points:[
    {id:'p1',section:'一',title:'甲一',body:'x',blank:'题干一',answer:'答一',track:{ok:false,miss:2,last:dateKey(-2),next:dateKey(0)}},
    {id:'p2',section:'一',title:'甲二',body:'y',blank:'题干二',answer:'答二',track:{ok:false,miss:1,last:dateKey(-1),next:dateKey(1)}}]},
  {id:'r2',name:'真课乙',sample:null,cover:0,exam:'',goal:80,minutes:30,updated:1,sources:[],history:[],points:[
    {id:'p3',section:'二',title:'乙一',body:'z',blank:'题干三',answer:'答三',track:{ok:false,miss:1,last:dateKey(-3),next:dateKey(0)}}]}];`);

test('错题本列表渲染批量重练工具条：按钮初始禁用、状态区 aria-live 播报', () => {
  const run = fullApp();
  seed(run);
  const html = run('window.zhujuanView()');
  assert.match(html, /<div class="error-batch" id="errorBatch">/, '有错题时渲染批量操作条');
  assert.match(html, /id="errorBatchInfo"[^>]*aria-live="polite"[^>]*>勾选同一门课的错题/, '状态区可被读屏播报');
  assert.match(html, /id="errorPickAll"[^>]*disabled>全选本课</);
  assert.match(html, /id="errorPickClear"[^>]*disabled>清空选择</);
  assert.match(html, /id="errorBatchGo"[^>]*disabled>重练所选</);
  // 无错题时保持空态，不出现空的批量操作条
  run('state=initial();');
  assert.doesNotMatch(run('window.zhujuanView()'), /id="errorBatch"/);
});

test('批量重练接线：勾选同课限制、筛选剪枝、全选/清空与按所选考点进错题重练', () => {
  const zj = read('zhujuan.js');
  const css = read('zhujuan.css');
  const practice = read('practice.js');
  // 列表勾选框与可访问名称
  assert.match(zj, /<label class="error-item__pick"[\s\S]*?<input type="checkbox" data-pick="\$\{row\.index\}"\$\{checked \? " checked" : ""\}\$\{blocked \? " disabled" : ""\} aria-label="\$\{h\(pickLabel\)\}">/);
  assert.match(zj, /const blocked = !!pickCourse && pickCourse !== row\.c\.id;/);
  assert.match(zj, /一次重练只能选同一门课/, '被锁定的其他课程勾选框说明原因');
  // 取消已是唯一一门课的最后一个勾选时释放课程锁，允许改选别的课
  assert.match(zj, /if \(pickCourse === row\.c\.id && !picked\.size\) pickCourse = null;/);
  // 切换课程页签 / 清空筛选会清空批量选择；搜索与筛选会剪掉不可见项
  assert.match(zj, /activeCourse = button\.dataset\.filter;\s*picked\.clear\(\);\s*pickCourse = null;/);
  assert.match(zj, /function prunePicked\(visible\)/, '搜索剪枝：不保留被筛掉的选择');
  assert.match(zj, /pickAllBtn\.addEventListener\("click"[\s\S]*?const target = pickCourse \|\| \(activeCourse !== "all" \? activeCourse : null\);[\s\S]*?picked\.add\(row\.index\)/);
  assert.match(zj, /pickClearBtn\.addEventListener\("click"[\s\S]*?picked\.clear\(\);\s*pickCourse = null;/);
  // 发送前二次校验同一门课，不静默混课组卷
  assert.match(zj, /if \(!c \|\| chosen\.some\(\(row\) => row\.c\.id !== c\.id\)\) \{\s*notify\(`一次批量重练只能选同一门课的错题。`\);/);
  // 复核后仍按所选考点子集进 wrong 练习室（不是整课重练）
  assert.match(zj, /const ok = await launchStudy\(c, "wrong", null, chosen\.map\(\(row\) => row\.p\)\);/);
  assert.match(practice, /async function launchStudy\(c,mode,p,subset\)/);
  assert.match(practice, /const path=subset\|\|continuation\?\.scope;/, 'launchStudy 支持按考点子集组卷');
  // 组卷期间禁用按钮并如实显示进度，失败恢复可重试
  assert.match(zj, /pickGoBtn\.textContent = batchBusy \? t\("正在组卷…"\) : count \? t\("重练所选（\{n\}）", \{ n: count \}\) : t\("重练所选"\);/);
  assert.match(zj, /if \(!ok\) \{\s*batchBusy = false;\s*paintBatch\(visibleRows\(\)\);/);
  // 样式：选择框可见焦点、禁用虚线、移动端操作条铺满
  assert.match(css, /#zhujuan \.error-batch\s*\{/);
  assert.match(css, /#zhujuan \.error-item__pick input:checked \+ \.error-item__pickmark::after/);
  assert.match(css, /#zhujuan \.error-item__pick input:focus-visible \+ \.error-item__pickmark/);
  assert.match(css, /#zhujuan \.error-item__pick input:disabled \+ \.error-item__pickmark/);
  assert.match(css, /#zhujuan \.error-batch__go \{ flex: 1 1 auto; \}/);
});
