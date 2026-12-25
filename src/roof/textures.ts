import * as THREE from 'three';
import { currentTier, TIER_SETTINGS } from '../quality';

// 贴图斜看时的清晰度按画质档定（src/quality.ts）；换档要重新打开页面才生效
const ANISO = TIER_SETTINGS[currentTier()].aniso;

/** 门窗的示意贴图，用画布现画，不用照片。 */

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = ANISO;
  return texture;
}

// 颜色参照佛光寺东大殿现状：板门和直棂窗的土红已经褪色发灰
const FRAME = '#5e2f22';
const PANEL = '#83432e';
const DARK = '#1b1410';

/** 板门：两扇实心木板门，成排的门钉 */
export function plankDoor() {
  return canvasTexture(256, 384, (ctx) => {
    ctx.fillStyle = FRAME;
    ctx.fillRect(0, 0, 256, 384);
    ctx.fillStyle = PANEL;
    ctx.fillRect(12, 34, 114, 338);
    ctx.fillRect(130, 34, 114, 338);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = 12; x < 244; x += 28) ctx.fillRect(x, 34, 2, 338);
    ctx.fillStyle = '#8a7a5c';
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 8; col++) {
        const x = 26 + col * 28 + (col >= 4 ? 6 : 0);
        ctx.beginPath();
        ctx.arc(x, 70 + row * 66, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** 直棂窗：一排竖直的木条 */
export function barWindow() {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = PANEL;
    for (let x = 18; x < 244; x += 20) ctx.fillRect(x, 0, 9, 256);
    ctx.strokeStyle = FRAME;
    ctx.lineWidth = 22;
    ctx.strokeRect(0, 0, 256, 256);
  });
}

function lattice(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number) {
  ctx.fillStyle = DARK;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#8f3a2b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = step; i < w; i += step) {
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i, y + h);
  }
  for (let j = step; j < h; j += step) {
    ctx.moveTo(x, y + j);
    ctx.lineTo(x + w, y + j);
  }
  ctx.stroke();
}

/** 隔扇门：四扇，上半是格心，下半是裙板 */
export function latticeDoor() {
  return canvasTexture(256, 384, (ctx) => {
    ctx.fillStyle = FRAME;
    ctx.fillRect(0, 0, 256, 384);
    for (let i = 0; i < 4; i++) {
      const x = 8 + i * 62;
      lattice(ctx, x + 5, 16, 44, 214, 11);
      ctx.fillStyle = PANEL;
      ctx.fillRect(x + 5, 244, 44, 30);
      ctx.fillRect(x + 5, 286, 44, 86);
    }
  });
}

/** 槛窗：格心窗 */
export function latticeWindow() {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = FRAME;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) lattice(ctx, 13 + i * 60, 14, 50, 228, 12.5);
  });
}

/**
 * 先用 textures/small/ 里缩小的一套（约 0.24 MB，大的一套 1.4 MB），要在建模型之前调。
 * 地图名片里的小窗只有三四百像素宽，一直用它；模型页用它先露出来，再调 sharpenPhotos() 在后台换成大的
 */
let dir = 'textures/';
export function useSmallPhotos() {
  dir = 'textures/small/';
}

/**
 * 照片贴图：颜色、法线、粗糙度三张一套，来自 Poly Haven（CC0 授权），文件在 public/textures/。
 * 出处清单见 docs/sources.md。
 * @param repeatX 横向每个贴图坐标单位里重复几次（方块的贴图坐标以米为单位）
 * @param rotate 把纹理转 90°，让木纹顺着构件的长向
 */
export function photo(name: string, repeatX: number, repeatY: number, rotate = false, saturation = 1, contrast = 1) {
  const load = (kind: 'diff' | 'nor' | 'arm') => {
    const texture = shared(`${name}_${kind}`, kind === 'diff' ? saturation : 1, kind === 'diff' ? contrast : 1);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    if (rotate) texture.rotation = Math.PI / 2;
    texture.anisotropy = ANISO;
    if (kind === 'diff') texture.colorSpace = THREE.SRGBColorSpace;
    texture.userData.photo = name; // src/model/weathering.ts 按它认出瓦面、木纹
    return texture;
  };
  const arm = load('arm');
  // arm 一张图里红色通道是缝隙里的暗部，绿色通道是粗糙度
  return { map: load('diff'), normalMap: load('nor'), roughnessMap: arm, aoMap: arm, roughness: 1 };
}

