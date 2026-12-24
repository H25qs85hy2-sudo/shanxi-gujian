// 建筑图鉴（2026-12-16，外部评估 11.4）：总目录除了照片图录，还能按线稿、同比例剪影、地图分布、年代排列看同一组建筑。
// “同一组”就是总目录上方筛出来的那些（搜索词、想去 / 去过），换看法时不变。
// 线稿和剪影都用各模型的生成程序现场照出来（剪影的照法和同比例对比页是同一个 renderSilhouette），
// 没有模型的建筑照实写“还没有模型”，不拿通用的示意殿堂顶替。点了才读入这个文件和 three.js。
import { failText } from '../no3d';
import * as THREE from 'three';
import type list from 'virtual:catalog';
import { ENTRIES, type ModelId } from '../compare/entries';
import { COMPARE_MODEL_IDS } from '../compare/ids';
import { formatMeters, opacityFor, PERSON, PERSON_BODY, PERSON_WIDTH, type Shape } from '../compare/layout';
import { renderSilhouette } from '../compare/silhouette';
import { parseEra } from '../map/era';
import { bands } from '../building/timeline';
import type { ModelTable } from '../model/kit';
import { inkDrawing } from '../model/linework';
import { holdPhotos } from '../roof/textures';

type Item = (typeof list)[number];
export type AtlasView = 'line' | 'shape' | 'map' | 'era';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const page = (b: Item) => `./building.html?id=${esc(b.id)}`;
const isModel = (id: string): id is ModelId => (COMPARE_MODEL_IDS as readonly string[]).includes(id);
/** 排先后用的年份：单体有确切年份用它，没有按名录年代取最早的朝代起始年（画成空心，注明“名录年代”） */
const yearOf = (b: Item) => b.year ?? parseEra(b.recordEra).year;

// ---------- 模型：建一次，线稿和剪影共用 ----------
interface Built {
  id: ModelId;
  name: string;
  precision: string;
  group: THREE.Group;
  box: THREE.Box3;
}
const built = new Map<ModelId, Promise<Built>>();
let queue: Promise<unknown> = Promise.resolve();
function model(id: ModelId): Promise<Built> {
  if (!built.has(id)) {
    holdPhotos(); // 剪影、线稿只要形状，贴图不读
    const e = ENTRIES[id];
    // 一座一座建，免得几座同时建把主线程占满
    const p = (queue = queue.then(async () => {
      const [t, m] = await Promise.all([e.table() as Promise<ModelTable & { building: string; precision: string }>, e.build()]);
      await new Promise((r) => setTimeout(r, 0));
      return { id, name: t.building, precision: t.precision, group: m.group, box: new THREE.Box3().setFromObject(m.group) };
    })) as Promise<Built>;
    p.catch(() => built.delete(id));
    built.set(id, p);
  }
  return built.get(id)!;
}
let renderer: THREE.WebGLRenderer | null = null;
const gl = () => (renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }));
const shapes = new Map<ModelId, Shape>();
const drawings = new Map<ModelId, { url: string; aspect: number }>();

/** 这一组里有模型的那些殿（一页讲两座殿的拆开）和没有模型的建筑页 */
function split(items: Item[]) {
  const halls: { b: Item; id: ModelId; main: boolean }[] = [];
  const none: Item[] = [];
  for (const b of items) {
    const ids = b.models.filter(isModel);
    if (!ids.length) none.push(b);
    // 建筑页讲的那座单体（main）写建筑页上的年代；同一页里另一座殿不写，免得把单位的年代安到它头上
    ids.forEach((id) => halls.push({ b, id, main: ENTRIES[id].buildingId === b.buildingId }));
  }
  halls.sort((x, y) => yearOf(x.b) - yearOf(y.b) || Number(y.main) - Number(x.main));
  return { halls, none };
}
const noneNote = (none: Item[], what: string) =>
  none.length
    ? `<p class="ba-none">这 ${none.length} 处还没有模型，不画${what}（不拿通用的示意殿堂顶替）：${none
        .map((b) => `<a href="${page(b)}">${esc(b.name)}</a>`)
        .join('、')}。</p>`
    : '';
