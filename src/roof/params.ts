/**
 * 屋顶变形器的参数。
 *
 * 时代滑块两端和中间的参照点取自实测和营造典籍（见 references.ts），
 * 参照点之间是线性插值。没有出处的数字在 references.ts 里标了“暂时假定”。精度标注：示意。
 * 单位：米。x 是面阔方向，z 是进深方向，y 向上。
 */

import { eraValue } from './references';

export interface MorphState {
  /** 山面从哪个高度开始变成三角形：0 = 庑殿，中间 = 歇山，1 = 悬山 */
  t: number;
  /** 两端出挑收回的程度：0 = 悬山，1 = 硬山。只在 t = 1 时有意义 */
  g: number;
  /** 时代：0 = 唐，1 = 明清 */
  era: number;
  /** 重檐：0 = 单檐，1 = 重檐 */
  dbl: number;
  /** 卷棚：0 = 有正脊，1 = 前后坡在顶部圆滑相接 */
  jp: number;
  /** 攒尖：0 = 长方形平面，1 = 正方形平面，屋面收成一个尖 */
  zj: number;
}

/** 一层屋顶的形状参数 */
export interface RoofSpec {
  /** 屋顶半面阔、半进深（到檐口） */
  W: number;
  D: number;
  /**
   * 屋面的剖面，从檐口往屋脊走：
   * 先是飞椽一段（长 fly，比檐椽平缓），再是檐椽一段，到斗拱最外端（离檐口 off）为止，坡度 slopeEave；
   * 再往里坡度逐渐加大，到屋脊时是 slopeRidge。
   */
  off: number;
  fly: number;
  slopeEave: number;
  slopeRidge: number;
  /** 博风板宽 */
  rake: number;
  /** 两山坡面做到多高：1 = 庑殿，0 = 悬山 */
  uc: number;
  /** 推山（只用于庑殿）：正脊每头比 45° 角线多伸出多少米，不给就是不推 */
  push?: number;
  /** 底瓦面的网格对着瓦垄排（瓦沟、筒瓦底下各一列点），烘出来的明暗整片均匀；不给就按固定份数分 */
  gridOnTiles?: boolean;
  /** 前后坡做到多高。完整屋顶是 1；重檐的下檐只做到殿身墙面 */
  uTop: number;
  /** 是否是重檐的下檐（一圈腰檐，没有正脊和山面） */
  ring: boolean;
  /** 翼角起翘高度和影响长度 */
  lift: number;
  liftLen: number;
  /** 屋面厚度 */
  tau: number;
  /** 卷棚程度 */
  jp: number;
  /** 山花或山墙上部：位置和起始高度比例 */
  gable: { xf: number; ulo: number } | null;
  /**
   * 可选：歇山的出际。前后坡的上半截越过山花再往外伸 out 米；垂脊的中线比屋面边缘往里收 ridgeIn 米。
   * 给了它就不画那张薄的博风板，由模型自己做
   */
  chuji?: { out: number; ridgeIn: number };
  /** 檐椽伸进檐口以内多远（前后檐、两山） */
  eave: number;
  eaveEnd: number;
  /**
   * 可选：按实测举折给出的折线。从斗拱最外端（离檐口 off）往屋脊，每段 [水平长, 坡度]；
   * 给了它就不用 slopeEave 到 slopeRidge 的渐变（南禅寺大殿用，屋顶变形器不用）
   */
  segs?: [number, number][];
  /** 可选：瓦陇中到中的间距（米），不给就用明清的 0.3 米。唐代的瓦大得多（佛光寺东大殿 0.525） */
  tileRow?: number;
  /** 起翘沿戗脊（庑殿是垂脊）往上，收到离檐角多远（水平，米）为止；不给就按 (1 − u)² 收 */
  liftHip?: number;
  /** 两山坡面的瓦陇间距（米），不给就和前后坡一样 */
  tileRowEnd?: number;
  /** 盖瓦用板瓦的（仰合瓦）：半宽、拱高、一节露出的长（米）；不给就是半圆的筒瓦 */
  gaiwa?: { r: number; h: number; len: number };
  /** 可选：起翘按 smoothstep 收，收到哪个 u 为止（见 RoofSurface.height） */
  liftEase?: number;
  /** 琉璃剪边：檐口一圈筒瓦沿坡多长（米）用琉璃；给了就把这几节筒瓦另出一份几何体（RoofGeometry.ribsGlaze） */
  glazeLen?: number;
}

