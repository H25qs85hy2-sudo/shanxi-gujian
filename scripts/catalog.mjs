// 建筑页目录：从 data/buildings/*.json 和 curated.json、units.json、photos.json 收出每座建筑页的名字、层级、片区、年代、封面。
//
// 页头导航的“建筑”下拉、建筑总目录页（buildings.html）、地图名片的“打开建筑页”都用它，
// 所以新做一座建筑页只要加 JSON，不用再到 13 个 .html 和代码里一处处登记。
// vite.config.ts 在构建时调用：导航直接写进每个页面的 HTML，目录作为虚拟模块 virtual:catalog 给页面代码用。
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMPARE_MODEL_IDS as order } from '../src/compare/ids.ts';
import { sealSvg } from './seal.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

const cutoutOf = (cutouts, id) => (cutouts.units ?? cutouts)[id];

export const REGIONS = ['晋北', '晋中', '晋东南', '晋南'];

/** 一页讲几座殿的（数据里写了 halls）：各座的朝代按先后连起来，“辽金”。只写一座的年代会安到头图拍的另一座头上 */
function hallsEra(b, buildings = []) {
  const halls = (b.halls ?? []).map((h) => buildings.find((x) => x.id === h)).sort((x, y) => (x.year?.value ?? 0) - (y.year?.value ?? 0));
  return [...new Set(halls.map((h) => h.year?.label[0]).filter(Boolean))].join('');
}

export function catalog() {
  const curated = read('data/curated.json').units;
  const unitsRaw = read('data/units.json');
  const units = new Map((Array.isArray(unitsRaw) ? unitsRaw : unitsRaw.units).map((u) => [u.id, u]));
  const photos = read('data/photos.json').units;
  const cutouts = read('data/cutouts.json');
  const list = [];
  for (const f of readdirSync(join(ROOT, 'data/buildings')).filter((n) => n.endsWith('.json')).sort()) {
    const b = read('data/buildings/' + f);
    const u = units.get(b.unitId);
    const c = curated[b.unitId] ?? {};
    const bd = c.buildings?.find((x) => x.id === b.buildingId);
    const ph = photos[b.unitId] ?? [];
    // 封面的取法和 src/map/photos.ts 的 coverOf 一样
    const cover = ph.find((q) => q.cover) ?? ph.find((q) => q.w >= q.h) ?? ph[0];
    // 单体图只取说明以该殿名开头的实拍，保持清单中的顺序和署名。
    const hallPhoto = (h) => {
      const p = ph.find((x) => x.caption.startsWith(h.name.split('（')[0]));
      return p && { file: p.file, caption: p.caption, pos: p.focus?.card ? pos(p.focus.card) : '' };
    };
    list.push({
      id: b.id,
      unitId: b.unitId,
      buildingId: b.buildingId,
      name: b.name,
      tier: c.tier ?? c.suggested ?? '',
      region: u?.region ?? '',
      place: b.place ?? '',
      year: bd?.year?.value ?? null,
      // 页面上写的年代：讲几座殿的写各座朝代，单体有确切年份写年份，没有就照录名录
      era: hallsEra(b, c.buildings) || (bd?.year?.label ?? (u ? `名录作“${u.record.era}”` : '')),
      // buildingId 那座单体自己的年代：总目录的线稿一座殿一张，写它自己的
      hallEra: bd?.year?.label ?? '',
      model: !!(b.model || b.models?.length),
      models: b.model ? [b.model] : (b.models ?? []).map((m) => m.id),
      lat: u?.location?.lat ?? null,
      lng: u?.location?.lng ?? null,
      recordEra: u?.record?.era ?? '',
      cover: cover ? cover.file.replace(/\.jpg$/, '-m.jpg') : null,
      // 4:5 卡片的裁切焦点（photos.json 的 focus.card），写成 object-position；没写是空串
      coverPos: cover?.focus?.card ? `${Math.round(cover.focus.card[0] * 100)}% ${Math.round(cover.focus.card[1] * 100)}%` : '',
      coverAlt: cover?.caption ?? '',
      // 没有合用照片的（稷王庙、开化寺）用封面那张示意线稿
      sketch: !cover && cutoutOf(cutouts, b.unitId)?.render ? cutoutOf(cutouts, b.unitId).file : null,
      // 按单体保留年代、形制和看点，不能把同一处两座殿的资料拼在一起。
      unitName: u.name,
      highlights: c.highlights?.value ?? [],
      halls: (c.buildings ?? []).map((h) => ({
        id: h.id, name: h.name, era: h.year?.label ?? '', year: h.year?.value ?? null,
        forms: h.form?.value ?? [], highlights: h.highlights?.value ?? [],
        photo: c.buildings.length > 1 ? hallPhoto(h) : undefined,
        model: b.model ? (h.id === b.buildingId ? b.model : undefined)
          : b.models?.find((m) => read(`data/models/${m.id}.json`).building.endsWith(h.name))?.id,
      })),
      review: b.review ?? '',
    });
  }
  // 排序：S 级在前，同级按年代早晚，年代没定的排在后面
  const rank = (t) => ({ S: 0, A: 1 })[t] ?? 2;
  list.sort((a, b) => rank(a.tier) - rank(b.tier) || (a.year ?? 9999) - (b.year ?? 9999) || a.id.localeCompare(b.id));
  return list;
}