const tag = (precision: string) => `<span class="ba-tag${precision === '示意' ? '' : ' ba-tag-model'}">${esc(precision)}</span>`;

let ticket = 0;

export function renderAtlas(root: HTMLElement, view: AtlasView, items: Item[], all: Item[]) {
  const my = ++ticket;
  const alive = () => my === ticket && root.isConnected;
  if (view === 'line') return lineView(root, items, alive);
  if (view === 'shape') return shapeView(root, items, alive);
  if (view === 'map') return mapView(root, items, all);
  return eraView(root, items);
}

// ---------- 线稿 ----------
function lineView(root: HTMLElement, items: Item[], alive: () => boolean) {
  const { halls, none } = split(items);
  root.innerHTML = `<p class="ba-lead">每座按复原模型从左前上方照一张轴测线稿，描的就是模型本身。各图按自己的大小缩放；比大小请看“剪影”。</p>
    <ul class="ba-lines">${halls
      .map(
        ({ b, id, main }) => `<li data-model="${id}"><a href="${page(b)}">
          <span class="ba-art skeleton"></span>
          <span class="ba-cap"><b>${esc(b.name)}</b><span class="ba-hall" data-name></span>
          <span class="ba-meta">${main ? `<span>${esc(b.era)}</span>` : ''}<span data-tag></span></span></span>
        </a></li>`,
      )
      .join('')}</ul>${noneNote(none, '线稿')}`;
  const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#2b2620';
  const done = new Set<ModelId>();
  (async () => {
    for (const { id } of halls) {
      if (done.has(id)) continue;
      done.add(id);
      let m: Built;
      try {
        m = await model(id);
        if (!alive()) return;
        if (!drawings.has(id)) drawings.set(id, inkDrawing(gl(), m.group, 300, ink));
      } catch (error) {
        console.error('线稿读入失败', id, error);
        if (!alive()) return;
        for (const art of root.querySelectorAll<HTMLElement>(`li[data-model="${id}"] .ba-art`)) {
          art.classList.remove('skeleton');
          art.innerHTML = `<p class="ba-wait">${failText('线稿没读出来，刷新再试。')}</p>`;
        }
        continue;
      }
      const d = drawings.get(id)!;
      for (const li of root.querySelectorAll<HTMLElement>(`li[data-model="${id}"]`)) {
        const art = li.querySelector<HTMLElement>('.ba-art')!;
        art.classList.remove('skeleton');
        art.innerHTML = `<img src="${d.url}" alt="${esc(m.name)}的轴测线稿（按复原模型照的）" />`;
        li.querySelector('[data-name]')!.textContent = m.name === li.querySelector('b')!.textContent ? '' : m.name;
        li.querySelector('[data-tag]')!.innerHTML = tag(m.precision);
      }
      await new Promise((r) => setTimeout(r, 0));
    }
  })();
}

