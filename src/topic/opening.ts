// 专题页开场：一座示意大殿的横剖面，左半边停在唐，右半边从唐变到宋、清，差别直接标在图上。
// 古建入门“屋面陡不陡”放同一张的静图，右半边就是清（stillHtml）。
// 尺寸全取屋顶变形器的时代参照点（src/roof/references.ts），屋面曲线也用变形器同一个算法；
// 梁架只画个意思。x 从正中往外，y 向上，单位米。
import './section.css';
import { BRACKET_TIERS, computeDims, roofProfile } from '../roof/params';
import { ERA_REFS, eraValue } from '../roof/references';

const SONG = ERA_REFS[1].at;
/** 屋面瓦的厚度、正脊的高，示意 */
const TILE = 0.34;
const RIDGE = 0.95;
/** 量出檐的尺寸线离地多高 */
const DIM_Y = 2.55;
const n = (v: number) => v.toFixed(3);

function geometry(era: number) {
  const { roof } = computeDims({ t: 0, g: 0, era, dbl: 0, jp: 0, zj: 0 });
  const v = (key: Parameters<typeof eraValue>[1]) => eraValue(era, key);
  const top = v('platformH') + v('colH');
  const base = top + v('tier') * BRACKET_TIERS + roof.tau - roofProfile(roof, roof.off / roof.D);
  return {
    D: roof.D,
    eave: roof.eave,
    /** 檐柱中心 */
    col: roof.D - roof.eave,
    /** 柱头高 */
    top,
    /** 离正中 x 处的屋面底 */
    under: (x: number) => base + roofProfile(roof, (roof.D - x) / roof.D),
    platformH: v('platformH'),
    platformOut: v('platformOut'),
    colD: v('colD'),
    tier: v('tier'),
    jumps: Math.round(v('jumps')),
    jump: v('jump'),
    slope: v('slopeRidge'),
  };
}
type Geometry = ReturnType<typeof geometry>;

const TANG = geometry(0);
const all = ERA_REFS.map((r) => geometry(r.at));
const HALF = Math.max(...all.map((g) => g.D)) + 0.9;
const TOP = Math.max(...all.map((g) => g.under(0))) + RIDGE + 0.25;
const FOOT = 0.45;

const surface = (g: Geometry, up: number, back = false) => {
  const xs = Array.from({ length: 41 }, (_, i) => (g.D * i) / 40);
  return (back ? xs.reverse() : xs).map((x) => `L${n(x)} ${n(g.under(x) + up)}`).join('');
};
const line = (path: string) => path.replace('L', 'M');
const rect = (cls: string, x: number, y: number, w: number, h: number) =>
  `<rect class="${cls}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(Math.max(0, h))}"/>`;

/** 半座横剖面 */
function half(g: Geometry) {
  const { col, top, tier } = g;
  const out = [rect('base', 0, 0, col + g.platformOut, g.platformH)];
  const inside = Array.from({ length: 21 }, (_, i) => col * (1 - i / 20)).map((x) => `L${n(x)} ${n(g.under(x))}`).join('');
  out.push(`<path class="room" d="M0 ${n(g.platformH)}H${n(col)}${inside}Z"/>`);
  // 一道大梁落在柱头上，上面几道平梁和短柱托着屋面
  const main = top + tier * 3.2;
  out.push(rect('beam', 0, main - 0.4, col, 0.4), rect('beam', col / 3 - 0.2, top, 0.4, main - top));
  let floor = main;
  for (const k of [0.72, 0.48, 0.24]) {
    const x = col * k;
    const y = g.under(x) - 0.2;
    if (y - 0.45 < floor) continue;
    out.push(rect('beam', x - 0.13, floor, 0.26, y - floor), rect('beam', 0, y - 0.5, x, 0.3), `<circle class="beam" cx="${n(x)}" cy="${n(y)}" r=".2"/>`);
    floor = y - 0.2;
  }
  for (const x of [col / 3, col]) out.push(rect('col', x - g.colD / 2, g.platformH, g.colD, top - g.platformH));
  // 斗拱：一跳比一跳远，一跳比一跳高
  const w = g.colD * 1.2;
  out.push(`<path class="dg" d="M${n(col - w / 2)} ${n(top)}h${n(w)}l${n(w * 0.1)} ${n(tier * 0.75)}h${n(-w * 1.2)}z"/>`);
  for (let i = 1; i <= g.jumps; i++) {
    const reach = g.jump * i;
    const y = top + tier * (i - 0.25);
    out.push(rect('dg', col - reach, y, reach * 2, tier * 0.62), rect('dg', col + reach - tier * 0.38, y + tier * 0.62, tier * 0.76, tier * 0.38));
  }
  const tip = col + g.jump * g.jumps;
  const head = top + tier * (g.jumps + 0.75);
  out.push(rect('dg', tip - tier * 0.3, head, tier * 0.6, g.under(tip) - head), rect('dg', col - g.colD * 0.4, top, g.colD * 0.8, g.under(col) - top));
  out.push(`<path class="roof" d="${line(surface(g, TILE))}${surface(g, 0, true)}Z"/>`, rect('roof', 0, g.under(0), 0.28, RIDGE));
  return out.join('');
}

