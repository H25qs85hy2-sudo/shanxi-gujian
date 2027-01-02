import { labelSpace } from './guide-layout';
import * as THREE from 'three';
import type { DetailGuide } from './viewer';
import './huayan.css';
import { icon } from '../icons';
import { hallMotion, type Shot } from './huayan-motion';
export type Guide = DetailGuide;
export type XY = [number, number];
export const V = THREE.Vector3;
// 华严寺两殿拆解时，整殿与近景使用同一份光照进度。整层隐藏前先收回它投下的阴影。
export function hallLight([, stage, model]: Parameters<Guide>, details: THREE.Group) {
  // 预热时即使用与过渡帧相同的混合程序，避免第一次拆出斗拱时同步编译。
  details.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    for (const m of [node.material].flat()) {
      m.blending = THREE.CustomBlending;
      m.blendSrc = THREE.ConstantAlphaFactor;
      m.blendDst = THREE.OneMinusConstantAlphaFactor;
      m.blendAlpha = 1;
    }
  });
  const sun = stage.scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight && o.castShadow);
  const intensity = sun?.shadow.intensity ?? 1;
  const { smoothstep } = THREE.MathUtils;
  return ({ plan, detail, open }: Shot) => {
    const roof = (1 - smoothstep(plan, .02, .4)) * (1 - smoothstep(detail, .08, .55));
    model.layers['屋面'].userData.aoReveal = roof * (1 - smoothstep(open, .05, .64));
    if (sun) sun.shadow.intensity = intensity * (roof + smoothstep(detail, .65, 1));
  };
}

