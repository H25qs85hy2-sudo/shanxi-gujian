// 在现有烘焙结果上做无损整理，不需要 Blender。只保留并回以后仍用得上的切边指令。
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { gzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const server = await createServer({cacheDir: 'node_modules/.vite-ao', server: {host: '127.0.0.1', port: 5181, hmr: false, watch: null}, logLevel: 'silent'});
await server.listen();
const browser = await chromium.launch({channel: 'chrome', args: ['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0] + 'shengmudian.html?bare&ao=none');
  await page.waitForFunction(() => window.__guanjinFrame);
  const bytes = await page.evaluate(async () => {
    const { fingerprint, prepareSteps, loadAo, guideAo } = await import('/src/model/ao.ts');
    const { meshes } = window.shengmudian.model;
    const original = meshes.map(m => m.geometry);
    const baseHash = fingerprint(meshes);
    const steps = prepareSteps(meshes);
    let r = steps.next();
    while (!r.done) r = steps.next();
    // 用临时属性带回并面前的顶点号，便于复原每一刀的两个端点。
    const pairs = meshes.map(({geometry: g}) => {
      if (g.userData.pairs) {
        const ids = Uint32Array.from({length: g.attributes.position.count}, (_, i) => i);
        g.setAttribute('sourceId', new g.attributes.position.constructor(ids, 1));
      }
      return g.userData.pairs;
    });
    const values = await loadAo('./ao/shengmudian.ao', meshes, r.value);
    if (!values) throw new Error('烘焙数据与模型不一致');
    const data = [];
    const uint = n => {
      while (n >= 128) { data.push((n & 127) | 128); n >>>= 7; }
      data.push(n);
    };
    uint(4);
    uint(baseHash);
    for (const [k, m] of meshes.entries()) {
      const g = m.geometry, src = original[k], pp = pairs[k];
      const vals = values.get(m);
      uint(vals.length);
      let prev = 0;
      for (const v of vals) {
        const a = Math.round(v * 63);
        data.push((a - prev) & 255);
        prev = a;
      }
      if (!pp) { uint(0); continue; }
      const base = src.attributes.position.count, tri = g.index.array;
      uint(tri.length);
      const ids = g.attributes.sourceId.array;
      const to = new Map(Array.from(ids, (v, i) => [v, i]));
      const mid = new Map();
      const pos = new Float64Array(ids.length * 3);
      pos.set(src.attributes.position.array);
      // 中点按细分时的次序生成，保留双精度，保证最长边相等时的选择与 ao.ts 一致。
      const key = (a, b) => Math.min(a, b) * ids.length + Math.max(a, b);
      for (let i = 0; i < pp.length; i += 2) {
        const d = to.get(base + i / 2);
        if (d === undefined) continue;
        const a = to.get(pp[i]), b = to.get(pp[i + 1]);
        if (a === undefined || b === undefined) throw new Error('缺少中点的端点');
        mid.set(key(a, b), d);
        for (let j = 0; j < 3; j++) pos[d * 3 + j] = (pos[a * 3 + j] + pos[b * 3 + j]) / 2;
      }
      const len = (a, b) => {
        const x = pos[a*3]-pos[b*3], y = pos[a*3+1]-pos[b*3+1], z = pos[a*3+2]-pos[b*3+2];
        return x*x + y*y + z*z;
      };
      let at = 0;
      function emit(a, b, c) {
        if (tri[at] === a && tri[at+1] === b && tri[at+2] === c) {
          at += 3;
          uint(0);
          return;
        }
        const ab = len(a, b), bc = len(b, c), ca = len(c, a);
        const edge = ab >= bc && ab >= ca ? 1 : bc >= ca ? 2 : 3;
        const d = mid.get(edge === 1 ? key(a,b) : edge === 2 ? key(b,c) : key(c,a));
        if (d === undefined) throw new Error('切边与最终三角形不符 ' + k + '/' + at);
        uint(edge);
        if (edge === 1) { emit(d,b,c); emit(a,d,c); }
        else if (edge === 2) { emit(a,d,c); emit(a,b,d); }
        else { emit(d,b,c); emit(a,b,d); }
      }
      const idx = src.index?.array;
      for (let i = 0; i < (idx?.length ?? base); i += 3)
        emit(idx ? idx[i] : i, idx ? idx[i+1] : i+1, idx ? idx[i+2] : i+2);
      if (at !== tri.length) throw new Error('三角形数不同');
    }
    // 用上线时的解码器重做一遍。任何顶点、面或遮蔽值改变都不写文件。
    const reference = meshes.map(m => m.geometry);
    meshes.forEach((m, i) => { m.geometry = original[i]; });
    const decoded = await guideAo(meshes, new Uint8Array(data));
    const same = (a, b) => a === b || (a?.length === b?.length && a.every((v, i) => v === b[i]));
    for (const [i, m] of meshes.entries()) {
      const g = reference[i], result = m.geometry;
      if (!same(g.index?.array, result.index?.array) || !same(values.get(m), decoded.get(m)))
        throw new Error('导读索引或遮蔽值不同 ' + i);
      for (const [name, attr] of Object.entries(result.attributes))
        if (!same(g.attributes[name].array, attr.array)) throw new Error('导读顶点属性不同 ' + i + '/' + name);
    }
    let binary = '';
    for (let i = 0; i < data.length; i += 32768) binary += String.fromCharCode(...data.slice(i,i+32768));
    return btoa(binary);
  });
  const output = gzipSync(Buffer.from(bytes, 'base64'), {level: 9});
  writeFileSync('public/ao/shengmudian-guide.ao', output);
  console.log('圣母殿导读', output.length, '字节');
} finally {
  await browser.close();
  await server.close();
}
