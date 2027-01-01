// 画面检查（2026-12-16，外部评估 14.3 末尾“关键帧截图回归、标题和标签碰撞检查、模型投影边界检查”）。
// 冒烟测试（smoke.mjs）只查报错、溢出和模型读不读得出来；这里查“看起来对不对”里能自动量的几样：
//   1. 封面：六个关键画面（起点、经过晋祠、镜头拉高、定格、聚焦一座、进地图）各截一张，
//      量建筑图和名字签有没有压到标题、印章、按钮、跳过、页头；定格后名字签之间有没有互相压；
//      定格后连着量十次，名字签有没有在相邻两次之间跳位置（§3.5“标签在相邻帧之间不对调位置”）；
//      进地图后地图上的名字有没有互相压、压到工具条和提示。电脑、手机、减少动效几种窗口各走一遍。
//   2. 模型：九座模型在独立页、窄框、名片小窗三种大小下，正面、斜看、俯瞰和拆开一半各量一次，
//      用眼前的相机把看得见的构件投到画面上（viewer.ts 的 __guanjinFrame），出了画面、压到视角条下面算失败，
//      占画面不到三成算提醒（太小）。
//   3. 截图对比：几个不会自己动的画面（减少动效的封面、模型正面、建筑页头图）和上一次跑的结果逐像素比，
//      变了多少写进报告；变了不算失败（改版式本来就会变），由人看报告判断。
// 截图和报告在 .visual/（不进仓库）：latest/ 是这一次，prev/ 是上一次，report.html 并排放着看。
// 用法：先 npm run build，再 npm run visual。只跑一部分：npm run visual -- cover / models / diff（可几项）、
// 或加模型名只量这几座：npm run visual -- models foguang muta。
// 自检（检查本身灵不灵）：VISUAL_SELFTEST=1 npm run visual -- cover，定格那一帧应当报出压字和互压
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '.visual');
const args = process.argv.slice(2);
const parts = ['cover', 'models', 'diff'].filter((k) => args.includes(k));
const run = (k) => !parts.length || parts.includes(k);
const MODELS = ['nanchan', 'foguang', 'shengmudian', 'muta', 'bojia', 'huayandian', 'shanhuadian', 'sanqing', 'jiwang'];
const onlyModels = args.filter((a) => MODELS.includes(a));
const PORT = 4180;
const JINCI = '1-0085-3-038'; // 晋祠

// 上一次的挪到 prev/
if (existsSync(join(OUT, 'latest'))) {
  rmSync(join(OUT, 'prev'), { recursive: true, force: true });
  renameSync(join(OUT, 'latest'), join(OUT, 'prev'));
}
mkdirSync(join(OUT, 'latest'), { recursive: true });
const shots = []; // { file, title, group }
const failures = [];
const notes = [];
const fail = (where, what) => {
  failures.push(`${where}：${what}`);
  console.log(`  ✗ ${what}`);
};
const note = (where, what) => {
  notes.push(`${where}：${what}`);
  console.log(`  · ${what}`);
};

