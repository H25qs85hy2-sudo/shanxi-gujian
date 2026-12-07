export const MARKS_KEY = 'guanjin-marks';
export const MARK_LABELS = { want: '想去', been: '去过' } as const;
export type Mark = keyof typeof MARK_LABELS;
type Marks = Partial<Record<string, Mark>>;

let storageAvailable: boolean | undefined;

export function marksAvailable(): boolean {
  if (storageAvailable === undefined) {
    // 有的隐私模式允许读取，但写入时才会抛异常。
    const probe = `${MARKS_KEY}-probe`;
    try {
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      storageAvailable = true;
    } catch {
      storageAvailable = false;
    }
  }
  return storageAvailable;
}

export function allMarks(): Marks {
  const marks: Marks = Object.create(null);
  let raw: string | null;
  try {
    raw = localStorage.getItem(MARKS_KEY);
  } catch {
    storageAvailable = false;
    return marks;
  }
  if (raw === null) return marks;

  try {
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [id, value] of Object.entries(data)) {
        if (value === 'want' || value === 'been') marks[id] = value;
      }
    }
  } catch {
    // 本地记录损坏时按没有标记处理。
  }
  return marks;
}

export function getMark(unitId: string): Mark | null {
  return allMarks()[unitId] ?? null;
}

export function setMark(unitId: string, mark: Mark | null): void {
  if (!marksAvailable()) return;
  const marks = allMarks();
  if (mark === null) delete marks[unitId];
  else marks[unitId] = mark;
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(marks));
  } catch {
    storageAvailable = false;
  }
}

export function marksBlock(unitId: string): string {
  if (!marksAvailable()) return '';
  const current = getMark(unitId);
  return `<div class="visit-marks" role="group" aria-label="参观标记">${Object.entries(MARK_LABELS)
    .map(([mark, label]) => `<button type="button" class="chip visit-mark" data-mark="${mark}" aria-pressed="${current === mark}">${label}</button>`)
    .join('')}</div>`;
}

export function wireMarks(root: ParentNode, unitId: string, onChange?: () => void) {
  const group = root.querySelector<HTMLElement>('.visit-marks');
  if (!group) return;
  const buttons = group.querySelectorAll<HTMLButtonElement>('[data-mark]');
  const refresh = () => {
    const current = getMark(unitId);
    group.hidden = !marksAvailable();
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.mark === current));
  };
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const mark = button.dataset.mark as Mark;
      setMark(unitId, getMark(unitId) === mark ? null : mark);
      refresh();
      onChange?.();
    });
  }
  return refresh;
}
