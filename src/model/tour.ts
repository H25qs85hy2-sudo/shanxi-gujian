import { icon } from '../icons';
import { LAYERS, type Layer, type ModelTable } from './kit';
import type { View } from './viewer';

export interface TourStop {
  title: string;
  view: View;
  layer?: Layer;
  explode?: number;
}

/** 每一层讲哪个构件：画面里要看得清。没写的讲这一层的第一个；模型各自的例外写在 ViewerConfig.tourParts */
export type TourParts = Partial<Record<Layer, string>>;
const SPEAK: TourParts = { 铺作: 'huagong', 柱: 'zhu' };

/** 每站停多久：字多的多停一会儿（大约一秒读八个字，另留一秒半看画面） */
const stayFor = (text: string) => Math.max(4500, 1500 + text.length * 125);

function defaultStops(views: HTMLElement): TourStop[] {
  const inside = views.querySelector('[data-view="inside"]')?.textContent?.trim();
  return [
    { title: '正面整座', view: 'front' },
    { title: '斜看', view: 'corner', layer: '屋面' },
    { title: '檐下', view: 'eave', layer: '铺作' },
    ...(inside ? [{ title: inside, view: 'inside', layer: '梁架' } as const] : []),
    { title: '看柱', view: 'front', layer: '柱' },
    { title: '看台基', view: 'corner', layer: '台基' },
    { title: '拆开看层次', view: 'corner', explode: 0.5 },
  ];
}

function shortDescription(desc: string) {
  // 保留一两句原文，只在句末截断。首句较长时保留完整首句。
  const [first = '', second = ''] = desc.trim().match(/[^。！？]+(?:[。！？]+[”’」』）]?|$)/g) ?? [];
  return (first + second).length <= 60 ? first + second : first;
}

interface TourOptions {
  views: HTMLElement;
  stage: HTMLElement;
  table: ModelTable;
  stops?: TourStop[];
  parts?: TourParts;
  /** 拆开后从下往上的层名 */
  names?: string[];
  showButton: boolean;
  onStart: () => void;
  onStep: (stop: TourStop, part: string | null) => void;
  /** back：点了退出（不是自己动手接管画面），镜头退回导览之前的地方 */
  onStop: (finished: boolean, back: boolean) => void;
  settled: () => boolean;
}

