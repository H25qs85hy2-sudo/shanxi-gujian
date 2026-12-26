// 剖切在画面上的一套：入口按钮“剖开看”、剖开时代替视角条的一条（横剖、纵剖、平剖和移动剖面的滑块）、一句“该看什么”。
// 只在完整模型页用，样式和照片对照（photobar.ts）同一套：说明宽屏浮在左下角，窄屏排在画面正下方。
import { STACK } from '../mq';
import { icon } from '../icons';
import type { CutAxis } from './cut';

const NAMES: [CutAxis, string][] = [['x', '横剖'], ['z', '纵剖'], ['y', '平剖']];
/** 只讲怎么看，不讲史实 */
const SAY: Record<CutAxis, string> = {
  x: '前后切开，侧着看：一层层梁怎么把屋顶托起来。',
  z: '左右切开，从前面看：各间的梁架怎么一排排立着。',
  y: '平着切开，往下看：柱子怎么排，哪里是墙，哪里是门。',
};

export function createCutBar(o: {
  wrap: HTMLElement;
  /** 画面上放入口的地方（side.ts） */
  gos: HTMLElement;
  /** 移动剖面的滑块，从面板搬过来 */
  slider: HTMLInputElement;
  say?: Partial<Record<CutAxis, string>>;
  pick: (axis: CutAxis) => void;
  leave: () => void;
}) {
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'nc-go-cut';
  go.title = '切开屋顶和墙，看里面的梁架和柱子';
  go.innerHTML = `${icon('cut')}<span>剖开看</span>`;
  go.setAttribute('aria-pressed', 'false');
  o.gos.prepend(go);

  const bar = document.createElement('div');
  bar.className = 'nc-cmp nc-cut';
  bar.hidden = true;
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '剖切');
  bar.innerHTML = `<div class="nc-cmp-shots">${NAMES.map(([a, n]) => `<button type="button" data-axis="${a}">${n}</button>`).join('')}</div>`;
  bar.append(o.slider);
  const buttons = [...bar.querySelectorAll<HTMLButtonElement>('[data-axis]')];

  const say = document.createElement('div');
  say.className = 'nc-cmp-say nc-cut-say';
  say.hidden = true;
  say.innerHTML = '<p aria-live="polite"></p>';

  const narrow = matchMedia(STACK);
  const place = () => {
    if (narrow.matches) (o.wrap.parentElement!.querySelector(':scope > .nc-card') ?? o.wrap).after(say);
    else o.wrap.append(say);
  };
  o.wrap.append(bar);
  place();
  narrow.addEventListener('change', place);
  // 说明卡、依据图例在同一边时让开（同照片对照、视角条用的那几个量）
  new ResizeObserver(() => o.wrap.style.setProperty('--cut-h', `${say.offsetHeight}px`)).observe(say);
  new ResizeObserver(() => bar.offsetHeight && o.wrap.style.setProperty('--views-h', `${bar.offsetHeight}px`)).observe(bar);

  let on = false;
  go.addEventListener('click', () => (on ? o.leave() : o.pick('x')));
  for (const b of buttons) b.addEventListener('click', () => o.pick(b.dataset.axis as CutAxis));
  return {
    set(axis: CutAxis | null) {
      const opened = !on && axis !== null;
      on = axis !== null;
      bar.hidden = say.hidden = !on;
      o.wrap.classList.toggle('cut-on', on);
      go.setAttribute('aria-pressed', String(on));
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.axis === axis));
      if (!axis) return;
      say.querySelector('p')!.textContent = `${o.say?.[axis] ?? SAY[axis]}拖滑块换一处切。`;
      // 手机上从面板底下点进来，模型还在屏幕外面
      if (opened && narrow.matches && o.wrap.getBoundingClientRect().bottom < innerHeight * 0.5) scrollTo({ top: 0, behavior: 'smooth' });
    },
  };
}
