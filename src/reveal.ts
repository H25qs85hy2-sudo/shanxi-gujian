// 滚到眼前再渐显：给选中的元素加 .reveal，进到画面里再加 .in（样式在 src/style.css 的“动效”一节）。
// 同一批进画面的错开一点先后；一打开就在第一屏里的直接显示。系统要求减少动效时什么都不做，元素直接显示。
export function reveal(root: ParentNode, selector: string) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const els = [...root.querySelectorAll<HTMLElement>(selector)];
  const io = new IntersectionObserver(
    (entries) => {
      let k = 0;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.style.setProperty('--reveal-delay', `${Math.min(k++, 5) * 0.07}s`);
        el.classList.add('in');
        io.unobserve(el);
        // 动画放完把类去掉，免得 translate 留在元素上影响里面的 sticky、弹层定位
        el.addEventListener('transitionend', () => {
          el.classList.remove('reveal', 'in');
          el.style.removeProperty('--reveal-delay');
        }, { once: true });
      }
    },
    { rootMargin: '0px 0px -6% 0px' },
  );
  for (const el of els) {
    // 一打开就在第一屏里的不藏：读者一眼就能看到，不等它渐显
    if (el.getBoundingClientRect().top < innerHeight) continue;
    el.classList.add('reveal');
    io.observe(el);
  }
}
