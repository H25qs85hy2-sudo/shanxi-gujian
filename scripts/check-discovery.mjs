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

  const north = p.locator('.cover-regions button').filter({ hasText: '晋北' });
  await north.click();
  assert.equal(await north.getAttribute('aria-pressed'), 'true');
  assert.ok(await p.locator('.cover-pin.on.elsewhere').count() > 0);
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.cover-pin.elsewhere').count(), 0);

  // 用键盘从封面进入，后退后再次选中同一座，普通进入时不能带着上一张名片。
  const temple = p.locator('.cover-pin:not([inert]) .pin-art[aria-label*="佛光寺"]');
  for (const key of ['Enter', 'Space']) {
    await temple.press(key);
    await p.locator('#card h2').filter({ hasText: '佛光寺' }).waitFor();
    await p.goBack();
    await p.waitForSelector('.cover-on .cover.settled');
    await p.waitForSelector('#card', { state: 'hidden' });
  }
  await p.locator('.cover-enter').press('Enter');
  await p.waitForSelector('.map-main:not(.cover-on) .map-tools');
  assert.equal(await p.isVisible('#card'), false);
  await p.waitForSelector('.first-hall img.ready');
  assert.equal(await p.locator('#side-clues ul li').count(), 6);
  await p.locator('.first-pair > a').focus();
  await p.waitForFunction(() => document.querySelectorAll('.first-lit').length === 2);
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.first-lit').count(), 0);
  console.log('片区选择、地图探索入口与双建筑联动通过');

  await goto('building-foguang.html');
  const views = p.locator('.eh-switch button');
  await views.first().press('ArrowRight');
  assert.equal(await views.nth(1).getAttribute('aria-pressed'), 'true');
  assert.match(await text('.eh-label'), /斗拱/);
  await views.nth(1).press('End');
  assert.match(await text('.eh-label'), /出檐/);
  await p.keyboard.press('Escape');
  assert.equal(await views.first().getAttribute('aria-pressed'), 'true');
  assert.equal(await p.locator('.fg-approach').count(), 0, '减少动效时无需滚过运镜区');
  for (const year of ['857', '1937']) {
    const date = p.locator('#card-year-' + year);
    const row = p.locator(await date.getAttribute('href'));
    await date.press('Enter');
    await row.locator('.et-back:focus').waitFor();
    assert.equal(await row.locator('time').innerText(), year + ' 年');
    await p.keyboard.press('Enter');
    await p.locator('#card-year-' + year + ':focus').waitFor();
  }
  await p.locator('.bp-path-list a[href="#timeline"]').click();
  await p.locator('.et-stamp').first().press('Enter');
  const event = p.locator('.bp-tl > li').filter({ has: p.locator('time', { hasText: /^857\s*年$/ }) });
  await event.locator('.et-back:focus').waitFor();
  const story = event.locator('.history-link');
  await story.press('Enter');
  await p.waitForSelector('.story-pair[data-view="2"]');
  assert.equal(await p.locator('.story-views button:not([inert])').count(), 2);
  const back = p.locator('.bp-story-text .history-link:focus');
  assert.equal(await back.getAttribute('href'), '#' + await event.getAttribute('id'));
  assert.equal(new URL(p.url()).hash, await story.getAttribute('href'));
  await p.keyboard.press('Enter');
  await event.locator('.history-link:focus').waitFor();
  assert.equal(new URL(p.url()).hash, '#' + await event.getAttribute('id'));

  await p.locator('.bp-plan .mk[data-n="4"]').press('Enter');
  await p.locator('.os-bar button:last-child').click();
  await p.waitForSelector('.fd-body');
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#spot-5.on .n[aria-pressed="true"]');
  assert.equal(await p.getAttribute('.bp-plan .mk[data-n="5"]', 'aria-pressed'), 'true');
  assert.equal(new URL(p.url()).searchParams.has('field'), false);
  assert.deepEqual(errors, []);
  console.log('封面往返、时间轴与故事互跳、现场看点接续通过');

  await goto('building-nanchan.html');
  await views.first().press('ArrowRight');
  const bays = p.locator('.nc-bay-line button');
  assert.deepEqual(await bays.allTextContents(), ['次间', '明间', '次间']);
  await bays.nth(1).press('ArrowLeft');
  await views.last().press('Enter');
  await views.nth(1).press('Enter');
  assert.equal(await bays.first().getAttribute('aria-pressed'), 'true');
  assert.equal(await p.locator('.fg-approach').count(), 0);
  await p.locator('#card-year-782').press('Enter');
  await p.locator('.bp-tl .et-back:focus').waitFor();
  await p.keyboard.press('Enter');
  await p.locator('#card-year-782:focus').waitFor();
  for (const [year, view] of [['782', '1'], ['1953', '0']]) {
    const row = p.locator('.bp-tl > li').filter({ has: p.locator('time', { hasText: year }) });
    await row.locator('.history-link').press('Enter');
    await p.locator('.nc-ink[data-view="' + view + '"] .history-link:focus').waitFor();
    await p.keyboard.press('Enter');
    await row.locator('.history-link:focus').waitFor();
  }
  await p.locator('.story-cues button').last().press('Enter');
  await p.locator('.nc-ink[data-view="2"]').waitFor();
  assert.deepEqual(errors, []);
  console.log('南禅寺开间保留、减少动效、名片与题记往返通过');

  await goto('building-muta.html');
  await views.first().press('ArrowRight');
  assert.match(await text('.mt-rule button'), /61\.99/);
  await views.nth(1).press('ArrowRight');
  await views.last().press('ArrowUp');
  assert.equal(await p.getAttribute('.mt-row', 'data-pair'), '3');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.fg-approach').count(), 0);
  await p.locator('#card-year-1056').press('Enter');
  await p.locator('.bp-tl [data-uncertain] .et-back:focus').waitFor();
  await p.keyboard.press('Enter');
  await p.locator('#card-year-1056:focus').waitFor();
  await p.locator('.et-stamp').filter({ hasText: '1933' }).press('Enter');
  await p.locator('.bp-tl .history-link:focus').press('Enter');
  await p.locator('.mt-letter[data-view="2"] .history-link:focus').waitFor();
  assert.equal(await p.locator('.mt-prints button:not([inert])').count(), 2);
  await p.keyboard.press('Enter');
  await p.locator('.bp-tl .history-link:focus').waitFor();
  assert.deepEqual(errors, []);
  console.log('应县木塔首屏、始建争议节点与测绘故事往返通过');

  await goto('building-shengmudian.html');
  await views.first().press('ArrowRight');
  await p.locator('.jc-shot:not([inert]) .jc-dragon').waitFor();
  assert.equal(await p.getAttribute('.bp-banner-credit', 'data-photo'), 'jinci/05.jpg');
  await views.nth(1).press('End');
  await p.locator('.jc-shot:not([inert]) .jc-depth').waitFor();
  assert.equal(await p.getAttribute('.bp-banner-credit', 'data-photo'), 'jinci/04.jpg');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.fg-approach').count(), 0);
  await p.locator('#card-year-1102').press('Enter');
  await p.locator('.bp-tl .et-back:focus').press('Enter');
  await p.locator('#card-year-1102:focus').waitFor();
  await p.locator('.et-stamp').filter({ hasText: '1935' }).press('Enter');
  await p.locator('.bp-tl .history-link:focus').press('Enter');
  await p.locator('.jc-glimpse .history-link:focus').waitFor();
  const cues = p.locator('.jc-glimpse .story-cues button');
  await cues.first().press('ArrowRight');
  assert.equal(await p.locator('.jc-prints > div:not([inert]) img').count(), 2);
  await cues.nth(1).press('End');
  await p.locator('.jc-glimpse[data-view="2"]').waitFor();
  await p.locator('.jc-glimpse .history-link').press('Enter');
  await p.locator('.bp-tl .history-link:focus').waitFor();
  assert.deepEqual(errors, []);
  console.log('晋祠盘龙柱与前廊实拍、大修题记和刊文故事往返通过');

  await goto('building-huayansi.html');
  await views.first().press('ArrowRight');
  await p.locator('.bp-banner[data-hall="lower"]').waitFor();
  assert.equal(await p.getAttribute('.bp-banner-credit:visible', 'data-photo'), 'huayan/03.jpg');
  await views.nth(1).press('End');
  await p.locator('.bp-banner[data-hall="both"]').waitFor();
  assert.equal(await p.locator('.bp-banner-credit:visible').count(), 2);
  await p.locator('.hy-caption').last().click();
  await p.locator('.lightbox').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('.bp-banner[data-hall="both"] .hy-caption:focus').waitFor();
  // 灯箱先释放焦点，回退完成的下一帧才恢复滚动并再次聚焦入口。
  await p.waitForFunction(() => history.scrollRestoration === 'auto');
  assert.equal(await p.locator('.fg-approach').count(), 0);
  for (const year of ['1140', '1038']) {
    const date = p.locator('#card-year-' + year);
    const row = p.locator(await date.getAttribute('href'));
    await date.press('Enter');
    await row.locator('.et-back:focus').waitFor();
    assert.equal(await row.locator('time').innerText(), year + ' 年');
    await p.keyboard.press('Enter');
    await p.locator('#card-year-' + year + ':focus').waitFor();
  }
  for (const year of ['1062', '1166']) {
    const row = p.locator('.bp-tl > li').filter({ has: p.locator('time', { hasText: year }) });
    await row.locator('.history-link').press('Enter');
    await p.locator('.bp-story-text .history-link:focus').press('Enter');
    await row.locator('.history-link:focus').waitFor();
  }
  await p.locator('.hy-passage').scrollIntoViewIfNeeded();
  await p.locator('.jc-prints img').first().evaluate(img => img.decode());
  await cues.first().press('ArrowRight');
  await p.locator('.jc-glimpse[data-view="1"]').waitFor();
  assert.match(await text('.jc-glimpse figcaption'), /佛坛/);
  await cues.nth(1).press('End');
  assert.match(await text('.jc-glimpse figcaption'), /合掌露齿/);
  assert.deepEqual(errors, []);
  console.log('华严寺上下寺实拍对照、两殿年份与故事定位通过');

  await goto('building-shanhuasi.html');
  await views.last().press('Home');
  await p.locator('.bp-banner[data-court="gate"]').waitFor();
  assert.equal(await p.getAttribute('.bp-banner-credit', 'data-photo'), 'shanhua/14.jpg');
  await views.first().press('ArrowRight');
  await p.locator('.bp-banner[data-court="middle"]').waitFor();
  assert.equal(await p.getAttribute('.bp-banner-credit', 'data-photo'), 'shanhua/02.jpg');
  await p.locator('.sh-enlarge').click();
  await p.locator('.lightbox').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('[data-court="middle"] .sh-enlarge:focus').waitFor();
  // 灯箱先释放焦点，回退完成的下一帧才恢复滚动并再次聚焦入口。
  await p.waitForFunction(() => history.scrollRestoration === 'auto');
  assert.equal(await p.locator('.fg-approach').count(), 0);
  // 撰文和刻碑是同一条目的两件事，刻碑从名片跳入，返回时仍聚焦原年份。
  const carved = p.locator('#card-year-1176');
  const record = p.locator(await carved.getAttribute('href'));
  await carved.press('Enter');
  await record.locator('.et-back:focus').waitFor();
  assert.match(await record.locator('time').innerText(), /1143/);
  assert.match(await record.locator('p span').filter({ hasText: '1176' }).innerText(), /刻石立碑/);
  await p.keyboard.press('Enter');
  await p.locator('#card-year-1176:focus').waitFor();
  for (const year of ['1122', '1143']) {
    const row = p.locator('.bp-tl > li').filter({ has: p.locator('time', { hasText: year }) });
    await row.locator('.history-link').press('Enter');
    await p.locator('.bp-story-text .history-link:focus').press('Enter');
    await row.locator('.history-link:focus').waitFor();
  }
  await p.locator('.hy-passage').scrollIntoViewIfNeeded();
  await p.locator('.jc-prints img').first().evaluate(img => img.decode());
  await cues.first().press('ArrowRight');
  assert.match(await text('.jc-glimpse figcaption'), /诸天像/);
  await cues.nth(1).press('End');
  assert.match(await text('.jc-glimpse figcaption'), /吉祥天女/);
  assert.deepEqual(errors, []);
  console.log('善化寺三殿实拍、撰文与立碑定位、吉祥天女图文切换通过');

  await goto('building-yonglegong.html');
  await views.first().press('ArrowRight');
  await p.locator('.bp-banner[data-court="tablet"]').waitFor();
  assert.equal(await p.getAttribute('.bp-banner-credit', 'data-photo'), 'yongle/08.jpg');
  await views.nth(1).press('End');
  await p.locator('.bp-banner[data-court="mural"]').waitFor();
  assert.ok(!await p.evaluate(() => performance.getEntriesByType('resource')
    .some(r => r.name.endsWith('/study/yonglegong/scroll.webp'))), '打开长卷前不应下载高清全图');
  await p.locator('.sh-enlarge').click();
  const scrollPane = p.locator('.yl-window');
  await scrollPane.locator('img[src$="/scroll.webp"]').evaluate(img => img.decode());
  await p.keyboard.press('End');
  await p.waitForFunction(() => document.querySelector('.yl-strip input')?.value === '1000');
  await p.keyboard.press('Escape');
  await p.locator('.sh-enlarge:focus').waitFor();
  await p.locator('.yl-read').click();
  await p.waitForFunction(() => {
    const el = document.querySelector('.yl-window');
    return el.clientWidth && el.scrollLeft > 0 && el.scrollWidth - el.clientWidth - el.scrollLeft < 2;
  });
  await p.keyboard.press('Escape');
  await p.locator('.yl-read:focus').waitFor();
  await p.locator('#card-year-1959').press('Enter');
  await p.locator('.bp-tl .et-back:focus').waitFor();
  await p.locator('.bp-tl .history-link').filter({ hasText: '整座宫搬家' }).press('Enter');
  await p.locator('.jc-glimpse .history-link:focus').waitFor();
  const currentPhoto = '.jc-prints button:not([inert]) img';
  for (const [i, file] of ['11', '03', '01'].entries()) {
    await cues.nth(i).press('Enter');
    assert.ok((await p.getAttribute(currentPhoto, 'src')).endsWith('/yongle/' + file + '-m.jpg'));
    assert.match(await text('.jc-glimpse figcaption'), i ? /2024 年 · 新址/ : /1755 年.*原址/);
  }
  assert.deepEqual(errors, []);
  console.log('永乐宫匾额、长卷按需加载与续看、迁建故事原址和新址对读通过');

  await goto('building-jiwangmiao.html');
  await p.locator('.jw-hero .jw-cues button').first().press('End');
  await p.locator('.jw-open').click();
  await p.locator('.jw-large[data-view="2"]').waitFor();
  await p.locator('.jw-large .jw-cues button').last().press('ArrowLeft');
  await p.keyboard.press('Escape');
  await p.locator('.jw-hero[data-view="1"] .jw-open:focus').waitFor();
  for (const [year, date] of [['1023', '1023 年'], ['2011', '2011 年 5 月 14 日']]) {
    await p.locator('#card-year-' + year).press('Enter');
    await p.locator('.bp-tl .et-back:focus').waitFor();
    assert.equal((await text('.bp-tl li:has(.et-back:focus) time')).trim(), date);
    await p.keyboard.press('Enter');
    await p.locator('#card-year-' + year + ':focus').waitFor();
  }
  await p.locator('.et-stamp').nth(1).press('Enter');
  await p.locator('.bp-tl .history-link:focus').press('Enter');
  await p.locator('.jw-story .history-link:focus').waitFor();
  await p.locator('.jw-story .jw-cues button').first().press('ArrowRight');
  assert.match(await text('.jw-story figcaption'), /排印，非原迹/);
  assert.deepEqual(errors, []);
  console.log('稷王庙放大图版回位、题记纪年与发现日期、年表和故事对读通过');

  await goto('buildings.html');
  const search = (s) => p.fill('#bl-q', s);
  const n = catalog().length;
  assert.equal(await p.locator(cards).count(), n);
  for (const [rank, tier] of [['旗舰', 'S'], ['标准', 'A'], ['', '']]) {
    await p.click(`.bl-rank [data-tier="${rank}"]`);
    assert.equal(await p.locator(cards).count(), catalog().filter(b => !tier || b.tier === tier).length);
  }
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
  const eraLink = new URL(await link('.ba-era a'), base);
  assert.equal(eraLink.searchParams.get('view'), 'era');
  eraLink.searchParams.delete('view');
  assert.deepEqual(Object.fromEntries(eraLink.searchParams), Object.fromEntries(new URL(target, base).searchParams));
  assert.equal(eraLink.hash, new URL(target, base).hash);
  assert.equal(eraLink.searchParams.get('q'), '佛光寺 金 悬山');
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
  const introLink = new URL(await example.getAttribute('href'), base);
  assert.equal(introLink.hash, eraLink.hash);
  assert.equal(introLink.searchParams.get('hall'), 'wenshudian');
  assert.equal(introLink.searchParams.has('q'), false);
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
  await p.locator('#card-src a[href*="tsinghua.edu.cn"]').waitFor({ state: 'attached' });
  await p.locator('#card-src a[href*="wwj.shanxi.gov.cn"]').waitFor({ state: 'attached' });
  await p.click('[data-hall="dongdadian"]');
  assert.equal(await text('#card h2'), '东大殿');
  assert.match(await text('.hall-switch small'), /当前单体不在结果/);
  assert.equal(await p.locator('#card iframe').getAttribute('src'), './foguang.html?mini');
  await p.locator('#card .mini-poster.decoded').waitFor({ state: 'attached' });
  await p.click('#card [data-tab="photo"]');
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.locator('#card [data-tab="3d"]').getAttribute('aria-selected'), 'true');
  await p.click('[data-hall="wenshudian"]');
  assert.equal(await p.locator('#card .gallery, #card iframe').count(), 0);
  await p.click('[data-hall="unit"]');
  assert.equal(await text('#card h2'), '佛光寺');
  await p.click('#card .close');
  await p.click('.side-clear');
  await p.focus('#q');
  assert.ok(await p.isVisible('.q-common'));
  await p.fill('#q', '大同');
  assert.equal(await p.locator('#q-list .q-name').count(), 8);
  const expected = Number((await text('.q-all')).match(/\d+/)[0]);
  assert.ok(expected > 8);
  await p.press('#q', 'Enter');
  assert.equal(await p.locator('#list li').count(), expected);
  assert.equal(new URL(p.url()).searchParams.get('q'), '大同');
  await p.click('#directory-link');
  await p.waitForSelector('#bl-found a');
  assert.equal(await p.inputValue('#bl-q'), '大同');
  assert.match(await text('#bl-found a'), new RegExp('名录 ' + expected + ' 条'));
  await p.click('.bl-filters summary');
  await p.getByRole('button', { name: /^旗舰 / }).click();
  await p.click('[data-view="era"]');
  await p.click('#bl-found a');
  await p.waitForSelector('#list li');
  assert.equal(new URL(p.url()).searchParams.get('tier'), '旗舰');
  assert.equal(new URL(p.url()).searchParams.get('view'), 'era');
  assert.equal(await p.locator('#list li').count(), 2);
  await p.click('.side-clear');
  await p.focus('#q');
  await p.click('.q-clear');
  assert.equal(await p.locator('.q-recent').count(), 0);
  await p.fill('#q', '善化寺 庑殿');
  await p.click('.q-all');
  assert.equal(await p.locator('#list li').count(), 1);
  assert.match(await text('#list'), /3 座.*三圣殿.*天王殿/);
  await p.click('#list button');
  assert.equal(await p.locator('[data-hall] i').count(), 3);
  await p.click('[data-hall="sanshengdian"]');
  assert.match(await text('.card-lead'), /三圣殿.*斗拱/);
  assert.equal(await p.locator('#card iframe').count(), 0);
  assert.match(await text('#card .g-cap'), /^三圣殿/);
  await p.reload();
  await p.waitForSelector('#card h2');
  assert.equal(await text('#card h2'), '三圣殿');
  await p.click('[data-hall="tianwangdian"]');
  assert.equal(await p.locator('#card .gallery').count(), 0);
  await p.click('#card [data-mark="want"]');
  await p.click('#card .close');
  await p.click('#f-marks button:first-child');
  await p.click('#directory-link');
  await p.waitForSelector('.bl-marks [data-mark="want"][aria-pressed="true"]');
  assert.doesNotMatch(p.url(), /want|been/);
  await p.click('#bl-found a');
  await p.waitForSelector('#f-marks button[aria-pressed="true"]');
  assert.doesNotMatch(p.url(), /want|been/);
  await goto('?map&q=佛光寺%20东大殿&shape=悬山');
  await p.waitForSelector('.side-clear');
  assert.equal(await p.locator('#list li').count(), 0);
  await p.click('[aria-label="取消筛选 悬山"]');
  assert.match(await text('#list'), /东大殿/);
  for (const [id, host] of [['4-0002-1-002', 'ivpp.cas.cn'], ['1-0025-5-025', 'lingqiu.gov.cn']]) {
    await goto('?map#' + id);
    await p.waitForSelector('#card-src a[href*="' + host + '"]', { state: 'attached' });
    assert.match(await text('#card .hall-note'), /点位待核/);
  }
  await goto('?map#1-0091-3-044');
  await p.waitForSelector('[data-hall="daxiongbaodian"]');
  await p.click('[data-hall="daxiongbaodian"]');
  assert.match(await text('#card .media-3d figcaption'), /照片推测/);
  assert.equal(await p.locator('#card iframe').getAttribute('src'), './huayandian.html?mini');
  await p.click('[data-hall="bojiajiaozangdian"]');
  assert.equal(await p.locator('#card iframe').getAttribute('src'), './bojia.html?mini');
  await goto('intro.html');
  await p.press('body', '/');
  await p.waitForSelector('#q:focus');
  assert.ok(await p.isVisible('.q-common'));
  assert.deepEqual(errors, []);
  console.log('全站搜索、最近搜索、混合筛选、目录往返、单体切换、署名来源及模型通过');
  await goto('building-foguang.html?readphoto=2#key-form');
  await p.click('.pr-zoom');
  await p.locator('.pr-list button').last().click();
  const part = p.locator('.pr-pin[aria-pressed=true]');
  const selectedPart = await part.getAttribute('aria-label');
  assert.ok(selectedPart && await text('.lb-credit'));
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowLeft');
  assert.equal(await part.getAttribute('aria-label'), selectedPart);
  await p.keyboard.press('Escape');
  await p.waitForSelector('.bp-real-img:focus');
  console.log('实拍识读、翻页和焦点返回通过');

  // 先中断一次预加载，再模拟持续断网。重试须保留原查询和已选模式。
  let misses = 1;
  await p.route('**/terrain/height.png', r => misses-- > 0 ? r.abort() : r.continue());
  await goto('?map');
  await p.waitForSelector('#map-wrap.mode-3d');
  assert.ok(misses < 0);
  await p.fill('#q', '大同');
  await p.waitForSelector('#q-list li');
  for (const name of ['华严寺', '善化寺']) {
    await p.press('#q', 'ArrowDown');
    await p.waitForSelector(`.search-pin .pin-caption strong:has-text("${name}")`);
  }
  await p.press('#q', 'Escape');
  await p.waitForSelector('.search-pin .pin-caption', { state: 'hidden' });
  misses = Infinity;
  await goto('?map&q=大同');
  await p.waitForSelector('#map-hint:has-text("重试")');
  assert.ok(await p.isEnabled('[data-mode="3d"]'));
  misses = 0;
  await p.click('[data-mode="3d"]');
  await p.waitForSelector('#map-wrap.mode-3d');
  assert.equal(await p.inputValue('#q'), '大同');
  assert.equal(await p.locator('#map-wrap canvas.terrain').count(), 1);
  await p.unroute('**/terrain/height.png');
  await p.click('[data-mode="2d"]');
  await p.reload();
  await p.waitForSelector('#map-wrap canvas.terrain', { state: 'attached' });
  assert.equal(await p.getAttribute('[data-mode="2d"]', 'aria-pressed'), 'true');
  assert.deepEqual(errors, []);
  console.log('立体地形自动恢复、手动重试和搜索定位通过');

  // 首次进入横屏就应按左右分栏取景，不能等一次 resize 才修正。
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await p.setViewportSize({ width: 844, height: 390 });
  await goto('building-foguang.html');
  await p.locator('.bp-scrolly').evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
  const hall = p.locator('.bp-stage-frame.open:not(.loading) iframe');
  await hall.waitFor({ timeout: 45000 });
  assert.ok(await p.locator('.bp-stage').evaluate(el =>
    parseFloat(el.style.getPropertyValue('--in-left')) >= el.querySelector('.bp-stage-lane').offsetWidth
    && parseFloat(el.style.getPropertyValue('--in-bottom')) === 0));
  for (const [name, roof, beams] of [['梁架', false, true], ['柱网', false, false], ['全殿', true, true]]) {
    const stop = p.locator('.fg-approach button').filter({ hasText: name });
    await stop.click();
    await p.waitForFunction(([name, roof, beams]) => {
      const layers = document.querySelector('.bp-stage-frame iframe').contentWindow.foguang?.model.layers;
      return document.querySelector('.fg-approach [aria-pressed=true]')?.textContent === name
        && layers?.['屋面'].visible === roof && layers['梁架'].visible === beams;
    }, [name, roof, beams]);
  }
  assert.deepEqual(errors, []);
  console.log('佛光寺横屏分栏、梁架与柱网切换、返回全殿通过');

  // 以实际梁端投影验收镜头，防止只换了按钮状态，画面仍停在远景。
  await p.setViewportSize({ width: 1119, height: 636 });
  await goto('building-nanchan.html?guide=jumps&jump=2');
  await hall.waitFor({ timeout: 45000 });
  await p.locator('.fg-jumps.on').waitFor();
  const beamParts = ['sichuanfu', 'pingliang', 'chashou'];
  for (const i of [0, 1, 2, 1, 0]) {
    await p.locator('.nc-beams').evaluate((card, i) => {
      const rail = card.closest('.sh-sequence').getBoundingClientRect();
      const h = card.offsetHeight;
      scrollBy({ top: rail.top + h / 2 + i * (rail.height - h) / 2 - innerHeight / 2, behavior: 'instant' });
    }, i);
    await p.waitForFunction(part => {
      if (document.querySelector('.nc-beams.on')?.dataset.focus !== part) return false;
      const { camera, model } = document.querySelector('.bp-stage-frame iframe').contentWindow.nanchan;
      const mesh = model.meshes.find(m => m.userData.part === part);
      const box = mesh.geometry.boundingBox?.clone().applyMatrix4(mesh.matrixWorld);
      if (!box) return false;
      const a = box.min.clone().project(camera);
      const b = box.min.clone().setZ(box.max.z).project(camera);
      const span = Math.abs(b.x - a.x) * camera.view.width / (2 * camera.view.fullWidth);
      return Math.abs(span - (part === 'sichuanfu' ? .70 : .60)) < .04 && Math.abs(a.y) < .8;
    }, beamParts[i]);
  }
  assert.deepEqual(errors, []);
  console.log('南禅寺数两跳进入梁架、三构件正反向滚动与画面占比通过');

  await goto('building-muta.html?guide=levels');
  await hall.waitFor({ timeout: 60000 });
  const tower = p.frameLocator('.bp-stage-frame.open iframe');
  const sequence = async (topic, ids, reverse = false) => {
    const card = p.locator('[data-tower="' + topic + '"]');
    const indices = ids.map((_, i) => i);
    for (const i of reverse ? indices.reverse() : indices) {
      await card.evaluate((el, fraction) => {
        const rail = el.closest('.sh-sequence').getBoundingClientRect();
        const h = el.offsetHeight;
        scrollBy({ top: rail.top + h / 2 + fraction * (rail.height - h) - innerHeight / 2, behavior: 'instant' });
      }, i / (ids.length - 1));
      await p.locator('.bp-step.on[data-tower="' + topic + '"][data-focus="' + ids[i] + '"]').waitFor();
      if (topic !== 'bracing') {
        const label = await card.locator(topic === 'levels' ? '.mt-stepper b' : '.mt-rings [aria-pressed=true]').innerText();
        await tower.locator('.mt-tag button[aria-pressed=true]').filter({ hasText: topic === 'levels' ? label : label.split(' · ')[0] }).waitFor();
      }
    }
  };
  await sequence('levels', '123456789'.split(''));
  await sequence('bracing', ['8','6','4','2']);
  const rings = ['neizhu','zhu','fjz'];
  await sequence('columns', rings);
  await tower.locator('.mt-outline .mt-reference[d]').waitFor();
  await sequence('columns', rings, true);
  assert.deepEqual(errors, []);
  console.log('木塔九层、四道暗层斜撑与首层柱圈正反向定位通过');

  await goto('building-shengmudian.html?guide=porch');
  await hall.waitFor({ timeout: 60000 });
  const tour = [
    ['porch', ['depth', 'langfu', 'tongzhu']],
    ['ang', ['eave', 'pingang', 'ang']],
    ['columns', ['voids', 'short', 'inner']],
  ].flatMap(([guide, parts]) => parts.map((part, i) => ({ guide, part, fraction: i / (parts.length - 1) })));
  const jinci = p.frameLocator('.bp-stage-frame.open iframe');
  for (const { guide, part, fraction } of [...tour, ...tour.slice(0,-1).reverse()]) {
    const card = p.locator('.bp-step[data-jc="' + guide + '"]');
    await card.evaluate((el, k) => {
      const rail = el.closest('.sh-sequence').getBoundingClientRect();
      const h = el.offsetHeight;
      scrollBy({ top: rail.top + h / 2 + k * (rail.height - h) - innerHeight / 2, behavior: 'instant' });
    }, fraction);
    await p.locator('.bp-step.on[data-jc="' + guide + '"][data-focus="' + part + '"]').waitFor();
    if (part === 'pingang') await jinci.getByText('上层平昂', { exact: true }).waitFor();
    if (part === 'ang') await jinci.getByText('昂尾挑起', { exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('晋祠前廊、下昂和减柱九项正反向滚动通过');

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
