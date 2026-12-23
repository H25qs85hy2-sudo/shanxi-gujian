/**
 * 佛光寺东大殿屋顶上的琉璃和檐口瓦件。鸱吻只有南山面一张侧影照片，朝前后的一面按梁思成的文字描述画，是示意；
 * 高度用实测数（参数 chiwei、huozhu），其他大小见参数表 shou、zoushouAt。
 * 单位米。鸱吻的坐标：x 从外缘 0 往屋脊中央量，y 从脊根算起
 */
import * as THREE from 'three';
import { blob, extrude, mulberry, pair } from '../wudian/ornament';

type P2 = [number, number];
export interface Bit { mat: 'glazeG' | 'glazeY' | 'glazeB' | 'glazeL' | 'nail'; geo: THREE.BufferGeometry }

const line = (pts: number[][], r: number, seg = 24) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z = 0]) => new THREE.Vector3(x, y, z))), seg, r, 6, false);
const at = (g: THREE.BufferGeometry, x: number, y: number, z = 0) => g.translate(x, y, z);

/** 照着画的原样高 */
export const WEN_H = 3.07;
/** 鸱吻外缘：先直着上去，再向里弯，尾尖残缺 */
const BACK: P2[] = [[0, 0], [0, 0.6], [0, 1.2], [0.02, 1.75], [0.1, 2.2], [0.26, 2.58], [0.46, 2.84]];

