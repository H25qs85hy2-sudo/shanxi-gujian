// 示意小图：用屋顶变形器的示意殿堂，按单体的形制和年代摆好参数，离屏渲染成一张图。
// 这不是这座建筑的照片，也不是它的模型，只说明“这一类屋顶、这个时代大致长这样”，页面上标“示意”。
// 用素色画法（不贴照片），一眼看得出是示意。
import * as THREE from 'three';
import { Hall } from '../roof/hall';
import type { MorphState } from '../roof/params';
export { eraOfYear, morphHref, thumbFor, type Thumb } from './thumbspec';

let ctx: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; hall: Hall } | null = null;
const cache = new Map<string, Promise<string>>();
const TW = 360;
const TH = 220;

// 屋顶变形器的照片贴图是异步读的，读完再渲染。LoadingManager 不公开计数，借 onProgress 记下来
const progress = { loaded: 0, total: 0 };
THREE.DefaultLoadingManager.onProgress = (_url, loaded, total) => {
  progress.loaded = loaded;
  progress.total = total;
};
function texturesReady() {
  return new Promise<void>((resolve) => {
    let tries = 0;
    const check = () => {
      if ((progress.total > 0 && progress.loaded >= progress.total) || tries++ > 100) resolve();
      else setTimeout(check, 100);
    };
    check();
  });
}

function setup() {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: true });
  renderer.setPixelRatio(2);
  renderer.setSize(TW, TH, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  addLights(scene);
  const camera = new THREE.PerspectiveCamera(30, TW / TH, 0.5, 500);
  const hall = new Hall({ plain: true });
  scene.add(hall.group);
  return { renderer, scene, camera, hall };
}

/** 离屏渲染器：小图和名片里的转台共用一个，不多开 WebGL */
export function offscreen() {
  ctx ??= setup();
  return ctx;
}
/** 和小图一样的灯光，给转台的场景用 */
export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xdfe6ee, 0xd9c7a6, 1.6));
  const sun = new THREE.DirectionalLight(0xffe7c4, 3.2);
  sun.position.set(-34, 40, 44);
  scene.add(sun);
}

const key = (s: MorphState) => [s.t, s.g, s.era.toFixed(2), s.dbl, s.zj].join('|');

/** 渲染一张示意小图，返回 data URL；同样参数只渲染一次 */
export function renderThumb(state: MorphState): Promise<string> {
  const k = key(state);
  let p = cache.get(k);
  if (!p) {
    p = (async () => {
      ctx ??= setup();
      // 先摆一次让贴图开始读
      ctx.hall.update(state);
      await texturesReady();
      const { renderer, scene, camera, hall } = ctx;
      renderer.setSize(TW, TH, false);
      hall.update(state);
      // 按模型大小摆相机：从左前方稍高处看
      const box = new THREE.Box3().setFromObject(hall.group);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const r = Math.max(size.x * 0.8, size.y * 1.3, size.z * 0.8) * 0.6;
      const dist = r / Math.tan((camera.fov * Math.PI) / 360);
      camera.position.copy(center).add(new THREE.Vector3(0.62, 0.3, 0.78).normalize().multiplyScalar(dist));
      camera.lookAt(center.x, center.y - size.y * 0.04, center.z);
      // 悬山、硬山、攒尖、重檐比庑殿高，照上面这样摆，台基最前面的角会掉出画面：整个画面往上挪一点，不够就再退远一点
      const ends = () => {
        camera.updateMatrixWorld();
        const y = (px: number, py: number, pz: number) => new THREE.Vector3(px, py, pz).project(camera).y;
        return {
          lo: Math.min(...[box.min.x, box.max.x].flatMap((x) => [box.min.z, box.max.z].map((z) => y(x, box.min.y, z)))),
          hi: Math.max(...[-0.32, 0, 0.32].map((k) => y(center.x + size.x * k, box.max.y, center.z))),
        };
      };
      const EDGE = 0.92;
      let e = ends();
      for (let i = 0; i < 6 && e.hi - e.lo > EDGE * 2; i++) {
        camera.position.sub(center).multiplyScalar(1.05).add(center);
        camera.lookAt(center.x, center.y - size.y * 0.04, center.z);
        e = ends();
      }
      if (e.lo < -EDGE) camera.setViewOffset(TW, TH, 0, ((-EDGE - e.lo) * TH) / 2, TW, TH);
      renderer.render(scene, camera);
      camera.clearViewOffset(); // 相机和名片里的转台共用
      return renderer.domElement.toDataURL('image/png');
    })();
    cache.set(k, p);
  }
  return p;
}
