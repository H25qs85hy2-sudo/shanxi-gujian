// 所有坐标都相对模型画布。文字可以让位，三维投影点不动。
export type Badge = [number, number];
type Rect = { left: number; top: number; right: number; bottom: number };
export function labelSpace(wrap: HTMLElement, inset: Rect, badge: Badge, controls: (HTMLElement | null)[]) {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  const used: Rect[] = [];
  if (badge[0] && badge[1]) used.push({ left: w - badge[0], top: 0, right: w, bottom: badge[1] });
  const origin = wrap.getBoundingClientRect();
  for (const el of controls) {
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const left = rect.left - origin.left, top = rect.top - origin.top;
    used.push({ left, top, right: left + rect.width, bottom: top + rect.height });
  }

  // 在冲突矩形的边外选最近的空位。有限制的尺寸签放不下时，交给调用方试下一个位置。
  return (el: HTMLElement, x: number, y: number, travel = Infinity, verticalOnly = false) => {
    const dx = el.offsetWidth / 2, dy = el.offsetHeight / 2;
    const left = inset.left + dx + 4, right = w - inset.right - dx - 4;
    const top = inset.top + dy + 4, bottom = h - inset.bottom - dy - 4;
    const pad = verticalOnly || !el.classList.contains('g-label') ? 4 : 1;
    const hits = (r: Rect, a: number, b: number) =>
      a + dx + pad > r.left && a - dx - pad < r.right && b + dy + pad > r.top && b - dy - pad < r.bottom;
    const cx = Math.max(left, Math.min(right, x)), cy = Math.max(top, Math.min(bottom, y));
    let best = Infinity, px = cx, py = cy;
    const tryAt = (a: number, b: number) => {
      const dist = Math.hypot(a - x, b - y);
      if (dist >= best || dist > travel || a < left || a > right || b < top || b > bottom ||
          used.some(r => hits(r, a, b))) return;
      best = dist;
      px = a;
      py = b;
    };
    tryAt(cx, cy);
    if (!Number.isFinite(best)) {
      if (travel === 0) return null;
      for (const r of used) {
        if (!hits(r, cx, cy)) continue;
        tryAt(cx, r.top - dy - pad);
        tryAt(cx, r.bottom + dy + pad);
        if (!verticalOnly) {
          tryAt(r.left - dx - pad, cy);
          tryAt(r.right + dx + pad, cy);
        }
      }
    }
    if (!Number.isFinite(best) && Number.isFinite(travel)) return null;
    used.push({ left: px - dx, top: py - dy, right: px + dx, bottom: py + dy });
    return [px, py] as const;
  };
}

// 优先用尺寸线中点。放不下时沿指向画幅外侧的法线试排，保持数字与尺寸线的对应关系。
export function dimensionPosition(
  space: ReturnType<typeof labelSpace> | null, el: HTMLElement, short: boolean, vertical: boolean,
  x: number, y: number, len: number, nx: number, ny: number, centerX: number, centerY: number,
) {
  if (!space) return short ? null : [x, y] as const;
  if (vertical) return space(el, x, y, len * 0.4, true);
  const middle = short ? null : space(el, x, y, 0);
  if (middle || len <= 10) return middle;
  const sign = nx * (x - centerX) + ny * (y - centerY) >= 0 ? 1 : -1;
  for (const k of [2, 3.5, 5, 6.5]) {
    const at = space(el, x + sign * nx * k, y + sign * ny * k, Math.min(10, len / 2));
    if (at) return at;
  }
  return null;
}
