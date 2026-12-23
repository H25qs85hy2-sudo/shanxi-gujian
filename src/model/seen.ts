// 被讲的构件露在画面的哪里：给它拉引线写名字时，落点要在看得见的那一片当中，不能落在棱角上，更不能指着挡在前面的别的构件。
// 按包围盒、顶点去猜都不准（同类构件常合成一大块，转圈排、隔墙挡），所以照实画一张小图来找。
import * as THREE from 'three';
import type { BuiltModel } from './kit';

/** 小图宽（像素） */
const W = 180;

/**
 * 从现在的镜头看出去，这类构件露得最整、又靠近画面当中的那一点（世界坐标）；画面里看不到时返回 null。
 * keep：剖切时留下的那一侧
 */
export function whereSeen(renderer: THREE.WebGLRenderer, model: BuiltModel, camera: THREE.PerspectiveCamera, part: string, keep?: (p: THREE.Vector3) => boolean) {
  const H = Math.max(40, Math.round(W / camera.aspect));
  // 剖切面跟着构件自己的材质走
  const clippingPlanes = (model.meshes[0]?.userData.material as THREE.Material | undefined)?.clippingPlanes ?? null;
  const flat = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, clippingPlanes, toneMapped: false, fog: false });
  const mark = flat(0xff00ff);
  const rest = flat(0x000000);
  const own = model.meshes.map((m) => m.material);
  for (const m of model.meshes) m.material = m.userData.part === part ? mark : rest;
  const target = renderer.getRenderTarget();
  const clear = renderer.getClearColor(new THREE.Color());
  const alpha = renderer.getClearAlpha();
  const rt = new THREE.WebGLRenderTarget(W, H);
  const px = new Uint8Array(W * H * 4);
  try {
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(model.group, camera);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  } finally {
    renderer.setRenderTarget(target);
    renderer.setClearColor(clear, alpha);
    model.meshes.forEach((m, i) => (m.material = own[i]));
    rt.dispose();
    mark.dispose();
    rest.dispose();
  }
  // 每个像素离这片的边有多远（两遍扫）：越大越在当中
  const d = new Uint8Array(W * H);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[y * W + x]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (px[i] > 200 && px[i + 1] < 50 && px[i + 2] > 200) d[y * W + x] = Math.min(250, 1 + Math.min(at(x - 1, y), at(x, y - 1), at(x - 1, y - 1), at(x + 1, y - 1)));
    }
  let best = -Infinity;
  const spot = new THREE.Vector2();
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const k = y * W + x;
      if (!d[k]) continue;
      d[k] = Math.min(d[k], 1 + Math.min(at(x + 1, y), at(x, y + 1), at(x + 1, y + 1), at(x - 1, y + 1)));
      const nx = ((x + 0.5) / W) * 2 - 1;
      const ny = ((y + 0.5) / H) * 2 - 1;
      // 四边留出放名字的地方；顶上还有视角条
      const edge = Math.max(0, Math.abs(nx) - 0.8, ny - 0.7, -ny - 0.8) * 6;
      const score = (0.6 * d[k]) / (d[k] + 1) - Math.hypot(nx, ny) * 0.6 - edge;
      if (score > best) (best = score), spot.set(nx, ny);
    }
  if (best === -Infinity) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(spot, camera);
  const hit = ray.intersectObjects(model.meshes.filter((m) => m.userData.part === part && m.parent?.visible), false).find((h) => !keep || keep(h.point));
  return hit ? { obj: hit.object as THREE.Mesh, point: hit.point } : null;
}
