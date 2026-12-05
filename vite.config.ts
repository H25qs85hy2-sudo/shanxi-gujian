import { defineConfig } from 'vite';

// base 用相对路径，这样部署在 GitHub Pages 的子路径下也能正常加载
export default defineConfig({
  base: './',
  build: {
    // 字体子集的分片很小，默认会被塞进 CSS 里，那样每页都要一次下完；字体文件一律单独放，用到哪片才下载
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    rollupOptions: {
      // 多页：屋顶变形器、地图、建筑页（?id= 选哪座）、南禅寺、佛光寺模型
      input: {
        index: 'index.html',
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
        intro: 'intro.html',
      },
    },
  },
});
