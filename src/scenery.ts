import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { runSteps, runStepsSliced } from './model/kit';
import { photo } from './roof/textures';
import { NOISE } from './model/weathering';

/**
 * 环境：天空、院子、柏树和槐树、远处一圈树带和几层远山。
 * 只是为了让建筑不孤零零地立在空地上，不对应任何真实的寺院布局。
 * 2026-12-16（外部评估 6.1“远山和树木过于简化”）：树冠从一团团平面多面体改成合并的软团、自带明暗；
 * 远山从三条纯色剪影改成四层，底部融进地平线的雾气、坡面有一点明暗；院子和土地加了成片深浅，院子边缘渐渐变成土。
 */

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 天空：晴天，高处蓝、近地平线发白，飘着几片薄云。
 * 画成一张全景图，既当背景，也用来给场景提供环境光，
 * 这样背光面会带一点天空的蓝，受光面带一点暖色。
 */
/** 三种天色：上午（默认）、清晨、黄昏。每组是从天顶到地面的渐变色标和云的颜色 */
export const SKIES = {
  morning: { stops: ['#5f8fc4', '#8fb4d9', '#c9dbe6', '#e4e6df', '#b9b2a2', '#8f8778'], cloud: 'rgba(255, 255, 255, 0.13)' },
  dawn: { stops: ['#6a82ae', '#a3b3cf', '#e6cbb6', '#f1dac2', '#b8aa96', '#8b8173'], cloud: 'rgba(255, 238, 222, 0.16)' },
  dusk: { stops: ['#3f4f7b', '#7c7ea3', '#dea482', '#efc197', '#a69481', '#7b6e61'], cloud: 'rgba(255, 212, 182, 0.18)' },
};

export function skyTexture(tone: keyof typeof SKIES = 'morning'): THREE.Texture {
  const { stops, cloud } = SKIES[tone];
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  [0, 0.3, 0.46, 0.5, 0.52, 1].forEach((at, i) => sky.addColorStop(at, stops[i]));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 云：一团团很淡的白，越靠近地平线越扁
  const rand = seeded(11);
  for (let c = 0; c < 26; c++) {
    const cx = rand() * w;
    const cy = h * (0.12 + rand() * 0.33);
    const flat = 0.25 + (1 - cy / (h * 0.5)) * 0.35;
    const size = 50 + rand() * 120;
    for (let i = 0; i < 26; i++) {
      const x = cx + (rand() - 0.5) * size * 3.2;
      const y = cy + (rand() - 0.5) * size * flat;
      const r = size * (0.3 + rand() * 0.5);
      // 图的左右两头在天上是接着的：越过一头的云，在另一头接着画，不然天上有一条竖缝
      for (const at of [x, x - w, x + w]) {
        if (at + r <= 0 || at - r >= w) continue;
        const puff = ctx.createRadialGradient(at, y, 0, at, y, r);
        puff.addColorStop(0, cloud);
        puff.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = puff;
        ctx.save();
        ctx.translate(at, y);
        ctx.scale(1, flat + 0.2);
        ctx.translate(-at, -y);
        ctx.beginPath();
        ctx.arc(at, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

/** 一团树冠：细分的二十面体按位置起伏，法线平滑；顶点色下暗上亮（树冠里面和底下见不到天） */
function lump(r: number, rand: () => number, color: THREE.Color): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, 3);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const ph = [rand() * 9, rand() * 9, rand() * 9];
  const cols: number[] = [];
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    const bump = 1 + 0.16 * Math.sin(n.x * 5 + ph[0]) * Math.sin(n.y * 4 + ph[1]) + 0.1 * Math.sin(n.z * 7 + ph[2]) * Math.sin(n.x * 6);
    v.multiplyScalar(bump);
    pos.setXYZ(i, v.x, v.y, v.z);
    const up = THREE.MathUtils.smoothstep(n.y, -0.9, 0.9);
    c.copy(color).multiplyScalar(0.55 + 0.55 * up + (rand() - 0.5) * 0.08);
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * 细高的树冠（杨树、柏树；高 2、最粗处半径约 1，原点在中间）：下圆上收、顶上是圆的，表面鼓出一簇簇枝叶，rough 是鼓得多厉害。
 * 细分的球按高度定粗细，不能拿 lump 拉长来用：拉长的多面体上下是尖的，边上看得出折角。
 */
function spire(rand: () => number, color: THREE.Color, rough = 1): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 5);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const ph = [rand() * 9, rand() * 9, rand() * 9];
  const cols: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    // 下三分之一最粗，往上慢慢收；两头仍是圆的（球面本身在两头收到零）
    const taper = 1.02 - 0.3 * THREE.MathUtils.smoothstep(y, -0.4, 1);
    const tuft = rough * (0.13 * Math.sin(a * 3 + y * 5 + ph[0]) * Math.sin(y * 7 + ph[1]) + 0.07 * Math.sin(a * 5 - y * 11 + ph[2]));
    const k = taper * (1 + tuft);
    pos.setXYZ(i, x * k, y * (1 + tuft * 0.25), z * k);
    c.copy(color).multiplyScalar(0.62 + 0.42 * THREE.MathUtils.smoothstep(y, -0.9, 0.9) + (tuft / rough) * 1.1);
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

const crownMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
const barkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2e, roughness: 1 });

/** 柏树：细高，主冠一整股，旁边再出两股矮的，轮廓不对称 */
function cypress(rand: () => number): THREE.Group {
  const tree = new THREE.Group();
  const height = 9 + rand() * 6;
  const trunkH = height * 0.4;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.32, trunkH * 1.5, 8), barkMat);
  trunk.position.y = (trunkH * 1.5) / 2;
  trunk.rotation.z = (rand() - 0.5) * 0.1;
  trunk.castShadow = true;
  tree.add(trunk);
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const low = trunkH * 0.6;
  const turn = rand() * Math.PI * 2;
  for (let i = 0; i < 3; i++) {
    const green = new THREE.Color(0x40563a).offsetHSL((rand() - 0.5) * 0.02, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.04);
    const g = spire(rand, green, 1.5);
    // 第一股是主冠，到顶；另两股到六七成高，往两边偏
    const top = i ? low + (height - low) * (0.52 + rand() * 0.2) : height;
    const r = i ? 0.8 + rand() * 0.3 : 1.15 + rand() * 0.35;
    const a = turn + i * 2.4;
    const out = i ? 0.75 : 0;
    const lean = i ? 0.1 : 0;
    m.compose(
      new THREE.Vector3(Math.cos(a) * out, (low + top) / 2, Math.sin(a) * out),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * lean, rand() * Math.PI, -Math.cos(a) * lean)),
      new THREE.Vector3(r, (top - low) / 2, r),
    );
    g.applyMatrix4(m);
    parts.push(g);
  }
  const crown = new THREE.Mesh(mergeGeometries(parts), crownMat);
  crown.castShadow = true;
  crown.receiveShadow = true;
  tree.add(crown);
  return tree;
}

