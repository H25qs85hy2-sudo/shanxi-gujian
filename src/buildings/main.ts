// 建筑总目录：按片区和建议路线排，路线之外的卡片沿用目录的层级和年代顺序。
// 目录由 scripts/catalog.mjs 从 data/buildings/*.json 收出来（虚拟模块 virtual:catalog），加了建筑页这里自动多一张卡片。
import '../style.css';
import './buildings.css';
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

const count = (t: string) => list.filter((b) => b.tier === t).length;
const markOptions = ['want', 'been'] as const;
/** 筛选用的字：名称、所在地、年代、片区、层级 */
const norm = (t: string) => t.toLowerCase().replace(/[\s·・,，、。（）()“”"]/g, '');
const keyOf = (b: (typeof list)[number]) => norm(b.name + b.place + b.era + b.region + b.tier + '级' + (tierNames[b.tier] ?? ''));
const card = (b: (typeof list)[number], stop?: number) => `<li data-key="${esc(keyOf(b))}" data-unit="${esc(b.unitId)}"><a class="bl-card" href="./building.html?id=${esc(b.id)}">
    <span class="bl-img${b.cover ? '' : ' bl-img--plain'}">
      ${b.cover ? `<img loading="lazy" src="${BASE + esc(b.cover)}" alt="${esc(b.coverAlt)}"${b.coverPos ? ` style="object-position:${esc(b.coverPos)}"` : ''} />` : ''}
      <span class="bl-name">${esc(b.name)}</span>
      ${stop === undefined ? '' : `<span class="bl-stop">第${STOP_NUMBERS[stop - 1] ?? stop}站</span>`}
      <span class="bl-mark" hidden></span>
    </span>
    <span class="bl-text">
      <span class="bl-place">${esc(b.place)}</span>
      <span class="bl-era">${esc(b.era)}</span>
      <span class="bl-card-foot">
        ${b.model ? '<span class="bl-tag">可拆 3D 模型</span>' : ''}
        <span class="bl-tier">${esc(tierNames[b.tier] ?? `${b.tier} 级`)}</span>
      </span>
    </span>
  </a></li>`;

root.innerHTML = `
  <header class="bl-head">
    <h1>建筑</h1>
    <p class="bl-lead">已整理 ${list.length} 处建筑页，含旗舰 ${count('S')} 处和标准 ${count('A')} 处。按四个片区分组，有站号的卡片按本项目建议的路线顺序排。到<a href="./">地图</a>看各站之间的直线距离和其余国保单位。</p>
    <div class="bl-tools">
      <input class="bl-q" id="bl-q" type="search" placeholder="筛选：名称、县市、朝代，如 平顺、辽" autocomplete="off" aria-label="筛选建筑" />
      <nav class="bl-jump" aria-label="片区">${REGIONS.map((r) => `<a href="#${r}">${r}<span>${list.filter((b) => b.region === r).length}</span></a>`).join('')}</nav>
      <div class="bl-marks" role="group" aria-label="按参观标记筛选" hidden>${markOptions.map((m) => `<button type="button" data-mark="${m}" aria-pressed="false">${MARK_LABELS[m]} 0</button>`).join('')}</div>
    </div>
    <p class="bl-none" id="bl-none" hidden>没有对上的建筑页。其余国保在<a href="./">地图</a>上能搜到。</p>
  </header>
  ${REGIONS.map((r, i) => {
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
  }).join('')}`;

reveal(root, '.bl-grid > li');

const q = document.getElementById('bl-q') as HTMLInputElement;
const markGroup = root.querySelector<HTMLElement>('.bl-marks')!;
const markButtons = markGroup.querySelectorAll<HTMLButtonElement>('[data-mark]');
const unitIds = new Set(list.map((b) => b.unitId));
const pickedMarks = new Set<Mark>();
let marked: ReturnType<typeof allMarks> = {};

function filterCards() {
  const k = norm(q.value);
  let any = false;
  for (const sec of root.querySelectorAll<HTMLElement>('.bl-region')) {
    let n = 0;
    for (const li of sec.querySelectorAll<HTMLElement>('.bl-grid > li')) {
      const m = marked[li.dataset.unit!];
      const on = (!k || li.dataset.key!.includes(k)) && (!pickedMarks.size || !!m && pickedMarks.has(m));
      li.hidden = !on;
      if (on) n++;
    }
    sec.hidden = !n;
    any ||= n > 0;
  }
  document.getElementById('bl-none')!.hidden = any;
}

function refreshMarks() {
  marked = marksAvailable() ? allMarks() : {};
  const counts = { want: 0, been: 0 };
  for (const id of unitIds) {
    const m = marked[id];
    if (m) counts[m]++;
  }
  markGroup.hidden = !marksAvailable() || !(counts.want || counts.been);
  if (markGroup.hidden) pickedMarks.clear();
  for (const button of markButtons) {
    const m = button.dataset.mark as Mark;
    button.textContent = `${MARK_LABELS[m]} ${counts[m]}`;
    button.setAttribute('aria-pressed', String(pickedMarks.has(m)));
  }
  for (const li of root.querySelectorAll<HTMLElement>('.bl-grid > li')) {
    const m = marked[li.dataset.unit!];
    const badge = li.querySelector<HTMLElement>('.bl-mark')!;
    badge.hidden = !m;
    badge.textContent = m ? MARK_LABELS[m] : '';
  }
  filterCards();
}

q.addEventListener('input', filterCards);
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
