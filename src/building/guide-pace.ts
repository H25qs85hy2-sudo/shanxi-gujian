// 每帧只取页面最终的位置。慢读沿用各建筑的完整镜头，快滚时缩短追赶，
// 刚折返的一小段时间内响应更快，避免上一段惯性继续把镜头往远处带。
export type GuidePace = { move: number; track: number };

export function guidePace() {
  let y = scrollY;
  let at = -Infinity;
  let direction = 0;
  let reverseUntil = 0;
  return {
    reset() {
      y = scrollY;
      at = -Infinity;
      direction = reverseUntil = 0;
    },
    read(): GuidePace | undefined {
      const now = performance.now();
      const delta = scrollY - y;
      const elapsed = now - at;
      y = scrollY;
      if (!delta) return;
      const sign = Math.sign(delta);
      if (Math.abs(delta) >= 3) {
        if (elapsed < 240 && direction && sign !== direction) reverseUntil = now + 140;
        direction = sign;
      }
      at = now;
      if (now < reverseUntil) return { move: 185, track: 64 };
      // 用每秒滚过的屏数判断，单次大幅翻页也适用。
      const speed = Math.abs(delta) * 1000 / (innerHeight * Math.max(8, Math.min(90, elapsed)));
      if (speed < 1.6) return;
      const k = Math.min(1, (speed - 1.6) / 4);
      return { move: Math.round(460 - 210 * k), track: Math.round(126 - 44 * k) };
    },
  };
}
