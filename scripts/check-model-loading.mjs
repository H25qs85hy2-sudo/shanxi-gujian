// npm run build 后运行 node scripts/check-model-loading.mjs。只拦正式构建的真实网络请求。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

// 对比页与各独立页共用模型程序、参数表。从独立页找带哈希的依赖，避免误拦同名入口。
function dependency(id, name = id) {
  const html = readFileSync(new URL(`../dist/${id}.html`, import.meta.url), 'utf8');
  const files = [...html.matchAll(/<link rel="modulepreload"[^>]+href="\.([^"]+)"/g)].map(m => m[1]);
  const file = files.find(f => f.startsWith('/assets/' + name + '-'));
  assert.ok(file, id + '.html 没有预加载 ' + name);
  return url => url.pathname === file;
}

const server = await preview({ preview: { host: '127.0.0.1', port: 4896, strictPort: true } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const errors = [];

async function check(test) {
  const p = await browser.newPage({
    viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  p.setDefaultTimeout(30000);
  p.on('pageerror', e => errors.push(e.message));
  let navigations = 0;
  p.on('request', r => {
    if (r.isNavigationRequest() && /\/(models|compare)\.html$/.test(new URL(r.url()).pathname)) navigations++;
  });
  try {
    await test(p);
    assert.equal(navigations, 1, '局部重试不应刷新整页');
    assert.deepEqual(errors, []);
  } finally {
    await p.close();
  }
}

async function compare(p) {
  // 未选的木塔即使读不出，也不能拖住其它模型。稷王庙的参数表持续挂起，直到能看南禅寺。
  let unselected = 0;
  await p.route(dependency('muta'), r => { unselected++; return r.abort(); });
  const table = dependency('jiwang');
  const hold = Promise.withResolvers();
  await p.route(table, async r => { await hold.promise; await r.abort(); });
  const shape = p.locator('.cmp-shape:not(.out)[aria-label*="南禅寺"][aria-label*="侧面"]');
  try {
    await Promise.all([
      p.waitForRequest(r => table(new URL(r.url()))),
      p.goto(base + 'compare.html?ids=jiwang,nanchan&mode=split&pair=jiwang,nanchan&cut=37&side=side',
        { waitUntil: 'domcontentloaded' }),
    ]);
    await shape.waitFor();
    assert.equal(unselected, 0, '未选模型抢先加载');
    assert.equal(await p.locator('.cmp-picks [data-id]').count(), 9);
  } finally {
    hold.resolve();
  }
  const retry = p.locator('[data-retry="jiwang"]');
  await retry.waitFor();
  assert.ok(await shape.isVisible());
  assert.ok(await p.locator('#save-comparison').isDisabled());
  await p.unroute(table);
  await retry.tap();
  const slider = p.locator('.cs-stack input');
  await slider.waitFor();
  assert.equal(await slider.inputValue(), '37');
  assert.deepEqual(await p.locator('.cs-titles select').evaluateAll(items => items.map(x => x.value)), ['jiwang', 'nanchan']);
  await p.locator('[data-side="side"][aria-pressed=true]').waitFor();
  await p.locator('#save-comparison:enabled').waitFor();
  console.log('选中优先、慢请求先看其它剪影、参数表重试与拉线位置通过');

  // 3D 舞台脚本失败应保留拉线。重试时即便贴图未齐，仍能看到两座模型并切回剪影。
  const stage = dependency('nanchan', 'stage');
  await p.route(stage, r => r.abort());
  const texture = Promise.withResolvers();
  await p.route('**/textures/**', async r => { await texture.promise; await r.continue(); }, { times: 1 });
  try {
    await Promise.all([p.waitForRequest('**/textures/**'), p.tap('[data-look="3d"]')]);
    const again = p.locator('.cmp-retry-3d');
    await again.waitFor();
    await slider.waitFor();
    assert.equal(await slider.inputValue(), '37');
    await p.unroute(stage);
    await again.tap();
    await p.locator('.cmp-3d-tag').nth(1).waitFor({ state: 'attached', timeout: 12000 });
    assert.ok(await p.locator('.cmp-3d canvas').isVisible());
    await p.tap('[data-look="flat"]');
    await slider.waitFor();
    assert.equal(await slider.inputValue(), '37');
  } finally {
    texture.resolve();
  }
  console.log('3D 舞台失败后保留拉线、贴图未齐时可切换三维与剪影');
}

async function embed(p) {
  const program = dependency('nanchan', 'model');
  await p.route(program, r => r.abort());
  await p.goto(base + 'compare.html?embed&solo&ids=nanchan,foguang');
  const retry = p.locator('[data-retry="nanchan"]');
  await retry.waitFor();
  await p.locator('.cmp-legend [data-model="foguang"]').waitFor();
  await p.unroute(program);
  await retry.tap();
  await p.locator('.cmp-legend [data-model="nanchan"]').waitFor();
  assert.equal(await p.locator('.cmp-shape:not(.out)').count(), 2);
  console.log('专题内单座模型程序失败与恢复通过');
}

async function hall(p) {
  const frame = id => url => url.pathname.endsWith('/' + id + '.html') && url.searchParams.has('plinth');
  const slow = frame('nanchan');
  const hold = Promise.withResolvers();
  await p.route(slow, async r => { await hold.promise; await r.abort(); });
  try {
    await p.goto(base + 'models.html?m=nanchan&with=jiwang', { waitUntil: 'domcontentloaded' });
    await p.locator('.md-wait').waitFor();
    await p.waitForFunction(() => Number(getComputedStyle(document.querySelector('.md-wait')).opacity) > .5);
    await p.locator('.md-ghost:not(.gone)').waitFor();
    assert.match(await p.innerText('.md-wait [role=status]'), /视角/);
    assert.equal(await p.isVisible('.md-retry'), false);
    await p.tap('[data-angle=top]');
  } finally {
    hold.resolve();
  }
  const retry = p.locator('.md-retry');
  await retry.waitFor();
  await p.locator('.md-ghost:not(.gone)').waitFor();
  assert.match(await p.innerText('.md-wait [role=status]'), /重试/);
  assert.ok((await retry.boundingBox()).height >= 44);
  await p.unroute(slow);
  await retry.tap();
  await p.locator('.md-frame.on[src*="nanchan"]').waitFor();
  await p.locator('[data-angle=top][aria-pressed=true]').waitFor();
  assert.equal(await p.locator('#to-compare').evaluate(a => new URL(a.href).searchParams.get('pair')), 'jiwang,nanchan');

  // 木塔还在读就换到稷王庙，上一座应是实际看过的南禅寺。
  const stale = Promise.withResolvers();
  await p.route(frame('muta'), async r => { await stale.promise; await r.abort(); });
  try {
    await p.tap('.md-row [data-id=muta]');
    await p.locator('.md-frame[src*="muta"]').waitFor({ state: 'attached' });
    await p.tap('.md-row [data-id=jiwang]');
  } finally {
    stale.resolve();
  }
  await p.locator('.md-frame.on[src*="jiwang"]').waitFor();
  assert.equal(await p.locator('.md-frame').count(), 1);
  assert.equal(await retry.isVisible(), false);
  assert.equal(await p.locator('#to-compare').evaluate(a => new URL(a.href).searchParams.get('pair')), 'nanchan,jiwang');
  console.log('模型总页慢网剪影、失败重试、跳过未读完的模型、视角和对比对象通过');
}

try {
  await check(compare);
  await check(embed);
  await check(hall);
} finally {
  await browser.close();
  await server.close();
}
