// 读等级的同比例剪影：框和快滚到才读入的接法。建筑页、古建入门共用。
import { prepareGradeShapes } from './gradeshape';
import { SIZE_NOTE, TOWER_NOTE } from '../compare/layout';
import type { ModelId } from '../compare/entries';

/** 两座的正面剪影按同一比例摆在一起，第一座画朱砂（本页这座） */
export const scaleFigure = (a: string, b: string) => `<figure class="bp-scale" data-ids="${a},${b}" data-mode="row">
        <div class="bp-scale-head"><span class="bp-scale-title">同一比例 · 正面</span><span class="bp-scale-modes" role="group" aria-label="摆法"><button type="button" data-mode="row" aria-pressed="true" disabled>并排</button><button type="button" data-mode="overlay" aria-pressed="false" disabled>叠在一起</button></span></div>
        <div class="bp-scale-stage skeleton"><button type="button" class="bp-scale-load">照出两座的剪影</button></div>
        <figcaption>两座的正面剪影由模型照出。${SIZE_NOTE}${[a, b].includes('muta') ? TOWER_NOTE : ''}左边是一个 1.7 米高的人，“示意”的模型画得淡一些。<a href="./compare.html?ids=${a},${b}">到同比例对比里看侧面、换别的建筑&nbsp;→</a></figcaption>
      </figure>`;

/** 快滚到才读入正面剪影（省流量时等读者点） */
export function wireScaleFigure() {
  const fig = document.querySelector<HTMLElement>('.bp-scale');
  if (!fig) return;
  const stage = fig.querySelector<HTMLElement>('.bp-scale-stage')!;
  const button = stage.querySelector<HTMLButtonElement>('.bp-scale-load')!;
  const ids = fig.dataset.ids!.split(',') as [ModelId, ModelId];
  // 手机上并排太小，默认叠在一起
  if (innerWidth < 760) {
    fig.dataset.mode = 'overlay';
    for (const o of fig.querySelectorAll<HTMLButtonElement>('[data-mode]')) o.setAttribute('aria-pressed', String(o.dataset.mode === 'overlay'));
  }
  const show = prepareGradeShapes(fig, ids);
  const load = async () => {
    if (button.disabled || !button.isConnected) return;
    button.disabled = true;
    button.textContent = '正在加载剪影…';
    try {
      await show();
      button.remove();
    } catch {
      button.textContent = '剪影加载失败，点此重试';
      button.disabled = false;
    }
  };
  button.addEventListener('click', load);
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!saveData && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        io.disconnect();
        load();
      }
    }, { rootMargin: '600px 0px' });
    io.observe(stage);
  }
}
