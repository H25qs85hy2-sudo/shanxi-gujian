// 立体地图上的界线（terrain3d.ts 画成贴地的线）：省界一圈，市界去掉重复的边、连成一条条折线。
// 市界数据是每个市各一圈：挨着的两市共用的边出现两次，照画虚线会叠成实线；贴着省界的那些也不要，省界自己有一条
import { boundaries } from './boundaries';

type P = [number, number];
const KX = Math.cos((37.6 * Math.PI) / 180);
/** 点到线段的距离（度，经向按纬度缩过） */
function away([x, y]: P, [ax, ay]: P, [bx, by]: P) {
  const dx = (bx - ax) * KX;
  const dy = by - ay;
  const px = (x - ax) * KX;
  const py = y - ay;
  const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - t * dx, py - t * dy);
}
const key = (p: P) => p.join();
const edgeKey = (a: P, b: P) => [key(a), key(b)].sort().join('|');
/** 两市各自简化过，同一段界线对不齐的，隔这么近就算同一条（度，约 1.7 公里） */
const NEAR = 0.015;

export const provinceLines = (): P[][] => boundaries.province.rings.map((r) => [...r, r[0]]);

export function cityLines(): P[][] {
  const seen = new Map<string, { a: P; b: P; n: number; city: string }>();
  for (const [city, c] of Object.entries(boundaries.cities))
    for (const r of c.rings)
      r.forEach((a, i) => {
        const b = r[(i + 1) % r.length];
        if (key(a) === key(b)) return;
        const k = edgeKey(a, b);
        const e = seen.get(k);
        if (e) e.n++;
        else seen.set(k, { a, b, n: 1, city });
      });
  const edges = [...seen.values()];
  const kept = edges.filter((e) => e.n > 1);
  // 只出现一次的：贴着省界的不要；和别的市已有的边几乎重合的不要
  const outer = provinceLines();
  const onOuter = new Set(outer.flatMap((l) => l.slice(1).map((p, i) => edgeKey(l[i], p))));
  for (const e of edges) {
    if (e.n > 1 || onOuter.has(edgeKey(e.a, e.b))) continue;
    const m: P = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    if (outer.some((l) => l.some((p, i) => i && Math.abs(p[1] - m[1]) < 0.3 && away(m, l[i - 1], p) < NEAR))) continue;
    if (kept.some((o) => (o.n > 1 || o.city !== e.city) && Math.abs(o.a[1] - m[1]) < 0.3 && away(m, o.a, o.b) < NEAR)) continue;
    kept.push(e);
  }
  // 首尾相接连起来：从岔口、断头开始走，剩下的是圈
  const at = new Map<string, typeof kept>();
  for (const e of kept) for (const p of [e.a, e.b]) at.set(key(p), [...(at.get(key(p)) ?? []), e]);
  const used = new Set<(typeof kept)[number]>();
  const lines: P[][] = [];
  const walk = (from: P, first: (typeof kept)[number]) => {
    const line = [from];
    let e: (typeof kept)[number] | undefined = first;
    while (e) {
      used.add(e);
      const next: P = key(e.a) === key(line.at(-1)!) ? e.b : e.a;
      line.push(next);
      const around: typeof kept = at.get(key(next))!;
      e = around.length === 2 ? around.find((x) => !used.has(x)) : undefined;
    }
    lines.push(line);
  };
  for (const e of kept) for (const p of [e.a, e.b]) if (!used.has(e) && at.get(key(p))!.length !== 2) walk(p, e);
  for (const e of kept) if (!used.has(e)) walk(e.a, e);
  return lines;
}
