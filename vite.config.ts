// @ts-expect-error Vite 配置在 Node 里运行，项目未引入 Node 类型。
import { readFile } from 'node:fs/promises';
// @ts-expect-error 同上
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { catalog, earlyBannerScript, shapeWait, siteHeader, modelList } from './scripts/catalog.mjs';
import { MEDIA } from './src/mq.ts';
import { wantCover } from './src/map/cover-entry.ts';
import { DEFAULT as defaultComparison } from './src/compare/ids.ts';
import { buildingPages, sitemap, withShareMeta } from './scripts/share-meta.mjs';

// 封面首屏沿用地图的省界和地形范围。只把简化轮廓写入首页，不把地图数据整包内联。
function provinceOutline() {
  const data = (name: string) => JSON.parse(readFileSync(new URL(`./data/${name}.json`, import.meta.url), 'utf8'));
  const { lng0, lng1, lat0, lat1 } = data('terrain');
  const ring: [number, number][] = data('boundaries').province.rings[0];
  return ring.filter((_, i) => i % 5 === 0).map(([x, y]) =>
    `${((x - lng0) * 100 / (lng1 - lng0)).toFixed(2)}% ${((lat1 - y) * 100 / (lat1 - lat0)).toFixed(2)}%`
  ).join(',');
}

const REGISTER_SW = `
window.addEventListener('load', () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('离线缓存注册失败', error));
  }
}, { once: true });`;

// 两页的入口模块会同步替换占位。只有入口本身未启动时才需要重新打开整页，
// 单体和贴图的失败由已启动的页面就地处理。
const MODEL_START = `
document.addEventListener('DOMContentLoaded', () => {
  const note = document.querySelector('.model-start');
  if (!note) return;
  const retry = document.createElement('button');
  retry.textContent = '重新打开';
  retry.onclick = () => location.reload();
  note.replaceChildren('页面未能读入 ', retry);
});`;

// 路径模式沿用当前页面的源。相对路径会跟着部署目录走，查询串也能匹配。
const SPECULATION_RULES = {
  prefetch: [{
    where: { or: ['/', '/*/', '/*.html'].map((pathname) => ({ href_matches: { pathname } })) },
    eagerness: 'moderate',
  }],
  prerender: [{
    where: { or: ['building', 'buildings', 'intro'].map((page) => ({ href_matches: { pathname: `./${page}.html` } })) },
    eagerness: 'moderate',
  }],
};

