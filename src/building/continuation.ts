import type { CatalogEntry } from '../../scripts/catalog.d.mts';
import { buildingUrl } from '../page-url';
import './continuation.css';

type Stop = { b: CatalogEntry; region: string };
const stationUrl = ({ b, region }: Stop, chapter: string) => {
  const url = new URL(buildingUrl(b.id));
  url.searchParams.set('route', region);
  url.hash = chapter;
  return url.href;
};

function picture(b: CatalogEntry) {
  const frame = document.createElement('span');
  frame.className = 'rc-picture';
  if (!b.cover && !b.sketch) return frame;
  const img = new Image();
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = '';
  img.src = import.meta.env.BASE_URL + (b.cover ? 'photos/' + b.cover.replace(/-m\.jpg$/, '-s.jpg') : b.sketch);
  if (b.coverPos) img.style.objectPosition = b.coverPos;
  if (!b.cover) frame.classList.add('rc-sketch');
  frame.append(img);
  return frame;
}

// 上一站、下一站沿用原落款的顺序。只记录本次离开的阅读位置，不写参观进度。
export function wireContinuation(root: HTMLElement, footer: HTMLElement, unitId: string, route: { region: string; stops: string[] }, stops: Stop[]) {
  const toc = root.querySelector<HTMLElement>('.bp-toc')!;
  const chapters = [...toc.querySelectorAll<HTMLAnchorElement>(':scope > a')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 760px), (max-height: 540px)');
  const rail = document.createElement('div');
  rail.className = 'rc-rail';
  rail.innerHTML = `<button type="button" class="rc-open" aria-expanded="false" aria-controls="rc-panel">接着读</button>
    <div id="rc-panel">
      <a class="rc-map"></a>
      <div class="rc-tabs" role="group" aria-label="预览相邻建筑">
        <button type="button" aria-pressed="false">上一站</button>
        <button type="button" aria-pressed="true">下一站</button>
      </div>
      <div class="rc-deck"></div>
    </div>`;
  toc.append(rail);
  new ResizeObserver(() => {
    const height = rail.offsetHeight + parseFloat(getComputedStyle(rail).marginTop);
    toc.style.setProperty('--rc-height', height + 'px');
  }).observe(rail);
  // 页尾已有两张完整预览，避免同时出现两组切换。
  new IntersectionObserver(([entry]) => {
    rail.classList.toggle('rc-at-end', entry.isIntersecting);
  }, { threshold: 0.42 }).observe(footer);
  const map = rail.querySelector<HTMLAnchorElement>('.rc-map')!;
  map.href = './?' + new URLSearchParams({ region: route.region, stop: unitId });
  map.textContent = `${route.region}路线 · ${route.stops.indexOf(unitId) + 1}/${route.stops.length} ↗`;
  map.title = '回到地图上的这一站';
  const open = rail.querySelector<HTMLButtonElement>('.rc-open')!;
  const hide = () => open.setAttribute('aria-expanded', 'false');
  open.onclick = () => open.setAttribute('aria-expanded', String(open.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('pointerdown', e => { if (!rail.contains(e.target as Node)) hide(); });
  rail.addEventListener('focusout', e => { if (!rail.contains(e.relatedTarget as Node)) hide(); });
  rail.addEventListener('keydown', e => {
    if (e.key === 'Escape' && compact.matches) { hide(); open.focus({ preventScroll: true }); }
  });
  compact.addEventListener('change', hide);
  const tabs = rail.querySelector<HTMLElement>('.rc-tabs')!;
  const buttons = [...tabs.querySelectorAll('button')];
  const deck = rail.querySelector<HTMLElement>('.rc-deck')!;
  const cards = stops.map(({ b }, i) => {
    const link = document.createElement('a');
    link.className = 'rc-card';
    link.hidden = i === 0;
    const title = document.createElement('b');
    title.textContent = b.name;
    link.append(picture(b), title, document.createElement('span'));
    deck.append(link);
    return link;
  });
  const syncChapter = () => {
    const chapter = toc.querySelector<HTMLAnchorElement>('.fg-sections:not([hidden]) a[aria-current], :scope > a[aria-current]:not([href="#keys"])')
      ?? toc.querySelector<HTMLAnchorElement>(':scope > a[aria-current]') ?? chapters[0];
    cards.forEach((link, i) => {
      link.href = stationUrl(stops[i], chapter.hash);
      link.lastElementChild!.textContent = '读' + chapter.textContent + ' →';
    });
  };
  syncChapter();
  new MutationObserver(syncChapter).observe(toc, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  buttons.forEach((btn, i) => {
    btn.onclick = () => {
      if (!cards[i].hidden) return;
      tabs.classList.toggle('rc-prev', i === 0);
      buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      cards.forEach((c, k) => c.hidden = k !== i);
      cards[i].getAnimations().forEach(a => a.cancel());
      if (!motion.matches) cards[i].animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 200);
    };
  });
  footer.id = 'continue';
  const nav = footer.querySelector<HTMLElement>('.bp-end-nav')!;
  const links = [...nav.querySelectorAll('a')];
  const pick = document.createElement('div');
  pick.className = 'rc-chapters';
  pick.role = 'group';
  pick.ariaLabel = '选择相邻建筑的起读章节';
  nav.before(pick);
  const choices = chapters.slice(0, 5).map((ch, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = i === 0 ? '从头看' : ch.textContent;
    btn.setAttribute('aria-pressed', String(i === 0));
    btn.onclick = () => {
      choices.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      links.forEach((a, k) => {
        a.href = stationUrl(stops[k], i ? ch.hash : '');
        const label = a.querySelector('em')!;
        label.textContent = i ? '读' + ch.textContent : '';
        if (i && !motion.matches) label.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 200);
      });
    };
    pick.append(btn);
    return btn;
  });
  links.forEach((link, i) => {
    const label = document.createElement('em');

    link.append(label);
    link.prepend(picture(stops[i].b));
    link.href = stationUrl(stops[i], '');
  });
  const returnMap = map.cloneNode(true) as HTMLAnchorElement;
  returnMap.className = 'rc-back-map';
  returnMap.textContent = '在地图上看' + route.region + '路线 ↗';
  footer.append(returnMap);

  for (const link of [...cards, ...links, map, returnMap]) {
    link.addEventListener('click', e => {
      if (e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const current = link.closest('footer') ? footer : document.querySelector<HTMLElement>('.bp-sec[id]:target');
      history.replaceState({ ...history.state, readTop: scrollY, readAnchor: current?.id, readOffset: current?.getBoundingClientRect().top }, '');
    });
  }
  const hash = location.hash;
  const top = history.state?.readTop;
  const restore = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type === 'back_forward' && Number.isFinite(top);
  if (restore || (hash && (hash === '#continue' || chapters.some(c => c.hash === hash) || /^#key-(form|grade|structure)$/.test(hash)))) {
    requestAnimationFrame(() => {
      if (location.hash !== hash) return;
      if (restore) {
        const anchor = document.getElementById(history.state?.readAnchor);
        const y = anchor ? scrollY + anchor.getBoundingClientRect().top - history.state.readOffset : top;
        scrollTo({ top: y, behavior: 'instant' });
      } else if (!scrollY || hash === '#continue') {
        document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
      }
    });
  }
}
