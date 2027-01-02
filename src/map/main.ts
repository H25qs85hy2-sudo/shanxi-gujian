import catalog from 'virtual:catalog';
import '../style.css';
import './map.css';
import './route-guide.css';
import './card-polish.css';
import { LYING, SMALL_COVER, STACK } from '../mq';
import { ERA_GROUPS, parseEra } from './era';
import { coverOf, focusPos, galleryBlock, galleryPhotos, wireGallery } from './photos';
import { dynastyOf, hallGroup, normalizeSearch, type Hit, type Hall } from './search';
import { allHalls, CATEGORIES, commonQueries, crossLink, hitsFor, matchingHalls, RANK_GROUPS, rankGroup, readFilters, recentQueries, rememberQuery, shareMarks, writeFilters, type Filters } from './discovery';
import { kmBetween, nearby } from './geo';
import routesJson from '../../data/routes.json';
import { wireShare } from '../share/ui';
import { allMarks, MARK_LABELS, MARKS_KEY, marksAvailable, marksBlock, wireMarks } from '../marks';
import { icon, type IconName } from '../icons';
import { createCover, wantCover } from './cover';
import { prefetchModel, stopPrefetch } from './prefetch';
import { setupSplitter } from './splitter';
import { GRIP_HTML, SHEET_MQ, createSheet } from './sheet';
import { buildPlan, planAt, planLength, planSeek, type PlayStep } from './play';
import { searchPreview } from './search-preview';
import { firstPair, wireFirst } from './discover-first';
import { createStand } from './stand';
import { createSvgView } from './svgview';
import { EXAGGERATION, createTerrainView, TerrainResourceError } from './terrain3d';
import { morphHref, thumbFor } from './thumbs';
import { SPIN_VIEWS, mountTurntable, unmountTurntable } from './turntable';
import { REGION_COLOR, rankLabel, rankOf, shortName, type MapView, type PointState } from './view';
import { dots } from '../dots';
import {
  BATCH_DATES,
  FORMS,
  HIGHLIGHTS,
  REGIONS,
  units,
  type Fact,
  type Region,
  type Source,
  type Unit,
} from './data';

const $ = <T extends Element>(selector: string) => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`找不到 ${selector}`);
  return el;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------- 两种画法 ----------
const wrap = $<HTMLElement>('#map-wrap');
const svgView = createSvgView($<SVGSVGElement>('#map'));
let terrainView: MapView | null = null;
const STILL_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;
let view: MapView = svgView;
const located = units.filter((u) => u.location);
const byId = new Map(units.map((u) => [u.id, u]));
$<HTMLElement>('#exag').textContent = String(EXAGGERATION);
/** 标签和悬浮卡的状态：最近一次的筛选结果、悬浮的点；labelsVersion 设成 -1 表示要重排 */
let lastStates = new Map<string, PointState>();
let labelsVersion = -1;
let hovered: string | null = null;
const peek = searchPreview($<HTMLElement>('#labels'), () => (labelsVersion = -1));

// 点一座旗舰、标准，镜头飞到时它的抠图从落点上立起来（stand.ts）
const stand = createStand({
  wrap,
  credit: $<HTMLElement>('#credit-full'),
  view: () => view,
  blocked: () => !!cover?.shown,
  onChange: () => (labelsVersion = -1),
});

const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')];
function setMode(mode: '3d' | '2d') {
  const next = mode === '3d' && terrainView ? terrainView : svgView;
  for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === (next === svgView ? '2d' : '3d')));
  wrap.classList.toggle('mode-3d', next !== svgView);
  if (!helpBtn.disabled) hint.textContent = next === svgView ? flatHint : terrainHint;
  if (next === view) return;
  view.show(false);
  view = next;
  view.show(true);
  wireView(view);
  // 先量遮挡，再取景，免得调整全省视图时中断飞往片区的镜头。
  fitInsets();
  syncView();
}
const terrainButton = modeButtons.find(b => b.dataset.mode === '3d')!;
let requestedMode: '2d' | '3d' | undefined;
let retryTerrain = false;
for (const b of modeButtons) b.addEventListener('click', () => {
  requestedMode = b === terrainButton ? '3d' : '2d';
  if (requestedMode === '3d' && !terrainView) {
    if (retryTerrain) void loadTerrain();
  } else setMode(requestedMode);
  // 立即刷新时 pagehide 写入可能太晚，手选模式当场记入当前浏览记录。
  saveMap();
});

function wireView(v: MapView) {
  // 点立着的建筑进它的建筑页（浏览器“后退”回到这里，镜头和名片都摆回来）
  v.onPick((id) => {
    if (id && id === (selected ?? routeStop) && stand.up && BUILDING_PAGES[id]) location.href = routePage(id);
    else select(id);
  });
  v.setMask?.((x, y) => stand.hit(x, y));
  v.onHover((id, x, y) => hover(id, x, y));
}
/** 换画法后把筛选、选中、片区都同步过去 */
function syncView() {
  view.setPoints(previewing ? lastStates : pointStates());
  view.setSelected(selected);
  syncRegions();
  view.setRoutes(routeLines());
  aimRoute();
  labelsVersion = -1;
}

function syncRegions(reset = false) {
  view.setRegions(state.region);
  // 名片开着时换了片区：关掉时留在新的片区，不再飞回原来的地方
  if (cardBack) cardBack.cam = undefined;
  const picked = units.filter((u) => state.region.has(u.region));
  if (picked.length) view.fitTo(picked);
  else if (reset) {
    svgView.reset();
    terrainView?.reset();
  }
}

// 地图工具条：按钮里的字换成线描图标（HTML 里留字，脚本没跑起来时仍能用）；图例小签是图标加字
const mapTools = $<HTMLElement>('.map-tools');
const hint = $<HTMLElement>('#map-hint');
const touch = matchMedia('(hover: none)').matches;
// 手机横过来，提示和署名排在同一行，写短一点
const terrainHint = !touch ? hint.textContent : matchMedia(LYING).matches ? '双指缩放、转视角' : '拖动平移 · 双指捏合缩放 · 双指左右滑动转视角';
const flatHint = touch ? '拖动平移 · 点建筑看详情' : '拖动平移 · 滚轮缩放';
hint.textContent = flatHint;
const helpGroup = document.createElement('div');
const helpBtn = document.createElement('button');
helpBtn.type = 'button';
helpBtn.setAttribute('aria-label', '地图操作提示');
helpBtn.setAttribute('aria-controls', hint.id);
helpBtn.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.1 1.9c-1.2.9-1.6 1.2-1.6 2.6"/><path class="a" d="M12 16.5h.1"/></svg>';
helpGroup.append(helpBtn);
mapTools.append(helpGroup);
function showHint(on: boolean) {
  hint.classList.toggle('is-hidden', !on);
  helpBtn.setAttribute('aria-expanded', String(on));
  helpBtn.dataset.tip = on ? '收起操作提示' : '显示操作提示';
}
showHint(true);

// 只在读者亲手操作地图时收起一次；手动打开后，由读者决定何时再收起。
const firstGesture = new AbortController();
const gestureOptions = { capture: true, passive: true, signal: firstGesture.signal };
function dismissHint() {
  if (firstGesture.signal.aborted || cover?.shown) return;
  showHint(false);
  firstGesture.abort();
}
helpBtn.addEventListener('click', () => {
  firstGesture.abort();
  showHint(hint.classList.contains('is-hidden'));
});
wrap.addEventListener('wheel', (e) => {
  if (view.el.contains(e.target as Node) && (e.deltaY || (view !== svgView && e.deltaX))) dismissHint();
}, gestureOptions);
let dragStart: { id: number; x: number; y: number } | null = null;
wrap.addEventListener('pointerdown', (e) => {
  if (cover?.shown || !view.el.contains(e.target as Node)) return;
  dragStart = { id: e.pointerId, x: e.clientX, y: e.clientY };
}, gestureOptions);
wrap.addEventListener('pointermove', (e) => {
  if (!dragStart || e.pointerId !== dragStart.id || !e.buttons) return;
  if (view === svgView && !view.el.hasPointerCapture(e.pointerId)) return;
  if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 3) dismissHint();
}, gestureOptions);
mapTools.addEventListener('click', (e) => {
  if ((e.target as Element).closest('[data-zoom], [data-rotate], #tilt')) dismissHint();
}, gestureOptions);

for (const el of document.querySelectorAll<HTMLElement>('.map-wrap [data-icon]')) {
  const svg = icon(el.dataset.icon as IconName);
  el.innerHTML = el.tagName === 'SUMMARY' ? `${svg}<span>${el.textContent}</span>` : svg;
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-rotate]')) {
  b.addEventListener('click', () => view.rotate?.(Number(b.dataset.rotate)));
}
const tiltBtn = $<HTMLButtonElement>('#tilt');
// 俯视按钮：按下后是俯视，再按回到斜看；图标不变，提示字跟着换
function setTilt(top: boolean) {
  tiltBtn.setAttribute('aria-pressed', String(top));
  tiltBtn.setAttribute('aria-label', top ? '切换到斜看' : '切换到俯视');
  tiltBtn.dataset.tip = top ? '斜看' : '俯视';
}
tiltBtn.addEventListener('click', () => {
  const top = view.toggleTilt?.() ?? false;
  setTilt(top);
});
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-zoom]')) {
  b.addEventListener('click', () => {
    if (b.dataset.zoom === 'in') view.zoom(0.7);
    else if (b.dataset.zoom === 'out') view.zoom(1 / 0.7);
    else {
      view.reset();
      setTilt(false);
    }
  });
}

// ---------- 分隔线 ----------
const splitter = setupSplitter($<HTMLElement>('#map-main'), $<HTMLElement>('#splitter'));
// 宽度变了，平面图的点在屏幕上的位置跟着变，标签要重排
new ResizeObserver(() => (labelsVersion = -1)).observe(wrap);
// 拖过分隔线以后，名片上的“放大”按钮回到“放大”
splitter.onChange(() => {
  const b = document.querySelector<HTMLButtonElement>('#card .widen');
  if (!b) return;
  b.setAttribute('aria-pressed', String(splitter.isWide()));
  b.textContent = splitter.isWide() ? '还原' : '放大';
});

// ---------- 筛选 ----------
// 点位数和国保数为什么对不上（2026-12-13 按外部评估 4.4）：名录 537 条里有 6 条是和别的单位合并的项目，
// 照名录单列；537 条里 3 条没有坐标，所以图上是 534 个点
const MERGED = units.filter((u) => /合并/.test(u.record.note ?? '')).length;
const COUNT_NOTE = `名录共 ${units.length} 条：${units.length - MERGED} 处国保，另有 ${MERGED} 项后来并入别的单位、照名录单列；${
  units.filter((u) => !u.location).length
} 条没有坐标，不在图上`;
const query0 = new URLSearchParams(location.search);
const state = { year: 1912, ...readFilters(query0) };
shareMarks(state.mark);
let activeQuery = query0.get('q')?.trim() ?? '';
let activeHits = hitsFor(activeQuery);
const facets: { button: HTMLButtonElement; label: string; toggle(): void; refresh(): void }[] = [];
function chips<T extends string>(container: string, key: keyof Filters, options: readonly T[], label: (v: T) => string = (v) => v) {
  const el = $<HTMLElement>(container);
  const set = state[key] as Set<string>;
  return options.map((v) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.innerHTML = `${esc(label(v))} <span class="n"></span>`;
    const n = b.querySelector('.n')!;
    // 保留其他组，单选这一项。已选项即使为零也能取消。
    const single = { ...state, [key]: new Set([v]) };
    const toggle = () => {
      if (set.has(v)) set.delete(v);
      else set.add(v);
      if (key === 'region') syncRegions(true);
      update();
    };
    facets.push({
      button: b, label: label(v), toggle,
      refresh() {
        const count = units.filter((u) => matches(u, single)).length;
        n.textContent = String(count);
        b.disabled = !count && !set.has(v);
        b.setAttribute('aria-pressed', String(set.has(v)));
      },
    });
    b.addEventListener('click', toggle);
    el.append(b);
    return { value: v, button: b };
  });
}
const regionChips = chips('#f-region', 'region', REGIONS);

// ---------- 建议路线：选了片区就列出这片的路线，地图上连线 ----------
// 本项目建议，不是事实；距离按坐标现算，是直线距离。见 data/routes.json 的说明。
interface Route {
  region: Region;
  title: string;
  stops: string[];
  reason: string;
}
const ROUTES = routesJson.routes as Route[];
const routesEl = $<HTMLElement>('#routes');
const pageName = new Map(catalog.map((b) => [b.unitId, b.name]));
const kmText = (km: number) => (km < 1 ? '不到 1 公里' : `${Math.round(km)} 公里`);
let activeRoutes: Route[] = [];
const routeLines = () => activeRoutes.map((r) => r.stops.map((id) => [byId.get(id)!.location!.lng, byId.get(id)!.location!.lat] as [number, number]));
/** 选中的路线上每一站的序号，写在地图的名字前面，和右栏列表、名片里的一致 */
const routeNo = new Map<string, number>();
let routeStop = query0.get('stop');
/** 这处在眼下选中的哪条路线上，第几站 */
function routeAt(id: string) {
  const route = activeRoutes.find((r) => r.stops.includes(id));
  return route && { route, i: route.stops.indexOf(id) };
}
/** 名片里的路线条：第几站，上一站、下一站可以直接翻 */
function routeStepper(id: string) {
  const at = routeAt(id);
  if (!at) return '';
  const { route, i } = at;
  const side = (k: number, text: string, cls: string) => {
    const to = route.stops[k];
    return to ? `<button type="button" class="${cls}" data-step-to="${esc(to)}"><small>${text}</small><span>${esc(shortName(byId.get(to)!.name))}</span></button>` : `<span class="${cls}"></span>`;
  };
  return `<nav class="route-step" aria-label="${esc(route.region)}路线">${side(i - 1, '‹ 上一站', 'rs-prev')}<p><b>${i + 1}</b> / ${route.stops.length}<small>${esc(route.region)}路线</small></p>${side(i + 1, '下一站 ›', 'rs-next')}</nav>`;
}
function renderRoutes() {
  const requested = ROUTES.filter((r) => state.region.has(r.region));
  const list = requested.filter((r) => r.stops.every((id) => results.has(id)));
  $<HTMLElement>('#routes-note').hidden = requested.length === list.length;
  if (!list.length && !activeRoutes.length) routeStop = null;
  if (routesEl.hidden === !list.length && list.length === activeRoutes.length && list.every((r, i) => activeRoutes[i] === r)) return;
  activeRoutes = list;
  if (routeStop && !routeAt(routeStop)) {
    routeStop = null;
    if (!selected) { stand.pick(null); view.setSelected(null); syncRegions(); }
  }
  if (selected) {
    card.querySelector('.route-step')?.remove();
    (card.querySelector('.card-sub') ?? card.querySelector('h2'))?.insertAdjacentHTML('afterend', routeStepper(selected));
  }
  view.setRoutes(routeLines());
  routeNo.clear();
  for (const r of list) r.stops.forEach((id, i) => routeNo.set(id, i + 1));
  routesEl.hidden = !list.length;
  routesEl.innerHTML = list
    .map((r) => {
      const stops = r.stops.map((id) => byId.get(id)!);
      const legs = stops.slice(1).map((u, i) => kmBetween(stops[i], u));
      const total = legs.reduce((a, b) => a + b, 0);
      return `<article class="route" data-region="${esc(r.region)}">
        <div class="rt-heading">
        <h4>${esc(r.region)}路线 · ${esc(r.title)}<span class="tag">本项目建议</span></h4>
        <p class="route-sum">${stops.length} 处，直线距离合计约 ${Math.round(total)} 公里</p>
        <div class="route-preview" hidden>
          <div class="rt-info" aria-live="polite" aria-atomic="true"></div>
          <nav aria-label="${esc(r.region)}路线浏览">
            <button type="button" class="rt-prev">‹ 上一站</button>
            <button type="button" class="rt-all">看全线</button>
            <button type="button" class="rt-next">下一站 ›</button>
          </nav>
        </div>
        </div>
        <ol class="route-stops">${stops
          .map(
            (u, i) =>
              `${i ? `<li class="leg" aria-hidden="true">${kmText(legs[i - 1])}</li>` : ''}<li class="stop"><button type="button" data-goto="${esc(u.id)}"><b>${i + 1}</b>${esc(pageName.get(u.id) ?? shortName(u.name))}</button><span class="badge">${esc(rankLabel(u))}</span></li>`,
          )
          .join('')}</ol>
        <p class="route-why">${esc(r.reason)}</p>
      </article>`;
    })
    .join('');
  if (list.length)
    routesEl.insertAdjacentHTML(
      'beforeend',
      '<p class="how">距离按点位坐标算（Wikidata，未逐一核实），是直线距离，不是开车的里程。开放时间、门票、交通没有可靠出处，这里不写，出发前请向景区或当地文旅部门确认。</p>',
    );
  paintRoute();
}

