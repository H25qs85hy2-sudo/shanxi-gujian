import './discover-first.css';
import { coverOf } from './photos';

type Hall = { unitId: string; name: string; year: number | null };

// 用目录的年代和照片清单的署名。图片读不到仍有完整的对比入口。
export function firstPair(halls: Hall[], esc: (v: string) => string) {
  const credits: string[] = [];
  const panels = halls.map(h => {
    const image = coverOf(h.unitId);
    const title = esc(h.name);
    if (image) {
      const { source, author, license } = image.photo;
      const info = esc(author) + ' · ' + esc(license);
      credits.push(`<div>${title} · ${source ? `<a href="${esc(source)}" target="_blank" rel="noopener">${info} ↗</a>` : info}</div>`);
    }
    return `<span class="first-hall">
      ${image ? `<img data-first-src="${esc(image.small)}" alt="${esc(image.photo.caption)}" decoding="async" fetchpriority="low">` : ''}
      <span>${title}<small>${h.year ? h.year + ' 年' : ''}</small></span>
    </span>`;
  });
  return `<li class="first-pair">
    <a href="./compare.html?ids=nanchan,foguang" data-point="${halls.map(h => h.unitId).join(' ')}">
      <span class="first-halls">${panels.join('')}</span>
      <strong>同是唐代木构，哪里不同？</strong>
      <b>两座唐代木构并排看</b><small>同比例对比</small>
    </a>
    ${credits.length ? `<details><summary>照片署名</summary>${credits.join('')}</details>` : ''}
  </li>`;
}

// 地图可见再取图。直接进名片、搜索或封面时不与主画面争带宽。
export function wireFirst(clues: HTMLElement, labels: HTMLElement, names: Map<string, HTMLElement>) {
  const pair = clues.querySelector<HTMLElement>('.first-pair')!;
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return;
    observer.disconnect();
    for (const image of pair.querySelectorAll<HTMLImageElement>('[data-first-src]')) {
      image.onload = () => image.classList.add('ready');
      image.onerror = () => image.remove();
      image.src = image.dataset.firstSrc!;
    }
  });
  observer.observe(pair);

  // 只强调已经显示的题签，不改变镜头、筛选、选中状态或地图标注的避让顺序。
  let active: HTMLElement | null = null;
  function mark(row: HTMLElement | null) {
    if (active === row) return;
    active = row;
    const ids = new Set(row?.dataset.point?.split(' '));
    let count = 0;
    for (const [id, el] of names) {
      const on = ids.has(id) && el.style.display !== 'none';
      el.classList.toggle('first-lit', on);
      if (on) count++;
    }
    labels.classList.toggle('first-looking', count > 0);
  }
  for (const link of clues.querySelectorAll<HTMLElement>('[data-point]')) {
    link.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') mark(link); });
    link.addEventListener('pointerleave', () => mark(null));
    link.addEventListener('focus', () => { if (link.matches(':focus-visible')) mark(link); });
    link.addEventListener('blur', () => mark(null));
    link.addEventListener('click', () => mark(null));
  }
  clues.addEventListener('keydown', e => { if (e.key === 'Escape') mark(null); });
}
