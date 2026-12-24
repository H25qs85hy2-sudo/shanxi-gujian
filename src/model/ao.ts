// 环境光遮蔽：檐下、斗拱缝、门洞里该暗的地方暗下去。
// 不用屏幕空间的 GTAO（筒瓦上出斑，见 AGENTS.md 铁律 11），用 Blender Cycles 按模型顶点提前烘好：
// npm run ao 导出每座模型的顶点交给 scripts/ao-cycles.py，结果存成 public/ao/<模型>.ao，模型页读进来。
// 只压天光、环境光（间接光），太阳直射和阴影不动。拆开、藏层、剖开时淡掉（遮蔽是按合拢的样子算的）。
// 文件头记着烘焙时模型顶点的指纹：模型改了没重烘，指纹对不上就不用，并在控制台报错（npm run smoke 会因此不通过）。
import * as THREE from 'three';
import { runSteps, runStepsSliced } from './kit';

export const aoStrength = { value: 0 };

type AnyMesh = THREE.Mesh | THREE.InstancedMesh;

/** 会自己长大的数组（定型数组，比普通数组省得多） */
class Grow<A extends Float64Array | Uint32Array> {
  n = 0;
  constructor(public a: A) {}
  /** 保证还放得下 k 个 */
  room(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = new (this.a.constructor as new (n: number) => A)(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a);
    this.a = b;
  }
}

/** 棱（两个顶点序号）→ 中点序号的哈希表。用字符串拼键的 Map 在木塔上要占住主线程近一秒 */
class EdgeMap {
  private cap = 1024;
  private a = new Int32Array(this.cap).fill(-1);
  private b = new Int32Array(this.cap);
  private v = new Int32Array(this.cap);
  private n = 0;
  private slot(a: number, b: number) {
    let i = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> 0;
    i = (i ^ (i >>> 15)) & (this.cap - 1);
    while (this.a[i] !== -1 && (this.a[i] !== a || this.b[i] !== b)) i = (i + 1) & (this.cap - 1);
    return i;
  }
  /** 有就给出中点序号；没有就记下 next，返回 -1 */
  take(p: number, q: number, next: number) {
    const a = Math.min(p, q), b = Math.max(p, q);
    const i = this.slot(a, b);
    if (this.a[i] !== -1) return this.v[i];
    this.a[i] = a;
    this.b[i] = b;
    this.v[i] = next;
    if (++this.n * 2 > this.cap) this.grow();
    return -1;
  }
  private grow() {
    const { a, b, v, cap } = this;
    this.cap = cap * 2;
    this.a = new Int32Array(this.cap).fill(-1);
    this.b = new Int32Array(this.cap);
    this.v = new Int32Array(this.cap);
    for (let i = 0; i < cap; i++) {
      if (a[i] === -1) continue;
      const k = this.slot(a[i], b[i]);
      this.a[k] = a[i];
      this.b[k] = b[i];
      this.v[k] = v[i];
    }
  }
}

/**
 * 大块面顶点太少，遮蔽出不了渐变：把边长超过 maxLen 米的三角形对半切，直到都不超过（所有顶点属性按中点插值）。
 * 切出来的顶点顺序、数值和烘好的 public/ao/*.ao 一一对应：改快可以，切的先后、中点的精度（双精度算、最后才存成单精度）不能变，不然要全部重烘。
 * 每个中点的两头记在 userData.pairs 里，解遮蔽数据（unpackSteps）时要用，解完就删
 */
