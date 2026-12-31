// Motion Prompt #068 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#068
// Motion Prompt #049-072 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#049
import { STACK } from '../mq';
import type { Layer, ModelTable } from './kit';
import './layer-guide.css';

export function layerGuide(
  section: HTMLElement, layers: Layer[], table: ModelTable, parts: Set<string>,
  go: (layer: Layer | null, k: number) => void, pick: (part: string) => void,
) {
  const header = section.querySelector('h3')!;
  const button = (label: string, title: string, click: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.onclick = click;
    return b;
  };
  let at = -1;
  const toggle = button('逐层拆看 ↓', '逐层拆看', () => step(at < 0 ? 0 : -1));
  toggle.className = 'lg-toggle';
  toggle.setAttribute('aria-expanded','false');
  header.append(toggle);
  const guide = document.createElement('div');
  guide.className = 'lg-guide';
  guide.hidden = true;
  guide.setAttribute('role','group');
  guide.setAttribute('aria-label','逐层拆看');
  header.after(guide);
  const narrow = matchMedia(STACK);
  const panel = section.closest<HTMLElement>('.nc-panel')!;
  const place = () => {
    if (narrow.matches && at >= 0) {
      panel.querySelector('h2')!.after(guide);
      guide.prepend(toggle);
    } else if (toggle.parentElement !== header) {
      header.append(toggle);
      header.after(guide);
    }
  };
  narrow.addEventListener('change', place);
  const track = document.createElement('div');
  track.className = 'lg-track';
  const line = document.createElement('i');
  track.append(line);
  const nodes = layers.map((layer,i) => {
    const b = button(String(i+1), '第' + (i+1) + '步 · ' + layer, () => step(i));
    track.append(b);
    return b;
  });
  const controls = document.createElement('div');
  controls.className = 'lg-controls';
  const prev = button('‹ 上一层','上一层',() => step(at-1));
  const next = button('下一层 ›','下一层',() => step(at+1));
  const name = document.createElement('strong');
  name.setAttribute('aria-live', 'polite');
  controls.append(prev,name,next);
  const choices = document.createElement('div');
  choices.className = 'lg-parts';
  guide.append(track,controls,choices);
  guide.addEventListener('keydown', e => {
    const dest = ({ArrowRight: at+1, ArrowDown:at+1, ArrowLeft:at-1, ArrowUp:at-1, Home:0, End:layers.length-1, Escape:-1} as Record<string,number>)[e.key];
    if (dest === undefined) return;
    e.preventDefault();
    step(e.key === 'Escape' ? -1 : Math.max(0,Math.min(dest,layers.length-1)));
    (nodes[at] ?? toggle).focus({preventScroll:true});
  });
  function render(i: number) {
    if (at === i) return;
    at = i;
    guide.hidden = at < 0;
    place();
    toggle.setAttribute('aria-expanded',String(at >= 0));
    toggle.textContent = at < 0 ? '逐层拆看 ↓' : '合拢复位';
    toggle.setAttribute('aria-label', toggle.title = at < 0 ? '逐层拆看' : '合拢复位');
    if (at < 0) {
      line.style.transform = 'scaleX(0)';
      return;
    }
    const layer = layers[at];
    line.style.transform = 'scaleX(' + at/(layers.length-1) + ')';
    nodes.forEach((b,j) => {
      b.textContent = j < at ? '✓' : String(j+1);
      b.classList.toggle('past', j < at);
      if (j === at) b.setAttribute('aria-current','step');
      else b.removeAttribute('aria-current');
    });
    prev.disabled = at === 0;
    next.disabled = at === layers.length - 1;
    name.textContent = layer;
    const options = Object.entries(table.parts).filter(([key,p]) => p.layer === layer && parts.has(key));
    choices.replaceChildren(...options.map(([key,p]) => {
      const b = button(p.name, '查看' + p.name, () => pick(key));
      b.dataset.partKey = key;
      return b;
    }));
  }
  function step(i: number) {
    if (i >= layers.length) return;
    const focused = document.activeElement;
    if (i >= 0) render(i);
    go(layers[i] ?? null, i < 0 ? 0 : 0.37 + 0.63 * i / (layers.length-1));
    if (focused === prev && prev.disabled || focused === next && next.disabled) nodes[i]?.focus({preventScroll:true});
    if (narrow.matches) {
      if (focused === toggle && i >= 0) nodes[i].focus({ preventScroll: true });
      window.scrollTo({top:0, behavior:'instant'});
    } else if (focused === toggle && i >= 0) guide.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  return {
    open: (layer: Layer) => step(Math.max(0,layers.indexOf(layer))),
    sync(layer: Layer | null, part?: string | null) {
      if (at < 0) return;
      render(layer ? layers.indexOf(layer) : -1);
      for (const b of choices.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.partKey === part));
    },
    get layer() { return layers[at] ?? null; },
    get active() { return at >= 0; },
  };
}
