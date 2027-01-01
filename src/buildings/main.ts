// 建筑总目录：按片区和建议路线排，路线之外的卡片沿用目录的层级和年代顺序。
// 目录由 scripts/catalog.mjs 从 data/buildings/*.json 收出来（虚拟模块 virtual:catalog），加了建筑页这里自动多一张卡片。
import '../style.css';
import './buildings.css';
import models from 'virtual:models';
import { FORMS, HIGHLIGHTS, REGIONS, units } from '../map/data';
import { ERA_GROUPS } from '../map/era';
import { CATEGORIES, commonQueries, crossLink, hitsFor, matchingHalls, RANK_GROUPS, readFilters, recentQueries, rememberQuery, shareMarks, writeFilters, type Filters } from '../map/discovery';
import { matchedItem, page, type Item } from './group';
import list from 'virtual:catalog';
import routesJson from '../../data/routes.json';
import { allMarks, MARK_LABELS, MARKS_KEY, marksAvailable, setMark, getMark, type Mark } from '../marks';
import { exploration } from './exploration';
import { LOG_KEY } from '../reading-log';
import { reveal } from '../reveal';
import { createReflow } from './reflow';
import { icon } from '../icons';

const filters = readFilters(new URLSearchParams(location.search));
const precision = new Map(models.map((m) => [m.id, m.precision]));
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
const card = (b: Item, stop?: number) => `<li data-id="${esc(b.id)}" data-unit="${esc(b.unitId)}"><a class="bl-card" ${b.focusId ? 'data-discovery' : ''} href="${esc(page(b))}">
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
      ${b.matching && b.matching.length > 1 ? `<span class="bl-more">${b.matching.length} 座符合 · 切换单体 →</span>` : ''}
      ${b.model ? `<span class="bl-tag">可拆 3D · ${esc([...new Set(b.models.map((id) => precision.get(id)))].join('、'))}</span>` : ''}
      <span class="bl-tier">${esc(tierNames[b.tier] ?? `${b.tier} 级`)}</span>
    </span>
  </a>${marksAvailable() ? `<div class="ex-quick" role="group" aria-label="${esc(b.unitName)}参观标记">${markOptions.map(m =>
      `<button type="button" data-visit="${m}" aria-pressed="false">${MARK_LABELS[m]}</button>`).join('')}</div>` : ''}</li>`;

