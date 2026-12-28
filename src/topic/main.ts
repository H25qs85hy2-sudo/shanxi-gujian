// 专题：时代演变（2026-12-15，外部评估 11.3；作者看过样片定下，从古建入门末尾链过来）。
// 不另写新事实：每一节的说法都取自站里已有、带出处的数据（古建入门 data/intro.json、两座建筑页、屋顶变形器的时代参照点
// src/roof/references.ts），交互也都复用现成的（屋顶变形器和它的时代参照点、同比例对比、佛光寺模型的逐跳点亮）。
// 本页只负责按四个问题把它们串起来；问题和过渡的话不是事实，不标出处。
import '../style.css';
import '../map/map.css';
import '../building/building.css';
import '../intro/intro.css';
import './topic.css';
import { fitEmbedHeights } from '../embed-height';
import { photoPoster } from '../building/poster';
import { photosOf } from '../map/photos';
import intro from '../../data/intro.json';
import foguangPage from '../../data/buildings/foguang.json';
import { reveal } from '../reveal';
import { keepWords } from '../phrase';
import { ERA_REFS, SOURCES, type EraRef, type SourceKey } from '../roof/references';
import { openingHtml, wireOpening } from './opening';
import { FOGUANG, NANCHAN, type HallPlan } from './plans';
import { citationKind, createCitations, sectionNumber, type Citation } from '../cite';

fitEmbedHeights();

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const root = document.querySelector<HTMLElement>('#page')!;
const cite = createCitations();
const fact = (f: Citation & { text: string }) => `<p>${cite.text(f)}</p>`;
const sections: [string, string][] = [];
const add = (sid: string, q: string, html: string) => {
  sections.push([sid, q]);
  return `<section class="bp-sec in-sec tp-q" id="${sid}"><h2>${sectionNumber(sections.length)}${esc(q)}</h2>${html}</section>`;
};

// ---------- 壹 屋顶、出檐、斗拱 ----------
// 时代参照点的数字和出处在 src/roof/references.ts（屋顶变形器用的同一份）；“没有出处，暂时假定”的标“推测”
const KIND: Record<SourceKey, string> = { liang1944: '实测', qinghua2011: '实测', yzfs: '规定', qing: '规定', derived: '换算', assumed: '推测' };
const ROWS: [string, keyof EraRef, (v: number) => string][] = [
  ['屋面坡度：檐口一段', 'slopeEave', (v) => `每平进 1 米升 ${v.toFixed(2)} 米`],
  ['屋面坡度：屋脊一段', 'slopeRidge', (v) => `每平进 1 米升 ${v.toFixed(2)} 米`],
  ['斗拱出几跳', 'jumps', (v) => `${v} 跳`],
  ['每跳长', 'jump', (v) => `${v.toFixed(2)} 米`],
  ['出檐（柱中到檐口）', 'eave', (v) => `${v.toFixed(1)} 米`],
  ['其中飞椽', 'fly', (v) => (v ? `${v.toFixed(2)} 米` : '没有飞椽')],
];
const used = new Set<SourceKey>();
const eraTable = `<div class="tp-scroll"><table class="bp-grade tp-era"><thead><tr><th></th>${ERA_REFS.map(
  (r) => `<th>${esc(r.name)}<small>${esc(r.basis)}</small></th>`,
).join('')}</tr></thead><tbody>${ROWS.map(
  ([label, key, fmt]) =>
    `<tr><th scope="row">${esc(label)}</th>${ERA_REFS.map((r) => {
      const c = r[key] as { v: number; src: SourceKey; note: string };
      used.add(c.src);
      const k = KIND[c.src];
      return `<td class="${k === '推测' ? 'tp-guess' : ''}"><b class="tnum">${esc(fmt(c.v))}</b><span class="tp-k tp-k-${k}">${k}</span><small>${esc(c.note)}</small></td>`;
    }).join('')}</tr>`,
).join('')}</tbody></table></div>`;
const usedList = [...used].filter((k) => k !== 'derived' && k !== 'assumed').map((k) => `<li>${esc(SOURCES[k])}</li>`).join('');
const ERA = intro.form.era;
const q1 = add(
  'roof',
  '唐宋到明清，屋顶、出檐、斗拱怎么变？',
  `<p class="bp-lead">${esc(ERA.lead.replace(/^再看/, '先看'))}</p>
  <details class="tp-fold" id="era-table">
    <summary><span class="fold-sum">每个数怎么来的<small>唐、宋、清三个时代，各六个数，附出处</small></span><span class="fold-hint" aria-hidden="true"></span></summary>
    ${eraTable}
    <p class="in-small">“实测”是唐那一列取佛光寺东大殿量出来的数，“规定”是《营造法式》《工程做法》的条文按一种材等换算，“换算”是由别的数算出来的，“推测”是没找到出处、暂时假定的（淡色）。<span class="tp-tap">点标签看这个数是怎么来的。</span>这一张表的出处：</p>
    <ul class="tp-srcs in-small">${usedList}</ul>
  </details>
  ${fact(ERA.facts[1])}
  <h3>换成立体的看</h3>
  <p>开场那张剖面图的同一座示意殿堂，五间、庑殿顶。拖下面的“时代”滑块，从唐一路拖到清。<span class="tag">示意</span>滑块上只有唐、宋、清三个参照点，中间是按比例插出来的，元代没有自己的参照，拖到中间看到的不是哪个朝代的实物。</p>
  <div class="in-frame in-roof"><iframe src="./roof.html?embed&form=%E5%BA%91%E6%AE%BF&era=0" title="屋顶变形器" loading="lazy"></iframe></div>`,
);

