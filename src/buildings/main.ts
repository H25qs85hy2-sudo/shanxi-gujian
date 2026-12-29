// 建筑总目录：按片区和建议路线排，路线之外的卡片沿用目录的层级和年代顺序。
// 目录由 scripts/catalog.mjs 从 data/buildings/*.json 收出来（虚拟模块 virtual:catalog），加了建筑页这里自动多一张卡片。
import '../style.css';
import './buildings.css';
import { wordsOf } from '../map/search';
import { matchedItem, page, type Item } from './group';
import list from 'virtual:catalog';
import routesJson from '../../data/routes.json';
import { allMarks, MARK_LABELS, MARKS_KEY, marksAvailable, type Mark } from '../marks';
import { reveal } from '../reveal';

const REGIONS = ['晋北', '晋中', '晋东南', '晋南'];
const SECTION_NUMBERS = ['壹', '贰', '叁', '肆'];
const STOP_NUMBERS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const tierNames: Record<string, string> = { S: '旗舰', A: '标准' };
const BASE = import.meta.env.BASE_URL + 'photos/';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const root = document.getElementById('page')!;
// 图鉴的几种看法（2026-12-16，外部评估 11.4）：照片之外的四种在 atlas.ts，点了才读入
type View = 'photo' | 'line' | 'shape' | 'map' | 'era';
const VIEWS: [View, string, string][] = [
  ['photo', '图录', '实拍照片'],
  ['line', '线稿', '按模型描的'],
  ['shape', '剪影', '同一比例'],
  ['map', '地图', '在哪里'],
  ['era', '年代', '从早到晚'],
];

const count = (t: string) => list.filter((b) => b.tier === t).length;
const markOptions = ['want', 'been'] as const;
const card = (b: Item, stop?: number) => `<li data-id="${esc(b.id)}" data-unit="${esc(b.unitId)}"><a class="bl-card" href="${page(b)}">
    <span class="bl-img${b.cover ? '' : b.sketch ? ' bl-img--sketch' : ' bl-img--plain'}">
      ${b.cover ? `<img loading="lazy" src="${BASE + esc(b.cover)}" alt="${esc(b.coverAlt)}"${b.coverPos ? ` style="object-position:${esc(b.coverPos)}"` : ''} />` : ''}
      ${b.sketch ? `<img loading="lazy" src="${import.meta.env.BASE_URL + esc(b.sketch)}" alt="示意线稿，不是照片" /><span class="bl-sketch-tag">示意线稿</span>` : ''}
      <span class="bl-name">${esc(b.name)}</span>
      ${stop === undefined ? '' : `<span class="bl-stop">第${STOP_NUMBERS[stop - 1] ?? stop}站</span>`}
      <span class="bl-mark" hidden></span>
    </span>
    <span class="bl-text">
      <span class="bl-place">${esc(b.place)}</span>
      <span class="bl-era">${esc(b.era)}</span>
      ${b.model ? '<span class="bl-tag">可拆 3D 模型</span>' : ''}
      <span class="bl-tier">${esc(tierNames[b.tier] ?? `${b.tier} 级`)}</span>
    </span>
  </a></li>`;

