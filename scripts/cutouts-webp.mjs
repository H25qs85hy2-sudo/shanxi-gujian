// 把 scripts/cutouts.swift 生成的透明 PNG 转成透明 WebP（macOS 的系统图像库写不了 WebP），
// 借本机装的 Google Chrome 的 canvas 编码，质量 0.82。和冒烟测试一样用 npm 包 playwright-core，不另下浏览器。
//
//   node scripts/cutouts-webp.mjs 放PNG的目录 public/cutouts
//
// 目录里每个 xxx.png 写成 public/cutouts/xxx.webp，打印宽、高、字节数。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [src, dst] = process.argv.slice(2);
if (!src || !dst) {
  console.error('用法：node scripts/cutouts-webp.mjs 放PNG的目录 输出目录');
  process.exit(1);
}
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
for (const f of readdirSync(src).filter((x) => x.endsWith('.png'))) {
  const png = readFileSync(`${src}/${f}`).toString('base64');
  const [webp, w, h] = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    const url = c.toDataURL('image/webp', 0.82);
    return [url.slice(url.indexOf(',') + 1), c.width, c.height];
  }, png);
  const out = Buffer.from(webp, 'base64');
  writeFileSync(`${dst}/${f.replace(/\.png$/, '.webp')}`, out);
  console.log(f.replace(/\.png$/, ''), w, h, out.length);
}
await browser.close();
