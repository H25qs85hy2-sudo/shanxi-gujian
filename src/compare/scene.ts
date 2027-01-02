// 同比例对比的画面：一条地面线，一个 1.7 米的人，几座剪影，背后每隔几米一道高度线。
// 位置都以米为单位写在元素上（--x、--w、--h），每米多少像素是画面的 --k；换选择、换摆法时只改这几个数，
// 靠过渡滑过去、缩放过去。整组一起横移用 --off：添一座时前面几座的米数不变，画面就像镜头往后退。
// 第一次打开时从人的大小开始，读好一座立起一座，镜头跟着往后退（main.ts 的 draw）。
import { arrange, formatMeters, opacityFor, PERSON, PERSON_BODY, PERSON_WIDTH, type Shape } from './layout';

export interface Piece {
  id: string;
  name: string;
  precision: string;
  s: Shape;
  /** 颜色，layout.ts 的 tintFor 算出来的变量名 */
  tint: string;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** 高度线隔几米一道：取两道之间不小于 RULE_MIN 像素的最小一档 */
const RULE_STEPS = [1, 2, 5, 10, 20, 50];
const RULE_MIN = 44;
const EDGE = 24;

export function createScene(host: HTMLElement) {
  host.innerHTML = `<div class="cmp-scene">
    <div class="cmp-rules" aria-hidden="true"></div>
    <div class="cmp-shapes"></div>
    <div class="cmp-ground"></div>
    <svg class="cmp-person" viewBox="0 0 30 85" role="img" aria-label="${PERSON} 米高的人"><circle cx="15" cy="7" r="7"/><path d="${PERSON_BODY}"/></svg>
    <div class="cmp-tags"><span class="cmp-tag is-person"><b>人</b><small>${PERSON} 米</small></span></div>
  </div>`;
  const scene = host.firstElementChild as HTMLElement;
  const rules = scene.querySelector<HTMLElement>('.cmp-rules')!;
  const shapesEl = scene.querySelector<HTMLElement>('.cmp-shapes')!;
  const tagsEl = scene.querySelector<HTMLElement>('.cmp-tags')!;
  const personTag = scene.querySelector<HTMLElement>('.is-person')!;
  const items = new Map<string, { shape: HTMLElement; tag: HTMLElement }>();
  // 叠放时保留比例与层序，点名字只改变强调，不重建模型。
  let traced = '';
  function trace(id: string) {
    traced = id;
    for (const [key, { shape, tag }] of items) {
      if (tag instanceof HTMLButtonElement) tag.setAttribute('aria-pressed', String(key === id));
      shape.classList.toggle('cmp-traced', key === id);
      shape.classList.toggle('cmp-faint', !!id && key !== id);
    }
  }
  scene.addEventListener('keydown', e => {
    if (e.key === 'Escape' && traced) {
      trace('');
      e.stopPropagation();
    }
  });
  let step = 0;

  const put = (el: HTMLElement, vars: Record<string, number | string>) => {
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, typeof v === 'number' ? v.toFixed(3) : v);
  };

  /** 画到比最高的那座再高一道为止 */
  function rule(k: number, H: number, top: number) {
    const next = RULE_STEPS.find((s) => s * k >= RULE_MIN) ?? RULE_STEPS.at(-1)!;
    const count = Math.min(Math.ceil(H / (next * k)), Math.ceil(top / next) + 1);
    const old = rules.querySelector<HTMLElement>('.cmp-rule-set:not(.out)');
    if (next === step && old && old.childElementCount === count) return;
    if (old) {
      old.classList.add('out');
      setTimeout(() => old.remove(), next === step ? 0 : 500);
    }
    step = next;
    const set = document.createElement('div');
    set.className = 'cmp-rule-set';
    set.innerHTML = Array.from({ length: count }, (_, n) => `<i style="--m:${(n + 1) * next}"><span>${(n + 1) * next} 米</span></i>`).join('');
    rules.append(set);
  }

  /** 名字签排几行：并排时挤在一起的错开往下放 */
  function lanes(tags: { el: HTMLElement; c: number }[], max: number) {
    const ends: number[] = [];
    for (const { el, c } of [...tags].sort((a, b) => a.c - b.c)) {
      const w = el.offsetWidth;
      let n = ends.findIndex((e) => c - w / 2 >= e + 8);
      if (n < 0) n = ends.length;
      el.classList.toggle('lost', n >= max);
      if (n >= max) continue;
      ends[n] = c + w / 2;
      put(el, { '--lane': String(n) });
    }
    return Math.max(1, ends.length);
  }

