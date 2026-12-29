import { icon } from '../icons';
import { Vector3 } from 'three';
import type { createStage } from '../stage';

export interface Jump {
  name: string;
  hint: string;
  at: Vector3; // 侧面落点，世界坐标（米）
}

const CN = ['一', '两', '三', '四', '五', '六', '七', '八'];

/** 文字固定在空白处，箭头随镜头投影。只在有逐跳讲解的模型上创建。 */
export function createJumpLabel(wrap: HTMLElement, stage: ReturnType<typeof createStage>, photoOn: () => boolean, length: number) {
  const note = document.createElement('p');
  note.className = 'nc-jump-note';
  note.hidden = true;
  const number = document.createElement('b');
  const part = document.createElement('strong');
  const hint = document.createElement('span');
  const count = document.createElement('small');
  const bar = document.createElement('span');
  bar.className = 'fg-player';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '逐跳播放');
  const items = Array.from(
    { length },
    (_, i) => `<button type="button" data-k="${i + 1}" aria-label="第${'一二三四'[i]}跳"><i>${i + 1}</i></button>`,
  ).join('');
  const left =
    '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M12 4l-6 6 6 6"/></svg>';
  bar.innerHTML = `<button type="button" data-k="prev" aria-label="上一跳">${left}</button>${items}<button type="button" data-k="next" aria-label="下一跳">${left}</button><button type="button" data-k="play"></button>`;
  const play = bar.querySelector<HTMLButtonElement>('[data-k=play]')!;
  for (const b of bar.querySelectorAll<HTMLButtonElement>('button')) {
    b.title = b.getAttribute('aria-label') || '';
    b.onclick = (e) => {
      e.stopPropagation();
      wrap.dispatchEvent(new CustomEvent('jump-action', { detail: b.dataset.k }));
    };
  }
  note.append(number, part, hint, count, bar);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'nc-jump-line');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path/><path/><path/>';
  const [halo, line, head] = svg.children;
  wrap.append(note, svg);
  const tip = new Vector3();
  let target: Vector3 | null = null;

  stage.beforeRender.push(() => {
    if (!target) return;
    const { left, right, bottom, top } = stage.inset;
    const w = wrap.clientWidth,
      h = wrap.clientHeight;
    const width = w - left - right,
      height = h - top - bottom;
    const compact = width < 630 || height < 460;
    wrap.classList.toggle('nc-jump-compact', compact);
    wrap.classList.toggle('nc-jump-smallmap', compact && width >= 495 && height >= 315);
    const bw = note.offsetWidth,
      bh = note.offsetHeight;
    const l = left + (compact ? 12 : 18);
    const desired = height * (width < 495 ? 0.7 : compact ? 0.6 : width < height * 1.12 ? 0.645 : 0.545);
    const t = top + Math.max(55, Math.min(height - bh - (bottom ? 8 : 50), desired));
    note.style.transform = `translate(${l}px, ${t}px)`;
    note.style.visibility = photoOn() ? 'hidden' : '';

    tip.copy(target).project(stage.camera);
    const x = ((1 + tip.x) * w) / 2,
      y = ((1 - tip.y) * h) / 2;
    // 昂头正好在说明上方时从上沿引出。构件出画或被说明遮住时收起引线。
    const above = x < l + bw + 32 && y < t;
    const ax = above ? Math.max(l + 12, Math.min(l + bw - 12, x - 32)) : l + bw;
    const ay = above ? t : t + (bh - bar.offsetHeight) / 2;
    const bx = above ? ax : ax + Math.min(40, (x - ax) * 0.26);
    const by = above ? ay - Math.min(14, (ay - y) / 4) : ay;
    const len = Math.hypot(x - bx, y - by);
    const visible =
      !photoOn() && x > left && x < w - right && y > top && y < h - bottom && Math.abs(tip.z) < 1 && len > 11 && (above || x > ax);
    svg.style.visibility = visible ? '' : 'hidden';
    if (!visible) return;
    const dx = (x - bx) / len,
      dy = (y - by) / len;
    const shaft = `M${ax},${ay} L${bx},${by} L${x},${y}`;
    const arrow = `M${x - 10 * dx + 4 * dy},${y - 10 * dy - 4 * dx} L${x},${y} L${x - 10 * dx - 4 * dy},${y - 10 * dy + 4 * dx}`;
    halo.setAttribute('d', shaft + ' ' + arrow);
    line.setAttribute('d', shaft);
    head.setAttribute('d', arrow + ' Z');
  });

  return {
    active: () => target !== null,
    show(jump: Jump, k: number, playing: boolean) {
      for (const b of bar.querySelectorAll<HTMLButtonElement>('[data-k]')) {
        if (Number(b.dataset.k)) b.setAttribute('aria-pressed', String(Number(b.dataset.k) === k));
      }
      play.title = playing ? '暂停播放' : '继续播放';
      play.setAttribute('aria-label', play.title);
      play.innerHTML = icon(playing ? 'pause' : 'play');
      target = jump.at;
      number.textContent = `第${k === 2 ? '二' : CN[k - 1]}跳`;
      part.textContent = jump.name;
      hint.textContent = jump.hint;
      // 《营造法式》卷四“总铺作次序”，见古建入门 grade.puzuo。
      count.textContent = length === 2 && k === 1 ? '已数一跳 · 共两跳' : `出${CN[k - 1]}跳 · ${CN[k + 2]}铺作`;
      note.hidden = false;
    },
    hide() {
      target = null;
      note.hidden = true;
      wrap.classList.remove('nc-jump-compact', 'nc-jump-smallmap');
    },
  };
}
