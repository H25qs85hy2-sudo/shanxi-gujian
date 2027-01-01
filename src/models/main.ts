// 模型总页：上面一座能转、能拆的模型，下面九座按同一比例排成一排，点哪座台上换哪座。
// 台上是模型页的陈列台模式（?bare&plinth，见 src/model/viewer.ts），一次只载入一座；
// 下面一排是预先照好的剪影（npm run shapes），不用一打开就建九座模型。
import '../style.css';
import './models.css';
import models from 'virtual:models';
import sizes from '../../data/model-shapes.json';
import { prefetchModel, stopPrefetch } from '../map/prefetch';
import { touches } from '../model/hull';
import { SIZE_NOTE, TOWER_NOTE, formatMeters, PERSON, PERSON_BODY, PERSON_WIDTH } from '../compare/layout';

type Id = keyof typeof sizes;
type Item = (typeof models)[number] & { id: Id };
const LIST = models as Item[];
/** 一打开先摆哪座；vite.config.ts 的 earlyModelFiles 提前下载的也是它，改了两处一起改 */
const FIRST: Id = 'muta';
/** 窄屏：名字横排在上面（和 models.css 的断点一致） */
const NARROW = matchMedia('(max-width: 960px)');
/** 手机横过来：字在左上，模型用中间整条高度 */
const LYING = matchMedia('(max-width: 960px) and (max-height: 480px)');
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const root = document.getElementById('page')!;
/** 剪影图的完整网址：写在 CSS 变量里的相对网址会按样式文件的位置去找 */
const shapeUrl = (id: Id) => `url(${new URL(`./shapes/${id}.webp`, document.baseURI).href})`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