// Motion Prompt #068 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#068
// 朱砂线只标站序，浏览不等于“去过”。预览沿用地图镜头和落点，不加载名片里的模型。
function routePage(id: string) {
  const page = BUILDING_PAGES[id];
  const at = routeAt(id);
  return page && at ? page + '&route=' + encodeURIComponent(at.route.region) : page;
}

function paintRoute() {
  const at = routeStop && routeAt(routeStop);
  for (const article of routesEl.querySelectorAll<HTMLElement>('article')) {
    const preview = article.querySelector<HTMLElement>('.route-preview')!;
    const buttons = [...article.querySelectorAll<HTMLButtonElement>('[data-goto]')];
    const current = at && at.route.region === article.dataset.region ? at.i : -1;
    preview.hidden = current < 0;
    const list = article.querySelector<HTMLElement>('.route-stops')!;
    list.style.setProperty('--rt-fraction', String(Math.max(current, 0) / Math.max(1, buttons.length - 1)));
    buttons.forEach((b, i) => {
      if (i === current) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
      b.classList.toggle('rt-before', i < current);
    });
    if (current < 0 || !routeStop) continue;
    const unit = byId.get(routeStop)!;
    const info = preview.querySelector<HTMLElement>('.rt-info')!;
    const photo = coverOf(routeStop);
    const page = routePage(routeStop);
    const name = pageName.get(routeStop) ?? shortName(unit.name);
    const pic = photo ? `<img alt="" src="${esc(photo.small)}" style="object-position:${focusPos(photo.photo.focus?.banner)}">` : '';
    info.innerHTML = `${pic}<div><small>${esc(unit.region)} · 第 ${current + 1} / ${buttons.length} 站</small>
      <strong>${esc(name)}</strong><small>${esc(eraText(unit))} · ${esc(unit.record.county)}</small></div>
      <div class="rt-links"><button type="button" class="rt-card">看名片</button>
      ${page ? `<a class="rt-open" href="${esc(page)}">读建筑 →</a>` : ''}</div>`;
    if (!STILL_MOTION) info.animate([{ opacity: .66, translate: '0 4px' }, { opacity: 1, translate: 'none' }], { duration: 210, easing: 'ease-out' });
    preview.querySelector<HTMLButtonElement>('.rt-prev')!.disabled = current === 0;
    preview.querySelector<HTMLButtonElement>('.rt-next')!.disabled = current === buttons.length - 1;
  }
}

function aimRoute() {
  if (!routeStop || selected || !routeAt(routeStop)) return;
  stand.pick(routeStop);
  view.setSelected(routeStop, true);
  view.focusUnit?.(byId.get(routeStop)!);
  labelsVersion = -1;
}

function revealRoute(instant = false) {
  const row = routesEl.querySelector<HTMLElement>('[aria-current="step"]');
  if (!row || !row.offsetWidth) return;
  const article = row.closest('article')!;
  const bar = $<HTMLElement>('.side-tabs');
  const phone = SHEET_MQ.matches;
  const box = panelEl.getBoundingClientRect();
  const top = (phone ? 0 : box.top) + parseFloat(getComputedStyle(bar).top) + bar.offsetHeight + (phone ? 8 : 28);
  const bottom = (phone ? innerHeight : box.bottom) - 20;
  const start = article.getBoundingClientRect().top;
  const end = row.getBoundingClientRect().bottom;
  // 导览条贴住页签下方，连续点下一站时只移动站点，不移动按钮。
  const adjust = instant || start < top || end > bottom ? Math.max(start - top, end - bottom) : 0;
  if (adjust) (phone ? window : panelEl).scrollBy({ top: adjust, behavior: instant || STILL_MOTION ? 'instant' : 'smooth' });
}

function visitStop(id: string | null, keyboard = false) {
  const previous = routeStop;
  routeStop = id;
  stopPlay();
  peek.show();
  paintRoute();
  writeUrl();
  if (!id) {
    stand.pick(null);
    view.setSelected(null);
    syncRegions();
    const from = routesEl.querySelector<HTMLButtonElement>(`[data-goto="${previous}"]`);
    from?.focus({ preventScroll: true });
    toRoutes(!STILL_MOTION);
    return;
  }
  aimRoute();
  if (keyboard || (document.activeElement === document.body && matchMedia('(hover: hover)').matches))
    routesEl.querySelector<HTMLElement>('[aria-current="step"]')?.focus({preventScroll:true});
  revealRoute();
}
routesEl.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  if (b.dataset.goto) { visitStop(b.dataset.goto); return; }
  if (!routeStop) return;
  const at = routeAt(routeStop);
  if (!at) return;
  if (b.matches('.rt-card')) select(routeStop);
  else if (b.matches('.rt-all')) visitStop(null);
  else if (b.matches('.rt-prev,.rt-next')) visitStop(at.route.stops[at.i + (b.matches('.rt-prev') ? -1 : 1)]);
});
routesEl.addEventListener('keydown', (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === 'Escape' && routeStop) { e.preventDefault(); visitStop(null); return; }
  const b = (e.target as Element).closest<HTMLButtonElement>('[data-goto]');
  const at = routeAt(b?.dataset.goto ?? routeStop ?? '');
  if (!at) return;
  const key = e.key;
  const next = key === 'ArrowLeft' || key === 'ArrowUp' ? at.i - 1
    : key === 'ArrowRight' || key === 'ArrowDown' ? at.i + 1
    : key === 'Home' ? 0 : key === 'End' ? at.route.stops.length - 1 : undefined;
  if (next === undefined) return;
  e.preventDefault();
  if (at.route.stops[next]) visitStop(at.route.stops[next], true);
});
routesEl.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || selected || routeStop) return;
  const row = (e.target as Element).closest<HTMLElement>('[data-goto]');
  if (row) peek.show(byId.get(row.dataset.goto!), undefined, false, row);
  else peek.leave(routesEl);
});
routesEl.addEventListener('pointerleave', () => peek.leave(routesEl));
chips('#f-rank', 'rank', RANK_GROUPS);
const eraChips = chips('#f-era', 'era', ERA_GROUPS);
chips('#f-cat', 'cat', CATEGORIES);
const formChips = chips('#f-form', 'form', FORMS);
const highlightChips = chips('#f-hl', 'hl', HIGHLIGHTS);
const markSection = $<HTMLElement>('#mark-filter');
const markHint = $<HTMLElement>('#mark-hint');
const markChips = chips('#f-marks', 'mark', ['want', 'been'] as const, (v) => MARK_LABELS[v]);
let marked = allMarks();
function refreshMarkFilter() {
  marked = allMarks();
  markSection.hidden = !marksAvailable();
  const empty = !units.some((u) => marked[u.id]);
  markHint.hidden = !empty;
  if (empty || markSection.hidden) state.mark.clear();
  for (const { button } of markChips) button.hidden = empty;
}

const results = new Map<string, Unit>();
const focused = new Map<string, Hall>();
const matched = new Map<string, Hall[]>();
function matches(u: Unit, f: Filters) {
  return matchingHalls(u, f, marked[u.id], activeHits);
}
/** 拖到最右端（1912）才算进民国以后的 */
function isLit(u: Unit) {
  // 播到一个朝代停住时，这一批按次序一处处亮
  const i = hold?.order.get(u.id);
  if (i !== undefined) return i < hold!.lit;
  return u.litYear <= state.year || (state.year >= 1912 && !hold);
}

// ---------- 时间轴 ----------
const TICKS: [string, number][] = [
  ['唐', 618],
  ['北宋', 960],
  ['金', 1115],
  ['元', 1271],
  ['明', 1368],
  ['清', 1644],
  ['民国', 1912],
];
const yearSlider = $<HTMLInputElement>('#year');
const yearName = $<HTMLOutputElement>('#year-name');
const MIN = Number(yearSlider.min);
const MAX = Number(yearSlider.max);
{
  const y = Number(query0.get('year'));
  if (query0.has('year') && Number.isInteger(y) && y >= MIN && y < MAX) {
    state.year = y;
    yearSlider.value = String(y);
  }
}
const ticksEl = $<HTMLElement>('#era-ticks');
for (const [name, y] of TICKS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.style.left = `${((y - MIN) / (MAX - MIN)) * 100}%`;
  b.addEventListener('click', () => {
    dropPlay();
    setYear(y);
    if (y < MAX) showMap();
  });
  ticksEl.append(b);
}
function eraOfYear(y: number) {
  if (y >= 1912) return '全部（含民国以后）';
  let name = '唐以前';
  for (const [n, start] of TICKS) if (y >= start) name = n;
  if (y >= 907 && y < 960) name = '五代';
  // 辽（916–1125）和五代、北宋并立；金灭北宋（1127）以后是南宋、金，1234 年金亡，到 1271 年定国号为元以前是南宋、蒙古
  if (y >= 916 && y < 1115) name = y >= 960 ? '北宋、辽' : '五代、辽';
  if (name === '金') name = y < 1125 ? '北宋、辽、金' : y < 1127 ? '北宋、金' : y < 1234 ? '南宋、金' : '南宋、蒙古';
  return `${y} 年 · ${name}`;
}
function setYear(y: number) {
  state.year = y;
  yearSlider.value = String(y);
  updateYear();
}
yearSlider.addEventListener('input', () => {
  dropPlay();
  setYear(Number(yearSlider.value));
});

// ---------- 播放：按朝代走（排法见 play.ts） ----------
let playing: number | null = null;
/** 播到第几毫秒；暂停时留着，好接着播。自己拖了年份就清掉，按年份另算 */
let playAt: number | null = null;
let plan: PlayStep[] = [];
let planKey = '';
/** 正停在一个朝代上，这一批亮到第几处 */
let hold: { order: Map<string, number>; lit: number } | null = null;
let holdStep: PlayStep | null = null;
/** 播完了：地图上写各朝代留下多少处，直到读者做别的 */
let finale = false;
const playBtn = $<HTMLButtonElement>('#play');
const playTitle = playBtn.querySelector('b')!;
const playNote = playBtn.querySelector('small')!;
const PLAY_NOTE = playNote.textContent!;
const hud = $<HTMLElement>('#time-hud');
const hudYear = hud.querySelector<HTMLElement>('.th-year b')!;
const hudEra = hud.querySelector<HTMLElement>('.th-era')!;
const hudNote = hud.querySelector<HTMLElement>('.th-note')!;
const hudSum = hud.querySelector<HTMLElement>('.th-sum')!;
const hudPlay = hud.querySelector<HTMLButtonElement>('.th-play')!;
const hudRange = hud.querySelector<HTMLInputElement>('input')!;

/** 旗舰亮起时写的话：据以定年的是哪座殿，就写哪座殿（善化寺是普贤阁，不是大雄宝殿） */
function flagLine(u: Unit) {
  if (rankOf(u) !== 'S') return undefined;
  const h = focused.get(u.id);
  const b = (u.curated?.buildings ?? []).filter((x) => x.year && (!h || h.id === x.id)).sort((x, y) => x.year!.value - y.year!.value)[0];
  if (!b) return undefined;
  const name = shortName(u.name);
  return `${b.year!.label.replace(/（.*?）.*$/, '')}　${name.endsWith(b.name) ? name : `${name} ${b.name}`}`;
}
let revision = 0;
const filterKey = () => String(revision);
function makePlan() {
  planKey = filterKey();
  plan = buildPlan([...results.values()].filter((u) => u.location), 618, MAX, flagLine);
}
/** 手机上地图和控制条都要在屏幕里：滚到地图露全 */
function showMap() {
  if (!SHEET_MQ.matches) return;
  const r = wrap.getBoundingClientRect();
  const over = r.bottom + hud.offsetHeight + 12 - innerHeight;
  // 顶上有余地就连页头一起露着，没有就让地图顶到屏幕上沿
  const y = Math.min(window.scrollY + r.top, Math.max(0, window.scrollY + over));
  window.scrollTo({ top: y, behavior: STILL_MOTION ? 'auto' : 'smooth' });
  // 屏幕矮，控制条还是盖住了地图底边：署名和图例往上让
  const under = r.bottom - (y - window.scrollY) - (innerHeight - hud.offsetHeight);
  wrap.style.setProperty('--hud-cover', `${Math.max(0, Math.round(under))}px`);
}
function stopPlay() {
  if (playing !== null) cancelAnimationFrame(playing);
  playing = null;
}
/** 停下但不动年份；接着点就从这里往后播 */
function pausePlay() {
  if (playing === null) return;
  stopPlay();
  updateYear();
}
/** 自己拖、点年份：不再是播放的进度 */
function dropPlay() {
  stopPlay();
  playAt = null;
  hold = null;
  holdStep = null;
  finale = false;
}
/** 收起地图上的年代，回到全部亮着 */
function closeTime() {
  dropPlay();
  setYear(MAX);
}
function startPlay() {
  if (selected) select(null);
  finale = false;
  if (!plan.length || planKey !== filterKey()) {
    makePlan();
    playAt = null;
  }
  if (playAt === null) playAt = state.year < MAX ? planSeek(plan, state.year) : 0;
  let last = performance.now();
  const step = (t: number) => {
    if (planKey !== filterKey()) {
      // 播着改了筛选：重排，从这一年接着走
      makePlan();
      playAt = planSeek(plan, state.year);
    }
    // 切到别的标签页再回来，不一下子跳过去
    playAt = playAt! + Math.min(100, Math.max(0, t - last));
    last = t;
    const now = planAt(plan, playAt);
    if (!now) {
      dropPlay();
      finale = true;
      setYear(MAX);
      return showMap();
    }
    const holdIds = holdStep?.ids;
    holdStep = now.step.kind === 'run' ? null : now.step;
    if (!now.step.ids) hold = null;
    else {
      if (!hold || holdIds !== now.step.ids) hold = { order: new Map(now.step.ids.map((id, i) => [id, i])), lit: 0 };
      hold.lit = now.lit;
    }
    playing = requestAnimationFrame(step);
    setYear(now.year);
  };
  playing = requestAnimationFrame(step);
  updateTime();
  showMap();
}
const togglePlay = () => (playing !== null ? pausePlay() : startPlay());
playBtn.addEventListener('click', togglePlay);
hudPlay.addEventListener('click', togglePlay);
hud.querySelector('.th-close')!.addEventListener('click', closeTime);
hudRange.addEventListener('input', () => {
  dropPlay();
  setYear(Number(hudRange.value));
});
// 手机上时间轴在地图下面：拖完松手，把地图滚回来，接着用底下那条拖
yearSlider.addEventListener('change', () => state.year < MAX && showMap());

