// 同比例对比：把本站的几座模型按同一比例摆在一起看。
// 剪影不另外整理尺寸，直接用各模型的生成程序（src/<id>/model.ts、src/wudian/）建出来，用正投影相机从正面（或侧面）照一遍、涂成一色，
// 所以和模型页永远一致；模型改了参数，这里跟着变。每座的精度（依据图纸复原 / 示意）照参数表标出来。
import * as THREE from 'three';
import '../style.css';
import './compare.css';
import catalog from 'virtual:catalog';
import { units } from '../map/data';
import type { ModelTable } from '../model/kit';
import { wireImageDialog } from '../share/ui';
import { weather } from '../model/weathering';
import { holdPhotos, photosReady, releasePhotos } from '../roof/textures';
import { COMPARE_MODEL_IDS } from './ids';
import { ENTRIES, type Entry, type ModelId } from './entries';
import { failText } from '../no3d';
import { reportEmbedHeight } from '../embed-height';
import { dimensionsOf, renderSilhouette } from './silhouette';
import { arrange, formatMeters, PERSON, tintFor, type Dimensions, type Mode, type Shape, type Side } from './layout';
import { createScene, type Piece } from './scene';

const DEFAULT: ModelId[] = ['nanchan', 'foguang', 'shengmudian', 'muta'];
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
    // 分段建：开场时前一座正在立起来，整段建会卡住动画
    built.set(e.id, e.buildAsync().then(({ group }) => ({ group, box: new THREE.Box3().setFromObject(group) })).catch((error) => {
      built.delete(e.id);
      throw error;
    }));
  }
  return built.get(e.id)!;
}


// ---------- 剪影：正投影照一遍，涂成一色（照法在 silhouette.ts，建筑总目录也用） ----------
let renderer: THREE.WebGLRenderer | null = null;
const shapes = new Map<string, Shape>();

function shapeOf(e: Entry, { group, box }: Model, side: Side): Shape {
  const key = `${e.id}:${side}`;
  const cached = shapes.get(key);
  if (cached) return cached;
  renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  // 小殿单独看时放得很大，照细一点（大的由 silhouette.ts 限在 2048 像素里）
  const shape = renderSilhouette(renderer, group, box, side, 72);
  shapes.set(key, shape);
  return shape;
}

// ---------- 页面 ----------
// 网址参数：?ids=nanchan,foguang 先选好这几座；&side=side 侧面；&mode=overlay 叠在一起（建筑页、古建入门链过来时用）
const qs = new URLSearchParams(location.search);
// ?embed：嵌在专题页里，去掉站点页头（和 roof.html?embed 一样）
const EMBED = qs.has('embed');
if (EMBED) {
  document.body.classList.add('embed');
  // 里面的链接在外面整页打开，不在小框里套一层
  document.head.insertAdjacentHTML('beforeend', '<base target="_top">');
  // &solo：只要画面和下面的名目，按钮、换几座来比、说明都不放（同一页已经有一个全的）
  document.body.classList.toggle('solo', qs.has('solo'));
}
const qIds = (qs.get('ids') ?? '').split(',').filter((id): id is ModelId => Object.hasOwn(ENTRIES, id));
// 手机上三座以上并排会挤成一小条，没指定摆法时叠在一起
const crowded = matchMedia('(max-width: 639px)').matches && (qIds.length || DEFAULT.length) > 2;
const state = {
  picked: new Set(qIds.length ? qIds : DEFAULT),
  side: (qs.get('side') === 'side' ? 'side' : 'front') as Side,
  mode: (qs.get('mode') === 'overlay' || (crowded && qs.get('mode') !== 'row') ? 'overlay' : 'row') as Mode,
  /** 剪影还是 3D */
  look: (qs.get('look') === '3d' ? '3d' : 'flat') as 'flat' | '3d',
};

/** 每座的颜色：留在画面上的不变，新来的用还没人用的那个（只有五色，超过五座才重复） */
const tints = new Map<ModelId, number>();
function tintsOf(list: Info[]) {
  for (const id of [...tints.keys()]) if (!list.some((i) => i.e.id === id)) tints.delete(id);
  for (const { e } of list) {
    if (tints.has(e.id)) continue;
    const used = [...tints.values()];
    let n = 0;
    while (used.includes(n)) n++;
    tints.set(e.id, n);
  }
}
const tintOf = (id: ModelId) => tintFor(tints.get(id) ?? 0);

function syncUrl() {
  const url = new URL(location.href);
  url.searchParams.set('ids', [...state.picked].join(','));
  url.searchParams.set('side', state.side);
  url.searchParams.set('mode', state.mode);
  url.searchParams.set('look', state.look);
  // 逗号不转成 %2C，复制出去的网址好认
  history.replaceState(history.state, '', `${url.search.replace(/%2C/gi, ',')}${url.hash}`);
}

