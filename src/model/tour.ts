import { icon } from '../icons';
import type { Layer, ModelTable } from './kit';
import type { View } from './viewer';

export interface TourStop {
  title: string;
  view: View;
  layer?: Layer;
  explode?: number;
}

const STOP_MS = 4500;

function defaultStops(views: HTMLElement): TourStop[] {
  const inside = views.querySelector('[data-view="inside"]')?.textContent?.trim();
  return [
    { title: '正面整座', view: 'front' },
    { title: '斜看', view: 'corner', layer: '屋面' },
    { title: '檐下', view: 'eave', layer: '铺作' },
    ...(inside ? [{ title: inside, view: 'inside', layer: '梁架' } as const] : []),
    { title: '看柱', view: 'front', layer: '柱' },
    { title: '看台基', view: 'corner', layer: '台基' },
    { title: '拆开看层次', view: 'corner', layer: '椽', explode: 0.5 },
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
  showButton: boolean;
  onStart: () => void;
  onStep: (stop: TourStop, part: string | null) => void;
  onStop: (finished: boolean) => void;
  settled: () => boolean;
}

export function createTour({ views, stage, table, stops, showButton, onStart, onStep, onStop, settled }: TourOptions) {
  const parts = Object.entries(table.parts);
  const route = (stops ?? defaultStops(views)).flatMap<{ stop: TourStop; part: string | null; text: string }>((stop) => {
    if (!stop.layer) return [{ stop, part: null, text: `${table.building} · ${table.precision}` }];
    const entry = parts.find(([, part]) => part.layer === stop.layer && part.desc?.trim());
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
    <div class="nc-tour-caption" aria-live="polite" aria-atomic="true">
      <p><strong></strong><span></span></p>
      <small>依据见“尺寸和依据”</small>
    </div>
    <div class="nc-tour-progress" role="img"></div>
    <div class="nc-tour-controls" role="group" aria-label="导览控制">
      <button type="button" data-tour="prev">上一站</button>
      <button type="button" data-tour="pause">暂停</button>
      <button type="button" data-tour="next">下一站</button>
      <button type="button" data-tour="exit">退出</button>
    </div>`;
  stage.after(overlay);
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
  let remaining = STOP_MS;
  let deadline = 0;
  function step(i: number) {
    const { stop, part, text: caption } = route[i];
    index = i;
    deadline = 0;
    remaining = STOP_MS;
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
  function stop(finished = false) {
    if (index < 0) return;
    const returnFocus = overlay.contains(document.activeElement);
    index = -1;
    overlay.hidden = true;
    layout.classList.remove('nc-touring');
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus && button.isConnected) button.focus({ preventScroll: true });
    onStop(finished);
  }
  button.addEventListener('click', () => {
    if (index >= 0) {
      stop();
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
  overlay.querySelector('[data-tour="exit"]')!.addEventListener('click', () => stop());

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
