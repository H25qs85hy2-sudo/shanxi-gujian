// 按参数表生成模型时共用的小工具：收集几何体、方木圆木、斗、驼峰、参数说明文字。
// 南禅寺大殿（src/nanchan/）还用它自己的一份，佛光寺东大殿（src/foguang/）用这里的。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldUV } from '../roof/hall';

export type Basis = '实测' | '材分推算' | '修缮做法' | '推测';
export const BASES: Basis[] = ['实测', '材分推算', '修缮做法', '推测'];
/** 构件多一种“部分实测”：自己的尺寸里实测、推测都有 */
export type PartBasis = Basis | '部分实测';
export const PART_BASES: PartBasis[] = ['实测', '部分实测', '材分推算', '修缮做法', '推测'];
export const LAYERS = ['台基', '柱', '墙门窗', '额枋', '铺作', '梁架', '槫', '椽', '屋面'] as const;
export type Layer = (typeof LAYERS)[number];

export interface Param {
  value: unknown;
  unit: 'mm' | '分' | '比例';
  basis: Basis;
  src: string[];
  where: string;
  label: string;
  note?: string;
}
export interface Part {
  name: string;
  layer: Layer;
  basis: PartBasis;
  src: string[];
  params: string[];
  desc: string;
}
export interface ModelTable {
  building: string;
  unitId: string;
  precision: string;
  precisionNote: string;
  params: Record<string, Param>;
  parts: Record<string, Part>;
  /** 构件的实拍照片：键是构件 key 或层名（构件 key 优先），值是 photos.json 里这个单位的照片 */
  partPhotos?: Record<string, string[]>;
}

/** 按“依据”着色时用的颜色 */
export const BASIS_COLOR: Record<string, number> = {
  实测: 0x2f8a57,
  部分实测: 0x93c48f,
  材分推算: 0x3a72b8,
  修缮做法: 0xd08a2c,
  推测: 0xa8a29a,
};

export const UP = new THREE.Vector3(0, 1, 0);
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** 参数的值写成给人看的文字 */
export function paramText(table: ModelTable, fen: number, key: string): string {
  const p = table.params[key];
  const v = p.value;
  const unit = p.unit === 'mm' ? ' 毫米' : p.unit === '分' ? ' 分°' : '';
  const one = (x: number) => (p.unit === 'mm' ? `${x} 毫米` : p.unit === '分' ? `${x} 分°（${Math.round(x * fen * 1000)} 毫米）` : `${x}`);
  if (typeof v === 'number') return one(v);
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(String).join('、') + unit;
  return Object.entries(v as Record<string, unknown>)
    .map(([k, x]) => `${k}：${Array.isArray(x) ? x.join('×') : x}`)
    .join('，') + (p.unit === 'mm' ? '（毫米）' : '');
}

// ---------- 收集几何体，同一类构件、同一种材质合成一个网格 ----------
export interface Bucket<M extends string> {
  part: string;
  mat: M;
  /** 拆开时往哪个方向移（墙门窗向外，其余向上） */
  out?: [number, number];
  /** 斗拱的第几跳（1 起），逐跳点亮用（佛光寺外檐柱头铺作，2026-12-15） */
  jump?: number;
  geos: Piece[];
}
/** 收进来的一块：只留合成时用得到的数（已经按矩阵摆好、展开成不带索引的三角形） */
interface Piece {
  pos: Float32Array;
  uv: Float32Array;
  color: { array: Float32Array; size: number } | null;
  /** 原几何体带不带法线：法线合成后整批重算，这里只为照原来的规矩判断能不能合 */
  normal: boolean;
}

