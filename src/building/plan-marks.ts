// 方位图只移动编号，引线始端仍取 planSvg 的原始坐标。按最大选中半径一次排好，
// 不因点选、悬停、键盘聚焦而挪动，正文与现场模式共用。打印时保留原图。
import './plan-marks.css';

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function fitMarks(svg: SVGSVGElement, width: number, height: number) {
  const marks = [...svg.querySelectorAll<SVGGElement>('.mk')];
  if (!marks.length || !width || !height) return;

  // planSvg 使用 translate(真实坐标) scale(随图幅变化的字号)。换算为屏幕像素，
  // 算入 SVG 等比缩放后的两侧留白，最后再把偏移量换回 SVG 坐标。
  const box = svg.viewBox.baseVal;
  const px = Math.min(width / box.width, height / box.height);
  const left = (width - box.width * px) / 2 - box.x * px;
  const top = (height - box.height * px) / 2 - box.y * px;
  const anchors = marks.map((mark) => {
    const { e, f } = mark.transform.baseVal.getItem(0).matrix;
    return { x: left + e * px, y: top + f * px };
  });
  const natural = marks[0].transform.baseVal.getItem(1).matrix.a * px;
  const unit = Math.max(natural, 22 / 1.24);
  const radius = 0.85 * unit + 1; // 选中半径与描边
  const gap = radius + 0.62 * unit + 2;
  const inside = ({ x, y }: Point) => x >= radius && x <= width - radius && y >= radius && y <= height - radius;
  const placed: Point[] = [];
  // 两点太近时连另一处的真实位置也会被盖住，这时两枚编号都要移开。
  const move = anchors.map((point, i) => {
    if (!inside(point) || placed.some((p) => distance(point, p) < gap) ||
        anchors.some((p, j) => i !== j && distance(point, p) < radius + 2)) return true;
    placed.push(point);
    return false;
  });

  const frame = svg.getBoundingClientRect();
  const labels = move.includes(true)
    ? [...svg.querySelectorAll('.lbl,.scale,.north')].map((el) => el.getBoundingClientRect())
    : [];
  function locate(point: Point) {
    // 从最近一圈开始，优先朝空旷处放，给引线端点和图内文字留空。
    for (let reach = radius + 9; reach < Math.hypot(width, height); reach += 8) {
      let best: Point | undefined;
      let score = -Infinity;
      for (let k = 0; k < 24; k++) {
        const angle = k * Math.PI / 12;
        const p = { x: point.x + Math.cos(angle) * reach, y: point.y + Math.sin(angle) * reach };
        if (!inside(p) || placed.some((q) => distance(p, q) < gap)) continue;
        const space = Math.min(...anchors.filter((q) => q !== point).map((q) => distance(p, q)));
        if (space < radius + 2) continue;
        const x = frame.left + p.x, y = frame.top + p.y;
        const coversText = labels.some((r) =>
          x + radius > r.left && x - radius < r.right && y + radius > r.top && y - radius < r.bottom);
        const value = space - (coversText ? 100 : 0);
        if (value > score) {
          best = p;
          score = value;
        }
      }
      if (best) return best;
    }
    return point;
  }

  svg.style.setProperty('--os-scale', String(unit / natural));
  svg.querySelector('.plan-leaders')?.remove();
  if (!move.includes(true)) {
    marks.forEach((m) => m.style.removeProperty('--mark-offset'));
    return;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const lines = document.createElementNS(ns, 'g');
  lines.setAttribute('class', 'plan-leaders');
  lines.setAttribute('aria-hidden', 'true');
  marks[0].before(lines);
  marks.forEach((mark, i) => {
    mark.style.removeProperty('--mark-offset');
    if (!move[i]) return;
    const a = anchors[i];
    const b = locate(a);
    placed.push(b);
    const dx = (b.x - a.x) / px, dy = (b.y - a.y) / px;
    mark.style.setProperty('--mark-offset', `${dx}px ${dy}px`);
    const x = (a.x - left) / px, y = (a.y - top) / px;
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', `M${x} ${y}l${dx} ${dy}`);
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('r', String(2 / px));
    lines.append(line, dot);
  });
}

export function observePlanMarks(root: HTMLElement) {
  const observer = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries)
      fitMarks(target as SVGSVGElement, contentRect.width, contentRect.height);
  });
  root.querySelectorAll('svg.plan').forEach((svg) => observer.observe(svg));
  return observer;
}
