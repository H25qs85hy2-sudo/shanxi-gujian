// 立体地形图：用 AWS Terrain Tiles 做出的高程图（public/terrain/height.png）起伏出山西和四周的山和盆地，
// 地面贴离线烘焙好的晕渲底图（relief.jpg：分层设色 × 多方向山体阴影），再在上面画省外淡化、片区淡色、
// 市界省界、主要河流和地名。地形沿省界向外渐隐到背景里，山西以外的起伏也压低一半，好让山西突出。
// 点位是一根根竖起的小针，时间轴拖到它的年代时从地面升起来。高度放大了 EXAGGERATION 倍，示意。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import terrainMeta from '../../data/terrain.json';
import riversJson from '../../data/rivers.json';
import { coverStops } from './cover-stops';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { REGIONS, REGION_CITIES, units, type Region, type Unit } from './data';
import { boundaries } from './boundaries';
import { cityLines, provinceLines } from './borderlines';
import { REGION_COLOR, pointRadius, rankOf, type MapView, type PointState } from './view';

/** 山西境内的高度放大倍数；省外再减半 */
export const EXAGGERATION = 6;

const meta = terrainMeta;
const rivers = riversJson as unknown as { rivers: { name: string; major: boolean; lines: [number, number][][] }[] };
const LNG_C = (meta.lng0 + meta.lng1) / 2;
const LAT_C = (meta.lat0 + meta.lat1) / 2;
const K = Math.cos((37.6 * Math.PI) / 180);
/** 一度纬度 100 个单位，一个单位约 1.11 公里 */
const S = 100;
const M_PER_UNIT = 111_000 / S;
const W = (meta.lng1 - meta.lng0) * K * S;
const H = (meta.lat1 - meta.lat0) * S;
const toX = (lng: number) => (lng - LNG_C) * K * S;
const toZ = (lat: number) => -(lat - LAT_C) * S;

const BG = '#efe8db';
const INK = new THREE.Color('#2b2620');
const ACCENT = new THREE.Color('#9c3b2e');
const UNLIT = new THREE.Color('#bdb2a0');
const WHITE = new THREE.Color('#fffaf0');
/** S 级：朱红点、金边，像一方小印 */
const S_HEAD = new THREE.Color('#b8402c');
const S_RING = new THREE.Color('#e2b85a');
/** S 级脚下漾开的光圈：比点边的金色深一点，浅色地形上才看得见 */
const S_PULSE = new THREE.Color('#c98a2b');
const S_LINE = new THREE.Color('#5a2a1c');
/** 看全省时名录的点褪向这个浅色（点位随远近分层） */
const PALE = new THREE.Color('#cdc2b0');
const A_LINE = new THREE.Color('#3a312a');

const smooth = (lo: number, hi: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
/** 从省界向外，25 公里开始渐隐，45 公里处完全隐去 */
// 省界外的淡出（2026-12-10 改）：高度先压平（4–50 公里），颜色先褪成纸色（0–55 公里），透明度最后淡掉（12–90 公里），
// 三步分开走，看不出一条“过渡带”；淡出的距离再按低频起伏 ±16 公里摆动，边缘像墨在纸上洇开，不是规整的外扩线
const FADE_START_KM = 12;
const FADE_END_KM = 90;
const FLAT_KM: [number, number] = [2, 36];
const WASH_KM: [number, number] = [0, 45];
const WOBBLE_KM = 16;

export class TerrainResourceError extends Error {}

// 只重读失败的资源，避免重建画布、重复注册手势。第二次起绕过失败的预加载和缓存。
async function required<T>(file: string, read: (reload: boolean) => Promise<T>) {
  let failure: unknown;
  for (const delay of [0, 180, 650]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    try {
      return await read(delay !== 0);
    } catch (cause) {
      failure = cause;
    }
  }
  throw new TerrainResourceError(`${file} 读取失败`, { cause: failure });
}

async function loadImage(file: string, raw: boolean, reload = false, priority: RequestPriority = 'auto') {
  // 首页首屏和立体地形用同一张小图，复用解码结果，避免再发一次请求。
  const preview = !reload && file === meta.reliefSmall && document.querySelector<HTMLImageElement>('.cover-preview img[src]');
  if (preview) {
    await preview.decode();
    return createImageBitmap(preview);
  }
  // 首屏请求可能在模块执行前结束。只消费一次，不把失败的响应带进重试。
  const boot = window as Window & Partial<Record<'__guanjinDem' | '__guanjinRelief', Promise<Response | null>>>;
  const key = file === meta.dem ? '__guanjinDem' : file === meta.reliefSmall ? '__guanjinRelief' : null;
  const request = key && !reload && boot[key];
  if (key) delete boot[key];
  const res = request ? await request : await fetch(`${import.meta.env.BASE_URL}${file}`, reload ? {
    cache: 'reload', headers: { 'X-Guanjin-Terrain-Retry': '1' },
  } : { priority });
  if (!res?.ok) throw new Error(`${file} 读取失败：${res?.status ?? '网络异常'}`);
  // 高程写在颜色里，不能让浏览器做色彩空间转换
  return createImageBitmap(await res.blob(), raw ? { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } : {});
}

async function loadDem(reload: boolean): Promise<Float32Array> {
  const bmp = await loadImage(meta.dem, true, reload);
  // pack-dem 把三个色道拼在一起，高低字节各占半幅。不能把误返回的其他图片当作高程。
  if (bmp.width !== meta.demWidth || bmp.height !== 2 * Math.ceil(meta.demHeight / 3)) {
    bmp.close();
    throw new Error('高程图尺寸不符');
  }
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  // 上半张是低 8 位，下半张是高 8 位；每层从上到下切成三段，依次放在 R、G、B 里（scripts/pack-dem.mjs）
  const elev = new Float32Array(meta.demWidth * meta.demHeight);
  const layer = (c.width * c.height) / 2;
  for (let i = 0; i < elev.length; i++) {
    const at = (i % layer) * 4 + Math.floor(i / layer);
    elev[i] = Math.max(0, px[at + layer * 4] * 256 + px[at] - 1000);
  }
  return elev;
}

// ---------- 底图 ----------
const TW = 2600;
const TH = 3600;
const px = (lng: number) => ((lng - meta.lng0) / (meta.lng1 - meta.lng0)) * TW;
const py = (lat: number) => ((meta.lat1 - lat) / (meta.lat1 - meta.lat0)) * TH;
const regionOfCity = (city: string) => REGIONS.find((r) => REGION_CITIES[r].includes(city))!;

function ringsPath(rings: [number, number][][], sx = px, sy = py) {
  const p = new Path2D();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? p.lineTo(sx(x), sy(y)) : p.moveTo(sx(x), sy(y))));
    p.closePath();
  }
  return p;
}

/** 山西省界的掩膜（1 = 省内），边缘模糊过渡；用来压低省外的起伏 */
function provinceMask(w: number, h: number, blur: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  if (blur > 0) ctx.filter = `blur(${blur}px)`;
  ctx.fillStyle = '#fff';
  const sx = (lng: number) => ((lng - meta.lng0) / (meta.lng1 - meta.lng0)) * (w - 1) + 0.5;
  const sy = (lat: number) => ((meta.lat1 - lat) / (meta.lat1 - meta.lat0)) * (h - 1) + 0.5;
  ctx.fill(ringsPath(boundaries.province.rings, sx, sy));
  const d = ctx.getImageData(0, 0, w, h).data;
  const m = new Float32Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4] / 255;
  return m;
}

/** 省内为 0，省外是到最近省内像素的距离（公里）。经向格距随纬度缩放。 */
function provinceDistances(w: number, h: number) {
  const mask = provinceMask(w, h, 0);
  const dx = ((meta.lng1 - meta.lng0) * 111) / (w - 1);
  const dy = ((meta.lat1 - meta.lat0) * 111) / (h - 1);
  const dy2 = dy * dy;
  const distances = new Float32Array(w * h);

  // 每行左右各扫一遍，找最近的省内像素，存下横向距离的平方。
  for (let y = 0; y < h; y++) {
    const lat = meta.lat1 - (y / (h - 1)) * (meta.lat1 - meta.lat0);
    const kmPerCol = dx * Math.cos((lat * Math.PI) / 180);
    const start = y * w;
    const end = start + w - 1;
    let steps = w; // 没扫到省内像素前，距离比整个渐隐带都宽。
    for (let k = start; k <= end; k++) {
      steps = mask[k] >= 0.5 ? 0 : steps + 1;
      distances[k] = steps;
    }
    steps = w;
    for (let k = end; k >= start; k--) {
      steps = mask[k] >= 0.5 ? 0 : steps + 1;
      const km = Math.min(distances[k], steps) * kmPerCol;
      distances[k] = km * km;
    }
  }

  // 每列把横向距离平方加上纵向距离平方。只保留可能最短的抛物线和它们的交点，线性时间扫完。
  const column = new Float32Array(h);
  const rows = new Int32Array(h);
  const crossings = new Float64Array(h);
  crossings[0] = -Infinity;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) column[y] = distances[y * w + x];
    let last = 0;
    for (let y = 1; y < h; y++) {
      let crossing: number;
      while (true) {
        const prev = rows[last];
        crossing = (y + prev) / 2 + (column[y] - column[prev]) / (2 * dy2 * (y - prev));
        if (crossing > crossings[last]) break;
        last--;
      }
      last++;
      rows[last] = y;
      crossings[last] = crossing;
    }
    let nearest = 0;
    for (let y = 0; y < h; y++) {
      while (nearest < last && y > crossings[nearest + 1]) nearest++;
      const row = rows[nearest];
      const km = (y - row) * dy;
      distances[y * w + x] = Math.sqrt(column[row] + km * km);
    }
  }
  return distances;
}

/** 淡出用的距离：省外的距离加一点低频起伏（几道不同方向、不同波长的正弦叠起来，值在 ±1 左右），省内仍是 0 */
function wobbledDistances(distances: Float32Array, w: number, h: number) {
  const dxKm = ((meta.lng1 - meta.lng0) * 111 * Math.cos((37.5 * Math.PI) / 180)) / (w - 1);
  const dyKm = ((meta.lat1 - meta.lat0) * 111) / (h - 1);
  const out = new Float32Array(distances.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const d = distances[k];
      if (d <= 0) continue;
      const X = x * dxKm;
      const Y = y * dyKm;
      const n = 0.5 * Math.sin(X / 41 + 1.3) * Math.cos(Y / 33 - 0.4) + 0.3 * Math.sin((X + Y) / 23 + 2.1) + 0.2 * Math.sin((X - 1.7 * Y) / 13 + 0.7);
      // 紧贴省界的地方不摆，免得把省界外第一圈也吃掉
      out[k] = Math.max(0, d + WOBBLE_KM * n * smooth(0, 20, d));
    }
  }
  return out;
}