/** 尺寸线：出檐一道横线，屋脊旁一个坡度三角 */
function marks(g: Geometry) {
  const [a, b] = [3.3, 1.3];
  const lift = TILE + 0.5;
  return {
    svg: `<path class="drop" d="M${n(g.D)} ${n(g.under(g.D) - 0.1)}V${n(DIM_Y - 0.35)}"/><path class="dim" d="M${n(g.col)} ${DIM_Y}H${n(g.D)}M${n(g.col)} ${n(DIM_Y - 0.22)}v.44M${n(g.D)} ${n(DIM_Y - 0.22)}v.44"/><path class="tri" d="M${a} ${n(g.under(a) + lift)}V${n(g.under(b) + lift)}H${b}Z"/>`,
    eave: [(g.col + g.D) / 2, DIM_Y] as const,
    slope: [a, g.under(b) + lift] as const,
  };
}

const spot = (x: number, y: number) => `left:${n(((x + HALF) / (HALF * 2)) * 100)}%;top:${n(((TOP - y) / (TOP + FOOT)) * 100)}%`;

/** 不动的一张：左唐右清，整块链到专题页 */
export function stillHtml(href: string) {
  const [tang, qing] = [ERA_REFS[0], ERA_REFS.at(-1)!];
  const q = all.at(-1)!;
  const [l, r] = [marks(TANG), marks(q)];
  return `<a class="tp-still" href="${href}">
    <span class="tp-era-name is-left"><b>${tang.name}</b><small>${tang.basis}</small></span>
    <span class="tp-era-name is-right"><b>${qing.name}</b><small>红虚线是唐的屋面</small></span>
    <span class="tp-pic" style="display:block;aspect-ratio:${n(HALF * 2)} / ${n(TOP + FOOT)}">
      <svg viewBox="${n(-HALF)} ${n(-TOP)} ${n(HALF * 2)} ${n(TOP + FOOT)}" role="img" aria-label="一座示意大殿的横剖面，左半边是唐，右半边是清：清的屋面更陡，出檐更短，斗拱更小"><g transform="scale(1,-1)">
        <g transform="scale(-1,1)">${half(TANG)}${l.svg}</g><g>${half(q)}</g><path class="ghost" d="${line(surface(TANG, TILE))}"/><g>${r.svg}</g>
        <path class="ground" d="M${n(-HALF)} 0H${n(HALF)}"/><path class="axis" d="M0 ${-FOOT}V${n(TOP)}"/>
      </g></svg>
      <span class="tp-dim is-eave" style="${spot(-l.eave[0], l.eave[1])}">${TANG.eave.toFixed(1)} 米</span>
      <span class="tp-dim is-eave is-out" style="${spot(q.D, DIM_Y)}">${q.eave.toFixed(1)} 米</span>
      <span class="tp-dim is-slope is-left" style="${spot(-l.slope[0], l.slope[1])}">进 1 米升 ${TANG.slope.toFixed(2)}</span>
      <span class="tp-dim is-slope" style="${spot(...r.slope)}">进 1 米升 ${q.slope.toFixed(2)}</span>
    </span>
    <span class="tp-more">看它从唐一路变到清&nbsp;→</span>
  </a>`;
}

const tag = (kind: string) => `<span class="tp-k tp-k-${kind}">${kind}</span>`;

/** kindOf：参照点上的一个数是实测、规定、换算还是推测（和下面的尺寸表同一套） */
export type KindOf = (at: number, key: 'slopeRidge' | 'eave' | 'jumps') => string;

