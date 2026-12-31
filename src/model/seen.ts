// 被讲的构件露在画面的哪里：给它拉引线写名字时，落点要在看得见的那一片当中，不能落在棱角上，更不能指着挡在前面的别的构件。
// 按包围盒、顶点去猜都不准（同类构件常合成一大块，转圈排、隔墙挡），所以照实画一张小图来找。
import * as THREE from 'three';
import type { createStage } from '../stage';
import type { BuiltModel } from './kit';

/** 小图宽（像素） */
const W = 180;

/**
 * 从现在的镜头看出去，这类构件露得最整、又靠近画面当中的那一点（世界坐标）；画面里看不到时返回 null。
 * keep：剖切时留下的那一侧
 */
export function whereSeen({ renderer, camera, inset }: ReturnType<typeof createStage>, model: BuiltModel, part: string, keep?: (p: THREE.Vector3) => boolean, deferred = false) {
  const { clientWidth: cw, clientHeight: ch } = renderer.domElement;
  const H = Math.max(40, Math.round((W * ch) / cw));
  // 没被卡片压着的那一块（-1 到 1）：在它里面找，离它的正中越近越好
  const free = { x0: (2 * inset.left) / cw - 1, x1: 1 - (2 * inset.right) / cw, y0: (2 * inset.bottom) / ch - 1, y1: 1 - (2 * inset.top) / ch };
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
  const rgba = new Uint8Array(W * H * 4);
  let pending: Promise<unknown> | undefined;
  try {
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(model.group, camera);
    const read = () => renderer.readRenderTargetPixels(rt, 0, 0, W, H, rgba);
    if (deferred) pending = renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H, rgba).catch(read);
    else read();
  } finally {
    renderer.setRenderTarget(target);
    renderer.setClearColor(clear, alpha);
    model.meshes.forEach((m, i) => (m.material = own[i]));
    if (!pending) rt.dispose();
    mark.dispose();
    rest.dispose();
  }
  // 等显卡时已恢复主画面和材质。射线要用拍下小图时的机位。
  const shot = pending ? camera.clone() : camera;
  const locate = () => locatePart(rgba, H, free, shot, model, part, keep);
  return pending ? pending.then(locate).finally(() => rt.dispose()) : locate();
}

function locatePart(rgba: Uint8Array, H: number, free: {x0: number; x1: number; y0: number; y1: number},
  camera: THREE.Camera, model: BuiltModel, part: string, keep?: (p: THREE.Vector3) => boolean) {
  // 每个像素离这片的边有多远（两遍扫）：越大越在当中
  const d = new Uint8Array(W * H);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[y * W + x]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (rgba[i] > 200 && rgba[i + 1] < 50 && rgba[i + 2] > 200) d[y * W + x] = Math.min(250, 1 + Math.min(at(x - 1, y), at(x, y - 1), at(x - 1, y - 1), at(x + 1, y - 1)));
    }
  let best = -Infinity;
  const spot = new THREE.Vector2();
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const k = y * W + x;
      if (!d[k]) continue;
      d[k] = Math.min(d[k], 1 + Math.min(at(x + 1, y), at(x, y + 1), at(x + 1, y + 1), at(x - 1, y + 1)));
      const px = ((x + 0.5) / W) * 2 - 1;
      const py = ((y + 0.5) / H) * 2 - 1;
      const nx = ((px - free.x0) / (free.x1 - free.x0)) * 2 - 1;
      const ny = ((py - free.y0) / (free.y1 - free.y0)) * 2 - 1;
      if (Math.abs(nx) > 1 || Math.abs(ny) > 1) continue;
      // 四边留出放名字的地方；顶上还有视角条
      const edge = Math.max(0, Math.abs(nx) - 0.8, ny - 0.7, -ny - 0.8) * 6;
      const score = (0.6 * d[k]) / (d[k] + 1) - Math.hypot(nx, ny) * 0.6 - edge;
      if (score > best) (best = score), spot.set(px, py);
    }
  if (best === -Infinity) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(spot, camera);
  const hit = ray.intersectObjects(model.meshes.filter((m) => m.userData.part === part && m.parent?.visible), false).find((h) => !keep || keep(h.point));
  return hit ? { obj: hit.object as THREE.Mesh, point: hit.point } : null;
}
