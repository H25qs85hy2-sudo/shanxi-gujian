import { textureCanvas } from '../roof/texture-canvas';
/**
 * 大同两座大雄宝殿照照片做的几样。华严寺：琉璃鸱吻（照片 05）、壶门和格窗（照片 02）、两块匾（照片 12、02）；
 * 善化寺：灰陶龙吻（照片 05）、壶门和格窗、一块竖匾（照片 01）。
 * 轮廓和花纹是照照片描的示意，不是测绘；尺寸在参数表（ridge、humen、gechuang、shubian、hengbian）
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blob, extrude, mulberry, pair, stripColor } from './ornament';

// ---------------------------------------------------------------- 鸱吻
/** 描图时用的坐标：照片 05 放大 8 倍的像素，兽头朝左。换成模型：x 朝屋脊正中为正，y 向上，全高 1 个单位 */
const CX = 950, BASE = 1920, SPAN = 1820;
const at = (X: number, Y: number): [number, number] => [(CX - X) / SPAN, (BASE - Y) / SPAN];
/** 贴图盖住的范围（描图坐标） */
const TX = 100, TY = 90, TW = 1460, TH = 1840;
/** 外侧最宽处离 CX 多远（单位同上），摆放时用 */
export const CHIWEI_BACK = (1530 - CX) / SPAN;

const BODY: [number, number][] = [
  [420, 1920], [400, 1450], [325, 1405], [300, 1340], [312, 1275], [365, 1245], [430, 1275], [510, 1235], [600, 1190], [648, 1100],
  [645, 980], [638, 850], [612, 720], [565, 570], [480, 430], [400, 365], [320, 325], [165, 312], [128, 268], [165, 224], [330, 224],
  [480, 258], [580, 292], [556, 215], [580, 145], [645, 104], [725, 110], [722, 165], [760, 215], [830, 250], [1000, 240], [1230, 244],
  [1288, 300], [1318, 480], [1355, 700], [1400, 900], [1440, 1100], [1508, 1320], [1530, 1440], [1375, 1480], [1390, 1690], [1340, 1790], [1340, 1920],
];
const THICK = 0.15;

export function chiweiHuayan() {
  const parts: THREE.BufferGeometry[] = [extrude(BODY.map(([x, y]) => at(x, y)), THICK)];
  const add = (g: THREE.BufferGeometry) => parts.push(g.index ? g.toNonIndexed() : g);
  const tube = (pts: [number, number][], r: number, z: number, seg = 16) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(...at(x, y), 0))), seg, r / SPAN, 7, false);
    g.translate(0, 0, z);
    add(g);
  };
  const bump = (X: number, Y: number, rx: number, ry: number, rz: number, z: number) => {
    const g = new THREE.SphereGeometry(1, 14, 10);
    g.scale(rx / SPAN, ry / SPAN, rz / SPAN);
    g.translate(...at(X, Y), z);
    add(g);
  };
  for (const s of [1, -1]) {
    const z = (s * THICK) / 2;
    bump(1120, 1530, 135, 115, 60, z); // 后腿
    tube([[1190, 1330], [1290, 1300], [1330, 1420], [1310, 1600]], 42, z); // 小腿
    bump(1290, 1720, 85, 70, 55, z); // 爪
    tube([[430, 1400], [520, 1480], [670, 1520], [745, 1600], [700, 1710], [570, 1780], [480, 1840]], 46, z, 24); // 张开的口
    tube([[780, 1420], [810, 1530], [800, 1660], [700, 1790], [560, 1840]], 40, z, 20); // 腮
    bump(560, 1350, 100, 78, 50, z); // 眼眶
    bump(565, 1345, 52, 44, 85, z); // 眼
    const nose = new THREE.TorusGeometry(44 / SPAN, 24 / SPAN, 8, 16); // 鼻：卷成一个圈
    nose.translate(...at(365, 1310), z);
    add(nose);
    tube([[450, 1290], [560, 1245], [690, 1262]], 24, z, 10); // 眉
    bump(840, 1285, 80, 62, 45, z); // 耳
    for (const [x, y] of [[900, 1480], [905, 1590], [880, 1710], [790, 1810]]) bump(x, y, 62, 48, 34, z); // 腮后一卷卷的鬃
    tube([[165, 268], [330, 275], [500, 345], [600, 520], [665, 760], [690, 960]], 20, z, 24); // 尾尖下来的一道边
    for (const [x, y] of [[1245, 520], [1275, 660], [1290, 810], [1330, 930], [1370, 1080], [1430, 1330]]) tube([[x - 55, y + 12], [x, y + 18], [x + 60, y - 14]], 12, z, 6); // 背鳍
  }
  const g = mergeGeometries(parts.map(stripColor), false)!;
  // 贴图按轮廓坐标贴，凸起的部位取同一处的颜色
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (CX - pos.getX(i) * SPAN - TX) / TW, 1 - (BASE - pos.getY(i) * SPAN - TY) / TH);
  return g;
}

