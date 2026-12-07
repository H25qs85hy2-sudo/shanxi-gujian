// 两处国保之间的直线距离（按 Wikidata 坐标，球面大圆距离），不是路程。
import type { Unit } from './data';

const RAD = Math.PI / 180;
export function kmBetween(a: Unit, b: Unit): number {
  const p = a.location!;
  const q = b.location!;
  const dLat = (q.lat - p.lat) * RAD;
  const dLng = (q.lng - p.lng) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p.lat * RAD) * Math.cos(q.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** 从 pool 里找离 u 直线最近的 n 处，maxKm 以外的不要 */
export function nearby(u: Unit, pool: Unit[], n: number, maxKm = Infinity) {
  if (!u.location) return [];
  return pool
    .filter((b) => b.id !== u.id && b.location)
    .map((b) => ({ u: b, km: kmBetween(u, b) }))
    .filter((x) => x.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, n);
}
