// 左边画面和右栏之间的分隔线：拖动改宽度，双击恢复，键盘左右键也能调；宽度记在本机，下次打开还是那样。
// 地图页（地图和详情栏）、模型页（模型和面板，src/model/side.ts）共用，样式在 src/style.css 的“分隔线”。
import { LYING } from '../mq';

const MIN = 300;

/** key 是记宽度的键名，width 是默认宽度，keep 是左边画面至少留整行的几成 */
export function setupSplitter(main: HTMLElement, splitter: HTMLElement, { key: KEY, width: DEFAULT_WIDTH, keep: MAP_MIN } = { key: 'guanjin.map.panelWidth', width: 380, keep: 0.38 }) {
  /** 想要的宽度；窗口太窄时实际宽度 width 会小一些，窗口放宽后回到想要的宽度 */
  let wanted = DEFAULT_WIDTH;
  try {
    wanted = Number(localStorage.getItem(KEY)) || DEFAULT_WIDTH;
  } catch {
    // 禁用本地存储时仍可调整当前页面的宽度。
  }
  let width = wanted;
  /** 点“放大”之前的宽度，再点一次回到这里 */
  let beforeWide: number | null = null;
  const listeners: (() => void)[] = [];

  // 手机横过来（mq.ts 的 LYING）：左边画面至少留一半多，不然只剩一条
  const lying = matchMedia(LYING);
  const max = () => Math.max(MIN, main.clientWidth * (1 - (lying.matches ? Math.max(0.54, MAP_MIN) : MAP_MIN)));
  function set(w: number, save = true) {
    width = Math.round(Math.min(max(), Math.max(MIN, w)));
    if (save) wanted = width;
    main.style.setProperty('--panel-w', `${width}px`);
    splitter.setAttribute('aria-valuenow', String(Math.round((width / main.clientWidth) * 100)));
    if (save) {
      try {
        localStorage.setItem(KEY, String(width));
      } catch {}
    }
    for (const cb of listeners) cb();
  }
  splitter.setAttribute('aria-valuemin', String(Math.round((MIN / Math.max(1, main.clientWidth)) * 100)));
  splitter.setAttribute('aria-valuemax', String(Math.round((1 - MAP_MIN) * 100)));

  let drag: { x: number; w: number } | null = null;
  splitter.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    drag = { x: e.clientX, w: width };
    splitter.setPointerCapture(e.pointerId);
    main.classList.add('resizing');
  });
  splitter.addEventListener('pointermove', (e) => {
    if (!drag) return;
    beforeWide = null;
    set(drag.w - (e.clientX - drag.x));
  });
  const end = () => {
    drag = null;
    main.classList.remove('resizing');
  };
  splitter.addEventListener('pointerup', end);
  splitter.addEventListener('pointercancel', end);
  splitter.addEventListener('dblclick', () => {
    beforeWide = null;
    wanted = DEFAULT_WIDTH;
    set(DEFAULT_WIDTH, false);
    try {
      localStorage.removeItem(KEY);
    } catch {}
  });
  splitter.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 80 : 24;
    const next: Record<string, number> = {
      ArrowLeft: width + step,
      ArrowRight: width - step,
      Home: max(),
      End: MIN,
    };
    if (!(e.key in next)) return;
    e.preventDefault();
    beforeWide = null;
    set(next[e.key]);
  });
  // 窗口变窄时，右栏不能把左边挤得太小
  window.addEventListener('resize', () => set(beforeWide === null ? wanted : main.clientWidth * 0.55, false));
  set(wanted, false);

  return {
    /** 在“放大详情”（约一半宽）和原来的宽度之间切换，返回切换后是否放大 */
    toggleWide() {
      if (beforeWide === null) {
        beforeWide = width;
        set(Math.max(width, main.clientWidth * 0.55), false);
        return true;
      }
      const back = beforeWide;
      beforeWide = null;
      set(back, false);
      return false;
    },
    isWide: () => beforeWide !== null,
    onChange(cb: () => void) {
      listeners.push(cb);
    },
  };
}
