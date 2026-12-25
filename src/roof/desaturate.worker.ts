/**
 * 后台线程里给照片贴图降饱和、降对比度（2026-12-15，外部评估 8.4）。
 * 读图、解码、逐像素算都在这里，主线程只收一份算好的像素。算法和 textures.ts 的 desaturated 一字不差，结果逐像素一样。
 */
self.onmessage = async (e: MessageEvent<{ id: number; url: string; saturation: number; contrast: number; priority?: RequestPriority }>) => {
  const { id, url, saturation, contrast, priority } = e.data;
  try {
    const res = await fetch(url, { priority });
    if (!res.ok) throw new Error(String(res.status));
    const bitmap = await createImageBitmap(await res.blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;
    let mean = 0;
    // 不用调色的只借这里读图、解码
    const tint = saturation < 1 || contrast < 1;
    for (let i = 0; tint && i < px.length; i += 4) mean += 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
    mean /= px.length / 4;
    for (let i = 0; tint && i < px.length; i += 4) {
      const grey = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
      const g2 = mean + (grey - mean) * contrast;
      for (let c = 0; c < 3; c++) px[i + c] = g2 + (px[i + c] - grey) * saturation * contrast;
    }
    (self as unknown as Worker).postMessage({ id, data }, [px.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