export function openingHtml() {
  return `<div class="tp-journey"><figure class="tp-open">
    <div class="tp-reading">
      <span class="tp-step"><b data-step>01</b> / 03</span>
      <span class="tp-basis"></span>
      <span class="tp-scroll-tip">下滑看变化 ↓</span>
    </div>
    <div class="tp-cut">
    <p class="tp-era-name is-left"><b>${ERA_REFS[0].name}</b><small>${ERA_REFS[0].basis}</small></p>
    <p class="tp-era-name is-right"><b data-name></b><small>红虚线是唐的屋面</small></p>
    <div class="tp-pic" style="aspect-ratio:${n(HALF * 2)} / ${n(TOP + FOOT)}">
      <svg viewBox="${n(-HALF)} ${n(-TOP)} ${n(HALF * 2)} ${n(TOP + FOOT)}" role="img" aria-label="一座示意大殿的横剖面：左半边是唐，右半边跟着下面的滑块从唐变到清"><g transform="scale(1,-1)">
        <g transform="scale(-1,1)">${half(TANG)}${marks(TANG).svg}</g>
        <g data-now></g>
        <path class="ghost" d="${line(surface(TANG, TILE))}"/>
        <g data-marks></g>
        <path class="ground" d="M${n(-HALF)} 0H${n(HALF)}"/><path class="axis" d="M0 ${-FOOT}V${n(TOP)}"/>
      </g></svg>
      <span class="tp-dim is-eave" data-l="eave"></span><span class="tp-dim is-eave" data-r="eave"></span>
      <span class="tp-dim is-slope is-left" data-l="slope"></span><span class="tp-dim is-slope" data-r="slope"></span>
    </div>
    </div>
    <div class="tp-reader" aria-live="polite"></div>
    <dl class="tp-vals">
      ${[['slopeRidge', '屋脊处进 1 米升', '米'], ['eave', '出檐', '米'], ['jumps', '斗拱出跳', '跳']]
        .map(([key, label, unit]) => `<div><dt><button type="button" data-part="${key}" aria-pressed="false">${label}</button></dt><dd class="tnum"><span data-from="${key}"></span><i aria-hidden="true">→</i><b data-to="${key}"></b> ${unit}</dd><dd class="tp-kinds" data-kind="${key}"></dd></div>`)
        .join('')}
    </dl>
    <div class="tp-ctl">
      <div class="tp-slide"><input type="range" min="0" max="1" step="0.005" value="0" aria-label="右半边的时代" />${ERA_REFS.map((r) => `<button type="button" data-at="${r.at}" style="--at:${r.at}">${r.name}</button>`).join('')}</div>
      <button type="button" class="tp-play">从唐到清放一遍</button>
    </div>
    <figcaption><span class="tag">示意</span><span class="tp-ghost-note">红虚线是唐的屋面。</span>不是哪一座殿的复原，梁架只画个意思。唐取佛光寺东大殿，宋、清取《营造法式》《工程做法》的规定，中间是按比例插出来的。<a href="#era-table">每个数怎么来的</a></figcaption>
  </figure></div>`;
}

