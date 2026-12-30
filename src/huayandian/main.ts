// 华严寺大雄宝殿：按周乾 2023 年论文里的尺寸生成的示意模型（四座单檐庑殿殿共用 src/wudian/）。
import { upper } from './reading';
import model from '../../data/models/huayandian.json';
import { rect, ring } from '../model/guides';
import type { ModelTable } from '../model/kit';
import type { GuideItem } from '../model/viewer';
import { basisDesc, startWudian } from '../wudian/page';

startWudian({
  name: 'huayandian',
  detailGuide: upper,
  table: model as unknown as ModelTable,
  indoors: 1.35,
  order: '从正面看自左向右，左手是南',
  corner: [-1, '东南角'],
  basisDesc: basisDesc('周乾 2023 年论文里写出的数，或从论文图上量的'),
  // 减柱：论文写两头尽间的梁架用六柱、中间七间用四柱。挑一缝尽间、一缝明间对着看，
  // 虚圈是照尽间那一缝的排法、这一缝本来会立内柱的地方（六缝都画圈太碎，也容易数成少了 24 根）。留下的内柱不在这些位置上（往中间挪了），
  // 所以只画“照尽间排会在哪”，不说少的是哪几根
  guides: ({ XS, ZS, platform }) => {
    const y = platform[0] + 0.02;
    const Db = ZS[0];
    const strip = (i: number, label: string, strong: boolean): GuideItem => ({
      t: 'zone', rings: [rect(y, XS[i - 1] - 1, XS[i - 1] + 1, -Db - 1, Db + 1)], label, strong, at: [XS[i - 1], y, Db + 2.4],
    });
    return {
      jianzhu: {
        items: [
          strip(2, '尽间六柱', false),
          strip(5, '中间四柱', true),
          ...ZS.slice(1, -1).map((z): GuideItem => ({ t: 'zone', rings: [ring(XS[4], y, z, 0.8)], ghost: true })),
        ],
        note: '圆圈：照尽间排法会立四根内柱，实际只立两根',
        noteOnPhone: true,
      },
    };
  },
  photoPoses: {
    // 竖直视角用镜头的真实值（全画幅、17 毫米、没裁过，24 毫米高的画面是 70.4°）；其余六个数由前檐六根柱的柱头和门洞两边的墙脚反推
    '02': {
      q: [0.419, 4.814, 36.732, 0.02, 0.114, 70.4352, 0.003],
      say: '柱头、斗拱和明间檐口都对得上。正脊在照片里比模型高一点，不到 0.3 米。',
      note: '竖直视角用原图记录的镜头（全画幅、17 毫米）算，70.4°；相机位置和仰角按前檐六根露出来的柱子的柱头、门洞两边墙脚的转角反推，残差约 2 像素（照片宽 1400 像素）。算出来相机在殿内地面以上约 0.8 米，正是人站在比台明低的月台上。对照结果：柱头、普拍枋、斗拱、橑檐槫、明间檐口都对得上，正脊上皮照片比模型高约 5 像素（不到 0.3 米）。室内地面到正脊正中上皮，周乾记为 17.4 米，这张照片反推约 19.8 米，模型取 19.5 米（推测）。',
    },
    '01': {
      q: [-86.0199, 25.5746, 37.4331, -1.1903, -0.1454, 19.8327, 0.0179],
      note: '从东南方向的高处俯看。相机的七个数按前檐墙脚的七个转折、墙顶、两个檐角、正脊两端和前檐、山面的檐口线一起反推，出檐、檐口高、正脊的高和长都放开，残差约 2.2 像素（照片宽 1400 像素）。求出来瓦当离檐柱中线约 3.5–3.75 米（模型 3.7 米），两个鸱吻外缘相距约 27.4 米（模型 26.2 米），室内地面到正脊正中上皮约 19.4 米（模型取 19.5 米，属推测，周乾记为 17.4 米）。还差的：山面檐口模型低约 0.2 米，戗脊中段模型低约 0.5 米。',
    },
  },
});