/**
 * 同一张照片、同一组加工参数只读一次、只加工一次，显卡上也只放一份（2026-12-14 按外部评估 8.5）。
 * 一座殿里木构件几十处都用 rough_wood，原来每处各读、各降饱和、各上传一张 1024×1024 的贴图：
 * 佛光寺模型页显卡上 70 张贴图，降饱和在主线程上跑 10 次。现在各处的纹理对象只是各自的重复次数、方向，
 * 底下共用一份图像（THREE.TextureSource，原名 Source；three.js 按它 和采样参数共用显卡上的同一张贴图）。
 * 读入仍走 DefaultLoadingManager，模型页“贴图都读好再露出来”照旧（src/model/viewer.ts）。
 */
/**
 * 只要形状的地方（同比例对比、总目录、读等级的剪影）用不上照片，一座殿却要读一两兆：
 * 先 holdPhotos()，之后要的照片只记下来不读；要看 3D 时 releasePhotos() 再一起读，photosReady() 等它们读完。
 */
let held: (() => void)[] | null = null;
export function holdPhotos() {
  held ??= [];
}
export function releasePhotos() {
  const waiting = held;
  held = null;
  waiting?.forEach((start) => start());
}
export const photosReady = () => Promise.all([...sharedImages.values()].map((s) => s.settled));

interface SharedImage {
  file: string;
  saturation: number;
  contrast: number;
  /** 这份是缩小的 */
  small: boolean;
  /** 读完了，或者读不到 */
  settled: Promise<void>;
  source: THREE.TextureSource<HTMLImageElement | HTMLCanvasElement | ImageData | null>;
  ready: boolean;
  /** 等着读好的 */
  users: THREE.Texture[];
  /** 用着这份图像的全部纹理：换成大的时要一个个换 */
  all: THREE.Texture[];
}
const sharedImages = new Map<string, SharedImage>();
const photoUrl = (file: string) => `${import.meta.env.BASE_URL}${dir}${file}.webp`;
function shared(file: string, saturation: number, contrast: number) {
  const key = `${file}|${saturation}|${contrast}`;
  let s = sharedImages.get(key);
  if (!s) {
    let settle!: () => void;
    const url = photoUrl(file);
    const entry: SharedImage = { file, saturation, contrast, small: dir !== 'textures/', source: new THREE.TextureSource(null), ready: false, users: [], all: [], settled: new Promise((r) => { settle = r; }) };
    sharedImages.set(key, entry);
    const done = (data: HTMLImageElement | HTMLCanvasElement | ImageData) => {
      entry.source.data = data;
      entry.ready = true;
      for (const t of entry.users) t.needsUpdate = true;
      entry.users.length = 0;
      settle();
    };
    const onMain = () => new THREE.ImageLoader().load(url, (image) => done(saturation < 1 || contrast < 1 ? desaturated(image, saturation, contrast) : image), undefined, settle);
    const start = () => {
      if (saturation >= 1 && contrast >= 1) return void onMain();
      // 要降饱和的交给后台线程（读图、解码、逐像素算都不占主线程）；后台线程用不了就照旧在主线程上做。
      // 读入计数另记一项，等算好才算读完，模型页“贴图都读好再露出来”照旧
      const manager = THREE.DefaultLoadingManager;
      manager.itemStart(key);
      offMain(url, saturation, contrast).then((data) => {
        if (data) {
          done(data);
          manager.itemEnd(key);
        } else {
          onMain();
          // ImageLoader 自己也记一项，这一项可以先结
          queueMicrotask(() => manager.itemEnd(key));
        }
      });
    };
    if (held) held.push(start);
    else start();
    s = entry;
  }
  const texture = new THREE.Texture();
  texture.source = s.source;
  s.all.push(texture);
  // 照片读好才上传；读好之前用的就等读好时一起通知
  if (s.ready) texture.needsUpdate = true;
  else s.users.push(texture);
  return texture;
}

/**
 * 模型已经露出来了，把缩小的照片在后台换成大的，一次换一份，换好一份才换下一份。
 * 显卡上一张贴图定了大小就不能改：先放掉旧的，同一步里把新的传上去，中间不画，所以不闪。
 * @param upload 马上传上显卡（renderer.initTexture）
 * @param turn 等到可以换下一份的时候（出场动画放完、隔开几帧）
 */
