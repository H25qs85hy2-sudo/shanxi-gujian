// 古建入门：三把钥匙（认形制、读等级、拆结构），文字在 data/intro.json，每条带类型和出处。
// 交互都复用现成的：屋顶变形器嵌 roof.html?embed，两座模型嵌 nanchan.html / foguang.html 的 ?bare 模式，
// 用 postMessage 控制拆开和高亮（指令见 src/model/viewer.ts）。
import '../style.css';
import '../map/map.css';
import '../building/building.css';
import './intro.css';
import { wireRoofs, wireSegments } from './study';
import catalog from 'virtual:catalog';
import { photoPoster } from '../building/poster';
import { scaleFigure, wireScaleFigure } from '../building/scalefig';
import { fitEmbedHeights } from '../embed-height';
import intro from '../../data/intro.json';
import nanchanPage from '../../data/buildings/nanchan.json';
import foguangPage from '../../data/buildings/foguang.json';
import nanchanModel from '../../data/models/nanchan.json';
import foguangModel from '../../data/models/foguang.json';
import { units, type Unit } from '../map/data';
import { photosOf } from '../map/photos';
import { renderThumb } from '../map/thumbs';
import { reveal } from '../reveal';
import { keepWords } from '../phrase';
import { shapeState } from '../map/thumbspec';
import { stillHtml } from '../topic/opening';
import { citationKind, createCitations, sectionNumber, type Citation } from '../cite';

fitEmbedHeights();

interface ModelPart extends Citation {
  name: string;
  layer: string;
  desc: string;
}

const REPO = 'https://github.com/H25qs85hy2-sudo/shanxi-gujian';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const root = document.querySelector<HTMLElement>('#page')!;
const NC = nanchanModel.parts as Record<string, ModelPart>;
const FG = foguangModel.parts as Record<string, ModelPart>;

/** 模型框：先摆一张实拍（带署名），点了、或电脑上快滚到时读入模型 */
const modelBox = (id: string, which: string, name: string, unitId: string, photo: string) => {
  const shot = photosOf(unitId).find((x) => x.file.endsWith(`/${photo}.jpg`));
  return `<div class="in-frame in-model in-photo" id="${id}">${shot ? photoPoster(shot) : ''}<button type="button" class="bp-model-open" data-open="${which}">打开${name}模型<small>要读入不少贴图，比较占内存</small></button></div>`;
};

const cite = createCitations();
const fact = (f: Citation & { text: string }) => `<p>${cite.text(f)}</p>`;
const onsite = (t: string) => `<p class="in-onsite"><b>到现场</b>${esc(t)}</p>`;

const sections: [string, string][] = [];
const add = (sid: string, title: string, html: string) => {
  sections.push([sid, title]);
  return `<section class="bp-sec in-sec" id="${sid}"><h2>${sectionNumber(sections.length)}${esc(title)}</h2>${html}</section>`;
};

// ---------- 一、认形制 ----------
const F = intro.form;
/** 每种形制在山西的实例：从人工整理过的单位里挑，S 级在前 */
function examples(form: string) {
  const rank = (u: Unit) => ({ S: 0, A: 1, B: 2 })[u.curated?.tier ?? u.curated?.suggested ?? 'B'] ?? 3;
  return units
    .filter((u) => u.curated?.buildings?.some((b) => b.form?.value.includes(form)))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 4)
    .map((u) => {
      // 写到具体哪座殿：单位名去掉括号里的说明，单体名已经在单位名里的不重复
      const b = u.curated!.buildings!.find((x) => x.form?.value.includes(form))!;
      const unitName = u.name.replace(/（.*）/, '');
      const bName = b.name.replace(/（.*）/, '');
      // 只有主讲单体直接打开建筑页，其余把具体殿名带到地图。
      const page = catalog.find((c) => c.unitId === u.id && c.buildingId === b.id);
      return { href: page ? `./building.html?id=${page.id}` : `./?hall=${encodeURIComponent(b.id)}#${u.id}`, label: unitName.endsWith(bName) ? unitName : `${unitName}${bName}` };
    });
}
const shapes = F.shapes
  .map((s, i) => {
    const ex = examples(s.form);
    return `<li>
      <button class="in-shape-open" type="button" data-roof="${i}" aria-label="在模型中看${esc(s.form)}"><img data-shape="${esc(s.form)}" alt="${esc(s.form)}顶示意" /><span>看模型 ↘</span></button>
      <h4 aria-level="3">${esc(s.form)}</h4>
      <p>${esc(s.text)}</p>
      <p class="in-ex">${ex.length ? `山西：${ex.map((u) => `<a href="${esc(u.href)}">${esc(u.label)}</a>`).join('、')}` : '<span class="todo">还没有整理山西的实例</span>'}</p>
    </li>`;
  })
  .join('');