root.innerHTML = `
  <header class="bl-head">
    <h1>建筑</h1>
    <p class="bl-lead">已整理 ${list.length} 处建筑页，含旗舰 ${count('S')} 处和标准 ${count('A')} 处。按四个片区分组，有站号的卡片按本项目建议的路线顺序排。到<a href="./">地图</a>看各站之间的直线距离和其余国保单位。</p>
    <div class="bl-tools">
      <input class="bl-q" id="bl-q" type="search" placeholder="名称、县市、朝代、看点，如 壁画" autocomplete="off" enterkeyhint="search" aria-label="筛选建筑" />
      <p class="bl-found" id="bl-found" role="status" hidden></p>
      <nav class="bl-jump" aria-label="片区">${REGIONS.map((r) => `<a href="#${r}">${r}<span>${list.filter((b) => b.region === r).length}</span></a>`).join('')}</nav>
      <div class="bl-marks" role="group" aria-label="按参观标记筛选" hidden>${markOptions.map((m) => `<button type="button" data-mark="${m}" aria-pressed="false">${MARK_LABELS[m]} 0</button>`).join('')}</div>
    </div>
    <div class="bl-views" role="group" aria-label="怎么看这一组">${VIEWS.map(([v, label, sub]) => `<button type="button" data-view="${v}" aria-pressed="false"><b>${label}</b><small>${sub}</small></button>`).join('')}</div>
  </header>
  <div class="bl-photo" id="bl-photo">${REGIONS.map((r, i) => {
    const items = list.filter((b) => b.region === r);
    if (!items.length) return '';
    const route = routesJson.routes.find((route) => route.region === r);
    const stops = new Map(route?.stops.map((id, i) => [id, i + 1]));
    const afterRoute = stops.size + 1;
    items.sort((a, b) => (stops.get(a.unitId) ?? afterRoute) - (stops.get(b.unitId) ?? afterRoute));
    const link = route ? `<a href="./?region=${encodeURIComponent(r)}">在地图上看这条路线&nbsp;→</a>` : '';
    return `<section class="bl-region" id="${r}">
      <header class="bl-region-head">
        <h2><span class="sec-no" aria-hidden="true">${SECTION_NUMBERS[i]}</span>${r}</h2>
        <span>${items.length} 处</span>${link}
      </header>
      <ul class="bl-grid">${items.map((b) => card(b, stops.get(b.unitId))).join('')}</ul>
    </section>`;
  }).join('')}</div>
  <div class="bl-atlas" id="bl-atlas" hidden></div>`;

reveal(root, '.bl-grid > li');

const q = document.getElementById('bl-q') as HTMLInputElement;
const markGroup = root.querySelector<HTMLElement>('.bl-marks')!;
const markButtons = markGroup.querySelectorAll<HTMLButtonElement>('[data-mark]');
const unitIds = new Set(list.map((b) => b.unitId));
const pickedMarks = new Set<Mark>();
let marked: ReturnType<typeof allMarks> = {};