/** 地图上的年代、播放按钮的字 */
let litNow = 0;
function updateTime(lit = litNow) {
  litNow = lit;
  const on = playing !== null;
  const mid = state.year < MAX || hold !== null;
  playTitle.textContent = on ? '暂停' : mid ? '接着播放' : '从唐开始播放';
  playNote.textContent = !on && mid ? `从 ${state.year} 年往后；点刻度“唐”从头来` : PLAY_NOTE;
  playBtn.setAttribute('aria-pressed', String(on));
  if (on || (mid && playAt !== null)) playBtn.style.setProperty('--k', String(Math.min(1, (playAt ?? 0) / planLength(plan))));
  else playBtn.style.removeProperty('--k');

  hud.hidden = !!cover?.shown || !!selected || !(on || mid || finale);
  wrap.classList.toggle('has-time', !hud.hidden);
  if (hud.hidden) {
    wrap.style.removeProperty('--hud-cover');
    return;
  }
  hud.classList.toggle('playing', on);
  hud.classList.toggle('finale', finale);
  hudPlay.setAttribute('aria-pressed', String(on));
  hudPlay.setAttribute('aria-label', on ? '暂停' : '接着播放');
  hudRange.value = String(state.year);
  hudRange.setAttribute('aria-valuetext', yearName.value);
  hudYear.textContent = String(state.year);
  hudEra.textContent = state.year >= MAX ? '民国' : eraOfYear(state.year).split(' · ')[1];
  const lines = holdStep?.lines ?? [`亮着 ${lit} 处`];
  const html = lines.map((l) => `<span>${esc(l)}</span>`).join('');
  if (hudNote.innerHTML !== html) hudNote.innerHTML = html;
  hudSum.hidden = !finale;
  if (finale && !hudSum.dataset.key?.startsWith(filterKey() + '#')) {
    hudSum.dataset.key = filterKey() + '#';
    const list = [...results.values()];
    const rows = ERA_GROUPS.map((g) => [g, list.filter((u) => u.era.group === g).length] as const);
    const top = Math.max(1, ...rows.map((r) => r[1]));
    hudSum.innerHTML = `<h3>留到今天的，各时代有多少处</h3>
      <ol>${rows.map(([g, n]) => `<li><b>${n}</b><i style="height:${Math.round((n / top) * 80)}px"></i><span>${g}</span></li>`).join('')}</ol>
      <p>${focused.size ? '按筛中的单体或名录年代' : '按名录里最早的遗存算'}，共 ${list.length} 条</p>
      <a href="./topic.html">从唐到清：殿顶怎么变 →</a>`;
  }
}

// ---------- 首页封面（src/map/cover.ts） ----------
// 直接打开首页时先上封面；地形读好后由 createTerrainView 的回调调 cover.ready 放开场
const cover = wantCover()
  ? createCover({
      main: $<HTMLElement>('#map-main'), wrap, setYear, maxYear: MAX, eraOfYear, onLayout: (ms) => fitInsets(ms),
      onPick: select,
      onReturn() {
        // 回到首页时销掉旧名片；再次点同一座也能重新定位，普通进入不会残留上次的选中。
        if (!selected) return;
        cardBack = null;
        cardFrom = null;
        select(null);
      },
      landing: (id) => stand.landing(id),
      onLand: (id) => stand.land(id),
      featured: located.filter((u) => rankOf(u) !== 'B').map((u) => u.id),
      info: (id) => {
        const u = byId.get(id);
        const r = u && rankOf(u);
        if (!u || !r || r === 'B') return null;
        return { name: pageName.get(u.id) ?? shortName(u.name), era: eraText(u), rank: r === 'A' ? 'A' : 'S', region: u.region };
      },
    })
  : null;
if (!cover) wrap.querySelector('.cover')?.remove();
document.documentElement.classList.remove('cover-boot');

// ---------- 更新 ----------
function pointStates() {
  return new Map<string, PointState>(located.map((u) => [u.id, { shown: results.has(u.id), lit: isLit(results.get(u.id) ?? u) }]));
}
const countEl = $<HTMLElement>('#count');
const listSection = $<HTMLElement>('#list-section');
const listEl = $<HTMLOListElement>('#list');
let filtered = false;
function updateYear() {
  syncUrl();
  yearName.value = eraOfYear(state.year);
  yearSlider.setAttribute('aria-valuetext', yearName.value);
  const states = pointStates();
  let shown = 0;
  let lit = 0;
  for (const st of states.values()) {
    if (st.shown) shown++;
    if (st.shown && st.lit) lit++;
  }
  view.setPoints(states);
  lastStates = states;
  labelsVersion = -1;
  // 点筛选时读屏报一声还剩多少处；播放、拖时间轴时数字一直在变，不报
  countEl.setAttribute('aria-live', playing !== null || document.activeElement === yearSlider ? 'off' : 'polite');
  countEl.textContent = filtered
    ? !results.size
      ? '没有同时符合这些条件的，去掉一个试试'
      : [`筛出 ${results.size} 处`, shown < results.size ? `${shown} 处在图上` : '', state.year < MAX ? `${lit} 处在这个年份已经亮起` : ''].filter(Boolean).join('，')
    : `名录 ${units.length} 条（${units.length - MERGED} 处国保，另 ${MERGED} 项合并单列），${located.length} 条标在图上，现在亮着 ${lit} 处`;
  countEl.title = filtered ? '' : COUNT_NOTE;

  updateTime(lit);
}

// 仅条件或标记变化时重算结果。播放和拖动共用缓存，不重建列表、路线和筛选按钮。
function update() {
  peek.show();
  revision++;
  focused.clear();
  matched.clear();
  results.clear();
  filtered = !!activeQuery || Object.values(state).some((v) => v instanceof Set && v.size);
  for (const u of units) {
    const halls = matches(u, state);
    if (!halls) continue;
    if (halls.length) matched.set(u.id, halls);
    const h = halls[0];
    if (h) focused.set(u.id, h);
    results.set(u.id, h ? {
      ...u, litYear: h.year ?? u.era.year, era: { ...u.era, group: hallGroup(h, u.record.era) ?? u.era.group },
    } : u);
  }
  for (const facet of facets) facet.refresh();
  renderRoutes();
  updateYear();
  const list = activeHits
    ? [...activeHits.keys()].filter((id) => results.has(id)).map((id) => results.get(id)!)
    : filtered ? [...results.values()].sort((a, b) => a.litYear - b.litYear) : [];
  const directory = $<HTMLAnchorElement>('#directory-link');
  const pages = catalog.filter((b) => results.has(b.unitId)).length;
  directory.hidden = !filtered || !pages;
  directory.textContent = `看 ${pages} 处建筑页 →`;
  // 搜索时在探索页先列结果。切到筛选或年代页时，仍然先露出当前控件。
  positionResults();
  listSection.hidden = !list.length;
  $<HTMLElement>('#list-title').textContent = activeQuery ? `搜索结果 · ${list.length} 处，按相关度排列` : `筛出的单位（按年代先后，${list.length} 处）`;
  listEl.scrollTop = 0;
  listEl.replaceChildren(
    ...list.map((u) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      const hall = focused.get(u.id);
      const name = hall && !u.name.includes(hall.name) ? shortName(u.name) + '·' + hall.name : u.name;
      const desc = hall ? hall.era || '名录作“' + u.record.era + '”' : eraText(u);
      const evidence = matchText(u, matched.get(u.id), activeQuery);
      b.innerHTML = `<span class="nm">${mark(name, activeQuery)}${evidence ? `<small>${mark(evidence, activeQuery)}</small>` : ''}</span><span class="meta">${mark(desc, activeQuery)} · ${mark(activeQuery.includes(u.record.prefecture.slice(0, 2)) ? u.record.prefecture + u.record.county : u.record.county, activeQuery)}${u.curated?.locationNote ? ' · 点位待核' : u.location ? '' : ' · 暂无坐标'}</span>`;
      if (!u.location) b.title = '暂无坐标，图上没有这一处';
      b.dataset.unit = u.id;
      b.addEventListener('click', () => openResult(u));
      li.append(b);
      return li;
    }),
  );
  refreshTabs?.();
  writeUrl();
}
function positionResults() {
  const explore = $<HTMLElement>('#pane-explore');
  const first = !!activeQuery && !explore.hidden;
  if (first) explore.before(listSection);
  else $<HTMLElement>('#filters .sources').before(listSection);
  for (const el of explore.querySelectorAll<HTMLElement>('#side-featured, #side-clues')) el.hidden = !!activeQuery;
}
let refreshTabs: (() => void) | null = null;

// ---------- 名片 ----------
const card = $<HTMLElement>('#card');
card.addEventListener('click', (event) => {
  const choice = (event.target as Element).closest<HTMLButtonElement>('[data-hall]');
  if (choice && selected) {
    if (choice.getAttribute('aria-pressed') !== 'true') select(selected, choice.dataset.hall);
    card.querySelector<HTMLElement>('[data-hall][aria-pressed="true"]')?.focus({ preventScroll: true });
    return;
  }
  const b = (event.target as Element).closest<HTMLButtonElement>('[data-step-to]');
  if (!b) return;
  const same = b.className;
  select(b.dataset.stepTo!);
  (card.querySelector<HTMLElement>(`button.${same}`) ?? card.querySelector<HTMLElement>('.route-step button'))?.focus({ preventScroll: true });
});
let selected: string | null = null;
let refreshCardMarks: (() => void) | undefined;
// 手机上名片是贴底面板（2026-12-16，外部评估 10.1，src/map/sheet.ts）；换档时地图让出被盖住的那一截
const sheet = createSheet(card, (ms) => fitInsets(ms), () => select(null));
SHEET_MQ.addEventListener('change', () => {
  if (!selected) return;
  if (SHEET_MQ.matches) {
    sheet.attach();
    sheet.open();
  } else sheet.close();
});
// 面板开着时页面滚动，地图露出来的那一段跟着变：停下来再让一次
let sheetScroll = 0;
window.addEventListener(
  'scroll',
  () => {
    if (!sheet.state()) return;
    clearTimeout(sheetScroll);
    sheetScroll = window.setTimeout(() => fitInsets(300), 160);
  },
  { passive: true },
);

// 名片里的出处：正文只放角标，名片底部“出处”里列全。
// 类型只标例外（民间传说等），史料记载是常态，不打标签。
// 出处全文约 50 KB，首屏用不到：第一次打开名片时才读，读到之前先空着位置，读到了补上。
let sources: Record<string, Source> | null = null;
let sourcesLoading: Promise<void> | null = null;
const loadSources = () =>
  (sourcesLoading ??= import('../sources').then(
    (m) => void (sources = m.sources),
    (e) => {
      sourcesLoading = null; // 断网没读到的，下次打开名片再试
      throw e;
    },
  ));
