// 平面示意图：OSM 边界简化的轮廓加圆点。立体地形加载不了（比如显卡不支持 WebGL）时也用它。
import { REGIONS, REGION_CITIES, units, type Region, type Unit } from './data';
import { boundaries } from './boundaries';
import { pointRadius, rankOf, type MapView, type PointState } from './view';

const SVG = 'http://www.w3.org/2000/svg';
const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

// 投影：等距圆柱，经度按山西中部纬度压缩
const K = Math.cos((37.6 * Math.PI) / 180);
const project = (lng: number, lat: number): [number, number] => [lng * K * 100, -lat * 100];

const regionOfCity = (city: string) => REGIONS.find((r) => REGION_CITIES[r].includes(city))!;
export const REGION_CLASS: Record<Region, string> = { 晋北: 'r-n', 晋中: 'r-c', 晋东南: 'r-se', 晋南: 'r-s' };

const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createSvgView(map: SVGSVGElement): MapView {
  const gCities = svgEl('g', { class: 'cities' });
  const gProvince = svgEl('g', { class: 'province' });
  const gLabels = svgEl('g', { class: 'city-labels' });
  const gRoute = svgEl('g', { class: 'route' });
  const gPoints = svgEl('g', { class: 'points' });
  map.append(gCities, gProvince, gLabels, gRoute, gPoints);

  const ringPath = (rings: [number, number][][]) =>
    rings.map((r) => 'M' + r.map(([x, y]) => project(x, y).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('');

  const cityPaths = new Map<string, SVGPathElement>();
  for (const [name, c] of Object.entries(boundaries.cities)) {
    const path = svgEl('path', { d: ringPath(c.rings), class: `city ${REGION_CLASS[regionOfCity(name)]}` });
    cityPaths.set(name, path);
    gCities.append(path);
    const pts = c.rings[0];
    const [cx, cy] = project(pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length);
    const label = svgEl('text', { x: cx.toFixed(1), y: cy.toFixed(1), class: 'city-label' });
    label.textContent = name.replace(/市$/, '');
    gLabels.append(label);
  }
  gProvince.append(svgEl('path', { d: ringPath(boundaries.province.rings), class: 'province-line' }));

  const all = boundaries.province.rings.flat().map(([x, y]) => project(x, y));
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const PAD = 12;
  const FULL = {
    x: Math.min(...xs) - PAD,
    y: Math.min(...ys) - PAD,
    w: Math.max(...xs) - Math.min(...xs) + PAD * 2,
    h: Math.max(...ys) - Math.min(...ys) + PAD * 2,
  };
  let view = { ...FULL };
  let ver = 0;
  let selected: string | null = null;

  const located = units.filter((u) => u.location).sort((a, b) => Number(!!a.curated) - Number(!!b.curated));
  const dots = new Map<string, SVGCircleElement>();
  const halos = new Map<string, SVGCircleElement>();
  /** 第一次 setPoints 是页面刚打开，不漾 */
  let primed = false;
  const byId = new Map(located.map((u) => [u.id, u]));
  let hoverCb: (id: string | null, x: number, y: number) => void = () => {};
  let pickCb: (id: string | null) => void = () => {};
  const wrapPos = (e: MouseEvent) => {
    const r = map.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  for (const u of located) {
    const [x, y] = project(u.location!.lng, u.location!.lat);
    const rank = rankOf(u);
    const dot = svgEl('circle', { cx: x.toFixed(2), cy: y.toFixed(2), class: `dot ${REGION_CLASS[u.region]} rank-${rank === 'S?' ? 'Ss' : rank}`, tabindex: 0 });
    dot.setAttribute('aria-label', u.name);
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      pickCb(u.id);
    });
    dot.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pickCb(u.id);
      }
    });
    dot.addEventListener('pointerenter', (e) => hoverCb(u.id, ...wrapPos(e)));
    dot.addEventListener('pointerleave', () => hoverCb(null, 0, 0));
    dot.addEventListener('focus', () => {
      const p = screenPos(u.id);
      if (p) hoverCb(u.id, p.x, p.y);
    });
    dot.addEventListener('blur', () => hoverCb(null, 0, 0));
    dots.set(u.id, dot);
    // S 级点后面垫一圈往外漾的光环（CSS 动画，系统要求减少动效时不动）
    if (rank === 'S') {
      const halo = svgEl('circle', { cx: x.toFixed(2), cy: y.toFixed(2), class: 'halo' });
      halo.style.animationDelay = `${(-halos.size * 0.37).toFixed(2)}s`;
      halos.set(u.id, halo);
      gPoints.append(halo);
    }
    gPoints.append(dot);
  }

  // 上下被提示、署名盖住的高度（像素），见 setInsets
  let insetT = 0;
  let insetB = 0;
  /** view 是要看的那块（不管画面多大），这里把它摆进没被盖住的那一段正中 */
  /** 露出来那一段的正中离画面顶多远（mid），一个地图单位合多少像素（k） */
  function fit() {
    const W = map.clientWidth;
    const H = map.clientHeight;
    if (!W || !H) return null; // 收起来的时候量不到，再露面时 ResizeObserver 会补
    const free = Math.max(H * 0.5, H - insetT - insetB);
    return { W, H, mid: insetT + free / 2, k: Math.min(W / view.w, free / view.h) };
  }
  function frame() {
    const f = fit();
    if (!f) return;
    const { W, H, mid, k } = f;
    const x = view.x + view.w / 2 - W / 2 / k;
    const y = view.y + view.h / 2 - mid / k;
    map.setAttribute('viewBox', `${x} ${y} ${W / k} ${H / k}`);
    ver++;
  }
  new ResizeObserver(frame).observe(map);

  // 名片升起、关掉时上下挪一段（只平移，不改大小），读者一动地图就停
  let glide = 0;
  /** 正在挪的话，挪完停在哪儿 */
  let glideTo: number | null = null;
  function stopGlide() {
    cancelAnimationFrame(glide);
    glideTo = null;
  }
  function slideY(to: number, ms: number) {
    stopGlide();
    if (Math.abs(to - view.y) < 0.01) return;
    if (ms <= 0) {
      view.y = to;
      return frame();
    }
    const from = view.y;
    const t0 = performance.now();
    glideTo = to;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - t0) / ms);
      view.y = from + (to - from) * (1 - (1 - t) ** 3);
      frame();
      if (t < 1) glide = requestAnimationFrame(step);
      else glideTo = null;
    };
    glide = requestAnimationFrame(step);
  }

  function apply() {
    frame();
    const s = view.w / FULL.w;
    map.style.setProperty('--s', String(s));
    for (const [id, dot] of dots) dot.setAttribute('r', (pointRadius(byId.get(id)!) * 0.8 * s * (id === selected ? 1.4 : 1)).toFixed(3));
    for (const [id, halo] of halos) halo.setAttribute('r', (pointRadius(byId.get(id)!) * 0.8 * s).toFixed(3));
    ver++;
  }

  // 搜索聚焦与原位置之间平滑往返，缩放与平移共用一次取景，手势可接管。
  function glideView(to: typeof view) {
    stopGlide();
    const from = view;
    const start = performance.now();
    const step = (now: number) => {
      const t = STILL ? 1 : Math.max(0, Math.min(1, (now - start) / 650));
      const k = t * t * (3 - 2 * t);
      const mix = (a: number, b: number) => a + (b - a) * k;
      view = {x: mix(from.x, to.x), y: mix(from.y, to.y), w: mix(from.w, to.w), h: mix(from.h, to.h)};
      apply();
      if (t < 1) glide = requestAnimationFrame(step);
    };
    step(start);
  }

  function zoomAt(factor: number, cx = view.x + view.w / 2, cy = view.y + view.h / 2) {
    stopGlide();
    const w = Math.min(FULL.w * 1.2, Math.max(FULL.w / 12, view.w * factor));
    const f = w / view.w;
    view = { x: cx - (cx - view.x) * f, y: cy - (cy - view.y) * f, w, h: view.h * f };
    apply();
  }
  const toMap = (e: { clientX: number; clientY: number }) => {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM()!.inverse());
    return [pt.x, pt.y] as const;
  };
  map.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const [x, y] = toMap(e);
      zoomAt(Math.exp(e.deltaY * 0.0015), x, y);
    },
    { passive: false },
  );
  let drag: { x: number; y: number; moved: boolean } | null = null;
  map.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).classList.contains('dot')) return;
    stopGlide();
    const [x, y] = toMap(e);
    drag = { x, y, moved: false };
    map.setPointerCapture(e.pointerId);
  });
  map.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = toMap(e);
    view.x -= x - drag.x;
    view.y -= y - drag.y;
    drag.moved = true;
    apply();
  });
  map.addEventListener('pointerup', () => {
    if (drag && !drag.moved) pickCb(null);
    drag = null;
  });

  function screenPos(id: string) {
    const dot = dots.get(id);
    if (!dot || dot.classList.contains('hidden') || map.style.display === 'none') return null;
    const ctm = map.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(Number(dot.getAttribute('cx')), Number(dot.getAttribute('cy'))).matrixTransform(ctm);
    const r = map.getBoundingClientRect();
    return { x: p.x - r.left, y: p.y - r.top, r: Number(dot.getAttribute('r')) * ctm.a };
  }

  apply();
  return {
    el: map,
    show(on) {
      map.style.display = on ? '' : 'none';
      ver++;
    },
    setPoints(states: Map<string, PointState>) {
      for (const [id, dot] of dots) {
        const st = states.get(id)!;
        // 时间轴上刚亮起的点弹一下
        if (primed && st.lit && st.shown && dot.classList.contains('unlit')) {
          dot.classList.remove('pop');
          void dot.getBBox();
          dot.classList.add('pop');
        }
        dot.classList.toggle('hidden', !st.shown);
        dot.classList.toggle('unlit', !st.lit);
        halos.get(id)?.classList.toggle('hidden', !st.shown || !st.lit);
      }
      primed = true;
      ver++;
    },
    setSelected(id) {
      if (selected) dots.get(selected)?.classList.remove('selected');
      selected = id;
      if (id) dots.get(id)?.classList.add('selected');
      apply();
    },
    setRegions(picked) {
      for (const [city, path] of cityPaths) path.classList.toggle('dim', picked.size > 0 && !picked.has(regionOfCity(city)));
    },
    setRoutes(lines) {
      gRoute.replaceChildren(
        ...lines.flatMap((l) => {
          const d = 'M' + l.map(([lng, lat]) => project(lng, lat).map((v) => v.toFixed(2)).join(',')).join('L');
          return [svgEl('path', { d, class: 'route-casing' }), svgEl('path', { d, class: 'route-line' })];
        }),
      );
    },
    focusUnit(u) {
      if (!u.location) return;
      const [x, y] = project(u.location.lng, u.location.lat);
      const w = Math.min(view.w, FULL.w * .25), h = w * FULL.h / FULL.w;
      const to = { x: x-w/2, y: y-h/2, w, h };
      if (insetB > 60) {
        stopGlide();
        view = to;
        apply();
      } else glideView(to);
    },
    fitTo(list: Unit[]) {
      const pts = list.filter((u) => u.location).map((u) => project(u.location!.lng, u.location!.lat));
      if (!pts.length) return;
      const px = pts.map((p) => p[0]);
      const py = pts.map((p) => p[1]);
      const pad = 15;
      let w = Math.max(...px) - Math.min(...px) + pad * 2;
      let h = Math.max(...py) - Math.min(...py) + pad * 2;
      const ratio = FULL.w / FULL.h;
      if (w / h > ratio) h = w / ratio;
      else w = h * ratio;
      const cx = (Math.max(...px) + Math.min(...px)) / 2;
      const cy = (Math.max(...py) + Math.min(...py)) / 2;
      stopGlide();
      view = { x: cx - w / 2, y: cy - h / 2, w, h };
      apply();
    },
    reset() {
      stopGlide();
      view = { ...FULL };
      apply();
    },
    setInsets(top, bottom) {
      if (top === insetT && bottom === insetB) return;
      insetT = top;
      insetB = bottom;
      frame();
    },
    reveal(id, above, below, ms) {
      const u = byId.get(id);
      const f = fit();
      if (!u || !f) return;
      const [cx, cy] = project(u.location!.lng, u.location!.lat);
      // 放大以后点在左右画面外的，上下挪也露不出来
      if (Math.abs(cx - (view.x + view.w / 2)) * f.k > f.W / 2) return;
      const y = glideTo ?? view.y;
      const at = f.mid + (cy - (y + view.h / 2)) * f.k;
      const to = Math.min(Math.max(at, above), below);
      if (to !== at) slideY(y + (at - to) / f.k, ms);
    },
    camState: () => [view.x, glideTo ?? view.y, view.w, view.h].map((v) => Math.round(v * 100) / 100),
    setCamState(s) {
      if (s.length !== 4 || s.some((v) => !Number.isFinite(v)) || s[2] <= 0 || s[3] <= 0) return;
      stopGlide();
      view = { x: s[0], y: s[1], w: s[2], h: s[3] };
      apply();
    },
    flyBack(s) {
      // 只上下挪过的（名片升起时让开的那一段）慢慢挪回去，别的直接摆
      const [x, , w, h] = this.camState!();
      if (s.length === 4 && s[0] === x && s[2] === w && s[3] === h) slideY(s[1], STILL ? 0 : 320);
      else if (s.length === 4) glideView({ x: s[0], y: s[1], w: s[2], h: s[3] });
    },
    zoom(f) {
      zoomAt(f);
    },
    screenPos,
    detail: () => Math.min(1, Math.max(0, (FULL.w / view.w - 1) / 2.5)),
    version: () => ver,
    onHover(cb) {
      hoverCb = cb;
    },
    onPick(cb) {
      pickCb = cb;
    },
  };
}
