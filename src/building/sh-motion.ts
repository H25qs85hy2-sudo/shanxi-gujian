// 只在两张卡片间的空隙里混合。两侧各留一点稳定区，阅读线进入卡片时画面已经停稳。
export type Blend = { neighbor: HTMLElement; weight: number };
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
  return { neighbor: cards[j], weight: t * t * (3 - 2 * t) };
}

export function isHall(mode = '') {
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

// 相邻图层跟着阅读线走。滚轮有离散的步进，给合成器很短的时间补齐中间帧。
// 点击、快甩则直接从当前画面淡到目的地，经过的章节不参与。
export function sceneLayers(stage: HTMLElement, model: HTMLElement, axis: HTMLElement) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mounted = new Map<string, HTMLElement>([
    ['hall', model],
    ['axis', axis],
  ]);
  const key = (mode: string) => (isHall(mode) ? 'hall' : ['gate', 'middle', 'main'].includes(mode) ? 'axis' : mode);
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
  let cleanup = 0;
  let scrubbing = false;
  function show(active: HTMLElement, other: HTMLElement | undefined, weight: number, immediate = false) {
    const duration = reduced.matches || immediate ? 0 : other || scrubbing ? 95 : 400;
    scrubbing = !!other;
    clearTimeout(cleanup);
    // 两种机位共用同一块三维画布时，在分界处退到纸底，避免相机瞬移。
    const same = active === other;
    const strength = (n: number) => (same ? Math.max(0, 2 * n - 1) : n * n);
    for (const el of mounted.values()) {
      const part = el === active ? 1 - weight : el === other ? weight : 0;
      // 中轴图下方保留已暂停的柱网合成层。完全透明会让浏览器丢弃它，
      // 再次下滑时要重新栅格化整个 iframe。最低只留一个透明度色阶。
      const opacity = el === model && active === axis && !reduced.matches
        ? Math.max(1 / 255, strength(part))
        : strength(part);
      // 中轴图有大量瓦垄路径，只改变独立图层的透明度，避免移动时重绘瓦面。
      const move = el !== model && el !== axis;
      const inert = el !== active;
      if (el.inert !== inert) el.inert = inert;
      const style = el.style;
      style.transitionDuration = duration + 'ms';
      style.transitionTimingFunction = duration === 95 ? 'linear' : 'var(--ease)';
      style.opacity = String(opacity);
      if (move) {
        style.translate = '0 ' + (1 - part) * 6 + 'px';
        el.classList.toggle('sh-dim', part < 0.69);
      }
    }
    // 已退场的图层不再占用画布。保留重建成本高的中轴线和原有模型。
    const prune = () => {
      for (const [id, el] of mounted) {
        if (el === model || el === axis || el === active || el === other) continue;
        el.remove();
        mounted.delete(id);
      }
    };
    if (duration) cleanup = window.setTimeout(prune, duration + 30);
    else prune();
  }
  return { get, show };
}
