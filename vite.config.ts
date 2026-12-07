import { defineConfig, type Plugin } from 'vite';
import { catalog, siteHeader } from './scripts/catalog.mjs';

// 页头导航和建筑页目录：只在 scripts/catalog.mjs 一处维护。
// 每个页面 HTML 里的 <header class="site-header">…</header> 在构建（和开发服务器）时换成生成的页头；
// 页面代码要用目录时 import 'virtual:catalog'。开发服务器下加了建筑页 JSON，要重开 npm run dev 导航才更新。
function site(): Plugin {
  const ID = 'virtual:catalog';
  return {
    name: 'guanjin-site',
    resolveId: (id) => (id === ID ? '\0' + ID : undefined),
    load(id) {
      if (id !== '\0' + ID) return;
      return `export default ${JSON.stringify(catalog())};`;
    },
    transformIndexHtml(html, ctx) {
      const page = ctx.filename.split(/[\\/]/).pop()!.replace(/\.html$/, '');
      const withHeader = html.replace(/<header class="site-header">[\s\S]*?<\/header>/, () => siteHeader(page));
      return withHeader.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, (head) => {
        const hasIcon = /<link\b[^>]*\srel\s*=\s*(?:"(?:[^"]*\s)?icon(?:\s[^"]*)?"|'(?:[^']*\s)?icon(?:\s[^']*)?'|icon(?=[\s/>]))/i.test(head);
        return hasIcon ? head : head.replace(/<\/head>$/i, '  <link rel="icon" href="./favicon.svg" type="image/svg+xml" />\n  </head>');
      });
    },
  };
}

// base 用相对路径，这样部署在 GitHub Pages 的子路径下也能正常加载
export default defineConfig({
  base: './',
  plugins: [site()],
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
        compare: 'compare.html',
        intro: 'intro.html',
      },
    },
  },
});
