/* 知屿行舟 · 服务线程（PWA 地基 + 离线壳，offline-mode 组 2.4）
   策略（回访瞬时打开）：
   —— 预缓存静态资源（PRECACHE 清单，随版本滚桶）cache-first：回访直接吃本机缓存、不再重下 JS/CSS/图；
   —— 导航请求仍 network-first（上线新版本首访立刻拿到新壳），断网回退缓存壳 "/"——深链在壳内用 hash 解析；
   —— 发布窗口保护：旧 SW 导航拿到的新 index.html 若带新 zhiyu-build（≠ 当前 CACHE），当次加载的静态资源
      改走 network-first，避免「新壳 + 旧缓存脚本」混搭；新 SW 激活后自带新桶、标志归零。
   —— 未列入 PRECACHE 的同源 GET 仍 network-first（成功顺手影子缓存、断网回退缓存）。
   /api/* 一律不碰——数据永远走实时服务，缓存它等于造假；离线数据快照在 IndexedDB zhiyu-offline（core.js）。
   缓存名随发版滚动（v3→…→v41：首屏第八轮——离线快照层（镜像成对读取/快照回灌/课程离线下载/SWR 后台刷新）从 core.js 拆出 offline.js 按需加载），activate 清旧桶；滚动纪律见 deploy.md 发布七步。 */
const CACHE = 'zhiyu-static-v43';

// 安装期预缓存全清单：入口 + 首屏全部 CSS/JS + 登录页 + manifest + 壳图标，
// 以及 route-assets.js GROUPS 的全部按需组（js/css/shadowCss）与 auth.js/auth.css。
// 清单从 public/ 实际文件逐一核对（2026-12-26），换文件要同步这里并滚 CACHE 名。
const PRECACHE = [
  '/',
  // 全站静态样式（18；首屏只直链其中 7 份，其余随路由懒加载，离线均预缓存）
  'style.css', 'shell.css', 'sea.css', 'imports.css', 'quiz.css', 'fragments.css', 'home.css',
  'constellation.css', 'folio.css', 'compass.css', 'prism.css', 'debate.css', 'route.css', 'tide.css',
  'boost.css', 'mobile.css', 'focus.css', 'theme-bridge.css',
  'hub.css', 'methods.css', 'darkroom.css', 'qingdeng.css', 'tidepost.css', 'workbook.css', 'zhujuan.css',,
  // index.html 首屏脚本 + 按需路由/助手脚本（全部静态脚本清单）
  'samples.js', 'engine.js', 'icons.js', 'core.js', 'offline.js', 'outbox.js', 'ai-client.js', 'views.js', 'practice.js', 'compass.js', 'prism.js',
  'debate.js', 'route.js', 'tide.js', 'imports.js', 'tutor.js', 'transfer.js', 'generate.js', 'workspace.js',
  'connections.js', 'sea.js', 'fragments.js', 'constellation.js', 'folio.js', 'boost.js', 'weekly.js',
  'route-assets.js', 'app.js', 'focus.js',
  // 主题页模块（按需加载，2027-01 补入预缓存清单）
  'ae-kit.js', 'hub.js', 'methods.js', 'darkroom.js', 'qingdeng.js', 'tidepost.js', 'workbook.js', 'zhujuan.js',
  // 登录门（账户模式动态注入）
  'auth.css', 'auth.js',
  // 英文叠加词表（i18n-foundation D6）：仅 en 态由页面注入执行，但必须预缓存（spec 钉死）——
  // 离线快照态切英文时词表拿不到就静默回中文。口径：中文态=页面零注入零执行，装机期 SW 会后台
  // 预取这一份 ~15KB（「断网切英」的既定代价）。改语言文件必随本清单滚号。
  // 内页批（P1d/P1e）词表按组全集：core 恒载 + 16 个路由/弹层组表（route-assets LANG_GROUPS 全覆盖）。
  'lang/en.core.js', 'lang/en.plan.js', 'lang/en.wrong.js', 'lang/en.shelf.js', 'lang/en.catalog.js',
  'lang/en.atlas.js', 'lang/en.darkroom.js', 'lang/en.sea.js', 'lang/en.methods.js', 'lang/en.study.js',
  'lang/en.hub.js', 'lang/en.weekly.js', 'lang/en.transfer.js', 'lang/en.tutor.js', 'lang/en.route.js',
  'lang/en.focus.js', 'lang/en.outbox.js',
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
  // 壳页面经 CSS/JS 直接引用的四张图（coast=首页英雄区背景、voyage=焦点卡背景、atlas-map=星图地图、court-bg=海难法庭实景背景）：
  // 首访即断网时若不预缓存，壳能开但明显破相（对抗验收 FE-7）。
  'assets/coast.webp', 'assets/voyage.webp', 'assets/atlas-map.webp', 'assets/court-bg.webp', 'assets/coast-960.webp', 'assets/coast-1440.webp',
  'assets/court-stance.webp', 'assets/court-pensive.webp', 'assets/court-proof.webp',
  'assets/court-smile.webp', 'assets/court-leviathan.webp',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-192.png', 'assets/icons/icon-maskable-512.png',
];

