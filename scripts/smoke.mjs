// 发版前的冒烟测试：用本机的 Chrome（不另外下载浏览器）把构建好的 dist/ 每一页打开一遍，查三件事：
//   1. 控制台没有报错、页面脚本没有抛异常
//   2. 桌面 1280、手机 375 和 320 像素宽下，页面不横向溢出
//   3. 每个模型页嵌进 iframe（?bare）后，能发出 model-ready
// 用法：先 npm run build，再 npm run smoke。只跑一部分：npm run smoke -- building nanchan（按页名的一部分筛）
// 不放进 npm run build：要开浏览器、读全部模型，要好几分钟。
import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.slice(2);
const PORT = 4179;

const buildingIds = readdirSync(join(ROOT, 'data/buildings'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''));
const MODELS = ['nanchan', 'foguang', 'shengmudian', 'muta', 'bojia', 'huayandian', 'shanhuadian', 'sanqing', 'jiwang'];
const PAGES = ['index.html', 'roof.html', 'intro.html', 'buildings.html', 'compare.html', 'topic.html', ...buildingIds.map((id) => `building.html?id=${id}`)];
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
      for (const e of errors) fail(where, `控制台报错 ${e.slice(0, 200)}`);
      await ctx.close();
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
    else console.log(`  ✓ model-ready（${((Date.now() - t0) / 1000).toFixed(1)} 秒，${ready.precision ?? '未写精度'}）`);
    for (const e of errors) fail(where, `控制台报错 ${e.slice(0, 200)}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

console.log(failures.length ? `\n有 ${failures.length} 处问题：\n${failures.map((f) => '- ' + f).join('\n')}` : '\n全部通过。');
process.exit(failures.length ? 1 : 0);
