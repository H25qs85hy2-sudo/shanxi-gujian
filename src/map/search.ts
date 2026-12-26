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

const DYNASTIES = '夏 商 周 西周 东周 秦 汉 西汉 东汉 晋 北魏 东魏 北齐 北周 隋 唐 五代 后唐 后晋 后汉 后周 北汉 宋 北宋 辽 金 元 明 清'.split(' ');
/** “唐代”“宋朝”去掉“代”“朝”；本身就是朝代名的原样返回，别的返回 undefined */
export function dynastyOf(word: string) {
  if (DYNASTIES.includes(word)) return word;
  const bare = word.replace(/[代朝]$/, '');
  return DYNASTIES.includes(bare) ? bare : undefined;
}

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

  /** 一个词在一处单位里命中得怎样：越小越好，没命中是 Infinity */
  function matchWord(e: Entry, word: string): { score: number; via?: string } {
    const k = normalizeSearch(word);
    if (!k) return { score: 0 };
    if (e.name === k) return { score: 0 };
    if (e.name.startsWith(k)) return { score: 1 };
    if (e.name.includes(k)) return { score: 2 };
    const a = e.alt.find((x) => x.key.includes(k));
    if (a) return { score: a.key.startsWith(k) ? 2.5 : 3, via: a.label };
    if (e.place.includes(k)) return { score: 4 };
    if (e.era.includes(dynastyOf(k) ?? k)) return { score: 5 };
    return { score: Infinity };
  }

  return function search(q: string): Hit[] {
    // 空格隔开的几个词要都命中（“平遥 明”）
    const words = q.split(/\s+/).filter((w) => normalizeSearch(w));
    if (!words.length) return [];
    const hits: Hit[] = [];
    for (const u of entries) {
      const found = words.map((w) => matchWord(u, w));
      const score = found.reduce((sum, f) => sum + f.score, 0);
      if (score === Infinity) continue;
      hits.push({ u: u.u, score, via: found.find((f) => f.via)?.via });
    }
    // 名字正好就是这个词的最前；然后是已整理的（旗舰、标准），再是其余；同一档按命中的地方，再按年代早晚
    const group = ({ u, score }: Hit) => {
      const tier = u.curated?.tier ?? u.curated?.suggested;
      return score === 0 ? 0 : tier === 'S' ? 1 : tier === 'A' ? 2 : 3;
    };
    return hits.sort((a, b) => group(a) - group(b) || a.score - b.score || a.u.litYear - b.u.litYear);
  };
}