/** 鸱吻：绿釉身子、龙嘴吞脊，外缘一条浅绿和黄釉的宽边，两面各一条盘着的小龙 */
export function wen(): Bit[] {
  const out: Bit[] = [];
  out.push({ mat: 'glazeG', geo: extrude([
    [0.05, 0], ...BACK.slice(1).map(([x, y]): P2 => [x + 0.05, y]), [0.62, 2.8], [0.8, 2.5], [0.82, 2.2], [0.76, 1.95], [0.84, 1.78], [1.02, 1.72], [1.16, 1.56],
    [1.42, 1.5], [1.66, 1.52], [1.82, 1.42], [1.74, 1.3], [1.5, 1.26], [1.36, 1.14], [1.42, 0.98], [1.68, 0.94], [1.72, 0.8], [1.6, 0.7], [1.55, 0],
  ], 0.36) });
  // 外缘的宽边：下面一截黄釉，上面浅绿
  const back = new THREE.CatmullRomCurve3(BACK.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const N = 14;
  for (let i = 0; i < N; i++) {
    const a = back.getPointAt(i / N), b = back.getPointAt((i + 1) / N), d = b.clone().sub(a);
    const g = new THREE.BoxGeometry(0.17, d.length() * 1.04, 0.44).rotateZ(Math.atan2(d.y, d.x) - Math.PI / 2);
    out.push({ mat: i < 4 ? 'glazeY' : 'glazeL', geo: at(g, (a.x + b.x) / 2 + 0.07, (a.y + b.y) / 2) });
    if (i % 3 === 1) out.push({ mat: 'nail', geo: at(new THREE.BoxGeometry(0.03, 0.05, 0.12), a.x - 0.02, a.y) });
  }
  // 尾尖断了，露出里面的胎
  out.push({ mat: 'glazeB', geo: extrude([[0.5, 2.7], [0.8, 2.55], [0.88, 2.8], [0.8, 3.0], [0.68, WEN_H], [0.52, 2.96]], 0.22) });
  for (const s of [1, -1]) {
    const z = s * 0.185;
    // 尾鳍：贴着宽边一排浅棱
    for (let i = 0; i < 15; i++) {
      const p = back.getPointAt(0.26 + i * 0.047), t = back.getTangentAt(0.26 + i * 0.047);
      const g = new THREE.BoxGeometry(0.26, 0.035, 0.05).rotateZ(Math.atan2(t.y, t.x) - Math.PI / 2 - 0.35);
      out.push({ mat: 'glazeG', geo: at(g, p.x + 0.29, p.y - 0.03, z) });
    }
    // 小龙：身子一头粗一头细，四只爪
    const long = new THREE.CatmullRomCurve3([[0.42, 0.78], [0.56, 0.92], [0.62, 1.08], [0.5, 1.24], [0.42, 1.42], [0.52, 1.6], [0.62, 1.76], [0.52, 1.94], [0.46, 2.08], [0.58, 2.24]].map(([x, y]) => new THREE.Vector3(x, y, z)));
    for (let i = 0; i < 64; i++) {
      const p = long.getPointAt(i / 63);
      out.push({ mat: 'glazeB', geo: at(new THREE.SphereGeometry(0.035 + 0.05 * Math.sin(Math.PI * (0.12 + 0.6 * (i / 63))), 7, 5), p.x, p.y, p.z) });
    }
    for (const [x, y, d] of [[0.6, 1.1, 1], [0.44, 1.4, -1], [0.62, 1.76, 1], [0.48, 2.04, -1]])
      out.push({ mat: 'glazeB', geo: line([[x, y, z], [x + d * 0.12, y + 0.05, z], [x + d * 0.16, y - 0.05, z]], 0.024, 8) });
    out.push({ mat: 'glazeB', geo: at(new THREE.SphereGeometry(0.09, 10, 8).scale(1.4, 0.8, 0.8), 0.66, 2.28, z) });
    // 眼、眉、口沿、嘴角的须
    out.push({ mat: 'glazeY', geo: at(new THREE.SphereGeometry(0.075, 10, 8), 1.2, 1.4, z) });
    out.push({ mat: 'glazeL', geo: line([[1.0, 1.42, z], [1.12, 1.55, z], [1.3, 1.52, z], [1.38, 1.42, z]], 0.035, 14) });
    out.push({ mat: 'glazeY', geo: line([[1.8, 1.4, z], [1.52, 1.3, z], [1.34, 1.14, z], [1.42, 0.96, z], [1.68, 0.9, z]], 0.04, 24) });
    for (const [x, y] of [[1.7, 1.27], [1.58, 1.25], [1.56, 1.0], [1.66, 0.98]])
      out.push({ mat: 'glazeY', geo: at(new THREE.ConeGeometry(0.035, 0.1, 6).rotateZ(y > 1.1 ? Math.PI : 0), x, y, z * 0.75) });
    // 脚下的卷云，收在底边
    for (const [x, y, r, turn] of [[1.24, 0.42, 0.17, 1], [0.82, 0.36, 0.15, -1], [0.46, 0.4, 0.13, 1]])
      out.push({ mat: 'glazeL', geo: line(Array.from({ length: 20 }, (_, i) => {
        const a = turn * i * 0.5, k = r * (1 - i * 0.043);
        return [x + turn * k * Math.cos(a), y + k * Math.sin(a), z];
      }), 0.022, 50) });
    // 腮后的鬣
    for (let i = 0; i < 4; i++) out.push({ mat: 'glazeL', geo: line([[1.12 - i * 0.05, 1.28 - i * 0.14, z], [0.96 - i * 0.03, 1.34 - i * 0.13, z], [0.84 - i * 0.02, 1.28 - i * 0.12, z]], 0.026, 10) });
  }
  return out;
}

/** 正脊当中的火珠：几层座子托一颗珠，珠外一圈火焰。总高 1。只知道通高，样子是示意 */
export function huozhu(): Bit[] {
  const tier = (mat: Bit['mat'], w: number, h: number, y: number): Bit => ({ mat, geo: at(new THREE.BoxGeometry(w, h, w * 0.62), 0, y + h / 2) });
  const out: Bit[] = [
    tier('glazeL', 0.42, 0.1, 0), tier('glazeY', 0.34, 0.1, 0.1), tier('glazeL', 0.4, 0.04, 0.2), tier('glazeY', 0.26, 0.12, 0.24), tier('glazeL', 0.34, 0.04, 0.36),
  ];
  const lotus = [[0, 0.4], [0.07, 0.4], [0.06, 0.44], [0.15, 0.49], [0.17, 0.53], [0.09, 0.55], [0, 0.55]];
  out.push({ mat: 'glazeY', geo: new THREE.LatheGeometry(lotus.map(([x, y]) => new THREE.Vector2(x, y)), 16) });
  out.push({ mat: 'glazeL', geo: at(new THREE.SphereGeometry(0.13, 28, 20), 0, 0.67) });
  const flame: P2[] = [[-0.12, 0.56], [0.12, 0.56], [0.2, 0.68], [0.17, 0.76], [0.21, 0.84], [0.1, 0.82], [0.08, 0.92], [0, 1], [-0.08, 0.92], [-0.1, 0.82], [-0.21, 0.84], [-0.17, 0.76], [-0.2, 0.68]];
  out.push({ mat: 'glazeY', geo: extrude(flame, 0.05) });
  return out;
}

/** 脊上的琉璃小塔：两重檐加宝珠。高 1 */
export function xiaota(): Bit[] {
  const lathe = (mat: Bit['mat'], pr: number[][]): Bit => ({ mat, geo: new THREE.LatheGeometry(pr.map(([x, y]) => new THREE.Vector2(x, y)), 6) });
  return [
    lathe('glazeL', [[0, 0], [0.16, 0], [0.13, 0.12], [0.13, 0.26], [0, 0.26]]),
    lathe('glazeG', [[0, 0.24], [0.27, 0.25], [0.24, 0.3], [0.12, 0.38], [0, 0.38]]),
    lathe('glazeL', [[0, 0.36], [0.12, 0.36], [0.1, 0.52], [0, 0.52]]),
    lathe('glazeG', [[0, 0.5], [0.25, 0.51], [0.22, 0.56], [0.1, 0.63], [0, 0.63]]),
    { mat: 'glazeY', geo: at(new THREE.SphereGeometry(0.11, 10, 8).scale(1, 1.25, 1), 0, 0.75) },
    { mat: 'glazeL', geo: at(new THREE.ConeGeometry(0.06, 0.14, 8), 0, 0.93) },
  ];
}

/** 檐口的盖瓦头：一块弧形的重唇板瓦，下面空着。半宽 r、拱高 h，朝 z 正方向 */
export function gaiwaHead(r: number, h: number) {
  const n = 12, t = 0.05;
  const arc = (a: number, b: number): P2[] => Array.from({ length: n + 1 }, (_, i) => [a * Math.cos((i / n) * Math.PI), b * Math.sin((i / n) * Math.PI)]);
  return extrude([...arc(r + 0.008, h + 0.012), ...arc(r - t, h - t).reverse()], 0.035);
}
/** 盖瓦头底下的暗处 */
export function gaiwaDark(r: number, h: number) {
  return extrude(Array.from({ length: 13 }, (_, i): P2 => [r * 0.9 * Math.cos((i / 12) * Math.PI), h * 0.9 * Math.sin((i / 12) * Math.PI)]), 0.008);
}
/** 檐口的仰瓦头：往下弯的重唇板瓦，下边一排锯齿。半宽 r */
export function yangwaHead(r: number) {
  const n = 14;
  const y = (k: number) => -0.062 + 0.105 * k * k;
  const top = Array.from({ length: n + 1 }, (_, i): P2 => [r * ((2 * i) / n - 1), y((2 * i) / n - 1) + 0.045]);
  const low = Array.from({ length: n + 1 }, (_, i): P2 => [r * ((2 * i) / n - 1), y((2 * i) / n - 1) - (i % 2 ? 0.05 : 0.034)]);
  return extrude([...top, ...low.reverse()], 0.035);
}

/** 绿釉：深浅不匀，一片片鳞。一张铺 1 米见方，四边接得上 */
export function wenSkin() {
  const S = 512;
  const { c, b, done } = pair(S, S, '#3f6a55');
  const rand = mulberry(31);
  for (let i = 0; i < 46; i++) {
    const x = rand() * S, y = rand() * S, r = 20 + rand() * 46;
    const col = ['rgba(92,128,96,', 'rgba(34,66,54,', 'rgba(128,132,92,'][i % 3];
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) blob(c, x + dx, y + dy, r, col, 0.45);
  }
  for (let row = 0; row < 16; row++)
    for (let k = 0; k <= 16; k++) {
      const x = k * 32 + (row % 2) * 16, y = row * 32;
      for (const [ctx, st] of [[c, 'rgba(24,44,36,0.4)'], [b, '#585858']] as const) {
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
