import { mountSequence } from './sh-sequence';
import type { StudyTopic } from './study';
import './study-details.css';

const jinciTerms: Record<string, string> = {
  内柱: 'inner',
  童柱: 'tongzhu',
  四椽栿: 'langfu',
  下昂: 'pingang',
  平昂: 'pingang',
  补间铺作: 'ang',
  柱头铺作: 'eave',
  五铺作: 'pingang',
};
const shanhuaTerms: Record<string, string> = {
  斜栱: 'fan',
  下昂: 'post',
  六铺作: 'post',
  佛坛: 'inside',
  五铺作: 'roofs',
  内柱: 'rows',
};
const huayanTerms: Record<string, string> = {
  华栱: 'first',
  五铺作: 'both',
  双杪: 'second',
  栌斗: 'first',
  内柱: 'inside',
  角柱: 'compare',
  生起: 'tops',
};

// 取殿名和分组自模型登记。同一页两座殿各有 iframe，只有当前殿可以收发导读消息。
function groupHalls(cards: HTMLElement[]) {
  const titles = new Map(
    Array.from(
      document.querySelectorAll<HTMLElement>('.bp-stage-frame'),
      (f) => [f.dataset.model, f.dataset.title!.split(' · ')] as const,
    ),
  );
  const halls = cards.slice(1).map((card) => JSON.parse(card.dataset.scene!).model as string);
  cards.forEach((card, i) => {
    const buttons = card.querySelectorAll('.bp-guide button');
    halls.forEach((hall, j) => {
      const title = titles.get(hall);
      if (!title) return;
      if (i === j + 1) {
        const name = document.createElement('span');
        name.className = 'hy-name';
        name.textContent = title[1];
        card.querySelector('.bp-step-n')!.append(name);
      }
      if (hall === halls[j - 1]) return;
      const label = document.createElement('span');
      label.textContent = title[0];
      buttons[j].before(label);
    });
  });
}

