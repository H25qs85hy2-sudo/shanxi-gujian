// 离线资料包（2026-12-16，外部评估 P3“离线资料包”）：建筑页上点一下，把这一座到现场要看的全部存进本机——
// 这一页、它的脚本样式字体、这一座的数据、模型页（没有模型的是屋顶变形器的示意 3D）和贴图、这个单位的全部照片。
// 清单是构建时生成的 offline.json（vite.config.ts 的 offlineManifest），存在单独的缓存里（public/sw.js 的 BUNDLE_PREFIX），
// 不随网站发布清掉，也不按条数淘汰；读者自己删。网站更新后再打开这一页（有网时），后台把资料包换成新版。

interface Manifest {
  version: string;
  bundles: Record<string, { urls: string[]; bytes: number }>;
}
export interface BundleState {
  /** 浏览器或开发预览存不了 */
  unsupported?: boolean;
  saved: boolean;
  /** 存的是旧版（网站后来更新过） */
  stale?: boolean;
  bytes: number;
  savedAt?: number;
  /** 资料包里有几张照片（每张存大、中、小三种） */
  photos: number;
}

const META = '__bundle-meta';
const HEADERS = { 'x-guanjin-bundle': '1' };
let manifest: Promise<Manifest | null> | null = null;

// 成功的清单可以复用。超时、请求失败或当前页缺项时，允许同页再次请求。
async function getManifest(id: string) {
  const request = manifest ??= fetch(new URL('offline.json', location.href), {
    cache: 'no-cache', headers: HEADERS, signal: AbortSignal.timeout?.(12000),
  }).then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null)).catch(() => null);
  const m = await request;
  const entry = m?.bundles?.[id];
  if (m?.version && entry && Array.isArray(entry.urls) && entry.urls.length && entry.bytes > 0) return m;
  if (manifest === request) manifest = null;
  return null;
}

async function cacheName(id: string) {
  const reg = await navigator.serviceWorker.ready;
  return `guanjin:${reg.scope}:bundle:${id}`;
}

export const offlineSupported = () => 'caches' in window && !!navigator.serviceWorker?.controller;

async function readMeta(id: string) {
  // 先问有没有：caches.open 会顺手建一个空缓存，删掉以后又冒出来
  const name = await cacheName(id);
  if (!(await caches.has(name))) return null;
  const c = await caches.open(name);
  const r = await c.match(META);
  return r ? ((await r.json()) as { version: string; bytes: number; savedAt: number; photos?: number }) : null;
}

const photoCount = (urls: string[]) => urls.filter((u) => /^photos\/.+\/\d+\.jpg$/.test(u)).length;

export async function bundleState(id: string): Promise<BundleState> {
  if (!offlineSupported()) return { unsupported: true, saved: false, bytes: 0, photos: 0 };
  const [meta, m] = await Promise.all([readMeta(id).catch(() => null), getManifest(id)]);
  const bytes = m?.bundles[id]?.bytes ?? meta?.bytes ?? 0;
  const photos = m ? photoCount(m.bundles[id]?.urls ?? []) : meta?.photos ?? 0;
  if (!meta) return { saved: false, bytes, photos };
  // 没网时读不到清单，就照存的时候记下的写，也不说“旧版”
  return { saved: true, stale: !!m && m.version !== meta.version, bytes: meta.bytes, savedAt: meta.savedAt, photos: meta.photos ?? photos };
}