/** 鸱吻的釉：身子橘黄带鳞，背鳍和鬃青绿，尾尖墨绿，头上黄褐，口里浅 */
export function chiweiGlaze() {
  const W = 812, H = 1024, k = H / TH;
  const { c, b, done } = pair(W, H, '#a87c4a');
  const rand = mulberry(21);
  const X = (x: number) => (x - TX) * k, Y = (y: number) => (y - TY) * k;
  const poly = (pts: number[][], col: string, bumpCol?: string) => {
    for (const [ctx, f] of [[c, col], [b, bumpCol]] as const) {
      if (!f) continue;
      ctx.fillStyle = f;
      ctx.beginPath();
      for (const [x, y] of pts) ctx.lineTo(X(x), Y(y));
      ctx.fill();
    }
  };
  const line = (pts: number[][], w: number, col: string, bumpCol?: string) => {
    for (const [ctx, f] of [[c, col], [b, bumpCol]] as const) {
      if (!f) continue;
      ctx.strokeStyle = f;
      ctx.lineWidth = w * k;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [x, y] of pts) ctx.lineTo(X(x), Y(y));
      ctx.stroke();
    }
  };
  const oval = (x: number, y: number, rx: number, ry: number, col: string) => {
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(X(x), Y(y), rx * k, ry * k, 0, 0, Math.PI * 2);
    c.fill();
  };
  for (let i = 0; i < 70; i++) blob(c, rand() * W, rand() * H, 14 + rand() * 40, ['rgba(196,130,52,', 'rgba(150,92,66,', 'rgba(176,132,96,'][i % 3], 0.4);
  // 身上的鳞
  for (let r = 0; r < 86; r++)
    for (let q = 0; q < 70; q++)
      for (const [ctx, st] of [[c, 'rgba(92,56,30,0.3)'], [b, '#6a6a6a']] as const) {
        ctx.strokeStyle = st;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(q * 12 + (r % 2) * 6, r * 12, 6, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      }
  // 背鳍：浅青绿，一节节
  poly([[1150, 240], [1560, 240], [1560, 1480], [1370, 1480], [1330, 1250], [1260, 1100], [1230, 800], [1170, 480]], '#8aa590');
  poly([[800, 240], [1300, 240], [1300, 310], [830, 330]], '#93a58e');
  for (let i = 0; i < 9; i++) line([[1175 + i * 22, 420 + i * 118], [1260 + i * 22, 445 + i * 118], [1420 + i * 22, 400 + i * 118]], 16, i % 2 ? '#4d7f6e' : '#a9b29a', '#c0c0c0');
  // 尾尖和前面一道边：墨绿，里面一道浅线
  poly([[100, 200], [480, 250], [600, 300], [690, 520], [740, 960], [600, 1220], [560, 1220], [600, 900], [540, 560], [400, 370], [100, 330]], '#2f5d50');
  line([[190, 245], [430, 275], [580, 345], [660, 560], [712, 760], [728, 950]], 24, '#a8b09a', '#c0c0c0');
  // 顶上一撮鬃
  poly([[540, 90], [760, 90], [780, 215], [840, 255], [800, 330], [680, 330], [580, 285]], '#2d6050');
  for (let i = 0; i < 6; i++) line([[590 + i * 24, 130], [585 + i * 26, 210], [650 + i * 26, 300]], 6, '#6f9a80', '#d0d0d0');
  // 头后面一缕缕的鬃：青白
  poly([[800, 830], [900, 850], [950, 1000], [990, 1240], [960, 1400], [900, 1400], [900, 1240], [640, 1240], [640, 1130], [740, 970]], '#7fa796');
  for (let i = 0; i < 9; i++) line([[830 + i * 8, 880], [790 + i * 14, 1030], [680 + i * 33, 1230]], 9, '#c9cdb8', '#d0d0d0');
  // 头
  poly([[300, 1240], [520, 1240], [760, 1290], [880, 1400], [860, 1660], [760, 1800], [560, 1880], [430, 1880], [400, 1440], [300, 1420]], '#a9702f');
  poly([[395, 1445], [560, 1520], [670, 1570], [690, 1640], [600, 1720], [440, 1790], [410, 1800]], '#9fbcae'); // 口里
  line([[430, 1630], [500, 1655], [590, 1610]], 40, '#c08a78'); // 舌
  line([[430, 1400], [520, 1480], [670, 1520], [745, 1600], [700, 1710], [570, 1780], [480, 1840]], 70, '#b5813f');
  line([[470, 1500], [560, 1545], [650, 1570]], 12, '#ded3b8'); // 牙
  oval(560, 1350, 104, 82, '#7c4a32');
  oval(565, 1345, 56, 48, '#d8d2bf');
  oval(545, 1345, 26, 26, '#26302f');
  oval(365, 1310, 70, 72, '#8f5a46');
  line([[430, 1300], [560, 1240], [700, 1262]], 44, '#3a6e57');
  oval(840, 1285, 88, 70, '#a65f3c');
  for (const [x, y] of [[900, 1480], [905, 1590], [880, 1710], [790, 1810], [660, 1870]]) {
    oval(x, y, 74, 58, '#3f7a68');
    line([[x - 40, y + 26], [x + 10, y + 34], [x + 40, y - 6]], 10, '#a9c0ac');
  }
  // 腿、爪、脚下
  oval(1120, 1530, 142, 122, '#b0763a');
  line([[1190, 1330], [1290, 1300], [1330, 1420], [1310, 1600]], 90, '#ad7a3c');
  poly([[1060, 1880], [1160, 1700], [1200, 1640], [1340, 1780], [1340, 1930], [1040, 1930]], '#8fb3a0');
  oval(1290, 1720, 92, 76, '#4a7a5e');
  line([[1235, 1680], [1290, 1665], [1345, 1690]], 30, '#c08a34');
  line([[1100, 740], [1110, 900], [1160, 1050], [1110, 1230]], 26, '#a2604a');
  return done(1, 1, 0, 0);
}

