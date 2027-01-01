import { wireHistory } from './history';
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
  const percent = (year: number) => (year - start) / (end - start) * 100;
  // data-x 是这一条在长卷上的横坐标（只由年份决定），data-peek 是悬停、聚焦时浮出的摘要：年份、事件类型、正文前四十来个字。
  // 长卷上的点由 wireTimeline 按实际宽度排
  const onChart = ({ item, year, ev }: (typeof events)[number]) => {
    if (!hasScroll || year === null || year > end) return '';
    const peek = `<b>${dateText(item.date)}</b>${evTag(ev)}<span class="tl-peek-text">${esc(item.text.length > 44 ? `${item.text.slice(0, 42)}…` : item.text)}</span>`;
    return ` data-x="${percent(year)}" data-peek="${esc(peek)}"`;
  };
  const list = `<ol class="bp-tl" role="list">${events.map((event) => {
    const { item, id, ev } = event;
    return `<li id="${id}" tabindex="-1" data-kind="${esc(item.kind ?? '')}" data-era="${esc(eraFor(event))}"${event.uncertain ? ' data-uncertain' : ''}${onChart(event)}>
      <time>${dateText(item.date)}</time><div><p>${evTag(ev)}${esc(item.text)}${ref(item)}</p></div>
    </li>`;
  }).join('')}</ol>`;
  if (!hasScroll) return `<div class="bp-tl-body">${list}</div>`;

  const colors = ['qing', 'ochre', 'accent', 'muted'] as const;
  const ribbon = bands.map((band, i) => {
    const from = Math.max(start, band.year);
    const to = Math.min(end, bands[i + 1]?.year ?? end);
    if (from >= to) return '';
    return `<div class="bp-tl-band" style="--tl-band-width:${percent(to) - percent(from)}%;--tl-band-color:var(--${colors[i % colors.length]})" title="${band.name}"><span>${band.name}</span></div>`;
  }).join('');

  return `<div class="bp-tl-chart" role="group" aria-label="朝代长卷">
    <div class="bp-tl-end">今</div>
    <div class="bp-tl-ribbon">${ribbon}</div>
    <div class="bp-tl-ticks"></div>
  </div>
  <p class="bp-tl-caption dots"><span>色带按朝代起始年分段</span>${plotted.some(({ uncertain }) => uncertain) ? ' <span>空心点表示年代未定</span>' : ''} <span class="bp-tl-merged" hidden>带数字的点是几条挨在一起</span></p>
  <div class="bp-tl-body">
    <div class="bp-tl-reading" aria-hidden="true"><div class="bp-tl-reading-text"><span class="bp-tl-reading-date"></span><span class="bp-tl-reading-era"></span></div></div>
    ${list}
  </div>`;
}

interface BandLabel { label: HTMLElement; band: DOMRect; width: number }
interface PlacedLabel extends BandLabel { row: number; left: number; mid: number }
// 挂在带子上方的朝代名一个个排：同一行不相碰，细线不穿过别的字。排不下的不写，cost 是它们占的宽度
function placeLabels(labels: BandLabel[], box: DOMRect, maxRows: number) {
  const placed: PlacedLabel[] = [];
  let cost = 0;
  for (const item of labels) {
    const { band, width } = item;
    const mid = band.left + band.width / 2;
    // 两头的名字不超出长卷的框
    const left = Math.min(Math.max(mid - width / 2, box.left - 8), box.right + 8 - width);
    const crosses = (x: number, l: number, w: number) => x > l - 1 && x < l + w + 1;
    let row = 0;
    while (row < maxRows && placed.some((p) => p.row === row
      ? left < p.left + p.width + 4 && left + width > p.left - 4
      : p.row < row ? crosses(mid, p.left, p.width) : crosses(p.mid, left, width))) row++;
    if (row < maxRows) placed.push({ ...item, row, left, mid });
    else cost += band.width;
  }
  return { placed, cost };
}

