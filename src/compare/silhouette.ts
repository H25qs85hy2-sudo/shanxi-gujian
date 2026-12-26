// 剪影：用正投影相机从正面（或侧面）照一遍模型、涂成一色，出一张透明底的 PNG。
// 同比例对比页和建筑总目录的“剪影”共用，所以两处的形状永远一样。
import * as THREE from 'three';
import type { Shape, Side } from './layout';

/** 剪影的分辨率：每米多少像素 */
const PPM = 36;
const MAX_SHAPE_PX = 2048;

/** 墙头和阑额、瓦和椽之间有几厘米的缝，正对着看会透光，剪影上成了一道白线：上下各补这么多，米 */
const SEAM = 0.025;
/** “示意”的几座檐下有更宽的缝，成了一串断开的白线：上下都有实体、高不过这么多的缝填上，米。外轮廓不动 */
const SLIT = 0.18;
function fillSlits(ctx: CanvasRenderingContext2D, w: number, h: number, max: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let x = 0; x < w; x++) {
    let last = -1; // 上一个实的像素
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 250) continue;
      if (last >= 0 && y - last > 1 && y - last - 1 <= max)
        for (let k = last; k <= y; k++) d.fill(255, (k * w + x) * 4, (k * w + x) * 4 + 4); // 连缝边半透明的一起填实
      last = y;
    }
  }
  ctx.putImageData(img, 0, 0);
}
function seal(src: HTMLCanvasElement, px: number, slit: number) {
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d')!;
  for (let d = -px; d <= px; d++) ctx.drawImage(src, 0, d);
  fillSlits(ctx, out.width, out.height, slit);
  return out;
}

/** 从地面到模型顶，宽度取观察方向对应的水平轴。单位为米。 */
export function dimensionsOf(box: THREE.Box3, side: Side) {
  return { w: side === 'front' ? box.max.x - box.min.x : box.max.z - box.min.z, h: box.max.y };
}

export function renderSilhouette(renderer: THREE.WebGLRenderer, group: THREE.Object3D, box: THREE.Box3, side: Side, ppmMax = PPM): Shape {
  const scene = new THREE.Scene();
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  scene.overrideMaterial = material;
  // 地面是 y = 0（模型把台明抬到地面以上）；正面朝 +z，侧面从 +x 看
  const { w, h } = dimensionsOf(box, side);
  const left = side === 'front' ? box.min.x : -box.max.z;
  const cam = new THREE.OrthographicCamera(left, left + w, h, 0, 0.1, 1000);
  if (side === 'front') cam.position.set(0, 0, box.max.z + 50);
  else cam.position.set(box.max.x + 50, 0, 0);
  cam.lookAt(side === 'front' ? new THREE.Vector3(0, 0, -1e3) : new THREE.Vector3(-1e3, 0, 0));
  cam.updateProjectionMatrix();
  const ppm = Math.min(ppmMax, MAX_SHAPE_PX / Math.max(w, h));
  const pixels = (m: number) => Math.min(MAX_SHAPE_PX, Math.ceil(m * ppm));
  renderer.setSize(pixels(w), pixels(h), false);
  renderer.setClearAlpha(0);
  // 3D 的平移加在外层组上，模型自身始终留在原位。离屏渲染同步完成，在下一帧前将模型放回原父组。
  const parent = group.parent;
  try {
    scene.add(group);
    renderer.render(scene, cam);
    return { url: seal(renderer.domElement, Math.max(1, Math.round(SEAM * ppm)), Math.round(SLIT * ppm)).toDataURL('image/png'), w, h };
  } finally {
    scene.remove(group);
    parent?.add(group);
    material.dispose();
  }
}
