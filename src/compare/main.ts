// 同比例对比：把本站的几座模型按同一比例摆在一起看。
// 剪影不另外整理尺寸，直接用各模型的生成程序（src/<id>/model.ts、src/wudian/）建出来，用正投影相机从正面（或侧面）照一遍、涂成一色，
// 所以和模型页永远一致；模型改了参数，这里跟着变。每座的精度（依据图纸复原 / 示意）照参数表标出来。
import * as THREE from 'three';
import '../style.css';
import './compare.css';
import catalog from 'virtual:catalog';
import { units } from '../map/data';
import type { BuiltModel, ModelTable } from '../model/kit';
import { wireImageDialog } from '../share/ui';
import { COMPARE_MODEL_IDS } from './ids';
import { arrange, formatMeters, opacityFor, PERSON, PERSON_BODY, PERSON_WIDTH, tintFor, type Dimensions, type Mode, type Shape, type Side } from './layout';

type ModelId = (typeof COMPARE_MODEL_IDS)[number];

interface Entry {
  /** 模型名（同名的 html 是模型页） */
  id: ModelId;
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

const ENTRIES: Record<ModelId, Omit<Entry, 'id'>> = {
  nanchan: { buildingId: 'dadian', table: table(() => import('../../data/models/nanchan.json')), build: async () => (await import('../nanchan/model')).buildNanchan() as BuiltModel },
  foguang: { buildingId: 'dongdadian', table: table(() => import('../../data/models/foguang.json')), build: async () => (await import('../foguang/model')).buildFoguang() },
  shengmudian: { buildingId: 'shengmudian', table: table(() => import('../../data/models/shengmudian.json')), build: async () => (await import('../shengmudian/model')).buildShengmudian() },
  jiwang: { buildingId: 'zhengdian', table: table(() => import('../../data/models/jiwang.json')), build: wudian(() => import('../../data/models/jiwang.json')) },
  bojia: { buildingId: 'bojiajiaozangdian', table: table(() => import('../../data/models/bojia.json')), build: async () => (await import('../bojia/model')).buildBojia() },
  muta: { buildingId: 'shijiata', table: table(() => import('../../data/models/muta.json')), build: async () => (await import('../muta/model')).buildMuta() },
  shanhuadian: { buildingId: 'daxiongbaodian', table: table(() => import('../../data/models/shanhuadian.json')), build: wudian(() => import('../../data/models/shanhuadian.json')) },
  huayandian: { buildingId: 'daxiongbaodian', table: table(() => import('../../data/models/huayandian.json')), build: wudian(() => import('../../data/models/huayandian.json')) },
  sanqing: { buildingId: 'sanqingdian', table: table(() => import('../../data/models/sanqing.json')), build: wudian(() => import('../../data/models/sanqing.json')) },
};
const DEFAULT: ModelId[] = ['nanchan', 'foguang', 'shengmudian', 'muta'];
/** 剪影的分辨率：每米多少像素 */
const PPM = 36;
const MAX_SHAPE_PX = 2048;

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

interface Model {
  group: THREE.Group;
  box: THREE.Box3;
}
const built = new Map<ModelId, Promise<Model>>();

function model(e: Entry) {
  if (!built.has(e.id)) {
    built.set(e.id, e.build().then(({ group }) => ({ group, box: new THREE.Box3().setFromObject(group) })).catch((error) => {
      built.delete(e.id);
      throw error;
    }));
  }
  return built.get(e.id)!;
}

/** 从地面到模型顶，宽度取观察方向对应的水平轴。单位为米。 */
function dimensions(box: THREE.Box3, side: Side): Dimensions {
  return { w: side === 'front' ? box.max.x - box.min.x : box.max.z - box.min.z, h: box.max.y };
}

// ---------- 剪影：正投影照一遍，涂成一色 ----------
let renderer: THREE.WebGLRenderer | null = null;
const shapes = new Map<string, Shape>();

function shapeOf(e: Entry, { group, box }: Model, side: Side): Shape {
  const key = `${e.id}:${side}`;
  const cached = shapes.get(key);
  if (cached) return cached;
  renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene();
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  scene.overrideMaterial = material;
  // 地面是 y = 0（模型把台明抬到地面以上）；正面朝 +z，侧面从 +x 看
  const { w, h } = dimensions(box, side);
  const left = side === 'front' ? box.min.x : -box.max.z;
  const cam = new THREE.OrthographicCamera(left, left + w, h, 0, 0.1, 1000);
  if (side === 'front') cam.position.set(0, 0, box.max.z + 50);
  else cam.position.set(box.max.x + 50, 0, 0);
  cam.lookAt(side === 'front' ? new THREE.Vector3(0, 0, -1e3) : new THREE.Vector3(-1e3, 0, 0));
  cam.updateProjectionMatrix();
  const ppm = Math.min(PPM, MAX_SHAPE_PX / Math.max(w, h));
  const pixels = (m: number) => Math.min(MAX_SHAPE_PX, Math.ceil(m * ppm));
  renderer.setSize(pixels(w), pixels(h), false);
  renderer.setClearAlpha(0);
  // 3D 的平移加在外层组上，模型自身始终留在原位。离屏渲染同步完成，在下一帧前将模型放回原父组。
  const parent = group.parent;
  try {
    scene.add(group);
    renderer.render(scene, cam);
    const shape = { url: renderer.domElement.toDataURL('image/png'), w, h };
    shapes.set(key, shape);
    return shape;
  } finally {
    scene.remove(group);
    parent?.add(group);
    material.dispose();
  }
}

// ---------- 页面 ----------
// 网址参数：?ids=nanchan,foguang 先选好这几座；&side=side 侧面；&mode=overlay 叠在一起（建筑页、古建入门链过来时用）
const qs = new URLSearchParams(location.search);
// ?embed：嵌在专题页里，去掉站点页头（和 roof.html?embed 一样）
if (qs.has('embed')) document.body.classList.add('embed');
const qIds = (qs.get('ids') ?? '').split(',').filter((id): id is ModelId => Object.hasOwn(ENTRIES, id));
const state = {
  picked: new Set(qIds.length ? qIds : DEFAULT),
  side: (qs.get('side') === 'side' ? 'side' : 'front') as Side,
  mode: (qs.get('mode') === 'overlay' ? 'overlay' : 'row') as Mode,
  /** 剪影还是 3D */
  look: (qs.get('look') === '3d' ? '3d' : 'flat') as 'flat' | '3d',
};

function syncUrl() {
  const url = new URL(location.href);
  url.searchParams.set('ids', [...state.picked].join(','));
  url.searchParams.set('side', state.side);
  url.searchParams.set('mode', state.mode);
  url.searchParams.set('look', state.look);
  // 逗号不转成 %2C，复制出去的网址好认
  history.replaceState(history.state, '', `${url.search.replace(/%2C/gi, ',')}${url.hash}`);
}

// 3D 只能并排，切回剪影时恢复读者原先选的摆法。
const effectiveMode = () => state.look === '3d' ? 'row' : state.mode;

root.innerHTML = `
  <header class="cmp-head">
    <h1>同比例对比</h1>
    <p class="cmp-lead">把本站做的几座模型按<b>同一比例</b>摆在一起：谁大谁小、屋顶平还是陡、出檐深还是浅，一眼就看得出。剪影是直接拿模型照出来的，所以只和模型一样准——“依据图纸复原”的按已发表的测绘尺寸做，“示意”的有不少是推测，看个大概。旁边站着一个 ${PERSON} 米高的人做参照。</p>
  </header>
  <section class="cmp-tools" aria-label="选择和画法">
    <div class="cmp-picks" id="picks" role="group" aria-label="选哪几座"></div>
    <div class="cmp-opts">
      <div class="seg" role="group" aria-label="剪影还是 3D">
        <button type="button" data-look="flat" aria-pressed="${state.look === 'flat'}">剪影</button>
        <button type="button" data-look="3d" aria-pressed="${state.look === '3d'}">3D</button>
      </div>
      <div class="seg" role="group" aria-label="从哪面看">
        <button type="button" data-side="front" aria-pressed="${state.side === 'front'}">正面</button>
        <button type="button" data-side="side" aria-pressed="${state.side === 'side'}">侧面</button>
      </div>
      <div class="seg" role="group" aria-label="怎么摆">
        <button type="button" data-mode="row" aria-pressed="${state.mode === 'row'}">并排</button>
        <button type="button" data-mode="overlay" aria-pressed="${state.mode === 'overlay'}">叠在一起</button>
      </div>
      <button type="button" class="share-trigger" id="save-comparison" disabled>保存对比图</button>
    </div>
  </section>
  <figure class="cmp-stage" id="cmp-stage" aria-live="polite"><div class="cmp-flat" id="cmp-flat"><p class="cmp-wait">正在读入模型……</p></div></figure>
  <ol class="cmp-legend" id="legend"></ol>
  <p class="cmp-note">宽、高按模型量：宽是正面（或侧面）屋檐最外两端的距离，高从地面量到屋脊（塔量到塔刹）顶，都含台基。应县木塔按现状画了倾斜（示意）。模型的每个尺寸、依据和出处，在各模型页点构件看。</p>
`;

const picksEl = document.getElementById('picks')!;
const stage = document.getElementById('cmp-stage')!;
const flat = document.getElementById('cmp-flat')!;
const legend = document.getElementById('legend')!;
const save = document.querySelector<HTMLButtonElement>('#save-comparison')!;
let infos: Info[] = [];
const selected = () => infos.filter((i) => state.picked.has(i.e.id));

Promise.all(COMPARE_MODEL_IDS.map((id) => infoOf({ id, ...ENTRIES[id] }))).then((list) => {
  infos = list.sort((a, b) => a.year - b.year);
  picksEl.innerHTML = infos
    .map(
      (i) =>
        `<button type="button" class="chip" data-id="${i.e.id}" aria-pressed="${state.picked.has(i.e.id)}">${esc(i.name)}<span class="n">${esc(i.precision === '示意' ? '示意' : String(i.year))}</span></button>`,
    )
    .join('');
  for (const b of picksEl.querySelectorAll<HTMLButtonElement>('[data-id]')) {
    b.addEventListener('click', () => {
      const id = b.dataset.id as ModelId;
      if (state.picked.has(id)) {
        if (state.picked.size === 1) return; // 至少留一座
        state.picked.delete(id);
      } else state.picked.add(id);
      b.setAttribute('aria-pressed', String(state.picked.has(id)));
      syncUrl();
      draw();
    });
  }
  save.disabled = false;
  draw();
});

wireImageDialog(save, {
  title: '对比图',
  alt: '观晋的建筑同比例对比图',
  filename: '同比例对比.png',
  async draw(isOpen) {
    const list = selected();
    const { side } = state;
    const mode = effectiveMode();
    syncUrl();
    const url = new URL(location.href);
    url.hash = '';
    const { drawComparison } = await import('./image');
    if (!isOpen()) return;
    const items = [];
    for (const { e, name, era, precision } of list) {
      const m = await model(e);
      if (!isOpen()) return;
      const shape = shapeOf(e, m, side);
      items.push({ name, era, precision, shape });
    }
    return drawComparison(items, side, mode, url.href);
  },
});

function syncButtons() {
  for (const x of document.querySelectorAll<HTMLButtonElement>('[data-side]')) x.setAttribute('aria-pressed', String(x.dataset.side === state.side));
  for (const x of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    x.setAttribute('aria-pressed', String(x.dataset.mode === effectiveMode()));
    // 3D 只能并排：几座模型叠在一个地方会互相穿插
    x.disabled = state.look === '3d' && x.dataset.mode === 'overlay';
  }
  for (const x of document.querySelectorAll<HTMLButtonElement>('[data-look]')) x.setAttribute('aria-pressed', String(x.dataset.look === state.look));
  stage.classList.toggle('is-3d', state.look === '3d');
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-side], [data-mode], [data-look]')) {
  b.addEventListener('click', () => {
    if (b.dataset.side) state.side = b.dataset.side as Side;
    if (b.dataset.mode) state.mode = b.dataset.mode as Mode;
    if (b.dataset.look) state.look = b.dataset.look as 'flat' | '3d';
    syncButtons();
    syncUrl();
    draw();
  });
}
syncButtons();