/** 有模型页的几座：名字照参数表，年代照单体（没有确切年份就照录名录），page 是讲它的建筑页。模型页“换一座”用（虚拟模块 virtual:models） */
export function modelList(list = catalog()) {
  const curated = read('data/curated.json').units;
  // 从早到晚的顺序只在 src/compare/ids.ts 一处写
  return list.flatMap((b) =>
    b.models.map((id) => {
      const name = read(`data/models/${id}.json`).building;
      const all = curated[b.unitId]?.buildings ?? [];
      const bd = all.find((x) => name.endsWith(x.name)) ?? all.find((x) => x.id === b.buildingId);
      return { id, name, precision: read(`data/models/${id}.json`).precision, era: bd?.year ? bd.year.label.split('（')[0] : `名录作“${b.recordEra}”`, page: b.id };
    }),
  ).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

/** 嵌在别的页里（?bare）：脚本还在路上时就先收起页头和面板，不闪出整个模型页（src/nanchan/nanchan.css） */
const BARE = `<script>if(/[?&]bare\\b/.test(location.search))document.documentElement.classList.add('bare')</script>`;

/** 从模型总页点进来（?look=museum）：脚本还在路上时底色、页头就先和总页的展台一样（src/style.css 的 .on-stand） */
const STAND = `<script>{const q=new URLSearchParams(location.search);if(q.get('look')==='museum'&&!q.has('bare'))document.documentElement.classList.add('on-stand')}</script>`;

/** 模型读好之前先立着的剪影（样式在 src/style.css 的 .shape-wait）。写进页面 HTML，脚本还在路上时就看得到；
 *  读好后 viewer.ts 让它淡掉。地图名片的小窗在 src/map/main.ts 里用同一套 */
export function shapeWait(id) {
  return `<div class="shape-wait" aria-hidden="true"><i style="-webkit-mask-image:url(./shapes/${id}.webp);mask-image:url(./shapes/${id}.webp)"></i><p>正在读入模型…</p></div>${BARE}${STAND}`;
}

/** 一座模型的尺寸参数合成的短签名：模型总页的剪影（data/model-shapes.json）是照哪一版参数照的 */
export function modelSignature(id) {
  const params = read(`data/models/${id}.json`).params;
  return createHash('sha1').update(JSON.stringify(Object.entries(params).map(([k, p]) => [k, p.value]))).digest('hex').slice(0, 8);
}

// 建筑页的“先出头图”（2026-12-14 按外部评估 7.3）：页面脚本和这一页的 JSON 还在路上时，
// building.html 末尾一段内联小脚本按网址里的 id 先把头图照片、竖排名字和年代签摆上（和 main.ts 画的头图同一套结构、同一张中图），
// 页面画好时 main.ts 接着用这块头图，不重画照片。这里按 id 预先拼好这块 HTML。
const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pos = (f) => `${Math.round(f[0] * 100)}% ${Math.round(f[1] * 100)}%`;
export function earlyBannerScript() {
  const curated = read('data/curated.json').units;
  const unitsRaw = read('data/units.json');
  const units = new Map((Array.isArray(unitsRaw) ? unitsRaw : unitsRaw.units).map((u) => [u.id, u]));
  const photos = read('data/photos.json').units;
  const html = {};
  for (const f of readdirSync(join(ROOT, 'data/buildings')).filter((n) => n.endsWith('.json'))) {
    const b = read('data/buildings/' + f);
    const u = units.get(b.unitId);
    const bd = curated[b.unitId]?.buildings?.find((x) => x.id === b.buildingId);
    const ph = photos[b.unitId] ?? [];
    const cover = ph.find((q) => q.cover) ?? ph.find((q) => q.w >= q.h) ?? ph[0];
    // 以下照 src/building/main.ts 的 render() 画头图
    const main = b.name.replace(/（.*）$/, '');
    const alt = b.name.slice(main.length);
    const len = [...main].length + [...alt].length * 0.5;
    const seal = hallsEra(b, curated[b.unitId]?.buildings) || (bd?.year ? bd.year.label.split('（')[0] : (u?.record.era ?? ''));
    const fo = cover?.focus;
    const style = [fo?.banner && `--focus:${pos(fo.banner)}`, (fo?.mobile ?? fo?.banner) && `--focus-m:${pos(fo.mobile ?? fo.banner)}`].filter(Boolean).join(';');
    const media = cover
      ? `<div class="bp-banner-media"><img class="bp-banner-img" src="./photos/${escHtml(cover.file.replace(/\.jpg$/, '-m.jpg'))}" alt="${escHtml(cover.caption)}" fetchpriority="high" style="${style}" /></div>`
      : b.sketch
        ? `<figure class="bp-banner-sketch"><img src="./${escHtml(b.sketch)}" alt="示意线稿，不是照片" /><figcaption>示意线稿 · ${escHtml(b.sketchNote)}</figcaption></figure>`
        : '';
    html[b.id] = `<section class="bp-banner bp-early${curated[b.unitId]?.tier === 'A' ? ' bp-standard' : ''}${cover ? '' : ' no-photo'}" aria-label="${escHtml(b.name)}">${media}<div class="bp-banner-in"><h1 style="--name-len:${len}">${escHtml(main)}${alt ? `<small>${escHtml(alt)}</small>` : ''}</h1><p class="bp-era-seal" aria-hidden="true">${escHtml(seal)}</p></div></section>`;
  }
  return `(() => {
  const D = ${JSON.stringify(html).replace(/</g, '\\u003c')};
  const h = D[new URLSearchParams(location.search).get('id') ?? /\\/building-([\\w-]+?)(?:\\.html)?$/.exec(location.pathname)?.[1]];
  const sk = document.querySelector('#page > .bp-skel');
  if (!h || !sk) return;
  sk.insertAdjacentHTML('beforebegin', h);
  sk.querySelector('.bp-skel-banner')?.remove();
})();`;
}

// 手机、平板没有鼠标悬停：第一下点“建筑”“模型”展开下拉，再点一下才进总目录、模型总页；点别处收起。
// 键盘：Tab 到“建筑”“模型”就展开，按 Esc 收起（.shut，移开后解除）；最前面有“跳到正文”，不用每页先过二十多个链接。
// 每页都要用、又只有几行，直接写进页头，不另做模块。
const NAV_TOUCH = `(() => {
  const header = document.currentScript.closest('.site-header');
  const main = document.querySelector.bind(document, 'main');
  document.querySelector('.skip-link').addEventListener('click', (e) => { e.preventDefault(); main().tabIndex = -1; main().focus(); main().scrollIntoView(); });
  const search = header.querySelector('.nav-search');
  if (search && window.self === window.top) document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open], .lightbox')) return;
    e.preventDefault();
    location.href = search.href;
  });
  for (const menu of header.querySelectorAll('.nav-menu')) {
    const top = menu.querySelector(':scope > a');
    const set = (on) => { menu.classList.toggle('open', on); top.setAttribute('aria-expanded', String(on)); };
    menu.addEventListener('focusin', () => top.setAttribute('aria-expanded', String(!menu.classList.contains('shut'))));
    menu.addEventListener('focusout', (e) => { if (!menu.contains(e.relatedTarget)) { menu.classList.remove('shut'); top.setAttribute('aria-expanded', String(menu.classList.contains('open'))); } });
    menu.addEventListener('mouseleave', () => menu.classList.remove('shut'));
    top.addEventListener('click', (e) => {
      if (matchMedia('(hover: hover)').matches || menu.classList.contains('open')) return;
      e.preventDefault();
      set(true);
    });
    document.addEventListener('click', (e) => {
      if (menu.classList.contains('open') && !menu.contains(e.target)) { set(false); top.blur(); }
    });
    document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || !menu.matches('.open, :focus-within, :hover') || menu.classList.contains('shut')) return; if (menu.contains(document.activeElement)) top.focus(); menu.classList.add('shut'); set(false); });
  }
})();`.replace(/\n\s*/g, ' ');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * 页头：站名（点了回首页）、副标题、导航。page 是当前页的文件名（不带 .html）。
 * 导航四项：地图（首页）、建筑（悬停展开全部建筑页，点了进总目录；手机上第一下点是展开）、模型（同样展开：九座模型、同比例对比、屋顶变形器，点了进模型总页）、古建入门。
 */
export function siteHeader(page, list = catalog()) {
  // 这几页正文自己有 h1，站名不再占一个；地图、屋顶、模型页的标题从 h2 起，h1 就是站名
  const brand = ['building', 'buildings', 'models', 'intro', 'topic', 'compare'].includes(page) ? 'div' : 'h1';
  const cur = (on) => (on ? ' aria-current="page"' : '');
  const models = modelList(list);
  const isBuilding = page === 'building' || page === 'buildings';
  const isModel = ['models', 'roof', 'compare'].includes(page) || models.some((m) => m.id === page);
  const col = (tier, title) => {
    const items = list.filter((b) => b.tier === tier);
    if (!items.length) return '';
    return `<div class="nav-col"><p class="nav-col-h">${esc(title)}<span>${items.length} 座</span></p><ul>${items
      .map((b) => `<li><a href="./building.html?id=${esc(b.id)}" data-bid="${esc(b.id)}">${esc(b.name)}<span>${esc(b.region)}</span></a></li>`)
      .join('')}</ul></div>`;
  };
  return `<header class="site-header">
      <a class="skip-link" href="#main">跳到正文</a>
      <${brand} class="site-name"><a href="./" title="回首页（地图）">${sealSvg({ attrs: ' class="seal" aria-hidden="true" focusable="false"' })}<span>观晋</span></a></${brand}>
      <p>看懂山西古建筑</p>
      <nav class="site-nav" aria-label="页面">
        <a href="./?map"${cur(page === 'index')}>地图</a>
        <div class="nav-menu">
          <a href="./buildings.html"${cur(isBuilding)} aria-haspopup="true" aria-expanded="false">建筑<span class="nav-caret" aria-hidden="true"></span></a>
          <div class="nav-drop">
            ${page === 'index' || page === 'buildings' ? '' : '<a class="nav-search" href="./?map&search" aria-keyshortcuts="/">搜索国保与单体 →</a>'}
            ${col('S', '旗舰')}
            ${col('A', '标准')}
            <a class="nav-all" href="./buildings.html">全部 ${list.length} 座建筑页，按片区看 →</a>
          </div>
        </div>
        <div class="nav-menu">
          <a href="./models.html"${cur(isModel)} aria-haspopup="true" aria-expanded="false">模型<span class="nav-caret" aria-hidden="true"></span></a>
          <div class="nav-drop nav-models">
            <div class="nav-col"><p class="nav-col-h">拆开看<span>${models.length} 座</span></p><ul>${models
              .map((m) => `<li><a href="./${esc(m.id)}.html"${cur(page === m.id)}>${esc(m.name)}<span>${esc(m.era)}</span></a></li>`)
              .join('')}</ul></div>
            <div class="nav-col"><p class="nav-col-h">比一比、变一变</p><ul>
              <li><a href="./compare.html"${cur(page === 'compare')}>同比例对比<span>谁高谁矮</span></a></li>
              <li><a href="./roof.html"${cur(page === 'roof')}>屋顶变形器<span>六种屋顶</span></a></li>
            </ul></div>
            <a class="nav-all" href="./models.html">模型总页，一座座换着看 →</a>
          </div>
        </div>
        <a href="./intro.html"${cur(page === 'intro' || page === 'topic')}>古建入门</a>
      </nav>
      <script>${NAV_TOUCH}</script>
    </header>`;
}
