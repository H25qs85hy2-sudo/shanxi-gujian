// 同比例对比：把本站的几座模型按同一比例摆在一起看。
// 剪影不另外整理尺寸，直接用各模型的生成程序（src/<id>/model.ts、src/wudian/）建出来，用正投影相机从正面（或侧面）照一遍、涂成一色，
// 所以和模型页永远一致；模型改了参数，这里跟着变。每座的精度（依据图纸复原 / 示意）照参数表标出来。
import * as THREE from 'three';
import '../style.css';
import './compare.css';
import catalog from 'virtual:catalog';
import { units } from '../map/data';
import type { BuiltModel, ModelTable } from '../model/kit';

interface Entry {
  /** 模型名（同名的 html 是模型页） */
  id: string;
  /** curated.json 里这个单位的单体 id，年代从那里取 */
  buildingId: string;
  table: () => Promise<ModelTable>;
  build: () => Promise<BuiltModel>;
}

const wudian = (json: () => Promise<{ default: unknown }>) => async () => {
  const [{ derive, buildHall }, t] = await Promise.all([import('../wudian/hall'), json()]);
  return buildHall(derive(t.default as ModelTable));
};
const table = (json: () => Promise<{ default: unknown }>) => async () => (await json()).default as ModelTable;

const ENTRIES: Entry[] = [
  { id: 'nanchan', buildingId: 'dadian', table: table(() => import('../../data/models/nanchan.json')), build: async () => (await import('../nanchan/model')).buildNanchan() as BuiltModel },
  { id: 'foguang', buildingId: 'dongdadian', table: table(() => import('../../data/models/foguang.json')), build: async () => (await import('../foguang/model')).buildFoguang() },
  { id: 'shengmudian', buildingId: 'shengmudian', table: table(() => import('../../data/models/shengmudian.json')), build: async () => (await import('../shengmudian/model')).buildShengmudian() },
  { id: 'jiwang', buildingId: 'zhengdian', table: table(() => import('../../data/models/jiwang.json')), build: wudian(() => import('../../data/models/jiwang.json')) },
  { id: 'bojia', buildingId: 'bojiajiaozangdian', table: table(() => import('../../data/models/bojia.json')), build: async () => (await import('../bojia/model')).buildBojia() },
  { id: 'muta', buildingId: 'shijiata', table: table(() => import('../../data/models/muta.json')), build: async () => (await import('../muta/model')).buildMuta() },
  { id: 'shanhuadian', buildingId: 'daxiongbaodian', table: table(() => import('../../data/models/shanhuadian.json')), build: wudian(() => import('../../data/models/shanhuadian.json')) },
  { id: 'huayandian', buildingId: 'daxiongbaodian', table: table(() => import('../../data/models/huayandian.json')), build: wudian(() => import('../../data/models/huayandian.json')) },
  { id: 'sanqing', buildingId: 'sanqingdian', table: table(() => import('../../data/models/sanqing.json')), build: wudian(() => import('../../data/models/sanqing.json')) },
];
const DEFAULT = ['nanchan', 'foguang', 'shengmudian', 'muta'];
/** 人的高度（米），画一个人做比例参照 */
const PERSON = 1.7;
/** 剪影的分辨率：每米多少像素 */
const PPM = 36;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const root = document.getElementById('page')!;

// ---------- 每座的名字、年代、精度 ----------
interface Info {
  e: Entry;
  name: string;
  /** 页面上写的年代 */
  era: string;
  /** 排序用 */
  year: number;
  precision: string;
  unitId: string;
  page?: string;
}
async function infoOf(e: Entry): Promise<Info> {
  const t = (await e.table()) as ModelTable & { building: string; unitId: string; precision: string };
  const u = units.find((x) => x.id === t.unitId)!;
  const b = u.curated?.buildings?.find((x) => x.id === e.buildingId);
  return {
    e,
    name: t.building,
    era: b?.year ? b.year.label : `名录作“${u.record.era}”`,
    year: b?.year?.value ?? u.litYear,
    precision: t.precision,
    unitId: t.unitId,
    page: catalog.find((c) => c.unitId === t.unitId)?.id,
  };
}

// ---------- 剪影：正投影照一遍，涂成一色 ----------
type Side = 'front' | 'side';
interface Shape {
  url: string;
  /** 米 */
  w: number;
  h: number;
}
let renderer: THREE.WebGLRenderer | null = null;
const shapes = new Map<string, Shape>();
const built = new Map<string, Promise<THREE.Group>>();

function model(e: Entry) {
  if (!built.has(e.id)) built.set(e.id, e.build().then((m) => m.group));
  return built.get(e.id)!;
}

