import type { Citation } from '../cite';
import { parseEra } from '../map/era';

interface TimelineItem extends Citation {
  date: string;
  text: string;
}

// 色带沿用地图的起始年。五代和辽、宋和辽有并行时期，带名用“·”并列（山西北部属辽、南部属宋）；金以后照朝代名。
const bands = [
  ['西周', '西周'], ['东周', '东周'], ['秦', '秦'], ['西汉', '西汉'], ['东汉', '东汉'],
  ['晋', '晋'], ['北魏', '北魏'], ['东魏', '东魏'], ['北齐', '北齐'], ['隋', '隋'],
  ['唐', '唐'], ['五代', '五代'], ['辽', '五代 · 辽'], ['宋', '宋 · 辽'], ['金', '金'],
  ['元', '元'], ['明', '明'], ['清', '清'], ['民国', '近现代'],
].map(([key, name]) => ({ ...parseEra(key), name }));
const latestBands = [...bands].reverse();

export function timelineYear(date: string): number | null {
  const first = /(前\s*)?(\d+)/.exec(date);
  if (!first) return null;
  const n = Number(first[2]);
  const rest = date.slice(first.index + first[0].length);
  // “15—19 世纪”取第 15 世纪的第一年，年号括注里的阿拉伯数字照常取。
  const year = /^(?:\s*[–—-]\s*\d+)?\s*世纪/.test(rest) ? (n - 1) * 100 + 1 : n;
  return first[1] ? -year : year;
}

export function timelineBlock(items: TimelineItem[], esc: (s: string) => string, ref: (item: TimelineItem) => string) {
  const events = items.map((item, i) => ({
    item,
    id: `timeline-event-${i + 1}`,
    year: timelineYear(item.date),
    era: parseEra(item.date.replace(/\d+/g, '')),
    uncertain: /相传|约|一说|疑问|或|前后/.test(item.date),
  }));
  const dated = events.flatMap((event) => event.year === null ? [] : [{ ...event, year: event.year }])
    .sort((a, b) => a.year - b.year);
  const first = events.reduce((year, event) => Math.min(year, event.year ?? event.era.year), Infinity);
  const start = latestBands.find((band) => band.year <= first)?.year ?? first;
  const end = new Date().getFullYear();
  const plotted = dated.filter(({ year }) => year <= end);
  const hasScroll = new Set(plotted.map(({ year }) => year)).size >= 2;
  const eraFor = ({ year, era }: (typeof events)[number]) =>
    year === null ? '' : era.name || latestBands.find((band) => band.year <= year)?.name || '';

  // 年份里数字和“年”“世纪”之间用不断行的空格，免得“471–499”和“年”分到两行
  // 年份范围“471–499”的连接号后面也不断开
  // 每段年份不折行（white-space: nowrap）；特别长的（带括注、几种说法）只在“（”前分段，左栏放不下时才在段与段之间换行
  const dateText = (d: string) =>
    esc(d).split(/(?=（)(.*)/s).filter(Boolean).map((part) => `<span class="tl-seg">${part}</span>`).join('');
  const list = `<ol class="bp-tl" role="list">${events.map((event) => {
    const { item, id } = event;
    return `<li id="${id}" tabindex="-1" data-kind="${esc(item.kind ?? '')}" data-era="${esc(eraFor(event))}"${event.uncertain ? ' data-uncertain' : ''}>
      <time>${dateText(item.date)}</time><div><p>${esc(item.text)}${ref(item)}</p></div>
    </li>`;
  }).join('')}</ol>`;
  if (!hasScroll) return `<div class="bp-tl-body">${list}</div>`;

  const percent = (year: number) => (year - start) / (end - start) * 100;
  const colors = ['qing', 'ochre', 'accent', 'muted'] as const;
  const ribbon = bands.map((band, i) => {
    const from = Math.max(start, band.year);
    const to = Math.min(end, bands[i + 1]?.year ?? end);
    if (from >= to) return '';
    return `<div class="bp-tl-band" style="--tl-band-width:${percent(to) - percent(from)}%;--tl-band-color:var(--${colors[i % colors.length]})" title="${band.name}"><span>${band.name}</span></div>`;
  }).join('');

  // 点的横坐标只由年份决定。同年或挤在一起时换一行，给每个按钮留出点击范围。
  // 轴最窄 40rem，4% 留得出 24px 的点击范围。
  const lanes: number[] = [];
  const ticks = plotted.map(({ item, id, year, uncertain }) => {
    const x = percent(year);
    const free = lanes.findIndex((last) => x - last >= 4);
    const lane = free < 0 ? lanes.length : free;
    lanes[lane] = x;
    const label = `${item.date} · ${item.text.slice(0, 16)}${item.text.length > 16 ? '…' : ''}${uncertain ? '（年代未定）' : ''}`;
    return `<button type="button" class="bp-tl-tick"${uncertain ? ' data-uncertain' : ''} aria-controls="${id}" aria-label="${esc(label)}" title="${esc(label)}" style="--tl-x:${x}%;--tl-lane:${lane}"></button>`;
  }).join('');

  return `<div class="bp-tl-scroll" role="region" aria-label="朝代长卷" tabindex="0">
    <div class="bp-tl-axis">
      <div class="bp-tl-end">今</div>
      <div class="bp-tl-ribbon">${ribbon}</div>
      <div class="bp-tl-ticks" style="--tl-lanes:${lanes.length}">${ticks}</div>
    </div>
  </div>
  <p class="bp-tl-caption">色带按朝代起始年分段${plotted.some(({ uncertain }) => uncertain) ? ' · 空心点表示年代未定' : ''}</p>
  <div class="bp-tl-body">
    <div class="bp-tl-reading" aria-hidden="true"><div class="bp-tl-reading-text"><span class="bp-tl-reading-date"></span><span class="bp-tl-reading-era"></span></div></div>
    ${list}
  </div>`;
}

