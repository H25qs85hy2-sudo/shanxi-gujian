// Motion Prompt #150 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#150
// 阅读线只在没固定编号时接管。位置直接取自原图，编号之间不连虚构的参观路线。
import './onsite.css';

export function wireOnsite(root: HTMLElement, open: (n: number) => void) {
  const panel = root.querySelector<HTMLElement>('.bp-onsite')!;
  const plan = panel.querySelector<HTMLElement>('.bp-plan');
  const rows = [...panel.querySelectorAll<HTMLLIElement>('.bp-spots li')];
  const sheets = [...panel.querySelectorAll<HTMLElement>('.bp-plan-sheet')];
  const mobile = matchMedia('(max-width: 1000px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const marks = rows.map((li) => panel.querySelector<SVGGElement>(`.mk[data-n="${li.dataset.n}"]`));
  const number = (i: number) => Number(rows[i].dataset.n);
  const travel = (el: Element, instant = false) =>
    el.scrollIntoView({ block: 'center', behavior: reduced.matches || instant ? 'instant' : 'smooth' });
  const make = (title: string, fn: () => void) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = title;
    button.onclick = fn;
    return button;
  };

  let read = 0,
    fixed = -1,
    hover = -1;
  const current = () => (fixed >= 0 ? fixed : hover >= 0 ? hover : read);
  const bar = document.createElement('div');
  bar.className = 'os-bar';
  bar.role = 'group';
  bar.ariaLabel = '方位图看点';
  const prev = make('‹', () => move(-1));
  const next = make('›', () => move(1));
  prev.ariaLabel = '上一处';
  next.ariaLabel = '下一处';
  const status = document.createElement('span');
  status.className = 'tnum';
  const follow = make('随阅读定位', () => pin(-1));
  const field = make('现场看 →', () => open(number(current())));
  bar.append(prev, status, next, follow, field);
  plan?.prepend(bar);

  // 多座殿共享同一张纸幅，保留每张图及出处，手卡仍逐张打印。
  const tabs = sheets.map((sheet) => {
    const i = marks.findIndex((m) => !!m && sheet.contains(m));
    return make(sheet.querySelector('h4')!.textContent!, () => {
      if (i >= 0) pin(i, !mobile.matches);
    });
  });
  if (tabs.length) {
    const nav = document.createElement('div');
    nav.className = 'os-halls';
    nav.append(...tabs);
    bar.after(nav);
  }
  const buttons = rows.map((li, i) => {
    const mark = marks[i];
    const num = make(String(number(i)), () => toggle(i));
    num.className = 'n';
    num.ariaLabel = (mark ? '在方位图定位' : '选中看点') + li.querySelector('h3')!.textContent;
    li.querySelector('.n')!.replaceWith(num);
    const tools = document.createElement('div');
    tools.className = 'os-tools';
    if (mark) {
      tools.append(
        make('↑ 回方位图', () => {
          pin(i);
          mark.focus({ preventScroll: true });
          travel(plan!);
        }),
      );
      mark.addEventListener('click', () => toggle(i, true));
      mark.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle(i, true);
        }
      });
      mark.ownerSVGElement?.setAttribute('role', 'group');
      const halo = document.createElementNS(mark.namespaceURI, 'ellipse');
      halo.setAttribute('rx', '1.08');
      halo.setAttribute('ry', '1.08');
      mark.prepend(halo);
    }
    tools.append(make('现场看 →', () => open(number(i))));
    li.querySelector('h3')!.parentElement!.append(tools);
    li.addEventListener('click', (e) => {
      const target = e.target as Element;
      if (target.closest('[data-photo]')) pin(i);
      if (target.closest('button,a,.cite-card,.cite-ref') || getSelection()?.toString()) return;
      toggle(i);
    });
    for (const el of [mark, li]) {
      if (!el) continue;
      // 用实际移动预览，避免页面在静止的光标下滚走时抢走阅读线。
      el.addEventListener('pointermove', (e) => {
        if ((e as PointerEvent).pointerType === 'mouse' && fixed < 0 && hover !== i) {
          hover = i;
          render();
        }
      });
      el.addEventListener('pointerleave', () => {
        if (hover === i) {
          hover = -1;
          render();
        }
      });
    }
    return num;
  });

  function render() {
    const at = current();
    rows.forEach((li, i) => {
      const locked = fixed === i;
      li.classList.toggle('on', i === at);
      li.classList.toggle('fg-fixed', locked);
      marks[i]?.classList.toggle('on', i === at);
      marks[i]?.setAttribute('aria-pressed', String(locked));
      buttons[i].setAttribute('aria-pressed', String(locked));
    });
    if (!plan) return;
    status.textContent = fixed >= 0 && !marks[at] ? `${number(at)} · 未标` : `${number(at)} / ${rows.length}`;
    prev.disabled = at === 0;
    next.disabled = at === rows.length - 1;
    follow.textContent = fixed >= 0 ? '取消固定' : marks[at] ? '随阅读定位' : '图上未标';
    follow.disabled = fixed < 0;
    field.ariaLabel = `从第 ${number(at)} 处进入现场模式`;
    sheets.forEach((sheet, i) => {
      if (marks[at]) sheet.classList.toggle('os-away', !sheet.contains(marks[at]));
      tabs[i].setAttribute('aria-pressed', String(!sheet.classList.contains('os-away')));
    });
  }
  function pin(i: number, scroll = false, instant = false) {
    hover = -1;
    fixed = i;
    render();
    if (scroll && i >= 0) {
      if (mobile.matches || instant) buttons[i].focus({ preventScroll: true });
      travel(rows[i], instant);
    }
  }
  function toggle(i: number, scroll = false) {
    pin(fixed === i ? -1 : i, scroll);
  }
  function move(delta: number) {
    const i = current() + delta;
    if (rows[i]) pin(i, true);
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && fixed >= 0 && !document.querySelector('dialog[open],.bp-field,.lightbox,.cite-card:popover-open'))
      pin(-1);
  });

  let frame = 0;
  function update() {
    frame = 0;
    const box = panel.getBoundingClientRect();
    if (box.top > innerHeight || box.bottom < 0) return;
    const y = Math.min(innerHeight * 0.32, 208);
    const line = rows.findIndex((li) => li.getBoundingClientRect().bottom > y);
    // 若读者从上一节刚滚到看点列表，先从第一项开始。
    const at = box.top >= 32 ? 0 : line === -1 ? rows.length - 1 : line;
    const change = hover >= 0 || read !== at;
    hover = -1;
    read = at;
    if (change && fixed < 0) render();
  }
  let watching = false;
  new IntersectionObserver(([entry]) => {
    watching = entry.isIntersecting;
    if (watching) request();
  }).observe(panel);
  const request = () => {
    if (watching) frame ||= requestAnimationFrame(update);
  };
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  new ResizeObserver(request).observe(panel);
  // 只缩图幅，保留原始比例和图注。
  if (plan) {
    const fit = () => {
      const svg = plan.querySelector<SVGSVGElement>('.bp-plan > .plan,.bp-plan-sheet:not(.os-away) .plan');
      if (!svg) return;
      const space = plan.offsetHeight - svg.getBoundingClientRect().height + 34;
      plan.style.setProperty('--os-space', Math.ceil(space) + 'px');
    };
    new ResizeObserver(fit).observe(plan);
    // 短屏和小图只放大编号，柱网和看点的真实坐标不移动。
    const fitMarks = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        const mark = target.querySelector<SVGGElement>('.mk');
        const scale = mark?.getScreenCTM()?.a;
        if (!scale) continue;
        (target as SVGSVGElement).style.setProperty('--os-scale', String(Math.max(1, 22 / (1.24 * scale))));
      }
    });
    plan.querySelectorAll('.plan').forEach((svg) => fitMarks.observe(svg));
  }
  render();
  // 看点随建筑资料异步生成，浏览器初次打开时可能已经跳过了锚点。
  const anchor = location.hash;
  if (/^#(?:spot-\d+|onsite)$/.test(anchor) && !new URLSearchParams(location.search).has('field')) {
    requestAnimationFrame(() => {
      if (!scrollY && location.hash === anchor) {
        root.querySelector(anchor)?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
  }
  return {
    selected: () => (fixed >= 0 ? number(fixed) : undefined),
    restore: (n: number) =>
      pin(
        rows.findIndex((li) => Number(li.dataset.n) === n),
        true,
        true,
      ),
  };
}
