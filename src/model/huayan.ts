import * as THREE from 'three';
import type { DetailGuide } from './viewer';
import './huayan.css';
import { icon } from '../icons';
import { hallMotion } from './huayan-motion';
export type Guide = DetailGuide;
export type XY = [number, number];
export const V = THREE.Vector3;
/** 两殿共用的细看舞台。引线随相机投影，切换子项后按可用画幅重新取景。 */
export function board(...args: Parameters<Guide>) {
  const [wrap, stage, model, spot, place] = args;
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
  const viewKey = (s: string) =>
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
  const frame = (...args: Parameters<typeof shotFrame>) => {
    const { p, t, fov } = shotFrame(...args);
    place(p, t, fov);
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
    const { offsetWidth: b, offsetHeight: a } = el;
    const x = Math.max(l + b / 2 + 4, Math.min(l + w - b / 2 - 4, xy[0]));
    const y = Math.max(t + a / 2 + 5, Math.min(t + h - a / 2 - 3, xy[1]));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    if (pin && (pin[0] < l || pin[0] > l + w || pin[1] < t || pin[1] > t + h)) {
      el.hidden = true;
      return;
    }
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
  // 善化寺图解在外层合成，机位仍由原来的静态导读控制。
  let epsilon = 0;
  const homePos = new V();
  const start = (pose: () => void, draw: () => void, change: () => void) => {
    const reset = () => {
      if (!mode) return;
      const damp = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = damp;
      pose();
      controls.update();
      camera.updateMatrixWorld();
      homePos.copy(camera.position);
      epsilon = controls.target.distanceToSquared(homePos) * 1e-8;
      home.hidden = true;
      last = '';
      const { w, h } = area();
      size = w + ':' + h;
    };
    home.onclick = reset;
    stage.beforeRender.push(() => {
      if (!mode) return;
      const { l, w, h, t, mini } = area();
      if (w < 10 || h < 10) return;
      if (size !== w + ':' + h) reset();
      const key = [l, t, w, h, ...camera.matrixWorld.elements, ...camera.projectionMatrix.elements]
        .map((n) => n.toFixed(6))
        .join();
      if (key === last) return;
      last = key;
      home.hidden = camera.position.distanceToSquared(homePos) < epsilon;
      art.classList.toggle('mini', mini);
      markup = '';
      index = 0;
      draw();
      svg.innerHTML = markup;
    });
    return (next: string) => {
      mode = next || '';
      art.hidden = !mode;
      wrap.classList.toggle('hy-active', !!mode);
      details.visible = false;
      model.group.visible = true;
      labels.replaceChildren();
      svg.replaceChildren();
      home.hidden = true;
      if (!mode) return;
      change();
      model.group.visible = !details.visible;
      reset();
    };
  };
  const startMotion = (
    pose: (s: string, tilted: boolean) => ReturnType<typeof shotFrame>,
    draw: () => void,
    change: (rows?: string) => void,
    arrange?: (gap: number) => void,
  ): ReturnType<Guide> => {
    const motion = hallMotion(args, details, arrange);
    let fade = 1,
      priorAlpha = -1;
    const via = (a: string, b: string) => {
      const pair = [a, b];
      if (pair.some((s) => s === 'compare' || s === 'tops') && pair.some((s) => s === 'base' || viewKey(s) === '俯视'))
        return shot('frontage');
      if (pair.some((s) => viewKey(s) === '侧看') && pair.some((s) => s === 'lean' || s === 'ceiling'))
        return shot('locate');
    };
    const shot = (s: string) => pose(s, angles.has(viewKey(s)));
    function move(now = false, next?: string, weight = 0, previous = mode) {
      const { w, h } = area();
      if (!mode || w < 10 || h < 10) return;
      size = w + ':' + h;
      fade = 1 - THREE.MathUtils.smoothstep(weight, 0.055, 0.33);
      motion.move(shot(mode), now, next ? shot(next) : undefined, weight, via(mode, next ?? previous));
      const key = viewKey(mode);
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
      const key = [l, t, w, h, ...camera.matrixWorld.elements, ...camera.projectionMatrix.elements]
        .map((n) => n.toFixed(6))
        .join();
      if (key === last) return;
      last = key;
      art.classList.toggle('mini', mini);
      markup = '';
      index = 0;
      draw();
      const focused =
        document.activeElement?.matches(':focus-visible') && (document.activeElement as SVGElement).dataset.pin;
      svg.innerHTML = markup;
      if (focused)
        svg.querySelector<SVGElement>('[data-pin="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
    });
    return (next, opts = {}) => {
      if (!next) return;
      if (opts.next !== undefined && mode === next) {
        move(false, opts.next, opts.weight);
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
      change(opts.rows);
      if (opts.now) spot.tick(true);
      move(opts.now, opts.next, opts.weight, previous);
    };
  };
  return {
    onPick,
    shotFrame,
    startMotion,
    seat: () => seat,
    pt,
    details,
    model,
    spot,
    area,
    frame,
    project,
    add,
    line,
    dot,
    tag,
    mark,
    start,
    mode: () => mode,
  };
}
