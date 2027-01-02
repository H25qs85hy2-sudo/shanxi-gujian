// 一张卡片只有一套按钮和出处。卡片固定期间，正文的滚动距离决定读到哪一个子项。
type Part = { id: string; text: string };
const tracks = new WeakMap<HTMLElement, { rail: HTMLElement; parts: Part[]; select: (id: string) => void }>();

export function mountSequence(card: HTMLElement, parts: Part[], select: (id: string) => void) {
  const rail = document.createElement('div');
  rail.className = 'sh-sequence';
  card.before(rail);
  rail.append(card);
  tracks.set(card, { rail, parts, select });

  // 预留最长一段的行高。换到较短的讲解时按钮保持原位，不改变后续卡片的滚动位置。
  if (parts.some(part => part.text)) {
    const paragraph = card.querySelector('p')!;
    const copy = document.createElement('div');
    copy.className = 'sh-copy';
    paragraph.before(copy);
    copy.append(paragraph);
    for (const part of parts) {
      const measure = document.createElement('p');
      measure.ariaHidden = 'true';
      measure.dataset.text = (part.id === 'inside' || paragraph.querySelector('.cite-kind') ? '推断　' : '') + part.text;
      copy.append(measure);
    }
  }
  const lane = card.closest('.bp-scrolly')!.querySelector<HTMLElement>('.bp-stage-lane')!;
  const position = () => {
    const h = card.offsetHeight;
    const line = lane.offsetWidth === lane.parentElement!.offsetWidth
      ? innerHeight - lane.offsetHeight / 2
      : innerHeight / 2;
    card.style.setProperty('--sh-top', Math.max(0, Math.min(line - h / 2, innerHeight - h - 10)) + 'px');
  };
  const observer = new ResizeObserver(position);
  observer.observe(card);
  observer.observe(lane);
  position();
}

export function sequenceBounds(card: HTMLElement) {
  return (tracks.get(card)?.rail ?? card).getBoundingClientRect();
}

// 用流内位置计算，不能读取正在吸顶的卡片 top，否则点第二项后会退回第一项。
export function sequenceCenter(card: HTMLElement) {
  const track = tracks.get(card);
  const r = sequenceBounds(card);
  if (!track) return r.top + r.height / 2;
  const index = track.parts.findIndex(p => p.id === card.dataset.focus);
  const h = card.getBoundingClientRect().height;
  return r.top + h / 2 + Math.max(0, index) * (r.height - h) / (track.parts.length - 1);
}

export function readSequence(card: HTMLElement, line: number, railRect?: DOMRect, cardRect?: DOMRect) {
  const track = tracks.get(card);
  if (!track) return;
  const r = railRect ?? track.rail.getBoundingClientRect();
  const h = (cardRect ?? card.getBoundingClientRect()).height;
  if (r.height <= h) return;
  const fraction = Math.min(1, Math.max(0, (line - r.top - h / 2) / (r.height - h)));
  const progress = fraction * (track.parts.length - 1);
  const target = track.parts[Math.round(progress)].id;
  if (card.dataset.focus !== target) track.select(target);
  return progress;
}
