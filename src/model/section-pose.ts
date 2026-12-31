import * as THREE from 'three';
// 近景与整榀剖面共用同一个剖切面。按画面覆盖范围的比例平移，
// 用等比变焦让华栱先留在视野里，退开后再看到梁架全貌。正反向共用轨迹。
export function sectionPose(a: THREE.Spherical, b: THREE.Spherical, t0: THREE.Vector3, t1: THREE.Vector3, f0: number, f1: number, k: number) {
  const { lerp, degToRad, radToDeg } = THREE.MathUtils;
  const h0 = a.radius * Math.tan(degToRad(f0) * 0.5);
  const h1 = b.radius * Math.tan(degToRad(f1) * 0.5);
  const h = h0 * Math.pow(h1 / h0, k);
  const u = Math.abs(h1 - h0) < 0.0001 ? k : (h - h0) / (h1 - h0);
  const r = lerp(a.radius, b.radius, k);
  const delta = b.theta - a.theta;
  const theta = a.theta + k * Math.atan2(Math.sin(delta), Math.cos(delta));
  const t = t0.clone().lerp(t1, u);
  const p = new THREE.Vector3().setFromSphericalCoords(r, lerp(a.phi, b.phi, k), theta).add(t);
  return { p, t, fov: radToDeg(2 * Math.atan(h / r)) };
}
