/* 知屿行舟 · 服务线程（PWA 地基）
   策略：同源静态资源 network-first（先回网络、成功则顺手刷缓存；断网吃缓存）。
   /api/* 一律不碰——数据永远走实时服务，缓存它等于造假。 */
const CACHE = 'zhiyu-static-v3';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;
  e.respondWith(
    fetch(e.request)
      .then(reply => {
        if (reply && reply.ok && reply.type === 'basic') {
          const copy = reply.clone();
          caches.open(CACHE).then(store => store.put(e.request, copy));
        }
        return reply;
      })
      .catch(() => caches.match(e.request).then(hit => hit || Response.error()))
  );
});