const formSec = add(
  'form',
  '认形制：先看屋顶',
  `<p class="bp-lead">${esc(F.lead)}</p>
  <ul class="in-shapes">${shapes}</ul>
  <p class="in-small"><span class="tag">示意</span>小图用屋顶变形器的示意殿堂画，不是哪一座建筑。${cite.text(F.shapesSrc)}点殿名看它的建筑页，还没有建筑页的到地图上看名片。</p>
  <h3>动手拖一拖</h3>
  <p>前四种其实是连续变过去的：拖“基本形”滑块，看山面从多高开始变成三角形。再拖“时代”滑块看屋面和斗拱怎么变。</p>
  <div id="roof-study">
    <div class="in-segments" role="group" aria-label="逐个看屋顶">${F.shapes.map(({form})=>`<button type="button">${esc(form)}</button>`).join('')}</div>
    <div class="in-roof-line"><span aria-live="polite"></span><button type="button">回到图卡 ↑</button></div>
  </div>
  <div class="in-frame in-roof"><iframe src="./roof.html?embed" title="屋顶变形器" loading="lazy"></iframe></div>
  <h3>屋面陡不陡，斗拱大不大</h3>
  <p class="bp-lead">${esc(F.era.lead)}</p>
  ${stillHtml('./topic.html')}
  <p class="in-small"><span class="tag">示意</span>左半边是唐，右半边是清。<span class="tp-ghost-note">红虚线是唐的屋面。</span>同一座示意殿堂只换了时代的尺寸，不是哪一座建筑的复原。唐的出檐、清的斗拱跳数没找到出处，是推测的；每个数怎么来的，专题页里有。</p>
  ${F.era.facts.map(fact).join('')}
  ${onsite(F.onsite)}`,
);

// ---------- 二、读等级 ----------
const G = intro.grade;
const NG = nanchanPage.keys.grade;
const gradeSec = add(
  'grade',
  '读等级：这座房子地位多高',
  `<p class="bp-lead">${esc(G.lead)}</p>
  <h3>材：一切尺寸的基本单位</h3>
  ${fact(G.rule)}
  <table class="bp-grade in-tiers"><thead><tr><th>材等</th><th>用在什么房子上</th></tr></thead>
  <tbody>${G.tiers.rows.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</tbody></table>
  <p class="in-small">${cite.text(G.tiers)}</p>
  <h3>斗拱出几跳</h3>
  ${fact(G.puzuo)}
  <div class="in-count">
    ${modelBox('count-box', 'foguang', '佛光寺东大殿', foguangPage.unitId, '06')}
    <div class="in-count-side">
      <div class="in-segments" role="group" aria-label="佛光寺斗拱视角"><button type="button">檐下看构件</button><button type="button">侧看数四跳</button></div>
      <p>${esc(G.count.text)}</p>
      <div class="in-btns" role="group" aria-label="高亮构件">${G.count.parts
        .map(([k, label]) => `<button type="button" data-part="${esc(k)}" disabled>${esc(label)}</button>`)
        .join('')}</div>
      <p class="in-part" id="count-part" aria-live="polite"></p>
    </div>
  </div>
  <h3>两座唐代殿放在一起</h3>
  <p>${esc(G.compare)}</p>
  ${scaleFigure('nanchan', 'foguang')}
  <table class="bp-grade"><thead><tr><th></th><th>南禅寺大殿</th><th>${esc(NG.with)}</th></tr></thead><tbody>${NG.rows
    .map((r) => `<tr><th scope="row">${citationKind(r)}${esc(r.label)}</th><td>${esc(r.a)}</td><td>${esc(r.b)}${cite.ref(r)}</td></tr>`)
    .join('')}</tbody></table>
  <p class="in-note">${esc(G.note)}</p>
  ${onsite(G.onsite)}`,
);