function fitBandLabels(ribbon: HTMLElement) {
  const labels = [...ribbon.querySelectorAll<HTMLElement>('.bp-tl-band span')];
  const fit = () => {
    // 只给色带上方的小签排位，同一行相邻两签至少留 4 像素。
    const narrow = labels.filter((label) => getComputedStyle(label).position === 'absolute')
      .map((label) => ({ label, bounds: label.getBoundingClientRect() }));
    const ends: number[] = [];
    for (const { label, bounds } of narrow) {
      const free = ends.findIndex((end) => end + 4 <= bounds.left);
      const row = free < 0 ? ends.length : free;
      ends[row] = bounds.right;
      label.style.setProperty('--tl-label-row', String(row));
    }
    ribbon.style.setProperty('--tl-label-rows', String(ends.length));
  };
  fit();
  void document.fonts.ready.then(fit);
  new ResizeObserver(fit).observe(ribbon);
}

// 左栏宽度按这一页最长的年份定（不超过列表宽的四成），年份一行写完，不再被固定栏宽挤成两行
function fitDateColumn(root: HTMLElement) {
  const list = root.querySelector<HTMLOListElement>('.bp-tl');
  if (!list) return;
  const fit = () => {
    const cap = list.clientWidth * 0.4;
    // 一行放得下（不超过列表宽的四成）的按整行算；放不下的只按最长的一段算，括注挪到下一行
    let need = 0;
    for (const time of list.querySelectorAll('time')) {
      const segs = [...time.querySelectorAll<HTMLElement>('.tl-seg')].map((seg) => seg.getBoundingClientRect().width);
      const whole = segs.reduce((a, b) => a + b, 0);
      need = Math.max(need, whole <= cap ? whole : Math.max(...segs));
    }
    if (!need) return;
    const col = Math.ceil(need) + 2;
    list.style.setProperty('--tl-date-w', `${col}px`);
    // 少数特别长的（几种说法并列）放不下一行：括注整段挪到下一行、小一号，像个注，不是被挤断的
    for (const time of list.querySelectorAll('time')) {
      const segs = [...time.querySelectorAll<HTMLElement>('.tl-seg')];
      time.classList.toggle('tl-two', segs.length > 1 && segs.reduce((a, s) => a + s.getBoundingClientRect().width, 0) > col);
    }
  };
  fit();
  void document.fonts?.ready.then(fit);
  let width = list.clientWidth;
  new ResizeObserver(() => {
    if (list.clientWidth !== width) { width = list.clientWidth; fit(); }
  }).observe(list);
}

