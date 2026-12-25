// 完整模型页的右栏：拖分隔线改宽度（和地图页同一套，src/map/splitter.ts），一键收起让模型铺满；
// 收起时点构件，说明浮在画面上。右上角一条小工具：换一座、收起面板。
// 嵌在别的页面里（?embed、?bare、?mini）不用。窄于 760 像素时画面在上、面板在下，不分左右，“换一座”挪到面板第一行。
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
    // 正在用陈列光看的，换一座还是陈列
    const look = document.documentElement.classList.contains('on-stand') ? '?look=museum' : '';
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

  const narrow = matchMedia('(max-width: 760px)');
  const back = panel.querySelector<HTMLElement>('.nc-back')!;
  const place = () => (narrow.matches ? back.after(pick) : tools.prepend(pick));
  place();
  narrow.addEventListener('change', place);

  // 画面窄时按钮只留图标，视角条让开它们
  new ResizeObserver(() => {
    tools.classList.toggle('tight', wrap.clientWidth < 700);
    wrap.style.setProperty('--side-tools', narrow.matches ? '0px' : `${tools.offsetWidth + 8}px`);
  }).observe(wrap);

  // ---------- 收起时浮在画面上的构件说明 ----------
  const card = document.createElement('div');
  card.className = 'nc-card';
  card.hidden = true;
  card.innerHTML = `<button type="button" class="nc-card-close" aria-label="关闭说明">${icon('close')}</button>`;
  const closeCard = card.querySelector('button')!;
  wrap.append(card);
  let info: { el: HTMLElement; home: Comment } | null = null;

  let folded = false;
  let shown = false;
  function render() {
    const on = folded && !narrow.matches;
    main.classList.toggle('folded', on);
    fold.setAttribute('aria-expanded', String(!on));
    fold.innerHTML = `${icon('side')}<span>${on ? '展开面板' : '收起面板'}</span>`;
    fold.setAttribute('aria-label', on ? '展开面板' : '收起面板');
    fold.title = on ? '展开右边的面板：分层、剖切、光线、照片对照' : '收起右边的面板，模型铺满画面';
    if (info) {
      if (on && !card.contains(info.el)) card.append(info.el);
      else if (!on && card.contains(info.el)) info.home.after(info.el);
    }
    card.hidden = !on || !shown;
  }
  function setFolded(on: boolean, save = true) {
    folded = on;
    if (save) {
      try {
        sessionStorage.setItem(FOLD_KEY, on ? '1' : '0');
      } catch {}
    }
    render();
  }
  fold.addEventListener('click', () => setFolded(!folded));
  narrow.addEventListener('change', render);
  // 这次访问里收起过就一直收着；从“和照片对照”的链接进来要用面板，先展开
  let was = false;
  try {
    was = sessionStorage.getItem(FOLD_KEY) === '1';
  } catch {}
  main.classList.add('still');
  setFolded(was && !photo, false);
  requestAnimationFrame(() => requestAnimationFrame(() => main.classList.remove('still')));

  return {
    /** 面板里放构件说明的那一节：收起时搬到画面上的卡片里，展开时搬回去 */
    attachInfo(el: HTMLElement, onClose: () => void) {
      info = { el, home: document.createComment('info') };
      el.before(info.home);
      closeCard.addEventListener('click', onClose);
      render();
    },
    /** 点了构件（x 是点在画面哪里，像素）：收起时把说明放到不挡着它的那一边；right 是右边另有层名占着 */
    showCard(on: boolean, x: number | null, right: boolean) {
      shown = on;
      if (on) {
        card.classList.toggle('left', right || (x !== null && x > wrap.clientWidth - (wrap.classList.contains('rail') ? 460 : 360)));
        card.scrollTop = 0;
      }
      card.hidden = !folded || narrow.matches || !on;
    },
    /** 分层线稿该画多宽 */
    drawWidth: (box: number) => Math.min(DRAW_MAX, Math.max(200, box || 260)),
    onResize: (cb: () => void) => splitter.onChange(cb),
  };
}
