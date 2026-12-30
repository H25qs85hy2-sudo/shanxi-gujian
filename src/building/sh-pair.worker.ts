import { setPhotoBase } from '../roof/textures';
import { pairRenderer } from './sh-pair';
import type { PairRequest } from './sh-sync';

const port = self as unknown as Worker;
const views = new Map<boolean, OffscreenCanvas[]>();
port.onmessage = async ({ data }: MessageEvent<PairRequest>) => {
  try {
    if (data.base) setPhotoBase(data.base);
    if (data.targets) views.set(data.roof, data.targets);
    // 建模与首帧绘制在同一个任务里接续，不用等页面再次测量、排版和回传指令。
    const render = await pairRenderer();
    render(views.get(data.roof)!, data.roof, data.yaw, data.density);
    port.postMessage({ ok: true });
  } catch (e) {
    port.postMessage({ ok: false, reason: String(e) });
  }
};