/** 槐树：树干分两三股，树冠宽、圆，比柏树黄绿一些 */
function scholarTree(rand: () => number): THREE.Group {
  const tree = new THREE.Group();
  const height = 8 + rand() * 4;
  const trunkH = height * 0.42;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, trunkH, 8), barkMat);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  tree.add(trunk);
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const branches = 2 + Math.floor(rand() * 2);
  for (let b = 0; b < branches; b++) {
    const a = (b / branches) * Math.PI * 2 + rand();
    const len = height * 0.32;
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, len, 6), barkMat);
    br.position.set(Math.cos(a) * len * 0.3, trunkH + len * 0.35, Math.sin(a) * len * 0.3);
    br.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
    br.castShadow = true;
    tree.add(br);
  }
  const R = height * 0.36;
  const clumps = 9;
  for (let i = 0; i < clumps; i++) {
    const a = rand() * Math.PI * 2;
    const rr = i === 0 ? 0 : R * (0.45 + rand() * 0.45);
    const y = trunkH + R * 0.75 + (i === 0 ? R * 0.25 : (rand() - 0.3) * R * 0.6);
    const green = new THREE.Color(0x56683c).offsetHSL((rand() - 0.5) * 0.04, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.06);
    const g = lump(R * (0.5 + rand() * 0.25), rand, green);
    m.compose(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr), new THREE.Quaternion(), new THREE.Vector3(1, 0.7 + rand() * 0.2, 1));
    g.applyMatrix4(m);
    parts.push(g);
  }
  const crown = new THREE.Mesh(mergeGeometries(parts), crownMat);
  crown.castShadow = true;
  crown.receiveShadow = true;
  tree.add(crown);
  return tree;
}