// ---------- 三、拆结构 ----------
const S = intro.structure;
const inner = NG.rows.find((r) => r.label === '殿内柱子')!;
const FS = foguangPage.keys.structure;
const structSec = add(
  'structure',
  '拆结构：房子是怎么搭起来的',
  `<p class="bp-lead">${esc(S.lead)}</p>
  <p>${esc(S.how)}</p>
  <div class="in-struct">
    <div class="in-study-stage">
      ${modelBox('struct-box', 'nanchan', '南禅寺大殿', nanchanPage.unitId, '02')}
      <div class="in-walk"><button type="button" data-prev>← 上一层</button><span aria-live="polite"></span><button type="button" data-next>逐层看 →</button></div>
    </div>
    <div class="in-struct-side">
      <div class="row"><label for="in-explode">拆开</label><output id="in-explode-out">合拢</output></div>
      <input type="range" id="in-explode" min="0" max="1" step="0.01" value="0" disabled />
      <ol class="in-layers">${S.layers
        .map(([layer, part]) => {
          const p = NC[part];
          return `<li><button type="button" data-layer="${esc(layer)}" data-part="${esc(part)}">${esc(layer)}</button>
            <div class="in-layer-desc"><p>${citationKind(p)}<b>${esc(p.name)}</b>：${esc(p.desc)}${cite.ref(p, '南禅寺模型参数表')}</p></div></li>`;
        })
        .join('')}</ol>
      <p class="in-part" id="struct-part" aria-live="polite"></p>
    </div>
  </div>
  <h3>殿里有没有柱子</h3>
  <p>${esc(S.contrast)}</p>
  <div class="in-two">
    <div><h4>南禅寺大殿</h4><p>${citationKind(inner)}殿里${esc(inner.a.replace(/^没有，/, '没有柱子，'))}：四椽栿从前檐一跨架到后檐，上面是平梁和大叉手。${cite.ref(inner)}</p></div>
    <div><h4>佛光寺东大殿</h4><p>${esc(FS.text)}</p>${FS.facts.slice(1, 2).map(fact).join('')}</div>
  </div>
  <h3 id="terms">常见名词</h3>
  <p>${esc(S.terms.lead)}</p>
  <div class="in-terms">${S.terms.groups
    .map((g) => `<section><h4>${citationKind(g)}${esc(g.title)}${cite.ref(g)}</h4><dl>${g.items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>`)
    .join('')}</div>
  ${onsite(S.onsite)}`,
);

// ---------- 试一试 ----------
const T = intro.tryit;
const trySec = add(
  'try',
  '试一试',
  `${fact(T)}<p><a class="bp-go" href="./building.html?id=nanchan">到南禅寺大殿的建筑页看三把钥匙怎么用&nbsp;→</a>　<a class="bp-go" href="./building.html?id=foguang">佛光寺东大殿&nbsp;→</a></p>
  <a class="in-next" href="./topic.html"><small>专题</small><b>从唐到清：殿顶怎么变</b><span>屋顶、出檐、斗拱怎么随时代变；同是唐代的南禅寺和佛光寺差在哪；斗拱怎么一跳一跳往外出</span></a>`,
);

// ---------- 出处、勘误 ----------
const issue = `${REPO}/issues/new?title=${encodeURIComponent('勘误：古建入门')}&body=${encodeURIComponent(
  '页面：古建入门（intro.html）\n\n哪一条有问题：\n\n应该是：\n\n依据（书名、页码或链接）：\n',
)}`;
const body = formSec + gradeSec + structSec + trySec;
const biblio = add(
  'sources',
  '出处',
  `${cite.list()}
  <div class="bp-errata" id="errata"><h3>我发现了错误</h3>
    <p>${esc(intro.review)}发现说法有错，或者有更好的出处，请<a href="${esc(issue)}" target="_blank" rel="noopener">在 GitHub 上提一条勘误</a>（需要 GitHub 账号），写明哪一条、应该是什么、依据是什么。</p></div>`,
);

// 三把钥匙各配一张图，照自南禅寺、佛光寺的复原模型（scripts/intro-keys.mjs 画的）
const keyArt = (n: number, w: number, h: number, alt: string) =>
  `<img src="${import.meta.env.BASE_URL}intro/key-${n}.webp" width="${w}" height="${h}" alt="${alt}" />`;
const hero = `<header class="in-hero" id="top">
  <h1>古建入门</h1>
  <p class="bp-lead">${esc(intro.lead)}</p>
  <ol class="in-keys in-keys-art">
    <li><a href="#form">${keyArt(1, 720, 447, '南禅寺大殿的线稿，屋顶涂成朱砂色')}<b>一</b><span>认形制</span><small>什么顶，哪个时代</small></a></li>
    <li><a href="#grade">${keyArt(2, 720, 289, '南禅寺大殿和佛光寺东大殿的正面剪影，同一比例叠在一起')}<b>二</b><span>读等级</span><small>开几间，用多大的材，出几跳</small></a></li>
    <li><a href="#structure">${keyArt(3, 720, 908, '南禅寺大殿一层层拆开的线稿，斗拱那一层涂成朱砂色')}<b>三</b><span>拆结构</span><small>柱、斗拱、梁、槫、椽怎么叠起来</small></a></li>
  </ol>
  <p class="in-keys-note">三张图照自本站的复原模型：都是南禅寺大殿；第二张后面的灰影是佛光寺东大殿，同一比例。</p>
  <p class="bp-review">${esc(intro.review)}<a href="#errata">我发现了错误</a></p>
</header>`;
const toc = `<nav class="bp-toc" aria-label="本页目录"><a href="#top">开头</a>${sections
  .map(([sid, t]) => `<a href="#${sid}">${esc(t.split('：')[0])}</a>`)
  .join('')}</nav>`;
root.innerHTML = `${hero}<div class="bp-body">${toc}<div class="bp-main">${body}${biblio}</div></div>`;
keepWords(root);
cite.wire(root, (button) => {
  // 回到折起的构件说明时，先展开这一层，让角标能接到焦点。
  const layer = button.closest('.in-layers li')?.querySelector<HTMLButtonElement>('[data-layer]')?.dataset.layer;
  if (layer) {
    following = false;
    markLayer(layer);
    structPart.textContent = '';
    showLayer(layer);
  }
});
reveal(root, '.bp-sec > *');
wireScaleFigure();
wireRoofs(root, F.shapes);

// ---------- 交互 ----------
// 形制的小图：一张张排队画，共用一个离屏画布
(async () => {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-shape]')) {
    img.src = await renderThumb(shapeState(img.dataset.shape!));
  }
})().catch((e) => console.warn('示意小图没有画出来', e));