// ---------------------------------------------------------------- 善化寺的龙吻
/** 描图时用的坐标：照片 05 缩到 1400 像素宽，正脊在左 */
const SX = 700, SB = 700, SS = 338;
const st = (X: number, Y: number): [number, number] => [(SX - X) / SS, (SB - Y) / SS];
const WX = 580, WY = 355, WW = 230, WH = 350;
export const WEN_BACK = (800 - SX) / SS;
const WEN_S: [number, number][] = [
  [628, 700], [624, 570], [596, 556], [587, 543], [592, 526], [612, 520], [630, 504], [654, 511], [652, 478], [640, 438], [629, 418],
  [630, 392], [642, 371], [666, 362], [692, 368], [704, 386], [702, 402], [690, 412], [700, 426], [714, 435], [728, 430], [762, 428], [774, 433], [795, 437],
  [787, 449], [771, 454], [784, 461], [790, 520], [800, 600], [782, 640], [778, 700],
];
const WEN_T = 0.17;
/** 善化寺的灰陶龙吻：下半是张口的龙头和一团团云，上半往屋脊中央卷成一个圈，背上立一颗圆珠 */
export function wenShanhua() {
  const parts: THREE.BufferGeometry[] = [extrude(WEN_S.map(([x, y]) => st(x, y)), WEN_T)];
  const add = (g: THREE.BufferGeometry) => parts.push(g.index ? g.toNonIndexed() : g);
  const tube = (pts: [number, number][], r: number, z: number, seg = 14) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(...st(x, y), 0))), seg, r / SS, 6, false);
    g.translate(0, 0, z);
    add(g);
  };
  const ball = new THREE.SphereGeometry(24 / SS, 18, 12);
  ball.translate(...st(742, 407), 0);
  add(ball);
  for (const s of [1, -1]) {
    const z = (s * WEN_T) / 2;
    // 尾尖卷成的圈
    tube([[640, 430], [636, 398], [650, 374], [674, 370], [693, 384], [688, 402], [670, 404], [662, 392], [672, 386]], 5, z, 28);
    // 身上的龙须、鳍
    tube([[660, 500], [664, 460], [690, 444], [724, 452], [752, 480]], 4, z, 18);
    tube([[676, 506], [690, 478], [716, 474], [742, 500]], 4, z, 14);
    tube([[768, 470], [778, 520], [786, 590]], 5, z, 12);
    // 龙头：鼻、眼、口
    const eye = new THREE.SphereGeometry(8 / SS, 10, 8);
    eye.translate(...st(652, 536), z);
    add(eye);
    tube([[592, 544], [614, 532], [640, 524], [668, 528]], 6, z, 10);
    tube([[628, 572], [652, 562], [672, 574], [664, 594], [636, 604]], 6, z, 16);
    // 一团团云
    for (const [x, y, r] of [[700, 548, 17], [742, 560, 18], [688, 596, 15], [730, 606, 18], [764, 620, 14], [646, 636, 15], [690, 646, 17], [736, 656, 18], [654, 676, 13], [706, 684, 14]])
      tube([[x - r, y + r * 0.5], [x - r * 0.6, y - r * 0.7], [x + r * 0.5, y - r * 0.8], [x + r, y + r * 0.1], [x + r * 0.3, y + r * 0.6], [x - r * 0.2, y + r * 0.1]], 4.5, z, 16);
  }
  const g = mergeGeometries(parts.map(stripColor), false)!;
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (SX - pos.getX(i) * SS - WX) / WW, 1 - (SB - pos.getY(i) * SS - WY) / WH);
  return g;
}
/** 灰陶：青灰底，深浅斑驳 */
export function wenHui() {
  const W = 336, H = 512;
  const { c, b, done } = pair(W, H, '#6d716c');
  const rand = mulberry(44);
  for (let i = 0; i < 120; i++) blob(c, rand() * W, rand() * H, 8 + rand() * 34, i % 2 ? 'rgba(48,52,50,' : 'rgba(150,152,140,', 0.35);
  for (let i = 0; i < 90; i++) blob(b, rand() * W, rand() * H, 4 + rand() * 12, i % 2 ? 'rgba(60,60,60,' : 'rgba(200,200,200,', 0.5);
  return done(1, 1, 0, 0);
}