/** 把名片里空着的出处补上 */
function fillSources() {
  const holes = () => card.querySelectorAll<HTMLElement>('[data-src]');
  if (!holes().length) return;
  loadSources().then(
    () => holes().forEach((el) => (el.outerHTML = srcTitle(el.dataset.src!))),
    () => holes().forEach((el) => (el.textContent = '出处没读到，联网后重新打开这张名片')),
  );
}
const srcTitle = (id: string) => {
  if (!sources) return `<span data-src="${esc(id)}">正在读出处…</span>`;
  const s = sources[id];
  const title = s.author ? `${s.author}《${s.title}》` : `《${s.title}》`;
  return s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(title)}</a>` : esc(title);
};
const factMeta = (f: Fact) =>
  `<span class="fact-meta">${f.kind ? `<span class="kind">${esc(f.kind)}</span>` : ''}${f.src.map(srcTitle).join('；')}${f.check ? `<span class="check">${esc(f.check)}</span>` : ''}</span>`;
/** 一张名片里用到的出处按出现顺序编号；ref 给一条事实出角标，block 是底部的出处列表 */
function citer() {
  const list: string[] = [];
  const checks: string[] = [];
  const ref = (f: Fact | undefined, label: string) => {
    if (!f) return '';
    const ns = f.src.map((s) => {
      if (!list.includes(s)) list.push(s);
      return list.indexOf(s) + 1;
    });
    if (f.check) checks.push(`${label}：${f.check}`);
    const tag = f.kind && f.kind !== '史料记载' ? `<span class="kind-x">${esc(f.kind)}</span>` : '';
    return `${tag}<sup class="ref"><a href="#card-src" data-ref title="看出处">${ns.join(',')}</a></sup>`;
  };
  const block = () =>
    list.length
      ? `<details class="fold" id="card-src"><summary>出处（${list.length}）</summary><ol class="src-list">${list.map((s) => `<li>${srcTitle(s)}</li>`).join('')}</ol>${
          checks.length ? `<p class="src-check">待核：${checks.map(esc).join('；')}</p>` : ''
        }</details>`
      : '';
  return { ref, block };
}
/** 几条事实合成一条（单体的年代、形制、看点），出处取并集 */
const merge = (facts: (Fact | undefined)[]): Fact | undefined => {
  const fs = facts.filter((x): x is Fact => !!x);
  if (!fs.length) return undefined;
  return {
    src: [...new Set(fs.flatMap((x) => x.src))],
    kind: fs.find((x) => x.kind && x.kind !== '史料记载')?.kind ?? fs[0].kind,
    check: fs.map((x) => x.check).filter(Boolean).join('；') || undefined,
  };
};

// 写了建筑页的单位、按测绘尺寸建了模型的单位（值是 data/models/ 下的模型名，页面是同名 html）
// 有建筑页的单位 → 建筑页地址。目录由 scripts/catalog.mjs 从 data/buildings/*.json 收出来，新做的建筑页自动登记
const BUILDING_PAGES: Record<string, string> = Object.fromEntries(catalog.map((b) => [b.unitId, `./building.html?id=${b.id}`]));
const MODEL_PAGES: Record<string, string> = { '1-0079-3-032': 'nanchan', '1-0080-3-033': 'foguang', '1-0085-3-038': 'shengmudian', '1-0071-3-024': 'muta', '1-0091-3-044': 'bojia', '1-0088-3-041': 'shanhuadian', '1-0093-3-046': 'sanqing', '5-0224-3-030': 'jiwang' };
/** 名片里 3D 的说明：精度不是“依据图纸复原”的，或者模型只是单位里的一座殿，在这里写 */
const MODEL_CAPTION: Record<string, [string, string]> = {
  huayandian: ['示意', '上寺大雄宝殿。正脊高度按照片推测，与周乾记载有出入，待测绘剖面核对。'],
  bojia: ['示意', '下寺薄伽教藏殿：柱网、柱高、斗拱、屋面坡度按实测数字，平棋以上梁架、出檐、壁藏是推测，塑像没有做（上寺大雄宝殿的模型在建筑页）'],
  shanhuadian: ['示意', '大雄宝殿：没找到测绘数字，只按材广、椽架和《营造法式》推测，只能看个大概；另外三座殿没有做'],
  sanqing: ['示意', '三清殿：总尺寸、柱高、斗拱、举折按 1963 年的数字，各间开间、出檐、翼角是和正面照片叠合后估的，内柱位置是推测；其他殿没有做'],
  jiwang: ['示意', '大殿：面阔、进深、斗拱按测绘论文，梁架按论文的“前后乳栿用四柱”（省文物局说有一列中柱，两说待核），柱高、举高、出檐是推测'],
};

/** 示意殿堂的参数换成屋顶变形器的网址，进去就摆好这个形制和年代 */
/** 年代：一般照录名录；单体的有据年代比名录年代还早、朝代也不同时（如稷王庙名录作“金”，题记是北宋），先写单体年代，再注名录原文 */
function eraText(u: Unit): string {
  const r = u.record;
  const b = (u.curated?.buildings ?? []).filter((x) => x.year).sort((x, y) => x.year!.value - y.year!.value)[0];
  if (!b?.year || b.year.value >= u.era.year) return r.era;
  const name = parseEra(b.year.label).name;
  if (!name || r.era.includes(name)) return r.era;
  return `${name}（名录作“${r.era}”）`;
}


/** 已整理（S、A 级）的单位，未整理单位的名片里推荐顺路去看 */
const curatedUnits = units.filter((u) => u.location && (u.curated?.tier || u.curated?.suggested));
const NEAR_KM = 60;

/** 还没写名片三句话的单位：名录信息摆在最上面，再推荐附近已经整理过的 */
function bareCard(u: Unit): string {
  const r = u.record;
  let near = nearby(u, curatedUnits, 3, NEAR_KM);
  let nearTitle = `${NEAR_KM} 公里内已整理的`;
  let nearSub = '可以顺路去看';
  if (!near.length && u.location) {
    // 附近没有，就推荐同片区的 S 级（最近的两处），免得硬凑一个很远的“附近”
    near = nearby(u, curatedUnits.filter((x) => x.region === u.region && rankOf(x) === 'S'), 2);
    nearTitle = `${u.region}的旗舰`;
    nearSub = `${NEAR_KM} 公里内没有已整理的，这是同片区里最近的`;
  }
  const rec = `<dl class="bare-rec">
      <div><dt>批次</dt><dd>第${'一二三四五六七八'[r.batch - 1]}批<small>${BATCH_DATES[r.batch]}公布</small></dd></div>
      <div><dt>年代</dt><dd>${esc(r.era)}</dd></div>
      <div><dt>类别</dt><dd>${esc(r.category)}</dd></div>
      <div><dt>所在地</dt><dd>${esc(r.prefecture)}${esc(r.county)}</dd></div>
    </dl>`;
  const pick = near.length
    ? `<div class="bare-near"><h4>${esc(nearTitle)}<small>${esc(nearSub)}</small></h4><ul>${near
        .map(({ u: x, km }) => {
          const page = BUILDING_PAGES[x.id];
          return `<li><button type="button" data-goto="${esc(x.id)}">${esc(shortName(x.name))}</button><span class="badge${x.curated?.tier ? '' : ' soft'}">${esc(rankLabel(x))}</span><span class="km">${km.toFixed(0)} 公里</span>${
            page ? `<a href="${page}">建筑页&nbsp;→</a>` : ''
          }</li>`;
        })
        .join('')}</ul><p class="bare-note">直线距离，按 Wikidata 坐标算，不是路程。</p></div>`
    : '';
  return rec + pick;
}

/** 筛选、年份写进网址的查询串（参数名见 URL_KEYS）。拖时间轴、播放时一直在变，停下 300 毫秒再写；
 *  用 replaceState，不添浏览记录；封面上不写（封面开场也在拨年份）。只剩空的时候补上 ?map，免得刷新回到封面 */
let urlTimer = 0;
function syncUrl() {
  clearTimeout(urlTimer);
  urlTimer = window.setTimeout(writeUrl, 300);
}
function writeUrl() {
  if (cover?.shown) return;
  const q = new URLSearchParams(location.search);
  writeFilters(q, state, activeQuery);
  if (routeStop && routeAt(routeStop)) q.set('stop', routeStop);
  else q.delete('stop');
  if (state.year < MAX) q.set('year', String(state.year));
  else q.delete('year');
  linkDirectory(q);
  if (![...q.keys()].some((k) => k !== 'cover' && k !== 'idle' && k !== 'pace' && k !== 'detail')) q.set('map', ''); // pace：开场节奏样片的旧地址；detail：封面细节样片
  // 不带值的参数（map）照原样写成 ?map，中文照原样（浏览器地址栏里也读得懂），逗号不转义
  const search = [...q].map(([k, v]) => (v ? `${k}=${encodeURIComponent(v).replace(/%2C/g, ',')}` : k)).join('&');
  const url = new URL(location.href);
  url.search = search ? '?' + search : '';
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

function linkDirectory(q: URLSearchParams) {
  const href = crossLink(false, q);
  for (const link of document.querySelectorAll<HTMLAnchorElement>('#directory-link, a[href^="./buildings.html"]')) {
    link.setAttribute('href', href);
    link.dataset.discovery = '';
    if (link.classList.contains('nav-all')) link.textContent = filtered ? '在建筑目录查看当前条件 →' : `全部 ${catalog.length} 座建筑页，按片区看 →`;
  }
}

/** 镜头和右栏滚到哪儿存进这条浏览记录（history.state，不进网址）：浏览器没留住整页（往返缓存）时，
 *  从建筑页后退回来照样摆回原处。离开页面、点链接前存一次 */
interface SavedMap {
  mode: '3d' | '2d';
  cam?: number[];
  scroll: number;
  listScroll?: number;
}
const savedMap = (history.state as { map?: SavedMap } | null)?.map;
function saveMap() {
  if (cover?.shown) return;
  writeUrl();
  // 首屏等待和暂时降级时，不能把占位的平面图写成读者主动选择的模式。
  const mode = terrainView ? (view === svgView ? '2d' : '3d') : requestedMode ?? savedMap?.mode ?? '3d';
  const cam = !terrainView && mode === '3d' ? (savedMap?.mode === '3d' ? savedMap.cam : undefined) : view.camState?.();
  const map: SavedMap = { mode, cam, scroll: panelEl.scrollTop, listScroll: listEl.scrollTop };
  history.replaceState({ ...(history.state ?? {}), map }, '');
}
addEventListener('pagehide', saveMap);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveMap();
});
document.addEventListener('click', (e) => {
  if ((e.target as Element).closest?.('a[href]')) saveMap();
}, true);
/** 摆回存下的镜头：立体地图读好后调（读不出来就在平面图上摆） */
let camRestored = false;
function restoreCam(mode: '3d' | '2d') {
  if (camRestored || cover?.shown || !savedMap?.cam || savedMap.mode !== mode) return;
  camRestored = true;
  if (mode === '2d' && view !== svgView) setMode('2d');
  view.setCamState?.(savedMap.cam);
  if (mode === '3d') setTilt(savedMap.cam[6] === 1);
  labelsVersion = -1;
}

/** 选中的单位写进网址的“#单位 id”，刷新、复制链接、从建筑页后退都能回到这张名片；
 *  用 replaceState，不为每次点选新添一条浏览记录。关掉名片时去掉，并补上 ?map，免得刷新回到封面。 */
function syncHash(id: string | null, hall?: string) {
  if (cover?.shown) return;
  const url = new URL(location.href);
  url.hash = id ?? '';
  if (hall) url.searchParams.set('hall', hall);
  else if (url.searchParams.has('hall')) url.searchParams.delete('hall');
  if (!id && !url.searchParams.has('map') && (!url.search || url.search === '?cover=a')) url.search = url.search ? '?map&cover=a' : '?map';
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

/** 打开名片时焦点在哪：关掉后还回去。搜索框不还，手机上会弹出键盘 */
let cardFrom: Element | null = null;
/** 打开名片前右栏滚到哪儿、镜头在哪儿：关掉时回去。中间换看别的（下一站、附近）不改 */
let cardBack: { scroll: number | null; view: MapView; cam?: number[] } | null = null;
/** 名片开着时读者自己动过地图：关掉时就不飞回去了 */
let camTouched = false;
const touchCam = () => (camTouched = true);
wrap.addEventListener('wheel', touchCam, { passive: true });
$<HTMLElement>('.map-tools').addEventListener('click', touchCam);
{
  let from: [number, number] | null = null;
  wrap.addEventListener('pointerdown', (e) => (from = [e.clientX, e.clientY]), true);
  wrap.addEventListener('pointermove', (e) => {
    if (from && e.buttons && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 8) touchCam();
  }, true);
}
function leaveCard(last: string) {
  const back = cardBack;
  cardBack = null;
  if (!back) return;
  if (back.scroll !== null) {
    if (SHEET_MQ.matches) window.scrollTo(0, back.scroll);
    else panelEl.scrollTop = back.scroll;
  }
  if (camTouched) return;
  if (back.cam && back.view === view) view.flyBack?.(back.cam);
  else if (routeAt(last)) syncRegions();
}
function select(id: string | null, requestedHall?: string) {
  peek.show();
  const last = selected;
  // 名片开着时地图上不写年代，关掉再写回来（等下面把 selected 换好）
  queueMicrotask(() => updateTime());
  const at = document.activeElement;
  // 手机上整页一起滚：从下面的列表点进来的才滚回去，点地图的本来就在地图上
  if (id && !selected && !cover?.shown && !cover?.picking)
    cardBack = {
      scroll: !SHEET_MQ.matches ? panelEl.scrollTop : $<HTMLElement>('#filters').contains(at) ? window.scrollY : null,
      view,
      cam: view.camState?.(),
    };
  if (id) {
    if (last !== id) camTouched = false;
    // 点开一座就先停下，关掉名片再接着播
    stopPlay();
    finale = false;
  }
  if (id && !selected && !card.contains(at)) cardFrom = at === qInput ? null : at;
  const back = !id && selected && (at === document.body || card.contains(at) || at === cardFrom) ? cardFrom : null;
  if (back instanceof HTMLElement) queueMicrotask(() => {
    if (!back.isConnected || selected) return;
    back.focus({ preventScroll: true });
    if (back.dataset.unit && !SHEET_MQ.matches) previewRow(back);
  });
  selected = id;
  const pageEntry = id ? catalog.find((b) => b.unitId === id) : undefined;
  const halls = id ? allHalls.get(id) ?? [] : [];
  const target = id && requestedHall !== 'unit' ? halls.find((h) => h.id === requestedHall) ?? focused.get(id) : undefined;
  const secondary = !!target && target.id !== pageEntry?.buildingId;
  const specific = !!target && (halls.length > 1 || secondary);
  const overview = id && requestedHall === 'unit' && halls.length > 1 && focused.has(id);
  syncHash(id, overview ? 'unit' : specific ? target.id : undefined);
  stand.pick(secondary ? null : id);
  stopPrefetch();
  if (last !== id) view.setSelected(id, !!cover?.picking);
  hover(null, 0, 0);
  labelsVersion = -1;
  if (!id) {
    card.hidden = true;
    sheet.close();
    refreshCardMarks = undefined;
    unmountTurntable();
    if (last) leaveCard(last);
    if (routeStop) {
      if (last && routeAt(last) && last !== routeStop) {
        routeStop = last;
        paintRoute();
        writeUrl();
        requestAnimationFrame(() => revealRoute(true));
      }
      aimRoute();
    }
    return;
  }
  const u = byId.get(id)!;
  const c = u.curated;
  const r = u.record;
  const cite = citer();
  const page = routePage(u.id);
  const detail = pageEntry?.halls.find((h) => h.id === target?.id);
  const model = secondary ? detail?.model : MODEL_PAGES[u.id];
  const hallId = target?.id ?? pageEntry?.buildingId;
  const hall = c?.buildings?.find((b) => b.id === hallId) ?? (c?.buildings?.length === 1 ? c.buildings[0] : undefined);
  const hallName = hall && !u.name.includes(hall.name) ? hall.name : '';
  const t3 = thumbFor(u, hallId);
  const photoHall = specific && halls.length > 1 ? target.name : '';
  const hasPhotos = galleryPhotos(u.id, photoHall).length > 0;
  const hits = matched.get(id) ?? [];
  const hallTabs = halls.length > 1 ? `<div class="hall-switch" role="group" aria-label="切换单体">
    <div class="chips">${[{ id: 'unit', name: '概览' }, ...halls].map((h) => {
      const match = hits.some((m) => m.id === h.id);
      return `<button type="button" class="chip" data-hall="${esc(h.id)}" aria-pressed="${(target?.id ?? 'unit') === h.id}">${match ? '<i aria-label="符合条件">●</i>' : ''}${esc(h.name)}</button>`;
    }).join('')}</div>
    ${hits.length ? `<small>● 符合条件的单体 ${hits.length} / ${halls.length}${target && !hits.some((h) => h.id === target.id) ? ' · 当前单体不在结果中' : ''}</small>` : ''}
  </div>` : '';
  // 有复原模型的嵌模型页的精简模式（同一套光照、阴影、地面）；其余用示意殿堂的转台
  const spin = !!model || !!t3;
  // 有复原模型的（S 级）名片顶上先放可以转的模型，照片在旁边的签里（2026-12-09“飞到这座”）
  const first3d = !!model;

  // ---- 图像区：实拍照片和 3D 共用一块，有两样时上面切换 ----
  const spinBlock = spin
    ? `<figure class="media-3d"${hasPhotos && !first3d ? ' hidden' : ''}>
        ${
          model
            ? `<div class="spin-box model-box loading"><div class="shape-wait" aria-hidden="true"><i style="-webkit-mask-image:url(./shapes/${model}.webp);mask-image:url(./shapes/${model}.webp)"></i><img class="mini-poster" src="./card-preview/${model}.webp" alt="" decoding="async"></div><span class="spin-hint">拖动旋转 · 捏合缩放</span><span class="spin-wait">正在读入模型…</span>
                <a class="spin-open" href="./${model}.html">拆开完整模型&nbsp;→</a></div>`
            : `<div class="spin-box"><canvas tabindex="0" aria-label="三维示意，拖动或按方向键转动，加减号缩放"></canvas>
                <span class="spin-hint">拖动旋转 · 捏合缩放</span><span class="spin-wait">正在生成…</span>
                <div class="spin-views" role="group" aria-label="视角">${Object.entries(SPIN_VIEWS)
                  .map(([k, v]) => `<button type="button" data-spin-view="${k}">${v.label}</button>`)
                  .join('')}</div></div>`
        }
        <figcaption>${
          model
            ? MODEL_CAPTION[model]
              ? `<span class="tag">${MODEL_CAPTION[model][0]}</span>${esc(MODEL_CAPTION[model][1])}${model === 'huayandian' ? cite.ref({ src: ['zhou-qian-2023'], kind: '史料记载' }, '正脊高度') : ''}`
              : '<span class="tag tag-model">依据图纸复原</span>按已发表的尺寸生成的模型，彩塑、残损没有做'
            : `<span class="tag">示意</span>${esc(t3!.caption)}。屋顶变形器按形制和年代摆的通用殿堂，不是这座建筑的模型`
        }</figcaption></figure>`
    : '';
  const media =
    hasPhotos || spin
      ? `<div class="media">${
          hasPhotos && spin
            ? `<div class="media-tabs" role="tablist" aria-label="看照片还是 3D"><button type="button" role="tab" data-tab="photo" aria-selected="${!first3d}">${icon('photo')}实拍照片</button><button type="button" role="tab" data-tab="3d" aria-selected="${first3d}">${icon('layers')}${model && !MODEL_CAPTION[model] ? '3D 复原' : '3D 示意'}</button></div>`
            : ''
        }<div class="card-media-stage">${hasPhotos ? `<div class="media-photo"${first3d ? ' hidden' : ''}>${galleryBlock(u.id, 0, photoHall)}</div>` : ''}${spinBlock}</div></div>`
      : '';

  // 第一屏（2026-12-13 按外部评估 4.4）：名字、代表单体、年代、地点 → 照片或 3D → 一句特点 → 深入了解 → 想去、去过、分享，
  // 三句话里另两句、出处、名录放在下面。“特点”只在上面出现一次，下面不重复
  const lead = specific && hall
    ? `<p class="card-lead"><span class="q">单体</span>${esc([hall.name, ...target.forms.map((f) => ['重檐', '塔'].includes(f) ? f : f + '顶'), ...target.highlights].join(' · '))}${cite.ref(merge([hall.year, hall.form, hall.highlights]), hall.name)}</p>`
    : c?.card ? `<p class="card-lead"><span class="q">特点</span>${esc(c.card.feature.text)}${cite.ref(c.card.feature, '特点')}</p>` : '';
  const qualification = hall?.year?.check ? `<p class="hall-note">年代待核 · ${esc(hall.year.check)}${specific ? '' : cite.ref(hall.year, '年代')}</p>` : '';
  const three = specific ? '' : c?.card
    ? `<ol class="three">
        <li><span class="q">是什么</span>${esc(c.card.what.text)}${cite.ref(c.card.what, '是什么')}</li>
        <li><span class="q">价值</span>${esc(c.card.value.text)}${cite.ref(c.card.value, '价值')}</li>
      </ol>`
    : bareCard(u);

  // ---- 入口：建筑页是主按钮；分享图放在动作区末尾 ----
  const morph = t3 && !model ? `<a class="btn" href="${morphHref(t3.state)}">到屋顶变形器认形制&nbsp;→</a>` : '';
  const actions = `${!page && c?.tier === 'S' ? '<p class="card-soon">旗舰，建筑页编写中。</p>' : ''}
    <div class="card-actions">${page
      ? `<a class="btn primary" href="${page}">${secondary ? '查看' + esc(pageEntry!.name) + '建筑页' : '深入了解这座建筑'}&nbsp;→<small>${secondary ? '同一处国保的相关介绍' : '时间轴、故事、三把钥匙、到现场必看'}</small></a>`
      : morph}
      <div class="card-minor">${marksBlock(u.id)}
      <button type="button" class="share-trigger share-trigger-map" aria-haspopup="dialog">${specific ? '分享整处国保' : '生成分享图'}</button></div>
    </div>`;

  // 有建筑页的，单体、看点交给建筑页
  const buildings =
    !specific && !page && c?.buildings?.length
      ? `<h4>单体</h4><ul class="buildings">${c.buildings
          .map(
            (b) =>
              `<li><b>${esc(b.name)}</b>${b.year ? `　${esc(b.year.label)}${/\d/.test(b.year.label) ? '' : `（${b.year.value}）`}` : ''}${b.form ? `　${esc(b.form.value.join('、'))}` : ''}${
                b.highlights ? `　看点：${esc(b.highlights.value.join('、'))}` : ''
              }${cite.ref(merge([b.year, b.form, b.highlights]), b.name)}</li>`,
          )
          .join('')}</ul>`
      : '';
  const unitHighlights = !specific && !page && c?.highlights ? `<p class="unit-hl">看点：${esc(c.highlights.value.join('、'))}${cite.ref(c.highlights, '看点')}</p>` : '';
  const loc = u.location
    ? `${u.location.lat.toFixed(4)}, ${u.location.lng.toFixed(4)}（<a href="https://www.wikidata.org/wiki/${esc(u.location.wikidata)}" target="_blank" rel="noopener">Wikidata ${esc(
        u.location.wikidata,
      )}</a>，${esc(u.location.precision)}${u.location.note ? `；${esc(u.location.note)}` : ''}）`
    : '暂无坐标，图上没有标出';
  card.innerHTML = `${GRIP_HTML}
    <button type="button" class="close" aria-label="关闭">×</button>
    <button type="button" class="widen" aria-pressed="${splitter.isWide()}" title="把详情栏放大到约半屏，再点一次还原">${splitter.isWide() ? '还原' : '放大'}</button>
    <p class="card-kicker">${esc(u.region)}${c?.card ? ` · ${esc(r.category)}` : ''}${rankOf(u) !== 'B' ? ` <span class="badge${c?.tier ? '' : ' soft'}">${esc(rankLabel(u))}</span>` : ''}</p>
    <h2>${esc(specific ? target.name : u.name)}</h2>
    ${specific ? `<p class="card-sub dots">${dots([esc(u.name), esc(target.era || '名录作“' + r.era + '”'), esc(r.prefecture + r.county)])}</p>`
      : c?.card ? `<p class="card-sub dots">${dots([hallName && esc(hallName), esc(hall?.year?.label || eraText(u)), esc(r.prefecture + r.county)])}</p>` : ''}
    ${c?.locationNote ? `<p class="hall-note"><span class="tag">点位待核</span>${esc(c.locationNote.text)}${cite.ref(c.locationNote, '点位')} 图上仅示意，请勿据此导航。</p>` : ''}
    ${hallTabs}
    ${routeStepper(u.id)}
    ${media || (specific ? '<p class="hall-note">这座单体暂无可用的实拍照片或模型。</p>' : '')}
    ${qualification}
    ${lead}
    ${actions}
    ${pageEntry?.review.includes('还没有请古建研究者审核') ? '<p class="hall-note">建筑页待古建研究者审核</p>' : ''}
    ${three}
    ${buildings}
    ${unitHighlights}
    ${cite.block()}
    ${c?.card ? '' : `<p class="todo bare-todo">这一处的名片三句话还没写，上面只是名录里的信息。</p>`}
    <details class="fold"><summary>名录与坐标</summary>
    <dl class="info">
      <dt>批次</dt><dd>第${'一二三四五六七八'[r.batch - 1]}批（${BATCH_DATES[r.batch]}公布）</dd>
      <dt>年代</dt><dd>${esc(r.era)}</dd>
      <dt>类别</dt><dd>${esc(r.category)}</dd>
      <dt>所在地</dt><dd>${esc(r.prefecture)} ${esc(r.county)}</dd>
      ${r.note ? `<dt>备注</dt><dd>${esc(r.note)}</dd>` : ''}
      <dt>国保编号</dt><dd>${u.id.startsWith('sx-') ? '未对上' : esc(u.id)}</dd>
      <dt>坐标</dt><dd>${loc}</dd>
    </dl>
    <p class="fact-src">名录信息出处：${factMeta(r)}</p></details>`;
  card.hidden = false;
  fillSources();
  refreshCardMarks = wireMarks(card, u.id, () => {
    refreshMarkFilter();
    update();
  });
  // 有建筑页的单位，分享图的二维码指向建筑页（比地图名片讲得全）
  wireShare(card.querySelector<HTMLButtonElement>('.share-trigger')!, {
    unit: u,
    name: u.name,
    era: eraText(u),
    place: r.prefecture + r.county,
    page: pageEntry ? { id: pageEntry.id, review: pageEntry.review } : undefined,
  });
  wireGallery(card);

  // 图像区切换；3D 第一次露出来时才生成
  const spinFig = card.querySelector<HTMLElement>('.media-3d');
  // 预览图由同一模型的 mini 机位导出，读不到时保留剪影。
  const poster = spinFig?.querySelector<HTMLImageElement>('.mini-poster');
  if (poster) void poster.decode().then(() => {
    if (!poster.isConnected) return;
    poster.classList.add('decoded');
    const note = spinFig!.querySelector<HTMLElement>('.spin-wait')!;
    note.textContent = '模型预览 · 载入中';
  }).catch(() => {});
  let mounted = false;
  const show3d = () => {
    if (mounted || !spinFig || !spin) return;
    mounted = true;
    const box = spinFig.querySelector<HTMLElement>('.spin-box')!;
    if (model) {
      // iframe 跟着名片走：换单位、关名片时随名片内容一起移除，三维画面也就释放了
      const f = document.createElement('iframe');
      f.src = `./${model}.html?mini`;
      f.title = `${u.name}${hallName}三维模型`;
      box.prepend(f);
      stopPrefetch(true);
    } else mountTurntable(box, { kind: 'hall', state: t3!.state });
  };
  unmountTurntable();
  // 模型页读入会有几下停顿：等镜头停下、建筑立稳了再读，不然飞到半路画面就断了
  if (spinFig && !spinFig.hidden) {
    if (model && !secondary && last !== id && view === terrainView && !STILL_MOTION) {
      void prefetchModel(model);
      stand.after(() => selected === u.id && spinFig.isConnected && show3d(), 3600);
    } else show3d();
  }
  const mediaTabs = [...card.querySelectorAll<HTMLButtonElement>('.media-tabs [data-tab]')];
  const photoFig = card.querySelector<HTMLElement>('.media-photo');
  for (const tab of mediaTabs) {
    tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? mediaTabs[0] : event.key === 'End' ? mediaTabs[1] : mediaTabs.find(t => t !== tab)!;
      next.focus({ preventScroll: true });
      next.click();
    });
    tab.addEventListener('click', () => {
      if (!spinFig || !photoFig || tab.getAttribute('aria-selected') === 'true') return;
      const is3d = tab.dataset.tab === '3d';
      for (const t of mediaTabs) {
        t.tabIndex = t === tab ? 0 : -1;
        t.setAttribute('aria-selected', String(t === tab));
      }
      const [incoming, outgoing] = is3d ? [spinFig, photoFig] : [photoFig, spinFig];
      incoming.hidden = incoming.inert = false;
      incoming.classList.remove('outgoing');
      outgoing.hidden = outgoing.inert = true;
      if (!STILL_MOTION) {
        outgoing.classList.add('outgoing');
        Promise.allSettled(outgoing.getAnimations().map(a => a.finished)).then(() => {
          if (!outgoing.getAnimations().some(a => a.playState === 'running')) outgoing.classList.remove('outgoing');
        });
      }
      if (is3d) show3d();
    });
  }
  // 角标：展开底部的出处
  for (const a of card.querySelectorAll<HTMLAnchorElement>('[data-ref]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const d = card.querySelector<HTMLDetailsElement>('#card-src');
      if (!d) return;
      d.open = true;
      d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }
  for (const b of card.querySelectorAll<HTMLButtonElement>('[data-goto]')) b.addEventListener('click', () => select(b.dataset.goto!));
  card.querySelector('.close')!.addEventListener('click', () => select(null));
  const widen = card.querySelector<HTMLButtonElement>('.widen')!;
  widen.addEventListener('click', () => {
    splitter.toggleWide();
  });
  card.scrollTop = 0;
  if (last === id) return;
  // 名片顶（单位名）要露出来，别被贴顶的搜索框盖住。
  // 手机上名片贴在屏幕底部（半开）；地图露出来的那段太矮（比如是从下面的列表点进来的），把页面滚到地图顶
  if (SHEET_MQ.matches) {
    sheet.attach();
    sheet.open();
    const top = wrap.getBoundingClientRect().top;
    const cut = sheet.coverTop() ?? innerHeight;
    if (top < -40 || cut - Math.max(top, 0) < 280) window.scrollBy({ top, behavior: STILL_MOTION ? 'auto' : 'smooth' });
  } else {
    const panel = $<HTMLElement>('#panel');
    const gap = card.getBoundingClientRect().top - $<HTMLElement>('.map-search').getBoundingClientRect().bottom - 12;
    if (gap < 0 || gap > panel.clientHeight * 0.5) panel.scrollTop += gap;
  }
  // 名片从右边滑进来（每换一座重放一次）
  card.classList.remove('card-in');
  void card.offsetWidth;
  card.classList.add('card-in');
}

// 名片里嵌的模型页读好、被拖动时会告诉这里，收起“正在读入”和操作提示
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  const box = card.querySelector<HTMLElement>('.model-box');
  if (!box || e.source !== box.querySelector('iframe')?.contentWindow) return;
  if (e.data?.type === 'model-ready' || e.data?.type === 'model-failed') {
    box.classList.remove('loading');
    box.querySelector('.shape-wait')?.classList.add('gone');
  }
  if (e.data?.type === 'model-interacted') box.classList.add('spun');
});

// ---------- 搜索 ----------
function matchText(u: Unit, halls: Hall[] | undefined, q: string) {
  const names = halls && halls.length > 1 ? `${halls.length} 座 · ${halls.map((h) => h.name).join('、')}` : '';
  const tags = halls?.length ? halls.flatMap((h) => [...h.forms, ...h.highlights]) : u.curated?.highlights?.value ?? [];
  const traits = [...new Set(tags)].filter((v) => q.includes(v) || state.form.has(v) || state.hl.has(v));
  return [names, ...traits].filter(Boolean).join(' · ');
}
const filterSuggestions = [
  { group: '片区', chips: regionChips },
  { group: '形制', chips: formChips },
  { group: '看点', chips: highlightChips },
].flatMap(({ group, chips }) => chips.map((chip) => ({ ...chip, group, key: normalizeSearch(chip.value) })));
const eraSuggestions = eraChips.map((chip) => ({ ...chip, group: '朝代', key: normalizeSearch(chip.value) }));
/** 搜的就是一个朝代（“唐”“宋代”）时，对应“年代”页的哪个按钮 */
function eraSuggestion(key: string) {
  const d = dynastyOf(key);
  if (!d) return undefined;
  const group = /^(唐|五代|后.|北汉)$/.test(d) ? '唐五代' : /^(宋|北宋|南宋|辽|金)$/.test(d) ? '宋辽金' : /^[元明清]$/.test(d) ? d : '唐以前';
  return eraSuggestions.find((s) => s.value === group);
}
const qInput = $<HTMLInputElement>('#q');
const fullHint = qInput.placeholder;
const narrowSearch = matchMedia('(max-width: 480px)');
function fitSearchHint() {
  qInput.placeholder = narrowSearch.matches ? '名称、县市、朝代、看点' : fullHint;
}
fitSearchHint();
narrowSearch.addEventListener('change', fitSearchHint);
const qPop = $<HTMLElement>('#q-pop');
const qList = $<HTMLOListElement>('#q-list');
const qMore = $<HTMLElement>('#q-more');
const Q_MAX = 8;
qInput.value = activeQuery;
type SearchAction = { action: 'all' | 'recent' | 'common' | 'clear' | 'reset'; text: string };
let qItems: (Hit | (typeof filterSuggestions)[number] | SearchAction)[] = [];
let qActive = -1;
/** 把命中的那几个字标出来 */
const mark = (text: string, q: string) => {
  // 几个词的标头一个对得上的；“唐代”在年代里标“唐”
  for (const w of q.split(/\s+/).flatMap((x) => (dynastyOf(x) && dynastyOf(x) !== x ? [x, dynastyOf(x)!] : [x]))) {
    const i = w ? text.toLowerCase().indexOf(w.toLowerCase()) : -1;
    if (i >= 0) return `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + w.length))}</mark>${esc(text.slice(i + w.length))}`;
  }
  return esc(text);
};
// 输入时只预览点位，不改变已确认的条件、路线与网址。取消或失焦恢复。
let previewing = false;
function previewHits(hits?: Hit[]) {
  if (!hits && !previewing) return;
  previewing = !!hits;
  const states = pointStates();
  if (hits) {
    const ids = new Set(hits.map((hit) => hit.u.id));
    for (const [id, st] of states) st.shown = ids.has(id);
  }
  view.setPoints(states);
  lastStates = states;
  labelsVersion = -1;
}
function qOpen(on: boolean) {
  if (!on && !qPop.hidden) {
    previewHits();
    qSetActive(-1);
  }
  qPop.hidden = !on;
  qInput.setAttribute('aria-expanded', String(on));
  if (!on) qInput.removeAttribute('aria-activedescendant');
}
function qSetActive(i: number, pointer = false) {
  qActive = i;
  const hit = qItems[i];
  if (hit && 'u' in hit) {
    const hall = hit.halls?.length === 1 ? hit.hall : undefined;
    const secondary = hall && hall.id !== catalog.find(page => page.unitId === hit.u.id)?.buildingId;
    peek.show(hit.u, secondary ? shortName(hit.u.name) + '·' + hall.name : undefined, !!secondary);
  } else peek.show();
  const items = qList.querySelectorAll<HTMLElement>('[role=option]');
  items.forEach((el, j) => el.setAttribute('aria-selected', String(j === i)));
  if (i >= 0 && items[i]) {
    qInput.setAttribute('aria-activedescendant', items[i].id);
    if (!pointer) items[i].scrollIntoView({ block: 'nearest' });
  } else qInput.removeAttribute('aria-activedescendant');
}
function qRender() {
  const q = qInput.value.trim();
  const key = normalizeSearch(q);
  qItems = [];
  const hits: Hit[] = [];
  if (!q) {
    const recent = recentQueries();
    for (const text of recent) qItems.push({ action: 'recent', text });
    if (recent.length) qItems.push({ action: 'clear', text: '清空最近搜索' });
    for (const text of commonQueries) if (!recent.includes(text)) qItems.push({ action: 'common', text });
  } else {
    const raw = hitsFor(q);
    for (const hit of raw?.values() ?? []) {
      const halls = matchingHalls(hit.u, state, marked[hit.u.id], raw);
      if (halls) hits.push({ ...hit, halls, hall: halls[0] });
    }
    const suggestion = key && (filterSuggestions.find((s) => s.key === key) ?? eraSuggestion(key) ?? (key.length >= 2 ? filterSuggestions.find((s) => s.key.includes(key)) : undefined));
    if (suggestion && !activeQuery && !suggestion.button.disabled && suggestion.button.getAttribute('aria-pressed') !== 'true') qItems.push(suggestion);
    qItems.push(...hits.slice(0, Q_MAX));
    if (hits.length) qItems.push({ action: 'all', text: `查看全部 ${hits.length} 处结果 →` });
    else if (raw?.size) qItems.push({ action: 'reset', text: `当前条件下没有结果，清除筛选看全部 ${raw.size} 处 →` });
  }
  previewHits(q && q !== activeQuery ? hits : undefined);
  qList.innerHTML = qItems
    .map((item, i) => {
      if ('action' in item) {
        const label = item.action === 'recent' ? '最近搜索' : item.action === 'common' ? '常用搜索' : '';
        return `<li id="q-${i}" class="q-action q-${item.action}" role="option" aria-selected="false" data-i="${i}">${label ? `<small>${label}</small>` : ''}${esc(item.text)}</li>`;
      }
      if ('button' in item) {
        return `<li class="q-suggestion" id="q-${i}" role="option" aria-selected="false" data-i="${i}">
          <span class="q-name">按${item.group}筛选：${esc(item.value)}（${item.button.querySelector('.n')!.textContent} 处）</span>
        </li>`;
      }
      const { u } = item;
      const via = [item.halls?.length === 1 ? item.hall?.name : !item.halls?.length ? item.via : '', matchText(u, item.halls, q)].filter(Boolean).join(' · ');
      const tier = rankOf(u) === 'B' ? '' : `<span class="q-tier t-${rankOf(u) === 'A' ? 'A' : 'S'}">${esc(rankLabel(u))}</span>`;
      return `<li id="q-${i}" role="option" aria-selected="false" data-i="${i}">
        <span class="q-name">${mark(u.name, q)}${tier}</span>
        <span class="q-meta">${via ? `${mark(via, q)} · ` : ''}${mark(item.hall?.era || u.record.era, q)} · ${mark(u.record.prefecture + u.record.county, q)}${u.curated?.locationNote ? ' · 点位待核' : u.location ? '' : ' · 图上没有'}</span>
      </li>`;
    })
    .join('');
  qMore.textContent = !qItems.length ? '没找到。换个字试试，或按县名、朝代搜，如“平顺”“唐代”。' : '';
  qMore.hidden = !qMore.textContent;
  qSetActive(-1);
  qOpen(true);
  qPop.scrollTop = 0;
}
function fitResults() {
  const points = [...results.values()].filter((u) => u.location);
  if (points.length) view.fitTo(points);
}
function setSearch(q: string) {
  activeQuery = qInput.value = q;
  activeHits = hitsFor(q);
}
function qPick(i: number) {
  const item = qItems[i];
  if (!item) return;
  if ('action' in item && item.action === 'clear') {
    rememberQuery('');
    qRender();
    return;
  }
  const q = 'action' in item && ['recent', 'common'].includes(item.action) ? item.text : qInput.value.trim();
  qOpen(false);
  qFrom = null;
  qInput.blur();
  if (selected) select(null);
  dropPlay();
  if ('button' in item) {
    qInput.value = activeQuery;
    if (item.button.getAttribute('aria-pressed') !== 'true') item.button.click();
    // 手机上右栏在地图下面：留在地图上看结果。电脑上滚到路线
    if (SHEET_MQ.matches) window.scrollTo({ top: 0, behavior: STILL_MOTION ? 'auto' : 'smooth' });
    else if (item.group === '片区') toRoutes();
    return;
  }
  if ('action' in item && item.action === 'reset') {
    for (const set of Object.values(state)) if (set instanceof Set) set.clear();
    syncRegions(true);
  }
  setSearch(q);
  rememberQuery(q);
  update();
  if ('action' in item) {
    $<HTMLButtonElement>('#tab-explore').click();
    if (SHEET_MQ.matches) $<HTMLElement>('.map-search').scrollIntoView({ block: 'start' });
    else panelEl.scrollTop = 0;
    fitResults();
    return;
  }
  // 从下拉直接打开名片，返回时回到同一条完整结果。
  $<HTMLButtonElement>('#tab-explore').click();
  const row = listEl.querySelector<HTMLButtonElement>(`button[data-unit="${CSS.escape(item.u.id)}"]`);
  if (row) {
    if (SHEET_MQ.matches) $<HTMLElement>('.map-search').scrollIntoView({ block: 'start' });
    else panelEl.scrollTop = 0;
    listEl.scrollTop = row.getBoundingClientRect().top - listEl.getBoundingClientRect().top - listEl.clientHeight / 2;
    row.focus({ preventScroll: true });
  }
  openResult(item.u, item.hall?.id);
}
function previewRow(row: HTMLElement) {
  const u = byId.get(row.dataset.unit!);
  if (!u) return;
  const hall = focused.get(u.id);
  const secondary = !!hall && hall.id !== catalog.find(page => page.unitId === u.id)?.buildingId;
  const name = row.classList.contains('feat') ? row.textContent ?? undefined
    : secondary ? shortName(u.name) + '·' + hall.name : undefined;
  peek.show(u, name, secondary, row);
}
function openResult(u: Unit, hall?: string) {
  select(u.id, hall);
  if (view === svgView && u.location) {
    svgView.focusUnit?.(u);
    keepPickClear();
  }
}
qInput.addEventListener('input', (e) => {
  if ((e as InputEvent).isComposing) return;
  if (!qInput.value && activeQuery) { setSearch(''); update(); }
  qRender();
});
// 手机上搜索框在屏幕下半，键盘一弹出来就挡住结果：点进去时把它移到屏幕顶上，什么都没选就退回原处
let qFrom: number | null = null;
function qLift() {
  if (!SHEET_MQ.matches || document.activeElement !== qInput) return;
  const box = $<HTMLElement>('.map-search').getBoundingClientRect();
  if (Math.abs(box.top) > 1) window.scrollBy(0, box.top);
  // 结果只占键盘上面露出来的那一段
  const seen = window.visualViewport?.height ?? innerHeight;
  qPop.style.maxHeight = `${Math.max(160, Math.round(seen - box.height - 8))}px`;
}
window.visualViewport?.addEventListener('resize', qLift);
qInput.addEventListener('focus', () => {
  if (SHEET_MQ.matches) {
    qFrom = window.scrollY;
    qLift();
  }
  qRender();
});
qInput.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  const n = qItems.length;
  if (e.key === 'ArrowDown' && n) {
    e.preventDefault();
    if (qPop.hidden) qRender();
    else qSetActive((qActive + 1) % n);
  } else if (e.key === 'ArrowUp' && n) {
    e.preventDefault();
    if (qPop.hidden) qRender();
    qSetActive(qActive < 0 ? n - 1 : (qActive - 1 + n) % n);
  } else if (e.key === 'Enter' && !qPop.hidden) {
    e.preventDefault();
    if (qActive >= 0) qPick(qActive);
    else if (qInput.value.trim()) qPick(qItems.findIndex((it) => 'action' in it && it.action === 'all'));
  } else if (e.key === 'Escape') {
    e.preventDefault();
    if (!qPop.hidden) { qOpen(false); qInput.value = activeQuery; }
    else {
      qInput.value = activeQuery;
      qInput.blur();
    }
  }
});
// 手指滑动不切换结果。方向键移动时，即使鼠标停在另一行也只亮一个点。
let qPointer = false;
qList.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const row = (e.target as Element).closest<HTMLElement>('[data-i]');
  const i = row ? Number(row.dataset.i) : -1;
  qPointer = true;
  if (qActive !== i) qSetActive(i, true);
});
qList.addEventListener('pointerleave', () => {
  if (qPointer && !qPop.hidden) qSetActive(-1);
  qPointer = false;
});
qInput.addEventListener('keydown', () => (qPointer = false), true);
// 按下时留住输入框的焦点，松开时再选中这一行。
qList.addEventListener('pointerdown', (e) => {
  if ((e.target as Element).closest('[data-i]')) e.preventDefault();
});
qList.addEventListener('click', (e) => {
  const li = (e.target as Element).closest<HTMLElement>('[data-i]');
  if (li) qPick(Number(li.dataset.i));
});
qInput.addEventListener('blur', () => {
  setTimeout(() => {
    if (document.activeElement !== qInput && !qPop.hidden) { qOpen(false); qInput.value = activeQuery; }
  }, 120);
  if (qFrom !== null) window.scrollTo(0, qFrom);
  qFrom = null;
  qPop.style.maxHeight = '';
});
// 按 / 键到搜索框（正在别的输入框里打字时不抢）
window.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target as HTMLElement;
  if (t.closest('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  if (cover?.shown) { location.href = './?map&search'; return; }
  qInput.focus();
  qInput.select();
});

// ---------- 起步 ----------
const unlocated = units.filter((u) => !u.location);
$<HTMLElement>('#unlocated').textContent = unlocated.length
  ? `暂无坐标、图上没有标出的 ${unlocated.length} 条：${unlocated.map((u) => u.name).join('、')}。`
  : '';
wireView(svgView);
refreshMarkFilter();
syncRegions();
update();
const syncMarks = () => {
  refreshCardMarks?.();
  refreshMarkFilter();
  update();
};
window.addEventListener('storage', (e) => {
  if (e.key === MARKS_KEY || e.key === null) syncMarks();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) syncMarks();
});
requestAnimationFrame(layoutLabels);

// 立体图的渲染循环已排进下一帧。等它按当前取景、点位画过一次，再收掉省界预览。
// 提前进入地图时随整个封面退场，不为等动画阻塞地图操作。
function revealTerrain(v: MapView) {
  if (!cover) return;
  const preview = wrap.querySelector<HTMLElement>('.cover-preview');
  cover.ready(v);
  if (!preview) return;
  requestAnimationFrame(() => {
    if (STILL_MOTION || !cover.shown) return preview.remove();
    const fade = preview.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 400, easing: getComputedStyle(preview).getPropertyValue('--ease').trim(), fill: 'forwards',
    });
    fade.onfinish = fade.oncancel = () => preview.remove();
  });
}

// 数据暂时不可用时平面图仍能操作，重试只换画法，不重置查询、名片或读者选定的模式。
async function loadTerrain() {
  if (terrainView || terrainButton.hasAttribute('aria-busy')) return;
  if (retryTerrain) {
    hint.textContent = '正在重新读取立体地形…';
    showHint(true);
  }
  retryTerrain = false;
  terrainButton.setAttribute('aria-busy', 'true');
  let v: MapView;
  try {
    v = await createTerrainView(wrap);
  } catch (error) {
    console.warn('立体地形没有加载成功，用平面示意图', error);
    retryTerrain = error instanceof TerrainResourceError;
    terrainButton.disabled = !retryTerrain;
    if (retryTerrain) terrainButton.dataset.tip = '重新加载立体地图';
    setMode('2d');
    hint.textContent = retryTerrain ? '现在是平面示意图，点“立体”重试' : '立体地形没有加载成功，现在是平面示意图';
    showHint(true);
    revealTerrain(svgView);
    restoreCam('2d');
    if (activeQuery && !selected && !savedMap?.cam) fitResults();
    return;
  } finally {
    terrainButton.removeAttribute('aria-busy');
  }
  terrainView = v;
  terrainButton.dataset.tip = '立体地图';
  v.show(false);
  const mode = requestedMode ?? savedMap?.mode ?? '3d';
  setMode(mode);
  revealTerrain(view);
  restoreCam(mode);
  if (activeQuery && !selected && !savedMap?.cam) fitResults();
}
window.addEventListener('online', () => {
  if (retryTerrain && requestedMode !== '2d' && !cover?.shown) void loadTerrain();
});
void loadTerrain();

// ---------- 悬浮卡的封面照片 ----------
/** 有实拍照片的单位，悬浮卡顶上放一张封面：先放小图，大图下载好再换上，免得在高分屏上发虚 */
function coverBlock(u: Unit) {
  const c = coverOf(u.id);
  if (!c) return '';
  const pos = focusPos(c.photo.focus?.banner);
  return `<figure class="hover-photo"><img alt="${esc(c.photo.caption)}" src="${esc(c.small)}" data-big="${esc(c.mid)}"${pos ? ` style="object-position:${pos}"` : ''} /><figcaption>${esc(c.photo.caption)}</figcaption></figure>`;
}
function sharpen(root: HTMLElement) {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-big]')) {
    const big = new Image();
    big.onload = () => {
      if (img.isConnected) img.src = big.src;
    };
    big.src = img.dataset.big!;
  }
}

// ---------- 悬浮卡 ----------
const hoverEl = $<HTMLElement>('#hover');
function hover(id: string | null, x: number, y: number) {
  if (id === selected) id = null;
  if (id !== hovered) {
    if (id && qPop.hidden) peek.show();
    const origin = hovered;
    hovered = id;
    for (const key of [origin, id]) {
      if (!key) continue;
      for (const row of document.querySelectorAll<HTMLElement>(`#filters [data-unit="${CSS.escape(key)}"]`))
        row.classList.toggle('map-pointed', key === id);
    }
    labelsVersion = -1;
    if (!id) {
      hoverEl.hidden = true;
      return;
    }
    const u = byId.get(id)!;
    const h = focused.get(id);
    const what = h ? [...h.forms, ...h.highlights].join(' · ') : u.curated?.card?.what.text;
    hoverEl.innerHTML = `
      ${h ? '' : coverBlock(u)}
      <p class="hc-kicker"><i style="background:${REGION_COLOR[u.region]}"></i>${esc(u.region)} · ${esc(u.record.county)} · ${esc(u.record.category)}</p>
      <h4>${esc(h && !u.name.includes(h.name) ? shortName(u.name) + '·' + h.name : u.name)}</h4>
      <p class="hc-era">${esc(h ? h.era || '名录作“' + u.record.era + '”' : eraText(u))}${rankOf(u) !== 'B' ? ` · ${esc(rankLabel(u))}` : ''}</p>
      ${what ? `<p class="hc-what">${esc(what)}</p>` : '<p class="hc-todo">名片还没写，点开看名录信息</p>'}
      <p class="hc-hint">点击看详情</p>`;
    sharpen(hoverEl);
    hoverEl.hidden = false;
  }
  if (!id) return;
  // 放在点的右边，靠边时换到左边或下边
  const w = hoverEl.offsetWidth;
  const h = hoverEl.offsetHeight;
  const W = wrap.clientWidth - rightCover(true);
  const H = wrap.clientHeight;
  let left = x + 16;
  if (left + w > W - 8) left = x - 16 - w;
  let top = y - h / 2;
  top = Math.max(8, Math.min(H - h - 40, top));
  hoverEl.style.transform = `translate(${Math.round(Math.max(8, left))}px, ${Math.round(top)}px)`;
}