/** 嵌进来的模型页：点了才读；读好后启用旁边的按钮 */
const frames: Record<string, HTMLIFrameElement | null> = { nanchan: null, foguang: null };
const send = (which: string, msg: Record<string, unknown>) => frames[which]?.contentWindow?.postMessage(msg, location.origin);
const ready = new Set<string>();
const NAMES: Record<string, string> = { nanchan: '南禅寺大殿', foguang: '佛光寺东大殿' };
for (const b of root.querySelectorAll<HTMLButtonElement>('[data-open]')) {
  b.addEventListener('click', () => {
    const which = b.dataset.open!;
    const box = b.parentElement!;
    box.classList.add('open', 'loading');
    b.remove();
    // 照片留到模型读好再撤。数出跳、拆结构都是看构件，和建筑页讲解一样用陈列模式；flow：手机上在模型上下划仍能翻页
    // 佛光寺的照片是斗拱特写，模型一开始就在檐下，照片撤掉时接得上
    box.insertAdjacentHTML('beforeend', `<iframe src="./${which}.html?bare&look=museum&flow${which === 'foguang' ? '&view=eave' : ''}" title="${NAMES[which]}三维模型"></iframe><p class="bp-loading">正在读入 3D 模型……</p>`);
    const frame = (frames[which] = box.querySelector('iframe')!);
    // 没等到模型的消息时的兜底
    frame.addEventListener('load', () => setTimeout(() => unveil(which), 20000), { once: true });
  });
}
/** 模型读好（或读不出、由它自己写明原因）：撤掉照片 */
function unveil(which: string) {
  const box = frames[which]?.parentElement;
  if (!box?.classList.contains('loading')) return;
  box.classList.remove('loading');
  box.querySelector('.bp-match-credit')?.remove();
  setTimeout(() => box.querySelector('.bp-match-poster')?.remove(), 700);
}
// 电脑上快滚到时自己读入；手机、平板怕占内存，省流量时怕费流量，都等读者点
const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
if (!saveData && !matchMedia('(hover: none)').matches) {
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        near.unobserve(e.target);
        e.target.querySelector<HTMLButtonElement>('[data-open]')?.click();
      }
    },
    { rootMargin: '400px 0px' },
  );
  for (const box of root.querySelectorAll('.in-model')) near.observe(box);
}
const countBox = root.querySelector<HTMLElement>('#count-box')!;
const structBox = root.querySelector<HTMLElement>('#struct-box')!;
const explode = root.querySelector<HTMLInputElement>('#in-explode')!;
const explodeOut = root.querySelector<HTMLOutputElement>('#in-explode-out')!;
const countPart = root.querySelector<HTMLElement>('#count-part')!;
const structPart = root.querySelector<HTMLElement>('#struct-part')!;

