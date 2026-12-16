import type { Citation } from '../cite';
import { icon, type IconName } from '../icons';
import { parseEra } from '../map/era';

interface TimelineItem extends Citation {
  date: string;
  text: string;
  /** 手动指定事件类型；不写按文字里的关键词判 */
  event?: string;
}

// 事件类型（2026-12-14，外部评估 5.4）：按条目文字里的关键词判，只沾一类的才标图标，
// 几类都沾（如“大修时发现题记”）或都不沾的保留通用节点；判错的在数据里写 event 指定，“无”就不标。
// 这只是帮读者扫一眼的分类，不是新事实
const EVENTS: { name: string; icon: IconName; re: RegExp }[] = [
  { name: '保护', icon: 'evProtect', re: /重点文物保护单位|文物保护单位|世界遗产|世界文化遗产|列为|列入|公布为/ },
  { name: '考察', icon: 'evFind', re: /发现|找到|调查|考察|测绘|认出|勘察|上报|发表|扫描|监测/ },
  { name: '重建', icon: 'evRebuild', re: /重建|复建|迁建|搬迁|移建|迁到|迁至|异地|重筑/ },
  { name: '修缮', icon: 'evRepair', re: /重修|修缮|大修|落架|维修|修葺|补修|加固|翻修|整修|修复|重妆|补塑|重塑|重绘|修了|修过|修完|修殿|修补|修一次|妆饰/ },
  { name: '建造', icon: 'evCreate', re: /(始|创|初|兴|增|扩|所|先|盖)建|建(?=[了成造起寺庙殿楼塔阁院堂新山西东南北“清乐弥祠观])|盖造|筑了|筑起|开凿|凿穴|塑成|画成|立起|设寺|落成/ },
  { name: '毁损', icon: 'evLoss', re: /毁|被盗|盗走|坍塌|塌了|中炮|掠走|卖给|拆掉|拆除|地震|歪闪|火灾|焚|击中|砸/ },
];
export function eventOf(item: { text: string; event?: string }) {
  if (item.event) return EVENTS.find((e) => e.name === item.event); // “无”找不到，就不标
  const hit = EVENTS.filter((e) => e.re.test(item.text));
  return hit.length === 1 ? hit[0] : undefined;
}

// 色带沿用地图的起始年。五代和辽、宋和辽有并行时期，带名用“·”并列（山西北部属辽、南部属宋）；金以后照朝代名。
export const bands = [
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
    ev: eventOf(item),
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
  // “相传”“约”“一说”这类说明排小一号（.tl-q），数字年份一组不拆开
  const dateText = (d: string) =>
    esc(d).split(/(?=（)(.*)/s).filter(Boolean).map((part) => `<span class="tl-seg">${part.replace(/^(相传|约|一说|大约)\s*/, '<span class="tl-q">$1</span> ')}</span>`).join('');
  const evTag = (ev: (typeof EVENTS)[number] | undefined) => ev ? `<span class="tl-ev">${icon(ev.icon)}${ev.name}</span>` : '';
  const list = `<ol class="bp-tl" role="list">${events.map((event) => {
    const { item, id, ev } = event;
    return `<li id="${id}" tabindex="-1" data-kind="${esc(item.kind ?? '')}" data-era="${esc(eraFor(event))}"${event.uncertain ? ' data-uncertain' : ''}>
      <time>${dateText(item.date)}</time><div><p>${evTag(ev)}${esc(item.text)}${ref(item)}</p></div>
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
  const ticks = plotted.map(({ item, id, year, uncertain, ev }) => {
    const x = percent(year);
    const free = lanes.findIndex((last) => x - last >= 4);
    const lane = free < 0 ? lanes.length : free;
    lanes[lane] = x;
    const label = `${item.date} · ${ev ? `${ev.name} · ` : ''}${item.text.slice(0, 16)}${item.text.length > 16 ? '…' : ''}${uncertain ? '（年代未定）' : ''}`;
    // 悬停、聚焦时浮出的摘要：年份、事件类型、正文前四十来个字（data-peek，wireTimeline 里摆）
    const peek = `<b>${dateText(item.date)}</b>${evTag(ev)}<span class="tl-peek-text">${esc(item.text.length > 44 ? `${item.text.slice(0, 42)}…` : item.text)}</span>`;
    return `<button type="button" class="bp-tl-tick"${uncertain ? ' data-uncertain' : ''} aria-controls="${id}" aria-label="${esc(label)}" data-peek="${esc(peek)}" style="--tl-x:${x}%;--tl-lane:${lane}"></button>`;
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

  // 右边大字年份不拆开数字（“471–499 年”一组不折行），放不下就一档档缩小字号
  const SIZES = ['', 'var(--fs-3xl)', 'var(--fs-2xl)', 'var(--fs-xl)'];
  function showDate(row: HTMLLIElement) {
    date.innerHTML = row.querySelector('time')!.innerHTML;
    era.textContent = row.dataset.era ?? '';
    for (const size of SIZES) {
      reading!.style.fontSize = size;
      if (date.scrollWidth <= readingText.clientWidth + 1) break;
    }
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
  // 长卷上的点：悬停、键盘聚焦先浮出摘要；点了跳到那一条。手指点按没有悬停，第一下出摘要，再点同一个才跳
  const peek = document.createElement('div');
  peek.className = 'bp-tl-peek';
  peek.hidden = true;
  peek.setAttribute('aria-hidden', 'true');
  document.body.append(peek);
  let peeking: HTMLButtonElement | null = null;
  let touch = false;
  function showPeek(tick: HTMLButtonElement) {
    peeking = tick;
    peek.innerHTML = tick.dataset.peek ?? '';
    peek.hidden = false;
    const r = tick.getBoundingClientRect();
    const w = peek.offsetWidth;
    const x = Math.min(Math.max(r.left + r.width / 2, w / 2 + 8), innerWidth - w / 2 - 8);
    // 默认放在点的上方，上面放不下就放下方
    const above = r.top - peek.offsetHeight - 6 > 70;
    peek.style.left = `${x}px`;
    peek.style.top = `${above ? r.top - 6 : r.bottom + 6}px`;
    peek.classList.toggle('below', !above);
  }
  function hidePeek() {
    peeking = null;
    peek.hidden = true;
  }
  addEventListener('scroll', hidePeek, { passive: true });
  root.querySelector('.bp-tl-scroll')?.addEventListener('scroll', hidePeek, { passive: true });
  for (const tick of root.querySelectorAll<HTMLButtonElement>('.bp-tl-tick')) {
    const row = byId.get(tick.getAttribute('aria-controls')!)!;
    ticks.set(row.id, tick);
    tick.addEventListener('pointerdown', (e) => (touch = e.pointerType === 'touch'));
    tick.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && showPeek(tick));
    tick.addEventListener('pointerleave', (e) => e.pointerType !== 'touch' && hidePeek());
    tick.addEventListener('focus', () => tick.matches(':focus-visible') && showPeek(tick));
    tick.addEventListener('blur', hidePeek);
    tick.addEventListener('click', () => {
      if (touch && peeking !== tick) {
        showPeek(tick);
        return;
      }
      hidePeek();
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
