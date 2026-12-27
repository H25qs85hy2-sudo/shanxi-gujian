import * as THREE from 'three';
import { LAYERS, type BuiltModel, type Layer } from './kit';

/**
 * 分层线稿（2026-12-14，外部评估 6.5）：把模型全拆开，用正投影斜着从左前上方照一张，描成墨线，
 * 一眼看清九层上下怎么叠。不另画：照的就是这座的模型，形状、层次和模型一致。
 * 做法：在一个临时场景里照三遍（每层一个颜色的编号图、法线图、深度图），在画布上按“编号变了是层的轮廓、
 * 法线或深度跳了是层里的折线”描线。编号图同时用来认鼠标点在哪一层。
 */
export interface LayerDrawing {
  el: HTMLElement;
  /** 线稿上标出：鼠标或焦点指着的层、点了亮着的层、藏起来的层 */
  update(s: { active: Layer | null; pinned: Layer | null; hidden: Set<Layer> }): void;
}

const NONE = 255;

function drawMaterials(near: number, far: number) {
  const idMats = LAYERS.map((_, i) => new THREE.MeshBasicMaterial({ color: new THREE.Color((i + 1) / 16, 0, 0), side: THREE.DoubleSide }));
  const normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  const depthMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uNear: { value: near }, uFar: { value: far } },
    vertexShader: `varying float vZ;
      #include <common>
      void main() {
        #include <begin_vertex>
        #include <project_vertex>
        vZ = -mvPosition.z;
      }`,
    fragmentShader: `varying float vZ; uniform float uNear; uniform float uFar;
      void main() {
        float d = clamp((vZ - uNear) / (uFar - uNear), 0.0, 1.0) * 255.0;
        gl_FragColor = vec4(floor(d) / 255.0, fract(d), 0.0, 1.0);
      }`,
  });
  return { idMats, normalMat, depthMat };
}

/** 线稿用的着色器先编译好（单个网格、成排的椽各一套）。编好的一直留着，拖宽重描时也用 */
let warm: Promise<unknown> | null = null;
export function warmDrawing(renderer: THREE.WebGLRenderer): Promise<unknown> {
  if (warm) return warm;
  const { idMats, normalMat, depthMat } = drawMaterials(1, 2);
  const tmp = new THREE.Scene();
  const geo = new THREE.BufferGeometry();
  for (const mat of [idMats[0], normalMat, depthMat]) tmp.add(new THREE.Mesh(geo, mat), new THREE.InstancedMesh(geo, mat, 1));
  // 画到离屏的图上和画到画布上用的着色器不一样，编译时要指着离屏的图
  const prev = renderer.getRenderTarget();
  const rt = new THREE.WebGLRenderTarget(1, 1);
  renderer.setRenderTarget(rt);
  warm = renderer.compileAsync(tmp, new THREE.OrthographicCamera());
  renderer.setRenderTarget(prev);
  rt.dispose();
  return warm;
}

