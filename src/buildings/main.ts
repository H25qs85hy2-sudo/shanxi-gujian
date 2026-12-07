// 建筑总目录：已经做了建筑页的全部建筑，按四个片区排（片区也是推荐路线），每个片区里 S 级在前、按年代早晚。
// 目录由 scripts/catalog.mjs 从 data/buildings/*.json 收出来（虚拟模块 virtual:catalog），加了建筑页这里自动多一张卡片。
import '../style.css';
import './buildings.css';
import list from 'virtual:catalog';
import { reveal } from '../reveal';

const REGIONS = ['晋北', '晋中', '晋东南', '晋南'];
const BASE = import.meta.env.BASE_URL + 'photos/';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const root = document.getElementById('page')!;

const count = (t: string) => list.filter((b) => b.tier === t).length;
/** 筛选用的字：名称、所在地、年代、片区 */
const norm = (t: string) => t.toLowerCase().replace(/[\s·・,，、。（）()“”"]/g, '');
const keyOf = (b: (typeof list)[number]) => norm(b.name + b.place + b.era + b.region + b.tier + '级');
const card = (b: (typeof list)[number]) => `<li data-key="${esc(keyOf(b))}"><a class="bl-card" href="./building.html?id=${esc(b.id)}">
    <span class="bl-img${b.cover ? '' : ' none'}">${
      b.cover ? `<img loading="lazy" src="${BASE + esc(b.cover)}" alt="${esc(b.coverAlt)}" />` : '<span>还没有实拍照片</span>'
    }<span class="bl-tier t-${esc(b.tier)}">${esc(b.tier)} 级</span></span>
    <span class="bl-text">
      <span class="bl-name">${esc(b.name)}</span>
      <span class="bl-meta">${esc(b.place)} · ${esc(b.era)}</span>
      ${b.model ? '<span class="bl-tag">有 3D 模型，可拆开看</span>' : ''}
    </span>
  </a></li>`;

root.innerHTML = `
  <header class="bl-head">
    <h1>建筑</h1>
    <p class="bl-lead">已经做了建筑页的 ${list.length} 处：旗舰 ${count('S')} 处（S 级，有可以拆开看的 3D 模型），标准 ${count('A')} 处（A 级，有图文、示意 3D 和到现场必看清单）。按晋北、晋中、晋东南、晋南四个片区排，一个片区就是一条可以串起来走的路线。其余的国保单位在<a href="./">地图</a>上。</p>
    <div class="bl-tools">
      <input class="bl-q" id="bl-q" type="search" placeholder="筛选：名称、县市、朝代，如 平顺、辽" autocomplete="off" aria-label="筛选建筑" />
      <nav class="bl-jump" aria-label="片区">${REGIONS.map((r) => `<a href="#${r}">${r}<span>${list.filter((b) => b.region === r).length}</span></a>`).join('')}</nav>
    </div>
    <p class="bl-none" id="bl-none" hidden>没有对上的建筑页。其余国保在<a href="./">地图</a>上能搜到。</p>
  </header>
  ${REGIONS.map((r) => {
    const items = list.filter((b) => b.region === r);
    if (!items.length) return '';
    return `<section class="bl-region" id="${r}"><h2>${r}<span>${items.length} 处</span></h2><ul class="bl-grid">${items.map(card).join('')}</ul></section>`;
  }).join('')}`;

reveal(root, '.bl-grid > li');

const q = document.getElementById('bl-q') as HTMLInputElement;
q.addEventListener('input', () => {
  const k = norm(q.value);
  let any = false;
  for (const sec of root.querySelectorAll<HTMLElement>('.bl-region')) {
    let n = 0;
    for (const li of sec.querySelectorAll<HTMLElement>('.bl-grid > li')) {
      const on = !k || li.dataset.key!.includes(k);
      li.hidden = !on;
      if (on) n++;
    }
    sec.hidden = !n;
    any ||= n > 0;
  }
  document.getElementById('bl-none')!.hidden = any;
});
