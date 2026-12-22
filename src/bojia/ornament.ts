/**
 * 薄伽教藏殿照照片 03（data/photos.json 的 huayan/03.jpg）做的几样：琉璃鸱吻、垂兽、灰砖脊、窗棂、两块匾。
 * 轮廓和花纹是照照片描的示意，不是测绘；尺寸在参数表（ridge、chuiji、door、men、shubian、hengbian）
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blob, extrude, mulberry, pair, stripColor } from '../wudian/ornament';

type Pt = [number, number];

// ---------------------------------------------------------------- 鸱吻
/** 描图坐标：照片 03 右边（北头）那只放大 8 倍的像素，兽口朝左。换成模型：x 朝屋脊正中为正，y 向上，全高 1 个单位 */
const CX = 500, BASE = 1115, SPAN = 1010;
const at = (X: number, Y: number): Pt => [(CX - X) / SPAN, (BASE - Y) / SPAN];
const TX = 120, TY = 95, TW = 740, TH = 1030;
/** 背面最宽处离 CX 多远（单位同上），摆放时用 */
export const CHIWEI_BACK = (840 - CX) / SPAN;
const BODY: Pt[] = [
  [258, 1115], [250, 960], [240, 800], [192, 745], [195, 700], [240, 655], [290, 605], [328, 575], [345, 500], [340, 400], [318, 310], [280, 250],
  [228, 232], [218, 288], [165, 292], [135, 250], [140, 200], [185, 160], [200, 112], [242, 105], [256, 148], [330, 142], [430, 146], [530, 170],
  [620, 215], [700, 285], [760, 380], [795, 480], [810, 580], [820, 700], [835, 800], [840, 900], [840, 1115],
];
const THICK = 0.15;
export function chiweiGeo() {
  const parts: THREE.BufferGeometry[] = [extrude(BODY.map(([x, y]) => at(x, y)), THICK)];
  const add = (g: THREE.BufferGeometry) => parts.push(g.index ? g.toNonIndexed() : g);
  const tube = (pts: Pt[], r: number, z: number, seg = 14) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(...at(x, y), 0))), seg, r / SPAN, 7, false);
    g.translate(0, 0, z);
    add(g);
  };
  const bump = (X: number, Y: number, rx: number, ry: number, rz: number, z: number) => {
    const g = new THREE.SphereGeometry(1, 12, 9);
    g.scale(rx / SPAN, ry / SPAN, rz / SPAN);
    g.translate(...at(X, Y), z);
    add(g);
  };
  for (const s of [1, -1]) {
    const z = (s * THICK) / 2;
    tube([[215, 725], [300, 640], [380, 690], [470, 735], [560, 730], [630, 700]], 34, z, 18); // 上唇到腮
    tube([[260, 730], [330, 790], [420, 840], [455, 890], [390, 950], [290, 990]], 36, z, 18); // 张开的口
    bump(250, 730, 34, 30, 44, z); // 鼻
    bump(420, 640, 66, 40, 40, z); // 眼眶
    bump(415, 645, 30, 24, 62, z); // 眼
    tube([[340, 600], [430, 600], [520, 660], [590, 650]], 18, z, 10); // 眉
    bump(540, 850, 62, 66, 44, z); // 腮后的鬃，一团接一团
    bump(505, 960, 66, 58, 40, z);
    bump(420, 1015, 62, 42, 36, z);
    bump(320, 1035, 56, 30, 32, z);
    tube([[190, 230], [270, 220], [325, 300], [345, 400], [340, 520], [320, 590]], 16, z, 18); // 尾尖下来的一道边
    tube([[250, 165], [430, 165], [600, 220], [720, 320], [780, 460], [800, 620], [825, 860]], 20, z, 24); // 背上的一道边
  }
  const base = new THREE.BoxGeometry(600 / SPAN, 55 / SPAN, THICK + 0.05).toNonIndexed(); // 脚下一道线脚
  base.translate(...at(545, 1088), 0);
  add(base);
  const g = mergeGeometries(parts.map(stripColor), false)!;
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (CX - pos.getX(i) * SPAN - TX) / TW, 1 - (BASE - pos.getY(i) * SPAN - TY) / TH);
  return g;
}
/** 鸱吻的釉：身子橘黄带鳞，背上和前面各一道青绿边，尾尖青绿，头和鬃青蓝，口里橘色 */
export function chiweiGlaze() {
  const W = 736, H = 1024, k = H / TH;
  const { c, b, done } = pair(W, H, '#c98a4c');
  const rand = mulberry(5);
  const X = (x: number) => (x - TX) * k, Y = (y: number) => (y - TY) * k;
  const path = (pts: number[][]) => {
    c.beginPath();
    for (const [x, y] of pts) c.lineTo(X(x), Y(y));
  };
  const poly = (pts: number[][], col: string) => {
    c.fillStyle = col;
    path(pts);
    c.fill();
  };
  const line = (pts: number[][], w: number, col: string) => {
    c.strokeStyle = col;
    c.lineWidth = w * k;
    c.lineCap = c.lineJoin = 'round';
    path(pts);
    c.stroke();
  };
  const oval = (x: number, y: number, rx: number, ry: number, col: string) => {
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(X(x), Y(y), rx * k, ry * k, 0, 0, Math.PI * 2);
    c.fill();
  };
  for (let i = 0; i < 60; i++) blob(c, rand() * W, rand() * H, 16 + rand() * 46, ['rgba(214,150,70,', 'rgba(190,116,72,', 'rgba(206,150,110,'][i % 3], 0.4);
  // 鳞：一排排大鱼鳞
  for (let r = 0; r < 22; r++)
    for (let q = 0; q < 16; q++)
      for (const [ctx, st] of [[c, 'rgba(120,66,36,0.4)'], [b, '#5e5e5e']] as const) {
        ctx.strokeStyle = st;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(q * 50 + (r % 2) * 25, r * 34, 25, 0.08 * Math.PI, 0.92 * Math.PI);
        ctx.stroke();
      }
  // 尾尖和两道边：青绿
  poly([[120, 95], [250, 95], [262, 160], [300, 250], [230, 240], [220, 300], [120, 300]], '#6f9a8c');
  line([[190, 230], [270, 220], [325, 300], [345, 400], [340, 520], [320, 590]], 40, '#5f8f92');
  line([[250, 150], [430, 155], [600, 210], [720, 310], [785, 460], [805, 620], [835, 860], [840, 1115]], 58, '#7fa99a');
  line([[270, 178], [430, 184], [585, 238], [695, 335], [752, 470], [772, 620], [795, 860]], 6, '#5a7a68');
  // 头：青绿底，唇和腮橘黄
  poly([[185, 700], [300, 600], [440, 640], [620, 650], [640, 720], [590, 830], [640, 900], [600, 1010], [480, 1060], [250, 1070], [240, 790]], '#5f8f8a');
  poly([[245, 800], [330, 830], [400, 870], [330, 930], [255, 970]], '#8db4bd'); // 口里
  line([[260, 730], [330, 790], [420, 840], [455, 890], [390, 950], [290, 990]], 60, '#c98645');
  line([[215, 725], [300, 640], [380, 690], [470, 735], [560, 730], [630, 700]], 30, '#7f8f6a');
  line([[300, 700], [380, 760], [480, 800], [590, 790]], 22, '#4b7f78');
  line([[340, 600], [430, 600], [520, 660], [590, 650]], 30, '#d9c09a');
  oval(420, 640, 60, 34, '#4c7a72');
  oval(415, 645, 28, 22, '#d6cbb0');
  oval(405, 645, 13, 13, '#26302f');
  for (const [x, y] of [[540, 850], [505, 960], [420, 1015], [320, 1035]]) {
    oval(x, y, 68, 56, '#56879a');
    line([[x - 36, y + 22], [x + 8, y + 32], [x + 38, y - 8]], 9, '#9fbfc0');
  }
  poly([[640, 860], [700, 800], [720, 1060], [600, 1060], [630, 960]], '#b8682f');
  // 脚下线脚：青、黄、青三道
  for (const [y, col] of [[1070, '#8fb0a4'], [1085, '#c99a52'], [1106, '#5f9a92']] as const) line([[230, y], [850, y]], 16, col);
  return done(1, 1, 0, 0);
}

