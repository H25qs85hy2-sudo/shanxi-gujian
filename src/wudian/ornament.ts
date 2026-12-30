import { textureCanvas } from '../roof/texture-canvas';
/**
 * 三清殿屋顶上的琉璃饰件：龙吻、垂兽、走兽、骑凤仙人，正脊和戗脊上的浮雕花纹；华严寺大雄宝殿瓦条垒的灰戗脊。
 * 轮廓和纹样按永乐宫照片 01（正面）画的示意，不是实物测绘；尺寸在参数表（ridge、chuishou、zoushou、qiangjiW、ridgeBall）。
 * 轮廓的坐标：x 正方向朝外（龙吻是朝屋脊中央），y 向上，摆放时再缩放
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

export function extrude(pts: [number, number][], depth: number, holes: [number, number, number, number][] = []) {
  const s = new THREE.Shape();
  s.moveTo(...pts[0]);
  for (const p of pts.slice(1)) s.lineTo(...p);
  s.closePath();
  for (const [x, y, rx, ry] of holes) {
    const h = new THREE.Path();
    h.absellipse(x, y, rx, ry, 0, Math.PI * 2, true, 0);
    s.holes.push(h);
  }
  // 侧壁的贴图坐标也取轮廓上的 (x, y)，釉色、鳞纹从正面连到侧面，不出横条
  const xy = (v: number[], i: number) => new THREE.Vector2(v[i * 3], v[i * 3 + 1]);
  const UVGenerator = {
    generateTopUV: (_g: unknown, v: number[], a: number, b: number, c: number) => [xy(v, a), xy(v, b), xy(v, c)],
    generateSideWallUV: (_g: unknown, v: number[], a: number, b: number, c: number, d: number) => [xy(v, a), xy(v, b), xy(v, c), xy(v, d)],
  };
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8, UVGenerator: UVGenerator as unknown as THREE.ExtrudeGeometryOptions['UVGenerator'] });
  g.translate(0, 0, -depth / 2);
  return g.index ? g.toNonIndexed() : g;
}

// ---------------------------------------------------------------- 龙吻
/**
 * 龙吻（照片 01）：从正脊上升起的一条龙，身子外侧挺直，上部向屋脊中央弯过来，龙头在顶上张口朝上；
 * 脖子和身子之间透空；外侧半腰伸出一个朝外的小龙头；内侧下部斜插一把黄釉的剑。高 1.72 个单位，和鸱尾一样摆放
 */
const WEN: [number, number][] = [
  [-0.42, 0], [0.55, 0], [0.55, 0.35], [0.5, 0.62], [0.36, 0.86], [0.3, 1.05], [0.34, 1.22], [0.46, 1.34],
  // 龙头：下颌、口、上颌、鼻、眼、角
  [0.6, 1.38], [0.72, 1.36], [0.8, 1.44], [0.7, 1.46], [0.62, 1.49], [0.8, 1.6], [0.86, 1.68], [0.74, 1.7],
  [0.6, 1.66], [0.52, 1.74], [0.46, 1.63],
  // 背上的鬣，一丛丛朝外
  [0.36, 1.7], [0.3, 1.6], [0.2, 1.66], [0.14, 1.54], [0.04, 1.58], [0.0, 1.46], [-0.1, 1.48], [-0.12, 1.36],
  [-0.22, 1.3], [-0.28, 1.12], [-0.3, 0.98],
  // 外侧的小龙头，朝外张口
  [-0.36, 0.97], [-0.5, 0.95], [-0.6, 0.9], [-0.56, 0.84], [-0.46, 0.84], [-0.56, 0.8], [-0.5, 0.75], [-0.38, 0.74],
  [-0.4, 0.5], [-0.44, 0.2],
];
const WEN_X0 = -0.66, WEN_RANGE = 1.84;

