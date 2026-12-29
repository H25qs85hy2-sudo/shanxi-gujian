// 读等级的同比例剪影（2026-12-17，作者看过样片定为默认）：本页这座和对比的那座，按同一比例摆在一起，
// 旁边站一个 1.7 米的人，可在“并排”“叠在一起”之间切换。剪影由两座的复原模型照出来，
// 照法和同比例对比页、总目录图鉴是同一个 renderSilhouette，不另画。快滚到才读入（省流量时等读者点）。
import { failText } from '../no3d';
import * as THREE from 'three';
import { ENTRIES, type ModelId } from '../compare/entries';
import { formatMeters, PERSON, PERSON_BODY, PERSON_WIDTH, type Shape } from '../compare/layout';
import { renderSilhouette } from '../compare/silhouette';
import type { ModelTable } from '../model/kit';
import { holdPhotos } from '../roof/textures';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

interface Got {
  id: ModelId;
  name: string;
  precision: string;
  s: Shape;
}

async function shoot(ids: ModelId[]): Promise<Got[]> {
  holdPhotos(); // 剪影只要形状，贴图不读
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  try {
    const out: Got[] = [];
    // 一座一座建，段与段之间让出主线程
    for (const id of ids) {
      const e = ENTRIES[id];
      const [t, m] = await Promise.all([e.table() as Promise<ModelTable & { building: string; precision: string }>, e.buildAsync()]);
      const box = new THREE.Box3().setFromObject(m.group);
      out.push({ id, name: t.building, precision: t.precision, s: renderSilhouette(renderer, m.group, box, 'front', 30) });
      await new Promise((r) => setTimeout(r, 0));
    }
    return out;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

/** fig 是 .bp-scale；ids 第一个是本页这座 */
export async function drawGradeShapes(fig: HTMLElement, ids: [ModelId, ModelId]) {
  const stage = fig.querySelector<HTMLElement>('.bp-scale-stage')!;
  let got: Got[];
  try {
    got = await shoot(ids);
  } catch (error) {
    console.error('读等级剪影读入失败', error);
    stage.classList.remove('skeleton');
    stage.innerHTML = `<p class="bp-scale-wait">${failText('剪影没照出来，刷新再试，或到同比例对比页看。')}</p>`;
    return;
  }
  stage.classList.remove('skeleton');
  const [a, b] = got;
  const gap = 4; // 并排时两座之间，米
  const lead = PERSON_WIDTH + 2.5; // 人站在整组左边，留出的宽度，米
  // 叠在一起时大的那座在后面、淡；小的在前面、实
  const front = a.s.w * a.s.h <= b.s.w * b.s.h ? 0 : 1;

  stage.innerHTML =
    `<div class="bp-scale-ground"></div>
    <svg class="bp-scale-person" viewBox="0 0 30 85" role="img" aria-label="${PERSON} 米高的人"><circle cx="15" cy="7" r="7"/><path d="${PERSON_BODY}"/></svg>` +
    got
      .map((g, i) => {
        const self = i === 0 ? ' is-self' : '';
        const sketch = g.precision === '示意';
        return `<div class="bp-scale-shape${self}${sketch ? ' is-sketch' : ''}${i === front ? ' is-front' : ''}" style="mask-image:url(${g.s.url});-webkit-mask-image:url(${g.s.url})" role="img" aria-label="${esc(g.name)}正面剪影，模型最宽 ${formatMeters(g.s.w)} 米、高 ${formatMeters(g.s.h)} 米（${esc(g.precision)}）"></div>
        <span class="bp-scale-tag${self}"><b>${esc(g.name)}</b><small>高 ${formatMeters(g.s.h)} 米${sketch ? ' · 示意' : ''}</small></span>
        <span class="bp-scale-dim${self}"><i>最宽 ${formatMeters(g.s.w)} 米</i></span>`;
      })
      .join('') +
    `<i class="bp-scale-lead${front === 0 ? ' is-self' : ''}"></i>`;
  const lead1 = stage.querySelector<HTMLElement>('.bp-scale-lead')!;
  const person = stage.querySelector<SVGElement>('.bp-scale-person')!;
  const shapes = [...stage.querySelectorAll<HTMLElement>('.bp-scale-shape')];
  const tags = [...stage.querySelectorAll<HTMLElement>('.bp-scale-tag')];
  const dims = [...stage.querySelectorAll<HTMLElement>('.bp-scale-dim')];
  // 比例尺放在标题行里，不占画面（叠在一起时右上角常有名字签）
  const title = fig.querySelector<HTMLElement>('.bp-scale-title')!;
  title.insertAdjacentHTML('beforeend', '<span class="bp-scale-bar"><i></i> 10 米</span>');
  const bar = title.querySelector<HTMLElement>('.bp-scale-bar i')!;
  const BASE = 46; // 地面线离画框底，像素（下面放尺寸线）

  /** 按眼前的摆法算出每样东西的位置；切换摆法时只改样式，靠过渡滑过去（比例也跟着变） */
  const layout = () => {
    const overlay = fig.dataset.mode === 'overlay';
    const W = stage.clientWidth;
    const phone = innerWidth < 760;
    const bodyW = overlay ? Math.max(a.s.w, b.s.w) : a.s.w + gap + b.s.w;
    const maxH = Math.max(a.s.h, b.s.h, PERSON);
    const k = Math.min((W - 8) / (lead + bodyW), (phone ? 190 : 230) / maxH);
    const px = (m: number) => `${(m * k).toFixed(1)}px`;
    // 整组摆在画框中间
    const x0 = (W / k - (lead + bodyW)) / 2 + lead;
    const lefts = overlay
      ? got.map((g) => x0 + (bodyW - g.s.w) / 2)
      : [x0, x0 + a.s.w + gap];
    person.style.left = px(x0 - PERSON_WIDTH - 1.2);
    person.style.width = px(PERSON_WIDTH);
    person.style.height = px(PERSON);
    // 名字签：并排时在剪影正上方居中；叠在一起时本页这座靠左边、对比的那座靠右边，都摆在大的那座剪影外面，
    // 不压在剪影上：小的那座的签抬到大的屋顶上方，用细线牵着；大的是塔（又高又窄）时放在塔身旁边。
    // 两个签撞了，把高的那座的签再往上抬
    const tagBoxes = got.map((g, i) => {
      const side = overlay ? (i === 0 ? 'l' : 'r') : 'c';
      const w = tags[i].offsetWidth;
      const anchor = (overlay ? (i === 0 ? lefts[i] : lefts[i] + g.s.w) : lefts[i] + g.s.w / 2) * k;
      const x = side === 'l' ? anchor : side === 'r' ? anchor - w : anchor - w / 2;
      return { side, anchor, x, w, h: tags[i].offsetHeight, y: g.s.h * k + 8 };
    });
    const back = got[1 - front].s;
    const tf = tagBoxes[front];
    lead1.style.height = '0px';
    if (overlay) {
      const dir = front === 0 ? -1 : 1;
      if (back.h > back.w) {
        // 塔身往上收，在这个高度约占底宽的六成；画框很窄时往里让，不出框
        tf.side = dir < 0 ? 'r' : 'l';
        const at = (x0 + bodyW / 2 + dir * back.w * 0.34) * k;
        tf.anchor = dir < 0 ? Math.max(at, tf.w) : Math.min(at, W - tf.w);
        tf.x = dir < 0 ? tf.anchor - tf.w : tf.anchor;
      } else {
        const s0 = got[front].s;
        tf.y = Math.max(back.h, s0.h) * k + 8; // 小的那座也可能更高（圣母殿比佛光寺高）
        const from = s0.h * k * 0.6;
        lead1.style.left = `${(tf.anchor - dir * Math.min(s0.w * k * 0.25, tf.w / 2)).toFixed(1)}px`;
        lead1.style.bottom = `${(BASE + from).toFixed(1)}px`;
        // 自己就比后面那座高的，名字正挨着自己的屋顶，不用牵线
        lead1.style.height = `${s0.h < back.h ? (tf.y - from - 2).toFixed(1) : 0}px`;
      }
    }
    const [t0, t1] = tagBoxes;
    const xHit = Math.min(t0.x + t0.w, t1.x + t1.w) - Math.max(t0.x, t1.x) > -6;
    const yHit = Math.min(t0.y + t0.h, t1.y + t1.h) - Math.max(t0.y, t1.y) > -4;
    if (xHit && yHit) {
      const [lo, hi] = overlay ? [tf, tagBoxes[1 - front]] : t0.y <= t1.y ? [t0, t1] : [t1, t0];
      hi.y = lo.y + lo.h + 4;
    }
    const top = Math.max(...tagBoxes.map((t) => t.y + t.h));
    stage.style.height = `${Math.ceil(BASE + top + 10)}px`;
    got.forEach((g, i) => {
      const sh = shapes[i].style;
      sh.left = px(lefts[i]);
      sh.width = px(g.s.w);
      sh.height = px(g.s.h);
      const t = tagBoxes[i];
      tags[i].dataset.side = t.side;
      tags[i].style.left = `${t.anchor.toFixed(1)}px`;
      tags[i].style.bottom = `${(BASE + t.y).toFixed(1)}px`;
      const d = dims[i].style;
      d.left = px(lefts[i]);
      d.width = px(g.s.w);
      d.setProperty('--lane', overlay && i === 1 ? '1' : '0');
    });
    bar.style.width = px(10);
  };
  layout();
  // 先摆好再开过渡，免得第一次画出来时从左上角滑进来
  requestAnimationFrame(() => stage.classList.add('is-ready'));

  for (const btn of fig.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    btn.disabled = false;
    btn.addEventListener('click', () => {
      fig.dataset.mode = btn.dataset.mode;
      for (const o of fig.querySelectorAll<HTMLButtonElement>('[data-mode]')) o.setAttribute('aria-pressed', String(o === btn));
      layout();
    });
  }

  let w = stage.clientWidth;
  new ResizeObserver(() => {
    if (Math.abs(stage.clientWidth - w) > 8) {
      w = stage.clientWidth;
      layout();
    }
  }).observe(stage);
}
