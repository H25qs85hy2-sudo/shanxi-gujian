// 烘焙模型的环境光遮蔽（src/model/ao.ts）：npm run ao [-- 模型名 ...]，不写模型名就九座全烘。
// 起一个开发服务器，用本机 Chrome 打开 <模型>.html?bare&ao=export 导出顶点，交给 Blender Cycles（scripts/ao-cycles.py），
// 结果写到 public/ao/<模型>.ao。模型改了（尺寸、构件、细分）要重烘，不然模型页对不上指纹就不用遮蔽、控制台报错。
// 要装 Blender（5.x），不在 /Applications/Blender.app 的用环境变量 BLENDER 指过去。一座一两分钟，木塔久一些。
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const ROOT = new URL('..', import.meta.url).pathname;
const ALL = ['nanchan', 'foguang', 'shengmudian', 'muta', 'bojia', 'huayandian', 'shanhuadian', 'sanqing', 'jiwang'];
const names = process.argv.slice(2).filter((a) => !a.startsWith('-'));
for (const n of names) if (!ALL.includes(n)) throw new Error(`没有这座模型：${n}（可选 ${ALL.join('、')}）`);
const BLENDER = process.env.BLENDER ?? '/Applications/Blender.app/Contents/MacOS/Blender';
const PORT = 5181;

// 自己一份依赖缓存：和开着的 npm run dev 共用一份时，两边轮流重做预构建，页面会被叫去重新加载
const server = await createServer({ root: ROOT, cacheDir: 'node_modules/.vite-ao', server: { port: PORT, strictPort: true, hmr: false, watch: null }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const tmp = mkdtempSync(join(tmpdir(), 'guanjin-ao-'));
mkdirSync(join(ROOT, 'public/ao'), { recursive: true });
let failed = 0;
try {
  for (const name of names.length ? names : ALL) {
    const t0 = Date.now();
    let data;
    const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
    try {
      const page = await ctx.newPage();
      await page.goto(`http://localhost:${PORT}/${name}.html?bare&nohint&ao=export`);
      // 第一次打开时开发服务器可能补做依赖预构建、让页面重新加载一次：导出到一半被打断就再等一次
      for (let k = 0; ; k++) {
        try {
          await page.waitForFunction(() => typeof window.__guanjinAoExport === 'function', null, { timeout: 180000 });
          const head = await page.evaluate(() => window.__guanjinAoExport());
          const meshes = [];
          for (let i = 0; i < head.count; i++) meshes.push(await page.evaluate((k) => window.__guanjinAoMesh(k), i));
          data = { hash: head.hash, meshes };
          break;
        } catch (e) {
          if (k >= 3 || !/destroyed|navigat/.test(e.message)) throw e;
          await page.waitForLoadState('load');
        }
      }
    } catch (e) {
      failed++;
      console.log(`✗ ${name}：导出顶点失败 ${e.message.split('\n')[0]}`);
      continue;
    } finally {
      await ctx.close();
    }
    const json = join(tmp, `${name}.json`);
    writeFileSync(json, JSON.stringify(data));
    const out = join(ROOT, 'public/ao', `${name}.ao`);
    const r = spawnSync(BLENDER, ['-b', '--python-exit-code', '1', '-P', join(ROOT, 'scripts/ao-cycles.py'), '--', json, out], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const line = (r.stdout ?? '').split('\n').find((l) => l.startsWith('写好'));
    if (r.status !== 0 || !line) {
      failed++;
      console.log(`✗ ${name}\n${(r.stderr || r.stdout || '').split('\n').slice(-20).join('\n')}`);
      continue;
    }
    if (process.env.AO_LOG) console.log((r.stdout ?? '').split('\n').filter((l) => /^(瓦面|  改后)/.test(l)).join('\n'));
    const pts = data.meshes.reduce((s, m) => s + m.vc * m.count, 0);
    console.log(`✓ ${name}：${pts} 个点，${(statSync(out).size / 1024).toFixed(0)} KB，${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