// ---------- 贰 同是唐代的两座殿 ----------
const FG = foguangPage.keys.grade;
const pick = ['年代', '面阔', '屋顶', '柱头斗拱', '柱间斗拱（补间）', '用材'];
const rows = FG.rows.filter((r) => pick.includes(r.label));
const q2 = add(
  'tang',
  '同是唐代，南禅寺和佛光寺差在哪？',
  `<p>${esc(FG.text)}</p>
  <div class="tp-scroll"><table class="bp-grade"><thead><tr><th></th><th>佛光寺东大殿</th><th>${esc(FG.with)}</th></tr></thead><tbody>${rows
    .map((r) => `<tr><th scope="row">${citationKind(r)}${esc(r.label)}</th><td>${esc(r.a)}</td><td>${esc(r.b)}${cite.ref(r)}</td></tr>`)
    .join('')}</tbody></table></div>
  ${fact(ERA.facts[2])}
  <h3>按同一比例站在一起</h3>
  <p>两座都是按实测尺寸生成的模型，从正面照成剪影，旁边站一个 1.7 米的人。可以换成侧面、叠在一起，或者加别的殿进来。</p>
  <div class="in-frame tp-compare"><iframe src="./compare.html?embed&ids=nanchan,foguang&side=front" title="同比例对比：南禅寺大殿和佛光寺东大殿" loading="lazy"></iframe></div>`,
);

// ---------- 叁 斗拱逐跳 ----------
const jumpFact = foguangPage.keys.structure.facts.find((f) => (f as { scene?: { jumps?: boolean } }).scene?.jumps)!;
// 没点开时先摆这朵斗拱的实拍：正面看，四跳一层层叠着。竖幅照片的中图只有六百像素宽，铺满这个框会糊，用大图
const poster = photosOf(foguangPage.unitId).find((x) => x.file.endsWith('/06.jpg'));
const q3 = add(
  'jumps',
  '斗拱怎么一跳一跳往外出？',
  `${fact(intro.grade.puzuo)}
  ${fact(jumpFact)}
  <div class="in-frame in-model in-photo tp-model" id="jump-box">${poster ? photoPoster(poster).replace('-m.jpg', '.jpg') : ''}<button type="button" class="bp-model-open"><span>打开模型，看四跳依次亮起</span><small>要读入不少贴图，比较占内存</small></button></div>
  <p class="in-small">模型从前檐一朵柱头斗拱的旁边剖开，侧面看这一朵。模型里两层下昂外端都伸到第四跳头（实物下层只到第三跳），是模型的简化。</p>`,
);

