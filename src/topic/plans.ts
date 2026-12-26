// 两座唐殿的柱网，按同一比例并排：尺寸、哪里有柱子都取自两座模型的参数表（实测值），这里不写数字。
// 前檐在下。每米多少像素是样式里的 --u，两张图共用一个，所以大小可以直接比。
import foguang from '../../data/models/foguang.json';
import nanchan from '../../data/models/nanchan.json';

export interface HallPlan {
  /** 柱中到柱中的面阔、进深，米 */
  w: number;
  d: number;
  svg: string;
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
/** 柱号按“几号-哪一列”拆开；列由前到后是 B、C、D…… */
function plan(bays: number[], depths: number[], cols: [n: number, row: number][], dia: number, label: string): HallPlan {
  const xs = bays.reduce((list, b) => [...list, list.at(-1)! + b], [0]);
  const zs = depths.reduce((list, b) => [...list, list.at(-1)! + b], [0]);
  const w = xs.at(-1)!;
  const d = zs.at(-1)!;
  const pad = 0.8;
  const dots = cols.map(([n, row]) => {
    const inner = n > 0 && n < bays.length && row > 0 && row < depths.length;
    return `<circle class="${inner ? 'in' : ''}" cx="${xs[n].toFixed(2)}" cy="${(d - zs[row]).toFixed(2)}" r="${(dia * 0.62).toFixed(2)}"/>`;
  });
  return {
    w,
    d,
    svg: `<svg viewBox="${-pad} ${-pad} ${(w + pad * 2).toFixed(2)} ${(d + pad * 2).toFixed(2)}" style="--w:${(w + pad * 2).toFixed(2)}" role="img" aria-label="${label}"><rect width="${w.toFixed(2)}" height="${d.toFixed(2)}"/>${dots.join('')}</svg>`,
  };
}

const N = nanchan.params;
const F = foguang.params;
const m = (mm: number) => mm / 1000;
const rowOf = (c: string) => c.charCodeAt(0) - 'B'.charCodeAt(0);
const mid = N.depthMid.value;

export const NANCHAN = plan(
  N.bayB.value.map(m),
  // 三间进深取两山各间的平均，合起来和明间两缝的通进深差几厘米
  N.depthW.value.map((v, i) => m((v + N.depthE.value[i]) / 2)),
  Object.keys(N.colTop.value).map((k) => [Number(k[0]) - 2, rowOf(k[2])]),
  0.4,
  '南禅寺大殿柱网：四周一圈檐柱，殿内没有柱子',
);
NANCHAN.d = m(sum(mid) / mid.length);

export const FOGUANG = plan(
  F.bays.value.map(m),
  Array.from({ length: 4 }, () => m(F.depth.value)),
  Object.keys(F.colTop.value).map((k) => [Number(k[1]), rowOf(k[0])]),
  0.55,
  '佛光寺东大殿柱网：檐柱里面还有一圈内柱',
);
