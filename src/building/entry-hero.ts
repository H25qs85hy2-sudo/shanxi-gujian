import './entry-hero.css';
import { muralViewer } from './yl-scroll';
import { photosOf, openPhoto } from '../map/photos';
import { icon } from '../icons';

/** 封面与形制实拍为同一张照片时，复用原文的坐标、原图和大图识读。 */
export function wireHero(root: HTMLElement) {
  const banner = root.querySelector<HTMLElement>('.bp-banner');
  const media = banner?.querySelector<HTMLElement>('.bp-banner-media');
  const img = media?.querySelector<HTMLImageElement>('img');
  const file = banner?.querySelector<HTMLElement>('.bp-banner-credit')?.dataset.photo;
  if (banner && media && img && root.classList.contains('entry-nc') && file === 'nanchan/01.jpg')
    return nanchanHero(root, banner, media, img);
  if (banner && media && img && root.classList.contains('entry-mt') && file === 'yingxian/02.jpg')
    return towerHero(root, banner, media, img);
  if (banner && media && img && root.classList.contains('entry-jc') && file === 'jinci/01.jpg')
    return jinHero(banner, media, img);
  if (banner && media && img && root.classList.contains('entry-hy') && file === 'huayan/02.jpg')
    return huayanHero(banner, media, img);
  if (banner && media && img && root.classList.contains('entry-sh') && file === 'shanhua/01.jpg')
    return photoRoute(banner, media, img, false);
  if (banner && media && img && root.classList.contains('entry-yl') && file === 'yongle/01.jpg')
    return photoRoute(banner, media, img, true);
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

// 应县木塔沿用晚景实拍。以下均为 1400 × 787 原图读点，不由照片透视反推实测尺寸。
function towerHero(root: HTMLElement, banner: HTMLElement, media: HTMLElement, img: HTMLImageElement) {
  const jump = [...root.querySelectorAll<HTMLButtonElement>('.bp-guide button')].find(b => b.textContent === '塔高');
  const source = [...root.querySelectorAll<HTMLElement>('.bp-step > p')].find(p => p.textContent.startsWith('木塔高'));
  const measure = source?.textContent.match(/台基面以上\s*([\d.]+)\s*米（(\d+)\s*年测绘）/);
  if (!jump || !measure) return;
  const rail = document.createElement('div');
  rail.className = 'eh-switch';
  rail.setAttribute('role', 'group');
  rail.ariaLabel = '看应县木塔的尺度与层次';
  rail.innerHTML = icon('view');
  const surround = img.cloneNode() as HTMLImageElement;
  surround.className = 'mt-surround';
  surround.alt = '';
  surround.removeAttribute('data-big');
  const body = document.createElement('div');
  body.className = 'mt-body';
  const rule = document.createElement('div');
  rule.className = 'mt-rule';
  rule.innerHTML = '<button type="button"><small>台基面以上</small><b>' + measure[1] + ' 米</b><small>' + measure[2] + ' 年测绘 ↘</small></button>';
  const open = rule.querySelector('button')!;
  open.title = '跳到塔高讲解，对照不同测量口径';
  open.onclick = () => jump.click();

  const pair = document.createElement('div');
  pair.className = 'mt-row';
  pair.innerHTML = '<button type="button" class="mt-up"></button><span>暗层</span><button type="button" class="mt-down"></button>';
  const [up, dark, down] = [...pair.children] as [HTMLButtonElement, HTMLElement, HTMLButtonElement];
  // 从底层往上，明层定位到门窗，暗层定位到平坐下方的结构带。
  const floors = [674, 535, 451, 371, 298];
  const hidden = [559, 477, 397, 323];
  let current = 0;
  const buttons = ['全貌', '塔高', '明暗层'].map((title, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = title;
    button.tabIndex = i === 0 ? 0 : -1;
    button.setAttribute('aria-pressed', String(i === 0));
    button.onclick = () => choose(i);
    rail.append(button);
    return button;
  });
  function choose(index: number) {
    if (index === current) return;
    current = index;
    buttons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(index === i));
      b.tabIndex = i === index ? 0 : -1;
    });
    rule.inert = index !== 1;
    pair.inert = index !== 2;
    banner.classList.add('mt-flying');
    layout();
  }
  let lower = 2;
  function show(n: number) {
    lower = Math.max(1, Math.min(4, n));
    pair.dataset.pair = String(lower);
    up.textContent = '一二三四五'[lower] + '层' + (lower === 4 ? '' : ' ↑');
    down.textContent = '一二三四五'[lower - 1] + '层' + (lower === 1 ? '' : ' ↓');
    up.disabled = lower === 4;
    down.disabled = lower === 1;
    up.ariaLabel = up.textContent.slice(0, 2) + (up.disabled ? '' : '，向上看一层');
    down.ariaLabel = down.textContent.slice(0, 2) + (down.disabled ? '' : '，向下看一层');
    dark.ariaLabel = up.textContent.slice(0, 2) + '与' + down.textContent.slice(0, 2) + '之间的暗层';
    layout();
  }
  up.onclick = () => show(lower + 1);
  down.onclick = () => show(lower - 1);
  function layout() {
    const w = banner.clientWidth, h = banner.clientHeight;
    const meta = banner.querySelector<HTMLElement>('.bp-banner-meta')!;
    const narrow = w <= 760;
    const x = narrow ? w * .60 : Math.max(w * .57, Math.min(w * .72, meta.offsetLeft + meta.offsetWidth + h * .28));
    const top = narrow ? rail.offsetTop + rail.offsetHeight + 12 : 19;
    const bottom = narrow ? meta.offsetTop - 10 : h - 43;
    const k = (bottom - top) / (710 - 120);
    let z = k, focus = 735, y = top - 120 * k;
    let center = x;
    if (current === 1) {
      center = Math.min(x, w - (narrow ? 93 : w < 980 ? 123 : 162) - k * 186);
      rule.style.cssText = `left:${center + k * 182}px;top:${top}px;height:${590*k}px;--arm:${k*182}px`;
    } else if (current === 2) {
      const upper = floors[lower], mid = hidden[lower - 1], base = floors[lower - 1];
      z = Math.min(2.1, (bottom - top - 54) / (base - upper));
      const middle = (top + bottom) / 2;
      center = Math.min(w - 125, x + w * .075, rail.offsetLeft > w / 2 ? rail.offsetLeft - 130 : w);
      focus = 765;
      y = middle - (upper + base) / 2 * z;
      const m = mid * z + y;
      const gutter = narrow ? 38 : 45;
      const label = (el: HTMLElement, row: number, pos: number) => {
        const dx = row * z + y - pos;
        el.style.cssText = `left:${center + 50}px;top:${pos}px;--len:${Math.hypot(50, dx)}px;--dy:${dx}px;--a:${Math.atan2(-dx,50)}rad`;
      };
      label(up, upper, Math.min(upper * z + y, m - gutter));
      label(dark, mid, m);
      label(down, base, Math.max(base * z + y, m + gutter));
    }
    body.style.transform = `translate(${center - z*focus}px, ${y}px) scale(${z})`;
  }
  banner.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape' && current) {
      buttons[0].focus({ preventScroll: true });
      choose(0);
      return;
    }
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (current === 2 && (i === 2 || pair.contains(e.target as Node)) && ['ArrowUp','ArrowDown'].includes(e.key)) {
      e.preventDefault();
      show(lower + (e.key === 'ArrowUp' ? 1 : -1));
      return;
    }
    if (i < 0 || !['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
    buttons[next].focus({ preventScroll: true });
    choose(next);
  });
  function start() {
    if (!img.naturalWidth || rail.isConnected) return;
    banner.classList.add('eh-banner');
    media.before(rail);
    rule.inert = pair.inert = true;
    body.append(img);
    media.append(surround, body, rule, pair);
    show(2);
    const observer = new ResizeObserver(() => {
      banner.classList.remove('mt-flying');
      layout();
    });
    observer.observe(banner);
    observer.observe(banner.querySelector<HTMLElement>('.bp-banner-meta')!);
  }
  if (img.naturalWidth) start();
  else img.addEventListener('load', start, { once: true });
}