// ---------- 肆 空间尺度 ----------
/** 图上的面阔、进深、柱位取自两座模型的参数表，出处也照那里的 */
const GRID: Citation = { kind: '史料记载', src: ['zhang-2022', 'zhang-liu-zang-2007'], where: '南禅寺：表 4、表 5；佛光寺：表五、表六，第 37–38 页' };
const area = (p: HallPlan) => p.w * p.d;
const hall = (name: string, p: HallPlan) =>
  `<div class="tp-plan">${p.svg}<b>${name}</b><span>面阔 ${p.w.toFixed(1)} 米，进深 ${p.d.toFixed(1)} 米</span><span>约 ${Math.round(area(p) / 5) * 5} 平方米</span></div>`;
const inner = FG.rows.find((r) => r.label === '殿内柱子')!;
const q4 = add(
  'space',
  '两座大殿的里面，空间差多少？',
  `<p class="bp-lead">光看殿身占地，佛光寺东大殿约是南禅寺大殿的${'一二三四五六七八九'[Math.round(area(FOGUANG) / area(NANCHAN)) - 1]}倍。${cite.ref(GRID)}</p>
  <figure class="tp-plans">
    ${hall('南禅寺大殿', NANCHAN)}
    ${hall('佛光寺东大殿', FOGUANG)}
    <figcaption><i class="tp-bar" aria-hidden="true"></i>5 米。两张柱网同一比例，前檐在下；圆点是柱子，红的是殿里的内柱。面阔、进深从柱中量到柱中，占地是两个数相乘。</figcaption>
  </figure>
  <table class="bp-grade"><tbody><tr><th scope="row">${citationKind(inner)}${esc(inner.label)}</th><td>佛光寺：${esc(inner.a)}</td><td>南禅寺：${esc(inner.b)}${cite.ref(inner)}</td></tr></tbody></table>
  <h3>侧面叠在一起看</h3>
  <p>同一比例、从侧面照，两座的进深、柱高、屋顶高叠在一起比。</p>
  <div class="in-frame tp-compare tp-solo"><iframe src="./compare.html?embed&solo&ids=nanchan,foguang&side=side&mode=overlay" title="同比例对比：侧面叠在一起" loading="lazy"></iframe></div>`,
);

const biblio = add('sources', '出处', cite.list());
// 页尾接着看：讲到的两座唐殿的建筑页、模型总页
const NEXT = [
  ['./building.html?id=nanchan', '建筑页', '南禅寺大殿', '时间轴、故事、三把钥匙、到现场必看'],
  ['./building.html?id=foguang', '建筑页', '佛光寺东大殿', '时间轴、故事、三把钥匙、到现场必看'],
  ['./models.html', '模型', '九座古建筑，拆开来看', '从唐到元，三维模型一座座换着看'],
];
const next = `<nav class="tp-next" aria-label="接着看">${NEXT.map(([href, kind, name, what]) => `<a class="in-next" href="${href}"><small>${kind}</small><b>${name}</b><span>${what}</span></a>`).join('')}</nav>`;
const hero = `<header class="in-hero" id="top">
  <p class="tp-badge"><a href="./intro.html">古建入门</a> · 专题</p>
  <h1>从唐到清：殿顶怎么变</h1>
  <p class="bp-lead">左边停在唐，右边一路变到清：屋面变陡，出檐变短，斗拱变小。</p>
  ${openingHtml()}
  <ol class="in-keys tp-keys">${sections
    .slice(0, 4)
    .map(([sid, q], i) => `<li><a href="#${sid}"><b>${'一二三四'[i]}</b>${esc(q)}</a></li>`)
    .join('')}</ol>
</header>`;
const toc = `<nav class="bp-toc" aria-label="本页目录"><a href="#top">开头</a>${sections
  .map(([sid, t], i) => `<a href="#${sid}">${i < 4 ? ['屋顶', '两座唐殿', '斗拱', '空间'][i] : esc(t)}</a>`)
  .join('')}</nav>`;
root.innerHTML = `${hero}<div class="bp-body">${toc}<div class="bp-main">${q1 + q2 + q3 + q4}${biblio}${next}</div></div>`;
keepWords(root);
cite.wire(root);
reveal(root, '.bp-sec > *');

