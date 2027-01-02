import * as THREE from 'three';
import { board, hallLight, V, type Guide } from '../model/huayan';
import type { Shot } from '../model/huayan-motion';
import { Collector } from '../model/kit';
import { outerSet } from './model';
import { col, Db, MODEL, F, PU_TOP, T, Wb, PINGQI } from './params';

export const lower: Guide = (...args) => {
  const {
    pt,
    area,
    details,
    model,
    spot,
    mode,
    shotFrame: frame,
    project,
    tag,
    mark,
    line,
    startMotion: start,
  } = board(...args);
  const A = col('A4');
  const root = pt(0, PU_TOP);
  // 与檐下定位的 A4 柱头重合，拉近时不用把斗拱移到模型中心。
  details.position.set(A.x, 0, Db);
  const [j1, j2] = F.jumps.map((n) => n / 1000);
  const c: Parameters<typeof outerSet>[0] = new Collector(MODEL);
  outerSet(c, root, [0, 1], 'col');
  const plain = new THREE.MeshStandardMaterial({ color: 0xb6a890, roughness: 0.88, emissive: 0x443d33 });
  const mats = Object.fromEntries([...c.buckets.values()].map((b) => [b.mat, plain])) as unknown as Parameters<
    typeof c.build
  >[0];
  const wood = (
    model.meshes.find((m) => m.userData.part === 'huagong')!.userData.material as THREE.MeshStandardMaterial
  ).clone();
  // 整殿的木色带贴图和檐下阴影，素色特写没有贴图。交接时先匹配暗部，
  // 再随镜头逐渐退成素色，避免浅色铺作在转向之前突然盖住原件。
  const shaded = wood.color.clone().multiplyScalar(.12);
  const clay = plain.color.clone();
  const glow = plain.emissive.clone();
  wood.color.set(0xb36737).multiplyScalar(2);
  wood.emissive.set(0x582508);
  wood.clippingPlanes = null;
  const red = wood.clone();
  red.color.set(0xa8391f).multiplyScalar(1.7);
  const base = wood.clone();
  base.color.set(0x876345);
  // 每跳保留自己的材质，淡入淡出时不替换网格材质。
  const arms: { jump: number; mat: THREE.MeshStandardMaterial; grain: { value: number } }[] = [];
  for (const [k, b] of [...c.buckets])
    if (b.part === 'huagong') {
      c.buckets.delete(k);
      b.geos.forEach((g, i) => c.buckets.set(k + i, { ...b, geos: [g], jump: i + 1 }));
    }
  details.userData.inPlace = true;
  details.userData.detailEnd = .24;
  details.userData.bracketContext = true;
  details.userData.scrub = true;
  for (const mesh of c.build(mats)) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    details.add(mesh);
    const { jump, part } = mesh.userData;
    if (jump) {
      const mat = wood.clone();
      mesh.material = mat;
      // 退成素色的华栱只淡去木纹，不在滚动分界切换贴图、重新编译材质。
      const grain = { value: 1 };
      mat.onBeforeCompile = shader => {
        shader.uniforms.grain = grain;
        shader.fragmentShader = 'uniform float grain;\n' + shader.fragmentShader.replace(
          '#include <map_fragment>',
          'vec4 plainWood = diffuseColor;\n#include <map_fragment>\ndiffuseColor = mix(plainWood, diffuseColor, grain);',
        );
      };
      arms.push({ jump, mat, grain });
    } else if (part === 'ludou') mesh.material = base;
    const surface = mesh.material as THREE.MeshStandardMaterial;
    surface.polygonOffset = true;
    surface.polygonOffsetUnits = jump ? -8 * (4 - jump) : -8;
  }
  const light = hallLight(args, details);
  const bracketParts = new Set(['ludou', 'huagong', 'dou', 'henggong', 'shuatou', 'timu']);
  let previous: number[] = [];
  let previousDetail = -1;
  function arrange(_: number, shot: Shot) {
    light(shot);
    const focus = shot.focus!;
    const [lean, bracket, ceiling, first, second] = focus;
    if (focus.some((v, i) => i < 3 && v !== previous[i])) {
      spot.set(m => {
        const { part, col } = m.userData;
        const inSet = col === A.id || bracketParts.has(part);
        return (part === 'zhu' ? lean : 0) + (inSet ? 1 : .18) * bracket + (part === 'pingqi' ? ceiling : 0);
      });
      spot.tick(true);
    }
    if (first !== previous[3] || second !== previous[4] || shot.detail !== previousDetail) {
      // 线性色空间内用平方权重，避免暗部在开始几步提亮过快。两跳互换时 detail 恒为 1。
      const reveal = shot.detail * shot.detail;
      plain.color.lerpColors(shaded, clay, reveal);
      plain.emissive.copy(glow).multiplyScalar(reveal);
      for (const { jump, mat, grain } of arms) {
        // 周围铺作退到纸色时，先让选中一跳的木色显出来。保留两跳互换时的原始配比。
        const hot = jump === 1 ? first : second;
        const muted = first + second - hot;
        grain.value = 1 - muted;
        for (const key of ['color', 'emissive'] as const) {
          mat[key].copy(wood[key]).lerp(red[key], grain.value > 0 ? (hot + .8 * hot * (1 - first - second)) / grain.value : 0)
            .lerp(plain[key], muted);
        }
      }
    }
    previous = focus;
    previousDetail = shot.detail;
  }
  function pose(s: string, tilted: boolean): Shot {
    const shot = cameraShot(s, tilted);
    return { ...shot, focus: [+(s === 'lean'), +(s !== 'lean' && s !== 'ceiling'),
      +(s === 'ceiling'), +(s === 'first'), +(s === 'second')] };
  }
  function cameraShot(s: string, tilted: boolean) {
    if (s === 'lean') return frame(pt(0, 5.3, 0), new V(0, -0.045, 1), Wb * 3.05, 16.8, 32, 0, 0, 1);
    if (s === 'ceiling') return frame(pt(0, PINGQI[1] - 0.65, -Db * 0.32), new V(0.09, -0.37, 1), 14, 11, 65);
    if (s === 'locate')
      return frame(
        pt(A.x - 0.6, PU_TOP + 0.48, Db),
        tilted ? new V(0.53, -0.3, 1) : new V(-0.25, -0.31, 1),
        5.8,
        4,
        31,
      );
    return frame(
      pt(A.x, PU_TOP + (s === 'second' ? .82 : .69), Db + (s === 'first' ? .05 : s === 'second' ? .36 : .1)),
      tilted ? new V(0.96, 0.32, 0.68) : new V(1, 0.13, 0.27),
      s === 'first' ? 3.95 : s === 'second' ? 3.72 : 4.2,
      s === 'first' ? 2.66 : s === 'second' ? 2.5 : 2.83,
      23,
      0,
      1,
    );
  }
  function draw() {
    const { w, h, t, mini } = area();
    if (mode() === 'lean') {
      mark('檐柱', 0.76, 0.74, pt(A.x, A.top * 0.53, Db));
      return;
    }
    if (mode() === 'ceiling') {
      mark('平棋', 0.28, 0.3, pt(0, PINGQI[1], 0));
      return;
    }
    if (mode() === 'locate') {
      mark('柱头铺作', 0.31, 0.22, pt(A.x, PU_TOP + T(1) / 1000, Db + j1), 'first', 'hot');
      mark('檐柱', 0.82, 0.79, pt(A.x, A.top - 0.67, Db));
      return;
    }
    const O = (z: number, y: number) => pt(A.x, PU_TOP + y, Db + z);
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
  return start(pose, draw, () => {}, arrange);
};
