// 模型页（完整页面）上的“拆开”：各层叫什么、标在哪，拆开时镜头退多远。
// 建筑页讲解（?bare）、地图名片（?mini）不用这里，它们有自己的取景。
import * as THREE from 'three';
import { convexHull } from './hull';
import { LAYERS, type BuiltModel, type Layer } from './kit';

/** 拆开时一起动的一块：多数模型一层一块，木塔一段一块 */
export interface StackUnit {
  name: string;
  layer?: Layer;
  /** 拆开时真正挪动的东西 */
  objs: THREE.Object3D[];
  meshes: (THREE.Mesh | THREE.InstancedMesh)[];
  /** 往外挪、不往上挪（墙门窗） */
  aside: boolean;
}
export function stackOf(model: BuiltModel): StackUnit[] {
  if (model.tiers) {
    return model.tiers.map((name, i) => {
      const meshes = model.meshes.filter((m) => m.userData.tier === i);
      return { name, objs: meshes, meshes, aside: false };
    });
  }
  return LAYERS.map((layer) => {
    const meshes = model.meshes.filter((m) => m.parent === model.layers[layer]);
    const aside = layer === '墙门窗';
    return { name: layer, layer, objs: aside ? meshes : [model.layers[layer]], meshes, aside };
  }).filter((u) => u.meshes.length);
}

const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 1], [1, 0, -1], [-1, 0, 1], [-1, 0, -1]];
/** 拆开时再加八个斜着往上、往下的：近大远小，近处低一点的檐角、鸱尾在画面上反而更高，近处的踏步反而更低 */
const DIRS_SLANT = [...DIRS, ...[1, -1].flatMap((y) => [[1, y, 1], [1, y, -1], [-1, y, 1], [-1, y, -1]])];
const spot3 = new THREE.Vector3();
/** at 把第 i 个点写进给它的向量里（不逐点新建数组：一座模型几十万个点） */
function extremeIndices(count: number, at: (i: number, out: THREE.Vector3) => void, dirs: number[][]) {
  const best = dirs.map(() => -Infinity);
  const hit = dirs.map(() => 0);
  for (let i = 0; i < count; i++) {
    at(i, spot3);
    const { x, y, z } = spot3;
    for (let k = 0; k < dirs.length; k++) {
      const u = dirs[k];
      const d = u[0] * x + u[1] * y + u[2] * z;
      if (d > best[k]) {
        best[k] = d;
        hit[k] = i;
      }
    }
  }
  return hit;
}
const unique = (a: number[]) => [...new Set(a)];
/** 细分过的（ao.ts）只看原来的顶点：中点不会比两头更靠外 */
function outerVertices(g: THREE.BufferGeometry, dirs: number[][]) {
  const pos = g.getAttribute('position');
  return extremeIndices(g.userData.base ?? pos.count, (i, out) => out.fromBufferAttribute(pos, i), dirs);
}
/** 几何体在 ±x、±y、±z 和水平四个斜向（dirs 可以换）上最靠外的顶点序号（按构件自己的坐标，算一次存着） */
const vertexCache = new Map([DIRS, DIRS_SLANT].map((d) => [d, new WeakMap<THREE.BufferGeometry, number[]>()]));
export function extremes(g: THREE.BufferGeometry, dirs = DIRS) {
  const cache = vertexCache.get(dirs)!;
  let hit = cache.get(g);
  if (!hit) cache.set(g, (hit = unique(outerVertices(g, dirs))));
  return hit;
}
/** 大网格的先分段挑好存着：一座模型要挑两三遍，一口气挑几十毫秒 */
export function* extremesSteps(meshes: StackUnit['meshes']): Generator<void, void, void> {
  for (const m of meshes) {
    if ((m as THREE.InstancedMesh).isInstancedMesh || m.geometry.getAttribute('position').count <= 256) continue;
    // DIRS_SLANT 的前几个方向就是 DIRS，挑一遍两份都有了
    const hit = outerVertices(m.geometry, DIRS_SLANT);
    vertexCache.get(DIRS)!.set(m.geometry, unique(hit.slice(0, DIRS.length)));
    vertexCache.get(DIRS_SLANT)!.set(m.geometry, unique(hit));
    yield;
  }
}
/** 成排的椽：最靠外的几根（按每根的位置），外框的角会落在半空，不能用 */
const instanceCache = new WeakMap<THREE.InstancedMesh, number[]>();
const im4 = new THREE.Matrix4();
function outerInstances(m: THREE.InstancedMesh) {
  let hit = instanceCache.get(m);
  if (!hit) {
    const e = im4.elements;
    instanceCache.set(m, (hit = unique(extremeIndices(m.count, (i, out) => (m.getMatrixAt(i, im4), out.set(e[12], e[13], e[14])), DIRS_SLANT))));
  }
  return hit;
}
/** 一块构件最外面的一些点（世界坐标，跟着拆开走），接在 out 后面 */
function outerPoints(meshes: StackUnit['meshes'], out: THREE.Vector3[]) {
  for (const m of meshes) {
    if (!m.visible || !m.parent?.visible) continue;
    const g = m.geometry;
    if ((m as THREE.InstancedMesh).isInstancedMesh) {
      const im = m as THREE.InstancedMesh;
      if (!g.boundingBox) g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      for (const i of outerInstances(im)) {
        im.getMatrixAt(i, im4);
        for (const z of [min.z, max.z]) out.push(new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, z).applyMatrix4(im4).applyMatrix4(im.matrixWorld));
      }
      continue;
    }
    const pos = g.getAttribute('position');
    for (const i of extremes(g, DIRS_SLANT)) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  }
  return out;
}