// ---------- 标签 ----------
// 写了名片的一直显示名字；放大到片区以后显示全部；悬浮和选中的总是显示。互相压住的，按优先级藏掉
const labelsEl = $<HTMLElement>('#labels');
const labelEls = new Map<string, HTMLElement>();
const RANK_PRIORITY = { S: 2, 'S?': 2.5, A: 3, B: 4 } as const;
const priority = (u: Unit) => (u.id === (selected ?? routeStop) ? 0 : u.id === hovered ? 1 : RANK_PRIORITY[rankOf(u)]);
const ordered = [...located].sort((a, b) => priority(a) - priority(b));
/** 名字排布（2026-12-14 按外部评估 4.2，作者看过样片采用）：每个名字上一帧放在点的哪一边（spots 的序号），这一帧先试它，碰到了才换；
 *  换方位时滑过去（.hop），按着鼠标、手指拖动时不滑，免得字跟不上点 */
const lastSpot = new Map<string, number>();
let pointerDown = false;
wrap.addEventListener('pointerdown', () => (pointerDown = true));
addEventListener('pointerup', () => (pointerDown = false));
addEventListener('pointercancel', () => (pointerDown = false));
function layoutLabels() {
  requestAnimationFrame(layoutLabels);
  stand.frame();
  const v = view.version();
  if (v === labelsVersion) return;
  labelsVersion = v;
  const detail = view.detail();
  const states = lastStates;
  ordered.sort((a, b) => priority(a) - priority(b));
  type Box = [number, number, number, number];
  const placed: Box[] = [];
  const frame = wrap.getBoundingClientRect();
  const r = credit.getBoundingClientRect();
  const creditBox: Box = [r.left - frame.left, r.top - frame.top, r.right - frame.left, r.bottom - frame.top];
  const overlaps = (b: Box, o: Box) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1];
  // 名字也让开左上角工具条、顶上的操作提示、图例小签（它们浮在地图上）
  const blocks: Box[] = [];
  for (const el of [document.querySelector('.map-tools'), document.querySelector('#map-hint'), document.querySelector('#legend')]) {
    if (!el || getComputedStyle(el).opacity === '0') continue;
    const b = el.getBoundingClientRect();
    if (b.width && b.height) blocks.push([b.left - frame.left - 4, b.top - frame.top - 4, b.right - frame.left + 4, b.bottom - frame.top + 4]);
  }
  // 立着的建筑图上不压名字
  const art = stand.box;
  if (art) blocks.push(art);
  const used = new Set<string>();
  const W = wrap.clientWidth - rightCover(true);
  // 手机上名片贴在底下，盖住的那截不放名字
  const H = Math.min(wrap.clientHeight, (sheet.coverTop() ?? Infinity) - frame.top);
  // 省域总览优先保留旗舰题签。普通名字靠近另一根针时，放大后再标。
  const compactOverview = W < 540 && detail < .36 && !selected && !routeStop && !routeNo.size;
  peek.layout(view, W, Math.min(H, creditBox[1] + 12));
  // S、A 级的点本身也尽量不压：名字先找不盖住别的大点、也不碰别的名字的位置，找不到再退一步只避开名字（2026-12-09 加）
  const dots: [number, number, number, number][] = [];
  for (const u of ordered) {
    if (priority(u) > 3) break;
    const st = states.get(u.id);
    const p = st?.shown && st.lit ? view.screenPos(u.id) : null;
    if (p) dots.push([p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r]);
  }
  for (const u of ordered) {
    if (peek.id === u.id) continue;
    const pr = priority(u);
    // 名录的名字等拉近到城市一级再出（片区一级先看路线和主要建筑；原来 0.35）
    if (pr === 4 && detail < 0.9) continue;
    const st = states.get(u.id);
    if (!st?.shown || (!st.lit && pr > 1)) continue;
    const p = view.screenPos(u.id);
    if (!p || p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
    // 密集点位上，华严寺和善化寺等会共享数个像素。预览时不在旁边保留混淆的名字。
    if (peek.near(p.x, p.y)) continue;
    let el = labelEls.get(u.id);
    if (!el) {
      el = document.createElement('span');
      const rk0 = rankOf(u);
      el.className = `label${rk0 === 'S' ? ' rank-s' : rk0 === 'S?' ? ' rank-ss' : ''}${rk0 === 'B' ? '' : ' strong'}`;
      el.textContent = shortName(u.name);
      // 平时名字不接鼠标，只有脚下的题签、被图盖住落点的名字能点（map.css 的 .plinth、.aside）
      el.addEventListener('click', () => {
        if (u.id !== (selected ?? routeStop)) select(u.id);
        else if (BUILDING_PAGES[u.id]) location.href = routePage(u.id);
      });
      labelEls.set(u.id, el);
      labelsEl.append(el);
      el.style.display = 'none';
    }
    // 建筑立着时，它的名字签挪到脚下当题签，后面加个箭头：点它、点建筑都进建筑页
    const plinth = pr === 0 && !!art;
    const no = String(routeNo.get(u.id) ?? '');
    if (plinth !== el.classList.contains('plinth') || no !== (el.dataset.no ?? '')) {
      el.classList.toggle('plinth', plinth);
      el.dataset.no = no;
      el.innerHTML = `${no && `<b class="no">${no}</b>`}${esc(shortName(u.name))}${plinth ? `${stand.sketch ? '<small>示意</small>' : ''}<i>→</i>` : ''}`;
      delete el.dataset.w;
    }
    // 落点被这张图盖住的旗舰、标准（大同华严寺和善化寺只隔一公里）：名字摆到图的两边，点名字能换过去
    const aside = !plinth && !!art && pr <= 3 && p.x > art[0] - 4 && p.x < art[2] + 4 && p.y > art[1] - 4 && p.y < art[3] + 4;
    el.classList.toggle('aside', aside);
    const w = el.dataset.w ? Number(el.dataset.w) : measure(el);
    const pill = el.classList.contains('rank-s') || el.classList.contains('rank-ss');
    const h = plinth ? 24 : pill ? 22 : 16;
    const gap = p.r + (pill || compactOverview ? 6 : 4);
    // 两根针几乎叠在一起的（广仁王庙和永乐宫）：左右两边从露在外面的那根的边上量起，免得头一个字被压住
    const stacked = pr <= 3 ? dots.filter((o) => Math.hypot((o[0] + o[2]) / 2 - p.x, (o[1] + o[3]) / 2 - p.y) < (o[2] - o[0]) / 2) : [];
    const gapR = gap - p.r + Math.max(p.r, ...stacked.map((o) => o[2] - p.x));
    const gapL = gap - p.r + Math.max(p.r, ...stacked.map((o) => p.x - o[0]));
    // 选中、悬浮的名字优先在右边；所有候选都要让开底部署名。
    const spots: [number, number][] = plinth
      ? [[(art![0] + art![2] - w) / 2, art![3] + 8], [(art![0] + art![2] - w) / 2, art![1] - h - 10], [art![2] + 8, art![3] - h], [art![0] - w - 8, art![3] - h]]
      : aside
        ? [[art![2] + 8, p.y - h / 2], [art![0] - w - 8, p.y - h / 2]]
        : [
      [p.x + gapR, p.y - h / 2],
      [p.x - gapL - w, p.y - h / 2],
      [p.x - w / 2, p.y - gap - h],
      [p.x - w / 2, p.y + gap],
      // 上下左右都会盖住别的大点时（佛光寺旁边是五台山，大云院旁边是龙门寺），旗舰、标准再试四个斜角
      ...(pr <= 3
        ? ([[p.x - p.r, p.y - gap - h], [p.x + p.r - w, p.y - gap - h], [p.x - p.r, p.y + gap], [p.x + p.r - w, p.y + gap]] as [number, number][])
        : []),
    ];
    const pad = compactOverview && pr === 3 ? 5 : 2;
    const box = ([sx, sy]: [number, number]): Box => [sx - pad, sy - 4, sx + w + pad, sy + h + 4];
    // 也不出画面边（手机上靠边的点，名字签原来会被切掉半截；2026-12-16 整条路径对比时看出来的）。
    // 四个方位都出边时，把名字签往里挪到贴边
    const inFrame = (b: Box) => b[0] >= 0 && b[2] <= W && b[1] >= 0 && b[3] <= H;
    const clampSpot = ([sx, sy]: [number, number]): [number, number] => [Math.min(Math.max(sx, 4), W - w - 4), sy];
    const pool = spots.map((spot, k) => ({ spot, k, bounds: box(spot) }));
    const pick = (list: typeof pool) =>
      list.filter(({ bounds }) => !overlaps(bounds, creditBox) && !blocks.some((o) => overlaps(bounds, o)) && (pr <= 1 || !placed.some((o) => overlaps(bounds, o))));
    let candidates = pick(pool.filter(({ bounds }) => inFrame(bounds)));
    if (!candidates.length) candidates = pick(pool.map(({ spot, k }) => ({ spot: clampSpot(spot), k, bounds: box(clampSpot(spot)) })));
    // 上一帧的方位排在最前（不碰别的大点时就用它）
    const prev = lastSpot.get(u.id);
    if (prev !== undefined && !plinth) candidates = [...candidates.filter((c) => c.k === prev), ...candidates.filter((c) => c.k !== prev)];
    const chosen = pr <= 1 ? candidates[0] : candidates.find(({ bounds }) => !dots.some((o) => overlaps(bounds, o))) ?? (compactOverview && pr === 3 ? undefined : candidates[0]);
    if (!chosen) continue;
    if (el.style.display !== 'none' && prev !== undefined && prev !== chosen.k && !pointerDown && !plinth) {
      el.classList.add('hop');
      clearTimeout(Number(el.dataset.hop));
      el.dataset.hop = String(setTimeout(() => el!.classList.remove('hop'), 220));
    }
    lastSpot.set(u.id, chosen.k);
    const [x, y] = chosen.spot;
    placed.push(chosen.bounds);
    used.add(u.id);
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.classList.toggle('strong', pr <= 3);
    el.classList.toggle('sel', pr === 0);
    el.style.display = '';
  }
  for (const [id, el] of labelEls) if (!used.has(id)) el.style.display = 'none';
  // 市名：给人认方位的，排在建筑名后面。先放市界正中，压着名字、旗舰和标准的点就往上下左右挪一点，
  // 但不挪出自己的地界（手机上一个市只有几十像素宽，挪过了界就指错地方）；挪不开就不写
  const cities = onCover() ? [] : (view.cities?.() ?? []);
  for (const el of cityEls.values()) el.style.display = 'none';
  for (const { name, x, y, off, holds } of cities) {
    let el = cityEls.get(name);
    if (!el) {
      el = document.createElement('span');
      el.className = 'label city-name';
      el.textContent = name.replace(/市$/, '');
      cityEls.set(name, el);
      labelsEl.append(el);
    }
    el.style.display = '';
    const w = el.dataset.w ? Number(el.dataset.w) : measure(el);
    const box = ([dx, dy]: readonly [number, number]): Box => [x + dx - w / 2 - 3, y + dy - 11, x + dx + w / 2 + 3, y + dy + 11];
    const prev = citySpot.get(name) ?? 0;
    const at = [prev, ...CITY_SPOTS.keys()].find((k) => {
      const b = box(CITY_SPOTS[k]);
      const [dx, dy] = CITY_SPOTS[k];
      if (k && ![-0.4, 0, 0.4].every((f) => holds(x + dx + w * f, y + dy))) return false;
      return b[0] >= 0 && b[2] <= W && b[1] >= 0 && b[3] <= H && ![creditBox, ...blocks, ...placed, ...dots].some((o) => overlaps(b, o));
    });
    if (at === undefined) {
      el.style.display = 'none';
      continue;
    }
    citySpot.set(name, at);
    const b = box(CITY_SPOTS[at]);
    placed.push(b);
    el.classList.toggle('off', off);
    el.style.transform = `translate(${Math.round(b[0] + 3)}px, ${Math.round(b[1] + 2)}px)`;
  }
}
/** 市名离市界正中挪多远（像素），先近后远 */
const CITY_SPOTS = [[0, 0], [0, 20], [0, -20], [28, 0], [-28, 0], [0, 40], [0, -40], [56, 0], [-56, 0], [40, 30], [-40, 30], [40, -30], [-40, -30]] as const;
const cityEls = new Map<string, HTMLElement>();
const citySpot = new Map<string, number>();
function measure(el: HTMLElement) {
  el.style.display = '';
  const w = el.offsetWidth;
  el.dataset.w = String(w);
  return w;
}