// 晋祠的全景、柱头近照和廊下视角分别来自三张实拍。锚点按原片比例取，前廊两端标在廊柱和殿门上。
function jinHero(banner: HTMLElement, media: HTMLElement, cover: HTMLImageElement) {
  const photos = photosOf('1-0085-3-038');
  const files = ['jinci/01.jpg','jinci/05.jpg','jinci/04.jpg'];
  if (!files.every(file => photos.some(p => p.file === file))) return;
  const credit = banner.querySelector<HTMLButtonElement>('.bp-banner-credit')!;
  const rail = document.createElement('div');
  rail.className = 'eh-switch';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', '看晋祠圣母殿实拍');
  rail.innerHTML = icon('view');
  const shots = files.map((file, i) => {
    const photo = photos.find(p => p.file === file)!;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = ['全貌', '盘龙柱', '前廊'][i];
    b.tabIndex = i ? -1 : 0;
    b.setAttribute('aria-pressed', String(!i));
    b.onclick = () => void choose(i);
    rail.append(b);
    if (!i) return { photo, b, layer: cover, img: cover };
    const layer = document.createElement('div');
    layer.className = 'jc-shot';
    layer.inert = true;
    const img = new Image();
    img.alt = photo.caption;
    const view = document.createElement('div');
    view.className = 'jc-detail';
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'eh-label ' + (i === 1 ? 'jc-dragon' : 'jc-depth');
    label.textContent = (i === 1 ? '木雕盘龙' : '前廊深两间') + ' ↗';
    label.setAttribute('aria-label', '放大看' + photo.caption);
    label.onclick = () => credit.click();
    if (i === 2) {
      const line = document.createElement('span');
      line.className = 'jc-measure';
      view.append(line);
    }
    view.append(img, label);
    layer.append(view);
    media.append(layer);
    return {photo, b, layer, img};
  });
  let current = 0, requested = 0;
  async function choose(n: number) {
    requested = n;
    const { photo, img, b, layer } = shots[n];
    if (current === n) return;
    // 选中才取大图，等待期间保留上一幅和署名。快切时旧请求不能覆盖新选择。
    if (n && !layer.style.getPropertyValue('--shot')) {
      b.setAttribute('aria-busy', 'true');
      if (!img.src || (img.complete && !img.naturalWidth)) img.src = import.meta.env.BASE_URL + 'photos/' + photo.file;
      try { await img.decode(); }
      catch {
        b.title = '实拍未加载，点击重试';
        if (requested === n) requested = current;
        return;
      } finally { b.removeAttribute('aria-busy'); }
      b.removeAttribute('title');
      if (requested !== n) return;
      layer.style.setProperty('--shot', 'url("' + img.src + '")');
    }
    current = n;
    shots.forEach((s,i) => {
      s.b.tabIndex = i === n ? 0 : -1;
      s.b.setAttribute('aria-pressed', String(i === n));
      s.layer.inert = i !== n;
    });
    credit.dataset.photo = photo.file;
    credit.querySelector('i')!.textContent = photo.caption;
    credit.querySelector('span')!.textContent = '\u00a0· ' + photo.author + ' · ' + photo.license;
  }
  banner.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    const i = shots.findIndex(s => s.b === e.target);
    if (e.key === 'Escape' && (current || requested)) {
      shots[0].b.focus({preventScroll:true});
      void choose(0);
    } else if (i >= 0 && ['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) {
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
      shots[next].b.focus({preventScroll:true});
      void choose(next);
    }
  });
  banner.classList.add('eh-banner');
  media.before(rail);
}

