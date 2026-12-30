import * as THREE from 'three';
import type { DetailGuide } from './viewer';
import './huayan.css';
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
  art.append(svg, labels, home);
  const select = (mode: string) => parent.postMessage({ type: 'jc-select', action: mode }, location.origin);
  const details = new THREE.Group();
  stage.scene.add(details);
  details.visible = false;
  let mode = '',
    last = '',
    size = '',
    epsilon = 0;
  const homePos = new V();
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
  const frame = (target: THREE.Vector3, dir: THREE.Vector3, width: number, height: number, fov = 22) => {
    const { w, h } = area();
    const radius = Math.max((width * h) / Math.max(w, 1), height) / (2 * Math.tan((fov * Math.PI) / 360));
    controls.maxDistance = Math.max(controls.maxDistance, radius * 1.03);
    place(target.clone().addScaledVector(dir.normalize(), radius), target, fov);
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
    const { offsetWidth: b, offsetHeight: a } = el;
    const x = Math.max(l + b / 2 + 4, Math.min(l + w - b / 2 - 4, xy[0]));
    const y = Math.max(t + a / 2 + 5, Math.min(t + h - a / 2 - 3, xy[1]));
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
  return { onPick, pt, details, model, spot, area, frame, project, add, line, dot, tag, mark, start, mode: () => mode };
}
