const CACHE_NAME = 'vitallite-v22';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/ime/pinyin-dict.json',
  '/food-data/manifest.json',
  '/food-data/search-index.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_ASSETS.map((url) =>
            cache.add(url).catch(() => {
              // 单资源预缓存失败不阻断安装
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;

  const url = new URL(req.url);
  if (url.pathname === '/download' || url.pathname.startsWith('/download/')) {
    return;
  }
  const isImmutableAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/ime/') ||
    (url.pathname.startsWith('/food-data/') && url.pathname !== '/food-data/manifest.json');

  if (isImmutableAsset) {
    // 静态构建包、离线词库与带版本号的分片数据：缓存优先，断网无缓存时尝试 ignoreSearch 匹配预缓存，仍缺失则返回 503
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req)
            .then((res) => {
              if (res.ok) {
                const copy = res.clone();
                caches.open(CACHE_NAME).then((c) => c.put(req, copy));
              }
              return res;
            })
            .catch(async () => {
              const fallback = await caches.match(req, { ignoreSearch: true });
              return fallback || new Response('', { status: 503, statusText: 'Offline' });
            })
      )
    );
    return;
  }

  // 页面导航与其余同源资源：网络优先，离线无缝回退缓存（SPA 导航回退 /index.html）
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return new Response('', { status: 503, statusText: 'Offline' });
      })
  );
});
