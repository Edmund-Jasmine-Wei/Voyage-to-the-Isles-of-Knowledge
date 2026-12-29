'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, 'public', name), 'utf8');

test('科学方法数据都有可核对的来源与步骤', () => {
  const sandbox = {};
  vm.runInNewContext(read('methods.js') + '\n;globalThis.__methods={METHOD_CATEGORIES,METHODS};', sandbox);
  const { METHODS, METHOD_CATEGORIES } = sandbox.__methods;
  const categories = new Set(METHOD_CATEGORIES.map(row => row[0]));
  assert.equal(METHOD_CATEGORIES[0][0], 'all');
  assert.ok(METHODS.length >= 6);
  const ids = new Set();
  for (const method of METHODS) {
    assert.ok(method.id && !ids.has(method.id));
    ids.add(method.id);
    assert.ok(categories.has(method.category));
    assert.ok(['strong', 'moderate', 'caution'].includes(method.tone));
    assert.ok(method.evidence && method.summary && method.note);
    assert.ok(Array.isArray(method.steps) && method.steps.length >= 2);
    assert.ok(Array.isArray(method.actions) && method.actions.length >= 1);
    assert.ok(Array.isArray(method.sources) && method.sources.length >= 1);
    for (const source of method.sources) {
      assert.ok(source.title && source.where);
      assert.match(source.url, /^https:\/\/doi\.org\//);
    }
  }
});

test('科学方法入口标为循证，研究链接可直接跳转', () => {
  // i18n 内页批：methods.js 渲染处已接 t()（zh 恒等直通 + 占位填充）；裸沙箱按 core.js t() 同款补恒等桩。
  const sandbox = {
    h: value => String(value),
    t: (s, vars) => {
      let out = String(s ?? '');
      if (vars) out = out.replace(/\{(\w+)\}/g, (m0, k) => Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m0);
      return out;
    },
  };
  vm.runInNewContext(read('methods.js') + '\n;globalThis.__links=methodLinksHtml();', sandbox);
  const html = sandbox.__links;
  assert.match(html, /有研究支持的学习方法/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.ok([...html.matchAll(/href="(https:\/\/doi\.org\/[^"]+)"/g)].length >= 5);
  assert.match(html, /提取练习/);
  assert.match(html, /间隔复习/);
  assert.doesNotMatch(html, /重读与划线当主方法/);
  const workspace = read('workspace.js');
  assert.match(workspace, /methods:'循证'/);
  assert.match(workspace, /methods:'科学方法'/);
  assert.match(workspace, /<nav aria-label="\$\{h\(t\('常用入口'\)\)\}">\$\{navLink\('home'\)\}\$\{navLink\('methods'\)\}<\/nav>/);
  assert.match(workspace, /\$\{\['course','sea','threads','shelf'\]\.map\(navLink\)\.join\(''\)\}/);
});

test('新功能入口接线：改标语、游客、科学方法、原文解读、移动样式', () => {
  const index = read('index.html');
  assert.match(index, /<link rel="stylesheet" href="mobile\.css">/);
  assert.doesNotMatch(index, /能被你辩护/);
  const auth = read('auth.js');
  assert.match(auth, /id="ag-guest"/);
  assert.match(auth, /先以游客身份体验/);
  assert.match(read('app.js'), /function startGuestMode\(/);
  assert.match(read('route-assets.js'), /methods:\{css:\['methods\.css'\],js:\['methods\.js'\]\}/);
  assert.match(read('core.js'), /source-reading/);
  assert.match(read('core.js'), /sourceCanAI/);
  assert.match(read('ai-client.js'), /aiInterpretSource/);
  assert.match(read('mobile.css'), /#foot\s*\{[\s\S]*?position:fixed/);
  assert.match(read('mobile.css'), /dialog:not\(\.compact\)\[open\]/);
  assert.match(read('workspace.js'), /科学方法/);
});

test('手机端改版：底栏直达晨岸与夜航独立页，样式与路由已接线', () => {
  const mobile = read('mobile.css');
  assert.match(mobile, /\.ah-bay\{min-height:auto/);
  assert.match(mobile, /\.guest-note\{display:flex/);
  assert.match(mobile, /\.ah-guide\{display:flex/);
  assert.doesNotMatch(mobile, /\.group-list \.group-item/);
  assert.doesNotMatch(mobile, /\.group-page \.modal-body/);
  assert.match(read('home.css'), /\.ah-guide\{display:none\}/);
  const hub = read('hub.css');
  assert.match(hub, /\.hub-page--day/);
  assert.match(hub, /\.hub-page--night/);
  assert.match(hub, /\.hub-hero--day/);
  assert.match(hub, /\.hub-hero--night/);
  assert.match(hub, /@media \(max-width:700px\)/);
  const hubJs = read('hub.js');
  assert.match(hubJs, /function learnHub\(/);
  assert.match(hubJs, /function reviewHub\(/);
  assert.match(hubJs, /function hubResumeHTML\(/);
  assert.match(hubJs, /function hubMount\(/);
  assert.match(read('route-assets.js'), /learn:\{css:\['hub\.css'\],js:\['hub\.js'\]\}/);
  assert.match(read('route-assets.js'), /review:\{css:\['hub\.css'\],js:\['hub\.js'\]\}/);
  const workspace = read('workspace.js');
  assert.match(workspace, /function mobileTab\(/);
  assert.doesNotMatch(workspace, /function groupNavHTML\(/);
  assert.match(workspace, /function homeGuide\(\)/);
  const app = read('app.js');
  assert.match(app, /page==='learn'\?learnHub\(\):page==='review'\?reviewHub\(\)/);
  assert.match(app, /if\(hubPage\)hubMount\(\);/);
  assert.match(app, /classList\.toggle\('hub-night-page',page==='review'\)/);
});