// 样式里的 @media (--stack) 这类名字换成 src/mq.ts 里的条件，和脚本用的是同一份
function mediaNames(): Plugin {
  return {
    name: 'guanjin-media',
    enforce: 'pre',
    transform(code, id) {
      if (!/\.css(\?|$)/.test(id) || !code.includes('(--')) return;
      return code.replace(/@media[^{]*\{/g, (rule) => rule.replace(/\(--([a-z-]+)\)( and)?/g, (all, name: string, and?: string) => {
        // 条件里有逗号（几种情况任一种），后面不能再接 and
        if (!MEDIA[name] || and) throw new Error(`${id} 里的 @media ${all} 没有在 src/mq.ts 登记，或者后面接了 and`);
        return MEDIA[name];
      }));
    },
  };
}

// 只把开间和柱位发给讲解页。两座模型的完整参数表由绘图线程按需载入。
function hallPlans() {
  return ['shanhuadian', 'huayandian'].map(id => {
    const { params: p } = JSON.parse(readFileSync(new URL(`./data/models/${id}.json`, import.meta.url), 'utf8'));
    const lines = (mm: number[], sign: number) => {
      const spans = mm.map(v => sign * v / 1000);
      const result = [-spans.reduce((sum, v) => sum + v, 0) / 2];
      for (const v of spans) result.push(result.at(-1)! + v);
      return result;
    };
    const xs = lines(p.bays.value, 1);
    const zs = lines(p.depths.value, -1);
    const inner = [
      ...(p.innerCols?.value ?? []).map(([i, r]: number[]) => [xs[i - 1], zs[r]]),
      ...(p.innerAt?.value ?? []).map(([i, z]: number[]) => [xs[i - 1], z / 1000]),
    ];
    const foot = p.platform.value[0] / 1000;
    return { xs, zs, inner, foot, top: foot + p.colH.value / 1000 };
  });
}

// 页头导航和建筑页目录：只在 scripts/catalog.mjs 一处维护。
// 每个页面 HTML 里的 <header class="site-header">…</header> 在构建（和开发服务器）时换成生成的页头；
// 页面代码要用目录时 import 'virtual:catalog'，只要九座模型的名字、年代时 import 'virtual:models'。开发服务器下加了建筑页 JSON，要重开 npm run dev 导航才更新。
function site(): Plugin {
  const MODULES: Record<string, () => unknown> = { 'virtual:catalog': () => catalog(), 'virtual:models': () => modelList(), 'virtual:datong-plans': hallPlans };
  return {
    name: 'guanjin-site',
    resolveId: (id) => (Object.hasOwn(MODULES, id) ? '\0' + id : undefined),
    load(id) {
      const make = id.startsWith('\0') && Object.hasOwn(MODULES, id.slice(1)) && MODULES[id.slice(1)];
      if (make) return `export default ${JSON.stringify(make())};`;
    },
    transformIndexHtml(html, ctx) {
      const page = ctx.filename.split(/[\\/]/).pop()!.replace(/\.html$/, '');
      // 旧开场链接和直接进地图的判断与 popstate 共用；函数只依赖浏览器内置对象。
      const withHeader = (page === 'index' ? html
        .replace('__WANT_COVER__', () => `(${wantCover.toString()})()`)
        .replace('__PROVINCE__', provinceOutline()) : html)
        .replace(/<header class="site-header">[\s\S]*?<\/header>/, () => siteHeader(page))
        // 模型页：脚本还在路上时先立这座的剪影
        .replace(/(<canvas id="stage"[^>]*><\/canvas>)/, (canvas) => (modelList().some((m: { id: string }) => m.id === page) ? canvas + shapeWait(page) : canvas));
      const withIcon = withHeader.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, (head) => {
        const hasIcon = /<link\b[^>]*\srel\s*=\s*(?:"(?:[^"]*\s)?icon(?:\s[^"]*)?"|'(?:[^']*\s)?icon(?:\s[^']*)?'|icon(?=[\s/>]))/i.test(head);
        return hasIcon ? head : head.replace(/<\/head>$/i, '  <link rel="icon" href="./favicon.svg" type="image/svg+xml" />\n  </head>');
      });
      // 建筑页：页面脚本还在路上时先摆出头图照片、名字和年代签（见 scripts/catalog.mjs 的 earlyBannerScript）
      const early = page === 'building' ? [{ tag: 'script', children: earlyBannerScript(), injectTo: 'body' as const }] : [];
      if (page === 'compare' || page === 'models') early.push({ tag: 'script', children: MODEL_START, injectTo: 'body' });
      if (ctx.server) return { html: withIcon, tags: early };
      return {
        html: withShareMeta(withIcon, page),
        tags: [
          { tag: 'script', attrs: { type: 'speculationrules' }, children: JSON.stringify(SPECULATION_RULES), injectTo: 'head' },
          { tag: 'script', children: REGISTER_SW, injectTo: 'head' },
          ...early,
        ],
      };
    },
    // 排在最后：这时页面 HTML 已经生成、空的入口分块已经删掉，清单和实际输出一致
    generateBundle: { order: 'post', async handler(_options, bundle) {
      // public 里的原件会先复制到输出目录，再由带版本号的文件覆盖。
      const version = Date.now().toString(36);
      const source: string = await readFile(new URL('./public/sw.js', import.meta.url), 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source.replaceAll('__BUILD_VERSION__', version),
      });
      // 每座建筑自己的一份页面（转发、搜索看得到各自的标题、说明、配图）和站点地图，见 scripts/share-meta.mjs
      const page = (bundle as unknown as Out)['building.html'];
      if (typeof page?.source !== 'string') throw new Error('没有找到构建好的 building.html，出不了每座建筑的页面');
      for (const [fileName, source] of Object.entries(buildingPages(page.source))) this.emitFile({ type: 'asset', fileName, source });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap() });
      earlyModelFiles(bundle as unknown as Out);
      earlyComparison(bundle as unknown as Out);
      this.emitFile({ type: 'asset', fileName: 'offline.json', source: JSON.stringify(offlineManifest(bundle as unknown as Out, version)) });
    } },
  };
}

