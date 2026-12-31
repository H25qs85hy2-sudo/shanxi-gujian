export const pairView = (roof: boolean) =>
  roof
    ? { width: 80, top: 34, bottom: -28, tilt: 0.62, yaw: 0.46 }
    : { width: 80, top: 29, bottom: -11, tilt: 0.17, yaw: 0.27 };

// 运镜中保持渲染缓冲区大小不变，避免逐帧重新分配显存。俯角与视线中心同步变化。
export function orbitView(k: number, plan = 0) {
  const a = pairView(false),
    b = pairView(true);
  const half = (b.top - b.bottom) / 2;
  // 柱网的中心就是平面原点。接近垂直俯视时仍为相机的上方向保留微小余量。
  const center = ((a.top + a.bottom) * (1 - k) + (b.top + b.bottom) * k) * (1 - plan) / 2;
  const tilt = a.tilt + (b.tilt - a.tilt) * k;
  return { width: a.width, top: center + half, bottom: center - half, tilt: tilt + (Math.PI / 2 - 0.001 - tilt) * plan };
}

// 上下排列与左右排列之间沿弧线分开走，转向时同步收景，给两座殿的出檐和月台留空间。
export function pairPath(boxes: DOMRect[][], index: number, pitch: number, plan: number, settle: number) {
  const here = boxes[index];
  const weights = [(1 - pitch) * (1 - plan), pitch * (1 - plan), plan];
  const side = weights.reduce((sum, w, j) => {
    const [a, b] = boxes[j] ?? here;
    return sum + (Math.abs(a.left - b.left) > a.width / 2 ? w : 0);
  }, 0);
  const arc = 1 / Math.hypot(side, 1 - side);
  const pull = (1 - 0.35 * (1 - (1 - plan) ** 3) * (1 - settle)) * (1 - 1.1 * side * (1 - side));
  return here.map((base, i) => {
    let x = 0, y = 0, size = 0;
    weights.forEach((w, j) => {
      if (!w) return;
      const pair = boxes[j] ?? here;
      const r = pair[i], other = pair[1 - i];
      // 两个框同宽同高。按各自的中心点计算，不能让上下布局的间距带进左右布局。
      x += w * (r.left + r.width / 2 + (r.left - other.left) * (arc - 1) / 2);
      y += w * (r.top + r.height / 2 + (r.top - other.top) * (arc - 1) / 2);
      // SVG 横向 700 单位对应 70 米，转为同一正交画幅。
      size += w * r.width * (j === 2 ? pairView(false).width / 70 : 1);
    });
    const fit = (r: DOMRect, width: number) => {
      const dx = x - r.left - r.width / 2;
      const dy = y - r.top - r.height / 2;
      return `translate(${dx}px, ${dy}px) scale(${pull * size / Math.max(1, width)})`;
    };
    const grid = boxes[2]?.[i];
    return { model: fit(base, base.width), grid: grid && fit(grid, grid.width * pairView(false).width / 70) };
  });
}