const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
const base = `http://localhost:${PORT}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });

async function shot(page, name, title, group) {
  const file = `${name}.png`;
  await page.screenshot({ path: join(OUT, 'latest', file) });
  shots.push({ file, title, group });
}

function watch(page, where) {
  page.on('pageerror', (e) => fail(where, `脚本异常 ${String(e).slice(0, 160)}`));
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && fail(where, `控制台报错 ${m.text().slice(0, 160)}`));
}

// ---------- 1. 封面 ----------
/** 在页面里量：建筑图、名字签压到哪些不该压的地方；名字签之间互相压了多少 */
const measureCover = (opts) =>
  ((o) => {
    const vis = (el, sized = true) => {
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false;
      if (!sized) return true;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      // 只给读屏的隐藏文字（手机上的竖排“观晋”）：外层缩成 1 像素、溢出藏起，里面的字仍报原来的尺寸
      for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
        const b = e.getBoundingClientRect();
        if (b.width <= 1 && b.height <= 1 && getComputedStyle(e).overflow !== 'visible') return false;
      }
      return true;
    };
    const rect = (el) => el.getBoundingClientRect();
    const hit = (a, b, pad = 0) => Math.max(0, Math.min(a.right, b.right) + pad - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) + pad - Math.max(a.top, b.top));
    // 叠起来的透明度：图签本身淡到几乎看不见（veiled）就不算压
    const alpha = (el) => {
      let a = 1;
      for (let e = el; e && e !== document.body; e = e.parentElement) a *= +getComputedStyle(e).opacity;
      return a;
    };
    const hard = [];
    const add = (sel, name) => document.querySelectorAll(sel).forEach((e) => vis(e) && hard.push({ name, r: rect(e) }));
    // 页头在电脑上是横贯的一条，图伸进它空着的地方不碍事；只查里面的印章、字标和导航
    add('.site-header .site-name, .site-header nav a, .site-header nav button', '页头');
    add('.cover-title h2 > span:not(.cover-seal)', '标题字');
    add('.cover-seal', '印章');
    add('.cover-sub', '副题');
    add('.cover-lead', '那一句话');
    add('.cover-actions a, .cover-actions button', '按钮');
    add('.cover-skip', '跳过');
    // 图签外层本身没有尺寸（图和名字签绝对定位在里面），只看样式
    const pins = [...document.querySelectorAll('.cover-pin.on')].filter((p) => vis(p, false) && alpha(p) > 0.3);
    const parts = [];
    for (const p of pins) {
      const name = p.querySelector('.pin-name b')?.textContent ?? p.dataset.id;
      const picked = p.classList.contains('picked');
      for (const [sel, what] of [['.pin-art', '图'], ['.pin-name', '名字签']]) {
        const e = p.querySelector(sel);
        if (e && vis(e) && alpha(e) > 0.3) parts.push({ name, what, r: rect(e), picked, dim: p.classList.contains('dim'), el: e });
      }
    }
    const clash = [];
    for (const q of parts) for (const h of hard) {
      const a = hit(q.r, h.r);
      // 图的外框带一圈透明边（抠图四周留白）：和封面自己让字的规则一样（cover.ts 的 veiled），压到图面积 4% 以上、且多于 40 平方像素才算
      if (a > Math.max(40, 0.04 * q.r.width * q.r.height)) clash.push(`${q.name}的${q.what}压到${h.name}（${Math.round(a)} 平方像素）`);
    }
    // 名字签之间、名字签和别的图之间（主角、点名放大时会盖住旁边的小图，那是有意的，只在定格、没人点名时查）
    const overlap = [];
    const minor = [];
    if (o.labels) {
      const live = parts.filter((q) => !q.dim && !q.el.closest('.cover-pin').classList.contains('has-detail'));
      for (let i = 0; i < live.length; i++)
        for (let j = i + 1; j < live.length; j++) {
          const a = live[i], b = live[j];
          if (a.name === b.name || (a.what === '图' && b.what === '图')) continue;
          const s = hit(a.r, b.r);
          if (s <= 30) continue;
          const msg = `${a.name}的${a.what}和${b.name}的${b.what}互压 ${Math.round(s)} 平方像素`;
          // 名字签和名字签：都是实底，压了就看得见。图压名字签：图外框有透明边，压住名字签三成以上才算，小的记作提醒
          const tag = a.what === '名字签' ? a.r : b.r;
          if (a.what === b.what || s > 0.3 * tag.width * tag.height) overlap.push(msg);
          else minor.push(msg);
        }
    }
    const out = [];
    if (o.inView) for (const q of parts) if (q.r.left < -2 || q.r.right > innerWidth + 2 || q.r.bottom > innerHeight + 2) out.push(`${q.name}的${q.what}出了窗口`);
    // 名字签以顶部中点定位。点名时多一行年代，签宽变化不应算作平移。
    const spots = {};
    // 手机上旗舰压到字会整座收起：定格后有收起的就是没排好
    const hidden = o.labels ? [...document.querySelectorAll('.cover-pin.on.veiled')].map((p) => p.querySelector('.pin-name b')?.textContent ?? p.dataset.id) : [];
    for (const p of pins) {
      const n = p.querySelector('.pin-name');
      if (n && vis(n)) {
        const r = rect(n);
        spots[p.dataset.id] = [r.left + r.width / 2, r.top];
      }
    }
    const picked = document.querySelector('.cover-pin.picked .pin-name b')?.textContent ?? null;
    return { hidden, clash, overlap, minor, out, spots, count: pins.length, picked, scrollX: document.documentElement.scrollWidth > innerWidth };
  })(opts);

/** 地图上的名字：互相压、压到工具条、提示、图例 */
const measureMapLabels = () => {
  const labels = [...document.querySelectorAll('.labels .label')].filter((e) => e.style.display !== 'none' && e.getBoundingClientRect().width);
  const blocks = [...document.querySelectorAll('.map-tools, #map-hint, #legend')].filter((e) => getComputedStyle(e).opacity !== '0' && e.getBoundingClientRect().width);
  const hit = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const out = [];
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i].getBoundingClientRect();
    for (let j = i + 1; j < labels.length; j++) {
      const s = hit(a, labels[j].getBoundingClientRect());
      if (s > 20) out.push(`“${labels[i].textContent}”和“${labels[j].textContent}”互压 ${Math.round(s)} 平方像素`);
    }
    for (const b of blocks) {
      const s = hit(a, b.getBoundingClientRect());
      if (s > 20) out.push(`“${labels[i].textContent}”压到${b.id || b.className.split(' ')[0]}`);
    }
  }
  return { n: labels.length, out };
};

async function coverRun(w, h, mobile, still) {
  const tag = `cover-${w}x${h}${still ? '-still' : ''}`;
  console.log(`封面 ${w}×${h}${still ? '（减少动效）' : ''}`);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, reducedMotion: still ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  watch(page, tag);
  await page.goto(base, { waitUntil: 'load' });
  const check = async (phase, label, o = {}) => {
    const m = await page.evaluate(measureCover, { labels: !!o.labels, inView: !!o.inView });
    for (const c of m.clash) fail(`${tag} ${label}`, c);
    for (const c of m.overlap) fail(`${tag} ${label}`, c);
    for (const c of m.minor ?? []) note(`${tag} ${label}`, `${c}（图擦到名字签，不到三成）`);
    for (const c of m.out) fail(`${tag} ${label}`, c);
    if (m.hidden.length) fail(`${tag} ${label}`, `${m.hidden.join('、')}压到字，被收起来了`);
    if (m.scrollX) fail(`${tag} ${label}`, '横向溢出');
    await shot(page, `${tag}-${phase}`, `${w}×${h}${still ? ' 减少动效' : ''} · ${label}（${m.count} 张图）`, `封面 ${w}×${h}${still ? ' 减少动效' : ''}`);
    return m;
  };
  const wait = (fn, ms, arg) => page.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);
  if (!still) {
    if (!(await wait(() => document.querySelector('.cover.playing'), 30000))) {
      fail(tag, '30 秒内开场没开始（地形没读出来？）');
      await ctx.close();
      return;
    }
    await page.waitForTimeout(900);
    await check('1-start', '起点');
    if (await wait((id) => document.querySelector(`.cover-pin.on[data-id="${id}"]`), 25000, JINCI)) {
      await page.waitForTimeout(500);
      await check('2-jinci', '经过晋祠');
    } else fail(tag, '25 秒内没走到晋祠');
    // 航线走完、镜头拉高：23 张图都出来、还没定格
    if (await wait(() => document.querySelectorAll('.cover-pin.on').length >= (innerWidth < 760 ? 8 : 20) && !document.querySelector('.cover.settled'), 30000)) {
      await page.waitForTimeout(300);
      await check('3-lift', '镜头拉高');
    }
  }
  if (!(await wait(() => document.querySelector('.cover.settled'), 40000))) {
    fail(tag, '40 秒内没定格');
    await ctx.close();
    return;
  }
  await page.waitForTimeout(3200); // 静下来（CALM_STILL）
  // 自检：VISUAL_SELFTEST=1 时故意把一张图挪到标题字上、把一张名字签叠到另一张上，这一次应当报出压字和互压
  if (process.env.VISUAL_SELFTEST)
    await page.evaluate(() => {
      // 封面会把图让开标题，所以直接把一张图挪到标题字上
      const t = document.querySelector('.cover-title h2 > span, .cover-sub').getBoundingClientRect();
      const arts = [...document.querySelectorAll('.cover-pin.on:not(.dim) .pin-art')];
      const a = arts[arts.length - 1];
      // 图外面套着缩放、过渡，挪的距离不是一比一：关掉过渡，挪一点量一点，几次对准
      const moveTo = (el, x, y) => {
        el.style.transition = 'none';
        let dx = 0, dy = 0;
        for (let k = 0; k < 6; k++) {
          const r = el.getBoundingClientRect();
          dx += (x - r.left) * 0.8;
          dy += (y - r.top) * 0.8;
          el.style.translate = `${dx}px ${dy}px`;
        }
      };
      if (a) moveTo(a, t.left, t.top);
      const ns = [...document.querySelectorAll('.cover-pin.on:not(.dim) .pin-name')].filter((n) => !n.closest('.cover-pin').contains(a));
      if (ns[1]) moveTo(ns[1], ns[0].getBoundingClientRect().left + 10, ns[0].getBoundingClientRect().top);
    });
  if (process.env.VISUAL_SELFTEST) await page.waitForTimeout(900); // 等过渡走完
  await check('4-settled', '定格', { labels: true, inView: true });
  // 稳定：连着量十次，名字签不该在相邻两次之间跳位置（缓缓浮动 1 像素、点名放大不算）
  // 截图编码在慢设备上可能耗时数秒。截图后重新取起点，避免把长时间漂移当成两次相邻采样。
  let prev = (await page.evaluate(measureCover, {})).spots;
  let jumps = 0;
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(120);
    const m = await page.evaluate(measureCover, {});
    for (const [id, [x, y]] of Object.entries(m.spots)) {
      const p = prev[id];
      if (p && Math.hypot(x - p[0], y - p[1]) > 24 && !m.picked) jumps++;
    }
    prev = m.spots;
  }
  if (jumps) fail(`${tag} 定格`, `名字签在相邻两次之间跳位置 ${jumps} 次`);
  // 聚焦：鼠标停在最大的一张图上（手机用键盘聚焦）
  const target = await page.evaluate(() => {
    const arts = [...document.querySelectorAll('.cover-pin.on .pin-art')].map((e) => ({ e, r: e.getBoundingClientRect() })).filter((a) => a.r.width);
    arts.sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
    const a = arts[0];
    if (!a) return null;
    a.e.setAttribute('data-visual-target', '');
    return [a.r.left + a.r.width / 2, a.r.top + a.r.height / 2];
  });
  if (target) {
    if (mobile) await page.focus('[data-visual-target]').catch(() => {});
    else await page.mouse.move(target[0], target[1]);
    await page.waitForTimeout(900);
    const m = await check('5-focus', '聚焦一座', { inView: true });
    if (!m.picked) note(`${tag} 聚焦`, '停上去以后没认出点中的是哪一座（可能悬停没落到图上）');
    await page.mouse.move(2, h - 2);
    await page.waitForTimeout(400);
  }
  // 进地图
  await page.click('.cover-enter');
  await page.waitForTimeout(2600);
  const lm = await page.evaluate(measureMapLabels);
  for (const c of lm.out) fail(`${tag} 进地图`, c);
  if (!/\?map/.test(page.url())) fail(`${tag} 进地图`, `网址没变成 ?map（${page.url()}）`);
  await shot(page, `${tag}-6-map`, `${w}×${h}${still ? ' 减少动效' : ''} · 进地图（${lm.n} 个名字）`, `封面 ${w}×${h}${still ? ' 减少动效' : ''}`);
  // 后退回封面
  await page.goBack();
  await page.waitForTimeout(1500);
  if (!(await page.evaluate(() => document.querySelector('#map-main')?.classList.contains('cover-on')))) fail(`${tag} 后退`, '没回到封面');
  else {
    const m = await page.evaluate(measureCover, { labels: false, inView: false });
    for (const c of m.clash) fail(`${tag} 后退回封面`, c);
  }
  await ctx.close();
}

// ---------- 2. 模型取景 ----------
async function modelRun(id) {
  const sizes = [
    { name: '独立页', w: 1366, h: 820, q: 'bare&nohint', views: ['front', 'corner', 'top'], explode: true },
    { name: '窄框', w: 430, h: 640, q: 'bare&nohint', views: ['front', 'corner', 'top'], explode: true },
    { name: '名片小窗', w: 360, h: 240, q: 'mini', views: ['front', 'corner'], explode: false },
  ];
  for (const s of sizes) {
    const where = `${id} ${s.name} ${s.w}×${s.h}`;
    console.log(where);
    const ctx = await browser.newContext({ viewport: { width: s.w + 40, height: s.h + 40 } });
    const page = await ctx.newPage();
    watch(page, where);
    await page.goto(base + 'buildings.html');
    const ready = await page.evaluate(
      ({ src, w, h }) =>
        new Promise((resolve) => {
          document.body.innerHTML = '';
          const f = document.createElement('iframe');
          f.style.cssText = `position:fixed;left:20px;top:20px;width:${w}px;height:${h}px;border:0`;
          f.name = 'm';
          window.addEventListener('message', (e) => e.source === f.contentWindow && e.data?.type === 'model-ready' && resolve(true));
          setTimeout(() => resolve(false), 90000);
          f.src = src;
          document.body.append(f);
        }),
      { src: `./${id}.html?${s.q}&look=museum`, w: s.w, h: s.h },
    );
    if (!ready) {
      fail(where, '90 秒内没有 model-ready');
      await ctx.close();
      continue;
    }
    const frame = page.frame({ name: 'm' });
    const send = (msg) => frame.evaluate((m) => window.postMessage(m, location.origin), msg);
    const measure = async () => {
      for (let i = 0; i < 40; i++) {
        const r = await frame.evaluate(() => window.__guanjinFrame?.());
        if (!r) return null;
        if (!r.moving) return r;
        await page.waitForTimeout(100);
      }
      return frame.evaluate(() => window.__guanjinFrame?.());
    };
    const judge = async (label, file) => {
      const r = await measure();
      if (!r) return fail(where, '量不到（__guanjinFrame 没有）');
      const tol = 0.01;
      const cut = [];
      const by = (k) => (r.who?.[k] ? `（${r.who[k]}）` : '');
      if (r.x0 < -1 - tol) cut.push(`左边出画 ${Math.round((-1 - r.x0) * 50)}%${by('left')}`);
      if (r.x1 > 1 + tol) cut.push(`右边出画 ${Math.round((r.x1 - 1) * 50)}%${by('right')}`);
      if (r.y0 < -1 - tol) cut.push(`下边出画 ${Math.round((-1 - r.y0) * 50)}%${by('bottom')}`);
      if (r.y1 > 1 + tol) cut.push(`上边出画 ${Math.round((r.y1 - 1) * 50)}%${by('top')}`);
      // 视角条：模型的外框伸进它那一段高度 2% 以上、左右又和它重叠，才算压到（塔尖在中间、视角条在左边不算）
      const overBar = (1 + r.x0) / 2 < r.barRight && (1 + r.x1) / 2 > r.barLeft;
      if (!cut.length && overBar && r.barTop && (1 - r.y1) / 2 < r.barTop - 0.02) cut.push('顶上压到视角条');
      if (!cut.length && overBar && r.barBottom && (1 + r.y0) / 2 < r.barBottom - 0.02) cut.push('底下压到视角条');
      const wf = (Math.min(1, r.x1) - Math.max(-1, r.x0)) / 2;
      const hf = (Math.min(1, r.y1) - Math.max(-1, r.y0)) / 2;
      if (cut.length && r.maxDist && r.dist > r.maxDist - 0.5) cut.push(`镜头已退到最远（${Math.round(r.maxDist)} 米）`);
      if (cut.length) {
        fail(`${where} ${label}`, cut.join('，'));
        if (!file) file = `fail-${id}-${s.w}x${s.h}-${label}`;
      }
      else if (wf < 0.3 && hf < 0.3) note(`${where} ${label}`, `模型只占画面宽 ${Math.round(wf * 100)}%、高 ${Math.round(hf * 100)}%，偏小`);
      if (file) await shot(page, file, `${id} ${s.name} · ${label}`, `模型 ${id}`);
    };
    for (const v of s.views) {
      await send({ cmd: 'view', view: v, now: true });
      await page.waitForTimeout(500);
      await judge(v === 'front' ? '正面' : v === 'corner' ? '斜看' : '俯瞰', s.name === '独立页' && v === 'front' ? `model-${id}-front` : s.name === '窄框' && v === 'corner' ? `model-${id}-narrow` : null);
    }
    if (s.explode) {
      await send({ cmd: 'view', view: 'corner', now: true });
      await send({ cmd: 'explode', k: 0.5 });
      await page.waitForTimeout(2600);
      await judge('斜看拆开一半', s.name === '独立页' ? `model-${id}-explode` : null);
    }
    await ctx.close();
  }
}

// ---------- 3. 截图对比 ----------
async function stableShots() {
  console.log('不会自己动的画面');
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(base + 'building.html?id=foguang');
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1200);
  await shot(page, 'stable-building-foguang', '佛光寺建筑页头图 1366×820', '不会自己动的画面');
  await page.goto(base + 'building.html?id=muta');
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1200);
  await shot(page, 'stable-building-muta', '木塔建筑页头图 1366×820', '不会自己动的画面');
  await ctx.close();
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const mp = await m.newPage();
  await mp.goto(base + 'building.html?id=foguang');
  await mp.waitForLoadState('networkidle').catch(() => {});
  await mp.waitForTimeout(1200);
  await shot(mp, 'stable-building-foguang-390', '佛光寺建筑页头图 390×844', '不会自己动的画面');
  await m.close();
}

/** 和上一次逐像素比：在浏览器里把两张图画到画布上数差了多少（不另装图像库） */
async function compare() {
  const prev = join(OUT, 'prev');
  if (!existsSync(prev)) return {};
  const page = await (await browser.newContext()).newPage();
  const res = {};
  for (const s of shots) {
    const a = join(prev, s.file);
    if (!existsSync(a)) continue;
    const toUrl = (f) => 'data:image/png;base64,' + readFileSync(f).toString('base64');
    const r = await page.evaluate(
      async ([u1, u2]) => {
        const load = (u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; });
        const [i1, i2] = await Promise.all([load(u1), load(u2)]);
        if (i1.width !== i2.width || i1.height !== i2.height) return { size: true };
        const c = document.createElement('canvas');
        c.width = i1.width; c.height = i1.height;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(i1, 0, 0);
        const d1 = g.getImageData(0, 0, c.width, c.height).data;
        g.drawImage(i2, 0, 0);
        const d2 = g.getImageData(0, 0, c.width, c.height).data;
        const out = g.createImageData(c.width, c.height);
        let n = 0;
        for (let i = 0; i < d1.length; i += 4) {
          const diff = Math.max(Math.abs(d1[i] - d2[i]), Math.abs(d1[i + 1] - d2[i + 1]), Math.abs(d1[i + 2] - d2[i + 2]));
          const on = diff > 24;
          if (on) n++;
          // 差的地方标朱红，其余淡淡留个底
          out.data[i] = on ? 200 : d2[i] * 0.25 + 190; out.data[i + 1] = on ? 40 : d2[i + 1] * 0.25 + 185; out.data[i + 2] = on ? 30 : d2[i + 2] * 0.25 + 175; out.data[i + 3] = 255;
        }
        g.putImageData(out, 0, 0);
        return { pct: (n / (d1.length / 4)) * 100, map: c.toDataURL('image/png') };
      },
      [toUrl(a), toUrl(join(OUT, 'latest', s.file))],
    );
    if (r.map) writeFileSync(join(OUT, 'latest', s.file.replace(/\.png$/, '.diff.png')), Buffer.from(r.map.split(',')[1], 'base64'));
    res[s.file] = r.size ? '尺寸变了' : `${r.pct.toFixed(2)}%`;
  }
  return res;
}

function report(diffs) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const groups = [...new Set(shots.map((s) => s.group))];
  const html = `<!doctype html><meta charset="utf-8"><title>画面检查 ${new Date().toLocaleString('zh-CN')}</title>
