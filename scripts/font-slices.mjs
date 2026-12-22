// 算思源宋体怎么切片：npm run fonts:slices（先 npm run build，再借本机 Chrome 打开每一页，一分钟左右），写 data/font-slices.json。
//
// 字体包原来按通用字频切：一页几百个字散在三四十片里，用到一个字就要下整片，首页光字体就 800 多 KB，把地形图挤到后面。
// 这里量出每页实际用到哪些字（常规、粗体分开），把总在同样几页出现的字并进一片。构建时 subset-font.mjs 照着切。
// 内容改了不必马上重算：没量到的字照字体包原来的切法另放小片，不会缺字，只是多几个请求。加了几座建筑页以后重算一次就行。
import { readdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const ROOT = new URL('..', import.meta.url).pathname;
const MODELS = ['nanchan', 'foguang', 'shengmudian', 'muta', 'bojia', 'huayandian', 'shanhuadian', 'sanqing', 'jiwang'];
const PAGES = ['', '?map', 'intro.html', 'buildings.html', 'topic.html', 'compare.html', 'roof.html', ...MODELS.map((m) => m + '.html'),
  ...readdirSync(ROOT + 'data/buildings').map((f) => `building-${f.replace('.json', '.html')}`)];
// 首页、地图是多数人第一眼看到的，多算几份
const WEIGHT = PAGES.map((p) => (p === '' ? 6 : p === '?map' ? 4 : 1));
const GLYPH = 260; // 一个字压缩后平均多少字节
const REQUEST = 6000; // 多一个文件折成多少字节：并得越狠，文件越少、白下的字越多

const server = await preview({ root: ROOT, preview: { port: 4181, strictPort: true }, logLevel: 'silent' });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const used = { 400: [], 700: [] };
try {
  // 首页、地图的提示手机和电脑写得不一样，两种都量
  const todo = [[0, true], [1, true], [0, false], [1, false], ...PAGES.slice(2).map((_, k) => [k + 2, true])];
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let job; (job = todo.shift()); ) {
      const [i, phone] = job;
      const page = await browser.newPage(phone ? { viewport: { width: 390, height: 690 }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 820 } });
      // 从打开起一直记：“正在读取地形”这种一闪而过的字、画布上写的地名也会让浏览器去下字体
      await page.addInitScript(() => {
        const got = (window.__fontUse = { 400: new Set(), 700: new Set() });
        const add = (weight, text) => { for (const ch of text) got[weight >= 550 ? 700 : 400].add(ch); };
        const fill = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
          if (this.font.includes('Noto Serif')) add(/\bbold\b/.test(this.font) ? 700 : +(/\b([1-9]00)\b/.exec(this.font)?.[1] ?? 400), text);
          return fill.call(this, text, ...rest);
        };
        const scan = () => {
          if (!document.body) return;
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let n; (n = walker.nextNode()); ) {
            const e = n.parentElement;
            // 平面图（#map）网慢时先垫在下面，地形读好就藏了；本机快，常常赶不上看见它，所以藏着也算
            if (!n.data.trim() || /SCRIPT|STYLE/.test(e.tagName) || !(e.getClientRects().length || e.closest('#map'))) continue;
            const cs = getComputedStyle(e);
            if (cs.fontFamily.includes('Noto Serif')) add(+cs.fontWeight, n.data);
          }
        };
        document.addEventListener('DOMContentLoaded', scan);
        setInterval(scan, 200);
      });
      await page.goto('http://localhost:4181/' + PAGES[i]);
      await page.waitForTimeout(i < 2 ? 8000 : 2500);
      const got = await page.evaluate(() => ({ 400: [...window.__fontUse[400]].join(''), 700: [...window.__fontUse[700]].join('') }));
      if (got[400].length < 20) throw new Error(`${PAGES[i] || '首页'} 没读出文字`);
      for (const w of [400, 700]) used[w][i] = new Set([...(used[w][i] ?? []), ...got[w]]);
      await page.close();
    }
  }));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

/** 从“出现的页完全一样”的字开始两两并：省下的请求多过白下的字就并 */
function cluster(sets) {
  const bySig = new Map();
  for (const ch of new Set(sets.flatMap((s) => [...s]))) {
    if (ch.codePointAt(0) < 0x80 || /\s/.test(ch)) continue; // 英文、数字在 latin 那片
    let m = 0n;
    sets.forEach((s, i) => { if (s.has(ch)) m |= 1n << BigInt(i); });
    bySig.set(m, (bySig.get(m) ?? '') + ch);
  }
  const memo = new Map();
  const weight = (m) => {
    let v = memo.get(m);
    if (v === undefined) memo.set(m, (v = WEIGHT.reduce((s, w, i) => (m >> BigInt(i)) & 1n ? s + w : s, 0)));
    return v;
  };
  const gain = (a, b) => weight(a.m & b.m) * REQUEST - GLYPH * (a.n * weight(b.m & ~a.m) + b.n * weight(a.m & ~b.m));
  const alive = [...bySig].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([m, s]) => ({ m, s, n: [...s].length }));
  // 每组记住自己最划算的搭档，并掉以后只重找受影响的
  const find = (g) => {
    g.best = null;
    g.v = 0;
    for (const o of alive) if (o !== g) { const v = gain(g, o); if (v > g.v) { g.v = v; g.best = o; } }
  };
  alive.forEach(find);
  for (;;) {
    let a = null;
    for (const g of alive) if (g.best && (!a || g.v > a.v)) a = g;
    if (!a) break;
    const b = a.best;
    const n = { m: a.m | b.m, s: a.s + b.s, n: a.n + b.n };
    alive.splice(alive.indexOf(a), 1);
    alive.splice(alive.indexOf(b), 1);
    alive.push(n);
    find(n);
    for (const g of alive) {
      if (g === n) continue;
      if (g.best === a || g.best === b) find(g);
      else { const v = gain(g, n); if (v > g.v) { g.v = v; g.best = n; } }
    }
  }
  return alive.sort((x, y) => weight(y.m) - weight(x.m)).map((g) => [...g.s].sort().join(''));
}
const slices = { 400: cluster(used[400]), 700: cluster(used[700]) };
writeFileSync(ROOT + 'data/font-slices.json', JSON.stringify(slices, null, 1) + '\n');
console.log(`量了 ${PAGES.length} 页：常规 ${slices[400].length} 片，粗体 ${slices[700].length} 片。再跑 npm run build`);
