import { textureCanvas } from '../roof/texture-canvas';
// 单檐庑殿殿堂生成器：华严寺大雄宝殿、善化寺大雄宝殿、永乐宫三清殿、万荣稷王庙大殿共用。
// 每座殿一张参数表（data/models/<id>.json），这里按表算出柱网、斗拱、梁架、屋面，分层放好。
// 坐标：正面朝 +z，x 从正面看向右，y = 0 是台明面，单位米。柱号：行 A（前檐）起往后，列 1 起从正面看自左向右。
// 这几座殿资料不全，都标“示意”：哪些数是实测、哪些是推测，写在各自参数表的 basis 和 note 里。
import * as THREE from 'three';
import { buildRoof, pushAt } from '../roof/geometry';
import { chiweiFin, earlyFinial, plastered, tileEndGeometry, worldUV } from '../roof/hall';
import { roofProfile, type RoofSpec } from '../roof/params';
import { photo } from '../roof/textures';
import { capTiles, chuishouGeo, chuishouTallGeo, dragonWen, flipFaces, hipRelief, ridgeRelief, ridgeSweep, sideCurve, subCurve, taoshouGeo, tileStack, wenGlaze, xianrenGeo, zoushouGeo } from './ornament';
import { bianFace, bianTex2, CHIWEI_BACK, chiweiGlaze, chiweiHuayan, menGeo, menTex, SHU_BODY, WEN_BACK, wenHui, wenShanhua, type MenSpec } from './datong';
import {
  Collector, LAYERS, UP, box, boxBetween, controls, cylBetween, douGeo, tuofengGeo, uvScale, v3,
  type BuiltModel, type Layer, type ModelTable, runSteps, runStepsAsync } from '../model/kit';

// ======================================================================
// 参数表 → 尺寸
// ======================================================================
export interface Column {
  id: string;
  /** 第几缝（1 起，从正面看自左向右） */
  i: number;
  /** 檐柱：第几行（0 = 前檐）；内柱：-1 */
  r: number;
  x: number;
  z: number;
  top: number;
  dia: number;
  inner: boolean;
  corner: boolean;
  /** 内柱升到第几层梁下（0 = 第一层梁下） */
  reach: number;
}
/** 一层梁：两端在第 k 道槫下（k = 0 是最下一层，搭在外檐铺作上） */
export interface Level {
  k: number;
  z: number;
  top: number;
  bot: number;
  exists: boolean;
}

export function derive(table: ModelTable) {
  const P = table.params;
  const has = (k: string) => k in P;
  const val = (k: string) => P[k].value as number;
  const arr = (k: string) => P[k].value as number[];
  const m = (k: string, i?: number) => (i === undefined ? val(k) : arr(k)[i]) / 1000;
  const list = (k: string) => arr(k).map((v) => v / 1000);

  // ---- 柱网（檐柱一周） ----
  const bays = list('bays');
  const depths = list('depths');
  const Wb = bays.reduce((a, b) => a + b, 0) / 2;
  const Db = depths.reduce((a, b) => a + b, 0) / 2;
  const XS = bays.reduce((a, b) => [...a, a[a.length - 1] + b], [-Wb]);
  const ZS = depths.reduce((a, b) => [...a, a[a.length - 1] - b], [Db]);
  const NI = XS.length;
  const NR = ZS.length;
  const ROWS = 'ABCDEFGH'.slice(0, NR);
  const colH = m('colH');
  const sheng = m('shengqi');
  const cd = arr('colDia');
  const [dOut, dIn, dCorner] = [cd[0], cd[1], cd[2] ?? cd[0]].map((v) => v / 1000);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const midX = (XS[Math.floor((NI - 1) / 2)] + XS[Math.ceil((NI - 1) / 2)]) / 2;
  const pingHalf = Math.abs(XS[Math.ceil((NI - 1) / 2)] - midX) + 0.01; // 当心间平柱离中线
  const COLUMNS: Column[] = [];
  for (let r = 0; r < NR; r++)
    for (let i = 1; i <= NI; i++) {
      const x = XS[i - 1];
      const z = ZS[r];
      const edgeX = i === 1 || i === NI;
      const edgeZ = r === 0 || r === NR - 1;
      if (!edgeX && !edgeZ) continue;
      // 生起：前后檐从当心间平柱向角柱按直线升高，两山从中间向角上升高
      const f = edgeZ ? clamp((Math.abs(x) - pingHalf) / (Wb - pingHalf)) : Math.abs(z) / Db;
      const corner = edgeX && edgeZ;
      COLUMNS.push({ id: `${ROWS[r]}${i}`, i, r, x, z, top: colH + sheng * f, dia: corner ? dCorner : dOut, inner: false, corner, reach: 0 });
    }
  const [cejF, cejS] = arr('cejiao');

  // ---- 斗拱（毫米） ----
  const [caiH, caiT] = arr('cai');
  const FEN = caiH / 15;
  const fenArr = (k: string) => arr(k).map((v) => v * FEN);
  const gl = P.gongLen.value as Record<string, number>;
  const jumpsEach = fenArr('jumps');
  const kinds = P.puzuo.value as unknown as string[];
  const F = {
    fen: FEN, cai: caiH, caiT, zu: caiH + val('qi'),
    ludou: fenArr('ludou'), sandou: fenArr('sandou'),
    nidao: gl['泥道栱'] * FEN, guazi: gl['瓜子栱'] * FEN, ling: gl['令栱'] * FEN, man: gl['慢栱'] * FEN,
    jumps: jumpsEach.reduce((a, b) => [...a, (a[a.length - 1] ?? 0) + b], [] as number[]),
    kinds,
    kindsBu: has('puzuoBu') ? (P.puzuoBu.value as unknown as string[]) : kinds,
    jixin: !!val('jixin'),
    timuH: arr('timu')[0], timuT: arr('timu')[1], tuan: val('tuanD'),
    angSlope: 0.42,
    /** 每道下昂让外跳头比同样层数的华栱低多少（毫米） */
    angDrop: has('angDrop') ? val('angDrop') : 0,
  };
  /** 外跳第 k 跳头（含）以下有几道下昂，跳头因此压低多少（毫米） */
  const drop = (k: number, ks = kinds) => F.angDrop * ks.slice(0, k + 1).filter((x) => x === '昂').length;
  /** 最外一跳压低多少：令栱、替木、橑檐槫一起往下（按柱头铺作算） */
  const DROP = drop(F.jumps.length - 1);
  const NJ = F.jumps.length;
  /** 第 k 层栱的底皮高（从普拍枋上皮算） */
  const T = (k: number) => F.ludou[3] + F.ludou[4] + F.zu * k;
  const PUPAI = list('pupai');
  const LANE = list('lane');
  const PU_TOP = colH + PUPAI[1];
  const REACH = F.jumps[NJ - 1] / 1000;
  /** 橑檐槫上皮（平柱处） */
  const yLiao = PU_TOP + (T(NJ + 1) - DROP + F.timuH + F.tuan) / 1000;
  /** 第一层梁底：压在外檐铺作耍头那一层上 */
  const beamBot = PU_TOP + T(NJ) / 1000;

  // ---- 槫：给了 tuanZ 就照它，否则每间按椽数平分 ----
  let inT: number[];
  if (has('tuanZ')) inT = list('tuanZ');
  else {
    const jia = arr('jia');
    inT = [];
    ZS.slice(0, -1).forEach((z0, r) => {
      for (let k = 0; k < jia[r]; k++) if (k > 0 || r > 0) inT.push(z0 - (depths[r] * k) / jia[r]);
    });
  }
  const zR = [Db + REACH, ...inT.filter((z) => z > 0.01), 0];
  const nT = zR.length;
  let yR: number[];
  if (has('rises')) {
    const rises = list('rises');
    yR = [yLiao];
    rises.forEach((hh) => yR.push(yR[yR.length - 1] + hh));
  } else {
    const H = has('jiH') ? m('jiH') - yLiao : zR[0] * 2 * val('rise');
    const yJi = yLiao + H;
    const zhe = arr('zhe');
    yR = new Array(nT).fill(0);
    yR[0] = yLiao;
    yR[nT - 1] = yJi;
    // 《营造法式》举折：从脊往下，第一缝比橑檐到脊的连线低 zhe[0]·H，以下每缝比上一缝到橑檐的连线低 zhe[k]·H
    let topZ = 0, topY = yJi;
    for (let k = nT - 2; k >= 1; k--) {
      const line = yLiao + ((topY - yLiao) * (zR[0] - zR[k])) / (zR[0] - topZ);
      yR[k] = line - (zhe[nT - 2 - k] ?? zhe[zhe.length - 1]) * H;
      topZ = zR[k];
      topY = yR[k];
    }
  }
  const TU = F.tuan / 1000;

  // ---- 梁：一层层往上，每层两端在一道槫下；放不下就不做这层，槫直接坐在下层梁上 ----
  const beam = list('beam');
  const up = list('upper');
  const LEVELS: Level[] = [{ k: 0, z: Db, top: beamBot + beam[0], bot: beamBot, exists: true }];
  let prevTop = beamBot + beam[0];
  for (let k = 1; k <= nT - 2; k++) {
    const hk = Math.max(0.28, up[0] * (1 - 0.07 * (k - 1)));
    const top = yR[k] - TU - 0.1;
    const exists = top - hk > prevTop + 0.12;
    LEVELS.push({ k, z: zR[k], top, bot: top - hk, exists });
    if (exists) prevTop = top;
  }

  // ---- 内柱：给 [缝, 行] 或 [缝, z 毫米]；落在哪道槫下就升到哪层梁下 ----
  const innerSpecs: [number, number][] = [
    ...(has('innerCols') ? (P.innerCols.value as number[][]).map(([i, r]) => [i, ZS[r]] as [number, number]) : []),
    ...(has('innerAt') ? (P.innerAt.value as number[][]).map(([i, z]) => [i, z / 1000] as [number, number]) : []),
  ];
  const tol = has('reachTol') ? m('reachTol') : 0.06;
  /** 推山：正脊每头多伸出多少；z 处的槫跟着多伸出多少 */
  const PUSH = has('tuishan') ? m('tuishan') : 0;
  const DR = Db + REACH + m('eave') * (1 + val('flyRatio'));
  const pushZ = (z: number) => (PUSH ? PUSH * pushAt(1 - Math.abs(z) / DR) : 0);
  /** 这一缝上梁架能做到第几层：再往上的槫伸不到这里（庑殿两山的坡面挡着） */
  const kMaxAt = (x: number) => {
    let k0 = 0;
    for (let k = 1; k <= nT - 2; k++) if (zR[k] + (Wb - Db) + pushZ(zR[k]) >= Math.abs(x) - 0.05) k0 = k;
    return k0;
  };
  for (const [i, z] of innerSpecs) {
    let reach = 0;
    for (let k = 1; k <= nT - 2; k++) if (Math.abs(zR[k] - Math.abs(z)) < tol) reach = k;
    reach = Math.min(reach, kMaxAt(XS[i - 1]));
    const L = LEVELS[reach];
    const top = reach === 0 ? beamBot : L.exists ? L.bot : yR[reach] - TU - 0.05;
    COLUMNS.push({ id: `${i}${z >= 0 ? '前' : '后'}${Math.abs(z).toFixed(1)}`, i, r: -1, x: XS[i - 1], z, top: top - T(1) / 1000, dia: dIn, inner: true, corner: false, reach });
  }

  const segs: [number, number][] = [];
  for (let k = 0; k < nT - 1; k++) segs.push([zR[k] - zR[k + 1], (yR[k + 1] - yR[k]) / (zR[k] - zR[k + 1])]);
  const RAFTER_R = m('rafter', 0) / 2;
  const TAU = m('roofThick');
  const chu = m('eave');
  const fly = chu * val('flyRatio');
  const off = chu + fly;
  const EAVE = REACH + off;
  const Wr = Wb + EAVE;
  const Dr = Db + EAVE;
  const ROOF: RoofSpec = {
    W: Wr, D: Dr, off, fly, slopeEave: segs[0][1], slopeRidge: segs[segs.length - 1][1], segs, rake: 0.42,
    uc: 1, push: PUSH || undefined, gridOnTiles: PUSH > 0 || has('qiangjiWa'), uTop: 1, ring: false, lift: m('lift'), liftLen: has('liftLen') ? m('liftLen') : Math.min(7, Dr * 0.45), tau: TAU, jp: 0,
    gable: null, eave: EAVE, eaveEnd: EAVE, tileRow: m('rafter', 2),
    glazeLen: has('jianbian') ? m('jianbian') : undefined,
    liftEase: has('liftEase') ? val('liftEase') : undefined,
  };
  /** 屋面放在哪个高度：橑檐槫处的椽底刚好压在槫上 */
  const YR = yLiao - roofProfile(ROOF, off / Dr) + TAU + 2 * RAFTER_R;
  const bj = P.bujian.value as Record<string, number[]>;
  return {
    table, P, has, val, arr, m, list,
    Wb, Db, XS, ZS, NI, NR, ROWS, COLUMNS, LEVELS, kMaxAt, PUSH, pushZ, drop, DROP, cejF, cejS, F, NJ, T, PUPAI, LANE, PU_TOP, REACH, yLiao, beamBot,
    zR, yR, nT, TU, ROOF, YR, RAFTER_R, TAU, EAVE, bujian: { front: bj['前后檐'], side: bj['两山'] },
    beam, upper: { h: up[0], t: up[1], csH: up[2], csT: up[3] },
    platform: list('platform'),
    /** 月台：宽、深（从前檐柱中线量）、比台明低；正中上下用慢道（斜坡）还是踏道；有没有石栏杆 */
    yuetai: has('yuetai') ? { v: list('yuetai'), ramp: has('mandao') ? list('mandao') : null, rail: has('shilan') ? list('shilan') : null } : null,
    wall: m('wall'), ridge: list('ridge'),
    front: P.front.value as unknown as string[], back: P.back.value as unknown as string[],
    door: has('door') ? list('door') : [0], rafterGap: m('rafter', 1), chong: m('chong'),
    fotan: has('fotan') ? (P.fotan.value as Record<string, number[]>) : {},
    fotanH: has('fotanH') ? m('fotanH') : 0,
    colH,
    /** 殿名匾：宽、高、上沿前倾（米），参数表没有就不做 */
    bian: has('bian') ? list('bian') : null,
    /** 琉璃脊饰（三清殿）：戗脊宽、垂兽高和位置、走兽高和间距、正脊圆饰直径（米）；参数表没有就照旧 */
    deco: has('ridgeBall')
      ? {
          hipW: m('qiangjiW'), front: m('qiangjiFront'), chuishou: m('chuishou'), chuishouAt: val('chuishouAt'),
          zou: m('zoushou', 0), zouGap: m('zoushou', 1), ball: m('ridgeBall'), taoshou: m('taoshou'),
        }
      : null,
    /** 壶门（华严寺、善化寺的大雄宝殿）：稍间、明间门洞宽，肩高、顶高；门上各层离地高 */
    humen: has('humen') ? { v: list('humen'), levels: list('gechuang') } : null,
    /** 明间的匾，竖匾和（华严寺还有）横匾：宽、高、上沿前倾；离阑额下皮多高 */
    bian2: has('shubian') ? { shu: list('shubian'), heng: has('hengbian') ? list('hengbian') : null, pos: list('bianPos') } : null,
    /** 瓦条垒的灰戗脊（华严寺大雄宝殿）：压带条高、瓦条垒到多高、总高、脊宽、兽前段高，都从瓦面算起（米） */
    waji: has('qiangjiWa')
      ? { hong: has('jimian'), dai: m('qiangjiWa', 0), stack: m('qiangjiWa', 1), top: m('qiangjiWa', 2), w: m('qiangjiWa', 3), front: m('qiangjiWa', 4), chuishou: m('chuishou'), chuishouAt: val('chuishouAt'), zou: m('zoushou', 0), zouGap: m('zoushou', 1), zouN: val('zoushouN'), taoshou: m('taoshou'),
          /** 正脊：贴瓦面的抹灰条高、圆线脚高、脊宽 */
          zheng: list('zhengjiWa') }
      : null,
  };
}
export type Hall = ReturnType<typeof derive>;

