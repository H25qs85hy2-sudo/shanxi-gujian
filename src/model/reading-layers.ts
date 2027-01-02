import * as THREE from 'three';
import { type BuiltModel, type Layer } from './kit';

// 只在显隐变化的数帧内混合新增或退出的构件。复用同一个深度缓冲区和材质程序。
// 取景、点选、线稿始终按目标层计算，退出的构件只参与过渡帧的绘制。
export function fadeReadingLayers(model: BuiltModel, scene: THREE.Scene) {
  type Change = {
    start: number | null;
    from: number;
    to: number;
    value: number;
    order: number;
    mats: THREE.Material[];
    reset: () => void;
  };
  const changes = new Map<Layer, Change>();
  const before = scene.onBeforeRender,
    after = scene.onAfterRender;
  scene.onBeforeRender = function (...args) {
    before.call(this, ...args);
    const now = performance.now();
    for (const [key, change] of changes) {
      const group = model.layers[key];
      const u = change.start === null ? 0 : THREE.MathUtils.smoothstep(now - change.start, 0, 290);
      change.value = THREE.MathUtils.lerp(change.from, change.to, u);
      if (u === 1) {
        change.reset();
        changes.delete(key);
        continue;
      }
      group.visible = true;
      group.renderOrder = 20;
      for (const m of change.mats) m.blendAlpha = change.value ** 2;
    }
  };
  scene.onAfterRender = function (...args) {
    for (const [key, change] of changes) {
      model.layers[key].visible = !!change.to;
      model.layers[key].renderOrder = change.order;
    }
    after.call(this, ...args);
  };
  // 滚动直接给出当前透明度，停手时不再按时钟推进。点选从这一帧接续原有缓动。
  return (key: Layer, visible: boolean, alpha?: number) => {
    const group = model.layers[key];
    const last = changes.get(key);
    if (alpha === 0 || alpha === 1) {
      last?.reset();
      changes.delete(key);
      return;
    }
    if (last) {
      last.from = last.value = alpha ?? last.value;
      last.start = alpha === undefined ? performance.now() : null;
      last.to = Number(visible);
      return;
    }
    if (alpha === undefined && group.visible === visible) return;
    const originals = new Set<THREE.Material>();
    group.traverse((node) => {
      if (node instanceof THREE.Mesh) for (const m of [node.material].flat()) if (!m.transparent) originals.add(m);
    });
    const mats = [...originals];
    const restore = mats.map((m) => {
      const { blending, blendSrc, blendDst, blendAlpha } = m;
      m.blending = THREE.CustomBlending;
      m.blendSrc = THREE.ConstantAlphaFactor;
      m.blendDst = THREE.OneMinusConstantAlphaFactor;
      return () => Object.assign(m, { blending, blendSrc, blendDst, blendAlpha });
    });
    changes.set(key, {
      start: alpha === undefined ? performance.now() : null,
      from: alpha ?? Number(group.visible),
      value: alpha ?? Number(group.visible),
      to: Number(visible),
      order: group.renderOrder,
      mats,
      reset: () => restore.forEach((fn) => fn()),
    });
  };
}

// 由导读取景进度控制的整组显隐，正向与反向使用同一透明度。
export function fadeGroup(group: THREE.Group, foreground = false) {
  const mats = new Set<THREE.Material>();
  group.traverse(o => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) mats.add(m); });
  const original = [...mats].map(m => {
    const { blending, blendAlpha, blendSrc, blendDst } = m;
    return {m, restore: () => Object.assign(m,{blending,blendAlpha,blendSrc,blendDst})};
  });
  const order = group.renderOrder;
  let last = -1;
  return (alpha: number) => {
    if (last === alpha) return;
    const partial = alpha > 0 && alpha < 1;
    group.visible = alpha > 0;
    // 近景先写深度，防止正在淡出的梁架或同位置的整殿铺作把昂尾切碎。
    group.renderOrder = foreground ? -10 : partial ? 20 : order;
    if (partial || (last > 0 && last < 1)) for (const {m,restore} of original) {
      if (!partial) restore();
      else {
        m.blending = THREE.CustomBlending;
        m.blendSrc = THREE.ConstantAlphaFactor;
        m.blendDst = THREE.OneMinusConstantAlphaFactor;
        m.blendAlpha = alpha * alpha;
      }
    }
    last = alpha;
  };
}