let drawing = 0;
async function draw() {
  if (!infos.length) return;
  const ticket = ++drawing;
  const list = selected();
  const { side, look } = state;
  const overlay = effectiveMode() === 'overlay';
  const label = look === '3d' ? '正在读入模型' : '正在按模型画剪影';
  stage.classList.add('loading');
  try {
    const loaded: { i: Info; m: Model }[] = [];
    const silhouettes: { i: Info; s: Shape }[] = [];
    for (const [k, i] of list.entries()) {
      stage.dataset.wait = `${label}（${k + 1} / ${list.length}）……`;
      const m = await model(i.e);
      if (ticket !== drawing) return; // 读的时候又换了选择
      if (look === '3d') loaded.push({ i, m });
      else silhouettes.push({ i, s: shapeOf(i.e, m, side) });
    }
    if (look === '3d') {
      if (!stage3d) {
        const { createStage } = await import('../stage');
        if (ticket !== drawing) return;
        stage3d = make3d(createStage);
      }
      flat.hidden = true;
      stage3d.box.hidden = false;
      stage3d.st.setRunning(true);
      stage3d.place(loaded, side);
      fillLegend(loaded.map(({ i, m }) => ({ i, s: dimensions(m.box, side) })), false);
    } else {
      hide3d();
      flat.hidden = false;
      layout(silhouettes, side, overlay);
    }
  } catch (error) {
    if (ticket !== drawing) return;
    hide3d();
    flat.hidden = false;
    flat.innerHTML = '<p class="cmp-wait">对比内容读入失败，请切换选项后重试。</p>';
    legend.replaceChildren();
    console.error('同比例对比读入失败', error);
  } finally {
    if (ticket === drawing) stage.classList.remove('loading');
  }
}