// ---------------------------------------------------------------- 垂兽
/** 垂脊下端的兽头，头朝外（x 正方向），高 1 个单位；照片上被树叶挡住一半，只照露出来的部分描 */
export function shouGeo() {
  const g = stripColor(extrude([
    [-0.42, 0], [0.42, 0], [0.4, 0.16], [0.28, 0.28], [0.3, 0.36], [0.46, 0.4], [0.5, 0.5], [0.44, 0.56], [0.52, 0.66],
    [0.46, 0.76], [0.3, 0.84], [0.16, 0.98], [-0.04, 1], [-0.18, 0.92], [-0.24, 0.74], [-0.2, 0.52], [-0.3, 0.34], [-0.42, 0.2],
  ], 0.36));
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) + 0.5, pos.getY(i));
  return g;
}
export function shouGlaze() {
  const N = 256;
  const { c, b, done } = pair(N, N, '#5f9580');
  const line = (pts: number[][], w: number, col: string) => {
    for (const [ctx, st] of [[c, col], [b, '#c8c8c8']] as const) {
      ctx.strokeStyle = st;
      ctx.lineWidth = w * N;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [x, y] of pts) ctx.lineTo((x + 0.5) * N, (1 - y) * N);
      ctx.stroke();
    }
  };
  for (let i = 0; i < 6; i++) line([[-0.12 - i * 0.02, 0.42 - i * 0.05], [-0.42, 0.3 - i * 0.06]], 0.028, i % 2 ? '#c99448' : '#7fb0a4'); // 鬃
  line([[0.46, 0.5], [0.26, 0.46], [0.12, 0.36], [0.2, 0.16], [0.4, 0.08]], 0.07, '#c8913f'); // 颌
  line([[0.5, 0.64], [0.3, 0.6], [0.1, 0.66]], 0.05, '#c4683a'); // 口
  line([[0.3, 0.84], [0.12, 0.8], [0, 0.88]], 0.05, '#cfa04c'); // 眉
  for (const [r, col] of [[0.06, '#d6cbb0'], [0.03, '#26302f']] as const) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(0.66 * N, 0.26 * N, r * N, 0, Math.PI * 2);
    c.fill();
  }
  return done(1, 1, 0, 0);
}

