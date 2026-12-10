// 首页封面（2026-12-09 作者定）：直接打开网站首页时先是封面——地图铺满窗口，左边竖排“观晋”、印章和一句话，
// 底下“进入地图”。立体地图读好后放开场：镜头从全省正上方高处落下，年份从唐走到今天，国保按年代一座座亮起；
// 放完停在封面上（S 级点的光圈照常漾，镜头极慢地左右漂），点“进入地图”（或往下滚、回车）才进地图。
// 进地图在同一页里过渡：封面的字淡出，右栏从右边滑进来盖在地图上，镜头一口气落到平常的位置。画布大小始终不变，
// 所以没有“咯噔”一下（右栏盖在地图上，地图的取景中心往左让出右栏的宽度，见 terrain3d.ts 的 setInsets）。
// 每次打开首页都有封面；不经过封面的：网址带参数（?map、?region= 等）或 #单位。页头的“地图”链到 ./?map。
// 系统要求减少动效时，封面直接是最后的样子，没有动画。
import { coverOf, photosOf, sourceName } from './photos';

/** 首页封面用的建筑抠图（data/cutouts.json）：对原照片的改编，署名沿用原照片 */
interface Cutout { file: string; photo?: string; render?: string; w?: number; h?: number }
const CUTOUTS: Record<string, Cutout> =
  (Object.values(import.meta.glob('../../data/cutouts.json', { eager: true, import: 'default' }))[0] as { units?: Record<string, Cutout> } | undefined)?.units ?? {};
const BASE = import.meta.env.BASE_URL;
import { SAMPLE, type MapView } from './view';

/** 这次打开要不要先上封面：只有不带参数、不带 #单位 的首页地址才要 */
export function wantCover() {
  if (new URLSearchParams(location.search).has('intro')) return true; // 旧的“再看一遍开场”地址
  return !location.hash && (!location.search || location.search === '?cover=a'); // ?cover=a 是样片
}

interface CoverOptions {
  main: HTMLElement;
  wrap: HTMLElement;
  setYear: (y: number) => void;
  maxYear: number;
  eraOfYear: (y: number) => string;
  /** 进地图、回封面时重新量右栏让出的宽度交给地图；animate 是过渡毫秒数 */
  onLayout: (animate: number) => void;
  /** 样片：照片卡上写的名字、年代和层级 */
  info?: (id: string) => { name: string; era: string; rank: 'S' | 'A' } | null;
  /** 样片：S、A 级的单位 id，照片先预读 */
  featured?: string[];
}

