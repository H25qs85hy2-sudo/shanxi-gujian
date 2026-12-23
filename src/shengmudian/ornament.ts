/**
 * 晋祠圣母殿屋顶上的琉璃饰件：龙吻、花脊、脊刹、铁叉。
 * 轮廓和纹样按照片 01、03 画的示意，不是实物测绘；高低大小用两张照片反推的拍摄位置量，写在参数表（huaji、chiwei、qiangji、shou、zoushouAt）。
 * 单位米。龙吻的坐标：x 正方向朝屋脊中央，y 从花脊底算起，摆放时再按参数缩放
 */
import * as THREE from 'three';
import { blob, chuishouGeo, extrude, mulberry, pair } from '../wudian/ornament';

type P2 = [number, number];
/** 一件里的一块：用哪种材质 */
export interface Bit { mat: 'chiwei' | 'glaze' | 'nail' | 'brick'; geo: THREE.BufferGeometry }

const at = (g: THREE.BufferGeometry, x: number, y: number, z = 0) => {
  if (g.getAttribute('color')) g.deleteAttribute('color');
  return g.translate(x, y, z);
};
const line = (pts: number[][], r: number, seg = 16) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z = 0]) => new THREE.Vector3(x, y, z))), seg, r, 5, false);

/** 铁叉：一根杆，顶上三股。底在 (x, y)，高 h */
function trident(x: number, y: number, h: number): Bit[] {
  const w = h * 0.2, r = 0.014;
  return [
    { mat: 'nail', geo: line([[x, y], [x, y + h * 0.5], [x, y + h]], r, 2) },
    { mat: 'nail', geo: line([[x - w, y + h * 0.9], [x - w * 0.8, y + h * 0.5], [x, y + h * 0.38], [x + w * 0.8, y + h * 0.5], [x + w, y + h * 0.9]], r, 14) },
  ];
}

// ---------------------------------------------------------------- 龙吻
/** 原样尺寸：花脊底到卷尾顶 */
export const WEN_H = 1.97;
const CURL: P2 = [0.15, 1.7];
const CURL_R = 0.27;
/** 龙吻（照片 01、03）：身子上沿平，外侧竖一把剑把，尾巴从内侧升起、向外卷成一个圆盘；下面龙头朝屋脊中央，外侧半腰一个小兽头（背兽） */
export function wen(): Bit[] {
  const curl = Array.from({ length: 15 }, (_, i): P2 => {
    const a = -0.15 + (i / 14) * (Math.PI + 0.75);
    return [CURL[0] + CURL_R * Math.cos(a), CURL[1] + CURL_R * Math.sin(a)];
  });
  const body: P2[] = [
    [-0.55, -0.1], [0.76, -0.1], [0.8, 0.48], [0.92, 0.6], [0.88, 0.7], [0.74, 0.66], [0.68, 0.78], [0.56, 0.78], [0.5, 0.9], [0.38, 0.9],
    [0.3, 1.02], [0.32, 1.22], [0.4, 1.45], ...curl, [0.02, 1.42], [-0.3, 1.38], [-0.48, 1.42], [-0.52, 1.2], [-0.53, 0.95],
    [-0.64, 0.9], [-0.74, 0.8], [-0.66, 0.74], [-0.72, 0.68], [-0.58, 0.62], [-0.58, 0.3],
  ];
  const out: Bit[] = [{ mat: 'chiwei', geo: extrude(body, 0.34) }];
  for (const s of [1, -1]) {
    const z = s * 0.175;
    // 卷尾的旋纹
    const spiral = Array.from({ length: 26 }, (_, i) => {
      const t = i / 25, a = 0.2 + t * Math.PI * 3.6, r = CURL_R * (0.9 - 0.75 * t);
      return [CURL[0] + r * Math.cos(a), CURL[1] + r * Math.sin(a), z];
    });
    out.push({ mat: 'chiwei', geo: line([[0.1, 1.05, z], [0.28, 1.35, z], ...spiral], 0.028, 60) });
    // 盘在身上的龙、口边和脚下的卷云
    out.push({ mat: 'chiwei', geo: line([[-0.4, 1.25, z], [0.05, 1.18, z], [-0.35, 0.92, z], [0.12, 0.8, z], [-0.3, 0.58, z], [0.3, 0.5, z], [0.62, 0.62, z]], 0.05, 48) });
    for (const [x, y, r] of [[-0.35, 0.2, 0.13], [0.0, 0.16, 0.12], [0.36, 0.2, 0.14], [0.62, 0.3, 0.1]])
      out.push({ mat: 'chiwei', geo: line(Array.from({ length: 9 }, (_, i) => [x + r * Math.cos(i * 0.65), y + r * Math.sin(i * 0.65), z]), 0.03, 16) });
    out.push({ mat: 'chiwei', geo: at(new THREE.SphereGeometry(0.05, 8, 6), 0.6, 0.68, z) });
  }
  // 剑把
  out.push({ mat: 'chiwei', geo: extrude([[-0.47, 1.36], [-0.37, 1.36], [-0.38, 1.74], [-0.33, 1.88], [-0.5, 1.88], [-0.46, 1.74]], 0.1) });
  // 内侧一根弯钩
  out.push({ mat: 'glaze', geo: line([[0.5, 0.86], [0.56, 1.02], [0.48, 1.16], [0.53, 1.27], [0.6, 1.22]], 0.022, 16) });
  out.push(...trident(CURL[0], WEN_H - 0.02, 0.48));
  return out;
}