// 预缓存路径集合（去掉导航壳 '/'）：cache-first 只服务这张白名单里的静态资源，
// 其它同源 GET 仍走 network-first，避免把可变内容长期钉在旧缓存。
const PRECACHED = new Set(PRECACHE.filter(p => p !== '/').map(p => (p.charAt(0) === '/' ? p : '/' + p)));
// 发布窗口标志：导航回包里的 zhiyu-build 与当前 SW 的 CACHE 不一致 → 当次加载退回 network-first。
let shellStale = false;

function networkFirst(req) {
  // 发布窗口（shellStale）时强制绕过 HTTP 缓存：顶层 header 的 max-age 旧副本不得混入「新壳 + 新脚本」
  return fetch(req, shellStale ? { cache: 'reload' } : undefined)
    .then(reply => {
      if (reply && reply.ok && reply.type === 'basic' && !shellStale) {
        const copy = reply.clone();
        caches.open(CACHE).then(store => store.put(req, copy));
      }
      return reply;
    })
    // 网络失败回退缓存（影子缓存 + 预缓存清单共同兜住按需路由组）。
    .catch(() => caches.match(req).then(hit => hit || Response.error()));
}

async function handleNavigate(req) {
  try {
    const res = await fetch(req);
    // 读取新壳的构建号（res.clone 不消耗回给页面的响应体）；与当前桶不一致说明刚发新版，
    // 旧 SW 尚未被新版本替换，此后的静态资源一律直连网络取新版。
    try {
      const html = await res.clone().text();
      const m = /<meta\s+name="zhiyu-build"\s+content="([^"]+)"/i.exec(html);
      shellStale = !!(m && m[1] !== CACHE);
    } catch (err) {}
    return res;
  } catch (err) {
    // 断网打开首页或任意深链：导航回退缓存的壳；壳都没有才报错页。
    const hit = await caches.match('/');
    return hit || Response.error();
  }
}

self.addEventListener('install', e => {
  // 单个文件缺失（半截部署、改名漏同步）不许把整个 install 拖死：逐条 add、逐条吞错。
  e.waitUntil(
    caches.open(CACHE)
      // cache:'reload'：预缓存安装绕过 HTTP 缓存（发版后 1h 内的旧副本不再进入 SW 桶，版本零滞后）
      .then(store => Promise.all(PRECACHE.map(url => store.add(new Request(url, { cache: 'reload' })).catch(() => {}))))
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
    e.respondWith(handleNavigate(e.request));
    return;
  }
  // 预缓存静态资源 cache-first：回访/弱网零等待，且预缓存清单随 CACHE 版本整体滚动，不存在旧脚本残留。
  if (PRECACHED.has(url.pathname) && !shellStale) {
    e.respondWith(caches.match(url.pathname).then(hit => hit || networkFirst(e.request)));
    return;
  }
  e.respondWith(networkFirst(e.request));
});