// 朝代名：带子里写得下就写在里面，写不下的挂到上方，用细线牵着。从左往右、从长到短各排一遍，取漏得少的；
// 手机上窄，秦、东魏这类几十年的短朝代会排不下，名字不写，带子的颜色照画
function fitBandLabels(ribbon: HTMLElement) {
  const labels = [...ribbon.querySelectorAll<HTMLElement>('.bp-tl-band span')];
  const fit = () => {
    const box = ribbon.getBoundingClientRect();
    if (!box.width) return;
    for (const label of labels) label.className = '';
    const outside = labels
      .map((label) => ({ label, band: label.parentElement!.getBoundingClientRect(), width: label.offsetWidth }))
      .filter(({ band, width }) => width + 8 > band.width);
    for (const item of outside) {
      item.label.className = 'out'; // 挂出去的字小一号，重量一次
      item.width = item.label.offsetWidth;
    }
    const maxRows = box.width < 480 ? 2 : 3;
    const inOrder = placeLabels(outside, box, maxRows);
    const longFirst = placeLabels([...outside].sort((a, b) => b.band.width - a.band.width), box, maxRows);
    const { placed } = inOrder.cost <= longFirst.cost ? inOrder : longFirst;
    for (const { label } of outside) if (!placed.some((p) => p.label === label)) label.className = 'off';
    for (const { label, row, left, width, mid } of placed) {
      label.style.setProperty('--tl-label-row', String(row));
      label.style.setProperty('--tl-label-dx', `${left + width / 2 - mid}px`);
    }
    ribbon.style.setProperty('--tl-label-rows', String(Math.max(0, ...placed.map(({ row }) => row + 1))));
  };
  fit();
  void document.fonts.ready.then(fit);
  new ResizeObserver(fit).observe(ribbon);
}

// 两个点的中心不到 28 像素就并成一个带数字的点（点击范围 26×28，不叠），摆在这几条的平均位置。
// 每次并离得最近的两个，直到都隔得开
const TICK_GAP = 28;
interface Tick { rows: HTMLLIElement[]; x: number }
function mergeTicks(rows: HTMLLIElement[], width: number): Tick[] {
  const ticks = rows.map((row) => ({ rows: [row], x: Number(row.dataset.x) / 100 * width })).sort((a, b) => a.x - b.x);
  for (;;) {
    let at = 0;
    let gap = TICK_GAP;
    for (let i = 1; i < ticks.length; i++) {
      const d = ticks[i].x - ticks[i - 1].x;
      if (d < gap) [at, gap] = [i, d];
    }
    if (!at) return ticks;
    const [a, b] = [ticks[at - 1], ticks[at]];
    const n = a.rows.length + b.rows.length;
    ticks.splice(at - 1, 2, { rows: [...a.rows, ...b.rows], x: (a.x * a.rows.length + b.x * b.rows.length) / n });
  }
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
    if (list.clientWidth !== width) { width = list.clientWidth; requestAnimationFrame(fit); }
  }).observe(list);
}

