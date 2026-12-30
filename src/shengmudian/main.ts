// 晋祠圣母殿页：按公开的平面图、剖面图尺寸生成的模型，可以分层拆开，点构件看尺寸和出处。
import * as THREE from 'three';
import { startViewer, type GuideItem } from '../model/viewer';
import { jinciGuide } from './reading';
import { meters, rect } from '../model/guides';
import { buildShengmudianAsync } from './model';
import { COLUMNS, Do, MODEL, ROWS, SIZES, XS, ZS } from './params';

const ROW: Record<string, string> = { A: '前廊', B: '殿身前檐', C: '内槽', D: '中缝', E: '后中缝', F: '殿身后檐', G: '后廊' };
const H = SIZES.platformH;

// ---------- 讲解标注（2026-12-14，外部评估 6.6）：柱网取参数表的实测开间、进深 ----------
// 前廊是 A 到 C 两间；殿身内槽是 C 到 F 三间、2 到 7 缝
const G = H + 0.02;
const depths = MODEL.params.depths.value as number[];
const SIDE = XS[XS.length - 1] + 2.4; // 进深尺寸线：北山柱外 2.4 米（俯瞰从东北看，离镜头近）
const guides = {
  lang: {
    items: [
      { t: 'zone', rings: [rect(G, XS[0], XS[7], ZS.C, ZS.A)], label: '前廊', strong: true, at: [0, G, (ZS.A + ZS.C) / 2] },
      { t: 'zone', rings: [rect(G, XS[1], XS[6], ZS.F, ZS.C)], label: '内槽', at: [0, G, (ZS.C + ZS.F) / 2] },
    ] as GuideItem[],
    note: '前廊深两间，殿身的内槽深三间',
  },
  depth: {
    items: depths.map((v, i) => ({ t: 'dim', a: [SIDE, G, ZS[ROWS[i]]], b: [SIDE, G, ZS[ROWS[i + 1]]], label: meters(v) })) as GuideItem[],
    note: '进深六间，参数表里的实测进深（米）',
  },
};

startViewer({
  name: 'shengmudian',
  detailGuide: jinciGuide,
  tourParts: { 铺作: 'pingang' },
  build: buildShengmudianAsync,
  table: MODEL,
  fen: 0.223 / 15,
  basisDesc: {
    实测: '平面图、剖面图、斗拱图上标注的数，或从图上量的数',
    材分推算: '由实测材广按《营造法式》比例推出',
    修缮做法: '后代修缮时定下的做法',
    推测: '资料里没有，按照片或惯例估计',
  },
  pose(v) {
    switch (v) {
      case 'front':
        return { p: new THREE.Vector3(0, H + 2.2, Do + 34), t: new THREE.Vector3(0, H + 7, 0) };
      case 'corner':
        // 从东南角看，和照片 03 的方向一样
        return { p: new THREE.Vector3(-27, H + 5, 36), t: new THREE.Vector3(0, H + 6.5, 0) };
      case 'eave':
        // 对着次间柱头那朵铺作：讲解里的平昂在它上面，窄框里也要在画面当中
        return { p: new THREE.Vector3(XS[2] + 2.1, H + 1.7, Do + 6.5), t: new THREE.Vector3(XS[2] - 0.5, H + 6.2, Do - 1.5) };
      case 'inside':
        return { p: new THREE.Vector3(-4.2, H + 1.7, 2.2), t: new THREE.Vector3(2.5, H + 9, -3), fov: 66 };
      case 'top':
        return { p: new THREE.Vector3(32, H + 42, 40), t: new THREE.Vector3(0, H + 6, 0) };
    }
  },
  columnInfo(colId) {
    const c = COLUMNS.find((k) => k.id === colId)!;
    const kind = c.foot > 0 ? '童柱（不落地，立在前廊大梁上）' : c.ring === '副阶' ? '副阶柱' : c.ring === '殿身' ? '殿身柱' : '内柱';
    return `<b>${colId}</b> ${ROW[c.row]}第 ${c.i} 缝（自南向北 1–8）· ${kind} · 柱头标高约 ${Math.round(c.top * 1000)} 毫米 · 直径 ${Math.round(c.dia * 1000)} 毫米`;
  },
  photoPoses: {
    '03': {
      q: [-13.4406, 0.5291, 29.4195, -0.4794, 0.2668, 55.483, -0.0641],
      say: '廊柱、台明和两层檐角都对得上。上层檐口中段，模型比照片高约 0.2 米：实物的檐口中间低、两头高，图纸没有标，模型没有跟着改。',
      note: '按前檐八根柱子的阑额下皮、上檐七处普拍枋上皮、台明前沿和东南角反推拍摄位置，视角和侧倾一起解，残差约 4 像素（照片宽 1400 像素）。对照结果：廊柱、台明、两层翼角和照片重合；上檐檐口中段模型高约 9 像素（合 0.2 米；用另外两张照片量是 0.2–0.45 米），越往两头差得越少：实物檐口中间低、两头高，像是殿身柱也逐根升高，图纸没有标，所以没改。廊柱有侧脚，从照片上量不准，按《营造法式》画。',
    },
  },
  indoors: 1.5,
  maxDistance: 150,
  miniBack: 1.1,
  guides,
  cutFrameSkip: ['feiliang', 'langan'],
});