// ---------- 图例 ----------
$<HTMLElement>('#lg-s').textContent = String(units.filter((u) => rankGroup(u) === '旗舰').length);
$<HTMLElement>('#lg-a').textContent = String(units.filter((u) => rankGroup(u) === '标准').length);
$<HTMLElement>('#lg-regions').innerHTML = REGIONS.map((r) => `<li><i class="pt mid" style="background:${REGION_COLOR[r]}"></i>${esc(r)}</li>`).join('');
$<HTMLElement>('#lg-note').innerHTML = `<span class="credit-3d">地形高度放大 ${EXAGGERATION} 倍；</span>旗舰、标准的名字一直显示，放大后显示全部`;
// 图例默认收起，只露一个“图例”小签，点开才展开（2026-12-09 改：原来展开着压住晋南）
// 手机上提示和图例摆在署名上面：署名折几行由屏幕宽度定，量出来交给 CSS
const credit = $<HTMLElement>('#map-credit');
const COVER_PIN_ROOM = 44;
// 手机上署名收成一行，点开看全文；点别处、按 Esc 收起
const creditMore = $<HTMLButtonElement>('#credit-more');
const openCredit = (on: boolean) => {
  credit.classList.toggle('open', on);
  creditMore.setAttribute('aria-expanded', String(on));
};
creditMore.addEventListener('click', () => openCredit(!credit.classList.contains('open')));
document.addEventListener('pointerdown', (e) => {
  if (!credit.contains(e.target as Node)) openCredit(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  if (credit.classList.contains('open')) return openCredit(false);
  // 名片开着就关名片；看照片、分享图、“建筑”下拉、搜索框里按的 Esc 归它们自己
  if (selected && !document.querySelector('dialog[open], .nav-menu:focus-within, .nav-menu.open') && !(e.target as Element).closest?.('input')) select(null);
});
const panelEl = $<HTMLElement>('#panel');
/**
 * 右栏（连分隔线）盖住地图右边多宽。封面上右栏收起，左边是竖排标题和按钮：返回负数，意思是左边让出这么宽，全省往右挪
 * （只给立体地图用；悬浮卡、标签量可见宽度时用 rightCover(true)，封面上是 0）
 */
function rightCover(visibleOnly = false) {
  if (stackedNow()) return 0;
  if (onCover()) return visibleOnly ? 0 : -coverLeft();
  return Math.round(wrap.getBoundingClientRect().right - $<HTMLElement>('#splitter').getBoundingClientRect().left);
}
const onCover = () => $<HTMLElement>('#map-main').classList.contains('cover-on');
/** 眼下是不是地图在上、内容在下。平板竖着拿时地图页是，封面不是：封面和电脑上一样，标题竖排在左边 */
function stackedNow() {
  return matchMedia(STACK).matches && (!onCover() || matchMedia(SMALL_COVER).matches);
}
/** 封面左边让出多宽给标题和按钮：手机横过来字都在左半边；平板横着时按钮那一排伸得远，再多让一点，不然永乐宫压到字、被收起来 */
function coverLeft() {
  const w = wrap.clientWidth;
  if (matchMedia(LYING).matches || matchMedia('(pointer: coarse) and (orientation: landscape) and (max-width: 1100px)').matches) return Math.round(w * 0.42);
  // 窄桌面上把左下题字和按钮列计入留白，让晋南的题签仍落在地形旁。
  if (w > 760 && w < 1150) return Math.round(Math.min(w * .40, 340, 299 + (1150 - w) * .2));
  return Math.round(Math.min(380, w * 0.26));
}
/**
 * 平面图底下让出多少：全省最南边永乐宫就在画面最底下，要摆到署名（手机上还有提示）上面。
 * 顶上不用让：按钮在左上角，那里没有地图。名片升起时也不让，免得点一下整张图缩一次。
 */
function flatBottom() {
  if (onCover()) return 0;
  const box = wrap.getBoundingClientRect();
  // 电脑上提示在顶上，不算
  const tops = [credit, hint].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0 && r.top > box.top + box.height / 2).map((r) => r.top);
  return Math.max(0, Math.round(box.bottom - Math.min(box.bottom, ...tops)));
}
/** 平面图上选中的点被升起的名片盖住时，把地图往上挪到露出来；名片开着换看北边的，再往下挪回来。上下各留一行名字的地方；读者自己动过地图就不挪 */
function keepPickClear(animate = 0) {
  const top = sheet.coverTop();
  if (view !== svgView || !selected || camTouched || top === null) return;
  const y = wrap.getBoundingClientRect().top;
  // 点正好在左上角那排按钮的宽度里：摆到按钮下面，名字也放得下
  const tools = mapTools.getBoundingClientRect();
  const x = view.screenPos(selected)?.x ?? Infinity;
  const above = Math.max(56, 56 - y, x < tools.right + 40 ? tools.bottom - y + 40 : 0);
  view.reveal?.(selected, above, top - y - 56, STILL_MOTION ? 0 : animate || 320);
}
const insetObserver = new ResizeObserver(() => {
  labelsVersion = -1;
  fitInsets();
});
insetObserver.observe(credit);
insetObserver.observe(wrap);
insetObserver.observe(panelEl);
/**
 * 地图被盖住的地方，告诉立体地图看全省时让开：
 * 电脑上右栏盖在地图右边（2026-12-09 起地图铺满整行、右栏浮在上面，换封面、拖分隔线时画布大小都不变），让出右栏的宽度；
 * 手机上按钮横排在地图顶上、提示和署名在底下，让出上下。animate 是让的过程用多少毫秒（进地图时和镜头一起走）
 */
