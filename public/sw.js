// 离线缓存（2026-12-10）：大陆访问 GitHub Pages 很慢，读过的东西留在读者浏览器里，第二次打开、到了现场没信号也能看。
// 只在生产构建里由 vite.config.ts 注入的小脚本注册；下面的版本号占位符在构建时换成真实版本号。
// 带哈希的脚本样式：缓存优先；照片、抠图、贴图、地形：先给缓存、后台再更新；页面：网络优先，3 秒没回来先给缓存里的同一页。
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const CACHE_PREFIX = `guanjin:${self.registration.scope}:`;
const CACHE_VERSION = `${CACHE_PREFIX}__BUILD_VERSION__:`;
const PHOTO_LIMIT = 400;
// 照片、抠图、贴图、地形几乎不变，又大，不跟着每次发布清掉（靠后台再验证更新）；页面和带哈希的脚本样式跟版本走
const PERSIST = ['photos', 'media'];
const cacheName = (kind) => (PERSIST.includes(kind) ? CACHE_PREFIX : CACHE_VERSION) + kind;
const NAVIGATION_TIMEOUT = 3000;
// 离线资料包（2026-12-16，src/building/offline.ts）：读者在建筑页点了“存下”，这一座要用的全部文件（清单在 offline.json）
// 存进单独的缓存 guanjin:<范围>:bundle:<建筑页 id>，不跟版本走、不按条数淘汰，读者自己删。
// 页面存的时候请求带 x-guanjin-bundle 头，这里不经手（免得再往普通缓存里存一份）。
const BUNDLE_PREFIX = `${CACHE_PREFIX}bundle:`;
let photoWrites = Promise.resolve();

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && !key.startsWith(CACHE_VERSION) && !key.startsWith(BUNDLE_PREFIX) && !PERSIST.some((kind) => key === CACHE_PREFIX + kind))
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

/** 在资料包里找；prefer 是建筑页 id，有这一座的资料包先找它（页面和它的脚本是同一版，没网时不会对不上） */
async function matchBundle(key, prefer) {
  const names = (await caches.keys()).filter((n) => n.startsWith(BUNDLE_PREFIX));
  if (prefer) names.sort((a, b) => (b === BUNDLE_PREFIX + prefer) - (a === BUNDLE_PREFIX + prefer));
  for (const name of names) {
    const hit = await (await caches.open(name)).match(key, { ignoreVary: true, ignoreSearch: true });
    if (hit) return hit;
  }
  return undefined;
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
  if (request.headers.has('range') || request.headers.has('x-guanjin-bundle')) return;

  const path = url.pathname.slice(SCOPE_PATH.length);
  let kind;
  if (request.mode === 'navigate') kind = 'pages';
  else if (path.startsWith('study/')) {
    // 长卷等大图随建筑资料包保存，不再往普通缓存重复写一份。
    event.respondWith(matchBundle(request).catch(() => undefined).then((hit) => hit ?? fetch(request)));
    return;
  }
  else if (/^assets\/.*-[\w-]{8}\.[^/]+$/.test(path)) kind = 'assets';
  else if (path.startsWith('photos/')) kind = 'photos';
  else if (/^(cutouts\/|textures\/|terrain\/|shapes\/|favicon\.svg$)/.test(path)) kind = 'media';
  // 遮蔽数据（src/model/ao.ts）和模型的顶点配套，模型一改就重烘：跟版本走，同一版里缓存优先
  else if (path.startsWith('ao/')) kind = 'ao';
  else return;

  // 查询串由页面自己读取。同一份 HTML 供不同建筑或模型模式共用。
  // 每座建筑自己的 building-<id>.html 只有页头和 building.html 不同，按同一份存取：没网时存过一座就都打得开
  const pageId = /(^|\/)building-([\w-]+?)(\.html)?$/.exec(path)?.[2];
  const key = kind === 'pages' ? url.origin + (pageId ? `${SCOPE_PATH}building.html` : url.pathname) : request;
  const cache = caches.open(cacheName(kind));
  // 地形解码失败后明确要求重读，不能把同一份异常缓存再次返回。成功后仍覆盖原缓存。
  const terrain = path.startsWith('terrain/');
  if (terrain && request.headers.has('x-guanjin-terrain-retry')) {
    const fresh = fetch(request);
    saveInBackground(event, cache, key, fresh, kind);
    event.respondWith(fresh);
    return;
  }
  // 页面：存了这一座资料包的，先用资料包里那一版（和它的脚本配套），再用普通缓存；其余先普通缓存、再资料包
  const id = kind !== 'pages' ? null : pageId ?? (/(^|\/)building\.html$/.test(path) ? url.searchParams.get('id') : null);
  // 同源静态地形没有按来源区分的版本。预加载和重试的 Origin 可能不同，离线时仍须读到同一张图。
  const own = () => cache.then((store) => store.match(key, { ignoreVary: terrain })).catch(() => undefined);
  const bundled = () => matchBundle(key, id).catch(() => undefined);
  const cached = id ? bundled().then((hit) => hit ?? own()) : own().then((hit) => hit ?? bundled());
  const network = kind === 'assets' || kind === 'ao'
    ? cached.then((hit) => hit ? undefined : fetch(request))
    : kind === 'pages' ? fetch(request) : fetch(request, { cache: 'no-cache' });

  saveInBackground(event, cache, key, network, kind);
  event.respondWith(kind === 'pages' ? networkFirst(network, cached) : cached.then((hit) => hit ?? network));
});
