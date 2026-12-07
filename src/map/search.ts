// 地图上的搜索：按名称、建筑页名、单体名、市县、年代找国保单位。
// 只用名录和已整理的数据里本来就有的字（例如建筑页名“千佛庵（小西天）”），不另编别名。
import type { Unit } from './data';

export interface Hit {
  u: Unit;
  /** 越小越靠前 */
  score: number;
  /** 命中的不是名录名时，写命中了什么（建筑页名、单体名） */
  via?: string;
}

export const normalizeSearch = (s: string) => s.toLowerCase().replace(/[\s·・,，、。（）()“”"]/g, '');

interface Entry {
  u: Unit;
  name: string;
  /** 建筑页名、单体名 */
  alt: { label: string; key: string }[];
  /** 市县、年代、类别 */
  place: string;
  era: string;
}

export function makeIndex(units: Unit[], pageNames: Map<string, string>) {
  const entries: Entry[] = units.map((u) => {
    const alt = new Map<string, string>();
    const page = pageNames.get(u.id);
    if (page && normalizeSearch(page) !== normalizeSearch(u.name)) alt.set(normalizeSearch(page), page);
    for (const b of u.curated?.buildings ?? []) {
      // 单体名大多是“大殿”“东大殿”，单独搜意义不大，和单位名连起来也能搜到
      alt.set(normalizeSearch(u.name + b.name), `${u.name}${b.name}`);
      if (b.name.length >= 3) alt.set(normalizeSearch(b.name), b.name);
    }
    return {
      u,
      name: normalizeSearch(u.name),
      alt: [...alt].map(([key, label]) => ({ key, label })),
      place: normalizeSearch(u.record.prefecture + u.record.county),
      era: normalizeSearch(u.record.era),
    };
  });

  return function search(q: string): Hit[] {
    const k = normalizeSearch(q);
    if (!k) return [];
    const hits: Hit[] = [];
    for (const e of entries) {
      let score = Infinity;
      let via: string | undefined;
      if (e.name === k) score = 0;
      else if (e.name.startsWith(k)) score = 1;
      else if (e.name.includes(k)) score = 2;
      else {
        const a = e.alt.find((x) => x.key.includes(k));
        if (a) {
          score = a.key.startsWith(k) ? 2.5 : 3;
          via = a.label;
        } else if (e.place.includes(k)) score = 4;
        else if (e.era.includes(k)) score = 5;
      }
      if (score === Infinity) continue;
      // 同一档里：已整理的（S、A）在前，再按亮起的年代早晚
      const tier = e.u.curated?.tier ?? e.u.curated?.suggested;
      score += tier === 'S' ? 0 : tier === 'A' ? 0.1 : 0.2;
      hits.push({ u: e.u, score, via });
    }
    return hits.sort((a, b) => a.score - b.score || a.u.litYear - b.u.litYear);
  };
}