/** 读一个属性展开成不带索引的数组（照 BufferGeometry.toNonIndexed 的取法） */
function flat(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: THREE.BufferAttribute | null) {
  const size = attr.itemSize;
  const n = index ? index.count : attr.count;
  const out = new Float32Array(n * size);
  const plain = !(attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !attr.normalized;
  const src = attr.array as ArrayLike<number>;
  for (let i = 0; i < n; i++) {
    const j = index ? index.getX(i) : i;
    for (let k = 0; k < size; k++) out[i * size + k] = plain ? src[j * size + k] : attr.getComponent(j, k);
  }
  return out;
}

export class Collector<M extends string> {
  buckets = new Map<string, Bucket<M>>();
  constructor(readonly table: ModelTable) {}
  add(part: string, mat: M, geo: THREE.BufferGeometry, matrix?: THREE.Matrix4, out?: [number, number], jump?: number) {
    if (!this.table.parts[part]) throw new Error(`参数表里没有构件 ${part}`);
    const key = `${part}|${mat}|${out?.join(',') ?? ''}|${jump ?? ''}`;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { part, mat, out, jump, geos: [] }));
    // 2026-12-15（外部评估 8.4）：原来每块先整个复制成 BufferGeometry、连法线一起按矩阵转，合成后法线又整批重算，
    // 木塔要收上万块，慢处理器上光这一步就近 0.7 秒。现在只取位置、贴图坐标、顶点色三样，位置照
    // Vector3.applyMatrix4 的算法一个个转（结果逐位一样），合成时拼起来
    const index = geo.index;
    const pos = flat(geo.getAttribute('position'), index);
    if (matrix) {
      const e = matrix.elements;
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2];
        const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
        pos[i] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
        pos[i + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
        pos[i + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      }
    }
    const uvAttr = geo.getAttribute('uv');
    const colorAttr = geo.getAttribute('color');
    b.geos.push({
      pos,
      uv: uvAttr ? flat(uvAttr, index) : new Float32Array((pos.length / 3) * 2),
      color: colorAttr ? { array: flat(colorAttr, index), size: colorAttr.itemSize } : null,
      normal: !!geo.getAttribute('normal'),
    });
  }
  /** 合成网格：有的带顶点色、有的不带，合并前补齐成白色 */
  build(mats: Record<M, THREE.Material>): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const b of this.buckets.values()) {
      const geo = merge(b.geos);
      if (!geo) continue;
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mats[b.mat]);
      mesh.userData = b.jump ? { part: b.part, mat: b.mat, out: b.out, jump: b.jump } : { part: b.part, mat: b.mat, out: b.out };
      out.push(mesh);
    }
    return out;
  }
}

/**
 * 把一类构件的各块拼成一个几何体。照原来 mergeGeometries 的规矩：有的带顶点色、有的不带，不带的补白色；
 * 带不带法线、顶点色分量数不一致就合不了（原来这样的一类会被跳过，这里也跳过）
 */
function merge(pieces: Piece[]): THREE.BufferGeometry | null {
  if (!pieces.length) return null;
  const anyColor = pieces.some((p) => p.color);
  const colorSize = anyColor ? pieces.find((p) => p.color)!.color!.size : 0;
  if (pieces.some((p) => p.normal !== pieces[0].normal || (p.color && p.color.size !== colorSize))) return null;
  if (anyColor && colorSize !== 3 && pieces.some((p) => !p.color)) return null;
  const count = pieces.reduce((s, p) => s + p.pos.length / 3, 0);
  const pos = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const color = anyColor ? new Float32Array(count * colorSize) : null;
  let v = 0;
  for (const p of pieces) {
    pos.set(p.pos, v * 3);
    uv.set(p.uv, v * 2);
    if (color) {
      if (p.color) color.set(p.color.array, v * colorSize);
      else color.fill(1, v * 3, (v + p.pos.length / 3) * 3);
    }
    v += p.pos.length / 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (pieces[0].normal) geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (color) geo.setAttribute('color', new THREE.BufferAttribute(color, colorSize));
  return geo;
}

/** 一根直的方木：从 a 到 b；横向取水平方向，竖向和它垂直 */
export function beamMatrix(a: THREE.Vector3, b: THREE.Vector3) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  dir.normalize();
  let side = new THREE.Vector3().crossVectors(UP, dir);
  if (side.lengthSq() < 1e-6) side = new THREE.Vector3(1, 0, 0);
  side.normalize();
  const up = new THREE.Vector3().crossVectors(dir, side).normalize();
  const m4 = new THREE.Matrix4().makeBasis(side, up, dir);
  m4.setPosition(a.clone().add(b).multiplyScalar(0.5));
  return { m4, len };
}
export function boxBetween<M extends string>(c: Collector<M>, part: string, mat: M, a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, out?: [number, number]) {
  const { m4, len } = beamMatrix(a, b);
  if (len < 1e-3) return;
  c.add(part, mat, worldUV(new THREE.BoxGeometry(w, h, len), w, h, len), m4, out);
}
export function cylBetween<M extends string>(c: Collector<M>, part: string, mat: M, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const { m4, len } = beamMatrix(a, b);
  if (len < 1e-3) return;
  const g = new THREE.CylinderGeometry(r, r, len, 14, 1);
  g.rotateX(Math.PI / 2);
  c.add(part, mat, g, m4);
}
export function box<M extends string>(c: Collector<M>, part: string, mat: M, w: number, h: number, d: number, x: number, y: number, z: number, out?: [number, number]) {
  if (w <= 0 || h <= 0 || d <= 0) return;
  c.add(part, mat, worldUV(new THREE.BoxGeometry(w, h, d), w, h, d), new THREE.Matrix4().makeTranslation(x, y, z), out);
}