export interface HallDims {
  /** 正面六根柱子的横坐标。攒尖时第二、第五根向内并到相邻的柱子上，五间渐渐变成三间 */
  bayEdges: number[];
  sideBays: number;
  sideBayWidth: number;
  /** 殿身半面阔、半进深（到檐柱中线） */
  Wb: number;
  Db: number;
  platformH: number;
  colH: number;
  colR: number;
  /** 斗拱：总高、出跳数、每层高（足材）、每跳长、总出跳 */
  bracketH: number;
  jumps: number;
  tier: number;
  jump: number;
  reach: number;
  eave: number;
  /** 山墙是否一直砌到屋顶（悬山、硬山） */
  gableWall: boolean;
  /** 上檐屋顶，以及它的檐口离地高度 */
  roof: RoofSpec;
  yEave: number;
  /** 屋面在檐柱中线处的离地高度（山墙和栱眼壁砌到这里） */
  wallTopY: number;
  /** 重檐：殿身升高多少，外圈回廊多宽 */
  rise: number;
  gallery: number;
  /** 下檐（没有重檐时为 null） */
  lower: {
    roof: RoofSpec;
    yEave: number;
    topY: number;
    scale: number;
  } | null;
  /** 正脊和鸱吻的显示比例，宝顶的显示比例 */
  ridgeScale: number;
  finialScale: number;
  /** 斗拱在出跳之上还垫几层，让各时代的总层数一致 */
  extraTiers: number;
  /** 台基边缘到柱心的距离、椽子半径、鸱尾或正吻的高度 */
  platformOut: number;
  rafterR: number;
  finialH: number;
}

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smoothstep = (lo: number, hi: number, v: number) => {
  const k = clamp01((v - lo) / (hi - lo));
  return k * k * (3 - 2 * k);
};

type Profile = Pick<RoofSpec, 'D' | 'off' | 'fly' | 'slopeEave' | 'slopeRidge' | 'jp' | 'segs'>;

/** 飞椽比檐椽平缓多少 */
const FLY_SLOPE = 0.6;

/** 不考虑卷棚时，离檐口水平距离 x 处的屋面高度和坡度 */
function rawProfile(spec: Profile, x: number): [y: number, slope: number] {
  const { D, off, fly, slopeEave: m0, slopeRidge: m1 } = spec;
  const f = Math.min(fly, off);
  if (x <= f) return [m0 * FLY_SLOPE * x, m0 * FLY_SLOPE];
  const y1 = m0 * FLY_SLOPE * f;
  if (x <= off) return [y1 + m0 * (x - f), m0];
  const y2 = y1 + m0 * (off - f);
  if (spec.segs) {
    let y = y2;
    let rest = x - off;
    let slope = m0;
    for (const [len, m] of spec.segs) {
      slope = m;
      if (rest <= len) return [y + m * rest, m];
      y += m * len;
      rest -= len;
    }
    return [y + slope * rest, slope];
  }
  const span = D - off;
  const q = (x - off) / span;
  return [y2 + span * (m0 * q + ((m1 - m0) / 2) * q * q), m0 + (m1 - m0) * q];
}

/** 屋面曲线。u 是离檐口的水平距离比例。卷棚时把靠近屋脊的一段换成顶部水平的抛物线 */
export function roofProfile(spec: Profile, u: number): number {
  const { D, jp } = spec;
  const u0 = 1 - 0.32 * jp;
  if (jp <= 0 || u <= u0) return rawProfile(spec, u * D)[0];
  const [y0, slope] = rawProfile(spec, u0 * D);
  const s0 = slope * D;
  const d = u - u0;
  return y0 + s0 * d - (s0 * d * d) / (2 * (1 - u0));
}