export function dragonWen() {
  const parts: THREE.BufferGeometry[] = [extrude(WEN, 0.36, [[0.12, 1.3, 0.07, 0.09]])];
  // 身上盘绕的龙身：两面各一道凸起的弯条
  const coil = new THREE.CatmullRomCurve3(
    [[0.3, 0.08], [-0.2, 0.32], [0.18, 0.6], [-0.14, 0.86], [0.12, 1.1], [0.38, 1.3]].map(([x, y]) => new THREE.Vector3(x, y, 0)),
  );
  const tube = (pts: number[][], r: number, z: number, seg = 12) => {
    const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), seg, r, 5, false);
    t.translate(0, 0, z);
    parts.push(t.toNonIndexed());
  };
  const cone = (x: number, y: number, z: number, r: number, h: number, angle: number) => {
    const g = new THREE.ConeGeometry(r, h, 5);
    g.rotateZ(angle);
    g.translate(x, y, z);
    parts.push(g.toNonIndexed());
  };
  for (const [z, side] of [[-0.19, -1], [0.19, 1]] as const) {
    const t = new THREE.TubeGeometry(coil, 40, 0.035, 5, false);
    t.translate(0, 0, z);
    parts.push(t.toNonIndexed());
    // 细部（照片 01 近看）：第二道细的盘身、背上的鬣、腹甲、龙头的须和角、口里的牙、盘身上的爪、脚下的云
    tube([[0.42, 0.12], [0.05, 0.22], [-0.25, 0.5], [0.05, 0.74], [0.22, 0.98], [0.0, 1.18]], 0.022, z + side * 0.005, 30);
    for (let i = 0; i < 7; i++) {
      const y = 1.42 - i * 0.07, x = -0.08 - i * 0.03;
      tube([[x + 0.06, y + 0.02], [x - 0.02, y + 0.06], [x - 0.08, y + 0.02]], 0.014, z, 6);
    }
    for (let i = 0; i < 9; i++) {
      const y = 0.12 + i * 0.11, x = 0.5 - Math.abs(Math.sin((y - 0.1) * 2.2)) * 0.14;
      tube([[x - 0.1, y], [x - 0.02, y + 0.02], [x + 0.03, y]], 0.012, z, 5);
    }
    tube([[0.84, 1.66], [0.95, 1.74], [1.02, 1.86]], 0.01, z * 0.6, 8);
    tube([[0.8, 1.6], [0.92, 1.58], [1.02, 1.66]], 0.01, z * 0.6, 8);
    tube([[0.52, 1.72], [0.44, 1.82], [0.34, 1.86]], 0.018, z * 0.5, 8);
    for (const [x, y] of [[0.7, 1.47], [0.76, 1.53], [0.66, 1.5]]) cone(x, y, z * 0.8, 0.012, 0.05, Math.PI);
    for (const tt of [0.25, 0.55]) {
      const p = coil.getPointAt(tt);
      for (const a of [-0.6, 0, 0.6]) cone(p.x - 0.05 + Math.sin(a) * 0.03, p.y - 0.05, z + side * 0.01, 0.014, 0.06, Math.PI + a);
    }
    tube([[-0.35, 0.08], [-0.25, 0.16], [-0.15, 0.1], [-0.2, 0.04], [-0.26, 0.09]], 0.018, z, 14);
    tube([[0.05, 0.06], [0.16, 0.14], [0.26, 0.08], [0.2, 0.03]], 0.016, z, 10);
    for (const [x, y, r] of [[0.66, 1.6, 0.035], [-0.48, 0.9, 0.025]]) {
      const eye = new THREE.SphereGeometry(r, 8, 6);
      eye.translate(x, y, z);
      parts.push(eye.toNonIndexed());
    }
  }
  const body = mergeGeometries(parts.map(stripColor), false)!;
  // 剑：内侧下部斜插出两股，黄釉
  const sword = extrude([[0.45, 0.55], [0.62, 0.7], [0.84, 0.98], [0.68, 0.8], [0.74, 1.02], [0.56, 0.8], [0.44, 0.66]], 0.12);
  return { body, sword };
}