window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  const which = Object.keys(frames).find((k) => frames[k]?.contentWindow === e.source);
  if (!which) return;
  const d = e.data as { type: string; part?: string | null; name?: string; layer?: string; desc?: string; sound?: string };
  if (d.type === 'model-ready' || d.type === 'model-failed') unveil(which);
  if (d.type === 'model-ready' && !ready.has(which)) {
    ready.add(which);
    if (which === 'foguang') {
      if (counting) countView(true);
      for (const b of countBox.parentElement!.querySelectorAll<HTMLButtonElement>('[data-part]')) b.disabled = false;
    } else {
      explode.disabled = false;
      // 读好之前点过的层、拖过的滑块，补发一次
      const cur = root.querySelector<HTMLButtonElement>('.in-layers [data-layer][aria-pressed="true"]');
      showLayer(cur?.dataset.layer ?? null);
      send('nanchan', { cmd: 'explode', k: Number(explode.value) });
    }
  }
  if (d.type === 'model-failed' && which === 'foguang') {
    countModes.hidden = true;
  }
  if (d.type === 'model-part') {
    const out = which === 'foguang' ? countPart : structPart;
    out.innerHTML = d.part ? `<b>${esc(d.name ?? '')}</b>（${esc(d.layer ?? '')}层${d.sound ? `，${esc(d.sound)}` : ''}）：${esc(d.desc ?? '')}` : '';
    if (which === 'nanchan') markLayer(d.layer ?? null);
  }
});

