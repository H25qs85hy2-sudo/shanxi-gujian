// 地图有两种画法：立体地形（terrain3d.ts）和平面示意图（svgview.ts）。
// 筛选、名片、标签和悬浮卡由 main.ts 统一管理，两种画法只负责把点画出来、告诉 main 点在屏幕上的哪里。
import type { Region, Unit } from './data';

export interface PointState {
  /** 符合筛选 */
  shown: boolean;
  /** 时间轴上已经亮起 */
  lit: boolean;
}

export interface MapView {
  /** 视图的根元素，切换时显示或隐藏 */
  readonly el: HTMLElement | SVGElement;
  show(on: boolean): void;
  setPoints(states: Map<string, PointState>): void;
  setSelected(id: string | null, fromCover?: boolean): void;
  /** 有片区筛选时，其余片区变淡 */
  setRegions(picked: Set<Region>): void;
  /** 画建议路线：每条是按到访先后排的 [经度, 纬度]；空数组就不画 */
  setRoutes(lines: [number, number][][]): void;
  fitTo(list: Unit[]): void;
  /** 平面图从探索列表或搜索结果进入名片 */
  focusUnit?(u: Unit): void;
  /** 眼下的镜头（立体图是看的中心、相机位置、是否俯视；平面图是框），存进浏览记录，后退时摆回来 */
  camState?(): number[];
  setCamState?(s: number[]): void;
  /** 点不在画面 above 到 below（像素，从画面顶算）这一段时，把地图上下挪到它刚好露出来，大小不变；立体地图没有，它自己会飞过去 */
  reveal?(id: string, above: number, below: number, ms: number): void;
  /** 飞回存下的镜头（关掉名片时用）；平面图上只上下挪过的滑回去，别的直接摆 */
  flyBack?(s: number[]): void;
  /** 回到看全省；now 为真时不飞，直接到 */
  reset(now?: boolean, duration?: number): void;
  /** 首页开场：从全省正上方高处一路落到斜看全省，用时 dur 毫秒；平面图没有 */
  intro?(dur: number): void;
  zoom(factor: number): void;
  /** 绕竖轴转视角（度）；平面图没有 */
  rotate?(deg: number): void;
  /**
   * 画面被盖住的地方（像素）：看全省时把全省摆在露出来的那一块中间。手机上是上下的按钮、提示；电脑上是右边浮着的右栏（right 为负数时是左边让出，封面上给竖排标题）。
   * animate：让开的过程用多少毫秒（进地图时和镜头一起走），0 是立刻。平面图只管上下、立刻让（它的框直接让出右栏，见 map.css）
   */
  setInsets?(top: number, bottom: number, right?: number, animate?: number): void;
  /**
   * 封面只看重点：on 时收起界线、市名和地图针，off 时恢复。ms 是针的渐变毫秒数；航线由 tour 单独播放。平面图没有
   */
  spotlight?(on: boolean, ms: number): void;
  /** 封面航线：镜头沿航线飞（最后拉高看全省），走到一处 S/A 级调一次 onReach，走完（或被打断）调 onDone。平面图没有 */
  tour?(onReach: (id: string) => void, onDone: () => void, onEnd?: () => void): void;
  /** 封面航线的线头（第一个）和它前面一段线在屏幕上的位置，航线没在走时是空的；平面图没有 */
  routeAhead?(): readonly { x: number; y: number }[];
  /** 镜头停在封面最后的位置（全省）时，点的地面那一点在屏幕上的位置；平面图没有 */
  finalPos?(id: string): { gx: number; gy: number } | null;
  /** 镜头停在全省时，省界（最大的一圈，抽稀过）在屏幕上的折线；封面排图时不让图出省界 */
  finalOutline?(): [number, number][] | null;
  /** 封面上镜头极慢地左右漂；平面图没有 */
  drift?(on: boolean): void;
  /** 封面上画布往上多画几像素，伸到页头底下；0 收回 */
  setBleed?(px: number): void;
  /** 图签有交互或动画时，样片的地形漂移也逐帧渲染，让小印和地面同步 */
  setCoverBusy?(busy: boolean): void;
  /** 取景正过渡时，样片的图签也逐帧跟上 */
  coverMoving?(): boolean;
  /** 在斜看和俯视之间切换，返回切换后是否俯视；平面图没有 */
  toggleTilt?(): boolean;
  /** 点在地图容器里的位置（像素）；看不见时返回 null */
  /** 点在屏幕上的位置：x、y 是针头（r 是针头半径），gx、gy 是地面那一点（立体地图才有） */
  screenPos(id: string): { x: number; y: number; r: number; gx?: number; gy?: number } | null;
  /**
   * 选中的建筑立在哪儿（stand.ts）：x、y 是地面那一点；k 是镜头离它比看全省近多少倍；s 是不是旗舰；
   * landed 是飞过去的镜头快落定了（没在飞也算）；low 是斜着看、没在俯视。平面图没有
   */
  standAt?(id: string): { x: number; y: number; k: number; s: boolean; landed: boolean; low: boolean } | null;
  /** 立着建筑图的那一点把针收掉，null 是恢复；平面图没有 */
  setStanding?(id: string | null): void;
  /** 画面上这一处被立着的建筑图盖住：点它算点选中的那座，不会点到图后面的针；平面图没有 */
  setMask?(hit: (x: number, y: number) => boolean): void;
  /** 各市名字该摆在屏幕上哪儿：off 是不在选中的片区里，holds 看屏幕上这一点在不在这个市的地界里；平面图没有，它自己写在图上 */
  cities?(): { name: string; x: number; y: number; off: boolean; holds(x: number, y: number): boolean }[];
  /** 0 = 看全省，1 = 放得很大。用来决定显示多少标签 */
  detail(): number;
  /** 视图变化（拖动、缩放、动画）后加一，标签据此重排 */
  version(): number;
  onHover(cb: (id: string | null, x: number, y: number) => void): void;
  onPick(cb: (id: string | null) => void): void;
}