/** 摆放：并排时从左到右（人在最左），叠在一起时都以中线对齐 */
function layout(got: { i: Info; s: Shape }[], side: Side, overlay: boolean) {
  const { lefts, spanW, spanH } = arrange(got.map(({ s }) => s), overlay);
  const box = stage.getBoundingClientRect();
  const maxH = Math.min(520, Math.max(260, window.innerHeight * 0.55));
  // 每米多少像素：宽、高都放得下
  const k = Math.min((box.width - 32) / spanW, maxH / spanH);
  const px = (m: number) => `${(m * k).toFixed(1)}px`;
  const figs = got
    .map(({ i, s }, n) => {
      const left = lefts[n];
      return `<div class="cmp-shape" style="left:${px(left)};width:${px(s.w)};height:${px(s.h)};--tint:var(${tintFor(n)});opacity:${opacityFor(overlay, i.precision)};mask-image:url(${s.url});-webkit-mask-image:url(${s.url})" role="img" aria-label="${esc(i.name)}${side === 'front' ? '正面' : '侧面'}剪影，宽 ${formatMeters(s.w)} 米、高 ${formatMeters(s.h)} 米"></div>${
        overlay ? '' : `<span class="cmp-tag" style="left:${px(left + s.w / 2)}">${esc(i.name)}</span>`
      }`;
    })
    .join('');
  flat.innerHTML = `<div class="cmp-canvas${overlay ? ' overlay' : ''}" style="width:${px(spanW)};height:${px(spanH)}">
      <svg class="cmp-person" viewBox="0 0 30 85" style="left:0;width:${px(PERSON_WIDTH)};height:${px(PERSON)}" aria-label="${PERSON} 米高的人" role="img"><circle cx="15" cy="7" r="7"/><path d="${PERSON_BODY}"/></svg>
      ${figs}
    </div><div class="cmp-ground" style="width:${px(spanW)}"></div>`;
  fillLegend(got, true);
}