// 在同一个模型中进出局部，回到檐下恢复之前选中的构件。
const countModes = root.querySelector<HTMLElement>('.in-count-side .in-segments')!;
const jumpScene = FS.facts.find(f => f.scene && 'jumps' in f.scene && f.scene.jumps)?.scene;
let counting = false;
let selectedJump = 1;
const markView = wireSegments(countModes, i => {
  countView(i === 1);
  revealCount();
});
function revealCount() {
  const top = innerWidth <= 760 ? 48 : 12;
  const rect = countBox.getBoundingClientRect();
  if (rect.top >= top && rect.bottom <= innerHeight - 12) return;
  const spare = Math.max(0, innerHeight - rect.height - top - 12);
  const target = top + spare * (innerWidth <= 1000 ? .15 : .5);
  scrollBy({top:rect.top - target, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
}
function countView(on: boolean) {
  counting = on;
  markView(Number(on));
  const previous = root.querySelector<HTMLButtonElement>('.in-btns [aria-pressed="true"]');
  countPart.hidden = on;
  if (!frames.foguang) countBox.querySelector<HTMLButtonElement>('[data-open]')?.click();
  if (!ready.has('foguang')) return;
  if (on && jumpScene?.cut) {
    send('foguang', {cmd:'part', part:null});
    send('foguang', {cmd:'cut', ...jumpScene.cut});
    send('foguang', {cmd:'jumps', on:true, near: countBox.clientWidth < 495 ? 1 : .64});
    send('foguang', {cmd:'jump-control', k:selectedJump});
  } else {
    send('foguang', {cmd:'jumps', on:false});
    send('foguang', {cmd:'cut', axis:null});
    send('foguang', {cmd:'view', view:'eave', ms:580});
    if (previous) send('foguang', {cmd:'part', part:previous.dataset.part});
  }
}
window.addEventListener('message', e => {
  if (e.origin === location.origin && e.source === frames.foguang?.contentWindow && e.data?.type === 'jump-state') selectedJump = e.data.k;
});

// 数出跳：高亮佛光寺的一类构件
for (const b of countBox.parentElement!.querySelectorAll<HTMLButtonElement>('[data-part]')) {
  b.addEventListener('click', () => {
    const on = counting || b.getAttribute('aria-pressed') !== 'true';
    if (counting) countView(false);
    revealCount();
    for (const o of countBox.parentElement!.querySelectorAll('[data-part]')) o.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-pressed', String(on));
    const part = on ? b.dataset.part! : null;
    send('foguang', { cmd: 'part', part });
    countPart.innerHTML = part ? `<b>${esc(FG[part].name)}</b>：${esc(FG[part].desc)}` : '';
  });
}

// 拆结构：点层名高亮那一层；没打开模型时先打开。
// 藏在屋顶底下的几层，合着的时候亮了也看不见：先把压在上面的揭掉。拆开以后各层自己露出来了，就都放回去
const COVERED: Record<string, string[]> = { 梁架: ['屋面', '椽'], 槫: ['屋面', '椽'], 椽: ['屋面'] };
let shownLayer: string | null = null;
let lifted = '';
function uncover() {
  if (!ready.has('nanchan')) return; // 读好时会再来一次
  const layers = Number(explode.value) < 0.3 ? (COVERED[shownLayer ?? ''] ?? []) : [];
  if (layers.join() === lifted) return;
  lifted = layers.join();
  send('nanchan', { cmd: 'hide', layers });
}
function showLayer(layer: string | null) {
  shownLayer = layer;
  uncover();
  send('nanchan', { cmd: 'layer', layer });
}
function markLayer(layer: string | null) {
  for (const o of root.querySelectorAll<HTMLButtonElement>('.in-layers [data-layer]')) {
    const on = o.dataset.layer === layer;
    o.setAttribute('aria-pressed', String(on));
    o.parentElement!.classList.toggle('on', on);
  }
  syncWalk();
}
for (const b of root.querySelectorAll<HTMLButtonElement>('.in-layers [data-layer]')) {
  b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    const layer = on ? b.dataset.layer! : null;
    following = false;
    markLayer(layer);
    structPart.textContent = '';
    if (!frames.nanchan) structBox.querySelector<HTMLButtonElement>('[data-open]')?.click();
    showLayer(layer);
  });
}
explode.addEventListener('input', () => {
  const k = Number(explode.value);
  send('nanchan', { cmd: 'explode', k });
  uncover();
  explodeOut.textContent = k < 0.02 ? '合拢' : k > 0.98 ? '全部拆开' : '拆开中';
});

