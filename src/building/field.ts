// 现场模式（2026-12-15，外部评估 10.2）：人站在建筑跟前时，一次只看一个看点。
// 全屏铺开：方位图上这一处亮起、按坐标算出的方位一句、实拍、看点正文和出处；上一处、下一处、看过了；
// 看过哪几处、看到第几处记在读者浏览器里（localStorage），下次打开接着看。
// 不另写内容：全用建筑页 JSON 的 onsite.items、方位图和 photos.json。方位一句只是把 at 的坐标换成方向和米数，
// 没有 at 的看点不编站位。不用 GPS。离线：和建筑页共用离线资料包那一块（offline.ts），一次存下这一页、模型和全部照片。
import './field.css';
import { observePlanMarks } from './plan-marks';
import { mountOffline } from './offline';
import { holdFocus } from '../modal';
import { focusPos, openRoutedPhoto, sourceLink, type Photo } from '../map/photos';

export interface FieldItem {
  n: number;
  title: string;
  text: string;
  at?: [number, number];
  far?: boolean;
  hall?: number;
  photo?: string;
  /** 只显示照片的一截：竖幅照片按这个位置裁成横的 */
  photoPart?: [number, number];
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
  /** 这一页的 3D 叫什么（模型 / 示意 3D / 空），离线资料包的说明用 */
  threeD: string;
  /** 能和模型对上号的照片 → 模型页链接 */
  matchHref?: (photo: string) => string | undefined;
  /** 从第几处开始（看点编号） */
  start?: number;
  /** 建议路线上的下一站，全部看过时给出 */
  next?: () => Promise<{ href: string; name: string; place: string } | undefined>;
  onClose?: (n: number) => void;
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
  const items = o.items;
  const seen = new Set(items.filter(it => Array.isArray(saved.seen) && saved.seen.includes(it.n)).map(it => it.n));
  let i = Math.max(0, items.findIndex((it) => it.n === (o.start ?? saved.at ?? items[0].n)));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let largeMap = false;
  let dismissPhoto: (() => void) | undefined;
  let leaving = false;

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
    <div class="fd-track">
    <ol class="fd-dots" aria-label="看点">${items
      .map((it, k) => `<li><button type="button" data-k="${k}" title="${esc(it.title)}" aria-label="第 ${it.n} 处：${esc(it.title)}">${it.n}</button></li>`)
      .join('')}</ol>
    ${plans.length ? '<button type="button" class="fd-locate" aria-pressed="false">方位图</button>' : ''}
    </div>
    <div class="fd-body">
      <figure class="fd-photo"></figure>
      <div class="fd-side">
        ${
          plans.length
            ? `<div class="fd-map">${plans.map(([h, svg]) => `<div class="fd-sheet" data-hall="${h}">${o.planTitles ? `<p class="fd-sheet-t">${esc(o.planTitles[h] ?? '')}</p>` : ''}${svg}</div>`).join('')}<p class="fd-dir"></p></div>`
            : ''
        }
        <article class="fd-text"></article>
        <div class="fd-offline" aria-live="polite"></div>
      </div>
    </div>
    <p class="fd-note" aria-live="polite" hidden></p>
    <footer class="fd-foot">
      <button type="button" class="fd-prev">‹ 上一处<small></small></button>
      <button type="button" class="fd-seen" aria-pressed="false"></button>
      <button type="button" class="fd-next">下一处 ›<small></small></button>
    </footer>
  </div>`;
  document.body.append(el);
  const release = holdFocus(el);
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
  const body = $<HTMLElement>('.fd-body');
  const note = $<HTMLElement>('.fd-note');
  const locate = el.querySelector<HTMLButtonElement>('.fd-locate');
  const prevTitle = $<HTMLElement>('.fd-prev small');
  const nextTitle = $<HTMLElement>('.fd-next small');

  // 同一张图在桌面可放到主栏，手机可直接调到最前，不另开弹窗。
  function placeMap() {
    const empty = photoBox.classList.contains('fd-empty');
    body.classList.toggle('fd-large-map', largeMap);
    photoBox.classList.toggle('fd-has-map', empty && !!map && !largeMap);
    if (!map || !locate) return;
    if (largeMap) {
      if (body.firstElementChild !== map) body.prepend(map);
      if (photoBox.parentElement !== side) text.after(photoBox);
    } else {
      if (photoBox.parentElement !== body) body.prepend(photoBox);
      const host = empty ? photoBox : side;
      if (host.firstElementChild !== map) host.prepend(map);
    }
    locate.setAttribute('aria-pressed', String(largeMap));
    locate.textContent = largeMap ? '回看点' : '方位图';
  }
  function setMap(expanded: boolean) {
    largeMap = expanded;
    placeMap();
    $('.fd-close').setAttribute('aria-label', largeMap ? '回看点（Esc）' : '退出现场模式（Esc）');
    body.scrollTop = side.scrollTop = photoBox.scrollTop = 0;
    if (!reduce.matches) map?.animate([{ opacity: .6 }, { opacity: 1 }], 180);
  }
  locate?.addEventListener('click', () => {
    if (largeMap) return back();
    history.pushState({ ...history.state, field: { map: true } }, '');
    setMap(true);
  });
  for (const svg of el.querySelectorAll('.fd-map .plan')) svg.setAttribute('role', 'group');

  const planMarks = map && observePlanMarks(map);
  // 一屏露出整数个可点编号，横竖屏切换后当前编号仍在视野中。
  const strip = $<HTMLElement>('.fd-dots');
  const resized = new ResizeObserver(entries => {
    if (entries.some(e => e.target === strip)) {
      const n = Math.max(1, Math.floor(strip.clientWidth / 44));
      strip.style.setProperty('--fd-step', 100 / n + '%');
      dots[i].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
  });
  strip.style.maxWidth = dots.length * 44 + 'px';
  resized.observe(strip);

  // 漏看的翻回去时说一声；全部看过了给出下一站
  let next: Awaited<ReturnType<NonNullable<FieldOptions['next']>>>;
  const showNote = (missed?: number) => {
    const all = items.every((it) => seen.has(it.n));
    note.hidden = !all && !missed;
    if (all) note.innerHTML = `<b>${items.length} 处都看过了</b>${next ? `<a href="${esc(next.href)}">建议路线下一站：${esc(next.name)}<small>${esc(next.place)}</small>&nbsp;→</a>` : ''}`;
    else if (missed) note.textContent = `第 ${missed} 处前面跳过了，翻回来看`;
  };
  void o.next?.().then((n) => {
    next = n;
    if (items.every((it) => seen.has(it.n))) showNote();
  });
  // 每个看点有独立的画框。旧请求即使晚到，也不能替换当前照片和署名。
  function loadPhoto(ph: Photo, step: number) {
    const open = $<HTMLButtonElement>('.fd-photo-open');
    const image = open.querySelector('img')!;
    const status = $<HTMLElement>('.fd-photo-state');
    const load = async (direction: number) => {
      open.setAttribute('aria-disabled', 'true');
      status.textContent = '正在加载照片…';
      open.setAttribute('aria-label', status.textContent);
      image.src = mid(ph.file);
      try {
        await image.decode();
      } catch {
        if (!open.isConnected) return;
        open.removeAttribute('aria-disabled');
        status.textContent = '照片加载失败，点此重试';
        open.setAttribute('aria-label', status.textContent);
        return;
      }
      if (!open.isConnected) return;
      open.removeAttribute('aria-disabled');
      open.classList.remove('fd-pending');
      open.setAttribute('aria-label', '全屏看照片');
      status.textContent = '';
      // Motion Prompt #058 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#058
      if (direction && !largeMap && !reduce.matches) {
        image.animate(
          [{ transform: `translateX(${direction * 12}%)`, opacity: .45 }, { transform: 'none', opacity: 1 }],
          { duration: 340, easing: 'cubic-bezier(.65,0,.35,1)' },
        );
      }
    };
    void load(step);
    open.addEventListener('click', () => {
      if (suppressClick || open.hasAttribute('aria-disabled')) return;
      if (open.classList.contains('fd-pending')) {
        void load(0);
        return;
      }
      history.pushState({ ...history.state, field: { map: largeMap, photo: ph.file } }, '');
      enlarge(ph.file);
    });
  }
  const show = (k: number, step = 0, missed = false) => {
    const was = i;
    i = (k + items.length) % items.length;
    const it = items[i];
    const ph = it.photo ? o.photos.find((p) => p.file === it.photo) : undefined;
    // 没照片的看点：方位图挪到左边大栏，不空着一大块
    if (map?.parentElement === photoBox) side.prepend(map);
    const refocus = photoBox.contains(document.activeElement) || text.contains(document.activeElement);
    photoBox.classList.toggle('fd-empty', !ph);
    $('.fd-body').classList.toggle('fd-single', !ph && !map);
    photoBox.innerHTML = ph
      ? `<button type="button" class="fd-photo-open fd-pending"><img draggable="false" alt="${esc(ph.caption)}"${it.photoPart ? ` class="is-part" style="object-position:${focusPos(it.photoPart)}"` : ''} /><span class="fd-photo-state" role="status"></span></button>
         <figcaption>${esc(ph.caption)}<span>照片：${esc(ph.author)} · ${esc(ph.license)}${sourceLink(ph, '原图')}</span></figcaption>`
      : `<p>${
          it.links?.length
            ? `这一处没有能放进来的照片，照片在外站：${it.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`).join('、')}`
            : '这一处没有照片'
        }</p>`;
    placeMap();
    if (ph) loadPhoto(ph, items[was].photo === ph.file ? 0 : step);
    if (refocus) (ph ? $<HTMLButtonElement>('.fd-photo-open') : dots[i]).focus({ preventScroll: true });
    const match = ph && o.matchHref?.(ph.file);
    text.innerHTML = `<h3><b class="n">${it.n}</b>${esc(it.title)}</h3>
      <p>${o.kindTag(it)}${esc(it.text)}</p>
      <p class="fd-cite">${o.cite(it)}</p>
      ${match ? `<a class="bp-go" href="${esc(match)}">这张照片和模型对上号&nbsp;→</a>` : ''}`;
    // 换了一处就从顶上看起，不停在上一处滚到的地方
    if (i !== was) {
      body.scrollTop = side.scrollTop = photoBox.scrollTop = 0;
      text.getAnimations().forEach(a => a.cancel());
      if (!reduce.matches) text.animate([{ opacity: .55, translate: '0 5px' }, {opacity: 1, translate:'none'}], 200);
    }
    // 方位图：这一处亮起，看过的淡一点；几张图时只露这一处所在的那张
    for (const sheet of el.querySelectorAll<HTMLElement>('.fd-sheet')) sheet.hidden = Number(sheet.dataset.hall) !== (it.hall ?? 0);
    for (const m of el.querySelectorAll<SVGGElement>('.fd-map .mk')) {
      const n = Number(m.dataset.n);
      m.classList.toggle('on', n === it.n);
      m.classList.toggle('seen', seen.has(n) && n !== it.n);
      m.setAttribute('aria-pressed', String(n === it.n));
      m.setAttribute('tabindex', '0');
    }
    showNote(missed ? it.n : undefined);
    if (dir) dir.textContent = it.at ? `方位图上第 ${it.n} 处，${direction(it.at, o.origin)}（按图上的位置算）` : it.far ? '这一处不在方位图范围内' : '这一处没有在方位图上标位置';
    for (const [k, d] of dots.entries()) {
      d.classList.toggle('seen', seen.has(items[k].n));
      if (k === i) d.setAttribute('aria-current', 'step');
      else d.removeAttribute('aria-current');
      d.setAttribute('aria-label', `第 ${items[k].n} 处：${items[k].title}${seen.has(items[k].n) ? '，已看过' : ''}`);
    }
    dots[i].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    prevTitle.textContent = items[(i + items.length - 1) % items.length].title;
    nextTitle.textContent = items[(i + 1) % items.length].title;
    const on = seen.has(it.n);
    seenBtn.setAttribute('aria-pressed', String(on));
    seenBtn.textContent = on ? '✓ 看过了' : '看过了';
    count.innerHTML = `第 <b>${i + 1}</b> / ${items.length} 处<span> · 已看 ${seen.size}</span>`;
    save(o.pageId, { seen: [...seen], at: it.n });
    syncPoint();
  };

  // 看点编号可分享。放大方位图和实拍只记在本次浏览历史里，各占一步。
  function syncPoint() {
    const url = new URL(location.href);
    url.searchParams.set('field', String(items[i].n));
    history.replaceState(history.state, '', url);
  }
  function enlarge(file: string) {
    dismissPhoto = openRoutedPhoto(o.unitId, file, (photo) => {
      if (photo !== history.state?.field?.photo)
        history.replaceState({ ...history.state, field: { map: largeMap, photo } }, '');
    }, back);
  }
  function back() {
    if (leaving) return;
    leaving = true;
    history.back();
  }
  function close() {
    el.remove();
    resized.disconnect();
    planMarks?.disconnect();
    document.documentElement.classList.remove('fd-open');
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('popstate', onPop);
    release();
    requestAnimationFrame(() => {
      if (history.state?.field) return;
      history.scrollRestoration = 'auto';
      o.onClose?.(items[i].n);
    });
  }
  const onKey = (e: KeyboardEvent) => {
    if (leaving || dismissPhoto || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      back();
      return;
    }
    const go = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1
      : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
    if (go === null) return;
    e.preventDefault();
    const moveFocus = (e.target as Element).closest?.('.fd-dots, .mk');
    show(go, go > i ? 1 : -1);
    if (moveFocus) dots[i].focus({ preventScroll: true });
  };
  const onPop = (event: PopStateEvent) => {
    leaving = false;
    const target = event.state?.field;
    const fromPhoto = !!dismissPhoto;
    dismissPhoto?.();
    dismissPhoto = undefined;
    if (!target) return close();
    const fromMap = largeMap && !target.map;
    if (largeMap !== !!target.map) setMap(!!target.map);
    if (fromMap || fromPhoto) {
      // 图上换过看点，退回正文卡片也应看到新位置，不能采用旧记录的编号。
      syncPoint();
      if (fromMap) locate?.focus({ preventScroll: true });
      else {
        const open = el.querySelector<HTMLButtonElement>('.fd-photo-open');
        open?.focus({ preventScroll: true });
        if (!reduce.matches) open?.animate([{boxShadow:'0 0 0 2px var(--accent)'}, {boxShadow:'0 0 0 2px transparent'}], 450);
      }
    } else {
      const n = Number(new URLSearchParams(location.search).get('field'));
      const k = items.findIndex(it => it.n === n);
      if (k >= 0 && k !== i) show(k);
    }
    if (target.photo) enlarge(target.photo);
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('popstate', onPop);
  // 退出时不让浏览器自己摆滚动位置：这期间页面上方读好了东西、变高了，摆回去会错开。
  // 刷新、从别的页退回来时，这一步已经在浏览记录里，不再添，不然“后退”要多按一次
  const restored = history.state?.field;
  if (!restored) {
    // 直达现场模式也先留一条干净的正文地址，退出后刷新不会重新打开。
    const url = new URL(location.href);
    url.searchParams.delete('field');
    history.scrollRestoration = 'manual';
    history.replaceState(history.state, '', url);
    history.pushState({ ...history.state, field: { map: false } }, '');
  }

  $('.fd-close').addEventListener('click', back);
  $('.fd-prev').addEventListener('click', () => show(i - 1, -1));
  $('.fd-next').addEventListener('click', () => show(i + 1, 1));
  for (const [k, d] of dots.entries()) d.addEventListener('click', () => show(k, k > i ? 1 : -1));
  for (const m of el.querySelectorAll<SVGGElement>('.fd-map .mk')) {
    const select = () => {
      const k = items.findIndex(it => it.n === Number(m.dataset.n));
      if (k >= 0 && k !== i) show(k, k > i ? 1 : -1);
    };
    m.addEventListener('click', select);
    m.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        select();
        m.focus({ preventScroll: true });
      }
    });
  }
  seenBtn.addEventListener('click', () => {
    const n = items[i].n;
    if (seen.has(n)) seen.delete(n);
    else seen.add(n);
    // 标了看过，自动翻到下一处还没看的；后面没有了就回到前面跳过的
    const ahead = items.findIndex((it, k) => k > i && !seen.has(it.n));
    const fresh = ahead >= 0 ? ahead : items.findIndex((it) => !seen.has(it.n));
    if (!seen.has(n) || fresh < 0) show(i);
    else show(fresh, fresh > i ? 1 : -1, fresh < i);
  });
  // 实拍或正文横滑翻页。多指、纵向滚动和取消触摸不翻页，松手不会误开大图。
  let drag: { id: number; x: number; y: number } | undefined;
  let suppressClick = false;
  body.addEventListener('pointerdown', e => {
    suppressClick = false;
    drag = undefined;
    if (!e.isPrimary || e.button || !(e.target as Element).closest('.fd-photo-open,.fd-text')
      || (e.target as Element).closest('a') || (e.pointerType === 'mouse' && (e.target as Element).closest('.fd-text'))) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  body.addEventListener('pointercancel', () => { drag = undefined; });
  body.addEventListener('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag = undefined;
    if (Math.abs(dx) <= Math.max(14, 1.5 * Math.abs(dy))) return;
    suppressClick = true;
    window.setTimeout(() => { suppressClick = false; }, 320);
    if (Math.abs(dx) >= 44) show(i + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  });

  // ---------- 离线 ----------
  // 和建筑页“到现场必看”开头那块是同一个（offline.ts），一处存了另一处跟着变
  mountOffline($<HTMLElement>('.fd-offline'), o.pageId, { name: o.name, threeD: o.threeD });

  show(i);
  if (restored?.map && map) setMap(true);
  $<HTMLButtonElement>('.fd-close').focus({ preventScroll: true });
  if (restored?.photo) enlarge(restored.photo);
}
