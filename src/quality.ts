// 三维画面的画质分档（2026-12-16，外部评估 8.5、P3“移动端模型画质分级”）。
// 只动画面的细腻程度：像素密度、阴影贴图分辨率、贴图斜看时的清晰度（各向异性）；模型尺寸、构件、光线都不变。
//   高：电脑。像素密度最多 2 倍，阴影 4096，各向异性 8（原来的设置）
//   中：手机、平板、内存 4 GB 以下。像素密度最多 1.5 倍，阴影 2048，各向异性 4
//   低：内存 2 GB 以下、2 核以下、开了省流量。像素密度 1 倍，阴影 1024，各向异性 2
// “自动”按设备猜一档；转着看时帧率一直偏低（stage.ts 量），这次会话里再往下降一档。
// 读者也可以在模型页“更多工具 · 画质”里自己定，存在 localStorage；网址 ?quality=high|mid|low 只管这一次。

export type Tier = 'high' | 'mid' | 'low';
export const TIERS: Tier[] = ['high', 'mid', 'low'];
export const TIER_NAMES: Record<Tier, string> = { high: '高', mid: '中', low: '低' };
export const TIER_SETTINGS: Record<Tier, { dpr: number; shadow: number; aniso: number }> = {
  high: { dpr: 2, shadow: 4096, aniso: 8 },
  mid: { dpr: 1.5, shadow: 2048, aniso: 4 },
  low: { dpr: 1, shadow: 1024, aniso: 2 },
};

const KEY = 'guanjin-quality';
const AUTO_KEY = 'guanjin-quality-auto';

interface NavExtra {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/** 按设备猜一档 */
export function deviceTier(): Tier {
  const nav = navigator as Navigator & NavExtra;
  const mem = nav.deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency || 4;
  if (mem <= 2 || cores <= 2 || nav.connection?.saveData) return 'low';
  if (mem <= 4 || matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 760) return 'mid';
  return 'high';
}

const store = {
  get(k: string, s: Storage) {
    try {
      return s.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null, s: Storage) {
    try {
      if (v === null) s.removeItem(k);
      else s.setItem(k, v);
    } catch {
      /* 存不了就只管这一次 */
    }
  },
};
const isTier = (v: unknown): v is Tier => TIERS.includes(v as Tier);

/** 读者选的：'auto' 或某一档（网址参数优先） */
export function chosen(): 'auto' | Tier {
  const q = new URLSearchParams(location.search).get('quality');
  if (isTier(q)) return q;
  const v = store.get(KEY, localStorage);
  return isTier(v) ? v : 'auto';
}

export function choose(v: 'auto' | Tier) {
  store.set(KEY, v === 'auto' ? null : v, localStorage);
}

/** 自动时这次会话里实际用的档：设备猜的，或因为帧率低降过的 */
export function autoTier(): Tier {
  const v = store.get(AUTO_KEY, sessionStorage);
  const dev = deviceTier();
  return isTier(v) && TIERS.indexOf(v) > TIERS.indexOf(dev) ? v : dev;
}

/** 自动降一档，记进这次会话；已经是最低档返回 null */
export function stepDown(from: Tier): Tier | null {
  const next = TIERS[TIERS.indexOf(from) + 1];
  if (!next) return null;
  store.set(AUTO_KEY, next, sessionStorage);
  return next;
}

export function currentTier(): Tier {
  const c = chosen();
  return c === 'auto' ? autoTier() : c;
}
