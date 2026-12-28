/* 知屿行舟 · 服务线程（PWA 地基 + 离线壳，offline-mode 组 2.4）
   策略：同源静态资源 network-first（先回网络、成功则顺手刷缓存；断网吃缓存）；
   导航请求断网回退缓存的壳 "/"——深链的路由在壳内用 hash 解析。
   /api/* 一律不碰——数据永远走实时服务，缓存它等于造假；离线数据快照在 IndexedDB zhiyu-offline（core.js）。
   缓存名随发版滚动（v3→v4），activate 清旧桶；滚动纪律见 deploy.md 发布七步。 */
const CACHE = 'zhiyu-static-v20';

// 安装期预缓存全清单：入口 + 首屏全部 CSS/JS + 登录页 + manifest + 壳图标，
// 以及 route-assets.js GROUPS 的全部按需组（js/css/shadowCss）与 auth.js/auth.css。
// 清单从 public/ 实际文件逐一核对（2026-12-26），换文件要同步这里并滚 CACHE 名。
const PRECACHE = [
  '/',
  // index.html 首屏样式（18）
  'style.css', 'shell.css', 'sea.css', 'imports.css', 'quiz.css', 'fragments.css', 'home.css',
  'constellation.css', 'folio.css', 'compass.css', 'prism.css', 'debate.css', 'route.css', 'tide.css',
  'boost.css', 'mobile.css', 'focus.css', 'theme-bridge.css',
  // index.html 首屏脚本 + 按需路由/助手脚本（全部静态脚本清单）
  'samples.js', 'engine.js', 'icons.js', 'core.js', 'ai-client.js', 'views.js', 'practice.js', 'compass.js', 'prism.js',
  'debate.js', 'route.js', 'tide.js', 'imports.js', 'tutor.js', 'transfer.js', 'generate.js', 'workspace.js',
  'connections.js', 'sea.js', 'fragments.js', 'constellation.js', 'folio.js', 'boost.js', 'weekly.js',
  'route-assets.js', 'app.js', 'focus.js',
  // 登录门（账户模式动态注入）
  'auth.css', 'auth.js',
  // 英文叠加词表（i18n-foundation D6）：仅 en 态由页面注入执行，但必须预缓存（spec 钉死）——
  // 离线快照态切英文时词表拿不到就静默回中文。口径：中文态=页面零注入零执行，装机期 SW 会后台
  // 预取这一份 ~15KB（「断网切英」的既定代价）。改语言文件必随本清单滚号。
  'lang/en.core.js',
  // 按需路由组 CSS（含 shadowCss 文件）
  'qingdeng.css', 'workbook.css', 'zhujuan.css', 'tidepost.css', 'hub.css', 'methods.css',
  'atlas.css', 'darkroom.css', 'practice-mix.css', 'practice-mock.css', 'practice-wrong.css',
  // 按需路由组 JS
  'qingdeng.js', 'workbook.js', 'zhujuan.js', 'tidepost.js', 'tidepost-pages.js', 'ae-kit.js',
  'atlas.js', 'darkroom.js', 'practice-templates.js', 'practice-room.js', 'methods.js', 'hub.js',
  // manifest 与壳图标（含书本封面、品牌图——壳页面直接引用）
  'manifest.webmanifest',
  'assets/favicon.png', 'assets/apple-touch-icon.png', 'assets/logo-mark.png', 'assets/logo.svg',
  'assets/book0.svg', 'assets/book1.svg', 'assets/book2.svg', 'assets/book3.svg',
  // 壳页面经 CSS/JS 直接引用的三张图（coast=首页英雄区背景、voyage=焦点卡背景、atlas-map=星图地图）：
  // 首访即断网时若不预缓存，壳能开但明显破相（对抗验收 FE-7）。
  'assets/coast.webp', 'assets/voyage.webp', 'assets/atlas-map.webp',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-192.png', 'assets/icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  // 单个文件缺失（半截部署、改名漏同步）不许把整个 install 拖死：逐条 add、逐条吞错。
  e.waitUntil(
    caches.open(CACHE)
      .then(store => Promise.all(PRECACHE.map(url => store.add(url).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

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
  // 探活端点直通不缓存（对抗验收 FE-6）：影子缓存会让断网后的补传前置探测吃到旧 200，
  // 「假 Wi-Fi 防空烧」与「旧后端保险丝」两道防线一起失效。core.js 侧同步用 cache:'no-store'。
  if (url.pathname === '/healthz') return;
  if (url.pathname.startsWith('/dl/')) return; // 发布物直连 Caddy file_server，支持 Range，不进 SW 缓存
  if (url.pathname === '/sw.js') return;
  if (e.request.mode === 'navigate') {
    // 断网打开首页或任意深链：导航回退缓存的壳；壳都没有才报错页。
    e.respondWith(fetch(e.request).catch(() => caches.match('/').then(hit => hit || Response.error())));
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then(reply => {
        if (reply && reply.ok && reply.type === 'basic') {
          const copy = reply.clone();
          caches.open(CACHE).then(store => store.put(e.request, copy));
        }
        return reply;
      })
      // 非导航 GET：网络失败回退缓存（影子缓存 + 预缓存清单共同兜住按需路由组）。
      .catch(() => caches.match(e.request).then(hit => hit || Response.error()))
  );
});
