// 善化寺大雄宝殿：资料很少，按材广、椽架和《营造法式》推测的示意模型（四座单檐庑殿殿共用 src/wudian/）。
import { shanhua } from './reading';
import model from '../../data/models/shanhuadian.json';
import type { ModelTable } from '../model/kit';
import { basisDesc, startWudian } from '../wudian/page';

startWudian({
  name: 'shanhuadian',
  detailGuide: shanhua,
  table: model as unknown as ModelTable,
  indoors: 1.35,
  order: '自西向东',
  corner: [1, '东南角'],
  basisDesc: basisDesc('资料里写出的数或做法'),
  photoPoses: {
    '01': { q: [-7.5413, 6.4066, 33.9844, -0.3724, 0.0471, 58, -0.0081], say: '柱高、出檐、屋面坡度和正脊长度都是照着这张照片估的，对得上不能当作核对。左边的龙吻还没对准。', note: '照片没有镜头和日期的记录，又是斜着拍的近景。按前檐六根柱子的柱头、三根的柱脚反推拍摄位置，再加一个条件：正脊两头左右对称；竖直视角 58° 时合得最好，残差约 3 像素（照片宽 1400 像素）。各间怎么分、柱高、出檐、屋面坡度、正脊长度都是在这个机位上量的，所以对得上不算独立的校验。左边的龙吻还差约 20 像素；月台的边沿没有拍到。' },
  },
});
