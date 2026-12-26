// 完整模型页的右栏：拖分隔线改宽度（和地图页同一套，src/map/splitter.ts），一键收起让模型铺满；
// 点构件，说明浮在画面上（窄屏放在画面正下方）。右上角一条小工具：换一座、收起面板。
// 嵌在别的页面里（?embed、?bare、?mini）不用。窄窗口、竖着的手机和平板上（src/mq.ts 的 STACK）画面在上、面板在下，不分左右，“换一座”挪到面板第一行。
import { LYING, STACK } from '../mq';
import models from 'virtual:models';
import { COMPARE_MODEL_IDS } from '../compare/ids';
import { icon } from '../icons';
import { setupSplitter } from '../map/splitter';

const FOLD_KEY = 'guanjin-model-fold';
/** 分层线稿最宽画多大（像素）：再宽就高过一屏了 */
const DRAW_MAX = 420;

export function setupSide(id: string, photo: boolean) {
  const main = document.querySelector<HTMLElement>('main')!;
  const wrap = main.querySelector<HTMLElement>('.stage-wrap')!;
  const panel = main.querySelector<HTMLElement>('.nc-panel')!;
  main.classList.add('nc-main');
  panel.id ||= 'panel';

  // ---------- 分隔线 ----------
  const bar = document.createElement('div');
  bar.className = 'splitter';
  for (const [k, v] of Object.entries({ role: 'separator', 'aria-orientation': 'vertical', 'aria-controls': panel.id, tabindex: '0', 'aria-label': '模型和面板的分隔线，拖动或按左右键调整宽度，双击恢复', title: '拖动调整宽度 · 双击恢复' })) bar.setAttribute(k, v);
  panel.before(bar);
  // 默认 350 加分隔线 10，和不拖时的 360 一样宽
  const splitter = setupSplitter(main, bar, { key: 'guanjin.model.panelWidth', width: 350, keep: 0.5 });

  // ---------- 右上角的小工具 ----------
  const tools = document.createElement('div');
  tools.className = 'nc-side-tools';
  const fold = document.createElement('button');
  fold.type = 'button';
  fold.className = 'nc-fold';
  fold.setAttribute('aria-controls', panel.id);
  tools.append(fold);
  wrap.append(tools);

  // 换一座：九座从早到晚，和同比例对比页同一个顺序
  const here = models.find((m) => m.id === id);
  const pick = document.createElement('div');
  pick.className = 'nc-switch';
  pick.innerHTML = `<button type="button" aria-expanded="false" aria-controls="nc-switch-list"><span class="nc-switch-name">${here?.name ?? ''}</span><span class="nc-switch-go">换一座</span><span class="nav-caret" aria-hidden="true"></span></button>
    <ul id="nc-switch-list" hidden>${COMPARE_MODEL_IDS.map((k) => models.find((m) => m.id === k)!)
      .map((m) => `<li><a href="./${m.id}.html"${m.id === id ? ' aria-current="page"' : ''}>${m.name}<small>${m.id === id ? '正在看' : m.era}</small></a></li>`)
      .join('')}</ul>`;
  const opener = pick.querySelector('button')!;
  const menu = pick.querySelector('ul')!;
  const open = (on: boolean) => {
    menu.hidden = !on;
    opener.setAttribute('aria-expanded', String(on));
  };
  opener.addEventListener('click', () => {
    // 正在用哪种光看，换一座还是哪种（选了的写在网址上，见 viewer.ts 的“光线”）
    const now = new URLSearchParams(location.search).get('look');
    const look = now ? `?look=${encodeURIComponent(now)}` : '';
    for (const a of menu.querySelectorAll('a')) a.search = look;
    open(!!menu.hidden);
  });
  const closeFrom = (to: EventTarget | null) => {
    if (!menu.hidden && to && !pick.contains(to as Node)) open(false);
  };
  document.addEventListener('pointerdown', (e) => closeFrom(e.target), true);
  pick.addEventListener('focusout', (e) => closeFrom(e.relatedTarget));
  pick.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    e.stopPropagation();
    open(false);
    opener.focus();
  });

  // 画面上的入口：比照片、看依据。宽屏和小工具一条，窄屏在视角条下面
  const gos = document.createElement('div');
  gos.className = 'nc-gos';

  const narrow = matchMedia(STACK);
  const back = panel.querySelector<HTMLElement>('.nc-back')!;
  const place = () => {
    if (narrow.matches) {
      back.after(pick);
      wrap.append(gos);
    } else tools.prepend(gos, pick);
  };
  place();
  narrow.addEventListener('change', place);

  // 很窄的手机上视角条折成两行，它下面的入口和图例跟着往下让
  const views = wrap.querySelector<HTMLElement>('.nc-views');
  if (views) new ResizeObserver(() => views.offsetHeight && wrap.style.setProperty('--views-h', `${views.offsetHeight}px`)).observe(views);

  // 画面窄时按钮只留图标，视角条让开它们
  // 视角条和小工具并排：放不下时一步步收紧（小工具去掉图标 → 两条都缩小间距），还放不下，小工具另起一行
  const fit = () => {
    const step = (tight: boolean, snug: boolean, stacked: boolean) => {
      tools.classList.toggle('tight', tight);
      wrap.classList.toggle('snug', snug);
      wrap.classList.toggle('stacked', stacked);
    };
    const room = wrap.clientWidth - 40;
    const barWidth = () => (views ? [...views.children].reduce((w, el) => w + (el.getBoundingClientRect().width || -2) + 2, 14) : 0);
    const over = () => !narrow.matches && barWidth() + tools.offsetWidth > room;
    // 窗口窄、面板又开着：画面太窄，直接另起一行（手机横过来画面矮，先试着挤一行）
    step(wrap.clientWidth < 700, false, !narrow.matches && wrap.clientWidth < 660 && !matchMedia(LYING).matches);
    const down = wrap.classList.contains('stacked');
    if (!down && over()) step(true, false, false);
    if (!down && over()) step(true, true, false);
    if (!down && over()) step(true, matchMedia(LYING).matches, true);
    const own = narrow.matches || wrap.classList.contains('stacked');
    wrap.style.setProperty('--side-tools', own ? '0px' : `${tools.offsetWidth + 8}px`);
  };
  new ResizeObserver(fit).observe(wrap);
  // 字体换上来、“带我看一遍”后加进来，宽度会变
  document.fonts?.ready.then(fit);
  if (views) new MutationObserver(fit).observe(views, { childList: true });

  // ---------- 构件说明卡：宽屏浮在画面上，窄屏排在画面正下方 ----------
  const card = document.createElement('div');
  card.className = 'nc-card';
  card.hidden = true;
  card.innerHTML = `<button type="button" class="nc-card-close" aria-label="关闭说明">${icon('close')}</button>`;
  const closeCard = card.querySelector('button')!;
  const placeCard = () => (narrow.matches ? wrap.after(card) : wrap.append(card));
  placeCard();
  narrow.addEventListener('change', placeCard);
  let info: { el: HTMLElement; home: Comment } | null = null;

  let folded = false;
  function render() {
    const on = folded && !narrow.matches;
    main.classList.toggle('folded', on);
    fold.setAttribute('aria-expanded', String(!on));
    fold.innerHTML = `${icon('side')}<span>${on ? '展开面板' : '收起面板'}</span>`;
    fold.setAttribute('aria-label', on ? '展开面板' : '收起面板');
    fold.title = on ? '展开右边的面板：分层、剖切、光线' : '收起右边的面板，模型铺满画面';
  }
  // 这次访问里收起过就一直收着
  let was = false;
  try {
    was = sessionStorage.getItem(FOLD_KEY) === '1';
  } catch {}
  function setFolded(on: boolean, save = true) {
    folded = on;
    if (save) {
      was = on;
      try {
        sessionStorage.setItem(FOLD_KEY, on ? '1' : '0');
      } catch {}
    }
    render();
  }
  fold.addEventListener('click', () => setFolded(!folded));
  narrow.addEventListener('change', render);
  // 从“和照片对照”的链接进来要用面板，先展开
  main.classList.add('still');
  // 手机横过来画面矮，面板先收着，让模型占满；自己点过“展开、收起”的照他的
  const lying = matchMedia(LYING);
  setFolded((was || lying.matches) && !photo, false);
  lying.addEventListener('change', () => setFolded(was || lying.matches, false));
  requestAnimationFrame(() => requestAnimationFrame(() => main.classList.remove('still')));

  return {
    gos,
    /** 面板里放构件说明的那一节：点了构件搬到卡片里，关掉就搬回去（导览时在面板里，字幕指着它的“尺寸和依据”） */
    attachInfo(el: HTMLElement, onClose: () => void) {
      info = { el, home: document.createComment('info') };
      el.before(info.home);
      closeCard.addEventListener('click', onClose);
    },
    /** 点了构件（x 是点在画面哪里，像素）：把说明放到不挡着它和它的名字的那一边；right 是右边另有层名占着 */
    showCard(on: boolean, x: number | null, right: boolean) {
      if (on) {
        card.hidden = false;
        // 点的地方离两边的卡片各有多远。名字标在点的右上方，连线带字约 180 像素宽：右边放得下就放右边，
        // 放不下放左边；画面窄、两边都挤时，至少不盖住点的地方
        const w = card.offsetWidth;
        const at = x ?? 0;
        const roomRight = wrap.clientWidth - (wrap.classList.contains('rail') ? 112 : 16) - w - at;
        const roomLeft = at - 16 - w;
        card.classList.toggle('left', right || (x !== null && roomRight < 180 && (roomLeft >= 8 || roomLeft > roomRight)));
        card.scrollTop = 0;
        if (info && !card.contains(info.el)) card.append(info.el);
      } else if (info && card.contains(info.el)) info.home.after(info.el);
      card.hidden = !on;
    },
    /** 分层线稿该画多宽 */
    drawWidth: (box: number) => Math.min(DRAW_MAX, Math.max(200, box || 260)),
    onResize: (cb: () => void) => splitter.onChange(cb),
  };
}