// 目录跟着滚动高亮
const links = new Map([...root.querySelectorAll<HTMLAnchorElement>('.bp-toc a')].map((a) => [a.hash.slice(1), a]));
const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      for (const [k, a] of links) k === e.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    }
  },
  { rootMargin: '-30% 0px -60% 0px' },
);
for (const k of links.keys()) {
  const el = document.getElementById(k);
  if (el) io.observe(el);
}

// Motion Prompt #068 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#068
// 只在主动选择逐层看以后跟随阅读，普通滚动不接管模型。
const walk = root.querySelector<HTMLElement>('.in-walk')!;
const prev = walk.querySelector<HTMLButtonElement>('[data-prev]')!;
const next = walk.querySelector<HTMLButtonElement>('[data-next]')!;
const layers = [...root.querySelectorAll<HTMLButtonElement>('.in-layers [data-layer]')];
const position = () => layers.findIndex(b => b.getAttribute('aria-pressed') === 'true');
let following = false;
let moving = false;
function syncWalk() {
  const i = position();
  prev.disabled = i <= 0;
  next.textContent = i < 0 ? '逐层看 →' : i === layers.length - 1 ? '回到整座' : '下一层 →';
  walk.querySelector('span')!.textContent = i < 0 ? '整座' : `${i+1} / ${layers.length}　${layers[i].dataset.layer}`;
  walk.style.setProperty('--walk', String((i+1)/layers.length));
}
syncWalk();
function stepLayer(i: number, scroll = true) {
  const layer = layers[i]?.dataset.layer ?? null;
  if (!frames.nanchan) structBox.querySelector<HTMLButtonElement>('[data-open]')?.click();
  following = !!layer;
  markLayer(layer);
  structPart.textContent = '';
  showLayer(layer);
  if (!scroll) return;
  const mobile = matchMedia('(max-width: 1000px)').matches;
  const item = layers[i]?.parentElement ?? structBox.closest('.in-struct')!;
  const box = item.getBoundingClientRect();
  const top = !layer ? 64 : mobile ? (innerWidth <= 760 ? 44 : 0) + walk.parentElement!.offsetHeight + 16 : innerHeight * .4;
  moving = true;
  if (mobile || box.top < 36 || box.bottom > innerHeight - 16 || !layer || walk.getBoundingClientRect().bottom > innerHeight - 8) {
    scrollBy({top:box.top-top, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant':'smooth'});
  }
}
prev.onclick = () => stepLayer(position()-1);
next.onclick = () => stepLayer(position()+1);
const resume = () => { moving = false; };
window.addEventListener('wheel', resume, {passive:true});
window.addEventListener('touchmove', resume, {passive:true});
window.addEventListener('keydown', e => {
  if (['PageUp','PageDown','ArrowUp','ArrowDown',' '].includes(e.key)) resume();
});
window.addEventListener('scroll', () => {
  if (!following || moving) return;
  const mobile = matchMedia('(max-width: 1000px)').matches;
  const line = mobile ? walk.getBoundingClientRect().bottom + 45 : innerHeight * .4;
  if (layers[0].getBoundingClientRect().top > innerHeight || layers.at(-1)!.getBoundingClientRect().bottom < 0) return;
  const i = layers.findIndex(b => b.parentElement!.getBoundingClientRect().bottom > line);
  const target = i < 0 ? layers.length-1 : i;
  if (target !== position()) stepLayer(target, false);
}, {passive:true});
