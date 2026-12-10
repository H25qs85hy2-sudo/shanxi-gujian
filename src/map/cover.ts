// 首页封面（2026-12-09 作者定）：直接打开网站首页时先是封面——地图铺满窗口，左边竖排“观晋”、印章和一句话，
// 底下“进入地图”。立体地图读好后放开场：镜头从全省正上方高处落下，年份从唐走到今天，国保按年代一座座亮起；
// 放完停在封面上（S 级点的光圈照常漾，镜头极慢地左右漂），点“进入地图”（或往下滚、回车）才进地图。
// 进地图在同一页里过渡：封面的字淡出，右栏从右边滑进来盖在地图上，镜头一口气落到平常的位置。画布大小始终不变，
// 所以没有“咯噔”一下（右栏盖在地图上，地图的取景中心往左让出右栏的宽度，见 terrain3d.ts 的 setInsets）。
// 每次打开首页都有封面；不经过封面的：网址带参数（?map、?region= 等）或 #单位。页头的“地图”链到 ./?map。
// 系统要求减少动效时，封面直接是最后的样子，没有动画。
import { coverOf, photosOf, sourceName } from './photos';

/** 首页封面用的建筑抠图（data/cutouts.json）：对原照片的改编，署名沿用原照片 */
interface Cutout { file: string; photo?: string; render?: string }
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
  // S、A 级同一个样式：建筑抠图（白描边、淡阴影都画在图里，见 data/cutouts.json），底边落在点上，下面一条名字签；
  // S 级只在名字前多一个朱砂小印。没有照片的两处（稷王庙、开化寺）用本项目的示意渲染，名字后标“示意”。
  // 清单里没有的先用中图照片（白边圆角）顶着，再没有就只出名字签。
  // 图解码好才弹出（不在动画里解码）；停约 2 秒收起，只留地图上的点；挨得近的，后来的顶替先来的。
  const pins: { id: string; el: HTMLElement; t0: number; life: number; ready: boolean }[] = [];
  let pinRaf = 0;
  const pinLayer = document.createElement('div');
  pinLayer.className = 'cover-pins';
  pinLayer.setAttribute('aria-hidden', 'true');
  el.append(pinLayer);
  const art = (id: string) => {
    const cut = CUTOUTS[id];
    if (cut) return { src: BASE + cut.file, cut: true, sketch: !!cut.render };
    const ph = coverOf(id);
    return ph ? { src: ph.mid, cut: false, sketch: false } : null;
  };
  function addPin(id: string) {
    const meta = info?.(id);
    if (!meta || !view || !playing) return;
    const a = art(id);
    const pin = document.createElement('figure');
    pin.className = `cover-pin${a ? (a.cut ? ' is-cut' : ' is-photo') : ' no-art'}`;
    pin.innerHTML = `${a ? '<img alt="" />' : ''}<figcaption>${meta.rank === 'S' ? '<i class="pin-seal"></i>' : ''}<b></b>${a?.sketch ? '<small>示意</small>' : ''}</figcaption>`;
    pin.querySelector('b')!.textContent = meta.name;
    pinLayer.append(pin);
    const now = performance.now();
    const at = view.screenPos(id);
    for (const p of pins) {
      const q = view.screenPos(p.id);
      if (at && q && Math.hypot(at.x - q.x, at.y - q.y) < 150) p.life = Math.min(p.life, now - p.t0 + 200);
    }
    const entry = { id, el: pin, t0: now, life: 2100, ready: !a };
    pins.push(entry);
    if (a) {
      const img = pin.querySelector('img')!;
      img.src = a.src;
      void img.decode().catch(() => {}).then(() => {
        entry.ready = true;
        entry.t0 = performance.now();
      });
    }
    if (!pinRaf) pinRaf = requestAnimationFrame(placePins);
  }
  function placePins(now: number) {
    pinRaf = 0;
    for (let k = pins.length - 1; k >= 0; k--) {
      const p = pins[k];
      const pos = view?.screenPos(p.id);
      const age = now - p.t0;
      if (p.ready && age > p.life + 500) {
        p.el.remove();
        pins.splice(k, 1);
        continue;
      }
      if (pos) p.el.style.translate = `${pos.x}px ${pos.y - pos.r - 4}px`;
      p.el.classList.toggle('on', p.ready && !!pos && age < p.life);
    }
    if (pins.length) pinRaf = requestAnimationFrame(placePins);
  }
  function clearPins() {
    for (const p of pins) p.el.remove();
    pins.length = 0;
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
    if (SAMPLE) clearPins();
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
