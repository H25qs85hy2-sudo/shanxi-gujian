// Motion Prompt #060 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#060
// 用滑动色块连起同一模型的几个观察位置。键盘沿用按钮，不接管正文方向键。
export function wireSegments(el: HTMLElement, change: (i: number) => void) {
  const buttons = [...el.querySelectorAll('button')];
  el.style.setProperty('--n', String(buttons.length));
  buttons.forEach((b, i) => {
    b.onclick = () => change(i);
    b.onkeydown = e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const target = (i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[target].focus({preventScroll:true});
      change(target);
    };
  });
  function select(i: number) {
    el.style.setProperty('--step', String(Math.max(0, i)));
    el.classList.toggle('in-free', i < 0);
    buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
  }
  select(0);
  return select;
}

export function wireRoofs(root: HTMLElement, shapes: { form: string; text: string }[]) {
  const study = root.querySelector<HTMLElement>('#roof-study')!;
  const frame = root.querySelector<HTMLIFrameElement>('.in-roof iframe')!;
  const cards = [...root.querySelectorAll<HTMLButtonElement>('.in-shape-open')];
  const caption = study.querySelector('span')!;
  let current = 0;
  let requested = false;
  let dblTimer = 0;
  const select = wireSegments(study.querySelector('.in-segments')!, choose);
  const move = (el: HTMLElement) => el.scrollIntoView({
    block:'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
  function mark(i: number) {
    select(i);
    if (i >= 0) current = i;
    caption.textContent = shapes[i]?.text ?? '自由调节中';
    cards.forEach((c,n) => c.parentElement!.classList.toggle('in-picked', n === i && requested));
  }
  mark(0);

  // 复用页内变形器自己的动画、时代和轨道控制，切换不重建 WebGL 场景。
  function choose(i: number) {
    clearTimeout(dblTimer);
    requested = true;
    mark(i);
    const doc = frame.contentDocument;
    const target = ['0','1','2','3','zj','1'][i];
    const button = doc?.querySelector<HTMLButtonElement>(`[data-form="${target}"]`);
    if (!button || !doc) return;
    button.click();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const id of ['form','ridge']) {
        const input = doc.querySelector<HTMLInputElement>('#'+id)!;
        input.value = id === 'ridge' ? String(Number(i === 4)) : i === 4 ? '0' : target;
        if (i === 4 && id === 'form') input.dispatchEvent(new Event('pointerdown'));
        else input.dispatchEvent(new Event('input'));
      }
    }
    if (i === 5) {
      // 从悬山或硬山回来时，须等歇山允许加重檐；快速改选则取消。
      const dbl = doc.querySelector<HTMLButtonElement>('[data-branch="dbl"]')!;
      const until = performance.now() + 1800;
      function add() {
        if (dbl.disabled && performance.now() < until) dblTimer = window.setTimeout(add, 48);
        else if (dbl.getAttribute('aria-checked') !== 'true') dbl.click();
      }
      dblTimer = window.setTimeout(add, 60);
    }
  }
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument!;
    const changed = (e: Event) => {
      if (!e.isTrusted || !(e.target as HTMLElement)?.closest?.('[data-form],[data-branch],#form,#ridge')) return;
      clearTimeout(dblTimer);
      const form = (e.target as HTMLElement).closest('[data-form]')?.getAttribute('data-form');
      mark(form ? ['0','1','2','3','zj'].indexOf(form) : -1);
    };
    doc.addEventListener('input', changed);
    doc.addEventListener('click', changed);
    if (requested) choose(current);
  });
  cards.forEach((b,i) => {
    b.onclick = () => {
      choose(i);
      frame.loading = 'eager';
      study.querySelector<HTMLButtonElement>('[aria-pressed=true]')!.focus({preventScroll:true});
      move(study);
    };
  });
  study.querySelector<HTMLButtonElement>('.in-roof-line button')!.onclick = () => {
    cards[current].focus({preventScroll:true});
    move(cards[current].parentElement!);
  };
}
