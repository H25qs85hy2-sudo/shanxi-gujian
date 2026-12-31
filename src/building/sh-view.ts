export const pairView = (roof: boolean) =>
  roof
    ? { width: 80, top: 34, bottom: -28, tilt: 0.62, yaw: 0.46 }
    : { width: 80, top: 29, bottom: -11, tilt: 0.17, yaw: 0.27 };

// 运镜中保持渲染缓冲区大小不变，避免逐帧重新分配显存。俯角与视线中心同步变化。
export function orbitView(k: number) {
  const a = pairView(false),
    b = pairView(true);
  const half = (b.top - b.bottom) / 2;
  const center = ((a.top + a.bottom) / 2) * (1 - k) + ((b.top + b.bottom) / 2) * k;
  return { width: a.width, top: center + half, bottom: center - half, tilt: a.tilt + (b.tilt - a.tilt) * k };
}
