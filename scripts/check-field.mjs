// npm run build 后运行 node scripts/check-field.mjs。离线必须用正式构建，不能用 Vite 开发服务器。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 4883, strictPort: true } });
const base = server.resolvedUrls.local[0];
const entry = base + 'building-foguang.html?field=1';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];

async function mobile(serviceWorkers) {
  const page = await browser.newPage({ serviceWorkers, viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  return page;
}

async function photos(page) {
  const photo = page.locator('.fd-photo');
  const caption = photo.locator('figcaption');
  // 第 2 处第一次慢且失败，重试成功。加载期间不可错配上一张照片或署名。
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const second = '**/photos/foguang/10-m.jpg';
  await page.route(second, async route => {
    await held;
    await route.abort();
  });
  try {
    await page.goto(entry, { waitUntil: 'domcontentloaded' });
    await caption.filter({ hasText: '梁架' }).waitFor();
    await page.tap('.fd-next');
    await photo.locator('img[src$="/10-m.jpg"]').waitFor({ state: 'attached' });
    assert.equal(await photo.locator('img[src$="/08-m.jpg"]:visible').count(), 0);
    assert.equal(await caption.isVisible(), false);
  } finally {
    release();
  }
  const retry = photo.getByRole('button', { name: /重试/ });
  await retry.waitFor();
  await page.unroute(second);
  await retry.tap();
  await caption.filter({ hasText: '文殊菩萨' }).waitFor();
  assert.match(await caption.innerText(), /Patrick20242023/);
  assert.ok(await photo.locator('img[src$="/10-m.jpg"]').evaluate(img => img.naturalWidth > 0));
  await page.tap('.fd-next');
  assert.equal(await photo.locator('img,figcaption').count(), 0);
  console.log('照片延迟、失败重试及无图看点通过');
}

async function markers(page) {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto(base + 'building-muta.html?field=5');
  await page.tap('.fd-locate');
  const map = page.locator('.fd-large-map .fd-map');
  // 按圆心的屏幕坐标点，不用 JS click 绕过遮挡。
  for (const n of [6, 7, 5]) {
    const circle = map.locator('.mk[data-n="' + n + '"] circle');
    const box = await circle.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await map.locator('.mk.on[data-n="' + n + '"]').waitFor();
    assert.equal(await circle.evaluate(c => getComputedStyle(c.closest('.mk')).outlineStyle), 'none');
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await map.locator('.mk[data-n="6"] circle').tap();
  await map.locator('.mk.on[data-n="6"]').waitFor();
  console.log('横屏木塔密集编号、转回竖屏点选通过');
}

async function offline(page) {
  let requests = 0;
  await page.context().route('**/offline.json', route => ++requests === 1 ? route.abort() : route.continue());
  await page.goto(entry);
  const panel = page.locator('.fd-offline');
  const save = panel.locator('[data-act="save"]');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const retry = panel.locator('[data-act="retry"]');
  await retry.waitFor();
  assert.doesNotMatch(await panel.innerText(), /0\.1\s*MB|存不了/);
  await retry.click();
  await save.waitFor();
  assert.ok(requests >= 2);
  assert.match(await panel.innerText(), /12 张照片/);
  await save.click();
  await panel.locator('[data-act="remove"]').waitFor({ timeout: 60000 });
  await page.locator('.bp-offline [data-act="remove"]').waitFor({ state: 'attached' });
  // 全新浏览器上下文中只留下资料包，避免普通缓存掩盖漏存的资源。
  await page.evaluate(async () => {
    for (const key of await caches.keys()) if (!key.includes(':bundle:')) await caches.delete(key);
  });
  await page.context().setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await panel.locator('[data-act="remove"]').waitFor();
  await page.tap('.fd-next');
  await page.locator('.fd-photo figcaption').filter({ hasText: '文殊菩萨' }).waitFor();
  await page.tap('.fd-locate');
  await page.locator('.fd-large-map .mk.on[data-n="2"]').waitFor();
  console.log('首次访问、清单重试、保存同步及断网重开通过');
}

async function offlineMural(page) {
  await page.goto(base + 'building-yonglegong.html');
  const panel = page.locator('.bp-offline');
  await panel.locator('[data-act="save"]').click();
  await panel.locator('[data-act="remove"]').waitFor({ timeout: 60000 });
  // 保存时不展开长卷，断网后首次阅读也应能从资料包解码高清图。
  await page.context().setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.yl-read').tap();
  await page.locator('.yl-window img[src$="/scroll.webp"]').evaluate(img => img.decode());
  console.log('三清殿离线资料包首次展开高清长卷通过');
}

async function offlineJiwang(page) {
  await page.goto(base + 'building-jiwangmiao.html');
  await page.locator('.bp-offline [data-act="save"]').click();
  await page.locator('.bp-offline [data-act="remove"]').waitFor({ timeout: 60000 });
  await page.context().setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.jw-hero .jw-cues button').last().tap();
  await page.locator('.jw-open').tap();
  await page.locator('.jw-large[data-view="2"]').waitFor();
  await page.locator('.jw-large header button').tap();
  await page.locator('.jw-story').scrollIntoViewIfNeeded();
  for (const plate of ['post', 'between', 'frame', 'site']) {
    await page.locator('img[src$="/jiwangmiao/' + plate + '.webp"]').first().evaluate(img => img.decode());
  }
  console.log('稷王庙离线资料包四张模型图版及放大对照通过');
}

try {
  const page = await mobile('block');
  await photos(page);
  await markers(page);
  await page.close();
  await offline(await mobile('allow'));
  await offlineMural(await mobile('allow'));
  await offlineJiwang(await mobile('allow'));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
