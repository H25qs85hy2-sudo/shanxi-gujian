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
  // 每处 S、A 级到站时：脚下一枚贴地小印（S 级朱砂方印，A 级赭石圆点），上面弹出建筑抠图（白描边画在图里，见
  // data/cutouts.json）和名字签，S 级名字前多一个朱砂小印，示意渲染的名字后标“示意”。
  // 图有两档大小：刚到站的“主角”高 120 像素；约 2.3 秒后（或后面又来了两座）缩成留下的小图，S 级 72、A 级 52，
  // 一直留在图上，放完定格时 23 张都在（手机上只留 S 级）。小图上 A 级不写名字，鼠标停上去放回大图并显示名字。
  // 排布：图不直接压在点上，每帧按“主角、S 级、A 级”的先后，在点四周的一组候选位置里挑一个不和别的图、小印、
  // 左边标题和按钮相撞的（挑不到就挑撞得最少的），图和小印之间连一根细引线；上一帧的位置还能用就不挪，挪也是慢慢滑过去。
  // 图解码好才弹出（不在动画里解码）。
  interface Pin {
    id: string;
    s: boolean;
    el: HTMLElement;
    dot: HTMLElement;
    line: SVGLineElement;
    aspect: number;
    lw: number;
    t0: number;
    ready: boolean;
    rest: boolean;
    hover: boolean;
    ox: number;
    oy: number;
    cand: number;
    placed: boolean;
  }
  const ART_H = () => (narrow.matches ? 84 : 120);
  const REST_S = 0.6;
  const REST_A = 0.433;
  const ACTIVE_MS = 2300;
  const narrow = matchMedia('(max-width: 760px)');
  const pins: Pin[] = [];
  let pinRaf = 0;
  let pinLast = 0;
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
  /** 候选位置：图的“落点”（建筑图底边中点）相对小印的偏移，先近后远、先上后侧 */
  const CANDS: [number, number][] = [];
  for (const r of [0, 46, 92, 140]) {
    for (const deg of r ? [0, -40, 40, -80, 80, -125, 125, 180] : [0]) {
      const a = (deg * Math.PI) / 180;
      CANDS.push([r * Math.sin(a), -r * Math.cos(a)]);
    }
  }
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
    const now = performance.now();
    const entry: Pin = {
      id, s, el: pin, dot, line, aspect: a?.aspect ?? 1, lw: (pin.querySelector('.pin-name') as HTMLElement).offsetWidth,
      t0: now, ready: !a, rest, hover: false, ox: 0, oy: 0, cand: -1, placed: false,
    };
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
  /** 放完（或跳过、减少动效）：23 座都在，都是小图 */
  function restAll() {
    for (const id of featured ?? []) addPin(id, true);
    for (const p of pins) p.rest = true;
    if (!pinRaf) pinRaf = requestAnimationFrame(placePins);
  }
  type Box = [number, number, number, number];
  let blocks: Box[] = [];
  /** 封面上的字和按钮占的地方，图不往那里摆 */
  function measureBlocks() {
    const base = pinLayer.getBoundingClientRect();
    blocks = [...el.querySelectorAll<HTMLElement>('.cover-title, .cover-foot, .cover-skip:not([hidden]), .cover-credits summary')].map((b) => {
      const r = b.getBoundingClientRect();
      return [r.left - base.left - 8, r.top - base.top - 8, r.right - base.left + 8, r.bottom - base.top + 8] as Box;
    });
  }
  addEventListener('resize', measureBlocks);
  const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  function placePins(now: number) {
    pinRaf = 0;
    if (!shown) return;
    const dt = Math.min(0.05, (now - (pinLast || now)) / 1000);
    pinLast = now;
    if (!blocks.length) measureBlocks();
    const W = pinLayer.clientWidth;
    const H = pinLayer.clientHeight;
    const artH = ART_H();
    const placed: Box[] = [];
    const dots: { p: Pin; b: Box }[] = [];
    const live: { p: Pin; gx: number; gy: number }[] = [];
    for (const p of pins) {
      if (p.ready && !p.rest && now - p.t0 > ACTIVE_MS) p.rest = true;
      const pos = view?.screenPos(p.id);
      const gx = pos?.gx ?? pos?.x;
      const gy = pos?.gy ?? pos?.y;
      const vis = gx !== undefined && gy !== undefined && gx > -40 && gx < W + 40 && gy > -40 && gy < H + 40 && !(narrow.matches && p.rest && !p.s);
      p.el.classList.toggle('on', vis && p.ready);
      p.dot.classList.toggle('on', vis);
      p.line.style.opacity = vis && p.ready ? '' : '0';
      if (!vis) {
        p.placed = false;
        continue;
      }
      p.dot.style.translate = `${gx}px ${gy}px`;
      dots.push({ p, b: [gx! - 7, gy! - 7, gx! + 7, gy! + 7] });
      live.push({ p, gx: gx!, gy: gy! });
    }
    // 主角先摆，再 S 级、A 级；同一档里先到的先摆（位置更稳）
    live.sort((x, y) => Number(x.p.rest) - Number(y.p.rest) || Number(y.p.s) - Number(x.p.s) || x.p.t0 - y.p.t0);
    for (const { p, gx, gy } of live) {
      const k = p.rest ? (p.s ? REST_S : REST_A) : 1;
      const ah = artH * k;
      const aw = ah * p.aspect * 0.86; // 图边留白约 7%
      const showName = !p.rest || p.s;
      const lh = showName ? (p.rest ? 17 : 22) : 0;
      const lw = showName ? p.lw * (p.rest ? 0.85 : 1) : 0;
      const lift = lh + 6; // 落点抬到名字签上面，名字签不压住小印
      const box = (cx: number, cy: number): Box => [Math.min(cx - aw / 2, cx - lw / 2), cy - ah * 0.93, Math.max(cx + aw / 2, cx + lw / 2), cy + lh - 4];
      const cost = (ci: number) => {
        const [dx, dy] = CANDS[ci];
        const b = box(gx + dx, gy + dy - lift);
        let c = 0;
        for (const o of placed) c += overlap(b, o);
        for (const d of dots) if (d.p !== p) c += 3 * overlap(b, d.b);
        for (const o of blocks) c += 2 * overlap(b, o);
        c += (Math.max(0, -b[0]) + Math.max(0, b[2] - W)) * (b[3] - b[1]) + (Math.max(0, -b[1]) + Math.max(0, b[3] - H)) * (b[2] - b[0]);
        return c;
      };
      let best = p.cand >= 0 && p.placed && cost(p.cand) === 0 ? p.cand : -1;
      if (best < 0) {
        let bestC = Infinity;
        for (let ci = 0; ci < CANDS.length; ci++) {
          const c = cost(ci) + ci * 2; // 同样不撞时取近的、靠上的
          if (c < bestC) {
            bestC = c;
            best = ci;
            if (c === ci * 2) break;
          }
        }
      }
      p.cand = best;
      const [tx, ty] = CANDS[best];
      if (!p.placed) {
        p.ox = tx;
        p.oy = ty;
        p.placed = true;
      } else {
        const f = Math.min(1, dt * 7);
        p.ox += (tx - p.ox) * f;
        p.oy += (ty - p.oy) * f;
      }
      const cx = gx + p.ox;
      const cy = gy + p.oy - lift;
      placed.push(box(cx, cy));
      p.el.style.translate = `${cx}px ${cy}px`;
      p.el.style.setProperty('--k', String(p.hover ? 1 : k));
      p.el.classList.toggle('rest', p.rest && !p.hover);
      p.el.classList.toggle('hover', p.hover);
      p.el.style.zIndex = p.hover ? '30' : p.rest ? (p.s ? '2' : '1') : '10';
      // 引线：小印到名字签底边（或图的底边）
      const ex = cx;
      const ey = cy + (lh ? lh - 4 : 0);
      const len = Math.hypot(ex - gx, ey - gy);
      p.line.setAttribute('x1', String(gx));
      p.line.setAttribute('y1', String(gy));
      p.line.setAttribute('x2', String(ex));
      p.line.setAttribute('y2', String(ey));
      if (len < 5) p.line.style.opacity = '0';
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
    if (SAMPLE) restAll();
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
      v.tour(addPin, () => playing && settle(false));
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
