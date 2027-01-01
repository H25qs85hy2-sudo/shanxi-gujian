import { galleryMotion } from './photo-return';
// 实拍照片：名片里的轮播和全屏看图。
// 照片来自维基共享资源和 Flickr，授权允许转载（公有领域、CC0、CC BY、CC BY-SA），缩小后存在 public/photos/。
// CC BY / BY-SA 要求署名：名片里不占位置，全屏看图时在说明里小字写。清单和授权由 scripts/check-data.mjs 检查。
import './lightbox.css';
import { backCloses } from '../back';
import { holdFocus } from '../modal';
import photosJson from '../../data/photos.json';

export interface Photo {
  /** public/photos/ 下的路径（大图，长边约 1400 像素）；中图（长边 800）同名加 -m，小图同名加 -s */
  file: string;
  w: number;
  h: number;
  /** 拍的是什么 */
  caption: string;
  /** 类别：全景、立面、屋顶、斗拱、梁架、彩塑、壁画、题记、细部、环境、历史（老照片、方志插图） */
  kind: string;
  /** 拍摄年份（照片说明的是那一年的现状） */
  date?: string;
  author: string;
  license: string;
  /** 原图页面：维基共享资源的文件页或 Flickr 的照片页；本项目作者自己拍的没有（2026-12-17 起） */
  source?: string;
  /** 作者指定的封面（建筑页头图、地图悬浮卡），一个单位最多一张；不写就取第一张横幅照片 */
  cover?: boolean;
  /** 裁切焦点（2026-12-13）：照片铺满一个比例不同的框时，哪一点要留在画面里（0–1，从左上角量）。
   * banner：电脑上的建筑页头图和地图悬浮卡；mobile：手机头图（不写就用 banner）；card：总目录 4:5 卡片。都不写就是居中 */
  focus?: { banner?: [number, number]; mobile?: [number, number]; card?: [number, number]; gallery?: [number, number] };
  /** 塔、碑、匾这类又高又窄的：轮播大图和“到现场必看”小图整张放进框里，两边用同一张虚化垫底，不裁 */
  whole?: boolean;
}

