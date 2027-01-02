// 发版前的冒烟测试：用本机的 Chrome（不另外下载浏览器）把构建好的 dist/ 每一页打开一遍，查四件事：
//   1. 控制台没有报错、页面脚本没有抛异常
//   2. 桌面 1280、手机 375 和 320 像素宽下，页面不横向溢出
//   3. 每个模型页嵌进 iframe（?bare）后，能发出 model-ready
//   4. 关掉 WebGL 时，用到 3D 的页面给出说明（只跑这一项：npm run smoke -- no3d）
// 用法：先 npm run build，再 npm run smoke。只跑一部分：npm run smoke -- building nanchan（按页名的一部分筛）
// 不放进 npm run build：要开浏览器、读全部模型，要好几分钟。
import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.slice(2);
const PORT = Number(process.env.SMOKE_PORT ?? 4179); // 分几份同时跑时，每份给一个端口

const buildingIds = readdirSync(join(ROOT, 'data/buildings'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''));
const MODELS = ['nanchan', 'foguang', 'shengmudian', 'muta', 'bojia', 'huayandian', 'shanhuadian', 'sanqing', 'jiwang'];
const PAGES = ['index.html', 'roof.html', 'intro.html', 'buildings.html', 'models.html', 'compare.html', 'topic.html', ...buildingIds.map((id) => `building-${id}.html`), 'building.html?id=nanchan'];
const WIDTHS = [1280, 375, 320];
/** 收集报错：脚本异常、控制台报错、请求失败（写出网址；控制台那句笼统的“Failed to load resource”不重复记） */
function watch(page, errors) {
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  // 浏览器自己会去取 /favicon.ico（网站没有这个文件），有时报 404，不算页面的问题
  page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && errors.push(`${r.status()} ${r.url().replace(base, '/')}`));
  page.on('requestfailed', (r) => !/ERR_ABORTED/.test(r.failure()?.errorText ?? '') && errors.push(`请求失败 ${r.url().replace(base, '/')} ${r.failure()?.errorText ?? ''}`));
}
const pick = (name) => !only.length || only.some((k) => name.includes(k));

