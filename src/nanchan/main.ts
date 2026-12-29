// 南禅寺大殿页：按实测尺寸生成的模型，可以分层拆开，点构件看尺寸和出处。
import * as THREE from 'three';
import { startViewer, type GuideItem } from '../model/viewer';
import { meters, rect } from '../model/guides';
import { buildNanchanAsync } from './model';
import { COLUMNS, Db, FEN, F, MODEL, SIZES, SQUARE, Wb, col } from './params';
import type { ModelTable } from '../model/kit';

// 拍摄位置是按照片里前檐柱子的柱脚、柱头（位置和高度都是实测值）用最小二乘反推出来的：
// [x, y, z, 水平转角, 俯仰, 竖直视角（度）, 侧倾]，照片宽高比 4:3。
const PHOTO_POSES: Record<string, { q: number[]; say?: string; note: string }> = {
  '02': {
    q: [0.446, 2.232, 20.762, 0.023, 0.193, 53, -0.001],
    say: '柱子、斗拱、檐角都对得上。正脊和鸱尾，模型比照片高约 0.4 米，多半是拍摄位置的高度没定准。',
    note: '按前檐四根柱子的柱脚和两根平柱的柱头反推拍摄位置，残差约 4 像素（照片宽 1400 像素）。对照结果：柱子、斗拱差几个像素；两头檐角、鸱尾的左右位置差十像素以内；檐口中段高约 9 像素，正脊、鸱尾高约 20 像素（约 0.4 米）。高低差多半是拍摄高度没定准：相机放低约 3 米重算，正脊和鸱尾就对上了，可那样相机会落到地面以下，所以高度没有跟着改。',
  },
  '03': {
    q: [-10.035, 1.8, 13.331, -0.674, 0.214, 66.935, 0.017],
    say: '近处的西南檐角和一溜瓦当对得上，远处的两个檐角略有偏差。',
    note: '按前檐四根柱子的柱脚、柱头反推，残差约 5 像素。对照结果：近处的西南翼角和一溜瓦当对得上；远处的东南、西北翼角差几个像素到十几个像素。控制点都在前檐一个平面上，远处标定得不够准。',
  },
};

const H = SIZES.platformH;

// ---------- 讲解标注（2026-12-14，外部评估 6.6）：柱网取实测柱位，数字照参数表写 ----------
const G = H + 0.02;
const XB = ['2-B', '3-B', '4-B', '5-B'].map((id) => col(id).x);
const ZE = ['5-B', '5-C', '5-D', '5-E'].map((id) => col(id).z);
const bayB = MODEL.params.bayB.value as number[];
const depthE = MODEL.params.depthE.value as number[];
const FRONT = Db + 2.3; // 前檐尺寸线：前檐柱外 2.3 米（编号在柱里 1 米）
const SIDE = Wb + 2.3; // 进深尺寸线：东山柱外 2.3 米（俯瞰从东南看，离镜头近）
const guides = {
  bays: {
    items: [
      { t: 'zone', rings: [rect(G, XB[1], XB[2], -Db, Db)], label: '明间', strong: true, at: [0, G, 0] },
      { t: 'zone', rings: [rect(G, XB[0], XB[1], -Db, Db)], label: '次间', at: [(XB[0] + XB[1]) / 2, G, 0] },
      { t: 'zone', rings: [rect(G, XB[2], XB[3], -Db, Db)], label: '次间', at: [(XB[2] + XB[3]) / 2, G, 0] },
      ...bayB.map((_, i) => ({ t: 'num', at: [(XB[i] + XB[i + 1]) / 2, G, Db - 1], label: String(i + 1), strong: i === 1 })),
      ...bayB.map((v, i) => ({ t: 'dim', a: [XB[i], G, FRONT], b: [XB[i + 1], G, FRONT], label: meters(v) })),
    ] as GuideItem[],
    note: '前檐三间从西往东编号；尺寸线上是论文实测的前檐开间（米）',
  },
  depth: {
    items: depthE.map((v, i) => ({ t: 'dim', a: [SIDE, G, ZE[i]], b: [SIDE, G, ZE[i + 1]], label: meters(v) })) as GuideItem[],
    note: '东山三间进深，论文实测（米）',
  },
};

// 明间西侧柱头，取华栱靠近外端的侧面，模型翻转和缩放时引线随之移动。
const head = col('3-B');
const pivot = new THREE.Vector3(head.x, H + head.top, head.z);
const lower = F.ludouParts[1] + F.ludouParts[2] + F.cai / 2;
const point = (rise: number, out: number) => pivot.clone().add(new THREE.Vector3(F.zuT / 2, rise, out).multiplyScalar(FEN));
startViewer({
  jumps: [
    { name: '华栱', hint: '从栌斗口向外平伸', at: point(lower, F.jump1 - 0.4) },
    { name: '华栱', hint: '上层再向外伸一跳', at: point(lower + F.zu, F.jump1 + F.jump2 - 1) },
  ],
  jumpsPose() {
    const t = pivot.clone().add(new THREE.Vector3(0, 0.53, innerWidth < 520 ? 1.12 : 0.91));
    return { p: t.clone().add(new THREE.Vector3(15, -2.6, 5)), t, fov: innerWidth < 520 ? 10.8 : 8.4 };
  },
  name: 'nanchan',
  build: buildNanchanAsync,
  table: MODEL as unknown as ModelTable,
  fen: FEN,
  basisDesc: {
    实测: '论文里三维扫描或卡尺量出的数，是今天的现状',
    材分推算: '论文作者由实测均值推出的整数“分°”',
    修缮做法: '1974–1975 年修缮时定下、今天看到的做法',
    推测: '资料里没有，按《营造法式》比例或照片估计',
  },
  pose(v) {
    const mid = new THREE.Vector3(0, H + 4.2, 0);
    switch (v) {
      case 'front':
        return { p: new THREE.Vector3(0, H + 2.2, Db + 24), t: new THREE.Vector3(0, H + 4.4, 0) };
      case 'corner':
        return { p: new THREE.Vector3(19, H + 7, 22), t: mid };
      case 'eave':
        return { p: new THREE.Vector3(Wb * 0.2, H + 1.6, Db + 9), t: new THREE.Vector3(Wb * 0.75, H + 4.9, Db + 0.4) };
      case 'inside':
        // 殿里地方小，换广一点的视角
        return { p: new THREE.Vector3(0, H + 1.5, Db - 0.9), t: new THREE.Vector3(0, H + 5.4, -2.6), fov: 64 };
      case 'top':
        return { p: new THREE.Vector3(16, H + 26, 20), t: new THREE.Vector3(0, H + 3, 0) };
    }
  },
  columnInfo(colId) {
    const c = COLUMNS.find((k) => k.id === colId)!;
    const dia = Array.isArray(c.dia) ? `方柱，截面 ${Math.round(c.dia[0] * 1000)} × ${Math.round(c.dia[1] * 1000)} 毫米` : `圆柱，直径 ${Math.round(c.dia * 1000)} 毫米`;
    return `<b>${colId}</b> 柱头标高 ${Math.round(c.top * 1000 * 10) / 10} 毫米 · ${dia}${SQUARE.has(colId) ? '。西山的三根方柱做法和其余圆柱不同，可能不是同一时期的' : ''}`;
  },
  photoPoses: PHOTO_POSES,
  maxDistance: 90,
  guides,
});