export async function sharpenPhotos(upload: (t: THREE.Texture) => void, turn: () => Promise<void>) {
  dir = 'textures/';
  // 颜色图最看得出，先换
  const list = [...sharedImages.values()].filter((s) => s.small).sort((a, b) => Number(b.file.endsWith('_diff')) - Number(a.file.endsWith('_diff')));
  // 下载、解码、调色都在后台线程；做不了的（没有后台线程、没下到）留着缩小的，照样能看
  const loading = list.map((s) => offMain(photoUrl(s.file), s.saturation, s.contrast, 'low'));
  for (const [i, s] of list.entries()) {
    const data = await loading[i];
    if (!data) continue;
    await s.settled;
    await turn();
    const source = new THREE.TextureSource(data);
    for (const t of s.all) {
      t.dispose();
      t.source = source;
      t.needsUpdate = true;
    }
    Object.assign(s, { source, ready: true, small: false });
    s.users.length = 0;
    for (const t of s.all) upload(t);
  }
}

// ---------- 后台线程（desaturate.worker.ts） ----------
let worker: Worker | null | undefined;
const jobs = new Map<number, (d: ImageData | null) => void>();
let jobId = 0;
function getWorker() {
  if (worker !== undefined) return worker;
  worker = null;
  try {
    if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
      const w = new Worker(new URL('./desaturate.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ id: number; data?: ImageData }>) => {
        const job = jobs.get(e.data.id);
        jobs.delete(e.data.id);
        job?.(e.data.data ?? null);
      };
      // 后台线程起不来：手上的活都退回主线程做，以后也不再用它
      w.onerror = () => {
        worker = null;
        for (const job of jobs.values()) job(null);
        jobs.clear();
      };
      worker = w;
    }
  } catch {
    worker = null;
  }
  return worker;
}
/** 在后台线程里读图、解码、调色；做不了时给 null */
function offMain(url: string, saturation: number, contrast: number, priority: RequestPriority = 'auto'): Promise<ImageData | null> {
  const w = getWorker();
  if (!w) return Promise.resolve(null);
  return new Promise((resolve) => {
    const id = ++jobId;
    jobs.set(id, resolve);
    w.postMessage({ id, url: new URL(url, location.href).href, saturation, contrast, priority });
  });
}