// ---------------------------------------------------------------- 脊刹
/** 原样尺寸：正脊上皮到叉尖 */
export const SHA_H = 2.065;
/** 脊刹（照片 01、03）：灰石座上一座小楼阁，阁顶两只兽、一朵莲座托着圆环和铁叉；两边花脊堆高成斜坡，坡上各一人、一环、一叉。y 从正脊上皮算起，base 是花脊高 */
export function jisha(base: number): Bit[] {
  const out: Bit[] = [];
  const block = (mat: Bit['mat'], w: number, h: number, d: number, y: number, x = 0) => out.push({ mat, geo: at(new THREE.BoxGeometry(w, h, d), x, y + h / 2) });
  block('brick', 0.64, base + 0.02, 0.5, -base);
  block('chiwei', 0.72, 0.06, 0.56, 0.02);
  block('nail', 0.44, 0.46, 0.32, 0.08);
  for (const x of [-0.27, -0.1, 0.1, 0.27]) for (const z of [-0.2, 0.2]) out.push({ mat: 'chiwei', geo: at(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 6), x, 0.31, z) });
  // 阁檐：两头翘起
  out.push({ mat: 'glaze', geo: extrude([[-0.46, 0.64], [-0.36, 0.55], [0.36, 0.55], [0.46, 0.64], [0.3, 0.63], [0.2, 0.74], [-0.2, 0.74], [-0.3, 0.63]], 0.6) });
  for (const s of [1, -1]) {
    const g = chuishouGeo();
    g.scale(s * 0.3, 0.32, 0.6);
    if (s < 0) {
      // 镜像以后把每个三角形翻回来
      const p = g.getAttribute('position'), a = new THREE.Vector3(), b = new THREE.Vector3();
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i + 1);
        b.fromBufferAttribute(p, i + 2);
        p.setXYZ(i + 1, b.x, b.y, b.z);
        p.setXYZ(i + 2, a.x, a.y, a.z);
      }
    }
    out.push({ mat: 'chiwei', geo: at(g, s * 0.13, 0.72) });
  }
  const lotus = [[0, 0.98], [0.07, 0.98], [0.06, 1.06], [0.18, 1.12], [0.2, 1.18], [0.1, 1.22], [0.08, 1.27], [0.17, 1.31], [0.17, 1.35], [0, 1.37]];
  out.push({ mat: 'chiwei', geo: new THREE.LatheGeometry(lotus.map(([x, y]) => new THREE.Vector2(x, y)), 14) });
  out.push({ mat: 'nail', geo: at(new THREE.TorusGeometry(0.14, 0.014, 6, 24), 0, 1.51) });
  out.push(...trident(0, 1.64, SHA_H - 1.64));
  for (const s of [1, -1]) {
    // 两边的斜坡：卷草堆起来，外低内高
    const slope: P2[] = [[0.3, -base], [1.15, -base], [1.12, 0.04], [0.98, 0.1], [0.94, 0.06], [0.84, 0.2], [0.76, 0.16], [0.66, 0.32], [0.56, 0.28], [0.46, 0.42], [0.36, 0.4], [0.3, 0.46]];
    out.push({ mat: 'chiwei', geo: extrude(s > 0 ? slope : slope.map(([x, y]): P2 => [-x, y]), 0.32) });
    out.push(...person(s * 0.52, 0.34, 0.34));
    out.push({ mat: 'nail', geo: at(new THREE.TorusGeometry(0.08, 0.012, 5, 18), s * 0.52, 0.77) });
    out.push(...trident(s * 0.52, 0.85, 0.24));
  }
  return out;
}