// ======================================================================
// 材质
// ======================================================================
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const cv = textureCanvas();
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/**
 * 四座殿共用一套颜色；哪座和照片差得多，在这里单独定（按参数表的 unitId 认）。
 * 尺寸仍只在参数表里（剪边沿坡多长、匾多大），这里只有颜色和匾上的字
 */
interface Look {
  /** 墙抹灰的颜色（乘在 red_plaster_weathered 贴图上） */
  wall?: [number, number, number];
  /** 门窗框（乘在木纹贴图上，和共用的 red 一样再乘 2.6） */
  red?: number;
  /** 槅扇：边框、格心里透出来的底色、棂条、裙板；diamond 是斜方格棂花 */
  gezi?: { frame: string; back: string; line: string; panel: string; diamond: boolean };
  /** 琉璃剪边、瓦当的颜色（乘在瓦面照片上） */
  glaze?: [number, number, number];
  /** 殿名匾上的字，从右往左、从上往下，两字一行 */
  bian?: string;
  /** 柱子、阑额普拍枋刷了油饰的颜色（乘在褪了色的木纹上，再乘 2.6） */
  column?: number;
  fang?: number;
  /** 栱眼壁（斗拱之间的那块壁，乘在抹灰贴图上） */
  gongyan?: [number, number, number];
  /** 琉璃脊：脊身（乘在砖纹上）、脊顶和垂脊戗脊、鸱吻；给了就按琉璃做得光一些 */
  ridge?: [number, number, number];
  ridgeTile?: number;
  chiwei?: number;
  /** 斗拱（栱、斗）的颜色 */
  bracket?: number;
  dou?: number;
  /** 屋面底面和檐口边沿（望板、连檐） */
  under?: number;
}
const LOOKS: Record<string, Look> = {
  // 永乐宫三清殿（照片 01、02、08）：明清以来的油饰，暗红的墙、褐红的槅扇，檐口绿琉璃剪边，前檐明间挂“無極之殿”匾
  '1-0093-3-046': {
    wall: [0.2, 0.1, 0.19],
    red: 0x4a3029,
    gezi: { frame: '#4a2f28', back: '#6e675f', line: '#46281f', panel: '#4d2e26', diamond: true },
    glaze: [0.45, 1.25, 0.8],
    bian: '無極之殿',
    // 柱子深青黑、阑额普拍枋灰青、栱眼壁深灰（照片 01 檐下取样）；脊和鸱吻是黄绿琉璃，远看是暗绿灰，鸱吻是墨绿的龙
    column: 0x34465a,
    fang: 0x6f6e64,
    gongyan: [0.06, 0.065, 0.065],
    ridge: [0.42, 0.5, 0.44],
    ridgeTile: 0x46503c,
    chiwei: 0x2f4644,
    // 斗拱是褪了色的灰米色木头（照片 07 近看；照片 01 上发黑是檐下的阴影）
    bracket: 0x6a675e,
    dou: 0x6f6658,
    // 檐口边沿和望板：照片 01、02 上瓦当下面一道是暗的（深青灰），原来的浅褐色在翼角正对着光，成了一道亮带
    under: 0x3d3f3c,
  },
};
const lookOf = (h: Hall): Look => LOOKS[h.table.unitId as string] ?? {};

const GEZI = { frame: '#5a2c22', back: '#1a1410', line: '#7d3a2c', panel: '#7b3d2c', diamond: false };
/** 一间四扇槅扇（格心方格或斜方格、下裙板） */
const geziTex = (k = GEZI) =>
  canvasTex(512, 512, (g) => {
    g.fillStyle = k.frame;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4; i++) {
      const x = 8 + i * 126;
      g.fillStyle = k.back;
      g.fillRect(x + 10, 18, 106, 300);
      g.save();
      g.beginPath();
      g.rect(x + 10, 18, 106, 300);
      g.clip();
      g.strokeStyle = k.line;
      g.lineWidth = k.diamond ? 5 : 3;
      g.beginPath();
      if (k.diamond)
        for (let d = -300; d < 420; d += 16) {
          g.moveTo(x + 10 + d, 18);
          g.lineTo(x + 10 + d + 300, 318);
          g.moveTo(x + 10 + d + 300, 18);
          g.lineTo(x + 10 + d, 318);
        }
      else {
        for (let q = 14; q < 106; q += 14) {
          g.moveTo(x + 10 + q, 18);
          g.lineTo(x + 10 + q, 318);
        }
        for (let q = 14; q < 300; q += 14) {
          g.moveTo(x + 10, 18 + q);
          g.lineTo(x + 116, 18 + q);
        }
      }
      g.stroke();
      g.restore();
      g.fillStyle = k.panel;
      g.fillRect(x + 10, 334, 106, 160);
    }
  });
/**
 * 殿名匾（照片 08）：描金的云头边框，上面两只耳、下面两只脚往外挑，中间米白的匾心写黑字。
 * 画在一张带透明底的图上，边框的轮廓靠透明裁出来
 */
