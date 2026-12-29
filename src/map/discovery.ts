// 同一份结果用于搜索建议、地图点位、筛选计数和建筑目录。空数组表示命中整处，undefined 才是未命中。
import catalog from 'virtual:catalog';
import type { Mark } from '../marks';
import { FORMS, HIGHLIGHTS, REGIONS, units, type Unit } from './data';
import { ERA_GROUPS } from './era';
import { hallGroup, hallsOf, makeIndex, wordsOf, type Hit, type Hall } from './search';
import { rankOf } from './view';

export const RANK_GROUPS = ['旗舰', '标准', '名录'] as const;
export const rankGroup = (u: Unit) => {
  const r = rankOf(u);
  return r === 'S' || r === 'S?' ? '旗舰' : r === 'A' ? '标准' : '名录';
};
export const CATEGORIES = [...new Set(units.map((u) => u.record.category))];
export const URL_KEYS = { region: 'region', rank: 'tier', era: 'period', cat: 'cat', form: 'shape', hl: 'see' } as const;
const handoffKey = 'guanjin-explore-transfer';

// “想去 / 去过”只在同一标签页跳转时交接一次，后退或刷新从本条历史记录恢复。
function receiveMarks(): Set<Mark> {
  let marks = history.state?.discoveryMarks;
  try {
    const saved = JSON.parse(sessionStorage.getItem(handoffKey) ?? 'null');
    sessionStorage.removeItem(handoffKey);
    if (saved?.href === location.href && Date.now() - saved.at < 60000) marks = saved.marks;
  } catch { /* 浏览器可禁用存储 */ }
  return new Set((['want', 'been'] as const).filter((m) => Array.isArray(marks) && marks.includes(m)));
}
export function shareMarks(selected: Set<Mark>) {
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('a[data-discovery], #bl-atlas a[href^="./?map"]');
    if (!link || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    try {
      sessionStorage.setItem(handoffKey, JSON.stringify({ href: link.href, at: Date.now(), marks: [...selected] }));
    } catch { /* 仍可按网址恢复公开条件 */ }
  });
}
export function readFilters(params: URLSearchParams) {
  const read = <T extends string>(key: string, options: readonly T[]) => {
    const want = params.get(key)?.split(',').map((v) => v.trim()) ?? [];
    return new Set(options.filter((v) => want.includes(v)));
  };
  return {
    region: read(URL_KEYS.region, REGIONS), rank: read(URL_KEYS.rank, RANK_GROUPS),
    era: read(URL_KEYS.era, ERA_GROUPS), cat: read(URL_KEYS.cat, CATEGORIES),
    form: read(URL_KEYS.form, FORMS), hl: read(URL_KEYS.hl, HIGHLIGHTS), mark: receiveMarks(),
  };
}
export type Filters = ReturnType<typeof readFilters>;
export function writeFilters(params: URLSearchParams, f: Filters, query: string) {
  for (const [k, key] of Object.entries(URL_KEYS)) {
    const set = f[k as keyof typeof URL_KEYS];
    if (set.size) params.set(key, [...set].join(','));
    else params.delete(key);
  }
  if (query) params.set('q', query);
  else params.delete('q');
  const marks = [...f.mark];
  if (marks.join() !== (history.state?.discoveryMarks ?? []).join()) {
    history.replaceState({ ...history.state, discoveryMarks: marks }, '');
  }
}
export function crossLink(toMap: boolean, params: URLSearchParams) {
  const out = new URLSearchParams();
  if (toMap) out.set('map', '');
  for (const k of [...Object.values(URL_KEYS), 'q', 'year', 'view']) {
    const value = params.get(k);
    if (value) out.set(k, value);
  }
  return (toMap ? './' : './buildings.html') + (out.size ? '?' + out.toString().replace(/^map=/, 'map') : '');
}

export const allHalls = new Map(units.map((u) => [u.id, hallsOf(u)]));
const search = makeIndex(units, new Map(catalog.map((b) => [b.unitId, b])));
export function hitsFor(q: string) {
  return wordsOf(q).length ? new Map(search(q).map((h) => [h.u.id, h])) : undefined;
}
export function matchingHalls(u: Unit, f: Filters, mark?: Mark, hits?: Map<string, Hit>): Hall[] | undefined {
  const hit = hits?.get(u.id);
  if (hits && !hit) return;
  if (f.region.size && !f.region.has(u.region)) return;
  if (f.rank.size && !f.rank.has(rankGroup(u))) return;
  if (f.mark.size && (!mark || !f.mark.has(mark))) return;
  if (f.cat.size && !f.cat.has(u.record.category)) return;
  if (!f.form.size && !f.hl.size && !hit?.halls) {
    if (!f.era.size || f.era.has(u.era.group)) return [];
    return;
  }
  if (hit?.unitHighlight && (f.form.size || f.era.size)) return;
  const halls = (hit?.halls ?? allHalls.get(u.id)!).filter((h) => {
    if (f.form.size && !h.forms.some((v) => f.form.has(v))) return false;
    if (f.hl.size && !h.highlights.some((v) => f.hl.has(v))) return false;
    if (!f.era.size) return true;
    const group = hallGroup(h, u.record.era);
    return group && f.era.has(group);
  });
  if (halls.length) return halls;
  if (!hit?.halls && !f.form.size && !f.era.size && u.curated?.highlights?.value.some((v) => f.hl.has(v))) return [];
}

const recentKey = 'guanjin-recent-searches';
export const commonQueries = ['大同 壁画', '晋北 金', '善化寺 庑殿', '佛光寺 悬山'];
export function recentQueries(): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
    if (Array.isArray(arr)) return arr.filter((v) => typeof v === 'string' && v.length <= 60).slice(0, 4);
  } catch { /* 存储不可用不影响搜索 */ }
  return [];
}
export function rememberQuery(q: string) {
  try {
    if (!q) localStorage.removeItem(recentKey);
    else if (q.length <= 60) localStorage.setItem(recentKey, JSON.stringify([q, ...recentQueries().filter((v) => v !== q)].slice(0, 4)));
  } catch { /* 仅在本机保存确认搜索过的词 */ }
}