/** 各分支实际生效的程度：卷棚不用于庑殿和攒尖，重檐不用于悬山和硬山 */
export function effective(s: MorphState) {
  const zj = s.zj;
  const t = s.t * (1 - zj);
  const g = s.g * (1 - zj);
  const jp = s.jp * smoothstep(0.1, 0.3, t);
  const dbl = s.dbl * (1 - smoothstep(0.82, 0.92, t));
  return { t, g, jp, dbl, zj };
}

/** 斗拱总共有几层（足材）：出跳的层数加上下垫托的层数，各时代大致相同 */
export const BRACKET_TIERS = 5.72;

export function computeDims(state: MorphState): HallDims {
  const { era } = state;
  const { t, g, jp, dbl, zj } = effective(state);
  const ref = (key: Parameters<typeof eraValue>[1]) => eraValue(era, key);

  // 攒尖：平面收成正方形，五间变三间
  const sideBays = 3;
  const sideBayWidth = ref('sideBay');
  const Db = (sideBays * sideBayWidth) / 2;
  const W5 = (5 * ref('bay')) / 2;
  const Wb = lerp(W5, Db, zj);
  const square = [-1, -1 / 3, -1 / 3, 1 / 3, 1 / 3, 1].map((k) => k * Db);
  const bayEdges = square.map((x3, i) => lerp(-W5 + (i * 2 * W5) / 5, x3, zj));
  const platformH = ref('platformH');

  const colH = ref('colH');
  const colR = ref('colD') / 2;
  const tier = ref('tier');
  const bracketH = tier * BRACKET_TIERS;
  const jumps = Math.round(ref('jumps'));
  const jump = ref('jump');
  const reach = jump * jumps;
  const eave = ref('eave');
  const fly = ref('fly');
  const slopeEave = ref('slopeEave');
  const slopeRidge = ref('slopeRidge');

  const uc = 1 - t;
  const eaveEnd = lerp(eave, ref('chuji'), smoothstep(0.7, 1, t)) * (1 - g);
  const D = Db + eave;
  const W = Wb + eaveEnd;
  const xg = W - uc * D;
  const gableWall = xg >= Wb - 0.01;
  const tau = 0.22;

  const roof: RoofSpec = {
    W, D, off: eave - reach, fly, slopeEave, slopeRidge, rake: ref('rake'),
    uc, uTop: 1, ring: false,
    lift: lerp(0.8, 0.6, era) * smoothstep(0, 0.3, uc),
    liftLen: D * lerp(0.9, 0.5, era),
    tau, jp,
    gable: gableWall ? { xf: Wb, ulo: eave / D } : { xf: xg, ulo: uc },
    eave, eaveEnd,
  };

  // 重檐：殿身先升高，再长出一圈回廊和下檐
  const lowerScale = 0.8;
  const galleryFull = sideBayWidth * 0.8;
  const eaveL = eave * 0.85;
  const offL = eaveL - reach * lowerScale;
  const ringRise = (width: number) => {
    const WL = Wb + width + eaveL;
    const DL = Db + width + eaveL;
    const ring: RoofSpec = {
      W: WL, D: DL, off: offL, fly: fly * 0.85, slopeEave, slopeRidge, rake: 0,
      uc: (width + eaveL) / DL, uTop: (width + eaveL) / DL, ring: true,
      lift: lerp(0.7, 0.5, era), liftLen: DL * lerp(0.6, 0.4, era),
      tau, jp: 0, gable: null, eave: eaveL, eaveEnd: eaveL,
    };
    return { ring, height: roofProfile(ring, ring.uTop) - roofProfile(ring, offL / DL) };
  };
  const riseFull = bracketH * lowerScale + ringRise(galleryFull).height + tier * 2.2;
  const rise = smoothstep(0, 0.6, dbl) * riseFull;
  const gallery = galleryFull * smoothstep(0.4, 1, dbl);

  const topY = platformH + colH + rise;
  const yEave = topY + bracketH + tau - roofProfile(roof, roof.off / D);
  const wallTopY = yEave + roofProfile(roof, eave / D);

  let lower: HallDims['lower'] = null;
  if (gallery > 0.05) {
    const { ring } = ringRise(gallery);
    const yEaveL = platformH + colH + bracketH * lowerScale + tau - roofProfile(ring, offL / ring.D);
    lower = { roof: ring, yEave: yEaveL, topY: yEaveL + roofProfile(ring, ring.uTop), scale: lowerScale };
  }

  // 攒尖：正脊缩成一点，换成宝顶
  // 鸱尾每只约一米半宽，正脊短到三米多就开始跟着缩小，免得两只挤成一团
  const ridgeScale = smoothstep(0.4, 3.5, xg) * (1 - jp);
  const finialScale = zj * (1 - smoothstep(0.4, 1.6, xg));

  return {
    bayEdges, sideBays, sideBayWidth, Wb, Db, platformH, colH, colR,
    bracketH, jumps, tier, jump, reach, eave, gableWall,
    roof, yEave, wallTopY, rise, gallery, lower, ridgeScale, finialScale,
    extraTiers: 4 - jumps,
    platformOut: ref('platformOut'),
    rafterR: ref('rafterD') / 2,
    finialH: ref('finialH'),
  };
}

