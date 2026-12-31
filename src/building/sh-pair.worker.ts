import { setPhotoBase } from '../roof/textures';
import { pairRenderer } from './sh-pair';
import type { PairRequest } from './sh-sync';

const port = self as unknown as Worker;
let targets: OffscreenCanvas[];
port.onmessage = async ({ data }: MessageEvent<PairRequest>) => {
  try {
    if (data.base) setPhotoBase(data.base);
    if (data.targets) targets = data.targets;
    // 建模与首帧绘制在同一个任务里接续，不用等页面再次测量、排版和回传指令。
    const render = await pairRenderer();
    render(targets, data.roof, data.yaw, data.density, data.pitch, data.plan);
    port.postMessage({ ok: true });
  } catch (e) {
    port.postMessage({ ok: false, reason: String(e) });
  }
};