const BASE = import.meta.env.BASE_URL + 'photos/';
const data = (photosJson as unknown as { units: Record<string, Photo[]> }).units;
export const photosOf = (unitId: string): Photo[] => data[unitId] ?? [];
/** 署名里原图链接的字 */
export const sourceName = (p: Photo) => (/^https:\/\/www\.flickr\.com\//.test(p.source ?? '') ? 'Flickr 原图' : '维基共享资源原图');
/** 署名后面接的原图链接（“ · 维基共享资源原图”）；本项目作者自己拍的没有原图页，返回空 */
export const sourceLink = (p: Photo, label = sourceName(p)) =>
  p.source ? ` · <a href="${p.source.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}" target="_blank" rel="noopener">${label}</a>` : '';
const small = (f: string) => f.replace(/\.jpg$/, '-s.jpg');
/** 中图：长边 800 像素，悬浮卡和轮播在普通屏幕上用它，比大图小七八倍 */
const mid = (f: string) => f.replace(/\.jpg$/, '-m.jpg');
const MID = 800;

/** 这次打开页面以来读好过的图：再看到它就从读好的那一级开始，不用又糊一下 */
const loaded = new Set<string>();
const preload = (url: string) => {
  const pre = new Image();
  pre.onload = () => loaded.add(url);
  pre.src = url;
};

/**
 * 换图不等大图：按 urls 的顺序（小图 → 中图 → 大图）一张张读，每张读好、解码完才换上，
 * 所以点了马上先出模糊的小图（小图条里已经读过，几乎不花时间），随后变清楚。第一级换上之前旧图还在，等久了由 waiting 管。
 * 换到别的照片后（isCurrent 返回 false），还没读完的这几张就不再换上。
 * onSwap 在每一级换上时调用：裁切位置、画框尺寸和图一起换，先改的话还没换掉的旧图会跳一下。返回有没有换上过。
 */
async function progressive(img: HTMLImageElement, urls: string[], isCurrent: () => boolean, onSwap: () => void) {
  let shown = false;
  let from = urls.length - 1;
  while (from > 0 && !loaded.has(urls[from])) from--;
  for (const url of urls.slice(from)) {
    const pre = new Image();
    pre.src = url;
    try {
      await pre.decode();
    } catch {
      continue; // 这一级读不到就跳过，接着读下一级
    }
    loaded.add(url);
    if (!isCurrent()) return shown;
    onSwap();
    img.src = url;
    // 第一级是小图，先糊一点，等清楚的换上再淡掉
    img.classList.toggle('is-low', url === urls[0] && urls.length > 1);
    shown = true;
  }
  return shown;
}

/**
 * 新图 0.12 秒还没到（网慢、小图也没读过），就收起旧图、放占位的浅光：图说已经换了，旧图留着会对不上。
 * 占位加在 el 上（.skeleton）。begin 在换图时调用，框里还没有图就马上放；end 在新图换上时调用。
 */
function waiting(el: HTMLElement, img: HTMLImageElement, onWait?: () => void) {
  let timer = 0;
  const on = () => {
    onWait?.();
    el.classList.add('skeleton');
  };
  return {
    begin() {
      clearTimeout(timer);
      if (!img.getAttribute('src')) on();
      else timer = window.setTimeout(on, 120);
    },
    end() {
      clearTimeout(timer);
      el.classList.remove('skeleton');
    },
  };
}

/** 这张照片在 img 当前显示宽度下要读到哪一级：中图够清楚就不读大图 */
function stages(img: HTMLImageElement, p: Photo) {
  const midW = Math.round((p.w * MID) / Math.max(p.w, p.h));
  const box = img.clientWidth || img.parentElement?.clientWidth || 600;
  // 整张放的（whole）只占框的中间一条：3:2 的框，按高度折算
  const need = (p.whole ? ((box / 1.5) * p.w) / p.h : box) * (window.devicePixelRatio || 1);
  const urls = [BASE + small(p.file), BASE + mid(p.file)];
  if (need > midW * 1.1) urls.push(BASE + p.file);
  return urls;
}

/** 空闲时预读前后两张的小图和中图，点“下一张”时就是现成的 */
function preloadAround(list: Photo[], i: number) {
  const run = () => {
    for (const f of [small, mid]) for (const d of [1, -1]) preload(BASE + f(list[(i + d + list.length) % list.length].file));
  };
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 300);
}

/** 封面（建筑页头图、地图悬浮卡）：作者标了 cover 的那张；没标就取第一张横幅照片（照片表里每个单位的第一张一般是全景或正立面），没有横幅的取第一张 */
export function coverOf(unitId: string) {
  const list = photosOf(unitId);
  const p = list.find((q) => q.cover) ?? list.find((q) => q.w >= q.h) ?? list[0];
  return p && { photo: p, small: BASE + small(p.file), mid: BASE + mid(p.file), big: BASE + p.file };
}
/** 裁切焦点写成 object-position（没写就是空串，照 CSS 默认居中） */
export const focusPos = (f?: [number, number]) => (f ? `${Math.round(f[0] * 100)}% ${Math.round(f[1] * 100)}%` : '');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 整张放的照片（whole）垫在底下的虚化图，用小图就够 */
export const backdrop = (p: Photo) => `background-image:url(&quot;${esc(BASE + small(p.file))}&quot;)`;

/** 名片里的轮播：一张大图、左右箭头、一排小图 */
/** start：先显示第几张（建筑页头图已经用了封面，轮播从下一张开始） */
export function galleryPhotos(unitId: string, hall = '') {
  const list = photosOf(unitId);
  return hall ? list.filter((p) => p.caption.startsWith(hall.split('（')[0])) : list;
}
export function galleryBlock(unitId: string, start = 0, hall = '') {
  const list = galleryPhotos(unitId, hall);
  if (!list.length) return '';
  return `<figure class="gallery" data-gallery="${esc(unitId)}" data-photo-hall="${esc(hall)}" data-start="${start % list.length}">
    <div class="g-main">
      <button type="button" class="g-open" title="全屏看图"><span class="photo-back" hidden></span><img alt="" /></button>
      <button type="button" class="g-prev" aria-label="上一张">‹</button>
      <button type="button" class="g-next" aria-label="下一张">›</button>
      <span class="g-count"></span>
    </div>
    <figcaption><span class="tag real">实拍</span><span class="g-cap"></span></figcaption>
    <div class="g-strip">${list
      .map((p, i) => `<button type="button" data-i="${i}" title="${esc(p.caption)}"><img loading="lazy" src="${BASE + small(p.file)}" alt="${esc(p.caption)}"${p.focus?.gallery ? ` style="object-position:${focusPos(p.focus.gallery)}"` : ''} /></button>`)
      .join('')}</div>
  </figure>`;
}

