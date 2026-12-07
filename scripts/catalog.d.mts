// scripts/catalog.mjs 的类型（vite.config.ts 和 src/catalog.d.ts 用）
export interface CatalogEntry {
  id: string;
  unitId: string;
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
  coverAlt: string;
  /** 审核状态（建筑页 JSON 的 review 原文） */
  review: string;
}
export const REGIONS: string[];
export function catalog(): CatalogEntry[];
export function siteHeader(page: string, list?: CatalogEntry[]): string;
