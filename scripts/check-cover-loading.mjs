// 构建后用 node scripts/check-cover-loading.mjs 验证封面。用请求闸门模拟弱网，不把本机速度当作性能阈值。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const read = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
const { units } = read('data/cutouts.json');
const previews = read('dist/cutouts/cover-preview.json');
assert.deepEqual(Object.keys(previews).sort(), Object.keys(units).sort(), '请执行 node scripts/cover-previews.mjs 更新预览包');
const server = await preview({ preview: { host: '127.0.0.1', port: 4973, strictPort: true } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const errors = [];

async function pageFor(width) {
  const p = await browser.newPage({
    viewport: { width, height: width < 760 ? 720 : 820 }, serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  p.on('pageerror', error => errors.push(error.message));
  p.setDefaultTimeout(25000);
  const requests = [];
  p.on('request', req => requests.push(new URL(req.url()).pathname));
  return { p, requests };
}

const photos = '**/cutouts/*.webp';
const bundle = '**/cutouts/cover-preview.json';
const pins = '.cover-pin.on .pin-art img';
const settled = '.cover.settled.art-ready';
const count = (requests, suffix) => requests.filter(s => s.endsWith(suffix)).length;
const positions = p => p.locator(pins).evaluateAll(imgs => imgs.map(img => {
  const { x, y, width, height } = img.getBoundingClientRect();
  return [x, y, width, height];
}));

async function delayed(width, expected, height) {
  const { p, requests } = await pageFor(width);
  if (height) await p.setViewportSize({ width, height });
  const gate = Promise.withResolvers();
  await p.route(photos, async r => { await gate.promise; await r.continue(); });
  try {
    await p.goto(base, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector(settled);
    await p.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length === n, [pins, expected]);
    assert.ok(await p.locator(pins).evaluateAll(imgs => imgs.every(img => img.naturalWidth && img.src.startsWith('data:image/webp'))));
    for (const file of ['height.png', 'relief-s.jpg', 'cover-preview.json']) assert.equal(count(requests, file), 1, file);
    assert.ok(count(requests, '.webp') <= 3, '不要一次取下全部高清图');
    const before = await positions(p);
    gate.resolve();
    await p.waitForFunction(sel => [...document.querySelectorAll(sel)].every(img => img.naturalWidth && !img.src.startsWith('data:')), pins);
    const after = await positions(p);
    assert.equal(after.length, before.length);
    assert.ok(after.every((box, i) => box.every((n, j) => Math.abs(n - before[i][j]) < 1)), '高清图替换时建筑移动或变形');
    assert.equal(count(requests, '.webp'), expected);
    if (height) {
      const clear = await p.locator('.cover-pin.on').evaluateAll(items => {
        const boxes = items.map(el => [...el.querySelectorAll('.pin-art, .pin-name')]
          .filter(n => getComputedStyle(n).visibility === 'visible').map(n => n.getBoundingClientRect()));
        return boxes.every((group, i) => group.every(a => boxes.slice(i + 1).every(other =>
          other.every(b => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom) >= 2))));
      });
      assert.ok(clear, '窄窗口下建筑与相邻图签之间需要留白');
      assert.equal(await p.locator('.cover-pin.on.veiled').count(), 0);
    }
    if (width < 760) {
      await p.setViewportSize({ width: 1000, height: 760 });
      await p.waitForFunction(sel => document.querySelectorAll(sel).length === 23, pins);
      await p.setViewportSize({ width, height: 720 });
      await p.waitForFunction(sel => document.querySelectorAll(sel).length === 8, pins);
    }
    console.log(width, '预览完整、首屏资源复用、原位替换通过');
  } finally {
    gate.resolve();
    await p.close();
  }
}

async function failure() {
  const { p } = await pageFor(375);
  try {
    await p.route(bundle, r => r.abort());
    await p.route('**/cutouts/foguang.webp', r => r.abort());
    await p.goto(base);
    await p.waitForSelector(settled);
    assert.equal(await p.locator(pins).count(), 7);
    const fallback = p.locator('.cover-pin.on.no-art .pin-art[aria-label*="佛光寺"]');
    await fallback.press('Enter');
    await p.locator('#card h2').filter({ hasText: '佛光寺' }).waitFor();
    console.log('预览包和单座原图同时失败时仍可打开建筑名片');
  } finally { await p.close(); }
}

// 大图还没好就进入地图，未派发的请求应暂停，后退后可继续。
async function earlyEntry() {
  const { p, requests } = await pageFor(375);
  const gate = Promise.withResolvers();
  await p.route(photos, async r => { await gate.promise; await r.continue(); });
  try {
    await p.goto(base, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector(settled);
    await p.click('.cover-enter');
    await p.waitForSelector('.map-main:not(.cover-on) .map-tools');
    gate.resolve();
    await p.waitForLoadState('networkidle');
    assert.ok(count(requests, '.webp') <= 3);
    await p.goBack();
    await p.waitForSelector('.cover-on .cover.art-ready');
    await p.waitForFunction(sel => {
      const imgs = [...document.querySelectorAll(sel)];
      return imgs.length === 8 && imgs.every(img => !img.src.startsWith('data:'));
    }, pins);
    assert.equal(count(requests, '.webp'), 8);
    console.log('提前进地图暂停高清队列，返回后接续通过');
  } finally {
    gate.resolve();
    await p.close();
  }
}

async function direct() {
  const { p, requests } = await pageFor(375);
  try {
    await p.goto(base + '?map');
    await p.waitForSelector('#map-wrap.mode-3d');
    assert.equal(count(requests, 'cover-preview.json'), 0);
    assert.equal(count(requests, 'height.png'), 1);
    assert.equal(count(requests, 'relief-s.jpg'), 1);
    console.log('直达地图不取封面包，地形资源无重复');
  } finally { await p.close(); }
}

try {
  await delayed(1366, Object.keys(units).length);
  await delayed(907, Object.keys(units).length, 618);
  await delayed(375, 8);
  await earlyEntry();
  await failure();
  await direct();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