// ---------------------------------------------------------------- 灰砖脊
/** 脊身：灰砖错缝平砌，抹白灰缝。一块约 0.56 × 0.29 米（照片 03 量），贴图坐标以米计 */
export function slabTex() {
  const W = 512, H = 256;
  const { c, b, done } = pair(W, H, '#8d8b8a');
  const rand = mulberry(17);
  for (let r = 0; r < 2; r++)
    for (let i = -1; i < 2; i++) {
      const v = Math.round(134 + rand() * 14), x = i * (W / 2) + r * (W / 4), y = (r * H) / 2;
      for (const x0 of i === -1 ? [x, x + W] : [x]) {
        c.fillStyle = `rgb(${v + 1},${v - 1},${v - 1})`;
        c.fillRect(x0, y, W / 2, H / 2);
        c.fillStyle = '#c4c2bd';
        c.fillRect(x0 - 3, y, 6, H / 2);
        b.fillStyle = '#5a5a5a';
        b.fillRect(x0 - 3, y, 6, H / 2);
      }
      c.fillStyle = '#6f6d6b';
      c.fillRect(0, y, W, 3);
    }
  for (let i = 0; i < 40; i++) blob(c, rand() * W, rand() * H, 10 + rand() * 40, i % 2 ? 'rgba(110,108,106,' : 'rgba(170,168,164,', 0.25);
  const t = done(1 / 1.12, 1 / 0.58, 0, 0, true);
  t.map.wrapT = t.bumpMap.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- 窗棂
/** 棂条：斜方格（门扇、边窗）或正方格（横窗），一格一张，平铺；贴图坐标以米计，cell 是一格几米 */
export function latticeTex(kind: 'diag' | 'grid', cell: number) {
  const N = 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  g.fillStyle = kind === 'diag' ? '#5d5355' : '#3f3636';
  g.fillRect(0, 0, N, N);
  g.strokeStyle = '#8f5148';
  g.lineWidth = kind === 'diag' ? 11 : 20;
  g.beginPath();
  if (kind === 'diag')
    for (const d of [-N, 0, N]) {
      g.moveTo(d - 8, -8);
      g.lineTo(d + N + 8, N + 8);
      g.moveTo(d + N + 8, -8);
      g.lineTo(d - 8, N + 8);
    }
  else {
    g.moveTo(0, 0);
    g.lineTo(N, 0);
    g.moveTo(0, 0);
    g.lineTo(0, N);
    g.moveTo(N, 0);
    g.lineTo(N, N);
    g.lineTo(0, N);
  }
  g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / cell, 1 / cell);
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- 两块匾
const FONT = '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", "STSong", serif';
const S = 1024, SHU = [8, 8, 600, 700], HENG = [8, 720, 930, 296];
/** 竖匾中间那块板占整块的范围（左、上、右、下） */
export const SHU_BODY = [0.12, 0.02, 0.88, 0.84];
/** 竖匾“薄伽教藏”黑地金字；横匾旧木板墨字，照片上认得出“刹重新”，最右边的字被树叶挡住，空着 */
export function bianTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const rand = mulberry(3);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const word = (ch: string, x: number, y: number, size: number, col: string) => {
    g.font = `bold ${size}px ${FONT}`;
    g.fillStyle = g.strokeStyle = col;
    g.lineWidth = size * 0.02;
    g.lineJoin = 'round';
    g.fillText(ch, x, y);
    g.strokeText(ch, x, y);
  };
  {
    const [x, y, w, h] = SHU, [l, t, r, bt] = SHU_BODY;
    const P = (u: number, v: number): Pt => [x + u * w, y + v * h];
    // 两边红褐的牌带，外沿一溜小波浪
    g.fillStyle = '#5a3530';
    g.beginPath();
    const edge = (v: number, i: number) => 0.025 + 0.02 * Math.sin(v * 6) + 0.008 * Math.sin(i * 2.1);
    for (let i = 0; i <= 60; i++) g.lineTo(...P(1 - edge(i / 60, i), 0.01 + (i / 60) * 0.98));
    for (let i = 60; i >= 0; i--) g.lineTo(...P(edge(i / 60, i), 0.01 + (i / 60) * 0.98));
    g.fill();
    // 下面浅色的牌舌，下沿花边
    g.fillStyle = '#8a8274';
    g.beginPath();
    g.moveTo(...P(l - 0.01, bt));
    g.lineTo(...P(r + 0.01, bt));
    g.lineTo(...P(0.95, 0.93));
    for (let i = 0; i <= 40; i++) {
      const u = 0.94 - (i / 40) * 0.88;
      g.lineTo(...P(u, 0.93 + 0.022 * Math.cos((u - 0.5) * 7) + 0.006 * Math.sin(i * 1.9)));
    }
    g.lineTo(...P(0.05, 0.93));
    g.fill();
    // 黑地，左右各一条细花边
    const [bx, by] = P(l, t), bw = (r - l) * w, bh = (bt - t) * h;
    g.fillStyle = '#23262b';
    g.fillRect(bx, by, bw, bh);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = i % 2 ? 'rgba(80,84,88,0.12)' : 'rgba(10,10,14,0.2)';
      g.fillRect(bx + rand() * bw, by + rand() * bh * 0.5, 2 + rand() * 3, bh * (0.2 + rand() * 0.3));
    }
    for (const u of [bx, bx + bw - 16]) {
      g.fillStyle = '#6f675a';
      g.fillRect(u, by, 16, bh);
      g.fillStyle = '#2a2724';
      for (let i = 0; i < 48; i++) g.fillRect(u + 4 + (i % 2) * 4, by + (i * bh) / 48, 5, 6);
    }
    [...'薄伽教藏'].forEach((ch, i) => word(ch, bx + bw * (i < 2 ? 0.73 : 0.27), by + bh * (i % 2 ? 0.74 : 0.28), bh * 0.36, '#8f6a34'));
  }
  {
    const [x, y, w, h] = HENG;
    g.fillStyle = '#6f6250';
    g.fillRect(x, y, w, h);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = ['rgba(110,96,74,0.25)', 'rgba(168,152,122,0.22)', 'rgba(70,58,44,0.14)'][i % 3];
      const n = 0.2 + rand() * 0.6;
      g.fillRect(x + rand() * (1 - n) * w, y + rand() * (h - 5), n * w, 2 + rand() * 4);
    }
    g.strokeStyle = '#3f352b';
    g.lineWidth = 8;
    g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    [...'新重刹'].forEach((ch, i) => word(ch, x + w * (0.29 + i * 0.205), y + h * 0.5, h * 0.6, '#1d1e22'));
    // 左头四行小字，照片上看不清，只画出行列
    g.fillStyle = 'rgba(45,40,34,0.75)';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 17; j++) g.fillRect(x + w * (0.06 + i * 0.032) + rand() * 3, y + h * (0.16 + j * 0.043), 7 + rand() * 6, 7);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** 一块匾的面：宽 w、高 h（米），正中在原点 */
export function bianFace(which: 'shu' | 'heng', w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const [x, y, cw, ch] = which === 'shu' ? SHU : HENG;
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * cw) / S, 1 - (y + (1 - uv.getY(i)) * ch) / S);
  return g;
}