/** 降低一张照片的饱和度（比如把瓦上过多的黄色地衣压成灰色）、对比度（比如让木纹里的深裂缝淡一些），画在画布上返回 */
function desaturated(image: HTMLImageElement, saturation: number, contrast = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  let mean = 0;
  for (let i = 0; i < px.length; i += 4) mean += 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
  mean /= px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    const grey = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
    const g2 = mean + (grey - mean) * contrast;
    for (let c = 0; c < 3; c++) px[i + c] = g2 + (px[i + c] - grey) * saturation * contrast;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/**
 * 鸱尾的琉璃面。画在鸱尾轮廓自己的坐标里（x 从 -0.5 到 1.42，y 从 0 到 1.92），
 * 挤出体正反两面的贴图坐标就是轮廓坐标，所以花纹能对上位置。
 * 参照东大殿现存鸱吻的照片：
 * - 由 11 块琉璃拼成，块与块之间有缝
 * - 绿釉深浅不匀，有发黄的地方，也有釉面剥落露出灰白胎的地方
 * - 兽口一圈黄釉的唇
 * - 身上散布几朵小团花
 * - 后代修补时钉上的铁锔子
 * 返回颜色贴图和凹凸贴图（缝和鳍上的竖棱是凹下去的）。
 */
export function chiweiGlaze(mouth: [number, number][]) {
  const SIZE = 1024;
  const RANGE = 1.92;
  const X0 = -0.5;
  const px = (x: number) => ((x - X0) / RANGE) * SIZE;
  const py = (y: number) => (1 - y / RANGE) * SIZE;
  const rand = mulberry(11);

  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  color.width = color.height = bump.width = bump.height = SIZE;
  const c = color.getContext('2d')!;
  const b = bump.getContext('2d')!;

  // 底色：绿釉
  c.fillStyle = '#3d7a4b';
  c.fillRect(0, 0, SIZE, SIZE);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, SIZE, SIZE);

  // 釉色深浅：大片的发黄、发蓝、发暗
  const blobs: [string, number][] = [['rgba(150,165,70,', 0.45], ['rgba(25,75,60,', 0.5], ['rgba(100,155,110,', 0.4]];
  for (let i = 0; i < 70; i++) {
    const [rgb, a] = blobs[i % blobs.length];
    const r = 30 + rand() * 120;
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `${rgb}${a})`);
    g.addColorStop(1, `${rgb}0)`);
    c.save();
    c.translate(rand() * SIZE, rand() * SIZE);
    c.scale(1, 0.5 + rand());
    c.fillStyle = g;
    c.fillRect(-r, -r, r * 2, r * 2);
    c.restore();
  }
  // 釉面剥落：露出灰白的胎，边缘不规则
  for (let i = 0; i < 16; i++) {
    const x = rand() * SIZE;
    const y = rand() * SIZE;
    const r = 6 + rand() * 26;
    c.fillStyle = `rgba(178,176,160,${0.45 + rand() * 0.3})`;
    b.fillStyle = 'rgba(60,60,60,0.6)';
    for (const ctx of [c, b]) {
      ctx.beginPath();
      for (let k = 0; k <= 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const rr = r * (0.6 + rand() * 0.5);
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7);
      }
      ctx.fill();
    }
  }

  // 鳍上的竖棱：沿外缘一道道弯线
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const x0 = -0.41 + 0.2 * t;
    for (const [ctx, style, w] of [[c, 'rgba(30,70,45,0.55)', 3], [b, '#303030', 4]] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(px(x0), py(0.05));
      ctx.quadraticCurveTo(px(x0 + 0.02), py(1.15 - 0.15 * t), px(x0 + 0.42 - 0.1 * t), py(1.46 - 0.12 * t));
      ctx.stroke();
    }
  }

  // 兽口一圈黄釉的唇
  c.strokeStyle = '#b8862e';
  c.lineWidth = 16;
  c.lineJoin = 'round';
  c.beginPath();
  mouth.forEach(([x, y], i) => (i ? c.lineTo(px(x) - 8, py(y) + 6) : c.moveTo(px(x) - 8, py(y) + 6)));
  c.stroke();

  // 小团花：一圈花瓣围着花心，略凸起
  const rosettes: [number, number][] = [
    [-0.05, 0.3], [0.3, 0.42], [0.05, 0.95], [-0.02, 1.25], [0.62, 1.05], [0.75, 1.32], [0.28, 1.36], [0.5, 0.48],
  ];
  for (const [x, y] of rosettes) {
    const cx = px(x);
    const cy = py(y);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      c.fillStyle = '#8a6a3a';
      b.fillStyle = '#c0c0c0';
      for (const ctx of [c, b]) {
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 11, cy + Math.sin(a) * 11, 7, 4, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    c.fillStyle = '#6b4f2a';
    c.beginPath();
    c.arc(cx, cy, 6, 0, Math.PI * 2);
    c.fill();
  }

  // 11 块琉璃的拼缝：横缝分四层，每层再竖着分块
  const rows = [0, 0.42, 0.84, 1.2, 1.92];
  const splits = [[0.18, 0.62], [-0.2, 0.3], [-0.18, 0.4], [0.3]];
  for (const [ctx, style, w] of [[c, 'rgba(25,40,30,0.85)', 3], [b, '#202020', 5]] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let r = 1; r < rows.length - 1; r++) {
      // 横缝略有起伏，不是一条直线
      ctx.moveTo(0, py(rows[r]));
      for (let x = X0; x <= 1.42; x += 0.1) ctx.lineTo(px(x), py(rows[r] + (rand() - 0.5) * 0.012));
    }
    splits.forEach((xs, r) => {
      for (const x of xs) {
        ctx.moveTo(px(x), py(rows[r]));
        ctx.lineTo(px(x + 0.01), py(rows[r + 1]));
      }
    });
    ctx.stroke();
  }

  // 铁锔子：后代修补时跨着裂缝钉上去的铁条，深色，凸起
  for (let i = 0; i < 14; i++) {
    const x = px(-0.3 + rand() * 1.2);
    const y = py(0.15 + rand() * 1.3);
    const a = rand() * Math.PI;
    const len = 18 + rand() * 22;
    for (const [ctx, style, w] of [[c, '#2b2622', 5], [b, '#d0d0d0', 6]] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(a) * len, y - Math.sin(a) * len);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
  }

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const texture = new THREE.CanvasTexture(canvas);
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    texture.repeat.set(1 / RANGE, 1 / RANGE);
    texture.offset.set(-X0 / RANGE, 0);
    texture.anisotropy = ANISO;
    return texture;
  };
  return { map: wrap(color, true), bumpMap: wrap(bump, false) };
}

/** 龙身上的鳞：一排排错开的半圆，颜色贴图和凹凸贴图共用 */
export function dragonScales() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c99a3c';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#6e4a18';
  ctx.lineWidth = 3;
  for (let row = 0; row < 5; row++) {
    for (let col = -1; col < 5; col++) {
      const x = col * 32 + (row % 2) * 16;
      const y = row * 32;
      ctx.beginPath();
      ctx.arc(x + 16, y, 16, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10, 2);
  return texture;
}

function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