root.innerHTML = `
  <header class="bl-head">
    <h1>建筑</h1>
    <p class="bl-lead">已整理 ${list.length} 处建筑页，含旗舰 ${count('S')} 处和标准 ${count('A')} 处。按四个片区分组，有站号的卡片按本项目建议的路线顺序排。到<a href="./?map" data-discovery>地图</a>看各站之间的直线距离和其余国保单位。</p>
    <div class="bl-tools">
      <div class="bl-search">
        ${icon('search')}
        <input list="bl-options" class="bl-q" id="bl-q" type="search" placeholder="名称、县市、朝代、看点，如 壁画" autocomplete="off" enterkeyhint="search" aria-label="筛选建筑" />
      </div>
      <datalist id="bl-options"></datalist>
      <button type="button" id="bl-clear-recent" hidden>清空最近搜索</button>
      <nav class="bl-jump" aria-label="片区">${REGIONS.map((r) => `<a href="#${r}">${r}<span>${list.filter((b) => b.region === r).length}</span></a>`).join('')}</nav>
      <div class="bl-marks" role="group" aria-label="按参观标记筛选" hidden>${markOptions.map((m) => `<button type="button" data-mark="${m}" aria-pressed="false">${MARK_LABELS[m]} 0</button>`).join('')}</div>
      <div class="bl-controls">
        <div class="bl-rank" role="group" aria-label="快速切换层级">
          ${['', ...RANK_GROUPS.slice(0, 2)].map(t => `<button type="button" data-tier="${t}" aria-label="${t ? '仅看' + t : '全部层级'}">${t || '全部'} <span></span></button>`).join('')}
        </div>
        <div class="bl-selection">
          <details class="bl-filters"><summary>更多筛选</summary></details>
          <div class="bl-active" hidden></div>
          <p class="bl-found" id="bl-found" role="status" hidden></p>
        </div>
      </div>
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
const pickedMarks = filters.mark;
shareMarks(pickedMarks);
const options = root.querySelector<HTMLDataListElement>('#bl-options')!;
const clearRecent = root.querySelector<HTMLButtonElement>('#bl-clear-recent')!;
function suggestions() {
  const recent = recentQueries();
  clearRecent.hidden = !recent.length;
  options.replaceChildren(...[...new Set([...recent, ...commonQueries])].map((term) =>
    new Option(recent.includes(term) ? '最近搜索' : '常用搜索', term)));
}
suggestions();
clearRecent.onclick = () => { rememberQuery(''); suggestions(); q.focus(); };
const active = root.querySelector<HTMLElement>('.bl-active')!;
const facets = root.querySelector<HTMLDetailsElement>('.bl-filters')!;
const sections: [keyof Omit<Filters, 'mark'>, string, readonly string[]][] = [
  ['region', '片区', REGIONS], ['rank', '层级', RANK_GROUPS], ['era', '年代', ERA_GROUPS],
  ['cat', '类别', CATEGORIES], ['form', '形制', FORMS], ['hl', '看点', HIGHLIGHTS],
];
const buttons = sections.flatMap(([key, label, values]) => {
  const row = document.createElement('div');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  row.innerHTML = `<b>${label}</b>`;
  facets.append(row);
  const set = filters[key] as Set<string>;
  return values.map((value) => {
    const button = document.createElement('button');
    button.type = 'button';
    row.append(button);
    button.onclick = () => {
      if (set.has(value)) set.delete(value);
      else set.add(value);
      filterCards();
    };
    return { set, value, button, single: { ...filters, [key]: new Set([value]) } };
  });
});
// 长筛选面板末尾也能回到结果，不必向上翻找开关。
const seeResults = document.createElement('button');
seeResults.type = 'button';
seeResults.className = 'bl-results';
facets.append(seeResults);
seeResults.onclick = () => {
  facets.open = false;
  const start = found.hidden ? root.querySelector<HTMLElement>('.bl-views')! : found;
  const focus = root.querySelector<HTMLButtonElement>('.bl-views [aria-pressed="true"]')!;
  focus.focus({ preventScroll: true });
  start.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
};
facets.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !facets.open) return;
  facets.open = false;
  facets.querySelector('summary')!.focus();
});
let marked: ReturnType<typeof allMarks> = {};

let view: View = 'photo';
const atlasBox = document.getElementById('bl-atlas')!;
const photoBox = document.getElementById('bl-photo')!;
const reflow = createReflow(photoBox);
const quick = [...root.querySelectorAll<HTMLButtonElement>('.bl-rank button')];
for (const button of quick) {
  button.onclick = () => {
    const rank = RANK_GROUPS.find(t => t === button.dataset.tier);
    filters.rank.clear();
    if (rank) filters.rank.add(rank);
    filterCards();
  };
}
const jumpNav = root.querySelector<HTMLElement>('.bl-jump')!;
/** 筛出来的这一组（搜索词、想去 / 去过），几种看法共用 */
const group = new Map<string, Item>();
let atlasKey = '';
function renderView() {
  for (const b of root.querySelectorAll<HTMLButtonElement>('.bl-views [data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  if (view !== 'photo') reflow.stop();
  photoBox.hidden = view !== 'photo';
  atlasBox.hidden = view === 'photo';
  jumpNav.hidden = view !== 'photo';
  // 网址跟着写：看法和搜索词（想去、去过是个人标记，不写）
  const url = new URL(location.href);
  if (view === 'photo') url.searchParams.delete('view');
  else url.searchParams.set('view', view);
  writeFilters(url.searchParams, filters, q.value.trim());
  const href = crossLink(true, url.searchParams);
  for (const a of document.querySelectorAll<HTMLAnchorElement>('.site-nav a[href^="./?map"], .bl-lead a, #bl-found a')) {
    a.dataset.discovery = '';
    a.setAttribute('href', href);
  }
  for (const a of document.querySelectorAll<HTMLAnchorElement>('.bl-region-head > a')) {
    const params = new URLSearchParams(url.search);
    params.set('region', a.closest('.bl-region')!.id);
    a.dataset.discovery = '';
    a.setAttribute('href', crossLink(true, params));
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
  // 更新网址后再生成单体链接，避免带上上一次输入的关键词。
  for (const b of group.values()) {
    if (b.focusId) root.querySelector(`.bl-grid li[data-id="${b.id}"] a`)?.setAttribute('href', page(b));
  }
  if (view === 'photo') return;
  const items = [...group.values()];
  const key = view + '|' + url.search + '|' + items.map((b) => b.id + '/' + b.buildingId).join(',');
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

const byUnit = new Map(list.map((b) => [b.unitId, b]));
const pages = units.filter((u) => byUnit.has(u.id));
const byId = new Map(list.map((b) => [b.id, b]));
const found = document.getElementById('bl-found')!;
let ready = false;
function filterCards() {
  const arrange = ready && view === 'photo' ? reflow.capture() : undefined;
  ready = true;
  const hits = hitsFor(q.value);
  group.clear();
  const counts = { want: 0, been: 0 };
  const noMarks = { ...filters, mark: new Set<Mark>() };
  let all = 0;
  for (const u of units) {
    const halls = matchingHalls(u, noMarks, undefined, hits);
    if (!halls) continue;
    const b = byUnit.get(u.id);
    const m = marked[u.id];
    if (m && b) counts[m]++;
    if (pickedMarks.size && (!m || !pickedMarks.has(m))) continue;
    all++;
    if (b) group.set(b.id, matchedItem(b, halls));
  }
  const chips: HTMLButtonElement[] = [];
  const ranks = new Map<string, number>();
  for (const { set, value, button, single } of buttons) {
    const n = pages.filter((u) => matchingHalls(u, single, marked[u.id], hits)).length;
    if (set === filters.rank) ranks.set(value, n);
    button.textContent = `${value} ${n}`;
    button.disabled = !n && !set.has(value);
    button.setAttribute('aria-pressed', String(set.has(value)));
    if (set.has(value)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      if (set === filters.rank && filters.rank.size === 1) chip.className = 'bl-rank-chip';
      chip.textContent = value + ' ×';
      chip.setAttribute('aria-label', '取消筛选 ' + value);
      chip.onclick = () => { button.click(); (active.querySelector('button') ?? q).focus({ preventScroll: true }); };
      chips.push(chip);
    }
  }
  for (const button of quick) {
    const rank = RANK_GROUPS.find(t => t === button.dataset.tier);
    const n = rank ? ranks.get(rank)! : [...ranks.values()].reduce((sum, count) => sum + count, 0);
    button.querySelector('span')!.textContent = String(n);
    button.disabled = !!rank && !n;
    button.setAttribute('aria-label', (rank ? '仅看' + rank : '全部层级') + '，' + n + ' 处');
    button.setAttribute('aria-pressed', String(rank ? filters.rank.size === 1 && filters.rank.has(rank) : !filters.rank.size));
  }
  active.hidden = !chips.length;
  active.replaceChildren(...chips);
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
      const focus = item === byId.get(item.id) ? '' : item.matching?.map((h) => h.id).join(',') ?? '';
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
      for (const btn of li.querySelectorAll<HTMLButtonElement>('[data-visit]'))
        btn.setAttribute('aria-pressed', String(m === btn.dataset.visit));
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
  seeResults.textContent = total ? `查看 ${total} 处建筑` : '收起筛选';
  found.hidden = !q.value.trim() && !pickedMarks.size && !chips.length;
  found.innerHTML = found.hidden ? '' : `<span>${total ? `找到 <b>${total}</b> 处建筑页` : '没有符合的建筑页'}</span><span class="bl-dot"> · </span>${all ? `<a href="./?map">地图名录 ${all} 条&nbsp;→</a>` : '<span>名录也无匹配</span>'} <button type="button">清除全部条件</button>`;
  const clear = found.querySelector('button');
  if (clear) clear.onclick = () => {
    for (const set of Object.values(filters)) set.clear();
    q.value = '';
    refreshMarks();
    q.focus();
  };
  renderView();
  arrange?.();
}

const renderRecords = exploration(root, refreshMarks);
photoBox.addEventListener('click', e => {
  const button = (e.target as Element).closest<HTMLButtonElement>('[data-visit]');
  if (!button) return;
  const row = button.closest<HTMLElement>('li')!;
  const id = row.dataset.unit!;
  const m = button.dataset.visit as Mark;
  setMark(id, getMark(id) === m ? null : m);
  refreshMarks();
  if (row.hidden) (markGroup.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? q).focus();
});

function refreshMarks() {
  renderRecords();
  marked = marksAvailable() ? allMarks() : {};
  markGroup.hidden = !marksAvailable() || !(pickedMarks.size ? units : pages).some((u) => marked[u.id]);
  if (markGroup.hidden) pickedMarks.clear();
  for (const button of markButtons) button.setAttribute('aria-pressed', String(pickedMarks.has(button.dataset.mark as Mark)));
  filterCards();
}

q.addEventListener('input', filterCards);
function rememberResult() {
  if (q.value.trim() && group.size) { rememberQuery(q.value.trim()); suggestions(); }
}
root.addEventListener('click', (e) => {
  if ((e.target as Element).closest('.bl-card, #bl-found a, #bl-atlas a')) rememberResult();
});
window.addEventListener('keydown', (e) => {
  if (document.querySelector('.ex-drawer[open]') || e.key !== '/' || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('input,textarea,select,[contenteditable]')) return;
  e.preventDefault();
  q.focus();
  q.select();
});
// 手机键盘上点“搜索”：收起键盘，露出下面的结果
q.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) rememberResult();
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
  else if (e.key === LOG_KEY) renderRecords();
});
window.addEventListener('pageshow', refreshMarks);
refreshMarks();