/** 挤出体的贴图坐标和形状同单位；换成米，木纹疏密才和别的构件一致 */
export function uvScale<T extends THREE.BufferGeometry>(g: T, k: number): T {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
  return g;
}

/** 斗：上面耳和平是方块，下面欹向内收 */
export function douGeo(a: number, b: number, ear: number, ping: number, qi: number) {
  const upper = new THREE.BoxGeometry(a, ear + ping, b);
  upper.translate(0, qi + (ear + ping) / 2, 0);
  const lower = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 0.74, qi, 4, 1);
  lower.rotateY(Math.PI / 4);
  lower.scale(a, 1, b);
  lower.translate(0, qi / 2, 0);
  return mergeGeometries([upper.toNonIndexed(), lower.toNonIndexed()])!;
}
/** 驼峰：下宽上窄，两肩卷成弧（长向沿 x） */
export function tuofengGeo(len: number, h: number, thick: number, unit: number) {
  const sh = new THREE.Shape();
  sh.moveTo(-len / 2, 0);
  sh.lineTo(len / 2, 0);
  sh.quadraticCurveTo(len / 2, h * 0.7, len * 0.18, h);
  sh.lineTo(-len * 0.18, h);
  sh.quadraticCurveTo(-len / 2, h * 0.7, -len / 2, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -thick / 2);
  return uvScale(g, unit);
}

/** 一串可重复的伪随机数（门板、墙砖的深浅） */
export function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 给每个网格一份自己的材质和按依据着色用的材质；返回拆开、着色、高亮三个操作 */
export function controls(
  table: ModelTable,
  layers: Record<Layer, THREE.Group>,
  meshes: (THREE.Mesh | THREE.InstancedMesh)[],
  spread: { up: number; out: number },
) {
  const basisMats = new Map<string, THREE.MeshStandardMaterial>();
  for (const mesh of meshes) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const own = (mesh.material as THREE.MeshStandardMaterial).clone();
    mesh.material = own;
    mesh.userData.material = own;
    const basis = table.parts[mesh.userData.part].basis;
    if (!basisMats.has(basis)) basisMats.set(basis, new THREE.MeshStandardMaterial({ color: BASIS_COLOR[basis], roughness: 0.85, side: THREE.DoubleSide }));
    mesh.userData.basisMaterial = basisMats.get(basis)!.clone();
  }
  return {
    explode(k: number) {
      LAYERS.forEach((name, i) => {
        const g = layers[name];
        if (name === '墙门窗') {
          // 墙门窗向外移，不占高度
          g.position.set(0, 0, 0);
          for (const mesh of g.children) {
            const out = mesh.userData.out as [number, number] | undefined;
            mesh.position.set((out?.[0] ?? 0) * spread.out * k, 0, (out?.[1] ?? 0) * spread.out * k);
          }
          return;
        }
        const order = i > LAYERS.indexOf('墙门窗') ? i - 1 : i;
        g.position.y = order * spread.up * stagger(k, order, LAYERS.length - 1);
      });
    },
    colorBy(m: 'material' | 'basis') {
      for (const mesh of meshes) mesh.material = m === 'basis' ? mesh.userData.basisMaterial : mesh.userData.material;
    },
  };
}

/**
 * 拆开时各层错开先后：上面的层先动（先揭屋顶，再一层层往下），每层自己缓进缓出。
 * k 是总的拆开程度 0–1，i 是这一层从下往上数第几层（0 起），n 是层数。k = 0 全合拢，k = 1 全拆开，
 * 中间上层总比下层走得多，层与层不会穿插。
 */
