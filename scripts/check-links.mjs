// 外链巡检：把 data/sources.json 里出处的网址、建筑页看点的外站照片链接逐个访问一遍，列出打不开的。只出报告，不让构建失败。
// 网页会改版、下架，出处链接隔一段时间就该查一次；查到失效的，去找存档或新地址，在 sources.json 的 note 里写明。
// 用法：npm run check:links（加 -- --photos 连 photos.json 的维基共享资源原图页一起查，那边限速，慢）
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
const withPhotos = process.argv.includes('--photos');
const UA = 'guanjin-link-check/1.0 (personal non-commercial project)';

/** [网址, 哪里用到] */
const links = new Map();
for (const [id, s] of Object.entries(read('sources.json'))) if (s.url) links.set(s.url, `出处 ${id}`);
// 建筑页看点下的“照片在外站”链接
for (const f of readdirSync(join(ROOT, 'data', 'buildings')).filter((f) => f.endsWith('.json')))
  for (const o of read(`buildings/${f}`).onsite?.items ?? [])
    for (const l of o.links ?? []) if (!links.has(l.url)) links.set(l.url, `${f} 看点 ${o.n} 的外站照片`);
if (withPhotos)
  for (const list of Object.values(read('photos.json').units)) for (const p of list) links.set(p.source, `照片 ${p.file}`);

async function check(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    // 很多站不认 HEAD，直接 GET，读到响应头就停
    const r = await fetch(url, { redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': UA, Accept: 'text/html,application/pdf,*/*' } });
    ctl.abort();
    return { status: r.status, final: r.url !== url ? r.url : '' };
  } catch (e) {
    return { status: 0, error: e.name === 'AbortError' ? '超时（20 秒）' : (e.cause?.code ?? e.message) };
  } finally {
    clearTimeout(timer);
  }
}

// 同一个站一次只访问一个，站与站之间并发
const byHost = new Map();
for (const url of links.keys()) {
  const h = new URL(url).host;
  byHost.set(h, [...(byHost.get(h) ?? []), url]);
}
const results = [];
await Promise.all(
  [...byHost.values()].map(async (urls) => {
    for (const url of urls) {
      results.push({ url, where: links.get(url), ...(await check(url)) });
      if (urls.length > 1) await new Promise((r) => setTimeout(r, url.includes('wikimedia') ? 1500 : 400));
    }
  }),
);

const dead = results.filter((r) => r.status === 404 || r.status === 410);
const blocked = results.filter((r) => [401, 403, 405, 412, 418, 429, 503].includes(r.status));
const broken = results.filter((r) => r.status === 0 || (r.status >= 500 && r.status !== 503));
const odd = results.filter((r) => r.status >= 300 && r.status < 400);
const line = (r) => `- ${r.where}  ${r.status || ''}${r.error ? ' ' + r.error : ''}\n  ${r.url}${r.final ? `\n  → ${r.final}` : ''}`;

console.log(`查了 ${results.length} 个网址（${byHost.size} 个站）。`);
if (dead.length) console.log(`\n已经没有了（404 / 410），要找新地址或存档：\n${dead.map(line).join('\n')}`);
if (broken.length) console.log(`\n打不开（连不上、超时或服务器出错），过几天再查一次：\n${broken.map(line).join('\n')}`);
if (blocked.length) console.log(`\n站点拦了自动访问（403、429 等），多半还在，要用浏览器手动看：\n${blocked.map(line).join('\n')}`);
if (odd.length) console.log(`\n其他跳转：\n${odd.map(line).join('\n')}`);
console.log(`\n能打开：${results.length - dead.length - broken.length - blocked.length - odd.length} 个。`);
