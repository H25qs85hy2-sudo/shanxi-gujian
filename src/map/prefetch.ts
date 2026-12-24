// 名片里的模型小窗（?mini）要等镜头停下才打开（main.ts 的 stand.after）：它读入时有几下停顿，飞着的时候开看得出来。
// 可它要的文件不必等：镜头飞的这两秒先下载到浏览器缓存里，只下载，不执行、不解码，不碰画面，落定后小窗直接从缓存里拿。
// 按小窗自己用到的先后分三批，前一批下完才下一批，网慢时贴图不和脚本抢：模型页 → 脚本和样式 → 贴图和遮蔽数据。

import desaturateWorker from '../roof/desaturate.worker?worker&url';

/** 八座模型用的都是这七套照片贴图（src/roof/textures.ts 的 photo），小窗用缩小的一套（textures/small/）；加了新贴图没写进来，只是不提前下，不会出错 */
const TEXTURES = ['rough_wood', 'grey_roof_tiles', 'red_plaster_weathered', 'plastered_wall_04', 'brick_floor_003', 'brick_wall_08', 'dry_ground_01'];

let job: AbortController | null = null;

/** 不下了：换了一座、关了名片。soft 是小窗已经打开：在路上的那批下完（小窗接着用），后面的由它自己要，免得下两遍 */
export function stopPrefetch(soft = false) {
  if (!soft) job?.abort();
  job = null;
}

/** 读者开了省流量就不提前下；开发服务器上脚本没打包，也用不着 */
const skip = () => import.meta.env.DEV || !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
/** 读完整个响应，浏览器才会存进缓存 */
const load = (url: string, signal: AbortSignal, priority: RequestPriority) => fetch(url, { signal, priority }).then((r) => r.arrayBuffer());

/** 大贴图已经下好几套（九座模型共用，这次打开网页只下一遍） */
let full = 0;

/**
 * 小窗的模型出来以后，把完整模型页用的大贴图也下好：小窗自己用的是缩小的一套，不先下，点“拆开完整模型”就要多等几秒。
 * 一次两套：半路点进去时，下完的几套就能用上，不至于每张都只下了一半。
 */
export async function prefetchFull() {
  if (skip() || full >= TEXTURES.length) return;
  stopPrefetch();
  const mine = (job = new AbortController());
  try {
    while (job === mine && full < TEXTURES.length) {
      const two = TEXTURES.slice(full, full + 2);
      await Promise.all(two.flatMap((t) => ['diff', 'nor', 'arm'].map((k) => load(`./textures/${t}_${k}.jpg`, mine.signal, 'low'))));
      full += two.length;
    }
  } catch {
    // 停下或没下到都不要紧：完整模型页打开时自己会再去要
  }
}

/** textures 传 false：只下这一座自己的脚本和遮蔽数据（模型总页，贴图第一座已经下过） */
export async function prefetchModel(model: string, textures = true) {
  stopPrefetch();
  if (skip()) return;
  const mine = (job = new AbortController());
  const { signal } = mine;
  const get = (url: string, priority: RequestPriority) => load(url, signal, priority);
  try {
    const page = await fetch(`./${model}.html?mini`, { signal });
    const html = await page.text();
    if (job !== mine) return;
    const files = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
    // 给照片调色的后台脚本不写在页面里，另外补上
    await Promise.all([...files, desaturateWorker].map((f) => get(f, 'auto')));
    if (job !== mine) return;
    await Promise.all([`./ao/${model}.ao`, ...(textures ? TEXTURES : []).flatMap((t) => ['diff', 'nor', 'arm'].map((k) => `./textures/small/${t}_${k}.jpg`))].map((f) => get(f, 'low')));
  } catch {
    // 停下或没下到都不要紧：小窗打开时自己会再去要
  }
}
