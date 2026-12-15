// 现场模式（2026-12-15，外部评估 10.2）：人站在建筑跟前时，一次只看一个看点。
// 全屏铺开：方位图上这一处亮起、按坐标算出的方位一句、实拍、看点正文和出处；上一处、下一处、看过了；
// 看过哪几处、看到第几处记在读者浏览器里（localStorage），下次打开接着看。
// 不另写内容：全用建筑页 JSON 的 onsite.items、方位图和 photos.json。方位一句只是把 at 的坐标换成方向和米数，
// 没有 at 的看点不编站位。不用 GPS。离线：查看这一页和看点照片是否已经在离线缓存里（public/sw.js），可以一次存下。
import { openPhoto, type Photo } from '../map/photos';

export interface FieldItem {
  n: number;
  title: string;
  text: string;
  at?: [number, number];
  far?: boolean;
  hall?: number;
  photo?: string;
  links?: { label: string; url: string }[];
}

export interface FieldOptions {
  /** 建筑页 id，记进度用 */
  pageId: string;
  unitId: string;
  name: string;
  items: FieldItem[];
  photos: Photo[];
  /** 这一处画在哪张方位图上（几张图时按 hall），返回整张 SVG；没有方位图返回空串 */
  plan: (hall?: number) => string;
  /** 方位图原点叫什么：殿身中心、塔身中心、城中心 */
  origin: string;
  /** 每张方位图的标题（一页几座殿时） */
  planTitles?: string[];
  /** 出处的短式（和打印手卡一样） */
  cite: (item: FieldItem) => string;
  kindTag: (item: FieldItem) => string;
  /** 能和模型对上号的照片 → 模型页链接 */
  matchHref?: (photo: string) => string | undefined;
  /** 从第几处开始（看点编号） */
  start?: number;
  onClose?: () => void;
}

const KEY = 'guanjin-field';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const BASE = import.meta.env.BASE_URL;
const mid = (file: string) => `${BASE}photos/${file.replace(/\.jpg$/, '-m.jpg')}`;

interface Saved {
  seen: number[];
  at?: number;
}
function load(id: string): Saved {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Saved>;
    return { seen: all[id]?.seen ?? [], at: all[id]?.at };
  } catch {
    return { seen: [] };
  }
}
function save(id: string, s: Saved) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Saved>;
    all[id] = s;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // 浏览器不让存（隐私模式）就只在这次打开里记
  }
}

/** 这一页看过几处，建筑页按钮上用 */
export function fieldProgress(pageId: string) {
  return load(pageId).seen.length;
}

/** 坐标（x 向东、z 向南，米）换成“东南约 12 米” */
export function direction(at: [number, number], origin: string) {
  const [x, z] = at;
  const d = Math.hypot(x, z);
  if (d < 1.5) return `在${origin}附近`;
  const deg = ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
  const dir = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round(deg / 45) % 8];
  const m = d < 10 ? Math.round(d) : d < 100 ? Math.round(d / 5) * 5 : Math.round(d / 50) * 50;
  return `在${origin}的${dir}，约 ${m} 米`;
}

