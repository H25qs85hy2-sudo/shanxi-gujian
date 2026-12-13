import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createScenery, skyTexture } from './scenery';

/**
 * 基础三维舞台：渲染器、相机、灯光、地面、轨道控制。
 * 单位约定：1 = 1 米。
 */
export function createStage(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // three 0.18x 起 PCFSoftShadowMap 已弃用，会报警告并自动退回这个
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new THREE.Scene();
  const sky = skyTexture();
  scene.background = sky;
  scene.fog = new THREE.Fog(0xd5dcdc, 140, 420);

  // 用天空本身当环境光：背光面带一点天空的蓝，受光面由太阳照亮
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(sky).texture;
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

  sun.shadow.mapSize.set(4096, 4096);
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

  scene.add(createScenery());

  function resize() {
    const { clientWidth, clientHeight } = canvas.parentElement ?? canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  // 容器本身变大变小（比如地图页拖动分隔线）时也要跟着改
  if (canvas.parentElement) new ResizeObserver(resize).observe(canvas.parentElement);
  resize();

  /** 每帧调用的额外动作（比如相机飞行动画） */
  const beforeRender: (() => void)[] = [];

  // ---------- 光线：上午（默认）、清晨、黄昏 ----------
  // 只是示意的光，方向不对应哪座殿的实际朝向；切换时约一秒半渐变过去。
  // 太阳离原点的距离保持不变（木塔等高建筑会把它挪远，见 viewer.ts 的 shadowSpan）
  type LightState = { dir: THREE.Vector3; sun: THREE.Color; sunI: number; sky: THREE.Color; ground: THREE.Color; hemiI: number; bounceI: number; exposure: number; env: number; bg: number; fog: THREE.Color };
  const preset = (dir: [number, number, number], sunC: number, sunI: number, sky: number, ground: number, hemiI: number, bounceI: number, exposure: number, env: number, bg: number, fog: number): LightState => ({
    dir: new THREE.Vector3(...dir).normalize(), sun: new THREE.Color(sunC), sunI, sky: new THREE.Color(sky), ground: new THREE.Color(ground), hemiI, bounceI, exposure, env, bg, fog: new THREE.Color(fog),
  });
  const LIGHTS = {
    morning: preset([-34, 40, 44], 0xffe7c4, 3.4, 0xcfdcec, 0xd9c7a6, 0.9, 0.7, 0.95, 1.0, 1.0, 0xd5dcdc),
    dawn: preset([-52, 14, 26], 0xffc58f, 3.0, 0xb7c3d8, 0xc9ad8c, 0.75, 0.45, 0.92, 0.8, 1.0, 0xe2d6c8),
    dusk: preset([50, 11, 30], 0xff9a5a, 2.8, 0x8e9cbc, 0xb28d6c, 0.65, 0.35, 0.9, 0.7, 1.0, 0xd8b9a0),
  };
  // 每种光配一张天：背景和环境光都换，第一次用到时才画
  const skies = new Map<string, { bg: THREE.Texture; env: THREE.Texture }>([['morning', { bg: sky, env: scene.environment! }]]);
  const skyOf = (name: keyof typeof LIGHTS) => {
    if (!skies.has(name)) {
      const bg = skyTexture(name);
      skies.set(name, { bg, env: pmrem.fromEquirectangular(bg).texture });
    }
    return skies.get(name)!;
  };
  const read = (): LightState => ({
    dir: sun.position.clone().normalize(), sun: sun.color.clone(), sunI: sun.intensity, sky: hemi.color.clone(), ground: hemi.groundColor.clone(), hemiI: hemi.intensity, bounceI: bounce.intensity,
    exposure: renderer.toneMappingExposure, env: scene.environmentIntensity, bg: scene.backgroundIntensity, fog: (scene.fog as THREE.Fog).color.clone(),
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
    renderer.toneMappingExposure = a.exposure + (b.exposure - a.exposure) * e;
    scene.environmentIntensity = a.env + (b.env - a.env) * e;
    // 天在半路换：换之前背景先暗一点、换之后再亮回来，免得一下跳色
    if (!fade.swapped && k >= 0.5) {
      scene.background = fade.sky.bg;
      scene.environment = fade.sky.env;
      fade.swapped = true;
    }
    scene.backgroundIntensity = (a.bg + (b.bg - a.bg) * e) * (1 - 0.35 * Math.sin(Math.PI * k));
    (scene.fog as THREE.Fog).color.copy(a.fog).lerp(b.fog, e);
    if (k >= 1) fade = null;
  });
  const loop = () => {
    for (const f of beforeRender) f();
    controls.update();
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(loop);

  return {
    scene,
    camera,
    renderer,
    controls,
    beforeRender,
    /** 换光线；instant 时不渐变 */
    setLight(name: keyof typeof LIGHTS, instant = false) {
      fade = { from: read(), to: LIGHTS[name], t0: instant ? -1e9 : performance.now(), sky: skyOf(name), swapped: false };
    },
    /** 看不见的时候停下渲染，省电 */
    setRunning(on: boolean) {
      renderer.setAnimationLoop(on ? loop : null);
      if (on) resize();
    },
  };
}