/** 龙吻的釉面：墨绿底，深浅斑驳，鳞纹凸起；按轮廓坐标贴 */
export function wenGlaze() {
  const S = 512;
  const px = (x: number) => ((x - WEN_X0) / WEN_RANGE) * S;
  const py = (y: number) => (1 - y / WEN_RANGE) * S;
  const { c, b, done } = pair(S, S, '#2a423e');
  const rand = mulberry(7);
  for (let i = 0; i < 40; i++) blob(c, rand() * S, rand() * S, 20 + rand() * 60, i % 2 ? 'rgba(18,32,30,' : 'rgba(70,100,92,', 0.45);
  // 鳞：一排排错开的半圆
  for (let row = 0; row < 40; row++)
    for (let col = -1; col < 40; col++) {
      const x = col * 14 + (row % 2) * 7, y = row * 12;
      for (const [ctx, st] of [[c, 'rgba(25,40,38,0.6)'], [b, '#404040']] as const) {
        ctx.strokeStyle = st;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 7, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      }
    }
  // 龙头的眼、口一圈黄釉
  c.strokeStyle = '#6f6236';
  c.lineWidth = 5;
  c.beginPath();
  for (const [x, y] of [[0.6, 1.38], [0.72, 1.36], [0.8, 1.44], [0.7, 1.46], [0.62, 1.49], [0.8, 1.6]]) c.lineTo(px(x), py(y));
  c.stroke();
  return done(1 / WEN_RANGE, 1 / WEN_RANGE, -WEN_X0 / WEN_RANGE, 0);
}

// ---------------------------------------------------------------- 垂兽、走兽、仙人
/** 垂兽：戗脊半腰蹲着的兽头，张口朝外（x 正方向），头上一只角，脑后鬣毛卷起。高 1 个单位 */
export function chuishouGeo() {
  return stripColor(extrude([
    [-0.35, 0], [0.32, 0], [0.3, 0.3], [0.38, 0.46], [0.56, 0.52], [0.5, 0.58], [0.4, 0.6], [0.6, 0.68], [0.64, 0.76],
    [0.5, 0.8], [0.42, 0.86], [0.38, 1.0], [0.28, 0.86], [0.18, 0.96], [0.1, 0.84], [-0.02, 0.94], [-0.08, 0.8],
    [-0.22, 0.88], [-0.3, 0.74], [-0.24, 0.62], [-0.34, 0.5], [-0.36, 0.25],
  ], 0.34));
}
/** 走兽：蹲坐的小兽，头朝外。高 1 个单位 */
export function zoushouGeo() {
  return stripColor(extrude([
    [-0.32, 0], [0.3, 0], [0.26, 0.3], [0.32, 0.5], [0.46, 0.6], [0.44, 0.7], [0.3, 0.78], [0.26, 0.95], [0.18, 0.8],
    [0.02, 0.72], [-0.1, 0.5], [-0.3, 0.52], [-0.38, 0.66], [-0.42, 0.52], [-0.34, 0.36],
  ], 0.3));
}
/** 骑凤仙人：戗脊最前端，人骑在鸟背上，鸟头朝外。高 1 个单位 */
export function xianrenGeo() {
  return stripColor(extrude([
    [-0.36, 0], [0.32, 0], [0.42, 0.18], [0.5, 0.3], [0.4, 0.32], [0.28, 0.26], [0.16, 0.4], [0.14, 0.68], [0.18, 0.78],
    [0.12, 0.92], [0.02, 0.96], [-0.06, 0.86], [-0.04, 0.72], [-0.1, 0.42], [-0.28, 0.36], [-0.44, 0.42], [-0.36, 0.2],
  ], 0.3));
}

/** 套兽：套在角梁头上的兽头，张口朝外（x 正方向）。高 1 个单位，宽 0.5 */
export function taoshouGeo() {
  return stripColor(extrude([
    [-0.3, 0.1], [0.3, 0.05], [0.55, 0.15], [0.62, 0.28], [0.45, 0.32], [0.68, 0.45], [0.72, 0.6], [0.55, 0.66],
    [0.45, 0.78], [0.35, 0.95], [0.25, 0.8], [0.05, 0.9], [-0.05, 0.78], [-0.3, 0.85],
  ], 0.5));
}

/** 曲线上 t0 到 t1 的一段，另做成一条曲线 */
export function subCurve(curve: THREE.Curve<THREE.Vector3>, t0: number, t1: number) {
  return new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) => curve.getPointAt(t0 + ((t1 - t0) * i) / 16)), false, 'centripetal');
}

