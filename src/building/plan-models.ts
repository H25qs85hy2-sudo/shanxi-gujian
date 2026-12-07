// 到现场必看的方位图里，按模型参数表画的平面：南禅寺、圣母殿、木塔。
// 和 plan.ts 分开，这三套参数表只在这三页用到时才下载（plan.ts 的 loadModelPlans）。
import { COLUMNS, Db, EAVE, SIZES, SQUARE, Wb } from '../nanchan/params';
import * as sm from '../shengmudian/params';
import * as mt from '../muta/params';
import type { PlanData, Rect } from './plan';

/** 南禅寺大殿：取 src/nanchan/params.ts 算好的尺寸，和模型画法一致 */
function nanchan(): PlanData {
  const o = SIZES.platformOut;
  const [wt] = SIZES.wall;
  const inset = 0.35; // 墙里皮在柱中以内，和 model.ts 一致
  const outset = wt - inset;
  const [yd] = SIZES.yuetai;
  const door = SIZES.door[0];
  return {
    platform: { x0: -(Wb + o), z0: -(Db + o), x1: Wb + o, z1: Db + o },
    yuetai: { x0: -(Wb + o), z0: Db + o, x1: Wb + o, z1: Db + o + yd },
    eave: { x0: -(Wb + EAVE), z0: -(Db + EAVE), x1: Wb + EAVE, z1: Db + EAVE },
    walls: [
      { x0: -(Wb + outset), z0: -(Db + outset), x1: Wb + outset, z1: -(Db - inset) },
      { x0: -(Wb + outset), z0: -(Db + inset), x1: -(Wb - inset), z1: Db + 0.2 },
      { x0: Wb - inset, z0: -(Db + inset), x1: Wb + outset, z1: Db + 0.2 },
    ],
    front: [
      { x0: -(Wb - inset), z0: Db - 0.05, x1: -door / 2, z1: Db + 0.12 },
      { x0: door / 2, z0: Db - 0.05, x1: Wb - inset, z1: Db + 0.12 },
    ],
    columns: COLUMNS.map((c) => {
      const [w, d] = Array.isArray(c.dia) ? c.dia : [c.dia, c.dia];
      return { x: c.x, z: c.z, w, d, square: SQUARE.has(c.id) };
    }),
    labels: [{ x: 0, z: Db + o - 0.35, text: '门', anchor: 'middle' }],
  };
}

/** 晋祠圣母殿：殿朝东，模型的 +z 是东、+x 是北 */
function shengmudian(): PlanData {
  const r = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0: z0, z0: -x1, x1: z1, z1: -x0 });
  const { Wo, Do, Wb: W, Db: D, XS, ZS } = sm;
  const [of, os] = sm.SIZES.platformOut;
  const h = sm.SIZES.wall[0] / 2;
  const [sw, sd] = sm.SIZES.shrine;
  return {
    platform: r(-Wo - os, Wo + os, -Do - of, Do + of),
    eave: r(-sm.ROOF_L.W, sm.ROOF_L.W, -sm.ROOF_L.D, sm.ROOF_L.D),
    walls: [r(-W - h, W + h, -D - h, -D + h), r(-W - h, -W + h, -D + h, ZS.C), r(W - h, W + h, -D + h, ZS.C)],
    front: [r(XS[1], XS[2], ZS.C - 0.2, ZS.C + 0.2), r(XS[5], XS[6], ZS.C - 0.2, ZS.C + 0.2)],
    altar: [r(-sw / 2, sw / 2, 0.25 - sd, 0.25)],
    // 不落地的童柱不画
    columns: sm.COLUMNS.filter((c) => c.foot === 0).map((c) => ({ x: c.z, z: -c.x, w: c.dia, d: c.dia, square: false })),
    labels: [{ x: ZS.C + 1.1, z: 0.2, text: '门' }, { x: -2.2, z: 0.2, text: '神龛' }, { x: ZS.B, z: 0.2, text: '前廊' }],
  };
}

/** 应县木塔：南面朝 +z，坐标和地图一致 */
function muta(): PlanData {
  const T8 = mt.T8;
  const at = (k: number, t: number, n: number): [number, number] => {
    const a = (k * Math.PI) / 4;
    return [Math.sin(a) * n + Math.cos(a) * t, Math.cos(a) * n - Math.sin(a) * t];
  };
  const oct = (a: number) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => at(k, a * T8, a));
  const [sq, po] = mt.SIZES.plat;
  const polys: NonNullable<PlanData['polys']> = [
    { cls: 'yuetai', pts: [[-sq / 2, -sq / 2], [sq / 2, -sq / 2], [sq / 2, sq / 2], [-sq / 2, sq / 2]] },
    { cls: 'platform', pts: oct(po / 2) },
    { cls: 'eave', pts: oct(mt.FUJIE.eave) },
  ];
  for (const [[a0, a1], door] of [[mt.SIZES.wallOut, 3.2], [mt.SIZES.wallIn, 3]] as [number[], number][])
    for (let k = 0; k < 8; k++) {
      const seg = (p: [number, number][]) => polys.push({ cls: 'wall', pts: p.map(([t, n]) => at(k, t, n)) });
      if (k % 4 === 0) {
        seg([[-a0 * T8, a0], [-door / 2, a0], [-door / 2, a1], [-a1 * T8, a1]]);
        seg([[door / 2, a0], [a0 * T8, a0], [a1 * T8, a1], [door / 2, a1]]);
      } else seg([[-a0 * T8, a0], [a0 * T8, a0], [a1 * T8, a1], [-a1 * T8, a1]]);
    }
  polys.push({ cls: 'altar', pts: oct(2.6) });
  const columns: PlanData['columns'] = [];
  const put = (side: number, ts: number[], d: number) => {
    for (let k = 0; k < 8; k++) for (const t of ts) {
      const [x, z] = at(k, t, mt.apo(side));
      columns.push({ x, z, w: d, d, square: false });
    }
  };
  const t1 = mt.TIERS[0];
  put(mt.FUJIE.foot, [-mt.FUJIE.ming / 2, mt.FUJIE.ming / 2, mt.FUJIE.foot / 2], 0.52);
  put(t1.foot, [-t1.ming / 2, t1.ming / 2, t1.foot / 2], mt.SIZES.dia[1]);
  put(mt.INNER[0].foot, [mt.INNER[0].foot / 2], mt.SIZES.dia[1]);
  return { walls: [], front: [], columns, polys, labels: [{ x: 0, z: 13.4, text: '门' }, { x: 0, z: -12.7, text: '门' }] };
}

export const MODEL_PLANS: Record<string, () => PlanData> = { nanchan, shengmudian, muta };
