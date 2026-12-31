export type Side = 'front' | 'side';
export type Mode = 'row' | 'overlay' | 'split';

/** 剪影取整个模型的投影包围盒，含台基和月台。 */
export const SIZE_NOTE = '宽取当前视角下模型最宽处，高从地面量到模型最高处，均含台基。';
export const TOWER_NOTE = '应县木塔的宽度含月台，月台伸出量为推测。';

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
/** 浓淡：并排时“示意”的画淡；叠在一起时大的在后面、淡，小的在前面、实（depth 从 0 最后面到 1 最前面） */
export const opacityFor = (overlay: boolean, precision: string, depth = 1) => overlay ? 0.32 + 0.5 * depth : precision === '示意' ? 0.55 : 1;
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
