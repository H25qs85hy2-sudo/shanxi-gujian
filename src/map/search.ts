// 地图和目录共用。多词搜索先核对单位信息，剩下的词必须能由同一座单体解释。
import type { Unit } from './data';
import { parseEra, type EraGroup } from './era';

export interface Hall {
  id: string;
  name: string;
  era: string;
  year: number | null;
  forms: string[];
  highlights: string[];
  model?: string;
}
export interface Hit {
  u: Unit;
  score: number;
  via?: string;
  hall?: Hall;
  halls?: Hall[];
  unitHighlight?: boolean;
}

export const normalizeSearch = (s: string) => s.toLowerCase().replace(/[\s·・,，、。（）()“”"]/g, '');
const DYNASTIES = '夏 商 周 西周 东周 秦 汉 西汉 东汉 晋 北魏 东魏 北齐 北周 隋 唐 五代 后梁 后唐 后晋 后汉 后周 北汉 宋 北宋 南宋 辽 金 元 明 清'.split(' ');
export function dynastyOf(word: string) {
  if (DYNASTIES.includes(word)) return word;
  const bare = word.replace(/(代|朝|时期|十国)$/, '');
  return DYNASTIES.includes(bare) ? bare : undefined;
}
const firstDynasty = (label: string) => /^(北汉|后[梁唐晋汉周]|五代|[北南]?宋|[隋唐辽金元明清])/.exec(label)?.[1];
const sameDynasty = (d: string, actual: string) =>
  d === actual || (d === '五代' && /^(北汉|后.)$/.test(actual)) || (d === '宋' && /^[北南]宋$/.test(actual));
const recordNames = (era: string) => era.match(/西周|东周|西汉|东汉|北魏|东魏|北齐|北周|北汉|后[梁唐晋汉周]|五代|[北南]?宋|[夏商周秦汉晋隋唐辽金元明清]/g) ?? [];
// 名录多朝并列或跨朝时，不能给没有纪年的某一座殿指定朝代。
function hallDynasty(h: Hall, record: string) {
  return h.era ? firstDynasty(h.era) : dynastyOf(record);
}
export function hallGroup(h: Hall, record: string): EraGroup | undefined {
  const d = hallDynasty(h, record);
  if (!d) return undefined;
  if (sameDynasty('五代', d)) return '唐五代';
  return parseEra(d === '南宋' ? '宋' : d).group;
}
export function hallsOf(u: Unit): Hall[] {
  return (u.curated?.buildings ?? []).map((b) => ({
    id: b.id, name: b.name, era: b.year?.label ?? '', year: b.year?.value ?? null,
    forms: b.form?.value ?? [], highlights: b.highlights?.value ?? [],
  }));
}

interface Entry {
  unitName: string;
  name: string;
  region: string;
  place: string;
  recordEra: string;
  highlights: string[];
  halls: Hall[];
  buildingId?: string;
}
export const wordsOf = (s: string) => s.split(/[\s,，、]+/).map(normalizeSearch).filter(Boolean);
export function matchEntry(e: Entry, words: string[]): Omit<Hit, 'u'> | undefined {
  const name = normalizeSearch(e.unitName);
  const page = normalizeSearch(e.name);
  const place = normalizeSearch(e.place);
  const rest: string[] = [];
  let score = 0;
  let via: string | undefined;
  for (const w of words) {
    // 单搜“晋”仍能找到晋祠。带朝代后缀或组合条件时优先匹配年代。
    if (dynastyOf(w) && !(words.length === 1 && name.includes(w) && w === '晋')) rest.push(w);
    else if (name.includes(w)) score += name === w ? 0 : name.startsWith(w) ? 1 : 2;
    else if (e.region.includes(w) || place.includes(w)) score += 4;
    else if (page.includes(w) && !e.halls.some((h) => w.includes(h.name))) {
      score += 2.5;
      via = e.name;
    } else rest.push(w);
  }
  if (!rest.length) return { score, via };
  const halls = e.halls.filter((h) => rest.every((w) => {
    const d = dynastyOf(w);
    if (d) return sameDynasty(d, hallDynasty(h, e.recordEra) ?? '');
    return normalizeSearch(name + h.name).includes(w) || (e.buildingId === h.id && page.includes(w))
      || h.era.includes(w) || [...h.forms, ...h.highlights].some((t) => t.includes(w) || t + '顶' === w);
  }));
  if (halls.length) return { score: score + 3, via: halls[0].name, hall: halls[0], halls };
  // 整处的看点不能和任一单体的形制拼接。
  if (rest.every((w) => e.highlights.includes(w))) return { score: score + 4, via, unitHighlight: true };
  if (rest.every((w) => {
    const d = dynastyOf(w);
    return d ? !e.halls.some((h) => h.era) && recordNames(e.recordEra).some((x) => sameDynasty(d, x)) : e.recordEra.includes(w);
  })) return { score: score + 5, via };
  return undefined;
}

export function makeIndex(units: Unit[], pages: Map<string, { name: string; buildingId: string; place: string; tier: string }>) {
  const entries = units.map((u) => ({
    u, unitName: u.name, name: pages.get(u.id)?.name ?? '', buildingId: pages.get(u.id)?.buildingId,
    region: u.region, place: [u.record.prefecture + u.record.county, pages.get(u.id)?.place,
      pages.get(u.id)?.tier === 'S' ? '旗舰|S级' : pages.has(u.id) ? '标准|A级' : '名录|B级'].join('|'), recordEra: u.record.era,
    highlights: u.curated?.highlights?.value ?? [], halls: hallsOf(u),
  }));
  return function search(q: string): Hit[] {
    const words = wordsOf(q);
    if (!words.length) return [];
    const hits: Hit[] = [];
    for (const e of entries) {
      const hit = matchEntry(e, words);
      if (hit) hits.push({ u: e.u, ...hit });
    }
    const group = ({ u, score }: Hit) => {
      const tier = u.curated?.tier ?? u.curated?.suggested;
      return score === 0 ? 0 : tier === 'S' ? 1 : tier === 'A' ? 2 : 3;
    };
    return hits.sort((a, b) => group(a) - group(b) || a.score - b.score || a.u.litYear - b.u.litYear);
  };
}
