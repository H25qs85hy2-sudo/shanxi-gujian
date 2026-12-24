// 模型在画面上的外轮廓碰没碰到字：模型总页用（取景时绕开左下角的字，放大后让字淡出）
type Point = [number, number];
type Rect = { left: number; right: number; top: number; bottom: number };

/** 一组平面点的凸包，叉积为正的那个方向绕 */
export function convexHull(pts: Point[]) {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const c of list) {
      for (let n = out.length; n > 1; n = out.length) {
        const [a, b] = [out[n - 2], out[n - 1]];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(c);
    }
    return out.slice(0, -1);
  };
  return s.length < 3 ? s : [...half(s), ...half([...s].reverse())];
}

/** 凸包和方框碰没碰上：找得到一条边把两者隔开就没碰上 */
export function touches(hull: Point[], r: Rect) {
  if (hull.length < 3) return false;
  const xs = hull.map((q) => q[0]);
  const ys = hull.map((q) => q[1]);
  if (Math.max(...xs) < r.left || Math.min(...xs) > r.right || Math.max(...ys) < r.top || Math.min(...ys) > r.bottom) return false;
  return !hull.some(([ax, ay], i) => {
    const [bx, by] = hull[(i + 1) % hull.length];
    return [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].every(([x, y]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0);
  });
}