export function createTour({ views, stage, table, stops, parts: speak, names = [...LAYERS], showButton, onStart, onStep, onStop, settled }: TourOptions) {
  const parts = Object.entries(table.parts);
  const route = (stops ?? defaultStops(views)).flatMap<{ stop: TourStop; part: string | null; text: string }>((stop) => {
    if (stop.explode) return [{ stop, part: null, text: `从下往上：${names.join('、')}` }];
    if (!stop.layer) return [{ stop, part: null, text: `${table.building} · ${table.precision}` }];
    const inLayer = parts.filter(([, part]) => part.layer === stop.layer && part.desc?.trim());
    const want = speak?.[stop.layer] ?? SPEAK[stop.layer];
    const entry = inLayer.find(([part]) => part === want) ?? inLayer[0];
    if (!entry) return [];
    const [part, { name, desc }] = entry;
    return [{ stop, part, text: `${name} · ${shortDescription(desc)}` }];
  });

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nc-tour-start';
  button.innerHTML = `${icon('play')}<span>带我看一遍</span>`;
  button.setAttribute('aria-controls', 'nc-tour');
  button.setAttribute('aria-expanded', 'false');
  if (showButton && route.length) views.append(button);

  const overlay = document.createElement('section');
  overlay.className = 'nc-tour';
  overlay.id = 'nc-tour';
  overlay.hidden = true;
  overlay.setAttribute('aria-label', '模型导览');
  overlay.innerHTML = `
    <div class="nc-tour-caption">
      <div aria-live="polite" aria-atomic="true">
        <p><strong></strong><span></span></p>
        <small>依据见“尺寸和依据”</small>
      </div>
    </div>
    <div class="nc-tour-progress" role="img"></div>
    <div class="nc-tour-controls" role="group" aria-label="导览控制">
      <button type="button" data-tour="prev">上一站</button>
      <button type="button" data-tour="pause">暂停</button>
      <button type="button" data-tour="next">下一站</button>
      <button type="button" data-tour="exit">退出</button>
    </div>`;
  stage.after(overlay);
  // 各站的字都叠在同一格里占位（看不见）：字幕按最高的一站留高度，按钮不上下跳，取景也只按一个高度让
  const caption = overlay.querySelector('.nc-tour-caption')!;
  for (const { stop, text } of route) {
    const ghost = caption.firstElementChild!.cloneNode(true) as HTMLElement;
    ghost.removeAttribute('aria-live');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.querySelector('strong')!.textContent = stop.title;
    ghost.querySelector('span')!.textContent = text;
    caption.append(ghost);
  }
  const layout = stage.parentElement!;
  const title = overlay.querySelector('strong')!;
  const text = overlay.querySelector('span')!;
  const basis = overlay.querySelector('small')!;
  const progress = overlay.querySelector('.nc-tour-progress')!;
  const prev = overlay.querySelector<HTMLButtonElement>('[data-tour="prev"]')!;
  const pause = overlay.querySelector<HTMLButtonElement>('[data-tour="pause"]')!;
  const next = overlay.querySelector<HTMLButtonElement>('[data-tour="next"]')!;
  const dots = route.map(() => document.createElement('span'));
  progress.append(...dots);

  let index = -1;
  let paused = false;
  let remaining = 0;
  let deadline = 0;
  function step(i: number) {
    const { stop, part, text: caption } = route[i];
    index = i;
    deadline = 0;
    remaining = stayFor(caption);
    title.textContent = stop.title;
    title.hidden = i === 0 && !part;
    text.textContent = caption;
    basis.hidden = !part;
    progress.setAttribute('aria-label', `第 ${i + 1} 站，共 ${route.length} 站：${stop.title}`);
    prev.setAttribute('aria-disabled', String(i === 0));
    next.setAttribute('aria-disabled', String(i === route.length - 1));
    dots.forEach((dot, j) => dot.classList.toggle('is-current', j === i));
    onStep(stop, part);
  }
  function start() {
    if (index >= 0 || !route.length) return;
    onStart();
    paused = false;
    pause.textContent = '暂停';
    overlay.hidden = false;
    layout.classList.add('nc-touring');
    button.setAttribute('aria-expanded', 'true');
    step(0);
  }
  function stop(finished = false, back = false) {
    if (index < 0) return;
    const returnFocus = overlay.contains(document.activeElement);
    index = -1;
    overlay.hidden = true;
    layout.classList.remove('nc-touring');
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus && button.isConnected) button.focus({ preventScroll: true });
    onStop(finished, back);
  }
  button.addEventListener('click', () => {
    if (index >= 0) {
      stop(false, true);
      return;
    }
    start();
    pause.focus({ preventScroll: true });
  });
  pause.addEventListener('click', () => {
    paused = !paused;
    pause.textContent = paused ? '继续' : '暂停';
    if (paused && deadline) {
      remaining = Math.max(0, deadline - performance.now());
      deadline = 0;
    }
  });
  prev.addEventListener('click', () => { if (index > 0) step(index - 1); });
  next.addEventListener('click', () => { if (index < route.length - 1) step(index + 1); });
  overlay.querySelector('[data-tour="exit"]')!.addEventListener('click', () => stop(false, true));

  return {
    get active() { return index >= 0; },
    start,
    stop,
    tick() {
      if (index < 0 || paused || !settled()) return;
      const now = performance.now();
      // 等镜头和模型停稳，再开始计算本站的停留时间。
      deadline ||= now + remaining;
      if (now < deadline) return;
      if (index + 1 < route.length) step(index + 1);
      else stop(true);
    },
  };
}
