// “年代”页的播放：把从唐到清排成一段段。
// 名录多半只记到朝代，时间轴上都算在那个朝代开始的那一年。照年份匀速走，几百处就挤在五个瞬间里一起亮。
// 所以按朝代走：空档快些带过；到了一个朝代，年份停住，这一批从北到南依次亮；旗舰有确切年代，亮起时停一下、写出名字。
import type { Unit } from './data';

export interface PlayStep {
  kind: 'run' | 'flag' | 'batch';
  /** 从哪一年走到哪一年；停住的两段（flag、batch）前后一样 */
  from: number;
  to: number;
  dur: number;
  /** batch：依次亮起的单位，从北到南 */
  ids?: string[];
  /** 停住时地图上写的话 */
  lines?: string[];
}

/** 一年里一起亮的有这么多处才算“一批” */
const BATCH_MIN = 8;
/** 空档每秒走多少年 */
const YEARS_PER_SEC = 260;
const DYNASTY: Record<number, string> = { 618: '唐代', 907: '五代', 960: '宋代', 1115: '金代', 1271: '元代', 1368: '明代', 1644: '清代' };

/**
 * @param list 图上会亮的单位（已按筛选条件挑过）
 * @param flagLine 旗舰亮起时写的话，不是旗舰返回 undefined
 */
export function buildPlan(list: Unit[], from: number, max: number, flagLine: (u: Unit) => string | undefined): PlayStep[] {
  const byYear = new Map<number, Unit[]>();
  for (const u of list) {
    if (u.litYear < from) continue;
    const y = Math.min(u.litYear, max);
    byYear.set(y, [...(byYear.get(y) ?? []), u]);
  }
  const steps: PlayStep[] = [];
  let at = from;
  const run = (to: number) => {
    if (to > at) steps.push({ kind: 'run', from: at, to, dur: ((to - at) / YEARS_PER_SEC) * 1000 });
    at = to;
  };
  for (const y of [...byYear.keys()].sort((a, b) => a - b)) {
    const here = byYear.get(y)!;
    const lines = here.map(flagLine).filter((s): s is string => !!s);
    const batch = here.length >= BATCH_MIN || y === max;
    if (!batch && !lines.length) continue;
    // 停住的那一年之前先走到前一年，免得这一批在走到时就一起亮了
    run(batch ? Math.max(at, y - 1) : y);
    if (batch) {
      at = y;
      const ids = [...here].sort((a, b) => (b.location?.lat ?? 0) - (a.location?.lat ?? 0)).map((u) => u.id);
      const text = y === max ? `民国以后的 ${ids.length} 处` : `名录只记到${DYNASTY[y] ?? `${y} 年`}的 ${ids.length} 处`;
      steps.push({ kind: 'batch', from: y, to: y, dur: 850 + ids.length * 14, ids, lines: [text, '从北到南依次亮起'] });
    } else steps.push({ kind: 'flag', from: y, to: y, dur: 700 + lines.length * 450, lines });
  }
  run(max);
  return steps;
}

export const planLength = (plan: PlayStep[]) => plan.reduce((s, p) => s + p.dur, 0);

/** 播到第 ms 毫秒时在哪一段、哪一年；batch 段还给出亮到第几处 */
export function planAt(plan: PlayStep[], ms: number) {
  let t = ms;
  for (const step of plan) {
    if (t < step.dur) {
      const k = t / step.dur;
      // 最后三百多毫秒留给这一批亮完、看一眼
      const lit = step.ids ? Math.ceil(step.ids.length * Math.min(1, t / (step.dur - 350))) : 0;
      return { step, year: Math.round(step.from + (step.to - step.from) * k), lit };
    }
    t -= step.dur;
  }
  return null;
}

/** 从某一年接着播：那一年在第几毫秒 */
export function planSeek(plan: PlayStep[], year: number) {
  let t = 0;
  for (const p of plan) {
    if (p.from <= year && year <= p.to) return t + (p.to > p.from ? ((year - p.from) / (p.to - p.from)) * p.dur : 0);
    if (p.from > year) return t;
    t += p.dur;
  }
  return 0;
}