// ---------- 同比例剪影 ----------
function shapeView(root: HTMLElement, items: Item[], alive: () => boolean) {
  const { halls, none } = split(items);
  root.innerHTML = `<p class="ba-lead">正面剪影，全部按同一比例画，每行左边是一个 ${PERSON} 米高的人。剪影由各模型的生成程序照出来，和<a href="./compare.html">同比例对比</a>一样；“示意”的画得淡一些。</p>
    <div class="ba-shapes"><p class="ba-wait">正在照剪影…（0 / ${halls.length}）</p></div>${noneNote(none, '剪影')}`;
  const box = root.querySelector<HTMLElement>('.ba-shapes')!;
  (async () => {
    const got: { h: (typeof halls)[number]; m: Built; s: Shape }[] = [];
    for (const h of halls) {
      try {
        const m = await model(h.id);
        if (!shapes.has(h.id)) shapes.set(h.id, renderSilhouette(gl(), m.group, m.box, 'front', 24));
        got.push({ h, m, s: shapes.get(h.id)! });
      } catch (error) {
        console.error('剪影读入失败', h.id, error);
      }
      if (!alive()) return;
      const wait = box.querySelector('.ba-wait');
      if (wait) wait.textContent = `正在照剪影…（${got.length} / ${halls.length}）`;
    }
    if (!alive()) return;
    if (!got.length) {
      box.innerHTML = halls.length ? `<p class="ba-wait">${failText('剪影读入失败，请刷新再试。')}</p>` : '';
      return;
    }
    const draw = () => {
      // 同一个比例：最高的那座在电脑上约 260 像素高、手机上约 190
      const W = box.clientWidth;
      const maxH = Math.max(...got.map(({ s }) => s.h));
      const k = Math.min((innerWidth < 760 ? 190 : 260) / maxH, 40);
      const gap = Math.max(14 / k, 2.5);
      const first = PERSON_WIDTH + gap;
      const rows: (typeof got)[] = [[]];
      let x = first;
      for (const g of got) {
        if (rows.at(-1)!.length && (x + g.s.w) * k > W) {
          rows.push([]);
          x = first;
        }
        rows.at(-1)!.push(g);
        x += g.s.w + gap;
      }
      const px = (m: number) => `${(m * k).toFixed(1)}px`;
      box.innerHTML = rows
        .map((row) => {
          let left = first;
          const rowH = Math.max(PERSON, ...row.map(({ s }) => s.h));
          // 名字签：估一下宽（字数 × 字号），和前一个签撞了就往下错一行
          const ends: number[] = [];
          const figs = row
            .map(({ h, m, s }) => {
              const mid = (left + s.w / 2) * k;
              const half = (Math.max(m.name.length * 13, 96) + 12) / 2;
              let lane = ends.findIndex((e) => mid - half > e);
              if (lane < 0) lane = ends.length;
              ends[lane] = mid + half;
              const html = `<a class="ba-shape" href="${page(h.b)}" style="left:${px(left)};width:${px(s.w)};height:${px(s.h)};opacity:${opacityFor(false, m.precision)};mask-image:url(${s.url});-webkit-mask-image:url(${s.url})" aria-label="${esc(m.name)}正面剪影，宽 ${formatMeters(s.w)} 米、高 ${formatMeters(s.h)} 米（${esc(m.precision)}）"></a>
                <span class="ba-shape-tag" style="left:${px(left + s.w / 2)};--lane:${lane}"><b>${esc(m.name)}</b><small>高 ${formatMeters(s.h)} 米${m.precision === '示意' ? ' · 示意' : ''}</small></span>`;
              left += s.w + gap;
              return html;
            })
            .join('');
          return `<div class="ba-row" style="--lanes:${ends.length}"><div class="ba-canvas" style="height:${px(rowH)}">
            <svg class="ba-person" viewBox="0 0 30 85" style="width:${px(PERSON_WIDTH)};height:${px(PERSON)}" role="img" aria-label="${PERSON} 米高的人"><circle cx="15" cy="7" r="7"/><path d="${PERSON_BODY}"/></svg>${figs}</div></div>`;
        })
        .join('');
      box.insertAdjacentHTML('beforeend', `<p class="ba-scale">比例：<i style="width:${px(10)}"></i> 10 米</p>`);
    };
    draw();
    let w = box.clientWidth;
    const ro = new ResizeObserver(() => {
      if (!alive()) return ro.disconnect();
      if (Math.abs(box.clientWidth - w) > 8) {
        w = box.clientWidth;
        draw();
      }
    });
    ro.observe(box);
  })();
}

// ---------- 地图分布 ----------
const K = Math.cos((37.6 * Math.PI) / 180);
const project = (lng: number, lat: number): [number, number] => [lng * K * 100, -lat * 100];
let outline: Promise<string> | null = null;