/** 基本形的名字，以及叠加在上面的变化 */
export function formParts(state: MorphState): { base: string; extras: string[] } {
  const { t, g, jp, dbl, zj } = effective(state);
  let base: string;
  if (zj > 0.5) base = '四角攒尖';
  else if (t < 0.12) base = '庑殿';
  else if (t < 0.9) base = '歇山';
  else base = g < 0.5 ? '悬山' : '硬山';
  const extras: string[] = [];
  if (dbl > 0.5) extras.push('重檐');
  if (jp > 0.5) extras.push('卷棚');
  return { base, extras };
}

export function formName(state: MorphState): string {
  const { base, extras } = formParts(state);
  return extras.join('') + base;
}

export function formDesc(state: MorphState): string {
  const { t, g, jp, dbl, zj } = effective(state);
  let text: string;
  if (zj > 0.5) text = '屋面从四边向中心收成一个尖，顶上是宝顶，没有正脊。多用于亭、阁、塔。';
  else if (t < 0.12) text = '四面都是坡，共五条脊。明清官式建筑中等级最高。';
  else if (t < 0.9) text = '山面上半截是三角形，下半截接一段坡，共九条脊。等级仅次于庑殿。';
  else if (g < 0.5) text = '只有前后两坡。屋顶两端挑出山墙之外。';
  else text = '只有前后两坡。屋顶两端与山墙齐平，不挑出。明清民居最常见。';
  if (jp > 0.5) text += '卷棚：前后两坡在顶部圆滑相接，没有正脊。';
  if (dbl > 0.5) text += '重檐：殿身外加一圈廊，多出一层屋檐，等级比单檐高。';
  return text;
}

export function eraName(era: number): string {
  if (era < 0.2) return '唐';
  if (era < 0.6) return '宋辽金';
  if (era < 0.8) return '元';
  return '明清';
}

export function eraReadout(era: number) {
  const d = computeDims({ t: 0, g: 0, era, dbl: 0, jp: 0, zj: 0 });
  const span = d.Db + d.reach;
  const rise = roofProfile(d.roof, 1) - roofProfile(d.roof, d.roof.off / d.roof.D);
  return {
    slope: `屋脊高出檐口斗拱 ${rise.toFixed(1)} 米，约为前后跨度的 1/${(span * 2 / rise).toFixed(1)}`,
    eave: `从柱心挑出 ${d.eave.toFixed(1)} 米，约为柱高的 ${Math.round((d.eave / d.colH) * 100)}%`,
    bracket: `高 ${d.bracketH.toFixed(1)} 米，约为柱高的 ${Math.round((d.bracketH / d.colH) * 100)}%，出 ${d.jumps} 跳`,
  };
}
