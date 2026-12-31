import * as THREE from 'three';
import { type BuiltModel, type Layer } from './kit';

// 只在显隐变化的数帧内混合新增或退出的构件。复用同一个深度缓冲区和材质程序。
// 取景、点选、线稿始终按目标层计算，退出的构件只参与过渡帧的绘制。
export function fadeReadingLayers(model: BuiltModel, scene: THREE.Scene) {
  type Change = {
    start: number;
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
      const u = THREE.MathUtils.smoothstep(now - change.start, 0, 290);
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
  return (key: Layer, visible: boolean) => {
    const group = model.layers[key];
    const last = changes.get(key);
    if (last) {
      last.from = last.value;
      last.start = performance.now();
      last.to = Number(visible);
      return;
    }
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
      start: performance.now(),
      from: Number(group.visible),
      value: Number(group.visible),
      to: Number(visible),
      order: group.renderOrder,
      mats,
      reset: () => restore.forEach((fn) => fn()),
    });
  };
}
