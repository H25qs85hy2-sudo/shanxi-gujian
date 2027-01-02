// 讲到哪里，哪里保持本来的颜色和纹理，其余褪成素坯、只留明暗。
// 不给被讲的构件罩颜色（木头、瓦的本色和纹理就看不见了），也不单纯压暗其余的（殿内、檐下会黑成一片）。
import * as THREE from 'three';
import type { BuiltModel } from './kit';

/** 素坯的颜色：像没上色的泥坯，原来深的地方仍深一点，认得出构件 */
const CLAY = 'vec3(0.56, 0.535, 0.485) * (0.55 + 0.8 * spotL)';

/**
 * 被讲的部分像有盏灯照着：深的木头提亮些（不然比素坯还暗，显不出来），浅的几乎不动，颜色不变。
 * 只有本来就灰、深浅又和素坯差不多的（石栏杆、佛坛、柱础）带一点灯光的暖色，否则混在素坯里认不出来。
 * 屋面不照：灰瓦本来就比素坯深，一眼认得出，照了反而不像瓦
 */
const LAMP = `
  vec3 litC = diffuseColor.rgb * (1.0 + lamp * mix(0.9, 0.05, smoothstep(0.03, 0.3, spotL)));
  float litL = dot(litC, vec3(0.2126, 0.7152, 0.0722));
  float hi = max(litC.r, max(litC.g, litC.b));
  float sat = (hi - min(litC.r, min(litC.g, litC.b))) / max(hi, 1e-4);
  float alike = (1.0 - smoothstep(0.2, 0.45, sat)) * (1.0 - smoothstep(0.35, 0.85, abs(log(max(litL, 1e-4) / dot(clay, vec3(0.2126, 0.7152, 0.0722))))));
  litC = mix(litC, vec3(1.75, 0.86, 0.36) * litL, 0.6 * lamp * alike);`;

export function createSpotlight(model: BuiltModel, still: boolean, unlit: (part: string) => boolean) {
  // 每个网格的材质是自己的一份（kit.ts），各带一个 0–1 的量：0 原样，1 完全退后
  const lamp = { value: 0 };
  const step = { value: 0 };
  const jumpWeight = { value: 1 };
  const off = { value: 0 };
  let lampTo = 0;
  const items = model.meshes.map((mesh) => {
    const uniform = { value: 0 };
    for (const mat of [mesh.userData.material, mesh.userData.basisMaterial] as (THREE.MeshStandardMaterial | undefined)[]) {
      if (!mat) continue;
      const byBasis = mat === mesh.userData.basisMaterial;
      const grouped = mesh.geometry.hasAttribute('jumpIndex') && !byBasis;
      const prev = mat.onBeforeCompile;
      const prevKey = mat.customProgramCacheKey.bind(mat);
      mat.onBeforeCompile = (shader, renderer) => {
        prev.call(mat, shader, renderer);
        shader.uniforms.recede = uniform;
        shader.uniforms.lamp = unlit(mesh.userData.part) ? off : lamp;
        // 南禅寺的华栱合并在一个网格里，按顶点跳号区分当前跳、上一跳和其他构件。
        if (grouped) {
          shader.uniforms.selectedJump = step;
          shader.uniforms.jumpWeight = jumpWeight;
          shader.vertexShader = 'attribute float jumpIndex; varying float vJump;\n' +
            shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvJump = jumpIndex;');
          shader.fragmentShader = 'varying float vJump; uniform float selectedJump, jumpWeight;\n' + shader.fragmentShader;
        }
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float recede;\nuniform float lamp;').replace(
          '#include <metalnessmap_fragment>',
          // 按依据上色时颜色就是内容：退后的只变淡，绿的还是绿的。褪成素坯会和“推测”的灰混在一起
          byBasis
            ? `#include <metalnessmap_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(0.8, 0.78, 0.73), 0.24), recede);`
            : `#include <metalnessmap_fragment>
          float spotL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          vec3 clay = ${CLAY};
          ${LAMP}
          float fade = recede;
          ${grouped ? `if (selectedJump > 0.5) {
            float lo = floor(selectedJump);
            float hi = ceil(selectedJump);
            float a = abs(vJump - lo) < 0.25 ? 0.0 : (vJump > 0.5 && vJump < lo ? 0.5 : 1.0);
            float b = abs(vJump - hi) < 0.25 ? 0.0 : (vJump > 0.5 && vJump < hi ? 0.5 : 1.0);
            fade += jumpWeight * (mix(a, b, fract(selectedJump)) - 1.0);
          }` : ''}
          diffuseColor.rgb = mix(litC, clay, fade);`,
        );
      };
      mat.customProgramCacheKey = () => `${prevKey()}|spot${grouped ? 'j' : ''}${byBasis ? 'b' : ''}`;
      mat.needsUpdate = true;
    }
    return { mesh, uniform, to: 0 };
  });
  let last = performance.now();
  let moving = false;
  return {
    /** 每个网格留几成（1 原样，0 完全退后）；null 全部原样 */
    set(level: ((mesh: THREE.Object3D) => number) | null, k = 0, strength = 1, jumpMix = 1) {
      jumpWeight.value = jumpMix;
      step.value = k;
      for (const it of items) it.to = level ? 1 - level(it.mesh) : 0;
      lampTo = level ? strength : 0;
      last = performance.now();
      moving = true;
    },
    tick(instant = false) {
      if (!moving) return;
      const now = performance.now();
      const k = instant || still ? 1 : 1 - Math.exp((-(now - last) / 1000) * 9);
      last = now;
      moving = lamp.value !== lampTo;
      lamp.value += (lampTo - lamp.value) * k;
      if (Math.abs(lampTo - lamp.value) < 0.004) lamp.value = lampTo;
      for (const { uniform: u, to } of items) {
        if (u.value === to) continue;
        u.value += (to - u.value) * k;
        if (Math.abs(to - u.value) < 0.004) u.value = to;
        else moving = true;
      }
    },
  };
}
