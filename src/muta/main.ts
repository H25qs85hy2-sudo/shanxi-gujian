// 应县木塔页：按公开论文里的实测数生成的模型，按层拆开，点构件看尺寸和出处。
import * as THREE from 'three';
import { startViewer, type GuideItem } from '../model/viewer';
import { towerGuide } from './tower-guide';
import { octagon } from '../model/guides';
import { buildMutaAsync, type MutaModel } from './model';
import { FLOOR, FUJIE, INNER, MODEL, NAMES, SIZES, TIERS, TOTAL, apo } from './params';

const H = SIZES.plat[2];
const mid = H + TOTAL / 2;
let model: MutaModel | undefined;

// ---------- 讲解标注（2026-12-14，外部评估 6.6）：数字照参数表 ----------
const G = H + 0.02;
const ring = (side: number) => octagon(G, side);
const rOut = apo(TIERS[0].foot), rIn = apo(INNER[0].foot), rFj = apo(FUJIE.foot);
const guides = {
  // 首层平剖：柱脚一圈一圈按实测每面面阔画八角
  cao: {
    items: [
      { t: 'zone', rings: [ring(FUJIE.foot), ring(TIERS[0].foot)], label: '副阶', at: [0, G, (rOut + rFj) / 2] },
      { t: 'zone', rings: [ring(TIERS[0].foot), ring(INNER[0].foot)], label: '外槽', at: [0, G, (rIn + rOut) / 2] },
      { t: 'zone', rings: [ring(INNER[0].foot)], label: '内槽', strong: true, at: [0, G, rIn * 0.55] },
    ] as GuideItem[],
    note: '剖开首层往下看：里圈以内是内槽，两圈柱子之间是外槽，最外一圈是副阶',
  },
  // 纵剖面：明层写在柱子中段，暗层（平坐）写在下层柱头和上层楼面之间
  levels: {
    items: [
      ...NAMES.map((n, i) => ({ t: 'text', at: [0, H + (TIERS[i].y + TIERS[i].top) / 2, 0], label: n })),
      ...[1, 2, 3, 4].map((i) => ({ t: 'text', at: [0, H + (TIERS[i - 1].top + FLOOR[i]) / 2, 0], label: '暗层', strong: true })),
    ] as GuideItem[],
    note: '剖开看：五个明层之间夹着四道暗层（平坐）',
  },
  // 总高：台基面到塔刹顶
  height: {
    items: [{ t: 'dim', a: [rFj + 7, H, 0], b: [rFj + 7, H + TOTAL, 0], label: `${TOTAL.toFixed(2)} 米` }] as GuideItem[],
    note: '台基面到塔刹顶，参数表里的实测总高',
  },
};

const viewer = startViewer({
  name: 'muta',
  towerGuide,
  tourParts: { 梁架: 'zaojing' },
  build: () => buildMutaAsync().then((m) => (model = m)),
  table: MODEL,
  fen: 0.2593 / 15,
  cutSay: {
    x: '前后切开，侧着看：一层层柱子、斗拱和楼板怎么摞起来。',
    z: '左右切开，从前面看：一层层柱子、斗拱和楼板怎么摞起来。',
    y: '平着切开，往下看：里外两圈柱子怎么围着大佛。',
  },
  basisDesc: {
    实测: '论文里给出的测绘数，或从转载的实测剖面小图上量的数',
    材分推算: '由实测材高推出',
    修缮做法: '后代修缮时定下的做法',
    推测: '资料里没有，按照片、比例或惯例估计',
  },
  pose(v) {
    switch (v) {
      case 'front':
        return { p: new THREE.Vector3(0, 14, 138), t: new THREE.Vector3(0, mid, 0) };
      case 'corner':
        return { p: new THREE.Vector3(62, 22, 122), t: new THREE.Vector3(0, mid, 0) };
      case 'eave':
        return { p: new THREE.Vector3(7, H + 1.7, 27), t: new THREE.Vector3(0, H + 17, 6), fov: 62 };
      case 'inside':
        return { p: new THREE.Vector3(0.5, H + 4, 4.9), t: new THREE.Vector3(0, H + 5.6, 0), fov: 98 };
      case 'top':
        return { p: new THREE.Vector3(44, 108, 62), t: new THREE.Vector3(0, 42, 0) };
    }
  },
  columnInfo: () => '',
  photoPoses: {
    '01': { q: [25.943, 1.187, 26.817, 0.773, 0.593, 64.218, 0], say: '各层檐角和下面两层平坐栏杆，左右差在 0.3 米以内。一层出檐是照着这张照片定的，对得上不能当作核对。', note: '从东南面近处仰拍。按副阶五根柱头、二层四根柱头反推拍摄位置，残差约 4 像素（照片 1049×1400 像素）。对照：一、二层平坐栏杆、各层翼角左右位置差在 0.3 米以内，各层檐口高低差在 5 像素左右；塔向东北偏的量从这张照片上分不出来。一层出檐是参照照片定的，不能算校验。' },
    '05': { q: [1.447, 1.128, 78.03, 0.016, 0.332, 12.636, 0], say: '二、三层檐口中段对得上，檐角和平坐栏杆差 0.1 到 0.3 米。屋面厚薄是照着这张照片算的，对得上不能当作核对。', note: '从南面远处拍。按二、三层十二根柱头反推拍摄位置，残差约 2.5 像素（照片 1400×865 像素）。对照：二、三层檐口中段对得上（屋面厚就是按二层檐口在这张照片上反算的，不能再算校验），翼角和平坐栏杆差 0.1–0.3 米；二层昂下降的量参照了剖面图和照片 01，没有参照这张。' },
  },
  maxPolar: Math.PI * 0.72,
  indoors: 0.5,
  maxDistance: 280, // 窄框里斜看拆开一半，260 米时塔刹刚好碰到视角条
  shadowSpan: 66,
  miniBack: 1,
  guides,
});

// 倾斜：现状（示意）、不倾斜、夸大十倍
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-lean]'))
  b.addEventListener('click', () => {
    if (!model) return; // 模型分段建，建好之前点了不理
    for (const o of document.querySelectorAll('[data-lean]')) o.setAttribute('aria-checked', String(o === b));
    model.setLean(Number(b.dataset.lean));
    // 倾斜改了顶点和实例位置，剖切要用新的包围盒。
    for (const mesh of model.meshes) {
      if (mesh instanceof THREE.InstancedMesh) mesh.boundingBox = null;
      else mesh.geometry.boundingBox = null;
    }
    viewer.refreshCutBounds();
  });
