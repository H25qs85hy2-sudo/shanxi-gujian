// 建筑抠图（data/cutouts.json，对原照片的改编，署名沿用原照片）：封面上弹出的图、地图上立在落点的图共用。
import { photosOf, sourceLink } from './photos';

export interface Cutout { file: string; photo?: string; render?: string; w?: number; h?: number; fill?: number; scale?: number }
export const CUTOUTS: Record<string, Cutout> =
  (Object.values(import.meta.glob('../../data/cutouts.json', { eager: true, import: 'default' }))[0] as { units?: Record<string, Cutout> } | undefined)?.units ?? {};

/**
 * 透明边多的（悬空寺斜着一条、五台山白塔、木塔、广胜寺飞虹塔细高）同样大的框里建筑只占四成，看着比别的小一圈：
 * 按不透明像素占比（fill）放大到和占六成的差不多，最多 1.3 倍（2026-12-19 作者指出悬空寺太小）
 */
export const fillBoost = (c?: Pick<Cutout, 'fill' | 'scale'>) => Math.min(1.3, Math.max(1, Math.sqrt(0.6 / (c?.fill ?? 0.6)))) * (c?.scale ?? 1);

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** 抠图的署名（CC BY / BY-SA 的授权条件）：作者、授权、改动、原图；没有对应照片的返回空 */
export function cutoutCredit(id: string) {
  const file = CUTOUTS[id]?.photo;
  const p = file && photosOf(id).find((x) => x.file === file);
  return p ? `${esc(p.author)} · ${esc(p.license)}（抠图修改）${sourceLink(p)}` : '';
}
