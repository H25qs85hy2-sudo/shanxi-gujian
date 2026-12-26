// 讲解标注的小工具（2026-12-14，外部评估 6.6）：各模型页 main.ts 用它们按参数表摆区块、尺寸线
type V3 = [number, number, number];

/** 地上 y 高处的一块矩形，四个角按顺序 */
export const rect = (y: number, x0: number, x1: number, z0: number, z1: number): V3[] => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];

/** 正八角形（一个面朝 +z）：side 是每面面阔（相邻两角柱中距），角点在柱中 */
export const octagon = (y: number, side: number): V3[] => {
  const r = side / 2 / Math.sin(Math.PI / 8);
  return Array.from({ length: 8 }, (_, k) => {
    const a = Math.PI / 8 + (k * Math.PI) / 4;
    return [r * Math.sin(a), y, r * Math.cos(a)] as V3;
  });
};

/** 地上的一个圆（十六边形） */
export const ring = (x: number, y: number, z: number, r: number): V3[] =>
  Array.from({ length: 16 }, (_, k) => [x + r * Math.sin((k * Math.PI) / 8), y, z + r * Math.cos((k * Math.PI) / 8)] as V3);

/** 毫米写成米，两位小数（先取整到厘米，免得 3.735 这类数被浮点舍错） */
export const meters = (mm: number) => (Math.round(mm / 10) / 100).toFixed(2);