/** 花边滴水（照片 03）：挂在两垄瓦头之间，下边是几瓣花边。宽 1、高 0.62，朝 z 正方向 */
export function drip() {
  const lobes: P2[] = [];
  const cs: [number, number, number][] = [[-0.36, -0.2, 0.14], [-0.19, -0.38, 0.14], [0, -0.48, 0.14], [0.19, -0.38, 0.14], [0.36, -0.2, 0.14]];
  for (const [x, y, r] of cs) for (let i = 0; i <= 4; i++) {
    const a = Math.PI * (1.08 + (i / 4) * 0.84);
    lobes.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  return extrude([[0.5, 0], [-0.5, 0], ...lobes], 0.1);
}

/** 脊上站着的小人：袍身和头。底在 (x, y)，高 h */
export function person(x: number, y: number, h: number): Bit[] {
  const pr = [[0, 0], [0.2, 0], [0.17, 0.3], [0.21, 0.55], [0.15, 0.72], [0.06, 0.76], [0.11, 0.84], [0.1, 0.93], [0.03, 1], [0, 1]];
  const out: Bit[] = [{ mat: 'chiwei', geo: at(new THREE.LatheGeometry(pr.map(([a, b]) => new THREE.Vector2(a * h, b * h)), 10).scale(1, 1, 0.8), x, y) }];
  // 两臂垂下来、在胸前合拢（朝外的一面是 x 正方向）
  for (const s of [1, -1])
    out.push({ mat: 'chiwei', geo: line([[0, 0.68, s * 0.15], [0.06, 0.52, s * 0.24], [0.2, 0.46, s * 0.12], [0.24, 0.5, 0]].map(([a, b, c]) => [x + a * h, y + b * h, c * h]), 0.055 * h, 10) });
  return out;
}

// ---------------------------------------------------------------- 釉面和花纹
/** 龙吻、脊刹的釉面：黄绿相间，凹处发暗，一片片鳞；一张铺 1 米见方，四边接得上 */
export function wenSkin() {
  const S = 512;
  const { c, b, done } = pair(S, S, '#5f5a40');
  const rand = mulberry(23);
  for (let i = 0; i < 60; i++) {
    const x = rand() * S, y = rand() * S, r = 18 + rand() * 40;
    const col = ['rgba(122,98,58,', 'rgba(58,84,70,', 'rgba(40,38,28,'][i % 3];
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) blob(c, x + dx, y + dy, r, col, 0.6);
  }
  for (let row = 0; row < 16; row++)
    for (let k = 0; k <= 16; k++) {
      const x = k * 32 + (row % 2) * 16, y = row * 32;
      for (const [ctx, st] of [[c, 'rgba(40,38,28,0.22)'], [b, '#606060']] as const) {
        ctx.strokeStyle = st;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, y, 16, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      }
    }
  const t = done(1, 1, 0, 0, true);
  for (const m of [t.map, t.bumpMap]) m.wrapT = THREE.RepeatWrapping;
  return t;
}

