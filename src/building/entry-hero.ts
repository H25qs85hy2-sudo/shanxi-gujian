import './entry-hero.css';
import { icon } from '../icons';

/** 封面与形制实拍为同一张照片时，复用原文的坐标、原图和大图识读。 */
export function wireHero(root: HTMLElement) {
  const banner = root.querySelector<HTMLElement>('.bp-banner');
  const media = banner?.querySelector<HTMLElement>('.bp-banner-media');
  const img = media?.querySelector<HTMLImageElement>('img');
  const file = banner?.querySelector<HTMLElement>('.bp-banner-credit')?.dataset.photo;
  const real = root.querySelector<HTMLButtonElement>('.bp-real-img');
  if (!banner || !media || !img || !file || !real || real.dataset.openPhoto !== file) return;
  const marks = [...real.querySelectorAll<HTMLElement>('.bp-mark')];
  const frames = ['全貌', '斗拱', '出檐'].map((title, i) => {
    const mark = i ? marks.find(m => m.textContent?.startsWith(title)) : undefined;
    return { title, mark };
  });
  if (frames.slice(1).some(frame => !frame.mark)) return;

  const rail = document.createElement('div');
  rail.className = 'eh-switch';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', '在头图中看实拍细部');
  rail.innerHTML = icon('view');
  const tag = document.createElement('button');
  tag.type = 'button';
  tag.className = 'eh-label';
  tag.hidden = true;
  let current = 0;
  const buttons = frames.map(({title}, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = title;
    button.setAttribute('aria-pressed', String(!i));
    button.onclick = () => choose(i);
    button.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const n = frames.length;
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowLeft' ? -1 : 1) + n) % n;
      buttons[next].focus({ preventScroll: true });
      choose(next);
    };
    rail.append(button);
    return button;
  });

  // 只有照片移动，署名、题名和操作区始终固定。标注和照片都在同一个视差层中。
  const pose = () => {
    if (!img.naturalWidth) return;
    const width = media.clientWidth, height = media.clientHeight;
    const ratio = img.naturalWidth / img.naturalHeight;
    const w = Math.max(width, height * ratio);
    const h = w / ratio;
    const { mark } = frames[current];
    const narrow = width <= 760;
    const zoom = mark ? narrow ? 1.64 : 1.78 : 1;
    const dx = mark ? parseFloat(mark.style.left) / 100 * w * zoom : 0;
    const dy = mark ? parseFloat(mark.style.top) / 100 * h * zoom : 0;
    const x = mark ? Math.min(0, Math.max(width - w * zoom, width * (narrow ? .54 : .49) - dx)) : (width - w) * .22;
    const targetY = narrow && mark ? Math.min(height * .36, banner.querySelector<HTMLElement>('.bp-banner-meta')!.offsetTop - 28) : height * .36;
    const y = mark ? Math.min(0, Math.max(height - h * zoom, targetY - dy)) : (height - h) * .34;
    img.style.width = w + 'px';
    img.style.height = h + 'px';
    img.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    tag.style.left = x + dx + 'px';
    tag.style.top = y + dy + 'px';
  };

  const choose = (index: number) => {
    if (index === current) return;
    current = index;
    const frame = frames[index];
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(index === i)));
    banner.classList.add('eh-turn');
    // 从上一次取景在屏幕上的真实位置起步，途中换目标也不跳线。
    for (const animation of tag.getAnimations()) animation.cancel();
    const before = img.getBoundingClientRect();
    pose();
    tag.hidden = !frame.mark;
    if (frame.mark) {
      tag.textContent = frame.mark.textContent + ' ↗';
      tag.setAttribute('aria-label', '放大识读' + frame.mark.textContent);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const after = media.getBoundingClientRect();
        const x = before.left - after.left + before.width * parseFloat(frame.mark.style.left) / 100 - parseFloat(tag.style.left);
        const y = before.top - after.top + before.height * parseFloat(frame.mark.style.top) / 100 - parseFloat(tag.style.top);
        const style = getComputedStyle(img);
        tag.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], {
          duration: parseFloat(style.transitionDuration) * 1000, easing: style.transitionTimingFunction,
        });
        tag.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 240, duration: 240, fill: 'backwards' });
      }
    }
  };
  tag.onclick = () => frames[current].mark?.click();
  banner.addEventListener('keydown', e => {
    if (e.key === 'Escape' && current && !e.defaultPrevented) {
      buttons[0].focus({ preventScroll: true });
      choose(0);
    }
  });
  const start = () => {
    if (!img.naturalWidth || rail.isConnected) return;
    banner.classList.add('eh-banner');
    banner.append(rail);
    media.append(tag);
    pose();
    // 横竖屏切换时上一幅画面的位移已经失效，同一帧重算图像和锚点。
    new ResizeObserver(() => {
      banner.classList.remove('eh-turn');
      for (const animation of tag.getAnimations()) animation.cancel();
      pose();
    }).observe(media);
  };
  if (img.naturalWidth) start();
  else img.addEventListener('load', start, { once: true });
}