// ---------------------------------------------------------------- 壶门和格窗
/** 一间门：宽 w、高 h（米）；门洞宽 ow、肩高 sh、顶高 ap；levels 是门额下皮、格窗下、格窗上（华严寺还有横披下、横披上）离地多高 */
export interface MenSpec { w: number; h: number; ow: number; sh: number; ap: number; levels: number[] }
/** 花边门头的一半：从肩到顶的尖角（占半宽、占肩到顶的比例），两个尖角之间往外鼓一瓣（照片 02） */
const CUSPS: [number, number][] = [[1, 0], [0.82, 0.19], [0.6, 0.48], [0.33, 0.79], [0, 1]];
function archPts(m: MenSpec): [number, number][] {
  const right: [number, number][] = [];
  for (let i = 0; i < CUSPS.length - 1; i++) {
    const [p, q] = [CUSPS[i], CUSPS[i + 1]].map(([x, y]) => [(x * m.ow) / 2, m.sh + y * (m.ap - m.sh)]);
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    for (let j = 0; j < 7; j++) {
      const u = j / 7, s = Math.sin(Math.PI * u) * (i === CUSPS.length - 2 ? 0.1 : 0.24);
      right.push([p[0] + dx * u + dy * s, p[1] + dy * u - dx * s]);
    }
  }
  right.push([0, m.ap]);
  return [...right, ...right.slice(0, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
}
const MEN_THICK = 0.12;
/** 整面门板，挖出门洞；贴图两种宽度左右各占一半，cell 是第几半 */
export function menGeo(m: MenSpec, cell: 0 | 1) {
  const g = extrude([[m.ow / 2, 0], ...archPts(m), [-m.ow / 2, 0], [-m.w / 2, 0], [-m.w / 2, m.h], [m.w / 2, m.h], [m.w / 2, 0]], MEN_THICK);
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (cell + 0.002 + 0.996 * (pos.getX(i) / m.w + 0.5)) / 2, pos.getY(i) / m.h);
  return stripColor(g);
}
/** 门板的颜色：原木色的框、心板、五扇格窗、上面一条横披 */
export function menTex(specs: [MenSpec, MenSpec]) {
  const W = 2048, H = 1024;
  const { c, b, done } = pair(W, H, '#a87a58');
  const rand = mulberry(9);
  specs.forEach((m, n) => {
    const kx = W / 2 / m.w, ky = H / m.h;
    const X = (x: number) => (n * W) / 2 + (x + m.w / 2) * kx, Y = (y: number) => H - y * ky;
    const rect = (x0: number, y0: number, x1: number, y1: number, col: string, bumpCol?: string) => {
      for (const [ctx, f] of [[c, col], [b, bumpCol]] as const) {
        if (!f) continue;
        ctx.fillStyle = f;
        ctx.fillRect(X(x0), Y(y1), (x1 - x0) * kx, (y1 - y0) * ky);
      }
    };
    /** 凹下去的心板：上沿、左沿一道阴影 */
    const panel = (x0: number, y0: number, x1: number, y1: number) => {
      rect(x0, y0, x1, y1, '#a5744f', '#606060');
      rect(x0, y1 - 0.03, x1, y1, '#5a3b29');
      rect(x0, y0, x0 + 0.025, y1, '#6e4932');
    };
    /** 方格窗：浅色棂条，格子里是暗的 */
    const lattice = (x0: number, y0: number, x1: number, y1: number, size = 0.12) => {
      rect(x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05, '#7d573d', '#707070');
      rect(x0, y0, x1, y1, '#a59a88', '#909090');
      const nx = Math.max(2, Math.round((x1 - x0) / size)), ny = Math.max(2, Math.round((y1 - y0) / size));
      const [sx, sy] = [(x1 - x0) / nx, (y1 - y0) / ny];
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) rect(x0 + sx * (i + 0.17), y0 + sy * (j + 0.17), x0 + sx * (i + 0.83), y0 + sy * (j + 0.83), '#38302a', '#101010');
    };
    // 木纹
    for (let i = 0; i < 260; i++) {
      const v = rand();
      c.fillStyle = v > 0.5 ? 'rgba(214,170,128,0.10)' : 'rgba(80,48,30,0.10)';
      c.fillRect((n * W) / 2 + (rand() * W) / 2, rand() * H, 1 + rand() * 3, 60 + rand() * 260);
    }
    const [eb, wb, wt, pb, pt] = m.levels;
    const half = m.w / 2, inn = half - 0.27;
    // 门额以下：门洞两边的立颊、余塞板，门洞上面的心板
    const jamb = m.ow / 2 + 0.24;
    panel(-m.ow / 2 - 0.02, m.sh * 0.9, m.ow / 2 + 0.02, eb - 0.04);
    if (inn - jamb > 0.15) for (const s of [1, -1]) panel(Math.min(s * jamb, s * inn), 0.2, Math.max(s * jamb, s * inn), eb - 0.04);
    // 门头花边外面一圈浅边
    c.strokeStyle = '#c09a72';
    c.lineWidth = 9;
    c.beginPath();
    for (const [x, y] of archPts(m)) c.lineTo(X(x * 1.03), Y(y + 0.05));
    c.stroke();
    // 门额上下两道线
    rect(-inn, eb, inn, eb + 0.02, '#6e4932', '#606060');
    rect(-inn, wb - 0.16, inn, wb - 0.14, '#6e4932', '#606060');
    if (pb === undefined) {
      // 善化寺：三扇一样宽的大方格窗，没有横披（照片 01）
      for (const k of [-1, 0, 1]) lattice(((k * 2) / 3) * inn - inn / 3 + 0.08, wb, ((k * 2) / 3) * inn + inn / 3 - 0.08, wt, 0.2);
      return;
    }
    // 华严寺：五扇格窗，中间一扇宽；上面一条横披
    const f: [number, number][] = [[-0.45, -0.335], [-0.27, -0.145], [-0.09, 0.09], [0.145, 0.27], [0.335, 0.45]];
    for (const [x0, x1] of f) lattice(x0 * 2 * inn, wb, x1 * 2 * inn, wt);
    lattice(-0.46 * 2 * inn, pb, 0.46 * 2 * inn, pt);
  });
  return done(1, 1, 0, 0);
}