export function tessellate(geo: THREE.BufferGeometry, maxLen: number): THREE.BufferGeometry {
  const L2 = maxLen * maxLen;
  // 没有索引的（合并过的方块等）每个三角形自己三个顶点，照样切
  const idx: ArrayLike<number> = geo.index ? geo.index.array : Uint32Array.from({ length: geo.getAttribute('position').count }, (_, i) => i);
  const data = Object.keys(geo.attributes).map((n) => {
    const a = geo.getAttribute(n) as THREE.BufferAttribute;
    return { n, size: a.itemSize, src: a, buf: null as unknown as Grow<Float64Array> };
  });
  const P = data.find((d) => d.n === 'position')!;
  let pos: ArrayLike<number> = P.src.array;
  const len2 = (a: number, b: number) => {
    const dx = pos[a * 3] - pos[b * 3], dy = pos[a * 3 + 1] - pos[b * 3 + 1], dz = pos[a * 3 + 2] - pos[b * 3 + 2];
    return dx * dx + dy * dy + dz * dz;
  };
  // 多数小构件一刀都不用切：先看一遍，不用切的原样还回去
  let need = false;
  for (let t = 0; t < idx.length && !need; t += 3) need = !(Math.max(len2(idx[t], idx[t + 1]), len2(idx[t + 1], idx[t + 2]), len2(idx[t + 2], idx[t])) <= L2);
  if (!need) return geo;

  for (const d of data) {
    d.buf = new Grow(new Float64Array(d.src.array.length * 2));
    d.buf.a.set(d.src.array);
    d.buf.n = d.src.array.length;
  }
  pos = P.buf.a;
  let count = P.buf.n / 3;
  const mid = new EdgeMap();
  const ends = new Grow(new Uint32Array(1024));
  const midOf = (a: number, b: number) => {
    const had = mid.take(a, b, count);
    if (had !== -1) return had;
    for (const d of data) {
      const { size, buf } = d;
      buf.room(size);
      const { a: arr } = buf;
      for (let k = 0; k < size; k++) arr[buf.n++] = (arr[a * size + k] + arr[b * size + k]) / 2;
    }
    pos = P.buf.a;
    ends.room(2);
    ends.a[ends.n++] = a;
    ends.a[ends.n++] = b;
    return count++;
  };
  const out = new Grow(new Uint32Array(idx.length * 2));
  const stack: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    stack.push(idx[t], idx[t + 1], idx[t + 2]);
    while (stack.length) {
      const c = stack.pop()!, b = stack.pop()!, a = stack.pop()!;
      const ab = len2(a, b), bc = len2(b, c), ca = len2(c, a);
      const m = Math.max(ab, bc, ca);
      if (m <= L2) {
        out.room(3);
        out.a[out.n++] = a;
        out.a[out.n++] = b;
        out.a[out.n++] = c;
        continue;
      }
      // 切最长的边，保持朝向
      if (m === ab) {
        const d = midOf(a, b);
        stack.push(a, d, c, d, b, c);
      } else if (m === bc) {
        const d = midOf(b, c);
        stack.push(a, b, d, a, d, c);
      } else {
        const d = midOf(c, a);
        stack.push(a, b, d, d, b, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  // 中点都在原来的面上，外接球不变，不用拿切细后的几百万个点再算
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  g.boundingSphere = geo.boundingSphere!.clone();
  g.userData.base = P.src.count; // 前这么多个是原来的顶点，后面的都是中点
  g.userData.pairs = ends.a.subarray(0, ends.n);
  for (const { n, size, src, buf } of data) {
    const Type = (src.array as Float32Array).constructor as Float32ArrayConstructor;
    g.setAttribute(n, new THREE.BufferAttribute(new Type(buf.a.subarray(0, buf.n)), size, src.normalized));
  }
  const last = out.a.subarray(0, out.n);
  g.setIndex(new THREE.BufferAttribute(count > 65535 ? last.slice() : new Uint16Array(last), 1));
  for (const gr of geo.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  return g;
}

/** 大块面细分，再算出指纹（一个网格一段）。模型加进场景前做一次，烘焙和读回用的是同一套顶点 */
export function* prepareSteps(meshes: AnyMesh[]): Generator<void, number, void> {
  for (const m of meshes) {
    if (!(m instanceof THREE.InstancedMesh)) m.geometry = tessellate(m.geometry, 0.4);
    yield;
  }
  return yield* fingerprintSteps(meshes);
}

/** 每个网格要几个数：普通网格每个顶点一个；成批的（椽子）每根两个，局部 z = -0.5、+0.5 两头，中间插值 */
const countOf = (m: AnyMesh) => (m instanceof THREE.InstancedMesh ? m.count * 2 : m.geometry.getAttribute('position').count);

/** 逐点走一遍世界坐标（成批的逐根逐顶点） */
function eachPoint(meshes: AnyMesh[], fn: (mesh: AnyMesh, p: THREE.Vector3, local: THREE.Vector3, n: THREE.Vector3 | null, inst: number) => void, normals = false) {
  const v = new THREE.Vector3();
  const lv = new THREE.Vector3();
  const nv = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const m4 = new THREE.Matrix4();
  const mi = new THREE.Matrix4();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position');
    const nor = mesh.geometry.getAttribute('normal');
    const n = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
    for (let i = 0; i < n; i++) {
      if (mesh instanceof THREE.InstancedMesh) {
        mesh.getMatrixAt(i, mi);
        m4.multiplyMatrices(mesh.matrixWorld, mi);
      } else m4.copy(mesh.matrixWorld);
      if (normals) nm.getNormalMatrix(m4);
      for (let j = 0; j < pos.count; j++) {
        lv.fromBufferAttribute(pos, j);
        v.copy(lv).applyMatrix4(m4);
        fn(mesh, v, lv, normals ? nv.fromBufferAttribute(nor, j).applyMatrix3(nm).normalize() : null, i);
      }
    }
  }
}

/** 顶点指纹：世界坐标取到厘米，连同各网格的数目做 FNV-1a。模型改动小于一厘米的不算改 */
function* fingerprintSteps(meshes: AnyMesh[]): Generator<void, number, void> {
  let h = 0x811c9dc5;
  const mix = (x: number) => {
    h = Math.imul(h ^ (x | 0), 0x01000193);
  };
  for (const m of meshes) mix(countOf(m));
  const v = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position');
    const inst = mesh instanceof THREE.InstancedMesh ? mesh : null;
    for (let i = 0; i < (inst ? inst.count : 1); i++) {
      if (inst) {
        inst.getMatrixAt(i, m4);
        m4.premultiply(mesh.matrixWorld);
      } else m4.copy(mesh.matrixWorld);
      for (let j = 0; j < pos.count; j++) {
        v.fromBufferAttribute(pos, j).applyMatrix4(m4);
        mix(Math.round(v.x * 100));
        mix(Math.round(v.y * 100));
        mix(Math.round(v.z * 100));
      }
    }
    yield;
  }
  return h >>> 0;
}
export const fingerprint = (meshes: AnyMesh[]) => runSteps(fingerprintSteps(meshes));

/** 给 scripts/ao-cycles.py 的：每个网格世界坐标下的顶点、法线（float32）、三角形（uint32）、成批的每点在哪一头（uint8），
 *  都转成 base64 一个个网格取（佛光寺两百多万个点，一次整个传出去页面会崩） */
export function exportForBake(meshes: AnyMesh[]) {
  const b64 = (a: ArrayBufferView) => {
    const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    let s = '';
    for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000));
    return btoa(s);
  };
  const out = meshes.map((m) => {
    const inst = m instanceof THREE.InstancedMesh;
    const g = m.geometry;
    const vc = g.getAttribute('position').count;
    const total = vc * (inst ? m.count : 1);
    return {
      part: String(m.userData.part ?? ''),
      // 瓦有照片贴图，望板、封边是素色：烘焙时补“埋住的点”只管瓦
      tile: !!((m.userData.material ?? m.material) as THREE.MeshStandardMaterial).map,
      // 底瓦那一层（各模型的材质名都叫 tile）
      sheet: m.userData.mat === 'tile',
      inst,
      count: inst ? m.count : 1,
      vc,
      idx: new Uint32Array(g.index ? g.index.array : Array.from({ length: vc }, (_, i) => i)),
      p: new Float32Array(total * 3),
      n: new Float32Array(total * 3),
      end: inst ? new Uint8Array(total) : null,
      k: 0,
    };
  });
  const at = new Map(meshes.map((m, i) => [m, out[i]]));
  eachPoint(
    meshes,
    (mesh, p, local, n) => {
      const o = at.get(mesh)!;
      p.toArray(o.p, o.k * 3);
      n!.toArray(o.n, o.k * 3);
      if (o.end) o.end[o.k] = local.z >= 0 ? 1 : 0;
      o.k++;
    },
    true,
  );
  return {
    hash: fingerprint(meshes),
    count: out.length,
    mesh: (i: number) => {
      const o = out[i];
      return { part: o.part, tile: o.tile, sheet: o.sheet, inst: o.inst, count: o.count, vc: o.vc, idx: b64(o.idx), p: b64(o.p), n: b64(o.n), end: o.end ? b64(o.end) : null };
    },
  };
}

