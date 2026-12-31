import './foguang-reading.css';

export function readPosition(root: HTMLElement) {
  root.classList.add('fg-page');
  const toc = root.querySelector<HTMLElement>('.bp-toc')!;
  const links = [...toc.querySelectorAll('a')];
  const parts = links.map((a) => document.getElementById(a.hash.slice(1))!);
  const under = document.createElement('div');
  under.className = 'fg-sections';
  const children = ['form', 'grade', 'structure'].map((id, i) => {
    const a = document.createElement('a');
    a.href = '#key-' + id;
    a.textContent = ['认形制', '读等级', '拆结构'][i];
    under.append(a);
    return a;
  });
  const keys = links.findIndex((a) => a.hash === '#keys');
  links[keys].after(under);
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
  const sections = children.map((a) => document.getElementById(a.hash.slice(1))!);
  let pending = 0,
    prev = -1,
    prevSection = -1;
  function update() {
    pending = 0;
    const mobile = innerWidth <= 760;
    const y = innerHeight * 0.32;
    const at = Math.max(0, parts.map((el) => el.getBoundingClientRect().top <= y).lastIndexOf(true));
    if (prev !== at) {
      prev = at;
      links.forEach((a, i) => (i === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
      under.hidden = at !== keys;
      if (mobile) toc.scrollTo({ left: links[at].offsetLeft - (toc.clientWidth - links[at].offsetWidth) / 2 });
    }
    if (at === keys && !mobile) {
      const sub = sections.map((el) => el.getBoundingClientRect().top <= y).lastIndexOf(true);
      if (prevSection !== sub) {
        prevSection = sub;
        children.forEach((a, i) => (i === sub ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
      }
    }
    const start = parts[0].getBoundingClientRect().top + scrollY;
    const end = parts[parts.length - 1].getBoundingClientRect().bottom + scrollY - innerHeight;
    const ratio = Math.max(0, Math.min(1, (scrollY - start) / Math.max(1, end - start)));
    meter.style.transform = mobile ? 'translateX(' + toc.scrollLeft + 'px) scaleX(' + ratio + ')' : 'scaleY(' + ratio + ')';
  }
  const request = () => {
    pending ||= requestAnimationFrame(update);
  };
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  toc.addEventListener('scroll', request, { passive: true });
  new ResizeObserver(request).observe(root);
  update();
}

export function pinSpots(marks: Map<string, SVGGElement>, spots: Map<string, HTMLLIElement>, light: (n: string | null) => void) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let active: string | null = null;
  const toggle = (n: string | null) => {
    active = active === n ? null : n;
    light(active);
    for (const [key, m] of marks) {
      m.setAttribute('aria-pressed', String(key === active));
      const li = spots.get(key)!;
      li.classList.toggle('fg-fixed', key === active);
      li.querySelector('.n')!.setAttribute('aria-pressed', String(key === active));
    }
  };
  for (const [n, mark] of marks) {
    const li = spots.get(n)!;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'n';
    btn.textContent = n;
    btn.setAttribute('aria-label', '在方位图定位' + li.querySelector('h3')!.textContent);
    li.querySelector('.n')!.replaceWith(btn);
    for (const target of [li, mark]) {
      target.addEventListener('mouseenter', () => {
        if (!active) light(n);
      });
      target.addEventListener('mouseleave', () => light(active));
    }
    const back = document.createElement('button');
    back.className = 'fg-locate';
    back.textContent = '↑ 回方位图';
    back.onclick = () => {
      mark.focus({ preventScroll: true });
      (mark.closest('.bp-plan-sheet') ?? mark.closest('.bp-plan'))?.scrollIntoView({ block: 'center', behavior: motion.matches ? 'instant' : 'smooth' });
    };
    li.querySelector('h3')!.parentElement!.append(back);
    li.addEventListener('click', (e) => {
      const el = e.target as Element;
      if (el.closest('[data-photo]') && n !== active) toggle(n);
      if (el.closest('a, button:not(.n), .cite-card, .cite-ref')) return;
      if (!el.closest('.n') && getSelection()?.toString()) return;
      toggle(n);
    });
    const go = () => {
      toggle(n);
      if (active) li.scrollIntoView({ block: 'nearest', behavior: motion.matches ? 'instant' : 'smooth' });
    };
    mark.addEventListener('click', go);
    mark.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    });
  }
  toggle(null);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && active && !document.querySelector('dialog[open],.lightbox,.cite-card:popover-open')) toggle(null);
  });
}
