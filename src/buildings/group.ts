import type list from 'virtual:catalog';
import { crossLink } from '../map/discovery';
import type { Hall } from '../map/search';

export type Item = (typeof list)[number] & { focusId?: string; matching?: Hall[] };
export const page = (b: Item) => b.focusId
  ? `${crossLink(true, new URLSearchParams(location.search))}&hall=${encodeURIComponent(b.focusId)}#${encodeURIComponent(b.unitId)}`
  : `./building.html?id=${encodeURIComponent(b.id)}`;

/** 搜到同一处的另一座殿时，不借用主殿的图像、年代或模型。 */
export function matchedItem(b: Item, halls: Hall[]): Item {
  const h = b.halls.find((h) => h.id === halls[0]?.id);
  if (!h || (h.id === b.buildingId && b.halls.length === 1)) return b;
  const primary = h.id === b.buildingId;
  const unit = b.unitName.replace(/（.*）$/, '');
  return {
    ...b, matching: halls, focusId: primary && halls.length === 1 ? undefined : h.id, buildingId: h.id,
    name: unit.endsWith(h.name) ? unit : unit + '·' + h.name,
    year: h.year, era: h.era || `名录作“${b.recordEra}”`, hallEra: h.era,
    model: !!h.model, models: h.model ? [h.model] : [],
    cover: h.photo?.file.replace(/\.jpg$/, '-m.jpg') ?? null,
    coverAlt: h.photo?.caption ?? '', coverPos: h.photo?.pos ?? '', sketch: primary ? b.sketch : null,
  };
}
