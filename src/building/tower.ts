import { mountSequence } from './sh-sequence';
import { icon } from '../icons';
import { popup } from './study-dialog';
import { openPhoto, type Photo } from '../map/photos';
import type { StudyTopic } from './study';
import './tower.css';

const nums = '一二三四五';
const label = (level: number) => (level % 2 ? '明层' : '暗层') + ' · ' + nums[Math.floor((level - 1) / 2)];
const keys = ['neizhu', 'zhu', 'fjz'];
export const towerKeys: Record<string, string[]> = {
  levels: '123456789'.split(''), columns: keys, bracing: ['8','6','4','2'],
};
const names = ['里圈柱', '外圈柱', '副阶柱'];
export function towerLink(url: URL, card: HTMLElement, title: string) {
  const d = card.dataset;
  if (d.level) {
    url.searchParams.set('level', d.level);
    if (d.outside === '1') url.searchParams.set('view', 'outside');
    return label(+d.level) + (d.outside === '1' ? ' · 外观' : ' · 纵剖');
  }
  if (d.brace) {
    url.searchParams.set('level', d.brace);
    return label(Number(d.brace)) + ' · 斜撑';
  }
  if (d.ring) {
    url.searchParams.set('ring', d.ring);
    return names[keys.indexOf(d.ring)];
  }
  return title;
}

