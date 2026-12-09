import { sources } from './map/data';

export interface Citation {
  src: string[];
  kind?: string;
  where?: string;
  check?: string;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const sectionNumber = (n: number) =>
  `<span class="sec-no" aria-hidden="true">${'壹贰叁肆伍陆柒捌玖拾'[n - 1] ?? n}</span>`;

const kindTag = (kind: string, label = kind) =>
  `<span class="cite-kind" data-kind="${esc(kind)}">${esc(label)}</span>`;

export function citationKind(f: Citation) {
  if (f.kind === '民间传说') return kindTag(f.kind, '传说');
  if (f.kind === '学界推断') return kindTag(f.kind, '推断');
  return '';
}

function details(f: Citation, origin: string | undefined, full: boolean) {
  const kind = f.kind ? kindTag(f.kind) : '';
  const rows = f.src.map((id) => {
    const s = sources[id];
    const title = `《${esc(s.title)}》`;
    const link = s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${title}</a>` : title;
    const extra = [s.author, full ? s.publisher : undefined, s.date && (!full || !s.publisher?.includes(s.date)) ? s.date : undefined];
    if (f.src.length === 1) extra.push(f.where);
    return `<span class="cite-source">${[link, ...extra.filter((v): v is string => !!v).map(esc)].join('，')}${full && s.note ? `<span class="bp-note">${esc(s.note)}</span>` : ''}</span>`;
  }).join('');
  // 多个出处共用同一个 where，照原文列在一起，免得把页码挂到错的书名上。
  const where = f.where && f.src.length > 1 ? `<span class="cite-source">位置：${esc(f.where)}</span>` : '';
  return `${kind}${origin ? `<span class="cite-origin">${esc(origin)}</span>` : ''}${rows}${where}${f.check ? `<span class="cite-check">待核：${esc(f.check)}</span>` : ''}`;
}

export function createCitations() {
  const entries: { fact: Citation; origin?: string }[] = [];

  // 按页面拼接顺序登记，每条事实只占一个号。
  const ref = (fact: Citation, origin?: string) => {
    const n = entries.push({ fact, origin });
    return `<sup class="cite-ref"><button type="button" id="cite-ref-${n}" data-cite="${n}" aria-label="出处 ${n}" aria-controls="cite-card" aria-expanded="false">${n}</button></sup>`;
  };
  const text = (f: Citation & { text: string }) => `${citationKind(f)}${esc(f.text)}${ref(f)}`;
  const list = () =>
    `<ol class="bp-biblio">${entries.map(({ fact, origin }, i) => {
      const n = i + 1;
      return `<li>${details(fact, origin, true)}<a class="cite-back" href="#cite-ref-${n}" aria-label="返回第 ${n} 条原文">↩</a></li>`;
    }).join('')}</ol>`;

  function wire(root: HTMLElement, revealRef?: (button: HTMLButtonElement) => void) {
    const card = document.createElement('span');
    card.id = 'cite-card';
    card.className = 'cite-card';
    card.setAttribute('popover', 'manual');
    card.setAttribute('role', 'group');
    root.append(card);
    const hover = matchMedia('(any-hover: hover)');
    let active: HTMLButtonElement | null = null;
    let pinned = false;
    let timer = 0;

    function close(restoreFocus = false) {
      clearTimeout(timer);
      if (!active) return;
      const button = active;
      active = null;
      pinned = false;
      card.hidePopover();
      button.setAttribute('aria-expanded', 'false');
      if (restoreFocus) button.focus({ preventScroll: true });
    }

    function position() {
      if (!active) return;
      const r = active.getBoundingClientRect();
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      const inset = 8;
      const gap = 4;
      if (!r.width || r.bottom <= 0 || r.top >= height) {
        close();
        return;
      }
      const left = r.left + card.offsetWidth <= width - inset ? r.left : r.right - card.offsetWidth;
      card.style.left = `${Math.max(inset, Math.min(left, width - card.offsetWidth - inset))}px`;
      const below = height - r.bottom - gap - inset;
      const above = r.top - gap - inset;
      const up = below < card.scrollHeight + card.offsetHeight - card.clientHeight && above > below;
      card.style.maxHeight = `${Math.max(0, up ? above : below)}px`;
      card.style.top = `${up ? r.top - gap - card.offsetHeight : r.bottom + gap}px`;
    }

    function open(button: HTMLButtonElement, pin: boolean) {
      clearTimeout(timer);
      if (active === button) {
        pinned = pin;
        return;
      }
      close();
      const n = Number(button.dataset.cite);
      const { fact, origin } = entries[n - 1];
      card.setAttribute('aria-label', `出处 ${n}`);
      card.innerHTML = `${details(fact, origin, false)}<a class="cite-all" href="#sources">看全部出处</a>`;
      // 放在角标后面，Tab 能进链接。用顶层弹层避开故事卡片和模型说明的裁切。
      button.parentElement!.after(card);
      active = button;
      pinned = pin;
      card.showPopover();
      card.scrollTop = 0;
      button.setAttribute('aria-expanded', 'true');
      position();
    }

    function leave() {
      if (!pinned) timer = window.setTimeout(() => {
        if (!card.contains(document.activeElement)) close();
      }, 160);
    }

    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-cite]')) {
      button.addEventListener('pointerenter', (e) => {
        if (hover.matches && e.pointerType !== 'touch' && !pinned) open(button, false);
      });
      button.addEventListener('pointerleave', () => {
        if (active === button) leave();
      });
      button.addEventListener('click', () => {
        if (active === button && pinned) close();
        else open(button, true);
      });
    }

    card.addEventListener('pointerenter', () => clearTimeout(timer));
    card.addEventListener('pointerleave', leave);
    card.addEventListener('click', (e) => {
      if ((e.target as Element).closest('.cite-all')) close();
    });
    document.addEventListener('pointerdown', (e) => {
      if (active && e.target !== active && !card.contains(e.target as Node)) close();
    });
    document.addEventListener('focusin', (e) => {
      if (active && e.target !== active && !card.contains(e.target as Node)) close();
    });
    document.addEventListener('keydown', (e) => {
      if (active && e.key === 'Escape') {
        e.preventDefault();
        close(card.contains(document.activeElement));
      }
    });
    root.addEventListener('click', (e) => {
      const back = (e.target as Element).closest<HTMLAnchorElement>('.cite-back');
      if (!back) return;
      const button = document.getElementById(back.hash.slice(1)) as HTMLButtonElement;
      revealRef?.(button);
    });
    window.addEventListener('scroll', position, { capture: true, passive: true });
    window.addEventListener('resize', position);
  }

  return { ref, text, list, wire };
}
