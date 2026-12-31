import type { Unit } from './data';
import type { MapView } from './view';
import { coverOf, focusPos } from './photos';
import { shortName } from './view';

// 预览不改镜头、筛选、名片或网址。标记跟随两种地图投影，避开页边和工具条。
export function searchPreview(labels: HTMLElement, invalidate: () => void) {
  const pin = document.createElement('div');
  pin.className = 'search-pin';
  pin.hidden = true;
  labels.append(pin);
  let id: string | undefined;
  let position: ReturnType<MapView['screenPos']> = null;
  let origin: HTMLElement | undefined;
  function show(u?: Unit, name?: string, skipPhoto = false, row?: HTMLElement) {
    if (origin !== row) {
      origin?.classList.remove('pointed');
      origin = row;
      origin?.classList.add('pointed');
    }
    const next = u?.location ? u.id : undefined;
    if (next === id) return;
    id = next;
    position = null;
    pin.hidden = true;
    labels.classList.remove('previewing');
    invalidate();
    if (!u || !next) return;
    const dot = document.createElement('i');
    const tip = document.createElement('div');
    tip.className = 'pin-caption';
    const title = document.createElement('strong');
    title.textContent = name ?? shortName(u.name);
    const area = document.createElement('small');
    area.textContent = u.record.prefecture + u.record.county + (u.curated?.locationNote ? ' · 点位待核' : '');
    const photo = !skipPhoto && coverOf(u.id);
    if (photo) {
      const image = new Image();
      image.alt = '';
      image.src = photo.small;
      image.style.objectPosition = focusPos(photo.photo.focus?.banner);
      tip.append(image);
    }
    const text = document.createElement('div');
    text.append(title, area);
    tip.append(text);
    pin.replaceChildren(dot, tip);
  }
  function layout(view: MapView, width: number, height: number) {
    if (!id) return;
    const p = position = view.screenPos(id);
    pin.hidden = !p || width < 260 || height < 150;
    labels.classList.toggle('previewing', !pin.hidden);
    if (!p || pin.hidden) return;
    // 已经放大到另一片时，只提示画外方向，避免把边缘误当作准确落点。
    const x = Math.max(72, Math.min(width - 22, p.x));
    const y = Math.max(16, Math.min(height - 16, p.y));
    const shift = Math.max(42 - y, Math.min(0, height - 48 - y));
    pin.style.setProperty('--shift', Math.round(shift) + 'px');
    const edge = x !== p.x || y !== p.y;
    pin.classList.toggle('edge', edge);
    if (edge) pin.style.setProperty('--angle', Math.atan2(p.y - y, p.x - x) + 'rad');
    const left = x > (width + 52) / 2;
    pin.classList.toggle('left', left);
    pin.style.setProperty('--room', Math.floor((left ? x - 60 : width - x) - 36) + 'px');
    pin.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }
  const near = (x: number, y: number) => !!position && Math.hypot(position.x - x, position.y - y) < 22;
  function leave(group: HTMLElement) {
    if (origin && group.contains(origin)) show();
  }
  return { show, leave, layout, near, get id() { return id; } };
}
