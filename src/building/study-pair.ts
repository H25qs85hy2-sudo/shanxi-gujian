import { icon } from '../icons';
import { popup } from './study-dialog';
import type { Photo } from '../map/photos';
import { citationDetails, type Citation } from '../cite';

type Pin = [number, number, number, number];
export interface Mark extends Citation {
  name: string;
  photoLabel?: string;
  photoStatic?: boolean;
  at?: Pin;
  model: string;
  side: Pin;
  hint: string;
  text: string;
  jump?: number;
  part?: string;
  definition?: string;
}
export interface Comparison {
  name: string;
  view: string;
  photoView: string;
  items: Mark[];
}

function pin([x, y, a, b]: Pin, name: string, index: number) {
  const d = `M${a} ${b} H${a + (x - a) * 0.45} L${x} ${y}`;
  const pos = (u: number, v: number) => `left:${u}%;top:${v}%`;
  return `<div class="fg-pin">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/><path d="${d}"/></svg>
    <i style="${pos(x, y)}"></i>
    ${index < 0 ? `<span style="${pos(a, b)}">${name}</span>` : `<button type="button" data-mark="${index}" style="${pos(a, b)}">${name}</button>`}
  </div>`;
}

export function compareStudy(
  page: { id: string; name: string },
  set: Comparison,
  photo: Photo,
  k: number,
  focused: Mark | undefined,
  finish: (m?: Mark, large?: boolean) => void,
  inspect?: (restore: () => void) => void,
) {
  const { name, view, items, photoView } = set;
  // 佛光寺按华栱、下昂分组，南禅寺直接对应每一跳。返回模型时保留原先选中的跳数。
  let selected = items.reduce((prev, m, i) => (m.jump && m.jump <= k ? i : prev), -1);
  const initial = selected;
  const jumps = initial >= 0;
  if (!jumps) selected = focused ? items.indexOf(focused) : 0;
  const target = (index: number) => (index === initial ? k : items[index].jump);
  let resume: Mark | undefined;
  let large = false;
  const layout = page.id === 'huayansi' ? ' fg-wide hy-pair' : page.id === 'nanchan' ? ' fg-wide nc-pair'
    : page.id === 'shengmudian' || jumps ? '' : ' fg-wide';
  const d = popup(
    '实拍对照 · ' + name,
    'fg-study' + layout,
    `<section>
    <header>
      <h2>${name}</h2><small>${page.name}</small>
      <div class="fg-tool"><button class="fg-toggle" aria-pressed="false">${icon('view')}<span>查看原图</span></button>
      <button type="button" class="fg-close" aria-label="关闭实拍对照">${icon('close')}</button></div>
    </header>
    <div class="fg-panels">
      <figure class="fg-shot">
        <div class="fg-print">
          <img src="${import.meta.env.BASE_URL}photos/${photo.file}" alt="${photo.caption}">
          <b class="fg-badge">实拍 · ${photoView}</b>
          ${items.map((m, j) => m.at ? pin(m.at, m.photoLabel ?? m.name, m.photoStatic ? -1 : j) : '').join('')}
          <button class="fg-zoom" title="放大实拍" aria-label="放大实拍">${icon('zoomIn')}</button>
        </div>
        <figcaption><a target="_blank" rel="noopener" href="${photo.source}">${photo.author} · ${photo.date} ↗</a> · ${photo.license}</figcaption>
      </figure>
      <div class="fg-right">
        <div class="fg-diagram"></div>
        <div class="fg-copy">
          <div class="fg-tabs" role="group" aria-label="选择构件">${items.map((m, j) => `<button data-mark="${j}">${m.name}</button>`).join('')}</div>
          <div aria-live="polite" class="fg-explain"></div>
          <footer><button class="fg-read"></button><button class="fg-basis">释义依据</button></footer>
          <div class="fg-src" hidden></div>
        </div>
      </div>
    </div>
  </section>`,
    () => finish(resume, large),
  );
  const q = <T extends HTMLElement = HTMLElement>(s: string) => d.querySelector<T>(s)!;
  const diagram = q('.fg-diagram');
  const read = q<HTMLButtonElement>('.fg-read');
  function select(n: number) {
    selected = n;
    const m = items[n];
    for (const b of d.querySelectorAll<HTMLButtonElement>('[data-mark]')) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.mark) === n));
    }
    diagram.innerHTML = `<img src="${import.meta.env.BASE_URL}study/${page.id}/${m.model}.jpg" alt="${name}的模型${view}图"><b class="fg-badge">模型 · ${view}</b>${pin(m.side, page.id === 'huayansi' ? m.photoLabel ?? m.name : m.name, -1)}`;
    q('.fg-explain').innerHTML = `<h3>${m.name}<small>${m.hint}</small></h3><p>${m.text}</p>`;
    q('.fg-src').innerHTML = citationDetails(m, undefined, false);
    const jump = target(n);
    read.textContent = jump ? '回模型看第' + '一二三四'[jump - 1] + '跳 →'
      : page.id === 'huayansi' ? '回到模型 · ' + m.name + ' →'
      : m.part ? '回模型看' + m.name + ' →' : '回到模型 →';
  }
  select(selected);
  for (const b of d.querySelectorAll<HTMLButtonElement>('[data-mark]')) b.onclick = () => select(Number(b.dataset.mark));
  read.onclick = () => {
    resume = { ...items[selected], jump: target(selected) };
    d.close();
  };
  q('.fg-zoom').onclick = () => {
    if (inspect) {
      q('.fg-zoom').focus({ preventScroll: true });
      d.inspect(inspect);
      return;
    }
    large = true;
    d.close();
  };
  q('.fg-toggle').onclick = () => {
    const raw = d.classList.toggle('fg-raw');
    q('.fg-toggle').setAttribute('aria-pressed', String(raw));
    q('.fg-toggle span').textContent = raw ? '显示标注' : '查看原图';
  };
  q('.fg-basis').onclick = () => {
    const source = q('.fg-src');
    source.hidden = !source.hidden;
    q('.fg-basis').textContent = source.hidden ? '释义依据' : '收起依据';
    if (!source.hidden) d.scrollTo({ top: d.scrollHeight });
  };
}
