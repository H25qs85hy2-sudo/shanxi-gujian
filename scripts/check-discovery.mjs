// npm run build 后运行 node scripts/check-discovery.mjs。独立检查跨页的筛选、名片和时间轴。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { catalog } from './catalog.mjs';

const server = await preview({ preview: { host: '127.0.0.1', port: 4193, strictPort: true } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
try {
  const p = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.stack));
  p.setDefaultTimeout(10000);
  const goto = (page) => p.goto(base + page, { waitUntil: 'domcontentloaded' });
  const text = (s) => p.locator(s).innerText();
  const link = (s) => p.locator(s).getAttribute('href');
  const cards = '.bl-grid > li:not([hidden])';
  // 暂停页面模块，检查首屏在脚本到达前有入口和地形，接入实时地图时小图只取一次。
  let resume;
  let small = 0;
  const pause = new Promise((resolve) => { resume = resolve; });
  p.on('request', (r) => { if (r.url().endsWith('/terrain/relief-s.jpg')) small++; });
  await p.route('**/*.js', async (route) => { await pause; await route.continue(); });
  await p.setViewportSize({ width: 320, height: 568 });
  await p.goto(base, { waitUntil: 'commit' });
  try {
    await p.waitForSelector('.cover-preview img');
    await p.waitForFunction(() => document.querySelector('.cover-preview img')?.naturalWidth > 0);
    assert.ok(await p.isVisible('.cover-enter'));
    const loading = await p.locator('.cover-loading').boundingBox();
    const foot = await p.locator('.cover-foot').boundingBox();
    assert.ok(loading.y + loading.height <= foot.y, '等待提示不能盖住底部说明');
    await p.setViewportSize({ width: 1280, height: 800 });
    assert.ok(await p.isVisible('.cover-seal svg'));
    assert.equal(await p.locator('.cover-preview > div').evaluate((el) => getComputedStyle(el).clipPath.startsWith('polygon')), true);
  } finally {
    resume();
  }
  await p.waitForSelector('.cover.settled', { timeout: 30000 });
  assert.equal(small, 1);
  assert.equal(await p.locator('.cover-preview').count(), 0);
  await p.unroute('**/*.js');
  console.log('首屏入口、静态预览与地形图复用通过');
  await goto('buildings.html');
  const search = (s) => p.fill('#bl-q', s);
  const n = catalog().length;
  assert.equal(await p.locator(cards).count(), n);
  await search('唐代 悬山');
  assert.equal(await p.locator(cards).count(), 0);
  await search('佛光寺 金 悬山');
  assert.equal(await p.locator(cards).count(), 1);
  assert.match(await text(cards), /文殊殿/);
  assert.doesNotMatch(await text(cards), /东大殿|可拆/);
  assert.match(await text('.bl-region:not([hidden]) .bl-region-head > span'), /^1 \/ /);
  assert.equal(await p.locator('.bl-region-head a:visible').count(), 0);
  const target = await link(cards + ' a');
  assert.match(target, /hall=wenshudian#/);
  await p.click('[data-view="era"]');
  await p.locator('.ba-era').waitFor();
  assert.match(await text('.ba-era'), /文殊殿/);
  assert.equal(await link('.ba-era a'), target);
  await p.click('[data-view="photo"]');
  for (const q of ['佛光寺 东大殿 悬山', '佛光寺 悬山 壁画', '龙门寺 唐代', '应县木塔 清', '晋祠 金 重檐']) {
    await search(q);
    assert.equal(await p.locator(cards).count(), 0, q);
  }
  for (const [q, label] of [['大同 壁画', '永安寺'], ['平遥 彩塑', '双林寺'], ['龙门寺 五代 悬山', '西配殿'], ['晋祠 金 歇山', '献殿']]) {
    await search(q);
    assert.match((await p.locator(cards).allTextContents()).join(''), new RegExp(label), q);
  }
  await search('');
  assert.equal(await p.locator(cards).count(), n);
  assert.equal(await p.locator('.bl-region-head a:visible').count(), 4);
  console.log('图录、年代视图、单体条件及片区计数通过');
  await goto('intro.html');
  const example = p.locator('a[href*="hall=wenshudian#"]').filter({hasText:'佛光寺'});
  assert.equal(await example.getAttribute('href'), target);
  await example.click();
  await p.waitForSelector('#card h2');
  assert.equal(await text('#card h2'), '文殊殿');
  assert.match(await text('.card-lead'), /悬山/);
  assert.match(await text('.card-sub'), /金天会/);
  assert.equal(await p.locator('#card iframe').count(), 0);
  await p.waitForSelector('.spin-box:not(.loading) canvas');
  await p.reload();
  await p.waitForSelector('#card h2');
  assert.equal(await text('#card h2'), '文殊殿');
  await p.click('#card .close');
  assert.ok(!p.url().includes('hall='));
  console.log('入门实例、名片、刷新和关闭通过');
  await goto('?tier=名录');
  await p.waitForSelector('#list li');
  const total = Number((await text('#count')).match(/筛出 (\d+)/)[1]);
  assert.ok(total > 300);
  assert.equal(await p.locator('#list li').count(), total);
  const last = await p.locator('#list li').last().elementHandle();
  await p.click('#tab-time');
  await p.locator('#year').press('ArrowLeft');
  await p.click('#play');
  await p.waitForFunction(() => document.querySelector('#year').value !== '1911');
  await p.click('#play');
  assert.ok(await last.evaluate((el) => el.isConnected));
  await p.locator('#list li button').last().click();
  await p.waitForSelector('#card h2');
  console.log(`名录 ${total} 条全量展现，时间轴复用节点，末条可选`);
  await goto('?region=晋北');
  await p.waitForSelector('#routes .route');
  await p.click('#legend summary');
  assert.equal(await text('#lg-a'), String(catalog().filter((b) => b.tier === 'A').length));
  await p.click('#legend summary');
  await p.click('#tab-filter');
  await p.locator('#f-form button').filter({hasText:'悬山'}).click();
  assert.equal(await p.locator('#routes .route').count(), 0);
  assert.ok(await p.isVisible('#routes-note'));
  assert.equal(Number(await text('#f-region [aria-pressed="true"] .n')), await p.locator('#list li').count());
  await p.click('[aria-label="取消筛选 悬山"]');
  assert.equal(await p.locator('#routes .route').count(), 1);
  await goto('?shape=悬山&period=唐五代');
  await p.waitForSelector('#list li');
  assert.doesNotMatch(await text('#list'), /佛光寺/);
  assert.match(await text('#list'), /龙门寺/);
  await p.click('.side-clear');
  await p.fill('#q','佛光寺 悬山 金');
  await p.click('#q-list li');
  assert.equal(await text('#card h2'), '文殊殿');
  await p.waitForSelector('.spin-box:not(.loading) canvas');
  assert.deepEqual(errors, []);
  // 单测新增加的单体名片，站内完整模型与屋顶页的降级由 smoke.mjs 另测。
  const plain = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-3d-apis'] });
  try {
    const card = await plain.newPage({ serviceWorkers: 'block' });
    card.on('pageerror', (e) => errors.push(e.stack));
    await card.goto(new URL(target, base).href);
    await card.waitForSelector('.spin-box.failed', { timeout: 10000 });
    assert.match(await card.innerText('.spin-box.failed'), /打不开 3D/);
    await card.setViewportSize({ width: 980, height: 720 });
    await card.click('#card .widen');
    assert.deepEqual(errors, []);
    console.log('禁用 WebGL 后单体名片能读、可调整宽度');
  } finally {
    await plain.close();
  }
  console.log('路线、联动计数、组合检索通过');
} finally {
  await browser.close();
  await server.close();
}
