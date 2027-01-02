import { DirectionalLight, type Object3D, Vector3, Mesh, CustomBlending, ConstantAlphaFactor, OneMinusConstantAlphaFactor, MathUtils, type Material } from 'three';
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
  box.innerHTML = '<svg aria-hidden="true" class="mt-outline"><path/><path class="mt-reference"/></svg>';
  const [contour, reference] = box.querySelectorAll('path');
  let second: number[][] = [];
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
    overview = false, outside = false;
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
    const ceiling = top + (w < 495 ? 17 : 82);
    const base = h - bottom - (w < 495 ? 74 : overview ? 94 : small ? 52 : 58);
    const prev = [base + (small ? 18 : 22), base + (small ? 18 : 22)];
    if (shape.length) {
      const project = (points: number[][]) => 'M' + points.map(pt => {
        pos.fromArray(pt).project(stage.camera);
        return ((1 + pos.x) * w) / 2 + ',' + ((1 - pos.y) * h) / 2;
      }).join('L') + 'Z';
      contour.setAttribute('d', project(shape));
      reference.setAttribute('d', project(second));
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
      const spread = !col && (overview || outside) && ht < 490;
      el.hidden = pos.z > 1 || y < top || y > h - bottom || x < left || x > w - right
        || (!spread && !col && (y < ceiling || y > base + (small ? 34 : 22)) && btn.ariaPressed !== 'true');
      if (el.hidden) continue;
      const a = mid + sign * Math.min(half - (small ? 38 : 52), Math.max(122, ht * (col ? 0.46 : overview || outside ? 0.32 : 0.44) + (small ? 36 : 20)));
      const idx = sign > 0 ? 1 : 0;
      const b = col ? Math.max(ceiling, Math.min(base, top + ht * [0.29, 0.38, 0.76][n]))
        : spread ? base - (base - ceiling) * (n + (dark ? .5 : 0)) / 4
        : Math.max(ceiling, Math.min(y, prev[idx] - (small ? 18 : 22)));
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
      let partial = 0;
      layers.forEach((set,i) => {
        current[i] = MathUtils.lerp(initial[i],goal[i],progress);
        const order = i / (LAYERS.length - 1);
        const value = MathUtils.smoothstep(current[i], .04 + .42 * order, .54 + .42 * order);
        partial = Math.max(partial, 4 * value * (1 - value));
        set(value);
      });
      if (sun) sun.shadow.intensity = shadow * (1 - .8 * partial);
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
    if (s.topic === 'foot') {
      limits.x = extent;
      span = Math.max(all * .61, extent / (1.26 * stage.camera.aspect));
      target.y = all * .273;
      dir.set(.29, -.295, 1);
    } else if (s.topic === 'levels' && s.outside !== '1') {
      // 始终留出前后两层作参照；相邻明暗层用同一焦距，只移动视点。
      const index = MathUtils.clamp(Number(s.level || 1) - 1, 0, 8);
      const y = list[index].pt.y;
      span = Math.max(all * (narrow ? .66 : .55), extent / (1.08 * stage.camera.aspect));
      // 首层与第一暗层也要分开取景，短屏下适当提升选中楼层。
      const start = span * (narrow ? .35 : .40);
      target.y = Math.max(y, start + (y - list[0].pt.y) * .40);
      target.y = Math.min(target.y, all - span * .25);
    } else if (s.topic === 'bracing') {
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
      const ring = Math.max(0, rings.indexOf(s.ring!));
      dir.set([.16,.24,.38][ring], [1.72,1.18,.82][ring], .83);
      const breadth = extent * [.77,.91,1][ring];
      span = Math.max(breadth * (narrow ? 1.17 : 1.04), breadth * 1.28 / stage.camera.aspect);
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
    overview = s.topic === 'intro';
    wrap.classList.toggle('mt-overview',overview);
    const col = s.topic === 'columns',
      on = col || s.topic === 'levels' || overview;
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
    // 保留相邻八角柱圈作定位参照，让内外两槽的边界可以同时辨认。
    second = col ? octagon(H + .14, s.ring === 'zhu' ? INNER[0].foot : TIERS[0].foot) : [];
    if (!col) {
      contour.removeAttribute('d');
      reference.removeAttribute('d');
    }
    spot.set(focus(s));
  }
  // 先计算两端的强调对象。剖切从一层走到下一层时，木色与素色也按同一权重交接。
  function focus(s: Reading) {
    const level = Number(s.level), brace = Number(s.brace);
    switch (s.topic) {
      case 'bracing': return (m: Object3D) => Number(m.userData.part === 'xiecheng' && m.userData.tier === brace);
      case 'columns': return (m: Object3D) => Number(m.userData.tier === 1 && m.userData.part === s.ring);
      case 'levels': return (m: Object3D) => Number(m.userData.tier === level);
      case 'stack': return (m: Object3D) => Number(m.parent === model.layers['柱']);
      default: return null;
    }
  }
  const sun = stage.scene.children.find((o): o is DirectionalLight => o instanceof DirectionalLight && o.castShadow);
  const shadow = sun?.shadow.intensity ?? 1;
  function light(a: Reading, b: Reading, weight: number) {
    const from = focus(a), to = focus(b);
    spot.set(from || to ? m => MathUtils.lerp(from?.(m) ?? 1, to?.(m) ?? 1, weight) : null,
      0, MathUtils.lerp(Number(!!from), Number(!!to), weight));
    spot.tick(true);
  }
  return {select,shot,mix,light};
}