/** 省外褪成纸色的那一层：每个高程格一个像素，纸色，越远越不透明；画底图时拉伸铺上去 */
function washCanvas(dist: Float32Array, w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const image = ctx.createImageData(w, h);
  for (let k = 0; k < w * h; k++) {
    image.data[k * 4] = 239;
    image.data[k * 4 + 1] = 232;
    image.data[k * 4 + 2] = 219;
    image.data[k * 4 + 3] = dist[k] > 0 ? Math.round(255 * (0.55 + 0.45 * smooth(WASH_KM[0], WASH_KM[1], dist[k]))) : 0;
  }
  ctx.putImageData(image, 0, 0);
  return c;
}

/** 四邻省区的名字，只作方位提示，位置是大致的 */
const NEIGHBORS: [string, number, number][] = [
  ['陕 西', 110.22, 36.6],
  ['内 蒙 古', 113.4, 40.6],
  ['河 北', 114.0, 38.25],
  ['河 南', 112.74, 34.98],
];

/**
 * 封面上密集处地形降反差（外部评估 3.2，2026-12-15 作者看过样片定为默认）：封面上在 23 处旗舰、标准脚下各罩一团淡纸色，
 * 晋北、晋中这些点挨得密的地方几团叠起来更厚，山体明暗压下去，小图和小印更显；进地图照旧。
 * 只罩在底图上压不住立体地形的光影，所以画成一张透明度图，在地形着色器里打完光以后再往纸色收
 */
