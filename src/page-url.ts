// 建筑页的地址。站内链接一律写 building.html?id=<id>；构建时每座另有一份 building-<id>.html（vite.config.ts），
// 页头带自己的标题、说明、配图。给别人的地址（地址栏、二维码、手卡）都用后一种，转发出去才认得出是哪座。
// 开发服务器没有后一种，仍用 ?id=。
const file = (id: string) => (import.meta.env.PROD ? `building-${id}.html` : `building.html?id=${encodeURIComponent(id)}`);

export const buildingUrl = (id: string) => new URL('./' + file(id), location.href).href;

/** 现在这一页是哪座 */
export const buildingId = () => new URLSearchParams(location.search).get('id') ?? /\/building-([\w-]+?)(?:\.html)?$/.exec(location.pathname)?.[1] ?? '';

/** 从 building.html?id= 进来的，地址栏换成这座自己的地址，其余参数和 #锚点照留 */
export function useOwnUrl(id: string) {
  if (!import.meta.env.PROD || !new URLSearchParams(location.search).has('id')) return;
  const url = new URL(location.href);
  url.pathname = new URL(buildingUrl(id)).pathname;
  url.searchParams.delete('id');
  history.replaceState(history.state, '', url);
}