export function createCover({ main, wrap, setYear, maxYear, eraOfYear, onLayout, info, featured }: CoverOptions) {
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FROM = 618; // 唐开国
  const FALL = 5600; // 镜头落下来
  const SWEEP_AT = 1100; // 年份开始走
  const SWEEP = 4800;
  const LEAVE = 900; // 进地图的过渡

  const seal = document.querySelector('.site-header .seal')?.cloneNode(true) as SVGElement | undefined;
  const el = document.createElement('section');
  el.className = SAMPLE ? 'cover look-route' : 'cover';
  el.setAttribute('aria-label', '封面');
  el.innerHTML = `
    <div class="cover-title">
      <h2 aria-label="观晋"><span>观</span><span>晋</span><span class="cover-seal" aria-hidden="true"></span></h2>
      <p class="cover-sub">看懂山西古建筑</p>
    </div>
    <div class="cover-foot">
      <p class="cover-lead">到山西看古建筑之前，先在这里看懂它们：<br />是什么，特点在哪，价值在哪。</p>
      <div class="cover-actions">
        <button type="button" class="cover-enter">进入地图<span aria-hidden="true">→</span></button>
        <a href="./intro.html">古建入门</a>
        <a href="./buildings.html">全部建筑</a>
      </div>
    </div>
    ${SAMPLE ? '<details class="cover-credits"><summary>建筑照片署名</summary><ol></ol></details>' : ''}
    <div class="cover-year" aria-hidden="true"><b></b><span></span></div>
    <p class="cover-loading" role="status">正在读取地形……</p>
    <button type="button" class="cover-skip" hidden>跳过动画</button>`;
  if (seal) el.querySelector('.cover-seal')!.append(seal);
  // 抠图的署名（CC BY / BY-SA 的授权条件）：点开才看得到
  const credits = el.querySelector<HTMLElement>('.cover-credits ol');
  if (credits) {
    const rows: string[] = [];
    for (const id of featured ?? []) {
      const cut = CUTOUTS[id];
      const p = cut?.photo && photosOf(id).find((x) => x.file === cut.photo);
      if (!p) continue;
      const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
      rows.push(`<li><b>${esc(info?.(id)?.name ?? '')}</b> ${esc(p.author)} · ${esc(p.license)}（抠图修改） · <a href="${esc(p.source)}" target="_blank" rel="noopener">${sourceName(p)}</a></li>`);
    }
    credits.innerHTML = rows.join('');
  }
  const yearB = el.querySelector<HTMLElement>('.cover-year b')!;
  const yearS = el.querySelector<HTMLElement>('.cover-year span')!;
  const skipBtn = el.querySelector<HTMLButtonElement>('.cover-skip')!;
  const enterBtn = el.querySelector<HTMLButtonElement>('.cover-enter')!;
  wrap.append(el);
  // 手机上封面占满页头以下的一屏：页头折几行由屏幕宽度定，量出来交给 CSS
  const header = document.querySelector<HTMLElement>('.site-header');
  const fitHeader = () => main.style.setProperty('--header-h', `${header?.offsetHeight ?? 0}px`);
  fitHeader();
  addEventListener('resize', fitHeader);
  // 地形读好之前只有纸色底和标题：别让先画出来的平面图、亮满的点闪一下
  main.classList.add('cover-on', 'cover-wait');
  requestAnimationFrame(() => el.classList.add('in'));

  // ---------- 样片：航线走到哪，那里冒出这座建筑 ----------
  // 每处 S、A 级到站时：脚下一枚贴地小印（S 级朱砂方印，A 级赭石圆点），建筑抠图（白描边画在图里，见
  // data/cutouts.json）连着名字签从小印上沿一根细引线“长”出来，S 级名字前多一个朱砂小印，示意渲染的名字后标“示意”。
  // 图有两档大小：刚到站的“主角”高 120 像素；约 2.3 秒后（或后面又来了两座）在原地缩成小图，S 级 72、A 级 52，
  // 一直留在图上，放完定格时 23 张都在（手机上只留 S 级）。小图上 A 级不写名字，鼠标停上去放回大图并显示名字。
  // 排布（2026-12-10 第四版，作者要求“顺、不乱动、不挡线头”）：
  // - 新图出来时挑一次位置：点四周一组候选里，避开别的图、小印、左边标题和按钮、屏幕边，也避开线头和它前面约
  //   260 公里的线（routeAhead），引线尽量不和别的引线交叉；之后跟着地图一起走，不再换位置。
  // - 走过的小图不挪（A 级收起名字签时图也不往下掉）；被主角或线头挡住时只变淡，让开视线。主角后来挡住了线头前面的路，
  //   就提前缩成小图，也不挪。
  // - 定格：航线走完、镜头开始拉高时，按镜头最后停的位置（finalPos）把所有图一起重排一遍（多轮，算上引线交叉、
  //   挪动的距离），趁拉高的这一两秒慢慢滑过去；镜头停稳以后不再动（极慢的漂移里图跟着地图走）。
  // - 鼠标停上去放大时，图整体挪进屏幕里，不被页头和底边的署名挡住。
  // 图解码好才弹出（不在动画里解码）。
  type Box = [number, number, number, number];
  type Seg = [number, number, number, number];
  interface Move { fx: number; fy: number; tx: number; ty: number; t0: number; dur: number }
  interface Pin {
    id: string;
    s: boolean;
    el: HTMLElement;
    dot: HTMLElement;
    line: SVGLineElement;
    aspect: number;
    fit: number; // 很宽的图整张缩小，宽不超过高的两倍
    lw: number;
    t0: number;
    ready: boolean;
    rest: boolean;
    hover: boolean;
    cand: number; // 选定的候选位置，-1 = 还没摆
    ox: number; // 眼下的偏移（动画中）
    oy: number;
    move: Move | null;
    k: number; // 眼下的大小（平滑过去）
    lh: number; // 眼下名字签的高
    hx: number; // 悬停放大时挪进屏幕的那一点
    hy: number;
    gx: number;
    gy: number;
    vis: boolean;
  }
  const narrow = matchMedia('(max-width: 760px)');
  const ART_H = () => (narrow.matches ? 84 : 120);
  const REST_S = 0.6;
  const REST_A = 0.433;
  const ACTIVE_MS = 2300;
  const GROW_MS = 700;
  const pins: Pin[] = [];
  let pinRaf = 0;
  let pinLast = 0;
  /** 定格了没有（航线拉高时就算）；pending 是等图读好再一起排的起始时刻 */
  let final = false;
  let pending = 0;
  const pinLayer = document.createElement('div');
  pinLayer.className = 'cover-pins';
  pinLayer.setAttribute('aria-hidden', 'true');
  const leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  leaders.classList.add('cover-leaders');
  pinLayer.append(leaders);
  el.append(pinLayer);
  const art = (id: string) => {
    const cut = CUTOUTS[id];
    if (cut) return { src: BASE + cut.file, sketch: !!cut.render, aspect: cut.w && cut.h ? cut.w / cut.h : 1.4 };
    const ph = coverOf(id);
    return ph ? { src: ph.mid, sketch: false, aspect: 1.4 } : null;
  };
  /** 候选位置：图的“落点”相对小印的偏移，先近后远、先上后侧；第 0 个是正上方贴着 */
  const CANDS: { dx: number; dy: number; ring: number; turn: number }[] = [];
  [0, 40, 80, 125, 175].forEach((r, ring) => {
    for (const deg of r ? [0, -35, 35, -70, 70, -110, 110, -150, 150, 180] : [0]) {
      const a = (deg * Math.PI) / 180;
      CANDS.push({ dx: r * Math.sin(a), dy: -r * Math.cos(a), ring, turn: Math.abs(deg) });
    }
  });
  const kOf = (p: Pin, hover = p.hover) => (hover || !p.rest ? 1 : p.s ? REST_S : REST_A);
  const lhOf = (p: Pin, hover = p.hover) => (hover || !p.rest ? 22 : 17);
  /** 名字签露不露：A 级小图不露（高度照留，图不往下掉） */
  const named = (p: Pin) => p.hover || !p.rest || p.s;
  /** 图在偏移 (dx, dy)、大小 k、名字签高 lh 时：落点、外框、引线 */
  function geom(p: Pin, dx: number, dy: number, k: number, lh: number) {
    const ah = ART_H() * k * p.fit;
    const aw = ah * p.aspect * 0.86; // 图边留白约 7%
    const show = named(p);
    const lw = show ? p.lw * (lh < 20 ? 0.85 : 1) : 0;
    const cx = p.gx + dx;
    const cy = p.gy + dy - lh - 6; // 落点抬到名字签上面，名字签不压住小印
    const bottom = show ? cy + Math.max(0, lh - 4) : cy;
    const box: Box = [Math.min(cx - aw / 2, cx - lw / 2), cy - ah * 0.93, Math.max(cx + aw / 2, cx + lw / 2), bottom];
    const seg: Seg = [p.gx, p.gy, cx, bottom];
    return { cx, cy, box, seg };
  }
  const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const area = (a: Box) => (a[2] - a[0]) * (a[3] - a[1]);
  const inBox = (b: Box, x: number, y: number, pad: number) => x > b[0] - pad && x < b[2] + pad && y > b[1] - pad && y < b[3] + pad;
  const segLen = (s: Seg) => Math.hypot(s[2] - s[0], s[3] - s[1]);
  const cross = (a: Seg, b: Seg) => {
    if (segLen(a) < 6 || segLen(b) < 6) return false;
    const o = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    return o(a[0], a[1], a[2], a[3], b[0], b[1]) * o(a[0], a[1], a[2], a[3], b[2], b[3]) < 0 && o(b[0], b[1], b[2], b[3], a[0], a[1]) * o(b[0], b[1], b[2], b[3], a[2], a[3]) < 0;
  };
  /** 引线（去掉两头各 4 像素）有没有穿过框 */
  const segHits = (sg: Seg, b: Box) => {
    const n = Math.ceil(segLen(sg) / 8);
    for (let j = 1; j < n; j++) {
      const t = j / n;
      if (inBox(b, sg[0] + (sg[2] - sg[0]) * t, sg[1] + (sg[3] - sg[1]) * t, -2)) return true;
    }
    return false;
  };
  function addPin(id: string, rest = false) {
    const meta = info?.(id);
    if (!meta || pins.some((p) => p.id === id)) return;
    const a = art(id);
    const s = meta.rank === 'S';
    const pin = document.createElement('figure');
    pin.className = `cover-pin ${s ? 'is-s' : 'is-a'}${a ? '' : ' no-art'}`;
    pin.innerHTML = `${a ? '<div class="pin-art"><img alt="" /></div>' : ''}<figcaption class="pin-name">${s ? '<i class="pin-seal"></i>' : ''}<b></b>${a?.sketch ? '<small>示意</small>' : ''}</figcaption>`;
    pin.querySelector('b')!.textContent = meta.name;
    const dot = document.createElement('i');
    dot.className = `cover-dot ${s ? 'is-s' : 'is-a'}`;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    leaders.append(line);
    pinLayer.append(dot, pin);
    const entry: Pin = {
      id, s, el: pin, dot, line, aspect: a?.aspect ?? 1, fit: Math.min(1, 2 / (a?.aspect ?? 1)), lw: (pin.querySelector('.pin-name') as HTMLElement).offsetWidth,
      t0: performance.now(), ready: !a, rest, hover: false, cand: -1, ox: 0, oy: 0, move: null,
      k: 0, lh: 0, hx: 0, hy: 0, gx: 0, gy: 0, vis: false,
    };
    entry.k = kOf(entry) * 0.3;
    entry.lh = lhOf(entry);
    pin.style.setProperty('--fit', entry.fit.toFixed(3));
    pins.push(entry);
    // 新主角一出来，已经有两座在当主角时，最早的那座先缩成小图
    if (!rest) {
      const actives = pins.filter((p) => p !== entry && !p.rest);
      if (actives.length >= 2) actives.sort((x, y) => x.t0 - y.t0)[0].rest = true;
    }
    if (a) {
      const img = pin.querySelector('img')!;
      img.src = a.src;
      void img.decode().catch(() => {}).then(() => {
        entry.ready = true;
        entry.t0 = performance.now();
      });
    }
    const artEl = pin.querySelector<HTMLElement>('.pin-art');
    artEl?.addEventListener('pointerenter', () => (entry.hover = true));
    artEl?.addEventListener('pointerleave', () => (entry.hover = false));
    if (!pinRaf) pinRaf = requestAnimationFrame(placePins);
  }
  /** 放完（航线开始拉高，或跳过、减少动效、回封面）：23 座都在，都是小图，按镜头最后的位置一起排 */
  function restAll() {
    if (final) return;
    final = true;
    for (const id of featured ?? []) addPin(id, true);
    for (const p of pins) p.rest = true;
    // 跳过时还没走到的那些图刚开始读，等读好（最多 1.5 秒）再一起排，免得后来的各自挤进空处
    pending = performance.now();
    if (!pinRaf) pinRaf = requestAnimationFrame(placePins);
  }
  let blocks: Box[] = [];
  let bounds: Box = [0, 0, 0, 0];
  /** 封面上的字和按钮占的地方、图能摆的范围（页头以下、底边署名以上） */
  function measure(ending = false) {
    const base = pinLayer.getBoundingClientRect();
    const sel = `.cover-title, .cover-foot, .cover-credits summary${ending ? '' : ', .cover-skip:not([hidden])'}`;
    blocks = [...el.querySelectorAll<HTMLElement>(sel)].map((b) => {
      const r = b.getBoundingClientRect();
      return [r.left - base.left - 8, r.top - base.top - 8, r.right - base.left + 8, r.bottom - base.top + 8] as Box;
    });
    let bottom = base.height - 6;
    const credit = main.querySelector<HTMLElement>('.map-credit');
    if (credit) {
      const r = credit.getBoundingClientRect();
      if (r.height && r.top > base.top + base.height / 2) bottom = Math.min(bottom, r.top - base.top - 4);
    }
    bounds = [6, 6, base.width - 6, bottom];
  }
  let resizeT = 0;
  addEventListener('resize', () => {
    blocks = [];
    // 窗口大小变了：定格的图按眼下的位置重排一次
    clearTimeout(resizeT);
    resizeT = window.setTimeout(() => {
      if (!final || !shown) return;
      measure(true);
      layoutAll(pins.filter((p) => p.vis && p.ready), performance.now(), false);
    }, 200);
  });
  interface Other { p: Pin; box: Box; seg: Seg }
  /** 把图 p 摆在候选 ci 的代价：撞别的图、小印、字、出屏、挡线头和前面的路、引线交叉、离得远、挪得远 */
  function cost(p: Pin, ci: number, others: Other[], ahead: readonly { x: number; y: number }[], from: [number, number] | null, move = 3, k = kOf(p, false), lh = lhOf(p, false)) {
    const c = CANDS[ci];
    const { box, seg } = geom(p, c.dx, c.dy, k, lh);
    let v = c.ring * 120 + c.turn * 0.6;
    for (const o of others) {
      v += overlap(box, o.box);
      if (inBox(box, o.p.gx, o.p.gy, 7)) v += 900;
      if (cross(seg, o.seg)) v += 9000;
      if (segHits(seg, o.box)) v += 700;
      if (segHits(o.seg, box)) v += 700;
    }
    for (const b of blocks) v += 2 * overlap(box, b);
    v += 3 * (area(box) - overlap(box, bounds));
    ahead.forEach((a, j) => {
      if (inBox(box, a.x, a.y, j ? 10 : 30)) v += j ? 500 : 4000;
    });
    if (from) v += move * Math.hypot(c.dx - from[0], c.dy - from[1]);
    return v;
  }
  function best(p: Pin, others: Other[], ahead: readonly { x: number; y: number }[], from: [number, number] | null, skip0: boolean, move = 3) {
    let bi = 0;
    let bc = Infinity;
    for (let ci = skip0 ? 1 : 0; ci < CANDS.length; ci++) {
      const v = cost(p, ci, others, ahead, from, move);
      if (v < bc) {
        bc = v;
        bi = ci;
      }
    }
    return { ci: bi, c: bc };
  }
  const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
  function moveTo(p: Pin, ci: number, now: number, dur: number) {
    p.cand = ci;
    p.move = { fx: p.ox, fy: p.oy, tx: CANDS[ci].dx, ty: CANDS[ci].dy, t0: now, dur };
  }
  /** 摆定的图（按目标位置）当作别人 */
  const othersOf = (list: Pin[], self: Pin): Other[] =>
    list.filter((o) => o !== self && o.cand >= 0).map((o) => {
      const c = CANDS[o.cand];
      const g = geom(o, c.dx, c.dy, kOf(o, false), lhOf(o, false));
      return { p: o, box: g.box, seg: g.seg };
    });
  /** 定格：所有看得见的图一起重排，几轮下来引线不交叉、不相撞，挪得尽量少 */
  function layoutAll(list: Pin[], now: number, ahead = true) {
    // 先把各点换成镜头最后停下时的位置来排（排完下一帧又按眼下的位置画，偏移是同一份）
    if (ahead)
      for (const p of list) {
        const f = view?.finalPos?.(p.id);
        if (f) {
          p.gx = f.gx;
          p.gy = f.gy;
        }
      }
    const order = [...list].sort((a, b) => Number(b.s) - Number(a.s) || a.gy - b.gy);
    const start = new Map(order.map((p) => [p, p.cand >= 0 ? ([p.ox, p.oy] as [number, number]) : null]));
    for (const p of order) if (p.cand < 0) p.cand = best(p, othersOf(order, p), [], null, false).ci;
    for (let pass = 0; pass < 10; pass++) {
      let changed = false;
      for (const p of order) {
        const ci = best(p, othersOf(order, p), [], start.get(p) ?? null, false, 0.6).ci;
        if (ci !== p.cand) {
          p.cand = ci;
          changed = true;
        }
      }
      if (!changed) break;
    }
    for (const p of order) {
      if (start.get(p)) moveTo(p, p.cand, now, 1400);
      else {
        p.ox = 0;
        p.oy = lhOf(p, false) + 6; // 新冒出来的（跳过时还没走到的那些）从小印上长出来
        moveTo(p, p.cand, now, GROW_MS);
      }
    }
  }
  function placePins(now: number) {
    pinRaf = 0;
    if (!shown) return;
    const dt = Math.min(0.05, (now - (pinLast || now)) / 1000);
    pinLast = now;
    if (!blocks.length) measure();
    const ahead = final ? [] : (view?.routeAhead?.() ?? []);
    const live: Pin[] = [];
    for (const p of pins) {
      if (p.ready && !p.rest && now - p.t0 > ACTIVE_MS) p.rest = true;
      const pos = view?.screenPos(p.id);
      const gx = pos?.gx ?? pos?.x;
      const gy = pos?.gy ?? pos?.y;
      const vis = gx !== undefined && gy !== undefined && gx > -60 && gx < bounds[2] + 60 && gy > -60 && gy < bounds[3] + 60 && !(narrow.matches && p.rest && !p.s);
      p.vis = vis;
      if (vis) {
        p.gx = gx!;
        p.gy = gy!;
        live.push(p);
      }
    }
    if (pending && (pins.every((p) => p.ready || (narrow.matches && !p.s)) || now - pending > 1500)) {
      pending = 0;
      blocks = [];
      measure(true);
      layoutAll(pins.filter((p) => p.ready && !(narrow.matches && !p.s)), now);
    }
    if (final && !pending) {
      // 定格以后才读好、或才进画面的图：自己挑个空处长出来，别的不动
      for (const p of live) {
        if (p.cand >= 0 || !p.ready) continue;
        p.cand = best(p, othersOf(live, p), [], null, false).ci;
        p.ox = 0;
        p.oy = lhOf(p, false) + 6;
        moveTo(p, p.cand, now, GROW_MS);
      }
    } else if (!final) {
      // 航线还在走：新图挑一次位置，从小印上长出来；走过的不挪
      for (const p of live) {
        if (p.cand >= 0 || !p.ready) continue;
        const { ci } = best(p, othersOf(live, p), ahead, null, true);
        p.ox = 0;
        p.oy = lhOf(p, false) + 6;
        moveTo(p, ci, now, GROW_MS);
      }
      // 主角后来挡住了线头前面的路（镜头转过来了）：出来 1 秒以后提前缩成小图，不挪
      for (const p of live) {
        if (p.rest || p.cand < 0 || p.move || now - p.t0 < 1000) continue;
        const b = geom(p, CANDS[p.cand].dx, CANDS[p.cand].dy, 1, 22).box;
        if (ahead.some((a, j) => inBox(b, a.x, a.y, j ? 0 : 16))) p.rest = true;
      }
    }
    // 主角的框：走过的小图被它挡住时变淡
    const activeBoxes = live.filter((p) => !p.rest && p.cand >= 0).map((p) => geom(p, CANDS[p.cand].dx, CANDS[p.cand].dy, 1, 22).box);
    const f = Math.min(1, dt * 9);
    for (const p of pins) {
      const placed = p.vis && p.ready && p.cand >= 0;
      p.el.classList.toggle('on', placed);
      p.dot.classList.toggle('on', p.vis);
      if (!p.vis) {
        p.line.style.opacity = '0';
        continue;
      }
      p.dot.style.translate = `${p.gx}px ${p.gy}px`;
      if (!placed) {
        p.line.style.opacity = '0';
        continue;
      }
      let grow = 1;
      if (p.move) {
        const t = Math.min(1, (now - p.move.t0) / p.move.dur);
        const first = p.move.dur === GROW_MS;
        const e = first ? easeOut(t) : easeIO(t);
        p.ox = p.move.fx + (p.move.tx - p.move.fx) * e;
        p.oy = p.move.fy + (p.move.ty - p.move.fy) * e;
        if (first) grow = 0.3 + 0.7 * e;
        if (t >= 1) p.move = null;
      }
      p.k += (kOf(p) * grow - p.k) * (p.move && grow < 1 ? 1 : f);
      p.lh += (lhOf(p) - p.lh) * f;
      let g = geom(p, p.ox, p.oy, p.k, p.lh);
      // 悬停放大：整张挪进屏幕里（页头以下、底边署名以上）
      let sx = 0;
      let sy = 0;
      if (p.hover) {
        const b = geom(p, p.ox, p.oy, 1, 22).box;
        sx = Math.max(0, bounds[0] - b[0]) - Math.max(0, b[2] - bounds[2]);
        sy = Math.max(0, bounds[1] - b[1]) - Math.max(0, b[3] - bounds[3]);
      }
      p.hx += (sx - p.hx) * f;
      p.hy += (sy - p.hy) * f;
      if (p.hx || p.hy) g = geom(p, p.ox + p.hx, p.oy + p.hy, p.k, p.lh);
      const dim = p.rest && !p.hover && (activeBoxes.some((b) => overlap(b, g.box) > 0.15 * area(g.box)) || ahead.some((a, j) => inBox(g.box, a.x, a.y, j ? 4 : 20)));
      p.el.classList.toggle('dim', dim);
      p.el.style.translate = `${g.cx}px ${g.cy}px`;
      p.el.style.setProperty('--k', p.k.toFixed(3));
      p.el.classList.toggle('rest', p.rest && !p.hover);
      p.el.style.zIndex = p.hover ? '30' : p.rest ? (p.s ? '2' : '1') : '10';
      const [x1, y1, x2, y2] = g.seg;
      p.line.setAttribute('x1', x1.toFixed(1));
      p.line.setAttribute('y1', y1.toFixed(1));
      p.line.setAttribute('x2', x2.toFixed(1));
      p.line.setAttribute('y2', y2.toFixed(1));
      p.line.style.opacity = segLen(g.seg) < 6 ? '0' : dim ? '0.3' : '';
    }
    if (pins.length) pinRaf = requestAnimationFrame(placePins);
  }
  function preloadPhotos() {
    for (const id of featured ?? []) {
      const a = art(id);
      if (a) new Image().src = a.src;
    }
  }

  let view: MapView | null = null;
  let raf = 0;
  let playing = false;
  let shown = true;

  const showYear = (y: number) => {
    const [n, era] = eraOfYear(y).split(' · ');
    yearB.textContent = y >= maxYear ? '今天' : n.replace(' 年', '');
    yearS.textContent = y >= maxYear ? '' : era;
  };

  /** 动画放完（或被跳过）：年份到今天，镜头停在封面的位置，开始极慢地漂 */
  function settle(now: boolean) {
    playing = false;
    cancelAnimationFrame(raf);
    setYear(maxYear);
    showYear(maxYear);
    skipBtn.hidden = true;
    el.classList.remove('playing');
    el.classList.add('done');
    if (SAMPLE) {
      if (now) final = false; // 跳过：镜头一口气飞到最后的位置，按它重排
      restAll();
    }
    if (now) view?.reset(STILL); // 跳过时镜头一口气飞到最后的位置；减少动效时直接到
    view?.drift?.(shown && !STILL);
  }

  /** 地图读好了：放开场（减少动效、或读者已经进了地图时不放） */
  function ready(v: MapView) {
    view = v;
    el.querySelector('.cover-loading')?.remove();
    main.classList.remove('cover-wait');
    if (!shown) return;
    if (SAMPLE) v.spotlight?.(true, 0);
    if (STILL || !v.intro) return settle(true);
    playing = true;
    skipBtn.hidden = false;
    el.classList.add('playing');
    if (SAMPLE && v.tour && v.spotlight) {
      // 样片：所有点按年代都亮着，只是 B 级先藏起来；镜头沿航线飞，年份那一块不用
      setYear(maxYear);
      preloadPhotos();
      v.spotlight(true, 0);
      v.tour(addPin, () => playing && settle(false), restAll);
      return;
    }
    setYear(FROM - 20);
    showYear(FROM);
    v.intro(FALL);
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0 - SWEEP_AT) / SWEEP));
      const e = k * k * (3 - 2 * k); // 唐宋的点少，走慢些；明清的点多，一口气亮满
      const y = Math.round(FROM + (maxYear - FROM) * e);
      if (k > 0) {
        setYear(y);
        showYear(y);
      }
      if (k < 1 || t - t0 < FALL) raf = requestAnimationFrame(step);
      else settle(false);
    };
    raf = requestAnimationFrame(step);
  }

  /** 进地图：封面淡出，右栏滑进来，镜头落到平常的位置 */
  function enter(push = true) {
    if (!shown) return;
    shown = false;
    if (playing) settle(false);
    view?.drift?.(false);
    view?.spotlight?.(false, STILL ? 0 : LEAVE * 1.4); // 样片：进地图时 B 级淡出来，航线收起
    el.classList.add('out');
    main.classList.remove('cover-on');
    main.classList.add('cover-leaving');
    onLayout(STILL ? 0 : LEAVE);
    view?.reset(STILL);
    if (push) history.pushState(null, '', SAMPLE ? './?map&cover=a' : './?map');
    window.setTimeout(() => main.classList.remove('cover-leaving'), LEAVE);
  }

  /** 回封面（浏览器“后退”回到首页地址）：不重放动画，直接是封面最后的样子 */
  function back() {
    if (shown) return;
    shown = true;
    el.classList.remove('out');
    main.classList.add('cover-on');
    view?.spotlight?.(true, STILL ? 0 : LEAVE);
    onLayout(STILL ? 0 : LEAVE);
    if (view) settle(false);
    view?.reset(STILL);
  }

  enterBtn.addEventListener('click', () => enter());
  skipBtn.addEventListener('click', () => settle(true));
  addEventListener('keydown', (e) => {
    if (!shown) return;
    if (e.key === 'Escape' && playing) settle(true);
    else if (e.key === 'Enter' && document.activeElement === document.body) enter();
  });
  // 在封面上往下滚，就当是要进地图
  el.addEventListener('wheel', (e) => e.deltaY > 0 && enter(), { passive: true });
  addEventListener('popstate', () => (wantCover() ? back() : enter(false)));

  return {
    ready,
    get shown() {
      return shown;
    },
  };
}