export function openField(o: FieldOptions) {
  const saved = load(o.pageId);
  const seen = new Set(saved.seen);
  const items = o.items;
  let i = Math.max(0, items.findIndex((it) => it.n === (o.start ?? saved.at ?? items[0].n)));
  const from = document.activeElement as HTMLElement | null;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const el = document.createElement('div');
  el.className = 'bp-field';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `现场模式：${o.name}`);
  const halls = [...new Set(items.map((it) => it.hall ?? 0))];
  const plans = halls.map((h) => [h, o.plan(o.planTitles ? h : undefined)] as const).filter(([, svg]) => svg);
  el.innerHTML = `<div class="fd-box">
    <header class="fd-head">
      <p class="fd-title"><b>${esc(o.name)}</b><small>现场模式</small></p>
      <p class="fd-count tnum" aria-live="polite"></p>
      <button type="button" class="fd-close" aria-label="退出现场模式（Esc）">×</button>
    </header>
    <ol class="fd-dots" aria-label="看点">${items
      .map((it, k) => `<li><button type="button" data-k="${k}" aria-label="第 ${it.n} 处：${esc(it.title)}">${it.n}</button></li>`)
      .join('')}</ol>
    <div class="fd-body">
      <figure class="fd-photo"></figure>
      <div class="fd-side">
        ${
          plans.length
            ? `<div class="fd-map">${plans.map(([h, svg]) => `<div class="fd-sheet" data-hall="${h}">${o.planTitles ? `<p class="fd-sheet-t">${esc(o.planTitles[h] ?? '')}</p>` : ''}${svg}</div>`).join('')}<p class="fd-dir"></p></div>`
            : ''
        }
        <article class="fd-text"></article>
        <p class="fd-offline" aria-live="polite"></p>
      </div>
    </div>
    <footer class="fd-foot">
      <button type="button" class="fd-prev">‹ 上一处</button>
      <button type="button" class="fd-seen" aria-pressed="false"></button>
      <button type="button" class="fd-next">下一处 ›</button>
    </footer>
  </div>`;
  document.body.append(el);
  document.documentElement.classList.add('fd-open');

  const $ = <T extends Element>(s: string) => el.querySelector<T>(s)!;
  const photoBox = $<HTMLElement>('.fd-photo');
  const text = $<HTMLElement>('.fd-text');
  const dir = el.querySelector<HTMLElement>('.fd-dir');
  const count = $<HTMLElement>('.fd-count');
  const seenBtn = $<HTMLButtonElement>('.fd-seen');
  const dots = [...el.querySelectorAll<HTMLButtonElement>('.fd-dots button')];

  const map = el.querySelector<HTMLElement>('.fd-map');
  const side = $<HTMLElement>('.fd-side');
  const show = (k: number, step = 0) => {
    i = (k + items.length) % items.length;
    const it = items[i];
    const ph = it.photo ? o.photos.find((p) => p.file === it.photo) : undefined;
    // 没照片的看点：方位图挪到左边大栏，不空着一大块
    if (map) side.prepend(map);
    photoBox.classList.toggle('fd-empty', !ph);
    photoBox.classList.toggle('fd-has-map', !ph && !!map);
    $('.fd-body').classList.toggle('fd-single', !ph && !map);
    photoBox.innerHTML = ph
      ? `<button type="button" class="fd-photo-open" aria-label="全屏看照片"><img src="${mid(ph.file)}" alt="${esc(ph.caption)}" /></button>
         <figcaption>${esc(ph.caption)}<span>照片：${esc(ph.author)} · ${esc(ph.license)} · <a href="${esc(ph.source)}" target="_blank" rel="noopener">原图</a></span></figcaption>`
      : `<p>${
          it.links?.length
            ? `这一处没有能放进来的照片，照片在外站：${it.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`).join('、')}`
            : '这一处没有照片'
        }</p>`;
    if (ph && !reduce && step) photoBox.animate([{ opacity: 0, translate: `${step * 24}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    if (!ph && map) photoBox.prepend(map);
    photoBox.querySelector('.fd-photo-open')?.addEventListener('click', () => openPhoto(o.unitId, ph!.file));
    const match = ph && o.matchHref?.(ph.file);
    text.innerHTML = `<h3><b class="n">${it.n}</b>${esc(it.title)}</h3>
      <p>${o.kindTag(it)}${esc(it.text)}</p>
      <p class="fd-cite">${o.cite(it)}</p>
      ${match ? `<a class="bp-go" href="${esc(match)}">这张照片和模型对上号&nbsp;→</a>` : ''}`;
    text.scrollTop = 0;
    // 方位图：这一处亮起，看过的淡一点；几张图时只露这一处所在的那张
    for (const sheet of el.querySelectorAll<HTMLElement>('.fd-sheet')) sheet.hidden = Number(sheet.dataset.hall) !== (it.hall ?? 0);
    for (const m of el.querySelectorAll<SVGGElement>('.fd-map .mk')) {
      const n = Number(m.dataset.n);
      m.classList.toggle('on', n === it.n);
      m.classList.toggle('seen', seen.has(n) && n !== it.n);
      m.removeAttribute('tabindex');
    }
    if (dir) dir.textContent = it.at ? `方位图上第 ${it.n} 处，${direction(it.at, o.origin)}（按图上的位置算）` : it.far ? '这一处不在方位图范围内' : '这一处没有在方位图上标位置';
    for (const [k, d] of dots.entries()) {
      d.classList.toggle('seen', seen.has(items[k].n));
      d.toggleAttribute('aria-current', k === i);
    }
    dots[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const on = seen.has(it.n);
    seenBtn.setAttribute('aria-pressed', String(on));
    seenBtn.textContent = on ? '✓ 看过了' : '看过了';
    count.innerHTML = `第 <b>${i + 1}</b> / ${items.length} 处<span> · 已看 ${seen.size}</span>`;
    save(o.pageId, { seen: [...seen], at: it.n });
    const url = new URL(location.href);
    url.searchParams.set('field', String(it.n));
    history.replaceState(history.state, '', url);
  };

  // 退出时网址去掉 field，刷新不再进现场模式
  const clean = () => {
    const url = new URL(location.href);
    url.searchParams.delete('field');
    history.replaceState(history.state, '', url);
  };
  const close = (fromPop = false) => {
    el.remove();
    document.documentElement.classList.remove('fd-open');
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('popstate', onPop);
    if (fromPop || !history.state?.field) clean();
    else {
      window.addEventListener('popstate', clean, { once: true });
      history.back();
    }
    o.onClose?.();
    from?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (document.querySelector('.lightbox')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') show(i + 1, 1);
    else if (e.key === 'ArrowLeft') show(i - 1, -1);
  };
  // 手机上按“后退”退出现场模式，不离开这一页
  const onPop = () => {
    if (!history.state?.field) close(true);
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('popstate', onPop);
  history.pushState({ ...history.state, field: true }, '', location.href);

  $('.fd-close').addEventListener('click', () => close());
  $('.fd-prev').addEventListener('click', () => show(i - 1, -1));
  $('.fd-next').addEventListener('click', () => show(i + 1, 1));
  for (const [k, d] of dots.entries()) d.addEventListener('click', () => show(k, k > i ? 1 : -1));
  for (const m of el.querySelectorAll<SVGGElement>('.fd-map .mk'))
    m.addEventListener('click', () => {
      const k = items.findIndex((it) => it.n === Number(m.dataset.n));
      if (k >= 0) show(k, k > i ? 1 : -1);
    });
  seenBtn.addEventListener('click', () => {
    const n = items[i].n;
    if (seen.has(n)) seen.delete(n);
    else seen.add(n);
    // 标了看过，自动翻到下一处还没看的
    const fresh = seen.has(n) && items.findIndex((it, k) => k > i && !seen.has(it.n));
    if (fresh && fresh > 0) show(fresh, 1);
    else show(i);
  });
  // 照片上左右滑翻页（竖着滑照常滚动）
  let sx = 0;
  let sy = 0;
  photoBox.addEventListener('pointerdown', (e) => {
    sx = e.clientX;
    sy = e.clientY;
  });
  photoBox.addEventListener('pointerup', (e) => {
    const dx = e.clientX - sx;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(e.clientY - sy)) show(i + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  });

  // ---------- 离线 ----------
  const offline = $<HTMLElement>('.fd-offline');
  const shots = [...new Set(items.flatMap((it) => (it.photo ? [mid(it.photo)] : [])))];
  const check = async () => {
    if (!('caches' in window) || !navigator.serviceWorker?.controller) {
      offline.textContent = '这个浏览器（或开发预览）存不了离线资料，到现场要有网络。';
      return;
    }
    const page = await caches.match(location.origin + location.pathname);
    if (!shots.length) {
      offline.textContent = page ? '这一页已存在本机，没网也能打开（这一页的看点没有放进来的照片）。' : '这一页还没存下，到现场要有网络。';
      return;
    }
    const hits = (await Promise.all(shots.map((u) => caches.match(new URL(u, location.href).href)))).filter(Boolean).length;
    const all = hits === shots.length;
    offline.innerHTML = `${page ? '这一页已存在本机，没网也能打开' : '这一页还没存下'}；看点照片 ${hits} / ${shots.length} 张已存下。${
      all ? '' : '<button type="button" class="fd-save">现在存下全部看点照片</button>'
    }<small>只存在这个浏览器里；清理浏览器数据会删掉。</small>`;
    offline.querySelector('.fd-save')?.addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      b.disabled = true;
      let done = 0;
      for (const u of shots) {
        b.textContent = `正在存 ${++done} / ${shots.length}……`;
        try {
          await (await fetch(u)).blob();
        } catch {
          // 没网就跳过，下面重新数
        }
      }
      setTimeout(check, 400);
    });
  };
  check();

  show(i);
  $<HTMLButtonElement>('.fd-close').focus({ preventScroll: true });
}
