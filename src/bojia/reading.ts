import * as THREE from 'three';
import { board, V, type Guide } from '../model/huayan';
import { Collector } from '../model/kit';
import { outerSet } from './model';
import { col, Db, MODEL, F, PU_TOP, T } from './params';

export const lower: Guide = (...args) => {
  const { pt, area, details, model, spot, mode, frame, project, tag, mark, line, start } = board(...args);
  const A = col('A4');
  const root = pt(0, PU_TOP);
  const [j1, j2] = F.jumps.map((n) => n / 1000);
  const c: Parameters<typeof outerSet>[0] = new Collector(MODEL);
  outerSet(c, root, [0, 1], 'col');
  const plain = new THREE.MeshStandardMaterial({ color: 0xb6a890, roughness: 0.88, emissive: 0x443d33 });
  const mats = Object.fromEntries([...c.buckets.values()].map((b) => [b.mat, plain])) as unknown as Parameters<typeof c.build>[0];
  const wood = (model.meshes.find((m) => m.userData.part === 'huagong')!.userData.material as THREE.MeshStandardMaterial).clone();
  wood.color.set(0xb36737).multiplyScalar(2);
  wood.emissive.set(0x582508);
  wood.clippingPlanes = null;
  const red = wood.clone();
  red.color.set(0xa8391f).multiplyScalar(1.7);
  const base = wood.clone();
  base.color.set(0x876345);
  const parts: THREE.Mesh[] = [];
  for (const [k, b] of [...c.buckets])
    if (b.part === 'huagong') {
      c.buckets.delete(k);
      b.geos.forEach((g, i) => c.buckets.set(k + i, { ...b, geos: [g], jump: i + 1 }));
    }
  for (const mesh of c.build(mats)) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    details.add(mesh);
    parts.push(mesh);
  }
  function change() {
    if (mode() === 'locate') {
      spot.set((m) =>
        m.userData.col === A.id || ['ludou', 'huagong', 'dou', 'henggong', 'shuatou', 'timu'].includes(m.userData.part)
          ? 1
          : 0.18,
      );
    } else {
      details.visible = true;
      const step = mode() === 'first' ? 1 : mode() === 'second' ? 2 : 0;
      for (const mesh of parts) {
        const { jump, part } = mesh.userData;
        mesh.material = jump ? (!step ? wood : step === jump ? red : plain) : part === 'ludou' ? base : plain;
      }
    }
  }
  function pose() {
    if (mode() === 'locate') frame(pt(A.x - 0.6, PU_TOP + 0.48, Db), new V(-0.25, -0.31, 1), 5.8, 4, 31);
    else frame(pt(0, PU_TOP + 0.69, 0.1), new V(1, 0.13, 0.27), 4.2, 2.83, 23);
  }
  function draw() {
    const { w, h, t, mini } = area();
    if (mode() === 'locate') {
      mark('柱头铺作', 0.31, 0.22, pt(A.x, PU_TOP + T(1) / 1000, Db + j1), 'first', 'hot');
      mark('檐柱', 0.82, 0.79, pt(A.x, A.top - 0.67, Db));
      return;
    }
    const O = (z: number, y: number) => pt(0, PU_TOP + y, z);
    const first = mode() === 'first',
      both = mode() === 'both';
    const top1 = O(j1 * 0.76, (T(0) + F.zu * 0.43) / 1000),
      top2 = O(j1 + (j2 - j1) * 0.6, (T(1) + F.zu * 0.5) / 1000);
    const center = project(O(0, 0));
    const L = project(O(j2, 0)),
      R = project(O(-j2, 0));
    const y = Math.min(t + h - 41, Math.max(center[1], L[1], R[1]) + (mini ? 22 : 35));
    line(project(O(0, 0.1)), [center[0], y + 6], 'dash');
    if (both) {
      for (const p of [L, R]) {
        line(p, [p[0], y + 5], 'dim');
        line([p[0], y], [center[0], y]);
        tag(
          '约 ' + j2.toFixed(2) + ' 米',
          [(p[0] + center[0]) / 2 + (mini ? (p[0] < center[0] ? -1 : 1) * w * 0.044 : 0), y],
          '',
          'note',
        );
      }
      mark('向檐外', 0.16, 0.24, O(j2, (T(1) + F.cai * 0.63) / 1000), 'second', 'hot');
      mark('向殿内', 0.84, 0.29, O(-j2, (T(1) + F.cai * 0.63) / 1000), 'first');
      tag('柱心线', [center[0], y + 22], '', 'note');
    } else {
      const p = project(O(j1, 0));
      const left = first ? p : L,
        right = first ? center : p;
      line([left[0], y], [right[0], y]);
      for (const v of [left, right]) line([v[0], y - 5], [v[0], y + 5]);
      line(project(O(first ? j1 : j2, (T(first ? 0 : 1) + F.cai * 0.4) / 1000)), [left[0], y], 'soft');
      tag(first ? '第一跳' : '第二跳', [(left[0] + right[0]) / 2, y + 19], '', 'note');
      mark('第一跳 · 华栱', 0.17, 0.64, top1, 'first', first ? 'hot' : '');
      mark('第二跳 · 华栱', 0.23, 0.22, top2, 'second', first ? '' : 'hot');
      mark('栌斗', 0.78, 0.76, O(0, (F.ludou[3] * 0.65) / 1000));
    }
  }
  return start(pose, draw, change);
};