async function shapeOf(e: Entry, side: Side): Promise<Shape> {
  const key = `${e.id}:${side}`;
  if (shapes.has(key)) return shapes.get(key)!;
  const group = await model(e);
  renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene();
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
  scene.add(group);
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  // 地面是 y = 0（模型把台明抬到地面以上）；正面朝 +z，侧面从 +x 看
  const [a0, a1] = side === 'front' ? [box.min.x, box.max.x] : [-box.max.z, -box.min.z];
  const w = a1 - a0;
  const h = box.max.y;
  const cam = new THREE.OrthographicCamera(a0, a1, h, 0, 0.1, 1000);
  if (side === 'front') cam.position.set(0, 0, box.max.z + 50);
  else cam.position.set(box.max.x + 50, 0, 0);
  cam.lookAt(side === 'front' ? new THREE.Vector3(0, 0, -1e3) : new THREE.Vector3(-1e3, 0, 0));
  cam.updateProjectionMatrix();
  renderer.setPixelRatio(1);
  renderer.setSize(Math.ceil(w * PPM), Math.ceil(h * PPM), false);
  renderer.setClearColor(0x000000, 0);
  renderer.render(scene, cam);
  const shape = { url: renderer.domElement.toDataURL('image/png'), w, h };
  scene.remove(group);
  shapes.set(key, shape);
  return shape;
}

// ---------- 页面 ----------
// 网址参数：?ids=nanchan,foguang 先选好这几座；&side=side 侧面；&mode=overlay 叠在一起（建筑页、古建入门链过来时用）
const qs = new URLSearchParams(location.search);
const qIds = (qs.get('ids') ?? '').split(',').filter((id) => ENTRIES.some((e) => e.id === id));
const state = {
  picked: new Set(qIds.length ? qIds : DEFAULT),
  side: (qs.get('side') === 'side' ? 'side' : 'front') as Side,
  mode: (qs.get('mode') === 'overlay' ? 'overlay' : 'row') as 'row' | 'overlay',
};
const TINTS = ['--ink', '--accent', '--qing', '--ochre', '--real'];

root.innerHTML = `
  <header class="cmp-head">
    <h1>同比例对比</h1>
    <p class="cmp-lead">把本站做的几座模型按<b>同一比例</b>摆在一起：谁大谁小、屋顶平还是陡、出檐深还是浅，一眼就看得出。剪影是直接拿模型照出来的，所以只和模型一样准——“依据图纸复原”的按已发表的测绘尺寸做，“示意”的有不少是推测，看个大概。旁边站着一个 ${PERSON} 米高的人做参照。</p>
  </header>
  <section class="cmp-tools" aria-label="选择和画法">
    <div class="cmp-picks" id="picks" role="group" aria-label="选哪几座"></div>
    <div class="cmp-opts">
      <div class="seg" role="group" aria-label="从哪面看">
        <button type="button" data-side="front" aria-pressed="${state.side === 'front'}">正面</button>
        <button type="button" data-side="side" aria-pressed="${state.side === 'side'}">侧面</button>
      </div>
      <div class="seg" role="group" aria-label="怎么摆">
        <button type="button" data-mode="row" aria-pressed="${state.mode === 'row'}">并排</button>
        <button type="button" data-mode="overlay" aria-pressed="${state.mode === 'overlay'}">叠在一起</button>
      </div>
    </div>
  </section>
  <figure class="cmp-stage" id="cmp-stage" aria-live="polite"><p class="cmp-wait">正在读入模型……</p></figure>
  <ol class="cmp-legend" id="legend"></ol>
  <p class="cmp-note">宽、高按模型量：宽是正面（或侧面）屋檐最外两端的距离，高从地面量到屋脊（塔量到塔刹）顶，都含台基。应县木塔按现状画了倾斜（示意）。模型的每个尺寸、依据和出处，在各模型页点构件看。</p>
`;

const picksEl = document.getElementById('picks')!;
const stage = document.getElementById('cmp-stage')!;
const legend = document.getElementById('legend')!;
let infos: Info[] = [];