export function wireTimeline(root: HTMLElement) {
  wireHistory(root);
  fitDateColumn(root);
  const reading = root.querySelector<HTMLElement>('.bp-tl-reading');
  if (!reading) return;
  fitBandLabels(root.querySelector<HTMLElement>('.bp-tl-ribbon')!);
  const readingText = reading.querySelector<HTMLElement>('.bp-tl-reading-text')!;
  const date = reading.querySelector<HTMLElement>('.bp-tl-reading-date')!;
  const era = reading.querySelector<HTMLElement>('.bp-tl-reading-era')!;
  const rows = [...root.querySelectorAll<HTMLLIElement>('.bp-tl > li')];
  const chartRows = rows.filter((row) => row.dataset.x);
  const tickBox = root.querySelector<HTMLElement>('.bp-tl-ticks')!;
  const merged = root.querySelector<HTMLElement>('.bp-tl-merged')!;
  const ticks = new Map<string, HTMLButtonElement>();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const easing = getComputedStyle(reading).getPropertyValue('--ease').trim();
  const timing = { duration: 190, easing };
  let animation: Animation | undefined;
  let active: HTMLLIElement | undefined;

  // 右边大字年份不拆开数字（“471–499 年”一组不折行），放不下就一档档缩小字号，最小一档还放不下的按比例缩
  const SIZES = ['', 'var(--fs-3xl)', 'var(--fs-2xl)', 'var(--fs-xl)', 'var(--fs-lg)'];
  function fitDate() {
    const room = readingText.clientWidth;
    if (!room) return;
    for (const size of SIZES) {
      reading!.style.fontSize = size;
      if (date.scrollWidth <= room) return;
    }
    reading!.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(date).fontSize) * room / date.scrollWidth)}px`;
  }
  function showDate(row: HTMLLIElement) {
    date.innerHTML = row.querySelector('time')!.innerHTML;
    era.textContent = row.dataset.era ?? '';
    fitDate();
  }
  void document.fonts.ready.then(fitDate);

  function setCurrent(row: HTMLLIElement) {
    if (row === active) return;
    const animate = !!active && !still.matches && readingText.getClientRects().length > 0;
    animation?.cancel();
    animation = undefined;
    if (active) {
      active.classList.remove('on');
      ticks.get(active.id)?.removeAttribute('aria-current');
    }
    const index = rows.indexOf(row);
    const direction = active && index < rows.indexOf(active) ? -1 : 1;
    active?.style.removeProperty('--history-fill');
    rows.forEach((item, i) => item.classList.toggle('past', i < index));
    active = row;
    row.classList.add('on');
    ticks.get(row.id)?.setAttribute('aria-current', 'true');
    // 快速反向滚动时年份立即更新，不再排队等待上一年淡出。
    showDate(row);
    if (animate) animation = readingText.animate([
      { opacity: 0.76, transform: 'translateY(' + direction * 5 + 'px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], timing);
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
  // 几条并成一个点的：摘要一条一行，最多列 8 行
  const PEEK_ROWS = 8;
  /** 这一条的正文，不带事件类型和出处角标 */
  function bodyOf(row: HTMLLIElement) {
    const body = row.querySelector('p')!.cloneNode(true) as HTMLElement;
    for (const el of body.querySelectorAll('.tl-ev, .cite-ref')) el.remove();
    return body;
  }
  function groupPeek(group: HTMLLIElement[]) {
    const shown = group.length > PEEK_ROWS ? group.slice(0, PEEK_ROWS - 1) : group;
    const line = (row: HTMLLIElement) => `<span class="tl-peek-row"><b>${row.querySelector('time')!.innerHTML}</b> ${bodyOf(row).innerHTML}</span>`;
    const rest = group.length - shown.length;
    return `<b>这里有 ${group.length} 条</b>${shown.map(line).join('')}${rest ? `<span class="tl-peek-row">还有 ${rest} 条，见下面列表</span>` : ''}`;
  }
  function makeTick({ rows: members, x }: Tick) {
    // 列表照数据里的顺序排，跳到这几条里最靠上的一条
    const group = members.sort((a, b) => rows.indexOf(a) - rows.indexOf(b));
    const row = group[0];
    const many = group.length > 1;
    const tick = document.createElement('button');
    tick.type = 'button';
    tick.className = 'bp-tl-tick';
    tick.style.left = `${x}px`;
    if (many) tick.dataset.count = String(group.length);
    if (group.every((r) => 'uncertain' in r.dataset)) tick.dataset.uncertain = '';
    tick.dataset.peek = many ? groupPeek(group) : row.dataset.peek;
    tick.setAttribute('aria-controls', group.map((r) => r.id).join(' '));
    const name = (r: HTMLLIElement) => r.querySelector('time')!.textContent + ('uncertain' in r.dataset ? '（年代未定）' : '');
    const text = bodyOf(row).textContent!.trim();
    tick.setAttribute('aria-label', many
      ? `${group.length} 条：${group.map(name).join('、')}`
      : `${name(row)} · ${text.slice(0, 18)}${text.length > 18 ? '…' : ''}`);
    for (const r of group) ticks.set(r.id, tick);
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
    return tick;
  }
  // 点按长卷的实际宽度排，窗口宽度变了重排（手机上窄，并得多一些）
  let chartWidth = 0;
  function layoutTicks() {
    const width = tickBox.clientWidth;
    if (!width || width === chartWidth) return;
    chartWidth = width;
    const focused = chartRows.find((row) => ticks.get(row.id) === document.activeElement);
    hidePeek();
    ticks.clear();
    const groups = mergeTicks(chartRows, width);
    tickBox.replaceChildren(...groups.map(makeTick));
    merged.hidden = groups.every((g) => g.rows.length === 1);
    if (active) ticks.get(active.id)?.setAttribute('aria-current', 'true');
    if (focused) ticks.get(focused.id)?.focus({ preventScroll: true });
  }
  layoutTicks();
  new ResizeObserver(() => {
    layoutTicks();
    fitDate();
  }).observe(tickBox);

  // 与长卷跳转共用同一条阅读线。只在时间轴可见时跟随滚动，顺序与逆序都按实际位置计算。
  const list = rows[0].parentElement!;
  let line = 0;
  let frame = 0;
  function update() {
    frame = 0;
    const row = rows.find((r) => r.getBoundingClientRect().bottom > line) ?? rows[rows.length - 1];
    const rect = row.getBoundingClientRect();
    const amount = Math.max(0, Math.min(1, (line - rect.top) / rect.height));
    setCurrent(row);
    row.style.setProperty('--history-fill', still.matches ? '0%' : amount * 100 + '%');
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  function measure() {
    line = Math.round(parseFloat(getComputedStyle(rows[0]).scrollMarginTop)) + 2;
    request();
  }
  measure();
  new ResizeObserver(measure).observe(list);
  window.addEventListener('resize', measure);
  still.addEventListener('change', request);
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) addEventListener('scroll', request, { passive: true });
    else removeEventListener('scroll', request);
    request();
  }).observe(list);
}
