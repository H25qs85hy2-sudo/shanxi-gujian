// 佛光寺东大殿页：按实测尺寸生成的模型，可以分层拆开，点构件看尺寸和出处。
import * as THREE from 'three';
import { startViewer, type GuideItem } from '../model/viewer';
import { meters, rect as rectAt } from '../model/guides';
import { buildFoguangAsync, frontJumps } from './model';
import { COLUMNS, Db, FEN, MODEL, SIZES, Wb, XS } from './params';

const ROW: Record<string, string> = { B: '前檐', C: '前内柱缝', D: '中缝', E: '后内柱缝', F: '后檐' };
const H = SIZES.platformH;

// ---------- 讲解标注（2026-12-14，外部评估 6.6） ----------
// 都画在台明面上（y = H），柱网取参数表的实测开间、进深，数字照参数表写，不另编
const G = H + 0.02;
const D1 = Db / 2; // 每间进深
const BAYS = MODEL.params.bays.value as number[];
const rect = (x0: number, x1: number, z0: number, z1: number) => rectAt(G, x0, x1, z0, z1);
const N = XS.length - 1;
const FRONT = Db + 2.6; // 前檐尺寸线：台明上、前檐柱外 2.6 米（编号在柱里 1.3 米，两者错开）
const SIDE = XS[N] + 2.3; // 进深尺寸线：南山柱外 2.3 米
const guides = {
  // 金箱斗底槽：外圈檐柱和里圈内柱之间是外槽，里圈以内是内槽
  cao: {
    items: [
      { t: 'zone', rings: [rect(XS[0], XS[N], -Db, Db), rect(XS[1], XS[N - 1], -D1, D1)], label: '外槽', at: [(XS[N - 1] + XS[N]) / 2, G, 0] },
      { t: 'zone', rings: [rect(XS[1], XS[N - 1], -D1, D1)], label: '内槽', strong: true, at: [0, G, 0] },
    ] as GuideItem[],
    note: '外圈是檐柱，往里退一间是内柱一圈',
  },
  // 面阔七间：编号、明间、尽间、每间的实测开间
  bays: {
    items: [
      { t: 'zone', rings: [rect(XS[3], XS[4], -Db, Db)], label: '明间', strong: true, at: [(XS[3] + XS[4]) / 2, G, 0] },
      { t: 'zone', rings: [rect(XS[0], XS[1], -Db, Db)], label: '尽间', at: [(XS[0] + XS[1]) / 2, G, 0] },
      { t: 'zone', rings: [rect(XS[N - 1], XS[N], -Db, Db)], label: '尽间', at: [(XS[N - 1] + XS[N]) / 2, G, 0] },
      ...BAYS.map((_, i) => ({ t: 'num', at: [(XS[i] + XS[i + 1]) / 2, G, Db - 1.3], label: String(i + 1), strong: i === 3 })),
      ...BAYS.map((v, i) => ({ t: 'dim', a: [XS[i], G, FRONT], b: [XS[i + 1], G, FRONT], label: meters(v) })),
    ] as GuideItem[],
    note: '前檐七间从北往南编号；尺寸线上是参数表里的实测开间（米）',
  },
  // 进深四间：每间取四间的实测均值
  depth: {
    items: [0, 1, 2, 3].map((k) => ({ t: 'dim', a: [SIDE, G, Db - k * D1], b: [SIDE, G, Db - (k + 1) * D1], label: meters(MODEL.params.depth.value as number) })) as GuideItem[],
    note: '进深四间，每间取四间实测的均值',
  },
};