<style>body{font:14px/1.6 system-ui,sans-serif;margin:24px;background:#f4efe6;color:#2b2620}h2{margin:28px 0 8px;font-size:16px}
.row{display:flex;flex-wrap:wrap;gap:14px}.s{background:#fffdf9;padding:8px;border-radius:6px;box-shadow:0 1px 3px #0002}
.s p{margin:0 0 6px}.s div{display:flex;gap:6px}.s img{max-width:360px;max-height:420px;display:block;border:1px solid #ddd3c3}
.d{color:#a33}.ok{color:#476}ul{margin:4px 0 0 18px;padding:0}</style>
<h1>画面检查</h1><p>${failures.length ? `<b class="d">${failures.length} 处问题</b>` : '<b class="ok">没有问题</b>'}${notes.length ? `，${notes.length} 条提醒` : ''}。每张左边是这一次，有上一次的并排放上一次和差异图（朱红是变了的地方）。</p>
${failures.length ? `<ul>${failures.map((f) => `<li class="d">${esc(f)}</li>`).join('')}</ul>` : ''}${notes.length ? `<ul>${notes.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
${groups
  .map(
    (g) => `<h2>${esc(g)}</h2><div class="row">${shots
      .filter((s) => s.group === g)
      .map((s) => {
        const hasPrev = existsSync(join(OUT, 'prev', s.file));
        const diff = s.file.replace(/\.png$/, '.diff.png');
        return `<div class="s"><p>${esc(s.title)}${diffs[s.file] ? ` · 和上次差 ${esc(diffs[s.file])}` : ''}</p><div><img src="latest/${s.file}">${hasPrev ? `<img src="prev/${s.file}">` : ''}${existsSync(join(OUT, 'latest', diff)) ? `<img src="latest/${diff}">` : ''}</div></div>`;
      })
      .join('')}</div>`,
  )
  .join('')}`;
  writeFileSync(join(OUT, 'report.html'), html);
}

try {
  if (run('cover')) {
    // [宽, 高, 手机, 减少动效]。1366 × 820 是外部评估的复现基准；360 × 630、390 × 690 是微信里打开，顶上多一条标题栏、屏幕更矮
    const sizes = [[1366, 820, false, false], [1920, 1080, false, false], [390, 844, true, false], [320, 568, true, false], [360, 630, true, true], [390, 690, true, true], [1366, 820, false, true], [390, 844, true, true]];
    const todo = process.env.VISUAL_SELFTEST ? sizes.slice(0, 1) : sizes;
    // 两个同时跑，省一半时间；再多动画会掉帧，量不准
    await Promise.all([0, 1].map(async () => {
      for (let s; (s = todo.shift()); ) await coverRun(...s);
    }));
  }
  if (run('models')) for (const id of onlyModels.length ? onlyModels : MODELS) await modelRun(id);
  if (run('diff')) await stableShots();
  const diffs = await compare();
  for (const [f, d] of Object.entries(diffs)) if (d === '尺寸变了' || parseFloat(d) > 1) console.log(`  和上次比 ${f}：${d}`);
  report(diffs);
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

console.log(`\n报告：${join(OUT, 'report.html')}`);
if (notes.length) console.log(`提醒 ${notes.length} 条：\n${notes.map((f) => '- ' + f).join('\n')}`);
console.log(failures.length ? `\n有 ${failures.length} 处问题：\n${failures.map((f) => '- ' + f).join('\n')}` : '\n全部通过。');
process.exit(failures.length ? 1 : 0);
