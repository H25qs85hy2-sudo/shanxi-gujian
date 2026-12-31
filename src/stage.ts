import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createScenery, skyTexture } from './scenery';
import { showNo3d } from './no3d';
import { runStepsSliced } from './model/kit';
import { chosen, currentTier, stepDown, TIER_SETTINGS, type Tier } from './quality';

/** 滚轮留给页面时，按住它再滚才缩放（写在操作提示里） */
export const ZOOM_KEY = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl';

/** 关了滚轮缩放以后，触控板捏合（浏览器里是按着 Ctrl 的滚轮）、按住 Ctrl 或 ⌘ 的滚轮仍能缩放 */
export function pinchZoom(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, controls: OrbitControls, after?: () => void) {
  const offset = new THREE.Vector3();
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (!controls.enabled) return;
      // 捏合一次只有几，鼠标滚轮一格有一百多：封个顶，一格约六分之一
      offset.copy(camera.position).sub(controls.target);
      const d = THREE.MathUtils.clamp(offset.length() * Math.exp(THREE.MathUtils.clamp(e.deltaY, -18, 18) * 0.01), controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(offset.setLength(d));
      after?.();
    },
    { passive: false },
  );
}

/** 嵌在长页面里的画面：滚轮、手指上下划留给页面翻页，不然停在画面上就走不动了；左右划转动，捏合、双指缩放 */
export function scrollThrough(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, controls: OrbitControls) {
  controls.enableZoom = false;
  canvas.style.touchAction = 'pan-y';
  pinchZoom(canvas, camera, controls);
  // enableZoom 滚轮和双指共用一个开关：手指按着的时候才打开。监听放在外层捕获，赶在轨道控制自己处理之前
  canvas.parentElement!.addEventListener('pointerdown', (e) => (controls.enableZoom = e.pointerType === 'touch'), true);
  for (const t of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(t, () => (controls.enableZoom = false));
}

/**
 * 基础三维舞台：渲染器、相机、灯光、地面、轨道控制。
 * 单位约定：1 = 1 米。
 */
export function createStage(canvas: HTMLCanvasElement, { museumOnly = false } = {}) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (error) {
    showNo3d(canvas);
    throw error;
  }
  // 查着色器有没有编译错要等显卡答话，每个程序停一两毫秒：只在开发和自动检查（冒烟测试）时查
  renderer.debug.checkShaderErrors = import.meta.env.DEV || navigator.webdriver;
  // 手机内存紧时浏览器会收走 WebGL，画面变空白；three.js 能在还回来时接着画，还没还之前说一声
  let clearLost = () => {};
  canvas.addEventListener('webglcontextlost', () => { clearLost = showNo3d(canvas, true); });
  canvas.addEventListener('webglcontextrestored', () => clearLost());
  // 画质分档（src/quality.ts）：像素密度、阴影贴图分辨率按档定
  let tier: Tier = currentTier();
  let shadowCap = Infinity;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, TIER_SETTINGS[tier].dpr));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // three 0.18x 起 PCFSoftShadowMap 已弃用，会报警告并自动退回这个
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  let exposure = 0.95;
  renderer.toneMappingExposure = exposure;

  const scene = new THREE.Scene();
  const sky = museumOnly ? null : skyTexture();
  scene.background = sky;
  scene.fog = new THREE.Fog(0xd5dcdc, 140, 420);

  // 用天空本身当环境光：背光面带一点天空的蓝，受光面由太阳照亮
  const pmrem = new THREE.PMREMGenerator(renderer);
  if (sky) scene.environment = pmrem.fromEquirectangular(sky).texture;
  scene.environmentIntensity = 1.0;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 600);
  camera.position.set(44, 14, 56);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 7.5, 0);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.minDistance = 14;
  controls.maxDistance = 150;

  // 上午的太阳，从左前方斜照过来，颜色偏暖
  const sun = new THREE.DirectionalLight(0xffe7c4, 3.4);
  sun.position.set(-34, 40, 44);
  sun.castShadow = true;

  // 地面的反光：太阳照在浅色的砖地上，会把檐下的斗拱从下往上照亮一些
  const hemi = new THREE.HemisphereLight(0xcfdcec, 0xd9c7a6, 0.9);
  scene.add(hemi);
  const bounce = new THREE.DirectionalLight(0xffe9cf, 0.7);
  bounce.position.set(10, -6, 40);
  scene.add(bounce);

  sun.shadow.mapSize.setScalar(TIER_SETTINGS[tier].shadow);
  sun.shadow.camera.left = -44;
  sun.shadow.camera.right = 44;
  sun.shadow.camera.top = 44;
  sun.shadow.camera.bottom = -44;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 150;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  scene.add(sun);

  const outdoors = museumOnly ? null : createScenery();
  const trees = outdoors?.trees ?? [];
  const hills = outdoors?.hills ?? [];
  if (outdoors) scene.add(outdoors.group);

  // ---------- 陈列模式的底（2026-12-13 样片）----------
  // 博物馆展台的样子：宣纸暖灰渐变的底、哑光的地、只留接触阴影，不要天、山、树、院子。默认藏着，切到“陈列”才换上
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xe9e0d1, roughness: 1, metalness: 0 });
  // 这么亮的面经色调映射会褪成偏蓝的灰白，改材质颜色收效很小，所以在映射之后、上雾之前校一道，画出来和宣纸页面的底色一样（238,231,221）。
  // 改了灯光、曝光要重新量；models.css、style.css 里等模型时的底也是这个颜色
  floorMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', 'gl_FragColor.rgb *= vec3(1.004, 0.983, 0.961);\n#include <fog_fragment>');
  };
  floorMat.customProgramCacheKey = () => 'museum-floor';
  const museumFloor = new THREE.Mesh(new THREE.CircleGeometry(160, 96), floorMat);
  museumFloor.rotation.x = -Math.PI / 2;
  museumFloor.position.y = -0.02;
  museumFloor.receiveShadow = true;
  museumFloor.visible = false;
  scene.add(museumFloor);
  const museumBg = (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#f3eee5');
    grad.addColorStop(0.55, '#ece4d7');
    grad.addColorStop(1, '#e4dacb');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  // 轮廓光：从背后斜上方打过来，勾出屋脊、檐口的边；平常是 0
  const rim = new THREE.DirectionalLight(0xfff3e2, 0);
  rim.position.set(36, 30, -52);
  scene.add(rim);

  /** 画布四边被压住的宽度（像素） */
  const inset = { left: 0, right: 0, top: 0, bottom: 0 };
  let running = true;
  const size = { w: 0, h: 0 };
  /** 画布换尺寸会把画面清空，所以留到下一帧画之前才换；停着不画的时候立刻换 */
  let resized = false;
  function fitCanvas() {
    resized = false;
    renderer.setSize(size.w, size.h, false);
  }
  function resize() {
    const { clientWidth, clientHeight } = canvas.parentElement ?? canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    if (clientWidth !== size.w || clientHeight !== size.h) {
      const first = !size.w;
      Object.assign(size, { w: clientWidth, h: clientHeight });
      if (first || !running) fitCanvas();
      else resized = true;
    }
    // 有一边被外面的页面压着（建筑页拆结构的讲解卡片）：相机按剩下的空处取景，画面仍铺满整块画布
    const w = clientWidth - inset.left - inset.right;
    const h = clientHeight - inset.top - inset.bottom;
    if (w > 80 && h > 80 && (w !== clientWidth || h !== clientHeight)) camera.setViewOffset(w, h, -inset.left, -inset.top, clientWidth, clientHeight);
    else {
      camera.clearViewOffset();
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
    }
  }
  window.addEventListener('resize', resize);
  // 容器本身变大变小（模型页拖分隔线、收起面板）时也要跟着改。这个回调在这一帧画完之后才来，当场换尺寸画面会闪白
  if (canvas.parentElement) new ResizeObserver(resize).observe(canvas.parentElement);
  resize();

  /** 每帧调用的额外动作（比如相机飞行动画） */
  const beforeRender: (() => void)[] = [];

  // ---------- 光线：上午（默认）、清晨、黄昏 ----------
  // 只是示意的光，方向不对应哪座殿的实际朝向；切换时约一秒半渐变过去。
  // 太阳离原点的距离保持不变（木塔等高建筑会把它挪远，见 viewer.ts 的 shadowSpan）
  type LightState = { dir: THREE.Vector3; sun: THREE.Color; sunI: number; sky: THREE.Color; ground: THREE.Color; hemiI: number; bounceI: number; exposure: number; env: number; bg: number; fog: THREE.Color; rimI: number; museum: boolean; hill: THREE.Color };
  const preset = (dir: [number, number, number], sunC: number, sunI: number, sky: number, ground: number, hemiI: number, bounceI: number, exposure: number, env: number, bg: number, fog: number, rimI = 0, museum = false, hill = 0xffffff): LightState => ({
    dir: new THREE.Vector3(...dir).normalize(), sun: new THREE.Color(sunC), sunI, sky: new THREE.Color(sky), ground: new THREE.Color(ground), hemiI, bounceI, exposure, env, bg, fog: new THREE.Color(fog), rimI, museum, hill: new THREE.Color(hill),
  });
  // 最后一个颜色染远山：山不受光，不跟着天色走就像贴上去的
  const LIGHTS = {
    morning: preset([-34, 40, 44], 0xffe7c4, 3.4, 0xcfdcec, 0xd9c7a6, 0.9, 0.7, 0.95, 1.0, 1.0, 0xd5dcdc),
    dawn: preset([-52, 14, 26], 0xffc58f, 3.0, 0xb7c3d8, 0xc9ad8c, 0.95, 0.5, 1.0, 0.95, 0.95, 0xe2d6c8, 0, false, 0xffe9d8),
    dusk: preset([50, 11, 30], 0xff9a5a, 2.8, 0x9aa3bd, 0xb8977a, 1.15, 0.5, 1.1, 1.0, 0.84, 0xd8b9a0, 0, false, 0xe8b8a0),
    // 陈列：柔和的主光（略高、偏正面，檐下不至于全黑）、暖白补光、背后轮廓光；环境光换成中性的“室内”反射
    museum: preset([-30, 46, 40], 0xfff0de, 2.5, 0xf4eee4, 0xcdbfa8, 1.15, 0.9, 1.0, 0.55, 1.0, 0xebe3d6, 1.3, true),
  };
  // 每种光配一张天：背景和环境光都换，第一次用到时才画
  const skies = new Map<string, { bg: THREE.Texture; env: THREE.Texture }>();
  if (sky) skies.set('morning', { bg: sky, env: scene.environment! });
  const skyOf = (name: keyof typeof LIGHTS) => {
    if (!skies.has(name) && name === 'museum') skies.set(name, { bg: museumBg, env: pmrem.fromScene(new RoomEnvironment(), 0.04).texture });
    if (!skies.has(name)) {
      const bg = skyTexture(name as Exclude<keyof typeof LIGHTS, 'museum'>);
      skies.set(name, { bg, env: pmrem.fromEquirectangular(bg).texture });
    }
    return skies.get(name)!;
  };
  const read = (): LightState => ({
    dir: sun.position.clone().normalize(), sun: sun.color.clone(), sunI: sun.intensity, sky: hemi.color.clone(), ground: hemi.groundColor.clone(), hemiI: hemi.intensity, bounceI: bounce.intensity,
    exposure, env: scene.environmentIntensity, bg: scene.backgroundIntensity, fog: (scene.fog as THREE.Fog).color.clone(),
    rimI: rim.intensity, museum: museumFloor.visible, hill: hills[0]?.color.clone() ?? new THREE.Color(),
  });
  // 雾的远近按普通大殿定（镜头离看的中心几十米）；镜头退得更远时（木塔拆开、看全塔）雾跟着往后推同样的距离，
  // 不然整座塔落进雾里只剩淡影（2026-12-15）
  const fogBase = { near: 140, far: 420 };
  beforeRender.push(() => {
    const fog = scene.fog as THREE.Fog;
    const off = Math.max(0, camera.position.distanceTo(controls.target) - 60);
    fog.near = fogBase.near + off;
    fog.far = fogBase.far + off;
    // 展台的地也跟着铺大：木塔拆开时镜头退到两百多米外，地还是半径 160 米就露出近处那条圆边，像个飘着的盘子
    museumFloor.scale.setScalar(1 + off / 60);
  });
  let fade: { from: LightState; to: LightState; t0: number; sky: { bg: THREE.Texture; env: THREE.Texture }; swapped: boolean } | null = null;
  beforeRender.push(() => {
    if (!fade) return;
    const k = Math.min(1, (performance.now() - fade.t0) / 1500);
    const e = k * k * (3 - 2 * k);
    const { from: a, to: b } = fade;
    const dist = sun.position.length();
    sun.position.copy(a.dir).lerp(b.dir, e).normalize().multiplyScalar(dist);
    sun.color.copy(a.sun).lerp(b.sun, e);
    sun.intensity = a.sunI + (b.sunI - a.sunI) * e;
    hemi.color.copy(a.sky).lerp(b.sky, e);
    hemi.groundColor.copy(a.ground).lerp(b.ground, e);
    hemi.intensity = a.hemiI + (b.hemiI - a.hemiI) * e;
    bounce.intensity = a.bounceI + (b.bounceI - a.bounceI) * e;
    exposure = a.exposure + (b.exposure - a.exposure) * e;
    for (const m of hills) m.color.copy(a.hill).lerp(b.hill, e);
    scene.environmentIntensity = a.env + (b.env - a.env) * e;
    // 天在半路换：换之前背景先暗一点、换之后再亮回来，免得一下跳色
    if (!fade.swapped && k >= 0.5) {
      scene.background = fade.sky.bg;
      scene.environment = fade.sky.env;
      // 陈列和自然场景之间：天、山、树、院子和展台的地在这一刻互换；陈列时雾收近一些，地的远处融进底色
      if (outdoors) outdoors.group.visible = !b.museum;
      museumFloor.visible = b.museum;
      fogBase.near = b.museum ? 70 : 140;
      fogBase.far = b.museum ? 190 : 420;
      fade.swapped = true;
    }
    scene.backgroundIntensity = (a.bg + (b.bg - a.bg) * e) * (1 - 0.35 * Math.sin(Math.PI * k));
    (scene.fog as THREE.Fog).color.copy(a.fog).lerp(b.fog, e);
    rim.intensity = a.rimI + (b.rimI - a.rimI) * e;
    if (k >= 1) fade = null;
  });
  // 站在殿里：像眼睛适应暗处那样把曝光提上去，梁架才看得清；走出来再收回去。外面的光越暗提得越多，陈列的光本来就够
  const INDOORS = { morning: 1.7, dawn: 1.75, dusk: 1.8, museum: 1.1 };
  let light: keyof typeof LIGHTS = 'morning';
  let indoors = 0;
  let lift = 1;
  let liftAt = performance.now();
  beforeRender.push(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - liftAt) / 1000);
    liftAt = now;
    const to = indoors ? 1 + (INDOORS[light] - 1) * indoors : 1;
    lift = Math.abs(to - lift) < 0.003 ? to : lift + (to - lift) * (1 - Math.exp(-dt * 4));
    renderer.toneMappingExposure = exposure * lift;
  });
  // 剖切时让开的树：半秒内往地里缩下去。退出剖切后镜头还在原处，树马上长回来又挡在眼前，
  // 所以等镜头转开、它不挡了或出了画面，再让它回来
  let inWay = new Set<THREE.Object3D>();
  let leaving = false;
  /** 从 p 看 t，这棵树是不是站在两者之间、靠近镜头（离 t 超过四分之一距离）。从上往下看时树在四周，不算 */
  function blocks(tree: THREE.Object3D, p: THREE.Vector3, t: THREE.Vector3) {
    const x = p.x - t.x;
    const z = p.z - t.z;
    const far = p.distanceTo(t);
    return Math.hypot(x, z) > far * 0.85 && x * (tree.position.x - t.x) + z * (tree.position.z - t.z) > far * Math.min(far * 0.25, 9);
  }
  const seen = new THREE.Frustum();
  /** 装得下最高的那棵（连树尖十六七米） */
  const treeBall = new THREE.Sphere(new THREE.Vector3(), 12);
  beforeRender.push(() => {
    if (!leaving) return;
    seen.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const tree of inWay) {
      treeBall.center.set(tree.position.x, 8, tree.position.z);
      if (blocks(tree, camera.position, controls.target) && seen.intersectsSphere(treeBall)) continue;
      inWay.delete(tree);
      treesAt = performance.now();
      treesMoving = true;
    }
    leaving = inWay.size > 0;
  });
  let treesMoving = false;
  let treesAt = 0;
  function growTrees(step: number) {
    treesMoving = false;
    for (const tree of trees) {
      const to = inWay.has(tree) ? 0 : 1;
      const now = tree.visible ? tree.scale.x : 0;
      if (now === to) continue;
      const next = to > now ? Math.min(to, now + step) : Math.max(to, now - step);
      tree.visible = next > 0.01;
      tree.scale.setScalar(tree.visible ? next : 0.01);
      if (next !== to) treesMoving = true;
    }
  }
  beforeRender.push(() => {
    if (!treesMoving) return;
    const now = performance.now();
    growTrees(Math.min(now - treesAt, 50) / 500);
    treesAt = now;
  });
  // 换档：像素密度、阴影贴图（旧的阴影贴图扔掉，下一帧按新尺寸重建）
  function applyQuality(t: Tier) {
    tier = t;
    const s = TIER_SETTINGS[t];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, s.dpr));
    const size = Math.min(s.shadow, shadowCap);
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.setScalar(size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    resize();
  }

  // 自动档：模型露出来以后量一阵帧间隔，中位数一直超过 30 毫秒（不到每秒 33 帧）就降一档，这次会话里记住
  let watch: { start: number; last: number; dts: number[]; until: number; onChange: (t: Tier) => void } | null = null;
  function measure(now: number) {
    if (!watch) return;
    const dt = now - watch.last;
    watch.last = now;
    if (now < watch.start || document.hidden || dt > 250) return;
    watch.dts.push(dt);
    if (watch.dts.length < 90) return;
    const sorted = [...watch.dts].sort((a, b) => a - b);
    watch.dts.length = 0;
    if (sorted[sorted.length >> 1] > 30) {
      const next = stepDown(tier);
      if (next) {
        applyQuality(next);
        watch.onChange(next);
        watch.start = now + 1500; // 换完等一会儿再量
      } else watch = null;
    }
    if (watch && now > watch.until) watch = null;
  }

  // 阴影只在投影的东西变了的时候重画：转镜头时它不变，却占着一帧的一半。
  // 不靠各处来报“我动了”（拆开、藏层、出场、剖切、换光线、换模型，漏一处影子就停在旧样子），
  // 每帧把会影响影子的数抄一遍和上一帧比：几百个网格，不到半毫秒。矩阵这时已经更新过，正好在画影子之前
  const shadowKey: number[] = [];
  sun.shadow.autoUpdate = false;
  canvas.addEventListener('webglcontextrestored', () => (shadowKey.length = 0));
  let warming = false;
  let lastShadow = -Infinity;
  let trackingCut: (() => boolean) | undefined;
  scene.onBeforeRender = () => {
    if (warming) return;
    // 追随滚动剖切时短暂复用投影，保留旧指纹，镜头停下的那一帧仍立即重算。
    if (trackingCut?.() && shadowKey.length && sun.shadow.map && performance.now() - lastShadow < 32) return;
    let n = 0;
    let changed = !sun.shadow.map;
    const put = (v: number) => {
      if (shadowKey[n] !== v) {
        shadowKey[n] = v;
        changed = true;
      }
      n++;
    };
    const putAll = (a: ArrayLike<number>) => {
      for (let i = 0; i < a.length; i++) put(a[i]);
    };
    putAll(sun.matrixWorld.elements);
    putAll(sun.target.matrixWorld.elements);
    const c = sun.shadow.camera;
    for (const v of [sun.shadow.mapSize.x, c.left, c.right, c.top, c.bottom, c.near, c.far, Number(renderer.localClippingEnabled)]) put(v);
    scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.castShadow) return;
      const { index, attributes } = mesh.geometry;
      const pos = attributes.position as THREE.BufferAttribute;
      put(mesh.id);
      put(mesh.geometry.id);
      put(pos.version);
      put(index ? index.count : pos.count);
      putAll(mesh.matrixWorld.elements);
      const inst = mesh as THREE.InstancedMesh;
      if (inst.isInstancedMesh) {
        put(inst.count);
        put(inst.instanceMatrix.version);
      }
      for (const m of [mesh.material].flat()) {
        put(m.side);
        put(Number(m.visible));
        if (renderer.localClippingEnabled && m.clipShadows)
          for (const p of m.clippingPlanes ?? []) {
            putAll(p.normal.toArray());
            put(p.constant);
          }
      }
    });
    if (shadowKey.length !== n) {
      shadowKey.length = n;
      changed = true;
    }
    if (changed) {
      sun.shadow.needsUpdate = true;
      lastShadow = performance.now();
    }
  };

  let held = false;
  const loop = () => {
    if (resized) fitCanvas();
    for (const f of beforeRender) f();
    controls.update();
    if (held) scene.updateMatrixWorld();
    else renderer.render(scene, camera);
    if (watch) measure(performance.now());
  };
  renderer.setAnimationLoop(loop);

  return {
    scene,
    camera,
    renderer,
    controls,
    beforeRender,
    paceCutShadows(tracking: () => boolean) {
      trackingCut = tracking;
    },
    /** 画布哪几边被压着（像素），取景让开它们 */
    inset: inset as Readonly<typeof inset>,
    setInset(next: Partial<typeof inset>) {
      Object.assign(inset, next);
      resize();
    },
    /** 剖切：镜头在 p、正对剖面 t，挡在两者之间的树让开；不剖时传 null，树等镜头转开再回来 */
    clearTrees(pose: { p: THREE.Vector3; t: THREE.Vector3 } | null, instant = false) {
      leaving = !pose;
      if (!pose) return;
      inWay = new Set(trees.filter((tree) => blocks(tree, pose.p, pose.t)));
      treesAt = performance.now();
      if (instant) growTrees(1);
      else treesMoving = true;
    },
    /** 换光线；instant 时不渐变 */
    setLight(name: keyof typeof LIGHTS, instant = false) {
      light = name;
      fade = { from: read(), to: LIGHTS[name], t0: instant ? -1e9 : performance.now(), sky: skyOf(name), swapped: false };
    },
    /** 镜头在不在殿里：0 不在，1 在；本来就特别暗的殿可以大于 1 */
    setIndoors(k: number) {
      indoors = k;
    },
    /** 现在用的画质档 */
    quality: () => tier,
    /** 读者换档 */
    setQuality(t: Tier) {
      watch = null;
      applyQuality(t);
    },
    /** 阴影贴图最大边长（地图名片里的小窗减半） */
    setShadowCap(n: number) {
      shadowCap = n;
      applyQuality(tier);
    },
    /** 自动档时开始量帧率，偏低就降档（只在“自动”时量，量 20 秒） */
    startAdaptive(onChange: (t: Tier) => void = () => {}) {
      if (chosen() !== 'auto') return;
      const now = performance.now();
      watch = { start: now + 1500, last: now, dts: [], until: now + 20000, onChange };
    },
    /** 先不画（画布还藏着、东西没齐的时候），别的照常每帧更新 */
    hold(on: boolean) {
      held = on;
    },
    /** 第一次画之前把着色器编译好、贴图传上显卡：编译交给浏览器后台做，贴图一张张传，不在一帧里卡住。最多等 3 秒 */
    async warmUp() {
      const textures = new Set<THREE.Texture>();
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        for (const mat of m ? [m].flat() : []) for (const v of Object.values(mat)) if (v instanceof THREE.Texture && v.image) textures.add(v);
      });
      const compiled = renderer.compileAsync(scene, camera).catch(() => {});
      await runStepsSliced(
        (function* () {
          for (const t of textures) {
            renderer.initTexture(t);
            yield;
          }
        })(),
      );
      await Promise.race([compiled, new Promise((r) => setTimeout(r, 3000))]);
      // 顶点也分批传：第一次画才往显卡上传，佛光寺一百多兆、木塔两百多兆，全挤在一帧里要停一两百毫秒。
      // 这时画布还藏着，每批单独画一遍（只有这一批在 WARM 那一层上），影子留到都传完再画
      const WARM = 31;
      const cam = camera.clone();
      cam.layers.set(WARM);
      const lights: THREE.Object3D[] = [];
      const meshes: THREE.Mesh[] = [];
      scene.traverse((o) => {
        if ((o as THREE.Light).isLight) lights.push(o);
      });
      scene.traverseVisible((o) => {
        if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
      });
      for (const l of lights) l.layers.enable(WARM);
      await runStepsSliced(
        (function* () {
          const used = new Set<unknown>();
          for (let i = 0; i < meshes.length; ) {
            const batch: [THREE.Mesh, boolean][] = [];
            for (let n = 0; i < meshes.length && n < 240000; i++) {
              const m = meshes[i];
              batch.push([m, m.frustumCulled]);
              // 没用过的材质第一次画还要认一遍着色器，算得重些
              n += m.geometry.attributes.position.count + (used.has(m.material) ? 1000 : 20000);
              used.add(m.material);
              m.layers.enable(WARM);
              m.frustumCulled = false;
            }
            warming = true;
            renderer.render(scene, cam);
            warming = false;
            for (const [m, culled] of batch) {
              m.layers.disable(WARM);
              m.frustumCulled = culled;
            }
            yield;
          }
        })(),
      );
      for (const l of lights) l.layers.disable(WARM);
    },
    /** 材质换了着色器（第一次剖开）：在后台编译好再接着画，这一会儿画面停在上一帧，外面的页面照样滚动。还没露出来时不用，warmUp 会编 */
    async recompile() {
      if (held) return;
      held = true;
      await Promise.race([renderer.compileAsync(scene, camera).catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
      held = false;
    },
    /** 暂停时只画当前机位一帧，不启动循环。 */
    drawOnce: loop,
    /** 看不见的时候停下渲染，省电 */
    setRunning(on: boolean) {
      running = on;
      if (!on && resized) fitCanvas();
      renderer.setAnimationLoop(on ? loop : null);
      if (on) resize();
    },
  };
}
