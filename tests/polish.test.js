'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');

function workspace(storage = {}) {
  const saved = new Map(Object.entries(storage));
  const localStorage = {
    getItem: key => (saved.has(key) ? saved.get(key) : null),
    setItem: (key, value) => saved.set(key, String(value)),
    removeItem: key => saved.delete(key),
  };
  const document = {
    documentElement: { dataset: {} },
    querySelector: () => ({ addEventListener() {} }),
    addEventListener() {},
  };
  const context = vm.createContext({ document, crypto, localStorage });
  const run = js => vm.runInContext(js, context);
  for (const name of ['samples', 'icons', 'core', 'views', 'workspace', 'connections', 'sea']) {
    run(fs.readFileSync(path.join(__dirname, '../public/' + name + '.js'), 'utf8'));
  }
  run('state=initial();let genJob;');
  return { run, saved };
}

test('界面偏好会从 localStorage 恢复', () => {
  const { run } = workspace({
    'zhiyu.view': 'list',
    'zhiyu.sort': 'exam',
    'zhiyu.period': '14',
  });
  assert.equal(run('ui.list'), true);
  assert.equal(run('ui.sort'), 'exam');
  assert.equal(run('ui.period'), 14);
});

test('invalid saved sort/period falls back safely', () => {
  const { run } = workspace({ 'zhiyu.sort': 'nonsense', 'zhiyu.period': '999' });
  assert.equal(run('ui.sort'), 'recent');
  assert.equal(run('ui.period'), 7);
});

test('recent courses are recorded in MRU order and used by the search empty state', () => {
  const { run, saved } = workspace();
  const ids = JSON.parse(JSON.stringify(run(`
    const a=state.courses[0], b=state.courses[1];
    rememberCourse(a); rememberCourse(b); rememberCourse(a);
    [a.id, b.id]
  `)));
  assert.deepEqual(JSON.parse(saved.get('zhiyu.recent')), ids);
  assert.deepEqual(JSON.parse(JSON.stringify(run('recentCourseIds()'))), ids);
  assert.deepEqual(JSON.parse(JSON.stringify(run('recentCourses().map(c=>c.id)'))), ids);
  assert.equal(saved.get('zhiyu.course'), ids[0]);
});

test('临时模式练习会保留在内存，不每题请求服务', async () => {
  const { run } = workspace();
  run("volatile=true; const p={}; const c={history:[]};");
  await run("mark(c,p,true,'','mix')");
  const track = JSON.parse(JSON.stringify(run('p.track')));
  assert.equal(track.ok, true);
  assert.equal(track.tries, 1);
  assert.equal(track.streak, 1);
  const history = JSON.parse(JSON.stringify(run('c.history')));
  assert.equal(history.length, 1);
  assert.equal(history[0].mode, 'mix');
  assert.equal(run('volatile'), true);
});

test('skip link and route focus hooks are wired', () => {
  const root = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(html, /class="skip-link"[^>]*data-do="skip-main"/);
  assert.match(app, /case 'skip-main':main\.focus\?\.\(\);window\.scrollTo\?\.\(0,0\);return;/);
  assert.match(app, /if\(scroll&&changed&&prior\.length\)main\.focus\?\.\(\{preventScroll:true\}\)/);
});

test('boot error banner offers a retry wired to the reload flow', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(app, /data-do="retry-boot">'\+h\(txt\('重试连接'\)\)\+'<\/button>/);
  assert.match(app, /case 'retry-boot':return retryBoot\(\)/);
  assert.match(app, /async function retryBoot\(\)/);
});
