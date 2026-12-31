// 烘焙模型的环境光遮蔽（src/model/ao.ts）：npm run ao [-- 模型名 ...]，不写模型名就九座全烘。
// 起一个开发服务器，用本机 Chrome 打开 <模型>.html?bare&ao=export 导出顶点，交给 Blender Cycles（scripts/ao-cycles.py），
// 结果写到 public/ao/<模型>.ao。模型改了（尺寸、构件、细分）要重烘，不然模型页对不上指纹就不用遮蔽、控制台报错。
// 烘出来的再在页面里压小（src/model/ao.ts 的 packAo）才写进 public/ao/。只重压、不重烘（不用 Blender，几秒一座）：
// npm run ao -- --from=<放着没压小的 .ao 的目录> [模型名 ...]；九座没压小的在仓库历史里：git show 7e3a7a3:public/ao/<模型>.ao
// 烘的时候想留一份没压小的，设环境变量 AO_KEEP=<目录>。
// 要装 Blender（5.x），不在 /Applications/Blender.app 的用环境变量 BLENDER 指过去。一座一两分钟，木塔久一些。
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const ROOT = new URL('..', import.meta.url).pathname;
const ALL = ['nanchan', 'foguang', 'shengmudian', 'muta', 'bojia', 'huayandian', 'shanhuadian', 'sanqing', 'jiwang'];
const names = process.argv.slice(2).filter((a) => !a.startsWith('-'));
for (const n of names) if (!ALL.includes(n)) throw new Error(`没有这座模型：${n}（可选 ${ALL.join('、')}）`);
const FROM = process.argv.find((a) => a.startsWith('--from='))?.slice(7);
const BLENDER = process.env.BLENDER ?? '/Applications/Blender.app/Contents/MacOS/Blender';
const PORT = 5181;

// 自己一份依赖缓存：和开着的 npm run dev 共用一份时，两边轮流重做预构建，页面会被叫去重新加载
const server = await createServer({ root: ROOT, cacheDir: 'node_modules/.vite-ao', server: { port: PORT, strictPort: true, hmr: false, watch: null }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const tmp = mkdtempSync(join(tmpdir(), 'guanjin-ao-'));
mkdirSync(join(ROOT, 'public/ao'), { recursive: true });
let failed = 0;

/** 打开 <模型>.html?bare&ao=export 用 fn 取东西。第一次打开时开发服务器可能补做依赖预构建、让页面重新加载一次：做到一半被打断就再来 */
async function onPage(name, fn) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
  try {
    const page = await ctx.newPage();
    await page.goto(`http://localhost:${PORT}/${name}.html?bare&nohint&ao=export`);
    for (let k = 0; ; k++) {
      try {
        await page.waitForFunction(() => typeof window.__guanjinAoPack === 'function', null, { timeout: 180000 });
        return await fn(page);
      } catch (e) {
        if (k >= 3 || !/destroyed|navigat/.test(e.message)) throw e;
        await page.waitForLoadState('load');
      }
    }
  } finally {
    await ctx.close();
  }
}

/** 把烘出来的一份压小，写到 public/ao/<模型>.ao */
async function pack(name, raw) {
  const url = `data:application/octet-stream;base64,${readFileSync(raw).toString('base64')}`;
  const r = await onPage(name, (page) => page.evaluate((u) => window.__guanjinAoPack(u), url));
  if (!r) throw new Error('和现在的模型对不上，要重烘');
  const head = Buffer.alloc(16);
  [0x4f414a47, 3, r.hash, r.points].forEach((x, i) => head.writeUInt32LE(x, i * 4));
  const out = join(ROOT, 'public/ao', `${name}.ao`);
  writeFileSync(out, gzipSync(Buffer.concat([head, Buffer.from(r.data, 'base64')]), { level: 9 }));
  const kb = (f) => (statSync(f).size / 1024).toFixed(0);
  return `${kb(raw)} KB 压到 ${kb(out)} KB`;
}
try {
  for (const name of names.length ? names : ALL) {
    const t0 = Date.now();
    if (FROM) {
      try {
        console.log(`✓ ${name}：${await pack(name, join(FROM, `${name}.ao`))}`);
      } catch (e) {
        failed++;
        console.log(`✗ ${name}：没压成 ${e.message.split('\n')[0]}`);
      }
      continue;
    }
    let data;
    try {
      data = await onPage(name, async (page) => {
        const head = await page.evaluate(() => window.__guanjinAoExport());
        const meshes = [];
        for (let i = 0; i < head.count; i++) meshes.push(await page.evaluate((k) => window.__guanjinAoMesh(k), i));
        return { hash: head.hash, meshes };
      });
    } catch (e) {
      failed++;
      console.log(`✗ ${name}：导出顶点失败 ${e.message.split('\n')[0]}`);
      continue;
    }
    const json = join(tmp, `${name}.json`);
    writeFileSync(json, JSON.stringify(data));
    const out = join(tmp, `${name}.ao`);
    const r = spawnSync(BLENDER, ['-b', '--python-exit-code', '1', '-P', join(ROOT, 'scripts/ao-cycles.py'), '--', json, out], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const line = (r.stdout ?? '').split('\n').find((l) => l.startsWith('写好'));
    if (r.status !== 0 || !line) {
      failed++;
      console.log(`✗ ${name}\n${(r.stderr || r.stdout || '').split('\n').slice(-20).join('\n')}`);
      continue;
    }
    if (process.env.AO_LOG) console.log((r.stdout ?? '').split('\n').filter((l) => /^(瓦面|  改后)/.test(l)).join('\n'));
    if (process.env.AO_KEEP) copyFileSync(out, join(process.env.AO_KEEP, `${name}.ao`));
    let size;
    try {
      size = await pack(name, out);
    } catch (e) {
      failed++;
      console.log(`✗ ${name}：没压成 ${e.message.split('\n')[0]}`);
      continue;
    }
    const pts = data.meshes.reduce((s, m) => s + m.vc * m.count, 0);
    console.log(`✓ ${name}：${pts} 个点，${size}，${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
  await browser.close();
  await server.close();
}
if (!failed && (!names.length || names.includes('shengmudian'))) await import('./ao-guide.mjs');
process.exit(failed ? 1 : 0);
