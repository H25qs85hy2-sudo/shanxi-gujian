/**
 * 南禅寺大殿的鸱尾和悬鱼。轮廓照照片 01、02、05 描的示意；鸱尾高宽用修缮记录的数（参数 chiwei）。
 * 单位米。鸱尾的坐标：x 从外缘 0 往屋脊中央量，y 从脊根算起
 */
import * as THREE from 'three';
import { extrude } from '../wudian/ornament';

type P2 = [number, number];
/** 照着描的原样大小 */
export const WEI = { h: 1.4, w: 1.22 };

/** 鳍的外缘、内缘，自下而上 */
const OUT: P2[] = [[0.02, 0], [0.02, 0.34], [0.08, 0.7], [0.2, 1.02], [0.36, 1.25], [0.6, 1.38], [0.86, 1.36]];
const IN: P2[] = [[0.36, 0], [0.38, 0.34], [0.4, 0.62], [0.45, 0.85], [0.55, 1.03], [0.7, 1.15], [0.84, 1.2]];
const curve = (pts: P2[], z = 0) => new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, z)));

/** 鸱尾：弯嘴朝屋脊中央，外侧中间一条光面，两边各一排放射的鳍，鳍和身子之间一溜圆珠 */
export function chiweiParts(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  out.push(extrude([
    [0.3, 0], [0.9, 0], [0.9, 0.42], [0.83, 0.52], [0.78, 0.66], [0.82, 0.82], [0.94, 0.94], [1.08, 0.98], [1.2, 1.0], [1.22, 1.05],
    [1.17, 1.12], [1.05, 1.18], [0.9, 1.21], [0.8, 1.21], [0.62, 1.12], [0.48, 0.95], [0.4, 0.7], [0.36, 0.35],
  ], 0.26));
  const outer = curve(OUT), inner = curve(IN);
  const edge = (c: THREE.Curve<THREE.Vector3>, k: number) => Array.from({ length: 25 }, (_, i): P2 => {
    const p = c.getPointAt(i / 24), q = inner.getPointAt(i / 24);
    return [q.x + (p.x - q.x) * k, q.y + (p.y - q.y) * k];
  });
  out.push(extrude([...edge(outer, 0.86), ...edge(inner, 1).reverse()], 0.2));
  const N = 30;
  for (let i = 0; i <= N; i++) {
    const a = inner.getPointAt(i / N), b = outer.getPointAt(i / N), d = b.clone().sub(a);
    for (const z of [0.14, -0.14]) {
      const g = new THREE.BoxGeometry(d.length(), 0.038, 0.09);
      g.rotateZ(Math.atan2(d.y, d.x));
      g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, z);
      out.push(g);
    }
  }
  const bead = curve(IN.slice(1).map(([x, y], i): P2 => [x + 0.07, y - 0.012 * i]));
  for (const z of [0.13, -0.13]) {
    out.push(new THREE.TubeGeometry(curve(IN, z), 30, 0.02, 6, false));
    for (let i = 0; i < 9; i++) {
      const p = bead.getPointAt(0.04 + (i / 8) * 0.8);
      out.push(new THREE.SphereGeometry(0.028, 8, 6).translate(p.x, p.y, z));
    }
  }
  return out;
}

/** 悬鱼：照片 05 上是一朵多瓣的花形木板。宽高各 1，顶边中点在原点 */
export function xuanyu(thick: number) {
  const pts = Array.from({ length: 60 }, (_, i): P2 => {
    const a = (i / 60) * Math.PI * 2, r = 0.42 + 0.075 * Math.cos(6 * a);
    return [r * Math.sin(a), r * Math.cos(a) - 0.5];
  });
  return extrude(pts, thick, [[0, -0.5, 0.07, 0.07], [0.2, -0.38, 0.04, 0.04], [-0.2, -0.38, 0.04, 0.04], [0.2, -0.62, 0.04, 0.04], [-0.2, -0.62, 0.04, 0.04]]);
}
