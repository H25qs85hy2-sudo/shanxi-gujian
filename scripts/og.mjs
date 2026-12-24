// 画转发配图：npm run og（加 -- 名字 只画一部分）。每座建筑一张、全站一张，1200×630，写到 public/og/<id>.jpg。
// 照片取建筑页头图那张，下面一条宣纸色写名字和年代；署名印在图上。没有合用照片的（稷王庙、开化寺）用封面的示意线稿。
// 字居中：有的平台只截中间一块方形。画完把每张图上的内容记进 data/og.json，内容变了 npm run check:data 会提醒重画。
// 和冒烟测试一样借本机的 Chrome，不另下浏览器；字体用 src/fonts/ 的子集，先跑 npm run fonts。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { cardSignature, ogCards } from './share-meta.mjs';
import { sealSvg } from './seal.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const only = process.argv.slice(2);
const TYPES = { jpg: 'image/jpeg', webp: 'image/webp', css: 'text/css', woff2: 'font/woff2' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** 模型总页那张：九座剪影同一比例站在一条地面线上，木塔用朱砂 */
const lineup = (list) => {
  const k = 1130 / (list.reduce((s, x) => s + x.w, 0) + 1.6 * (list.length - 1));
  return `<div style="position:absolute;left:0;right:0;bottom:74px;display:flex;align-items:flex-end;justify-content:center;gap:${1.6 * k}px;border-bottom:2px solid #c9bca6">${list
    .map((x) => `<i style="width:${x.w * k}px;height:${x.h * k}px;background:${x.id === 'muta' ? '#9c3b2e' : '#8d8172'};mask:url(/public/shapes/${x.id}.webp) center/100% 100% no-repeat"></i>`)
    .join('')}</div>`;
};
const html = (c) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/src/fonts/serif.css"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; font-family: "Noto Serif SC", serif; color: #2b2620; background: #f3ecdf; }
  .pic { position: relative; height: 470px; overflow: hidden; }
  .pic > img { width: 100%; height: 100%; object-fit: ${c.drawing ? 'contain' : 'cover'}; ${c.drawing || c.lineup ? 'padding: 34px 0 6px;' : `object-position: ${c.focus[0] * 100}% ${c.focus[1] * 100}%;`} }
  .credit { position: absolute; right: 14px; bottom: 10px; padding: 3px 9px; font-size: 15px; ${c.drawing || c.lineup ? 'color: #6d6252;' : 'color: #fff; background: rgb(20 16 12 / 55%);'} }
  .band { height: 160px; display: flex; align-items: center; justify-content: center; gap: 26px; border-top: 4px solid #a63d2b; }
  .band svg { width: 84px; height: 84px; }
  h1 { font-size: ${[...c.name].length > 11 ? 46 : 56}px; font-weight: 700; line-height: 1.2; }
  p { margin-top: 6px; font-size: 25px; color: #6d6252; }
</style><div class="pic">${c.lineup ? lineup(c.lineup) : `<img src="/public/${c.image}">`}<span class="credit">${esc(c.credit)}</span></div>
<div class="band">${sealSvg({ attrs: '' })}<div><h1>${esc(c.name)}</h1><p>${esc([c.era, c.place].filter(Boolean).join(' · '))}</p></div></div>`;

mkdirSync(ROOT + 'public/og', { recursive: true });
const record = existsSync(ROOT + 'data/og.json') ? JSON.parse(readFileSync(ROOT + 'data/og.json', 'utf8')) : {};
const cards = ogCards();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  let current;
  await page.route('http://og.local/**', (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: html(current) });
    return route.fulfill({ contentType: TYPES[path.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(ROOT + path.slice(1)) });
  });
  for (const c of cards.filter((x) => !only.length || only.includes(x.id))) {
    current = c;
    await page.goto('http://og.local/', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const jpg = await page.screenshot({ path: `${ROOT}public/og/${c.id}.jpg`, type: 'jpeg', quality: 80 });
    record[c.id] = cardSignature(c);
    console.log(c.id, Math.round(jpg.length / 1024) + ' KB');
  }
} finally {
  await browser.close();
}
const kept = Object.fromEntries(cards.filter((c) => record[c.id]).map((c) => [c.id, record[c.id]]));
writeFileSync(ROOT + 'data/og.json', JSON.stringify(kept, null, 2) + '\n');