export function stagger(k: number, i: number, n: number, lag = 0.1) {
  const t = Math.min(1, Math.max(0, k * (1 + lag * (n - 1)) - lag * (n - 1 - i)));
  return t * t * (3 - 2 * t);
}

// 嵌在地图、建筑页里时和外面的页面共用一条主线程。scheduler.yield、消息通道让出来以后，浏览器常常接着跑下一段，
// 攒到一百毫秒才画一帧，外页滚动、镜头就一顿一顿。所以每帧做够一份就等外页画过一帧再接着做：
// 读者正在滚动外页时一份很小，每帧都赶得上；没在滚动时多做些，模型早点露出来。
// 等的是最外面那页的帧：嵌着的框在屏幕外时，自己的 requestAnimationFrame 不走
const waiting: (() => void)[] = [];
const channel = typeof window !== 'undefined' && window.top !== window ? new MessageChannel() : null;
if (channel) channel.port1.onmessage = () => waiting.shift()?.();
/** 这一帧里已经做了这么多毫秒，就等下一帧（runStepsSliced 一段约 8 毫秒） */
const SHARE_SCROLL = 6;
const SHARE_REST = 22;
let frameStart = 0;
let scrolledAt = -Infinity;
let scrollY0: number | undefined;
/** 外页这一阵有没有在滚动。每次让出时看一眼滚到哪了，不在外页上挂监听：嵌着的框撤掉以后，监听会把整座模型留在内存里 */
export function outerScrolling() {
  try {
    const y = window.top!.scrollY;
    if (scrollY0 !== undefined && y !== scrollY0) scrolledAt = performance.now();
    scrollY0 = y;
  } catch {
    /* 外页不是自己的网站，看不到，按没在滚动算 */
  }
  return performance.now() - scrolledAt < 300;
}
function outerFrame(cb: () => void) {
  try {
    window.top!.requestAnimationFrame(cb);
  } catch {
    requestAnimationFrame(cb);
  }
}

/** 让出主线程一下。独立打开的页面没在滚动时用 scheduler.yield（排在别的任务前面接着做），没有就退回 setTimeout */
export function yieldToMain(): Promise<void> {
  const scrolling = outerScrolling();
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  const soon = () => (s?.yield ? s.yield() : new Promise<void>((r) => setTimeout(r, 0)));
  if (channel || scrolling)
    return new Promise((r) => {
      const go = () => {
        if (!channel) return void soon().then(r);
        waiting.push(r);
        channel.port2.postMessage(0);
      };
      // 标签页在后台时没有帧可等，也没有画面要顾
      if (document.hidden || performance.now() - frameStart < (scrolling ? SHARE_SCROLL : SHARE_REST)) return go();
      let done = false;
      const next = () => {
        if (done) return;
        done = true;
        frameStart = performance.now();
        go();
      };
      outerFrame(next);
      // 等的时候切到了后台、外框不画：别卡在这里
      setTimeout(next, 100);
    });
  return soon();
}

/** 把分段的生成器一口气跑完 */
export function runSteps<T>(g: Generator<void, T, void>): T {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}
/** 把分段的生成器跑完，段与段之间让出主线程 */
export async function runStepsAsync<T>(g: Generator<void, T, void>): Promise<T> {
  let r = g.next();
  while (!r.done) {
    await yieldToMain();
    r = g.next();
  }
  return r.value;
}

/** 同上，做满约 ms 毫秒才让出一次。段很碎时用这个：没有 scheduler.yield 的浏览器每让一次要等四毫秒 */
export async function runStepsSliced<T>(g: Generator<void, T, void>, ms = 8): Promise<T> {
  let t0 = performance.now();
  let r = g.next();
  while (!r.done) {
    if (performance.now() - t0 >= ms) {
      await yieldToMain();
      t0 = performance.now();
    }
    r = g.next();
  }
  return r.value;
}

/** 模型对查看器公开的接口（南禅寺、佛光寺共用） */
export interface BuiltModel {
  group: THREE.Group;
  layers: Record<Layer, THREE.Group>;
  meshes: (THREE.Mesh | THREE.InstancedMesh)[];
  explode(k: number): void;
  colorBy(mode: 'material' | 'basis'): void;
  height: number;
  /** 按段拆、不按层拆的模型（木塔）：从下往上每段的名字，网格的 userData.tier 是第几段 */
  tiers?: string[];
}