/** 存下（或把旧版换成新版）。onProgress(已完成, 总数)；返回 false 是没存全 */
export async function saveBundle(id: string, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<boolean> {
  const m = await getManifest(id);
  const entry = m?.bundles[id];
  if (!m || !entry) return false;
  // 请浏览器别在空间紧时先清掉这些（Chrome 按网站的使用情况自己决定，Safari 会问读者）
  void navigator.storage?.persist?.().catch(() => {});
  const c = await caches.open(await cacheName(id));
  const want = entry.urls.map((u) => new URL(u, location.href).href);
  const have = new Set((await c.keys()).map((r) => r.url));
  // 带哈希的脚本、照片、贴图存过就不再下；页面 HTML 每次都换成新的
  const todo = want.filter((u) => !have.has(u) || /\.html$/.test(new URL(u).pathname) || u.endsWith('favicon.svg'));
  let done = want.length - todo.length;
  onProgress(done, want.length);
  let failed = 0;
  // 更新时最后才写页面，断网或停下时，旧 HTML 仍能找到配套的旧脚本。
  const pages = new Map<string, Response>();
  // 同时下 4 个，不占满带宽
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let u = queue.shift(); u; u = queue.shift()) {
        if (signal?.aborted) return;
        try {
          const r = await fetch(u, { cache: 'no-cache', headers: HEADERS, signal });
          if (!r.ok) throw new Error(String(r.status));
          if (/\.html$/.test(new URL(u).pathname)) pages.set(u, r);
          else await c.put(u, r);
        } catch {
          failed++;
        }
        onProgress(++done, want.length);
      }
    }),
  );
  if (signal?.aborted || failed) return false;
  for (const [url, response] of pages) await c.put(url, response);
  await c.put(META, new Response(JSON.stringify({ version: m.version, bytes: entry.bytes, savedAt: Date.now(), photos: photoCount(entry.urls) }), { headers: { 'content-type': 'application/json' } }));
  // 新页面和对应版本都已经存好，才清理上一版的脚本。
  const keep = new Set(want);
  await Promise.all((await c.keys()).filter((r) => !keep.has(r.url) && !r.url.endsWith(META)).map((r) => c.delete(r)));
  return true;
}

export async function removeBundle(id: string) {
  if (!('caches' in window)) return;
  await caches.delete(await cacheName(id));
}

export const mb = (bytes: number) => `${Math.max(0.1, bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)}&nbsp;MB`;

// 建筑页和现场模式共用一次读取、同一份进度和重试状态。不在进度更新时反复查询缓存。
type Options = { name: string; threeD: string };
const controls = new Map<string, (el: HTMLElement) => void>();
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** threeD：这一页的 3D 叫什么（模型 / 示意 3D），没有就空串 */
export function mountOffline(el: HTMLElement, id: string, opts: Options) {
  if (import.meta.env.DEV || !('caches' in window) || !navigator.serviceWorker) {
    el.innerHTML = '<p><b>离线资料包</b>这个浏览器（或开发预览）存不了，到现场要有网络。</p>';
    return;
  }
  if (!controls.has(id)) controls.set(id, makeControl(id, opts));
  controls.get(id)!(el);
}

