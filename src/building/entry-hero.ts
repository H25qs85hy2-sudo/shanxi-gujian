import './entry-hero.css';
import { icon } from '../icons';

/** 封面与形制实拍为同一张照片时，复用原文的坐标、原图和大图识读。 */
export function wireHero(root: HTMLElement) {
  const banner = root.querySelector<HTMLElement>('.bp-banner');
  const media = banner?.querySelector<HTMLElement>('.bp-banner-media');
  const img = media?.querySelector<HTMLImageElement>('img');
  const file = banner?.querySelector<HTMLElement>('.bp-banner-credit')?.dataset.photo;
  if (banner && media && img && root.classList.contains('entry-nc') && file === 'nanchan/01.jpg')
    return nanchanHero(root, banner, media, img);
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

// 仅适用于清晨正面实拍 nanchan/01.jpg。在 1400 × 933 原图上沿四根檐柱的柱心读点。
// 这里标的是照片位置，不用像素间距推算开间尺寸。侧面的形制照、实拍对照里的正面照均不同。
function nanchanHero(root: HTMLElement, banner: HTMLElement, media: HTMLElement, img: HTMLImageElement) {
  const rail = document.createElement('div');
  rail.className = 'eh-switch';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', '看南禅寺大殿正面');
  rail.innerHTML = icon('view');
  const layer = document.createElement('div');
  layer.className = 'nc-facade';
  const scale = document.createElement('div');
  scale.className = 'nc-bay-line';
  scale.setAttribute('role', 'group');
  scale.setAttribute('aria-label', '从左到右三开间，点名称查看两侧的柱子');
  const col = [320, 521, 829, 1031];
  const bays = ['次间', '明间', '次间'].map((name, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = '<span>' + name + '</span>';
    button.setAttribute('aria-label', ['左次间，窗在左侧', '明间，门在正中', '右次间，窗在右侧'][i]);
    button.style.left = col[i] + 'px';
    button.style.width = col[i + 1] - col[i] + 'px';
    button.onclick = () => selectBay(i);
    scale.append(button);
    return button;
  });
  const selectBay = (n: number) => bays.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(n === i));
    b.tabIndex = i === n ? 0 : -1;
  });
  selectBay(1);
  const tag = document.createElement('button');
  tag.className = 'eh-label';
  tag.type = 'button';
  tag.textContent = '柱头斗拱 ↗';
  tag.setAttribute('aria-label', '放大看柱头斗拱实拍');
  tag.onclick = () => root.querySelector<HTMLButtonElement>('.bp-spot-photo [data-photo="nanchan/07.jpg"]')?.click();

  let current = 0;
  const buttons = ['全貌', '三开间', '斗拱'].map((name, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.tabIndex = i === 0 ? 0 : -1;
    b.setAttribute('aria-pressed', String(i === 0));
    b.onclick = () => choose(i);
    rail.append(b);
    return b;
  });

  function layout() {
    const width = media.clientWidth, height = banner.clientHeight;
    const narrow = width <= 760;
    const top = rail.offsetTop + rail.offsetHeight;
    const bottom = banner.querySelector<HTMLElement>('.bp-banner-meta')!.offsetTop;
    // 手机上宽度不足以让四根柱子同时入画，退开并用上下暗部承接文字。
    // 柱中线和原图共用一个变换，缩放、旋转屏幕或途中反向切换时都不会跑偏。
    const size = current === 2 ? Math.max(width * 1.82, height * 1.6)
      : current === 1 ? Math.min(width * 1.26, (width - 122) * 1400 / 711)
      : narrow ? Math.max(width * 1.02, Math.min(width * 1.10, height * 1.7)) : Math.max(width, height * 1.5);
    const k = size / 1400;
    const aimX = current === 2 ? width * .49 : narrow ? width * .51 + 35 : width * .53;
    const aimY = narrow ? (top + bottom) / 2 : height * (current === 0 ? .48 : .435);
    const focusX = current === 2 ? 520 : 675;
    const focusY = current === 2 ? 390 : current === 1 ? 467 : 433;
    const x = Math.min(0, Math.max(width - size, aimX - focusX * k));
    const y = current === 0 ? Math.max(18 - 205 * k, aimY - focusY * k) : aimY - focusY * k;
    layer.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    layer.style.setProperty('--inv', String(1 / k));
  }
  function choose(index: number) {
    if (current === index) return;
    current = index;
    buttons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(index === i));
      b.tabIndex = i === index ? 0 : -1;
    });
    banner.classList.add('nc-flying');
    scale.inert = index !== 1;
    tag.inert = index !== 2;
    layout();
  }
  banner.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape' && current) {
      buttons[0].focus({preventScroll: true});
      choose(0);
      return;
    }
    const target = e.target as HTMLButtonElement;
    const group = buttons.includes(target) ? buttons : bays;
    const i = group.indexOf(target);
    if (i < 0 || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
    group[next].focus({preventScroll: true});
    group[next].click();
  });
  function start() {
    if (!img.naturalWidth || rail.isConnected) return;
    banner.classList.add('eh-banner');
    // Tab 从当前取景直接到对应的开间或柱头，再接页面已有操作。
    media.before(rail);
    scale.inert = tag.inert = true;
    layer.append(img, scale, tag);
    media.append(layer);
    layout();
    const observer = new ResizeObserver(() => {
      banner.classList.remove('nc-flying');
      layout();
    });
    observer.observe(banner);
    observer.observe(banner.querySelector<HTMLElement>('.bp-banner-meta')!);
  }
  if (img.naturalWidth) start();
  else img.addEventListener('load', start, {once:true});
}
