// 从项目模型生成释义插图。正立面下的分间线取自前檐柱坐标，不手填像素。
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const dir = new URL('../public/terms/', import.meta.url);
const server = await createServer({ server: { port: 4192, strictPort: true }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4192/topic.html');
  const images = await page.evaluate(async () => {
    const [T, { ENTRIES }, { XS }, { addLights, renderThumb }, { shapeState }, { holdPhotos }, intro] = await Promise.all(
      ['/@id/three', '/src/compare/entries.ts', '/src/foguang/params.ts', '/src/map/thumbs.ts', '/src/map/thumbspec.ts', '/src/roof/textures.ts', '/data/intro.json'].map((m) => import(m)),
    );
    const out = {};
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    for (const { form } of intro.default.form.shapes) {
      const image = new Image();
      image.src = await renderThumb(shapeState(form));
      await image.decode();
      canvas.width = image.width;
      canvas.height = image.height;
      ctx.drawImage(image, 0, 0);
      out[form] = canvas.toDataURL('image/webp', .92);
    }

    holdPhotos();
    const { group } = await ENTRIES.foguang.build();
    const scene = new T.Scene();
    scene.add(group);
    addLights(scene);
    const box = new T.Box3().setFromObject(group);
    const size = box.getSize(new T.Vector3());
    const center = box.getCenter(new T.Vector3());
    const w = size.x * 1.02, h = size.y * 1.05;
    const camera = new T.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, .1, size.z * 4);
    camera.position.copy(center);
    camera.position.z += size.z * 2;
    camera.lookAt(center);
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const width = 1200, height = Math.round(width * h / w);
    renderer.setSize(width, height);
    renderer.render(scene, camera);
    canvas.width = width;
    canvas.height = height + 90;
    ctx.drawImage(renderer.domElement, 0, 0);
    const xs = XS.map(x => (new T.Vector3(x, 0, 0).project(camera).x + 1) * width / 2);
    const nums = '一二三四五六七';
    ctx.font = '600 44px "Noto Serif SC", serif';
    await document.fonts.load(ctx.font, nums);
    ctx.textAlign = 'center';
    ctx.strokeStyle = ctx.fillStyle = '#9c3b2e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    xs.forEach((x, i) => {
      ctx.moveTo(x, height - 5);
      ctx.lineTo(x, height + 48);
      if (!i) return;
      const mid = (xs[i - 1] + x) / 2;
      ctx.moveTo(xs[i - 1], height + 27);
      ctx.lineTo(mid - 27, height + 27);
      ctx.moveTo(mid + 27, height + 27);
      ctx.lineTo(x, height + 27);
      ctx.fillText(nums[i - 1], mid, height + 43);
    });
    ctx.stroke();
    out.bays = canvas.toDataURL('image/webp', .94);
    return out;
  });
  mkdirSync(dir, { recursive: true });
  for (const [id, url] of Object.entries(images)) writeFileSync(new URL(id + '.webp', dir), Buffer.from(url.split(',')[1], 'base64'));
} finally {
  await browser.close();
  await server.close();
}