// ---------------------------------------------------------------- 华严寺大雄宝殿：瓦条垒的灰脊（照片 01）
/** 垂兽：直立的一段圆身子，上面一个带角的兽头，头朝外。高 1 个单位，比三清殿的瘦 */
export function chuishouTallGeo() {
  const body = new THREE.CylinderGeometry(0.115, 0.15, 0.64, 10).toNonIndexed();
  body.translate(0, 0.32, 0);
  const head = extrude([
    [-0.16, 0.56], [0.12, 0.58], [0.26, 0.6], [0.35, 0.63], [0.33, 0.68], [0.24, 0.7], [0.37, 0.77], [0.34, 0.85],
    [0.2, 0.87], [0.1, 0.92], [-0.08, 0.9], [-0.2, 0.8], [-0.24, 0.66],
  ], 0.22);
  const horn = (z: number) => {
    const g = new THREE.ConeGeometry(0.035, 0.24, 6).toNonIndexed();
    g.rotateZ(0.7);
    g.rotateY(z > 0 ? 0.35 : -0.35);
    g.translate(-0.12, 0.93, z);
    return g;
  };
  return stripColor(mergeGeometries([body, head, horn(0.08), horn(-0.08)])!);
}
/** 脊身：薄瓦条一层层平垒，层间一道细灰缝；layers 是层数 */
export function tileStack(layers = 14) {
  const W = 512, H = 256;
  const { c, b, done } = pair(W, H, '#6f6c65');
  const rand = mulberry(11);
  const h = H / layers;
  for (let i = 0; i < layers; i++) {
    for (let x = -rand() * 60; x < W; ) {
      const w = 60 + rand() * 50, v = Math.round(106 + rand() * 11);
      c.fillStyle = `rgb(${v + 1},${v},${v - 5})`;
      c.fillRect(x, i * h, w - 1.5, h);
      x += w;
    }
    c.fillStyle = 'rgba(48,46,42,0.75)';
    c.fillRect(0, (i + 1) * h - 3, W, 3);
    c.fillStyle = 'rgba(205,200,188,0.35)';
    c.fillRect(0, i * h, W, 2);
    b.fillStyle = '#303030';
    b.fillRect(0, (i + 1) * h - 4, W, 4);
  }
  return done(1, 1, 0, 0, true);
}
/** 脊顶的筒瓦：一节一节扣着，一头粗一头细，接缝看得见；深浅两种瓦间着用（照片 01），分成两份返回 */
export function capTiles(curve: THREE.Curve<THREE.Vector3>, r: number, y: number, seg = 0.42): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const len = curve.getLength(), n = Math.max(1, Math.round(len / seg));
  const rand = mulberry(7);
  const out: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
  for (let i = 0; i < n; i++) {
    const a = curve.getPointAt(i / n), b = curve.getPointAt((i + 1) / n);
    const dir = b.clone().sub(a), l = dir.length();
    const g = new THREE.CylinderGeometry(r, r * 0.84, l * 1.04, 10, 1, i !== n - 1).toNonIndexed(); // 最下一节封口
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2 + y, (a.z + b.z) / 2);
    out[i % 2 === (rand() < 0.75 ? 0 : 1) ? 0 : 1].push(g);
  }
  return [mergeGeometries(out[0])!, mergeGeometries(out[1])!];
}
/** 把每个三角形翻个面。面朝里的几何体（ridgeSweep 扫出来的、镜像摆放的）看着没事，烘焙的遮蔽却是里侧的，会黑成一片 */
export function flipFaces(g: THREE.BufferGeometry) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const a of Object.values(out.attributes) as THREE.BufferAttribute[])
    for (let i = 0; i < a.count; i += 3)
      for (let k = 0; k < a.itemSize; k++) {
        const v = a.getComponent(i + 1, k);
        a.setComponent(i + 1, k, a.getComponent(i + 2, k));
        a.setComponent(i + 2, k, v);
      }
  return out;
}
/** 顺着脊往两边挪开的一条线（压带条用） */
export function sideCurve(curve: THREE.Curve<THREE.Vector3>, off: number, y: number) {
  return new THREE.CatmullRomCurve3(
    Array.from({ length: 25 }, (_, i) => {
      const side = new THREE.Vector3().crossVectors(curve.getTangentAt(i / 24), UP).normalize();
      return curve.getPointAt(i / 24).addScaledVector(side, off).add(new THREE.Vector3(0, y, 0));
    }), false, 'centripetal');
}