startViewer({
  name: 'foguang',
  tourParts: { 铺作: 'ang', 梁架: 'pingan' },
  // 外檐柱头铺作：两跳华栱、两跳下昂（参数表 huagong、ang 的说明；建筑页拆结构“斗拱”那条逐跳点亮）
  jumps: frontJumps(),
  // 从南边（+x）正对前檐明间南侧那根檐柱的柱头铺作看侧面；建筑页配横剖，剖切面在这朵斗拱南边一点，整朵留在剖面前
  jumpsPose: () => {
    // 小屏把柱头挪向右侧，给左下方的说明让出空间。
    const small = innerWidth < 495 && innerHeight < 755 && document.body.classList.contains('lecture');
    const space = Math.max(200, (innerHeight + 45) * .58 - 90);
    const z = Db + (small ? Math.max(1.55, 2.24 + (212 - innerWidth/2)*7.45/space) : innerWidth < 520 ? 1.55 : 0.9);
    const distance = innerWidth >= 520 && innerWidth < 850 ? 10 : 13;
    return { p: new THREE.Vector3(XS[4] + distance, H + 5.4, z), t: new THREE.Vector3(XS[4], H + 5.9, z) };
  },
  build: buildFoguangAsync,
  table: MODEL,
  fen: FEN,
  basisDesc: {
    实测: '论文里三维扫描或手工实测的数（今天的现状），和梁思成 1937 年量的数',
    材分推算: '论文作者由实测均值推出的整数“分°”',
    修缮做法: '后代修缮时定下的做法',
    推测: '资料里没有，按《营造法式》比例或照片估计',
  },
  pose(v) {
    switch (v) {
      case 'front':
        return { p: new THREE.Vector3(0, H + 2.6, Db + 46), t: new THREE.Vector3(0, H + 6, 0) };
      case 'corner':
        // 从西北角看（殿朝西，站在殿前北在左手），和照片 03 的方向一样
        return { p: new THREE.Vector3(-38, H + 9, 40), t: new THREE.Vector3(0, H + 5.5, 0) };
      case 'eave':
        return { p: new THREE.Vector3(-Wb * 0.3, H + 1.7, Db + 9.5), t: new THREE.Vector3(-Wb * 0.62, H + 6.6, Db + 0.6) };
      case 'inside':
        return { p: new THREE.Vector3(-3.2, H + 1.6, Db - 1.4), t: new THREE.Vector3(2, H + 6.8, -3.5), fov: 64 };
      case 'top':
        return { p: new THREE.Vector3(30, H + 44, 40), t: new THREE.Vector3(0, H + 4, 0) };
    }
  },
  columnInfo(colId) {
    const c = COLUMNS.find((k) => k.id === colId)!;
    return `<b>${colId}</b> ${ROW[c.row]}第 ${c.i} 缝（自北向南 0–7）· ${c.ring === 'outer' ? '檐柱' : '内柱'} · 柱头标高 ${Math.round(c.top * 10000) / 10} 毫米 · 直径约 ${Math.round(c.dia * 1000)} 毫米${c.plain ? '。柱头没有卷杀，比别的柱子矮，论文推断是后代换的' : ''}`;
  },
  // 拍摄位置按照片里柱子的柱头、柱脚和台明两个角（位置、高度都是实测值）用最小二乘反推：
  // [x, y, z, 水平转角, 俯仰, 竖直视角（度）, 侧倾]
  photoPoses: {
    // 照片 02 是正面仰拍近景，只看得到 B2–B5 四个柱头和明间门洞两边，单靠这些远近和视角分不开；
    // 竖直视角按原图的拍摄信息（全画幅、17 毫米）取 70.9°，再反推位置
    '02': {
      q: [0.0223, 2.2131, 16.0522, 0.0063, 0.4392, 70.9, -0.0015],
      say: '斗拱托着的橑檐槫对得上。檐椽头在照片里比模型低 10 到 15 厘米，斗拱在照片里更粗壮。',
      note: '按前檐 B2–B5 四个柱头和明间门洞两边的竖线反推拍摄位置，视角按原图拍摄信息（全画幅相机、17 毫米镜头）定，残差约 3 像素（照片宽 1400 像素），明间两根柱头左右差到 8 像素。对照结果：橑檐槫上皮和照片相差不到 3 像素；檐椽头下皮照片比模型低约 10–15 像素（这里离相机约 6 米，合 0.1–0.15 米），在画面最上边，广角镜头的畸变也有影响。斗拱照片里显得更粗壮。',
    },
    '03': {
      q: [-21.1556, 2.1138, 20.1709, -0.7246, 0.2811, 71.252, 0.0106],
      say: '北面檐口近处对得上，越远偏差越大，到 0.2 米上下；正面檐椽头差 0.1 米多。西北檐角和屋脊被松树挡住，比不了。',
      note: '按前檐四根柱子的柱头、柱脚和台明北面两个角反推拍摄位置，残差约 5 像素（照片宽 1400 像素）。对照结果：前檐檐椽头在照片上比模型高约 10 像素（这里离相机约 10 米，合 0.1 米多）；北山檐口的瓦边近处和照片重合，越远模型越往里，最多约 10 像素（离相机约 20 米，合 0.2 米上下）。西北檐角、正脊和鸱吻被松树挡住，翼角起翘和脊上的兽另按共享资源上的两张照片量。台明高度没有可靠出处，按 0.74 米推测，会让整体上下差几个像素。',
    },
  },
  maxDistance: 150,
  guides,
  miniBack: 1.1,
});
