// 画古建入门开头三张钥匙卡的配图：node scripts/intro-keys.mjs，写到 public/intro/key-1、2、3.webp。
// 都照自本站的复原模型，不另画：一 南禅寺大殿线稿、屋面涂朱砂；二 南禅寺叠在佛光寺东大殿前的正面剪影，同一比例；
// 三 南禅寺一层层拆开、铺作涂朱砂。改了这两座模型的外形要重画。借本机的 Chrome，不另下浏览器。
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = new URL('..', import.meta.url).pathname;
const server = await createServer({ root: ROOT, server: { port: 4990, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`${server.resolvedUrls.local[0]}buildings.html`);
  const shots = await page.evaluate(async () => {
    const T = await import('/@id/three');
    const { ENTRIES } = await import('/src/compare/entries.ts');
    const { LAYERS } = await import('/src/model/kit.ts');
    const { renderSilhouette } = await import('/src/compare/silhouette.ts');
    (await import('/src/roof/textures.ts')).holdPhotos(); // 只要形状，不读贴图
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    const nanchan = await ENTRIES.nanchan.build();
    const foguang = await ENTRIES.foguang.build();
    const W = 720;

    /** 轴测线稿，tint 那一层涂朱砂；spread 大于 0 时拆开，层距乘这么多（描线的做法同 src/model/linework.ts） */
    const draw = (model, tint, spread, eye) => {
      model.explode(spread ? 1 : 0);
      if (spread) for (const l of LAYERS) model.layers[l].position.y *= spread;
      const scene = new T.Scene();
      scene.add(model.group);
      model.group.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(model.group);
      const center = box.getCenter(new T.Vector3());
      const radius = box.getSize(new T.Vector3()).length() / 2;
      const near = radius * 0.5, far = radius * 3.5;
      const cam = new T.OrthographicCamera(-1, 1, 1, -1, near, far);
      cam.position.copy(center).addScaledVector(new T.Vector3(...eye).normalize(), radius * 2);
      cam.lookAt(center);
      cam.updateMatrixWorld(true);
      const normalMat = new T.MeshNormalMaterial({ side: T.DoubleSide });
      const depthMat = new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: { uNear: { value: near }, uFar: { value: far } },
        vertexShader: 'varying float vZ;\n#include <common>\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\nvZ=-mvPosition.z;}',
        fragmentShader: 'varying float vZ;uniform float uNear;uniform float uFar;void main(){float d=clamp((vZ-uNear)/(uFar-uNear),0.,1.)*255.;gl_FragColor=vec4(floor(d)/255.,fract(d),0.,1.);}',
      });
      const idMats = LAYERS.map((_, i) => new T.ShaderMaterial({
        side: T.DoubleSide,
        vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `void main(){gl_FragColor=vec4(${(((i + 1) * 20) / 255).toFixed(6)},0.,0.,1.);}`,
      }));
      renderer.setClearColor(0, 0);
      const shot = (w, h, mat) => {
        scene.overrideMaterial = mat;
        const rt = new T.WebGLRenderTarget(w, h);
        renderer.setRenderTarget(rt);
        renderer.clear();
        renderer.render(scene, cam);
        const px = new Uint8Array(w * h * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
        rt.dispose();
        renderer.setRenderTarget(null);
        return px;
      };
      const frame = (a, b, c, d, pad) => {
        const w = b - a, h = d - c;
        cam.left = a - w * pad; cam.right = b + w * pad; cam.bottom = c - h * pad; cam.top = d + h * pad;
        cam.updateProjectionMatrix();
      };
      // 先按包围盒取框，粗照一遍量出真正占的范围，再收紧
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < 8; i++) {
        const q = new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(cam.matrixWorldInverse);
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
      }
      frame(x0, x1, y0, y1, 0.02);
      {
        const w = 300, h = Math.round((300 * (cam.top - cam.bottom)) / (cam.right - cam.left));
        const px = shot(w, h, depthMat);
        let a = w, b = -1, c = h, d = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3]) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
        const sx = (cam.right - cam.left) / w, sy = (cam.top - cam.bottom) / h, L = cam.left, B = cam.bottom;
        frame(L + (a - 1) * sx, L + (b + 2) * sx, B + (c - 1) * sy, B + (d + 2) * sy, 0.01);
      }
      const H = Math.round((W * (cam.top - cam.bottom)) / (cam.right - cam.left));
      const nP = shot(W, H, normalMat), dP = shot(W, H, depthMat);
      const saved = model.meshes.map((m) => m.material);
      LAYERS.forEach((l, i) => model.layers[l].traverse((o) => { if (o.isMesh) o.material = idMats[i]; }));
      const iP = shot(W, H, null);
      model.meshes.forEach((m, i) => (m.material = saved[i]));
      scene.remove(model.group);

      const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
      const g = canvas.getContext('2d');
      const img = g.createImageData(W, H);
      const jump = 0.2 / (far - near); // 深度差 20 厘米以上算断开
      const want = (LAYERS.indexOf(tint) + 1) * 20;
      const light = new T.Vector3(-0.55, 0.75, 0.5).normalize();
      const at = (x, y) => ((H - 1 - y) * W + x) * 4;
      const depth = (s) => (dP[s] + dP[s + 1] / 255) / 255;
      const normal = (s) => [nP[s] / 127.5 - 1, nP[s + 1] / 127.5 - 1, nP[s + 2] / 127.5 - 1];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const s = at(x, y), o = (y * W + x) * 4, on = dP[s + 3] > 0, n = normal(s);
        let a = 0;
        for (const [i, j] of [[x + 1, y], [x, y + 1], [x - 1, y], [x, y - 1]]) {
          if (i < 0 || j < 0 || i >= W || j >= H) { if (on) a = 235; continue; }
          const t = at(i, j);
          if (on !== dP[t + 3] > 0) { a = 235; break; } // 外轮廓
          if (!on) continue;
          if (Math.abs(iP[s] - iP[t]) > 8) a = Math.max(a, 190); // 层与层的交界
          const m = normal(t);
          if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0.5 || Math.abs(depth(s) - depth(t)) > jump) a = Math.max(a, 95);
        }
        if (on && Math.abs(iP[s] - want) < 8) {
          const k = 0.72 + 0.34 * Math.max(0, n[0] * light.x + n[1] * light.y + n[2] * light.z) - (a ? 0.14 : 0);
          img.data.set(a > 100 ? [110, 34, 24, 235] : [Math.min(255, 176 * k + 8), Math.min(255, 66 * k + 4), Math.min(255, 47 * k + 4), 255], o);
        } else img.data.set([43, 38, 32, !a && on ? 16 : a], o);
      }
      g.putImageData(img, 0, 0);
      model.explode(0);
      return canvas;
    };

    /** 两座正面剪影同一比例：佛光寺淡墨在后，南禅寺朱砂在前 */
    const overlay = async () => {
      const side = async (m) => {
        const s = renderSilhouette(renderer, m.group, new T.Box3().setFromObject(m.group), 'front');
        const im = new Image();
        im.src = s.url;
        await im.decode();
        return { im, w: s.w, h: s.h };
      };
      const small = await side(nanchan), big = await side(foguang);
      const k = (W - 16) / big.w, H = Math.round(big.h * k) + 14, base = H - 6;
      const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
      const g = canvas.getContext('2d');
      const put = (s, x, color) => {
        const w = Math.round(s.w * k), h = Math.round(s.h * k);
        const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const q = c.getContext('2d');
        q.drawImage(s.im, 0, 0, w, h);
        q.globalCompositeOperation = 'source-in';
        q.fillStyle = color;
        q.fillRect(0, 0, w, h);
        g.drawImage(c, x, base - h);
      };
      put(big, 8, 'rgba(43,38,32,.26)');
      put(small, Math.round(W / 2 - (small.w * k) / 2), '#a63d2b');
      g.fillStyle = 'rgba(43,38,32,.5)';
      g.fillRect(0, base, W, 2);
      return canvas;
    };

    const out = [draw(nanchan, '屋面', 0, [-0.8, 0.5, 1.3]), await overlay(), draw(nanchan, '铺作', 1.35, [-0.8, 0.55, 1.3])];
    return out.map((c) => ({ url: c.toDataURL('image/webp', 0.88), w: c.width, h: c.height }));
  });
  mkdirSync(ROOT + 'public/intro', { recursive: true });
  shots.forEach(({ url, w, h }, i) => {
    const data = Buffer.from(url.split(',')[1], 'base64');
    writeFileSync(`${ROOT}public/intro/key-${i + 1}.webp`, data);
    console.log(`key-${i + 1}.webp ${w}×${h} ${Math.round(data.length / 1024)} KB`);
  });
} finally {
  await browser.close();
  await server.close();
}
