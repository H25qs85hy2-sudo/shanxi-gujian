import { buildingUrl } from '../page-url';
import { pairView } from './sh-view';
import { sceneLayers, type Blend } from './sh-motion';
import { axis } from './sh-axis';
import { icon } from '../icons';
import { openPhoto, type Photo } from '../map/photos';
import layout from 'virtual:datong-plans';
import './shanhua.css';

const aNames = ['天王殿', '三圣殿', '大雄宝殿'];
const aSteps = ['gate', 'middle', 'main'];
const photosByMode: Record<string, string> = {
  gate: '14',
  middle: '02',
  main: '01',
  rows: '06',
  voids: '06',
  inside: '08',
  locate: '02',
  fan: '02',
  post: '02',
};
const prefix = import.meta.env.BASE_URL;
const image = (file: string) => prefix + 'photos/' + file;
const render = (id: string, mode: string) => prefix + 'study/shanhuasi/' + id + '-' + mode + '.webp';
function elevations(mode: string) {
  return `<div class="sh-duo ${mode}">${layout
    .map(({ xs, zs, inner }, i) => {
      const city = i ? '华严寺' : '善化寺',
        id = i ? 'huayandian' : 'shanhuadian';
      const roof = mode === 'roofs',
        plan = mode === 'grids';
      const x = (u: number) => u * 10 + 350;
      const y = (u: number) => u * 10 + 152;
      const pts = [
        ...inner,
        ...xs.flatMap((a) => [zs[0], zs.at(-1)!].map((z) => [a, z])),
        ...zs.slice(1, -1).flatMap((z) => [xs[0], xs.at(-1)!].map((a) => [a, z])),
      ];
      const picture = plan
        ? `<svg viewBox="0 0 700 305">
 <rect x="${x(xs[0]) - 11}" y="${y(zs.at(-1)!) - 11}" width="${20 * xs.at(-1)! + 22}" height="${20 * zs[0] + 22}" rx="3" fill="#d5bf9c33" stroke="#ad9a80"/>
 ${xs.map((u, j) => `<path d="M${x(u)} ${y(zs[0])}V${y(zs.at(-1)!)}" stroke="#976d55" stroke-dasharray="3 5"/>${j >= 2 && j < xs.length - 2 ? `<path d="M${x(u)} ${y(zs[0])}V${y(zs.at(-1)!)}" stroke="#a93d22" stroke-opacity=".17" stroke-width="19"/>` : ''}`).join('')}
 ${zs.map((z) => `<path d="M${x(xs[0])} ${y(z)}H${x(xs.at(-1)!)}" stroke="#aa937c" stroke-dasharray="3 5"/>`).join('')}
 ${pts.map(([a, z]) => `<circle cx="${x(a)}" cy="${y(z)}" fill="${Math.abs(a) < xs.at(-2)! - 0.01 ? '#ae4126' : '#755a48'}" r="6.4" stroke="#fffaef" stroke-width="2"/>`).join('')}
 </svg>`
        : `<img width="80" height="${roof ? 62 : 40}" draggable="false" src="${render(id, mode)}" alt="${city}大雄宝殿${roof ? '斜俯视' : '前檐'}示意"><canvas aria-hidden="true"></canvas>`;
      return `<div class="sh-hall"><div class="sh-duo-title">${city}<span>${plan ? (i ? '中间六缝' : '中间四缝') : roof ? '单檐庑殿' : i ? '九间' : '七间'}</span></div>
 <div class="sh-facade">${picture}
 ${
   !plan
     ? xs
         .slice(1)
         .map(
           (_, j) =>
             `<button data-bay="${j - (xs.length - 2) / 2}" aria-label="${city}从左数第${j + 1}间" ><span>${'一二三四五六七八九'[j]}</span></button>`,
         )
         .join('')
     : ''
 }
 </div></div>`;
    })
    .join('')}</div>`;
}
function focusPhoto(post: boolean, ph: Photo) {
  const x = post ? 37.5 : 27.6,
    y = 41;
  const a = post ? 68 : 12;
  return `<figure class="sh-photo ${post ? 'close' : ''}" style="--sx:${x}%;--sy:${y}%">
 <div class="sh-shot"><div class="sh-mask"><img src="${image(ph.file)}" alt="三圣殿前檐与匾额"/></div>
 <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path stroke="#fff5de" stroke-width=".71" fill="none" d="M${x},${y} L${a + (post ? -9 : 9)} 22 H${a}"/><path stroke="#ac3723" stroke-width=".33" fill="none" d="M${x},${y} L${a + (post ? -9 : 9)} 22 H${a}"/></svg>
 <button class="sh-mark" data-zoom style="left:${x}%;top:${y}%" aria-label="放大或还原铺作"></button><button class="sh-pick" data-zoom style="left:${a}%;top:22%">${post ? '柱头 · 三跳' : '次间斜栱'}</button>
 <button class="sh-zoom" data-zoom></button>
 </div>
 <figcaption>三圣殿前檐 · 局部提亮　<a href="${ph.source}" target="_blank" rel="noopener">${ph.author} · ${ph.license} ↗</a></figcaption>
 </figure>`;
}
export function wireShanhua(root: HTMLElement, cards: HTMLElement[], photos: Photo[], unit: string) {
  root.classList.add('sh-page');
  const stage = root.querySelector<HTMLElement>('.bp-stage')!;
  let layer: HTMLElement;
  const bar = document.createElement('div');
  bar.className = 'sh-toolbar';
  const caption = document.createElement('span');
  caption.className = 'sh-caption';
  // 中轴图有上千条瓦垄路径。留在独立图层内，切换时不逐条拆、装节点。
  const axisLayer = document.createElement('div');
  axisLayer.className = 'sh-layer sh-axis';
  axisLayer.inert = true;
  const modelFrame = stage.querySelector<HTMLElement>('.bp-stage-frame')!;
  const scrolly = stage.closest('.bp-scrolly')!;
  stage.append(axisLayer, bar, caption);
  const layers = sceneLayers(stage, modelFrame, axisLayer);
  const compare = cards.find((c) => c.dataset.jc === 'compare')!;
  const query = new URLSearchParams(location.search);
  const bay = query.get('guide') === 'compare' && compare.dataset.focus === 'bays' ? query.get('bay') : null;
  let highlight = bay && /^-?[0-4]$/.test(bay) ? Number(bay) : 0;
  let current = '';
  let trace = false;
  const photoZoom = { locate: false, post: true };
  const photo = photos.find((p) => p.file === 'shanhua/02.jpg')!;
  const open = (mode: string, trigger: HTMLButtonElement) =>
    openPhoto(unit, 'shanhua/' + photosByMode[mode] + '.jpg', () => {
      if (current === mode) trigger.focus({ preventScroll: true });
    });
  const refreshBay = (target = layer) => {
    compare.dataset.bay = String(highlight);
    target
      .querySelectorAll<HTMLElement>('[data-bay]')
      .forEach((e) => e.setAttribute('aria-pressed', String(Number(e.dataset.bay) === highlight)));
    const result = current === 'bays' && bar.querySelector('span');
    if (result)
      result.textContent =
        highlight === 0
          ? '正中一间 · 明间'
          : Math.abs(highlight) === 4
            ? '最外这一间，善化寺没有对应开间'
            : '从明间向' + (highlight < 0 ? '左' : '右') + '数第' + '一二三'[Math.abs(highlight) - 1] + '间';
  };
  const highlightHall = (mode = current) => {
    axisLayer.querySelectorAll<HTMLElement>('[data-mode]').forEach((e) => {
      const on = e.dataset.mode === mode;
      e.classList.toggle('active', on);
      if (e.matches('button')) e.setAttribute('aria-pressed', String(on));
    });
    axisLayer.classList.toggle('tracing', trace);
    const toggle = bar.querySelector('button');
    if (!toggle) return;
    toggle.setAttribute('aria-pressed', String(trace));
    toggle.textContent = trace ? '收起脊线' : '描出屋脊';
  };
  // 滚动期间保留同机位首帧。切换主题或离开舞台时撤销尚未执行的建模和绘制。
  let pending: (() => void) | undefined;
  let wait = 0;
  const defer = (work: () => void) => {
    pending = work;
    schedule();
  };
  function schedule() {
    if (!pending) return;
    clearTimeout(wait);
    wait = window.setTimeout(() => {
      const rect = stage.getBoundingClientRect();
      if (rect.bottom < Math.min(innerHeight * 0.3, 150) || rect.top >= innerHeight || document.hidden) return;
      const run = pending;
      pending = undefined;
      run?.();
    }, 360);
  }
  addEventListener('scroll', schedule, { passive: true });
  document.addEventListener('visibilitychange', schedule);
  function linkViews(layer: HTMLElement, roof: boolean) {
    const wrap = layer.querySelector<HTMLElement>('.sh-duo')!;
    let view = pairView(roof);
    const targets = Array.from(wrap.querySelectorAll('canvas'));
    const bays = targets.map((c) => Array.from(c.parentElement!.querySelectorAll('button')));
    let yaw = view.yaw,
      startYaw = yaw,
      startX = 0,
      frame = 0,
      dragged = false;
    const place = (angle = yaw) => {
      const { width, tilt, top, bottom } = view;
      const co = Math.cos(angle),
        si = Math.sin(angle);
      bays.forEach((buttons, i) => {
        const { xs, zs, top: h, foot } = layout[i];
        const x = (a: number) => 50 + (100 * (a * co - zs[0] * si)) / width;
        const y = (a: number, b: number) =>
          (100 * (top - b * Math.cos(tilt) + (a * si + zs[0] * co) * Math.sin(tilt))) / (top - bottom);
        buttons.forEach((el, j) => {
          const a = xs[j],
            b = xs[j + 1];
          const s = el.style;
          s.left = x(a) + '%';
          s.width = x(b) - x(a) + '%';
          s.top = y(a, h) + '%';
          s.height = y(a, foot) - y(a, h) + '%';
          s.setProperty('--skew', Math.atan(Math.tan(angle) * Math.sin(tilt)) + 'rad');
        });
      });
    };
    place();
    const reset = document.createElement('button');
    reset.hidden = true;
    reset.type = 'button';
    reset.textContent = '复位';
    reset.className = 'sh-reset';
    layer.append(reset);
    let draw: ReturnType<typeof import('./sh-sync').getPair> | undefined;
    let ready = false;
    const present = async (fast: boolean) => {
      if (!wrap.isConnected || !draw) return;
      const request = version;
      const angle = yaw;
      const density = fast
        ? 6
        : Math.min(20, Math.max(15, Math.ceil((targets[0].clientWidth * devicePixelRatio) / view.width)));
      const shown = await draw(targets, { roof, yaw: angle, density });
      if (!shown || !wrap.isConnected || request !== version) return;
      if (ready || angle !== view.yaw) place(angle);
      if (!ready) {
        ready = true;
        wrap.tabIndex = 0;
        wrap.setAttribute('aria-label', '同步转动两座模型，按左右键转动，Home 复位');
        wrap.classList.add('sh-live', 'sh-ready');
        if (!layer.inert) caption.textContent = pairLabel(true);
      }
      reset.hidden = Math.abs(angle - view.yaw) < 0.001;
    };
    const redraw = (fast: boolean) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void present(fast));
    };
    const turn = (v: number, fast = false) => {
      yaw = Math.max(-0.55, Math.min(0.55, v));
      redraw(fast);
    };
    reset.onclick = () => turn(view.yaw);
    wrap.addEventListener(
      'click',
      (e) => {
        if (dragged && e.detail) {
          e.stopPropagation();
          dragged = false;
        }
      },
      true,
    );
    wrap.onpointerdown = (e) => {
      dragged = false;
      if (e.button !== 0 || !ready || travel) return;
      startX = e.clientX;
      startYaw = yaw;
      wrap.onpointermove = (ev) => {
        const delta = ev.clientX - startX;
        if (Math.abs(delta) < 5 && !dragged) return;
        dragged = true;
        if (!wrap.hasPointerCapture(ev.pointerId)) wrap.setPointerCapture(ev.pointerId);
        turn(startYaw - (delta / targets[0].clientWidth) * 1.9, true);
      };
      wrap.onpointercancel = wrap.onpointerup = () => {
        wrap.onpointermove = null;
        if (dragged) redraw(false);
      };
    };
    wrap.onkeydown = (e) => {
      if (!ready || travel || !['ArrowRight', 'ArrowLeft', 'Home'].includes(e.key)) return;
      e.preventDefault();
      turn(e.key === 'Home' ? view.yaw : yaw + (e.key === 'ArrowRight' ? 0.12 : -0.12));
    };
    // 首帧取自这两座模型的同一机位，贴图就绪前照常可以点选开间。
    const start = async () => {
      if (draw || !wrap.isConnected || layer.inert) return;
      try {
        const { getPair } = await import('./sh-sync');
        if (!wrap.isConnected) return;
        if (draw || layer.inert) return;
        draw = getPair();
        await present(false);
      } catch {
        // 无 WebGL 时保留同机位模型图和开间选择。
        draw = undefined;
      }
    };
    // 两种机位复用同一对画布。只在换布局时量取两幅取景框，机位在后台连续抬升。
    const savedYaw = [pairView(false).yaw, pairView(true).yaw];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const facades = targets.map((c) => c.parentElement!);
    const rects = () => facades.map((el) => el.getBoundingClientRect());
    let travel = 0;
    let version = 0;
    const align = (before: DOMRect[], after: DOMRect[], u: number, wide: boolean) => {
      targets.forEach((c, i) => {
        const a = before[i],
          b = after[i];
        const dx = (a.left - b.left + (a.width - b.width) / 2) * (1 - u);
        const dy = (a.top - b.top + (a.height - b.height) / 2) * (1 - u);
        // 上下排列转为左右排列时，中途收一点景，避免两殿的屋檐相碰。
        const arc = Math.abs(a.top - b.top) > b.height * 0.3 ? 0.28 * Math.sin(Math.PI * u) : 0;
        const k = (1 + (a.width / Math.max(1, b.width) - 1) * (1 - u)) * (1 - arc);
        const span = pairView(wide);
        const ky = (span.top - span.bottom) / (view.top - view.bottom);
        c.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + k + ',' + k * ky + ')';
      });
    };
    const switchView = (toRoof: boolean) => {
      const fromRoof = roof;
      const before = rects();
      const fromYaw = yaw;
      savedYaw[Number(roof)] = yaw;
      roof = toRoof;
      view = pairView(roof);
      yaw = savedYaw[Number(roof)];
      const token = ++version;
      const animate = ready && !travel && !reduced.matches && before[0].width > 0;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(travel);
      travel = 0;
      wrap.classList.toggle('roofs', roof);
      wrap.classList.toggle('bays', !roof);
      wrap.classList.toggle('sh-orbit', animate);
      facades.forEach((el, i) => {
        const img = el.querySelector('img')!;
        img.height = roof ? 62 : 40;
        img.src = render(i ? 'huayandian' : 'shanhuadian', roof ? 'roofs' : 'bays');
        img.alt = (i ? '华严寺' : '善化寺') + '大雄宝殿' + (roof ? '斜俯视' : '前檐') + '示意';
        el.previousElementSibling!.querySelector('span')!.textContent = roof ? '单檐庑殿' : i ? '九间' : '七间';
      });
      if (!ready) return;
      const finish = async () => {
        await present(false);
        if (token !== version) return;
        for (const c of targets) c.style.removeProperty('transform');
        wrap.classList.remove('sh-orbit');
        travel = 0;
      };
      if (!animate) {
        void finish();
        return;
      }
      const after = rects();
      align(before, after, 0, fromRoof);
      const start = performance.now();
      let wide = fromRoof;
      const fly = (now: number) => {
        if (token !== version) return;
        if (layer.inert || now - start >= 960) {
          align(before, after, 1, wide);
          void finish();
          return;
        }
        const t = Math.max(0, Math.min(1, (now - start) / 960));
        const u = t * t * (3 - 2 * t);
        const pitch = roof ? u : 1 - u;
        align(before, after, u, wide);
        void draw!(targets, { roof, pitch, yaw: fromYaw + (yaw - fromYaw) * u, density: 7 }).then((shown) => {
          if (shown && token === version && !wide) wide = true;
        });
        travel = requestAnimationFrame(fly);
      };
      travel = requestAnimationFrame(fly);
    };
    layer.addEventListener('sh-activate', () => {
      if (roof !== (current === 'roofs')) switchView(current === 'roofs');
      if (!draw) defer(start);
      else if (!ready) defer(() => void present(false));
    });
  }
  const pairLabel = (ready: boolean) => '两寺大雄宝殿 · 同比例示意' + (ready ? ' · 左右拖动同步转向' : '');
  let halls: HTMLElement | undefined;
  function prepare(mode: string) {
    const target = layers.get(mode, (el) => {
      if (mode === 'locate' || mode === 'post') {
        el.innerHTML = focusPhoto(mode === 'post', photo);
        zoom(photoZoom[mode], el);
      } else {
        el.classList.add('sh-comparison');
        el.innerHTML = elevations(mode);
        if (mode !== 'grids') {
          linkViews(el, mode === 'roofs');
          refreshBay(el);
        }
      }
    });
    if (target === axisLayer && !halls) {
      halls = document.createElement('div');
      halls.className = 'sha-art';
      halls.innerHTML = axis();
      axisLayer.append(halls);
      highlightHall(mode);
    }
    return target;
  }

  // 先解码当前对照方式的模型图，不在滚动时启动 WebGL 或下载另一种机位。
  const previews = new Map<string, HTMLImageElement>();
  function warmPreview() {
    const mode = compare.dataset.focus;
    if (mode !== 'bays' && mode !== 'roofs') return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    for (const id of ['shanhuadian', 'huayandian']) {
      const src = render(id, mode);
      if (previews.has(src)) continue;
      const img = new Image();
      previews.set(src, img);
      img.decoding = 'async';
      img.src = src;
      void img.decode().catch(() => previews.delete(src));
    }
  }
  let blend: Blend | undefined;
  let initial = true;
  let landing = query.get('guide');
  let lastBlend: Blend | undefined;
  function update() {
    const card = cards.find((c) => c.classList.contains('on'));
    const m = card?.dataset.focus || '';
    const changed = initial || current !== m;
    if (!changed && lastBlend === blend) return;
    lastBlend = blend;
    const previous = current;
    current = m;
    const axisMode = aSteps.includes(m),
      plan = ['rows', 'voids', 'inside'].includes(m),
      comparison = ['bays', 'grids', 'roofs'].includes(m),
      angle = ['locate', 'post'].includes(m);
    layer = prepare(m);

    const weight = blend?.weight ?? 0;
    const linked = !!landing && card?.dataset.jc === landing;
    if (linked) landing = null;
    layers.show(m, blend ? (blend.neighbor.dataset.focus ?? '') : undefined, weight, initial || linked, prepare);
    initial = false;
    if (scrolly.classList.contains('no-model')) modelFrame.inert = false;
    // 图注和操作只属于当前卡片，在两段交界处收起，避免两套文字叠在一起。
    bar.inert = weight > 0.35;
    if (!changed) return;
    pending = undefined;
    clearTimeout(wait);
    stage.dataset.sh = m;
    stage.classList.toggle('sh-illustrated', axisMode || comparison || angle);
    caption.hidden = !m || angle;
    bar.hidden = !(axisMode || comparison);
    if (axisMode && aSteps.includes(previous)) {
      highlightHall();
      return;
    }
    bar.replaceChildren();
    caption.textContent = axisMode
      ? '中轴示意 · 不按比例'
      : comparison
        ? pairLabel(!!layer.querySelector('.sh-live'))
        : plan
          ? '大雄宝殿 · 柱位示意'
          : '三圣殿 · 一跳出栱方向示意';
    if (card?.dataset.jc === 'diagonal') warmPreview();
    if (axisMode) {
      bar.innerHTML = '<button type="button" data-trace></button>';
      highlightHall();
    } else if (comparison) {
      bar.innerHTML =
        m === 'bays'
          ? '<span></span>'
          : m === 'grids'
            ? '<span>两图下方均为前檐</span>'
            : '<a href="./compare.html?ids=shanhuadian,huayandian" target="_blank" rel="noopener">打开同比例模型 ↗</a>';
      layer.dispatchEvent(new Event('sh-activate'));
      if (m === 'bays') refreshBay();
    }
  }
  stage.addEventListener('sh-progress', (e) => {
    blend = (e as CustomEvent<Blend>).detail ?? undefined;
    // 与同一帧的卡片高亮共用一次更新。
    queueMicrotask(update);
  });
  function zoom(on: boolean, target = layer) {
    const fig = target.querySelector('.sh-photo')!;
    fig.classList.toggle('close', on);
    fig.querySelector('.sh-zoom')!.textContent = on ? '看全殿' : '放大檐下';
  }
  axisLayer.addEventListener('click', (e) => {
    const mode = (e.target as Element).closest<HTMLElement>('[data-mode]')?.dataset.mode;
    if (mode) cards[1].querySelectorAll<HTMLButtonElement>('.jc-bar button')[aSteps.indexOf(mode)].click();
  });
  stage.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-bay],[data-zoom]');
    if (!a) return;
    if (a.dataset.bay) {
      highlight = Number(a.dataset.bay);
      refreshBay();
    }
    if (a.hasAttribute('data-zoom')) {
      const on = !layer.querySelector('.sh-photo')!.classList.contains('close');
      if (current === 'locate' || current === 'post') photoZoom[current] = on;
      zoom(on);
    }
  });
  bar.onclick = (e) => {
    if ((e.target as Element).hasAttribute('data-trace')) {
      trace = !trace;
      highlightHall();
    }
  };
  const observer = new MutationObserver(update);
  cards.forEach((c, i) => {
    observer.observe(c, { attributes: true, attributeFilter: ['class', 'data-focus'] });
    if (!i) return;
    const head = c.querySelector<HTMLElement>('.bp-guide-head')!;
    const n = head.querySelector('.bp-step-n')!;
    const title = document.createElement('span');
    title.className = 'sh-topic';
    n.append(title);
    const photoBtn = document.createElement('button');
    photoBtn.type = 'button';
    photoBtn.innerHTML = icon('photo') + '看实拍';
    photoBtn.onclick = () => open(c.dataset.focus!, photoBtn);
    if (i !== 4) head.append(photoBtn);
    else {
      photoBtn.textContent = '华严寺导读 ↗';
      photoBtn.onclick = () => {
        const url = new URL(buildingUrl('huayansi'));
        url.searchParams.set('guide', 'columns');
        window.open(url.href, '_blank', 'noopener');
      };
      head.append(photoBtn);
    }
    const note = c.querySelector('.jc-instruction')!;
    note.setAttribute('aria-live', 'polite');
    const sync = () => {
      title.textContent =
        i === 1 ? aNames[aSteps.indexOf(c.dataset.focus!)] : ['', '', '大雄宝殿', '三圣殿', '两寺对照'][i];
      if (i === 1) photoBtn.ariaLabel = '看实拍 · ' + title.textContent;
      if (i === 2 && c.dataset.focus === 'inside')
        note.insertAdjacentHTML('afterbegin', '<span class="cite-kind" data-kind="学界推断">推断</span>');
    };
    sync();
    c.addEventListener('jc-update', sync);
  });
  update();
}