/** 远处一圈树带（村边、田埂上成排的杨树），一百多米外，一次画完、不投影；雾会把它们推远 */
function treeBelt(rand: () => number): THREE.InstancedMesh {
  const geo = spire(rand, new THREE.Color(0x3c4a33));
  const spots: { x: number; z: number; s: number; c: THREE.Color }[] = [];
  for (let cl = 0; cl < 34; cl++) {
    const a = rand() * Math.PI * 2;
    const r = 135 + rand() * 75;
    const n = 6 + Math.floor(rand() * 12);
    const len = 8 + rand() * 26;
    for (let i = 0; i < n; i++) {
      const t = (rand() - 0.5) * len;
      const rr = r + (rand() - 0.5) * 6;
      const aa = a + t / rr;
      spots.push({
        x: Math.cos(aa) * rr,
        z: Math.sin(aa) * rr,
        s: 1.8 + rand() * 1.8,
        c: new THREE.Color(1, 1, 1).offsetHSL((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.12),
      });
    }
  }
  // 镜头退到这圈树外面时（木塔拆开、手机竖屏看大殿），镜头和建筑之间的几丛会挡在前面：越往外退，这几丛越缩，直到不见
  const mat = crownMat.clone();
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec2 beltAt = instanceMatrix[3].xz;
      transformed *= 1.0 - smoothstep(0.3, 0.55, dot(normalize(beltAt), normalize(cameraPosition.xz + 1e-4))) * smoothstep(105.0, 130.0, length(cameraPosition.xz));`,
    );
  };
  mat.customProgramCacheKey = () => 'tree-belt';
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => {
    // 杨树：树冠细高，直接落到地上（一百多米外看不见树干，离开地面就像飘着）
    const tall = 2.6 + rand() * 1.4;
    m.compose(new THREE.Vector3(p.x, p.s * tall * 0.98, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6), new THREE.Vector3(p.s * 0.7, p.s * tall, p.s * 0.7));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, p.c);
  });
  mesh.frustumCulled = false;
  return mesh;
}

/** 绕一圈的一维噪声（首尾接得上）：几层随机数平滑插值叠起来，高处几层取尖顶 */
function ridgeNoise(rand: () => number) {
  const octaves = [5, 11, 23, 47, 97, 190].map((n, o) => ({ n, amp: 0.5 / 2 ** (o * 0.85), v: Array.from({ length: n }, () => rand()), ridged: o >= 2 }));
  return (t: number) => {
    let h = 0;
    for (const { n, amp, v, ridged } of octaves) {
      const x = t * n;
      const i = Math.floor(x);
      const f = x - i;
      const e = f * f * (3 - 2 * f);
      let y = v[((i % n) + n) % n] * (1 - e) + v[(i + 1) % n] * e;
      if (ridged) y = 1 - Math.abs(y * 2 - 1);
      h += y * amp;
    }
    return h;
  };
}

/** 一圈远山：山脚融进地平线的雾气，坡面迎着太阳的一侧亮一点。越远越淡、越偏蓝 */
function hills(radius: number, base: number, amplitude: number, color: number, haze: number, seed: number): THREE.Mesh {
  const rand = seeded(seed);
  const noise = ridgeNoise(rand);
  const n = 720;
  const top = new THREE.Color(color);
  const fog = new THREE.Color(haze);
  const hAt = (i: number) => base + amplitude * noise(i / n);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const h = hAt(i);
    const slope = (hAt(i + 1) - hAt(i - 1)) / ((4 * Math.PI * radius) / n);
    // 太阳在东南上方：顺时针一侧的坡亮、另一侧暗
    const lit = 1 + 0.14 * Math.tanh(slope * 3) * Math.sin(a + 0.8);
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    pos.push(x, -1, z, x, h * 0.3, z, x, h, z);
    c.copy(fog);
    col.push(c.r, c.g, c.b);
    c.copy(top).multiplyScalar(lit).lerp(fog, 0.22);
    col.push(c.r, c.g, c.b);
    c.copy(top).multiplyScalar(lit);
    col.push(c.r, c.g, c.b);
    if (i < n) {
      const p = i * 3;
      idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3, p + 1, p + 2, p + 4, p + 2, p + 5, p + 4);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geometry.setIndex(idx);
  // 只画朝里的一面：手机上拆开木塔，镜头要退到两百多米、到了山圈外面，近处这一段山不画，不然把塔的下半截挡住
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
}

/** 地面成片的深浅：院子的砖地有旧有新、边上渐渐变成土；土地有几块偏绿的草 */
function groundPatch(mat: THREE.MeshStandardMaterial, kind: 'yard' | 'earth', yard?: { x: number; z0: number; z1: number }) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGroundP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGroundP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const body =
      kind === 'yard'
        ? `{
          vec2 p = vGroundP.xz;
          float patchy = wNoise(p / 7.0) * 0.6 + wNoise(p / 2.2 + 3.7) * 0.4;
          diffuseColor.rgb *= mix(0.74, 1.06, smoothstep(0.3, 0.7, patchy));
          // 院子边上：砖缝里积土、长苔，渐渐变成土地的颜色
          float d = min(${yard!.x.toFixed(1)} - abs(p.x), min(p.y - (${yard!.z0.toFixed(1)}), ${yard!.z1.toFixed(1)} - p.y));
          float e = 1.0 - smoothstep(0.0, 8.0, d + (wNoise(p / 3.0) - 0.5) * 6.0);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.58, 0.47), e);
          float moss = smoothstep(0.55, 0.8, wNoise(p / 4.0 + 11.0)) * smoothstep(0.1, 0.5, e);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.94, 0.76), moss);
        }`
        : `{
          vec2 p = vGroundP.xz;
          // 龟裂纹压平一大半：和同一张图的模糊版（低一级的贴图细节）混一混，只留颜色的起伏
          #ifdef USE_MAP
            vec3 blurC = texture2D(map, vMapUv, 7.0).rgb;
            diffuseColor.rgb = diffuse * mix(blurC, sampledDiffuseColor.rgb, 0.35);
          #endif
          float patchy = wNoise(p / 22.0) * 0.6 + wNoise(p / 7.0 + 5.1) * 0.4;
          diffuseColor.rgb *= mix(0.78, 1.06, smoothstep(0.3, 0.7, patchy));
          float grass = smoothstep(0.38, 0.7, wNoise(p / 35.0 + 9.0) * 0.7 + wNoise(p / 9.0 + 2.0) * 0.3);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.92, 0.66), grass);
        }`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGroundP;\n${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${body}`);
  };
  mat.customProgramCacheKey = () => `ground-${kind}`;
}