export function wireTower(cards: HTMLElement[], topics: StudyTopic[], photos: Photo[], unitId: string, jump: (index: number, focus?: boolean) => void) {
  const q = new URLSearchParams(location.search);
  const frame = () => document.querySelector<HTMLIFrameElement>('.bp-stage-frame iframe')?.contentWindow;
  const follow = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const send = (c: HTMLElement) => {
    const { tower: topic, level, ring, outside, brace } = c.dataset;
    if (c.classList.contains('on')) frame()?.postMessage({ cmd: 'tower-study', topic, level, ring, outside, brace }, location.origin);
  };
  const card = (id: string) => cards[topics.findIndex((t) => t.guideId === id) + 1];
  cards.forEach((c, i) => (c.dataset.tower = topics[i - 1]?.guideId || 'intro'));
  const c = card('levels'),
    r = card('columns');
  const bar = (el: HTMLElement, html: string) => {
    const b = document.createElement('div');
    b.className = 'mt-bar';
    b.innerHTML = html;
    el.querySelector('.bp-guide')!.before(b);
    return b;
  };
  const section = c.dataset.scene!;
  // 手动点楼层、实拍返回和自动播放都把阅读线移到相应的停留区。
  const align = (el: HTMLElement) => {
    if (el.classList.contains('on') && el.closest('.sh-sequence')) jump(cards.indexOf(el));
  };
  const row = bar(
    c,
    `<div class="mt-mode"><button>外观</button><button>纵剖</button></div>
  <div class="mt-stepper"><button aria-label="往下一层" title="往下一层">↓</button><b aria-live="polite"></b><button aria-label="往上一层" title="往上一层">↑</button>
  <button class="mt-play"></button></div>`,
  );
  const [out, cut, down, up, play] = row.querySelectorAll('button');
  const input = Number(q.get('level'));
  let level = Number.isInteger(input) && input >= 1 && input <= 9 ? input : 1;
  const braces = card('bracing');
  const braceBar = bar(braces, nums.slice(0,4).split('').map(n => '<button>暗层 · ' + n + '</button>').join(''));
  braceBar.classList.add('mt-rings', 'mt-braces');
  const braceButtons = [...braceBar.querySelectorAll('button')];
  const returns = [braces, r, card('stack')].map(el => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mt-return';
    b.onclick = e => {e.stopPropagation(); jump(cards.indexOf(c), e.detail === 0)};
    el.querySelector('.bp-guide-head')!.append(b);
    return b;
  });
  let timer = 0;
  const pause = () => {
    window.clearInterval(timer);
    timer = 0;
    play.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4 2L14 8 4 14Z"/></svg>';
    play.ariaLabel = play.title = '逐层播放';
  };
  const change = (k: number, manual = true, scrolling = false) => {
    if (manual) pause();
    level = k;
    c.dataset.focus = c.dataset.level = String(k);
    // 明层选中时只预览相邻的暗层，保留明层；读者主动点另一道暗层才改选。
    const brace = Math.min(8, k + (k % 2));
    braces.dataset.focus = braces.dataset.brace = String(brace);
    braceButtons.forEach((b, i) => b.ariaPressed = String(2 * (i + 1) === brace));
    for (const b of returns) {
      b.textContent = b === returns[0] ? '↖ 回整塔' : '↖ 回' + label(k);
      b.title = '回到数九层，' + label(k);
    }
    row.querySelector('b')!.textContent = label(k);
    down.disabled = k === 1;
    up.disabled = k === 9;
    if (!scrolling) align(c);
    if (!scrolling || !follow) send(c);
  };
  braceButtons.forEach((b,i) => b.onclick = () => {
    change(2 * (i + 1));
    if (!braces.classList.contains('on')) jump(cards.indexOf(braces));
    else { align(braces); send(braces); }
  });
  const mode = (outside: boolean) => {
    pause();
    out.ariaPressed = String(outside);
    cut.ariaPressed = String(!outside);
    c.dataset.outside = outside ? '1' : '0';
    c.dataset.scene = outside ? JSON.stringify({ view: 'front' }) : section;
    c.dispatchEvent(new CustomEvent('guide-part', { bubbles: true }));
  };
  out.onclick = () => mode(true);
  cut.onclick = () => mode(false);
  down.onclick = () => change(level - 1);
  up.onclick = () => change(level + 1);
  play.onclick = () => {
    if (timer) {
      pause();
      return;
    }
    if (level === 9) change(1);
    play.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM10 2h4v12h-4z"/></svg>';
    play.ariaLabel = play.title = '暂停播放';
    timer = window.setInterval(() => {
      if (!c.classList.contains('on') || document.hidden || document.querySelector('dialog[open]')) return pause();
      change(level + 1, false);
      if (level >= 9) pause();
    }, 2100);
  };
  c.querySelector('.bp-guide-head')!.addEventListener('click', pause);
  new MutationObserver(() => {
    if (!c.classList.contains('on')) pause();
  }).observe(c, { attributes: true, attributeFilter: ['class'] });
  mode(q.get('view') === 'outside');
  change(level);
  const rings = bar(r, names.map((name, i) => `<button>${name} · ${i ? 24 : 8}</button>`).join(''));
  rings.classList.add('mt-rings');
  const hint = document.createElement('small');
  hint.className = 'mt-note';
  rings.after(hint);
  const select = (key: string, scrolling = false) => {
    hint.textContent = ['里圈以内是内槽。', '里外两圈柱子之间是外槽。', '首层外圈以外的围廊叫副阶。'][keys.indexOf(key)];
    r.dataset.focus = r.dataset.ring = key;
    rings.querySelectorAll('button').forEach((b, i) => (b.ariaPressed = String(keys[i] === key)));
    if (!scrolling) align(r);
    if (!scrolling || !follow) send(r);
  };
  rings.querySelectorAll('button').forEach((b, i) => (b.onclick = () => select(keys[i])));
  select(keys.find((key) => q.get('ring') === key) || keys[0]);
  const track = (el: HTMLElement, show: (id: string) => void) =>
    mountSequence(el, towerKeys[el.dataset.tower!].map(id => ({id, text:''})), show);
  track(c, id => change(+id, true, true));
  track(r, id => select(id, true));
  track(braces, id => {
    // 浏览斜撑并不改写读者选择的楼层。主动点选才联动。
    braces.dataset.focus = braces.dataset.brace = id;
    braceButtons.forEach((b,i) => b.ariaPressed = String(+id === (i + 1) * 2));
    if (!follow) send(braces);
  });
  card('bracing')
    .querySelector('.bp-guide')!
    .insertAdjacentHTML('beforebegin', '<small class="mt-note">模型中的斜撑位置为示意。</small>');
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== frame() || e.data?.type !== 'tower-pick') return;
    const key = e.data.key;
    if (/^[1-9]$/.test(key) && (cards[0].classList.contains('on') || c.classList.contains('on'))) {
      change(Number(key));
      if (cards[0].classList.contains('on')) jump(cards.indexOf(c));
    }
    if (r.classList.contains('on') && keys.includes(key)) select(key);
  });
  c.addEventListener('tower-term', (e) => {
    const dark = (e as CustomEvent).detail === '暗层';
    if ((level % 2 === 0) !== dark) change(dark ? Math.min(8,level+1) : level-1);
    mode(false);
  });
  r.addEventListener('tower-term', () => select('fjz'));
  const opener = c.querySelector<HTMLButtonElement>('[data-open-photo]')!;
  const ph = photos.find((p) => p.file === opener.dataset.openPhoto)!;
  opener.removeAttribute('data-open-photo');
  opener.innerHTML = icon('photo') + '对照实拍';
  opener.setAttribute('aria-haspopup', 'dialog');
  opener.onclick = () =>
    compare(ph, level, restore => openPhoto(unitId, ph.file, restore), num => {
      if (num) {
        change(num);
        mode(false);
      }
    });
}

