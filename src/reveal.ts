// Motion Prompt #074 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#074
// 同排一起渐入。先让正文可读，只在下沿接住自然滚入的内容；直达、返回都不等动效。
export function reveal(root: ParentNode, selector: string) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (reduced.matches || navigation?.type === 'back_forward' || !('IntersectionObserver' in window)) return;

  // 只看正在进入的几项。按观察器给出的位置记下越过阅读线时的滚动量，不逐帧量元素。
  const entering = new Map<HTMLElement, number>();
  function finish(el: HTMLElement) {
    entering.delete(el);
    el.classList.remove('reveal');
    el.style.removeProperty('--reveal-progress');
    if (!entering.size) window.removeEventListener('scroll', catchUp);
  }
  function catchUp() {
    const y = scrollY;
    for (const [el, end] of entering) if (y >= end) finish(el);
  }
  const stop = () => entering.forEach((_, el) => finish(el));
  window.addEventListener('pagehide', stop);
  window.addEventListener('resize', stop);
  reduced.addEventListener('change', stop);

  let first = true;
  const io = new IntersectionObserver(entries => {
    const h = innerHeight, y = scrollY;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      io.unobserve(el);
      const top = e.boundingClientRect.top;
      if (first || top <= h * 0.85 || reduced.matches || el.matches(':focus-within, :target') || document.hidden) continue;
      // 一帧已滚过一部分时，从相应进度接续，避免整段从透明重新出现。
      const fraction = Math.max(0, (h - top) / (h * 0.15));
      entering.set(el, y + top - h * 0.85);
      el.style.setProperty('--reveal-progress', String(fraction));
      el.classList.add('reveal');
      const onEnd = (event: AnimationEvent) => {
        if (event.target !== el || event.animationName !== 'reading-in') return;
        finish(el);
        el.removeEventListener('animationend', onEnd);
        el.removeEventListener('animationcancel', onEnd);
      };
      el.addEventListener('animationend', onEnd);
      el.addEventListener('animationcancel', onEnd);
    }
    first = false;
    if (entering.size) window.addEventListener('scroll', catchUp, { passive: true });
  }, { rootMargin: '0px 0px 16px 0px' });
  root.querySelectorAll(selector).forEach(el => io.observe(el));
}