function mapView(root: HTMLElement, items: Item[], all: Item[]) {
  root.innerHTML = `<p class="ba-lead">按坐标摆在山西省界里，朱砂方块是旗舰、赭石圆点是标准；灰点是没在这一组里的建筑页。坐标来自 Wikidata，未逐一核实；省界是 OpenStreetMap 简化的示意，非标准地图。要看全部国保和路线，到<a href="./?map">地图</a>。</p><div class="ba-map skeleton"></div>`;
  const box = root.querySelector<HTMLElement>('.ba-map')!;
  outline ??= import('../map/boundaries').then(({ boundaries }) =>
    boundaries.province.rings.map((r) => 'M' + r.map(([x, y]) => project(x, y).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join(''),
  );
  void outline.then((d) => {
    if (!root.contains(box)) return;
    box.classList.remove('skeleton');
    // 省界的范围（投影后）
    const xs: number[] = [], ys: number[] = [];
    for (const m of d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)) {
      xs.push(+m[1]);
      ys.push(+m[2]);
    }
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = 40;
    // 画在 1000 宽的坐标里，字号按这个定
    const s = 1000 / (x1 - x0 + pad * 2);
    const P = (b: Item) => project(b.lng!, b.lat!).map((v, i) => (v - (i ? y0 : x0) + pad) * s) as [number, number];
    const H = (y1 - y0 + pad * 2) * s;
    const picked = new Set(items.map((b) => b.id));
    const others = all.filter((b) => !picked.has(b.id) && b.lat !== null);
    const mine = items.filter((b) => b.lat !== null);
    // 名字：右、左、上、下四个位置里挑不和已放的名字、点相撞的
    const FS = 26;
    const placed: [number, number, number, number][] = mine.map((b) => {
      const [x, y] = P(b);
      return [x - 10, y - 10, x + 10, y + 10];
    });
    const labels = mine
      .sort((a, b) => (a.tier === 'S' ? 0 : 1) - (b.tier === 'S' ? 0 : 1))
      .map((b) => {
        const [x, y] = P(b);
        const w = b.name.replace(/（.*）/, '').length * FS + 8;
        const tries: [number, number, 'start' | 'end' | 'middle'][] = [
          [x + 14, y + FS * 0.35, 'start'],
          [x - 14, y + FS * 0.35, 'end'],
          [x, y - 16, 'middle'],
          [x, y + FS + 12, 'middle'],
          [x + 12, y - 12, 'start'],
          [x + 12, y + FS + 8, 'start'],
          [x - 12, y - 12, 'end'],
          [x - 12, y + FS + 8, 'end'],
        ];
        const rect = ([tx, ty, a]: (typeof tries)[number]): [number, number, number, number] => {
          const l = a === 'start' ? tx : a === 'end' ? tx - w : tx - w / 2;
          return [l, ty - FS, l + w, ty + 4];
        };
        const overlap = (r: [number, number, number, number]) =>
          placed.reduce((sum, p) => sum + Math.max(0, Math.min(r[2], p[2]) - Math.max(r[0], p[0])) * Math.max(0, Math.min(r[3], p[3]) - Math.max(r[1], p[1])), 0);
        const t = tries.reduce((best, t) => (overlap(rect(t)) < overlap(rect(best)) ? t : best));
        placed.push(rect(t));
        return `<text x="${t[0].toFixed(1)}" y="${t[1].toFixed(1)}" text-anchor="${t[2]}">${esc(b.name.replace(/（.*）/, ''))}</text>`;
      })
      .join('');
    const dot = (b: Item, on: boolean) => {
      const [x, y] = P(b);
      const shape = b.tier === 'S' ? `<rect x="${(x - 9).toFixed(1)}" y="${(y - 9).toFixed(1)}" width="18" height="18" class="s"/>` : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8" class="a"/>`;
      return on
        ? `<a href="${page(b)}" aria-label="${esc(b.name)}，${esc(b.place)}"><title>${esc(b.name)} · ${esc(b.era)}</title>${shape}</a>`
        : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" class="off"><title>${esc(b.name)}（不在这一组里）</title></circle>`;
    };
    const tx = (v: number, i: number) => (v - (i ? y0 : x0) + pad) * s;
    const path = d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, a, b) => `${tx(+a, 0).toFixed(1)},${tx(+b, 1).toFixed(1)}`);
    box.innerHTML = `<svg viewBox="0 0 1000 ${H.toFixed(0)}" role="img" aria-label="这一组建筑在山西省内的分布示意">
      <path class="prov" d="${path}"/>
      <g class="dots">${others.map((b) => dot(b, false)).join('')}${mine.map((b) => dot(b, true)).join('')}</g>
      <g class="names" style="font-size:${FS}px">${labels}</g></svg>`;
    const lost = items.filter((b) => b.lat === null);
    if (lost.length) box.insertAdjacentHTML('afterend', `<p class="ba-none">没有坐标、图上没画：${lost.map((b) => esc(b.name)).join('、')}。</p>`);
  });
}

