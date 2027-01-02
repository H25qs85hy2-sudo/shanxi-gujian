import type { GuidePace } from './guide-pace';

// 只在两张卡片间的空隙里混合。两侧各留一点稳定区，阅读线进入卡片时画面已经停稳。
export type Blend = { neighbor: HTMLElement; weight: number; linear: number };
export function betweenCards(
  cards: HTMLElement[],
  rects: DOMRect[],
  active: HTMLElement,
  line: number,
): Blend | undefined {
  const i = cards.indexOf(active);
  const here = rects[i];
  const down = line > here.bottom;
  const j = i + (down ? 1 : -1);
  if (!rects[j] || (!down && line >= here.top)) return;
  const gap = down ? rects[j].top - here.bottom : here.top - rects[j].bottom;
  if (gap <= 0) return;
  const distance = down ? line - here.bottom : here.top - line;
  const t = Math.min(0.5, (distance / gap - 0.08) / 0.84);
  if (t <= 0) return;
  return { neighbor: cards[j], linear: t, weight: t * t * (3 - 2 * t) };
}

function isHall(mode = '') {
  return ['', 'rows', 'voids', 'inside', 'fan'].includes(mode);
}

// 窄屏卡片在模型下方通过。卡片上沿越过阅读区时提前淡出，避免遮住模型。
export function fadeCards(cards: HTMLElement[], rects: DOMRect[], line: number, narrow: boolean) {
  cards.forEach((card, i) => {
    const r = rects[i];
    const offset = (r.top + r.height / 2 - line) / Math.max(1, r.height);
    const opacity = narrow && offset < -0.1 ? Math.max(0, 1 + (offset + 0.1) / 0.62) : 1;
    if (opacity < 1) card.style.setProperty('--leaving', opacity.toFixed(3));
    else card.style.removeProperty('--leaving');
    card.classList.toggle('sh-passed', opacity < 0.16);
  });
}

export type ShScrub = { from: string; to: string; weight: number };
export type ShCamera = { mode: string; away: number; ms?: number; now?: boolean; next?: string; weight?: number };
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const pair = (s: string) => ['bays', 'grids', 'roofs'].includes(s);
const photo = (s: string) => s === 'locate' || s === 'post';
const axisMode = (s: string) => ['gate', 'middle', 'main'].includes(s);

