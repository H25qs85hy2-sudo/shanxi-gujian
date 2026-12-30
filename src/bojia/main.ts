// 薄伽教藏殿页：按 1933 年调查报告和 2023 年论文里的实测数字生成的模型，缺的按《营造法式》和照片推测，可以分层拆开，点构件看尺寸和出处。
import { lower } from './reading';
import * as THREE from 'three';
import { startViewer } from '../model/viewer';
import { buildBojiaAsync } from './model';
import { COLUMNS, Db, F, MODEL, SIZES, Wb } from './params';

const ROW: Record<string, string> = { A: '前檐', B: '前内柱', C: '中缝', D: '后内柱', E: '后檐' };
const H = SIZES.platform[0];

startViewer({
  name: 'bojia',
  detailGuide: lower,
  tourParts: { 梁架: 'pingqi' },
  build: buildBojiaAsync,
  table: MODEL,
  fen: F.fen / 1000,
  basisDesc: {
    实测: '1933 年调查报告或 2023 年论文里写出的数',
    材分推算: '由实测材广按《营造法式》比例推出',
    修缮做法: '后代修缮时定下的做法',
    推测: '资料里没有，按《营造法式》或照片估计',
  },
  pose(v) {
    switch (v) {
      case 'front':
        return { p: new THREE.Vector3(0, H + 2.2, Db + 38), t: new THREE.Vector3(0, H + 5.5, 0) };
      case 'corner':
        // 从东南角看（殿朝东，南在 -x）
        return { p: new THREE.Vector3(-32, H + 6, 33), t: new THREE.Vector3(0, H + 5, 0) };
      case 'eave':
        return { p: new THREE.Vector3(-3, H + 1.6, Db + 9), t: new THREE.Vector3(-6.5, H + 5.4, Db) };
      case 'inside':
        return { p: new THREE.Vector3(1.5, H + 1.6, Db - 1.2), t: new THREE.Vector3(-3, H + 3.6, -Db + 1), fov: 70 };
      case 'top':
        return { p: new THREE.Vector3(Wb + 16, H + 30, Db + 26), t: new THREE.Vector3(0, H + 5, 0) };
    }
  },
  columnInfo(colId) {
    const c = COLUMNS.find((k) => k.id === colId)!;
    const kind = c.inner ? (c.row === 'C' ? '分心柱（次间缝中间加的一根）' : '内柱') : c.corner ? '角柱' : '檐柱';
    return `<b>${colId}</b> ${ROW[c.row]}第 ${c.i} 缝（自南向北 1–6）· ${kind} · 柱头标高约 ${Math.round(c.top * 1000)} 毫米 · 下径 ${Math.round(c.dia * 1000)} 毫米`;
  },
  photoPoses: {
    '03': { q: [0.2109, 1.7, 23.6, -0.0343, 0, 48.6068, 0.0089, -0.3465], say: '柱子、斗拱、檐口对得上。门窗、正脊、鸱吻和匾的大小是照着这张照片估的，对得上不能当作核对。', note: '照片上柱子都是竖直的，却看不见瓦面，说明拍得很低、后期校正过竖线，所以多一个上下平移的数。眼高定为台明面以上 1.4 米，再按前檐四处柱头、柱脚反推，残差约 4.5 像素（照片宽 1400 像素）。柱、斗拱、檐口能对上；门窗、正脊、鸱吻、匾的尺寸就是在这个机位上量的，只当估计，对得上不算独立的校验。' },
  },
  maxDistance: 120,
  miniBack: 1.1,
});
