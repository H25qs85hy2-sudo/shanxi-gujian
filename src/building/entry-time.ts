import './entry-time.css';

// Motion Prompt #145 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#145
// Motion Prompt #145-168 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#145
// 让阅读线先经过与名片和故事相连的年份，再交给纵向年表。年表正文始终可读。
export function wireTime(root: HTMLElement, years: Map<string, HTMLElement | null>,
  visit: (to: HTMLElement, focus: HTMLElement, mark: HTMLElement) => void,
  onFollow: (link: HTMLElement, go: () => void) => void) {
  const chart = root.querySelector<HTMLElement>('.bp-tl-chart');
  const path = root.querySelector<HTMLElement>('.bp-path-list');
  if (!chart || !path) return;
  const nav = document.createElement('nav');
  nav.className = 'et-years';
  const nanchan = root.classList.contains('entry-nc');
  const tower = root.classList.contains('entry-mt');
  const jinci = root.classList.contains('entry-jc');
  const hy = root.classList.contains('entry-hy');
  const jw = root.classList.contains('entry-jw');
  const yl = root.classList.contains('entry-yl');
  const sh = root.classList.contains('entry-sh');
  nav.ariaLabel = jw ? '题记纪年与发现' : yl ? '壁画与迁建' : sh ? '朱弁碑记事' : hy ? '薄伽教藏殿建成与大雄宝殿重建' : jinci ? '大修与刊文' : tower ? '始建年代与测绘' : nanchan ? '题记与考察' : '名片中的年份';
  nav.innerHTML = '<i class="et-track" aria-hidden="true"></i>';
  const stops: { link: HTMLElement, x: number }[] = [];
  const points = jw ? [['1023','题记纪年'],['2007','形制初判'],['2011','发现墨书']] : yl ? [['1325','壁画绘成'],['1959','开始迁建'],['1964','复建完成']] : sh ? [['1122','辽末兵火'],['1143','朱弁撰文'],['1176','刻石立碑']] : hy ? [['1038', '薄伽教藏殿建成'], ['1140', '大雄宝殿重建']] : jinci ? [['1102', '大修题记'], ['1935', '纪略刊行']] : tower ? [['1056', '始建一说'], ['1933', '实地测绘']] : nanchan
    ? [['782', '梁下题记'], ['1953', '实地考察']]
    : [['857', '东大殿建成'], ['1937', '营造学社考察']];
  for (const [year, title] of points) {
    // 只连接名片和年表里的同一说法。保留争议节点的空心点，不把 1056 当作确定年份加入同年索引。
    const uncertain = tower && year === '1056';
    const inscription = sh && year === '1176';
    const row = inscription ? years.get('1143') : uncertain
      ? [...root.querySelectorAll<HTMLElement>('.bp-tl > li[data-uncertain]')]
        .find(el => /^一说\s*1056\s*年$/.test(el.querySelector('time')!.textContent.trim()))
      : years.get(year);
    if (!row?.dataset.x) continue;
    // 1176 是 1143 年条目正文中的刻碑年份。三个入口是碑记叙事顺序，不在朝代尺上插点。
    const x = jw || sh || yl ? (stops.length + .5) * 100 / 3 : Number(row.dataset.x);
    const label = document.createElement('a');
    label.href = '#' + row.id;
    label.className = 'et-stamp';
    if (uncertain) label.dataset.uncertain = '';
    label.style.setProperty('--point', x + '%');
    label.style.setProperty('--edge', (100 - x) + 'cqw');
    label.innerHTML = '<b>' + year + ' <small>年</small></b><span>' + title + '</span>';
    if (hy && year === '1140') {
      const lead = document.createElement('i');
      lead.ariaHidden = 'true';
      label.append(lead);
    }
    label.ariaLabel = '读时间轴 ' + year + ' 年，' + title;
    nav.append(label);
    stops.push({link:label, x});
    if (yl && year !== '1959') {
      const focus = row.querySelector<HTMLElement>('.history-link') ?? row.querySelector('time')!;
      if (focus.tagName === 'TIME') focus.tabIndex = -1;
      onFollow(label, () => visit(row, focus, row.querySelector('p')!));
      continue;
    }
    // 考察与测绘从年表接入故事，不给名片添字。
    if ((jw && year === '2007') || (sh && !inscription) || (jinci && year === '1935') || (nanchan && year === '1953') || (tower && year === '1933')) {
      const story = row.querySelector<HTMLAnchorElement>('.history-link');
      if (story) onFollow(label, () => visit(row, story, row.querySelector('p')!));
      continue;
    }
    const els = [...root.querySelectorAll('.bp-three dd p')].flatMap(p => [...p.childNodes]);
    const node = els.find((n): n is Text => n instanceof Text && n.data.includes(year));
    if (!node) continue;
    const text = node.splitText(node.data.indexOf(year));
    text.splitText(year.length);
    const date = document.createElement('a');
    date.className = 'et-date';
    date.href = '#' + row.id;
    date.id = 'card-year-' + year;
    date.title = inscription ? '到时间轴查看 1143 年撰文、1176 年立碑的记载' : uncertain ? '到时间轴看始建于 1056 年的说法与疑问' : '在时间轴上读' + year + '年';
    date.ariaLabel = date.title;
    text.replaceWith(date);
    date.append(text);
    const back = document.createElement('a');
    back.href = '#' + date.id;
    back.className = 'et-back';
    back.textContent = '回名片 ↑';
    back.ariaLabel = '回名片中提到 ' + year + ' 年的位置';
    row.querySelector('div')!.append(back);
    onFollow(back, () => visit(date, date, date));
    let highlight: HTMLElement = row.querySelector('p')!;
    if (inscription) {
      const phrase = '金大定十六年（1176）刻石立碑';
      const source = [...highlight.childNodes].find((n): n is Text => n instanceof Text && n.data.includes(phrase));
      if (source) {
        const words = source.splitText(source.data.indexOf(phrase));
        words.splitText(phrase.length);
        highlight = document.createElement('span');
        words.replaceWith(highlight);
        highlight.append(words);
      }
    }
    for (const a of [date, label]) onFollow(a, () => visit(row, back, highlight));
  }
  if (stops.length !== points.length) return;
  chart.append(nav);
  const link = document.createElement('a');
  link.href = '#timeline';
  link.innerHTML = '<b><svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 12h18M7 6v6m10 0v6"/><circle cx="7" cy="6" r="2.5" fill="var(--paper)"/><circle class="a" cx="17" cy="18" r="2.5" fill="var(--paper)"/></svg>读时间轴</b><small>建造、修缮与考察</small>';
  if (jw) link.querySelector('small')!.textContent = '从题记纪年到发现墨书';
  if (yl) link.querySelector('small')!.textContent = '壁画、迁建与复原';
  path.prepend(link);

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0;
  const clamp = (n:number) => Math.max(0, Math.min(1, n));
  const draw = () => {
    raf = 0;
    const r = nav.getBoundingClientRect();
    const length = r.width;
    const t = still.matches ? 1 : clamp((innerHeight * .93 - r.top) / (innerHeight * .36));
    nav.style.setProperty('--trace', String(t));
    for (const {link,x} of stops) {
      const q = 1 - Math.pow(1 - clamp((t - x / 100) * length / 22), 3);
      link.style.setProperty('--passed', String(t === 1 ? 1 : q));
    }
  };
  const request = () => { if (!raf) raf = requestAnimationFrame(draw); };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) window.addEventListener('scroll', request, {passive:true});
    else window.removeEventListener('scroll', request);
    request();
  }).observe(nav);
  new ResizeObserver(request).observe(chart);
  still.addEventListener('change', request);
  draw();
}