// 同一进度控制模型机位、图解构图和标注。点击从当下画面续走，滚动可在任意位置掉头。
export function sceneLayers(
  stage: HTMLElement, model: HTMLElement, axis: HTMLElement,
  movePair: (front: number, roof: number, grid: number, plans?: HTMLElement) => void,
) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const controls = stage.querySelectorAll<HTMLElement>('.sh-toolbar,.sh-caption');
  const mounted = new Map<string, HTMLElement>([
    ['hall', model],
    ['axis', axis],
  ]);
  const key = (mode: string) =>
    isHall(mode) ? 'hall' : ['gate', 'middle', 'main'].includes(mode) ? 'axis' : mode === 'roofs' ? 'bays' : mode;
  const get = (mode: string, init: (el: HTMLElement) => void) => {
    const id = key(mode);
    let el = mounted.get(id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'sh-layer';
      el.inert = true;
      stage.insertBefore(el, axis.nextSibling);
      mounted.set(id, el);
      init(el);
    }
    return el;
  };
  let weights = new Map<string, number>();
  let activeMode = '';
  let lastCamera: ShCamera | null = null;
  let frame = 0;
  function paint(prepare: (mode: string) => HTMLElement, now: boolean, ms?: number, scrub?: ShScrub) {
    const amount = (s: string) => weights.get(s) ?? 0;
    const sum = (match: (s: string) => boolean) => {
      let total = 0;
      for (const [s, w] of weights) if (match(s)) total += w;
      return Math.min(1, total);
    };
    const duo = sum(pair);
    const fan = amount('fan');
    const hall = sum(isHall);
    const plan = Math.max(0, hall - fan);
    // 三圣殿的孤立斜栱不能从大雄宝殿柱网中长出来。转场用原有的三圣殿檐下实拍承接。
    const bridge = Math.min(fan, plan) > 0 ? smooth(0.08, 0.43, Math.min(fan, plan)) : 0;
    if (bridge) prepare('locate');
    const mode = fan > plan ? 'fan' : ([...weights].find(([s]) => s !== 'fan' && isHall(s))?.[0] ?? '');
    const focus = Math.max(fan, plan);
    const departure = 1 - focus;
    // 三圣殿和两座大雄宝殿没有共用坐标。收起上方的实拍或斜栱，
    // 下方同一位置接入双殿，停在任意进度都不让两幅影像相互透叠。
    const shot = sum(photo);
    const crossing = duo > 0 && (fan > 0 || shot > 0);
    const exit = crossing ? duo : 0;
    const source = Math.max(1e-6, 1 - exit);
    const fadeOut = 1 - smooth(0.44, 0.72, exit);
    const axisWeight = sum(axisMode);
    const intro = amount('');
    const opening = axisWeight > 0 && intro > 0 && axisWeight + intro > .999;
    // 反解子项的缓动，给檐下对位、切出构件和转到俯视分配均匀的阅读距离。
    const diagonal = fan > 0 && shot > 0 && fan + shot > .999;
    const travel = diagonal ? .5 - Math.sin(Math.asin(1 - 2 * Math.min(fan, 1)) / 3) : 0;
    const center = smooth(.04, .43, travel);
    // 从实拍标记处逐渐让出空间，木构轮廓与照片不在中心重叠。
    const radius = 148 * smooth(.16, .86, travel) - 29;
    const alpha = diagonal ? smooth(.13, .54, travel) : opening ? 1 : (1 - bridge) * smooth(0.22, 0.78, hall / source) * fadeOut;
    // iframe 还包括下方的卡片区，裁切线须和图层在同一高度。
    const edge = `calc(${100 * exit}% + var(--in-bottom) * ${source})`;
    model.style.clipPath = crossing && alpha ? `inset(0 0 ${edge} 0)` : '';
    model.style.maskImage = crossing && alpha
      ? `linear-gradient(black calc(100% - ${edge} - 5%), transparent calc(100% - ${edge}))` : '';

    // 柱网和佛坛共用世界坐标，在模型内插值。不同对象之间才使用回拉机位。
    const route = scrub && isHall(scrub.from) && isHall(scrub.to) ? scrub : undefined;
    const camera: ShCamera | null = alpha > 0
      ? { mode: route?.from || mode || 'overview', ms, now, away: diagonal ? .35 * (1 - smooth(.3, 1, travel)) : smooth(0, bridge ? 0.55 : 0.72, departure),
          next: route?.to, weight: route?.weight }
      : null;
    if (camera?.mode !== lastCamera?.mode || camera?.away !== lastCamera?.away ||
        camera?.next !== lastCamera?.next || camera?.weight !== lastCamera?.weight) {
      lastCamera = camera;
      stage.dispatchEvent(new CustomEvent('sh-camera', { detail: camera }));
    }
    model.style.opacity = String(alpha);
    // 从大殿实景模型沿屋面展开轴线图，共用一道柔边，避免两套屋顶透叠。
    axis.style.opacity = opening ? '1' : String(smooth(0.22, 0.78, axisWeight));
    if (opening) {
      const front = 116 * smooth(.12, .88, axisWeight) - 8;
      const start = front - 7, end = front + 7;
      const boundary = (v: number) => 'calc(' + v + '% + var(--in-left, 0px) * ' + (1 - v / 100) + ')';
      model.style.maskImage = 'linear-gradient(to right, transparent ' + boundary(start) + ', black ' + boundary(end) + ')';
      axis.style.maskImage = 'linear-gradient(to right, black ' + start + '%, transparent ' + end + '%)';
    } else axis.style.maskImage = '';
    if (axisWeight) {
      // 沿入寺方向移动图幅。临近柱网时让大雄宝殿靠近画面中央。
      const toward = amount('main') - amount('gate');
      // 第一段由大殿屋脊回到中轴全图，最后一段沿相同的视线落到大雄宝殿柱网。
      const push = opening ? .53 * smooth(.03, .50, intro) : smooth(.06, .88, plan);
      for (const name of ['gate', 'middle', 'main']) {
        axis.style.setProperty('--sh-' + name, String(amount(name)));
      }
      axis.style.setProperty('--sh-context', String(1 - smooth(.02, .55, push)));
      axis.style.setProperty('--sh-axis-x', -1.8 * toward - 6 * push + '%');
      axis.style.setProperty('--sh-axis-y', 2.5 * toward + 41 * push + 23 * smooth(0, .53, intro) + '%');
      axis.style.setProperty('--sh-axis-k', String(1 + .022 * toward + .65 * push));
    }
    // 两寺之间的切换共用同一条曲线。先抬镜头，临近俯视时才让柱网接住殿身。
    const grid = amount('grids');
    const planMix = grid > 0 && grid < duo;
    const ink = smooth(0.55, 0.88, grid);
    for (const [id, el] of mounted) {
      if (el === model || el === axis) continue;
      const part =
        id === 'bays' ? amount('bays') + amount('roofs') : Math.max(amount(id), id === 'locate' ? bridge : 0);
      el.hidden = !part && el.inert;
      const compare = pair(id);
      const clip = compare ? `inset(${100 * source}% 0 0)` : `inset(0 0 ${100 * exit}% 0)`;
      // 上一画面退尽就释放整块对照区，左上角的复位按钮也能随标注一起生效。
      el.style.clipPath = crossing && part && fadeOut ? clip : '';
      if (photo(id)) el.style.maskImage = diagonal
        ? `radial-gradient(ellipse at 50% 46%, transparent ${radius}%, black ${radius + 28}%)` : '';
      if (!part) {
        el.style.opacity = '0';
        el.classList.add('sh-dim');
        continue;
      }
      const detail = id === 'bays' ? Math.max(amount('bays'), amount('roofs')) : amount(id);
      const reveal = diagonal ? 1 - smooth(.03, .2, travel) : smooth(crossing && compare ? 0.8 : 0.69, 0.97, detail);
      const opacity = compare
        ? (planMix ? (id === 'grids' ? ink : 1 - ink) : 1) * (crossing ? smooth(0.12, 0.45, duo) : smooth(0.22, 0.78, duo))
        : smooth(0.22, 0.78, part / source) * fadeOut;
      el.style.opacity = String(diagonal && photo(id) ? (1 - smooth(.39, .87, travel)) * part / shot : opacity);
      el.style.setProperty('--sh-detail', String(reveal));
      el.classList.toggle('sh-dim', reveal < .25);
      if (compare) {
        // 善化寺先占据视线，再让出半幅给华严寺。两殿使用相同的缩放率。
        // 新殿从下沿先露出屋脊，后随台明停稳。整段由同一个进度驱动，回滑可逆。
        el.style.setProperty('--sh-approach', String(crossing ? source * (.93 + .07 * source) : 0));
        el.style.setProperty('--sh-second', String(crossing ? smooth(0.54, 0.94, duo) : 1));
      } else {
        el.style.setProperty('--sh-center', String(center));
        el.style.setProperty('--sh-lift', String(exit));
        el.style.setProperty('--sh-photo-k', String(crossing ? 1 - .69 * exit : 1 + .14 * (1 - part)));
      }
    }
    if (mounted.has('bays')) movePair(amount('bays'), amount('roofs'), grid, mounted.get('grids'));
    // 让图注独立变化。把自定义属性放在整个舞台会使中轴的上千条瓦垄重复计算样式。
    const caption = String(smooth(crossing && pair(activeMode) ? 0.82 : 0.62, 0.96, amount(activeMode)));
    controls.forEach(el => el.style.opacity = caption);
  }
  function show(
    mode: string,
    neighbor: string | undefined,
    weight: number,
    immediate: boolean,
    prepare: (mode: string) => HTMLElement,
    timing?: GuidePace,
    scrub?: ShScrub,
  ) {
    cancelAnimationFrame(frame);
    const active = prepare(mode);
    if (neighbor !== undefined) prepare(neighbor);
    const before = activeMode;
    activeMode = mode;
    const same = key(before) === key(mode);
    const changeTemple = (before === 'fan') !== (mode === 'fan');
    // 同一画布内的柱网和佛坛、斜栱的两种角度交给三维相机插值。
    const direct = same && active === model && !changeTemple && [...weights.keys()].every(isHall);
    // 滚动给出的已经是当前帧；只有主动点按才按时间从眼下的位置接续。
    const duration = immediate || reduced.matches || direct
      ? 0
      : timing?.move ?? (changeTemple || pair(before) || pair(mode) ? 1020 : 740);
    for (const el of mounted.values()) el.inert = el !== active;
    const start = performance.now();
    const from = weights;
    const goal = new Map([[mode, 1 - weight]]);
    if (neighbor !== undefined) goal.set(neighbor, weight);
    const ids = new Set([...from.keys(), ...goal.keys()]);
    function tick(now: number) {
      const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      const u = smooth(0, 1, t);
      weights = new Map();
      for (const id of ids) {
        const w = (from.get(id) ?? 0) * (1 - u) + (goal.get(id) ?? 0) * u;
        if (w > 0) weights.set(id, w);
      }
      paint(prepare, immediate, timing?.move, scrub);
      if (t < 1) frame = requestAnimationFrame(tick);
      // 两张照片和柱网只创建一次。折返时复用解码结果与 SVG，隐藏的图层不参与排版。
    }
    tick(start);
  }
  return { get, show };
}