export function wireTimeline(root: HTMLElement) {
  fitDateColumn(root);
  const reading = root.querySelector<HTMLElement>('.bp-tl-reading');
  if (!reading) return;
  fitBandLabels(root.querySelector<HTMLElement>('.bp-tl-ribbon')!);
  const readingText = reading.querySelector<HTMLElement>('.bp-tl-reading-text')!;
  const date = reading.querySelector<HTMLElement>('.bp-tl-reading-date')!;
  const era = reading.querySelector<HTMLElement>('.bp-tl-reading-era')!;
  const rows = [...root.querySelectorAll<HTMLLIElement>('.bp-tl > li')];
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ticks = new Map<string, HTMLButtonElement>();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const easing = getComputedStyle(reading).getPropertyValue('--ease').trim();
  const timing = { duration: 90, easing };
  let animation: Animation | undefined;
  let active: HTMLLIElement | undefined;

  function showDate(row: HTMLLIElement) {
    date.innerHTML = row.querySelector('time')!.innerHTML;
    era.textContent = row.dataset.era ?? '';
  }

  function setCurrent(row: HTMLLIElement) {
    if (row === active) return;
    const animate = !!active && !still.matches && readingText.getClientRects().length > 0;
    animation?.cancel();
    animation = undefined;
    if (active) {
      active.classList.remove('on');
      ticks.get(active.id)?.removeAttribute('aria-current');
    }
    active = row;
    row.classList.add('on');
    ticks.get(row.id)?.setAttribute('aria-current', 'true');
    if (!animate) {
      showDate(row);
      return;
    }
    const outgoing = readingText.animate([
      { opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-6px)' },
    ], timing);
    animation = outgoing;
    outgoing.onfinish = () => {
      if (animation !== outgoing) return;
      showDate(row);
      animation = readingText.animate([
        { opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' },
      ], timing);
    };
  }

  still.addEventListener('change', () => {
    if (still.matches && active) {
      animation?.cancel();
      animation = undefined;
      showDate(active);
    }
  });
  for (const tick of root.querySelectorAll<HTMLButtonElement>('.bp-tl-tick')) {
    const row = byId.get(tick.getAttribute('aria-controls')!)!;
    ticks.set(row.id, tick);
    tick.addEventListener('click', () => {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: 'start', behavior: still.matches ? 'instant' : 'smooth' });
      setCurrent(row);
    });
  }

  setCurrent(rows[0]);
  if (!('IntersectionObserver' in window)) return;
  let observer: IntersectionObserver | undefined;
  function watchReadingLine() {
    observer?.disconnect();
    // 观察贴字下方的一像素，点刻度时条目也滚到同一条线上。
    const line = Math.round(parseFloat(getComputedStyle(rows[0]).scrollMarginTop)) + 2;
    observer = new IntersectionObserver((entries) => {
      const here = entries.find(({ isIntersecting, boundingClientRect }) => isIntersecting && boundingClientRect.bottom > line);
      if (here) setCurrent(here.target as HTMLLIElement);
    }, { rootMargin: `${-line}px 0px ${line + 1 - innerHeight}px 0px` });
    for (const row of rows) observer.observe(row);
  }
  watchReadingLine();
  window.addEventListener('resize', watchReadingLine);
}
