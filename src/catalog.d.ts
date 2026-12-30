// 建筑页目录（vite.config.ts 的虚拟模块，内容由 scripts/catalog.mjs 生成）
declare module 'virtual:catalog' {
  const list: import('../scripts/catalog.d.mts').CatalogEntry[];
  export default list;
}

// 有模型页的几座（同上，内容是 modelList()）
declare module 'virtual:models' {
  const list: import('../scripts/catalog.d.mts').ModelEntry[];
  export default list;
}

declare module 'virtual:datong-plans' {
  const plans: { xs: number[]; zs: number[]; inner: [number, number][]; foot: number; top: number }[];
  export default plans;
}