const MAGIC = 0x4f41_4a47; // 'GJAO'

// ---------- 压小（版本 3） ----------
// 每个顶点照实记一字节，压过以后木塔还有 1.8 MB，多半是烘焙留下的细小噪声。换一种写法，小到三成：
// 原来的顶点只记和前一个的差，切出来的中点只记和两头平均的差。
// 木头、瓦、砖有纹理盖着，差得不多的记 0、其余按步长取整；白墙、红墙、门板、佛像这些平整的面照实记，误差稍大就看得出一块块斑
const FINE = [1, 0, 1];
const COARSE = [5, 4, 5];
/** [原顶点的步长, 中点差多少以内记 0, 中点的步长]，单位是六十四分之一 */
function stepOf(m: AnyMesh) {
  const mat = (m.userData.material ?? m.material) as THREE.MeshStandardMaterial;
  if (/^(rough_wood|grey_roof_tiles|brick_)/.test(mat.map?.userData.photo ?? '')) return COARSE;
  // 瓦当、滴水、门钉这些没贴照片的小东西
  return /^(wa[A-Z]|nail|hollow|under|glaze)/.test(String(m.userData.mat ?? '')) ? COARSE : FINE;
}
const clamp63 = (v: number) => (v < 0 ? 0 : v > 63 ? 63 : v);
const baseOf = (m: AnyMesh) => (m.geometry.userData.pairs ? (m.geometry.userData.base as number) : countOf(m));

