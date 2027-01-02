import * as THREE from 'three';
import type { createStage } from '../stage';
import type { BuiltModel } from './kit';

export type CutAxis = 'x' | 'z' | 'y';

// 断面填一种浅而平的颜色，不受光，像建筑剖面图：哪里切开了一眼看得出，和后面深色的梁架分得清
const FACE = new THREE.Color(0xeadfc6).toArray().map((c) => c.toFixed(6)).join(', ');
/** 材质是双面的、但本身是厚的：墙、栱眼壁、佛坛，切开也填断面 */
const THICK = ['qiang', 'gongyan', 'fotan'];
/**
 * 剖开时的着色：背面（看到构件里面）填断面色；正面暗处按倍数提亮（平加会把斜撑和板壁冲成一片），屋顶底下的梁架才看得清，亮处不动。
 * 断面填在构件的背面上，常和旁边构件的正面正好重合（佛坛的底和地面、台基的底和院子），谁在前全看舍入，断面会碎成一条条：
 * 背面往镜头这边让 4 毫米，断面就总在前面。
 * solid 为假的是本来就两面都看得见的薄片（瓦面、望板、槅扇），背面仍是它自己的颜色
 */
const paint = (solid: boolean, { near, far }: THREE.PerspectiveCamera, section?: { value: number }, single = false): THREE.Material['onBeforeCompile'] => (shader) => {
  const perMetre = ((far * near) / (far - near)).toExponential(6);
  // 在顶点里按面的朝向挪深度，不在片元里写 gl_FragDepth：那样每个像素只剩一个深度，椽子、格扇的边全是锯齿
  if (solid)
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    if (dot(transformedNormal, mvPosition.xyz) > 0.0) gl_Position.z -= 0.008 * ${perMetre} / gl_Position.w + 3e-7 * gl_Position.w;`);
  if (section) {
    shader.uniforms.sectionMix = section;
    shader.fragmentShader = 'uniform float sectionMix;\n' + shader.fragmentShader;
  }
  shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', `
    ${section && single ? 'if (sectionMix == 0.0 && !gl_FrontFacing) discard;' : ''}
    ${section ? 'vec3 outsideColor = gl_FragColor.rgb;' : ''}
    if (${solid ? '!gl_FrontFacing' : 'false'}) gl_FragColor.rgb = vec3(${FACE}) + totalEmissiveRadiance * 0.2;
    else {
      float cutDim = 1.0 - smoothstep(0.02, 0.2, dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
      gl_FragColor.rgb = gl_FragColor.rgb * (1.0 + 1.5 * cutDim) + diffuseColor.rgb * 0.06 * cutDim;
    }
    ${section ? 'gl_FragColor.rgb = mix(outsideColor, gl_FragColor.rgb, sectionMix);' : ''}
    #include <colorspace_fragment>
  `);
};

/** frameSkip：取景时不算进去的构件（圣母殿殿前的飞梁，算进去殿就缩得很小），剖切面位置仍按整座算 */
export function createCut({ camera, renderer, scene, recompile }: ReturnType<typeof createStage>, model: BuiltModel, reducedMotion: boolean, frameSkip: string[] = [], tower = false, continuous = false) {
  const plane = new THREE.Plane();
  // 唐殿滚动讲解贯穿完整外观和横剖。移到殿外时停用断面着色，保留已编译的剖切程序。
  const section = { value: 0 };
  // 木塔导读始终使用同一组裁剪面，不在横、纵剖切换时反复重编译材质。
  const ceiling = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e4);
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e4);
  const planes = tower ? [plane, ceiling, floor] : [plane];
  const bounds = new THREE.Box3();
  let axis: CutAxis | null = null;
  let k = 0.5;
  let restoreMaterials: (() => void) | undefined;

  // 木塔按层分网格。整件都在剖面外的，颜色和投影两遍都不用送进显卡。
  // 只在绘制期间排除，取景、标注和下一次反向剖切仍能看见完整的模型。
  if (tower) {
    const before = scene.onBeforeRender;
    const after = scene.onAfterRender;
    const skipped: THREE.Mesh[] = [];
    const box = new THREE.Box3();
    scene.onBeforeRender = function (...args) {
      // Three 已更新世界矩阵，updateBounds 已为网格和成组的椽计算外框。
      if (axis === 'z') for (const mesh of model.meshes) {
        if (!mesh.visible || !mesh.parent?.visible) continue;
        const local = mesh instanceof THREE.InstancedMesh ? mesh.boundingBox : mesh.geometry.boundingBox;
        if (!local) continue;
        box.copy(local).applyMatrix4(mesh.matrixWorld);
        if (box.min.z > plane.constant + 0.001 || box.min.y > ceiling.constant + 0.001 || box.max.y < -floor.constant - 0.001) {
          mesh.visible = false;
          skipped.push(mesh);
        }
      }
      before.apply(this, args);
    };
    scene.onAfterRender = function (...args) {
      for (const mesh of skipped) mesh.visible = true;
      skipped.length = 0;
      after.apply(this, args);
    };
  }

  let guide: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial> | undefined;
  let fadeTimer = 0;
  let fadeFrame = 0;
  const opacity = 0.28;

  const coordinate = (dir: CutAxis, value: number) => THREE.MathUtils.lerp(bounds.min[dir], bounds.max[dir], value);

  function updatePlane() {
    if (!axis) return;
    // 从正轴看进去，裁掉靠镜头的半边。
    plane.normal.set(0, 0, 0)[axis] = -1;
    plane.constant = coordinate(axis, k);
    if (!guide?.visible) return;

    const { min, max } = bounds;
    const a = axis === 'x' ? 'z' : 'x';
    const b = axis === 'y' ? 'z' : 'y';
    const corner = new THREE.Vector3();
    corner[axis] = plane.constant;
    const points = guide.geometry.getAttribute('position');
    for (let i = 0; i < 4; i++) {
      corner[a] = i === 1 || i === 2 ? max[a] : min[a];
      corner[b] = i >= 2 ? max[b] : min[b];
      points.setXYZ(i, corner.x, corner.y, corner.z);
    }
    points.needsUpdate = true;
  }

  function updateBounds() {
    if (!axis) return;
    bounds.setFromObject(model.group);
    updatePlane();
  }

  function stopFade() {
    clearTimeout(fadeTimer);
    cancelAnimationFrame(fadeFrame);
  }

  function set(next: CutAxis | null, position: number) {
    k = position;
    section.value = next ? THREE.MathUtils.smoothstep(1 - k, 0, .18) : 0;
    if (axis === next) {
      updatePlane();
      return;
    }
    axis = next;
    stopFade();
    if (guide) guide.visible = false;
    if (!axis) {
      if (continuous && restoreMaterials) {
        plane.constant = bounds.max.x + 1;
        return;
      }
      restoreMaterials?.();
      restoreMaterials = undefined;
      renderer.localClippingEnabled = false;
      return;
    }
    if (!restoreMaterials) {
      // 两套材质都挂同一张剖切面，切换依据颜色和高亮时自然沿用。
      const materials = new Map<THREE.Material, { solid: boolean; upper: boolean }>();
      for (const m of model.meshes) {
        const thin = m.userData.material.side === THREE.DoubleSide;
        const thick = THICK.includes(m.userData.part);
        const solid = !thin || thick;
        const upper = thin && thick;
        for (const mat of [m.userData.material, m.userData.basisMaterial]) materials.set(mat, { solid, upper });
      }
      const restore = Array.from(materials, ([mat, { solid, upper }]) => {
        const { side, clippingPlanes, clipShadows, onBeforeCompile, customProgramCacheKey, polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = mat;
        // 接着材质原有的补丁（屋面、木构质感 weathering.ts）再填断面，不把它冲掉
        const both: THREE.Material['onBeforeCompile'] = (sh, r) => {
          onBeforeCompile.call(mat, sh, r);
          paint(solid, camera, continuous ? section : undefined, side === THREE.FrontSide)(sh, r);
        };
        const key = () => `${customProgramCacheKey.call(mat)}|cut${solid ? 1 : 0}${continuous ? 'guide' + side : ''}`;
        Object.assign(mat, { side: THREE.DoubleSide, clippingPlanes: planes, clipShadows: true, onBeforeCompile: both, customProgramCacheKey: key, needsUpdate: true });
        // 平剖往下看，红墙的底面和下面砖脚的顶面重合，两边抢着显示成断续的细线：让墙身靠前一点（砖脚是单面材质）
        if (upper) Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 });
        return () => Object.assign(mat, { side, clippingPlanes, clipShadows, onBeforeCompile, customProgramCacheKey, polygonOffset, polygonOffsetFactor, polygonOffsetUnits, needsUpdate: true });
      });
      restoreMaterials = () => restore.forEach((undo) => undo());
      renderer.localClippingEnabled = true;
      void recompile();
    }
    updateBounds();
  }

  /** seen：只框现在显示着的（讲解里藏了台基、屋面，剩下的骨架就凑近些看） */
  function frameBox(seen = false) {
    if (!frameSkip.length && !seen) return bounds;
    const box = new THREE.Box3();
    model.group.updateWorldMatrix(true, true);
    model.group[seen ? 'traverseVisible' : 'traverse']((o) => {
      if ((o as THREE.Mesh).isMesh && !frameSkip.includes(o.userData.part)) box.expandByObject(o);
    });
    return box.isEmpty() ? bounds : box;
  }

  /**
   * room：画面上下被按钮压着的那两截，占画面高的比例；剖面夹在中间，不够才缩小或挪开。
   * tilt：平剖时镜头从正上方往殿前、往右歪多少度（建筑页的讲解用），柱子立起来看；0 是正对着往下看
   */
  function pose(axis: CutAxis, room: { top: number; bottom: number; fill?: number } = { top: 0, bottom: 0 }, tilt = 0) {
    const fb = frameBox(tilt > 0);
    const t = fb.getCenter(new THREE.Vector3());
    t[axis] = plane.constant;
    const size = fb.getSize(new THREE.Vector3());
    const fov = 40;
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const width = axis === 'x' ? size.z : size.x;
    const height = axis === 'y' ? size.z : size.y;
    // 画布已经为右侧面板留出一列。按剖切面本身的距离取景，高度约占七成；画布窄时先保证宽度放得下。
    const span = Math.max(height / Math.min(room.fill ?? 0.7, 1 - room.top - room.bottom), width / (camera.aspect * 0.9));
    const distance = span / (2 * halfHeight);
    const gap = (1 - height / span) / 2;
    // 正数是剖面往画面上方挪：镜头往下（平剖时往殿前）移
    const lift = (Math.max(0, room.bottom - gap) - Math.max(0, room.top - gap)) * span;
    if (axis === 'y') t.z += lift;
    else t.y -= lift;
    // 剖面前面的都裁掉了，镜头离剖面总是一样远：切在哪里，剖面都一样大
    const p = t.clone();
    if (axis === 'y' && tilt) {
      const a = THREE.MathUtils.degToRad(tilt);
      p.add(new THREE.Vector3(Math.sin(a) * 0.42, Math.cos(a), Math.sin(a) * 0.91).multiplyScalar(distance));
    } else p[axis] += distance;
    return { p, t, fov };
  }

  /** 一选这种剖法先切在哪（0–1）：横剖在正中，纵剖在屋脊下，平剖在首层柱身（离柱脚 1.8 米）。不按总长取中：有月台、飞梁的会偏到殿外 */
  function home(axis: CutAxis) {
    const all = new THREE.Box3().setFromObject(model.group);
    const part = new THREE.Box3().setFromObject(model.layers[axis === 'y' ? '柱' : '屋面']);
    const at = axis === 'y' ? part.min.y + 1.8 : (part.min[axis] + part.max[axis]) / 2;
    return THREE.MathUtils.clamp((at - all.min[axis]) / (all.max[axis] - all.min[axis]), 0, 1);
  }

  function showGuide() {
    if (!axis) return;
    stopFade();
    if (!guide) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
      const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      guide = new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
      guide.frustumCulled = false;
      scene.add(guide);
    }
    guide.visible = true;
    guide.material.opacity = opacity;
    updatePlane();
  }

  function releaseGuide() {
    if (!guide?.visible) return;
    stopFade();
    fadeTimer = window.setTimeout(() => {
      const line = guide!;
      if (reducedMotion) {
        line.visible = false;
        return;
      }
      const start = performance.now();
      const fade = (now: number) => {
        const amount = Math.min(1, (now - start) / 250);
        line.material.opacity = opacity * (1 - amount);
        if (amount < 1) fadeFrame = requestAnimationFrame(fade);
        else line.visible = false;
      };
      fadeFrame = requestAnimationFrame(fade);
    }, 1000);
  }

  return {
    prepareBounds() {
      if (bounds.isEmpty()) bounds.setFromObject(model.group);
    },
    coordinate,
    get axis() { return axis; },
    /** 剖切面在哪（沿剖切方向的世界坐标） */
    get at() { return plane.constant; },
    set, pose, home, updateBounds, showGuide, releaseGuide,
    slice(limits: THREE.Vector3) {
      plane.constant = limits.x;
      ceiling.constant = limits.y;
      floor.constant = -limits.z;
    },
    contains: (p: THREE.Vector3) => !axis || planes.every(pl => pl.distanceToPoint(p) >= 0),
    /** 点离剖面多远（在留下的那一侧为正） */
    depth: (p: THREE.Vector3) => plane.distanceToPoint(p),
  };
}
