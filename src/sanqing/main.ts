// 永乐宫三清殿：按杜仙洲 1963 年文章里的尺寸生成的示意模型（四座单檐庑殿殿共用 src/wudian/）。
import { sanqing } from './reading';
import model from '../../data/models/sanqing.json';
import type { ModelTable } from '../model/kit';
import { basisDesc, startWudian } from '../wudian/page';

startWudian({
  name: 'sanqing',
  detailGuide: sanqing,
  table: model as unknown as ModelTable,
  indoors: 1.9,
  order: '自西向东',
  tourParts: { 铺作: 'ang' },
  corner: [1, '东南角'],
  basisDesc: basisDesc('杜仙洲 1963 年文章里写出的数'),
  photoPoses: {
    // 原图没有拍摄信息，竖直视角按手机主摄（原图 5712×4284）取 56.8°；相机高度定在 1.6 米（人站在殿前甬道上）
    '01': {
      q: [0.1679, 1.6, 35.4636, -0.0153, 0.2192, 56.8, -0.0032],
      say: '开间、出檐、翼角和屋脊照着这张照片调过，调完后明间檐口和两头檐角差在 0.15 米以内。',
      note: '按前檐八根柱子的柱头和中间四根的柱脚反推拍摄位置。原图没有拍摄信息，竖直视角按手机主摄取 56.8°；相机高度取 1.6 米（站在殿前甬道上）——只用柱子算，相机会跑到 8 米多高，但那样地面和屋顶都对不上。柱子残差约 4.5 像素（照片宽 1400 像素）。对照后改了参数：中间五间 4.35 米、两尽间 3.35 米；下昂每道把外跳压低 350 毫米，檐出 1.0 米，翼角起翘 1.5 米、冲出 0.4 米，正脊 2 米、每头多伸出 0.7 米，戗脊 1.2 米，龙吻脚抬高 0.9 米。改后明间檐口、两头翼角尖和照片相差 5 像素以内（约 0.15 米），正脊、戗脊、龙吻、垂兽、月台前沿和慢道也都压得上。',
    },
  },
});
