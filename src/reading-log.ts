// 只留建筑与章节，不保存完整网址、搜索条件、时间或参观状态。
export const LOG_KEY = 'guanjin-reading';
export const chapters = {
  card: '名片', timeline: '时间轴', stories: '故事与典故', keys: '三把钥匙',
  'key-form': '认形制', 'key-grade': '读等级', 'key-structure': '拆结构',
  onsite: '到现场必看', practical: '实用信息', sources: '出处',
};
type Chapter = keyof typeof chapters;
type Entry = { id: string; chapter: Chapter };
export function recentReading(): Entry[] {
  try {
    const data = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]');
    return Array.isArray(data) ? data.filter(e => typeof e?.id === 'string' && typeof e.chapter === 'string' && Object.hasOwn(chapters, e.chapter)).slice(0, 12) : [];
  } catch { return []; }
}
function storeReading(items: Entry[]) {
  try {
    if (items.length) localStorage.setItem(LOG_KEY, JSON.stringify(items.slice(0, 12)));
    else localStorage.removeItem(LOG_KEY);
  } catch { /* 禁用存储时不影响正文 */ }
}
export function forgetReading(id?: string) {
  storeReading(id ? recentReading().filter(e => e.id !== id) : []);
}

// 复用目录已有的章节判断。等读者停下来再写，快速滚过、后台标签和现场模式不改阅读位置。
export function trackReading(root: HTMLElement, id: string) {
  const toc = root.querySelector<HTMLElement>('.bp-toc')!;
  let pending = 0, waiting = false;
  function schedule() {
    clearTimeout(pending);
    waiting = true;
    if (document.hidden) return;
    pending = window.setTimeout(() => {
      if (document.hidden || root.closest('[inert]') || document.documentElement.classList.contains('fd-open')) return;
      waiting = false;
      const link = toc.querySelector<HTMLAnchorElement>('.fg-sections:not([hidden]) a[aria-current], :scope > a[aria-current]:not([href="#keys"])')
        ?? toc.querySelector<HTMLAnchorElement>(':scope > a[aria-current]');
      const chapter = (link?.hash.slice(1) || 'card') as Chapter;
      if (!Object.hasOwn(chapters, chapter)) return;
      const recent = recentReading();
      if (recent[0]?.id !== id || recent[0].chapter !== chapter)
        storeReading([{ id, chapter }, ...recent.filter(e => e.id !== id)]);
    }, 650);
  }
  document.addEventListener('visibilitychange', () => {
    if (waiting && !document.hidden) schedule();
  });
  new MutationObserver(schedule).observe(toc, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  schedule();
}