// ---------------------------------------------------------------- 脊上的浮雕
/** 正脊脊身的一段花纹（照片 01）：上下两道绿釉线，中间灰绿的地上浮雕行龙、云和花，最下一道褐色。横向重复 */
export function ridgeRelief() {
  const W = 1024, H = 256;
  const { c, b, done } = pair(W, H, '#454f46');
  const rand = mulberry(3);
  const band = (y0: number, y1: number, col: string, bump: string) => {
    c.fillStyle = col;
    c.fillRect(0, y0 * H, W, (y1 - y0) * H);
    b.fillStyle = bump;
    b.fillRect(0, y0 * H, W, (y1 - y0) * H);
  };
  band(0, 0.12, '#3f6440', '#a0a0a0');
  band(0.12, 0.14, '#2c3a2e', '#505050');
  band(0.78, 0.8, '#2c3a2e', '#505050');
  band(0.8, 0.9, '#3f6440', '#a0a0a0');
  band(0.9, 1, '#6c4c34', '#707070');
  for (let i = 0; i < 30; i++) blob(c, rand() * W, (0.14 + rand() * 0.64) * H, 20 + rand() * 50, i % 2 ? 'rgba(40,52,44,' : 'rgba(110,125,100,', 0.4);
  // 行龙：一道粗的 S 形身子，上沿受光、下沿背光，像凸起来
  const dragon = (x0: number) => {
    const path = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      for (let k = 0; k <= 40; k++) {
        const t = k / 40;
        ctx.lineTo(x0 + t * 520, H * (0.46 + 0.17 * Math.sin(t * Math.PI * 2.2)));
      }
    };
    for (const [ctx, st, w, dy] of [[c, '#7d8a68', 34, -4], [c, '#1f261f', 34, 4], [c, '#2f3a30', 30, 0], [b, '#e0e0e0', 34, 0]] as const) {
      ctx.save();
      ctx.translate(0, dy);
      ctx.strokeStyle = st;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      path(ctx);
      ctx.stroke();
      ctx.restore();
    }
    // 龙头和四爪
    for (const ctx of [c, b]) {
      ctx.fillStyle = ctx === c ? '#3d4a3e' : '#e0e0e0';
      ctx.beginPath();
      ctx.ellipse(x0 + 530, H * 0.44, 30, 20, -0.3, 0, Math.PI * 2);
      ctx.fill();
      for (const t of [0.2, 0.42, 0.65, 0.85]) {
        ctx.beginPath();
        ctx.ellipse(x0 + t * 520, H * (0.46 + 0.17 * Math.sin(t * Math.PI * 2.2)) + 24, 6, 16, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  dragon(-500);
  dragon(30);
  // 云和花：黄釉的团花、深色的卷云，排满龙身之间
  for (let i = 0; i < 16; i++) {
    const x = rand() * W, y = H * (0.22 + rand() * 0.48);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      for (const ctx of [c, b]) {
        ctx.fillStyle = ctx === c ? '#a08a4a' : '#d0d0d0';
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 8, 5, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    c.strokeStyle = '#2a332c';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(x + 30, y + 22, 12, 0, Math.PI * 1.6);
    c.stroke();
  }
  return done(1, 1, 0, 0, true);
}

/** 戗脊的花纹：绿釉地，上下两道深线，一朵朵黄釉的花。横向重复 */
export function hipRelief() {
  const W = 512, H = 128;
  const { c, b, done } = pair(W, H, '#45603f');
  const rand = mulberry(5);
  for (let i = 0; i < 14; i++) blob(c, rand() * W, rand() * H, 15 + rand() * 30, i % 2 ? 'rgba(35,60,40,' : 'rgba(120,140,80,', 0.4);
  c.fillStyle = '#2c3a2e';
  c.fillRect(0, 0.1 * H, W, 6);
  c.fillRect(0, 0.86 * H, W, 6);
  for (let i = 0; i < 4; i++) {
    const x = 64 + i * 128, y = H * 0.48;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      for (const ctx of [c, b]) {
        ctx.fillStyle = ctx === c ? (k % 2 ? '#8f7838' : '#7d6830') : '#e0e0e0';
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 13, y + Math.sin(a) * 13, 10, 6, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    c.fillStyle = '#7a4a2a';
    c.beginPath();
    c.arc(x, y, 9, 0, Math.PI * 2);
    c.fill();
    // 花间的卷叶
    c.strokeStyle = '#33502f';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(x + 64, y, 18, Math.PI * 0.2, Math.PI * 1.7);
    c.stroke();
  }
  return done(1, 1, 0, 0, true);
}

/**
 * 沿一条曲线扫出一道矩形截面的脊：两侧面和顶面，下端封口。
 * 贴图横向按长度（米）除以 period 重复，侧面竖向 0（底）到 1（顶），顶面取 1
 */
export function ridgeSweep(curve: THREE.Curve<THREE.Vector3>, w: number, below: number, above: number, period: number) {
  const n = 48;
  const len = curve.getLength();
  const pos: number[] = [], uv: number[] = [];
  const corner = (t: number) => {
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const side = new THREE.Vector3().crossVectors(tan, UP).normalize().multiplyScalar(w / 2);
    return {
      u: (t * len) / period,
      lb: p.clone().sub(side).setY(p.y - below), lt: p.clone().sub(side).setY(p.y + above),
      rb: p.clone().add(side).setY(p.y - below), rt: p.clone().add(side).setY(p.y + above),
    };
  };
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c2: THREE.Vector3, d: THREE.Vector3, ua: number[], ub: number[], uc: number[], ud: number[]) => {
    for (const [p, t] of [[a, ua], [b, ub], [c2, uc], [a, ua], [c2, uc], [d, ud]] as const) {
      pos.push(p.x, p.y, p.z);
      uv.push(t[0], t[1]);
    }
  };
  let prev = corner(0);
  for (let i = 1; i <= n; i++) {
    const cur = corner(i / n);
    quad(prev.lb, cur.lb, cur.lt, prev.lt, [prev.u, 0], [cur.u, 0], [cur.u, 1], [prev.u, 1]);
    quad(cur.rb, prev.rb, prev.rt, cur.rt, [cur.u, 0], [prev.u, 0], [prev.u, 1], [cur.u, 1]);
    quad(prev.lt, cur.lt, cur.rt, prev.rt, [prev.u, 0.95], [cur.u, 0.95], [cur.u, 0.97], [prev.u, 0.97]);
    prev = cur;
  }
  // 下端（檐角那头）封口
  quad(prev.lb, prev.rb, prev.rt, prev.lt, [0, 0.9], [0.1, 0.9], [0.1, 1], [0, 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// ---------------------------------------------------------------- 小工具
export function stripColor(g: THREE.BufferGeometry) {
  if (g.getAttribute('color')) g.deleteAttribute('color');
  return g;
}

export function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `${rgb}${a})`);
  g.addColorStop(1, `${rgb}0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** 一张颜色图和一张凹凸图，画完包成贴图 */
export function pair(w: number, h: number, ground: string) {
  const color = textureCanvas();
  const bump = textureCanvas();
  color.width = bump.width = w;
  color.height = bump.height = h;
  const c = color.getContext('2d')!;
  const b = bump.getContext('2d')!;
  c.fillStyle = ground;
  c.fillRect(0, 0, w, h);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, w, h);
  const done = (rx: number, ry: number, ox: number, oy: number, repeat = false) => {
    const wrap = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) t.wrapS = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.offset.set(ox, oy);
      t.anisotropy = 8;
      return t;
    };
    return { map: wrap(color, true), bumpMap: wrap(bump, false) };
  };
  return { c, b, done };
}

export function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