function compare(ph: Photo, initial: number, inspect: (restore: () => void) => void, done: (level: number) => void) {
  let chosen = initial,
    resume = 0;
  const base = import.meta.env.BASE_URL;
  const d = popup(
    '应县木塔 · 实拍对照',
    'mt-pair',
    `<section>
    <header><h2>从塔外看九层</h2><small>应县木塔</small>
    <div class="fg-tool"><button class="mt-original">${icon('zoomIn')} 查看原图</button><button class="fg-close" aria-label="关闭">${icon('close')}</button></div></header>
    <div class="mt-board">
      <figure><img src="${base}photos/${ph.file}" alt="${ph.caption}"><span>实拍 · 外观</span><i></i></figure>
      <div class="mt-list" role="group" aria-label="选择楼层">${Array.from({ length: 9 }, (_, j) => `<button>${label(9 - j)}</button>`).join('')}</div>
      <figure><img alt="应县木塔纵剖模型"><span>模型 · 纵剖</span><i></i></figure>
    </div>
    <div class="mt-credit"><a target="_blank" rel="noopener" href="${ph.source}">${ph.author} · ${ph.date} ↗</a> · ${ph.license}<span>斜撑位置为示意</span></div>
    <footer><p aria-live="polite"></p><button class="mt-read">回模型看这层 →</button></footer>
  </section>`,
    () => done(resume),
  );
  const buttons = d.querySelectorAll<HTMLButtonElement>('.mt-list button');
  const [photo, model] = d.querySelectorAll('figure');
  const draw = (n: number) => {
    chosen = n;
    buttons.forEach((btn, i) => (btn.ariaPressed = String(n === 9 - i)));
    const j = Math.floor((n - 1) / 2);
    model.querySelector('img')!.src = base + 'study/muta/level' + n + '.jpg';
    // 纵坐标依次取自 449 像素高的 02-m 实拍和 800 像素高的模型图，显示时按各自高度等比换算。
    const xy = [
      [384, 601],
      [322, 544],
      [307, 506],
      [274, 468],
      [258, 435],
      [226, 400],
      [212, 366],
      [181, 332],
      [171, 299],
    ][n - 1];
    photo.style.setProperty('--pin', (xy[0] / 449) * 100 + '%');
    model.style.setProperty('--pin', (xy[1] / 800) * 100 + '%');
    d.querySelector('p')!.textContent =
      n === 1
        ? '一层外有一圈副阶，最下面那道檐属于这圈围廊。'
        : n % 2
          ? `找到第${nums[j]}层的栏杆，往上看，就是这一明层。`
          : `${nums[j]}层和${nums[j + 1]}层之间的暗层藏在里面，实拍只标大致位置。`;
  };
  draw(initial);
  buttons.forEach((btn, i) => (btn.onclick = () => draw(9 - i)));
  d.querySelector<HTMLButtonElement>('.mt-read')!.onclick = () => {
    resume = chosen;
    d.close();
  };
  d.querySelector<HTMLButtonElement>('.mt-original')!.onclick = () => {
    d.inspect(inspect);
  };
}
