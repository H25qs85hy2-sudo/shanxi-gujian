// 三种版式的判断，样式和脚本共用这一处：脚本 import 这里的常量，样式里写 @media (--stack) 这样的名字，
// 构建时由 vite.config.ts 换成下面的条件。
// 平板、手机都认触屏（pointer: coarse）：电脑上把窗口拖成一样的大小，仍是电脑的版式。

/** 平板竖着拿 */
export const TALL = '(max-width: 1024px) and (orientation: portrait) and (pointer: coarse)';
/** 手机横过来：又宽又矮，左右分栏，不能上下叠。480 宽以下的不算：那是竖着的手机里嵌着的小框 */
export const LYING = '(min-width: 480px) and (max-height: 480px) and (orientation: landscape) and (pointer: coarse)';
/** 画面在上、内容在下（地图页、模型页、屋顶变形器）：竖着的手机、窄窗口、竖着的平板 */
export const STACK = `(max-width: 479px), (max-width: 760px) and (orientation: portrait), (max-width: 760px) and (min-height: 481px), (max-width: 760px) and (pointer: fine), (max-width: 760px) and (pointer: none), ${TALL}`;
/** STACK 的反面：画面在左、内容在右 */
const SIDE = `(min-width: 1025px), (min-width: 761px) and (orientation: landscape), (min-width: 761px) and (pointer: fine), (min-width: 761px) and (pointer: none), ${LYING}`;
/** 封面用手机的构图（标题横排、只放旗舰）：窄窗口和横过来的手机 */
export const SMALL_COVER = `(max-width: 760px), ${LYING}`;

export const MEDIA: Record<string, string> = { stack: STACK, side: SIDE, tall: TALL, lying: LYING, 'small-cover': SMALL_COVER };