// 手机上格子窄，说明先收起：点标签，在这一行下面展开。电脑上说明就写在格子里，标签不用点
const narrow = matchMedia('(max-width: 760px)');
function wireNotes() {
  root.querySelectorAll('.tp-note').forEach((x) => x.remove());
  for (const tag of root.querySelectorAll<HTMLElement>('.tp-era .tp-k')) {
    const el = document.createElement(narrow.matches ? 'button' : 'span');
    el.className = tag.className;
    el.textContent = tag.textContent;
    tag.replaceWith(el);
    if (!(el instanceof HTMLButtonElement)) continue;
    el.type = 'button';
    el.setAttribute('aria-expanded', 'false');
    el.addEventListener('click', () => {
      const open = el.getAttribute('aria-expanded') === 'true';
      const row = el.closest('tr')!;
      row.querySelector('.tp-note')?.remove();
      row.querySelectorAll('[aria-expanded]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      if (open) return;
      el.setAttribute('aria-expanded', 'true');
      const note = document.createElement('td');
      note.className = 'tp-note';
      const cells = [...row.querySelectorAll('td')];
      note.textContent = `${ERA_REFS[cells.indexOf(el.closest('td')!)].name}：${el.closest('td')!.querySelector('small')!.textContent}`;
      row.append(note);
    });
  }
}
narrow.addEventListener('change', wireNotes);
wireNotes();

// 开场的剖面图；图下“每个数怎么来的”跳到尺寸表，顺手展开
wireOpening(root, (at, key) => KIND[ERA_REFS.find((r) => r.at === at)![key].src]);
const fold = root.querySelector<HTMLDetailsElement>('#era-table')!;
const openFold = () => {
  if (location.hash === '#era-table') fold.open = true;
};
root.querySelector('.tp-open a[href="#era-table"]')!.addEventListener('click', () => (fold.open = true));
addEventListener('hashchange', openFold);
openFold();

// 佛光寺模型：点了才读；读好后横剖在一朵柱头铺作旁边，逐跳点亮（和建筑页拆结构第 3 条同一个画面）
let frame: HTMLIFrameElement | null = null;
const box = root.querySelector<HTMLElement>('#jump-box')!;
box.querySelector('button')!.addEventListener('click', () => {
  box.classList.add('open', 'loading');
  box.querySelector('button')!.remove();
  // 照片留到模型读好再撤（和古建入门的模型框一样）
  box.insertAdjacentHTML('beforeend', `<iframe src="./foguang.html?bare&nohint&look=museum&flow" title="佛光寺东大殿三维模型"></iframe><p class="bp-loading">正在读入 3D 模型……</p>`);
  frame = box.querySelector('iframe')!;
  // 没等到模型的消息时的兜底
  frame.addEventListener('load', () => setTimeout(unveil, 20000), { once: true });
});
/** 模型读好（或读不出、由它自己写明原因）：撤掉照片 */
function unveil() {
  if (!box.classList.contains('loading')) return;
  box.classList.remove('loading');
  box.querySelector('.bp-match-credit')?.remove();
  setTimeout(() => box.querySelector('.bp-match-poster')?.remove(), 700);
}
const scene = (jumpFact as { scene?: { cut?: { axis: string; k: number } } }).scene!;
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return;
  const { type } = e.data as { type?: string };
  if (type === 'model-failed') unveil();
  if (type !== 'model-ready') return;
  const send = (m: Record<string, unknown>) => frame!.contentWindow!.postMessage(m, location.origin);
  send({ cmd: 'cut', axis: scene.cut!.axis, k: scene.cut!.k });
  // 这里只讲这一朵：镜头凑到建筑页的一半远；手机上框是方的，远一点才放得下四跳
  send({ cmd: 'jumps', on: true, near: narrow.matches ? 0.78 : 0.5 });
  // 镜头挪到剖面跟前再撤照片，免得先闪一下整座殿
  setTimeout(unveil, 900);
});

// 目录跟着滚动高亮
const links = new Map([...root.querySelectorAll<HTMLAnchorElement>('.bp-toc a')].map((a) => [a.hash.slice(1), a]));
const io = new IntersectionObserver(
  (entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      for (const [k, a] of links) k === en.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    }
  },
  { rootMargin: '-30% 0px -60% 0px' },
);
for (const k of links.keys()) {
  const el = document.getElementById(k);
  if (el) io.observe(el);
}
