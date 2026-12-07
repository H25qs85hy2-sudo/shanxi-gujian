export type Side = 'front' | 'side';
export type Mode = 'row' | 'overlay';

export interface Dimensions {
  w: number;
  h: number;
}

export interface Shape extends Dimensions {
  url: string;
}

/** 人的高度和画框宽度，单位为米。 */
export const PERSON = 1.7;
export const PERSON_WIDTH = 0.6;
export const PERSON_BODY = 'M8 19h14l4 30h-5l-1 36h-6l-1-28h-2l-1 28H4l-1-36H2z';

const TINTS = ['--ink', '--accent', '--qing', '--ochre', '--real'];
export const tintFor = (index: number) => TINTS[index % TINTS.length];
export const opacityFor = (overlay: boolean, precision: string) => overlay ? 0.5 : precision === '示意' ? 0.55 : 1;
export const formatMeters = (m: number) => m.toFixed(1);

/** 返回以米为单位的画幅和每座剪影的左边位置。 */
export function arrange(shapes: Dimensions[], overlay: boolean) {
  const gap = 3;
  const first = PERSON_WIDTH + gap;
  const widest = Math.max(...shapes.map((s) => s.w));
  let x = first;
  const lefts = shapes.map(({ w }) => {
    if (overlay) return first + (widest - w) / 2;
    const left = x;
    x += w + gap;
    return left;
  });
  return { lefts, spanW: overlay ? first + widest : x - gap, spanH: Math.max(PERSON, ...shapes.map((s) => s.h)) };
}
