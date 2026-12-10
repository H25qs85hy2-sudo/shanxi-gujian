// 离线缓存（2026-12-10）：大陆访问 GitHub Pages 很慢，读过的东西留在读者浏览器里，第二次打开、到了现场没信号也能看。
// 只在生产构建里由 vite.config.ts 注入的小脚本注册；下面的版本号占位符在构建时换成真实版本号。
// 带哈希的脚本样式：缓存优先；照片、贴图、地形：先给缓存、后台再更新；页面：网络优先，3 秒没回来先给缓存里的同一页。
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const CACHE_PREFIX = `guanjin:${self.registration.scope}:`;
const CACHE_VERSION = `${CACHE_PREFIX}__BUILD_VERSION__:`;
const PHOTO_LIMIT = 400;
// 照片、贴图、地形几乎不变，又大，不跟着每次发布清掉（靠后台再验证更新）；页面和带哈希的脚本样式跟版本走
const PERSIST = ['photos', 'media'];
const cacheName = (kind) => (PERSIST.includes(kind) ? CACHE_PREFIX : CACHE_VERSION) + kind;
const NAVIGATION_TIMEOUT = 3000;
let photoWrites = Promise.resolve();

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && !key.startsWith(CACHE_VERSION) && !PERSIST.some((kind) => key === CACHE_PREFIX + kind))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

function saveInBackground(event, cache, key, network, kind) {
  event.waitUntil(network.then(async (response) => {
    if (!response?.ok || response.status === 206 || response.redirected) return;
    if (kind === 'pages' && !response.headers.get('content-type')?.startsWith('text/html')) return;
    const copy = response.clone();
    const store = await cache;
    if (kind !== 'photos') {
      await store.put(key, copy);
      return;
    }

    // 逐次写入和裁剪，避免并发下载打乱淘汰顺序。
    const write = photoWrites.then(async () => {
      await store.put(key, copy);
      const keys = await store.keys();
      const overflow = keys.length - PHOTO_LIMIT;
      if (overflow > 0) await Promise.all(keys.slice(0, overflow).map((old) => store.delete(old)));
    });
    photoWrites = write.catch(() => {});
    await write;
  }).catch(() => {
    // 离线或缓存写不进去时，页面仍可使用已经拿到的响应。
  }));
}

async function networkFirst(network, cached) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(resolve, NAVIGATION_TIMEOUT); });
  try {
    const response = await Promise.race([network.catch(() => undefined), timeout]);
    // 超时且没缓存时继续等网络。离线且没缓存时让导航照常失败。
    return response ?? await cached ?? network;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;
  if (request.headers.has('range')) return;

  const path = url.pathname.slice(SCOPE_PATH.length);
  let kind;
  if (request.mode === 'navigate') kind = 'pages';
  else if (/^assets\/.*-[\w-]{8}\.[^/]+$/.test(path)) kind = 'assets';
  else if (path.startsWith('photos/')) kind = 'photos';
  else if (/^(textures\/|terrain\/|favicon\.svg$)/.test(path)) kind = 'media';
  else return;

  // 查询串由页面自己读取。同一份 HTML 供不同建筑或模型模式共用。
  const key = kind === 'pages' ? url.origin + url.pathname : request;
  const cache = caches.open(cacheName(kind));
  const cached = cache.then((store) => store.match(key)).catch(() => undefined);
  const network = kind === 'assets'
    ? cached.then((hit) => hit ? undefined : fetch(request))
    : kind === 'pages' ? fetch(request) : fetch(request, { cache: 'no-cache' });

  saveInBackground(event, cache, key, network, kind);
  event.respondWith(kind === 'pages' ? networkFirst(network, cached) : cached.then((hit) => hit ?? network));
});
