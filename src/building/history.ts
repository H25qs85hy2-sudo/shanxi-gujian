import { wireTime } from './entry-time';
import './history.css';

// 只索引原文明确写出的公元年份。用「同年」作阅读线索，不据此认定是同一件事。
// 跳过约数、年段、一年多条等可能产生歧义的时间轴节点。
export function wireHistory(root: HTMLElement) {
  const nanchan = root.classList.contains('entry-nc');
  const years = new Map<string, HTMLElement | null>();
  for (const row of root.querySelectorAll<HTMLElement>('.bp-tl > li')) {
    const year = /^(\d{3,4})\s*年$/.exec(row.querySelector('time')!.textContent.trim())?.[1];
    if (year) years.set(year, years.has(year) ? null : row);
  }
  let marked: HTMLElement | undefined;
  let lit: HTMLElement | undefined;
  let frame = 0;
  let stop = () => {};
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // 双向跳转只做一次定位。滚轮、触屏、按键和下一次点选都能立刻接手。
  function visit(target: HTMLElement, returnLink: HTMLElement, label: HTMLElement) {
    stop();
    marked?.classList.remove('history-mark');
    lit?.classList.remove('history-lit');
    lit = returnLink;
    lit.classList.add('history-lit');
    if (location.hash !== '#' + target.id) history.pushState(history.state, '', '#' + target.id);
    const abort = new AbortController();
    stop = () => { cancelAnimationFrame(frame); abort.abort(); };
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate', 'resize']) {
      window.addEventListener(type, stop, { passive: true, signal: abort.signal });
    }
    const text = target.closest<HTMLElement>('.bp-story-text');
    const letter = matchMedia('(min-width: 761px)').matches && text?.closest('.mt-letter');
    const start = scrollY;
    const begin = performance.now();
    const number = text?.querySelector<HTMLElement>('.bp-story-n');
    const numberEnd = number ? parseFloat(getComputedStyle(number).top) + number.offsetHeight + 10 : 0;
    const margin = Math.max(numberEnd, parseFloat(getComputedStyle(target).scrollMarginTop));
    const finish = () => {
      const pos = target.getBoundingClientRect();
      // 典故标题和目标段落能一起读时，把标题一起带上。短屏优先显示目标段落。
      const head = text?.getBoundingClientRect().top ?? pos.top;
      // 木塔的 1933 年在故事末段。让它靠近下沿，短横屏也能同时看到上方的旧影。
      if (letter) {
        const opening = head - margin;
        return scrollY + Math.min(pos.top - margin, Math.max(opening, pos.bottom + 36 - innerHeight));
      }
      const top = pos.bottom - head < innerHeight - margin - 16 ? head : pos.top;
      return scrollY + top - margin;
    };
    const duration = Math.min(740, 450 + Math.abs(finish() - start) / 10);
    function step(now: number) {
      const t = still.matches ? 1 : Math.max(0, Math.min(1, (now - begin) / duration));
      const ease = t * t * (3 - 2 * t);
      scrollTo({ top: start + (finish() - start) * ease, behavior: 'instant' });
      if (t < 1) { frame = requestAnimationFrame(step); return; }
      stop();
      marked = label;
      marked.classList.add('history-mark');
      returnLink.focus({ preventScroll: true });
    }
    step(begin);
  }

  function connect(parent: HTMLElement, href: string, name: string, aria: string) {
    const a = document.createElement('a');
    a.className = 'history-link';
    a.href = '#' + href;
    a.textContent = name;
    a.setAttribute('aria-label', aria);
    parent.append(a);
    return a;
  }
  function onFollow(link: HTMLElement, go: () => void) {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      go();
    });
  }

  root.querySelectorAll<HTMLElement>('.bp-story-text').forEach((story, i) => {
    const title = story.querySelector('h3')!.textContent;
    const nav = document.createElement('span');
    nav.className = 'history-years';
    nav.textContent = '时间轴';
    const seen = new Set<string>();
    story.querySelectorAll<HTMLElement>('p:not(.bp-story-n)').forEach((para, j) => {
      const excerpt = para.cloneNode(true) as HTMLElement;
      excerpt.querySelectorAll('.cite-ref').forEach((ref) => ref.remove());
      // 南禅寺题记用年号，名片和年表均明确给出建中三年对应 782 年。只匹配这句引文。
      const dates = nanchan ? excerpt.textContent.replace('大唐建中三年', '782 年') : excerpt.textContent;
      for (const [, year] of dates.matchAll(/(?<![\d前约–—-])(\d{3,4})(?=\s*年|）)/g)) {
        const row = years.get(year);
        if (!row || seen.has(year)) continue;
        seen.add(year);
        para.id = 'story-' + (i + 1) + '-p' + (j + 1);
        const down = connect(row.querySelector('div')!, para.id, '读故事 · ' + title, year + ' 年也见于故事《' + title + '》');
        const up = connect(nav, row.id, year + ' 年', '回到时间轴 ' + year + ' 年');
        onFollow(down, () => visit(para, up, para));
        onFollow(up, () => visit(row, down, row.querySelector('p')!));
      }
    });
    if (seen.size) story.querySelector('.bp-story-n')!.append(nav);
  });

  if (nanchan || root.matches('.entry-fg, .entry-mt')) wireTime(root, years, visit, onFollow);

  // 异步生成的段落可能赶不上浏览器首次处理网址锚点。仅补上尚未定位的首次打开。
  const anchor = location.hash;
  if (/^#(?:timeline|timeline-event-\d+|stories|story-\d+-p\d+)$/.test(anchor)) {
    requestAnimationFrame(() => {
      if (location.hash === anchor && !scrollY) {
        root.querySelector(anchor)?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
  }
}
