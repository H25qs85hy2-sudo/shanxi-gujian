// 模型或 mini 取景变动后，先 npm run build，再 node scripts/card-previews.mjs，最后重新构建。
// 可给出输出目录，方便和已有图片对照。只截舞台，保留与名片内 iframe 一致的背景。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { COMPARE_MODEL_IDS } from '../src/compare/ids.ts';

const out = process.argv[2] ?? 'public/card-preview';
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 4985 } });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  for (const id of COMPARE_MODEL_IDS) {
    const page = await browser.newPage({
      viewport: { width: 300, height: 200 }, deviceScaleFactor: 2, serviceWorkers: 'block',
    });
    try {
      await page.goto(server.resolvedUrls.local[0] + id + '.html?mini', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__guanjinFrame);
      await page.addStyleTag({ content: 'body *:not(:has(canvas#stage), canvas#stage){visibility:hidden!important}' });
      const png = await page.locator('canvas#stage').screenshot({ animations: 'disabled' });
      const webp = await page.evaluate(async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        return canvas.toDataURL('image/webp', 0.86).split(',')[1];
      }, png.toString('base64'));
      writeFileSync(join(out, id + '.webp'), Buffer.from(webp, 'base64'));
      console.log(id);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
