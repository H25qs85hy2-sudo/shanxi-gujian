import * as THREE from 'three';
import { Collector, type BuiltModel } from '../model/kit';
import type { createStage } from '../stage';
import type { createSpotlight } from '../model/spotlight';
import { XS, ZS, ROWS, col, COLUMNS, SIZES, MODEL, T, F, LOW } from './params';
import { lowerSet } from './model';
import './reading.css';
const V = THREE.Vector3;
const H = SIZES.platformH;
const point = (x: number, y: number, z: number) => new V(x, H + y, z);
const beam = SIZES.lowBeam('四椽栿（上）', 0);
const base = col('A4').top + SIZES.pupai[1];
const bay = XS[3];
const post = col('B4');
type Label = [string, THREE.Vector3, number, number, string?];
export function jinciGuide(
  wrap: HTMLElement,
  stage: ReturnType<typeof createStage>,
  model: BuiltModel,
  spot: ReturnType<typeof createSpotlight>,
  place: (p: THREE.Vector3, t: THREE.Vector3, f: number) => void,
) {
  const art = document.createElement('div');
  art.className = 'jc-art';
  wrap.append(art);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const home = document.createElement('button');
  home.className = 'jc-home';
  home.textContent = '↺ 恢复视角';
  home.hidden = true;
  const homePosition = new V();
  let toleranceSq = 0;
  let mode = '',
    labels: Label[] = [],
    buttons: HTMLElement[] = [],
    last = '',
    size = '';
  const sets = new Map<string, THREE.Group>();
  // 直接调用模型里的两种下檐铺作，使用同一视角和比例。
  function detail(kind: 'col' | 'bu') {
    if (sets.has(kind)) return sets.get(kind)!;
    const group = new THREE.Group();
    const c: Parameters<typeof lowerSet>[0] = new Collector(MODEL);
    lowerSet(c, point(0, base, 0), [0, 1], kind);
    const plain = new THREE.MeshStandardMaterial({ color: 0xaa9985, roughness: 0.95 });
    const wood = model.meshes.find((m) => m.userData.part === 'pingang')!.userData.material as THREE.MeshStandardMaterial;
    const lit = wood.clone();
    lit.color.set(0xc49060).multiplyScalar(2.22);
    lit.clippingPlanes = null;
    const mats = Object.fromEntries([...c.buckets.values()].map((b) => [b.mat, plain])) as unknown as Parameters<
      typeof c.build
    >[0];
    for (const m of c.build(mats)) {
      const active = m.userData.part === (kind === 'col' ? 'pingang' : 'ang');
      const from = model.meshes.find((k) => k.userData.part === m.userData.part)?.userData.material;
      const mat = from ? (from.clone() as THREE.MeshStandardMaterial) : plain;
      mat.clippingPlanes = null;
      mat.color.set(0xb3a490).multiplyScalar(1.54);
      mat.emissive.set(0x554e42);
      m.material = active ? lit : mat;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    stage.scene.add(group);
    sets.set(kind, group);
    return group;
  }
  svg.onclick = (e) => {
    const target = e.target as SVGElement;
    if (target.dataset.area)
      parent.postMessage(
        { type: 'jc-select', action: target.dataset.area === mode ? 'voids' : target.dataset.area },
        location.origin,
      );
  };
  const isPlan = () => ['voids', 'short', 'inner'].includes(mode);
  const detached = () => mode === 'pingang' || mode === 'ang';
  const room = () => {
    const { left, right, top, bottom } = stage.inset,
      w = wrap.clientWidth - left - right,
      h = wrap.clientHeight - top - bottom;
    return { left, top, w, h };
  };
  const fit = () => {
    if (!mode) return;
    const { w, h } = room();
    size = w + ':' + h;
    // 拖动刚结束时仍有惯性。先消掉剩余转动，再放置镜头，避免恢复后继续偏移。
    const { controls, camera } = stage;
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = damping;
    const look = (t: THREE.Vector3, dir: THREE.Vector3, width: number, height: number, fov = 28) => {
      const span = Math.max((width * h) / w, height);
      const distance = span / (2 * Math.tan((fov * Math.PI) / 360));
      controls.maxDistance = Math.max(controls.maxDistance, distance * 1.02);
      place(t.clone().addScaledVector(dir.normalize(), distance), t, fov);
    };
    if (isPlan()) look(point(0, 0, 0), new V(0, 1, 0.045), 34, 32, 16);
    else if (detached()) look(point(0, base + 0.74, 0), new V(1, 0.24, 0.33), 4.55, 3.05, 23);
    else if (mode === 'eave') look(point(bay * 0.5, base + 0.45, ZS.A), new V(0.25, -0.35, 1), 6.65, 4.5, 36);
    else {
      const full = mode === 'depth';
      const target = full ? point(bay, 4.3, (ZS.A + ZS.C) / 2) : point(bay, 6.12, ZS.B);
      look(target, new V(1, full ? 0.06 : 0.025, 0.15), full ? 15.6 : 11.85, full ? 13.7 : 8.35);
    }
    controls.update();
    homePosition.copy(camera.position);
    toleranceSq = homePosition.distanceToSquared(controls.target) * 1e-8;
    home.hidden = true;
    last = '';
  };
  home.onclick = fit;
  function enter(next: string) {
    mode = next || '';
    art.hidden = !mode;
    wrap.classList.toggle('jc-focus', !!mode);
    model.group.visible = !detached();
    for (const g of sets.values()) g.visible = false;
    labels = [];
    const inFront = point(bay, col('A4').top * 0.54, ZS.A);
    const an = point(bay, base + (T(1) + 0.35 * F.cai) / 1000, ZS.A + (F.low[1] + F.tip[2] * 0.52) / 1000);
    const tip = (k: number) => point(0, base + (T(k) + 0.27 * F.cai) / 1000, (F.low[k] + F.tip[2] * 0.58) / 1000);
    if (!mode) return;
    if (detached()) {
      detail(mode === 'pingang' ? 'col' : 'bu').visible = true;
      if (mode === 'pingang')
        labels = [
          ['上层平昂', tip(1), 0.15, 0.34],
          ['下层平昂', tip(0), 0.18, 0.73],
        ];
      else {
        const at = (d: number) => point(0, base + (T(2) - 93 - F.cai * 0.55) / 1000 + F.slope * (F.low[1] / 1000 - d), d);
        labels = [
          ['昂头', at((F.low[1] + F.tip[0] * 0.6) / 1000), 0.13, 0.7],
          ['昂尾挑起', at(-LOW.inset * 0.86), 0.86, 0.53],
        ];
      }
    } else if (mode === 'eave') {
      spot.set((m) => (['pingang', 'ang'].includes(m.userData.part) ? 1 : 0.13));
      labels = [
        ['柱头铺作', an, 0.2, 0.72, 'pingang'],
        ['补间铺作', point(0, base + (T(2) - 93 - F.cai * 0.68) / 1000, ZS.A + F.low[1] / 1000), 0.78, 0.72, 'ang'],
      ];
    } else if (isPlan()) {
      spot.set((m) => (m.userData.part === 'zhu' ? 1 : 0.22));
    } else {
      for (const name of ['屋面', '椽', '槫'] as const) model.layers[name].visible = mode === 'depth';
      const main = ['langfu', 'tongzhu'];
      spot.set((m) =>
        mode === 'depth'
          ? main.includes(m.userData.part) || m.userData.col === 'A4' || m.userData.col === 'C4'
            ? 1
            : 0.1
          : m.userData.part === mode
            ? 1
            : main.includes(m.userData.part)
              ? 0.45
              : 0.06,
      );
      const a: Label = ['童柱', point(bay, (post.foot + post.top) / 2, ZS.B), 0.73, 0.2, 'tongzhu'];
      const b: Label = ['四椽栿', point(bay, beam.top - beam.h * 0.5, (ZS.C + ZS.B) / 2), 0.79, 0.49, 'langfu'];
      labels = [a, b];
      if (mode === 'depth') labels.push(['廊柱', inFront, 0.13, 0.6]);
      else {
        a[2] = 0.24;
        a[3] = 0.25;
        b[3] = 0.68;
      }
    }
    art.replaceChildren(svg, home);
    buttons = labels.map(([text, , , , action]) => {
      const tag = document.createElement(action ? 'button' : 'span');
      tag.className = 'jc-pin' + (action === mode || detached() ? ' selected' : '');
      tag.textContent = text;
      if (action) tag.onclick = () => parent.postMessage({ type: 'jc-select', action }, location.origin);
      art.append(tag);
      return tag;
    });
    fit();
  }
  const v = new V();
  stage.beforeRender.push(() => {
    if (!mode) return;
    const { w, h, left, top } = room();
    if (size !== w + ':' + h) fit();
    const sig = [w, h, left, top, ...stage.camera.matrixWorld.elements, ...stage.camera.projectionMatrix.elements].join();
    if (last === sig) return;
    last = sig;
    home.hidden = stage.camera.position.distanceToSquared(homePosition) <= toleranceSq;
    const mini = w < 520 || h < 440;
    art.classList.toggle('mini', mini);
    const proj = (p: THREE.Vector3) => {
      v.copy(p).project(stage.camera);
      return [((1 + v.x) * wrap.clientWidth) / 2, ((1 - v.y) * wrap.clientHeight) / 2];
    };
    const line = (p: number[], q: number[], cls = '') => `<path class="${cls}" d="M${p} L${q}"/>`;
    const txt = (x: number, y: number, t: string, s = 0) =>
      `<g transform="translate(${x} ${y})"><rect width="${s}" x="${-s / 2}" y="-13" height="26" rx="4"/><text y="5">${t}</text></g>`;
    let paths = '';
    labels.forEach(([, p, fx, fy], i) => {
      const [x, y] = proj(p);
      const el = buttons[i];
      el.hidden = x < left || x > left + w || y < top || y > top + h || v.z > 1;
      if (el.hidden) return;
      const a = left + Math.max(44, Math.min(w - 44, w * fx)),
        b = top + Math.max(54, h * fy);
      el.style.left = a + 'px';
      el.style.top = b + 'px';
      const d = `M${a} ${b} H${(a + x) / 2} L${x} ${y}`;
      paths += `<g class="${el.classList.contains('selected') ? 'active' : ''}"><path class="light" d="${d}"/><path d="${d}"/><circle cx="${x}" cy="${y}" r="4"/></g>`;
    });
    if (mode === 'depth') {
      const coords = [ZS.A, ZS.B, ZS.C].map((z) => proj(point(bay, 0, z)));
      const y = Math.min(top + h - 27, Math.max(...coords.map((c) => c[1])) + (mini ? 18 : 36));
      if (coords[2][0] - coords[0][0] > 106) {
        coords.forEach(([x, yy]) => (paths += line([x, yy], [x, y + 7], 'tick')));
        paths += line([coords[0][0], y], [coords[2][0], y]);
        ['第一间', '第二间'].forEach((t, i) => (paths += txt((coords[i][0] + coords[i + 1][0]) / 2, y, t, mini ? 46 : 62)));
      }
    }
    if (isPlan()) {
      const floor = (x: number, z: number) => proj(point(x, 0.13, z));
      for (const x of XS) paths += line(floor(x, ZS.A), floor(x, ZS.G), 'grid');
      for (const k of ROWS) paths += line(floor(XS[0], ZS[k]), floor(XS[7], ZS[k]), 'grid');
      for (const x of XS)
        for (const k of ROWS) {
          const c = COLUMNS.find((c) => c.x === x && c.row === k);
          const [u, b] = floor(x, ZS[k]);
          const empty = !c || !!c.foot,
            hot = mode === 'voids' || (mode === 'short' && c?.foot) || (mode === 'inner' && !c);
          paths += `<circle data-area="${empty ? (c ? 'short' : 'inner') : ''}" class="${empty ? (hot ? 'vacant' : 'vacant off') : 'real'}" cx="${u}" cy="${b}" r="${(empty ? 1 : 0.58) * Math.min(12, w * 0.016, h * 0.016)}"/>`;
        }
      const [x, y] = floor(0, ZS.A);
      paths += txt(x, Math.min(y + (mini ? 22 : 38), top + h - 17), '前廊', 54);
    }
    svg.innerHTML = paths;
  });
  return enter;
}
