// Motion Prompt #087 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#087
// Before/after slider。以同一地平线、中线和比例裁剪两座建筑，手柄跟随真实输入。
import { arrange, formatMeters, PERSON, PERSON_BODY, PERSON_WIDTH } from './layout';
import type { Piece } from './scene';

export function splitView(stage: HTMLElement, qs: URLSearchParams, change: () => void) {
  const box = document.createElement('div');
  box.className = 'cmp-split';
  box.hidden = true;
  stage.append(box);
  const label = (name: string) => `<label><select aria-label="${name}建筑"></select><small></small></label>`;
  box.innerHTML = `
    <div class="cs-titles">${label('左侧')}${label('右侧')}</div>
    <div class="cs-field">
      <svg viewBox="0 0 30 85" role="img" aria-label="${PERSON} 米高的人"><circle cx="15" cy="7" r="7"/><path d="${PERSON_BODY}"/></svg>
      <div class="cs-stack">
        <div class="cs-half"><i></i></div><div class="cs-half"><i></i></div>
        <input type="range" min="0" max="100" aria-label="拖动分界线对照两座建筑" />
        <span class="cs-line"><b aria-hidden="true"><svg width="22" height="16" viewBox="0 0 22 16"><path d="M7 3 2 8l5 5M15 3l5 5-5 5" stroke="currentColor" fill="none" stroke-width="1.7"/></svg></b></span>
      </div>
    </div>
    <div class="cs-note"><span>左右拖动分界线</span><strong></strong></div>`;
  const field = box.querySelector<HTMLElement>('.cs-field')!;
  const picks = [...box.querySelectorAll('select')];
  const halves = [...box.querySelectorAll<HTMLElement>('.cs-half')];
  const slider = box.querySelector('input')!;
  slider.value = qs.get('cut') ?? '50';
  let ids = (qs.get('pair') ?? '').split(',').slice(0, 2);
  let all: Piece[] = [];
  const pair = <T extends {id: string}>(items: T[]): T[] => {
    const got = ids.map(id => items.find(i => i.id === id));
    return got[0] && got[1] && got[0] !== got[1] ? [got[0], got[1]] : items.slice(0, 2);
  };
  function move() {
    box.style.setProperty('--cut', slider.value + '%');
    slider.setAttribute('aria-valuetext', `左侧 ${slider.value}%，右侧 ${100 - slider.valueAsNumber}%`);
  }
  slider.oninput = move;
  slider.onchange = change;
  slider.ondblclick = () => { slider.value = '50'; move(); change(); };
  picks.forEach((el,n) => el.onchange = () => {
    if (el.value === ids[1-n]) ids[1-n] = ids[n];
    ids[n] = el.value;
    show(all);
    change();
  });
  function show(items: Piece[]) {
    all = items;
    const got = pair(items);
    if (got.length !== 2) return;
    box.hidden = false;
    ids = got.map(p => p.id);
    const {spanW, spanH} = arrange(got.map(p => p.s), true);
    const w = Math.max(...got.map(p => p.s.w));
    got.forEach((p,n) => {
      const sel = picks[n];
      sel.replaceChildren(...items.map(i => new Option(i.name, i.id, false, i === p)));
      sel.parentElement!.style.setProperty('--tint', `var(${p.tint})`);
      sel.nextElementSibling!.textContent = `宽 ${formatMeters(p.s.w)} · 高 ${formatMeters(p.s.h)} 米${p.precision === '示意' ? ' · 示意' : ''}`;
      const art = halves[n].firstElementChild as HTMLElement;
      if (art.dataset.key !== p.id + p.s.w) {
        art.dataset.key = p.id + p.s.w;
        art.style.maskImage = `url("${p.s.url}")`;
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) art.animate([{opacity: .38}, {opacity: 1}], {duration: 380, easing: 'ease-out'});
      }
      art.style.backgroundColor = `var(${p.tint})`;
      art.style.width = p.s.w / w * 100 + '%';
      art.style.height = p.s.h / spanH * 100 + '%';
    });
    // 用屏幕上显示的一位小数作差，避免独立四舍五入后相差 0.1 米。
    const diff = (prop: 'w'|'h') => formatMeters(Math.abs(Number(formatMeters(got[0].s[prop])) - Number(formatMeters(got[1].s[prop]))));
    box.querySelector('strong')!.textContent = `模型宽差约 ${diff('w')} 米 · 高差约 ${diff('h')} 米`;
    // 重试补齐后，窄屏的尺寸或精度说明会换行。先更新文字，再量两座共用的取景区域。
    const k = Math.min((field.clientWidth - 40) / spanW, (field.clientHeight - 10) / spanH);
    field.style.setProperty('--cw', w*k + 'px');
    field.style.setProperty('--ch', spanH*k + 'px');
    field.style.setProperty('--px', (field.clientWidth - spanW*k) / 2 + 'px');
    field.style.setProperty('--ph', PERSON*k + 'px');
    field.style.setProperty('--pw', PERSON_WIDTH*k + 'px');
    move();
  }
  return {
    box, show, pair,
    params: () => new URLSearchParams({pair: ids.join(','), cut: slider.value}),
    fraction: () => slider.valueAsNumber / 100,
  };
}