const flower = (c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, x: number, y: number, r: number, pal: string[], turn: number) => {
  for (const ctx of [c, b]) {
    ctx.fillStyle = ctx === c ? 'rgba(34,34,26,0.8)' : '#303030';
    ctx.beginPath();
    ctx.arc(x + 2, y + 5, r * 1.06, 0, Math.PI * 2);
    ctx.fill();
  }
  // 三圈花瓣，越往里越亮越高
  [[1, 9, 0.34], [0.68, 7, 0.3], [0.36, 5, 0.24]].forEach(([k, n, p], ring) => {
    for (let i = 0; i < n; i++) {
      const a = turn + ring * 0.4 + (i / n) * Math.PI * 2;
      for (const ctx of [c, b]) {
        ctx.fillStyle = ctx === c ? pal[(i + ring) % pal.length] : ['#8c8c8c', '#b4b4b4', '#dcdcdc'][ring];
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * r * k * 0.7, y + Math.sin(a) * r * k * 0.7, r * p, r * p * 0.72, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ctx === c ? 'rgba(52,42,28,0.7)' : '#505050';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  });
};

/** 花脊（照片 03）：一朵挨一朵的黄褐色大花，花间绿叶，顶上一道绿釉线。一段长约为高的四倍，横向重复 */
export function flowerRidge() {
  const W = 1024, H = 256;
  const { c, b, done } = pair(W, H, '#3f4a3a');
  const rand = mulberry(41);
  const pal = [['#7a694a', '#6a5a3e', '#877556'], ['#66634a', '#757056', '#595742'], ['#755a44', '#80664c', '#654d3a']];
  for (let i = 0; i < 90; i++) {
    const x = rand() * W, y = (0.14 + rand() * 0.86) * H, a = rand() * Math.PI, r = 12 + rand() * 12;
    for (const dx of [-W, 0, W])
      for (const ctx of [c, b]) {
        ctx.fillStyle = ctx === c ? ['#55704f', '#6b7f56', '#48665a'][i % 3] : '#767676';
        ctx.beginPath();
        ctx.ellipse(x + dx, y, r, r * 0.42, a, 0, Math.PI * 2);
        ctx.fill();
      }
  }
  for (let i = 0; i < 9; i++) {
    const x = (i + 0.5) * (W / 9) + (rand() - 0.5) * 16, y = H * (i % 2 ? 0.52 : 0.6), r = 74 + rand() * 12, turn = rand() * 6;
    for (const dx of [-W, 0, W]) flower(c, b, x + dx, y, r, pal[i % 3], turn);
  }
  c.fillStyle = '#4b7a70';
  c.fillRect(0, 0, W, H * 0.1);
  c.fillStyle = 'rgba(25,38,34,0.8)';
  c.fillRect(0, H * 0.1, W, 5);
  b.fillStyle = '#c0c0c0';
  b.fillRect(0, 0, W, H * 0.1);
  return done(1, 1, 0, 0, true);
}

/** 垂脊、戗脊的侧面（照片 01）：绿釉地，隔一段一朵黄花、两边卷草。横向重复 */
export function hipPanel() {
  const W = 512, H = 128;
  const { c, b, done } = pair(W, H, '#4d7f73');
  const rand = mulberry(17);
  for (let i = 0; i < 16; i++) blob(c, rand() * W, rand() * H, 16 + rand() * 30, i % 2 ? 'rgba(40,78,70,' : 'rgba(120,150,125,', 0.4);
  for (let i = 0; i < 2; i++) {
    const x = 128 + i * 256;
    for (const ctx of [c, b])
      for (const s of [1, -1]) {
        ctx.strokeStyle = ctx === c ? '#8d8a55' : '#c8c8c8';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(x + s * 62, H * 0.5, 22, s > 0 ? Math.PI : 0, s > 0 ? Math.PI * 2.5 : Math.PI * 1.5);
        ctx.stroke();
      }
    flower(c, b, x, H * 0.5, 34, ['#a98a4e', '#93743c', '#b39a60'], i);
  }
  return done(1, 1, 0, 0, true);
}
