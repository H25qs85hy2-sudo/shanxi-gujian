// 纹理绘制只用 2D 接口，后台线程没有 DOM。
export function textureCanvas() {
  return typeof document === 'undefined'
    ? (new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement)
    : document.createElement('canvas');
}
