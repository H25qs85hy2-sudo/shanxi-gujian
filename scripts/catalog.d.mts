// scripts/catalog.mjs 的类型（vite.config.ts 和 src/catalog.d.ts 用）
export interface CatalogEntry {
  id: string;
  unitId: string;
  /** 建筑页讲的单体（curated.json 这个单位 buildings 里的 id） */
  buildingId: string;
  name: string;
  tier: string;
  region: string;
  place: string;
  year: number | null;
  era: string;
  /** buildingId 那座单体自己的年代；没有确切年份是空串 */
  hallEra: string;
  /** 有按测绘尺寸（或示意）的 3D 模型 */
  model: boolean;
  /** 模型页的 id（一页讲几座殿时有几个），没有模型是空数组 */
  models: string[];
  /** 坐标（Wikidata，units.json 的 location）；没有是 null */
  lat: number | null;
  lng: number | null;
  /** 名录里的年代原文 */
  recordEra: string;
  /** public/photos/ 下中图的路径；没有照片是 null */
  cover: string | null;
  /** 卡片照片的 object-position（photos.json 的 focus.card）；没写是空串 */
  coverPos: string;
  coverAlt: string;
  /** 没有照片时用的示意线稿（public/ 下的路径，cutouts.json 里带 render 的）；有照片是 null */
  sketch: string | null;
  unitName: string;
  highlights: string[];
  halls: (import('../src/map/search').Hall & { photo?: { file: string; caption: string; pos: string } })[];
  /** 审核状态（建筑页 JSON 的 review 原文） */
  review: string;
}
export const REGIONS: string[];
export function catalog(): CatalogEntry[];
export interface ModelEntry {
  /** 模型页的 id */
  id: string;
  name: string;
  /** 年代，如“唐大中十一年”；没有确切年份是“名录作“辽、金”” */
  era: string;
  /** 精度：依据图纸复原 / 示意 */
  precision: string;
  /** 讲它的建筑页 id */
  page: string;
}
export function modelList(list?: CatalogEntry[]): ModelEntry[];
export function modelSignature(id: string): string;
/** 建筑页先出头图的内联脚本（按 id 预先拼好的头图 HTML） */
export function earlyBannerScript(): string;
export function shapeWait(id: string): string;
export function siteHeader(page: string, list?: CatalogEntry[]): string;