const BIAN_W = 512, BIAN_H = 460;
/** 匾下沿离柱中线往外多远（米）：挂在补间铺作前面，不和斗拱打架 */
const BIAN_OUT = 0.9;
/** 匾心占整块的范围（左、上、右、下，0–1），背板按它做厚度 */
const BIAN_BODY = [0.08, 0.06, 0.92, 0.9];
const bianTex = (text: string) =>
  canvasTex(BIAN_W, BIAN_H, (g) => {
    const W = BIAN_W, H = BIAN_H;
    const [l, t, r, b] = [BIAN_BODY[0] * W, BIAN_BODY[1] * H, BIAN_BODY[2] * W, BIAN_BODY[3] * H];
    // 云头边：沿边一串小圆弧
    const scallop = (x0: number, y0: number, x1: number, y1: number, n: number, out: number) => {
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        g.beginPath();
        g.ellipse(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, Math.hypot(x1 - x0, y1 - y0) / n / 1.6, out, Math.atan2(y1 - y0, x1 - x0), 0, Math.PI * 2);
        g.fill();
      }
    };
    g.fillStyle = '#9a6a52';
    // 上面两只耳、下面两只脚
    g.beginPath();
    g.ellipse(W * 0.12, t + 12, W * 0.12, 16, -0.08, 0, Math.PI * 2);
    g.ellipse(W * 0.88, t + 12, W * 0.12, 16, 0.08, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(l + 30, b + 12, 30, 26, 0.5, 0, Math.PI * 2);
    g.ellipse(r - 30, b + 12, 30, 26, -0.5, 0, Math.PI * 2);
    g.fill();
    g.fillRect(l, t, r - l, b - t);
    for (const [x0, y0, x1, y1] of [[l, t, r, t], [r, t, r, b], [r, b, l, b], [l, b, l, t]]) scallop(x0, y0, x1, y1, 9, 9);
    // 描金
    const gold = g.createLinearGradient(0, 0, W, H);
    gold.addColorStop(0, '#9c7c48');
    gold.addColorStop(0.5, '#806438');
    gold.addColorStop(1, '#957444');
    g.fillStyle = gold;
    g.fillRect(l + 6, t + 6, r - l - 12, b - t - 12);
    for (const [x0, y0, x1, y1] of [[l + 6, t + 6, r - 6, t + 6], [r - 6, t + 6, r - 6, b - 6], [r - 6, b - 6, l + 6, b - 6], [l + 6, b - 6, l + 6, t + 6]]) scallop(x0, y0, x1, y1, 9, 5);
    // 匾心
    const [il, it, ir, ib] = [W * 0.23, H * 0.15, W * 0.77, H * 0.8];
    g.fillStyle = '#8a5a3e';
    g.fillRect(il - 4, it - 4, ir - il + 8, ib - it + 8);
    g.fillStyle = '#a89a7a';
    g.fillRect(il, it, ir - il, ib - it);
    g.fillStyle = '#2a2622';
    g.font = `${Math.round((ib - it) * 0.4)}px "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", "STSong", serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const ch = [...text];
    ch.forEach((c, i) => {
      const colm = Math.floor(i / 2), row = i % 2;
      g.fillText(c, ir - (ir - il) * (0.27 + colm * 0.46), it + (ib - it) * (0.27 + row * 0.47));
    });
  });
/** 两扇板门：门钉 */
const banmenTex = () =>
  canvasTex(256, 512, (g) => {
    g.fillStyle = '#6a2f24';
    g.fillRect(0, 0, 256, 512);
    g.fillStyle = '#3a1a14';
    g.fillRect(126, 0, 4, 512);
    g.fillStyle = '#b08a4a';
    for (let r = 0; r < 9; r++)
      for (let c = 0; c < 4; c++) {
        for (const x0 of [14, 142]) {
          g.beginPath();
          g.arc(x0 + 14 + c * 28, 40 + r * 52, 5, 0, Math.PI * 2);
          g.fill();
        }
      }
  });
/** 前檐一间壶门的尺寸：q 是第几间（从 0 数）；宽是柱间净宽，高到阑额下皮 */
const menSpec = (h: Hall, q: number): MenSpec => {
  const [side, mid, sh, ap] = h.humen!.v;
  const [a, b] = [q + 1, q + 2].map((i) => h.COLUMNS.find((k) => k.i === i && k.r === 0)!);
  return { w: b.x - a.x - 0.44, h: Math.min(a.top, b.top) - h.LANE[0] / 1000 - 0.05, ow: q === Math.floor(h.front.length / 2) ? mid : side, sh, ap, levels: h.humen!.levels };
};
function makeMaterials(look: Look = {}, men: [MenSpec, MenSpec] | null = null, hong = false) {
  const tint = (hex: number) => new THREE.Color(hex).multiplyScalar(2.6);
  const wood = (hex: number, rx = 0.8, ry = 0.8, rot = true, sat = 0.7, con = 0.7) =>
    new THREE.MeshStandardMaterial({ ...photo('rough_wood', rx, ry, rot, sat, con), color: tint(hex) });
  return {
    // 木构颜色按同机位照片逐材质对过（四座共用，按华严寺大雄宝殿照片 02 调；三清殿的油饰彩画另算）：色度取照片的，亮度用台明、砖墙抵掉曝光差再比，见 docs/sources.md
    column: look.column ? wood(look.column, 1, 2.5, false, 0.3) : wood(0x9f7358, 1, 2.5, false, 0.8),
    red: wood(look.red ?? 0x6a3a2c),
    beam: wood(0x807773),
    bracket: wood(look.bracket ?? 0x5f4e45, 0.7, 0.7, true, 0.6),
    dou: wood(look.dou ?? 0x775f57, 0.9, 0.9, false, 0.6),
    fang: look.fang ? wood(look.fang, 0.8, 0.8, true, 0.3) : wood(0x795d4c),
    rafter: wood(0x837a77, 0.35, 1.2, true, 0.5),
    plank: wood(0x8d6a4e, 0.6, 0.3, false, 0.8, 0.5),
    gezi: new THREE.MeshStandardMaterial({ map: geziTex(look.gezi), roughness: 0.9, side: THREE.DoubleSide }),
    banmen: new THREE.MeshStandardMaterial({ map: banmenTex(), roughness: 0.9, side: THREE.DoubleSide }),
    paper: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.27, 0.24), roughness: 1, side: THREE.DoubleSide }),
    floorIn: new THREE.MeshStandardMaterial({ ...photo('brick_floor_003', 1.3, 1.3, false, 0.15, 0.6), color: new THREE.Color(1.5, 1.38, 1.18) }),
    tile: new THREE.MeshStandardMaterial({ ...photo('grey_roof_tiles', 1, 1, false, 0.2), color: new THREE.Color(0.88, 0.88, 0.87), side: THREE.DoubleSide }),
    rib: new THREE.MeshStandardMaterial({ ...photo('grey_roof_tiles', 1, 1, false, 0.2), color: new THREE.Color(1.02, 1.01, 1.0) }),
    under: new THREE.MeshStandardMaterial({ color: look.under ?? 0x675e55, roughness: 0.95, side: THREE.DoubleSide }),
    ridgeTile: new THREE.MeshStandardMaterial({ color: look.ridgeTile ?? 0x5d5e5c, roughness: look.ridgeTile ? 0.6 : 0.8 }),
    ridge: new THREE.MeshStandardMaterial({ ...photo('brick_wall_08', 0.9, 0.9, false, 0.1, 0.5), color: new THREE.Color(...(look.ridge ?? [0.9, 0.9, 0.88])), roughness: look.ridge ? 0.55 : 1 }),
    chiwei: new THREE.MeshStandardMaterial({ color: look.chiwei ?? 0x8f8448, roughness: look.chiwei ? 0.4 : 0.5, side: THREE.DoubleSide }),
    plaster: plastered(new THREE.Color(...(look.gongyan ?? [1.3, 1.24, 1.1])), 'plastered_wall_04', 0.5, false),
    redWall: plastered(new THREE.Color(...(look.wall ?? [0.66, 0.4, 0.33])), 'red_plaster_weathered', 0.4, false),
    // 琉璃剪边：瓦面照片的斑驳上一层绿釉，比灰瓦光一些
    glaze: new THREE.MeshStandardMaterial({ ...photo('grey_roof_tiles', 1, 1, false, 0.2), color: new THREE.Color(...(look.glaze ?? [0.45, 1.25, 0.8])), roughness: 0.45 }),
    bian: new THREE.MeshStandardMaterial({ map: look.bian ? bianTex(look.bian) : null, alphaTest: 0.5, roughness: 0.7, side: THREE.DoubleSide }),
    // 三清殿的琉璃脊饰：龙吻、脊身浮雕、戗脊花纹、垂兽走兽（黄褐釉）、正脊圆饰（橙黄釉）
    wen: new THREE.MeshStandardMaterial({ ...wenGlaze(), color: new THREE.Color(0.65, 0.65, 0.65), bumpScale: 2, roughness: 0.45, side: THREE.DoubleSide }),
    ridgeFace: new THREE.MeshStandardMaterial({ ...ridgeRelief(), color: new THREE.Color(0.75, 0.75, 0.75), bumpScale: 3, roughness: 0.55 }),
    hipFace: new THREE.MeshStandardMaterial({ ...hipRelief(), color: new THREE.Color(0.62, 0.6, 0.58), bumpScale: 2, roughness: 0.6, side: THREE.DoubleSide }),
    shou: new THREE.MeshStandardMaterial({ color: 0x5e4628, roughness: 0.5, side: THREE.DoubleSide }),
    zou: new THREE.MeshStandardMaterial({ color: 0x4a4a44, roughness: 0.6, side: THREE.DoubleSide }),
    // 戗脊下的灰瓦脊座：远看是一片浅灰褐，不贴瓦面照片（贴上去瓦缝的疏密和屋面对不上）
    seat: new THREE.MeshStandardMaterial({ color: 0x7a746a, roughness: 0.9 }),
    // 华严寺大雄宝殿：门板格窗、匾、琉璃鸱吻
    men: new THREE.MeshStandardMaterial({ ...(men ? menTex(men) : {}), color: 0xe2ddd8, bumpScale: 2, roughness: 0.9 }),
    // 木纹贴图本身很暗，另乘上去才到照片 02 里门柱的亮度
    columnMen: new THREE.MeshStandardMaterial({ ...photo('rough_wood', 1, 2.5, false, 0.3, 0.45), color: new THREE.Color(0xa8765a).multiplyScalar(8) }),
    bian2: new THREE.MeshStandardMaterial({ map: men ? bianTex2(hong ? '' : '大雄寶殿') : null, color: 0xb4aca4, alphaTest: 0.5, roughness: 0.8, side: THREE.DoubleSide }),
    wenHy: new THREE.MeshStandardMaterial({ ...(men && !hong ? chiweiGlaze() : {}), color: 0xd2ccc0, bumpScale: 2, roughness: 0.45 }),
    // 善化寺大雄宝殿：灰陶龙吻、抹红的脊身（照片 05、01）
    wenHui: new THREE.MeshStandardMaterial({ ...(hong ? wenHui() : {}), color: 0x9a9c98, bumpScale: 2, roughness: 0.9 }),
    jiHong: new THREE.MeshStandardMaterial({ ...photo('plastered_wall_04', 0.5, 0.5), color: new THREE.Color(0xa0665a).multiplyScalar(1.4) }),
    // 华严寺大雄宝殿的灰脊：瓦条脊身、抹灰的压带条和线脚、灰陶的兽（照片 01）
    waStack: new THREE.MeshStandardMaterial({ ...tileStack(), bumpScale: 2, roughness: 0.95 }),
    waHui: new THREE.MeshStandardMaterial({ color: 0x7f7b72, roughness: 1 }),
    waCap2: new THREE.MeshStandardMaterial({ color: 0x74726c, roughness: 0.9, side: THREE.DoubleSide }),
    waCap: new THREE.MeshStandardMaterial({ color: 0x565654, roughness: 0.9, side: THREE.DoubleSide }),
    waShou: new THREE.MeshStandardMaterial({ color: 0x3b3a37, roughness: 0.9, side: THREE.DoubleSide }),
    qing: new THREE.MeshStandardMaterial({ color: 0x35514c, roughness: 0.45, side: THREE.DoubleSide }),
    ball: new THREE.MeshStandardMaterial({ color: 0xa45a30, roughness: 0.45 }),
    brick: new THREE.MeshStandardMaterial({ ...photo('brick_wall_08', 0.75, 0.75, false, 0.25, 0.45), color: new THREE.Color(1.1, 1.05, 0.98) }),
    stone: new THREE.MeshStandardMaterial({ ...photo('plastered_wall_04', 0.6, 0.6), color: new THREE.Color(0.95, 0.9, 0.8) }),
  };
}
type Mats = ReturnType<typeof makeMaterials>;
type MatKey = keyof Mats;
type C = Collector<MatKey>;

// ======================================================================
// 斗拱构件（毫米，局部坐标：原点在普拍枋上皮，z 朝外，x 顺墙）
// ======================================================================
const MM = 0.001;
class Frame {
  readonly n: THREE.Vector3;
  readonly t: THREE.Vector3;
  private readonly base: THREE.Matrix4;
  constructor(readonly o: THREE.Vector3, n: [number, number]) {
    this.n = v3(n[0], 0, n[1]).normalize();
    this.t = new THREE.Vector3().crossVectors(UP, this.n).normalize();
    this.base = new THREE.Matrix4()
      .makeTranslation(o.x, o.y, o.z)
      .multiply(new THREE.Matrix4().makeBasis(this.t, UP, this.n))
      .multiply(new THREE.Matrix4().makeScale(MM, MM, MM));
  }
  put(c: C, part: string, mat: MatKey, geo: THREE.BufferGeometry, t: number, y: number, n: number, alongT = false, jump?: number) {
    const m4 = new THREE.Matrix4().makeTranslation(t, y, n);
    if (alongT) m4.multiply(new THREE.Matrix4().makeBasis(v3(0, 0, -1), UP, v3(1, 0, 0)));
    c.add(part, mat, geo, this.base.clone().multiply(m4), undefined, jump);
  }
}

function brackets(h: Hall, splitJumps = false) {
  const F = h.F;
  const U = F.fen;
  const HALF = F.sandou[0] / 2;
  const extrude = (sh: THREE.Shape, thick: number) => {
    const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 5 });
    g.translate(0, 0, -thick / 2);
    g.rotateY(-Math.PI / 2);
    return uvScale(g, MM);
  };
  const gongGeo = (s0: number, s1: number, hh: number, thick: number, cut0 = true, cut1 = true) => {
    const jx = Math.min(16 * U, (s1 - s0) * 0.3);
    const jy = 6 * U;
    const head = 16 * U;
    const full = hh > F.cai;
    const sh = new THREE.Shape();
    sh.moveTo(cut0 ? s0 + jx : s0, 0);
    if (cut1) {
      sh.lineTo(s1 - jx, 0);
      sh.quadraticCurveTo(s1 - 2 * U, U * 0.6, s1, jy);
    } else sh.lineTo(s1, 0);
    if (full && cut1) {
      sh.lineTo(s1, F.cai);
      sh.lineTo(s1 - head, F.cai);
      sh.lineTo(s1 - head, hh);
    } else sh.lineTo(s1, hh);
    if (full && cut0) {
      sh.lineTo(s0 + head, hh);
      sh.lineTo(s0 + head, F.cai);
      sh.lineTo(s0, F.cai);
    } else sh.lineTo(s0, hh);
    if (cut0) {
      sh.lineTo(s0, jy);
      sh.quadraticCurveTo(s0 + 2 * U, U * 0.6, s0 + jx, 0);
    }
    sh.closePath();
    return extrude(sh, thick);
  };
  /** 下昂：底皮在跳头 (jump, y0) 下垂一点，往里按斜率升高；外端昂嘴 */
  const angGeo = (s0: number, jump: number, y0: number) => {
    const sl = F.angSlope;
    const tip = jump + 24 * U;
    const b = (n: number) => y0 - 6 * U + sl * (jump - n);
    const sh = new THREE.Shape();
    sh.moveTo(s0, b(s0));
    sh.lineTo(tip, b(tip));
    sh.lineTo(tip, b(tip) + 3 * U);
    sh.quadraticCurveTo(tip - 14 * U, b(tip - 22 * U) + F.cai * 0.5, tip - 22 * U, b(tip - 22 * U) + F.cai);
    sh.lineTo(s0, b(s0) + F.cai);
    sh.closePath();
    return extrude(sh, F.caiT);
  };
  const shuatouGeo = (s0: number, s1: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(s0, 0);
    sh.lineTo(s1, 0);
    sh.lineTo(s1, 6 * U);
    sh.lineTo(s1 - 12 * U, F.cai);
    sh.lineTo(s0, F.cai);
    return extrude(sh, F.caiT);
  };
  const sandou = (c: C, f: Frame, t: number, y: number, n: number) => {
    const [a, b, ear, ping, qi] = F.sandou;
    f.put(c, 'dou', 'dou', douGeo(a, b, ear, ping, qi), t, y, n);
  };
  const ludou = (c: C, f: Frame, y = 0) => {
    const [a, b, ear, ping, qi] = F.ludou;
    f.put(c, 'ludou', 'dou', douGeo(a, b, ear, ping, qi), 0, y, 0);
  };
  const heng = (c: C, f: Frame, len: number, y: number, n: number) => {
    f.put(c, 'henggong', 'bracket', gongGeo(-len / 2, len / 2, F.cai, F.caiT), 0, y, n, true);
    for (const t of [-len / 2 + HALF, 0, len / 2 - HALF]) sandou(c, f, t, y + F.cai, n);
  };
  const hua = (c: C, f: Frame, y: number, jin: number, jout: number, jump?: number) => {
    f.put(c, 'huagong', 'bracket', gongGeo(jin ? -(jin + HALF) : -60, jout ? jout + HALF : 60, F.zu, F.caiT, jin > 0, jout > 0), 0, y, 0, false, jump);
    if (jout) sandou(c, f, 0, y + F.cai, jout);
    if (jin) sandou(c, f, 0, y + F.cai, -jin);
  };
  const J = F.jumps;
  const NJ = h.NJ;
  const T = h.T;
  /** 外檐一朵：kinds 逐跳“华”或“昂”；col 柱头、bu 补间 */
  const outerSet = (c: C, o: THREE.Vector3, n: [number, number], kind: 'col' | 'bu', diag = false) => {
    const f = new Frame(o, n);
    const kinds = kind === 'col' ? F.kinds : F.kindsBu;
    ludou(c, f);
    heng(c, f, F.nidao, T(0), 0);
    for (let k = 0; k < NJ; k++) {
      const jout = J[k];
      const jin = k < 2 ? J[k] : 0;
      if (kinds[k] === '昂') {
        const ang = angGeo(-(J[0] + 400), jout, T(k) - h.drop(k, kinds));
        f.put(c, 'ang', 'bracket', ang, 0, 0, 0, false, splitJumps ? k + 1 : undefined);
        sandou(c, f, 0, T(k) + F.cai - 6 * U - h.drop(k, kinds), jout);
      } else hua(c, f, T(k), jin, jout, splitJumps ? k + 1 : undefined);
      // 跳头横栱：计心造每跳都有，偷心造只在最外一跳
      if (k < NJ - 1 && F.jixin) {
        heng(c, f, F.guazi, T(k + 1) - h.drop(k, kinds), jout);
        heng(c, f, F.man, T(k + 2) - h.drop(k, kinds), jout);
      }
      if (k > 0) heng(c, f, k === 1 ? F.man : F.nidao, T(k), 0);
    }
    heng(c, f, F.ling, T(NJ) - h.DROP, J[NJ - 1]);
    if (kind === 'col') f.put(c, 'shuatou', 'bracket', shuatouGeo(-J[0], J[NJ - 1] + 26 * U), 0, T(NJ) - h.DROP, 0);
    f.put(c, 'timu', 'bracket', gongGeo(-F.man / 2, F.man / 2, F.timuH, F.timuT), 0, T(NJ + 1) - h.DROP, J[NJ - 1], true);
    // 补间斜栱：两侧各加一缝 45°（只做头两跳）
    if (diag)
      for (const s of [1, -1]) {
        const fd = new Frame(o, [n[0] + s * f.t.x, n[1] + s * f.t.z]);
        const r2 = Math.SQRT2;
        hua(c, fd, T(0), 0, J[0] * r2);
        if (NJ > 1) hua(c, fd, T(1), 0, J[1] * r2);
      }
  };
  /** 转角：两面各出全部跳，45° 再出一缝 */
  const cornerSet = (c: C, k: Column, o: THREE.Vector3) => {
    const sx = Math.sign(k.x);
    const sz = Math.sign(k.z);
    ludou(c, new Frame(o, [0, sz]));
    for (const n of [[sx, 0], [0, sz]] as [number, number][]) {
      const f = new Frame(o, n);
      const s = Math.sign(f.t.x * sx + f.t.z * sz);
      for (let q = 0; q < NJ; q++) {
        if (F.kindsBu[q] === '昂') f.put(c, 'ang', 'bracket', angGeo(0, J[q], T(q) - h.drop(q, F.kindsBu)), 0, 0, 0);
        else hua(c, f, T(q), 0, J[q]);
      }
      const len = F.ling;
      const [a, b] = s > 0 ? [-len / 2, J[NJ - 1] + 380] : [-(J[NJ - 1] + 380), len / 2];
      f.put(c, 'henggong', 'bracket', gongGeo(a, b, F.cai, F.caiT), 0, T(NJ) - h.DROP, J[NJ - 1], true);
      f.put(c, 'shuatou', 'bracket', shuatouGeo(0, J[NJ - 1] + 26 * U), 0, T(NJ) - h.DROP, 0);
      const [t0, t1] = s > 0 ? [-F.man / 2, J[NJ - 1] + 450] : [-(J[NJ - 1] + 450), F.man / 2];
      f.put(c, 'timu', 'bracket', gongGeo(t0, t1, F.timuH, F.timuT), 0, T(NJ + 1) - h.DROP, J[NJ - 1], true);
    }
    const fd = new Frame(o, [sx, sz]);
    const r2 = Math.SQRT2;
    for (let q = 0; q < NJ; q++) {
      if (F.kindsBu[q] === '昂') fd.put(c, 'ang', 'bracket', angGeo(-300, J[q] * r2, T(q) - h.drop(q, F.kindsBu)), 0, 0, 0);
      else hua(c, fd, T(q), q === 0 ? J[0] * 0.8 : 0, J[q] * r2);
    }
    fd.put(c, 'shuatou', 'bracket', shuatouGeo(-300, J[NJ - 1] * r2 + 40 * U), 0, T(NJ) - h.DROP, 0);
  };
  /** 内柱上一朵：前后各出一跳，托梁 */
  const innerSet = (c: C, o: THREE.Vector3, n: [number, number]) => {
    const f = new Frame(o, n);
    ludou(c, f);
    heng(c, f, F.nidao, T(0), 0);
    hua(c, f, T(0), J[0], J[0]);
  };
  return { outerSet, cornerSet, innerSet };
}

// ======================================================================
// 组装
// ======================================================================
function tie(c: C, h: Hall, a: Column, b: Column, cut = false) {
  const [laneH, laneT] = h.LANE;
  const [puW, puH] = h.PUPAI;
  boxBetween(c, 'lane', 'fang', v3(a.x, a.top - laneH / 2, a.z), v3(b.x, b.top - laneH / 2, b.z), laneT, laneH);
  const d = v3(b.x - a.x, 0, b.z - a.z).normalize();
  const e0 = cut ? -a.dia / 2 : a.corner ? 0.3 : 0, e1 = cut ? -b.dia / 2 : b.corner ? 0.3 : 0;
  boxBetween(c, 'pupai', 'fang', v3(a.x - d.x * e0, a.top + puH / 2, a.z - d.z * e0), v3(b.x + d.x * e1, b.top + puH / 2, b.z + d.z * e1), puW, puH);
}

// 整殿和单缝导读用相同的分段、层高和柱位，缝号从 1 开始。
function addFrames(c: C, h: Hall, B: ReturnType<typeof brackets>, first: number, end: number) {
  const bt = h.beam[1];
  const { zR, yR, nT, LEVELS, COLUMNS, Db, XS } = h;
  const TU = h.TU;
  const post = (x: number, z: number, y0: number, y1: number, w = 0.26) => {
    const hh = y1 - y0;
    if (hh < 0.04) return;
    const ht = Math.min(0.45, hh);
    const g = tuofengGeo(Math.min(1.1, 0.5 + ht), ht, w, 1);
    g.rotateY(Math.PI / 2);
    c.add('tuofeng', 'beam', g, new THREE.Matrix4().makeTranslation(x, y0, z));
    if (hh > ht) boxBetween(c, 'tuofeng', 'beam', v3(x, y0 + ht, z), v3(x, y1, z), w, w);
  };
  const brace = (a: THREE.Vector3, b: THREE.Vector3) => boxBetween(c, 'chashou', 'beam', a, b, h.upper.csT, h.upper.csH);
  const j0 = h.F.jumps[0] / 1000;
  for (let i = first; i < end; i++) {
    const x = XS[i - 1];
    const kMax = h.kMaxAt(x);
    const cols = COLUMNS.filter((k) => k.inner && k.i === i);
    for (const k of cols) B.innerSet(c, v3(k.x, k.top, k.z), [0, 1]);
    let prev: (typeof LEVELS)[number] | null = null;
    for (const L of LEVELS) {
      if (L.k > kMax || !L.exists) continue;
      const z0 = L.k === 0 ? Db : L.z;
      const isThrough = (k: Column) => k.reach > L.k;
      const cuts = cols.filter((k) => Math.abs(k.z) < z0 - 0.05 && (L.k === 0 || isThrough(k))).sort((a, b) => b.z - a.z);
      const pts: { z: number; col: Column | null }[] = [{ z: z0, col: null }, ...cuts.map((k) => ({ z: k.z, col: k })), { z: -z0, col: null }];
      const hh = L.top - L.bot;
      const t = L.k === 0 ? bt : h.upper.t;
      for (let q = 0; q < pts.length - 1; q++) {
        const A = pts[q], Bq = pts[q + 1];
        if (A.col && Bq.col && isThrough(A.col) && isThrough(Bq.col)) continue;
        const za = A.col ? A.z : A.z + (L.k === 0 ? j0 : 0.3);
        const zb = Bq.col ? Bq.z : Bq.z - (L.k === 0 ? j0 : 0.3);
        const part = L.k === 0 ? (Math.abs(za - zb) > 9 ? 'dafu' : 'rufu') : L.k === nT - 2 ? 'pingliang' : 'dafu';
        boxBetween(c, part, 'beam', v3(x, L.bot + hh / 2, za), v3(x, L.bot + hh / 2, zb), t, hh);
      }
      // 这层梁两端下面的驼峰、蜀柱，坐在下一层梁上
      if (prev && L.k > 0) for (const s of [1, -1]) post(x, s * L.z, prev.top, L.bot);
      prev = L;
    }
    // 各道槫下：有这层梁就坐在梁头上，没有就从下面的梁上立蜀柱（有内柱顶着的除外）
    for (let k = 1; k <= Math.min(kMax, nT - 2); k++) {
      const L = LEVELS[k];
      for (const s of [1, -1]) {
        if (cols.some((cc) => cc.reach === k && Math.abs(cc.z - s * zR[k]) < 0.4) && !L.exists) continue;
        const below = [...LEVELS].reverse().find((q) => q.exists && q.k <= k && q.k <= kMax)!;
        post(x, s * zR[k], below.top, yR[k] - TU, 0.2);
      }
    }
    if (h.kMaxAt(x) >= nT - 2 && Math.abs(x) <= h.Wb - h.Db + h.PUSH + 0.05) {
      const top = [...LEVELS].reverse().find((q) => q.exists)!;
      post(x, 0, top.top, yR[nT - 1] - TU);
      const zt = top.k === 0 ? Db - 0.5 : top.z - 0.1;
      for (const s of [1, -1]) brace(v3(x, top.top, s * zt), v3(x, yR[nT - 1] - TU, s * 0.15));
    }
  }
}

// 导读只取选中的构件，沿用整殿中的木材和贴图。
function studyMeshes(c: C, model: BuiltModel) {
  const materials = {} as Record<MatKey, THREE.Material>;
  for (const { mat, part } of c.buckets.values()) {
    materials[mat] = model.meshes.find(m => m.userData.part === part)!.userData.material;
  }
  return c.build(materials);
}

/** 在原柱头位置单独生成一朵。与整殿共用铺作算法，不把相邻的补间铺作带入侧视图。 */
export function frontBracket(h: Hall, column: Column, model: BuiltModel) {
  const c = new Collector<MatKey>(h.table);
  // 细看时两道昂需要独立的深度偏移。整殿保持原来的合批方式。
  brackets(h, true).outerSet(c, v3(column.x, column.top + h.PUPAI[1], column.z), [0, 1], 'col');
  return studyMeshes(c, model);
}

/** 稷王庙：一缝梁架和相邻一间，补间在两柱正中。前檐左柱头从头到尾只有一份。 */
export function frameAndBay(h: Hall, model: BuiltModel, i: number) {
  const row = h.COLUMNS.filter(k => k.i === i).sort((a, b) => b.z - a.z);
  const left = row[0], rear = row[row.length - 1];
  const right = h.COLUMNS.find(k => k.i === i + 1 && k.r === 0)!;
  const top = (k: Column) => v3(k.x, k.top + h.PUPAI[1], k.z);
  const mid = top(left).lerp(top(right), 0.5);
  const B = brackets(h, true);
  const collect = (add: (c: C) => void) => {
    const c = new Collector<MatKey>(h.table);
    add(c);
    return studyMeshes(c, model);
  };
  // 单缝取柱宽范围内的普拍枋断面。展开到整间时只补足两柱之间的一段。
  const cap = (c: C, k: Column) => {
    const [depth, height] = h.PUPAI;
    box(c, 'pupai', 'fang', k.dia, height, depth, k.x, k.top + height / 2, k.z);
  };
  const support = collect(c => cap(c, left));
  const frame = collect(c => {
    cap(c, rear);
    addFrames(c, h, B, i, i + 1);
    B.outerSet(c, top(rear), [0, -1], 'col');
  });
  const bay = collect(c => {
    cap(c, right);
    tie(c, h, left, right, true);
    B.outerSet(c, top(right), [0, 1], 'col');
  });
  const post = collect(c => B.outerSet(c, top(left), [0, 1], 'col'));
  const between = collect(c => B.outerSet(c, mid, [0, 1], 'bu'));
  return { row, left, right, mid, support, frame, bay, post, between };
}

/** 一口气建完（同比例对比页用） */
export function buildHall(h: Hall): BuiltModel {
  return runSteps(hallSteps(h));
}
/** 分段建，台基、柱、铺作、梁架、屋面、合成等各段之间让出主线程，免得慢处理器上页面卡一秒左右（模型页用；2026-12-15，外部评估 8.4） */
export function buildHallAsync(h: Hall): Promise<BuiltModel> {
  return runStepsAsync(hallSteps(h));
}
function* hallSteps(h: Hall): Generator<void, BuiltModel, void> {
  const look = lookOf(h);
  // 门板贴图只分两种宽度：左右两间一种，明间一种
  const doors = h.front.flatMap((k, q) => (k === '板门' ? [q] : []));
  const mats = makeMaterials(look, h.humen ? [menSpec(h, doors[0]), menSpec(h, Math.floor(h.front.length / 2))] : null, h.waji?.hong);
  const c: C = new Collector<MatKey>(h.table);
  const group = new THREE.Group();
  const [ph, pOut] = h.platform;
  group.position.y = ph;
  const layers = Object.fromEntries(LAYERS.map((l) => {
    const g = new THREE.Group();
    g.name = l;
    group.add(g);
    return [l, g];
  })) as Record<Layer, THREE.Group>;
  const { Wb, Db, XS, NI, NR, COLUMNS, F, NJ, T, PUPAI, LANE } = h;
  const mm = (v: number) => v / 1000;
  const col = (i: number, r: number) => COLUMNS.find((k) => k.i === i && k.r === r);
  const puTop = (k: Column) => v3(k.x, k.top + (k.inner ? 0 : PUPAI[1]), k.z);
  const B = brackets(h);

  // ---- 台明、佛坛 ----
  {
    const x1 = Wb + pOut, z1 = Db + pOut;
    box(c, 'taiming', 'brick', x1 * 2 - 0.1, ph - 0.15, z1 * 2 - 0.1, 0, -ph / 2 - 0.075, 0);
    box(c, 'taiming', 'stone', x1 * 2, 0.15, z1 * 2, 0, -0.075, 0);
    box(c, 'taiming', 'floorIn', Wb * 2, 0.012, Db * 2, 0, 0.006, 0);
    const stair = (w: number, z0: number, top: number) => {
      const steps = Math.max(2, Math.round(top / 0.16));
      for (let s = 0; s < steps; s++) {
        const hh = top * (1 - s / steps);
        box(c, 'taiming', 'stone', w, hh, 0.32, 0, -ph + hh / 2, z0 + 0.32 * (s + 0.5));
      }
    };
    const sw = Math.min(XS[Math.ceil(NI / 2)] - XS[Math.floor(NI / 2) - 1] + 0.4, Wb);
    if (!h.yuetai) stair(sw, z1, ph);
    else {
      const [yw, yd, drop] = h.yuetai.v;
      const zf = Db + yd;
      const top = ph - drop;
      const len = zf - z1;
      const zc = z1 + len / 2;
      box(c, 'yuetai', 'brick', yw - 0.1, top - 0.15, len - 0.05, 0, -ph + (top - 0.15) / 2, zc - 0.025);
      box(c, 'yuetai', 'stone', yw, 0.15, len, 0, -drop - 0.075, zc);
      box(c, 'yuetai', 'floorIn', yw - 1, 0.012, len - 0.5, 0, -drop + 0.006, zc - 0.25);
      if (h.yuetai.ramp) {
        // 慢道：砖铺的斜坡，两边压一条石
        const [rw, rl] = h.yuetai.ramp;
        const wedge = (mat: MatKey, w: number, x: number, up: number) => {
          const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(rl, 0), new THREE.Vector2(0, top + up)]), { depth: w, bevelEnabled: false });
          c.add('yuetai', mat, g.rotateY(-Math.PI / 2), new THREE.Matrix4().makeTranslation(x + w / 2, -ph, zf));
        };
        wedge('floorIn', rw - 0.6, 0, 0);
        for (const k of [-1, 1]) wedge('stone', 0.35, k * (rw / 2 - 0.175), 0.02);
      } else stair(sw, zf, top);
      if (h.yuetai.rail) {
        // 石栏杆：望柱、栏板、寻杖。月台两侧和前沿（正中留口）、台明前沿剩下的两段和两侧
        const [rh, gap] = h.yuetai.rail;
        const run = (x0: number, za: number, xb: number, zb: number, y: number) => {
          const L = Math.hypot(xb - x0, zb - za);
          const n = Math.max(1, Math.round(L / gap));
          const turn = Math.atan2(xb - x0, zb - za);
          const at = (t: number, yy: number) => new THREE.Matrix4().makeRotationY(turn).setPosition(x0 + (xb - x0) * t, yy, za + (zb - za) * t);
          for (let i = 0; i <= n; i++) {
            c.add('shilan', 'stone', new THREE.BoxGeometry(0.2, rh * 0.8, 0.2), at(i / n, y + rh * 0.4));
            c.add('shilan', 'stone', new THREE.SphereGeometry(rh * 0.11, 12, 8), at(i / n, y + rh * 0.89));
            if (i === n) break;
            c.add('shilan', 'stone', new THREE.BoxGeometry(0.1, rh * 0.42, L / n - 0.2), at((i + 0.5) / n, y + rh * 0.21));
            c.add('shilan', 'stone', new THREE.BoxGeometry(0.12, 0.1, L / n - 0.2), at((i + 0.5) / n, y + rh * 0.64));
          }
        };
        const xe = yw / 2 - 0.15, ze = zf - 0.15;
        for (const k of [-1, 1]) {
          run(k * xe, z1 + 0.1, k * xe, ze, -drop);
          run(k * (sw / 2 + 0.1), ze, k * xe, ze, -drop);
          run(k * (yw / 2 + 0.1), z1 - 0.15, k * (x1 - 0.15), z1 - 0.15, 0);
          run(k * (x1 - 0.15), -z1 + 0.15, k * (x1 - 0.15), z1 - 0.15, 0);
        }
      }
    }
    for (const [x0, z0, xx, zz] of Object.values(h.fotan).map((b) => b.map(mm))) {
      box(c, 'fotan', 'brick', xx - x0, h.fotanH - 0.1, zz - z0, (x0 + xx) / 2, (h.fotanH - 0.1) / 2, (z0 + zz) / 2);
      box(c, 'fotan', 'stone', xx - x0 + 0.08, 0.1, zz - z0 + 0.08, (x0 + xx) / 2, h.fotanH - 0.05, (z0 + zz) / 2);
    }
  }

  yield;
  // ---- 柱、柱础 ----
  const columnMeshes: THREE.Mesh[] = [];
  for (const k of COLUMNS) {
    const r0 = k.dia / 2;
    const r1 = Math.min(r0, F.ludou[0] / 2000);
    const top = k.top;
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(r0, 0), new THREE.Vector2(r1, top - 0.15), new THREE.Vector2(r1 * 0.88, top), new THREE.Vector2(0, top)];
    const lathe = new THREE.LatheGeometry(pts, 24);
    const lx = !k.inner && (k.i === 1 || k.i === NI) ? -Math.sign(k.x) * 0 + Math.sign(k.x) * h.cejS : 0;
    const lz = !k.inner && (k.r === 0 || k.r === NR - 1) ? Math.sign(k.z) * h.cejF : 0;
    if (lx || lz) {
      const pos = lathe.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const dy = top - pos.getY(i);
        pos.setXYZ(i, pos.getX(i) + lx * dy, pos.getY(i), pos.getZ(i) + lz * dy);
      }
      lathe.computeVertexNormals();
    }
    // 华严寺、善化寺大雄宝殿门两边的檐柱和门同色油饰（各自的照片 02、01）
    const byDoor = h.humen && k.r === 0 && (h.front[k.i - 1] === '板门' || h.front[k.i - 2] === '板门');
    const mesh = new THREE.Mesh(lathe, byDoor ? mats.columnMen : mats.column);
    mesh.position.set(k.x, 0, k.z);
    mesh.userData = { part: k.inner ? 'neizhu' : 'zhu', col: k.id };
    layers['柱'].add(mesh);
    columnMeshes.push(mesh);
    const s = k.dia * 1.6;
    box(c, 'zhuchu', 'stone', s, 0.1, s, k.x + lx * top, 0.05, k.z + lz * top);
  }

  yield;
  // ---- 阑额、普拍枋 ----
  const laneH = LANE[0];
  interface Side { cols: Column[]; out: [number, number]; bu: number[] }
  const cs = COLUMNS.filter((k) => !k.inner);
  const sides: Side[] = [
    { cols: cs.filter((k) => k.r === 0).sort((a, b) => a.x - b.x), out: [0, 1], bu: h.bujian.front },
    { cols: cs.filter((k) => k.i === NI).sort((a, b) => b.z - a.z), out: [1, 0], bu: h.bujian.side },
    { cols: cs.filter((k) => k.r === NR - 1).sort((a, b) => b.x - a.x), out: [0, -1], bu: [...h.bujian.front].reverse() },
    { cols: cs.filter((k) => k.i === 1).sort((a, b) => a.z - b.z), out: [-1, 0], bu: [...h.bujian.side].reverse() },
  ];
  for (const s of sides) for (let q = 0; q < s.cols.length - 1; q++) tie(c, h, s.cols[q], s.cols[q + 1]);

  yield;
  // ---- 外檐铺作 ----
  const diagBays = new Set((h.has('diagBu') ? (h.P.diagBu.value as number[]) : []).map((v) => v - 1));
  for (const s of sides) {
    s.cols.forEach((k, q) => {
      if (k.corner) {
        if (q === 0) B.cornerSet(c, k, puTop(k));
      } else B.outerSet(c, puTop(k), s.out, 'col');
      if (q < s.cols.length - 1) {
        const n = s.bu[q] ?? 1;
        const a = puTop(k), b = puTop(s.cols[q + 1]);
        const isFront = s.out[0] === 0;
        for (let t = 1; t <= n; t++) B.outerSet(c, a.clone().lerp(b, t / (n + 1)), s.out, 'bu', isFront && diagBays.has(s.out[1] > 0 ? q : NI - 2 - q));
      }
    });
  }
  // 柱头枋、罗汉枋
  const line = (s: Side, y: number, n: number, ext = 0) => {
    const last = s.cols.length - 1;
    const dir = v3(s.cols[last].x - s.cols[0].x, 0, s.cols[last].z - s.cols[0].z).normalize();
    return s.cols.map((k, q) => {
      const p = puTop(k).add(v3(s.out[0] * n, y, s.out[1] * n));
      const e = q === 0 ? -(n + ext) : q === last ? n + ext : 0;
      return p.addScaledVector(dir, e);
    });
  };
  const run = (pts: THREE.Vector3[], fn: (a: THREE.Vector3, b: THREE.Vector3) => void) => pts.slice(1).forEach((b, i) => fn(pts[i], b));
  const fh = F.cai / 1000, ft = F.caiT / 1000;
  for (const s of sides) {
    for (let k = 1; k <= NJ + 1; k++) run(line(s, mm(T(k)) + fh / 2, 0), (a, b) => boxBetween(c, 'fang', 'fang', a, b, ft, fh));
    if (F.jixin) for (let k = 0; k < NJ - 1; k++) run(line(s, mm(T(k + 3) - h.drop(k)) + fh / 2, mm(F.jumps[k])), (a, b) => boxBetween(c, 'fang', 'fang', a, b, ft, fh));
  }
  const tr = h.F.tuan / 2000;
  for (const s of sides) run(line(s, mm(T(NJ + 1) - h.DROP + F.timuH) + tr, mm(F.jumps[NJ - 1]), 0.3), (a, b) => cylBetween(c, 'liaofeng', 'beam', a, b, tr));
  // 栱眼壁
  for (const s of sides)
    for (let q = 0; q < s.cols.length - 1; q++) {
      const A = puTop(s.cols[q]), Bp = puTop(s.cols[q + 1]);
      const y1 = mm(T(1));
      boxBetween(c, 'gongyan', 'plaster', A.setY(A.y + y1 / 2), Bp.setY(Bp.y + y1 / 2), 0.08, y1, s.out);
    }

  yield;
  // ---- 梁架：每一缝一层层往上。每层按升过这层的内柱分段，两头都是这种柱子的那段不做（柱子直接往上） ----
  addFrames(c, h, B, 2, NI);
  const { zR, yR, nT } = h;

  yield;
  // ---- 槫：伸到戗脊下 ----
  {
    const liaoZ = zR[0];
    for (let k = 1; k < nT; k++) {
      const z = zR[k];
      const xe = Wb + h.REACH - (liaoZ - z) * 0.98 + h.pushZ(z);
      for (const s of k === nT - 1 ? [0] : [1, -1]) cylBetween(c, 'tuan', 'beam', v3(-xe, yR[k] - tr, s * z), v3(xe, yR[k] - tr, s * z), tr);
      // 两山的槫
      if (k < nT - 1) for (const sx of [1, -1]) cylBetween(c, 'tuan', 'beam', v3(sx * xe, yR[k] - tr, -z), v3(sx * xe, yR[k] - tr, z), tr);
    }
  }

  yield;
  // ---- 墙、门窗 ----
  {
    const wt = h.wall;
    const hw = wt / 2;
    const laneB = (k: Column) => k.top - laneH;
    const wall = (x0: number, x1: number, z0: number, z1: number, top: number, out: [number, number]) => {
      const base = Math.min(0.7, top);
      box(c, 'qiang', 'brick', x1 - x0, base, z1 - z0, (x0 + x1) / 2, base / 2, (z0 + z1) / 2, out);
      box(c, 'qiang', 'redWall', x1 - x0 - 0.02, top - base, z1 - z0 - 0.02, (x0 + x1) / 2, (top + base) / 2, (z0 + z1) / 2, out);
    };
    const [dh] = h.door;
    const openings = (row: 0 | 1, kinds: string[]) => {
      const z = row === 0 ? Db : -Db;
      const out: [number, number] = [0, row === 0 ? 1 : -1];
      kinds.forEach((kind, q) => {
        const a0 = col(q + 1, row === 0 ? 0 : NR - 1)!, b0 = col(q + 2, row === 0 ? 0 : NR - 1)!;
        const a = a0.x + 0.22, b = b0.x - 0.22;
        const w = b - a, cx = (a + b) / 2;
        const top = Math.min(laneB(a0), laneB(b0)) - 0.05;
        if (kind === '墙') {
          wall(a0.x - (q === 0 ? hw : 0), b0.x + (q === kinds.length - 1 ? hw : 0), z - hw, z + hw, top, out);
          return;
        }
        if (h.humen && kind === '板门') {
          // 壶门（照片 02）：整面门板带格窗，中间挖出花边门洞
          c.add('gezi', 'men', menGeo(menSpec(h, q), q === Math.floor(kinds.length / 2) ? 1 : 0), new THREE.Matrix4().makeTranslation(cx, 0, z), out);
          box(c, 'gezi', 'red', w, 0.14, 0.22, cx, 0.07, z, out);
          return;
        }
        const ddh = Math.min(dh, top - 0.4);
        if (kind === '窗') {
          wall(a, b, z - hw * 0.6, z + hw * 0.6, 0.9, out);
          for (let n = 0; n < 15; n++) box(c, 'chuang', 'red', 0.06, ddh - 1.0, 0.06, a + ((n + 0.5) * w) / 15, 0.9 + (ddh - 0.9) / 2, z, out);
          box(c, 'chuang', 'paper', w, ddh - 0.9, 0.01, cx, 0.9 + (ddh - 0.9) / 2, z - 0.05 * out[1], out);
        } else {
          const mat: MatKey = kind === '板门' ? 'banmen' : 'gezi';
          c.add('gezi', mat, new THREE.PlaneGeometry(w - 0.2, ddh - 0.12), new THREE.Matrix4().makeTranslation(cx, 0.12 + (ddh - 0.12) / 2, z), out);
          box(c, 'gezi', 'red', w, 0.14, 0.22, cx, 0.07, z, out);
        }
        box(c, 'gezi', 'red', w, 0.16, 0.22, cx, ddh + 0.08, z, out);
        for (const x of [a + 0.07, b - 0.07]) box(c, 'gezi', 'red', 0.14, top, 0.2, x, top / 2, z, out);
        if (top - ddh - 0.16 > 0.02) box(c, 'gezi', 'plank', w, top - ddh - 0.16, 0.06, cx, (top + ddh + 0.16) / 2, z, out);
      });
    };
    openings(0, h.front);
    openings(1, h.back);
    if (h.bian && look.bian) {
      const [bw, bh, lean] = h.bian;
      const k = col(Math.ceil(NI / 2), 0)!;
      // 上半挡住明间补间铺作、下沿到槅扇上的横窗，中心约在阑额底以上 0.5 米（照片 01、08）；前倾按上沿比下沿往外挑多少
      const tilt = Math.asin(Math.min(0.9, lean / bh));
      const y = laneB(k) + 0.5;
      const z = Db + BIAN_OUT + (bh / 2) * Math.sin(tilt);
      const m = new THREE.Matrix4().compose(v3(0, y, z), new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), tilt), v3(1, 1, 1));
      c.add('bian', 'bian', new THREE.PlaneGeometry(bw, bh), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.045)), [0, 1]);
      const [l, t, r, b] = BIAN_BODY;
      const [bx, by] = [bw * (r - l), bh * (b - t)];
      c.add('bian', 'red', worldUV(new THREE.BoxGeometry(bx, by, 0.08), bx, by, 0.08), m.clone().multiply(new THREE.Matrix4().makeTranslation(bw * ((l + r) / 2 - 0.5), bh * (0.5 - (t + b) / 2), 0)), [0, 1]);
    }
    if (h.bian2) {
      // 明间两块匾（照片 12、02）：竖匾“大雄寶殿”挂在斗拱外面、上沿前倾，横匾“調御丈夫”在它下面
      const lane = laneB(col(Math.ceil(NI / 2), 0)!);
      const [shuDown, hengDown] = h.bian2.pos;
      const hang = (which: 'shu' | 'heng', [bw, bh, lean]: number[], bottom: number, z0: number) => {
        const tilt = Math.asin(Math.min(0.9, lean / bh));
        const m = new THREE.Matrix4().compose(v3(0, bottom + (bh / 2) * Math.cos(tilt), z0 + lean / 2), new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), tilt), v3(1, 1, 1));
        const put = (mat: MatKey, g: THREE.BufferGeometry, x: number, y: number, z: number) => c.add('bian', mat, g, m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)), [0, 1]);
        put('bian2', bianFace(which, bw, bh), 0, 0, 0.05);
        const [l, t, r, b] = which === 'shu' ? SHU_BODY : [0, 0, 1, 1];
        const [x, y] = [bw * (r - l), bh * (b - t)];
        put('red', worldUV(new THREE.BoxGeometry(x, y, 0.08), x, y, 0.08), bw * ((l + r) / 2 - 0.5), bh * (0.5 - (t + b) / 2), 0);
      };
      if (h.bian2.heng) hang('heng', h.bian2.heng, lane - hengDown - h.bian2.heng[1], Db + 0.35);
      hang('shu', h.bian2.shu, lane - shuDown, Db + 0.7);
    }
    const sideTop = laneB(col(1, Math.floor(NR / 2))!) - 0.05;
    for (const sx of [1, -1]) wall(sx * Wb - hw, sx * Wb + hw, -Db + hw, Db - hw, sideTop, [sx, 0]);
  }

  yield;
  // ---- 屋面、椽 ----
  const rafters: THREE.Matrix4[] = [];
  const flies: THREE.Matrix4[] = [];
  const spec = h.ROOF;
  const roof = buildRoof(spec);
  const Yr = h.YR;
  {
    const s = roof.surface;
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const ch = h.chong;
    // 檐角往外冲的一段；起翘可以更长（参数表的 liftLen），两样分开算
    const chLen = Math.min(7, spec.D * 0.45);
    const warp = (x: number, z: number): [number, number] => {
      const ax = Math.abs(x), az = Math.abs(z);
      const fx = clamp((ax - (spec.W - chLen)) / chLen), fz = clamp((az - (spec.D - chLen)) / chLen);
      return [x + Math.sign(x) * ch * fz * fz * fx, z + Math.sign(z) * ch * fx * fx * fz];
    };
    const warped = (p: number[]): number[] => {
      const [x, z] = warp(p[0], p[2]);
      return [x, p[1], z];
    };
    const M = new THREE.Matrix4().makeTranslation(0, Yr, 0);
    for (const g of [roof.base, roof.ribs, roof.wood]) {
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const [x, z] = warp(pos.getX(i), pos.getZ(i));
        pos.setX(i, x);
        pos.setZ(i, z);
      }
      if (g.getAttribute('color')) g.deleteAttribute('color');
    }
    for (const pts of roof.hipRidges) for (const p of pts) [p.x, p.z] = warp(p.x, p.z);
    for (const e of roof.tileEnds) e.pos = warped(e.pos) as typeof e.pos;
    c.add('wamian', 'tile', roof.base, M);
    c.add('wamian', 'rib', roof.ribs, M);
    if (roof.ribsGlaze) c.add('jianbian', 'glaze', roof.ribsGlaze, M);
    c.add('wamian', 'under', roof.wood, M);
    const [chuishou, zoushou, xianren, taoshou] = [chuishouGeo(), zoushouGeo(), xianrenGeo(), taoshouGeo()];
    const te = tileEndGeometry().clone();
    te.deleteAttribute('color');
    const k = (spec.tileRow ?? 0.3) / 0.3;
    const q = new THREE.Quaternion();
    for (const { pos, facing, sign } of roof.tileEnds) {
      q.setFromAxisAngle(UP, facing === 'z' ? (sign > 0 ? 0 : Math.PI) : (sign * Math.PI) / 2);
      c.add(roof.ribsGlaze ? 'jianbian' : 'wamian', roof.ribsGlaze ? 'glaze' : 'ridgeTile', te, new THREE.Matrix4().compose(v3(pos[0], pos[1] + 0.03 + Yr, pos[2]), q, v3(k, k, k)));
    }
    /** 把一件兽摆在戗脊上，头朝外；fromEnd 是离檐角多远（顺着脊量），y 是底离 curve 多高 */
    const beastOn = (curve: THREE.Curve<THREE.Vector3>, geo: THREE.BufferGeometry, mat: MatKey, fromEnd: number, size: number, y: number) => {
      const t = Math.max(0, Math.min(1, 1 - fromEnd / curve.getLength()));
      const p = curve.getPointAt(t), dir = curve.getTangentAt(t);
      const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-dir.z, dir.x));
      c.add('chuishou', mat, geo, new THREE.Matrix4().compose(v3(p.x, p.y + y, p.z), q, v3(size, size, size)));
    };
    if (h.waji)
      for (const pts of roof.hipRidges) {
        // 瓦条垒的灰脊（华严寺大雄宝殿，照片 01）：两边一道圆的压带条压住瓦垄头，上面薄瓦条平垒，一道线脚，顶上扣筒瓦；
        // 垂兽往外一段是矮脊，顶上也扣筒瓦，排着小兽
        const w = h.waji;
        const curve = new THREE.CatmullRomCurve3(pts.map((p) => p.clone().setY(p.y + Yr)), false, 'centripetal');
        const at = w.chuishouAt * curve.getLength();
        const tb = 1 - at / curve.getLength();
        const back = subCurve(curve, 0, tb), front = subCurve(curve, tb, 1);
        const R = 0.13, xian = 0.05;
        for (const s of [1, -1]) {
          const tube = new THREE.TubeGeometry(sideCurve(curve, s * (w.w / 2 + 0.05), w.dai * 0.5), 60, w.dai * 0.5, 10, false);
          tube.deleteAttribute('normal'); // ridgeSweep 不带法线，混在一起合成会整组丢掉
          c.add('ji', 'waHui', tube);
          // 檐角一头封成平圆头
          const tip = new THREE.CylinderGeometry(w.dai * 0.5, w.dai * 0.5, 0.05, 10);
          tip.deleteAttribute('normal');
          const line = sideCurve(curve, s * (w.w / 2 + 0.05), w.dai * 0.5);
          c.add('ji', 'waHui', tip, new THREE.Matrix4().compose(line.getPointAt(1), new THREE.Quaternion().setFromUnitVectors(UP, line.getTangentAt(1)), v3(1, 1, 1)));
        }
        // 垫在脊下、填住瓦垄头的一层；到檐角收浅，不伸到檐口下面
        c.add('ji', 'waHui', flipFaces(ridgeSweep(subCurve(curve, 0, 0.965), w.w + 0.1, 0.34, w.dai * 0.5, 1)));
        c.add('ji', 'waHui', flipFaces(ridgeSweep(subCurve(curve, 0.96, 1), w.w + 0.1, 0.13, w.dai * 0.5, 1)));
        c.add('ji', w.hong ? 'jiHong' : 'waStack', flipFaces(ridgeSweep(back, w.w, 0, w.stack, 1.6)));
        c.add('ji', 'waHui', flipFaces(ridgeSweep(back, w.w + 0.1, -w.stack, w.stack + xian, 1)));
        c.add('ji', 'waStack', flipFaces(ridgeSweep(back, R * 1.6, -w.stack, w.top - R, 1.6)));
        c.add('ji', 'waStack', flipFaces(ridgeSweep(front, w.w * 0.8, 0, w.front - R, 1.6)));
        for (const [cv, y] of [[back, w.top - R], [front, w.front - R]] as const) {
          const [dark, light] = capTiles(cv, R, y);
          c.add('ji', 'waCap', dark);
          c.add('ji', 'waCap2', light);
        }
        beastOn(curve, chuishouTallGeo(), 'waShou', at - 0.2, w.chuishou, w.dai);
        // 最前端的一件当骑凤仙人做，其余当蹲兽做：照片上太小，看不清是什么
        for (let i = 0; i < w.zouN; i++) beastOn(curve, i ? zoushou : xianren, 'waShou', 0.25 + i * w.zouGap, w.zou, w.front - 0.03);
      }
    else for (const pts of roof.hipRidges) {
      // 戗脊：给了 ridge[2]（戗脊露出屋面多高）就按它，否则约 0.3 米
      const hr = (h.ridge[2] ?? 0.4) / 2;
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => p.clone().setY(p.y + Yr + hr * 0.6)), false, 'centripetal');
      if (!h.deco) {
        c.add('ji', 'ridgeTile', new THREE.TubeGeometry(curve, pts.length * 3, hr, 6, false));
        continue;
      }
      // 三清殿：琉璃戗脊是一道窄脊，两面有花（照片 01）
      const d = h.deco;
      // 照片上戗脊上皮和圆管的一样高，但琉璃花脊只露出上面约 0.4 米，下面是灰瓦垒的脊座，从正面看像屋面接上去。
      // curve 比屋面的戗脊线高 0.6 hr；脊座宽 0.8 米、到戗脊线以上 0.3 米，花脊在它上面
      const top = hr;
      const seat = 0.3 - hr * 0.6;
      // 垂兽以下（兽前）一段没有琉璃花脊，只是一道矮的灰瓦脊，上皮比兽后低 d.front（照片 01 两头檐角）
      const len = curve.getLength();
      const at = d.chuishouAt * len;
      const tb = 1 - at / len;
      const back = subCurve(curve, 0, tb), front = subCurve(curve, tb, 1);
      const frontTop = top - d.front;
      // ridgeSweep 的面朝里：花脊和矮脊翻过来，不然烘出来的明暗是里侧的、发黑；
      // 脊座别翻：翻了朝外的一面露出来，正面看是一条浅色宽带，照片 01 上没有
      c.add('ji', 'seat', ridgeSweep(back, 0.8, hr * 0.6 + 0.3, seat, 1));
      c.add('ji', 'hipFace', flipFaces(ridgeSweep(back, d.hipW, -seat + 0.04, top, 1.6)));
      c.add('ji', 'rib', flipFaces(ridgeSweep(front, 0.3, hr * 0.6 + 0.3, frontTop, 0.6)));
      // 垂兽、走兽、骑凤仙人，都朝外（顺着戗脊往下的方向）。垂兽黄褐釉；走兽暗灰，仙人青绿（照片 01）
      const beast = (geo: THREE.BufferGeometry, mat: MatKey, fromEnd: number, size: number, y: number) => beastOn(curve, geo, mat, fromEnd, size, y - 0.05);
      beast(chuishou, 'shou', at, d.chuishou, top);
      beast(xianren, 'qing', 0.4, d.zou * 1.1, frontTop);
      for (let s2 = 0.4 + d.zouGap; s2 < at - d.chuishou * 0.6; s2 += d.zouGap) beast(zoushou, 'zou', s2, d.zou, frontTop);
    }
    const r = h.RAFTER_R;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const seg = (lst: THREE.Matrix4[], p: number[], qv: number[], lat: THREE.Vector3, w: number) => {
      a.set(p[0], p[1] + Yr, p[2]);
      b.set(qv[0], qv[1] + Yr, qv[2]);
      const dir = b.clone().sub(a);
      const len = dir.length();
      if (len < 0.02) return;
      dir.normalize();
      const upv = new THREE.Vector3().crossVectors(dir, lat).normalize();
      if (upv.y < 0) upv.negate();
      const side = new THREE.Vector3().crossVectors(upv, dir).normalize();
      lst.push(new THREE.Matrix4().makeBasis(side, upv, dir).scale(v3(w, w, len)).setPosition(a.clone().add(b).multiplyScalar(0.5)));
    };
    const D = spec.D;
    const uf = spec.fly / D;
    const one = (fn: (u: number, dy: number) => number[], tp: number, lat: THREE.Vector3) => {
      if (tp < 0.02) return;
      const fe = Math.min(uf + 0.3 / D, tp);
      seg(flies, fn(0.004, -spec.tau - 0.05), fn(fe, -spec.tau - 0.05), lat, 0.1);
      if (tp < uf + 0.01) return;
      const n = Math.max(2, Math.round(tp * 14));
      for (let i = 0; i < n; i++) seg(rafters, fn(uf + ((tp * 0.996 - uf) * i) / n, -spec.tau - r - 0.02), fn(uf + ((tp * 0.996 - uf) * (i + 1)) / n, -spec.tau - r - 0.02), lat, r);
    };
    const gap = h.rafterGap;
    const u0 = Math.min(spec.uc, (spec.off + 2.4) / D);
    const fan = (av: number, half: number) => {
      const qq = (av - (half - u0 * D)) / (u0 * D);
      return qq > 0 ? u0 * (1 - 0.7 * qq) : 0;
    };
    for (let kx = Math.floor((spec.W - 0.1) / gap), i = -kx; i <= kx; i++)
      for (const sz of [1, -1]) {
        const x = i * gap, r0 = fan(Math.abs(x), spec.W);
        one((u, dy) => warped(s.front(r0 ? x + (Math.sign(x) * s.hipX(r0) - x) * (u / r0) : x, u, sz, dy)), r0 || s.frontTop(Math.abs(x)), v3(1, 0, 0));
      }
    for (let kz = Math.floor((D - 0.1) / gap), i = -kz; i <= kz; i++)
      for (const sx of [1, -1]) {
        const z = i * gap, r0 = fan(Math.abs(z), D);
        one((u, dy) => warped(s.end(u, r0 ? z + (Math.sign(z) * (D - r0 * D) - z) * (u / r0) : z, sx, dy)), r0 || s.endTop(Math.abs(z)), v3(0, 0, 1));
      }
    const jh = 0.34;
    for (const sx of [1, -1])
      for (const sz of [1, -1]) {
        const hip = (u: number) => {
          const p = s.end(u, sz * D * (1 - u), sx, -spec.tau - 2 * r - jh / 2 + 0.06);
          const w = warped(p);
          return v3(w[0], w[1] + Yr, w[2]);
        };
        const pts = [-0.012, 0.12, 0.3, 0.55, 0.8, 0.97].map((v) => hip(v < 0 ? v : spec.uc * v));
        run(pts, (p, qv) => boxBetween(c, 'jiaoliang', 'beam', p, qv, 0.24, jh));
        // 三清殿：角梁头上套一个青绿釉的兽头（套兽），张口朝外（照片 01 两头檐角）
        // 华严寺大雄宝殿也有一个，灰白色（照片 01）
        const tao = h.deco ?? h.waji;
        if (tao) {
          const dir = pts[0].clone().sub(pts[1]).setY(0).normalize();
          const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-dir.z, dir.x));
          const k = tao.taoshou;
          c.add('chuishou', h.deco ? 'qing' : 'waCap', taoshou, new THREE.Matrix4().compose(pts[0].clone().addScaledVector(dir, 0.05).setY(pts[0].y - k * 0.45), q, v3(k, k, k)));
        }
      }
  }
  // 正脊、鸱吻
  {
    const [rh, ch] = h.ridge;
    const ridgeY = Yr + roof.topY;
    const xr = roof.surface.xg ?? (spec.W - spec.D);
    const rTop = h.yR[h.yR.length - 1] + rh;
    const hh = rTop - ridgeY + 0.1;
    if (h.waji) {
      // 瓦条垒的正脊（华严寺大雄宝殿，照片 01）：贴瓦面一条抹灰、一道圆线脚、瓦条脊身、一道线脚、顶上扣筒瓦。
      // 抹灰条从瓦垄半腰露出来（底瓦面以上 0.03 米算起），下面埋进瓦里；从正中往两头各扫一半，两头都封口
      const [hui, yuan, w] = h.waji.zheng;
      const R = 0.13, xian = 0.05;
      const zf = w / 2 + 0.12;
      const yb = Yr + roof.surface.front(0, 1 - zf / spec.D, 1)[1] + 0.03;
      const lineTop = rTop - R;
      for (const sx of [1, -1]) {
        const half = new THREE.LineCurve3(v3(0, 0, 0), v3(sx * (xr + 0.1), 0, 0));
        const bar = (mat: MatKey, width: number, y0: number, y1: number) => c.add('ji', mat, flipFaces(ridgeSweep(half, width, -y0, y1, 1.6)));
        bar('waHui', zf * 2, yb - 0.2, yb + hui);
        bar(h.waji.hong ? 'jiHong' : 'waStack', w, yb + hui + yuan / 2, lineTop - xian);
        bar('waHui', w + 0.1, lineTop - xian, lineTop);
        for (const s of [1, -1]) {
          const tube = new THREE.CylinderGeometry(yuan / 2, yuan / 2, xr + 0.1, 12).rotateZ(Math.PI / 2);
          tube.deleteAttribute('normal');
          c.add('ji', 'waHui', tube, new THREE.Matrix4().makeTranslation((sx * (xr + 0.1)) / 2, yb + hui + yuan / 2, s * (w / 2 + 0.02)));
        }
        const [dark, light] = capTiles(half, R, lineTop);
        c.add('ji', 'waCap', dark);
        c.add('ji', 'waCap2', light);
      }
    } else {
      box(c, 'ji', 'ridge', xr * 2 + 0.2, hh, 0.42, 0, rTop - hh / 2, 0);
      box(c, 'ji', 'ridgeTile', xr * 2 + 0.2, 0.09, 0.52, 0, rTop, 0);
    }
    const ky = ch / 1.72, kx = (ch * 0.62) / 1.76;
    if (h.waji && h.humen) {
      // 华严寺的琉璃鸱吻、善化寺的灰陶龙吻（各自的照片 05）：坐在正脊的圆线脚上，兽头朝里；最宽处和正脊两头对齐
      const y = h.waji.zheng[0] + h.waji.zheng[1] - 0.05 + Yr + roof.surface.front(0, 1 - 0.33 / spec.D, 1)[1];
      for (const sx of [1, -1]) {
        const g = h.waji.hong ? wenShanhua() : chiweiHuayan();
        const out = h.waji.hong ? WEN_BACK : CHIWEI_BACK;
        c.add('chiwei', h.waji.hong ? 'wenHui' : 'wenHy', sx > 0 ? flipFaces(g) : g, new THREE.Matrix4().compose(v3(sx * (xr + 0.1 - out * ch), y, 0), new THREE.Quaternion(), v3(-sx * ch, ch, ch)));
      }
    } else if (!h.deco) {
      for (const sx of [1, -1])
        for (const g of [earlyFinial(), chiweiFin()])
          // 东头（sx = 1）是镜像摆的，面会翻到里侧，先翻回来，不然烘出来的明暗是里侧的，发黑
          c.add('chiwei', 'chiwei', sx > 0 ? flipFaces(g) : g, new THREE.Matrix4().compose(v3(sx * (xr + 0.1), rTop - hh, -0.18 * ky), new THREE.Quaternion(), v3(-sx * kx, ky, ky)));
    } else {
      // 三清殿：脊身两面的浮雕花纹，横向约 3 米一段；正中和两头（龙吻里侧）各一个圆饰
      const L = xr * 2 + 0.2;
      for (const sz of [1, -1]) {
        const face = new THREE.PlaneGeometry(L, hh);
        const uv = face.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (L / 3));
        c.add('ji', 'ridgeFace', face, new THREE.Matrix4().compose(v3(0, rTop - hh / 2, sz * 0.212), new THREE.Quaternion().setFromAxisAngle(UP, sz > 0 ? 0 : Math.PI), v3(1, 1, 1)));
        for (const x of [0, xr - 1, 1 - xr]) {
          const ball = new THREE.SphereGeometry(h.deco.ball / 2, 14, 10);
          c.add('ji', 'ball', ball, new THREE.Matrix4().compose(v3(x, rTop - hh * 0.46, sz * 0.21), new THREE.Quaternion(), v3(1, 1, 0.5)));
        }
      }
      // 龙吻：高按 ridge[1]，不压扁
      const { body, sword } = dragonWen();
      // 吻坐在脊座上：吻脚抬高 wenZuo，下面填一个同色的座
      const wz = h.has('wenZuo') ? h.m('wenZuo') : 0;
      for (const sx of [1, -1]) {
        const M2 = new THREE.Matrix4().compose(v3(sx * (xr + 0.1), rTop - hh + wz, 0), new THREE.Quaternion(), v3(-sx * ky * 0.85, ky, ky));
        if (wz) box(c, 'chiwei', 'chiwei', 1.5, wz + 0.5, 0.5, sx * (xr - 0.6), rTop - hh + (wz - 0.5) / 2, 0);
        // 东头是镜像摆的，和上面一样先翻面；两头共用一份几何体，翻的是复制的
        c.add('chiwei', 'wen', sx > 0 ? flipFaces(body.clone()) : body, M2);
        c.add('chiwei', 'shou', sx > 0 ? flipFaces(sword.clone()) : sword, M2);
      }
    }
  }

  yield;
  // ---- 合成 ----
  const meshes: (THREE.Mesh | THREE.InstancedMesh)[] = [...columnMeshes];
  for (const mesh of c.build(mats)) {
    layers[h.table.parts[mesh.userData.part].layer].add(mesh);
    meshes.push(mesh);
  }
  const inst = (geo: THREE.BufferGeometry, lst: THREE.Matrix4[]) => {
    const im = new THREE.InstancedMesh(geo, mats.rafter, lst.length);
    lst.forEach((m4, i) => im.setMatrixAt(i, m4));
    im.userData = { part: 'chuan' };
    layers['椽'].add(im);
    meshes.push(im);
  };
  inst(new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2), rafters);
  inst(new THREE.BoxGeometry(1, 1, 1), flies);
  const ctl = controls(h.table, layers, meshes, { up: 2.6, out: 4.5 });
  for (const mesh of layers['屋面'].children as THREE.Mesh[]) if ((mesh.material as THREE.MeshStandardMaterial).map) mesh.castShadow = false;
  const box3 = new THREE.Box3().setFromObject(group);
  return { group, layers, meshes, height: box3.max.y, ...ctl };
}