/** 给名片里的轮播接上事件 */
export function wireGallery(root: HTMLElement) {
  const found = root.querySelector<HTMLElement>('[data-gallery]');
  if (!found) return;
  const fig = found;
  const list = galleryPhotos(fig.dataset.gallery!, fig.dataset.photoHall);
  if (list.length === 1) for (const c of fig.querySelectorAll<HTMLElement>('.g-prev,.g-next,.g-strip,.g-count')) c.hidden = true;
  const img = fig.querySelector<HTMLImageElement>('.g-open img')!;
  const strip = [...fig.querySelectorAll<HTMLButtonElement>('.g-strip button')];
  const back = fig.querySelector<HTMLElement>('.photo-back')!;
  let i = 0;
  let token = 0;
  const wait = waiting(img.closest<HTMLElement>('.g-main')!, img);
  function show(n: number) {
    i = (n + list.length) % list.length;
    const p = list[i];
    const mine = ++token;
    wait.begin();
    const swap = () => {
      wait.end();
      img.style.objectPosition = focusPos(p.focus?.gallery);
      img.classList.toggle('is-whole', !!p.whole);
      back.hidden = !p.whole;
      if (p.whole) back.style.backgroundImage = `url("${BASE + small(p.file)}")`;
    };
    progressive(img, stages(img, p), () => mine === token, swap).then((shown) => {
      if (mine !== token) return;
      // 一级都没读到（断网）：交给浏览器显示图说文字，不留上一张
      if (!shown) {
        img.src = BASE + small(p.file);
        wait.end();
      }
      preloadAround(list, i);
    });
    img.alt = p.caption;
    fig.querySelector('.g-cap')!.textContent = p.caption + (p.date ? `（${p.date}）` : '');
    fig.querySelector('.g-count')!.textContent = `${i + 1} / ${list.length}`;
    strip.forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
    // 只横向滚动小图条，不用 scrollIntoView：窗口矮时它会把整页往下拽
    const bar = strip[i].closest<HTMLElement>('.g-strip');
    if (bar) {
      const r = strip[i].getBoundingClientRect(), c = bar.getBoundingClientRect();
      if (r.left < c.left) bar.scrollLeft -= c.left - r.left;
      else if (r.right > c.right) bar.scrollLeft += r.right - c.right;
    }
  }
  fig.querySelector('.g-prev')!.addEventListener('click', () => show(i - 1));
  fig.querySelector('.g-next')!.addEventListener('click', () => show(i + 1));
  for (const b of strip) b.addEventListener('click', () => show(Number(b.dataset.i)));
  const trigger = fig.querySelector<HTMLElement>('.g-open')!;
  trigger.addEventListener('click', () => openLightbox(list, i, show, undefined, undefined, trigger));
  show(Number(fig.dataset.start ?? 0));
}

