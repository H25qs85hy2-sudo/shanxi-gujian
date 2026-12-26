// 看依据在画面上的一套：入口按钮“看依据”、色块图例、一句话说明（这座模型几项实测、几项推测）。
// 只在完整模型页用；图例在视角条下面，窄屏说明排在画面正下方。
import { STACK } from '../mq';
import { icon } from '../icons';

export function createBasisBar(o: {
  wrap: HTMLElement;
  /** 画面上放入口的地方（side.ts） */
  gos: HTMLElement;
  /** 模型上有的颜色 */
  keys: { name: string; color: string }[];
  /** 一句话：几项实测、几项推测 */
  text: string;
  /** 每种依据各指什么，从面板搬过来 */
  legend: HTMLElement;
  toggle: (on: boolean) => void;
}) {
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'nc-go-basis';
  go.title = '用颜色标出哪些有实测、哪些是推测';
  go.innerHTML = `${icon('palette')}<span>看依据</span>`;
  go.setAttribute('aria-pressed', 'false');
  o.gos.append(go);

  const box = document.createElement('div');
  box.className = 'nc-key';
  const key = document.createElement('ul');
  key.className = 'nc-key-list';
  key.setAttribute('aria-label', '颜色表示尺寸从哪里来');
  key.innerHTML = o.keys.map((k) => `<li><i style="background:${k.color}"></i>${k.name}</li>`).join('');
  const say = document.createElement('div');
  say.className = 'nc-key-say';
  say.innerHTML = '<p></p><details><summary>每种颜色指什么</summary></details>';
  say.querySelector('p')!.textContent = o.text;
  say.querySelector('details')!.append(o.legend);
  box.append(key, say);

  const narrow = matchMedia(STACK);
  const place = () => {
    if (narrow.matches) {
      o.wrap.append(key);
      (o.wrap.parentElement!.querySelector(':scope > .nc-card') ?? o.wrap).after(say);
    } else {
      box.append(key, say);
      o.wrap.append(box);
    }
  };
  place();
  narrow.addEventListener('change', place);
  // 说明卡在同一边时让开这一块（宽屏）
  new ResizeObserver(() => o.wrap.style.setProperty('--key-h', `${box.offsetHeight && box.offsetHeight + 8}px`)).observe(box);

  let on = false;
  const set = (v: boolean) => {
    on = v;
    box.hidden = key.hidden = say.hidden = !v;
    go.setAttribute('aria-pressed', String(v));
    // 手机上从面板底下点进来，模型还在屏幕外面
    if (v && narrow.matches && o.wrap.getBoundingClientRect().bottom < innerHeight * 0.5) scrollTo({ top: 0, behavior: 'smooth' });
  };
  set(false);
  go.addEventListener('click', () => o.toggle(!on));
  return { set };
}