/** 庑殿共用的细看舞台。引线随相机投影，切换子项后按可用画幅重新取景。 */
export function board(...args: Parameters<Guide>) {
  const [wrap, stage, model, spot, , badge] = args;
  const { camera, controls } = stage;
  const H = model.group.position.y;
  const pt = (x: number, y: number, z = 0) => new V(x, H + y, z);
  const art = document.createElement('div');
  art.className = 'hy-art';
  art.hidden = true;
  wrap.append(art);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const home = document.createElement('button');
  home.textContent = '↺ 恢复视角';
  home.className = 'hy-home';
  home.hidden = true;
  const labels = document.createElement('div');
  const lines = document.createElement('div');
  lines.className = 'hy-lines';
  lines.append(svg, labels);
  const bar = document.createElement('div');
  bar.className = 'hy-angles';
  bar.setAttribute('role', 'group');
  bar.ariaLabel = '切换当前讲解视角';
  bar.innerHTML = icon('view') + '<button></button><button>斜看</button>';
  const views = [...bar.querySelectorAll('button')];
  const angles = new Set<string>();
  let customView: ((mode: string) => string) | undefined;
  const viewKey = (s: string): string => customView ? customView(s) :
    ['pair', 'inside', 'total'].includes(s)
      ? '俯视'
      : ['first', 'second', 'both'].includes(s)
        ? '侧看'
        : s === 'locate'
          ? '檐下'
          : s === 'frontage'
            ? '正面'
            : '';
  bar.hidden = true;
  art.append(lines, bar, home);
  const select = (mode: string) => parent.postMessage({ type: 'jc-select', action: mode }, location.origin);
  const details = new THREE.Group();
  stage.scene.add(details);
  details.visible = false;
  let mode = '',
    last = '',
    size = '',
    seat = '';
  const area = () => {
    const { left, right, top, bottom } = stage.inset;
    const w = wrap.clientWidth - left - right,
      h = wrap.clientHeight - top - bottom;
    return { w, h, l: left, t: top, mini: w < 520 || h < 440 };
  };
  const project = (p: THREE.Vector3): XY => {
    const v = p.clone().project(camera);
    return [((1 + v.x) * wrap.clientWidth) / 2, ((1 - v.y) * wrap.clientHeight) / 2];
  };
  const shotFrame = (
    target: THREE.Vector3,
    dir: THREE.Vector3,
    width: number,
    height: number,
    fov = 22,
    plan = 0,
    detail = 0,
    open = 0,
    gap = 0,
  ) => {
    const { w, h } = area();
    const radius = Math.max((width * h) / Math.max(w, 1), height) / (2 * Math.tan((fov * Math.PI) / 360));
    controls.maxDistance = Math.max(controls.maxDistance, radius * 1.03);
    return { p: target.clone().addScaledVector(dir.normalize(), radius), t: target, fov, plan, detail, open, gap };
  };
  let markup = '',
    index = 0;
  const add = (part: string) => (markup += part);
  const line = (a: XY, b: XY, cls = '') => add(`<path class="${cls}" d="M${a} L${b}"/>`);
  const dot = (p: XY, r = 4, cls = '') => add(`<circle class="${cls}" cx="${p[0]}" cy="${p[1]}" r="${r}"/>`);
  const onPick = (pick: (n: number) => void) => {
    svg.onclick = (e) => {
      const n = Number((e.target as SVGElement).dataset.row);
      if (n) {
        pick(n);
        last = '';
      }
    };
  };
  const pick = (e: Event) => {
    const pin = (e.target as SVGElement).dataset.pin;
    if (!pin) return;
    e.preventDefault();
    parent.postMessage({ type: 'jc-select', action: mode, seat: pin === seat ? '' : pin }, location.origin);
  };
  svg.onclick = pick;
  svg.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') pick(e);
  };
  let placeLabel: ReturnType<typeof labelSpace>;
  const tag = (txt: string, xy: XY, act = '', style = '', pin?: XY) => {
    const { l, t, w, h } = area();
    let el = labels.children[index++] as HTMLElement;
    if (!el) {
      el = document.createElement(act ? 'button' : 'span');
      labels.append(el);
      if (act) el.onclick = () => select(act);
    }
    if (el.textContent !== txt) el.textContent = txt;
    el.className = 'hy-tag ' + style;
    if (el.hidden) el.hidden = false;
    if (pin && (pin[0] < l || pin[0] > l + w || pin[1] < t || pin[1] > t + h)) {
      el.hidden = true;
      return;
    }
    const [x, y] = placeLabel(el, ...xy)!;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    if (pin) {
      const [u] = pin;
      const path = `M${x} ${y} H${x + (u - x) * 0.45} L${pin}`;
      add(`<path class="rim" d="${path}"/><path d="${path}"/>`);
      dot(pin);
    }
  };
  const mark = (text: string, fx: number, fy: number, p: THREE.Vector3, act = '', style = '') => {
    const { l, w, h, t } = area();
    tag(text, [l + w * fx, t + h * fy], act, style, project(p));
  };
  const startMotion = (
    pose: (s: string, tilted: boolean) => ReturnType<typeof shotFrame>,
    draw: () => void,
    change: (rows?: string) => void,
    arrange?: Parameters<typeof hallMotion>[2],
    // 善化寺的独立图解与大殿不共用坐标。离场沿自己的轨迹退远，反向滚动回到手动机位。
    retreat?: (mode: string) => ReturnType<typeof shotFrame>,
    options?: {
      view: (mode: string) => string;
      via: (a: string, b: string) => string | undefined;
      approachCorner?: string;
      openFrom?: '槫' | '椽';
      reveal?: Parameters<typeof hallMotion>[4];
    },
  ): ReturnType<Guide> => {
    customView = options?.view;
    const motion = hallMotion(args, details, arrange, retreat ? '槫' : options?.openFrom, options?.reveal);
    let departure: ReturnType<typeof shotFrame> | undefined;
    let selectedRows: string | undefined;
    let fade = 1,
      priorAlpha = -1;
    const via = (a: string, b: string) => {
      if (options) {
        const stop = options.via(a, b);
        return stop ? shot(stop) : undefined;
      }
      const pair = [a, b];
      if (pair.some((s) => s === 'compare' || s === 'tops') && pair.some((s) => s === 'base' || viewKey(s) === '俯视'))
        return shot('frontage');
      if (pair.some((s) => viewKey(s) === '侧看') && pair.some((s) => s === 'lean' || s === 'ceiling'))
        return shot('locate');
    };
    const shot = (s: string) => pose(s, angles.has(viewKey(s)));
    function move(now = false, next?: string, weight = 0, previous = mode, ms?: number) {
      const { w, h } = area();
      if (!mode || w < 10 || h < 10) return;
      const resized = size !== w + ':' + h;
      size = w + ':' + h;
      if (retreat && next === 'recede') {
        const origin = shot(mode);
        if (resized || !departure) {
          departure =
            resized || motion.moving || now
              ? origin
              : {
                  ...origin,
                  p: camera.position.clone(),
                  t: controls.target.clone(),
                  fov: camera.fov,
                };
        }
        // 外层已按帧平滑滚轮或点按的进度，不能再叠加追赶时间。
        motion.seek(origin, departure, retreat(mode), weight);
        fade = 1 - THREE.MathUtils.smoothstep(weight, 0.025, 0.24);
        if (!weight) departure = undefined;
        return;
      }
      departure = undefined;
      if (mode === 'overview' && next === 'approach') {
        const k = weight * 2;
        const corner = options?.approachCorner ?? 'corner';
        fade = 1;
        bar.hidden = true;
        motion.move(shot(k < 1 ? 'facade' : corner), now, shot(k < 1 ? corner : 'overview'),
          THREE.MathUtils.smoothstep(k < 1 ? k : k - 1, .04, .96), undefined, ms);
        return;
      }
      fade = 1 - THREE.MathUtils.smoothstep(weight, 0.055, 0.33);
      motion.move(shot(mode), now, next ? shot(next) : undefined, weight, via(mode, next ?? previous), ms);
      const key = retreat ? '' : viewKey(mode);
      bar.hidden = !key;
      if (key && views[0].textContent !== key) views[0].textContent = key;
      if (key) {
        views.forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === angles.has(key))));
      }
    }
    home.onclick = () => move();
    views.forEach(
      (b, i) =>
        (b.onclick = () => {
          if (i) angles.add(viewKey(mode));
          else angles.delete(viewKey(mode));
          move();
        }),
    );
    stage.beforeRender.push(() => {
      if (!mode) return;
      const { l, w, h, t, mini } = area();
      if (w < 10 || h < 10) return;
      if (size !== w + ':' + h) move(true);
      const alpha = fade * motion.tick();
      wrap.classList.toggle('jc-moving', motion.moving);
      if (priorAlpha !== alpha) {
        priorAlpha = alpha;
        lines.style.opacity = String(alpha);
        lines.inert = alpha < 0.1;
        lines.style.visibility = lines.inert ? 'hidden' : '';
      }
      const hide = !motion.away || fade < 1;
      if (home.hidden !== hide) home.hidden = hide;
      if (lines.inert) return;
      const key = [l, t, w, h, +hide, ...badge, ...camera.matrixWorld.elements, ...camera.projectionMatrix.elements]
        .map((n) => n.toFixed(6))
        .join();
      if (key === last) return;
      last = key;
      art.classList.toggle('mini', mini);
      markup = '';
      index = 0;
      placeLabel = labelSpace(wrap, stage.inset, badge, [bar, home]);
      draw();
      const focused =
        document.activeElement?.matches(':focus-visible') && (document.activeElement as SVGElement).dataset.pin;
      svg.innerHTML = markup;
      if (focused)
        svg.querySelector<SVGElement>('[data-pin="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
    });
    return (next, opts = {}) => {
      if (!next) return;
      // 同一项内改选柱位时，下一次滚动仍从卡片给出的两缝和柱位取景。
      const changedPin = (opts.seat !== undefined && opts.seat !== seat) ||
        (opts.rows !== undefined && opts.rows !== selectedRows);
      if (opts.next !== undefined && mode === next && !changedPin) {
        move(!!opts.now, opts.next, opts.weight, mode, opts.ms);
        return;
      }
      if (mode !== next) {
        labels.replaceChildren();
        svg.replaceChildren();
      }
      const previous = mode;
      mode = next;
      art.hidden = false;
      wrap.classList.toggle('hy-active', !['overview', 'base', 'lean', 'ceiling'].includes(mode));
      seat = opts.seat ?? '';
      last = '';
      selectedRows = opts.rows;
      change(selectedRows);
      if (opts.now) spot.tick(true);
      move(opts.now, opts.next, opts.weight, previous, opts.ms);
    };
  };
  return {
    invalidate: () => { last = ''; },
    onPick,
    shotFrame,
    startMotion,
    seat: () => seat,
    pt,
    details,
    model,
    spot,
    area,
    project,
    add,
    line,
    dot,
    tag,
    mark,
    mode: () => mode,
  };
}
