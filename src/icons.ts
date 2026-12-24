// 全站图标：一套自画的线描，24×24 画框、1.5 像素线宽、圆头圆角，颜色跟着文字走（currentColor）。
// 每个图标里点一笔朱砂的部分加 class="a"（style.css 的 .icon .a），按钮选中变实心时它跟着变成底色上的字色。
// 用法：button.innerHTML = icon('rotateLeft') + '<span>向左转</span>'；只有图标的按钮要写 aria-label 或 title。

const P = {
  /** 立体地图：山形加地平线 */
  terrain: '<path d="M3 18l5-8 4 5 3-4 6 7z"/><path class="a" d="M3 21h18"/>',
  /** 平面图：折页地图 */
  plan: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  /** 逆时针转 */
  rotateLeft: '<path d="M4 12a8 8 0 1 0 3-6.2"/><path class="a" d="M7 2v4h4"/>',
  /** 顺时针转 */
  rotateRight: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path class="a" d="M17 2v4h-4"/>',
  /** 斜看 / 俯视切换：眼睛在上方看一块板 */
  tilt: '<path d="M3 17l9 4 9-4-9-4z"/><path class="a" d="M12 3v7M9 7l3 3 3-3"/>',
  /** 回到全貌：准星 */
  home: '<circle class="a" cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  zoomIn: '<path d="M12 5v14M5 12h14"/>',
  zoomOut: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path class="a" d="M16 16l5 5"/>',
  /** 图例：三行字加一个色点 */
  legend: '<path d="M4 6h16M4 12h10M4 18h13"/><circle class="a" cx="19" cy="12" r="1.5"/>',
  play: '<path class="a" d="M8 5l11 7-11 7z"/>',
  pause: '<path class="a" d="M8 5v14M16 5v14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  /** 拆开：屋顶抬起 */
  explode: '<path d="M4 9l8-5 8 5"/><path d="M6 13h12M6 17h12"/><path class="a" d="M12 20v-3"/>',
  /** 剖切：殿身加一道虚线刀口 */
  cut: '<path d="M5 20V9l7-5 7 5v11z"/><path class="a" d="M2 13h20" stroke-dasharray="2 2"/>',
  /** 分层：叠起的三层 */
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12l9 5 9-5"/><path class="a" d="M3 16l9 5 9-5"/>',
  /** 右栏：画面加右边一栏（模型页收起、展开面板） */
  side: '<rect x="3" y="5" width="18" height="14" rx="2"/><path class="a" d="M15 5v14"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path class="a" d="M5 17l5-4 3 2 3-3 3 3"/>',
  /** 光线：太阳 */
  light: '<circle class="a" cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/>',
  /** 颜色：调色盘 */
  palette: '<path d="M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.5-3.3 2 2 0 0 1 1.5-3.2H18a3 3 0 0 0 3-3c0-4.7-4-8.5-9-8.5z"/><path d="M7.5 12h.1M9 7.5h.1M14 7h.1"/><path class="a" d="M17.5 10h.1"/>',
  view: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle class="a" cx="12" cy="12" r="2.5"/>',
  /** 建筑页：一座小殿 */
  building: '<path d="M6 21V5l6-2 6 2v16"/><path d="M6 9h12"/><path class="a" d="M10 21v-5h4v5"/>',
  pin: '<path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z"/><circle class="a" cx="12" cy="10" r="2.2"/>',
  // 翻开的书：建筑页“接着读”里的“听一段故事”
  book: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5"/><path d="M12 6.5C14 5 17 4.5 20.5 5v13c-3.5-.5-6.5 0-8.5 1.5"/><path class="a" d="M12 6.5v13"/>',
  // 时间轴事件（2026-12-14，外部评估 5.4）：建造、重建、修缮、考察（含发现）、保护、毁损
  evCreate: '<path d="M3 10l9-6 9 6"/><path d="M6 10v10M18 10v10M4 20h16"/><path class="a" d="M10 20v-5h4v5"/>',
  evRebuild: '<path d="M4 11l8-6 8 6M6 11v9h12v-9"/><path class="a" d="M12 19v-6M9.5 15.5L12 13l2.5 2.5"/>',
  evRepair: '<path d="M13 3.5l5.5 5.5-3 3L10 6.5z"/><path class="a" d="M12.5 9.5L4 18l2 2 8.5-8.5"/>',
  evFind: '<circle cx="11" cy="11" r="6.5"/><path class="a" d="M16 16l5 5"/>',
  evProtect: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path class="a" d="M9 12l2 2 4-4"/>',
  evLoss: '<rect x="4" y="4" width="16" height="16" rx="2"/><path class="a" d="M12 4l-2 5 3 3-2 4 1 4"/>',
} satisfies Record<string, string>;

export type IconName = keyof typeof P;

export function icon(name: IconName, label?: string) {
  const a11y = label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"';
  return `<svg class="icon" viewBox="0 0 24 24"${a11y} focusable="false">${P[name]}</svg>`;
}