function fitInsets(animate = 0) {
  wrap.style.setProperty('--credit-h', `${credit.offsetHeight}px`);
  if (!view.setInsets) return;
  if (view === svgView) {
    view.setInsets(0, flatBottom());
    keepPickClear(animate);
    return;
  }
  if (!stackedNow()) {
    // 进地图时分隔线还在屏外，选建筑、直接进入和地形晚到都按面板最终宽度瞄准。
    const right = $<HTMLElement>('#map-main').classList.contains('cover-leaving') ? panelEl.offsetWidth + $<HTMLElement>('#splitter').offsetWidth : rightCover();
    // 封面上（2026-12-19 作者指出）：最南边永乐宫的名字签挂在点下面，原来全省上下撑满，名字签贴着底边署名。
    // 底下让出署名的高度再加一个名字签，全省缩一点、往上收；顶上不动（上面的建筑图离页头本来就近）
    let low = onCover() ? credit.offsetHeight + 34 : 0;
    // 平板竖着：左下角那句话和按钮正在全省底下，全省摆到它们上面
    const foot = onCover() && matchMedia(STACK).matches ? document.querySelector<HTMLElement>('.cover-foot') : null;
    if (foot) low = wrap.getBoundingClientRect().bottom - foot.getBoundingClientRect().top + 16;
    // 手机横过来：底下只剩一行署名；封面上最北边几座的图立在点上头，留出它们的高度
    if (matchMedia(LYING).matches) return view.setInsets(onCover() ? 40 : 30, credit.offsetHeight + (onCover() ? 18 : 6), right, animate);
    return view.setInsets(0, Math.round(low), right, animate);
  }
  const box = wrap.getBoundingClientRect();
  let top = $<HTMLElement>('.map-tools').getBoundingClientRect().bottom - box.top + 6;
  // 手机封面（2026-12-16）：顶上一行横排标题，全省摆在它下面
  const coverTitle = $<HTMLElement>('#map-main').classList.contains('cover-on') ? document.querySelector<HTMLElement>('.cover-title') : null;
  // 建筑图立在点的上头，最北边大同那几座还要一张图的高度，全省再往下让
  if (coverTitle) top = Math.max(top, coverTitle.getBoundingClientRect().bottom - box.top + 10 + COVER_PIN_ROOM);
  // 图例展开时会往上长一大截，那是读者自己点开的，不跟着它让
  const legend = $<HTMLDetailsElement>('#legend');
  // 封面上底下压着一句话和按钮，全省摆在它们上面
  const coverFoot = $<HTMLElement>('#map-main').classList.contains('cover-on') ? document.querySelector<HTMLElement>('.cover-foot') : null;
  const tops = [$<HTMLElement>('#map-hint'), $<HTMLElement>('#map-credit'), ...(legend.open ? [] : [legend]), ...(coverFoot ? [coverFoot] : [])]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.height > 0)
    .map((r) => r.top);
  // 贴底面板盖住的（全开时不让：地图几乎全被盖住，让了也看不见）；至少给地图留 160 像素
  const sheetTop = sheet.coverTop();
  if (sheetTop !== null) tops.push(Math.max(sheetTop, box.top + top + 160));
  const bottom = box.bottom - Math.min(box.bottom, ...tops) + 6;
  view.setInsets(Math.round(top), Math.round(bottom), undefined, animate);
}

