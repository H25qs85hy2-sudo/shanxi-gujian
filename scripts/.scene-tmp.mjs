// node scripts/.scene-tmp.mjs <tag> [w h] [query]
import { chromium } from 'playwright-core';
import { preview } from 'vite';
const [tag, W = '1366', H = '820', q = ''] = process.argv.slice(2);
const OUT = '/private/tmp/claude-501/s/768473183870/scratchpad';
const shots = (process.env.SHOTS || 'foguang:front,foguang:corner,foguang:top,nanchan:front,muta:corner,sanqing:front,shengmudian:corner').split(',').map((s) => s.split(':'));
const server = await preview({ root: '.', preview: { port: 4187, strictPort: true }, logLevel: 'silent' });
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ viewport: { width: +W, height: +H } })).newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
let cur = '';
for (const [id, view] of shots) {
  if (cur !== id) {
    await p.goto(`http://localhost:4187/${id}.html?bare&nohint${q}`);
    await p.waitForFunction(() => !document.querySelector('.stage-loading'), null, { timeout: 60000 });
    await p.waitForTimeout(800);
    cur = id;
  }
  await p.evaluate((v) => window.postMessage({ cmd: 'view', view: v, now: true }, location.origin), view);
  await p.waitForTimeout(2200);
  await p.screenshot({ path: `${OUT}/sc-${tag}-${id}-${view}.png` });
}
console.log('errors:', errs.length ? errs : 'none');
await b.close(); server.httpServer.close();
