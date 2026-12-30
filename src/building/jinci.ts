import type { StudyTopic } from './study';
import './jinci.css';

const term: Record<string, string> = {
  童柱: 'tongzhu',
  四椽栿: 'langfu',
  下昂: 'pingang',
  平昂: 'pingang',
  补间铺作: 'ang',
  柱头铺作: 'eave',
  五铺作: 'pingang',
};
export function wireJinci(cards: HTMLElement[], topics: StudyTopic[]) {
  const query = new URLSearchParams(location.search);
  const frame = () => document.querySelector<HTMLIFrameElement>('.bp-stage-frame iframe')?.contentWindow;
  cards.forEach((card, i) => {
    const id = topics[i - 1]?.guideId;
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
    p.replaceChildren(summary, note, p.querySelector('sup')!);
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
    if (id === 'columns') {
      bar.after(legend);
      legend.innerHTML = '<span>● 落地柱</span><span><i></i> 空位</span><small>空位为本站推测</small>';
    }
    function select(key: string, send = true) {
      const index = modes.findIndex((m) => m.id === key);
      const k = Math.max(0, index);
      card.dataset.focus = modes[k].id;
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === k)));
      note.textContent = modes[k].text;
      card.dispatchEvent(new Event('jc-update'));
      if (send && card.classList.contains('on')) frame()?.postMessage({ cmd: 'jinci', mode: modes[k].id }, location.origin);
    }
    select(query.get('guide') === id ? query.get('part') || '' : '', false);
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
      if (modes.some((m) => m.id === e.data.action)) select(e.data.action);
    });
  });
}