// ---------- 模型页、模型总页：页面一到就开始要后面的文件 ----------
// 模型要的东西一环扣一环：页面 → 脚本 → 贴图、遮蔽数据，模型总页还要多一层（总页 → 总页脚本 → 模型页 → 它的脚本 → 贴图）。
// 每一环都要等一趟网络来回，线上一趟常要半秒以上。这里在 <head> 里放一小段脚本，把后面几环一次要齐，存进浏览器缓存；
// 真用到时直接拿（框里的页面 HTML 浏览器另存一处，提前要了也用不上，不要）。剪影先要，贴图和遮蔽数据排在后面，不和页面自己的脚本、样式抢。
function earlyModelFiles(bundle: Out) {
  const html = (name: string) => bundle[name + '.html'] as { source?: string | Uint8Array } | undefined;
  const ids: string[] = modelList().map((m: { id: string }) => m.id);
  const worker = Object.keys(bundle).find((f) => /^assets\/desaturate\.worker-.*\.js$/.test(f));
  const small = (readdirSync(new URL('./public/textures/small/', import.meta.url)) as string[]).filter((f) => f.endsWith('.webp')).map((f) => `./textures/small/${f}`);
  if (!worker || !small.length) throw new Error('没有找到贴图或给贴图调色的后台脚本，模型页没法提前下载');
  const files: Record<string, string[]> = {};
  // 导读在同一文档里用 fetch 读烘焙数据，直接预加载供它复用。陈列模式不建室外地面。
  const get = `const g=(u,p)=>fetch(u,{priority:p}).then((r)=>r.arrayBuffer()).catch(()=>{});
    const late=(id)=>{
      const q=new URLSearchParams(location.search), guide=q.has('bare')&&q.has('layermap');
      const museum=guide&&q.get('look')==='museum';
      const ao='./ao/'+id+(museum&&id==='shengmudian'&&!q.has('ao')?'-guide':'')+'.ao';
      if(guide){
        const link=document.createElement('link');
        Object.assign(link,{rel:'preload',as:'fetch',crossOrigin:'anonymous',href:ao,fetchPriority:ao.endsWith('-guide.ao')?'high':'low'});
        document.head.append(link);
      }else g(ao,'low');
      for(const u of ${JSON.stringify(small)})if(!museum||!u.includes('/dry_ground_01_'))g(u,'low');
    };`;
  const add = (name: string, script: string) => {
    const page = html(name);
    if (typeof page?.source !== 'string') throw new Error(`没有找到构建好的 ${name}.html`);
    // 放在字符集、视口声明后面
    page.source = page.source.replace(/(<meta name="viewport"[^>]*>)/, (m) => `${m}\n    <script>{${get}${script}}</script>`);
  };
  for (const id of ids) {
    files[id] = [...String(html(id)?.source).matchAll(/(?:src|href)="(\.\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
    // 名片小窗、总页的台上、建筑页里都有外面的页面立着剪影，不用再要
    add(id, `if(!/[?&](mini|bare)\\b/.test(location.search))g('./shapes/${id}.webp','high');g('./${worker}');late('${id}');`);
  }
  add('models', `const F=${JSON.stringify(files)};let id=new URLSearchParams(location.search).get('m');if(!Object.hasOwn(F,id))id='muta';g('./shapes/'+id+'.webp','high');[...F[id],'./${worker}'].forEach((u)=>g(u));late(id);`);
}

type Out = Record<string, { type: 'chunk' | 'asset'; fileName: string; imports?: string[]; dynamicImports?: string[]; facadeModuleId?: string | null; moduleIds?: string[]; code?: string; source?: string | Uint8Array; viteMetadata?: { importedCss: Set<string>; importedAssets: Set<string> } }>;

// 对比页等 three.js 下载完再请求单体，弱网下会多等一轮。只预读已选模型的
// 生成程序和参数表，不提前执行。modulepreload 和后续 import 共用模块缓存。
function earlyComparison(bundle: Out) {
  const page = bundle['compare.html'];
  if (typeof page?.source !== 'string') return;
  const chunk = (path: string) => Object.values(bundle).find(o =>
    o.type === 'chunk' && o.moduleIds?.some(id => id.replace(/\\/g, '/').endsWith('/' + path)))?.fileName;
  const files: Record<string, string[]> = {};
  const initial = new Set([...page.source.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map(m => m[1]));
  for (const { id } of modelList()) {
    const deps = new Set<string>();
    const visit = (file?: string) => {
      if (!file || initial.has(file) || deps.has(file) || !bundle[file]) return;
      deps.add(file);
      bundle[file].imports?.forEach(visit);
    };
    visit(chunk(`src/${id}/model.ts`) ?? chunk('src/wudian/hall.ts'));
    visit(chunk(`data/models/${id}.json`));
    files[id] = [...deps];
  }
  const script = `<script>{
    const files=${JSON.stringify(files)};
    const ids=(new URLSearchParams(location.search).get('ids')||'').split(',').filter(id=>Object.hasOwn(files,id));
    for(const file of new Set((ids.length?ids:${JSON.stringify(defaultComparison)}).flatMap(id=>files[id]||[]))){
      const link=document.createElement('link');
      link.rel='modulepreload';link.crossOrigin='';link.href='./'+file;document.head.append(link);
    }
  }</script>`;
  // 放在第一份样式之前，避免内联脚本被慢 CSS 挡住。
  page.source = page.source.replace('<link rel="stylesheet"', script + '\n    <link rel="stylesheet"');
}

// ---------- 离线资料包的清单（2026-12-16，src/building/offline.ts） ----------
// 每座建筑页一份：这一页和它读到的全部脚本、样式、字体，这一座的 JSON，模型页（没有模型的是屋顶变形器的示意 3D）
// 和它的脚本、贴图，这个单位的全部照片（大、中、小图）。路径相对网站根，带字节数，页面上据此写“约多少 MB”。
function offlineManifest(bundle: Out, version: string) {
  const size = (f: string) => {
    const o = bundle[f];
    if (o) return o.type === 'chunk' ? new TextEncoder().encode(o.code ?? '').length : typeof o.source === 'string' ? new TextEncoder().encode(o.source).length : (o.source?.length ?? 0);
    try {
      return statSync(new URL('./public/' + f, import.meta.url)).size as number;
    } catch {
      return 0;
    }
  };
  const jsonOf = (f: string) => bundle[f]?.type === 'chunk' &&  /data\/buildings\/([\w-]+)\.json$/.exec((bundle[f]?.facadeModuleId ?? bundle[f]?.moduleIds?.[0] ?? '').replace(/\\/g, '/'))?.[1];
  /** 一个入口读得到的全部文件：静态、按需的脚本，它们带的样式和资源；skip 里的不进 */
  const closure = (entry: string, skip: (f: string) => boolean = () => false) => {
    const seen = new Set<string>();
    const walk = (f: string) => {
      if (seen.has(f) || skip(f) || !bundle[f]) return;
      seen.add(f);
      const c = bundle[f];
      for (const x of [...(c.imports ?? []), ...(c.dynamicImports ?? [])]) walk(x);
      for (const x of [...(c.viteMetadata?.importedCss ?? []), ...(c.viteMetadata?.importedAssets ?? [])]) seen.add(x);
    };
    walk(entry);
    return [...seen];
  };
  const entryOf = (html: string) => Object.values(bundle).find((o) => o.type === 'chunk' && o.facadeModuleId?.replace(/\\/g, '/').endsWith('/' + html))?.fileName;
  const page = (html: string, skip?: (f: string) => boolean) => {
    const e = entryOf(html);
    return e ? [html, ...closure(e, skip)] : [html];
  };
  const fonts = Object.keys(bundle).filter((f) => f.endsWith('.woff2'));
  // 连同 small/ 里先用的一套
  const textures = (readdirSync(new URL('./public/textures/', import.meta.url), { recursive: true }) as string[]).filter((f) => f.endsWith('.webp')).map((f) => 'textures/' + f.replace(/\\/g, '/'));
  const photos = JSON.parse(readFileSync(new URL('./data/photos.json', import.meta.url), 'utf8')).units as Record<string, { file: string }[]>;
  const termFigures = (readdirSync(new URL('./public/terms/', import.meta.url)) as string[]).filter((f) => f.endsWith('.webp')).map((f) => 'terms/' + f);
  const pairWorker = (f: string) => /^assets\/sh-pair\.worker-.*\.js$/.test(f);
  const buildingCommon = page('building.html', (f) => !!jsonOf(f)).filter(f => !pairWorker(f));
  const bundles: Record<string, { urls: string[]; bytes: number }> = {};
  for (const b of catalog()) {
    const json = Object.keys(bundle).filter((f) => jsonOf(f) === b.id);
    const models = b.models.length ? b.models.flatMap((m: string) => page(m + '.html')) : page('roof.html');
    // 模型的环境光遮蔽（src/model/ao.ts），烘过的才有
    const ao = b.models.map((m: string) => `ao/${m}.ao`).filter((f: string) => existsSync(new URL('./public/' + f, import.meta.url)));
    if (b.models.includes('shengmudian')) ao.push('ao/shengmudian-guide.ao');
    // 模型读好前先立着的剪影
    const shapes = b.models.map((m: string) => `shapes/${m}.webp`);
    const pics = (photos[b.unitId] ?? []).flatMap((p) => [p.file, p.file.replace(/\.jpg$/, '-m.jpg'), p.file.replace(/\.jpg$/, '-s.jpg')].map((f) => 'photos/' + f));
    const studyDir = new URL(`./public/study/${b.id}/`, import.meta.url);
    const plates = existsSync(studyDir) ? (readdirSync(studyDir) as string[]).filter(f => /\.(jpg|webp)$/.test(f)).map(f => `study/${b.id}/${f}`) : [];
    const pair = b.id === 'shanhuasi' ? Object.keys(bundle).filter(pairWorker) : [];
    const urls = [...new Set([...buildingCommon, ...pair, ...termFigures, ...json.flatMap((f) => closure(f)), ...models, ...ao, ...shapes, ...fonts, ...textures, ...pics, ...plates, ...(b.sketch ? [b.sketch] : []), 'favicon.svg'])];
    bundles[b.id] = { urls, bytes: urls.reduce((s, f) => s + size(f), 0) };
  }
  return { version, bundles };
}

// base 用相对路径，这样部署在 GitHub Pages 的子路径下也能正常加载
export default defineConfig({
  base: './',
  plugins: [mediaNames(), site()],
  build: {
    // 字体子集的分片很小，默认会被塞进 CSS 里，那样每页都要一次下完；字体文件一律单独放，用到哪片才下载
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    rollupOptions: {
      // 多页：首页是地图（index.html），屋顶变形器 roof.html，map.html 只把旧链接转到首页；建筑页 ?id= 选哪座；各座模型页
      input: {
        index: 'index.html',
        roof: 'roof.html',
        map: 'map.html',
        nanchan: 'nanchan.html',
        foguang: 'foguang.html',
        shengmudian: 'shengmudian.html',
        muta: 'muta.html',
        bojia: 'bojia.html',
        huayandian: 'huayandian.html',
        shanhuadian: 'shanhuadian.html',
        sanqing: 'sanqing.html',
        jiwang: 'jiwang.html',
        building: 'building.html',
        buildings: 'buildings.html',
        models: 'models.html', // 模型总页
        compare: 'compare.html',
        intro: 'intro.html',
        topic: 'topic.html', // 专题“从唐到清”（2026-12-15）
      },
    },
  },
});