Promise.all(ENTRIES.map(infoOf)).then((list) => {
  infos = list.sort((a, b) => a.year - b.year);
  picksEl.innerHTML = infos
    .map(
      (i) =>
        `<button type="button" class="chip" data-id="${i.e.id}" aria-pressed="${state.picked.has(i.e.id)}">${esc(i.name)}<span class="n">${esc(i.precision === '示意' ? '示意' : String(i.year))}</span></button>`,
    )
    .join('');
  for (const b of picksEl.querySelectorAll<HTMLButtonElement>('[data-id]')) {
    b.addEventListener('click', () => {
      const id = b.dataset.id!;
      if (state.picked.has(id)) {
        if (state.picked.size === 1) return; // 至少留一座
        state.picked.delete(id);
      } else state.picked.add(id);
      b.setAttribute('aria-pressed', String(state.picked.has(id)));
      draw();
    });
  }
  draw();
});

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-side], [data-mode]')) {
  b.addEventListener('click', () => {
    if (b.dataset.side) state.side = b.dataset.side as Side;
    if (b.dataset.mode) state.mode = b.dataset.mode as 'row' | 'overlay';
    for (const x of document.querySelectorAll<HTMLButtonElement>('[data-side]')) x.setAttribute('aria-pressed', String(x.dataset.side === state.side));
    for (const x of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) x.setAttribute('aria-pressed', String(x.dataset.mode === state.mode));
    draw();
  });
}

let drawing = 0;
async function draw() {
  const ticket = ++drawing;
  const list = infos.filter((i) => state.picked.has(i.e.id));
  stage.classList.add('loading');
  const got: { i: Info; s: Shape }[] = [];
  for (const [k, i] of list.entries()) {
    if (!shapes.has(`${i.e.id}:${state.side}`)) stage.dataset.wait = `正在按模型画剪影（${k + 1} / ${list.length}）……`;
    got.push({ i, s: await shapeOf(i.e, state.side) });
    if (ticket !== drawing) return; // 读的时候又换了选择
  }
  stage.classList.remove('loading');
  layout(got);
}

/** 摆放：并排时从左到右（人在最左），叠在一起时都以中线对齐 */
function layout(got: { i: Info; s: Shape }[]) {
  const gap = 3;
  const personW = 0.6;
  const overlay = state.mode === 'overlay';
  const spanW = overlay ? Math.max(...got.map((g) => g.s.w)) + personW + gap : got.reduce((a, g) => a + g.s.w + gap, personW + gap) - gap;
  const spanH = Math.max(...got.map((g) => g.s.h), PERSON);
  const box = stage.getBoundingClientRect();
  const maxH = Math.min(520, Math.max(260, window.innerHeight * 0.55));
  // 每米多少像素：宽、高都放得下
  const k = Math.min((box.width - 32) / spanW, maxH / spanH);
  const px = (m: number) => `${(m * k).toFixed(1)}px`;
  const tint = (n: number) => `var(${TINTS[n % TINTS.length]})`;
  let x = personW + gap;
  const xMax = overlay ? Math.max(...got.map((g) => g.s.w)) : 0;
  const figs = got
    .map(({ i, s }, n) => {
      const left = overlay ? personW + gap + (xMax - s.w) / 2 : x;
      x += s.w + gap;
      return `<div class="cmp-shape${i.precision === '示意' ? ' rough' : ''}" style="left:${px(left)};width:${px(s.w)};height:${px(s.h)};--tint:${overlay ? tint(n) : 'var(--ink)'};mask-image:url(${s.url});-webkit-mask-image:url(${s.url})" role="img" aria-label="${esc(i.name)}${state.side === 'front' ? '正面' : '侧面'}剪影，宽 ${s.w.toFixed(1)} 米、高 ${s.h.toFixed(1)} 米"></div>${
        overlay ? '' : `<span class="cmp-tag" style="left:${px(left + s.w / 2)}">${esc(i.name)}</span>`
      }`;
    })
    .join('');
  stage.innerHTML = `<div class="cmp-canvas${overlay ? ' overlay' : ''}" style="width:${px(spanW)};height:${px(spanH)}">
      <svg class="cmp-person" viewBox="0 0 30 85" style="left:0;width:${px(personW)};height:${px(PERSON)}" aria-label="${PERSON} 米高的人" role="img"><circle cx="15" cy="9" r="7"/><path d="M8 19h14l4 30h-5l-1 36h-6l-1-28h-2l-1 28H4l-1-36H2z"/></svg>
      ${figs}
    </div><div class="cmp-ground" style="width:${px(spanW)}"></div>`;
  legend.innerHTML = got
    .map(
      ({ i, s }, n) => `<li>
        ${overlay ? `<i class="sw" style="background:${tint(n)}"></i>` : ''}
        <b>${esc(i.name)}</b><span class="era">${esc(i.era)}</span>
        <span class="tag${i.precision === '示意' ? '' : ' tag-model'}">${esc(i.precision)}</span>
        <span class="dim">宽 ${s.w.toFixed(1)} 米 · 高 ${s.h.toFixed(1)} 米</span>
        <span class="go"><a href="./${i.e.id}.html">拆开看模型</a>${i.page ? ` · <a href="./building.html?id=${esc(i.page)}">建筑页</a>` : ''}</span>
      </li>`,
    )
    .join('');
}

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => infos.length && draw(), 150);
});