function makeControl(id: string, opts: Options) {
  const sw = navigator.serviceWorker;
  const note = '<small>只存在这个浏览器里；清理浏览器数据会删掉。</small>';
  const retry = '<button type="button" class="bp-offline-save" data-act="retry">重试</button>';
  let html = '';
  let timer = 0;
  let checking = false;
  let running: AbortController | null = null;
  const panels = () => document.querySelectorAll<HTMLElement>(`[data-offline-id="${CSS.escape(id)}"]`);

  function display(next: string) {
    html = next;
    for (const el of panels()) el.innerHTML = html;
  }

  function render(st: BundleState, failed = false) {
    if (!st.saved && !st.bytes) {
      display(`<p><b>离线资料包</b>${navigator.onLine ? '暂时没读到资料清单，请重试。' : '网络已断开，联网后再存资料包。'}</p>${retry}`);
      return;
    }
    const td = opts.threeD && opts.threeD + (/\w$/.test(opts.threeD) ? ' ' : '');
    // 没有照片的单位（稷王庙、开化寺）不写“0 张照片”
    const what = st.photos ? `这一页、${td}${td ? '和 ' : ''}${st.photos} 张照片`.replace('  ', ' ') : `这一页${td && `和${/^\w/.test(td) ? ' ' : ''}${td}`}`;
    if (st.saved) {
      const day = st.savedAt ? new Date(st.savedAt).toLocaleDateString('zh-CN') : '';
      const update = failed ? '更新没存全，可以重试。' : st.stale ? '网站后来更新过，有网时打开这一页会自动换成新版。' : '';
      display(`<p><b>离线资料包已存下</b>${esc(opts.name)}的${what}（约 ${mb(st.bytes)}${day ? `，${day}` : ''}）。到现场没信号也能打开这一页${opts.threeD ? `、转${opts.threeD}` : ''}${st.photos ? '、看照片' : ''}。${update}</p>${failed ? retry : ''}<button type="button" class="chip" data-act="remove">删掉资料包</button>${note}`);
    } else {
      display(`<p><b>离线资料包</b>${failed ? '上次没存全（网断了？），已存的留着，再点一次接着存。' : `把${what}存进本机，约 ${mb(st.bytes)}，到现场没信号也能看。建议连着无线网存。`}</p><button type="button" class="bp-offline-save" data-act="save">${failed ? '接着存' : '存下离线资料包'}</button>${note}`);
    }
  }

  async function refresh(autoUpdate = true, failed = false) {
    if (checking || running || !sw.controller) return;
    clearTimeout(timer);
    checking = true;
    display('<p><b>离线资料包</b>正在核对本机资料……</p>');
    const st = await bundleState(id);
    checking = false;
    render(st, failed);
    if (autoUpdate && st.saved && st.stale && navigator.onLine) void start(true);
  }

  async function start(updating = false) {
    if (running || checking) return;
    const ctl = new AbortController();
    running = ctl;
    const label = updating ? '已存下，正在更新' : '正在存';
    display(`<p><b>离线资料包</b>${label} <span></span>……</p><div class="bp-offline-bar"><i></i></div><button type="button" class="chip" data-act="stop">停下</button>`);
    let last = -Infinity;
    const ok = await saveBundle(id, (done, total) => {
      if (performance.now() - last < 200) return;
      last = performance.now();
      // 保留停下按钮及其焦点，现场模式中途打开也能沿用最新进度。
      for (const el of panels()) {
        el.querySelector('span')!.textContent = `${done} / ${total} 个文件`;
        el.querySelector('i')!.style.width = `${(done / total * 100).toFixed(1)}%`;
        html = el.innerHTML;
      }
    }, ctl.signal).catch(() => false);
    running = null;
    await refresh(false, !ok && !ctl.signal.aborted);
  }

  // 首访在 load 后才注册，clients.claim() 接管时再读。网络异常超时后仍监听接管事件。
  function prepare(register = false) {
    if (sw.controller) return void refresh();
    clearTimeout(timer);
    display('<p><b>离线资料包</b>正在准备离线功能……</p>');
    const unavailable = () => {
      if (!sw.controller) display(`<p><b>离线资料包</b>离线功能暂未就绪，请联网后重试。</p>${retry}`);
    };
    timer = window.setTimeout(unavailable, 10000);
    if (register) void sw.register('./sw.js').catch(unavailable);
  }
  sw.addEventListener('controllerchange', () => prepare());
  window.addEventListener('online', () => prepare(true));
  prepare();

  return (el: HTMLElement) => {
    el.dataset.offlineId = id;
    el.innerHTML = html;
    el.addEventListener('click', async (event) => {
      const action = (event.target as Element).closest('button')?.dataset.act;
      if (action === 'retry') prepare(true);
      if (action === 'save') void start();
      if (action === 'stop') running?.abort();
      if (action === 'remove' && !running && !checking) {
        checking = true;
        display('<p><b>离线资料包</b>正在删除……</p>');
        try {
          await removeBundle(id);
          checking = false;
          void refresh();
        } catch {
          checking = false;
          display(`<p><b>离线资料包</b>没能删掉资料包，请重新检查本机资料。</p>${retry}`);
        }
      }
    });
  };
}