// ---------------------------------------------------------------- 两块匾
const FONT = '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", "STSong", serif';
/** 贴图上的两格（像素）：竖匾、横匾。善化寺的竖匾在照片上看不清字，text 传空，只画一块旧木板 */
const S = 1024, SHU = [8, 8, 612, 680], HENG = [8, 704, 1008, 306];
/** 竖匾中间那块板占整块的范围（左、上、右、下） */
export const SHU_BODY = [0.12, 0.03, 0.88, 0.86];
export function bianTex2(text: string) {
  const cv = textureCanvas();
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const rand = mulberry(31);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const board = (x: number, y: number, w: number, h: number, across: boolean) => {
    g.fillStyle = text ? '#9c8a5a' : '#6b5640';
    g.fillRect(x, y, w, h);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = ['rgba(90,96,66,0.16)', 'rgba(196,176,120,0.16)', 'rgba(70,54,36,0.12)'][i % 3];
      const l = 0.2 + rand() * 0.6, o = rand() * (1 - l), u = rand();
      if (across) g.fillRect(x + o * w, y + u * (h - 5), l * w, 2 + rand() * 4);
      else g.fillRect(x + u * (w - 5), y + o * h, 2 + rand() * 4, l * h);
    }
  };
  /** 一个大字，描一道边让笔画粗些 */
  const word = (ch: string, x: number, y: number, size: number, sx: number, col: string) => {
    g.save();
    g.translate(x, y);
    g.scale(sx, 1);
    g.font = `bold ${size}px ${FONT}`;
    g.fillStyle = g.strokeStyle = col;
    g.lineWidth = size * 0.012;
    g.lineJoin = 'round';
    g.fillText(ch, 0, 0);
    g.strokeText(ch, 0, 0);
    g.restore();
  };
  {
    const [x, y, w, h] = SHU, [l, t, r, bt] = SHU_BODY;
    const P = (u: number, v: number): [number, number] => [x + u * w, y + v * h];
    // 两边暗红褐的牌带，外沿一溜小波浪，下端往外撇
    g.fillStyle = '#4a2e25';
    g.beginPath();
    g.moveTo(...P(0.06, 0.02));
    g.lineTo(...P(0.94, 0.02));
    for (let i = 0; i <= 60; i++) {
      const v = 0.04 + (i / 60) * 0.94;
      g.lineTo(...P(0.965 - 0.03 * Math.sin(v * 5) + (v > 0.84 ? (v - 0.84) * 0.25 : 0) + 0.008 * Math.sin(i * 2.1), v));
    }
    g.lineTo(...P(0.9, 0.97));
    g.lineTo(...P(0.1, 0.97));
    for (let i = 60; i >= 0; i--) {
      const v = 0.04 + (i / 60) * 0.94;
      g.lineTo(...P(0.035 + 0.03 * Math.sin(v * 5) - (v > 0.84 ? (v - 0.84) * 0.25 : 0) - 0.008 * Math.sin(i * 2.1), v));
    }
    g.fill();
    // 下面浅色的牌舌，下沿花边
    g.fillStyle = '#8c8468';
    g.beginPath();
    g.moveTo(...P(l - 0.02, bt));
    g.lineTo(...P(r + 0.02, bt));
    g.lineTo(...P(0.98, 0.985));
    for (let i = 0; i <= 40; i++) {
      const u = 0.94 - (i / 40) * 0.88;
      g.lineTo(...P(u, 0.955 + 0.022 * Math.cos((u - 0.5) * 9) + 0.007 * Math.sin(i * 1.9)));
    }
    g.lineTo(...P(0.02, 0.985));
    g.fill();
    g.strokeStyle = '#5b5443';
    g.lineWidth = 3;
    g.stroke();
    const [bx, by] = P(l, t), bw = (r - l) * w, bh = (bt - t) * h;
    board(bx, by, bw, bh, false);
    [...text].forEach((ch, i) => word(ch, bx + bw * (i < 2 ? 0.73 : 0.27), by + bh * (i % 2 ? 0.75 : 0.27), bh * 0.42, 1, '#24221f'));
  }
  {
    const [x, y, w, h] = HENG, e = 17;
    g.fillStyle = '#3f4a5c';
    g.fillRect(x, y, w, h);
    board(x + e, y + e, w - 2 * e, h - 2 * e, true);
    [...'夫丈御調'].forEach((ch, i) => word(ch, x + w * (0.185 + i * 0.21), y + h * 0.51, h * 0.68, 0.98, '#2b3350'));
    // 两头小字：右“萬曆戊午年”，左“馬林題拜書”（照片 12）
    [...'萬曆戊午年'].forEach((ch, i) => word(ch, x + w * 0.955, y + h * (0.17 + i * 0.165), h * 0.13, 1, '#2f2b26'));
    [...'馬林題拜書'].forEach((ch, i) => word(ch, x + w * 0.045, y + h * (0.17 + i * 0.165), h * 0.13, 1, '#2f2b26'));
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** 一块匾的面：宽 w、高 h（米），正中在原点 */
export function bianFace(which: 'shu' | 'heng', w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const [x, y, cw, ch] = which === 'shu' ? SHU : HENG;
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * cw) / S, 1 - (y + (1 - uv.getY(i)) * ch) / S);
  return g;
}