/** 画面四边要让出的比例（NDC，-1 到 1） */
export interface Edges {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
/**
 * 朝 dir（从看的中心指向镜头）看过去，要把 pts 全装进画面：镜头至少离多远（不比 d0 近），看的中心往上抬多少。
 * 上下两条边给抬高定一个范围，能不抬就不抬（台基留在原处，屋顶往上长），再看左右装不装得下
 */
function fit(pts: THREE.Vector3[], center: THREE.Vector3, dir: THREE.Vector3, d0: number, fov: number, aspect: number, m: Edges) {
  const T = Math.tan((fov * Math.PI) / 360);
  const right = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right);
  const cy = up.y;
  const cz = dir.y;
  const v = new THREE.Vector3();
  const rel = pts.map((p) => (v.subVectors(p, center), [v.dot(right), v.dot(up), v.dot(dir)]));
  const [tl, tr, tt, tb] = [T * aspect * (1 - m.left), T * aspect * (1 - m.right), T * (1 - m.top), T * (1 - m.bottom)];
  /** 离 d 远时抬多少；装不下返回 null */
  const lift = (d: number): number | null => {
    let lo = -Infinity;
    let hi = Infinity;
    // a × 抬高 ≥ b
    const need = (a: number, b: number) => {
      if (a > 1e-6) lo = Math.max(lo, b / a);
      else if (a < -1e-6) hi = Math.min(hi, b / a);
      else if (b > 0) hi = -Infinity;
    };
    for (const [, y, z] of rel) {
      const a = d - z;
      need(cy + cz * tt, y - a * tt);
      need(cz * tb - cy, -y - a * tb);
      need(cz, 0.5 - a);
    }
    if (lo > hi) return null;
    const h = THREE.MathUtils.clamp(0, lo, hi);
    return rel.every(([x, , z]) => ((x > 0 ? x / tr : -x / tl) <= d - z + cz * h)) ? h : null;
  };
  let d = d0;
  let h = lift(d);
  if (h === null) {
    let near = d0;
    let far = d0 * 1.5;
    while ((h = lift(far)) === null && far < d0 * 20) [near, far] = [far, far * 1.5];
    for (let i = 0; i < 22; i++) {
      const mid = (near + far) / 2;
      const q = lift(mid);
      if (q !== null) [far, h] = [mid, q];
      else near = mid;
    }
    d = far;
  }
  return { d, h: h ?? 0 };
}

/**
 * 竖起来的滑杆（样式里转了九十度）：鼠标、键盘浏览器自己会算，
 * 手指不行：它当滑杆还是横的，竖着划不动。手指按下后由这里按高低算。upright 说眼下是不是竖着
 */
