/* 单机记物 · Service Worker
   目标：装到桌面 / 被第三方壳内嵌后，**断网也能打开并使用**。
   策略：
   - install 阶段把整套外壳（html/css/js/图标）一次性预缓存 → 首个联网打开后即具备离线能力
   - 导航（打开页面）：网络优先拿新版，断网/报错回退缓存
   - 带 ?v= 版本的静态资源：缓存优先（URL 随版本变化，天然不会串版本）
   - 无版本串的资源：网络优先，断网回退缓存
   改了网页代码后把 VERSION 加一，旧缓存自动清理。 */
const VERSION = 'danji-v22';
const CACHE = 'danji-' + VERSION;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/util.js',
  './js/db.js',
  './js/ui.js',
  './js/views.items.js',
  './js/views.wish.js',
  './js/views.theme.js',
  './js/views.manage.js',
  './js/views.stats.js',
  './js/webdav.js',
  './js/app.js',
  './js/native.js',
  './favicon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

/* 缓存键统一去掉查询串：index.html 里资源带 ?v=NNNN，预缓存的是不带串的地址，
   不加 ignoreSearch 会「预缓存了但永远命中不到」，断网就白屏。 */
const MATCH = { ignoreSearch: true };

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(ASSETS.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

function put(req, res) {
  if (res && res.status === 200 && (res.type === 'basic' || res.type === 'default')) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 外链不接管

  // 中转接口不接管：/api/dav/health 一旦被缓存，通道判断会永远停在旧结果上
  if (url.pathname.indexOf('/api/') === 0) return;

  // 1) 打开页面：网络优先，断网回退缓存的 index.html
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status >= 400) {
            return caches.match('./index.html', MATCH).then((r) => r || res);
          }
          return put(req, res);
        })
        .catch(() => caches.match(req, MATCH).then((r) => r || caches.match('./index.html', MATCH)))
    );
    return;
  }

  // 2) 带版本串的静态资源：缓存优先（URL 变了自然会重新下载，不会新旧混搭）
  if (/[?&]v=/.test(url.search)) {
    e.respondWith(
      caches.match(req, MATCH).then((hit) => hit || fetch(req).then((res) => put(req, res)))
    );
    return;
  }

  // 3) 其余资源：网络优先，断网回退缓存
  e.respondWith(
    fetch(req)
      .then((res) => put(req, res))
      .catch(() => caches.match(req, MATCH).then((hit) => hit || Response.error()))
  );
});
