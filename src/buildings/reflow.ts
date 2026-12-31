// Motion Prompt #256 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#256
// Motion Prompt #241-264 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#241
// 筛选先更新真实布局和可访问性树，仅对视口附近的卡片做 FLIP。再次筛选从眼前的位置续走。
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const out = 'cubic-bezier(.333333,1,.666667,1)';
const travel = 'cubic-bezier(.645,.045,.355,1)';
type Spot = { rect: DOMRect; opacity: number };

export function createReflow(box: HTMLElement) {
  const views = document.querySelector<HTMLElement>('.bl-views')!;
  const found = document.getElementById('bl-found')!;
  const rows = [...box.querySelectorAll<HTMLElement>('.bl-grid > li')];
  const playing = new Set<Animation>();
  const leaving = new Map<HTMLElement, HTMLElement>();
  const layer = document.createElement('div');
  layer.className = 'bl-reflow';
  layer.inert = true;
  box.append(layer);
  const stop = () => {
    for (const a of playing) a.cancel();
    playing.clear();
    leaving.clear();
    layer.replaceChildren();
  };
  reduced.addEventListener('change', stop);
  window.addEventListener('resize', stop);
  window.addEventListener('pagehide', stop);

  function play(el: HTMLElement, frames: Keyframe[], duration: number, delay = 0, easing = out) {
    const a = el.animate(frames, { duration, delay, easing, fill: 'backwards' });
    playing.add(a);
    a.onfinish = () => {
      playing.delete(a);
      if (el.parentElement === layer) {
        for (const [row, copy] of leaving) if (copy === el) leaving.delete(row);
        el.remove();
      }
    };
  }

  const nearby = (r: DOMRect) => r.width && r.bottom > -16 && r.top < innerHeight + 16;
  function capture() {
    if (reduced.matches || box.hidden || !box.animate) return;
    const first = new Map<HTMLElement, Spot>();
    const top = box.getBoundingClientRect().top;
    for (const row of rows) {
      const el = leaving.get(row) ?? row;
      const rect = el.getBoundingClientRect();
      if (nearby(rect)) first.set(row, { rect, opacity: Number(getComputedStyle(el).opacity) });
    }
    stop();
    return () => {
      const anchor = layer.getBoundingClientRect();
      const last = rows.map(row => row.getBoundingClientRect());
      // 窄屏条件会折行。各卡跟着标题一起排版，在结果区内做反向位移。
      const shift = anchor.top - top;
      // 手机结果摘要折成新的一行时，视图切换条、片区标题与图录一起让位。
      // 桌面和减少动效模式不额外移动。打断时沿用正在显示的位置。
      if (Math.abs(shift) > 1 && Math.abs(shift) <= 76 && innerWidth <= 760) {
        for (const el of [views, box])
          play(el, [{ transform: `translateY(${-shift}px)` }, { transform: 'none' }], 300);
        if (shift > 0 && !found.hidden) play(found, [{opacity: 0}, {opacity: 1}], 180, 120);
      }
      const back = rows.some((row, i) => nearby(last[i]) && !first.has(row));
      const exits = [...first].some(([row]) => row.hidden);
      const delay = exits ? 150 : 0;
      const duration = back ? 600 : 650;
      const move = rows.some((row, i) => {
        const prev = first.get(row)?.rect;
        return prev && nearby(last[i]) && (Math.abs(prev.x - last[i].x) > 1 || Math.abs(prev.y + shift - last[i].y) > 1);
      });
      rows.forEach((row, i) => {
        const to = last[i];
        const prev = first.get(row);
        if (row.hidden && prev && prev.opacity > 0) {
          // 离场只保留视觉副本。原卡立即不可聚焦，快切回来则从副本当前的大小和位置恢复。
          const copy = row.firstElementChild!.cloneNode(true) as HTMLElement;
          copy.removeAttribute('href');
          Object.assign(copy.style, {
            left: prev.rect.x - anchor.x + 'px', top: prev.rect.y - top + 'px',
            width: prev.rect.width + 'px', height: prev.rect.height + 'px',
          });
          layer.append(copy);
          leaving.set(row, copy);
          play(copy, [{ opacity: prev.opacity, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.75)' }], 250);
          return;
        }
        if (!nearby(to)) return;
        row.classList.remove('reveal', 'in');
        if (!prev || prev.opacity === 0) {
          play(row, [{ opacity: 0, transform: 'scale(.75)' }, { opacity: 1, transform: 'none' }],
            350, move ? 400 : delay);
          return;
        }
        const from = prev.rect;
        const x = from.x - to.x + (from.width - to.width) / 2;
        const y = from.y - to.y + shift + (from.height - to.height) / 2;
        if (Math.abs(x) < 1 && Math.abs(y) < 1 && prev.opacity === 1) return;
        if (Math.abs(x) > 2) {
          const slot = document.createElement('i');
          Object.assign(slot.style, {
            left: from.x - anchor.x + 'px', top: from.y - top + 'px',
            width: from.width + 'px', height: from.height + 'px',
          });
          layer.append(slot);
          play(slot, [{ opacity: 0 }, { opacity: 1, offset: .22 }, { opacity: 0 }], duration, delay);
        }
        play(row, [
          { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width}, ${from.height / to.height})`, opacity: prev.opacity },
          { transform: 'none', opacity: 1 },
        ], duration, delay, travel);
      });
    };
  }
  return { capture, stop };
}
