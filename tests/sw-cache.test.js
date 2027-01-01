'use strict';
/* 回访瞬时打开（SW 侧）契约：用最小 Service Worker 垫片在 vm 里真实执行 public/sw.js 的
   install / activate / fetch 监听器——
   —— 预缓存清单内的静态资源 cache-first（命中不发网络请求）；
   —— 导航仍 network-first；新壳 zhiyu-build ≠ 当前 CACHE 时进入发布窗口，静态资源退回网络且不混写旧桶；
   —— 断网时导航回退缓存壳 '/'，预缓存资源照常命中，未缓存资源返回错误响应；
   —— /api、/healthz、/sw.js、/dl/ 一律直通不进拦截；activate 清掉旧版本桶。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SW_SRC = fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8');
const ORIGIN = 'https://zhiyuxingzhou.online';
const BUILD = /const CACHE = '([^']+)';/.exec(SW_SRC)[1];

async function bootSw(opts = {}) {
  const state = {
    netVersion: 0,
    offline: false,
    files: new Map(opts.files || []),
    networkCalls: [],
    cacheStore: new Map(),
  };
  const mkRes = (body, o = {}) => {
    const ok = o.ok !== false, type = o.type || 'basic', status = o.status !== undefined ? o.status : (ok ? 200 : 0);
    return {
      ok, type, status, body: String(body),
      clone() { return mkRes(body, { ok, type, status }); },
      text: async () => String(body),
    };
  };
  const keyOf = req => {
    const raw = typeof req === 'string' ? req : req.url;
    const u = new URL(raw, ORIGIN + '/');
    u.hash = '';
    return u.href;
  };
  const makeCache = name => {
    if (!state.cacheStore.has(name)) state.cacheStore.set(name, new Map());
    const bucket = state.cacheStore.get(name);
    return {
      add(url) {
        return fetchImpl(keyOf(url)).then(r => {
          if (!r || !r.ok) throw new Error('bad response');
          bucket.set(keyOf(url), r);
        });
      },
      put(req, res) { bucket.set(keyOf(req), res); return Promise.resolve(); },
      match(req) { return Promise.resolve(bucket.get(keyOf(req))); },
    };
  };
  const caches = {
    open(name) { return Promise.resolve(makeCache(name)); },
    keys() { return Promise.resolve([...state.cacheStore.keys()]); },
    delete(name) { state.cacheStore.delete(name); return Promise.resolve(true); },
    match(req) {
      const key = keyOf(req);
      for (const bucket of state.cacheStore.values()) if (bucket.has(key)) return Promise.resolve(bucket.get(key));
      return Promise.resolve(undefined);
    },
  };
  const fetchImpl = async (url) => {
    const key = keyOf(url);
    const u = new URL(key);
    const p = u.pathname + u.search;
    if (state.offline) throw new TypeError('offline');
    state.networkCalls.push(p);
    const body = state.files.has(p) ? state.files.get(p) : state.files.has(u.pathname) ? state.files.get(u.pathname) : ('v' + state.netVersion + ':' + p);
    return mkRes(body);
  };
  const listeners = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener(name, fn) { listeners[name] = fn; },
    skipWaiting() { return Promise.resolve(); },
    clients: { claim() { return Promise.resolve(); } },
  };
  const context = { self, caches, fetch: fetchImpl, URL, Response: { error: () => mkRes('', { ok: false, type: 'error', status: 0 }) }, console,
    // SW 预缓存安装用 new Request(url, {cache:'reload'}) 绕过 HTTP 缓存；沙箱提供最小 Request 桩
    Request: class { constructor(input, init) { this.url = typeof input === 'string' ? new URL(input, ORIGIN + '/').href : input.url; this.cache = (init && init.cache) || 'default'; } } };
  vm.createContext(context);
  vm.runInContext(SW_SRC, context);
  // 旧版本桶：activate 必须把它清掉
  state.cacheStore.set('zhiyu-static-v20', new Map([[ORIGIN + '/old.js', mkRes('old')]]));
  let wait = null;
  listeners.install({ waitUntil(p) { wait = p; } });
  await wait;
  wait = null;
  listeners.activate({ waitUntil(p) { wait = p; } });
  await wait;
  state.networkCalls.length = 0;
  const dispatch = (p, o = {}) => {
    const req = { url: new URL(p, ORIGIN + '/').href, method: o.method || 'GET', mode: o.mode || 'cors' };
    let out = null;
    listeners.fetch({ request: req, respondWith(pr) { out = Promise.resolve(pr); } });
    return out;
  };
  return { state, dispatch, cache: key => makeCache(BUILD).match(key) };
}

test('SW 预缓存资源 cache-first：命中缓存零网络请求；非预缓存仍 network-first；API/探活直通', async () => {
  const sw = await bootSw();
  const core = await sw.dispatch('/core.js');
  assert.equal(await core.text(), 'v0:/core.js', '安装期已预缓存 core.js，回访直接吃缓存');
  assert.equal(sw.state.networkCalls.length, 0, '预缓存命中不得发网络请求');
  // 按需路由资源同样在预缓存清单内（懒加载也瞬时）
  const lazy = await sw.dispatch('/tutor.js');
  assert.equal(await lazy.text(), 'v0:/tutor.js');
  assert.equal(sw.state.networkCalls.length, 0);
  // 未列入预缓存的同源 GET：仍 network-first（成功影子缓存、下次仍回网络拿新内容）
  const e1 = await sw.dispatch('/extra.js');
  assert.equal(await e1.text(), 'v0:/extra.js');
  const e2 = await sw.dispatch('/extra.js');
  assert.equal(await e2.text(), 'v0:/extra.js');
  assert.equal(sw.state.networkCalls.filter(p => p === '/extra.js').length, 2, '非预缓存资源不得长期钉在旧缓存');
  // 直通面：不进 respondWith
  for (const p of ['/api/workspace?summary=1', '/api/auth/me', '/healthz', '/sw.js', '/dl/zhiyu-latest.apk']) {
    assert.equal(sw.dispatch(p), null, p + ' 必须直通不进 SW 拦截');
  }
  // POST 不拦截
  assert.equal(sw.dispatch('/core.js', { method: 'POST' }), null);
  // activate 清掉旧版本桶，只留当前桶
  assert.deepEqual([...sw.state.cacheStore.keys()], [BUILD], 'activate 必须清掉旧版本桶');
});

test('SW 导航 network-first + 发布窗口保护：新壳构建号不同则退回网络取新版且不混写旧桶', async () => {
  const sw = await bootSw();
  sw.state.files.set('/', `<!doctype html><meta name="zhiyu-build" content="${BUILD}">`);
  const nav = await sw.dispatch('/', { mode: 'navigate' });
  assert.match(await nav.text(), new RegExp(BUILD), '导航必须回网络拿最新壳');
  assert.equal(sw.state.networkCalls.filter(p => p === '/').length, 1);
  // 构建号与当前桶一致：预缓存资源继续 cache-first
  const hit = await sw.dispatch('/core.js');
  assert.equal(await hit.text(), 'v0:/core.js');
  assert.equal(sw.state.networkCalls.filter(p => p === '/core.js').length, 0);
  // 刚发布新版：旧 SW 导航拿到更新构建号的壳
  sw.state.netVersion = 1;
  sw.state.files.set('/', '<!doctype html><meta name="zhiyu-build" content="zhiyu-static-v99">');
  const nav2 = await sw.dispatch('/', { mode: 'navigate' });
  assert.match(await nav2.text(), /zhiyu-static-v99/);
  // 同轮加载的预缓存资源改走网络：不能拿新壳配旧缓存脚本
  const fresh = await sw.dispatch('/core.js');
  assert.equal(await fresh.text(), 'v1:/core.js', '发布窗口内必须直连网络取新版脚本');
  assert.equal(sw.state.networkCalls.filter(p => p === '/core.js').length, 1);
  // 也不把新版脚本混写进旧桶（旧桶随新 SW 激活整体淘汰）
  const cached = await sw.cache('/core.js');
  assert.equal(await cached.text(), 'v0:/core.js', '旧桶保持旧内容，不被新旧混写污染');
  // 发布窗口内新请求失败时仍可回退旧缓存（容量兜底不断服务）
  sw.state.offline = true;
  const fallback = await sw.dispatch('/core.js');
  assert.equal(await fallback.text(), 'v0:/core.js', '网络失败时回退缓存兜底');
});

test('SW 断网回退：导航回退缓存壳，预缓存资源照常命中，未缓存资源返回错误响应', async () => {
  const html = `<!doctype html><meta name="zhiyu-build" content="${BUILD}"><title>壳</title>`;
  const sw = await bootSw({ files: [['/', html]] });
  sw.state.offline = true;
  const nav = await sw.dispatch('/#course/c1', { mode: 'navigate' });
  assert.match(await nav.text(), /知屿行舟|壳/, '断网导航回退缓存壳');
  const core = await sw.dispatch('/core.js');
  assert.equal(await core.text(), 'v0:/core.js', '断网时预缓存资源仍命中（cache-first 不依赖网络）');
  const miss = await sw.dispatch('/never-cached.js');
  assert.equal(miss.ok, false, '未缓存资源断网返回错误响应');
  assert.equal(sw.state.networkCalls.length, 0, '断网时网络层失败不计入成功请求（cache-first 命中甚至不触网）');
});