// ---------- 年代排列 ----------
function eraView(root: HTMLElement, items: Item[]) {
  const sorted = [...items].sort((a, b) => yearOf(a) - yearOf(b));
  const start = 600;
  const end = 1912;
  const pct = (y: number) => ((Math.min(end, Math.max(start, y)) - start) / (end - start)) * 100;
  const colors = ['qing', 'ochre', 'accent', 'muted'];
  const shown = bands.filter((b, i) => (bands[i + 1]?.year ?? end) > start && b.year < end);
  const ribbon = shown
    .map((b, i) => {
      const from = Math.max(start, b.year);
      const to = Math.min(end, shown[i + 1]?.year ?? end);
      return to > from ? `<div class="ba-band" style="left:${pct(from)}%;width:${pct(to) - pct(from)}%;--c:var(--${colors[i % colors.length]})"><span>${esc(b.name)}</span></div>` : '';
    })
    .join('');
  const lanes: number[] = [];
  const ticks = sorted
    .map((b) => {
      const x = pct(yearOf(b));
      const free = lanes.findIndex((last) => x - last >= 3.2);
      const lane = free < 0 ? lanes.length : free;
      lanes[lane] = x;
      return `<a class="ba-tick${b.year === null ? ' unsure' : ''}${b.tier === 'S' ? ' s' : ''}" href="${page(b)}" style="left:${x}%;--lane:${lane}" title="${esc(b.name)} · ${esc(b.era)}" aria-label="${esc(b.name)}，${esc(b.era)}"></a>`;
    })
    .join('');
  // 下面按朝代分组列小卡片
  const groups = new Map<string, Item[]>();
  for (const b of sorted) {
    const named = parseEra(b.era);
    const g = b.year === null ? parseEra(b.recordEra).group : Math.abs(named.year - b.year) < 100 ? named.group : parseEra(eraName(b.year)).group;
    groups.set(g, [...(groups.get(g) ?? []), b]);
  }
  const BASE = import.meta.env.BASE_URL + 'photos/';
  root.innerHTML = `<p class="ba-lead">按年代从早到晚排。实心点是有题记或文献的确切年份；空心点是还没定年份、按名录年代的朝代起点摆的，只表示大概的先后。</p>
    <div class="ba-axis-scroll"><div class="ba-axis">
      <div class="ba-ribbon">${ribbon}</div>
      <div class="ba-ticks" style="--lanes:${lanes.length || 1}">${ticks}</div>
      <div class="ba-years">${[700, 900, 1100, 1300, 1500, 1700].map((y) => `<span style="left:${pct(y)}%">${y}</span>`).join('')}</div>
    </div></div>
    ${[...groups]
      .map(
        ([g, list]) => `<section class="ba-era"><h3>${esc(g)}<span>${list.length} 处</span></h3><ol>${list
          .map(
            (b) => `<li><a href="${page(b)}">
            <span class="ba-thumb${b.cover ? '' : ' plain'}">${b.cover ? `<img loading="lazy" src="${BASE + esc(b.cover.replace(/-m\.jpg$/, '-s.jpg'))}" alt=""${b.coverPos ? ` style="object-position:${esc(b.coverPos)}"` : ''} />` : ''}</span>
            <span><b>${esc(b.name)}</b><small>${esc(b.era)}</small><small>${esc(b.place)}</small></span></a></li>`,
          )
          .join('')}</ol></section>`,
      )
      .join('')}`;
}
/** 确切年份落在哪个朝代（取 timeline 的色带，名字给 parseEra 认分组） */
function eraName(year: number) {
  return [...bands].reverse().find((b) => b.year <= year)?.name.split(' · ')[0] ?? '';
}
