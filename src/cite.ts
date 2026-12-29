import { sources } from './sources';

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

export function citationDetails(f: Citation, origin: string | undefined, full: boolean) {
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
  // 页尾出处：按资料归组，同一本书、同一篇报道只写一次（连同版本说明），下面列本页第几条引用了它、各在什么位置。
  // 默认折起来，只露一行总数；正文里的角标卡片已经能看单条出处，这里是给想核对全部的读者翻的。
  const list = () => {
    const groups = new Map<string, number[]>();
    entries.forEach(({ fact }, i) => {
      for (const id of fact.src) {
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id)!.push(i + 1);
      }
    });
    const items = [...groups].map(([id, ns]) => {
      const s = sources[id];
      const title = `《${esc(s.title)}》`;
      const head = [s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${title}</a>` : title,
        ...[s.author, s.publisher, s.date && !s.publisher?.includes(s.date) ? s.date : undefined].filter((v): v is string => !!v).map(esc)].join('，');
      const refs = ns.map((n) => {
        const { fact, origin } = entries[n - 1];
        // 一条事实同时引几种资料时，位置是合在一起写的，注明“合引”，免得把页码挂到错的书名上
        const notes = [
          origin,
          fact.where ? (fact.src.length > 1 ? `合引，${fact.where}` : fact.where) : undefined,
          fact.check ? `待核：${fact.check}` : undefined,
        ].filter((v): v is string => !!v);
        return `<span class="bib-ref"><a class="cite-back" href="#cite-ref-${n}" aria-label="回到第 ${n} 条原文">${n}</a>${notes.length ? `<span class="bib-where">${esc(notes.join('；'))}</span>` : ''}</span>`;
      }).join('、');
      return `<li id="src-${esc(id)}"><p class="bib-title">${head}</p><p class="bib-refs"><span class="bib-label">本页第</span>${refs}<span class="bib-label">条</span></p>${s.note ? `<p class="bp-note">${esc(s.note)}</p>` : ''}</li>`;
    }).join('');
    const count = (k: string) => entries.filter(({ fact }) => fact.kind === k).length;
    const checks = entries.filter(({ fact }) => fact.check).length;
    const parts = [
      count('民间传说') && `民间传说 ${count('民间传说')} 条`,
      count('学界推断') && `学界推断 ${count('学界推断')} 条`,
      checks && `待核 ${checks} 条`,
    ].filter(Boolean);
    return `<details class="bp-sources-fold" id="sources-fold">
      <summary><span class="fold-sum">本页 ${entries.length} 条出处，来自 ${groups.size} 种资料${parts.length ? `<small>其中${parts.join('、')}</small>` : ''}</span><span class="fold-hint" aria-hidden="true"></span></summary>
      <ol class="bp-biblio">${items}</ol>
    </details>`;
  };

  function wire(root: HTMLElement, revealRef?: (button: HTMLButtonElement) => void) {
    // 角标和它前面两个字绑在一起，换行时不会只有一个角标或一个“。”掉到下一行
    for (const sup of root.querySelectorAll<HTMLElement>('sup.cite-ref')) {
      const prev = sup.previousSibling;
      // 表格格子很窄（手机上读等级的对比表），绑在一起会撑出横向滚动，那里不绑
      if (!(prev instanceof Text) || sup.closest('td, th')) continue;
      const chars = Array.from(prev.data);
      if (chars.length < 6) continue;
      prev.data = chars.slice(0, -2).join('');
      const glue = document.createElement('span');
      glue.className = 'cite-glue';
      sup.before(glue);
      glue.append(chars.slice(-2).join(''), sup);
    }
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
      card.innerHTML = `${citationDetails(fact, origin, false)}<a class="cite-all" href="#src-${esc(fact.src[0])}">在页尾出处里看</a>`;
      // 放在角标后面，Tab 能进链接。用顶层弹层避开故事卡片和模型说明的裁切。
      (button.closest('.cite-glue') ?? button.parentElement!).after(card);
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

    // 跳到页尾出处（卡片里的链接、目录、网址里带 #sources 或 #src-…）时先把折起的出处展开（这时不放展开动画，
    // 不然内容高度还是 0，滚不过去），再滚到那一组，底色闪一下
    const fold = root.querySelector<HTMLDetailsElement>('.bp-sources-fold');
    const isSrc = (hash: string) => hash === '#sources' || hash.startsWith('#src-');
    const openFold = (hash: string, smooth: boolean) => {
      if (!fold || !isSrc(hash)) return;
      if (!fold.open) {
        fold.classList.add('no-anim');
        fold.open = true;
        requestAnimationFrame(() => fold.classList.remove('no-anim'));
      }
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (!target) return;
      target.scrollIntoView({ behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
      if (hash.startsWith('#src-')) {
        target.classList.remove('bib-flash');
        void target.offsetWidth;
        target.classList.add('bib-flash');
      }
    };
    // 角标卡片是顶层弹层，但在文档里仍挂在 root 下面，它里面的链接也走这里
    root.addEventListener('click', (e) => {
      const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
      if (!a || !fold || !isSrc(a.hash)) return;
      e.preventDefault();
      history.pushState(null, '', a.hash);
      openFold(a.hash, true);
    }, true);
    addEventListener('hashchange', () => openFold(location.hash, false));
    if (location.hash) requestAnimationFrame(() => openFold(location.hash, false));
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