root.innerHTML = `
  <div class="md-stage" id="stage">
    <div class="md-ghost" id="ghost" aria-hidden="true"></div>
    <div class="md-wait">
      <svg class="md-cube" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2 22 7.25v9.5L12 22 2 16.75v-9.5L12 2ZM2 7.25 12 12.5 22 7.25M12 12.5V22"/>
      </svg>
      <span role="status" aria-atomic="true"><b></b><small></small></span>
      <button type="button" class="md-retry" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10a9 9 0 1 1 1.6 7M3 4v6h6"/></svg>
        重试
      </button>
    </div>
  </div>
  <div class="md-mist" aria-hidden="true"></div>
  <div class="md-title">
    <h1 id="name" aria-live="polite"></h1>
    <p class="md-seal" id="era"></p>
  </div>
  <p class="md-facts" id="facts"></p>
  <p class="md-links" id="links"><a id="to-model"></a><a id="to-page"></a></p>
  <div class="md-look" id="look">
    <div role="group" aria-label="模型视角" class="md-angles">
      <button type="button" data-angle="front">正面</button>
      <button type="button" data-angle="corner">斜看</button>
      <button type="button" data-angle="top">俯瞰</button>
    </div>
    <a id="to-compare"></a>
  </div>
  <nav class="md-row" id="row" aria-label="九座模型，按同一比例">
    <div class="md-line">
      <span class="md-person" style="--w:${PERSON_WIDTH};--h:${PERSON}" title="${PERSON} 米高的人"><svg viewBox="0 0 30 85" preserveAspectRatio="none" aria-hidden="true"><circle cx="15" cy="9" r="7"/><path d="${PERSON_BODY}"/></svg><small>人高 ${PERSON} 米</small></span>
      ${LIST.map(
        (m) => `<a href="./models.html?m=${m.id}" data-id="${m.id}" style="--w:${sizes[m.id].w};--h:${sizes[m.id].h};--shape:${shapeUrl(m.id)}">
          <span class="md-shape"></span><b>${esc(m.name)}</b><small>${esc(m.era)}</small></a>`,
      ).join('')}
    </div>
  </nav>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage');
const ghost = $('ghost');
const status = stage.querySelector<HTMLElement>('.md-wait')!;
const notice = status.querySelector('b')!;
const guidance = status.querySelector('small')!;
const retry = stage.querySelector<HTMLButtonElement>('.md-retry')!;
const row = $('row');
const linkOf = (id: Id) => row.querySelector<HTMLAnchorElement>(`[data-id="${id}"]`)!;

// 页头浮在画面上，名字从它下面排起（很窄的手机上导航会折成两行）
const header = document.querySelector<HTMLElement>('.site-header')!;
const headerHeight = () => root.style.setProperty('--hd', `${header.offsetHeight}px`);
headerHeight();

/** 台上空出来放模型的地方：左边让开竖排名字，右边让开滑轨，下面让开那一排剪影；上面不让页头，塔刹、屋脊从标志和导航中间升上去 */
function insets() {
  const s = stage.getBoundingClientRect();
  const bottom = Math.round(s.bottom - row.getBoundingClientRect().top);
  if (LYING.matches) return { left: Math.round(root.querySelector('.md-title')!.getBoundingClientRect().right + 8), right: 110, top: 6, bottom };
  const wide = !NARROW.matches;
  const side = wide ? Math.round(Math.min(220, s.width * 0.14)) : 0;
  // 左下角尺寸那几行：月台伸到这边的（三清殿、善化寺），取景时绕开
  const f = $('facts').getBoundingClientRect();
  const corner = wide ? [Math.round(f.right - s.left), Math.round(f.top - s.top)] : undefined;
  return { corner, left: side, right: side, top: wide ? 10 : Math.round($('links').getBoundingClientRect().bottom - s.top + 6), bottom };
}

// ---------- 模型放大、转动后碰到字 ----------
// 名字、尺寸淡出；页头和链接还要能点，垫一层纸色。模型缩回去就复原
const YIELD: [HTMLElement, string][] = [
  ...['.md-title', '.md-facts'].map((s): [HTMLElement, string] => [root.querySelector(s)!, 'md-off']),
  ...[...header.querySelectorAll<HTMLElement>('.site-name, .site-header > p, .site-nav'), $('links'), $('look')].map((el): [HTMLElement, string] => [el, 'md-back']),
];
/** 台上这一座最近一次报来的外轮廓；它还没显出来时先记着，不动字 */
let hull: [number, number][] = [];
function giveWay() {
  const s = stage.getBoundingClientRect();
  const page = (frame?.classList.contains('on') ? hull : []).map(([x, y]): [number, number] => [x + s.left, y + s.top]);
  for (const [el, cls] of YIELD) {
    const r = el.getBoundingClientRect();
    el.classList.toggle(cls, r.width > 0 && touches(page, r));
  }
}

interface Box { x: number; y: number; w: number; h: number }
/** 模型读好之前，剪影先立在哪：按台上的空处估，读好后按模型真正的大小对齐 */
function guess(id: Id): Box {
  const { w, h } = sizes[id];
  const i = insets();
  const s = stage.getBoundingClientRect();
  if (LYING.matches) i.top = header.offsetHeight;
  // 慢网时给提示留出一行，别把剪影下方的台基盖住。
  const bottom = status.classList.contains('visible') ? Math.max(i.bottom, s.bottom - status.getBoundingClientRect().top + 6) : i.bottom;
  const [aw, ah] = [s.width - i.left - i.right, Math.max(1, s.height - i.top - bottom)];
  // 四边让出的比例、上下富余怎么分，和模型的取景一致（viewer.ts 的 safeEdges、fitPlinth）
  const [side, foot] = NARROW.matches && !LYING.matches ? [0.94, 0.05] : [0.98, 0.02];
  const room = ah * (1 - foot - 0.015);
  const k = Math.min((aw * side) / w, room / h);
  return { x: i.left + (aw - w * k) / 2, y: i.top + ah * (1 - foot) - (room - h * k) * 0.38 - h * k, w: w * k, h: h * k };
}
function place(b: Box) {
  ghost.style.width = `${b.w}px`;
  ghost.style.height = `${b.h}px`;
  ghost.style.transform = `translate(${b.x}px, ${b.y}px)`;
}

let frame: HTMLIFrameElement | null = null;
let current: Id | null = null;
let cancelLoad: (() => void) | undefined;
let partner: Id;
let lastDisplayed: Id | null = null;
const params = new URLSearchParams(location.search);
const angles = [...root.querySelectorAll<HTMLButtonElement>('[data-angle]')];
const angleBar = root.querySelector<HTMLElement>('.md-angles')!;
let angle = angles.find(b => b.dataset.angle === params.get('angle'))?.dataset.angle ?? 'corner';
let ready = false;
let moved = false;
function markAngle() {
  angles.forEach((b, i) => {
    const active = b.dataset.angle === angle;
    b.setAttribute('aria-pressed', String(active && !moved));
    if (active) angleBar.style.setProperty('--index', String(i));
  });
  angleBar.classList.toggle('free', moved);
}
function aim(ms: number) {
  frame?.contentWindow?.postMessage({ cmd: 'view', view: angle, ms, now: STILL }, location.origin);
}
function remember() {
  params.set('m', current!);
  params.set('angle', angle);
  params.set('with', partner);
  history.replaceState(history.state, '', '?' + params);
}
for (const b of angles) {
  b.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = angles[(angles.indexOf(b) + (e.key === 'ArrowRight' ? 1 : -1) + angles.length) % angles.length];
    next.focus({preventScroll:true});
    next.click();
  });
  b.addEventListener('click', () => {
    angle = b.dataset.angle!;
    moved = false;
    markAngle();
    if (ready) aim(650);
    remember();
  });
}
// 两座依次看过的建筑可以直接对照。首座尚无上一座时，给出明确标名的参照。
function linkComparison(id: Id) {
  const other = LIST.find(m => m.id === partner)!;
  const link = $<HTMLAnchorElement>('to-compare');
  link.href = `./compare.html?ids=${partner},${id}&mode=split&pair=${partner},${id}`;
  link.title = `与${other.name}同比例对比`;
  link.setAttribute('aria-label', link.title);
  link.innerHTML = `<span>与${esc(other.name)}对比</span><span>同比例对比</span> →`;
}
function trackChoice(id: Id, animate: boolean) {
  const line = root.querySelector<HTMLElement>('.md-line')!;
  const label = linkOf(id).querySelector<HTMLElement>('b')!;
  const a = line.getBoundingClientRect(), b = label.getBoundingClientRect();
  line.classList.toggle('slide', animate && !STILL);
  line.style.setProperty('--active-x', (b.left - a.left) + 'px');
  line.style.setProperty('--active-w', b.width + 'px');
}

/** 剪影从下面那一排升到台上 */
function rise(id: Id) {
  for (const a of ghost.getAnimations()) a.cancel();
  const from = linkOf(id).querySelector('.md-shape')!.getBoundingClientRect();
  const s = stage.getBoundingClientRect();
  const to = guess(id);
  ghost.style.setProperty('--shape', shapeUrl(id));
  ghost.classList.remove('moving', 'gone');
  place(to);
  if (STILL) return wait(0);
  const a = ghost.animate(
    [
      { transform: `translate(${from.x - s.x}px, ${from.y - s.y}px) scale(${from.width / to.w}, ${from.height / to.h})`, opacity: 0.9 },
      { transform: `translate(${to.x}px, ${to.y}px)` },
    ],
    { duration: 720, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)' },
  );
  return a.finished.catch(() => {});
}

function show(id: Id) {
  if (id === current) return;
  const first = !current;
  const prev = lastDisplayed ?? LIST.find(m => m.id === params.get('with'))?.id;
  partner = prev && prev !== id ? prev : id === 'foguang' ? 'nanchan' : 'foguang';
  current = id;
  ready = moved = false;
  angleBar.hidden = false;
  markAngle();
  linkComparison(id);
  if (!first) remember();
  const m = LIST.find((x) => x.id === id)!;
  const { w, h } = sizes[id];
  $('name').textContent = m.name;
  $('name').style.setProperty('--len', String([...m.name].length));
  $('era').textContent = m.era;
  $('facts').innerHTML = `连台基高 <b>${formatMeters(h)}</b> 米<i></i>最宽 <b>${formatMeters(w)}</b> 米<i></i><span class="md-badge" title="${SIZE_NOTE}${id === 'muta' ? TOWER_NOTE : ''}">${esc(m.precision)}</span>${id === 'muta' ? '<small class="md-width-note">含月台，伸出量为推测</small>' : ''}`;
  const full = $<HTMLAnchorElement>('to-model');
  full.href = `./${id}.html?look=museum`; // 接着在纸色展台上看，不一下换成蓝天院子
  full.innerHTML = '看构件和尺寸&nbsp;→';
  const page = $<HTMLAnchorElement>('to-page');
  page.href = `./building.html?id=${m.page}`;
  page.innerHTML = '读它的故事&nbsp;→';
  document.title = `${m.name} · 模型｜观晋`;
  for (const a of row.querySelectorAll('a')) {
    if (a.dataset.id === id) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
  trackChoice(id, !first);
  linkOf(id).scrollIntoView({ block: 'nearest', inline: 'center', behavior: first || STILL ? 'auto' : 'smooth' });
  if (!STILL && !first) for (const el of [$('name'), $('era'), $('facts')]) el.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 420, easing: 'ease-out' });

  load(id, first);
}

// 重试只换台上的 iframe，剪影不重复升起，参照建筑与视角均沿用。
retry.onclick = () => {
  if (current && !status.inert && !retry.hidden) load(current, false, true);
};

function message(text = '', detail = '', canRetry = false) {
  if (!canRetry && document.activeElement === retry) linkOf(current!).focus({ preventScroll: true });
  // 收起时保留排版到淡出结束，避免重试按钮先消失、留下一块空白。
  status.inert = !text;
  status.classList.toggle('visible', !!text);
  if (!text) return;
  notice.textContent = text;
  guidance.textContent = detail;
  retry.hidden = !canRetry;
  if (current) {
    ghost.classList.add('moving');
    place(guess(current));
  }
}

function load(id: Id, first: boolean, retrying = false) {
  cancelLoad?.();
  clearTimeout(hover);
  stopPrefetch(true);
  stage.classList.remove('failed');
  stage.classList.add('loading');
  if (retrying) message('正在重新载入模型', '已保留视角和对比对象');
  else message();
  // 只给真正显示过的模型留淡出时间。还在等回复的旧请求立即停止。
  const old = stage.querySelector<HTMLIFrameElement>('.md-frame');
  const fade = old?.classList.contains('on') && !STILL;
  hull = [];
  old?.classList.remove('on');
  if (old && fade) setTimeout(() => old.remove(), 260);
  else old?.remove();
  giveWay();
  const up = retrying ? undefined : rise(id);
  const f = document.createElement('iframe');
  frame = f;
  f.title = `${$('name').textContent}三维模型`;
  f.className = 'md-frame';
  f.inert = true;
  f.src = `./${id}.html?bare&plinth&look=museum`;
  const start = window.setTimeout(() => stage.prepend(f), fade ? 265 : 0);
  const hint = retrying ? 0 : window.setTimeout(() => message('正在载入三维模型', '可先选好视角，或换一座看'), 2500);
  // 贴图慢时仍允许原请求继续，避免超时自动重载导致慢网永远等不到。
  const slow = window.setTimeout(() => message('模型仍在载入', '可继续等待，也可重试', true), 12000);
  cancelLoad = () => {
    clearTimeout(start);
    clearTimeout(hint);
    clearTimeout(slow);
    f.removeEventListener('load', check);
    removeEventListener('message', onModel);
    cancelLoad = undefined;
  };
  function fail() {
    if (frame !== f) return;
    cancelLoad?.();
    frame = null;
    f.remove();
    stage.classList.remove('loading');
    stage.classList.add('failed');
    message('三维模型未能载入', '重试会保留当前视角', true);
  }
  // 文档、入口模块请求失败也会触发 iframe 的 load，却没有 model-failed 消息。
  // 正常启动的查看器此时正在分段建模，或已经进入陈列模式。
  function check() {
    if (!f.contentDocument?.querySelector('.stage-wrap.stage-loading, body.plinth, .no3d')) fail();
  }
  f.addEventListener('load', check, { once: true });
  addEventListener('message', onModel);
  async function onModel(e: MessageEvent) {
    if (frame !== f) return;
    if (e.source !== f.contentWindow || e.origin !== location.origin) return;
    if (e.data?.type !== 'model-failed' && e.data?.type !== 'model-ready') return;
    cancelLoad?.();
    message();
    if (e.data?.type === 'model-failed') {
      if (!f.contentDocument?.querySelector('.no3d')) return fail();
      angleBar.hidden = true;
      stage.classList.remove('loading');
      ghost.classList.add('gone');
      f.inert = false;
      f.classList.add('on');
      return;
    }
    const send = (msg: Record<string, unknown>) => f.contentWindow?.postMessage(msg, location.origin);
    send({ cmd: 'inset', ...insets() });
    send({ cmd: 'view', view: STILL ? angle : 'front', now: true });
    await Promise.all([up, wait(80)]);
    if (frame !== f) return;
    // 剪影对准模型正面，模型在同一处显出来，再慢慢转到斜角
    const q = (f.contentWindow as unknown as { __guanjinFrame?: () => { x0: number; x1: number; y0: number; y1: number; w: number; h: number } }).__guanjinFrame?.();
    if (q) {
      ghost.classList.add('moving');
      place({ x: ((q.x0 + 1) / 2) * q.w, y: ((1 - q.y1) / 2) * q.h, w: ((q.x1 - q.x0) / 2) * q.w, h: ((q.y1 - q.y0) / 2) * q.h });
      await wait(STILL ? 0 : 320);
    }
    if (frame !== f) return;
    stage.classList.remove('loading');
    f.inert = false;
    f.classList.add('on');
    ghost.classList.add('gone');
    giveWay();
    lastDisplayed = id;
    // 读者在淡入时已拖动镜头，就交还给读者。
    const canvas = f.contentDocument?.querySelector('canvas');
    const takeOver = () => {
      if (frame !== f || moved) return;
      moved = true;
      markAngle();
    };
    canvas?.addEventListener('pointermove', e => { if (e.buttons) takeOver(); });
    canvas?.addEventListener('wheel', takeOver, {passive: true});
    if (!STILL) await wait(340);
    if (frame !== f) return;
    ready = true;
    if (!moved && (STILL || angle !== 'front')) aim(first ? 1250 : 780);
  }
}

addEventListener('message', (e) => {
  if (e.data?.type === 'model-outline' && e.origin === location.origin && e.source === frame?.contentWindow) {
    hull = e.data.points;
    giveWay();
  }
});

row.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-id]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  show(a.dataset.id as Id);
});
// 鼠标停在一座上：先把它的页面和脚本取来，点下去少等一会儿
let hover = 0;
row.addEventListener('pointerover', (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>('a[data-id]')?.dataset.id;
  clearTimeout(hover);
  if (ready && id && id !== current && e.pointerType === 'mouse') hover = window.setTimeout(() => void prefetchModel(id, false), 120);
});
// 左右方向键换前后一座（焦点在那一排里时）
row.addEventListener('keydown', (e) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const next = LIST[(LIST.findIndex((m) => m.id === current) + step + LIST.length) % LIST.length];
  linkOf(next.id).focus();
  linkOf(next.id).click();
});
let settle = 0;
addEventListener('resize', () => {
  headerHeight();
  if (current) trackChoice(current, false);
  if (current && !ghost.classList.contains('gone')) place(guess(current));
  clearTimeout(settle);
  settle = window.setTimeout(() => frame?.contentWindow?.postMessage({ cmd: 'inset', ...insets() }, location.origin), 120);
});

document.fonts.ready.then(() => current && trackChoice(current, false));
const want = params.get('m') ?? '';
show(LIST.find((m) => m.id === want)?.id ?? FIRST);
