// 照片对照在画面上的一套：入口按钮“比照片”、对照时代替视角条的一条（换照片、换方式）、一句话说明。
// 只在完整模型页用；宽屏入口在右上角的小工具里、说明浮在左下角，窄屏入口在视角条下面、说明排在画面正下方。
import { STACK } from '../mq';
import { icon } from '../icons';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function createPhotoBar(o: {
  wrap: HTMLElement;
  /** 画面上放入口的地方（side.ts） */
  gos: HTMLElement;
  /** 照片编号和名字，照面板里那排按钮 */
  shots: { id: string; name: string }[];
  /** 换方式、调透明度的那几个控件，从面板搬过来 */
  ctl: HTMLElement;
  pick: (id: string) => void;
  leave: () => void;
  /** 鼠标移到入口上：照片先下起来 */
  soon: (id: string) => void;
}) {
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'nc-go-photo';
  go.title = '和实拍照片放在一起比';
  go.innerHTML = `${icon('photo')}<span>比照片</span>`;
  go.setAttribute('aria-pressed', 'false');

  const bar = document.createElement('div');
  bar.className = 'nc-cmp';
  bar.hidden = true;
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '和实拍照片对照');
  // 只有一张照片的不用选
  bar.innerHTML = o.shots.length > 1 ? `<div class="nc-cmp-shots">${o.shots.map((s) => `<button type="button" data-shot="${s.id}">${esc(s.name)}</button>`).join('')}</div>` : '';
  bar.append(o.ctl);

  const say = document.createElement('div');
  say.className = 'nc-cmp-say';
  say.hidden = true;
  say.innerHTML = '<p aria-live="polite"></p><details><summary>怎么对的</summary><p></p></details>';
  const [line, note] = say.querySelectorAll('p');

  const narrow = matchMedia(STACK);
  const place = () => {
    if (narrow.matches) {
      (o.wrap.parentElement!.querySelector(':scope > .nc-card') ?? o.wrap).after(say);
    } else {
      o.wrap.append(say);
    }
  };
  o.gos.append(go);
  o.wrap.append(bar);
  // 窄屏上控件可能折成两行，“实拍 / 模型”两个标签跟着往下让
  new ResizeObserver(() => o.wrap.style.setProperty('--cmp-h', `${bar.offsetHeight}px`)).observe(bar);
  // 说明卡在同一边时让开这一句（宽屏）
  new ResizeObserver(() => o.wrap.style.setProperty('--say-h', `${say.offsetHeight}px`)).observe(say);
  place();
  narrow.addEventListener('change', place);

  let on = false;
  go.addEventListener('click', () => (on ? o.leave() : o.pick(o.shots[0].id)));
  for (const t of ['pointerenter', 'focus'] as const) go.addEventListener(t, () => on || o.soon(o.shots[0].id), { once: true });
  for (const b of bar.querySelectorAll<HTMLButtonElement>('[data-shot]')) b.addEventListener('click', () => o.pick(b.dataset.shot!));

  return {
    /** 正在比哪张（null 是没在比）；text 是一句话，detail 是怎么反推的、残差多少 */
    set(id: string | null, text = '', detail = '') {
      on = id !== null;
      bar.hidden = say.hidden = !on;
      go.setAttribute('aria-pressed', String(on));
      for (const b of bar.querySelectorAll<HTMLButtonElement>('[data-shot]')) b.setAttribute('aria-pressed', String(b.dataset.shot === id));
      if (!on) return;
      line.textContent = text;
      note.textContent = detail;
      // 手机上从面板底下点进来，模型还在屏幕外面
      if (narrow.matches && o.wrap.getBoundingClientRect().bottom < innerHeight * 0.5) scrollTo({ top: 0, behavior: 'smooth' });
    },
  };
}
