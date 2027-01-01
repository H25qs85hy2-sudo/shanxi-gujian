// 更新封面抠图后执行 node scripts/cover-previews.mjs。沿用抠图的透明边、比例、来源与署名。
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const { units } = JSON.parse(readFileSync(new URL('../data/cutouts.json', import.meta.url), 'utf8'));
const out = new URL('../public/cutouts/cover-preview.json', import.meta.url);
const previews = {};
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  for (const [id, { file, w, h }] of Object.entries(units)) {
    const bytes = readFileSync(new URL('../public/' + file, import.meta.url));
    const src = 'data:image/' + file.split('.').pop() + ';base64,' + bytes.toString('base64');
    previews[id] = await page.evaluate(async ({ src, w, h }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      if (image.naturalWidth !== w || image.naturalHeight !== h) throw new Error('抠图与登记尺寸不符');
      const scale = Math.min(1, 104 / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', 0.68);
    }, { src, w, h });
  }
} finally {
  await browser.close();
}
const json = JSON.stringify(previews, null, 2) + '\n';
writeFileSync(out, json);
console.log('封面预览', Object.keys(previews).length, '张，', Buffer.byteLength(json), '字节');
