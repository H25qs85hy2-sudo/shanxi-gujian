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
  /** 有按测绘尺寸（或示意）的 3D 模型 */
  model: boolean;
  /** public/photos/ 下中图的路径；没有照片是 null */
  cover: string | null;
  /** 卡片照片的 object-position（photos.json 的 focus.card）；没写是空串 */
  coverPos: string;
  coverAlt: string;
  /** 审核状态（建筑页 JSON 的 review 原文） */
  review: string;
}
export const REGIONS: string[];
export function catalog(): CatalogEntry[];
/** 建筑页先出头图的内联脚本（按 id 预先拼好的头图 HTML） */
export function earlyBannerScript(): string;
export function siteHeader(page: string, list?: CatalogEntry[]): string;
