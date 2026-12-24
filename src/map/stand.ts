// 立体地图上点一座旗舰、标准：镜头快落定时，它的抠图像立体书一样从落点上立起来，针收掉，名字签移到脚下（main.ts 的 layoutLabels）。
// 之后贴着落点跟地图走，近大远小；退回看全省、切成俯视、关掉名片时放倒，针再出来。平面图没有。
import { CUTOUTS, cutoutCredit, fillBoost } from './cutouts';
import type { MapView } from './view';

const BASE = import.meta.env.BASE_URL;
/** 近了才立得住：镜头离这一点比看全省近多少倍（飞到旗舰约 5.9，标准约 4.5）。收得比立得晚，在边上来回缩放时不会一起一倒 */
const RISE = 2.1;
const FALL = 1.6;
/** 图最大放到落定时的多少倍；图按这个大小排版再缩，放大时不发糊 */
const MAX_K = 1.4;
const MIN_K = 0.55;
/** 立起来的动画多长（和 map.css 的 stand-up 对应） */
const RISE_MS = 620;
/** 镜头停下后再等这么久，才放行 after() 里的重活 */
const REST_MS = 200;

type Box = [number, number, number, number];

interface Options {
  wrap: HTMLElement;
  /** 地图底下那行说明：抠图的作者、授权写在这里（CC BY / BY-SA 的授权条件） */
  credit: HTMLElement;
  view: () => MapView;
  /** 封面开着时不立 */
  blocked: () => boolean;
  /** 立起或放倒，名字要重排 */
  onChange: () => void;
}

export function createStand({ wrap, credit, view, blocked, onChange }: Options) {
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div');
  el.className = 'map-stand';
  el.setAttribute('aria-hidden', 'true');
  el.hidden = true;
  el.innerHTML = '<i></i><img alt="" draggable="false" />';
  wrap.querySelector('#labels')!.before(el);
  const img = el.querySelector('img')!;
  const note = document.createElement('span');
  note.className = 'credit-3d'; // 平面图上没有这张图，署名也收起
  credit.append(note);

  let id: string | null = null;
  let ready = false;
  let up = false;
  let upAt = 0;
  /** 落定时的宽高 */
  let size: [number, number] = [0, 0];
  let box: Box | null = null;
  /** 从封面飞下来的图还在路上（到这个时刻为止），先不立，免得画面上有两张 */
  let holdTo = 0;
  /** 立着的那个视图：切到平面图以后也要找它把针放回来 */
  let host: MapView | null = null;
  let waiting: { fn: () => void; by: number } | null = null;
  /** 镜头最后一次还在动的时刻 */
  let movedAt = 0;

  const measure = () => {
    const c = id ? CUTOUTS[id] : undefined;
    if (!c) return;
    const aspect = c.w && c.h ? c.w / c.h : 1.4;
    // 手机上露出来的地图只有三百来像素高，图收到六成
    const m = matchMedia('(max-width: 760px)').matches ? 0.6 : Math.min(1, Math.max(0.7, wrap.clientHeight / 760));
    let h = Math.sqrt(34000 / aspect) * fillBoost(c);
    h = Math.min(h, 225, 300 / aspect) * m;
    size = [h * aspect, h];
    el.style.setProperty('--w', `${(size[0] * MAX_K).toFixed(1)}px`);
    el.style.setProperty('--h', `${(size[1] * MAX_K).toFixed(1)}px`);
  };
  addEventListener('resize', measure);

  /** 眼下该画多大（相对落定时的大小）：钉在地上的东西，镜头近就大 */
  const scaleOf = (k: number, s: boolean) => Math.min(MAX_K, Math.max(MIN_K, k / (s ? 5.4 : 4.2)));
  const place = () => {
    const p = id ? view().standAt?.(id) : null;
    if (!p) return null;
    const k = scaleOf(p.k, p.s);
    return { ...p, w: size[0] * k, h: size[1] * k, scale: k };
  };

  function set(on: boolean, now = false) {
    if (up === on) return;
    up = on;
    upAt = performance.now() - (now || STILL ? RISE_MS : 0);
    el.classList.toggle('now', now);
    el.classList.toggle('up', on);
    if (on) el.hidden = false;
    else box = null;
    if (on) (host = view()).setStanding?.(id);
    else host?.setStanding?.(null);
    onChange();
  }

  return {
    /** 选中换了：先放倒旧的，图读好、镜头快到时再立新的 */
    pick(next: string | null) {
      if (next === id) return;
      waiting = null;
      set(false);
      id = next && CUTOUTS[next] ? next : null;
      ready = false;
      note.innerHTML = '';
      if (!id) return;
      const want = id;
      const src = BASE + CUTOUTS[id].file;
      const pre = new Image();
      pre.src = src;
      void pre.decode().catch(() => {}).then(() => {
        if (id !== want || !pre.naturalWidth) return;
        // 旧图正在放倒的那一下不换
        setTimeout(() => {
          if (id !== want) return;
          img.src = src;
          measure();
          ready = true;
        }, el.hidden ? 0 : 200);
      });
      const by = cutoutCredit(id);
      if (by) note.innerHTML = `建筑图：${by}。`;
    },
    /** 每帧：该立就立、该倒就倒，贴着落点走 */
    frame() {
      const now = performance.now();
      if (view().coverMoving?.()) movedAt = now;
      // 从封面点进来时，飞下来的图比镜头先到，光看“立稳”会早放行，所以还要等镜头停
      if (waiting && ((up && now - upAt > RISE_MS && now - movedAt > REST_MS) || now > waiting.by)) {
        const { fn } = waiting;
        waiting = null;
        fn();
      }
      const p = ready && !blocked() ? place() : null;
      if (!p) {
        if (up) set(false);
        return;
      }
      if (!up && p.landed && p.low && p.k > RISE && now > holdTo) set(true);
      else if (up && (!p.low || p.k < FALL)) set(false);
      if (!up && el.hidden) return;
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${(p.scale / MAX_K).toFixed(4)})`;
      if (up) box = [p.x - p.w / 2, p.y - p.h, p.x + p.w / 2, p.y + 4];
    },
    get up() {
      return up;
    },
    /** 图占的框（相对地图），没立着是 null；名字、悬停、点击都按它让开 */
    get box() {
      return up ? box : null;
    },
    /** 示意图不是照片，名字后面要标 */
    get sketch() {
      return !!(id && CUTOUTS[id]?.render);
    },
    hit(x: number, y: number) {
      if (!up || !box) return false;
      const m = (box[2] - box[0]) * 0.06; // 图四周有一圈透明边
      return x > box[0] + m && x < box[2] - m && y > box[1] + m && y < box[3];
    },
    /** 从封面点进来：飞下来的那张图落到哪儿、多大（相对地图） */
    landing(of: string) {
      holdTo = performance.now() + 120;
      return of === id && ready ? place() : null;
    },
    /** 从封面飞下来的图到了，直接站住，不再从地上立一遍 */
    land(of: string) {
      if (of === id && ready) set(true, true);
    },
    /** 立稳、镜头也停了以后再做（名片里的模型读入要占住主线程一两秒，飞着、立着的时候读，画面会断）；最多等 ms 毫秒 */
    after(fn: () => void, ms: number) {
      waiting = { fn, by: performance.now() + ms };
    },
  };
}