// ---------- 从别的页面带“#单位 id”进来（如建筑页的“附近”），直接打开它的名片 ----------
function openFromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (byId.has(id)) select(id, new URLSearchParams(location.search).get('hall') ?? undefined);
}
// ---------- 右栏分成探索、年代、筛选三页（2026-12-14 按外部评估 4.3，作者看过样片采用） ----------
setupTabs();
function setupTabs() {
  const filters = $<HTMLElement>('#filters');

  // 探索：几条入口（本项目建议，只指到站里已有的页面和功能，说明里的年代取建筑页目录）、精选建筑
  const page = (id: string) => catalog.find((c) => c.id === id)!;
  const clues = $<HTMLElement>('#side-clues ul');
  clues.innerHTML = `
    ${firstPair([page('nanchan'), page('foguang')], esc)}
    <li><a href="./models.html" data-point="${catalog.filter(c => c.tier === 'S').map(c => c.unitId).join(' ')}"><b>九座古建筑，拆开来看</b><small>从唐到元，三维模型一座座换着看</small></a></li>
    <li><a data-point="${page('shengmudian').unitId}" href="./building.html?id=shengmudian"><b>从晋祠圣母殿看北宋殿堂</b><small>${esc(page('shengmudian').name)} · ${esc(page('shengmudian').era)}</small></a></li>
    <li><a data-point="${page('muta').unitId}" href="./building.html?id=muta#keys"><b>看一座木塔怎么搭起来</b><small>${esc(page('muta').name)} · ${esc(page('muta').era)} · 拆结构</small></a></li>
    <li><button type="button" data-clue="routes"><b>四条建议路线，一站站看过去</b><small>晋北、晋中、晋东南、晋南，选一片，地图上连出先后</small></button></li>
    <li><button type="button" data-clue="play"><b>看建筑按年代一座座亮起来</b><small>到“年代”里从唐开始播放</small></button></li>`;
  wireFirst(clues, labelsEl, labelEls);
  const group = (tier: 'S' | 'A', label: string) => {
    const list = catalog.filter((c) => c.tier === tier);
    return `<div class="feat-row"><span class="feat-k">${label} ${list.length}</span><div class="feat-list">${list
      .map((c) => `<button type="button" class="feat" data-unit="${esc(c.unitId)}">${esc(c.name)}</button>`)
      .join('')}</div></div>`;
  };
  $<HTMLElement>('#side-featured').insertAdjacentHTML('beforeend', group('S', '旗舰') + group('A', '标准'));

  const MODES = ['explore', 'time', 'filter'] as const;
  type Mode = (typeof MODES)[number];
  const bar = $<HTMLElement>('.side-tabs');
  const status = $<HTMLElement>('.side-status');
  const tabs = new Map(MODES.map((m) => [m, $<HTMLButtonElement>(`#tab-${m}`)]));
  const panes = new Map(MODES.map((m) => [m, $<HTMLElement>(`#pane-${m}`)]));
  for (const m of MODES) tabs.get(m)!.addEventListener('click', () => show(m, true));
  // 方向键在三个标签间走
  bar.addEventListener('keydown', (e) => {
    const k = MODES.findIndex((m) => tabs.get(m) === document.activeElement);
    if (k < 0 || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    const next = MODES[(k + (e.key === 'ArrowRight' ? 1 : MODES.length - 1)) % MODES.length];
    show(next, true);
    tabs.get(next)!.focus();
  });
  const explore = panes.get('explore')!;
  // 标签条贴在搜索框下面（搜索框自己也吸顶，电脑上 top 是负的）
  const search = $<HTMLElement>('.map-search');
  const header = $<HTMLElement>('.site-header');
  const stick = () => (bar.style.top = `${search.offsetHeight + (parseFloat(getComputedStyle(search).top) || 0)}px`);
  const alignRoute = () => {
    // 页头可能折成两行。封面上的搜索栏隐藏，进入地图后再量。
    if (search.offsetHeight) wrap.style.setProperty('--map-trim', `${header.offsetHeight + search.offsetHeight + 1}px`);
    stick();
    routesEl.style.setProperty('--rt-top', (parseFloat(bar.style.top) + bar.offsetHeight) + 'px');
  };
  const headerSize = new ResizeObserver(alignRoute);
  headerSize.observe(header);
  headerSize.observe(search);
  headerSize.observe(bar);
  alignRoute();

  function show(mode: Mode, remember = false) {
    for (const m of MODES) {
      const on = m === mode;
      tabs.get(m)!.setAttribute('aria-selected', String(on));
      tabs.get(m)!.tabIndex = on ? 0 : -1;
      panes.get(m)!.hidden = !on;
    }
    positionResults();
    if (remember) sessionStorage.setItem('guanjin-side-tab', mode);
  }
  // 进来时：网址里带了哪一类条件就开哪一页；没有就回到这次会话上回看的那页，再没有是“探索”
  const saved = sessionStorage.getItem('guanjin-side-tab') as Mode | null;
  show(
    activeQuery ? 'explore' : state.rank.size || state.cat.size || state.form.size || state.hl.size
      ? 'filter'
      : state.era.size || state.year < MAX
        ? 'time'
        : !state.region.size && saved && panes.has(saved)
          ? saved
          : 'explore',
  );

  for (const b of explore.querySelectorAll<HTMLButtonElement>('.feat')) b.addEventListener('click', () => openResult(byId.get(b.dataset.unit!)!));
  // 精选建筑和完整搜索列表共用预览，方向键逐行读，Esc 只结束预览。
  for (const group of [listEl, $<HTMLElement>('#side-featured')]) {
    const pointAt = (e: Event) => {
      if (selected || !qPop.hidden) return;
      const b = (e.target as Element).closest<HTMLElement>('[data-unit]');
      if (b) previewRow(b);
      else peek.leave(group);
    };
    group.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') pointAt(e); });
    group.addEventListener('pointerleave', () => peek.leave(group));
    group.addEventListener('focusin', pointAt);
    group.addEventListener('focusout', () => peek.leave(group));
    group.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return peek.show();
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const rows = [...group.querySelectorAll<HTMLButtonElement>('button[data-unit]')];
      const i = rows.indexOf(e.target as HTMLButtonElement);
      if (i < 0) return;
      e.preventDefault();
      rows[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    });
  }
  // 搜索框里“按某某筛选”替读者按下的按钮可能在别的页里：跳到那一页，让读者看见按下了什么
  filters.addEventListener('click', (e) => {
    const pane = (e.target as Element).closest<HTMLElement>('.side-pane');
    const m = pane && MODES.find((x) => panes.get(x) === pane);
    if (m && pane.hidden) show(m, true);
  });
  explore.querySelector('[data-clue="routes"]')!.addEventListener('click', () => toRoutes());
  explore.querySelector('[data-clue="play"]')!.addEventListener('click', (e) => {
    // 不让上面那个“跳到按钮所在的页”又翻回探索
    e.stopPropagation();
    show('time', true);
    if (playing === null) playBtn.click();
  });
  status.querySelector('.side-clear')!.addEventListener('click', () => {
    dropPlay();
    for (const set of [state.region, state.rank, state.mark, state.era, state.cat, state.form, state.hl] as Set<string>[]) set.clear();
    if (selected) select(null);
    setSearch('');
    state.year = MAX;
    yearSlider.value = String(MAX);
    syncRegions(true);
    update();
  });

  // 停在哪一年写在地图上（updateTime），不算一项条件：一算，上面多出一行，播放按钮就从指头底下跳走
  // 标签上标出这一页有几项条件，下面逐项列出，能逐个取消或全部清除
  refreshTabs = () => {
    const per: Record<Mode, number> = {
      explore: state.region.size + state.mark.size + Number(!!activeQuery),
      time: state.era.size,
      filter: state.rank.size + state.cat.size + state.form.size + state.hl.size,
    };
    let total = 0;
    for (const m of MODES) {
      const n = per[m];
      total += n;
      const i = tabs.get(m)!.querySelector<HTMLElement>('.side-n')!;
      i.hidden = !n;
      i.textContent = String(n);
    }
    status.hidden = !total;
    const conditions = facets.filter(({ button }) => button.getAttribute('aria-pressed') === 'true').map(({ toggle, label }) => ({ toggle, label }));
    if (activeQuery) conditions.unshift({ label: '搜索 ' + activeQuery, toggle() { setSearch(''); update(); } });
    status.querySelector('span')!.replaceChildren(...conditions.map(({ toggle, label }) => {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = label + ' ×';
      remove.setAttribute('aria-label', '取消筛选 ' + label);
      remove.addEventListener('click', () => {
        toggle();
        (status.querySelector<HTMLElement>('span button') ?? bar.querySelector<HTMLElement>('[aria-selected="true"]'))?.focus({ preventScroll: true });
      });
      return remove;
    }));
  };
  refreshTabs();
}

/** 滚到“片区”和它下面的路线，让开吸在顶上的搜索框和标签条 */
function toRoutes(smooth = true) {
  const search = $<HTMLElement>('.map-search');
  const phone = SHEET_MQ.matches;
  const top = $<HTMLElement>('#f-region').closest('section')!.getBoundingClientRect().top - (phone ? 0 : panelEl.getBoundingClientRect().top);
  const stuck = search.offsetHeight + (parseFloat(getComputedStyle(search).top) || 0) + $<HTMLElement>('.side-tabs').offsetHeight + 8;
  (phone ? window : panelEl).scrollBy({ top: top - stuck, behavior: smooth && !STILL_MOTION ? 'smooth' : 'auto' });
}
// 网址里带了片区（别人发来的）：右栏直接露出路线
if (routeStop && routeAt(routeStop) && !location.hash) {
  aimRoute();
  requestAnimationFrame(() => revealRoute(true));
} else if (!activeQuery && state.region.size && !$<HTMLElement>('#pane-explore').hidden && !savedMap?.scroll && !cover?.shown && !location.hash && !SHEET_MQ.matches) requestAnimationFrame(() => toRoutes(false));

openFromHash();
if (query0.has('search')) {
  const url = new URL(location.href);
  url.searchParams.delete('search');
  url.searchParams.set('map', '');
  history.replaceState(history.state, '', url);
  qInput.focus();
}
window.addEventListener('hashchange', openFromHash);
// 右栏滚到哪儿：名片画好后摆回去（见 saveMap）
if (savedMap?.listScroll && !cover?.shown) listEl.scrollTop = savedMap.listScroll;
if (savedMap?.scroll && !cover?.shown) requestAnimationFrame(() => (panelEl.scrollTop = savedMap.scroll));
