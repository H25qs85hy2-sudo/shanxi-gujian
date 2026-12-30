import { readTexture } from './read-texture';
/**
 * 后台线程里给照片贴图降饱和、降对比度（2026-12-15，外部评估 8.4）。
 * 读图、解码、逐像素算都在这里，主线程只收一份算好的像素。算法和 textures.ts 的 desaturated 一字不差，结果逐像素一样。
 */
self.onmessage = async (
  e: MessageEvent<{ id: number; url: string; saturation: number; contrast: number; priority?: RequestPriority }>,
) => {
  const { id, url, saturation, contrast, priority } = e.data;
  try {
    const data = await readTexture(url, saturation, contrast, priority);
    const px = data.data;
    (self as unknown as Worker).postMessage({ id, data }, [px.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