/** 院子内外的一棵棵树放在 trees 里：剖切时镜头会退到它们跟前，要让开（stage.ts 的 clearTrees）；远山不受光，颜色由 stage.ts 跟着天色染（hills） */
interface Scenery { group: THREE.Group; trees: THREE.Object3D[]; hills: THREE.MeshBasicMaterial[] }
/** 分段种好、等着用的一份 */
let planted: Scenery | null = null;
/** 十几棵树要算五十来毫秒：模型页先分段种好，建舞台时直接用 */
export async function plantScenery() {
  planted = await runStepsSliced(scenerySteps());
}
export function createScenery(): Scenery {
  const done = planted ?? runSteps(scenerySteps());
  planted = null;
  return done;
}
function* scenerySteps(): Generator<void, Scenery, void> {
  const group = new THREE.Group();
  const rand = seeded(42);

  // 远处是土地和草，近处是铺了方砖的院子
  // 裂纹缩小一半、压淡（原来窄框里镜头退到院子外，前景是一大片龟裂的土，像旱地）
  const earthMat = new THREE.MeshStandardMaterial({ ...photo('dry_ground_01', 200, 200, false, 0.85, 0.5), color: new THREE.Color(1.2, 1.16, 0.94), normalScale: new THREE.Vector2(0.3, 0.3) });
  groundPatch(earthMat, 'earth');
  const earth = new THREE.Mesh(new THREE.CircleGeometry(330, 96), earthMat);
  earth.rotation.x = -Math.PI / 2;
  earth.position.y = -0.03;
  earth.receiveShadow = true;
  group.add(earth);

  const yardW = 96;
  const yardD = 84;
  const yardZ = 6;
  const yardMat = new THREE.MeshStandardMaterial({ ...photo('brick_floor_003', yardW / 5, yardD / 5), color: new THREE.Color(1.75, 1.9, 2.0) });
  groundPatch(yardMat, 'yard', { x: yardW / 2, z0: yardZ - yardD / 2, z1: yardZ + yardD / 2 });
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(yardW, yardD), yardMat);
  yard.rotation.x = -Math.PI / 2;
  yard.position.z = yardZ;
  yard.receiveShadow = true;
  group.add(yard);

  // 树种在院子外面的后方和两侧，不挡正面；柏树为主，夹几棵槐树
  const spots: [number, number][] = [
    [-54, -30], [-60, -8], [-52, -44], [-66, -38], [54, -40], [60, -18], [56, 2],
    [30, -44], [-18, -46], [70, -46], [-74, -14], [8, -50], [-58, 14], [-36, -50], [44, -52],
  ];
  const broad = new Set([2, 5, 9, 12]);
  const trees: THREE.Object3D[] = [];
  for (const [i, [x, z]] of spots.entries()) {
    const tree = broad.has(i) ? scholarTree(rand) : cypress(rand);
    tree.position.set(x + (rand() - 0.5) * 4, 0, z + (rand() - 0.5) * 4);
    tree.rotation.y = rand() * Math.PI * 2;
    group.add(tree);
    trees.push(tree);
    yield;
  }
  // 单独的种子：改了院里的树，远处的树带不跟着换地方
  group.add(treeBelt(seeded(9)));

  // 四层远山，最远的最淡；山脚的雾色和天空近地平线的颜色接上
  const far: THREE.Mesh[] = [];
  far.push(hills(330, 14, 34, 0xa8b9c6, 0xd6dde0, 3));
  far.push(hills(295, 8, 24, 0x8fa4b0, 0xd2d9da, 9));
  far.push(hills(260, 4, 15, 0x788d86, 0xccd2cb, 17));
  far.push(hills(225, 1, 8, 0x5f735c, 0xc4c9b8, 23));
  group.add(...far);
  return { group, trees, hills: far.map((m) => m.material as THREE.MeshBasicMaterial) };
}
