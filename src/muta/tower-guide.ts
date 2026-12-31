import { Vector3, Mesh, CustomBlending, ConstantAlphaFactor, OneMinusConstantAlphaFactor, MathUtils, type Material } from 'three';
import { LAYERS, type BuiltModel } from '../model/kit';
import type { createStage } from '../stage';
import type { createSpotlight } from '../model/spotlight';
import { octagon } from '../model/guides';
import { TOTAL, PZ, TIERS, SIZES, FLOOR, FUJIE, INNER, apo } from './params';
import './tower-guide.css';

export function towerGuide(wrap: HTMLElement, stage: ReturnType<typeof createStage>, spot: ReturnType<typeof createSpotlight>, model: BuiltModel) {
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
  type Reading = { topic?: string; level?: string; ring?: string; outside?: string; brace?: string; hide?: string[] };
  // x、y、z 依次记录正面剖切的深度、上边界和下边界。取景取自同一套实测参数。
  // 每层只收集一次材质。随滚动反向恢复，完整显示时归还原有材质设置。
  const layers = LAYERS.map(key => {
    const group = model.layers[key];
    const materials = new Set<Material>();
    group.traverse(o => {
      if (o instanceof Mesh) for (const m of [o.material].flat()) if (!m.transparent) materials.add(m);
    });
    const mats = Array.from(materials, m => {
      const {blending,blendSrc,blendDst,blendAlpha} = m;
      return {m,restore: () => Object.assign(m,{blending,blendSrc,blendDst,blendAlpha})};
    });
    const order = group.renderOrder;
    let mixing = false;
    let current = 1;
    return (alpha: number) => {
      if (alpha === current) return;
      current = alpha;
      const blend = alpha > 0 && alpha < 1;
      group.visible = alpha > 0;
      group.renderOrder = blend ? 20 : order;
      if (blend || mixing) for (const {m,restore} of mats) {
        if (blend) {
          m.blending = CustomBlending;
          m.blendSrc = ConstantAlphaFactor;
          m.blendDst = OneMinusConstantAlphaFactor;
          m.blendAlpha = alpha ** 2;
        } else restore();
      }
      mixing = blend;
    };
  });
  const weights = (s: Reading) => LAYERS.map(key => {
    if (s.topic === 'columns' && ['屋面','椽','槫','梁架','铺作'].includes(key)) return 0;
    return s.hide?.includes(key) ? 0 : 1;
  });
  const current = layers.map(() => 1);
  function mix(a: Reading,b: Reading | undefined,weight: number) {
    const start = weights(a);
    const end = b ? weights(b) : start;
    const goal = start.map((alpha,i)=>MathUtils.lerp(alpha,end[i],weight));
    const initial = [...current];
    return (progress:number) => {
      layers.forEach((set,i) => {
        current[i] = MathUtils.lerp(initial[i],goal[i],progress);
        set(MathUtils.smoothstep(current[i],.09,.92));
      });
    };
  }
  function shot(s: Reading) {
    const h = wrap.clientHeight - stage.inset.top - stage.inset.bottom;
    const narrow = h < 420;
    const all = H + TOTAL;
    const extent = SIZES.plat[0];
    const limits = new Vector3(0, all * 1.02, -H);
    const target = new Vector3(0, all * (narrow ? .57 : .51), 0);
    let dir = new Vector3(0,0,1);
    let span = Math.max(all / (narrow ? .75 : .835), extent / (.8 * stage.camera.aspect));
    if (s.topic === 'bracing') {
      const n = ['2','4','6','8'].indexOf(s.brace ?? '');
      const i = n < 0 ? 0 : n;
      const base = H + TIERS[i].top;
      const head = H + PZ[i].top;
      limits.set(extent * .54, head + (H + FLOOR[i+1] - head) * .22, base);
      dir.set(.38,.74,.91);
      const across = 2 * apo(PZ[i].foot);
      span = Math.max(across * (narrow ? 1.32 : 1.17), across * 1.36 / stage.camera.aspect);
      target.y = (base + head) / 2 + span * (narrow ? .053 : 0);
    } else if (s.topic === 'columns') {
      const height = H + FUJIE.top * .74;
      limits.set(extent * .54,height,-H);
      dir.set(.38,.73,.83);
      span = Math.max(extent * (narrow ? 1.15 : 1.04), extent * 1.28 / stage.camera.aspect);
      target.y = H + span * (narrow ? .08 : .018);
    } else if (s.topic === 'height' || s.outside === '1') {
      limits.x = extent;
      dir.y = -.135;
      span *= 1.06;
      if (s.topic === 'height' && narrow) target.y -= all * .045;
    } else if (s.topic === 'stack') {
      const high = H + TIERS[4].top;
      target.y = high * (narrow ? .575 : .52);
      span = Math.max(high / (narrow ? .75 : .835), extent / (.8 * stage.camera.aspect));
    }
    const fov = 40;
    return {p:dir.setLength(span / (2 * Math.tan(fov * Math.PI / 360))).add(target),t:target,fov,limits};
  }
  function select(s: Reading) {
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
    if (s.topic === 'bracing') {
      spot.set(m => Number(m.userData.part === 'xiecheng' && m.userData.tier === Number(s.brace)));
    } else if (on)
      spot.set((m) =>
        col ? Number(m.userData.tier === 1 && m.userData.part === s.ring) : Number(m.userData.tier === Number(s.level)),
      );
  }
  return {select,shot,mix};
}