/** 压小（npm run ao 用）：先是每个网格两个步长，再是各网格的原顶点，最后是各网格的中点 */
export function packAo(meshes: AnyMesh[], vals: Map<AnyMesh, Float32Array>) {
  const total = meshes.reduce((s, m) => s + countOf(m), 0);
  const steps = new Uint8Array(meshes.length * 2);
  const base = new Int8Array(total);
  const mids = new Int8Array(total);
  let nb = 0, nm = 0;
  meshes.forEach((m, k) => {
    const v = vals.get(m)!;
    const [sb, skip, sm] = stepOf(m);
    steps.set([sb, sm], k * 2);
    const n = countOf(m), b = baseOf(m);
    const pairs = m.geometry.userData.pairs as Uint32Array;
    // 照解开后的数往下推，误差不会一路攒起来
    const r = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const at = i < b ? (i ? r[i - 1] : 40) : (r[pairs[(i - b) * 2]] + r[pairs[(i - b) * 2 + 1]] + 1) >> 1;
      const d = Math.round(v[i] * 63) - at;
      const q = i >= b && Math.abs(d) <= skip ? 0 : Math.round(d / (i < b ? sb : sm));
      if (i < b) base[nb++] = q;
      else mids[nm++] = q;
      r[i] = clamp63(at + q * (i < b ? sb : sm));
    }
  });
  const out = new Uint8Array(steps.length + total);
  out.set(steps);
  out.set(new Uint8Array(base.buffer, 0, nb), steps.length);
  out.set(new Uint8Array(mids.buffer, 0, nm), steps.length + nb);
  return out;
}

/** 解开，一个网格一段 */
function* unpackSteps(data: Uint8Array, meshes: AnyMesh[]): Generator<void, Map<AnyMesh, Float32Array>, void> {
  const res = new Map<AnyMesh, Float32Array>();
  const q = new Int8Array(data.buffer, data.byteOffset + meshes.length * 2);
  let ib = 0;
  let im = meshes.reduce((s, m) => s + baseOf(m), 0);
  for (let k = 0; k < meshes.length; k++) {
    const m = meshes[k];
    const sb = data[k * 2], sm = data[k * 2 + 1];
    const n = countOf(m), b = baseOf(m);
    const pairs = m.geometry.userData.pairs as Uint32Array;
    const r = new Uint8Array(n);
    let at = 40;
    for (let i = 0; i < b; i++) r[i] = at = clamp63(at + q[ib++] * sb);
    for (let i = b, j = 0; i < n; i++) r[i] = clamp63(((r[pairs[j++]] + r[pairs[j++]] + 1) >> 1) + q[im++] * sm);
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = r[i] / 63;
    res.set(m, a);
    delete m.geometry.userData.pairs;
    yield;
  }
  return res;
}

