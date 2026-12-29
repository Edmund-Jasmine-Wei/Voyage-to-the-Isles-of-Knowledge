'use strict';
/* 知屿/行海排版与操作可达性契约：
   —— 行海课程选择器可见（课程名 + 示例标注），不再是无字隐形下拉；
   —— 行海阅读列顺序：讲解 → 自适应出题卡/练习按钮 → 关联考点 → 说明，首屏即可看到练习入口（平板 2 列用显式 grid-row 保持图文并排）；
   —— 窄屏出题卡输入/选项/继续按钮放大到 40–44px 触控目标；弱关联与底部说明提亮；
   —— 知屿主标题不换行、课程选择器单行省略；手机宽度长考点名可两行显示（隐藏冗余迷你条），展开区「在行海查看」44px 触控。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pub = n => fs.readFileSync(path.join(__dirname, '../public/' + n), 'utf8');
const sea = pub('sea.js'), constellationCss = pub('constellation.css');
const atlas = pub('atlas.js'), atlasCss = pub('atlas.css');

test('行海阅读列渲染顺序：讲解 → 出题/练习动作 → 关联考点 → 说明', () => {
  const m = sea.match(/(?:async )?function seaReadingHTML\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m, 'sea.js 缺少独立成段的 seaReadingHTML');
  const bag = {
    seaAbbr: () => '',
    seaPad: n => String(n).padStart(2, '0'),
    ico: () => '<svg></svg>',
    h: v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    sourceOf: () => ({ name: '笔记', pages: [{ label: '第 1 页' }] }),
    seaRelations: () => '<button class="v-link">相关考点</button>',
    seaQuizHTML: () => '<div class="ai-q">出题卡</div>',
  };
  const S = vm.runInNewContext(m[0] + '\n({seaReadingHTML})', bag);
  const html = S.seaReadingHTML({ id: 'c1' }, [{ id: 'p1' }, { id: 'p2' }], [], new Map(),
    { id: 'p1', title: '资产', body: '资产的定义', section: '第一章', page: 0 }, 0);
  const at = s => html.indexOf(s);
  assert.ok(at('class="v-term"') >= 0 && at('class="v-action"') > at('class="v-term"'), '出题动作在讲解之后');
  assert.ok(at('class="v-relations"') > at('class="v-action"'), '关联考点退到出题动作之后');
  assert.ok(at('class="v-note"') > at('class="v-relations"'), '说明仍在最后');
  assert.match(html, /<div class="v-action"><div class="ai-q">出题卡<\/div>/);
  assert.match(html, /开始串联练习/);
  assert.match(html, /全组串讲/);
});

test('行海：课程选择器可见、CSS 栅格/触控/对比与顺序配套', () => {
  const view = sea.slice(sea.indexOf('function seaView('), sea.indexOf('// In-place selection'));
  assert.match(view, /<label class="v-course" title="\$\{h\(t\('切换课程'\)\)\}"><span>\$\{h\(c\.name\)\}\$\{c\.sample!=null\?` · \$\{h\(t\('示例'\)\)\}`:''\}<\/span>\$\{ico\('down',14\)\}<select id="choose-course"/,
    '课程名 + 下拉箭头 + 示例标注可见，select 仍覆在 label 上');
  for (const token of [
    '.v-course{gap:4px;font-size:13px;color:#b5c7df}',
    '.v-course span{min-width:0;max-width:min(34vw,260px);font-weight:600;color:#dfe9f6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.v-action{margin-top:2px}',
    '.v-note{font-size:12.5px;line-height:1.7;color:#8ea4bd;padding-top:14px;border-top:1px solid var(--rule);margin-top:auto}',
    '.v-link.weak{opacity:.8}',
    '.v-order{grid-row:1}',
    '.v-term{grid-column:1;grid-row:2}',
    '.v-action{grid-row:3;margin:0}',
    '.v-relations{grid-column:2;grid-row:2;padding:0;border-top:0}',
    '.v-note{grid-row:4}',
    '#voyager .aq-form input,#voyager .aq-form button{height:44px}',
    '#voyager .aq-opt button{min-height:44px;padding:10px 12px}',
    '#voyager .aq-next button{min-height:40px;padding:8px 12px}',
    '#voyager .aq-branch-form input,#voyager .aq-branch-form button{height:40px}',
    '.aq-q small{font-size:12px}',
  ]) {
    assert.ok(constellationCss.includes(token), 'constellation.css 缺少 ' + token);
  }
  assert.ok(!constellationCss.includes('.v-action{margin-top:auto}'), '出题动作不再被 margin-top:auto 推到底部');
});

test('知屿：标题不折行、课程选择器省略、展开状态在技术 ID 之前', () => {
  assert.ok(atlas.includes('q(\'#picker\').innerHTML=`<span class="c-name">${h(AE.courseLabel(course))}</span>${ico(\'down\',15)}<select'), 'picker 文本包进 .c-name 供单行省略');
  const meta = atlas.slice(atlas.indexOf('<div class="kp-meta">'), atlas.indexOf('<div class="ko-metrics"'));
  assert.ok(meta.indexOf('class="original kp-src"') < meta.indexOf('class="kp-state'), '出处在前');
  assert.ok(meta.indexOf('class="kp-state') < meta.indexOf('class="kp-id"'), '可读状态在技术 ID 之前');
  for (const token of [
    '.course{gap:19px;min-width:0}',
    '.course h1{flex:none;white-space:nowrap;font:900 clamp(32px,3vw,56px)/1.22 var(--serif);letter-spacing:.04em;-webkit-text-stroke:.8px}',
    '.course .c-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.course label>svg{flex:none}',
    '.kp-btn .k-bar{display:none}',
    '.kp-btn .k-name{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.folio .kp-sea{min-height:44px;padding:0 2px}',
    '.kp-btn{gap:8px}',
  ]) {
    assert.ok(atlasCss.includes(token), 'atlas.css 缺少 ' + token);
  }
  assert.ok(atlasCss.lastIndexOf('.folio .kp-sea{min-height:44px;padding:0 2px}') > atlasCss.indexOf('.folio .kp-sea{margin-left:auto'),
    '移动端 44px 触控规则必须晚于桌面基础规则才生效');
  assert.ok(!atlasCss.includes('.kp-btn .k-bar{width:42px}'), '旧窄屏迷你条规则已被隐藏规则取代');
});