function fillLegend(got: { i: Info; s: Dimensions }[], hasTints: boolean) {
  legend.innerHTML = got
    .map(
      ({ i, s }, n) => `<li>
        ${hasTints ? `<i class="sw" style="background:var(${tintFor(n)})"></i>` : ''}
        <b>${esc(i.name)}</b><span class="era">${esc(i.era)}</span>
        <span class="tag${i.precision === '示意' ? '' : ' tag-model'}">${esc(i.precision)}</span>
        <span class="dim">宽 ${formatMeters(s.w)} 米 · 高 ${formatMeters(s.h)} 米</span>
        <span class="go"><a href="./${i.e.id}.html">拆开看模型</a>${i.page ? ` · <a href="./building.html?id=${esc(i.page)}">建筑页</a>` : ''}</span>
      </li>`,
    )
    .join('');
}

// ---------- 3D：同一套模型和贴图，按包围盒并排放在一个场景里 ----------
let stage3d: ReturnType<typeof make3d> | null = null;

function make3d(createStage: typeof import('../stage').createStage) {
  const box = document.createElement('div');
  box.className = 'cmp-3d';
  box.innerHTML = `<canvas aria-label="几座模型按同一比例并排的三维场景，拖动旋转，滚轮或捏合缩放"></canvas><div class="cmp-3d-labels"></div><p class="cmp-3d-hint">拖动旋转 · 滚轮或捏合缩放 · 右键拖动平移</p>`;
  const st = createStage(box.querySelector('canvas')!);
  stage.append(box);
  // 人：一根 1.7 米高的朱红小柱子做比例参照
  const person = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.22, PERSON - 0.44, 4, 12),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()) }),
  );
  person.position.y = PERSON / 2;
  person.castShadow = true;
  st.scene.add(person);
  const holder = new THREE.Group();
  st.scene.add(holder);
  const labels = box.querySelector<HTMLElement>('.cmp-3d-labels')!;
  let tags: { el: HTMLElement; at: THREE.Vector3 }[] = [];
  const v = new THREE.Vector3();
  st.beforeRender.push(() => {
    const w = box.clientWidth;
    const h = box.clientHeight;
    for (const t of tags) {
      v.copy(t.at).project(st.camera);
      const off = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      t.el.style.opacity = off ? '0' : '1';
      t.el.style.translate = `${((v.x + 1) / 2) * w}px ${((1 - v.y) / 2) * h}px`;
    }
  });
  return {
    box,
    st,
    place(got: { i: Info; m: Model }[], side: Side) {
      holder.clear();
      const gap = 6;
      // 每座按自己正面的宽度排开，人站在最左边
      const boxes = got.map(({ m }) => m.box);
      const widths = boxes.map((b) => b.max.x - b.min.x);
      const span = widths.reduce((a, w) => a + w + gap, 0) - gap;
      let x = -span / 2;
      tags = [];
      labels.innerHTML = '';
      got.forEach(({ i, m }, n) => {
        const b = boxes[n];
        const anchor = new THREE.Group();
        anchor.position.set(x - b.min.x, 0, -(b.min.z + b.max.z) / 2);
        anchor.add(m.group);
        holder.add(anchor);
        const el = document.createElement('span');
        el.className = 'cmp-3d-tag';
        el.textContent = i.name;
        labels.append(el);
        tags.push({ el, at: new THREE.Vector3(x + widths[n] / 2, b.max.y + 1.5, 0) });
        x += widths[n] + gap;
      });
      person.position.x = -span / 2 - 2.5;
      // 阴影、雾、镜头距离按整排的大小放
      const H = Math.max(...boxes.map((b) => b.max.y));
      const S = Math.max(span / 2 + 6, H) + 8;
      st.scene.traverse((o) => {
        if (!(o instanceof THREE.DirectionalLight) || !o.castShadow) return;
        const c = o.shadow.camera;
        c.left = c.bottom = -S;
        c.right = c.top = S;
        c.far = S * 5;
        c.updateProjectionMatrix();
        o.position.setLength(S * 2);
      });
      const cam = st.camera;
      const fit = Math.max((span / 2 + 6) / Math.tan(((cam.fov * cam.aspect) / 2) * (Math.PI / 180)), (H * 0.6) / Math.tan((cam.fov / 2) * (Math.PI / 180)));
      const dist = fit * 1.15;
      const fog = st.scene.fog as THREE.Fog;
      fog.near = dist * 1.2;
      fog.far = dist * 4;
      st.camera.far = dist * 6;
      st.camera.updateProjectionMatrix();
      st.controls.maxDistance = dist * 2;
      st.controls.target.set(0, H * 0.35, 0);
      const dir = side === 'front' ? new THREE.Vector3(0.18, 0.22, 1) : new THREE.Vector3(1, 0.22, 0.18);
      st.camera.position.copy(st.controls.target).addScaledVector(dir.normalize(), dist);
      st.controls.update();
    },
  };
}

function hide3d() {
  if (!stage3d) return;
  stage3d.st.setRunning(false);
  stage3d.box.hidden = true;
}

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => infos.length && draw(), 150);
});
