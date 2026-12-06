// 建筑页目录（vite.config.ts 的虚拟模块，内容由 scripts/catalog.mjs 生成）
declare module 'virtual:catalog' {
  const list: import('../scripts/catalog.d.mts').CatalogEntry[];
  export default list;
}