export function wireOpening(root: HTMLElement, kindOf: KindOf) {
  const fig = root.querySelector<HTMLElement>('.tp-open')!;
  const $ = <T extends Element = HTMLElement>(s: string) => fig.querySelector<T>(s)!;
  const pic = $('.tp-pic');
  const range = $<HTMLInputElement>('input');
  const play = $<HTMLButtonElement>('.tp-play');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const journey = fig.closest<HTMLElement>('.tp-journey')!;
  const heading = $('.tp-basis');
  const buttons = [...fig.querySelectorAll<HTMLButtonElement>('[data-at]')];
  const parts = [...fig.querySelectorAll<HTMLButtonElement>('[data-part]')];
  const embed = root.querySelector<HTMLIFrameElement>('#roof .in-roof iframe')!;
  const table = root.querySelector<HTMLTableElement>('.tp-era')!;
  const tips = {
    slopeRidge: '看屋脊两边的小三角，比较相同水平距离内的升高。',
    eave: '沿横线从檐柱中心量到檐口，比较屋檐伸出的距离。',
    jumps: '从柱头往上，数一数斗拱向外挑出的层次。',
  };
  const rows = { slopeRidge: 1, eave: 4, jumps: 2 };
  type Part = keyof typeof rows;
  function choosePart(key?: Part) {
    fig.dataset.part = key ?? '';
    parts.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.part === key)));
    Array.from(table.tBodies[0].rows).forEach((row, i) => row.classList.toggle('tp-track', !!key && rows[key] === i));
    $('.tp-reader').textContent = key ? tips[key] : '点选下方读数，对照图中部位';
  }
  for (const b of parts) b.onclick = () => choosePart(b.dataset.part === fig.dataset.part ? undefined : b.dataset.part as Part);
  choosePart();
  const put = (el: HTMLElement, x: number, y: number) => {
    el.style.left = `${((x + HALF) / (HALF * 2)) * 100}%`;
    el.style.top = `${((TOP - y) / (TOP + FOOT)) * 100}%`;
  };
  const METERS = { slopeRidge: (g: Geometry) => g.slope.toFixed(2), eave: (g: Geometry) => g.eave.toFixed(1), jumps: (g: Geometry) => String(g.jumps) };
  const KEYS = ['slopeRidge', 'eave', 'jumps'] as const;

  const left = marks(TANG);
  put($('[data-l=eave]'), -left.eave[0], left.eave[1]);
  put($('[data-l=slope]'), -left.slope[0], left.slope[1]);
  $('[data-l=eave]').textContent = `${METERS.eave(TANG)} 米`;
  $('[data-l=slope]').textContent = `进 1 米升 ${METERS.slopeRidge(TANG)}`;
  for (const key of KEYS) $(`[data-from=${key}]`).textContent = METERS[key](TANG);

  let era = 0;
  function show(at: number) {
    era = at;
    const g = geometry(at);
    const m = marks(g);
    const ref = ERA_REFS.find(r => Math.abs(r.at - at) < 0.00001);
    const name = ref?.name ?? (at < SONG ? '唐、宋之间' : '宋、清之间');
    $('[data-now]').innerHTML = half(g);
    $('[data-marks]').innerHTML = m.svg;
    const stage = at < SONG / 2 ? 0 : at < (1 + SONG) / 2 ? 1 : 2;
    const current = ref ? ERA_REFS.indexOf(ref) : -1;
    const label = ref ? ref.at === 0 ? '先看唐代的屋面、出檐与斗拱' : ref.basis : '两处参照之间的插值示意';
    if (heading.textContent !== label) {
      heading.textContent = label;
      table.dataset.era = String(current);
      buttons.forEach((b,i) => b.setAttribute('aria-pressed', String(i === current)));
    }
    if ($('[data-step]').textContent !== '0' + (stage + 1)) $('[data-step]').textContent = '0' + (stage + 1);
    $('[data-name]').textContent = name;
    fig.style.setProperty('--era', String(at));
    const eave = $('[data-r=eave]');
    // 出檐短到放不下字时（手机），字写到檐口外面
    const tight = (g.eave / (HALF * 2)) * pic.clientWidth < 40;
    eave.classList.toggle('is-out', tight);
    eave.textContent = `${METERS.eave(g)} 米`;
    put(eave, ...(tight ? ([g.D, DIM_Y] as const) : m.eave));
    // 最窄的手机上檐口已经靠边，字不出屏幕
    if (tight) eave.style.left = `min(${eave.style.left}, ${pic.clientWidth + 5 - eave.offsetWidth}px)`;
    put($('[data-r=slope]'), ...m.slope);
    $('[data-r=slope]').textContent = `进 1 米升 ${METERS.slopeRidge(g)}`;
    for (const key of KEYS) {
      $(`[data-to=${key}]`).textContent = METERS[key](g);
      const now = ref ? kindOf(ref.at, key) : '插值';
      const kinds = $(`[data-kind=${key}]`);
      if (kinds.dataset.now !== now) {
        kinds.dataset.now = now;
        kinds.innerHTML = `${tag(kindOf(0, key))}<i aria-hidden="true">→</i>${tag(now)}`;
      }
    }
    range.value = String(at);
    range.setAttribute('aria-valuetext', name);
    fig.classList.toggle('is-same', at < 0.02);
  }

  let raf = 0;
  let playing = false;
  const halt = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    playing = false;
    play.textContent = '从唐到清放一遍';
  };
  /** 每次从当前剖面接着变，不排队，也不让上一段动画改写新选择。 */
  function run(steps: [to: number, ms: number][], autoplay = false) {
    halt();
    playing = autoplay;
    if (playing) play.textContent = '停在这里';
    let from = era;
    let start = performance.now();
    const tick = (now: number) => {
      const [to, ms] = steps[0];
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      if (to !== era) show(k === 1 ? to : from + (to - from) * k * k * (3 - 2 * k));
      if (k === 1) {
        steps.shift();
        from = to;
        start = now;
      }
      if (steps.length) raf = requestAnimationFrame(tick);
      else {
        if (playing) select(era);
        halt();
        if (visible) syncRoof();
      }
    };
    raf = requestAnimationFrame(tick);
  }
  function travel(to: number) {
    if (still.matches || to === era) { halt(); show(to); }
    else run([[to, 440 + Math.abs(to - era) * 190]]);
  }

  // Motion Prompt #076 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#076
  // 原生 sticky 分三站。两段间沿同一剖面插值，直接拖动、点朝代则立即接管。
  const progress = () => {
    const distance = journey.offsetHeight - fig.offsetHeight;
    return distance > 0 ? (parseFloat(getComputedStyle(fig).top) - journey.getBoundingClientRect().top) / distance : null;
  };
  const station = (p: number) => p < 1 / 3 ? 0 : p < 2 / 3 ? 1 : 2;
  let last = -1;
  let byHand = false;
  let scrollRaf = 0;
  let override: number | undefined;
  function follow() {
    scrollRaf = 0;
    const p = progress();
    if (p == null || !Number.isFinite(p)) return;
    const i = station(p);
    if (i === last) return;
    const forward = i > last;
    last = i;
    // 在图顶先点了“清”，往下经过宋的站位时不要先退回宋。
    if (byHand && override != null && (forward ? ERA_REFS[i].at <= override : ERA_REFS[i].at >= override)) return;
    // 锚点直接跳到依据表时保留读者选的参照点。
    if (p > 1 && byHand && location.hash === '#era-table') return;
    byHand = false;
    travel(ERA_REFS[i].at);
  }
  addEventListener('scroll', () => {
    if (!scrollRaf) scrollRaf = requestAnimationFrame(follow);
  }, { passive: true });

  // 手动读图时对齐对应的滚动站位。图还没停驻时不自动卷走页头。
  function select(at: number) {
    byHand = true;
    override = at;
    const p = progress();
    if (p === null || p < 0 || p > 1) return;
    last = at < SONG / 2 ? 0 : at < (1 + SONG) / 2 ? 1 : 2;
    const target = [0.08, 0.5, 0.92][last];
    scrollBy({ top: (target - p) * (journey.offsetHeight - fig.offsetHeight), behavior: 'instant' });
  }
  play.addEventListener('click', () => {
    if (playing) { halt(); select(era); return; }
    byHand = true;
    override = undefined;
    if (still.matches) { const to = era === 1 ? 0 : 1; select(to); travel(to); return; }
    run([[0, era ? 600 : 420], [SONG, 2200], [SONG, 1000], [1, 3000]], true);
  });
  range.addEventListener('input', () => {
    halt();
    byHand = true;
    show(Number(range.value));
  });
  range.addEventListener('change', () => select(era));
  for (const b of buttons) b.onclick = () => {
    const at = Number(b.dataset.at);
    select(at);
    travel(at);
  };
  fig.querySelector('a[href="#era-table"]')!.addEventListener('click', () => {
    halt();
    select(era);
  });
  show(0);
  const resize = () => {
    const pin = fig.offsetHeight + 26 < innerHeight && !still.matches;
    journey.classList.toggle('tp-pinned', pin);
    journey.style.setProperty('--rest', Math.max(12, Math.floor((innerHeight - fig.offsetHeight) / 2)) + 'px');
    show(era);
    if (!byHand && !pin && !raf) { last = -1; show(1); }
    if (pin && !byHand) follow();
  };
  new ResizeObserver(resize).observe(fig);
  addEventListener('resize', resize);
  still.addEventListener('change', () => { halt(); resize(); });
  resize();

  // 只在立体图即将进屏时同步一次。随后留给读者自己调，不逐帧重建屋顶。
  let synced = -1;
  function syncRoof() {
    const slider = embed.contentDocument?.querySelector<HTMLInputElement>('#era');
    if (!slider || synced === era) return;
    synced = era;
    slider.value = String(100 * era);
    slider.dispatchEvent(new Event('input'));
  }
  let visible = false;
  embed.addEventListener('load', () => { synced = -1; if (visible) syncRoof(); });
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (visible) syncRoof();
  }, {rootMargin: '80px'}).observe(embed);
}
