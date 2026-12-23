// 环境光遮蔽：檐下、斗拱缝、门洞里该暗的地方暗下去。
// 不用屏幕空间的 GTAO（筒瓦上出斑，见 AGENTS.md 铁律 11），用 Blender Cycles 按模型顶点提前烘好：
// npm run ao 导出每座模型的顶点交给 scripts/ao-cycles.py，结果存成 public/ao/<模型>.ao，模型页读进来。
// 只压天光、环境光（间接光），太阳直射和阴影不动。拆开、藏层、剖开时淡掉（遮蔽是按合拢的样子算的）。
// 文件头记着烘焙时模型顶点的指纹：模型改了没重烘，指纹对不上就不用，并在控制台报错（npm run smoke 会因此不通过）。
import * as THREE from 'three';

export const aoStrength = { value: 0 };

type AnyMesh = THREE.Mesh | THREE.InstancedMesh;

/** 大块面顶点太少，遮蔽出不了渐变：把边长超过 maxLen 米的三角形对半切，直到都不超过（所有顶点属性按中点插值） */
export function tessellate(geo: THREE.BufferGeometry, maxLen: number): THREE.BufferGeometry {
  const data = Object.keys(geo.attributes).map((n) => {
    const a = geo.getAttribute(n) as THREE.BufferAttribute;
    return { n, size: a.itemSize, arr: Array.from(a.array as ArrayLike<number>), norm: a.normalized, type: (a.array as Float32Array).constructor as Float32ArrayConstructor };
  });
  // 没有索引的（合并过的方块等）每个三角形自己三个顶点，照样切
  const idx = geo.index ? Array.from(geo.index.array) : Array.from({ length: geo.getAttribute('position').count }, (_, i) => i);
  const mid = new Map<string, number>();
  const P = data.find((d) => d.n === 'position')!;
  const len2 = (a: number, b: number) => {
    const dx = P.arr[a * 3] - P.arr[b * 3], dy = P.arr[a * 3 + 1] - P.arr[b * 3 + 1], dz = P.arr[a * 3 + 2] - P.arr[b * 3 + 2];
    return dx * dx + dy * dy + dz * dz;
  };
  const midOf = (a: number, b: number) => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    let m = mid.get(key);
    if (m === undefined) {
      m = P.arr.length / 3;
      for (const d of data) for (let k = 0; k < d.size; k++) d.arr.push((d.arr[a * d.size + k] + d.arr[b * d.size + k]) / 2);
      mid.set(key, m);
    }
    return m;
  };
  const L2 = maxLen * maxLen;
  const out: number[] = [];
  const stack: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    stack.push(idx[t], idx[t + 1], idx[t + 2]);
    while (stack.length) {
      const c = stack.pop()!, b = stack.pop()!, a = stack.pop()!;
      const ab = len2(a, b), bc = len2(b, c), ca = len2(c, a);
      const m = Math.max(ab, bc, ca);
      if (m <= L2) {
        out.push(a, b, c);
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
  if (out.length === idx.length) return geo;
  const g = new THREE.BufferGeometry();
  for (const d of data) g.setAttribute(d.n, new THREE.BufferAttribute(new d.type(d.arr), d.size, d.norm));
  g.setIndex(out);
  for (const gr of geo.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  return g;
}

/** 大块面细分：模型加进场景前调一次，烘焙和读回用的是同一套顶点 */
export function prepare(meshes: AnyMesh[]) {
  for (const m of meshes) if (!(m instanceof THREE.InstancedMesh)) m.geometry = tessellate(m.geometry, 0.4);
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
export function fingerprint(meshes: AnyMesh[]) {
  let h = 0x811c9dc5;
  const mix = (x: number) => {
    h = Math.imul(h ^ (x | 0), 0x01000193);
  };
  for (const m of meshes) mix(countOf(m));
  eachPoint(meshes, (_m, p) => {
    mix(Math.round(p.x * 100));
    mix(Math.round(p.y * 100));
    mix(Math.round(p.z * 100));
  });
  return h >>> 0;
}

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

/** 读烘好的文件：gzip 压过（GitHub Pages 不压二进制文件，这里自己解）；里面头 16 字节（标记、版本 2、指纹、个数），
 *  后面每个数一字节（0–63 → 0–1）。对不上返回 null */
export async function loadAo(url: string, meshes: AnyMesh[]) {
  const r = await fetch(url);
  if (!r.ok || !r.body) return null;
  let buf = await r.arrayBuffer();
  const sig = new Uint8Array(buf, 0, 2);
  // 有的服务器自己按 gzip 发、浏览器已经解开了：看开头两字节再决定解不解
  if (sig[0] === 0x1f && sig[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const head = new DataView(buf, 0, 16);
  if (head.getUint32(0, true) !== MAGIC || head.getUint32(4, true) !== 2) return null;
  const want = meshes.reduce((s, m) => s + countOf(m), 0);
  const hash = fingerprint(meshes);
  if (head.getUint32(8, true) !== hash || head.getUint32(12, true) !== want) {
    console.error(`[ao] ${url} 和现在的模型对不上（模型改过没重新烘焙），先不用遮蔽。跑 npm run ao 重烘`);
    return null;
  }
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
