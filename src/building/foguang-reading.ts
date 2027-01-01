import './foguang-reading.css';

// 只有旗舰建筑显示子目录、阅读进度线与讲解卡编号。
function decorate(root: HTMLElement, toc: HTMLElement, keysLink: HTMLAnchorElement) {
  root.classList.add('fg-page');
  const under = document.createElement('div');
  under.className = 'fg-sections';
  const children = ['form', 'grade', 'structure'].map((id, i) => {
    const a = document.createElement('a');
    a.href = '#key-' + id;
    a.textContent = ['认形制', '读等级', '拆结构'][i];
    under.append(a);
    return a;
  });
  keysLink.after(under);
  const meter = document.createElement('i');
  meter.className = 'fg-meter';
  meter.ariaHidden = 'true';
  toc.append(meter);
  const steps = [...root.querySelectorAll<HTMLElement>('.bp-step-n')];
  steps.forEach((el, i) => {
    const name = el.closest('.bp-step')!.querySelector('.bp-guide [aria-pressed=true]')!.textContent;
    const total = document.createElement('small');
    total.textContent = ' / ' + String(steps.length).padStart(2, '0');
    const label = document.createElement('b');
    label.textContent = name;
    el.replaceChildren(String(i + 1).padStart(2, '0'), total, label);
  });
  return { under, children, meter };
}

export function readPosition(root: HTMLElement, flagship: boolean) {
  const toc = root.querySelector<HTMLElement>('.bp-toc')!;
  const links = [...toc.querySelectorAll('a')];
  const parts = links.map((a) => document.getElementById(a.hash.slice(1))!);
  const keys = links.findIndex(a => a.hash === '#keys');
  const ui = flagship ? decorate(root, toc, links[keys]) : null;
  const sections = [...root.querySelectorAll<HTMLElement>('.bp-key[id]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let width = innerWidth, height = innerHeight;
  let anchor: { el: HTMLElement; fraction: number } | undefined;
  let pending = 0,
    prev = -1,
    prevSection = -1;
  function update() {
    pending = 0;
    const mobile = innerWidth <= 760;
    const y = innerHeight * 0.32;
    const at = Math.max(0, parts.map((el) => el.getBoundingClientRect().top <= y).lastIndexOf(true));
    const switched = (width <= 760) !== mobile;
    width = innerWidth;
    height = innerHeight;
    if (prev !== at || switched) {
      prev = at;
      links.forEach((a, i) => (i === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
      if (ui) ui.under.hidden = at !== keys;
      if (mobile) toc.scrollTo({
        left: links[at].offsetLeft - (toc.clientWidth - links[at].offsetWidth) / 2,
        behavior: flagship || reduced.matches ? 'auto' : 'smooth',
      });
    }
    // 无论目录是否显示小节，都用同一条阅读线决定续读位置和相邻建筑链接。
    const sub = at === keys ? sections.map(el => el.getBoundingClientRect().top <= y).lastIndexOf(true) : -1;
    if (prevSection !== sub) {
      prevSection = sub;
      ui?.children.forEach((a, i) => (i === sub ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
    }
    const active = sub >= 0 ? sections[sub] : parts[at];
    if (toc.dataset.chapter !== active.id) toc.dataset.chapter = active.id;
    const rect = active.getBoundingClientRect();
    anchor = at > 0 && rect.bottom > y ? { el: active, fraction: Math.max(0, -rect.top / rect.height) } : undefined;
    if (!ui) return;
    const start = parts[0].getBoundingClientRect().top + scrollY;
    const end = parts[parts.length - 1].getBoundingClientRect().bottom + scrollY - innerHeight;
    const ratio = Math.max(0, Math.min(1, (scrollY - start) / Math.max(1, end - start)));
    ui.meter.style.transform = mobile ? 'translateX(' + toc.scrollLeft + 'px) scaleX(' + ratio + ')' : 'scaleY(' + ratio + ')';
  }
  const request = () => {
    pending ||= requestAnimationFrame(update);
  };
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', () => {
    // 横竖切换时上一节可能伸长几屏。保住正在读的标题或节内进度，
    // 模型讲解仍由 wireScrolly 对准原卡片。地址栏收放不触发校正。
    if (anchor && width !== innerWidth && (width > height) !== (innerWidth > innerHeight)
        && !root.closest('[inert]') && !document.documentElement.classList.contains('fd-open')) {
      const { el, fraction } = anchor;
      const r = el.getBoundingClientRect();
      if (r.top > innerHeight * .32 || r.bottom <= innerHeight * .32) {
        if (fraction === 0) el.scrollIntoView({ block: 'start', behavior: 'instant' });
        else scrollBy({ top: r.top + r.height * fraction, behavior: 'instant' });
      }
    }
    request();
  });
  toc.addEventListener('scroll', request, { passive: true });
  new ResizeObserver(request).observe(root);
  update();
  // 目录中的记录也可指向不在推荐路线里的建筑，不能依赖“下一站”加载完才定位。
  const hash = location.hash;
  if (/^#key-(form|grade|structure)$/.test(hash) && !new URLSearchParams(location.search).has('field')) {
    requestAnimationFrame(() => {
      if (!scrollY && location.hash === hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
    });
  }
}