export function uprightRange(input: HTMLInputElement, upright: () => boolean) {
  const thumb = 16;
  const aim = (e: PointerEvent) => {
    const r = input.getBoundingClientRect();
    input.value = String(THREE.MathUtils.clamp((r.bottom - thumb / 2 - e.clientY) / (r.height - thumb), 0, 1));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  input.addEventListener('touchstart', (e) => upright() && e.preventDefault(), { passive: false });
  input.addEventListener('pointerdown', (e) => {
    if (!upright() || e.pointerType === 'mouse') return;
    input.setPointerCapture(e.pointerId);
    aim(e);
  });
  input.addEventListener('pointermove', (e) => input.hasPointerCapture(e.pointerId) && e.pointerType !== 'mouse' && upright() && aim(e));
}

interface ApartOptions {
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3; maxDistance: number };
  model: BuiltModel;
  wrap: HTMLElement;
  /** 平时最远能退到多少米 */
  baseMax: number;
  /** 画面上被视角条、控制条盖住的边 */
  edges: () => Edges;
  /** 层名排在哪一段里：离画面上沿、下沿多远（像素） */
  span: () => { head: number; foot: number };
  /** 层名点一下 */
  pick: (layer: Layer) => void;
}

export function createApart({ camera, controls, model, wrap, baseMax, edges, span, pick }: ApartOptions) {
  const stack = stackOf(model);
  const smooth = THREE.MathUtils.smoothstep;
  const all = () => {
    model.group.updateMatrixWorld(true);
    return stack.reduce<THREE.Vector3[]>((out, u) => outerPoints(u.meshes, out), []);
  };
  const room = (d: number) => (controls.maxDistance = Math.max(baseMax, d * 1.25));

  // ---------- 镜头跟着退 ----------
  // 只记“比合拢时退了几倍、抬了多少”，读者中途自己转动、缩放都不打架，合拢时按同样的倍数还回来
  const rig = { on: false, times: 1, lift: 0 };
  const dir = new THREE.Vector3();
  function solve(center: THREE.Vector3, toCamera: THREE.Vector3, d0: number, fov: number, k: number) {
    const r = fit(all(), center, toCamera, d0, fov, camera.aspect, edges());
    // 刚拆开一点时从读者原来的远近慢慢接过去；合拢到底正好回到原处
    const w = smooth(k, 0, 0.15);
    const d = d0 + (r.d - d0) * w;
    room(d);
    return { d, h: r.h * w };
  }

  // ---------- 层名 ----------
  const box = document.createElement('div');
  box.className = 'nc-names';
  box.setAttribute('aria-hidden', 'true'); // 面板“分层”里有同样的按钮，读屏用那边的
  box.innerHTML = `<svg></svg>`;
  box.hidden = true;
  const svg = box.querySelector('svg')!;
  wrap.append(box);
  const names = stack.map((u) => {
    const el = document.createElement('span');
    el.textContent = u.name;
    if (u.layer) {
      el.classList.add('can');
      el.addEventListener('click', () => pick(u.layer!));
    }
    box.append(el);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '2.5');
    svg.append(line, dot);
    return { u, el, line, dot, w: 0 };
  });
  let shown = false;
  const p = new THREE.Vector3();
  /** 摆层名：每层最靠右的一点拉一条细线到右边一列。alpha 给每块多浓 */
  function placeNames(alpha: (i: number) => number) {
    let live: { n: (typeof names)[number]; a: number; x: number; y: number; ly: number }[] = [];
    const due = names.map((n, i) => ({ n, a: n.u.meshes.some((m) => m.visible && m.parent?.visible) ? alpha(i) : 0, x: 0, y: 0, ly: 0 })).filter((q) => q.a > 0.01);
    if (!due.length && !shown) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    camera.updateMatrixWorld();
    model.group.updateMatrixWorld(true);
    let column = 0;
    for (const q of due) {
      const pts: [number, number][] = [];
      for (const c of outerPoints(q.n.u.meshes, [])) {
        p.copy(c).project(camera);
        if (p.z < 1) pts.push([(p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h]);
      }
      if (!pts.length) continue; // 站在殿里、整层都在身后
      // 最靠右的一带里取最高的一点：柱子指柱头（柱身多半被墙挡着），墙指墙头
      const edge = Math.max(...pts.map(([x]) => x));
      [q.x, q.y] = pts.filter(([x]) => x > edge - w * 0.05).reduce((a, b) => (b[1] < a[1] - 1 ? b : a), [edge, Infinity]);
      column = Math.max(column, edge);
      live.push(q);
    }
    if (!live.length) {
      if (shown) box.hidden = true;
      shown = false;
      return;
    }
    if (!shown) {
      box.hidden = false;
      for (const n of names) (n.el.style.display = ''), (n.w = n.el.offsetWidth);
      shown = true;
    }
    const wide = Math.max(...live.map((q) => q.n.w));
    column = Math.min(column + 26, w - wide - 10);
    // 按高低排开，至少隔 24 像素（矮屏排不下就挤一点）；先往下推，超出底边再整体往上推回来
    live.sort((a, b) => a.y - b.y);
    const { head, foot } = span();
    // 很矮的手机上木塔十一个名字排不下：几层平坐先不标，留下各明层
    if ((h - foot - head) / Math.max(1, live.length - 1) < 16) live = live.filter((q) => !q.n.u.name.endsWith('平坐'));
    const GAP = THREE.MathUtils.clamp((h - foot - head) / Math.max(1, live.length - 1), 16, 24);
    live.forEach((q, i) => (q.ly = Math.max(q.y, i ? live[i - 1].ly + GAP : head)));
    for (let i = live.length - 1, floor = h - foot; i >= 0; i--, floor -= GAP) live[i].ly = Math.min(live[i].ly, floor);
    const on = new Set(live.map((q) => q.n));
    for (const n of names) {
      const show = on.has(n);
      n.el.style.display = show ? '' : 'none';
      if (!show) n.line.setAttribute('points', ''), (n.dot.style.display = 'none');
    }
    for (const { n, a, x, y, ly } of live) {
      n.el.style.opacity = n.line.style.opacity = n.dot.style.opacity = a.toFixed(2);
      n.el.style.transform = `translate(${column.toFixed(1)}px, ${(ly - 11).toFixed(1)}px)`;
      // 点在层名底下（窄屏上层名压在模型边上）就不画线
      const line = x < column - 8 ? `${x.toFixed(1)},${y.toFixed(1)} ${(column - 12).toFixed(1)},${ly.toFixed(1)} ${(column - 3).toFixed(1)},${ly.toFixed(1)}` : '';
      n.line.setAttribute('points', line);
      n.dot.setAttribute('cx', x.toFixed(1));
      n.dot.setAttribute('cy', y.toFixed(1));
      n.dot.style.display = line ? '' : 'none';
    }
  }

  return {
    stack,
    solve,
    placeNames,
    /** 整座现在都在画面里（差一点出画也算，左右放到 edge）：是，拆开时镜头才跟着退；凑近看斗拱、站在殿里时不拽走 */
    whole(edge = 1.08) {
      if (!camera.aspect) return false;
      camera.updateMatrixWorld();
      return all().every((c) => (p.copy(c).project(camera), p.z < 1 && Math.abs(p.x) < edge && Math.abs(p.y) < 1.08));
    },
    /** 模型眼下在画面上的外轮廓（凸包，像素）。站到模型里面去了、有构件在身后，就当铺满整个画面 */
    outline(): [number, number][] {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      // 镜头刚挪了位置，要到这一帧稍后（controls.update）才转过来朝着模型：先对准再量
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
      const pts: [number, number][] = [];
      for (const c of all()) {
        p.copy(c).project(camera);
        if (p.z > 1) return [[0, 0], [w, 0], [w, h], [0, h]];
        pts.push([Math.round((p.x * 0.5 + 0.5) * w), Math.round((-p.y * 0.5 + 0.5) * h)]);
      }
      return convexHull(pts);
    },
    /** 读者开始拖滑杆、按“拆开”时叫一次 */
    begin(on: boolean) {
      rig.on = on;
      if (!on) [rig.times, rig.lift] = [1, 0];
    },
    /** 镜头挪到拆开程度 k 该在的地方 */
    follow(k: number) {
      if (!rig.on) return;
      dir.subVectors(camera.position, controls.target);
      const d0 = dir.length() / rig.times;
      dir.normalize();
      const center = controls.target.clone();
      center.y -= rig.lift;
      const { d, h } = solve(center, dir, d0, camera.fov, k);
      rig.times = d / d0;
      rig.lift = h;
      controls.target.copy(center).setY(center.y + h);
      camera.position.copy(controls.target).addScaledVector(dir, d);
      if (k === 0) this.begin(false);
    },
    /** 某个预设视角在拆开程度 k 时的机位；模型要先摆到 k */
    pose(from: THREE.Vector3, to: THREE.Vector3, fov: number, k: number) {
      dir.subVectors(from, to);
      const d0 = dir.length();
      dir.normalize();
      const { d, h } = solve(to, dir, d0, fov, k);
      rig.on = true;
      rig.times = d / d0;
      rig.lift = h;
      const t = to.clone().setY(to.y + h);
      return { p: t.clone().addScaledVector(dir, d), t };
    },
  };
}