const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
const base = `http://localhost:${PORT}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
/** 等元素停稳再按坐标点。locator.click() 等不到停稳时会自己换着位置滚动页面重试，滚动讲解的当前卡片就跟着换了，时过时不过 */
async function tap(locator) {
  await locator.waitFor();
  const page = locator.page();
  let last = '';
  for (const until = Date.now() + 30000; Date.now() < until; await page.waitForTimeout(80)) {
    const b = await locator.boundingBox();
    const now = b ? [b.x, b.y, b.width, b.height].map(Math.round).join() : '';
    if (now && now === last) {
      const { height } = page.viewportSize();
      const y = b.y + b.height / 2;
      if (y < 0 || y > height) throw new Error(`要点的 ${locator} 在屏幕外（${Math.round(y)}）`);
      return page.mouse.click(b.x + b.width / 2, y);
    }
    last = now;
  }
  throw new Error(`30 秒没有停稳：${locator}`);
}
async function scrollPart(page, section, part) {
  await page.evaluate(([i, k]) => {
    const rail = document.querySelectorAll('.sh-sequence')[i];
    const r = rail.getBoundingClientRect();
    const h = rail.querySelector('.bp-step').getBoundingClientRect().height;
    scrollBy({ top: r.top + h / 2 + (r.height - h) * k / 2 - innerHeight / 2, behavior: 'instant' });
  }, [section, part]);
}
async function scrollTour(page, tour, shanhua = false) {
  for (const mode of [...tour, ...tour.slice(0, -1).reverse()]) {
    const i = tour.indexOf(mode);
    await scrollPart(page, Math.floor(i / 3), i % 3);
    await page.waitForFunction(({mode, index, shanhua}) => {
      const step = document.querySelector('.bp-step.on');
      return step.dataset.focus === mode && (!shanhua || document.querySelector('.bp-stage').dataset.sh === mode) &&
        step.querySelectorAll('.jc-bar button')[index]?.ariaPressed === 'true';
    }, {mode, index: i % 3, shanhua}, {timeout: 4000});
  }
}
const failures = [];
const fail = (where, what) => {
  failures.push(`${where}：${what}`);
  console.log(`  ✗ ${what}`);
};

try {
  // ---------- 1、2：报错和横向溢出 ----------
  for (const path of PAGES.filter(pick)) {
    for (const width of WIDTHS) {
      const where = `${path} @${width}`;
      console.log(where);
      const ctx = await browser.newContext({ viewport: { width, height: width < 760 ? 800 : 900 }, isMobile: width < 760, hasTouch: width < 760 });
      const page = await ctx.newPage();
      const errors = [];
      watch(page, errors);
      await page.goto(base + path, { waitUntil: 'load', timeout: 60000 });
      await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => {
        const doc = document.documentElement;
        if (doc.scrollWidth <= doc.clientWidth + 1) return null;
        // 找出伸出去的元素，方便查
        const vw = doc.clientWidth;
        const out = [];
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect();
          if (r.width && r.right > vw + 1) out.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''}（右边到 ${Math.round(r.right)}）`);
          if (out.length >= 3) break;
        }
        return { sw: doc.scrollWidth, vw, out };
      });
      if (over) fail(where, `横向溢出 ${over.sw} > ${over.vw}：${over.out.join('、')}`);
      if (path === 'compare.html' && width === 375) {
        try {
          const labels = page.locator('.cmp-scene.overlay button.cmp-tag');
          await labels.nth(3).waitFor({timeout: 25000});
          if (await labels.evaluateAll(tags => tags.some(t => getComputedStyle(t).opacity === '0')))
            fail(where, '叠放剪影有名字签未显示');
          await labels.first().click();
          await page.locator('.cmp-traced').waitFor();
          await labels.first().press('Escape');
          if (await page.locator('.cmp-traced,.cmp-faint').count()) fail(where, '退出突出显示后剪影没有复原');
        } catch (e) { fail(where, '叠放剪影点选：' + e.message); }
      }
      if (path === 'building-muta.html' && width === 1280) {
        try {
          await page.locator('#card .bp-term').filter({ hasText: '暗层' }).click();
          await page.locator('.bp-term-foot button').click();
          const current = page.locator('.bp-step.on');
          const model = page.frameLocator('.bp-stage-frame.open iframe');
          await page.locator('.bp-stage-frame.open:not(.loading)').waitFor({ timeout: 60000 });
          const selected = (name) => model.locator('.mt-tag button[aria-pressed="true"]').filter({ hasText: name }).waitFor();
          await selected('暗层 · 一');
          await tap(model.getByText('明层 · 三', { exact: true }));
          await tap(current.getByRole('button', { name: '对照实拍' }));
          await page.locator('.mt-list button[aria-pressed="true"]').filter({ hasText: '明层 · 三' }).waitFor();
          await tap(page.locator('.mt-list button').filter({ hasText: '暗层 · 二' }));
          await page.locator('.mt-board figure:last-child img').evaluate(img => img.decode());
          await tap(page.locator('.mt-read'));
          await selected('暗层 · 二');
          for (const title of ['柱网', '上下层', '暗层', '塔高', '数九层']) {
            await tap(current.locator('.bp-guide button').filter({ hasText: title }));
            await current.locator('.bp-guide [aria-pressed="true"]').filter({ hasText: title }).waitFor();
            if (title === '柱网') {
              await tap(current.locator('.mt-rings button').filter({ hasText: '副阶柱' }));
              await selected('副阶柱');
            }
            if (await model.locator('.nc-draw').count()) fail(where, title + '出现分层小图');
          }
          await selected('暗层 · 二');
          await tap(current.locator('.bp-guide button').filter({hasText:'暗层'}));
          await current.locator('.mt-braces [aria-pressed=true]').filter({hasText:'暗层 · 二'}).waitFor();
          await tap(current.locator('.mt-braces button').filter({hasText:'暗层 · 三'}));
          const braceTag = model.locator('.nc-tag').filter({hasText:'暗层斜撑'});
          await braceTag.waitFor({timeout: 8000});
          await tap(current.locator('.fg-share-btn'));
          const braceLink = new URL(await page.locator('.fg-link input').inputValue());
          if (braceLink.searchParams.get('guide') !== 'bracing' || braceLink.searchParams.get('level') !== '6') fail(where, '暗层分享没有定位所选斜撑');
          await page.keyboard.press('Escape');
          // 下一张刚露出来、还没轮到它时点分享，链接要是它自己的，关掉后也停在它上面
          const next = page.locator('.bp-step[data-tower="columns"]');
          await next.evaluate((el) => scrollBy({ top: el.querySelector('.fg-share-btn').getBoundingClientRect().top - innerHeight * 0.9, behavior: 'instant' }));
          await page.locator('.bp-step.on[data-tower="bracing"]').waitFor();
          await tap(next.locator('.fg-share-btn'));
          const link = new URL(await page.locator('.fg-link input').inputValue());
          if (link.searchParams.get('guide') !== 'columns' || !link.searchParams.get('ring') || link.searchParams.has('level')) fail(where, '分享链接带了别的卡片的内容');
          await page.locator('.bp-step.on[data-tower="columns"]').waitFor();
          await braceTag.waitFor({state: 'detached', timeout: 4000});
        } catch (e) {
          fail(where, '应县木塔导读：' + String(e).slice(0, 400));
        }
      }
      if (path === 'building-huayansi.html' && width === 1280) {
        try {
          await page.goto(base + path + '?guide=columns');
          const card = page.locator('.bp-step.on');
          const model = page.frameLocator('.bp-stage-frame.open:not([hidden]) iframe');
          const label = text => model.locator('.hy-tag').filter({ hasText: text });
          const choose = name => tap(card.getByRole('button', { name, exact: true }));
          await label('尽间 · 六柱').waitFor({ timeout: 60000 });
          // 在上下寺交界处停手、越界、折返。底图始终不透明，遮罩和两幅画面一起停在对应位置。
          await page.locator('[data-model="bojia"].open:not(.loading)').waitFor({ state: 'attached', timeout: 60000 });
          for (const [fraction, expected] of [[.4, 'huayandian'], [.54, 'bojia'], [.4, 'huayandian'], [1, 'bojia'], [0, 'huayandian']]) {
            const valid = await page.evaluate(async ([k, hall]) => {
              const a = document.querySelector('[data-station="base"]').getBoundingClientRect().bottom;
              const b = document.querySelector('[data-station="lean"]').getBoundingClientRect().top;
              const stage = document.querySelector('.bp-stage');
              const frames = [...stage.querySelectorAll('.bp-stage-frame')];
              const lower = stage.querySelector('[data-model="bojia"]');
              scrollBy({top: a + (b - a) * k - innerHeight / 2, behavior: 'instant'});
              const start = performance.now();
              const t = Math.max(0, Math.min(1, (k - .08) / .84));
              const expectedMask = t * t * (3 - 2 * t) * 100;
              const sample = () => [getComputedStyle(lower).maskPosition, ...frames.map(f =>
                getComputedStyle(f.querySelector('iframe')).translate)].join('/');
              while (performance.now() - start < 3000) {
                await new Promise(requestAnimationFrame);
                if (frames.some(f => getComputedStyle(f).opacity !== '1')) return false;
                const station = hall === 'bojia' ? 'lean' : 'base';
                const pos = parseFloat(getComputedStyle(lower).maskPosition.split(' ')[1]);
                if (document.querySelector('.bp-step.on')?.dataset.station !== station ||
                    stage.dataset.hall !== hall || lower.getAnimations().length ||
                    !Number.isFinite(pos) || Math.abs(pos - expectedMask) > 1) continue;
                if (!frames.every(f => f.inert === (f.dataset.model !== hall))) continue;
                const held = sample();
                await new Promise(resolve => setTimeout(resolve, 240));
                return sample() === held;
              }
              return false;
            }, [fraction, expected]);
            if (!valid) fail(where, '两殿交接时画布变淡或停在错误机位 ' + expected);
          }
          // 从下往上进入固定的减柱卡，先经过最后一项，再滚到第一项。
          const columnStep = index => page.locator('[data-station="columns"]').evaluate((el,i) => {
            const rail = el.closest('.sh-sequence').getBoundingClientRect();
            const h = el.getBoundingClientRect().height;
            scrollBy({top:rail.top + h/2 + i*(rail.height-h)/2 - innerHeight/2,behavior:'instant'});
          },index);
          await columnStep(2);
          await label('12 根').waitFor();
          await columnStep(1);
          await label('内柱 2 根').waitFor();
          await columnStep(0);
          await label('尽间 · 六柱').waitFor();
          await tap(model.locator('[data-pin="9-3"]'));
          await tap(model.locator('[data-pin="7-2"]'));
          const picked = model.locator('[data-pin="7-2"][aria-pressed="true"]');
          await picked.waitFor();
          await tap(model.getByRole('button', { name: '斜看', exact: true }));
          await picked.waitFor();
          await choose('只数内柱');
          await label('内柱 2 根').waitFor();
          await choose('合计六缝');
          await label('12 根').waitFor();
          await choose('柱高');
          await choose('并排比高');
          await tap(label('放大看'));
          await label('相差 32 厘米').waitFor();
          await choose('斗拱');
          await tap(label('柱头铺作'));
          await card.locator('.jc-bar [aria-pressed="true"]').filter({ hasText: '第一跳' }).waitFor();
          await tap(card.getByRole('button', { name: '对照实拍' }));
          await tap(page.locator('.fg-tabs button').filter({ hasText: '第二跳' }));
          await page.locator('.fg-diagram img').evaluate(img => img.decode());
          await tap(page.locator('.fg-zoom'));
          await page.locator('.lightbox').waitFor();
          await page.keyboard.press('Escape');
          await page.locator('.fg-tabs [aria-pressed="true"]').filter({ hasText: '第二跳' }).waitFor();
          await tap(page.locator('.fg-read'));
          await model.locator('.hy-tag.hot').filter({ hasText: '第二跳' }).waitFor();
          await choose('柱高');
          await label('相差 32 厘米').waitFor();
          await choose('减柱');
          await label('12 根').waitFor();
          await picked.waitFor();
          await model.locator('.hy-angles [aria-pressed=true]').filter({ hasText: '斜看' }).waitFor();
          await tap(card.locator('.fg-share-btn'));
          const seat = new URL(await page.locator('.fg-link input').inputValue());
          if (seat.searchParams.get('seat') !== '7-2' || seat.searchParams.get('rows') !== '9-7') fail(where, '分享没有保留柱位与对照两缝');
          await page.keyboard.press('Escape');
          if (await model.locator('.hy-home').isVisible()) fail(where, '换殿后误显示恢复视角');
          await choose('斗拱');
          await model.locator('.hy-tag.hot').filter({ hasText: '第二跳' }).waitFor();
          await tap(card.locator('.fg-share-btn'));
          const link = new URL(await page.locator('.fg-link input').inputValue());
          if (link.searchParams.get('guide') !== 'brackets' || link.searchParams.get('part') !== 'second') fail(where, '分享没有定位到第二跳');
        } catch (e) {
          fail(where, '华严寺导读：' + String(e).slice(0, 400));
        }
      }
      if (path === 'building-jiwangmiao.html' && width === 1280) {
        try {
          await page.goto(base + path + '?guide=frame&part=section');
          const card = page.locator('.bp-step.on');
          const model = page.frameLocator('.bp-stage-frame iframe');
          const choose = (label) => tap(card.getByRole('button', { name: label, exact: true }));
          const label = (text) => model.locator('.hy-tag').filter({ hasText: text });
          await label('厅堂梁架').waitFor({ timeout: 60000 });
          await scrollTour(page, ['section', 'posts', 'beams', 'bay', 'post', 'between', 'head', 'tip', 'pair', 'survey', 'inscription', 'whole']);
          await choose('前后乳栿');
          await label('前乳栿').waitFor();
          await choose('斗拱');
          await tap(label('柱头铺作'));
          await label('二跳 · 华栱').waitFor();
          const second = model.getByRole('button', { name: '第二跳', exact: true });
          await tap(second);
          await choose('补间铺作');
          await label('二跳 · 下昂').waitFor();
          await tap(model.getByRole('button', { name: '斜看', exact: true }));
          await model.locator('.jc-moving').waitFor({ state: 'detached' });
          if (await second.getAttribute('aria-pressed') !== 'true') fail(where, '切换铺作或视角后丢失第二跳');
          await tap(card.locator('.fg-share-btn'));
          const link = new URL(await page.locator('.fg-link input').inputValue());
          if (link.searchParams.get('part') !== 'between' || link.searchParams.get('jump') !== '2') fail(where, '分享未定位补间第二跳');
          await page.keyboard.press('Escape');
          await choose('耍头');
          await card.locator('.cite-kind[data-kind="学界推断"]').waitFor();
          await choose('修缮');
          await choose('找题记');
          await label('明间下平槫').waitFor();
        } catch (e) {
          fail(where, '稷王庙导读：' + String(e).slice(0, 400));
        }
      }
      if (path === 'building-yonglegong.html' && width === 1280) {
        try {
          await page.goto(base + path + '?guide=columns&part=plan');
          const card = page.locator('.bp-step.on');
          const model = page.frameLocator('.bp-stage-frame iframe');
          const choose = (label) => tap(card.getByRole('button', { name: label, exact: true }));
          await model.locator('.hy-tag').filter({ hasText: '八根金柱' }).waitFor({ timeout: 60000 });
          await scrollTour(page, ['plan', 'posts', 'aisle', 'eaves', 'corner', 'gold', 'between', 'arm', 'ang', 'shrine', 'forms', 'tiers']);
          // 停在神龛与藻井之间，前后两次经过同一点时相机应重合，途中不钻进月台。
          const poses = [];
          for (const k of [.4, .54, .4]) {
            await scrollPart(page, 3, k);
            await page.locator(`.bp-step.on[data-focus="${k < .5 ? 'shrine' : 'forms'}"]`).waitFor();
            const sample = () => model.locator('.stage-wrap').evaluate(() => window.sanqing.camera.position.toArray());
            await page.waitForTimeout(120);
            const pose = await sample();
            await page.waitForTimeout(220);
            if (pose[1] < 1) fail(where, '藻井镜头被月台遮挡');
            const held = await sample();
            if (pose.some((v, i) => Math.abs(v - held[i]) > .001)) fail(where, '藻井镜头停手后仍在移动');
            poses.push(pose);
          }
          if (poses[0].some((v, i) => Math.abs(v - poses[2][i]) > .001) ||
              poses[0].every((v, i) => Math.abs(v - poses[1][i]) < .001)) fail(where, '藻井往返未沿同一轨迹');
          await scrollPart(page, 0, 0);
          await page.locator('.bp-step.on[data-focus="plan"]').waitFor();
          await choose('数金柱');
          const pin = model.locator('[data-post="4"]');
          await tap(pin);
          await tap(model.getByRole('button', { name: '斜看', exact: true }));
          await model.locator('.jc-moving').waitFor({ state: 'detached' });
          await model.locator('[data-post="4"][aria-pressed="true"]').waitFor();
          await choose('柱径');
          // 面板先切换内容，等柱径标注随镜头入场后再按坐标点击。
          await model.locator('.hy-tag').filter({ hasText: '厘米' }).waitFor();
          await model.locator('.jc-moving').waitFor({ state: 'detached' });
          await tap(model.locator('.sq-sizes button').last());
          await page.locator('.bp-step.on[data-focus="gold"]').waitFor();
          await choose('斗拱');
          await choose('双下昂');
          const ang = model.locator('.hy-tag').filter({ hasText: '下昂 · 三跳' });
          await ang.waitFor();
          await choose('藻井');
          await choose('数五层');
          await tap(model.getByRole('button', { name: '第三层', exact: true }));
          await model.locator('.sq-tiers button[aria-pressed="true"]').waitFor();
          await choose('斗拱');
          await ang.waitFor();
        } catch (e) {
          fail(where, '三清殿导读：' + String(e).slice(0, 400));
        }
      }
      if (path === 'building-shanhuasi.html' && width === 1280) {
        try {
          // 从屋脊进入中轴图，中途两层沿同一条柔边交接。折返后模型须完整可见。
          await page.locator('.bp-scrolly').evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
          await page.locator('.bp-stage-frame.open:not(.loading) iframe').waitFor({ timeout: 60000 });
          const entry = page.locator('.fg-approach button');
          for (const i of [1, 2]) {
            await tap(entry.nth(i));
            await page.locator('.fg-approach button[aria-pressed="true"]').filter({ hasText: i === 1 ? '转角' : '屋脊' }).waitFor();
          }
          await page.evaluate(() => {
            const a = document.querySelector('.fg-approach + .bp-step').getBoundingClientRect().bottom;
            const b = document.querySelector('.sh-sequence').getBoundingClientRect().top;
            scrollBy({ top: (a + b - innerHeight) / 2, behavior: 'instant' });
          });
          await page.waitForFunction(() => ['.bp-stage-frame.open', '.sh-axis.tracing'].every(sel => {
            const el = document.querySelector(sel);
            return el && getComputedStyle(el).maskImage.includes('linear-gradient');
          }));
          await page.locator('.bp-scrolly').evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
          await page.waitForFunction(() => {
            const frame = getComputedStyle(document.querySelector('.bp-stage-frame.open'));
            return frame.maskImage === 'none' && frame.opacity === '1' && getComputedStyle(document.querySelector('.sh-axis')).opacity === '0';
          });
          // 瓦垄封装后，三幅殿身必须都能解码，且选中的殿、脊线和文字仍同步。
          await scrollPart(page, 0, 0);
          await page.locator('.sh-axis:not([inert]) .sha-pin.active[data-mode="gate"]').waitFor();
          const halls = page.locator('.sha-hall image');
          if (await halls.count() !== 3) fail(where, '中轴三殿矢量图缺失');
          await halls.evaluateAll(images => Promise.all(images.map(el => {
            const image = new Image();
            image.src = el.href.baseVal;
            return image.decode();
          })));
          await tap(page.locator('.sha-pin[data-mode="middle"]'));
          await page.locator('.sha-hall.active[data-mode="middle"] .sha-trace').waitFor();
          // 直达柱网时不需要双殿。只滚半步，即使按钮仍在柱网，已露出的邻层也要进入三维视角。
          await page.goto(base + path + '?guide=compare&part=grids');
          await page.locator('.bp-stage[data-sh="grids"]').waitFor();
          await scrollPart(page, 3, 1.4);
          await page.locator('.sh-duo.roofs.sh-orbit.sh-live').waitFor({ timeout: 60000 });
          await page.goto(base + path + '?guide=compare');
          const card = page.locator('.bp-step.on');
          const duo = page.locator('.sh-layer:not([inert]) .sh-duo');
          const choose = (label) => tap(card.getByRole('button', { name: label, exact: true }));
          await tap(duo.locator('[data-bay="-2"]').first());
          if (await duo.locator('[data-bay="-2"][aria-pressed="true"]').count() !== 2) fail(where, '两座殿没有同步选中开间');
          await page.locator('.sh-live.bays').waitFor({ timeout: 60000 });
          if (await page.locator('.bp-stage-frame iframe').count()) fail(where, '直达两寺对照时加载了隐藏的单殿');
          await duo.press('ArrowLeft');
          const reset = page.locator('.sh-layer:not([inert]) .sh-reset');
          await reset.waitFor();
          let lastIndex = 0;
          const compareStep = async (index) => {
            // 交界处必须能停住，前进和后退都不能自动播到下一个子项。
            await scrollPart(page, 3, (lastIndex + index) / 2);
            const orbit = page.locator('.sh-duo.sh-orbit .sh-facade').first();
            await orbit.waitFor({state: 'attached', timeout: 4000});
            const before = await orbit.evaluate(el => el.style.transform);
            await page.waitForTimeout(220);
            if (!before || before !== await orbit.evaluate(el => el.style.transform, null, {timeout: 2000}))
              fail(where, '两寺对照停手后仍在运镜');
            await scrollPart(page, 3, index);
            await page.locator(`.bp-stage[data-sh="${['bays', 'grids', 'roofs'][index]}"]`).waitFor();
            await page.locator('.sh-duo.sh-orbit').waitFor({state: 'detached'});
            lastIndex = index;
          };
          await compareStep(1);
          await duo.locator('svg').first().waitFor();
          await compareStep(2);
          await page.locator('.sh-live.roofs').waitFor();
          await compareStep(1);
          await compareStep(0);
          await reset.waitFor();
          if (await duo.locator('[data-bay="-2"][aria-pressed="true"]').count() !== 2) fail(where, '滚动往返后丢失开间');
          // 停在实拍与两寺对照之间，上下分区不透叠，只有当前层可以交互。
          const move = (fraction) => page.evaluate((t) => {
            const a = document.querySelector('.bp-step[data-jc="diagonal"]').closest('.sh-sequence').getBoundingClientRect().bottom;
            const b = document.querySelector('.bp-step[data-jc="compare"]').closest('.sh-sequence').getBoundingClientRect().top;
            scrollBy({ top: a + (b - a) * t - innerHeight / 2, behavior: 'instant' });
          }, fraction);
          await move(0.5);
          await page.waitForFunction(() => {
            const photo = document.querySelector('.sh-layer:not([hidden]):has(.sh-photo)');
            const pair = document.querySelector('.sh-comparison:not([hidden])');
            if (!photo || !pair || photo.inert === pair.inert) return false;
            const a = getComputedStyle(photo), b = getComputedStyle(pair);
            const cut = css => Number(css.clipPath.match(/([.\d]+)%/)?.[1]);
            return Number(a.opacity) > .7 && Number(b.opacity) > .99 &&
              Math.abs(cut(a) - 50) < 1 && Math.abs(cut(a) + cut(b) - 100) < .1;
          });
          await move(1);
          await page.locator('.sh-layer:not([inert]) .sh-live.bays').waitFor();
          await choose('看屋顶');
          await page.locator('.sh-live.roofs:not(.sh-orbit)').waitFor();
          // 先转动双殿，再往返三圣殿。保留斜看和开间，交界处隐藏构件引线。
          await choose('数开间');
          await duo.locator('canvas').first().waitFor();
          await page.locator('.sh-duo.sh-orbit').waitFor({state: 'attached'});
          await reset.waitFor();
          await choose('斜栱');
          await choose('斜着出');
          const model = page.frameLocator('.bp-stage-frame iframe');
          const tilt = model.locator('.sh-action button');
          await tilt.filter({ hasText: '斜看构件' }).waitFor({ timeout: 60000 });
          await model.locator('.stage-wrap:not(.hy-crossing) .sh-action button').waitFor();
          await tap(tilt);
          await tilt.filter({ hasText: '俯看方向' }).waitFor();
          await model.locator('.jc-moving').waitFor({state: 'attached'});
          await model.locator('.jc-moving').waitFor({ state: 'detached' });
          // 手动转过的方向和标准复位机位是两件事。往返后应该仍能恢复视角。
          const view = await page.locator('.bp-stage-frame iframe').boundingBox();
          await page.mouse.move(view.x + view.width * .65, view.y + view.height * .48);
          await page.mouse.down();
          await page.mouse.move(view.x + view.width * .71, view.y + view.height * .5, { steps: 6 });
          await page.mouse.up();
          const home = model.locator('.hy-home');
          await home.waitFor();
          await choose('比华严寺');
          await model.locator('.hy-crossing .sh-action').waitFor({ state: 'attached' });
          await reset.waitFor();
          if (await duo.locator('[data-bay="-2"][aria-pressed="true"]').count() !== 2) fail(where, '返回对照丢失开间');
          await choose('斜栱');
          await model.locator('.stage-wrap:not(.hy-crossing) .sh-action button').filter({ hasText: '俯看方向' }).waitFor();
          await tap(home);
          await home.waitFor({ state: 'hidden' });
          await choose('比华严寺');
          await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.sh-layer:not([inert])')).opacity) > .99 &&
            !document.querySelector('.sh-layer:not([inert])').classList.contains('sh-dim'));
          await tap(reset);
          await reset.waitFor({ state: 'hidden' });
          await choose('减柱造');
          await choose('数四缝');
          await model.locator('.hy-tag').filter({ hasText: '内柱 2 根' }).waitFor({ timeout: 60000 });
          await choose('看空位');
          await tap(model.locator('.sh-action button').filter({ hasText: '补上内柱' }));
          // 柱位标注在下一帧按相机投影更新。
          await model.locator('circle.sh-void.fill').first().waitFor();
          if (await model.locator('circle.sh-void.fill').count() !== 8) fail(where, '柱网没有完整显示八根假设柱');
          // 不点子项，按正文顺序往返。卡片、按钮与舞台须同步，不能跳过中间一项。
          await choose('中轴线');
          await choose('天王殿');
          const tour = ['gate', 'middle', 'main', 'rows', 'voids', 'inside', 'locate', 'fan', 'post', 'bays', 'grids', 'roofs'];
          await scrollTour(page, tour, true);
        } catch (e) {
          fail(where, '善化寺导读：' + String(e).slice(0, 400));
        }
      }
      if (path === 'building-shengmudian.html' && width === 1280) {
        try {
          await page.locator('#card .bp-term').filter({ hasText: '廊柱' }).first().click();
          await page.locator('.bp-term-foot button').click();
          await page.locator('.bp-stage-frame.open:not(.loading)').waitFor({ timeout: 60000 });
          const card = page.locator('.bp-step.on');
          const model = page.frameLocator('.bp-stage-frame.open iframe');
          const home = model.locator('.jc-home');
          const ao = await model.locator('body').evaluate(() => performance.getEntriesByType('resource')
            .filter(entry => entry.name.endsWith('.ao')).map(entry => entry.name.split('/').pop()));
          if (!ao.includes('shengmudian-guide.ao') || ao.includes('shengmudian.ao')) fail(where, '圣母殿没有使用预计算导读包');
          await tap(model.locator('button.jc-pin').filter({ hasText: '童柱' }));
          await model.locator('.jc-pin.selected').filter({ hasText: '童柱' }).waitFor();
          if (await home.isVisible()) fail(where, '默认视角不应显示恢复按钮');
          const box = await model.locator('.jc-art').boundingBox();
          await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.55);
          await page.mouse.down();
          await page.mouse.move(box.x + box.width * 0.73, box.y + box.height * 0.55, { steps: 5 });
          await page.mouse.up();
          await tap(home.filter({ hasText: '恢复视角' }));
          await home.waitFor({ state: 'hidden' });
          await card.locator('.jc-bar [aria-pressed="true"]').filter({ hasText: '童柱' }).waitFor();
          await tap(card.getByRole('button', { name: '下昂', exact: true }));
          await tap(model.locator('button.jc-pin').filter({ hasText: '补间铺作' }));
          await model.getByText('昂尾挑起', { exact: true }).waitFor();
          await tap(card.getByRole('button', { name: '对照实拍' }));
          await page.locator('.fg-tabs [aria-pressed="true"]').filter({ hasText: '补间下昂' }).waitFor();
          await page.locator('.fg-diagram img').evaluate(img => img.decode());
          await tap(page.locator('.fg-zoom'));
          await page.locator('.lightbox').waitFor();
          await page.keyboard.press('Escape');
          await page.locator('.fg-tabs [aria-pressed="true"]').filter({ hasText: '补间下昂' }).waitFor();
          await tap(page.locator('.fg-read'));
          await tap(card.getByRole('button', { name: '减柱', exact: true }));
          const seat = model.locator('circle[data-area="inner"][data-pin="D4"]');
          await tap(seat);
          await card.locator('.jc-bar [aria-pressed="true"]').filter({ hasText: '殿内' }).waitFor();
          if (await model.locator('circle.vacant').count() !== 12) fail(where, '圣母殿柱网应标 12 处空位');
          await tap(model.getByRole('button', { name: '斜看', exact: true }));
          await model.locator('.jc-angles [aria-pressed="true"]').filter({ hasText: '斜看' }).waitFor();
          await seat.waitFor();
          if (await seat.getAttribute('aria-pressed') !== 'true') fail(where, '斜看时丢失所选柱位');
          await tap(card.locator('.fg-share-btn'));
          const url = new URL(await page.locator('.fg-link input').inputValue());
          if (url.searchParams.get('guide') !== 'columns' || url.searchParams.get('part') !== 'inner') fail(where, '分享链接丢失减柱分组');
          if (url.searchParams.get('seat') !== 'D4') fail(where, '分享链接丢失具体柱位');
          await page.keyboard.press('Escape');
          await tap(card.getByRole('button', { name: '前廊', exact: true }));
          await model.locator('.jc-pin.selected').filter({ hasText: '童柱' }).waitFor();
          await tap(card.getByRole('button', { name: '减柱', exact: true }));
          await model.locator('circle[data-pin="D4"][aria-pressed="true"]').waitFor();
        } catch (e) {
          fail(where, '晋祠圣母殿导读：' + String(e).slice(0, 400));
        }
      }
      if (path === 'building-nanchan.html' && width === 375) {
        try {
          const term = page.locator('#key-grade .bp-term').filter({ hasText: '五铺作' });
          await term.click();
          await page.locator('.bp-term-foot button').click();
          const current = page.locator('.bp-step.on');
          const model = page.frameLocator('.bp-stage-frame.open iframe');
          await page.locator('.bp-stage-frame.open:not(.loading)').waitFor({ timeout: 60000 });
          await tap(model.locator('.fg-player [data-k="2"]'));
          await model.locator('.nc-jump-note').filter({ hasText: '第二跳' }).waitFor();
          if (await model.locator('.fg-player [aria-pressed]').count() !== 2) fail(where, '南禅寺应有两跳');
          await tap(current.getByRole('button', { name: '对照实拍' }));
          await page.locator('.fg-tabs [aria-pressed="true"]').filter({ hasText: '第二跳' }).waitFor();
          await tap(page.locator('.fg-zoom'));
          await page.locator('.lightbox').waitFor();
          await page.keyboard.press('Escape');
          await page.locator('.fg-study[open] .fg-tabs [aria-pressed="true"]').filter({ hasText: '第二跳' }).waitFor();
          await tap(page.locator('.fg-print [data-mark="1"]'));
          await tap(page.locator('.fg-read'));
          await model.locator('.nc-jump-note').filter({ hasText: '第一跳' }).waitFor();
          // 从实拍回到第一跳，再主动选第二跳，确认往返梁架不会重置到第一跳。
          await tap(model.locator('.fg-player [data-k="2"]'));
          await model.locator('.fg-player [data-k="2"][aria-pressed="true"]').waitFor();
          await tap(current.getByRole('button', { name: '梁架', exact: true }));
          await tap(current.getByRole('button', { name: '四椽栿', exact: true }));
          await current.locator('.nc-parts [aria-pressed="true"]').filter({ hasText: '四椽栿' }).waitFor();
          await tap(current.getByRole('button', { name: '数两跳', exact: true }));
          await model.locator('.fg-player [data-k="2"][aria-pressed="true"]').waitFor();
          await tap(current.getByRole('button', { name: '梁架', exact: true }));
          await tap(current.getByRole('button', { name: '叉手', exact: true }));
          await model.locator('.nc-jump-line').waitFor({ state: 'hidden' });
          await tap(current.getByRole('button', { name: '对照实拍' }));
          await tap(page.locator('.fg-tabs').getByText('平梁', { exact: true }));
          await page.locator('.fg-diagram img').evaluate(img => img.decode());
          await tap(page.locator('.fg-read'));
          await model.locator('.nc-tag span').filter({ hasText: '平梁' }).waitFor();
          await tap(current.locator('.fg-share-btn'));
          const link = new URL(await page.locator('.fg-link input').inputValue());
          if (link.searchParams.get('guide') !== 'braces' || link.searchParams.get('part') !== 'pingliang') fail(where, '分享链接丢失平梁定位');
          await page.keyboard.press('Escape');
          await tap(current.locator('.fg-back'));
          await page.locator('.bp-term-dialog[open] .bp-term-top b').filter({ hasText: '五铺作' }).waitFor();
        } catch (e) {
          fail(where, `南禅寺导读：${String(e).slice(0, 400)}`);
        }
      }
      if (path === 'building-foguang.html' && width === 375) {
        // 从名片直达第 3 条，验证跨屏跳读、读图、实拍和原有滚动讲解仍指向同一处。
        try {
          const term = (word) => page.locator('#card .bp-term').filter({ hasText: word });
          await term('面阔').click();
          await page.locator('.bp-term-note img').evaluate((img) => img.decode());
          await term('斗拱').click();
          await page.locator('.bp-term-foot button').click();
          const current = page.locator('.bp-step.on');
          await current.locator('[aria-pressed="true"]').filter({ hasText: '数四跳' }).waitFor();
          await page.locator('.bp-stage-frame.open:not(.loading)').waitFor({ timeout: 60000 });
          const model = page.frameLocator('.bp-stage-frame.open iframe');
          await model.locator('.nc-jump-note').filter({ hasText: '华栱' }).waitFor();
          await model.locator('.nc-jump-line path[d]').first().waitFor();
          await tap(model.locator('.fg-player [data-k="3"]'));
          await model.locator('.nc-jump-note').filter({ hasText: '第三跳' }).waitFor();
          await tap(current.getByRole('button', { name: '对照实拍' }));
          await page.locator('.fg-study .fg-diagram img').evaluate(img => img.decode());
          await page.locator('.fg-tabs [data-mark="2"][aria-pressed="true"]').waitFor();
          await tap(page.locator('.fg-toggle'));
          await page.locator('.fg-study.fg-raw').waitFor();
          await tap(page.locator('.fg-tabs [data-mark="1"]'));
          await tap(page.locator('.fg-zoom'));
          await page.locator('.lightbox').waitFor();
          await page.keyboard.press('Escape');
          await page.locator('.fg-study[open].fg-raw .fg-tabs [data-mark="1"][aria-pressed="true"]').waitFor();
          await tap(page.locator('.fg-read'));
          await model.locator('.nc-jump-note').filter({ hasText: '第一跳' }).waitFor();
          await tap(current.locator('.fg-share-btn'));
          const link = new URL(await page.locator('.fg-link input').inputValue());
          if (link.searchParams.get('guide') !== 'jumps' || link.searchParams.get('jump') !== '1') fail(where, '分享链接没有保留跳数');
          await page.keyboard.press('Escape');
          await tap(current.getByRole('button', { name: '梁架', exact: true }));
          await current.locator('[aria-pressed="true"]').filter({ hasText: '梁架' }).waitFor();
          await model.locator('.nc-jump-line').waitFor({ state: 'hidden' });
          await tap(current.locator('.fg-back'));
          await page.locator('#card .bp-term.fg-returned[aria-expanded="true"]').filter({ hasText: '斗拱' }).waitFor();
          await page.keyboard.press('Escape');
          const point = page.locator('.bp-plan .mk[data-n="6"]');
          await point.focus();
          await page.keyboard.press('Enter');
          await page.locator('#spot-6.on .n[aria-pressed="true"]').waitFor();
          await page.locator('.bp-toc a[href="#onsite"][aria-current]').waitFor();
          await page.keyboard.press('Escape');
          await page.locator('.bp-plan .mk[data-n="6"][aria-pressed="false"]').waitFor();
        } catch (e) {
          fail(where, `释义与模型导读：${String(e).slice(0, 400)}`);
        }
      }
      // 320 × 568 的阅读区最紧。用真实模型和标注边界检查，不能只看页面有没有横向溢出。
      const shortGuide = {
        'building-foguang.html': 'bays',
        'building-nanchan.html': 'bays',
        'building-muta.html': 'height',
        'building-huayansi.html': 'brackets&part=second',
        'building-jiwangmiao.html': 'ends&part=head',
      }[path];
      if (width === 320 && shortGuide) {
        try {
          await page.setViewportSize({ width, height: 568 });
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await page.goto(base + path + '?guide=' + shortGuide);
          const frame = page.frameLocator('.bp-stage-frame.open:not([hidden]) iframe');
          const selector = shortGuide === 'height' || shortGuide === 'bays' ? '.g-dim-label' : '.hy-tag.hot';
          await frame.locator(selector).first().waitFor({ timeout: 45000 });
          await page.evaluate(() => document.fonts.ready);
          const issue = await page.evaluate(async (selector) => {
            const card = document.querySelector('.bp-step.on');
            const iframe = document.querySelector('.bp-stage-frame.open:not([hidden]) iframe');
            const doc = iframe.contentDocument;
            await doc.fonts.ready;
            const offset = iframe.getBoundingClientRect();
            const prec = document.querySelector('.bp-stage-prec').getBoundingClientRect();
            const bar = doc.querySelector('.hy-angles')?.getBoundingClientRect();
            const overlaps = (r, s) => r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top;
            for (let i = 0; i < 12; i++) {
              await new Promise(requestAnimationFrame);
              if (card.getBoundingClientRect().bottom > innerHeight + 1) return '讲解卡片底部出画';
              for (const el of doc.querySelectorAll(selector)) {
                const r = el.getBoundingClientRect();
                if (!r.width || getComputedStyle(el).visibility === 'hidden') return '标注消失：' + el.textContent;
                if (bar && overlaps(r, bar)) return '标注与视角条重叠：' + el.textContent;
                if (overlaps(new DOMRect(r.x + offset.x, r.y + offset.y, r.width, r.height), prec))
                  return '标注与精度签重叠：' + el.textContent;
              }
            }
          }, selector);
          if (issue) fail(where, issue);
        } catch (e) {
          fail(where, '短屏导读：' + String(e).slice(0, 300));
        }
      }
      for (const e of errors) fail(where, `控制台报错 ${e.slice(0, 200)}`);
      await ctx.close();
    }
  }

  // npm run smoke -- exploration。同一个浏览器分别记录阅读章节、参观标记和现场看点。
  if (pick('exploration')) {
    const where = '我的探索和现场模式';
    const page = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const errors = [];
    watch(page, errors);
    try {
      await page.goto(base + 'buildings.html');
      const want = page.locator('.bl-grid [data-id="foguang"] [data-visit="want"]');
      await want.click();
      if (await want.getAttribute('aria-pressed') !== 'true') fail(where, '图录未标记想去');
      await page.goto(base + 'building-foguang.html#stories');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('guanjin-reading'))?.[0]?.chapter === 'stories');

      await page.goto(base + 'building-foguang.html?field=1');
      const point = k => page.locator(`.fd-dots [data-k="${k}"][aria-current="step"]`);
      await point(0).waitFor();
      await page.click('.fd-seen');
      await point(1).waitFor();
      await page.click('.fd-locate');
      await page.locator('.fd-large-map .mk.on[data-n="2"]').waitFor();
      await page.keyboard.press('Escape');
      await page.click('.fd-photo-open');
      await page.locator('.lightbox').waitFor();
      await page.goBack();
      await page.locator('.lightbox').waitFor({ state: 'detached' });
      await point(1).waitFor();
      if (new URL(page.url()).searchParams.get('field') !== '2') fail(where, '大图返回时丢失看点');
      await page.reload();
      await point(1).waitFor();
      await page.locator('.fd-dots .seen[data-k="0"]').waitFor({ state: 'attached' });

      await page.goto(base + 'buildings.html#records');
      await page.locator('.ex-drawer[open] a[href$="building-foguang.html#stories"]').waitFor();
      await page.click('.ex-foot button');
      await page.click('.ex-foot button');
      await page.locator('.ex-body li').waitFor({ state: 'detached' });
      await page.keyboard.press('Escape');
      if (await want.getAttribute('aria-pressed') !== 'true') fail(where, '清空阅读记录影响了参观标记');
    } catch (e) {
      fail(where, String(e).slice(0, 400));
    } finally {
      for (const e of errors) fail(where, e.slice(0, 200));
      await page.close();
    }
  }

  // npm run smoke -- journey。路线中的阅读位置要能回到地图，独立页的构件选择要能跨视角。
  if (pick('journey')) {
    const where = '路线、接着读和逐层拆看';
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const errors = [];
    watch(page, errors);
    try {
      const station = (id) => page.locator(`#routes [aria-current="step"][data-goto="${id}"]`);
      const nanchan = '1-0079-3-032', foguang = '1-0080-3-033';
      await page.goto(base + '?region=晋北&stop=' + nanchan);
      await station(nanchan).press('ArrowRight');
      await station(foguang).press('ArrowLeft');
      await station(nanchan).waitFor();
      await page.click('.rt-open');
      await page.click('.bp-toc > a[href="#stories"]');
      await page.click('.rc-card:visible[href*="building-foguang.html"][href$="#stories"]');
      await page.waitForURL(url => url.pathname.endsWith('/building-foguang.html') && url.hash === '#stories');
      await page.click('.rc-map');
      await station(foguang).waitFor();
      if (new URL(page.url()).searchParams.get('stop') !== foguang) fail(where, '回到地图时网址未同步当前站');
      await page.click('.rt-all');
      if (new URL(page.url()).searchParams.has('stop')) fail(where, '看全线后仍有站点参数');

      await page.goto(base + 'foguang.html?look=museum&layers=铺作');
      const part = page.locator('.lg-parts [data-part-key="huagong"]');
      await part.click();
      await page.click('[data-view="front"]');
      if (await part.getAttribute('aria-pressed') !== 'true') fail(where, '切换正面后华栱未选中');
      await page.click('.nc-apart button');
      await page.waitForFunction(() => document.querySelector('.lg-guide').hidden && +document.querySelector('#explode').value === 0);
      await page.click('.lg-toggle');
      await page.locator('.lg-track [aria-current]').press('ArrowRight');
      await page.locator('.lg-track button:nth-of-type(2)[aria-current="step"]').waitFor();
      await page.click('.lg-toggle');
      await page.locator('.lg-guide').waitFor({ state: 'hidden' });
      console.log('路线往返、同章节阅读和逐层拆看检查完成');
    } catch (e) {
      fail(where, String(e).slice(0, 400));
    } finally {
      for (const e of errors) fail(where, e.slice(0, 200));
      await page.close();
    }
  }

  // npm run smoke -- learning。检查四页之间的状态交接，不靠模型或动画的固定耗时。
  if (pick('learning')) {
    const where = '古建入门、年代专题、模型和对比';
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const errors = [];
    watch(page, errors);
    page.setDefaultTimeout(30000);
    try {
      await page.goto(base + 'intro.html#count-box');
      await page.click('.in-count-side .in-segments button:last-child');
      const frame = page.frameLocator('#count-box iframe');
      for (let k = 1; k <= 4; k++) {
        await frame.locator(`[data-k="${k}"]`).click();
        await frame.locator(`[data-k="${k}"][aria-pressed="true"]`).waitFor();
        await frame.locator('.nc-jump-line').waitFor({ state: 'visible' });
      }
      await page.click('.in-walk [data-next]');
      await page.waitForSelector('#in-explode:enabled', { state: 'attached' });
      for (let i = 1; i <= 9; i++) {
        await page.locator('.in-walk span').filter({ hasText: `${i} / 9` }).waitFor();
        await page.click('.in-walk [data-next]');
      }
      await page.locator('.in-walk span').filter({ hasText: '整座' }).waitFor();
      console.log('窄屏数四跳、九层步进及回到整座通过');

      await page.setViewportSize({ width: 1119, height: 688 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(base + 'topic.html');
      await page.waitForSelector('.tp-journey.tp-pinned');
      for (const [at, name] of [[0.5, '宋'], [0.9, '清'], [0.1, '唐']]) {
        await page.evaluate(fraction => {
          const area = document.querySelector('.tp-journey');
          const pic = area.querySelector('.tp-open');
          const top = area.getBoundingClientRect().top - parseFloat(getComputedStyle(pic).top);
          scrollBy({ top: top + fraction * (area.offsetHeight - pic.offsetHeight), behavior: 'instant' });
        }, at);
        await page.waitForFunction(era => document.querySelector('.tp-open [data-name]').textContent === era, name);
      }
      await page.click('.tp-vals [data-part=jumps]');
      await page.click('.tp-open a[href="#era-table"]');
      await page.waitForSelector('#era-table[open] .tp-track');
      console.log('时代剖面正反向滚动与尺寸表联动通过');

      await page.goto(base + 'models.html?m=foguang');
      await page.waitForSelector('.md-frame.on');
      await page.click('[data-angle=top]');
      await page.click('.md-row [data-id=nanchan]');
      await page.waitForSelector('.md-frame.on[src*="nanchan"]');
      await page.waitForSelector('[data-angle=top][aria-pressed=true]');
      await page.click('#to-compare');
      const divider = page.locator('.cs-stack input');
      // 剪影生成前滑块已在 DOM 里但不可聚焦，此时按键会落到 body。
      await divider.waitFor({ state: 'visible' });
      await divider.press('ArrowRight');
      await page.waitForURL(url => url.searchParams.get('cut') === '51');
      await page.reload();
      await divider.waitFor();
      const pair = await page.locator('.cs-titles select').evaluateAll(items => items.map(el => el.value));
      if (pair.join(',') !== 'foguang,nanchan' || await divider.inputValue() !== '51') fail(where, '对比对象或分界位置未恢复');
      await page.click('[data-look="3d"]');
      await page.waitForSelector('.cmp-3d-tag');
      await page.click('[data-side=side]');
      await page.click('[data-side=front]');
      await page.click('[data-look=flat]');
      await divider.waitFor();
      if (await divider.inputValue() !== '51') fail(where, '切回剪影时丢失分界位置');
      await page.click('#save-comparison');
      await page.waitForFunction(() => document.querySelector('.share-dialog img')?.naturalWidth === 1080);
      console.log('换座、拉线对照、刷新、三维切换与对比图生成检查完成');
    } catch (e) {
      fail(where, String(e).slice(0, 400));
    } finally {
      for (const e of errors) fail(where, e.slice(0, 200));
      await page.close();
    }
  }

  // npm run smoke -- motion。快速跨两站并立即折返，验证实际相机和卡片一起回到原处。
  if (pick('motion')) {
    const guides = {
      foguang: 'bays', nanchan: 'bays', muta: 'levels', shengmudian: 'porch',
      huayansi: 'columns', shanhuasi: 'columns', yonglegong: 'columns', jiwangmiao: 'frame',
    };
    for (const [id, guide] of Object.entries(guides)) {
      const where = `building-${id}.html?guide=${guide}`;
      console.log('快速折返', where);
      const page = await browser.newPage({ viewport: {width: 1119, height: 688}, reducedMotion: 'no-preference' });
      const errors = [];
      watch(page, errors);
      try {
        await page.goto(base + where, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.bp-stage-frame.open:not(.loading):not([hidden]) iframe', {timeout: 45000});
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(async () => {
          const frame = document.querySelector('.bp-stage-frame.open:not([hidden]) iframe');
          const { camera, controls } = frame.contentWindow[frame.parentElement.dataset.model];
          const pose = () => [...camera.position, ...controls.target, camera.fov].map(x => x.toFixed(3)).join();
          const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
          await wait(900);
          const home = pose();
          const card = document.querySelector('.bp-step.on');
          const part = card.dataset.focus;
          const rail = card.closest('.sh-sequence');
          const start = scrollY;
          const move = top => scrollTo({top, behavior: 'instant'});
          const next = rail ? start + rail.offsetHeight - card.offsetHeight
            : start + card.nextElementSibling.nextElementSibling.getBoundingClientRect().top
              + card.nextElementSibling.nextElementSibling.offsetHeight / 2 - innerHeight / 2;
          const modelId = frame.parentElement.dataset.model;
          if (['huayandian', 'shengmudian', 'foguang', 'nanchan', 'muta'].includes(modelId)) {
            // 两座唐殿从开间跨到下一卡，木塔只走第一明层到第一暗层。
            const a = rail ? start : start + card.getBoundingClientRect().bottom - innerHeight / 2;
            const b = rail ? start + (next - start) / (modelId === 'muta' ? 8 : 2)
              : start + card.nextElementSibling.getBoundingClientRect().top - innerHeight / 2;
            const samples = [];
            for (const k of [.4, .54, .4]) {
              move(a + (b - a) * k);
              await wait(150);
              const still = pose();
              await wait(300);
              if (pose() !== still) throw new Error('停手后镜头仍在移动');
              samples.push(still);
            }
            if (samples[0] === home || samples[0] === samples[1] || samples[0] !== samples[2])
              throw new Error('子项中途没有按滚动位置取景或未原路返回');
          }
          move(next);
          // 等真实镜头开始走，避免把机器编译着色器的时间算作响应延迟。
          const until = performance.now() + 3000;
          while (pose() === home && performance.now() < until) await new Promise(requestAnimationFrame);
          if (pose() === home) throw new Error('相机没有离开起点');
          move((start + next) / 2);
          await wait(45);
          move(start);
          await wait(1200);
          if (!card.classList.contains('on') || part !== card.dataset.focus || pose() !== home)
            throw new Error('折返后卡片、子项或相机没有复位');
          if (modelId === 'foguang' || modelId === 'nanchan') {
            const jump = document.querySelector('.bp-step.fg-jumps');
            const track = jump.closest('.sh-sequence');
            const n = modelId === 'foguang' ? 4 : 2;
            const step = (track.offsetHeight - jump.offsetHeight) / (n - 1);
            const first = scrollY + track.getBoundingClientRect().top + jump.offsetHeight / 2 - innerHeight / 2;
            const stops = new Map();
            for (const i of [...Array.from({length:n}, (_,k) => k), n - 2, 0]) {
              move(first + step * i);
              await wait(240);
              const label = frame.contentDocument.querySelector('.fg-player [aria-pressed=true]');
              if (jump.dataset.focus !== String(i + 1) || label?.dataset.k !== jump.dataset.focus)
                throw new Error('逐跳滚动与模型高亮不一致，第' + (i + 1) + '跳');
              if (stops.has(i) && stops.get(i) !== pose()) throw new Error('逐跳回滚时机位变化');
              stops.set(i, pose());
            }
            if (new Set(stops.values()).size !== n) throw new Error('连续出跳时机位没有跟随构件');
          }
        });
      } catch (e) {
        fail(where, String(e).slice(0, 250));
      } finally {
        for (const e of errors) fail(where, e.slice(0, 200));
        await page.close();
      }
    }
  }
  // ---------- 3：模型页读得出来 ----------
  for (const id of MODELS.filter(pick)) {
    const where = `${id}.html?bare`;
    console.log(where);
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    const page = await ctx.newPage();
    const errors = [];
    watch(page, errors);
    await page.goto(base + 'buildings.html');
    const t0 = Date.now();
    const ready = await page.evaluate(
      (src) =>
        new Promise((resolve) => {
          const f = document.createElement('iframe');
          f.style.cssText = 'position:fixed;inset:0;width:1000px;height:700px;border:0';
          window.addEventListener('message', (e) => e.source === f.contentWindow && e.data?.type === 'model-ready' && resolve(e.data));
          setTimeout(() => resolve(null), 90000);
          f.src = src;
          document.body.append(f);
        }),
      `./${id}.html?bare&nohint`,
    );
    if (!ready) fail(where, '90 秒内没有发出 model-ready');
    // 剪影写在页面 HTML 里（scripts/catalog.mjs 的 shapeWait），漏了等模型时就是一片空
    else if (!(await page.frameLocator(`iframe[src*="${id}.html"]`).locator('.stage-wrap > .shape-wait').count())) fail(where, '缺等模型时的剪影');
    // 先用缩小的贴图露出来，再在后台换成大的（src/model/viewer.ts 的 sharpen）
    else if (!(await page.frameLocator(`iframe[src*="${id}.html"]`).locator('html[data-photos="full"]').waitFor({ state: 'attached', timeout: 30000 }).then(() => true, () => false))) fail(where, '30 秒内没换上大贴图');
    else console.log(`  ✓ model-ready（${((Date.now() - t0) / 1000).toFixed(1)} 秒，${ready.precision ?? '未写精度'}）`);
    for (const e of errors) fail(where, `控制台报错 ${e.slice(0, 200)}`);
    await ctx.close();
  }

  // ---------- 3.5：模型总页九座挨个换一遍，台上始终只有一座 ----------
  if (pick('models.html')) {
    console.log('models.html 换座');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errors = [];
    watch(page, errors);
    await page.goto(base + 'models.html?m=' + MODELS[0]);
    for (const id of [...MODELS.slice(1), MODELS[0]]) {
      await page.click(`.md-row a[data-id="${id}"]`);
      const ok = await page.waitForFunction((want) => {
        const f = document.querySelectorAll('.md-frame');
        return f.length === 1 && f[0].classList.contains('on') && f[0].getAttribute('src').includes(want);
      }, `/${id}.html`, { timeout: 60000 }).catch(() => null);
      if (!ok) fail('models.html', `换到 ${id} 后 60 秒没显出来`);
      // 模型放大后碰到字，字才淡出；刚打开时不该碰到
      await page.waitForTimeout(400);
      if (await page.locator('.md-off').count()) fail('models.html', `${id} 刚打开就压到名字或尺寸`);
    }
    // 点进单独的模型页：还在纸色展台上；换一座也是
    await page.click('#to-model');
    await page.waitForFunction(() => window.__guanjinFrame, null, { timeout: 60000 }).catch(() => fail('models.html', '点“看构件和尺寸”后模型没出来'));
    const onStand = () => page.evaluate(() => document.documentElement.classList.contains('on-stand') && document.querySelector('[data-light="museum"]')?.getAttribute('aria-checked') === 'true');
    if (!(await onStand())) fail('models.html', '点进模型页后不是纸色展台');
    await page.click('.nc-switch > button');
    await page.click(`.nc-switch a[href*="${MODELS[1]}.html"]`);
    await page.waitForURL(new RegExp(`${MODELS[1]}\\.html`));
    await page.waitForFunction(() => window.__guanjinFrame, null, { timeout: 60000 }).catch(() => fail('models.html', '换一座后模型没出来'));
    if (!(await onStand())) fail('models.html', '换一座后不是纸色展台');
    for (const e of errors) fail('models.html 换座', `控制台报错 ${e.slice(0, 200)}`);
    await ctx.close();
  }

  // ---------- 3.6：单独的模型页，“拆开”的滑轨和操作提示不压着台基 ----------
  // 够宽时滑轨竖在右边，窄了、手机上横在底下。木塔最高，最容易被压到
  if (pick('models.html') || pick('muta')) {
    console.log('muta.html 滑轨和台基');
    for (const [w, h, rail] of [[1440, 900, true], [1024, 768, true], [900, 700, false], [390, 844, false]]) {
      const where = `muta.html ${w}×${h}`;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      const errors = [];
      watch(page, errors);
      await page.goto(base + 'muta.html');
      if (!(await page.waitForFunction(() => window.__guanjinFrame, null, { timeout: 60000 }).catch(() => null))) fail(where, '60 秒内模型没出来');
      else {
        const r = await page.evaluate(() => {
          const s = document.querySelector('#stage').getBoundingClientRect();
          const f = window.__guanjinFrame();
          const m = { l: s.left + ((f.x0 + 1) / 2) * s.width, r: s.left + ((f.x1 + 1) / 2) * s.width, b: s.top + ((1 - f.y0) / 2) * s.height };
          const over = ['.nc-apart', '.nc-hint'].filter((q) => {
            const b = document.querySelector(q).getBoundingClientRect();
            return b.top < m.b - 2 && b.left < m.r && b.right > m.l;
          });
          return { over, rail: document.querySelector('.stage-wrap').classList.contains('rail') };
        });
        if (w === 1440 && !(await page.locator('.nc-draw:not(.compact) .nc-draw-art').waitFor({ state: 'attached', timeout: 20000 }).then(() => true, () => false))) {
          fail(where, '独立模型页缺分层线稿');
        }
        if (r.over.length) fail(where, `${r.over.join('、')} 压着台基`);
        if (r.rail !== rail) fail(where, rail ? '滑轨没有竖到右边' : '滑轨该横在底下');
      }
      for (const e of errors) fail(where, `控制台报错 ${e.slice(0, 200)}`);
      await ctx.close();
    }
  }

  // ---------- 4：打不开 3D 的浏览器 ----------
  // 关掉 WebGL 打开几页：要看得到说明，不能一直停在“正在读入”
  if (pick('no3d')) {
    const plain = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-3d-apis'] });
    try {
      const cases = [
        ['foguang.html', '.no3d', null],
        ['roof.html', '.no3d', null],
        ['compare.html', '.cmp-wait', null],
        ['models.html', '.md-frame.on', '.no3d'],
        ['index.html?map', '#map-hint', '平面示意图'],
        ['building.html?id=foguang', '.bp-scrolly iframe', '.no3d'],
        ['building-jiwangmiao.html?guide=frame', '.bp-scrolly iframe', '.no3d'],
        ['building-yonglegong.html?guide=columns', '.bp-scrolly iframe', '.no3d'],
        ['building-shanhuasi.html?guide=columns', '.bp-scrolly iframe', '.no3d'],
        ['building-huayansi.html?guide=columns', '.bp-stage-frame:not([hidden]) iframe', '.no3d'],
        ['building-shengmudian.html?guide=columns', '.bp-scrolly iframe', '.no3d'],
        ['building.html?id=foguang', '.bp-scale-stage', '打不开 3D'],
      ];
      // 每页都会启动独立渲染进程，避免同时打开所有模型页挤占资源，误报降级超时。
      const checkFallback = async ([path, sel, want]) => {
        const where = `${path} 没有 3D`;
        const page = await plain.newPage({ viewport: { width: 1280, height: 900 } });
        await page.goto(base + path, { waitUntil: 'load', timeout: 60000 });
        try {
          const el = page.locator(sel).first();
          if (path.startsWith('building')) await page.locator(sel.startsWith('.bp-scrolly') ? '.bp-scrolly' : sel).first().scrollIntoViewIfNeeded();
          if (want === '.no3d') {
            await el.contentFrame().locator('.no3d').waitFor({ timeout: 20000 });
            await page.waitForFunction(() => !document.querySelector('.bp-stage-frame.open.loading'), null, { timeout: 2000 });
            if (path.startsWith('building-shengmudian') || path.startsWith('building-huayansi')) {
              await page.locator('[data-jc="columns"] .jc-summary').waitFor();
              if (await page.locator('.jc-instruction:visible, .jc-bar:visible').count()) fail(where, '无模型时仍有模型操作提示');
            }
          } else await (want || sel !== '.no3d' ? el.filter({ hasText: want ?? '打不开 3D' }) : el).waitFor({ timeout: 20000 });
          console.log(`${where}\n  ✓ 有说明`);
        } catch (e) {
          fail(where, `没有看到说明（${sel}）：${String(e).split('\n')[0]}`);
        }
        await page.close();
      };
      for (let i = 0; i < cases.length; i += 2) await Promise.all(cases.slice(i, i + 2).map(checkFallback));
    } finally {
      await plain.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

console.log(failures.length ? `\n有 ${failures.length} 处问题：\n${failures.map((f) => '- ' + f).join('\n')}` : '\n全部通过。');
process.exit(failures.length ? 1 : 0);
