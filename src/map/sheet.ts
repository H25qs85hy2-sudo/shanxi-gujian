// 手机上的名片改成贴底面板（2026-12-16，外部评估 10.1）。
// 原来手机上名片排在地图下面，点了一座页面往下滚，地图就看不见了。现在画面在上、内容在下的版式（src/mq.ts 的 STACK）名片贴在屏幕底部，三档高度：
//   收起  约 15%：名字、地区、年代
//   半开  约 45–60%：照片或 3D、可滚动查看特点和入口
//   全开  约 85%：三句话、出处、名录
// 顶上一条握把可以上下拖（松手按位置和速度落到最近的一档），旁边“展开”“收起”两个按钮，不会拖也能换档。
// 只有握把这一条响应拖动；名片内容照常上下滚，地图照常平移缩放，三样手势不打架。
// 每换一档告诉地图（onChange），地图把被盖住的那一截让出来，选中的点摆在露出来的那段中间。

import { STACK } from '../mq';

export type SheetState = 'peek' | 'half' | 'full';
const ORDER: SheetState[] = ['peek', 'half', 'full'];
const NAMES: Record<SheetState, string> = { peek: '收起', half: '半开', full: '全开' };

export const SHEET_MQ = matchMedia(STACK);

/** 三档的高度（像素），按可视区域高度算；收起那档至少要放得下名字和年代 */
function heights(): Record<SheetState, number> {
  const h = window.visualViewport?.height ?? innerHeight;
  // 窄屏半开时，让窗内的屋顶露出来，同时让地图保留可观察的高度。
  const half = innerWidth <= 540 ? Math.max(h * 0.45, Math.min(h - 270, h * 0.60, 192 + (innerWidth - 32) * 0.61)) : h * 0.45;
  return { peek: Math.round(Math.max(h * 0.15, 150)), half: Math.round(half), full: Math.round(h * 0.85) };
}

export const GRIP_HTML = `<div class="sheet-grip">
  <span class="sheet-bar" aria-hidden="true"></span>
  <span class="sheet-steps" role="group" aria-label="名片高度">
    <button type="button" class="sheet-step" data-step="1">展开</button>
    <button type="button" class="sheet-step" data-step="-1">收起</button>
  </span>
  <button type="button" class="sheet-close" aria-label="关闭名片">×</button>
</div>`;

export interface Sheet {
  /** 名片换了内容（innerHTML 重写后）重新接上握把 */
  attach(): void;
  /** 打开成面板；已经开着的保持原档，收起的升到半开 */
  open(): void;
  close(): void;
  state(): SheetState | null;
  /** 面板盖住屏幕的上沿（像素，从可视区域顶算）；全开或没开时返回 null */
  coverTop(): number | null;
}

export function createSheet(card: HTMLElement, onChange: (animateMs: number) => void, onClose: () => void): Sheet {
  let cur: SheetState | null = null;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const apply = (s: SheetState, ms = reduce ? 0 : 320) => {
    cur = s;
    card.dataset.sheet = s;
    card.style.height = `${heights()[s]}px`;
    card.style.transition = ms ? '' : 'none';
    // 页面底部留出面板的高度，下面的列表滚到底也不被盖住
    document.documentElement.style.setProperty('--sheet-h', `${heights()[s]}px`);
    for (const b of card.querySelectorAll<HTMLButtonElement>('.sheet-step')) {
      const k = ORDER.indexOf(s) + Number(b.dataset.step);
      b.disabled = k < 0 || k >= ORDER.length;
      b.setAttribute('aria-label', `${b.dataset.step === '1' ? '展开' : '收起'}名片（现在是${NAMES[s]}）`);
    }
    if (s === 'peek') card.scrollTop = 0;
    onChange(ms);
  };

  const step = (d: number) => {
    if (!cur) return;
    const k = Math.min(ORDER.length - 1, Math.max(0, ORDER.indexOf(cur) + d));
    apply(ORDER[k]);
  };

  // ---- 拖握把 ----
  let drag: { y: number; h: number; t: number; lastY: number; lastT: number; v: number; moved: boolean } | null = null;
  const down = (e: PointerEvent) => {
    if (!cur || (e.target as Element).closest('button')) return;
    drag = { y: e.clientY, h: card.offsetHeight, t: e.timeStamp, lastY: e.clientY, lastT: e.timeStamp, v: 0, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    card.style.transition = 'none';
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const dy = e.clientY - drag.y;
    if (Math.abs(dy) > 4) drag.moved = true;
    const hs = heights();
    const h = Math.min(hs.full + 24, Math.max(hs.peek - 30, drag.h - dy));
    card.style.height = `${h}px`;
    const dt = e.timeStamp - drag.lastT;
    if (dt > 0) drag.v = 0.7 * ((drag.lastY - e.clientY) / dt) + 0.3 * drag.v; // 往上为正，像素每毫秒
    drag.lastY = e.clientY;
    drag.lastT = e.timeStamp;
  };
  const up = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    card.style.transition = '';
    if (!d.moved) {
      // 点了握把没拖：往上升一档，全开时落回半开
      apply(cur === 'full' ? 'half' : ORDER[ORDER.indexOf(cur!) + 1]);
      return;
    }
    // 松手：当前高度加上一点惯性，落到最近的一档；往下甩得很快、已经低于收起那档就关掉
    const hs = heights();
    const h = card.offsetHeight + d.v * 180;
    if (h < hs.peek - 40 && d.v < -0.4) {
      onClose();
      return;
    }
    const best = ORDER.reduce((a, b) => (Math.abs(hs[b] - h) < Math.abs(hs[a] - h) ? b : a));
    apply(best);
  };

  const attach = () => {
    const grip = card.querySelector<HTMLElement>('.sheet-grip');
    if (!grip) return;
    grip.addEventListener('pointerdown', down);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
    for (const b of grip.querySelectorAll<HTMLButtonElement>('.sheet-step')) b.addEventListener('click', () => step(Number(b.dataset.step)));
    grip.querySelector('.sheet-close')!.addEventListener('click', onClose);
    if (cur) apply(cur, 0);
  };

  // 转屏、地址栏收放：按新高度重算这一档
  const refit = () => cur && apply(cur, 0);
  window.visualViewport?.addEventListener('resize', refit);
  window.addEventListener('resize', refit);

  return {
    attach,
    open() {
      card.classList.add('sheet');
      apply(cur && cur !== 'peek' ? cur : 'half', cur ? 320 : 0);
    },
    close() {
      cur = null;
      card.classList.remove('sheet');
      card.removeAttribute('data-sheet');
      card.style.height = '';
      card.style.transition = '';
      document.documentElement.style.removeProperty('--sheet-h');
      onChange(reduce ? 0 : 320);
    },
    state: () => cur,
    coverTop() {
      if (!cur || cur === 'full') return null;
      // 按这一档的目标高度算，不量正在过渡的高度
      return (window.visualViewport?.height ?? innerHeight) - heights()[cur];
    },
  };
}
