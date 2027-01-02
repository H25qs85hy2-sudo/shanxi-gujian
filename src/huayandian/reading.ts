import * as THREE from 'three';
import { board, hallLight, V, type Guide } from '../model/huayan';
import type { Shot } from '../model/huayan-motion';
import { derive } from '../wudian/hall';
import table from '../../data/models/huayandian.json';
import type { ModelTable } from '../model/kit';

export const upper: Guide = (...args) => {
  const {
    seat,
    model,
    spot,
    pt,
    details,
    mode,
    area,
    shotFrame: frame,
    project,
    add,
    mark,
    tag,
    line,
    dot,
    startMotion: start,
  } = board(...args);
  const { XS, COLUMNS, Db, Wb, cejF, cejS, NI, NR } = derive(table as unknown as ModelTable);
  const a = COLUMNS.find((c) => c.id === 'A5')!,
    b = COLUMNS.find((c) => c.id === 'A1')!;
  const rise = Math.round((b.top - a.top) * 100);
  const plan = (s = mode()) => ['pair', 'inside', 'total'].includes(s);
  let side = 2,
    middle = 5;
  const rowsByX = XS.map((_, i) => COLUMNS.filter((c) => c.i === i + 1).sort((a, b) => b.z - a.z));
  const pin = (c: typeof a) => c.i + '-' + (rowsByX[c.i - 1].indexOf(c) + 1);
  const gap = (s = mode()) => (s === 'tops' ? 1.05 : 1.62);
  const center = (a.x + b.x) / 2;
  const aligned = (x: number, y: number) => pt(center + x, y, Db);
  const copies = [a, b].map((c) => {
    const src = model.meshes.find((m) => m.userData.col === c.id)!;
    const mat = (src.userData.material as THREE.MeshStandardMaterial).clone();
    mat.clippingPlanes = null;
    mat.emissive.set(0x432016);
    const mesh = new THREE.Mesh(src.geometry, mat);
    mesh.castShadow = true;
    details.add(mesh);
    return mesh;
  });
  details.userData.scrub = true;
  // 前檐退去前先显出两根柱，过渡中段仍能看清柱身。
  details.userData.detailEnd = .48;
  const light = hallLight(args, details);
  function change(rows?: string) {
    if (plan()) [side, middle] = (rows && /^[29]-[3-8]$/.test(rows) ? rows : '2-5').split('-').map(Number);
  }
  let previous: number[] = [];
  function arrange(distance: number, shot: Shot) {
    copies.forEach((m, i) => m.position.copy(aligned((i ? 1 : -1) * distance, 0)));
    light(shot);
    const focus = shot.focus!;
    if (focus.every((v, i) => v === previous[i])) return;
    previous = focus;
    // 从柱脚移到檐柱，再回落到柱础，按同一帧的权重连续交接。
    const [feet, columns, base] = focus;
    const strength = feet + columns + base;
    spot.set(strength ? m => {
      const { part, col } = m.userData;
      const recede = col === a.id || col === b.id ? 0 : part === 'zhu' ? .64 : .88;
      return 1 - (part === 'zhuchu' ? 0 : .85 * feet + base) - recede * columns;
    } : null, 0, strength);
    spot.tick(true);
  }
  function pose(s: string, tilted: boolean): Shot {
    const shot = cameraShot(s, tilted);
    return { ...shot, focus: [+plan(s), +['frontage', 'compare', 'tops'].includes(s), +(s === 'base')] };
  }
  function cameraShot(s: string, tilted: boolean) {
    const { w, h, mini } = area();
    if (s === 'facade') return frame(pt(0, 8, 0), new V(0, .04, 1), Wb * 2.91, Db * 2.35, 29);
    if (s === 'overview') return frame(pt(0, 6, 0), new V(-.42, 1, .67), Wb * 2.98, Db * 3.24, 29);
    if (s === 'corner') return frame(pt(0, 7, 0), new V(-0.85, 0.27, 1), Wb * 3.2, Db * 3.4, 32);
    if (s === 'base') return frame(pt(a.x, 0.58, Db), new V(0.48, 0.31, 1), 6.8, 4.1, 33);
    if (plan(s)) {
      // 上方留出视角条和两枚引线标签，下方只需留前檐文字。
      // 先按可用像素算画幅，再把柱网向下平移，避免标签盖住后檐的柱点。
      const width = 2 * Wb + (tilted ? 18 : 12);
      const top = mini ? 102 : 133;
      const bottom = mini ? 38 : 52;
      const depth = 2 * Db + (tilted ? 7 : 1);
      const span = (s === 'total' ? 1.095 : s === 'pair' ? 1.045 : 1) * Math.max(width * h / w, 2 * Db + 17, depth * h / Math.max(h * .48, h - top - bottom));
      const shift = Math.max(0, top + (depth * h / span - h) / 2);
      return frame(pt(0, 0, -shift * span / h), tilted ? new V(.14, 1, .62) : new V(0, 1, .006), width, span, 24, 1);
    }
    if (s === 'frontage')
      return frame(aligned(0, 5), tilted ? new V(-0.48, 0.17, 1) : new V(0, 0.012, 1), 34.5, 14, 21);
    if (s === 'compare')
      return frame(aligned(0, mini ? 4.18 : 3.9), new V(0, 0.01, 1), mini ? 8 : 9.8, 10.8, 14, 0, 1, 0, gap(s));
    return frame(aligned(0, (a.top + b.top) / 2 - 0.32), new V(0, 0.032, 1), 5.3, 3, 14, 0, 1, 0, gap(s));
  }
  function draw() {
    const { l, w, t, h, mini } = area();
    if (mode() === 'overview') return;
    if (mode() === 'base') {
      mark('柱础', 0.75, 0.67, pt(a.x, 0.08, Db + cejF * a.top + a.dia * 0.76));
      return;
    }
    if (plan()) {
      const total = mode() === 'total',
        inside = mode() === 'inside';
      const rows = total ? [3, 4, 5, 6, 7, 8] : [side, middle];
      const P = (x: number, z: number) => project(pt(x, 0.12, z));
      const foot = (c: typeof a) =>
        P(
          c.x + (!c.inner && (c.i === 1 || c.i === NI) ? Math.sign(c.x) * cejS * c.top : 0),
          c.z + (!c.inner && (c.r === 0 || c.r === NR - 1) ? Math.sign(c.z) * cejF * c.top : 0),
        );
      const step = Math.hypot(...P(XS[1], 0).map((v, i) => v - P(XS[0], 0)[i]));
      const radius = Math.min(8, step * 0.14);
      for (const x of XS) line(P(x, -Db), P(x, Db), 'soft');
      for (const z of [Db, -Db]) line(P(-Wb, z), P(Wb, z), 'soft');
      for (const i of rows) {
        const x = XS[i - 1],
          cs = COLUMNS.filter((c) => c.i === i && (!inside || c.inner));
        const hi = Math.max(...cs.map((c) => c.z)),
          lo = Math.min(...cs.map((c) => c.z));
        const q = P(x, hi),
          r = P(x, lo);
        add(
          `<path class="stripe ${i === side ? 'brown' : ''}" d="M${q} L${r}" style="stroke-width:${Math.min(step * 0.54, 32)};opacity:.22"/>`,
        );
        line(q, r, i === side ? 'dim' : '');
      }
      if (inside) {
        const z = COLUMNS.find((c) => c.inner && c.i === 5 && c.z > 0)!.z;
        for (const d of [z, -z]) line(P(XS[side - 1], d), P(XS[middle - 1], d), 'dash');
      }
      for (const c of COLUMNS) {
        const main = rows.includes(c.i) && (!inside || c.inner);
        dot(foot(c), main ? radius : radius * 0.69, main ? (c.i === side ? 'ref' : '') : 'weak');
      }
      for (const c of COLUMNS.filter((c) => c.i > 1 && c.i < NI)) {
        const [x, y] = foot(c);
        const id = pin(c);
        const chosen = seat() === id;
        if (chosen) add(`<circle class="hy-halo" cx="${x}" cy="${y}" r="${radius + 4}"/>`);
        add(
          `<circle class="hy-hit" role="button" tabindex="0" aria-label="第 ${c.i} 缝从前檐数第 ${id.split('-')[1]} 根柱" aria-pressed="${chosen}" data-pin="${id}" cx="${x}" cy="${y}" r="${Math.min(17, step * 0.4)}"/>`,
        );
      }
      const [cx] = P(0, -Db),
        y = Math.min(P(-Wb, -Db)[1], P(Wb, -Db)[1]),
        front = P(0, Db)[1];
      const ytag = Math.max(t + (mini ? 68 : 86), y - (mini ? 30 : 40));
      if (total) {
        const x0 = P(XS[2], -Db)[0],
          x1 = P(XS[7], -Db)[0];
        const top = ytag + (mini ? 17 : 22);
        add(`<path d="M${x0} ${top + 5} v-5 H${x1} v5"/>`);
        tag('2 根 × 6 缝 ＝ 12 根', [cx, ytag], 'pair', 'hot');
      } else {
        const p = P(XS[side - 1], -Db),
          q = P(XS[middle - 1], -Db);
        const align = p[0] < q[0] ? 1 : -1;
        const left = Math.min(l + w - (mini ? 46 : 62), Math.max(l + (mini ? 46 : 62), p[0]));
        const right = left + align * Math.max(Math.abs(q[0] - left), mini ? 88 : 132);
        const a = P(
          XS[side - 1],
          inside ? Math.min(...COLUMNS.filter((c) => c.inner && c.i === side).map((c) => c.z)) : -Db,
        );
        const b = P(
          XS[middle - 1],
          inside ? Math.min(...COLUMNS.filter((c) => c.inner && c.i === middle).map((c) => c.z)) : -Db,
        );
        line([left, ytag], a, 'dim');
        line([right, ytag], b);
        tag(inside ? '内柱 4 根' : '尽间 · 六柱', [left, ytag], inside ? 'pair' : 'inside');
        tag(inside ? '内柱 2 根' : '中间 · 四柱', [right, ytag], inside ? 'total' : 'inside', 'hot');
      }
      tag('前 檐', [cx, front + (mini ? 24 : 32)], '', 'note');
    } else if (mode() === 'frontage') {
      mark('角柱 · ' + b.top.toFixed(2) + ' 米', 0.22, 0.24, pt(b.x, b.top, Db), 'compare', 'hot');
      mark('明间檐柱 · ' + a.top.toFixed(2) + ' 米', 0.73, 0.69, pt(a.x, a.top * 0.58, Db), 'compare');
    } else {
      const close = mode() === 'tops';
      const x = gap();
      const u = project(aligned(-x, a.top)),
        v = project(aligned(x, b.top)),
        k = project(aligned(x, a.top));
      const end = close ? 'compare' : 'tops';
      if (!close) {
        const foot = project(aligned(-x, 0)),
          foot2 = project(aligned(x, 0));
        line([foot[0] - w * 0.1, foot[1]], [foot2[0] + w * 0.1, foot2[1]], 'dim');
        tag('明间檐柱', [foot[0], foot[1] + 22], end, 'note');
        tag('角柱', [foot2[0], foot2[1] + 22], end, 'note');
      }
      const top = project(aligned(0, b.top)),
        bot = project(aligned(0, a.top));
      line(u, k, 'dash');
      line(top, v, 'dim');
      line(top, bot);
      for (const [x, y] of [top, bot]) line([x - 5, y], [x + 5, y]);
      dot(u);
      dot(v);
      tag(
        (close ? '相差 ' : '放大看 · ') + rise + ' 厘米',
        [top[0], Math.min(top[1], v[1], u[1]) - (close ? 60 : mini ? 25 : 34)],
        end,
        'hot',
      );
      if (close) {
        tag('明间檐柱', [u[0], u[1] + h * 0.23], end, 'note');
        tag('角柱', [v[0], v[1] + h * 0.23], end, 'note');
      }
      for (const [i, p] of [u, v].entries()) {
        const s = i ? 1 : -1;
        const d = (i ? b : a).top.toFixed(2) + ' 米';
        const xx = close ? p[0] : p[0] + s * w * (mini ? 0.18 : 0.175);
        tag(d, [xx, p[1] + (close ? (mini ? -19 : -37) : h * 0.19)], end, 'value', p);
      }
    }
  }
  return start(pose, draw, change, arrange);
};