/** 对比图二维码的网址：只写和默认不同的，码才不会太密。三座以上的“并排”要写明，手机上不写会叠在一起（见 crowded） */
function shareUrl(list: Info[], side: Side, mode: Mode) {
  const url = new URL(location.pathname, location.href);
  const params = [`ids=${list.map(({ e }) => e.id).join(',')}`];
  if (side === 'side') params.push('side=side');
  if (mode === 'overlay' || list.length > 2) params.push(`mode=${mode}`);
  return `${url.href}?${params.join('&')}`;
}

// 3D 只能并排，切回剪影时恢复读者原先选的摆法。
const effectiveMode = () => state.look === '3d' ? 'row' : state.mode;

root.innerHTML = `
  <header class="cmp-head">
    <div class="cmp-title">
      <h1>同比例对比</h1>
      <p class="cmp-lead">几座建筑按<b>同一比例</b>站在一起，谁高谁矮、屋顶平还是陡，一眼看得出。左边那个人高 ${PERSON} 米。</p>
    </div>
    <div class="cmp-opts" role="group" aria-label="画法">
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
  </header>
  <figure class="cmp-stage" id="cmp-stage"><div class="cmp-flat" id="cmp-flat"></div></figure>
  <div class="cmp-picks" id="picks" role="group" aria-label="选哪几座"><span class="cmp-picks-label">换几座来比</span></div>
  <ol class="cmp-legend" id="legend"></ol>
  <p class="cmp-note">剪影是直接拿模型照出来的，所以只和模型一样准：“依据图纸复原”的按已发表的测绘尺寸做，“示意”的有不少是推测，看个大概。</p>
  <p class="cmp-note">宽、高按模型量：宽是正面（或侧面）屋檐最外两端的距离，高从地面量到屋脊（塔量到塔刹）顶，都含台基。应县木塔按现状画了倾斜（示意）；常见的高 67.31 米和近年的测绘对不上，这里按测绘，说明见<a href="./building.html?id=muta">木塔建筑页</a>。模型的每个尺寸、依据和出处，在各模型页点构件看。</p>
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
  picksEl.insertAdjacentHTML('beforeend', infos
    .map(
      (i) =>
        `<button type="button" class="chip" data-id="${i.e.id}" aria-pressed="${state.picked.has(i.e.id)}">${esc(i.name)}<span class="n">${esc(i.precision === '示意' ? '示意' : String(i.year))}</span></button>`,
    )
    .join(''));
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
    const { drawComparison } = await import('./image');
    if (!isOpen()) return;
    const items = [];
    for (const { e, name, era, precision } of list) {
      const m = await model(e);
      if (!isOpen()) return;
      const shape = shapeOf(e, m, side);
      items.push({ name, era, precision, shape, tint: tintOf(e.id) });
    }
    return drawComparison(items, side, mode, shareUrl(list, side, mode));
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
  stage.classList.toggle('is-row', state.look === 'flat' && state.mode === 'row');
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

// ---------- 剪影的画面（scene.ts） ----------
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** 开场一座座立起来：镜头每退一步的时间，和两座之间至少隔多久，毫秒 */
const STEP = 950;
const BEAT = 800;
/** 一座立起来以后，等它走完大半再建下一座的模型：建模型占着主线程，动画会顿 */
const SETTLE = 420;
/** 换选择、换摆法时滑过去的时间 */
const SLIDE = 600;
let scene: ReturnType<typeof createScene> | null = null;
/** 眼前画着的一组，改窗口大小时照它重排 */
let shown: Piece[] = [];
function paint(pieces: Piece[], move: number) {
  if (!scene) {
    flat.replaceChildren();
    scene = createScene(flat);
  }
  shown = pieces;
  fitRow(pieces);
  scene.show(pieces, { overlay: state.mode === 'overlay', side: state.side === 'front' ? '正面' : '侧面', move: STILL ? 0 : move });
}
/** 嵌在手机上并排时宽度先用完，剪影矮：画面收到刚好放下，不在上面空出一大片 */
function fitRow(pieces: Piece[]) {
  if (!EMBED) return;
  const tight = pieces.length > 1 && state.look === 'flat' && state.mode === 'row' && innerWidth < 640;
  if (!tight) {
    if (pieces.length) stage.style.height = '';
    return;
  }
  const { spanW, spanH } = arrange(pieces.map((p) => p.s), false);
  // 上面留 28，脚下两行名字 50，和 scene.ts 里留的一样；左右各 24
  stage.style.height = `${Math.round(Math.min(340, spanH * Math.min((flat.clientWidth - 48) / spanW, 8) + 78))}px`;
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 剪影用不上贴图，切到 3D 再读；要用的生成程序先一起取来，免得一座座等。人先站出来
if (state.look === 'flat') {
  holdPhotos();
  paint([], 0);
}
for (const id of state.picked) ENTRIES[id].load().catch(() => {}); // 取不到时 draw 里会再试、再报

let opened = false;
let drawing = 0;
let told = false;
async function draw() {
  if (!infos.length) return;
  const ticket = ++drawing;
  const list = selected();
  const { side, look } = state;
  tintsOf(list);
  const label = look === '3d' ? '正在读入模型' : '正在按模型画剪影';
  // 第一次画：先只有一个人，读好一座立起一座
  const opening = look === 'flat' && !opened;
  opened = true;
  let last = performance.now() - BEAT / 2;
  stage.classList.add('loading');
  try {
    const loaded: { i: Info; m: Model }[] = [];
    const silhouettes: (Piece & { i: Info })[] = [];
    for (const [k, i] of list.entries()) {
      stage.dataset.wait = `${label}（${k + 1} / ${list.length}）……`;
      const m = await model(i.e);
      if (ticket !== drawing) return; // 读的时候又换了选择
      if (look === '3d') loaded.push({ i, m });
      else {
        silhouettes.push({ i, id: i.e.id, name: i.name, precision: i.precision, s: shapeOf(i.e, m, side), tint: tintOf(i.e.id) });
        if (!opening) continue;
        const wait = last + BEAT - performance.now();
        if (wait > 0 && !STILL) await pause(wait);
        if (ticket !== drawing) return;
        last = performance.now();
        paint([...silhouettes], STEP);
        if (k < list.length - 1 && !STILL) await pause(SETTLE);
        if (ticket !== drawing) return;
      }
    }
    if (look === '3d') {
      releasePhotos();
      stage.dataset.wait = '正在读入贴图……';
      await Promise.race([photosReady(), pause(15000)]);
      if (ticket !== drawing) return;
      if (!stage3d) {
        const { createStage } = await import('../stage');
        if (ticket !== drawing) return;
        stage3d = make3d(createStage);
      }
      stage.style.height = ''; // 收矮过的（fitRow）放回来
      flat.hidden = true;
      stage3d.box.hidden = false;
      stage3d.st.setRunning(true);
      stage3d.place(loaded, side);
      fillLegend(loaded.map(({ i, m }) => ({ i, s: dimensionsOf(m.box, side) })), false);
    } else {
      hide3d();
      flat.hidden = false;
      paint(silhouettes, SLIDE);
      fillLegend(silhouettes, true);
    }
  } catch (error) {
    if (ticket !== drawing) return;
    hide3d();
    flat.hidden = false;
    scene = null;
    flat.innerHTML = `<p class="cmp-wait">${failText('对比内容读入失败，请切换选项后重试。')}</p>`;
    legend.replaceChildren();
    console.error('同比例对比读入失败', error);
  } finally {
    if (ticket === drawing) stage.classList.remove('loading');
    // 名目都写出来了再报高度，外面的框只变一次
    if (EMBED && !told) reportEmbedHeight();
    told = true;
  }
}

function fillLegend(got: { i: Info; s: Dimensions }[], hasTints: boolean) {
  legend.innerHTML = got
    .map(
      ({ i, s }) => `<li>
        ${hasTints ? `<i class="sw" style="background:var(${tintOf(i.e.id)})"></i>` : ''}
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
  let tags: { el: HTMLElement; at: THREE.Vector3; w: number; h: number }[] = [];
  const v = new THREE.Vector3();
  st.beforeRender.push(() => {
    const w = box.clientWidth;
    const h = box.clientHeight;
    const spots = tags.map((t) => {
      v.copy(t.at).project(st.camera);
      const off = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      t.el.style.opacity = off ? '0' : '1';
      return { t, off, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
    });
    // 名字挤在一起时，画面里靠下的不动，上面的往上让
    const done: typeof spots = [];
    for (const s of spots.sort((a, b) => b.y - a.y)) {
      if (!s.off) {
        for (const d of done) if (Math.abs(s.x - d.x) < (s.t.w + d.t.w) / 2 + 2 && s.y > d.y - d.t.h - 2) s.y = d.y - d.t.h - 2;
        done.push(s);
      }
      s.t.el.style.translate = `${s.x}px ${s.y}px`;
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
        weather(m.group);
        anchor.add(m.group);
        holder.add(anchor);
        const el = document.createElement('span');
        el.className = 'cmp-3d-tag';
        el.textContent = i.name;
        labels.append(el);
        tags.push({ el, at: new THREE.Vector3(x + widths[n] / 2, b.max.y + 1.5, 0), w: el.offsetWidth, h: el.offsetHeight });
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
      const fit = Math.max((span / 2 + 6) / Math.tan(((cam.fov * cam.aspect) / 2) * (Math.PI / 180)), (H * 0.72) / Math.tan((cam.fov / 2) * (Math.PI / 180)));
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
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (scene && !flat.hidden) paint(shown, 0);
    // 3D 重新取景会把读者转好的角度放回去：手机收起地址栏只变高，不算
    else if (state.look === '3d' && window.innerWidth !== lastWidth) draw();
    lastWidth = window.innerWidth;
  }, 100);
});
