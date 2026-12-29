// 示意小图要摆的参数：形制、年代换成屋顶变形器的状态。纯计算，不读三维程序，
// 建筑页等只需要参数、不画图的地方从这里取，免得为一张小图提前下载 three.js（画图在 thumbs.ts）。
import type { MorphState } from '../roof/params';
import type { Building, Unit } from './data';

/** 有对应示意的形制；塔、楼阁之类屋顶变形器做不出来（塔按形制跳过，楼阁、十字顶在 curated.json 里写 noSketch） */
const BASE_FORMS: Record<string, Partial<MorphState>> = {
  庑殿: { t: 0, g: 0 },
  歇山: { t: 0.45, g: 0 },
  悬山: { t: 1, g: 0 },
  硬山: { t: 1, g: 1 },
  攒尖: { t: 0, g: 0, zj: 1 },
};

/** 古建入门和建筑页的屋顶释义共用同一座示意殿堂。 */
export function shapeState(form: string): MorphState {
  return { t: 0, g: 0, era: 0.4, dbl: 0, jp: 0, zj: 0, ...(form === '重檐' ? { ...BASE_FORMS.歇山, dbl: 1 } : BASE_FORMS[form]) };
}

/**
 * 年份换成屋顶变形器的时代滑块：滑块上唐、宋、清三个参照点分别取佛光寺东大殿（857）、
 * 《营造法式》（1103）、《工程做法》（1734），见 src/roof/references.ts。参照点之间按年份线性插。
 */
export function eraOfYear(year: number) {
  if (year <= 857) return 0;
  if (year <= 1103) return (0.4 * (year - 857)) / (1103 - 857);
  return Math.min(1, 0.4 + (0.6 * (year - 1103)) / (1734 - 1103));
}

export interface Thumb {
  building: Building;
  state: MorphState;
  /** 说明这张示意按什么摆的 */
  caption: string;
}

/** 屋顶变形器的网址，进去就摆好这个形制和时代；embed 时去掉站点页头（嵌在建筑页里） */
export function morphHref(s: MorphState, embed = false) {
  const form = s.zj ? '攒尖' : s.g ? '硬山' : s.t >= 1 ? '悬山' : s.t > 0 ? '歇山' : '庑殿';
  return `./roof.html?${embed ? 'embed&' : ''}form=${encodeURIComponent(form)}&era=${s.era.toFixed(2)}${s.dbl ? '&dbl=1' : ''}`;
}

/** 单位里第一座能画示意的单体 */
export function thumbFor(u: Unit, hallId?: string): Thumb | null {
  for (const b of u.curated?.buildings ?? []) {
    if (hallId && b.id !== hallId) continue;
    const forms = b.form?.value ?? [];
    if (b.noSketch || forms.includes('塔')) continue;
    const baseName = forms.find((f) => f in BASE_FORMS);
    if (!baseName) continue;
    const year = b.year?.value ?? u.era.year;
    const dbl = forms.includes('重檐') ? 1 : 0;
    const state: MorphState = { t: 0, g: 0, era: eraOfYear(year), dbl, jp: 0, zj: 0, ...BASE_FORMS[baseName] };
    const yearText = b.year ? b.year.label : `名录作“${u.record.era}”`;
    return { building: b, state, caption: `${b.name}：${dbl ? '重檐' : ''}${baseName}顶，${yearText}` };
  }
  return null;
}