function huayanHero(banner: HTMLElement, media: HTMLElement, cover: HTMLImageElement) {
  const id = '1-0091-3-044';
  const list = photosOf(id);
  const upper = list.find(p => p.file === 'huayan/02.jpg');
  const lower = list.find(p => p.file === 'huayan/03.jpg');
  const credit = banner.querySelector<HTMLButtonElement>('.bp-banner-credit');
  if (!upper || !lower || !credit) return;
  const layer = document.createElement('div');
  layer.className = 'hy-lower';
  const img = new Image();
  img.alt = lower.caption;
  layer.append(img);
  media.append(layer);
  const rail = document.createElement('div');
  rail.className = 'eh-switch';
  rail.setAttribute('role', 'group');
  rail.ariaLabel = '华严寺两殿实拍';
  rail.innerHTML = icon('view');
  const other = credit.cloneNode(true) as HTMLButtonElement;
  other.dataset.photo = lower.file;
  other.querySelector('i')!.textContent = lower.caption;
  other.querySelector('span')!.textContent = ' · ' + lower.author + ' · ' + lower.license;
  other.onclick = () => openPhoto(id, lower.file, () => other.focus({preventScroll:true}));
  credit.after(other);
  credit.querySelector("span")!.dataset.sign = upper.author + " · " + upper.license;
  other.querySelector("span")!.dataset.sign = lower.author + " · " + lower.license;
  const labels = [upper, lower].map((p,i) => {
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'hy-caption';
    label.textContent = (i ? '下寺 · 薄伽教藏殿' : '上寺 · 大雄宝殿') + ' ↗';
    label.onclick = () => openPhoto(id,p.file, () => label.focus({preventScroll:true}));
    banner.append(label);
    return label;
  });
  let requested = 0, current = -1, decoded = false;
  const buttons = ['上寺','下寺','两殿对照'].map((name,i) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.type = 'button';
    rail.append(b);
    b.onclick = () => void choose(i);
    return b;
  });
  async function choose(n:number) {
    requested = n;
    if (current === n) return;
    if (n && !decoded) {
      const b = buttons[n];
      b.setAttribute('aria-busy','true');
      if (!img.src || img.complete) img.src = import.meta.env.BASE_URL + 'photos/' + lower!.file;
      try { await img.decode(); decoded = true; }
      catch { b.title = '实拍未加载，点击重试'; return; }
      finally { b.removeAttribute('aria-busy'); }
      if (requested !== n) return;
    }
    current = n;
    buttons.forEach((b,i) => {
      b.tabIndex = i === n ? 0 : -1;
      b.setAttribute('aria-pressed',String(n === i));
      b.removeAttribute('title');
    });
    banner.dataset.hall = ['upper','lower','both'][n];
    labels.forEach((label,i) => label.hidden = n !== 2 && i !== n);
    credit!.hidden = n === 1;
    other.hidden = n === 0;
    layer.inert = n === 0;
    cover.inert = n === 1;
  }
  rail.addEventListener('keydown', e => {
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (i < 0 || !['ArrowLeft','ArrowRight','Home','End','Escape'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'End' ? 2 : e.key === 'Home' || e.key === 'Escape' ? 0 : (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
    buttons[next].focus({preventScroll:true});
    void choose(next);
  });
  banner.classList.add('eh-banner');
  media.before(rail);
  void choose(0);
}

// 切换照片时等目标图解码后再同步署名和查看入口。
function photoRoute(banner: HTMLElement, media: HTMLElement, cover: HTMLImageElement, yl: boolean) {
  const id = yl ? '1-0093-3-046' : '1-0088-3-041';
  const list = photosOf(id);
  const start = yl ? 0 : 2;
  const scroll = yl ? muralViewer() : null;
  const files = yl ? ['yongle/01.jpg','yongle/08.jpg','mural'] : ['shanhua/14.jpg','shanhua/02.jpg','shanhua/01.jpg'];
  const credit = banner.querySelector<HTMLButtonElement>('.bp-banner-credit');
  if (!credit || !files.every(f => f === 'mural' || list.some(p => p.file === f))) return;
  const rail = document.createElement('div');
  rail.className = 'eh-switch sh-route';
  rail.setAttribute('role','group');
  rail.ariaLabel = yl ? '从殿前看向壁画' : '沿中轴线看三座庑殿顶';
  const label = document.createElement('button');
  label.type = 'button';
  label.className = 'sh-enlarge';
  const names = yl ? ['三清殿','匾额','朝元图'] : ['天王殿','三圣殿','大雄宝殿'];
  const shots = files.map((file,i) => {
    const photo = file === 'mural' ? { file, caption:'《朝元图》局部', author:'维基共享资源', license:'公有领域' } : list.find(p => p.file === file)!;
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = '<small aria-hidden="true">' + '0' + (i + 1) + '</small>' + names[i];
    b.onclick = () => void choose(i);
    if (i) rail.append(document.createElement('i'));
    rail.append(b);
    const img = i === start ? cover : new Image();
    if (img !== cover) {
      img.className = 'sh-exterior';
      img.alt = photo.caption;
      img.inert = true;
      media.append(img);
    }
    return {img,b,photo,ready:i === start};
  });
  let current = -1, requested = start;
  async function choose(n: number) {
    requested = n;
    if (n === current) return;
    const shot = shots[n];
    const { img, photo, b } = shot;
    if (!shot.ready) {
      b.setAttribute('aria-busy','true');
      if (!img.src || img.complete) img.src = photo.file === 'mural' ? './study/yonglegong/cover.webp' : import.meta.env.BASE_URL + 'photos/' + photo.file;
      try { await img.decode(); shot.ready = true; }
      catch { b.title = '照片未加载，点击重试'; return; }
      finally { b.removeAttribute('aria-busy'); }
      if (requested !== n) return;
    }
    current = n;
    shots.forEach((s,i) => {
      s.b.tabIndex = n === i ? 0 : -1;
      s.b.setAttribute('aria-pressed',String(n === i));
      s.img.inert = n !== i;
      s.img.classList.toggle('sh-current',i === n);
    });
    b.removeAttribute('title');
    const painting = photo.file === 'mural';
    banner.dataset.court = yl ? ['hall','tablet','mural'][n] : ['gate','middle','main'][n];
    label.textContent = painting ? '展开长卷 ↗' : '放大实拍 ↗';
    label.ariaLabel = painting ? '展开《朝元图》长卷' : '放大实拍，' + photo.caption;
    credit!.dataset.photo = photo.file;
    credit!.querySelector('i')!.textContent = photo.caption;
    credit!.querySelector('span')!.textContent = ' · ' + photo.author + ' · ' + photo.license;
  }
  if (scroll) {
    credit.addEventListener('click',e=>{
      if(current !== 2) return;
      e.stopImmediatePropagation();
      scroll(credit);
    },true);
    const card = banner.closest('.entry-yl')?.querySelector('.bp-three');
    const node = [...(card?.querySelectorAll('dd p') ?? [])].flatMap(p=>[...p.childNodes])
      .find((n): n is Text => n instanceof Text && n.data.includes('朝元图'));
    if (node) {
      const title = node.splitText(node.data.indexOf('朝元图'));
      title.splitText(3);
      const read = document.createElement('button');
      read.className = 'yl-read';
      read.type = 'button';
      read.ariaLabel = '展开《朝元图》长卷';
      read.onclick = () => scroll(read);
      title.replaceWith(read);
      read.append(title);
    }
  }
  label.onclick = () => scroll && current === 2 ? scroll(label) : openPhoto(id,shots[current].photo.file,() => label.focus({preventScroll:true}));
  rail.addEventListener('keydown',e=>{
    const i = shots.findIndex(s=>s.b === e.target);
    if(i < 0 || !['ArrowLeft','ArrowRight','End','Home','Escape'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'Escape' ? start : e.key === 'End' ? 2 : (i + (e.key === 'ArrowLeft' ? 2 : 1)) % 3;
    shots[next].b.focus({preventScroll:true});
    void choose(next);
  });
  banner.classList.add('eh-banner');
  media.before(rail);
  banner.append(label);
  void choose(start);
}