export function wireDetails(
  cards: HTMLElement[],
  topics: StudyTopic[],
  frame: () => Window | null | undefined,
  page: string,
) {
  const query = new URLSearchParams(location.search);
  const hallSequence = page === 'huayansi' || page === 'shengmudian' || page === 'yonglegong' || page === 'jiwangmiao';
  const term: Record<string, string> = page === 'jiwangmiao' ? { 斗拱: 'bay', 五铺作: 'post' }
    : page === 'yonglegong' ? { 六铺作: 'ang', 斗拱: 'between' }
    : page === 'shanhuasi' ? shanhuaTerms : page === 'huayansi' ? huayanTerms : jinciTerms;
  if (page === 'huayansi') groupHalls(cards);
  cards.forEach((card, i) => {
    const id = topics[i - 1]?.guideId;
    if (page === 'huayansi' && id) card.dataset.station = id;
    const modes = topics[i - 1]?.details ?? [];
    if (!id || !modes?.length) return;
    card.dataset.jc = id;
    const p = card.querySelector('p')!;
    // 无 WebGL 时沿用原文，读者不会看到依赖模型引线的操作提示。
    const summary = document.createElement('span');
    summary.className = 'jc-summary';
    summary.textContent = topics[i - 1].text ?? '';
    const note = document.createElement('span');
    note.className = 'jc-instruction';
    const kind = p.querySelector<HTMLElement>('.cite-kind');
    p.replaceChildren(summary, note, p.querySelector('sup')!);
    if (kind) p.prepend(kind);
    const bar = document.createElement('div');
    bar.className = 'jc-bar';
    bar.setAttribute('role', 'group');
    bar.ariaLabel = topics[i - 1].topic + '细看';
    const buttons = modes.map(({ id: k, label }) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = () => select(k);
      bar.append(b);
      return b;
    });
    const legend = document.createElement('div');
    legend.className = 'jc-legend';
    card.querySelector('.bp-guide')!.before(bar);
    if (page === 'shengmudian' && id === 'columns') {
      bar.after(legend);
      legend.innerHTML = '<span>● 落地柱</span><span><i></i> 空位</span><small>空位为本站推测</small>';
    }
    const plan = page === 'shengmudian' && id === 'columns';
    const grid = page === 'huayansi' && id === 'columns';
    // 从前檐起逐根编号。子项改变不清除柱位，便于合计后再回看原来的两缝。
    const row = query.get('rows') ?? '';
    if (grid && query.get('guide') === id && /^[29]-[3-8]$/.test(row)) card.dataset.rows = row;
    const seat = document.createElement('button');
    if (plan) {
      seat.className = 'jc-seat';
      seat.onclick = () => select(card.dataset.focus!);
      legend.querySelector('small')!.before(seat);
    }
    if (grid) {
      seat.className = 'jc-seat';
      seat.onclick = () => select(card.dataset.focus!, true, '');
      legend.classList.add('hy-selection');
      legend.append(seat);
      bar.after(legend);
    }
    const seats = new Map<string, string>();
    function select(key: string, send = true, pin = grid ? card.dataset.seat ?? '' : '') {
      const index = modes.findIndex((m) => m.id === key);
      const k = Math.max(0, index);
      card.dataset.focus = modes[k].id;
      if (plan) {
        if (!send && !pin) pin = seats.get(key) ?? '';
        if (pin || send) seats.set(key, pin);
        const valid = key === 'short' ? /^B[3-6]$/ : key === 'inner' ? /^[DE][3-6]$/ : null;
        const value = valid?.test(pin) ? pin : '';
        if (value) card.dataset.seat = value;
        else delete card.dataset.seat;
        seat.hidden = !value;
        seat.textContent = value + ' ×';
        seat.title = seat.ariaLabel = '取消选中柱位 ' + value;
      }
      if (grid) {
        const value = /^(?:[29]-[1-6]|[3-8]-[1-4])$/.test(pin) ? pin : '';
        const [side, middle] = (card.dataset.rows || '2-5').split('-');
        const [row, col] = value.split('-');
        if (value) {
          card.dataset.seat = value;
          card.dataset.rows = row === '2' || row === '9' ? row + '-' + middle : side + '-' + row;
        } else {
          delete card.dataset.seat;
          if (send) delete card.dataset.rows;
        }
        seat.hidden = !value;
        seat.textContent = '第 ' + row + ' 缝 · 从前檐数第 ' + col + ' 根 ×';
        seat.title = seat.ariaLabel = '取消选中柱位并恢复默认对照';
      }
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === k)));
      note.textContent = modes[k].text;
      card.dispatchEvent(new Event('jc-update'));
      if (send && card.classList.contains('on')) {
        if (hallSequence || page === 'shanhuasi') {
          // 等图解层同步可见性，再一起通知模型，避免发两套相反的指令。
          queueMicrotask(() => card.dispatchEvent(new Event('guide-part', { bubbles: true })));
        } else frame()?.postMessage({ cmd: 'study-detail', mode: modes[k].id, seat: card.dataset.seat }, location.origin);
      }
    }
    select(query.get('guide') === id ? query.get('part') || '' : '', false, query.get('guide') === id ? query.get('seat') || '' : '');
    if ((hallSequence || page === 'shanhuasi') && modes.length > 1)
      mountSequence(card, modes, key => select(key, false));
    card.addEventListener('jc-return', (e) => select((e as CustomEvent).detail, false));
    card.addEventListener('jc-word', (e) => select(term[(e as CustomEvent).detail] || ''));
    window.addEventListener('message', (e) => {
      if (
        e.source !== frame() ||
        e.origin !== location.origin ||
        e.data?.type !== 'jc-select' ||
        !card.classList.contains('on')
      )
        return;
      if (modes.some((m) => m.id === e.data.action)) select(e.data.action, true, e.data.seat);
    });
  });
}