export function drawLayers(
  renderer: THREE.WebGLRenderer,
  model: BuiltModel,
  layerOf: (mesh: THREE.Object3D) => Layer | undefined,
  exNow: number,
  cssW: number,
  on: { hover(l: Layer | null): void; pick(l: Layer | null): void },
  /** 小图（建筑页滚动讲解里压在模型画面角上）：只写亮着那一层的名字，不能点 */
  compact = false,
): LayerDrawing {
  // ---------- 照三遍 ----------
  const meshes = model.meshes;
  const saved = meshes.map((m) => m.material);
  const vis = LAYERS.map((l) => model.layers[l].visible);
  const parent = model.group.parent;
  model.explode(1);
  // 模型里拆开的间距是按转着看定的，线稿上再拉开一倍，层与层之间留出空白（木塔按层段拆，层组本身不动，不受影响）
  for (const l of LAYERS) model.layers[l].position.y *= 2;
  for (const l of LAYERS) model.layers[l].visible = true;
  const tmp = new THREE.Scene();
  tmp.add(model.group);
  model.group.updateMatrixWorld(true);

  // 斜着从左前上方看（正面朝 +z）
  const dir = new THREE.Vector3(-0.75, 0.85, 1.25).normalize();
  const box = new THREE.Box3().setFromObject(model.group);
  const center = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, radius * 4);
  cam.position.copy(center).addScaledVector(dir, radius * 2);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);
  // 按包围盒八个角在画面上的范围取框，留一点边
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const inv = cam.matrixWorldInverse;
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  // 包围盒的角比实际的形状宽，先照一遍编号图量出真正占的范围，再收紧照一遍
  const pad = 0.04;
  const dpr = Math.max(2, Math.min(3, devicePixelRatio || 1));
  const near = radius * 0.5;
  const far = radius * 3.5;
  cam.near = near;
  cam.far = far;

  const { idMats, normalMat, depthMat } = drawMaterials(near, far);

  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  const shot = (w: number, h: number, mat: (m: THREE.Mesh | THREE.InstancedMesh) => THREE.Material) => {
    meshes.forEach((m) => (m.material = mat(m)));
    const rt = new THREE.WebGLRenderTarget(w, h);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(tmp, cam);
    const px = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    rt.dispose();
    return px;
  };
  const idOf = (m: THREE.Object3D) => {
    const l = layerOf(m);
    return idMats[l ? LAYERS.indexOf(l) : 0];
  };
  const frame = (a: number, b: number, c: number, d: number) => {
    const w = b - a, h = d - c;
    cam.left = a - w * pad; cam.right = b + w * pad; cam.bottom = c - h * pad; cam.top = d + h * pad;
    cam.updateProjectionMatrix();
  };
  // 粗照一遍量范围
  frame(x0, x1, y0, y1);
  {
    const W = 200, H = Math.round((200 * (cam.top - cam.bottom)) / (cam.right - cam.left));
    const px = shot(W, H, idOf);
    let a = W, b = -1, c = H, d = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3]) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
    if (b >= a) {
      const sx = (cam.right - cam.left) / W, sy = (cam.top - cam.bottom) / H;
      const L = cam.left, B = cam.bottom;
      frame(L + (a - 1) * sx, L + (b + 2) * sx, B + (c - 1) * sy, B + (d + 2) * sy);
    }
  }
  const aspect = (cam.top - cam.bottom) / (cam.right - cam.left);
  // 右边留一列写层名
  const GUTTER = compact ? 40 : 46;
  const artW = cssW - GUTTER;
  const cssH = Math.round(Math.min(artW * (compact ? 1.2 : 1.45), artW * aspect));
  // 高被限住时左右收窄，保持比例
  const drawW = Math.round(cssH / aspect);
  const W = Math.round(drawW * dpr);
  const H = Math.round(cssH * dpr);
  const idPx = shot(W, H, idOf);
  const nPx = shot(W, H, () => normalMat);
  const dPx = shot(W, H, () => depthMat);

  // 还原
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  meshes.forEach((m, i) => (m.material = saved[i]));
  LAYERS.forEach((l, i) => (model.layers[l].visible = vis[i]));
  parent?.add(model.group);
  model.explode(exNow);
  model.group.updateMatrixWorld(true);
  idMats.forEach((m) => m.dispose());
  normalMat.dispose();
  depthMat.dispose();

  // ---------- 描线 ----------
  // 读出来的图是上下颠倒的（第 0 行在最下面），这里翻过来
  const N = W * H;
  const id = new Uint8Array(N);
  const nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N), dz = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const s = ((H - 1 - y) * W + x) * 4;
      const i = y * W + x;
      id[i] = idPx[s + 3] ? Math.round((idPx[s] / 255) * 16) - 1 : NONE;
      nx[i] = nPx[s] / 127.5 - 1; ny[i] = nPx[s + 1] / 127.5 - 1; nz[i] = nPx[s + 2] / 127.5 - 1;
      dz[i] = (dPx[s] + dPx[s + 1] / 255) / 255;
    }
  }
  // 0 不是线，1 层的轮廓（粗、墨色），2 层里的折线（细、淡）
  const edge = new Uint8Array(N);
  const edgeId = new Uint8Array(N).fill(NONE);
  // 深度断开：和邻格差 25 厘米以上，并且另一侧没有跟着差这么多。斜看的平面（月台、侧墙、屋面）相邻两格也会差几十厘米
  // （殿越大、一格合得越多），但两侧差得一样，不是线（和 linework.ts 同一个判断）
  const jump = 0.25 / (far - near);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const me = id[i];
      for (const j of [x + 1 < W ? i + 1 : -1, y + 1 < H ? i + W : -1, x > 0 ? i - 1 : -1, y > 0 ? i - W : -1]) {
        if (j < 0) continue;
        const it = id[j];
        if (it !== me) {
          // 和外面交界：外面那一格也描上，轮廓两像素粗；两层交界各描各的
          edge[i] = 1;
          edgeId[i] = me === NONE ? it : me;
          break;
        }
        if (me === NONE || edge[i]) continue;
        const dot = nx[i] * nx[j] + ny[i] * ny[j] + nz[i] * nz[j];
        const o = 2 * i - j; // 另一侧那一格；在画外或不是同一层时只看这一侧
        const bend = o >= 0 && o < N && id[o] === me ? dz[j] + dz[o] - 2 * dz[i] : Infinity;
        if (dot < 0.7 || (Math.abs(dz[i] - dz[j]) > jump && Math.abs(bend) > jump)) {
          edge[i] = 2;
          edgeId[i] = me;
        }
      }
    }
  }

  // ---------- 画布和交互 ----------
  const el = document.createElement('figure');
  el.className = compact ? 'nc-draw compact' : 'nc-draw';
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  canvas.style.width = `${drawW}px`;
  canvas.style.left = '0';
  canvas.style.height = `${cssH}px`;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '这座模型全拆开的轴测线稿，九层从下往上叠');
  const cap = document.createElement('figcaption');
  const art = document.createElement('div');
  art.className = 'nc-draw-art';
  art.style.width = `${drawW + GUTTER}px`;
  art.style.height = `${cssH}px`;
  const svgNS = 'http://www.w3.org/2000/svg';
  const leaders = document.createElementNS(svgNS, 'svg');
  leaders.setAttribute('aria-hidden', 'true');
  leaders.setAttribute('width', String(drawW + GUTTER));
  leaders.setAttribute('height', String(cssH));
  art.append(canvas, leaders);
  el.append(art, cap);
  const ctx = canvas.getContext('2d')!;

  const css = getComputedStyle(document.documentElement);
  const rgb = (v: string, fb: string) => {
    ctx.fillStyle = fb;
    ctx.fillStyle = css.getPropertyValue(v).trim() || fb;
    const h = String(ctx.fillStyle);
    if (h.startsWith('#')) return [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
    const m = h.match(/[\d.]+/g)!.map(Number);
    return m.slice(0, 3);
  };
  const ink = rgb('--ink', '#2b2622');
  const paper = rgb('--paper', '#f7f1e6');
  const accent = rgb('--accent', '#a8402e');
  // 面的明暗：光从左上来，朝上的面亮、侧面略暗（纸上淡淡一层，不抢线）
  const shade = new Float32Array(N);
  for (let i = 0; i < N; i++) shade[i] = 0.9 + 0.1 * Math.max(0, 0.45 * -nx[i] + 0.85 * ny[i] + 0.3 * nz[i]);

  const img = ctx.createImageData(W, H);
  let state = { active: null as Layer | null, pinned: null as Layer | null, hidden: new Set<Layer>() };
  function paint() {
    const d = img.data;
    const act = state.active ? LAYERS.indexOf(state.active) : -1;
    const pin = state.pinned ? LAYERS.indexOf(state.pinned) : -1;
    const hid = new Set([...state.hidden].map((l) => LAYERS.indexOf(l)));
    for (let i = 0; i < N; i++) {
      const o = i * 4;
      const me = id[i];
      const e = edge[i];
      if (me === NONE && !e) {
        d[o + 3] = 0;
        continue;
      }
      const lid = e ? edgeId[i] : me;
      const lit = lid === act || lid === pin;
      const faint = hid.has(lid);
      let r: number, g: number, b: number, a = 255;
      if (e === 1) {
        [r, g, b] = lit ? accent : ink;
      } else {
        const s = shade[i];
        [r, g, b] = paper.map((c) => c * s);
        if (lit) [r, g, b] = [r, g, b].map((c, k) => c * 0.72 + accent[k] * 0.28);
        if (e === 2) {
          const line = lit ? accent : ink;
          const k = lit ? 0.55 : 0.32;
          [r, g, b] = [r, g, b].map((c, j) => c * (1 - k) + line[j] * k);
        }
      }
      if (faint) a = 70;
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a;
    }
    ctx.putImageData(img, 0, 0);
    el.classList.toggle('idle', !state.active && !state.pinned);
    for (const [l, t] of tags) {
      const on = l === state.active || l === state.pinned;
      t.btn.classList.toggle('on', on);
      t.btn.classList.toggle('off', state.hidden.has(l));
      t.btn.setAttribute('aria-pressed', String(l === state.pinned));
      t.line.parentElement!.classList.toggle('on', on);
    }
    const lit = state.pinned ?? state.active;
    cap.textContent = state.pinned
      ? `亮着：${state.pinned}。再点一下取消`
      : lit
        ? `${lit}${state.hidden.has(lit) ? '（藏着，点了显示并亮起）' : ''}`
        : '全拆开的样子。点一层，模型里亮起这一层';
  }

  // ---------- 层名：右边一列，引线连到这一层露出来的、偏右的一处 ----------
  const sum = LAYERS.map(() => ({ n: 0, y: 0, best: -Infinity, tx: 0, ty: 0 }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = id[y * W + x];
    if (v !== NONE) (sum[v].n++, (sum[v].y += y));
  }
  for (const s of sum) if (s.n) s.y /= s.n;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const v = id[y * W + x];
    if (v === NONE) continue;
    const s = sum[v];
    const score = x - 1.5 * Math.abs(y - s.y);
    if (score > s.best) (s.best = score), (s.tx = x), (s.ty = y);
  }
  const labels = LAYERS.map((l, i) => ({ l, i, ...sum[i], y: sum[i].y / dpr })).filter((s) => s.n > 30 * dpr * dpr);
  labels.sort((a, b) => a.y - b.y);
  // 上下错开：相邻至少 15 像素，整列不出框
  const GAP = 15;
  for (let k = 1; k < labels.length; k++) labels[k].y = Math.max(labels[k].y, labels[k - 1].y + GAP);
  const over = labels.length ? labels[labels.length - 1].y - (cssH - 8) : 0;
  if (over > 0) labels.forEach((s) => (s.y -= over));
  for (let k = labels.length - 2; k >= 0; k--) labels[k].y = Math.min(labels[k].y, labels[k + 1].y - GAP);
  const tags = new Map<Layer, { btn: HTMLButtonElement; line: SVGPathElement }>();
  for (const s of labels) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nc-draw-tag';
    btn.textContent = s.l;
    btn.style.top = `${s.y}px`;
    btn.style.left = `${drawW + 8}px`;
    btn.addEventListener('click', () => on.pick(s.l));
    btn.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && on.hover(s.l));
    btn.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && on.hover(null));
    btn.addEventListener('focus', () => btn.matches(':focus-visible') && on.hover(s.l));
    btn.addEventListener('blur', () => on.hover(null));
    const line = document.createElementNS(svgNS, 'path');
    const tx = s.tx / dpr, ty = s.ty / dpr;
    line.setAttribute('d', `M${tx.toFixed(1)},${ty.toFixed(1)} L${(drawW + 2).toFixed(1)},${s.y.toFixed(1)} L${(drawW + 6).toFixed(1)},${s.y.toFixed(1)}`);
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('cx', tx.toFixed(1));
    dot.setAttribute('cy', ty.toFixed(1));
    dot.setAttribute('r', '1.8');
    const g = document.createElementNS(svgNS, 'g');
    g.append(line, dot);
    leaders.append(g);
    art.append(btn);
    tags.set(s.l, { btn, line });
  }

  const at = (e: PointerEvent | MouseEvent): Layer | null => {
    const r = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * H);
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    // 点在线上也算：近处 3 像素里找一格有层的
    for (let k = 0; k <= 3 * dpr; k++) {
      for (const [dx, dy] of [[0, 0], [k, 0], [-k, 0], [0, k], [0, -k]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const v = id[yy * W + xx];
        if (v !== NONE) return LAYERS[v];
      }
    }
    return null;
  };
  let hover: Layer | null = null;
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const l = at(e);
    if (l === hover) return;
    hover = l;
    canvas.style.cursor = l ? 'pointer' : '';
    on.hover(l);
  });
  canvas.addEventListener('pointerleave', () => {
    if (hover === null) return;
    hover = null;
    on.hover(null);
  });
  canvas.addEventListener('click', (e) => on.pick(at(e)));

  return {
    el,
    update(s) {
      state = s;
      paint();
    },
  };
}
