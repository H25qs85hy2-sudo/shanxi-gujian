import * as THREE from 'three';

/**
 * 整座的轴测线稿（2026-12-16，建筑总目录的“线稿”，外部评估 11.4）。
 * 和分层线稿（layerdraw.ts）同一个做法，只是不拆开：用正投影从左前上方照两遍（法线图、深度图），
 * 外轮廓描粗墨线，法线拐了或深度断开的地方描细淡线。照的就是这座的模型，不另画。
 * 返回透明底的 PNG 和画幅宽高比（高 ÷ 宽）。
 */
export function inkDrawing(
  renderer: THREE.WebGLRenderer,
  group: THREE.Object3D,
  /** 画幅宽（CSS 像素），按 2 倍分辨率照 */
  cssW: number,
  ink: string,
): { url: string; aspect: number } {
  const tmp = new THREE.Scene();
  const parent = group.parent;
  tmp.add(group);
  group.updateMatrixWorld(true);

  // 斜着从左前上方看（各模型正面都朝 +z）
  const dir = new THREE.Vector3(-0.8, 0.55, 1.3).normalize();
  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const near = radius * 0.5;
  const far = radius * 3.5;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, near, far);
  cam.position.copy(center).addScaledVector(dir, radius * 2);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);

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
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  const shot = (w: number, h: number, mat: THREE.Material) => {
    tmp.overrideMaterial = mat;
    const rt = new THREE.WebGLRenderTarget(w, h);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(tmp, cam);
    const px = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    rt.dispose();
    return px;
  };
  const frame = (a: number, b: number, c: number, d: number, pad = 0.03) => {
    const w = b - a, h = d - c;
    cam.left = a - w * pad; cam.right = b + w * pad; cam.bottom = c - h * pad; cam.top = d + h * pad;
    cam.updateProjectionMatrix();
  };
  // 先按包围盒八个角取框，粗照一遍量出真正占的范围，再收紧
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(cam.matrixWorldInverse);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  frame(x0, x1, y0, y1);
  {
    const W = 200, H = Math.round((200 * (cam.top - cam.bottom)) / (cam.right - cam.left));
    const px = shot(W, H, depthMat);
    let a = W, b = -1, c = H, d = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3]) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
    if (b >= a) {
      const sx = (cam.right - cam.left) / W, sy = (cam.top - cam.bottom) / H;
      const L = cam.left, B = cam.bottom;
      frame(L + (a - 1) * sx, L + (b + 2) * sx, B + (c - 1) * sy, B + (d + 2) * sy, 0.02);
    }
  }
  const aspect = (cam.top - cam.bottom) / (cam.right - cam.left);
  const W = Math.round(cssW * 2);
  const H = Math.round(W * aspect);
  const nPx = shot(W, H, normalMat);
  const dPx = shot(W, H, depthMat);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  tmp.overrideMaterial = null;
  tmp.remove(group);
  parent?.add(group);
  normalMat.dispose();
  depthMat.dispose();

  // ---------- 描线 ----------
  const N = W * H;
  const on = new Uint8Array(N);
  const nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N), dz = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const s = ((H - 1 - y) * W + x) * 4; // 读出来是上下颠倒的
      const i = y * W + x;
      on[i] = dPx[s + 3] ? 1 : 0;
      nx[i] = nPx[s] / 127.5 - 1; ny[i] = nPx[s + 1] / 127.5 - 1; nz[i] = nPx[s + 2] / 127.5 - 1;
      dz[i] = (dPx[s] + dPx[s + 1] / 255) / 255;
    }
  }
  // 深度断开：和邻格差 20 厘米以上，并且另一侧没有跟着差这么多。斜看的平面（月台、侧墙、背坡）相邻两格也会差几十厘米
  // （殿越大、一格合得越多），但两侧差得一样，不是线
  const jump = 0.2 / (far - near);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const c = new THREE.Color(ink);
  const [r, g, b] = [c.r * 255, c.g * 255, c.b * 255];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let a = 0;
      for (const j of [x + 1 < W ? i + 1 : -1, y + 1 < H ? i + W : -1, x > 0 ? i - 1 : -1, y > 0 ? i - W : -1]) {
        if (j < 0) { if (on[i]) a = 235; continue; }
        if (on[i] !== on[j]) { a = 235; break; } // 外轮廓：里外两格都描，两像素粗
        if (!on[i]) continue;
        const dot = nx[i] * nx[j] + ny[i] * ny[j] + nz[i] * nz[j];
        // 折线：法线拐得多（瓦陇这种小起伏不算）或深度断开
        const o = 2 * i - j; // 另一侧那一格；在画外或殿外时只看这一侧
        const bend = o >= 0 && o < N && on[o] ? dz[j] + dz[o] - 2 * dz[i] : Infinity;
        if (dot < 0.5 || (Math.abs(dz[i] - dz[j]) > jump && Math.abs(bend) > jump)) a = Math.max(a, 95);
      }
      // 里面铺一层极淡的墨，看得出形体
      if (!a && on[i]) a = 10;
      const o = i * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { url: canvas.toDataURL('image/png'), aspect };
}