let view: View = 'photo';
const atlasBox = document.getElementById('bl-atlas')!;
const photoBox = document.getElementById('bl-photo')!;
const jumpNav = root.querySelector<HTMLElement>('.bl-jump')!;
/** 筛出来的这一组（搜索词、想去 / 去过），几种看法共用 */
const group = new Map<string, Item>();
let atlasKey = '';
function renderView() {
  for (const b of root.querySelectorAll<HTMLButtonElement>('.bl-views [data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  photoBox.hidden = view !== 'photo';
  atlasBox.hidden = view === 'photo';
  jumpNav.hidden = view !== 'photo';
  // 网址跟着写：看法和搜索词（想去、去过是个人标记，不写）
  const url = new URL(location.href);
  if (view === 'photo') url.searchParams.delete('view');
  else url.searchParams.set('view', view);
  if (q.value.trim()) url.searchParams.set('q', q.value.trim());
  else url.searchParams.delete('q');
  if (url.href !== location.href) history.replaceState(history.state, '', url);
  if (view === 'photo') return;
  const items = [...group.values()];
  const key = view + '|' + items.map((b) => b.id + '/' + b.buildingId).join(',');
  if (key === atlasKey) return;
  atlasKey = key;
  if (!items.length) {
    atlasBox.innerHTML = '';
    return;
  }
  void import('./atlas').then(async ({ renderAtlas }) => {
    if (key !== atlasKey || view === 'photo') return;
    const done = renderAtlas(atlasBox, view as Exclude<View, 'photo'>, items, list);
    goBackTo();
    await done;
    goBackTo();
    backY = 0;
  });
}

// 从建筑页返回时回到原来的位置：图录浏览器自己会做；另外四种看法的内容是后画出来的，浏览器恢复时页面还不够高，要记下来等画好再滚。
// 位置记在这一条浏览记录里；读者自己滚过、点过就不再动
let backY = view0IsAtlas() && isReturn() ? Number(history.state?.y) || 0 : 0;
function view0IsAtlas() {
  const v = new URLSearchParams(location.search).get('view');
  return !!v && v !== 'photo';
}
function isReturn() {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === 'back_forward' || nav?.type === 'reload';
}
function goBackTo() {
  if (backY) window.scrollTo({ top: backY, behavior: 'instant' });
}
for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(type, () => (backY = 0), { passive: true });
let scrollTimer = 0;
window.addEventListener('scroll', () => {
  clearTimeout(scrollTimer);
  scrollTimer = window.setTimeout(() => {
    if (!backY) history.replaceState({ ...history.state, y: Math.round(scrollY) }, '');
  }, 200);
}, { passive: true });

const byId = new Map(list.map((b) => [b.id, b]));
const found = document.getElementById('bl-found')!;
function filterCards() {
  const words = wordsOf(q.value);
  group.clear();
  const counts = { want: 0, been: 0 };
  for (const b of list) {
    const item = matchedItem(b, words);
    if (!item) continue;
    const m = marked[b.unitId];
    if (m) counts[m]++;
    if (!pickedMarks.size || (m && pickedMarks.has(m))) group.set(b.id, item);
  }
  for (const button of markButtons) {
    const m = button.dataset.mark as Mark;
    button.textContent = `${MARK_LABELS[m]} ${counts[m]}`;
    button.disabled = !counts[m] && !pickedMarks.has(m);
  }
  const total = group.size;
  const visibleUnits = new Set([...group.values()].map((b) => b.unitId));
  for (const sec of root.querySelectorAll<HTMLElement>('.bl-region')) {
    let n = 0;
    const route = routesJson.routes.find((r) => r.region === sec.id);
    const stops = new Map(route?.stops.map((id, i) => [id, i + 1]));
    const rows = sec.querySelectorAll<HTMLElement>('.bl-grid > li');
    const complete = !!route && route.stops.every((id) => visibleUnits.has(id));
    for (const li of rows) {
      const item = group.get(li.dataset.id!);
      li.hidden = !item;
      if (!item) continue;
      n++;
      const focus = item === byId.get(item.id) ? '' : item.buildingId;
      if ((li.dataset.focus ?? '') !== focus) {
        const template = document.createElement('template');
        template.innerHTML = card(item, stops.get(item.unitId));
        li.replaceChildren(...template.content.firstElementChild!.children);
        li.dataset.focus = focus;
      }
      const stop = li.querySelector<HTMLElement>('.bl-stop');
      if (stop) stop.hidden = !complete;
      const badge = li.querySelector<HTMLElement>('.bl-mark')!;
      const m = marked[item.unitId];
      badge.hidden = !m;
      badge.textContent = m ? MARK_LABELS[m] : '';
    }
    sec.hidden = !n;
    sec.querySelector('.bl-region-head > span')!.textContent = n === rows.length ? `${n} 处` : `${n} / ${rows.length} 处`;
    const link = sec.querySelector<HTMLElement>('.bl-region-head > a');
    if (link) link.hidden = !complete;
    // 片区按钮上的数跟着筛选走；一座都没有的收起来，不然点了没反应
    const jump = jumpNav.querySelector<HTMLElement>(`[href="#${sec.id}"]`)!;
    jump.hidden = !n;
    jump.querySelector('span')!.textContent = String(n);
  }
  found.hidden = !q.value.trim() && !pickedMarks.size;
  found.innerHTML = found.hidden ? '' : total ? `找到 ${total} 处` : '没有对上的建筑页。其余国保在<a href="./?map">地图</a>上能搜到。';
  renderView();
}

function refreshMarks() {
  marked = marksAvailable() ? allMarks() : {};
  markGroup.hidden = !marksAvailable() || ![...unitIds].some((id) => marked[id]);
  if (markGroup.hidden) pickedMarks.clear();
  for (const button of markButtons) button.setAttribute('aria-pressed', String(pickedMarks.has(button.dataset.mark as Mark)));
  filterCards();
}

q.addEventListener('input', filterCards);
// 手机键盘上点“搜索”：收起键盘，露出下面的结果
q.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing && matchMedia('(pointer: coarse)').matches) q.blur();
});
for (const b of root.querySelectorAll<HTMLButtonElement>('.bl-views [data-view]')) {
  b.addEventListener('click', () => {
    view = b.dataset.view as View;
    renderView();
  });
}
{
  const qs = new URLSearchParams(location.search);
  const v = qs.get('view');
  if (VIEWS.some(([x]) => x === v)) view = v as View;
  if (qs.get('q')) q.value = qs.get('q')!;
}
for (const button of markButtons) {
  button.addEventListener('click', () => {
    const m = button.dataset.mark as Mark;
    if (pickedMarks.has(m)) pickedMarks.delete(m);
    else pickedMarks.add(m);
    button.setAttribute('aria-pressed', String(pickedMarks.has(m)));
    filterCards();
  });
}
window.addEventListener('storage', (e) => {
  if (e.key === MARKS_KEY || e.key === null) refreshMarks();
});
window.addEventListener('pageshow', refreshMarks);
refreshMarks();
