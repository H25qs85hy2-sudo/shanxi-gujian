// 首页开场（2026-12-09）：第一次进站时，右栏先让开、地图铺满，镜头从全省正上方高处一路落下来，
// 左边竖排“观晋”，底下的年份从唐走到清，五百多处国保按年代一座座亮起（亮起时的涟漪是立体地图自己画的），
// 然后右栏回来，镜头收拢成平常看全省的样子。约 8 秒，只放一次（localStorage），随时可跳过。
// 不放的情况：系统要求减少动效、窄屏（手机）、立体地图没加载成功、网址带参数或 #单位（从别处链进来的读者要直接看内容）。
// 想再看一遍：网址加 ?intro。
import type { MapView } from './view';

const KEY = 'guanjin-intro-seen';

export function wantIntro() {
  const q = new URLSearchParams(location.search);
  if (q.has('intro')) return true;
  if (location.search || location.hash) return false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (!matchMedia('(min-width: 761px)').matches) return false;
  try {
    return !localStorage.getItem(KEY);
  } catch {
    return false;
  }
}

interface IntroOptions {
  main: HTMLElement;
  wrap: HTMLElement;
  view: MapView;
  setYear: (y: number) => void;
  maxYear: number;
  eraOfYear: (y: number) => string;
}

export function playIntro({ main, wrap, view, setYear, maxYear, eraOfYear }: IntroOptions) {
  const FROM = 618; // 唐开国
  const FALL = 5600; // 镜头落下来
  const SWEEP_AT = 1100; // 年份开始走
  const SWEEP = 4800;
  const END = 7000; // 开始收场

  const seal = document.querySelector('.site-header .seal')?.cloneNode(true) as SVGElement | undefined;
  const el = document.createElement('div');
  el.className = 'intro';
  el.innerHTML = `
    <div class="intro-title">
      <h2>观晋<span class="intro-seal"></span></h2>
      <p>看懂山西古建筑</p>
    </div>
    <div class="intro-year" aria-hidden="true"><b></b><span></span></div>
    <p class="intro-count">山西的全国重点文物保护单位，按年代一座座亮起</p>
    <button type="button" class="intro-skip">跳过</button>`;
  if (seal) el.querySelector('.intro-seal')!.append(seal);
  const yearB = el.querySelector<HTMLElement>('.intro-year b')!;
  const yearS = el.querySelector<HTMLElement>('.intro-year span')!;
  wrap.append(el);
  main.classList.add('intro-on');

  let raf = 0;
  const timers: number[] = [];
  let over = false;
  const showYear = (y: number) => {
    const [n, era] = eraOfYear(y).split(' · ');
    yearB.textContent = y >= maxYear ? '今天' : n.replace(' 年', '');
    yearS.textContent = y >= maxYear ? '' : era;
  };

  setYear(FROM - 20);
  showYear(FROM);
  // 右栏让开后地图变宽，等量完尺寸（下一帧）再起镜头，全省的取景才对
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (over) return;
      view.intro?.(FALL);
      el.classList.add('in');
    }),
  );

  const t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, Math.max(0, (now - t0 - SWEEP_AT) / SWEEP));
    // 先慢后快：唐宋的点少，走慢些看得清；明清的点多，一口气亮满
    const e = k * k * (3 - 2 * k);
    const y = Math.round(FROM + (maxYear - FROM) * e);
    if (k > 0) {
      setYear(y);
      showYear(y);
    }
    if (k < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  timers.push(window.setTimeout(() => finish(false), END));

  function finish(skipped: boolean) {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    for (const t of timers) clearTimeout(t);
    removeEventListener('keydown', onKey);
    setYear(maxYear);
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* 隐私模式存不了，下次再放一遍也无妨 */
    }
    el.classList.add('out');
    // 右栏滑回来；地图变窄后镜头收拢到平常看全省的位置
    main.classList.remove('intro-on');
    main.classList.add('intro-back');
    requestAnimationFrame(() => requestAnimationFrame(() => view.reset()));
    window.setTimeout(() => {
      el.remove();
      main.classList.remove('intro-back');
    }, skipped ? 400 : 900);
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') finish(true);
  };
  addEventListener('keydown', onKey);
  el.querySelector('.intro-skip')!.addEventListener('click', () => finish(true));
  // 读者一动地图（按下、滚轮）就算跳过，把地图还给他
  wrap.addEventListener('pointerdown', () => finish(true), { once: true, capture: true });
  wrap.addEventListener('wheel', () => finish(true), { once: true, capture: true, passive: true });
}
