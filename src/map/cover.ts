// 首页封面（2026-12-09 作者定）：直接打开网站首页时先是封面——地图铺满窗口，左边竖排“观晋”、印章和一句话，
// 底下“进入地图”。立体地图读好后放开场：镜头从全省正上方高处落下，年份从唐走到今天，国保按年代一座座亮起；
// 放完停在封面上（S 级点的光圈照常漾，镜头极慢地左右漂），点“进入地图”（或往下滚、回车）才进地图。
// 进地图在同一页里过渡：封面的字淡出，右栏从右边滑进来盖在地图上，镜头一口气落到平常的位置。画布大小始终不变，
// 所以没有“咯噔”一下（右栏盖在地图上，地图的取景中心往左让出右栏的宽度，见 terrain3d.ts 的 setInsets）。
// 2026-12-14 作者定：原来的样片封面（?cover=a）改成默认——封面上只有 S、A 级，一条朱砂线按四条建议路线从南往北串起 23 处，
// 镜头跟着线走，线到哪里弹出那座建筑的抠图；放完停在封面上点名（见第 14 节）。上面说的“年份从唐走到今天”的开场
// 只在立体地形读不出来、退回平面图时还用。旧的 ?cover=a 链接照样进封面。
// 每次打开首页都有封面；不经过封面的：网址带参数（?map、?region= 等）或 #单位。页头的“地图”链到 ./?map。
// 系统要求减少动效时，封面直接是最后的样子，没有动画。
import { wantCover } from './cover-entry';
import { SMALL_COVER } from '../mq';
import { CUTOUTS, cutoutCredit, fillBoost } from './cutouts';
import { createCoverImages } from './cover-images';
import { coverStops } from './cover-stops';
import { type MapView } from './view';

export { wantCover };

interface CoverOptions {
  main: HTMLElement;
  wrap: HTMLElement;
  setYear: (y: number) => void;
  maxYear: number;
  eraOfYear: (y: number) => string;
  /** 进地图、回封面时重新量右栏让出的宽度交给地图；animate 是过渡毫秒数 */
  onLayout: (animate: number) => void;
  /** 样片：照片卡上写的名字、年代和层级 */
  info?: (id: string) => { name: string; era: string; rank: 'S' | 'A'; region?: string } | null;
  /** 样片：S、A 级的单位 id，照片先预读 */
  featured?: string[];
  /** 点建筑图和点地图针共用选中入口，名片和镜头才会一致 */
  onPick?: (id: string) => void;
  onReturn?: () => void;
  /** 点中的那张图飞下来落到哪儿、多大（相对地图容器），到了以后由地图接着立住（stand.ts） */
  landing?: (id: string) => { x: number; y: number; h: number } | null;
  onLand?: (id: string) => void;
}

