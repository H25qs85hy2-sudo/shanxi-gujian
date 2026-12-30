import { Vector3 } from 'three';
import type { createStage } from '../stage';
import type { createSpotlight } from '../model/spotlight';
import { octagon } from '../model/guides';
import { PZ, TIERS, SIZES, FLOOR, FUJIE, INNER, apo } from './params';
import './tower-guide.css';

export function towerGuide(wrap: HTMLElement, stage: ReturnType<typeof createStage>, spot: ReturnType<typeof createSpotlight>) {
  const box = document.createElement('div');
  box.className = 'mt-labels';
  wrap.append(box);
  const H = SIZES.plat[2];
  const nums = '一二三四五';
  const rings = ['neizhu', 'zhu', 'fjz'];
  box.innerHTML = '<svg class="mt-outline"><path/></svg>';
  const contour = box.querySelector('path')!;
  let shape: number[][] = [];
  const list = Array.from({ length: 12 }, (_, i) => {
    const col = i >= 9;
    const n = col ? i - 9 : Math.floor(i / 2);
    const dark = !col && !!(i % 2);
    const sign = dark || i === 10 ? 1 : -1;
    const key = col ? rings[n] : String(i + 1);
    const name = col ? ['里圈柱', '外圈柱', '副阶柱'][n] : (dark ? '暗层' : '明层') + ' · ' + nums[n];
    const t = TIERS[n];
    const side = [INNER[0].foot, TIERS[0].foot, FUJIE.foot][n];
    const pt = col
      ? new Vector3((sign * side) / 2, H + FUJIE.top * 0.45, (n === 2 ? 1 : -1) * apo(side))
      : new Vector3(sign * apo(t.foot) * 0.76, H + (dark ? t.top + FLOOR[n + 1] : t.top + t.y) / 2, 0);
    const el = document.createElement('div');
    el.className = 'mt-tag' + (dark ? ' dark' : '');
    el.innerHTML = `<svg aria-hidden="true"><path/><path/><circle r="3"/></svg><button type="button">${name}</button>`;
    const btn = el.querySelector('button')!;
    btn.onclick = () => parent.postMessage({ type: 'tower-pick', key }, location.origin);
    box.append(el);
    const paths = el.querySelectorAll('path'),
      dot = el.querySelector('circle')!;
    return { el, btn, paths, dot, pt, sign, key, col, n, dark };
  });
  let visible: typeof list = [],
    outside = false;
  const pos = new Vector3();
  let last = '';
  stage.beforeRender.push(() => {
    if (!visible.length) return;
    const w = wrap.clientWidth,
      h = wrap.clientHeight;
    const { left, right, top, bottom } = stage.inset;
    const sig = [
      w,
      h,
      left,
      right,
      top,
      bottom,
      ...stage.camera.matrixWorld.elements,
      ...stage.camera.projectionMatrix.elements,
    ].join();
    if (sig === last) return;
    last = sig;
    const mid = (w + left - right) / 2,
      half = (w - left - right) / 2,
      ht = h - bottom - top;
    const small = half < 235 || ht < 420;
    box.classList.toggle('small', small);
    const prev = [h - bottom - 10, h - bottom - 10];
    if (shape.length) {
      contour.setAttribute(
        'd',
        'M' +
          shape
            .map((pt) => {
              pos.fromArray(pt).project(stage.camera);
              return ((1 + pos.x) * w) / 2 + ',' + ((1 - pos.y) * h) / 2;
            })
            .join('L') +
          'Z',
      );
    }
    for (const { el, btn, paths, dot, pt, sign, col, n, dark } of visible) {
      pos.copy(pt);
      if (!col && outside) {
        pos.z = apo(TIERS[n].foot);
        if (dark) pos.y = H + PZ[n].top;
        if (!n && !dark) pos.y = H + FUJIE.top / 2;
      }
      pos.project(stage.camera);
      const x = ((1 + pos.x) * w) / 2,
        y = ((1 - pos.y) * h) / 2;
      el.hidden = pos.z > 1 || y < top || y > h - bottom || x < left || x > w - right;
      if (el.hidden) continue;
      const a = mid + sign * Math.min(half - (small ? 38 : 52), Math.max(122, ht * (col ? 0.46 : 0.32) + (small ? 36 : 20)));
      const idx = sign > 0 ? 1 : 0;
      const b = col ? top + ht * [0.29, 0.38, 0.76][n] : Math.max(top + 20, Math.min(y, prev[idx] - (small ? 18 : 22)));
      prev[idx] = b - (small ? 12 : 15);
      btn.style.left = a + 'px';
      btn.style.top = b + 'px';
      const d = `M${a} ${b} H${a + (x - a) * 0.55} L${x} ${y}`;
      paths.forEach((p) => p.setAttribute('d', d));
      dot.setAttribute('cx', String(x));
      dot.setAttribute('cy', String(y));
    }
  });
  return (s: { topic?: string; level?: string; ring?: string; outside?: string }) => {
    if (s.topic === 'columns' && !rings.includes(s.ring ?? '')) return;
    if (s.topic === 'levels' && !/^[1-9]$/.test(s.level ?? '')) return;
    const col = s.topic === 'columns',
      on = col || s.topic === 'levels';
    outside = s.outside === '1';
    box.hidden = !on;
    wrap.classList.toggle('mt-focus', on);
    last = '';
    visible = list.filter((v) => on && v.col === col);
    for (const v of list) {
      v.el.hidden = true;
      v.btn.setAttribute('aria-pressed', String(v.key === (col ? s.ring : s.level)));
    }
    shape = col ? octagon(H + 0.14, [INNER[0].foot, TIERS[0].foot, FUJIE.foot][rings.indexOf(s.ring!)]) : [];
    if (!col) contour.removeAttribute('d');
    if (on)
      spot.set((m) =>
        col ? Number(m.userData.tier === 1 && m.userData.part === s.ring) : Number(m.userData.tier === Number(s.level)),
      );
  };
}