const SOFT_KM = 80;
function softenSites(sites: [number, number][]) {
  const off = document.createElement('canvas');
  off.width = TW >> 2;
  off.height = TH >> 2;
  const o = off.getContext('2d')!;
  o.scale(0.25, 0.25);
  const r = (SOFT_KM / ((meta.lng1 - meta.lng0) * 111 * Math.cos((37.5 * Math.PI) / 180))) * TW;
  for (const [lng, lat] of sites) {
    const x = px(lng);
    const y = py(lat);
    const g = o.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(239, 232, 219, 0.3)');
    g.addColorStop(0.5, 'rgba(239, 232, 219, 0.18)');
    g.addColorStop(1, 'rgba(239, 232, 219, 0)');
    o.fillStyle = g;
    o.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  o.globalCompositeOperation = 'destination-in';
  o.fillStyle = '#000';
  o.fill(ringsPath(boundaries.province.rings));
  return off;
}

/** 市名摆在哪：市界各点的平均 */
const CITY_AT = Object.entries(boundaries.cities).map(([name, c]): [string, [number, number]] => {
  const pts = c.rings[0];
  return [name, [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]];
});

function paintBase(canvas: HTMLCanvasElement, relief: ImageBitmap, picked: Set<Region>, routes: [number, number][][], wash: HTMLCanvasElement | undefined, cover: boolean) {
  const ctx = canvas.getContext('2d')!;
  const province = ringsPath(boundaries.province.rings);
  const outside = new Path2D();
  outside.rect(0, 0, TW, TH);
  outside.addPath(province);

  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(relief, 0, 0, TW, TH);

  // 省外：去掉大半颜色，罩一层纸色
  ctx.save();
  ctx.clip(outside, 'evenodd');
  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = 'rgba(128, 128, 128, 0.75)';
  ctx.fillRect(0, 0, TW, TH);
  ctx.globalCompositeOperation = 'source-over';
  // 罩纸色：紧贴省界五成多，越往外越厚，山体的明暗跟着一起褪掉（没有距离场时照旧罩一层匀的）
  if (wash) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(wash, 0, 0, TW, TH);
  } else {
    ctx.fillStyle = 'rgba(239, 232, 219, 0.55)';
    ctx.fillRect(0, 0, TW, TH);
  }
  // 省界外侧一圈很淡的影子，只让省界略显出来（原来那圈深影子像一块浮起的板子，2026-12-10 调淡）
  ctx.shadowColor = 'rgba(60, 42, 25, 0.16)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#000';
  ctx.fill(province);
  ctx.restore();

  // 片区淡色；有片区筛选时其余片区罩一层纸色
  ctx.save();
  ctx.clip(province);
  ctx.globalCompositeOperation = 'multiply';
  for (const [name, c] of Object.entries(boundaries.cities)) {
    const region = regionOfCity(name);
    const off = picked.size > 0 && !picked.has(region);
    ctx.globalAlpha = off ? 0.03 : 0.12;
    ctx.fillStyle = REGION_COLOR[region];
    ctx.fill(ringsPath(c.rings));
  }
  ctx.globalCompositeOperation = 'source-over';
  for (const [name, c] of Object.entries(boundaries.cities)) {
    if (picked.size > 0 && !picked.has(regionOfCity(name))) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = BG;
      ctx.fill(ringsPath(c.rings));
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // 河流：省内深一些，省外淡
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const pass of ['out', 'in'] as const) {
    ctx.save();
    if (pass === 'in') ctx.clip(province);
    else ctx.clip(outside, 'evenodd');
    ctx.strokeStyle = pass === 'in' ? '#4f84a6' : '#8eaabb';
    for (const r of rivers.rivers) {
      ctx.globalAlpha = pass === 'in' ? (r.major ? 0.9 : 0.75) : 0.6;
      ctx.lineWidth = r.major ? 5 : 2.8;
      for (const l of r.lines) {
        ctx.beginPath();
        l.forEach(([x, y], i) => (i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y))));
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // 封面上省界画在底图里：外面一圈白光，里面一道深线。地图上能拉近，界线另用真线画（见 createTerrainView 的“界线”），底图里不画
  if (cover) {
    ctx.strokeStyle = 'rgba(255, 252, 245, 0.85)';
    ctx.lineWidth = 11;
    ctx.stroke(province);
    ctx.strokeStyle = 'rgba(120, 52, 38, 0.85)';
    ctx.lineWidth = 3.4;
    ctx.stroke(province);
  }

  // 建议路线：白边衬底，朱红虚线，画在地面上，随地形起伏
  for (const l of routes) {
    const path = new Path2D();
    l.forEach(([lng, lat], i) => (i ? path.lineTo(px(lng), py(lat)) : path.moveTo(px(lng), py(lat))));
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 252, 245, 0.9)';
    ctx.lineWidth = 16;
    ctx.stroke(path);
    ctx.setLineDash([26, 14]);
    ctx.strokeStyle = 'rgba(156, 59, 46, 0.95)';
    ctx.lineWidth = 7;
    ctx.stroke(path);
    ctx.setLineDash([]);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 市名：封面上平铺在地上；地图上是和建筑名一层的标签（main.ts 的 layoutLabels）
  ctx.font = `600 36px 'Songti SC', 'Noto Serif SC', serif`;
  for (const [name, [lng, lat]] of cover ? CITY_AT : []) {
    const x = px(lng);
    const y = py(lat);
    const label = name.replace(/市$/, '').split('').join(' ');
    const off = picked.size > 0 && !picked.has(regionOfCity(name));
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(251, 248, 242, 0.8)';
    ctx.strokeText(label, x, y);
    ctx.fillStyle = off ? 'rgba(122, 111, 98, 0.35)' : 'rgba(84, 70, 56, 0.78)';
    ctx.fillText(label, x, y);
  }
  // 四邻省区，只作方位
  ctx.font = `48px 'Songti SC', 'Noto Serif SC', serif`;
  ctx.fillStyle = 'rgba(122, 111, 98, 0.5)';
  for (const [name, lng, lat] of NEIGHBORS) ctx.fillText(name, px(lng), py(lat));

  // 黄河、汾河的名字顺着河道写
  ctx.font = `italic 30px 'Songti SC', 'Noto Serif SC', serif`;
  ctx.fillStyle = 'rgba(52, 96, 126, 0.95)';
  ctx.strokeStyle = 'rgba(251, 248, 242, 0.85)';
  for (const r of rivers.rivers.filter((r) => r.major)) {
    const l = r.lines.reduce((a, b) => (b.length > a.length ? b : a));
    for (const at of [0.3, 0.7]) {
      const i = Math.floor(l.length * at);
      const [x0, y0] = [px(l[i][0]), py(l[i][1])];
      const [x1, y1] = [px(l[i + 1][0]), py(l[i + 1][1])];
      let ang = Math.atan2(y1 - y0, x1 - x0);
      if (ang > Math.PI / 2) ang -= Math.PI;
      if (ang < -Math.PI / 2) ang += Math.PI;
      ctx.save();
      ctx.translate(x0, y0);
      ctx.rotate(ang);
      ctx.lineWidth = 6;
      ctx.strokeText(r.name, 0, -20);
      ctx.fillText(r.name, 0, -20);
      ctx.restore();
    }
  }
}

/** 把渐隐系数写进透明度贴图，像素中心与地形顶点对齐 */
function fadeTexture(w: number, h: number, fade: (k: number) => number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const image = ctx.createImageData(w, h);
  const { data } = image;
  for (let k = 0; k < w * h; k++) {
    const a = Math.round(fade(k) * 255);
    data[k * 4] = data[k * 4 + 1] = data[k * 4 + 2] = a;
    data[k * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.repeat.set((w - 1) / w, (h - 1) / h);
  tex.offset.set(0.5 / w, 0.5 / h);
  return tex;
}

// ---------- 视图 ----------
export async function createTerrainView(wrap: HTMLElement): Promise<MapView> {
  const [elev, smallRelief] = await Promise.all([
    required(meta.dem, loadDem),
    loadImage(meta.reliefSmall, false).catch(() => null),
  ]);
  // 小图不可用时先读同一幅底图的中等尺寸，尽量不让弱网读者等整张大图。
  const firstRelief = smallRelief ?? await loadImage(meta.reliefMid, false).catch(() => null);
  let relief = firstRelief ?? await required(meta.relief, reload => loadImage(meta.relief, false, reload));
  const DW = meta.demWidth;
  const DH = meta.demHeight;
  const mask = provinceMask(DW, DH, 5);
  const heightAt = (k: number) => elev[k] * (0.45 + 0.55 * mask[k]);
  const distances = wobbledDistances(provinceDistances(DW, DH), DW, DH);
  const fade = distances.map((km) => 1 - smooth(FADE_START_KM, FADE_END_KM, km));
  const flat = distances.map((km) => 1 - smooth(FLAT_KM[0], FLAT_KM[1], km));
  const wash = washCanvas(distances, DW, DH);

  const canvas = document.createElement('canvas');
  canvas.className = 'terrain';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '山西国保立体地图。图上的点在右栏的搜索和精选建筑里都能打开');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  wrap.prepend(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);

  // 地形网格：每个高程格一个顶点
  const geo = new THREE.PlaneGeometry(W, H, DW - 1, DH - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const yAt = new Float32Array(DW * DH);
  for (let j = 0; j < DH; j++) {
    for (let i = 0; i < DW; i++) {
      const k = j * DW + i;
      yAt[k] = (heightAt(k) / M_PER_UNIT) * EXAGGERATION * flat[k];
      pos.setY(k, yAt[k]);
    }
  }
  geo.computeVertexNormals();
  /** 地面高度（世界坐标），给点位用 */
  const groundY = (lng: number, lat: number) => {
    const gx = Math.min(DW - 1.001, Math.max(0, ((lng - meta.lng0) / (meta.lng1 - meta.lng0)) * (DW - 1)));
    const gy = Math.min(DH - 1.001, Math.max(0, ((meta.lat1 - lat) / (meta.lat1 - meta.lat0)) * (DH - 1)));
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const fx = gx - i;
    const fy = gy - j;
    const at = (a: number, b: number) => yAt[b * DW + a];
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  };

  const texCanvas = document.createElement('canvas');
  texCanvas.width = TW;
  texCanvas.height = TH;
  let pickedNow: Set<Region> = new Set();
  let routesNow: [number, number][][] = [];
  let sampleCover = !!wrap.closest('.cover-on');
  const coverSites: [number, number][] = coverStops
      .map((id) => units.find((u) => u.id === id)?.location)
      .filter((l): l is NonNullable<typeof l> => !!l)
      .map((l) => [l.lng, l.lat]);
  paintBase(texCanvas, relief, pickedNow, routesNow, wash, sampleCover);
  const tex = new THREE.CanvasTexture(texCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const groundMat = new THREE.MeshLambertMaterial({
    map: tex, alphaMap: fadeTexture(DW, DH, (k) => fade[k]), transparent: true, alphaTest: 1 / 255,
  });
  const softU = { value: 0 };
  if (coverSites.length) {
    const softTex = new THREE.CanvasTexture(softenSites(coverSites));
    groundMat.onBeforeCompile = (sh) => {
      sh.uniforms.uSoft = { value: softTex };
      sh.uniforms.uSoftK = softU;
      sh.uniforms.uPaper = { value: new THREE.Color(BG) };
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', 'uniform sampler2D uSoft;\nuniform float uSoftK;\nuniform vec3 uPaper;\nvoid main() {')
        .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uPaper, texture2D(uSoft, vMapUv).a * uSoftK);\n#include <tonemapping_fragment>');
    };
  }
  const ground = new THREE.Mesh(geo, groundMat);
  scene.add(ground);

  // 宣纸上的投影沿用同一份距离场，边缘更软，向东南略偏。
  const terrainShadow = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({
    color: INK, opacity: 0.06, transparent: true, depthWrite: false,
    alphaMap: fadeTexture(DW, DH, (k) => 1 - smooth(FADE_START_KM, 100, distances[k])),
  }));
  terrainShadow.rotation.x = -Math.PI / 2;
  terrainShadow.position.set(4, -1, 6);
  terrainShadow.renderOrder = -1;
  scene.add(terrainShadow);

  // 底图已经烘焙了山体阴影，实时光只补一点立体感：光从西北来，平地亮度约等于底图本色。
  // three.js 的漫反射要除以 π，所以光强乘回 π
  const sun = new THREE.DirectionalLight(0xfff6e8, 0.42 * Math.PI);
  sun.position.set(-1, 1.1, -0.8);
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0xffffff, 0.73 * Math.PI));

  // ---------- 界线 ----------
  // 贴地的真线，粗细按屏幕像素定，拉近了还是利落的一道；山挡住的地方照样被挡住。封面上不显示（那里画在底图里）
  const borderMats: LineMaterial[] = [];
  /** 市界、省界的白边、省界：看全省时、拉到最近时各多粗（屏幕像素） */
  const BORDER_PX = [[0.9, 1.4], [2.8, 4.4], [1, 1.8]];
  const borders = new THREE.Group();
  borders.visible = !sampleCover;
  scene.add(borders);
  {
    /** 每段不超过一个高程格，线才贴着起伏走，不钻进山里 */
    const drape = (l: [number, number][]) => {
      const out: number[] = [];
      const cell = (meta.lng1 - meta.lng0) / (DW - 1);
      l.forEach(([lng, lat], i) => {
        const [x0, y0] = l[Math.max(0, i - 1)];
        const n = i ? Math.max(1, Math.ceil(Math.max(Math.abs(lng - x0), Math.abs(lat - y0)) / cell)) : 1;
        for (let k = i ? 1 : n; k <= n; k++) {
          const x = x0 + ((lng - x0) * k) / n;
          const y = y0 + ((lat - y0) * k) / n;
          out.push(toX(x), groundY(x, y), toZ(y));
        }
      });
      return out;
    };
    // 颜色都不透明：半透明的线每个拐点两段相叠，会露出一串深点
    const add = (lines: [number, number][][], order: number, opts: { color: string; linewidth: number; dash?: [number, number] }) => {
      const m = new LineMaterial({ color: opts.color, linewidth: opts.linewidth, dashed: !!opts.dash,
        ...(opts.dash && { dashSize: opts.dash[0], gapSize: opts.dash[1] }), depthWrite: false });
      m.transparent = true; // 地面算半透明的，先画；线跟在它后面画
      // 往镜头让 1.5 个单位（屏幕上的位置不变），不和自己脚下的山坡抢；再多就压到针头上了
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );', `$&
          start.xyz *= 1.0 - 1.5 / length( start.xyz );
          end.xyz *= 1.0 - 1.5 / length( end.xyz );`);
      };
      borderMats.push(m);
      // 所有折线拆成一段段放进一个网格，一次画完；虚线的长度接着往下算，不会每段从头来
      const geo = new LineSegmentsGeometry();
      geo.setPositions(lines.flatMap((l) => {
        const p = drape(l);
        const seg: number[] = [];
        for (let i = 3; i < p.length; i += 3) seg.push(p[i - 3], p[i - 2], p[i - 1], p[i], p[i + 1], p[i + 2]);
        return seg;
      }));
      const mesh = new LineSegments2(geo, m);
      if (opts.dash) mesh.computeLineDistances();
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      borders.add(mesh);
    };
    add(cityLines(), 0.2, { color: '#fffcf5', linewidth: BORDER_PX[0][0], dash: [2.6, 1.9] });
    const outer = provinceLines();
    add(outer, 0.3, { color: '#f7f0e4', linewidth: BORDER_PX[1][0] });
    add(outer, 0.4, { color: '#8a4a3a', linewidth: BORDER_PX[2][0] });
  }

  // ---------- 点位 ----------
  const located = units.filter((u) => u.location);
  const n = located.length;
  const idx = new Map(located.map((u, i) => [u.id, i]));
  /** 封面最后停的镜头（全省）：finalPos、finalOutline 用 */
  const finalCam = () => {
    const fc = camera.clone();
    fc.position.copy(FULL_TARGET).addScaledVector(FULL_DIR, fullDist);
    fc.up.copy(camera.up);
    fc.lookAt(FULL_TARGET);
    fc.updateMatrixWorld();
    return fc;
  };
  const base = located.map((u) => new THREE.Vector3(toX(u.location!.lng), groundY(u.location!.lng, u.location!.lat), toZ(u.location!.lat)));
  const rank = located.map(rankOf);
  const radius = located.map(pointRadius);
  /** 针的长度（屏幕像素）：S 级最长 */
  const stemPx = rank.map((r) => (r === 'B' ? 14 : r === 'A' ? 22 : 34));
  const regionColor = located.map((u) => new THREE.Color(REGION_COLOR[u.region]));
  const rise = new Float32Array(n).fill(1);
  const vis = new Float32Array(n).fill(1);
  const riseTo = new Float32Array(n).fill(1);
  const visTo = new Float32Array(n).fill(1);
  const headPos = located.map(() => new THREE.Vector3());
  const screen = located.map(() => ({ x: 0, y: 0, r: 0, gx: 0, gy: 0, ok: false }));

  const sphere = new THREE.SphereGeometry(1, 20, 14);
  const heads = new THREE.InstancedMesh(sphere, new THREE.MeshLambertMaterial(), n);
  // 点由里到外三层：点心、一圈浅色边（S 级金色，其余白色）、S/A 级再加一道深色细线
  const rims = new THREE.InstancedMesh(sphere, new THREE.MeshBasicMaterial({ side: THREE.BackSide }), n);
  const lines = new THREE.InstancedMesh(sphere, new THREE.MeshBasicMaterial({ side: THREE.BackSide }), n);
  const stemGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
  stemGeo.translate(0, 0.5, 0);
  const stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.6 }), n);
  // 针脚下一小片影子，让针“立”在地上
  const shadowGeo = new THREE.CircleGeometry(1, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadows = new THREE.InstancedMesh(shadowGeo, new THREE.MeshBasicMaterial({ color: 0x3a2a1a, transparent: true, opacity: 0.22, depthWrite: false }), n);
  for (const m of [heads, rims, lines, stems, shadows]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
  }
  ground.renderOrder = 0;
  shadows.renderOrder = 1;

  // ---------- 地上的光圈 ----------
  // 三种：S 级点脚下一圈圈往外漾（呼吸）；选中的点脚下朱红光圈；时间轴上刚亮起的点漾一下（涟漪）。
  // 共用一个实例网格：每个实例一张平放的方片，着色器按半径画一道柔和的环，age（0–1）越大越淡。
  // 不做深度测试：光圈放大后会碰到山坡，被地形切掉一半反而难看。系统要求减少动效时都不画。
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RING_MAX = 160;
  const ringGeo = new THREE.PlaneGeometry(2, 2);
  ringGeo.rotateX(-Math.PI / 2);
  const ringAge = new THREE.InstancedBufferAttribute(new Float32Array(RING_MAX), 1);
  ringAge.setUsage(THREE.DynamicDrawUsage);
  ringGeo.setAttribute('age', ringAge);
  const rings = new THREE.InstancedMesh(
    ringGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        attribute float age;
        varying vec2 vUv;
        varying float vAge;
        varying vec3 vColor;
        void main() {
          vUv = uv * 2.0 - 1.0;
          vAge = age;
          vColor = instanceColor;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        varying float vAge;
        varying vec3 vColor;
        void main() {
          float d = length(vUv);
          float ring = smoothstep(0.70, 0.88, d) * (1.0 - smoothstep(0.90, 1.0, d));
          float glow = 0.18 * (1.0 - smoothstep(0.0, 0.9, d));
          float a = (ring + glow) * pow(1.0 - vAge, 1.6);
          if (a < 0.004) discard;
          gl_FragColor = vec4(vColor, min(1.0, a * 1.1));
        }`,
    }),
    RING_MAX,
  );
  rings.setColorAt(0, ACCENT);
  rings.frustumCulled = false;
  rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rings.renderOrder = 2;
  rings.count = 0;
  scene.add(rings);
  /** 刚亮起的点：点的序号和亮起的时刻 */
  const ripples: { i: number; t0: number }[] = [];
  const RIPPLE_MS = 1400;
  const PULSE_MS = 2600;
  /** 第一次 setPoints 是页面刚打开，全部点一起亮，不漾 */
  let primed = false;
  const tmpC = new THREE.Color();
  for (let i = 0; i < n; i++) {
    heads.setColorAt(i, regionColor[i]);
    rims.setColorAt(i, INK);
    lines.setColorAt(i, INK);
  }

  // ---------- 封面航线（2026-12-10 起的样片，2026-12-14 改成默认） ----------
  // 23 处 S、A 级按四条建议路线（data/routes.json）首尾相接：晋南 → 晋中 → 晋东南 → 晋北，每条倒过来走（都从南往北）。
  // 这个片区顺序是试遍各种顺序、正反走法后挑的：连接线互不交叉、总长最短（先去晋东南会和晋南那段交叉成 X）。
  // 片区里的线和地图上的建议路线是同一份数据；只有片区之间的三段连接是封面另加的。
  // 线贴地画成平滑曲线，宽度按屏幕像素固定（远近一样粗）。像彗星：线头约 120 公里是朱砂实线加宣纸白描边（最前面一小段偏暖金），
  // 往后退成细而淡的线（描边也淡掉），最后随镜头拉高整条淡出。借粗线材质的虚线模式拿到“沿线走了多远”，
  // 在着色器里按离线头的距离调线宽和透明度（见 cometMat）。
  // 线头一团暖光；每到一站闪一下、地上漾开一圈光环。
  // 每段的时长 = 固定停顿 + 按距离算的一小段：片区里的近站走得慢，片区之间的长跳走得快。
  // spot 是“只看重点”的程度（1 = 封面：地图上的针藏起，改由封面画贴地的小印）；
  // front 是线走到哪（0–1，按站均分：第 k 站在 k/(站数-1)）。
  const isB = rank.map((r) => r === 'B');
  const eff = new Float32Array(n).fill(1);
  let spot = 0;
  let spotAnim: { t0: number; dur: number; from: number; to: number } | null = null;
  let front = 1;
  const routeAt = new Float32Array(n).fill(0);
  const stops = coverStops
    .map((id) => idx.get(id))
    .filter((i): i is number => i !== undefined);
  const ROUTE_N = 1400;
  const LEAD = 1100; // 镜头先从全省落下来，线再开始走
  const COMET = 120000 / M_PER_UNIT; // 线头实线那一段的长度（世界单位，约 120 公里）
  const legT: number[] = []; // 走到第 k 站的时刻（毫秒，从航线开始算）
  const legKm: number[] = [];
  const arrT: number[] = []; // 到第 k 站的时刻
  const depT: number[] = []; // 离开第 k 站的时刻（停的站比到站晚）
  // 开场节奏（2026-12-14，外部评估 3.3，作者看过样片 ?pace=b 定为默认）：在起点永乐宫和晋祠、佛光寺、应县木塔各停 0.9 秒、
  // 镜头压近一点，晋南、晋中、晋北各有一处落脚；其余各段按比例加快，从第一站到最后一站的总时长和原来一样（约 15 秒）
  const HOLD_IDS = new Set(['1-0093-3-046', '1-0085-3-038', '1-0080-3-033', '1-0071-3-024']);
  const HOLD = 900;
  let routePts: THREE.Vector3[] = [];
  const routeLen: number[] = []; // 从起点沿线走到第 k 个采样点的距离（世界单位）
  const lineMats: LineMaterial[] = [];
  const comet = { end: { value: 0 }, head: { value: 0 }, len: { value: COMET } };
  let routeGeo: LineGeometry | null = null;
  let routeCore: Line2 | null = null;
  let routeCase: Line2 | null = null;
  let cometFade: number | null = null; // 拉高镜头时用同一个系数淡去描边和朱砂线
  let routePlaying = false;
  /** 彗星线的材质：faint 是线尾的不透明度倍数，thin 是线尾的线宽倍数 */
  const cometMat = (color: THREE.ColorRepresentation, width: number, faint: number, thin: number, glow = 0) => {
    const m = new LineMaterial({ color, linewidth: width, dashed: true, transparent: true, depthTest: false, depthWrite: false });
    m.dashScale = 1;
    const head = `uniform float uEnd;\nuniform float uHead;\nuniform float uLen;\n`;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uEnd = comet.end;
      sh.uniforms.uHead = comet.head;
      sh.uniforms.uLen = comet.len;
      sh.vertexShader = head + sh.vertexShader.replace(
        'offset *= linewidth;',
        `float cometD = ( position.y < 0.5 ) ? lineDistanceStart : lineDistanceEnd;
        offset *= linewidth * mix( ${thin.toFixed(3)}, 1.0, smoothstep( uHead - uLen, uHead, cometD ) );`,
      );
      sh.fragmentShader = head + sh.fragmentShader.replace(
        // 线段两端的圆头：实线那段留着（拐弯处才不断），淡线那段丢掉（半透明的圆头互相叠，接缝处会深一块）
        'if ( vUv.y < - 1.0 || vUv.y > 1.0 ) discard; // discard endcaps',
        'if ( abs( vUv.y ) > 1.0 && smoothstep( uHead - uLen, uHead, vLineDistance ) < 0.6 ) discard;',
      ).replace(
        'if ( mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize ) discard; // todo - FIX',
        `if ( vLineDistance > uEnd ) discard;
        alpha *= mix( ${faint.toFixed(3)}, 1.0, smoothstep( uHead - uLen, uHead, vLineDistance ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 1.0, 0.80, 0.50 ), ${glow.toFixed(3)} * smoothstep( uHead - uLen * 0.35, uHead, vLineDistance ) );`,
      );
    };
    m.customProgramCacheKey = () => `comet-${faint}-${thin}-${glow}`;
    lineMats.push(m);
    return m;
  };
  if (stops.length > 1) {
    const toLngLat = (x: number, z: number) => [x / (K * S) + LNG_C, LAT_C - z / S] as const;
    const flatCurve = new THREE.CatmullRomCurve3(stops.map((i) => new THREE.Vector3(base[i].x, 0, base[i].z)), false, 'centripetal');
    routePts = Array.from({ length: ROUTE_N + 1 }, (_, k) => {
      const p = flatCurve.getPoint(k / ROUTE_N);
      const [lng, lat] = toLngLat(p.x, p.z);
      return new THREE.Vector3(p.x, groundY(lng, lat) + 1.2, p.z);
    });
    routePts.forEach((p, k) => routeLen.push(k ? routeLen[k - 1] + p.distanceTo(routePts[k - 1]) : 0));
    stops.forEach((i, k) => (routeAt[i] = k / (stops.length - 1)));
    legT.push(0);
    for (let k = 1; k < stops.length; k++) {
      const km = (Math.hypot(base[stops[k]].x - base[stops[k - 1]].x, base[stops[k]].z - base[stops[k - 1]].z) * M_PER_UNIT) / 1000;
      legKm.push(km);
      legT.push(legT[k - 1] + 430 + (km / 300) * 1000);
    }
    // 到站、出站时刻：重点站停一下（出站比到站晚），其余各段按比例加快，总时长不变
    const holdAt = (k: number) => (HOLD_IDS.has(located[stops[k]].id) ? HOLD : 0);
    const holds = stops.reduce((s, _, k) => s + holdAt(k), 0);
    const scale = Math.max(0.5, (legT[stops.length - 1] - holds) / legT[stops.length - 1]);
    let cur = 0;
    for (let k = 0; k < stops.length; k++) {
      if (k) cur += (legT[k] - legT[k - 1]) * scale;
      arrT.push(cur);
      cur += holdAt(k);
      depT.push(cur);
    }
    routeGeo = new LineGeometry();
    routeGeo.setPositions(routePts.flatMap((p) => [p.x, p.y, p.z]));
    routeCase = new Line2(routeGeo, cometMat(0xfffdf9, 11, 0, 0.25));
    routeCore = new Line2(routeGeo, cometMat(ACCENT, 5, 0.42, 0.32, 0.85));
    for (const l of [routeCase, routeCore]) {
      l.computeLineDistances();
      l.frustumCulled = false;
      l.visible = false; // 只有首播时才画，封面恢复时也不重现
      scene.add(l);
    }
    routeCase.renderOrder = 1;
    routeCore.renderOrder = 2;
  }
  /** 一张径向渐变的发光贴图 */
  const glowTex = (stops: [number, string][]) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, col] of stops) grd.addColorStop(at, col);
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  };
  // 线头的光：中心一点亮白，外面一大圈暖金光晕，再一道很淡的横向光芒（像镜头里的光斑）
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex([[0, 'rgba(255,255,250,1)'], [0.25, 'rgba(255,238,196,0.95)'], [0.55, 'rgba(242,182,104,0.4)'], [1, 'rgba(214,120,60,0)']]),
    transparent: true, depthTest: false, depthWrite: false,
  }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex([[0, 'rgba(255,214,150,0.55)'], [0.5, 'rgba(240,170,90,0.18)'], [1, 'rgba(220,130,60,0)']]),
    transparent: true, depthTest: false, depthWrite: false,
  }));
  const streak = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex([[0, 'rgba(255,240,210,0.7)'], [0.35, 'rgba(255,220,170,0.2)'], [1, 'rgba(255,200,140,0)']]),
    transparent: true, depthTest: false, depthWrite: false,
  }));
  let flashT = -1e9; // 上一次到站闪光的时刻
  const ahead: { x: number; y: number }[] = []; // 线头和前面一段线在屏幕上的位置（routeAhead）
  const AHEAD = 260000 / M_PER_UNIT;
  const flashes: { i: number; t0: number }[] = []; // 到站时地上漾开的光环
  const FLASH_MS = 1100;
  halo.renderOrder = 4;
  streak.renderOrder = 5;
  spark.renderOrder = 6;
  for (const sp of [halo, streak, spark]) {
    sp.visible = false;
    scene.add(sp);
  }
  /** 线画到 front；线头那段实线、往后的淡线都在着色器里按距离算 */
  function setRouteDraw(now = performance.now()) {
    if (!routeGeo) return;
    if (cometFade !== null && now - cometFade >= 1000) {
      cometFade = null;
      routePlaying = false;
    }
    if (!routePlaying) {
      routeCase!.visible = routeCore!.visible = false;
      lineMats[0].opacity = lineMats[1].opacity = 0;
      return;
    }
    const kf = front * ROUTE_N;
    const k0 = Math.min(ROUTE_N, Math.floor(kf));
    const k1 = Math.min(ROUTE_N, k0 + 1);
    const d = routeLen[k0] + (routeLen[k1] - routeLen[k0]) * (kf - k0);
    comet.end.value = d;
    comet.head.value = d;
    const opacity = spot * (cometFade === null ? 1 : 1 - Math.max(0, (now - cometFade) / 1000));
    routeCase!.visible = routeCore!.visible = opacity > 0 && d > 0;
    lineMats[0].opacity = 0.95 * opacity;
    lineMats[1].opacity = opacity;
    spark.position.copy(routePts[k0]).lerp(routePts[k1], kf - k0);
    halo.position.copy(spark.position);
    streak.position.copy(spark.position);
  }

  // ---------- 相机 ----------
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 6000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;
  controls.minDistance = 30;
  controls.maxDistance = 2000;
  controls.maxPolarAngle = 1.22;
  // 左键拖动平移；按住 Shift 或 ⌘ 再拖动是转视角（OrbitControls 自带）；右键拖动也转视角
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

  // 全省视图：从南边斜着往北看
  const provincePts = boundaries.province.rings.flat();
  const pLng = provincePts.map((p) => p[0]);
  const pLat = provincePts.map((p) => p[1]);
  const FULL_TARGET = new THREE.Vector3(toX((Math.min(...pLng) + Math.max(...pLng)) / 2), 0, toZ((Math.min(...pLat) + Math.max(...pLat)) / 2) + 50);
  const TILT = 0.62;
  const FULL_DIR = new THREE.Vector3(0, Math.cos(TILT), Math.sin(TILT));
  let fullDist = 1000;
  // 画面上下被按钮、提示盖住的高度（像素），见 setInsets
  let insetT = 0;
  let insetB = 0;
  // 电脑上右栏浮在地图右边盖住的宽度（像素）：insetR 是要让到的，offR 是眼下让了多少（进地图时跟着右栏慢慢让）
  let insetR = 0;
  let offR = 0;
  let offY = 0;
  let slide: { t0: number; dur: number; from: number; fromY: number } | null = null;
  const fullDistance = () => {
    // 让全省（约 350 × 620 单位）装进画面；上下右有东西盖着时，装进露出来的那一块
    const vfov = (camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const h = wrap.clientHeight || 1;
    const w = wrap.clientWidth || 1;
    const free = Math.max(h * 0.5, h - insetT - insetB);
    const freeW = Math.max(w * 0.4, w - Math.abs(insetR)); // 负数是左边让出（封面）
    const byH = ((640 * Math.cos(TILT) * 1.02) / (2 * Math.tan(vfov / 2))) * (h / free);
    const byW = ((400 * 1.05) / (2 * Math.tan(hfov / 2))) * (w / freeW);
    // 封面（右边让出是负数）上全省放大一成：留给全省的那块本来就空，作者嫌页面上显得小（2026-12-19）
    return Math.max(byH, byW) * (insetR < 0 ? 0.98 : 1.08);
  };
  /** 把画面中心挪到露出来那一块的中间：上下盖住的不一样多时上下挪，右边盖住时往左挪 */
  function applyOffset() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;
    if (offY || offR) camera.setViewOffset(w, h, offR / 2, offY, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  // 封面上镜头极慢地左右漂（drift）：绕竖轴左右摆一个小角度，一个来回约 40 秒
  let drifting = false;
  let coverBusy = true;
  let driftT0 = 0;
  let driftTheta = 0;
  const DRIFT_AMP = 0.07;
  const DRIFT_MS = 40000;

  // 航线上镜头的状态：看的中心、距离、水平朝向、俯仰，各带一个速度，按“临界阻尼弹簧”平滑追目标（速度连续，不会一停一冲）
  let tour: { t0: number; onReach: (id: string) => void; onDone: () => void; onEnd?: () => void; reached: Set<number>; ending: boolean } | null = null;
  const cam = { t: new THREE.Vector3(), tv: new THREE.Vector3(), d: 0, dv: 0, yaw: 0, yawv: 0, pol: 0, polv: 0 };
  const damp = (cur: number, to: number, vel: number, time: number, dt: number): [number, number] => {
    const omega = 2 / time;
    const x = omega * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = cur - to;
    const temp = (vel + omega * change) * dt;
    return [to + (change + temp) * e, (vel - omega * temp) * e];
  };
  let pendingRelief: ImageBitmap | null = null;
  let tourEndedAt = 0;
  /** out：开场落下来；lift：路上抬多高；pick：点选一座飞过去 */
  let fly: { t0: number; dur: number; fromT: THREE.Vector3; toT: THREE.Vector3; fromP: THREE.Vector3; toP: THREE.Vector3; out?: boolean; lift?: number; pick?: boolean; cover?: boolean } | null = null;
  function flyTo(target: THREE.Vector3, dist: number, dir?: THREE.Vector3, dur = 900) {
    const d = dir ?? camera.position.clone().sub(controls.target).normalize();
    fly = { t0: performance.now(), dur, fromT: controls.target.clone(), toT: target.clone(), fromP: camera.position.clone(), toP: target.clone().addScaledVector(d, dist) };
  }
  /** 绕竖轴转 da、改变俯仰到 polar（不传就不变） */
  function orbit(da: number, polar?: number, dur = 500) {
    const off = camera.position.clone().sub(controls.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    sph.theta += da;
    if (polar !== undefined) sph.phi = polar;
    sph.makeSafe();
    const dir = new THREE.Vector3().setFromSpherical(sph).normalize();
    flyTo(controls.target, sph.radius, dir, dur);
  }

  let dirty = true;
  let ver = 0;
  /** 封面上画布往上多画一截，伸到页头底下（像素）。取景、投影仍按地图那一块算，点位、抠图的位置都不变 */
  let bleed = 0;
  function draw() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!bleed || !w || !h) return renderer.render(scene, camera);
    camera.setViewOffset(w, h, offR / 2, offY - bleed, w, h + bleed);
    renderer.render(scene, camera);
    applyOffset();
  }
  function resize() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h + bleed, false);
    for (const m of [...lineMats, ...borderMats]) m.resolution.set(w, h + bleed);
    camera.aspect = w / h;
    applyOffset();
    fullDist = fullDistance();
    controls.maxDistance = fullDist * 1.6;
    dirty = true;
  }
  new ResizeObserver(resize).observe(wrap);
  resize();
  camera.position.copy(FULL_TARGET).addScaledVector(FULL_DIR, fullDist);
  controls.target.copy(FULL_TARGET);
  controls.update();
  controls.addEventListener('change', () => (dirty = true));
  // 读者自己动了地图，就不再漂
  controls.addEventListener('start', () => (drifting = false));

  // 平移不要跑出山西太远
  const LIMIT_X = W * 0.32;
  const LIMIT_Z = H * 0.36;

  let selected = -1;
  let hovered = -1;
  /** 立着建筑图的那一点（stand.ts）和它的针收掉了几成 */
  let standing = -1;
  const sunk = new Float32Array(n);
  let masked: (x: number, y: number) => boolean = () => false;
  let visible = true;
  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const v = new THREE.Vector3();
  let last = performance.now();
  let lastIdle = 0;
  const SETTLE = 1e-3;

  function frame(now: number) {
    // 只给定格样片的漂移限帧，镜头过渡和图签正在动时仍逐帧投影。
    if (sampleCover && drifting && !coverBusy && !fly && !slide && !spotAnim && !tour && cometFade === null && now - last < 32) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!visible) return;
    if (slide) {
      const k = Math.max(0, Math.min(1, (now - slide.t0) / slide.dur));
      // 右栏与镜头共享平滑曲线。上下署名、标题让出的空间也一起走，避免点击那一帧跳高。
      const e = k * k * (3 - 2 * k);
      offY = slide.fromY + ((insetB - insetT) / 2 - slide.fromY) * e;
      offR = slide.from + (insetR - slide.from) * e;
      if (k >= 1) slide = null;
      applyOffset();
      dirty = true;
    }
    if (cometFade !== null && !tour) {
      setRouteDraw(now);
      dirty = true;
    }
    if (spotAnim) {
      const k = Math.min(1, (now - spotAnim.t0) / spotAnim.dur);
      spot = spotAnim.from + (spotAnim.to - spotAnim.from) * (k * k * (3 - 2 * k));
      if (k >= 1) spotAnim = null;
      dirty = true;
    }
    if (tour && routeGeo) {
      const t = now - tour.t0 - LEAD;
      const last = stops.length - 1;
      let leg = 0;
      while (leg < last - 1 && t >= depT[leg + 1]) leg++;
      let holding = false;
      if (t <= 0) front = 0;
      else if (t < depT[0]) {
        // 停在起点上
        front = 0;
        holding = true;
      } else if (t >= arrT[last]) front = 1;
      else if (t >= arrT[leg + 1]) {
        // 停在重点站上
        front = (leg + 1) / last;
        holding = true;
      } else {
        // 每段到站前慢下来、出站后加快，但不停死：一半按缓动、一半匀速
        const k = Math.min(1, Math.max(0, (t - depT[leg]) / (arrT[leg + 1] - depT[leg])));
        const e = 0.55 * (k * k * (3 - 2 * k)) + 0.45 * k;
        front = (leg + e) / last;
      }
      for (let k = 0; k <= last; k++) {
        const i = stops[k];
        if (routeAt[i] <= front + 1e-6 && !tour.reached.has(i)) {
          tour.reached.add(i);
          flashT = now;
          if (!STILL) flashes.push({ i, t0: now });
          tour.onReach(located[i].id);
        }
      }
      // 镜头要去的地方：线头前面一点；近站压低、长跳抬高；朝向偏向前进方向（不超过 ±0.55 弧度）
      let toT: THREE.Vector3;
      let toD: number;
      let toYaw: number;
      let toPol: number;
      let time = 0.6;
      if (front >= 1 && t > depT[last] + 500 && !tour.ending) {
        tour.ending = true;
        cometFade = now;
        tour.onEnd?.();
      }
      if (tour.ending) {
        toT = FULL_TARGET;
        toD = fullDist;
        toYaw = 0;
        toPol = TILT;
        time = 0.75;
      } else {
        const kf = Math.min(ROUTE_N, Math.round(Math.min(1, front + (holding ? 0 : 0.08 / last)) * ROUTE_N));
        toT = routePts[kf].clone().setY(0);
        const km = legKm[leg] ?? 50;
        toD = Math.min(600, 300 + km * 1.1) * (holding ? 0.72 : 1);
        const a = routePts[Math.max(0, kf - 20)];
        const b = routePts[Math.min(ROUTE_N, kf + 20)];
        toYaw = Math.max(-0.55, Math.min(0.55, Math.atan2(-(b.x - a.x), -(b.z - a.z))));
        toPol = 0.92 - Math.min(0.12, km / 2000);
      }
      const dts = Math.min(0.05, dt);
      for (const ax of ['x', 'y', 'z'] as const) [cam.t[ax], cam.tv[ax]] = damp(cam.t[ax], toT[ax], cam.tv[ax], time, dts);
      [cam.d, cam.dv] = damp(cam.d, toD, cam.dv, time * 1.5, dts);
      [cam.yaw, cam.yawv] = damp(cam.yaw, toYaw, cam.yawv, time * 1.8, dts);
      [cam.pol, cam.polv] = damp(cam.pol, toPol, cam.polv, time * 1.5, dts);
      controls.target.copy(cam.t);
      camera.position.copy(cam.t).add(new THREE.Vector3().setFromSphericalCoords(cam.d, cam.pol, cam.yaw));
      spark.visible = halo.visible = streak.visible = front > 0 && front < 1;
      setRouteDraw(now);
      if (tour.ending && cam.t.distanceTo(FULL_TARGET) < 0.4 && Math.abs(cam.d - fullDist) < 2 && Math.abs(cam.yaw) < 0.003 && Math.abs(cam.pol - TILT) < 0.003) {
        camera.position.copy(FULL_TARGET).addScaledVector(FULL_DIR, fullDist);
        controls.target.copy(FULL_TARGET);
        const done = tour.onDone;
        tour = null;
        tourEndedAt = now;
        spark.visible = halo.visible = streak.visible = false;
        done();
      }
      dirty = true;
    }
    // 大底图在航线走完、镜头停稳后再换上：换图要重画一大张底图，走到一半换会卡一下
    if (pendingRelief && !tour && !fly && !slide && !spotAnim && now - tourEndedAt > 1200) {
      relief.close();
      relief = pendingRelief;
      pendingRelief = null;
      repaintBase();
    }
    if (drifting && !fly && !tour) {
      // 从眼下的角度起摆（sin 从 0 起），不会一开始就跳
      const off = camera.position.clone().sub(controls.target);
      const sph = new THREE.Spherical().setFromVector3(off);
      sph.theta = driftTheta + DRIFT_AMP * Math.sin(((now - driftT0) / DRIFT_MS) * Math.PI * 2);
      camera.position.copy(controls.target).add(off.setFromSpherical(sph));
      dirty = true;
    }
    if (fly) {
      const k = Math.max(0, Math.min(1, (now - fly.t0) / fly.dur));
      // 开场是一路减速落下来（out），平常的飞行两头慢中间快
      const e = fly.cover ? k * k * (3 - 2 * k) : fly.out ? 1 - Math.pow(1 - k, 2.4) : k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      if (fly.cover) {
        // Motion Prompt #027 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#027
        // 保持焦距不变，按相同的距离比例逐步推近。目标随距离收拢，建筑在屏幕上匀顺移向落点。
        const start = fly.fromP.distanceTo(fly.fromT);
        const end = fly.toP.distanceTo(fly.toT);
        const radius = start * Math.pow(end / start, e);
        const travel = end < start ? 1 - (1 - e) * radius / start : e;
        controls.target.lerpVectors(fly.fromT, fly.toT, travel);
        v.subVectors(fly.toP, fly.toT).normalize();
        camera.position.subVectors(fly.fromP, fly.fromT).normalize().lerp(v, e).setLength(radius).add(controls.target);
      } else {
        controls.target.lerpVectors(fly.fromT, fly.toT, e);
        camera.position.lerpVectors(fly.fromP, fly.toP, e);
      }
      // 飞到这座：路上先抬高一点再落下去，像越过山头（lift 是中途最多抬多高）
      if (fly.lift) camera.position.y += fly.lift * Math.sin(Math.PI * e);
      if (k >= 1) {
        if (fly.out) controls.maxDistance = fullDist * 1.6; // 开场时放宽过的最远距离收回来
        fly = null;
      }
      dirty = true;
    }
    controls.target.x = Math.min(LIMIT_X, Math.max(-LIMIT_X, controls.target.x));
    controls.target.z = Math.min(LIMIT_Z, Math.max(-LIMIT_Z, controls.target.z));
    controls.update();

    let moving = false;
    const a = Math.min(1, dt * 5);
    for (let i = 0; i < n; i++) {
      const dr = riseTo[i] - rise[i];
      const dv = visTo[i] - vis[i];
      if (Math.abs(dr) > SETTLE || Math.abs(dv) > SETTLE) {
        rise[i] += dr * a;
        vis[i] += dv * a;
        moving = true;
      } else {
        rise[i] = riseTo[i];
        vis[i] = visTo[i];
      }
      // 封面上 B 级跟着 spot 淡掉；S/A 级的针也藏起，封面在它们脚下另画贴地的小印（见 cover.ts）
      eff[i] = vis[i] * (1 - spot);
      const ds = (i === standing ? 1 : 0) - sunk[i];
      if (ds) {
        sunk[i] = Math.abs(ds) < 0.01 ? (i === standing ? 1 : 0) : sunk[i] + ds * Math.min(1, dt * 9);
        moving = true;
      }
    }
    const h = wrap.clientHeight;
    const w = wrap.clientWidth;
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    drawRings(now, h, tanHalf);
    if (!dirty && !moving) {
      // 镜头和点都不动时，画面上只剩 S 级脚下的光圈在漾：每秒约 30 帧就够（刚亮起的涟漪、到站光环仍逐帧）。
      // 减少动效时光圈不画，画面基本不变，每秒补画 4 次兜底。
      const gap = STILL ? 250 : ripples.length || flashes.length ? 0 : 32;
      if (now - lastIdle < gap) return;
      lastIdle = now;
      draw();
      return;
    }
    lastIdle = now;
    dirty = false;
    ver++;

    // 点位随远近分层（2026-12-14 按外部评估 4.2，作者看过样片采用）。zoomK 和 detail() 同一个量：看全省 0，点一个片区约 0.78，再拉近到城市到 1。
    // 名录（B 级）的点看全省时缩小约四成、不立针、褪向浅色，拉近到片区、城市逐步恢复；
    // 选中一座、凑得很近时，别的点再退淡一点（仍能点）。旗舰、标准不变
    const zoomK = Math.min(1, Math.max(0, (fullDist / camera.position.distanceTo(controls.target) - 1) / 2.5));
    borderMats.forEach((m, i) => (m.linewidth = BORDER_PX[i][0] + (BORDER_PX[i][1] - BORDER_PX[i][0]) * zoomK));
    const bk = smooth(0.3, 1, zoomK);
    const near = selected >= 0 ? smooth(0.5, 0.85, zoomK) : 0;
    for (let i = 0; i < n; i++) {
      const dist = camera.position.distanceTo(base[i]);
      const wpp = (2 * tanHalf * dist) / h;
      const r = rise[i];
      const big = i === selected ? 1.4 : i === hovered ? 1.2 : 1;
      const ev = eff[i] * (1 - sunk[i]);
      const isBpt = rank[i] === 'B';
      const lodR = isBpt && i !== selected && i !== hovered ? 0.62 + 0.38 * bk : 1;
      const lodS = isBpt && i !== selected ? bk : 1;
      const pale = i === selected || i === hovered ? 0 : Math.max(isBpt ? 0.55 * (1 - bk) : 0, near * (isBpt ? 0.5 : 0.25));
      const rad = radius[i] * wpp * (0.55 + 0.45 * r) * ev * big * lodR;
      const stem = stemPx[i] * wpp * r * ev * lodS;
      headPos[i].copy(base[i]).setY(base[i].y + stem + rad * 0.9);

      mat.compose(headPos[i], q, scl.setScalar(rad));
      heads.setMatrixAt(i, mat);
      const rk = rank[i];
      const top = rk === 'S' || rk === 'S?';
      const rimScale = top ? 1.3 : rk === 'A' ? 1.28 : 1.2;
      mat.compose(headPos[i], q, scl.setScalar(rad * rimScale));
      rims.setMatrixAt(i, mat);
      // 选中的点外面加一道朱红粗线
      const lineScale = i === selected ? rimScale + 0.32 : rk === 'B' ? 0 : rimScale + 0.12;
      mat.compose(headPos[i], q, scl.setScalar(rad * lineScale));
      lines.setMatrixAt(i, mat);
      mat.compose(base[i], q, scl.set(0.9 * wpp * ev, stem, 0.9 * wpp * ev));
      stems.setMatrixAt(i, mat);
      const sh = (rk === 'B' ? 2.4 : 3.6) * wpp * ev * r * lodS;
      mat.compose(v.copy(base[i]).setY(base[i].y + 0.05), q, scl.set(sh, 1, sh));
      shadows.setMatrixAt(i, mat);

      heads.setColorAt(i, tmpC.copy(UNLIT).lerp(top ? S_HEAD : regionColor[i], r).lerp(PALE, pale));
      rims.setColorAt(i, top ? tmpC.copy(WHITE).lerp(S_RING, r) : WHITE);
      lines.setColorAt(i, i === selected ? ACCENT : top ? S_LINE : A_LINE);

      const s = screen[i];
      // 地面那一点：封面的贴地小印和建筑图都从这里起
      v.copy(base[i]).project(camera);
      s.gx = (v.x * 0.5 + 0.5) * w;
      s.gy = (-v.y * 0.5 + 0.5) * h;
      const front3 = v.z < 1 && v.z > -1;
      v.copy(headPos[i]).project(camera);
      s.ok = (eff[i] > 0.5 || (spot > 0.5 && !isB[i] && vis[i] > 0.5 && front3)) && v.z < 1 && v.z > -1;
      s.x = (v.x * 0.5 + 0.5) * w;
      s.y = (-v.y * 0.5 + 0.5) * h;
      // 算上外面两圈边，标签从边外开始写
      s.r = radius[i] * big * (0.55 + 0.45 * r) * (rank[i] === 'B' ? 1.2 : 1.4) * lodR;
    }
    if (spark.visible) {
      const wpp = (2 * tanHalf * camera.position.distanceTo(spark.position)) / h;
      // 到站闪一下：一瞬间放大到约两倍再回落
      const fl = Math.exp(-(now - flashT) / 240);
      const breathe = 1 + 0.12 * Math.sin(now / 160);
      spark.scale.setScalar(58 * wpp * breathe * (1 + 1.0 * fl));
      halo.scale.setScalar(170 * wpp * (1 + 0.6 * fl));
      streak.scale.set(220 * wpp * (1 + 0.5 * fl), 12 * wpp, 1);
      (halo.material as THREE.SpriteMaterial).opacity = 0.75 + 0.25 * fl;
      // 线头和前面约 260 公里的线在屏幕上的位置：封面摆建筑图时避开它们
      ahead.length = 0;
      v.copy(spark.position).project(camera);
      ahead.push({ x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h });
      const k0 = Math.min(ROUTE_N, Math.floor(front * ROUTE_N));
      for (let k = k0 + 1; k <= ROUTE_N && routeLen[k] - routeLen[k0] < AHEAD; k++) {
        if (k % 6) continue;
        v.copy(routePts[k]).project(camera);
        if (v.z < 1 && v.z > -1) ahead.push({ x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h });
      }
    } else ahead.length = 0;
    for (const m of [heads, rims, lines, stems, shadows]) m.instanceMatrix.needsUpdate = true;
    heads.instanceColor!.needsUpdate = true;
    rims.instanceColor!.needsUpdate = true;
    lines.instanceColor!.needsUpdate = true;
    softU.value = spot;
    draw();
  }
  renderer.setAnimationLoop(frame);

  function drawRings(now: number, h: number, tanHalf: number) {
    if (STILL) return;
    let c = 0;
    const put = (i: number, px: number, age: number, color: THREE.Color) => {
      if (c >= RING_MAX) return;
      const wpp = (2 * tanHalf * camera.position.distanceTo(base[i])) / h;
      mat.compose(v.copy(base[i]).setY(base[i].y + 0.2), q, scl.setScalar(px * wpp));
      rings.setMatrixAt(c, mat);
      rings.setColorAt(c, color);
      ringAge.setX(c, age);
      c++;
    };
    // 刚亮起的点：一圈从点的大小漾到四倍
    while (ripples.length && now - ripples[0].t0 > RIPPLE_MS) ripples.shift();
    for (const r of ripples) {
      if (vis[r.i] < 0.5) continue;
      const k = (now - r.t0) / RIPPLE_MS;
      const ease = 1 - Math.pow(1 - k, 3);
      put(r.i, radius[r.i] * (1.4 + 4 * ease), k, rank[r.i] === 'S' || rank[r.i] === 'S?' ? S_RING : regionColor[r.i]);
    }
    // 封面航线到站：一圈暖金光环从点上漾开
    while (flashes.length && now - flashes[0].t0 > FLASH_MS) flashes.shift();
    for (const f of flashes) {
      const k = (now - f.t0) / FLASH_MS;
      const ease = 1 - Math.pow(1 - k, 3);
      put(f.i, 10 + 60 * ease, k, S_RING);
    }
    // S 级：两圈错开半拍，一直往外漾；没亮、被筛掉的不画
    for (let i = 0; i < n; i++) {
      if (rank[i] !== 'S' || rise[i] < 0.9 || eff[i] < 0.5) continue;
      for (const off of [0, 0.5]) {
        const k = ((now / PULSE_MS + i * 0.137 + off) % 1 + 1) % 1;
        put(i, radius[i] * (1.3 + 2.6 * k), 0.1 + 0.9 * k, S_PULSE);
      }
    }
    // 选中的点：朱红，更快一些
    if (selected >= 0 && vis[selected] > 0.5 && !sampleCover) {
      const k = (now / 1600) % 1;
      put(selected, radius[selected] * (1.6 + 3 * k), k, ACCENT);
    }
    rings.count = c;
    if (c) {
      rings.instanceMatrix.needsUpdate = true;
      rings.instanceColor!.needsUpdate = true;
      ringAge.needsUpdate = true;
    }
  }

  /** 打断就收起整条线；剩下的图由封面按 featured 补齐，避免把未到站的点当作到站。 */
  function stopTour() {
    if (!routePlaying && !tour) return;
    const t = tour;
    tour = null;
    if (t) tourEndedAt = performance.now();
    spark.visible = halo.visible = streak.visible = false;
    cometFade = null;
    routePlaying = false;
    setRouteDraw();
    dirty = true;
    t?.onDone();
  }

  // ---------- 鼠标和触控板 ----------
  function nearest(x: number, y: number) {
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      const s = screen[i];
      if (!s.ok) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < s.r + 5 && d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  let hoverCb: (id: string | null, x: number, y: number) => void = () => {};
  let pickCb: (id: string | null) => void = () => {};
  const local = (e: PointerEvent) => {
    const r = wrap.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  let down: { x: number; y: number } | null = null;
  let dragging = false;
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
    dragging = false;
    fly = null;
    stopTour();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) dragging = true;
    if (dragging) {
      if (hovered >= 0) {
        hovered = -1;
        hoverCb(null, 0, 0);
      }
      return;
    }
    const [x, y] = local(e);
    const onArt = masked(x, y);
    const i = onArt ? -1 : nearest(x, y);
    canvas.style.cursor = onArt || i >= 0 ? 'pointer' : '';
    if (i !== hovered) {
      hovered = i;
      dirty = true;
    }
    if (i >= 0) hoverCb(located[i].id, screen[i].x, screen[i].y);
    else hoverCb(null, 0, 0);
  });
  canvas.addEventListener('pointerleave', () => {
    hovered = -1;
    dirty = true;
    hoverCb(null, 0, 0);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (down && !dragging && e.button === 0) {
      const [x, y] = local(e);
      const i = masked(x, y) ? selected : nearest(x, y);
      pickCb(i >= 0 ? located[i].id : null);
    }
    down = null;
    dragging = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // 触控板：双指左右滑动转视角（上下滑动和双指捏合仍是缩放，由 OrbitControls 处理）
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5) return;
      fly = null;
      const off = camera.position.clone().sub(controls.target);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), e.deltaX * 0.003);
      camera.position.copy(controls.target).add(off);
      dirty = true;
    },
    { passive: true },
  );

  const centerOf = (list: Unit[]) => {
    const pts = list.filter((u) => u.location).map((u) => base[idx.get(u.id)!]);
    const box = new THREE.Box3().setFromPoints(pts);
    return { box, center: box.getCenter(new THREE.Vector3()).setY(0) };
  };

  /** 飞到选中的那一点 */
  function flyToPick(fromCover = false) {
    if (selected >= 0 && !STILL && (rank[selected] === 'S' || rank[selected] === 'S?' || rank[selected] === 'A')) {
      // 飞到这座（2026-12-09）：S、A 级的点，镜头划一道弧飞过去，压低视角斜着贴近，看得出四周的山势
      const to = base[selected].clone().setY(0);
      const d = fullDist * (rank[selected] === 'A' ? 0.22 : 0.17);
      const off = camera.position.clone().sub(controls.target);
      const sph = new THREE.Spherical().setFromVector3(off);
      sph.phi = Math.min(controls.maxPolarAngle - 0.05, 0.95);
      const dir = new THREE.Vector3().setFromSpherical(sph).normalize();
      const travel = controls.target.distanceTo(to);
      // 斜着看时画面下半是镜头这一侧：把看的中心往点的后面挪一点，点落在画面中线偏下，
      // 多露出它背后的山势（省界边上的点，如永乐宫，也不会下半幅全是省外）
      // 手机上名片盖住下半截，露出来的一段矮，落点抬高一些，脚下的题签才露得全
      const back = insetB > 60 ? 0.08 : 0.22;
      const look = to.clone().addScaledVector(new THREE.Vector3(dir.x, 0, dir.z).normalize(), -d * back);
      topDown = false;
      flyTo(look, d, dir, fromCover ? 800 : Math.min(2200, 1300 + travel * 4));
      if (fromCover) fly!.cover = true;
      else fly!.lift = Math.min(fullDist * 0.25, travel * 0.35);
    } else if (selected >= 0) {
      // 从远处选中时推近一些，飞得慢一点；本来就近的只平移过去
      const cur = camera.position.distanceTo(controls.target);
      const d = Math.min(cur, fullDist * 0.32);
      flyTo(base[selected].clone().setY(0), d, undefined, STILL ? 1 : cur > d * 1.3 ? 1300 : 800);
    }
    if (fly && selected >= 0) fly.pick = true;
  }

  function repaintBase() {
    paintBase(texCanvas, relief, pickedNow, routesNow, wash, sampleCover);
    tex.needsUpdate = true;
    dirty = true;
  }

  // 小图先让地形和封面出场；大图读好后只换底图，照当时选中的片区和路线重画。
  // 手机封面只看全省，屏幕上用不到大图那么细，先读中图（省约 2.5 MB），进了地图再读大图。
  let reliefWidth = relief.width;
  const sharpen = (file: string) =>
    loadImage(file, false, false, 'low').then((next) => {
      if (next.width <= reliefWidth) return next.close(); // 大图先到了，中图不用了
      reliefWidth = next.width;
      // 由渲染循环在镜头、面板都停稳时换图，避开切换画法、进入地图及选点飞行。
      pendingRelief?.close();
      pendingRelief = next;
    }).catch((e) => console.warn('地形大图未能换上，继续显示小图', e));
  let wantFull = !!firstRelief;
  let wantCoverDetail = wantFull && sampleCover;
  const coverLayer = wrap.querySelector('.cover');
  const coverStarted = performance.now();
  const loadFull = () => {
    if (!wantFull) return;
    wantFull = false;
    wantCoverDetail = false; // 快速进入地图再后退时，不必再为手机封面请求中图。
    void sharpen(meta.relief);
  };

  let topDown = false;
  return {
    el: canvas,
    show(on) {
      visible = on;
      canvas.style.display = on ? '' : 'none';
      if (on && !sampleCover) loadFull();
      dirty = true;
      ver++;
    },
    setPoints(states: Map<string, PointState>) {
      const now = performance.now();
      for (let i = 0; i < n; i++) {
        const st = states.get(located[i].id)!;
        // 时间轴往后拖、刚亮起的点（而且没被筛掉）漾一下
        if (primed && st.lit && riseTo[i] === 0 && st.shown && visible) ripples.push({ i, t0: now });
        visTo[i] = st.shown ? 1 : 0;
        riseTo[i] = st.lit ? 1 : 0;
        // 网址自带筛选或年份时，第一帧直接用目标状态，避免先闪出全省点位。
        if (!primed) {
          vis[i] = visTo[i];
          rise[i] = riseTo[i];
        }
      }
      primed = true;
      // 一下子亮起太多（直接把滑块拖到头）只留最后的，免得满屏都是圈
      if (ripples.length > RING_MAX - 40) ripples.splice(0, ripples.length - (RING_MAX - 40));
    },
    setSelected(id, fromCover) {
      selected = id ? (idx.get(id) ?? -1) : -1;
      dirty = true;
      if (!id && fly?.cover && fly.pick) fly = null;
      flyToPick(fromCover);
    },
    standAt(id) {
      const i = idx.get(id);
      if (i === undefined || !visible || eff[i] < 0.5 || rise[i] < 0.5) return null;
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      v.copy(base[i]).project(camera);
      if (v.z >= 1) return null;
      const polar = Math.acos(Math.min(1, Math.max(-1, (camera.position.y - controls.target.y) / camera.position.distanceTo(controls.target))));
      return {
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        k: fullDist / camera.position.distanceTo(base[i]),
        s: rank[i] === 'S' || rank[i] === 'S?',
        landed: !fly?.pick || performance.now() - fly.t0 > fly.dur * 0.82,
        low: polar > 0.35,
      };
    },
    setStanding(id) {
      standing = id ? (idx.get(id) ?? -1) : -1;
      dirty = true;
    },
    setMask(hit) {
      masked = hit;
    },
    setRegions(picked) {
      pickedNow = picked;
      repaintBase();
    },
    setRoutes(lines) {
      routesNow = lines;
      repaintBase();
    },
    fitTo(list) {
      const { box, center } = centerOf(list);
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3());
      const vfov = (camera.fov * Math.PI) / 180;
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
      const dist = Math.max((size.z * Math.cos(TILT) + 40) / (2 * Math.tan(vfov / 2)), (size.x + 40) / (2 * Math.tan(hfov / 2))) * 1.15;
      flyTo(center.add(new THREE.Vector3(0, 0, size.z * 0.04)), Math.min(fullDist, Math.max(120, dist)), FULL_DIR);
    },
    camState() {
      // 正飞往一个片区或全省时，记要去的地方，不记半路上的
      const to = fly && !fly.pick && !fly.out ? fly : null;
      const t = to?.toT ?? controls.target;
      const p = to?.toP ?? camera.position;
      return [t.x, t.y, t.z, p.x, p.y, p.z, topDown ? 1 : 0].map((v) => Math.round(v * 100) / 100);
    },
    setCamState(s) {
      if (s.length !== 7 || s.some((v) => !Number.isFinite(v))) return;
      stopTour();
      fly = null;
      topDown = s[6] === 1;
      controls.target.set(s[0], s[1], s[2]);
      camera.position.set(s[3], s[4], s[5]);
      controls.update();
      dirty = true;
    },
    flyBack(s) {
      if (s.length !== 7 || s.some((v) => !Number.isFinite(v))) return;
      topDown = s[6] === 1;
      const target = new THREE.Vector3(s[0], s[1], s[2]);
      const off = new THREE.Vector3(s[3], s[4], s[5]).sub(target);
      flyTo(target, off.length(), off.clone().normalize(), STILL ? 1 : 1100);
    },
    reset(now, duration) {
      topDown = false;
      stopTour();
      if (!now) {
        flyTo(FULL_TARGET, fullDist, FULL_DIR, duration);
        fly!.cover = duration !== undefined;
        return;
      }
      fly = null;
      controls.target.copy(FULL_TARGET);
      camera.position.copy(FULL_TARGET).addScaledVector(FULL_DIR, fullDist);
      controls.update();
      dirty = true;
    },
    drift(on) {
      if (on && !STILL) {
        driftT0 = performance.now();
        driftTheta = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)).theta;
      }
      drifting = on && !STILL;
    },
    setBleed(px) {
      if (px === bleed) return;
      bleed = px;
      canvas.style.top = px ? `${-px}px` : '';
      canvas.style.height = px ? `calc(100% + ${px}px)` : '';
      resize();
      draw(); // 改大小会清掉画面，当场补画，不闪
    },
    setCoverBusy(busy) {
      coverBusy = busy;
      // 封面先把沿线建筑画齐，再用剩余带宽细化地形。单张图片挂起不应永久阻塞。
      if (busy || !sampleCover || !wantCoverDetail) return;
      if (!coverLayer?.classList.contains('art-ready') && performance.now() - coverStarted < 12000) return;
      wantCoverDetail = false;
      if (matchMedia('(max-width: 767px)').matches) {
        if (smallRelief) void sharpen(meta.reliefMid);
      } else loadFull();
    },
    coverMoving: () => !!(fly || slide || spotAnim || tour),
    spotlight(on, ms) {
      if (on !== sampleCover) {
        // 界线、市名封面上画在底图里，地图上另画：随封面开关重画一次，大底图晚到时也沿用这份状态。
        sampleCover = on;
        borders.visible = !on;
        repaintBase();
        if (!on) loadFull();
      }
      // 回封面直接收线；点图进地图不调用 reset，也在这里结束航线，免得两个镜头打架。
      stopTour();
      if (ms > 0 && !STILL) spotAnim = { t0: performance.now(), dur: ms, from: spot, to: on ? 1 : 0 };
      else {
        spotAnim = null;
        spot = on ? 1 : 0;
        setRouteDraw();
      }
      dirty = true;
    },
    tour(onReach, onDone, onEnd) {
      if (!routeGeo) return onDone();
      topDown = false;
      fly = null;
      front = 0;
      routePlaying = true;
      // 从眼下的镜头起步：先把弹簧的起点对上现在的位置，速度为零
      const off = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      cam.t.copy(controls.target);
      cam.tv.set(0, 0, 0);
      cam.d = off.radius;
      cam.yaw = off.theta;
      cam.pol = off.phi;
      cam.dv = cam.yawv = cam.polv = 0;
      tour = { t0: performance.now(), onReach, onDone, onEnd, reached: new Set(), ending: false };
      setRouteDraw();
      dirty = true;
    },
    intro(dur) {
      // 首页开场：镜头先在全省正上方很高处，略转一个角度，一路减速压下来，落到平常斜看全省的位置
      topDown = false;
      const sph = new THREE.Spherical(fullDist * 3.2, 0.08, -0.6);
      controls.maxDistance = fullDist * 3.3; // 轨道控制会把镜头拉回最远距离以内，开场时先放宽
      camera.position.copy(FULL_TARGET).add(new THREE.Vector3().setFromSpherical(sph));
      controls.target.copy(FULL_TARGET);
      controls.update();
      flyTo(FULL_TARGET, fullDist, FULL_DIR, dur);
      fly!.out = true;
      dirty = true;
    },
    setInsets(top, bottom, right = 0, animate = 0) {
      if (top === insetT && bottom === insetB && right === insetR) return;
      const old = fullDist;
      const atFull = Math.abs(camera.position.distanceTo(controls.target) - old) < old * 0.02;
      insetT = top;
      insetB = bottom;
      insetR = right;
      // 右边让开的过程跟着右栏滑进滑出（animate 毫秒）；拖分隔线、改窗口大小时立刻让
      if (animate > 0 && !STILL) slide = { t0: performance.now(), dur: animate, from: offR, fromY: offY };
      else {
        slide = null;
        offR = right;
        offY = (bottom - top) / 2;
      }
      resize();
      // 正飞往选中的一座：别当成“看着全省”把镜头拽回去。手机上名片刚升起、盖住下半截地图时按新的取景重新瞄一次，
      // 不然第一次点选镜头不动；飞到半路的不再改道
      if (fly?.pick) {
        if (performance.now() - fly.t0 < 250) flyToPick(fly.cover);
        return;
      }
      // 正看着全省时跟着退远或拉近；已经放大看某处就不动
      if (atFull && animate > 0 && !STILL) {
        flyTo(controls.target, fullDist, undefined, animate);
      } else if (atFull) {
        fly = null;
        const dir = camera.position.clone().sub(controls.target).normalize();
        camera.position.copy(controls.target).addScaledVector(dir, fullDist);
        controls.update();
        dirty = true;
      }
    },
    zoom(f) {
      const d = camera.position.distanceTo(controls.target) * f;
      flyTo(controls.target, Math.min(controls.maxDistance, Math.max(controls.minDistance, d)), undefined, 350);
    },
    rotate(deg) {
      orbit((deg * Math.PI) / 180);
    },
    toggleTilt() {
      topDown = !topDown;
      orbit(0, topDown ? 0.05 : TILT, 600);
      return topDown;
    },
    routeAhead: () => ahead,
    finalPos(id) {
      // 镜头停在全省（封面最后的位置）时，这个点的地面那一点在屏幕上的位置；航线拉高时封面提前按它排图
      const i = idx.get(id);
      if (i === undefined) return null;
      const p = base[i].clone().project(finalCam());
      return { gx: (p.x * 0.5 + 0.5) * wrap.clientWidth, gy: (-p.y * 0.5 + 0.5) * wrap.clientHeight };
    },
    finalOutline() {
      const ring = boundaries.province.rings.reduce((a, b) => (b.length > a.length ? b : a), [] as number[][]);
      if (ring.length < 3) return null;
      const fc = finalCam();
      const step = Math.max(1, Math.floor(ring.length / 240));
      const out: [number, number][] = [];
      for (let k = 0; k < ring.length; k += step) {
        const [lng, lat] = ring[k];
        const p = new THREE.Vector3(toX(lng), groundY(lng, lat), toZ(lat)).project(fc);
        out.push([(p.x * 0.5 + 0.5) * wrap.clientWidth, (-p.y * 0.5 + 0.5) * wrap.clientHeight]);
      }
      return out;
    },
    screenPos(id) {
      const i = idx.get(id);
      if (i === undefined || !visible) return null;
      const s = screen[i];
      return s.ok ? { x: s.x, y: s.y, r: s.r, gx: s.gx, gy: s.gy } : null;
    },
    cities() {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const at = (lng: number, lat: number): [number, number] => {
        v.set(toX(lng), groundY(lng, lat), toZ(lat)).project(camera);
        return [(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h];
      };
      return CITY_AT.map(([name, [lng, lat]]) => {
        const [x, y] = at(lng, lat);
        let ring: [number, number][] | undefined; // 要挪的时候才算
        const holds = (px: number, py: number) => {
          ring ??= boundaries.cities[name].rings[0].filter((_, i) => i % 3 === 0).map((p) => at(...p));
          let inside = false;
          ring.forEach(([ax, ay], i) => {
            const [bx, by] = ring!.at(i - 1)!;
            if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
          });
          return inside;
        };
        return { name, x, y, off: pickedNow.size > 0 && !pickedNow.has(regionOfCity(name)), holds };
      });
    },
    detail: () => Math.min(1, Math.max(0, (fullDist / camera.position.distanceTo(controls.target) - 1) / 2.5)),
    version: () => ver,
    onHover(cb) {
      hoverCb = cb;
    },
    onPick(cb) {
      pickCb = cb;
    },
  };
}