export function createCover({ main, wrap, setYear, maxYear, eraOfYear, onLayout, info, featured, onPick, onReturn, landing, onLand }: CoverOptions) {
  const images = createCoverImages();
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FROM = 618; // 唐开国
  const FALL = 5600; // 镜头落下来
  const SWEEP_AT = 1100; // 年份开始走
  const SWEEP = 4800;
  const LEAVE = STILL ? 0 : 800; // 与 --motion-scene 同步
  const panel = main.querySelector<HTMLElement>('#panel')!;
  panel.inert = true;
  let keyboard = false;
  let cancelPick: (() => void) | undefined;

  const seal = wrap.querySelector<SVGElement>('.cover-seal svg')
    ?? document.querySelector('.site-header .seal')?.cloneNode(true) as SVGElement | undefined;
  // 首屏已在 HTML 中，沿用节点，避免字体和按钮二次入场。
  const el = wrap.querySelector<HTMLElement>('.cover')!;
  if (seal && !seal.isConnected) el.querySelector('.cover-seal')!.append(seal);
  // 抠图的署名（CC BY / BY-SA 的授权条件）：点开才看得到
  const credits = el.querySelector<HTMLElement>('.cover-credits ol');
  if (credits) {
    const rows: string[] = [];
    for (const id of featured ?? []) {
      const credit = cutoutCredit(id);
      if (!credit) continue;
      const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
      rows.push(`<li><b>${esc(info?.(id)?.name ?? '')}</b> ${credit}</li>`);
    }
    credits.innerHTML = rows.join('');
    // 手机上右下角和底边的地图署名挤在一起：挪进按钮组下面，跟着排版走
    const box = credits.parentElement!;
    const foot = el.querySelector<HTMLElement>('.cover-foot')!;
    const small = matchMedia(SMALL_COVER);
    const seat = () => (small.matches ? foot.append(box) : foot.after(box));
    seat();
    small.addEventListener('change', seat);
  }
  const yearB = el.querySelector<HTMLElement>('.cover-year b')!;
  const yearS = el.querySelector<HTMLElement>('.cover-year span')!;
  const skipBtn = el.querySelector<HTMLButtonElement>('.cover-skip')!;
  const enterBtn = el.querySelector<HTMLButtonElement>('.cover-enter')!;
  enterBtn.onclick = null;
  // 手机上封面占满页头以下的一屏：页头折几行由屏幕宽度定，量出来交给 CSS
  const header = document.querySelector<HTMLElement>('.site-header');
  const fitHeader = () => main.style.setProperty('--header-h', `${header?.offsetHeight ?? 0}px`);
  fitHeader();
  // 电脑封面上地形伸到页头底下（页头只留一层淡纸色），不然山河在页头下沿齐齐切断。手机上地图放得低，用不着
  const phone = matchMedia(SMALL_COVER);
  let bleedTimer = 0;
  function bleed(on: boolean) {
    clearTimeout(bleedTimer);
    const px = on && view?.setBleed && !phone.matches && CSS.supports('overflow', 'clip') ? header?.offsetHeight ?? 0 : 0;
    document.documentElement.style.setProperty('--bleed', `${px}px`);
    document.documentElement.classList.toggle('cover-bleed', px > 0);
    view?.setBleed?.(px);
  }
  /** 进了地图、镜头停稳、页头也盖上了再收回，飞行中不改画布大小 */
  function unbleed(wait: number) {
    clearTimeout(bleedTimer);
    bleedTimer = window.setTimeout(() => (view?.coverMoving?.() ? unbleed(200) : bleed(false)), wait);
  }
  addEventListener('resize', () => {
    fitHeader();
    if (shown) bleed(true);
  });
  // 地形读好前用静态省界和地形小图：别让先画出来的平面图、亮满的点闪一下
  main.classList.add('cover-on', 'cover-wait');
  document.documentElement.classList.add('cover-mode');
  el.classList.add('in');

  // ---------- 样片：航线走到哪，那里冒出这座建筑 ----------
  // 每处 S、A 级到站时：脚下一枚贴地小印（S 级朱砂方印，A 级赭石圆点），建筑抠图（白描边画在图里，见
  // data/cutouts.json）连着名字签从小印上沿一根细引线“长”出来，S 级名字前多一个朱砂小印，示意渲染的名字后标“示意”。
  // 主角按面积定大小，免得宽殿挤成窄带、塔显得过高；约 2.3 秒后（或后面又来了两座）在原地缩成小图。
  // 放完定格时 23 张都在（手机上只留 S 级），A 级小图平时收起名字签。
  // 排布（2026-12-10 第四版，作者要求“顺、不乱动、不挡线头”）：
  // - 新图出来时挑一次位置：点四周一组候选里，避开别的图、小印、左边标题和按钮、屏幕边，也避开线头和它前面约
  //   260 公里的线（routeAhead），引线尽量不和别的引线交叉；之后跟着地图一起走，不再换位置。
  // - 走过的小图不挪（A 级收起名字签时图也不往下掉）；被主角或线头挡住时只变淡，让开视线。主角后来挡住了线头前面的路，
  //   就提前缩成小图，也不挪。
  // - 定格：航线走完、镜头开始拉高时，按镜头最后停的位置（finalPos）把所有图一起重排一遍（多轮，算上引线交叉、
  //   挪动的距离），趁拉高时滑过去；停稳后的轻浮只挪显示位置，避免扰动排布和小印。
  // - 悬停、键盘聚焦或点名时，图整体挪进屏幕里，不被页头和底边的署名挡住。
  // 图解码好才弹出（不在动画里解码）。
  type Box = [number, number, number, number];
  type Seg = [number, number, number, number];
  interface Move { fx: number; fy: number; tx: number; ty: number; t0: number; dur: number }
  interface Pin {
    id: string;
    s: boolean;
    region?: string;
    /** 定格排布时按疏密另乘的缩小系数（挤的那一片小一点，见 layoutAll），没排过是 1 */
    dk?: number;
    el: HTMLElement;
    art: HTMLElement;
    dot: HTMLElement;
    leader: SVGGElement;
    line: SVGLineElement;
    aspect: number;
    height: number;
    lw: number;
    /** 留下的小图名字签缩小以后的实际宽度，第一次缩小后量 */
    lwRest?: number;
    eraWidth: number;
    floatPeriod: number;
    floatPhase: number;
    t0: number;
    ready: boolean;
    rest: boolean;
    hover: boolean;
    focus: boolean;
    cand: number; // 选定的候选位置，-1 = 还没摆
    ox: number; // 眼下的偏移（动画中）
    oy: number;
    move: Move | null;
    k: number; // 眼下的大小（平滑过去）
    lh: number; // 眼下名字签的高
    nx: number; // 漂到字边上时让开的那一点，不计入排布
    ny: number;
    hx: number; // 放大时挪进屏幕的那一点，不计入排布
    hy: number;
    gx: number;
    gy: number;
    vis: boolean;
  }
  const narrow = matchMedia(SMALL_COVER);
  const touch = matchMedia('(pointer: coarse)');
  const ART_AREA = 120 * 168;
  const REST_S = 0.6;
  const REST_A = 0.433; // 外部评估 3.2 建议缩到 40–46 像素，作者看过样片不改（2026-12-15）
  const ACTIVE_MS = 2300;
  const GROW_MS = 700;
  // 定格后的待机放慢（2026-12-13 作者定，按外部评估 3.4）：先静止 2.5 秒；点名间隔 7 秒；
  // 轻浮只剩 1 像素；悬停、聚焦时镜头漂移也停，离开 3 秒后再接着漂；90 秒没有任何操作，镜头不再漂，只留点名
  const CALM_STILL = 2500;
  const CALL_INTERVAL = 7000;
  let calmDrift = true;
  let calmEngagedAt = 0;
  let calmInputAt = performance.now();
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, () => (calmInputAt = performance.now()), { passive: true });
  const CALL_RAMP = 600;
  const CALL_HOLD = 1800;
  const CALL_END = CALL_RAMP * 2 + CALL_HOLD;
  const PING_MS = 1100;
  const pins: Pin[] = [];
  let lastPicked: Pin | undefined;
  let pinRaf = 0;
  let pinLast = 0;
  let adjusting = false;
  /** 航线开始拉高就准备定格，直到排布滑完、镜头停稳才开始轻浮和点名。 */
  let final = false;
  let pending = false;
  let floatSince = 0;
  let callOrder: Pin[] = [];
  let callIndex = 0;
  let nextCallAt = 0;
  let callout: { pin: Pin; t0: number } | null = null;
  const pinLayer = document.createElement('div');
  pinLayer.className = 'cover-pins';
  const leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  leaders.classList.add('cover-leaders');
  leaders.setAttribute('aria-hidden', 'true');
  pinLayer.append(leaders);
  el.append(pinLayer);

  // 航线沿用真实到站顺序，拉高后可按片区浏览。地图上的文字和点选入口一直保留。
  const rail = document.createElement('div');
  rail.className = 'cover-regions';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', '按片区突出封面建筑，再点一次取消');
  const regionNames = [...new Set(coverStops.map(id => info?.(id)?.region).filter((region): region is string => !!region))];
  let currentRegion = '', fixedRegion = '';
  const regionButtons = regionNames.map(name => {
    const b = document.createElement('button');
    b.textContent = name;
    b.type = 'button';
    b.title = '突出' + name + '的建筑';
    b.setAttribute('aria-pressed', 'false');
    const preview = (region = '') => {
      if (!final) return;
      markRegion(region || fixedRegion);
    };
    b.onpointerenter = e => { if (e.pointerType === 'mouse') preview(name); };
    b.onpointerleave = () => preview();
    b.onfocus = () => { if (b.matches(':focus-visible')) preview(name); };
    b.onblur = () => preview();
    b.onclick = () => {
      fixedRegion = fixedRegion === name ? '' : name;
      markRegion(fixedRegion, true);
    };
    rail.append(b);
    return b;
  });
  rail.inert = true;
  el.querySelector('.cover-foot')!.prepend(rail);
  function markRegion(name = '', force = false) {
    if (currentRegion === name && !force) return;
    currentRegion = name;
    regionButtons.forEach((b, i) => {
      b.classList.toggle('here', name === regionNames[i]);
      b.setAttribute('aria-pressed', String(fixedRegion === regionNames[i]));
    });
    if (!final) return;
    for (const p of pins) {
      const dim = !!name && p.region !== name;
      p.el.classList.toggle('elsewhere', dim);
      p.dot.classList.toggle('elsewhere', dim);
      p.leader.classList.toggle('elsewhere', dim);
    }
  }
  function clearRegion() {
    fixedRegion = '';
    markRegion('', true);
  }
  const wideRail = matchMedia('(min-width: 900px) and (min-height: 610px)');
  wideRail.addEventListener('change', clearRegion);
  el.addEventListener('pointerdown', e => {
    if (currentRegion && final && !rail.contains(e.target as Node)) clearRegion();
  });
  /** 候选位置：图的“落点”相对小印的偏移，先近后远、先上后侧；第 0 个是正上方贴着 */
  const CANDS: { dx: number; dy: number; ring: number; turn: number }[] = [];
  // 最外一圈 175 像素 2026-12-19 去掉：放到那么远，图常落在省界外面（作者：悬空寺、佛光寺、永乐宫离得太远、太难看）
  [0, 40, 80, 125].forEach((r, ring) => {
    for (const deg of r ? [0, -35, 35, -70, 70, -110, 110, -150, 150, 180] : [0]) {
      const a = (deg * Math.PI) / 180;
      CANDS.push({ dx: r * Math.sin(a), dy: -r * Math.cos(a), ring, turn: Math.abs(deg) });
    }
  });
  // 手机上图缩到 0.7；矮屏（320 × 568、375 × 667 这类）留给全省的那段更短，再按屏高缩，最小到 0.6 倍（2026-12-16）
  // 电脑上窗口矮了（浏览器带着地址栏、书签栏，常见高 700 上下）：全省跟着变小，23 张图还按原大就挤成一摞、压住别家的小印，
  // 甚至被挤到别的城市旁边（2026-12-17 作者截图）。按留给全省的高度缩，820 高（评估基准 1366 × 820）及以上不变，最小 0.75 倍；
  // 窗口窄时全省按宽度收，也一并算上
  // 乘 1.1：封面上全省放大一成，图跟着同比例放大（2026-12-19 作者）
  const deskK = () => 1.1 * Math.min(1, Math.max(0.75, Math.min((innerHeight - 130) / 690, (innerWidth - 480) / 886)));
  const phoneK = () => (narrow.matches ? 0.7 * Math.min(1, Math.max(0.6, (innerHeight - 260) / 520)) : deskK());
  const fitPhoneK = () => el.style.setProperty('--phone-k', phoneK().toFixed(3));
  fitPhoneK();
  addEventListener('resize', fitPhoneK);
  // 定格时挤不下就整批小一点（crowd，layoutAll 里挑），不把图往远处推（2026-12-19）
  let crowd = 1;
  const smallK = (p: Pin) => (p.s ? REST_S : REST_A) * crowd * (p.dk ?? 1);
  const kOf = (p: Pin) => p.rest ? smallK(p) : 1;
  const lhOf = (p: Pin, detail = false) => p.rest && !detail ? 17 : (p.s ? 22 : 21) + (detail ? 16 : 0);
  /** 图在偏移 (dx, dy)、大小 k、名字签高 lh 时：落点、外框、引线 */
  function geom(p: Pin, dx: number, dy: number, k: number, lh: number, detail = false) {
    const ah = p.height * phoneK() * k;
    const aw = ah * p.aspect;
    // A 级小图收起名字时仍留高度，图才不会往下掉。
    const show = detail || !p.rest || p.s;
    const lw = detail ? Math.max(p.lw, p.eraWidth) : show ? (p.rest ? (p.lwRest ?? p.lw * 0.85) : p.lw) : 0;
    const cx = p.gx + dx;
    const cy = p.gy + dy - lh - 6; // 落点抬到名字签上面，名字签不压住小印
    const bottom = show ? cy + Math.max(0, (detail ? lhOf(p, true) : lh) - 4) : cy;
    const box: Box = [cx - Math.max(aw, lw) / 2, cy - ah, cx + Math.max(aw, lw) / 2, bottom];
    const seg: Seg = [p.gx, p.gy, cx, bottom];
    // CSS 里的名字签扣住图片下沿 4 像素，定格避让也按签实际占的高度算。
    const name: Box | null = show ? [cx - lw / 2, cy - (final ? 4 : 0), cx + lw / 2, bottom] : null;
    return { cx, cy, box, seg, name };
  }
  const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const area = (a: Box) => (a[2] - a[0]) * (a[3] - a[1]);
  const inBox = (b: Box, x: number, y: number, pad: number) => x > b[0] - pad && x < b[2] + pad && y > b[1] - pad && y < b[3] + pad;
  const segLen = (s: Seg) => Math.hypot(s[2] - s[0], s[3] - s[1]);
  /** 两框各往外放 d 像素后的重叠面积（不新建数组：定格排布要算几十万次） */
  const overlapPad = (a: Box, b: Box, d: number) =>
    Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]) + 2 * d) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]) + 2 * d);
  const cross = (a: Seg, b: Seg) => {
    if (Math.max(a[0], a[2]) < Math.min(b[0], b[2]) || Math.min(a[0], a[2]) > Math.max(b[0], b[2]) || Math.max(a[1], a[3]) < Math.min(b[1], b[3]) || Math.min(a[1], a[3]) > Math.max(b[1], b[3])) return false;
    if (segLen(a) < 6 || segLen(b) < 6) return false;
    const o = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    return o(a[0], a[1], a[2], a[3], b[0], b[1]) * o(a[0], a[1], a[2], a[3], b[2], b[3]) < 0 && o(b[0], b[1], b[2], b[3], a[0], a[1]) * o(b[0], b[1], b[2], b[3], a[2], a[3]) < 0;
  };
  /** 引线（去掉两头各 4 像素）有没有穿过框 */
  const segHits = (sg: Seg, b: Box) => {
    // 先按两头的外接框粗筛，碰不到就不逐点算（定格排布要算几十万次）
    if (Math.max(sg[0], sg[2]) < b[0] - 2 || Math.min(sg[0], sg[2]) > b[2] + 2 || Math.max(sg[1], sg[3]) < b[1] - 2 || Math.min(sg[1], sg[3]) > b[3] + 2) return false;
    const n = Math.ceil(segLen(sg) / 8);
    for (let j = 1; j < n; j++) {
      const t = j / n;
      if (inBox(b, sg[0] + (sg[2] - sg[0]) * t, sg[1] + (sg[3] - sg[1]) * t, -2)) return true;
    }
    return false;
  };
  function addPin(id: string, rest = false) {
    const meta = info?.(id);
    const cut = CUTOUTS[id];
    if (!meta || !cut || pins.some((p) => p.id === id)) return;
    if (!rest) markRegion(meta.region);
    const s = meta.rank === 'S';
    const pin = document.createElement('figure');
    pin.className = `cover-pin ${s ? 'is-s' : 'is-a'}`;
    pin.inert = true;
    pin.dataset.id = id; // 自动检查（scripts/visual.mjs）按它认出晋祠那一帧
    pin.innerHTML = `<div class="pin-art" role="button" tabindex="0"></div>
      <figcaption class="pin-name">
        <span class="pin-name-row">${s ? '<i class="pin-seal" aria-hidden="true"></i>' : ''}<b></b>${cut.render ? '<small>示意</small>' : ''}</span>
        <span class="pin-era"></span>
      </figcaption>`;
    pin.querySelector('b')!.textContent = meta.name;
    const era = pin.querySelector<HTMLElement>('.pin-era')!;
    era.textContent = meta.era;
    const artEl = pin.querySelector<HTMLElement>('.pin-art')!;
    const dot = document.createElement('i');
    dot.className = `cover-dot ${s ? 'is-s' : 'is-a'}`;
    dot.setAttribute('aria-hidden', 'true');
    // 纸色底线复用同一根直线，图签浮动时只需更新一组端点。
    const leader = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.id = `cover-leader-${id}`;
    const backing = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    backing.setAttribute('href', `#${line.id}`);
    leader.append(backing, line);
    leaders.append(leader);
    pinLayer.append(dot, pin);
    const aspect = cut.w && cut.h ? cut.w / cut.h : 1.4;
    // 宽高用同一比例，先限高再限宽，留住抠图原来的宽高比。
    const height = Math.min(260 / aspect, Math.max(70, Math.min(150, Math.sqrt(ART_AREA / aspect)))) * fillBoost(cut);
    const entry: Pin = {
      id, s, region: meta.region, el: pin, art: artEl, dot, leader, line, aspect, height, lw: pin.querySelector<HTMLElement>('.pin-name')!.offsetWidth,
      eraWidth: era.offsetWidth + 20, floatPeriod: 5000 + Math.random() * 2000, floatPhase: Math.random() * Math.PI * 2,
      t0: performance.now(), ready: false, rest, hover: false, focus: false, cand: -1, ox: 0, oy: 0, move: null,
      k: 0, lh: 0, hx: 0, hy: 0, nx: 0, ny: 0, gx: 0, gy: 0, vis: false,
    };
    entry.k = kOf(entry) * 0.3;
    entry.lh = lhOf(entry);
    pin.style.setProperty('--art-h', `${height}px`);
    pins.push(entry);
    // 新主角一出来，已经有两座在当主角时，最早的那座先缩成小图
    if (!rest) {
      const actives = pins.filter((p) => p !== entry && !p.rest);
      if (actives.length >= 2) actives.sort((x, y) => x.t0 - y.t0)[0].rest = true;
    }
    artEl.style.setProperty('--pin-ratio', String(aspect));
    artEl.style.setProperty('--label-w', `${entry.lw}px`);
    images.bind(id, (img) => {
      // 预览与高清始终共用原图比例和题签位置。两者都失败时，题签仍可进入地图。
      if (img && img.parentElement !== artEl) {
        const previous = artEl.querySelector('img');
        artEl.replaceChildren(img);
        // 预览已解码，高清图在相同外框内接替；不让两张图片参与排版。
        if (previous && !STILL && shown && pin.classList.contains('on')) {
          const layer = document.createElement('span');
          layer.className = 'pin-preview';
          layer.style.backgroundImage = 'url("' + previous.src + '")';
          artEl.append(layer);
          layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 210 }).finished.then(() => layer.remove(), () => layer.remove());
        }
      }
      pin.classList.toggle('no-art', !img);
      if (entry.ready) return;
      entry.ready = true;
      entry.t0 = performance.now();
    });
    artEl.setAttribute('aria-label', meta.name);
    artEl.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      entry.hover = true;
      lastPicked = entry;
    });
    artEl.addEventListener('pointerleave', () => (entry.hover = false));
    artEl.addEventListener('focus', () => {
      entry.focus = true;
      lastPicked = entry;
    });
    artEl.addEventListener('blur', () => (entry.focus = false));
    artEl.addEventListener('click', (event) => enter(true, id, event.detail === 0));
    artEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (e.key === 'Enter' && !e.repeat) artEl.click();
    });
    artEl.addEventListener('keyup', (e) => {
      if (e.key !== ' ') return;
      e.preventDefault();
      artEl.click();
    });
    if (!pinRaf) pinRaf = requestAnimationFrame(placePins);
  }
  const onFinal = (p: Pin) => p.s || !narrow.matches;
  let checkingImages = false;
  function requestRestImages() {
    images.request(callOrder.filter(onFinal).map((p) => p.id));
    if (pins.some((p) => onFinal(p) && !p.ready)) el.classList.remove('art-ready');
    checkingImages = true;
  }

  /** 放完（航线开始拉高，或跳过、减少动效、回封面）：23 座都在，都是小图，按镜头最后的位置一起排 */
  function restAll(featuredOrder = false) {
    if (final) return requestRestImages();
    final = true;
    layout = null;
    // 只摆有抠图的：没抠的会露出方块照片，还把北边挤得互压
    for (const id of featured ?? []) if (CUTOUTS[id]) addPin(id, true);
    for (const p of pins) p.rest = true;
    // 正常播放沿用到站顺序，跳过用 featured；排布自己的排序只用于避让。
    const byId = new Map(featured?.map((id, i) => [id, i]));
    callOrder = [...pins].sort((a, b) =>
      Number(b.s) - Number(a.s) || (featuredOrder ? (byId.get(a.id) ?? pins.length) - (byId.get(b.id) ?? pins.length) : 0),
    );
    callIndex = 0;
    nextCallAt = 0;
    floatSince = 0;
    // 抠图尺寸在清单里已知。按全体的位置排一次，晚到的图只填回原位。
    requestRestImages();
    pending = true;
    if (!pinRaf) pinRaf = requestAnimationFrame(placePins);
  }
  let blocks: Box[] = [];
  let bounds: Box = [0, 0, 0, 0];
  const fitShift = (b: Box) => [
    Math.max(0, bounds[0] - b[0]) - Math.max(0, b[2] - bounds[2]),
    Math.max(0, bounds[1] - b[1]) - Math.max(0, b[3] - bounds[3]),
  ] as const;
  /** 外框 b 压到标题、按钮这些字上时，挪出去要的最小位移（每块字挑上下左右里最近、且不出屏的一边） */
  function escapeBlocks(b: Box): [number, number] {
    let dx = 0, dy = 0;
    for (const k of blocks) {
      const x0 = b[0] + dx, y0 = b[1] + dy, x1 = b[2] + dx, y1 = b[3] + dy;
      if (x1 <= k[0] || x0 >= k[2] || y1 <= k[1] || y0 >= k[3]) continue;
      const all = [[k[0] - x1, 0], [k[2] - x0, 0], [0, k[1] - y1], [0, k[3] - y0]] as const;
      const opts = all.filter(
        ([ox, oy]) => x0 + ox >= bounds[0] && x1 + ox <= bounds[2] && y0 + oy >= bounds[1] && y1 + oy <= bounds[3],
      );
      let ox: number, oy: number;
      if (opts.length) [ox, oy] = [...opts].sort((m, n) => Math.abs(m[0]) + Math.abs(m[1]) - Math.abs(n[0]) - Math.abs(n[1]))[0];
      else {
        // 小屏上放大的图往哪边躲都出画面（320 宽、聚焦木塔压到副题，2026-12-16 画面检查）：
        // 每个方向都收在画面里，取和这块字压得最少的
        const clampMove = ([mx, my]: readonly [number, number]): [number, number] => [
          Math.min(Math.max(mx, bounds[0] - x0), bounds[2] - x1),
          Math.min(Math.max(my, bounds[1] - y0), bounds[3] - y1),
        ];
        const left = (m: [number, number]) => {
          const w = Math.min(x1 + m[0], k[2]) - Math.max(x0 + m[0], k[0]);
          const h = Math.min(y1 + m[1], k[3]) - Math.max(y0 + m[1], k[1]);
          return Math.max(0, w) * Math.max(0, h);
        };
        [ox, oy] = all.map(clampMove).sort((m, n) => left(m) - left(n))[0];
      }
      dx += ox;
      dy += oy;
    }
    return [dx, dy];
  }
  /** 封面上的字和按钮占的地方、图能摆的范围（页头以下、底边署名以上） */
  function measure(ending = false) {
    const base = pinLayer.getBoundingClientRect();
    // 桌面左下题跋按行让位，不让较宽的按钮区把上方留白也挡住。
    const footer = wideRail.matches ? '.cover-regions, .cover-lead, .cover-actions, .cover-pick-hint' : '.cover-foot';
    const sel = `.cover-title, ${footer}, .cover-credits summary${ending ? '' : ', .cover-skip:not([hidden])'}`;
    blocks = [...el.querySelectorAll<HTMLElement>(sel)].map((b) => {
      const r = b.getBoundingClientRect();
      return [r.left - base.left - 8, r.top - base.top - 8, r.right - base.left + 8, r.bottom - base.top + 8] as Box;
    });
    let bottom = base.height - 6;
    const credit = main.querySelector<HTMLElement>('.map-credit');
    if (credit) {
      const r = credit.getBoundingClientRect();
      // 电脑上离署名再多留一截，图和名字签不贴着页面底边（2026-12-19 作者指出）
      if (r.height && r.top > base.top + base.height / 2) bottom = Math.min(bottom, r.top - base.top - (narrow.matches ? 4 : 24));
    }
    // 手机上页头底边和屋脊贴得太近，上沿多留一点
    bounds = [6, narrow.matches ? 20 : 6, base.width - 6, bottom];
  }
  let resizeT = 0;
  addEventListener('resize', () => {
    blocks = [];
    layout = null; // 正在算的按旧大小，不要了
    // 窗口大小变了：定格的图按眼下的位置重排一次
    clearTimeout(resizeT);
    resizeT = window.setTimeout(() => {
      if (!final) return;
      if (!shown) {
        pending = true;
        return;
      }
      requestRestImages();
      measure(true);
      // 窗口骤变后用新画幅的终点排图，不能拿旧缩放比下的投影作依据。
      if (!playing && view?.finalPos) {
        view.drift?.(false);
        calmDrift = false;
        calmEngagedAt = performance.now();
        view.reset(STILL, 360);
      }
      layoutAll(pins.filter(onFinal), performance.now(), true);
      if (!pinRaf) pinRaf = requestAnimationFrame(placePins);
    }, 200);
  });
  interface Other { p: Pin; box: Box; seg: Seg; name: Box | null }
  /** 图摆在候选 ci 的外框、引线、名字签。定格排布时点的位置和大小不变，按图、候选缓存起来（geomCache，排完清掉） */
  type CandGeom = ReturnType<typeof geom> & { out: number; far: number; kx: number; ky: number };
  let geomCache: Map<Pin, CandGeom[]> | null = null;
  /**
   * 手机或定格排布时，画在屏外的图会被收回（placePins 的 fitShift）。计分也要用相同的位置。
   * 原来按屏外的位置算，320 宽的屏上华严寺排在上沿以外、收回来正好压着标题，整座被收起（2026-12-22，npm run visual 查出）
   */
  const withOut = (g: ReturnType<typeof geom>): CandGeom => {
    const [kx, ky] = final || narrow.matches ? fitShift(g.box) : [0, 0];
    if (!kx && !ky) return { ...g, ...outside(g.box), kx, ky };
    const mv = (b: Box): Box => [b[0] + kx, b[1] + ky, b[2] + kx, b[3] + ky];
    const seg: Seg = [g.seg[0], g.seg[1], g.seg[2] + kx, g.seg[3] + ky];
    return { ...g, cx: g.cx + kx, cy: g.cy + ky, box: mv(g.box), seg, name: g.name && mv(g.name), ...outside(g.box), kx, ky };
  };
  function candGeom(p: Pin, ci: number): CandGeom {
    const c = CANDS[ci];
    if (!geomCache) return withOut(geom(p, c.dx, c.dy, kOf(p), lhOf(p)));
    let row = geomCache.get(p);
    if (!row) geomCache.set(p, (row = []));
    return (row[ci] ??= withOut(geom(p, c.dx, c.dy, kOf(p), lhOf(p))));
  }
  /**
   * 省界里面的范围（2026-12-19）：定格排布时把镜头最后停下时的省界（finalOutline）按 6 像素一格画成格子，
   * 省界里是 2，省界外 LAND_MARGIN 像素以内是 1（可以伸出去一点，作者：出一些省界反而散得开、好看），再远是 0。
   * outside(box) 给出外框落在省界外（out）和落在余地以外（far）的比例（按 5 × 4 个点数）。航线途中、平面图时没有，按 0 算
   */
  interface Land { mask: Uint8Array; w: number; h: number }
  let land: Land | null = null;
  const LAND_CELL = 6;
  const LAND_MARGIN = 42;
  function buildLand() {
    land = null;
    // 手机上全省差不多占满一屏，硬要图不出省界只会挤成一堆（320 宽实测名字签互压），只在电脑上限
    if (narrow.matches) return;
    const ring = view?.finalOutline?.();
    if (!ring || ring.length < 3) return;
    const w = Math.ceil(wrap.clientWidth / LAND_CELL);
    const h = Math.ceil(wrap.clientHeight / LAND_CELL);
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.beginPath();
    ring.forEach(([x, y], k) => (k ? ctx.lineTo(x / LAND_CELL, y / LAND_CELL) : ctx.moveTo(x / LAND_CELL, y / LAND_CELL)));
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineJoin = 'round';
    ctx.lineWidth = (2 * LAND_MARGIN) / LAND_CELL;
    ctx.stroke();
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.fill();
    const px = ctx.getImageData(0, 0, w, h).data;
    const mask = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) mask[k] = px[k * 4 + 3] > 200 ? 2 : px[k * 4 + 3] > 60 ? 1 : 0;
    land = { mask, w, h };
    (window as unknown as { __guanjinCoverLand?: unknown }).__guanjinCoverLand = { ring }; // 只给 scripts 量用
  }
  function outside(b: Box) {
    if (!land) return { out: 0, far: 0 };
    let n = 0;
    let f = 0;
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 4; j++) {
        const x = Math.floor((b[0] + ((b[2] - b[0]) * (i + 0.5)) / 5) / LAND_CELL);
        const y = Math.floor((b[1] + ((b[3] - b[1]) * (j + 0.5)) / 4) / LAND_CELL);
        const m = x < 0 || y < 0 || x >= land.w || y >= land.h ? 0 : land.mask[y * land.w + x];
        if (m < 2) n++;
        if (m < 1) f++;
      }
    return { out: n / 20, far: f / 20 };
  }
  /** 图（外框 box、引线 seg、名字签 name）和另一张图 o 之间的代价：互压、盖小印、引线交叉。模拟退火时只重算挪动那张相关的这几项 */
  function pairCost(box: Box, seg: Seg, name: Box | null, o: Other) {
    let v = 0;
    // 贴边或只压住屋角时，按面积算仍会把两座排得太近。定格时先留出
    // 8px 的空隙（含待机轻浮的余量），再权衡引线长短和贴近省界的程度。
    if (final) {
      const gap = Math.max(box[0] - o.box[2], o.box[0] - box[2], box[1] - o.box[3], o.box[1] - box[3]);
      if (gap < 8) v += (8 - gap) ** 2 * 1100;
    }
    v += 16 * overlapPad(box, o.box, 3);
    v += 3 * overlapPad(box, o.box, 16);
    // 题签和别家的图错开，防止小范围交叠挡住文字。
    if (o.name) v += 80 * overlap(box, o.name);
    if (name) v += 80 * overlap(name, o.box);
    // 名字签和别家的图之间也留空隙：贴着塔尖、屋脊就像被挡住（2026-12-19 作者：华严寺的名字签挡住应县木塔的塔尖）
    if (o.name) v += 12 * overlapPad(box, o.name, 10);
    if (name) v += 12 * overlapPad(name, o.box, 10);
    // 盖住别家的小印：读者分不清哪张图是哪一处，比挪远一圈（120）贵得多（2026-12-17 从 900 提到 2400）
    // 盖住旗舰的小印更贵：旗舰的图就得摆在自己的小印上头（2026-12-19 平遥那一簇 A 级的图盖着晋祠的小印，晋祠被挤到西北）
    if (inBox(box, o.p.gx, o.p.gy, 14)) v += o.p.s ? 9000 : 2400;
    if (cross(seg, o.seg)) v += 9000;
    if (segHits(seg, o.box)) v += 700;
    if (segHits(o.seg, box)) v += 700;
    return v;
  }
  /** 一张图自己的代价（cost 去掉和别的图两两之间的那几项；others 只用到各家小印的位置） */
  const selfCost = (p: Pin, ci: number, others: Other[], from: [number, number] | null, move: number) => {
    const g = candGeom(p, ci);
    let v = cost(p, ci, others, [], from, move);
    for (const o of others) v -= pairCost(g.box, g.seg, g.name, o);
    return v;
  };
  /** 把图 p 摆在候选 ci 的代价：撞别的图、小印、字、出屏、挡线头和前面的路、引线交叉、离得远、挪得远 */
  function cost(p: Pin, ci: number, others: Other[], ahead: readonly { x: number; y: number }[], from: [number, number] | null, move = 3) {
    const c = CANDS[ci];
    const { box, seg, name, out, far, kx, ky } = candGeom(p, ci);
    // 离自己的小印越远越贵：太远了读者对不上是哪一处（2026-12-17 从每圈 120 提到 200；矮窗口图缩小以后腾出了地方）
    let v = c.ring * 200 + c.turn * 0.6;
    // 图飘到省界外面远处（2026-12-19 作者：悬空寺、佛光寺、永乐宫的图在省界外、离得很远，太难看）重罚；
    // 伸出省界一点只轻罚（作者又说：全限在省界里图叠成一堆，矫枉过正，出一些省界散开反而好看）
    // 大半张伸出省界的再加罚：看着脱离了地图（2026-12-19 作者：解州关帝庙太靠外，往东北收一些）
    v += 1500 * out + 8000 * Math.max(0, out - 0.3) + 30000 * far + 100000 * Math.max(0, far - 0.2);
    for (const o of others) v += pairCost(box, seg, name, o);
    // 图得待在自己那片地方（2026-12-19 作者截图：佛光寺的图挂在大同华严寺旁边、木塔挂到五台山一带，定格后引线淡，读者按图在哪认位置）：
    // 图的底边中点（读者按图本身认位置）离别家的小印比离自己的近，按近多少罚；那一家离自己的小印 45 像素以上（是另一处地方，
    // 不是平遥、镇国寺这种挨着的），再按压住两张图那么重罚，在别的片区更重。晋北八座挤在一小块，原来压图比挂错地方贵，图被推到大同旁边
    const ax = p.gx + c.dx + kx;
    const ay = p.gy + c.dy - lhOf(p) - 6 + ky;
    const own = Math.hypot(ax - p.gx, ay - p.gy);
    // 离自己的点太远也重罚（2026-12-19 作者：晋祠圣母殿该在中部太原，图却跑到西北，离点约 200 像素）：
    // 图底离点 50 像素以外每多一像素罚 20，旗舰罚 300（读者按旗舰的图认地方；挤的时候让 A 级的往旁边让）
    v += Math.max(0, own - 50) * (p.s ? 300 : 20);
    // 旗舰离点 80 像素以上再加重罚：1366 × 820 的窗口里佛光寺的图落到了阳泉边上（2026-12-22；罚到 900 时宁可叠着，矮窗口里华严寺的签盖住善化寺）。手机上地方小，照旧
    if (p.s && !narrow.matches) v += Math.max(0, own - 80) * 400;
    for (const o of others) {
      const d = Math.hypot(ax - o.p.gx, ay - o.p.gy);
      if (d >= own) continue;
      v += 14 * (own - d);
      if (Math.hypot(p.gx - o.p.gx, p.gy - o.p.gy) > 45) v += 12000 + (o.p.region && p.region && o.p.region !== p.region ? 4000 : 0);
    }
    for (const b of blocks) {
      // 定格后镜头左右漂（terrain3d.ts 的 DRIFT_AMP），图跟着挪：平板上左右各 25 像素上下，手机上左右 15、上下 6 到 9。
      // 桌面短窗口也留出漂移空间，避免永乐宫沿着入口边缘淡出。
      const [mx, my] = narrow.matches ? [18, 10] : touch.matches ? [32, 10] : [18, 8];
      const o = overlap(box, [b[0] - mx, b[1] - my, b[2] + mx, b[3] + my]);
      v += 2 * o;
      // 压到字的图会退到看不见（下面的 veiled，同一条界线）：手机、平板上字和全省挨得近，宁可挪远也别压
      if (o > 0.04 * area(box)) v += 20000 + 30 * o;
    }
    // 出画面：名字签被切掉一截就读不出是哪座，比压到别的图贵（2026-12-18 从 3 提到 12，320 宽封面上稷王庙的名字签出了左边）
    v += 12 * (area(box) - overlap(box, bounds));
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
    if (STILL) {
      // 减少动效时直接摆到目标，保留排布但跳过滑动和从小印长出的过程。
      p.ox = CANDS[ci].dx;
      p.oy = CANDS[ci].dy;
      p.move = null;
      return;
    }
    p.move = { fx: p.ox, fy: p.oy, tx: CANDS[ci].dx, ty: CANDS[ci].dy, t0: now, dur };
  }
  /** 摆定的图（按目标位置）当作别人 */
  const othersOf = (list: Pin[], self: Pin): Other[] =>
    list.filter((o) => o !== self && o.cand >= 0).map((o) => {
      const g = candGeom(o, o.cand);
      return { p: o, box: g.box, seg: g.seg, name: g.name };
    });
  /**
   * 定格：所有看得见的图一起重排，几轮下来引线不交叉、不相撞，挪得尽量少。
   * 一共要算两百毫秒上下，正赶上镜头拉高，所以拆成小段，每帧画之前算几毫秒（stepLayout），算完一次性换上。
   * 段与段之间画面照常画：算到一半的位置、大小只在算的时候换进来（swapWork），画的时候看到的还是原来那份。
   * 各图的位置、画面大小在开头定住，分几段算出来的都和一口气算的一样。减少动效时没有动画可卡，一口气算完
   */
  type PinState = Pick<Pin, 'gx' | 'gy' | 'dk' | 'cand' | 'lwRest'>;
  let layout: { list: Pin[]; steps: Generator<void, void, void>; work: { crowd: number; land: Land | null; geomCache: Map<Pin, CandGeom[]> | null; pins: PinState[] } } | null = null;
  function layoutAll(list: Pin[], now: number, ahead = true) {
    layout = {
      list,
      steps: layoutSteps(list, ahead),
      work: { crowd, land: null, geomCache: null, pins: list.map(({ gx, gy, dk, cand, lwRest }) => ({ gx, gy, dk, cand, lwRest })) },
    };
    if (STILL) stepLayout(now, Infinity);
  }
  /** 眼下画面用的一份和正在算的一份对换 */
  function swapWork({ list, work }: NonNullable<typeof layout>) {
    [crowd, work.crowd] = [work.crowd, crowd];
    [land, work.land] = [work.land, land];
    [geomCache, work.geomCache] = [work.geomCache, geomCache];
    list.forEach((p, i) => {
      const { gx, gy, dk, cand, lwRest } = p;
      Object.assign(p, work.pins[i]);
      work.pins[i] = { gx, gy, dk, cand, lwRest };
    });
  }
  function stepLayout(now: number, ms = 7) {
    const job = layout!;
    const t0 = performance.now();
    let done = false;
    swapWork(job);
    while (!done && performance.now() - t0 < ms) done = !!job.steps.next().done;
    swapWork(job);
    if (!done) return;
    layout = null;
    crowd = job.work.crowd;
    job.list.forEach((p, i) => {
      const { dk, cand } = job.work.pins[i];
      p.dk = dk;
      if (p.cand >= 0) moveTo(p, cand, now, 1400);
      else {
        p.ox = 0;
        p.oy = lhOf(p) + 6; // 新冒出来的（跳过时还没走到的那些）从小印上长出来
        moveTo(p, cand, now, GROW_MS);
      }
    });
  }
  function* layoutSteps(list: Pin[], ahead: boolean): Generator<void, void, void> {
    // 先把各点换成镜头最后停下时的位置来排（排完下一帧又按眼下的位置画，偏移是同一份）
    if (ahead)
      for (const p of list) {
        const f = view?.finalPos?.(p.id);
        if (f) {
          p.gx = f.gx;
          p.gy = f.gy;
        }
      }
    // 从头排，不看航线途中各张图摆在哪儿：那取决于读图、动画的快慢，每次打开不一样，定格的样子就跟着变（2026-12-19）
    const keep = new Map(list.map((p) => [p, -1]));
    // 逐张挑对自己最好的位置，几轮到不再变。这样会卡在局部最好处（晋北十来张图挤在一起时，一张图压着别家的小印就挪不开），
    // 所以换几种起始顺序各排一遍，取总代价最小的（2026-12-17）
    const orders = [
      [...list].sort((a, b) => Number(b.s) - Number(a.s) || a.gy - b.gy),
      [...list].sort((a, b) => b.gy - a.gy),
    ];
    buildLand();
    // 按疏密缩图（2026-12-19）：晋北八座挤在省界北端一小块，原大的图在省界里摆不下，往外放又离得远、出省界
    // （作者：太难看）。数每个点周围 1.8 个图高以内有几处，多于一处的每多一处小 7%，最小 0.68；
    // 疏的片区（晋南、晋东南）照旧原大。手机上不缩（只放 8 座旗舰，也不限省界）
    for (const p of list) p.dk = 1;
    const hs = list.map((p) => geom(p, 0, 0, kOf(p), lhOf(p)).box).map((b) => b[3] - b[1]).sort((a, b) => a - b);
    const R = 1.8 * (hs[hs.length >> 1] ?? 40);
    for (const p of list) {
      let n = 0;
      for (const o of list) if (o !== p && Math.hypot(o.gx - p.gx, o.gy - p.gy) < R) n++;
      p.dk = narrow.matches ? 1 : Math.max(0.68, 1 - 0.07 * Math.max(0, n - 1));
    }
    (window as unknown as { __guanjinCoverDk?: unknown }).__guanjinCoverDk = Object.fromEntries(list.map((p) => [p.id, +(p.dk ?? 1).toFixed(2)])); // 只给 scripts 量用
    /** 按几种起始顺序各排一遍，取总代价最小的 */
    const run = function* (list2: Pin[][]): Generator<void, { total: number; cands: Map<Pin, number> }, void> {
      let total = Infinity;
      let cands = new Map<Pin, number>();
      for (const order of list2) {
        for (const p of order) p.cand = keep.get(p)!;
        for (const p of order) {
          if (p.cand < 0) p.cand = best(p, othersOf(order, p), [], null, false).ci;
          yield;
        }
        for (let pass = 0; pass < 10; pass++) {
          let changed = false;
          for (const p of order) {
            const ci = best(p, othersOf(order, p), [], null, false, 0.6).ci;
            if (ci !== p.cand) {
              p.cand = ci;
              changed = true;
            }
            yield;
          }
          if (!changed) break;
        }
        let t = 0;
        for (const p of order) t += cost(p, p.cand, othersOf(order, p), [], null, 0.6);
        if (t < total) {
          total = t;
          cands = new Map(order.map((p) => [p, p.cand]));
        }
      }
      return { total, cands };
    };
    // 挤不下时整批缩小（2026-12-19）：1、0.9 各排一遍（再小图就看不清了，作者嫌小），
    // 缩一档每张图算 150 的代价（不到挪远一圈），取总代价最小的
    const shrinkCost = (k: number) => list.length * 150 * Math.round((1 - k) * 10);
    let pick = { total: Infinity, crowd: 1, cands: new Map<Pin, number>() };
    for (const k of [1, 0.9]) {
      crowd = k;
      geomCache = new Map();
      const r = yield* run(orders);
      if (r.total + shrinkCost(k) < pick.total) pick = { total: r.total + shrinkCost(k), crowd: k, cands: r.cands };
    }
    crowd = pick.crowd;
    geomCache = new Map();
    const order = orders[0];
    for (const p of order) p.cand = pick.cands.get(p)!;
    // 再推一把（2026-12-19）：逐张挑最好的位置会卡在“两张得一起换才更好”的地方：南禅寺在五台一带找不到空，
    // 往南让到太原，晋祠只好被挤到西北（作者指出）。排完再做一遍模拟退火：随机挑一张换个候选位置，
    // 总代价低了就留，高了按温度有时也留（才跳得出来），几千次后取见过的最好的一组。随机数用固定的种子，每次排出来一样。
    // 只推一轮常停在不够好的摆法上，换一张抠图、差几个像素就排得大不一样：换四个种子各推一轮取最好的
    // （电脑上每轮约 45 毫秒，手机上只有 8 座旗舰、更快；手机上试过八轮，没有更好，2026-12-22）
    {
      let seed = 0;
      const rand = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const near = CANDS.map((_, ci) => ci).filter((ci) => CANDS[ci].ring <= 2);
      // 每张图在每个候选位置上的“别家眼里的样子”和自己的代价，用到再算、算过留着
      const otherCache = new Map<Pin, Other[]>();
      const asOther = (q: Pin, ci: number): Other => {
        let row = otherCache.get(q);
        if (!row) otherCache.set(q, (row = []));
        if (!row[ci]) {
          const g = candGeom(q, ci);
          row[ci] = { p: q, box: g.box, seg: g.seg, name: g.name };
        }
        return row[ci];
      };
      // 图框、名字签、引线（连着自家小印）合起来的外接框，四周各放 18 像素：两张的外接框不挨着，两两之间的代价一定是 0，不用算
      const extCache = new Map<Other, Box>();
      const ext = (o: Other): Box => {
        let e = extCache.get(o);
        if (!e) {
          const [x1, y1, x2, y2] = o.seg;
          const b = o.name ? [Math.min(o.box[0], o.name[0]), Math.min(o.box[1], o.name[1]), Math.max(o.box[2], o.name[2]), Math.max(o.box[3], o.name[3])] : o.box;
          e = [Math.min(b[0], x1, x2, o.p.gx) - 18, Math.min(b[1], y1, y2, o.p.gy) - 18, Math.max(b[2], x1, x2, o.p.gx) + 18, Math.max(b[3], y1, y2, o.p.gy) + 18];
          extCache.set(o, e);
        }
        return e;
      };
      const apart = (a: Other, b: Other) => {
        const ea = ext(a);
        const eb = ext(b);
        return ea[2] < eb[0] || eb[2] < ea[0] || ea[3] < eb[1] || eb[3] < ea[1];
      };
      const selfCache = new Map<Pin, number[]>();
      const self = (q: Pin, ci: number) => {
        let row = selfCache.get(q);
        if (!row) selfCache.set(q, (row = []));
        return (row[ci] ??= selfCost(q, ci, order.filter((r) => r !== q).map((r) => asOther(r, r.cand)), null, 0.6));
      };
      /** q 从眼下的位置换到 b，总代价变多少：只算 q 自己的，和 q 跟别家两两之间的 */
      const delta = (q: Pin, b: number) => {
        const oa = asOther(q, q.cand);
        const ob = asOther(q, b);
        let d = self(q, b) - self(q, q.cand);
        for (const r of order) {
          if (r === q) continue;
          const or = asOther(r, r.cand);
          if (!apart(ob, or)) d += pairCost(ob.box, ob.seg, ob.name, or) + pairCost(or.box, or.seg, or.name, ob);
          if (!apart(oa, or)) d -= pairCost(oa.box, oa.seg, oa.name, or) + pairCost(or.box, or.seg, or.name, oa);
        }
        return d;
      };
      const first = new Map(order.map((q) => [q, q.cand]));
      let bestT = 0;
      let bestMap = first;
      const N = 12000;
      for (const sd of [0x9e3779b9, 2, 4, 5]) {
        seed = sd | 0;
        for (const [q, c] of first) q.cand = c;
        let cur = 0;
        for (let it = 0; it < N && order.length > 1; it++) {
          if (it % 50 === 0) yield;
          const temp = 30000 * Math.pow(30 / 30000, it / N);
          const q = order[Math.floor(rand() * order.length)];
          const ci = rand() < 0.75 ? near[Math.floor(rand() * near.length)] : Math.floor(rand() * CANDS.length);
          if (ci === q.cand) continue;
          const d = delta(q, ci);
          if (d < 0 || rand() < Math.exp(-d / temp)) {
            q.cand = ci;
            cur += d;
            if (cur < bestT - 1e-6) {
              bestT = cur;
              bestMap = new Map(order.map((r) => [r, r.cand]));
            }
          }
        }
      }
      for (const [q, c] of bestMap) q.cand = c;
    }
  }
  function updateCallout(now: number, ready: boolean, engaged: boolean) {
    if (!ready || engaged || STILL) {
      callout = null;
      nextCallAt = 0;
      return;
    }
    if (callout && now - callout.t0 >= CALL_END) callout = null;
    if (!nextCallAt) nextCallAt = now + Math.max(CALL_INTERVAL, CALM_STILL + 3000);
    if (now < nextCallAt) return;
    nextCallAt = now + CALL_INTERVAL;
    for (let i = 0; i < callOrder.length; i++) {
      const pin = callOrder[callIndex];
      callIndex = (callIndex + 1) % callOrder.length;
      if (!pin.vis || !pin.ready || pin.cand < 0) continue;
      callout = { pin, t0: now };
      break;
    }
  }
  function placePins(now: number) {
    pinRaf = shown ? requestAnimationFrame(placePins) : 0;
    if (!shown) return;
    const engaged = pins.some((p) => p.hover || p.focus);
    const sliding = () => pins.some((p) => p.move && now - p.move.t0 < p.move.dur);
    const cameraMoving = view?.coverMoving?.() ?? false;
    const elapsed = callout ? now - callout.t0 : 0;
    // 停留段的大小已经不变；小印还在漾或快到下一座时，要及时恢复逐帧刷新。
    const calling = callout ? elapsed < PING_MS || elapsed >= CALL_RAMP + CALL_HOLD : nextCallAt > 0 && now >= nextCallAt;
    const busy = playing || !final || pending || !!layout || sliding() || engaged || calling || adjusting;
    if (el.classList.contains('done')) {
      if (engaged || currentRegion) calmEngagedAt = now;
      const want = !!floatSince && now - floatSince > CALM_STILL && now - calmEngagedAt > 3000 && now - calmInputAt < 90000;
      if (want !== calmDrift) {
        calmDrift = want;
        view?.drift?.(want && !STILL);
      }
    }
    view?.setCoverBusy?.(busy);
    if (!busy && !cameraMoving && now - pinLast < 32) return;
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
    if (pending) {
      pending = false;
      measure(true);
      layoutAll(pins.filter(onFinal), now);
    }
    if (layout) stepLayout(now);
    if (!final) {
      // 航线还在走：新图挑一次位置，从小印上长出来；走过的不挪
      for (const p of live) {
        if (p.cand >= 0 || !p.ready) continue;
        const { ci } = best(p, othersOf(live, p), ahead, null, true);
        p.ox = 0;
        p.oy = lhOf(p) + 6;
        moveTo(p, ci, now, GROW_MS);
      }
      // 主角后来挡住了线头前面的路（镜头转过来了）：出来 1 秒以后提前缩成小图，不挪
      for (const p of live) {
        if (p.rest || p.cand < 0 || p.move || now - p.t0 < 1000) continue;
        const b = geom(p, CANDS[p.cand].dx, CANDS[p.cand].dy, 1, lhOf(p)).box;
        if (ahead.some((a, j) => inBox(b, a.x, a.y, j ? 0 : 16))) p.rest = true;
      }
    }
    // 主角的框：走过的小图被它挡住时变淡
    const activeBoxes = live.filter((p) => !p.rest && p.cand >= 0).map((p) => geom(p, CANDS[p.cand].dx, CANDS[p.cand].dy, 1, lhOf(p)).box);
    const positioned = final && !pending && !layout && !playing && !sliding() && !cameraMoving;
    if (positioned && !floatSince) {
      floatSince = now;
      el.classList.add('settled');
    }
    updateCallout(now, positioned, engaged || !!currentRegion);
    // 自动点名也会放大图签；只有定格后的手动指认才压淡其余建筑。
    let picked: Pin | undefined;
    if (positioned && engaged) {
      picked = lastPicked?.vis && (lastPicked.hover || lastPicked.focus) ? lastPicked : live.find((p) => p.hover || p.focus);
    }
    pinLayer.classList.toggle('has-pick', !!picked);
    const age = callout ? now - callout.t0 : 0;
    const lift = easeIO(Math.min(1, age / CALL_RAMP, Math.max(0, (CALL_END - age) / CALL_RAMP)));
    const f = STILL ? 1 : 1 - Math.exp(-dt * 10);
    adjusting = false;
    // 退淡按眼前还看得见的字和按钮算：航线走完、镜头拉高那一阵，排布已经不让“跳过动画”（马上藏起），它却还在（2026-12-16）
    let liveBlocks = blocks;
    if (!skipBtn.hidden) {
      const s = skipBtn.getBoundingClientRect();
      const b0 = pinLayer.getBoundingClientRect();
      if (s.width) liveBlocks = [...blocks, [s.left - b0.left - 8, s.top - b0.top - 8, s.right - b0.left + 8, s.bottom - b0.top + 8]];
    }
    for (const p of pins) {
      const placed = p.vis && p.ready && p.cand >= 0;
      p.el.classList.toggle('on', placed);
      if (p.el.inert === placed) p.el.inert = !placed;
      p.dot.classList.toggle('on', p.vis);
      const called = p === callout?.pin;
      p.el.classList.toggle('picked', p === picked);
      p.leader.classList.toggle('picked', p === picked);
      p.dot.classList.toggle('calling', p === picked || (called && age < PING_MS));
      if (!p.vis) {
        p.leader.style.opacity = '0';
        continue;
      }
      p.dot.style.translate = `${p.gx}px ${p.gy}px`;
      // 镜头飞着时小印会从标题、介绍文字和按钮上漂过去：到了字上先隐去，过去了再出来
      const onText = liveBlocks.some((b) => p.gx > b[0] && p.gx < b[2] && p.gy > b[1] && p.gy < b[3]);
      p.dot.classList.toggle('veiled', onText);
      if (!placed) {
        p.leader.style.opacity = '0';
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
      const held = picked ? p === picked : p.hover || p.focus;
      const detail = held || called;
      const raisedK = held ? 1 : p.s ? 0.8 : 0.62;
      const targetK = held ? raisedK : called ? smallK(p) + (raisedK - smallK(p)) * lift : kOf(p);
      const targetLH = lhOf(p, detail);
      // 点名的目标随时间缓动，仍由 p.k 显示，确保 0.6 秒到位；悬停和还原照原来的追赶方式。
      p.k += (targetK * grow - p.k) * (called || (p.move && grow < 1) ? 1 : f);
      p.lh += (targetLH - p.lh) * f;
      // 点名、悬停共用这段显示偏移，按放大后的整张图和两行签让开页头、署名。
      let sx = 0;
      let sy = 0;
      if (detail) {
        const b = geom(p, p.ox, p.oy, raisedK, targetLH, true).box;
        [sx, sy] = fitShift(b);
        // 放大后碰到标题、按钮：挪出去，不隐身（点名的那张要让人看得见）
        const [ex, ey] = escapeBlocks([b[0] + sx, b[1] + sy, b[2] + sx, b[3] + sy]);
        sx += ex;
        sy += ey;
        if (called) {
          sx *= lift;
          sy *= lift;
        }
      }
      p.hx += (sx - p.hx) * f;
      p.hy += (sy - p.hy) * f;
      adjusting ||= Math.abs(p.k - targetK * grow) > 0.002 || Math.abs(p.lh - targetLH) > 0.1 || Math.abs(p.hx - sx) > 0.1 || Math.abs(p.hy - sy) > 0.1;
      const g = geom(p, p.ox + p.hx, p.oy + p.hy, p.k, p.lh, detail);
      // 标题、印章、按钮、跳过是硬避让区（2026-12-13）：放大的那张（悬停、聚焦、点名）在上面挪出去；
      // 其余跟着地图漂进去的（手机上航线途中常见）退到几乎看不见、点不着，字和按钮始终清楚
      // 正在滑的（镜头拉高时排到新位置那 1.4 秒）字块外扩 24 像素先退：退淡要 0.12 秒，等碰上了才退会有几帧压着字
      // （2026-12-19 封面往上收以后，永乐宫的图滑过“进入地图”按钮，画面检查查出）
      // 镜头还在拉高（没定格）时也外扩：图跟着地图漂，按定格位置排的不碰字，路上可能擦过（2026-12-19 1366 宽永乐宫擦过按钮）
      const pad = p.move || (final && !floatSince) ? 24 : 0;
      const dim = p.rest && !detail && (activeBoxes.some((b) => overlap(b, g.box) > 0.15 * area(g.box)) || ahead.some((a, j) => inBox(g.box, a.x, a.y, j ? 4 : 20)));
      // 浮动只加给图签和引线上端，碰撞和小印仍按原来的落点。
      const floatY = !STILL && floatSince && !held && !p.move
        ? Math.min(1, Math.max(0, now - floatSince - CALM_STILL) / 800) * Math.sin(now / p.floatPeriod * Math.PI * 2 + p.floatPhase)
        : 0;
      // 按实际外框兜底，收在画面里：放大比平移快的那几帧，和小屏上排布找不到不出画面的位置时（2026-12-18 起小图也收）
      const [left, top, right, bottom] = g.box;
      let [clipX, clipY] = fitShift([left, top + floatY, right, bottom + floatY]);
      // 定格后跟着镜头漂到字边上的，沿着字的边让开一点，不隐去（320 宽标题右边只放得下一张图，排的时候留不出整段漂移）；
      // 要让 24 像素以上的才照旧隐去
      let nx = 0;
      let ny = 0;
      if (floatSince && !detail && !p.move) {
        const [ex, ey] = escapeBlocks([left + clipX, top + floatY + clipY, right + clipX, bottom + floatY + clipY]);
        if (Math.hypot(ex, ey) <= 24) [nx, ny] = [ex, ey];
      }
      p.nx += (nx - p.nx) * f;
      p.ny += (ny - p.ny) * f;
      adjusting ||= Math.abs(p.nx - nx) > 0.1 || Math.abs(p.ny - ny) > 0.1;
      clipX += p.nx;
      clipY += p.ny;
      const dx = g.cx + clipX;
      const dy = floatY + clipY;
      // 按收进画面以后实际画的位置判断压没压字（2026-12-19：原来按收之前的外框算，镜头拉高时永乐宫被往上收进按钮那块却没退）
      const drawn = [left + clipX, top + dy, right + clipX, bottom + dy] as Box;
      const veiled = !detail && liveBlocks.some((bk) => overlap([bk[0] - pad, bk[1] - pad, bk[2] + pad, bk[3] + pad], drawn) > 0.04 * area(drawn));
      p.el.classList.toggle('dim', dim);
      p.el.classList.toggle('veiled', veiled);
      p.el.style.translate = `${dx}px ${g.cy + dy}px`;
      p.el.style.setProperty('--k', p.k.toFixed(3));
      p.el.classList.toggle('rest', p.rest && !detail);
      if (p.rest && !detail && p.s && p.lwRest === undefined) p.lwRest = p.el.querySelector<HTMLElement>('.pin-name')!.offsetWidth;
      p.el.classList.toggle('has-detail', detail);
      p.el.style.zIndex = held ? '30' : called ? '20' : p.rest ? (p.s ? '2' : '1') : '10';
      const [x1, y1, x2, y2] = g.seg;
      const endX = x2 + clipX;
      const endY = y2 + dy;
      p.line.setAttribute('x1', x1.toFixed(1));
      p.line.setAttribute('y1', y1.toFixed(1));
      p.line.setAttribute('x2', endX.toFixed(1));
      p.line.setAttribute('y2', endY.toFixed(1));
      // 定格静下来（CALM_STILL 之后）引线用 0.8 秒退到三成五；点名、悬停、聚焦的那根不退（外部评估 3.2，2026-12-15 作者定）
      const quiet = !detail && !!floatSince ? 1 - 0.65 * Math.min(1, Math.max(0, now - floatSince - CALM_STILL) / 800) : 1;
      p.leader.style.opacity = p !== picked && Math.hypot(endX - x1, endY - y1) < 6 ? '0' : veiled || onText ? '0' : dim ? String(0.3 * quiet) : quiet < 1 ? quiet.toFixed(3) : '';
    }
    // 最后一张图也已经定位，再通知地形可以提升清晰度。
    if (checkingImages && !layout && pins.every((p) => !onFinal(p) || p.ready)) {
      checkingImages = false;
      el.classList.add('art-ready');
    }
  }

  let view: MapView | null = null;
  let raf = 0;
  let playing = false;
  let shown = true;
  let enteredMap = false;
  let picking = false;
  let leaveTimer = 0;
  let sealFlight: Animation | undefined;

  function flySeal() {
    if (!seal || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = header?.querySelector('.seal')?.getBoundingClientRect();
    const from = seal.getBoundingClientRect();
    if (!to?.width || !from.width || !el.classList.contains('in')) return;
    const stamp = seal.cloneNode(true) as SVGElement;
    stamp.classList.add('cover-flying-seal');
    Object.assign(stamp.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    document.body.append(stamp);
    const flight = stamp.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`, opacity: 0 },
    ], { duration: 600, easing: getComputedStyle(el).getPropertyValue('--ease').trim() });
    sealFlight = flight;
    flight.onfinish = flight.oncancel = () => stamp.remove();
  }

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
    rail.inert = false;
    clearRegion();
    el.classList.add('done');
    {
      if (now) final = false; // 跳过：镜头一口气飞到最后的位置，按它重排
      restAll(true);
    }
    if (now) view?.reset(STILL, LEAVE); // 跳过时镜头一口气飞到最后的位置；减少动效时直接到
    // 先不漂，等静止 2.5 秒后由 placePins 打开
    view?.drift?.(false);
    calmDrift = false;
  }

  /** 地图读好了：放开场（减少动效、或读者已经进了地图时不放） */
  function ready(v: MapView) {
    view = v;
    if (shown) bleed(true);
    el.querySelector('.cover-loading')?.remove();
    main.classList.remove('cover-wait');
    if (!shown) return;
    v.spotlight?.(true, 0);
    if (STILL || !v.intro || enteredMap) return settle(true);
    playing = true;
    skipBtn.hidden = false;
    el.classList.add('playing');
    if (v.tour && v.spotlight) {
      // 立体地图（默认）：所有点按年代都亮着，只是 B 级先藏起来；镜头沿航线飞，年份那一块不用
      setYear(maxYear);
      images.request(coverStops);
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

  /**
   * 点封面上的建筑图进地图（2026-12-14，外部评估 7.2）：其余跟着封面淡出，点中的这张图复制一份留在画面上，
   * 沿引线落向地上那一点，跟着镜头飞过去，落到地图上这一座的落点站住（stand.ts 接着立着它），名片同时滑进来。
   * 读者一路看得出是同一座。减少动效时不做；手机版式名片排在地图下面、选中后页面会滚过去，也不做
   */
  function flyPick(id: string) {
    const entry = pins.find((p) => p.id === id);
    const host = el.parentElement;
    const img = entry?.art.querySelector('img');
    if (STILL || narrow.matches || !entry || !host || !img) return;
    const box = host.getBoundingClientRect();
    const r = img.getBoundingClientRect();
    if (!r.width) return;
    const fly = img.cloneNode() as HTMLImageElement;
    fly.className = 'cover-flyer';
    Object.assign(fly.style, { height: `${r.height}px`, width: `${r.width}px` });
    // 挂在页面最上层：起点常在画面右边，右栏滑进来会盖住它
    document.body.append(fly);
    entry.el.classList.add('flown');
    entry.leader.classList.add('flown');
    const x0 = r.left + r.width / 2;
    const y0 = r.bottom;
    // 地图已经在移动，先收掉建筑与落点之间的引线距离，再贴地跟随镜头。
    const T = LEAVE * 0.8;
    let frame = 0;
    cancelPick = () => {
      cancelAnimationFrame(frame);
      fly.remove();
      cancelPick = undefined;
    };
    fly.style.transform = `translate(${r.left}px, ${r.top}px)`;
    const t0 = performance.now();
    let last = { x: x0, y: y0, s: 1 };
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - t0) / T));
      // 前一段先沿引线落到地上那一点，后一段跟着镜头追到落点，大小也变成地图上立着的大小
      const to = landing?.(id);
      const pos = to ?? view?.screenPos(id);
      if (pos) last = { x: box.left + pos.x, y: box.top + pos.y, s: to ? to.h / r.height : 0.14 };
      const e = t * t * (3 - 2 * t);
      const x = x0 + (last.x - x0) * e;
      const y = y0 + (last.y - y0) * e;
      const s = 1 + (last.s - 1) * e;
      fly.style.transform = `translate(${x - r.width / 2}px, ${y - r.height}px) scale(${s})`;
      // 图没备好、立不住时照旧淡掉
      fly.style.opacity = to || t < 0.7 ? '1' : String(1 - (t - 0.7) / 0.3);
      if (t < 1) {
        frame = requestAnimationFrame(step);
        return;
      }
      if (to) onLand?.(id);
      // 等地图上那张画出来一帧再撤，中间不闪
      frame = requestAnimationFrame(() => cancelPick?.());
    };
    frame = requestAnimationFrame(step);
  }

  // 切换到别的名片、拖动或滚轮操作时，交还控制权，上一张抠图不可再落地。
  const interrupt = () => cancelPick?.();
  main.addEventListener('pointerdown', interrupt, true);
  main.addEventListener('wheel', interrupt, { passive: true, capture: true });
  document.addEventListener('keydown', interrupt, true);

  /** 进地图：封面淡出，右栏滑进来，镜头落到平常的位置 */
  function enter(push = true, id?: string, byKey = false) {
    if (!shown) return;
    keyboard = byKey;
    clearRegion();
    if (id) flyPick(id);
    flySeal();
    panel.inert = false;
    shown = false;
    images.pause();
    el.inert = true;
    picking = !!id && !!onPick;
    // 已决定离开时无需为不可见的定格画面临时创建所有建筑、量字、排图。
    if (playing) {
      playing = false;
      cancelAnimationFrame(raf);
      setYear(maxYear);
      skipBtn.hidden = true;
      el.classList.remove('playing');
    }
    {
      enteredMap = true;
      cancelAnimationFrame(pinRaf);
      pinRaf = pinLast = 0;
      callout = null;
      nextCallAt = 0;
      floatSince = 0;
      pinLayer.classList.remove('has-pick');
      for (const p of pins) {
        p.hover = p.focus = false;
        p.dot.classList.remove('calling');
      }
    }
    view?.drift?.(false);
    view?.spotlight?.(false, LEAVE);
    el.classList.add('out');
    main.classList.remove('cover-on', 'cover-wait');
    document.documentElement.classList.remove('cover-mode');
    main.classList.add('cover-leaving');
    onLayout(STILL ? 0 : LEAVE);
    if (!picking) view?.reset(STILL, LEAVE);
    if (push) history.pushState(null, '', './?map');
    // 先让开右栏再选中；点图只走选中飞行，回全省会把它盖掉。
    if (id && onPick) onPick(id);
    if (keyboard && id) main.querySelector<HTMLElement>('#card .close')?.focus({ preventScroll: true });
    // 工具条在封面上还不可见。等面板就位后再接住回车焦点，期间已按 Tab 或后退则不抢焦点。
    unbleed(LEAVE);
    leaveTimer = window.setTimeout(() => {
      picking = false;
      main.classList.remove('cover-leaving');
      if (keyboard && !id && document.activeElement === document.body) {
        main.querySelector<HTMLElement>('.map-tools [aria-pressed="true"]:enabled')?.focus({ preventScroll: true });
      }
    }, LEAVE);
  }

  /** 回封面（浏览器“后退”回到首页地址）：不重放动画，直接是封面最后的样子 */
  function back() {
    if (shown) return;
    shown = true;
    images.retry();
    interrupt();
    panel.inert = true;
    onReturn?.();
    wheelSum = swallowAt = 0;
    quietUntil = performance.now() + 600; // “后退”回来时手上可能还在滚，先别又进地图
    el.inert = false;
    sealFlight?.cancel();
    bleed(true);
    document.documentElement.classList.add('cover-mode');
    {
      clearTimeout(leaveTimer);
      picking = false;
      main.classList.remove('cover-leaving');
      for (const p of pins) p.el.classList.remove('flown'), p.leader.classList.remove('flown');
      blocks = [];
      if (pins.length && !pinRaf) pinRaf = requestAnimationFrame(placePins);
    }
    el.classList.remove('out');
    main.classList.add('cover-on');
    if (!view) main.classList.add('cover-wait');
    view?.spotlight?.(true, STILL ? 0 : LEAVE);
    onLayout(STILL ? 0 : LEAVE);
    if (view) settle(false);
    view?.reset(STILL, LEAVE);
    if (keyboard) enterBtn.focus({ preventScroll: true });
  }

  enterBtn.addEventListener('click', (event) => enter(true, undefined, event.detail === 0));
  skipBtn.addEventListener('click', () => settle(true));
  addEventListener('keydown', (e) => {
    if (!shown || e.defaultPrevented || e.repeat) return;
    if (e.key === 'Escape' && playing) settle(true);
    else if (e.key === 'Escape' && final && currentRegion) clearRegion();
    else if (e.key === 'Enter' && document.activeElement === document.body) enter(true, undefined, true);
  });
  // 在封面上往下滚，就当是要进地图。触控板轻轻一碰、惯性余波、横滑、捏合都不算：
  // 同一次手势（相邻两下不超过 250 毫秒）里纵向往下累计够 200 像素才进；
  // 进去以后这次手势剩下的滚动全吞掉，免得地图跟着缩放（新的拖动不受影响）。
  let wheelSum = 0, wheelAt = 0, swallowAt = 0, quietUntil = 0;
  const px = (e: WheelEvent, d: number) => d * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
  el.addEventListener(
    'wheel',
    (e) => {
      const now = performance.now();
      if (now - wheelAt > 250) wheelSum = 0;
      wheelAt = now;
      if (!shown || now < quietUntil || e.ctrlKey || e.metaKey) return;
      const dy = px(e, e.deltaY), dx = px(e, e.deltaX);
      if (Math.abs(dx) > Math.abs(dy) || dy <= 0) {
        wheelSum = 0;
        return;
      }
      wheelSum += dy;
      if (wheelSum < 200) return;
      wheelSum = 0;
      swallowAt = now;
      enter();
    },
    { passive: true },
  );
  addEventListener(
    'wheel',
    (e) => {
      const now = performance.now();
      if (!swallowAt || shown) return;
      // 余波：上一下之后 200 毫秒内接着来、总共不超过 1.5 秒
      if (now - wheelAt > 200 || now - swallowAt > 1500) {
        swallowAt = 0;
        return;
      }
      wheelAt = now;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true, passive: false },
  );
  addEventListener('popstate', () => (wantCover() ? back() : enter(false)));

  return {
    ready,
    get shown() {
      return shown;
    },
    get picking() {
      return picking;
    },
  };
}