// ---------- 全屏看图 ----------
// 建筑页只为有读图依据的实拍注册交互。其他页面仍只加载相册本身。
type PhotoLayer = (el: HTMLElement, img: HTMLImageElement, photo: Photo) => () => void;
const layers = new Map<string, PhotoLayer>();
export function registerPhotoLayer(file: string, install: PhotoLayer) {
  layers.set(file, install);
}
let box: HTMLElement | null = null;
function openLightbox(list: Photo[], start: number, onIndex: (i: number) => void, after?: () => void, requestClose?: () => void, trigger?: HTMLElement) {
  if (box) return; // 已经开着
  const el = document.createElement('div');
  box = el;
  el.className = 'lightbox';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '看照片');
  el.innerHTML = `
    <img alt="" />
    <button type="button" class="lb-prev" aria-label="上一张">‹</button>
    <button type="button" class="lb-next" aria-label="下一张">›</button>
    <button type="button" class="lb-close" aria-label="关闭（Esc）">×</button>
    <div class="lb-cap"><p class="lb-title"></p><p class="lb-credit"></p></div>`;
  document.body.append(el);
  const release = holdFocus(el, trigger);
  const img = el.querySelector('img')!;
  const motion = trigger && galleryMotion(el, img, trigger);
  let i = start;
  let token = 0;
  let resize = () => {};
  let clearLayer: (() => void) | undefined;
  const wait = waiting(img, img, () => resize());
  function show(n: number) {
    i = (n + list.length) % list.length;
    const p = list[i];
    clearLayer?.();
    clearLayer = undefined;
    const mine = ++token;
    const next = list[(i + 1) % list.length];
    const frame = () => {
      // 画框按大图的尺寸定，小图、中图放进同一个框，换清楚的时候大小不变
      img.style.setProperty('--w', String(p.w));
      img.style.setProperty('--h', String(p.h));
    };
    resize = frame;
    wait.begin();
    progressive(img, [small, mid, String].map((f) => BASE + f(p.file)), () => mine === token, () => {
      wait.end();
      frame();
      // 小图 → 大图不重复挂载，放大和选中位置不会被重置。
      clearLayer ??= layers.get(p.file)?.(el, img, p);
      motion?.arrive();
    }).then((shown) => {
      if (mine !== token) return;
      if (!shown) {
        img.src = BASE + small(p.file);
        wait.end();
        frame();
      }
      for (const f of [mid, String]) preload(BASE + f(next.file));
    });
    // 前后两张的小图很小，马上读；中图、大图等这一张读完再读，不抢网速
    for (const q of [next, list[(i - 1 + list.length) % list.length]]) preload(BASE + small(q.file));
    img.alt = p.caption;
    el.querySelector('.lb-title')!.textContent = `${i + 1} / ${list.length}　${p.caption}${p.date ? `（${p.date}）` : ''}`;
    el.querySelector('.lb-credit')!.innerHTML = `${esc(p.author)} · ${esc(p.license)}${sourceLink(p)}`;
    onIndex(i);
  }
  function hide() {
    if (!el.isConnected) return;
    motion?.leave();
    token++;
    clearLayer?.();
    el.remove();
    window.removeEventListener('keydown', key, true);
    if (box === el) box = null;
    release();
  }
  function close() {
    if (!el.isConnected) return;
    if (!requestClose) hide();
    leave();
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(i - 1);
    else if (e.key === 'ArrowRight') show(i + 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  window.addEventListener('keydown', key, true);
  const leave = requestClose ?? backCloses(hide, after);
  if (list.length === 1) for (const c of el.querySelectorAll<HTMLElement>('.lb-prev,.lb-next')) c.hidden = true;
  el.querySelector('.lb-prev')!.addEventListener('click', () => show(i - 1));
  el.querySelector('.lb-next')!.addEventListener('click', () => show(i + 1));
  el.querySelector('.lb-close')!.addEventListener('click', close);
  // 点黑底关闭；左右滑动换张
  el.addEventListener('click', (e) => {
    if (e.target === el) close();
  });
  let sx: number | null = null;
  img.addEventListener('pointerdown', (e) => (sx = e.clientX));
  img.addEventListener('pointerup', (e) => {
    if (sx !== null && Math.abs(e.clientX - sx) > 40) show(e.clientX < sx ? i + 1 : i - 1);
    sx = null;
  });
  img.draggable = false;
  show(i);
  el.querySelector<HTMLButtonElement>('.lb-close')!.focus();
  return hide;
}

/** 外层自己管理前进、后退时，只交还实际的关闭函数，不再额外压一条历史。 */
export function openRoutedPhoto(unitId: string, file: string, select: (file: string) => void, requestClose: () => void) {
  const list = photosOf(unitId);
  const i = list.findIndex((photo) => photo.file === file);
  if (i >= 0) return openLightbox(list, i, (n) => select(list[n].file), undefined, requestClose);
}

/** 直接打开某张照片的全屏看图（建筑页的看点小图用），可以左右翻同一单位的其他照片 */
export function openPhoto(unitId: string, file: string, after?: () => void) {
  const list = photosOf(unitId);
  const i = list.findIndex((p) => p.file === file);
  if (i >= 0 && !box) openLightbox(list, i, () => {}, after);
  else after?.();
}
