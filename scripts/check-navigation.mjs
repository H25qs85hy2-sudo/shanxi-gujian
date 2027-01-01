// npm run build 后运行 node scripts/check-navigation.mjs。用浏览器原生后退/前进和触摸检查分层导航。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 4893, strictPort: true } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const errors = [];
const p = await browser.newPage({
  viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true,
  serviceWorkers: 'block', reducedMotion: 'reduce',
});
p.on('pageerror', e => errors.push(e.message));
p.setDefaultTimeout(20000);
const go = path => p.goto(base + path, { waitUntil: 'domcontentloaded' });
const gone = selector => p.locator(selector).waitFor({ state: 'detached' });
const building = 'building-foguang.html';

async function search() {
  await go('?map');
  await p.waitForFunction(() => document.querySelector('#lg-a')?.textContent === '25');
  // 不能用 locator.tap 自动把屏外搜索框滚进来。
  const q = p.locator('#q');
  const r = await q.boundingBox();
  assert.ok(r.y >= 0 && r.y + r.height <= 568 && await p.evaluate(() => scrollY === 0));
  await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  await p.waitForFunction(() => document.activeElement.id === 'q');
  await q.fill('大同');
  await p.locator('#q-list li').first().tap();
  await p.locator('.sheet-close').waitFor();
  console.log('短屏首屏搜索与打开名片通过');
}

async function directory() {
  await go('buildings.html');
  const toggle = p.locator('.bl-filters summary');
  for (const width of [320, 375, 390]) {
    await p.setViewportSize({ width, height: 740 });
    await toggle.waitFor();
    await p.evaluate(() => document.fonts.ready);
    const before = await toggle.boundingBox();
    assert.ok(before.height >= 44);
    await toggle.tap();
    await p.locator('.bl-filters[open]').waitFor();
    const after = await toggle.boundingBox();
    assert.ok(Math.abs(after.x - before.x) < 1 && Math.abs(after.y - before.y) < 1, width + ' 宽展开筛选时入口移位');
    await p.keyboard.press('Escape');
    await p.locator('.bl-filters:not([open]) summary:focus').waitFor();
  }
  await toggle.tap();
  await p.locator('.bl-filters button').filter({ hasText: '晋北' }).tap();
  await p.locator('.bl-rank [data-tier="旗舰"]').tap();
  const count = await p.locator('.bl-grid > li:visible').count();
  assert.ok(count > 0);
  const results = p.locator('.bl-results');
  assert.equal(await results.innerText(), '查看 ' + count + ' 处建筑');
  await results.tap();
  await p.locator('.bl-views [aria-pressed=true]:focus').waitFor();
  await gone('.bl-filters[open]');
  assert.equal(await p.locator('.bl-grid > li:visible').count(), count);
  console.log('窄屏筛选入口、组合条件与返回结果通过');
}

async function records() {
  await go('buildings.html');
  await p.locator('.bl-grid [data-id="foguang"] [data-visit="want"]').tap();
  const origin = p.url();
  const drawer = '.ex-drawer[open]';
  await p.tap('.ex-open');
  await p.locator('.ex-tabs button').filter({ hasText: '想去' }).tap();
  const item = p.locator(drawer + ' a[href*="building-foguang.html"]');
  await item.tap();
  await p.locator('.bp-toc').waitFor({ state: 'attached' });
  await p.goBack();
  await item.waitFor();
  assert.match(await p.locator('.ex-tabs [aria-pressed=true]').innerText(), /想去/);
  await p.goBack();
  await gone(drawer);
  assert.equal(p.url(), origin);
  await p.goForward();
  await item.waitFor();
  await p.keyboard.press('Escape');
  await gone(drawer);
  await p.locator('.ex-open:focus').waitFor();
  assert.equal(p.url(), origin);
  console.log('我的探索返回、前进和标签恢复通过');
}

async function gallery() {
  await go(building);
  const open = p.locator('.bp-hero-photo .g-open');
  await open.tap();
  await p.locator('.lb-next').tap();
  const current = await p.locator('.bp-hero-photo .g-strip [aria-current=true]').getAttribute('data-i');
  await p.goBack();
  await gone('.lightbox');
  await p.locator('.bp-hero-photo .g-open:focus').waitFor();
  assert.equal(await p.locator('.gallery-leaving').count(), 0);
  assert.equal(await p.locator('.bp-hero-photo .g-strip [aria-current=true]').getAttribute('data-i'), current);
  console.log('相册翻页、减少动效与后退恢复焦点通过');
}

async function story() {
  await go(building + '#stories');
  const button = p.locator('.bp-story-3d').first();
  await button.tap();
  await p.locator('.bp-modal-stage:not(.loading) iframe').waitFor();
  await p.locator('.bp-modal iframe').tap();
  await p.waitForFunction(() => document.activeElement.tagName === 'IFRAME');
  await p.keyboard.press('Escape');
  await gone('.bp-modal');
  await p.waitForFunction(() => document.activeElement.classList.contains('bp-story-3d'));
  await p.goForward();
  await p.locator('.bp-modal').waitFor();
  await p.goBack();
  await gone('.bp-modal');
  assert.equal(p.url(), base + building + '#stories');
  console.log('故事模型内 Esc、前进与后退通过');
}

async function field() {
  await go(building + '?field=2');
  await p.tap('.fd-locate');
  await p.tap('.fd-next');
  await p.goBack();
  await gone('.fd-large-map');
  await p.locator('.fd-dots [aria-current][data-k="2"]').waitFor();
  assert.equal(new URL(p.url()).searchParams.get('field'), '3');
  await p.goBack();
  await gone('.bp-field');
  await p.locator('#spot-3.on').waitFor();
  assert.equal(new URL(p.url()).searchParams.get('field'), null);
  await p.goForward();
  await p.locator('.fd-dots [aria-current][data-k="2"]').waitFor();
  await p.goForward();
  await p.locator('.fd-large-map').waitFor();
  await p.reload();
  await p.locator('.fd-large-map .mk.on[data-n="3"]').waitFor();
  await p.tap('.fd-close');
  await gone('.fd-large-map');
  await p.keyboard.press('Escape');
  await gone('.bp-field');
  console.log('现场模式、方位图分层返回与刷新通过');
}

async function reading() {
  const landscape = { width: 844, height: 390 };
  const portrait = { width: 390, height: 844 };
  for (const id of ['foguang', 'tiantai']) {
    const chapter = async key => {
      await p.waitForFunction(({ id, key }) => {
        const latest = JSON.parse(localStorage.getItem('guanjin-reading') || '[]')[0];
        return latest?.id === id && latest.chapter === key
          && document.querySelector('.bp-toc')?.dataset.chapter === key
          && document.querySelector('.rc-card:not([hidden])')?.hash === '#' + key;
      }, { id, key });
    };
    await p.setViewportSize(landscape);
    await go('building-' + id + '.html#key-grade');
    await chapter('key-grade');
    await p.setViewportSize(portrait);
    await p.evaluate(() => document.getElementById('key-structure').scrollIntoView({ behavior: 'instant' }));
    await chapter('key-structure');
    await p.setViewportSize(landscape);
    // 等 650ms 阅读记录写入期，防止误读转屏前的值。
    await p.waitForTimeout(850);
    await chapter('key-structure');
  }
  console.log('旗舰页、标准页转屏续读和下一站同节链接通过');
}

try {
  await search();
  await directory();
  await p.setViewportSize({ width: 375, height: 812 });
  await records();
  await gallery();
  await story();
  await field();
  await reading();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