/** 读烘好的文件：gzip 压过（GitHub Pages 不压二进制文件，这里自己解）；里面头 16 字节（标记、版本、指纹、个数），
 *  后面是 packAo 写的（版本 3），或者每个数一字节、0–63 → 0–1（版本 2，scripts/ao-cycles.py 刚烘出来的）。
 *  hash 是 prepareSteps 算出的指纹。对不上返回 null */
export async function loadAo(url: string, meshes: AnyMesh[], hash: number) {
  const r = await fetch(url);
  if (!r.ok || !r.body) return null;
  let buf = await r.arrayBuffer();
  const sig = new Uint8Array(buf, 0, 2);
  // 有的服务器自己按 gzip 发、浏览器已经解开了：看开头两字节再决定解不解
  if (sig[0] === 0x1f && sig[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const head = new DataView(buf, 0, 16);
  const version = head.getUint32(4, true);
  if (head.getUint32(0, true) !== MAGIC || (version !== 2 && version !== 3)) return null;
  const want = meshes.reduce((s, m) => s + countOf(m), 0);
  if (head.getUint32(8, true) !== hash || head.getUint32(12, true) !== want) {
    console.error(`[ao] ${url} 和现在的模型对不上（模型改过没重新烘焙），先不用遮蔽。跑 npm run ao 重烘`);
    return null;
  }
  if (version === 3) return runStepsSliced(unpackSteps(new Uint8Array(buf, 16), meshes));
  const bytes = new Uint8Array(buf, 16, want);
  const res = new Map<AnyMesh, Float32Array>();
  let o = 0;
  for (const m of meshes) {
    const n = countOf(m);
    const a = new Float32Array(n);
    for (let k = 0; k < n; k++) a[k] = bytes[o + k] / 63;
    res.set(m, a);
    o += n;
  }
  return res;
}

const aoOwner = new WeakMap<THREE.BufferGeometry, AnyMesh>();

/** 把数挂到网格上，材质里只压间接光 */
export function applyAo(meshes: AnyMesh[], vals: Map<AnyMesh, Float32Array>) {
  for (const mesh of meshes) {
    const a = vals.get(mesh);
    if (!a) continue;
    const inst = mesh instanceof THREE.InstancedMesh;
    // 几个网格共用一份几何体时，各自拿一份，免得后挂的数盖掉先挂的
    const owner = aoOwner.get(mesh.geometry);
    if (owner && owner !== mesh) mesh.geometry = mesh.geometry.clone();
    aoOwner.set(mesh.geometry, mesh);
    if (inst) mesh.geometry.setAttribute('aoI', new THREE.InstancedBufferAttribute(a, 2));
    else mesh.geometry.setAttribute('aoV', new THREE.BufferAttribute(a, 1));
    const mat = (mesh.userData.material ?? mesh.material) as THREE.MeshStandardMaterial;
    // 同一个材质可能几个网格共用（成批的、普通的也可能共用：着色器里按 USE_INSTANCING 分开），只改一次
    if (mat.userData.ao) continue;
    mat.userData.ao = true;
    const prev = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey.bind(mat);
    mat.onBeforeCompile = (shader, renderer) => {
      prev.call(mat, shader, renderer);
      shader.uniforms.aoStrength = aoStrength;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n#ifdef USE_INSTANCING\nattribute vec2 aoI;\n#else\nattribute float aoV;\n#endif\nvarying float vAoV;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvAoV = mix(aoI.x, aoI.y, clamp(position.z + 0.5, 0.0, 1.0));\n#else\nvAoV = aoV;\n#endif');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float aoStrength;\nvarying float vAoV;')
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
          float aoX = mix(1.0, clamp(vAoV, 0.0, 1.0), aoStrength);
          reflectedLight.indirectDiffuse *= aoX;
          reflectedLight.indirectSpecular *= aoX;`,
        );
    };
    mat.customProgramCacheKey = () => `${prevKey()}|ao`;
    mat.needsUpdate = true;
  }
}
