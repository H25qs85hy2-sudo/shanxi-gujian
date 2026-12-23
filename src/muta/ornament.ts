/**
 * 应县木塔屋顶上的小件：瓦当、滴水、脊头小兽、套兽、塔刹的轮廓。
 * 照片 05（二、三层檐口）、06（檐角）、14 和 02（塔刹）照着画，单位米；没有测绘数字，样子是示意。
 */
import * as THREE from 'three';
import { stripColor, taoshouGeo, zoushouGeo } from '../wudian/ornament';

/** 瓦当（照片 06）：圆瓦头，一圈凸起的边，当中鼓起的花纹只做成一个矮包。半径 r，朝 z 正方向 */
export function wadang(r: number) {
  const g = new THREE.LatheGeometry([[0.001, 0.022], [r * 0.5, 0.016], [r * 0.72, 0.004], [r * 0.84, 0.022], [r, 0.018], [r, -0.03]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 10);
  return g.rotateX(Math.PI / 2);
}
/** 滴水（照片 06）：仰瓦头垂下的一片圆舌，上沿凹、下沿圆。宽 w，朝 z 正方向 */
export function dishui(w: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0.02);
  s.quadraticCurveTo(0, -0.07, w / 2, 0.02);
  s.quadraticCurveTo(w * 0.42, -0.14, 0, -0.15);
  s.quadraticCurveTo(-w * 0.42, -0.14, -w / 2, 0.02);
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 4 });
}
/** 脊头的小兽、角梁头的套兽：高 h，头朝 x 正方向 */
export const jishou = (h: number) => zoushouGeo().scale(h * 0.6, h, h * 0.75);
export const taoshou = (h: number) => stripColor(taoshouGeo()).scale(h, h, h * 1.4);

type P = [number, number];
/** 刹座（砖）：八角的座身，往外挑出两道线。[半径, 离座底高] */
export const SEAT: P[] = [[1.6, -0.3], [1.55, 0.85], [1.75, 0.95], [1.8, 1.08], [1.95, 1.12], [2.05, 1.26], [2.05, 1.38], [1.95, 1.46], [2.0, 1.6], [1.5, 1.64], [0, 1.64]];
/** 仰莲和覆钵（铁），离座底高；h 是座高，r 是覆钵半径 */
export const bowl = (h: number, r: number): P[] => [
  [1.45, 1.64], [1.7, 1.8], [1.86, 2.02], [1.72, 2.1], [1.82, 2.32], [1.62, 2.46], [r * 1.02, 2.5],
  [r * 1.04, h], [r, h + 0.9], [r * 0.95, h + 1.6], [r * 0.84, h + 2.1], [r * 0.7, h + 2.42], [0.8, h + 2.46],
];
/** 相轮（照片 14）：一整段微微收分的圆筒，外面几道箍，底下一圈挑出的圈。离铁件底高 y0–y1 */
export function xianglun(y0: number, y1: number): P[] {
  const out: P[] = [[0.8, y0 - 0.06], [1.16, y0 - 0.04], [1.16, y0 + 0.06], [1.1, y0 + 0.08]];
  const n = 5, at = (k: number) => 1.1 - 0.07 * k;
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n, y = y0 + 0.1 + k * (y1 - y0 - 0.2), r = at(k);
    out.push([r, y - 0.05], [r + 0.04, y - 0.035], [r + 0.04, y + 0.035], [r, y + 0.05]);
  }
  out.push([1.03, y1 - 0.08], [1.09, y1 - 0.06], [1.09, y1], [0.6, y1 + 0.08], [0.1, y1 + 0.1]);
  return out;
}