/** 名录名字太长的（如五台山建筑群），标签只取括号前面 */
export const shortName = (name: string) => name.replace(/（.*$/, '');

export const REGION_COLOR: Record<Region, string> = {
  晋北: '#5f7d8c',
  晋中: '#a0763a',
  晋东南: '#6f8a4e',
  晋南: '#9c3b2e',
};

/**
 * 地图上分几档显示：S = 已定的 S 级，S? = 候选清单建议 S 级（最终层级待定），A = 已定或建议的 A 级，B = 其余国保。
 */
export type Rank = 'S' | 'S?' | 'A' | 'B';
export function rankOf(u: Unit): Rank {
  const c = u.curated;
  if (c?.tier === 'S') return 'S';
  if (c?.tier === 'A') return 'A';
  if (c?.suggested === 'S') return 'S?';
  if (c?.suggested === 'A') return 'A';
  return 'B';
}
/** 对读者的层级叫法（2026-12-13 按外部评估 4.4）：S 旗舰、A 标准、其余是名录；数据里仍是 S、A、B */
export const TIER_NAME: Record<string, string> = { S: '旗舰', A: '标准' };
/** 名片和悬浮卡上的层级字样：作者定了的写“旗舰”“标准”，只是候选清单建议的写“建议旗舰”；B 档不写 */
export function rankLabel(u: Unit): string {
  const c = u.curated;
  if (rankOf(u) === 'B') return '';
  return c?.tier ? TIER_NAME[c.tier] : `建议${TIER_NAME[c?.suggested ?? ''] ?? ''}`;
}

/** 点的大小（屏幕像素，半径） */
const RADIUS: Record<Rank, number> = { S: 7.5, 'S?': 7.5, A: 5.6, B: 3.2 };
export const pointRadius = (u: Unit) => RADIUS[rankOf(u)];
