// 九座模型的正面剪影：用同比例对比那一套照法（src/compare/silhouette.ts）照一遍，存成 public/shapes/<id>.webp 和 data/model-shapes.json（宽、高，米）。
// 模型总页（models.html）下面那一排用它，不用一打开就建九座模型。模型改了外形要重跑：npm run shapes（要本机 Chrome，十几秒）；
// 参数表的数值变了 npm run check:data 会提醒，只改生成程序的查不出来，要自己记得。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { modelSignature } from './catalog.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const server = await createServer({ root: ROOT, server: { port: 4190, strictPort: true }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4190/topic.html');
  const shapes = await page.evaluate(async () => {
    const [THREE, { ENTRIES }, { COMPARE_MODEL_IDS }, { renderSilhouette }, { holdPhotos }] = await Promise.all(
      ['/@id/three', '/src/compare/entries.ts', '/src/compare/ids.ts', '/src/compare/silhouette.ts', '/src/roof/textures.ts'].map((m) => import(m)),
    );
    holdPhotos();
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    const out = {};
    for (const id of COMPARE_MODEL_IDS) {
      const { group } = await ENTRIES[id].build();
      const s = renderSilhouette(renderer, group, new THREE.Box3().setFromObject(group), 'front', 72);
      const im = new Image();
      im.src = s.url;
      await im.decode();
      // 放到台上时约 900 像素宽，存 1400 像素够用
      const k = Math.min(1, 1400 / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.round(im.width * k);
      c.height = Math.round(im.height * k);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, 0, 0, c.width, c.height);
      // 檐下、墙头几厘米的缝会透光，放大了是一道虚线：上下都是实的、不到 0.3 米的缝填实
      const px = g.getImageData(0, 0, c.width, c.height);
      const gap = (0.3 * c.height) / s.h;
      for (let x = 0; x < c.width; x++) {
        let last = -1;
        for (let y = 0; y < c.height; y++) {
          if (px.data[(y * c.width + x) * 4 + 3] < 200) continue;
          if (last >= 0 && y - last > 1 && y - last <= gap) for (let k = last + 1; k < y; k++) px.data.fill(255, (k * c.width + x) * 4, (k * c.width + x) * 4 + 4);
          last = y;
        }
      }
      g.putImageData(px, 0, 0);
      out[id] = { w: +s.w.toFixed(2), h: +s.h.toFixed(2), url: c.toDataURL('image/webp', 0.8) };
    }
    return out;
  });
  mkdirSync(join(ROOT, 'public/shapes'), { recursive: true });
  const sizes = {};
  for (const [id, s] of Object.entries(shapes)) {
    const buf = Buffer.from(s.url.split(',')[1], 'base64');
    writeFileSync(join(ROOT, `public/shapes/${id}.webp`), buf);
    sizes[id] = { w: s.w, h: s.h, sig: modelSignature(id) };
    console.log(id, `宽 ${s.w} 高 ${s.h} 米`, Math.round(buf.length / 1024) + ' KB');
  }
  writeFileSync(join(ROOT, 'data/model-shapes.json'), JSON.stringify(sizes, null, 2) + '\n');
} finally {
  await browser.close();
  await server.close();
}