  function show(pieces: Piece[], { overlay, side, move }: { overlay: boolean; side: string; move: number }) {
    const W = scene.clientWidth;
    const H = scene.clientHeight;
    if (!W || !H) return;
    const phone = W < 640;
    scene.classList.toggle('overlay', overlay);
    scene.classList.toggle('phone', phone);
    scene.style.setProperty('--move', `${move}ms`);

    // 走掉的
    for (const [id, it] of items) {
      if (pieces.some((p) => p.id === id)) continue;
      it.shape.classList.add('out');
      it.tag.remove();
      setTimeout(() => it.shape.remove(), 300);
      items.delete(id);
    }
    // 新来的：先放在算好的位置上，再从地面立起来
    const fresh: HTMLElement[] = [];
    const interactive = overlay && pieces.length > 1;
    pieces.forEach((p) => {
      let it = items.get(p.id);
      if (!it) {
        it = { shape: document.createElement('div'), tag: document.createElement('span') };
        it.shape.className = 'cmp-shape is-new';
        it.shape.setAttribute('role', 'img');
        it.tag.className = 'cmp-tag is-new';
        shapesEl.append(it.shape);
        tagsEl.append(it.tag);
        items.set(p.id, it);
        fresh.push(it.shape);
      }
      if (interactive !== (it.tag instanceof HTMLButtonElement)) {
        const tag = document.createElement(interactive ? 'button' : 'span');
        tag.className = it.tag.className;
        tag.style.cssText = it.tag.style.cssText;
        if (tag instanceof HTMLButtonElement) {
          tag.type = 'button';
          tag.title = '突出' + p.name + '的轮廓，再点一次恢复';
          tag.onclick = () => trace(traced === p.id ? '' : p.id);
        }
        it.tag.replaceWith(tag);
        it.tag = tag;
      }
      if (it.tag.classList.contains('is-new')) fresh.push(it.tag);
      it.tag.innerHTML = `<i class="sw"></i><b>${esc(p.name)}</b><small>高 ${formatMeters(p.s.h)} 米${p.precision === '示意' ? ' · 示意' : ''}</small>`;
      it.shape.setAttribute('aria-label', `${p.name}${side}剪影，模型最宽 ${formatMeters(p.s.w)} 米、高 ${formatMeters(p.s.h)} 米`);
      const url = `url(${p.s.url})`;
      if (it.shape.dataset.url !== p.s.url) {
        it.shape.dataset.url = p.s.url;
        it.shape.style.maskImage = url;
        it.shape.style.setProperty('-webkit-mask-image', url);
      }
    });

    // 一座都没有时（刚打开）只有人，放在正中
    const got = pieces.length ? arrange(pieces.map((p) => p.s), overlay) : { lefts: [], spanW: PERSON_WIDTH, spanH: PERSON * 3 };
    const { lefts, spanW, spanH } = got;
    const mid = spanW / 2;
    // 叠在一起时名字签在右边（手机上在左上角列成一叠），并排时在脚下
    const right = overlay && !phone ? Math.max(0, ...pieces.map((p) => items.get(p.id)!.tag.offsetWidth)) + EDGE : EDGE;
    const row = phone ? 18 : 40;
    let rows = 1;
    let base = 0;
    let k = 0;
    for (let turn = 0; turn < 3; turn++) {
      base = overlay ? 26 : 14 + rows * row;
      k = Math.min((W - EDGE - right) / spanW, (H - base - 28) / spanH);
      if (overlay) break;
      const need = lanes(
        [{ el: personTag, c: (PERSON_WIDTH / 2 - mid) * k }, ...pieces.map((p, n) => ({ el: items.get(p.id)!.tag, c: (lefts[n] + p.s.w / 2 - mid) * k }))],
        3,
      );
      if (need <= rows) break;
      rows = need;
    }

    const widest = Math.max(0, ...pieces.map((p) => p.s.w));
    put(scene, { '--k': `${k.toFixed(3)}px`, '--base': `${base}px`, '--off': `${Math.min(W / 2 - mid * k, W - right - spanW * k).toFixed(2)}px` });
    put(personTag, { '--x': PERSON_WIDTH / 2 });
    // 叠在一起：大的在后面、淡，小的在前面、实
    const tagX = (n: number) => overlay ? PERSON_WIDTH + 3 + widest : lefts[n] + pieces[n].s.w / 2;
    if (fresh.length) {
      pieces.forEach((p, n) => {
        const { shape, tag } = items.get(p.id)!;
        if (!fresh.includes(shape)) return;
        put(shape, { '--x': lefts[n], '--w': p.s.w, '--h': p.s.h });
        put(tag, { '--x': tagX(n), '--h': p.s.h });
      });
      void scene.offsetWidth; // 先按起点画好，再放开
      for (const el of fresh) el.classList.remove('is-new');
    }
    const order = [...pieces].sort((a, b) => b.s.w * b.s.h - a.s.w * a.s.h);
    // 名字签从矮到高往上排，挤在一起的往上让，斜线连回自己的屋脊
    let floor = -Infinity;
    const lift = new Map<string, number>();
    for (const p of [...pieces].sort((a, b) => a.s.h - b.s.h)) {
      const y = Math.max(p.s.h * k, floor);
      lift.set(p.id, y - p.s.h * k);
      floor = y + 24;
    }
    const byHeight = [...pieces].sort((a, b) => b.s.h - a.s.h);
    pieces.forEach((p, n) => {
      const { shape, tag } = items.get(p.id)!;
      const z = order.indexOf(p);
      put(shape, {
        '--x': lefts[n], '--w': p.s.w, '--h': p.s.h, '--tint': `var(${p.tint})`,
        'z-index': overlay ? String(z) : '0',
        opacity: String(opacityFor(overlay, p.precision, pieces.length > 1 ? z / (pieces.length - 1) : 1)),
      });
      put(tag, {
        '--tint': `var(${p.tint})`, '--h': p.s.h, '--x': tagX(n),
        // 引线从这座的正中（屋脊、塔刹）拉到名字签
        '--reach': widest / 2, '--lift': `${lift.get(p.id)!.toFixed(1)}px`, '--row': String(byHeight.indexOf(p)),
      });
      if (overlay) tag.classList.remove('lost');
    });
    trace(overlay && pieces.length > 1 && items.has(traced) ? traced : '');
    rule(k, H - base, spanH);
  }

  return { show };
}
