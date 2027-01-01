// 同比例对比：把本站的几座模型按同一比例摆在一起看。
// 剪影不另外整理尺寸，直接用各模型的生成程序（src/<id>/model.ts、src/wudian/）建出来，用正投影相机从正面（或侧面）照一遍、涂成一色，
// 所以和模型页永远一致；模型改了参数，这里跟着变。每座的精度（依据图纸复原 / 示意）照参数表标出来。
import * as THREE from 'three';
import '../style.css';
import './compare.css';
import catalog from 'virtual:catalog';
import models from 'virtual:models';
import { wireImageDialog } from '../share/ui';
import { weather } from '../model/weathering';
import { holdPhotos, photosReady, releasePhotos } from '../roof/textures';
import { COMPARE_MODEL_IDS, DEFAULT } from './ids';
import { ENTRIES, type Entry, type ModelId } from './entries';
import { failText, has3d } from '../no3d';
import { reportEmbedHeight } from '../embed-height';
import { dimensionsOf, renderSilhouette } from './silhouette';
import { arrange, SIZE_NOTE, TOWER_NOTE, formatMeters, PERSON, tintFor, type Dimensions, type Mode, type Shape, type Side } from './layout';
import { splitView } from './split';
import { createScene, type Piece } from './scene';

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
  page: string;
}
// 选择栏只读打包时生成的模型名录。保留单体的完整年代（含括注），
// 不为显示九个名字加载所有参数表、地图名录和模型生成程序。
const infos: Info[] = COMPARE_MODEL_IDS.map(id => {
  const e = { id, ...ENTRIES[id] };
  const { name, precision, page, era } = models.find(m => m.id === id)!;
  const { halls } = catalog.find(b => b.id === page)!;
  const hall = halls.find(h => h.id === e.buildingId);
  const year = hall?.year ?? Math.min(...halls.flatMap(h => h.year ?? []));
  return { e, name, precision, page, year, era: hall?.era || era };
}).sort((a, b) => a.year - b.year);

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
  mode: (!EMBED && qs.get('mode') === 'split' ? 'split' : qs.get('mode') === 'overlay' || (crowded && qs.get('mode') !== 'row') ? 'overlay' : 'row') as Mode,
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
  if (state.mode === 'split') split.params().forEach((v,k) => url.searchParams.set(k,v));
  else { url.searchParams.delete('pair'); url.searchParams.delete('cut'); }
  // 逗号不转成 %2C，复制出去的网址好认
  history.replaceState(history.state, '', `${url.search.replace(/%2C/gi, ',')}${url.hash}`);
}

/** 对比图二维码的网址：只写和默认不同的，码才不会太密。三座以上的“并排”要写明，手机上不写会叠在一起（见 crowded） */
function shareUrl(list: Info[], side: Side, mode: Mode) {
  const url = new URL(location.pathname, location.href);
  const params = [`ids=${list.map(({ e }) => e.id).join(',')}`];
  if (side === 'side') params.push('side=side');
  if (mode !== 'row' || list.length > 2) params.push(`mode=${mode}`);
  if (mode === 'split') params.push(split.params().toString());
  return `${url.href}?${params.join('&')}`;
}

// 3D 只能并排，切回剪影时恢复读者原先选的摆法。
const effectiveMode = () => state.look === '3d' || (state.mode === 'split' && state.picked.size < 2) ? 'row' : state.mode;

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
        ${EMBED ? '' : '<button type="button" data-mode="split">拉线对照</button>'}
      </div>
      <button type="button" class="share-trigger" id="save-comparison" disabled>保存对比图</button>
    </div>
  </header>
  <figure class="cmp-stage" id="cmp-stage" tabindex="-1" aria-label="建筑对比画面"><div class="cmp-flat" id="cmp-flat"></div></figure>
  <div class="cmp-recovery" aria-live="polite"></div>
  <div class="cmp-picks" id="picks" role="group" aria-label="选哪几座"><span class="cmp-picks-label">换几座来比</span></div>
  <ol class="cmp-legend" id="legend"></ol>
  <p class="cmp-note">剪影是直接拿模型照出来的，所以只和模型一样准：“依据图纸复原”的按已发表的测绘尺寸做，“示意”的有不少是推测，看个大概。</p>
  <p class="cmp-note">${SIZE_NOTE}${TOWER_NOTE}木塔按现状画了倾斜（示意）。常见的高 67.31 米和近年的测绘对不上，这里按测绘，说明见<a href="./building.html?id=muta">木塔建筑页</a>。模型的每个尺寸、依据和出处，在各模型页点构件看。</p>
`;

const picksEl = document.getElementById('picks')!;
const stage = document.getElementById('cmp-stage')!;
const flat = document.getElementById('cmp-flat')!;
const split = splitView(stage, qs, syncUrl);
const legend = document.getElementById('legend')!;
const save = document.querySelector<HTMLButtonElement>('#save-comparison')!;
const recovery = root.querySelector<HTMLElement>('.cmp-recovery')!;
const failed = new Set<ModelId>();

const selected = () => infos.filter((i) => state.picked.has(i.e.id));

picksEl.insertAdjacentHTML('beforeend', infos.map(i =>
  `<button type="button" class="chip" data-id="${i.e.id}" aria-pressed="${state.picked.has(i.e.id)}">${esc(i.name)}<span class="n">${esc(i.precision === '示意' ? '示意' : String(i.year))}</span></button>`,
).join(''));
for (const b of picksEl.querySelectorAll<HTMLButtonElement>('[data-id]')) {
  b.addEventListener('click', () => {
    const id = b.dataset.id as ModelId;
    if (state.picked.has(id)) {
      if (state.picked.size === 1) return; // 至少留一座
      state.picked.delete(id);
      failed.delete(id);
    } else state.picked.add(id);
    b.setAttribute('aria-pressed', String(state.picked.has(id)));
    syncButtons();
    syncUrl();
    draw();
  });
}

function focusStage() {
  stage.focus({ preventScroll: true });
  // 短屏滚到重试按钮时，画面上半部可能已在屏外。
  if (!EMBED && stage.getBoundingClientRect().top < 0) {
    stage.scrollIntoView({ block: 'nearest', behavior: STILL ? 'instant' : 'smooth' });
  }
}

// 失败项与选择栏分开。专题里只留画面的 &solo 也能单独补读。
function showFailures() {
  for (const btn of recovery.querySelectorAll<HTMLButtonElement>('[data-retry]')) {
    const id = btn.dataset.retry as ModelId;
    if (!failed.has(id)) btn.remove();
  }
  for (const { e, name } of selected()) {
    if (!failed.has(e.id) || recovery.querySelector(`[data-retry="${e.id}"]`)) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.retry = e.id;
    btn.textContent = `${name}未读入 · 重试`;
    btn.onclick = () => {
      failed.delete(e.id);
      focusStage();
      draw();
    };
    recovery.append(btn);
  }
}

wireImageDialog(save, {
  title: '对比图',
  alt: '观晋的建筑同比例对比图',
  filename: '同比例对比.png',
  async draw(isOpen) {
    const all = selected();
    const list = effectiveMode() === 'split' ? split.pair(all.map(i => ({id:i.e.id,i}))).map(a => a.i) : all;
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
    return drawComparison(items, side, mode, shareUrl(list, side, mode), split.fraction());
  },
});

function syncButtons() {
  for (const x of document.querySelectorAll<HTMLButtonElement>('[data-side]')) x.setAttribute('aria-pressed', String(x.dataset.side === state.side));
  for (const x of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    x.setAttribute('aria-pressed', String(x.dataset.mode === effectiveMode()));
    // 3D 只能并排：几座模型叠在一个地方会互相穿插
    x.disabled = (state.look === '3d' && x.dataset.mode !== 'row') || (x.dataset.mode === 'split' && state.picked.size < 2);
  }
  for (const x of document.querySelectorAll<HTMLButtonElement>('[data-look]')) x.setAttribute('aria-pressed', String(x.dataset.look === state.look));
  stage.classList.toggle('is-3d', state.look === '3d');
  stage.classList.toggle('is-row', state.look === 'flat' && effectiveMode() === 'row');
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

// 只有所选建筑参与下载。等待另一座时仍可调整当前画面，失败项留在选择里，直到明确重试或取消。
if (state.look === 'flat') holdPhotos();
paint([], 0);

let opened = false;
let drawing = 0;
let told = false;
type Loaded = { i: Info; m: Model };
type Silhouette = Piece & { i: Info };

function presentFlat(pieces: Silhouette[], list: Info[], move: number) {
  hide3d();
  // 临时缺少指定的一边时，只展示已到的剪影。不能擅自拿第三座配对、覆盖 pair 和 cut。
  const compare = effectiveMode() === 'split'
    && split.pair(list.map(i => i.e)).every(e => pieces.some(p => p.id === e.id));
  flat.hidden = compare;
  split.box.hidden = !compare;
  if (compare) {
    shown = pieces;
    split.show(pieces);
    syncUrl();
  } else paint(pieces, move);
  fillLegend(pieces, true);
}

function empty(text: string) {
  hide3d();
  stage.style.height = '';
  flat.hidden = false;
  split.box.hidden = true;
  shown = [];
  scene = null;
  flat.innerHTML = `<p class="cmp-wait">${esc(text)}</p>`;
  legend.replaceChildren();
}

async function draw() {
  const ticket = ++drawing;
  const list = selected();
  const { side, look } = state;
  const opening = look === 'flat' && !opened && effectiveMode() !== 'split';
  opened = true;
  tintsOf(list);
  save.disabled = true;
  recovery.querySelector('.cmp-retry-3d')?.remove();
  showFailures();
  if (look === '3d') releasePhotos();
  const label = look === '3d' ? '正在读入模型' : '正在按模型画剪影';
  stage.classList.add('loading');
  stage.setAttribute('aria-busy', 'true');
  const loaded: Loaded[] = [];
  const silhouettes: Silhouette[] = [];
  // 下载并发，建模串行。先到的先画，位置、颜色和图例仍按原顺序。
  const pending = new Map(list.filter(i => !failed.has(i.e.id)).map(i => [
    i, (built.get(i.e.id) ?? i.e.load()).then(() => ({ i, ok: true }), () => ({ i, ok: false })),
  ]));
  if (pending.size && !scene) paint([], 0);
  // 舞台和模型同时取，剪影模式不提前读入舞台。
  const stageModule = look === '3d' && !stage3d ? import('../stage').catch(() => null) : null;
  // 请求还挂着时再次 import 不会重发；保留当前画面，文件晚到也要补齐。
  const timeout = window.setTimeout(() => {
    if (ticket === drawing) stage.dataset.wait = '仍在读入，请稍候…';
  }, 20000);
  const count = () => loaded.length + silhouettes.length;
  const progress = () => {
    stage.dataset.wait = `${label}（${count()} / ${list.length}）…`;
  };
  let last = performance.now() - BEAT / 2;
  let presented = 0;
  async function present() {
    if (look === 'flat') {
      presentFlat(silhouettes.slice(), list, opening ? STEP : SLIDE);
    } else {
      // 素色底图已按每份贴图的平均色调过。贴图若慢，先展示模型，纹理到位后自动补上。
      stage.dataset.wait = '正在准备 3D 画面…';
      const [mod] = await Promise.all([stageModule, Promise.race([photosReady(), pause(700)])]);
      if (ticket !== drawing) return;
      if (!stage3d) {
        if (!mod) {
          // 仅舞台脚本失败，退回原剪影和拉线位置。所有已建的模型继续复用。
          state.look = 'flat';
          syncButtons();
          syncUrl();
          draw();
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cmp-retry-3d';
          btn.textContent = '3D 暂未读入 · 重试';
          btn.onclick = () => {
            focusStage();
            root.querySelector<HTMLButtonElement>('[data-look="3d"]')!.click();
          };
          recovery.append(btn);
          return;
        }
        stage3d = make3d(mod.createStage);
      }
      const entering = !flat.hidden || !split.box.hidden;
      stage.style.height = '';
      split.box.hidden = true;
      flat.hidden = true;
      stage3d.box.hidden = false;
      stage3d.st.setRunning(true);
      stage3d.place(loaded, side);
      if (entering) stage3d.st.drawOnce();
      fillLegend(loaded.map(({ i, m }) => ({ i, s: dimensionsOf(m.box, side) })), false);
    }
    presented = count();
    if (EMBED && !told) reportEmbedHeight();
    told = true;
  }
  try {
    while (pending.size) {
      progress();
      // 热缓存时整组一次切换。若慢的一座尚未到，先交付能看的部分。
      const next = Promise.race(pending.values());
      if (count() > presented && (await Promise.race([next, pause(300)])) === undefined) {
        if (ticket !== drawing) return;
        await present();
        if (ticket !== drawing) return;
        progress();
      }
      const { i, ok } = await next;
      if (ticket !== drawing) return;
      pending.delete(i);
      try {
        if (!ok) throw new Error('模型文件未读入');
        const m = await model(i.e);
        if (ticket !== drawing) return;
        if (look === '3d') {
          loaded.push({ i, m });
          loaded.sort((a, b) => list.indexOf(a.i) - list.indexOf(b.i));
        } else {
          silhouettes.push({ i, id: i.e.id, name: i.name, precision: i.precision, s: shapeOf(i.e, m, side), tint: tintOf(i.e.id) });
          silhouettes.sort((a, b) => list.indexOf(a.i) - list.indexOf(b.i));
        }
      } catch (error) {
        if (ticket !== drawing) return;
        if (ok && !has3d()) throw error;
        failed.add(i.e.id);
        showFailures();
        continue;
      }
      if (opening) {
        const wait = last + BEAT - performance.now();
        if (wait > 0 && !STILL) await pause(wait);
        if (ticket !== drawing) return;
        last = performance.now();
        await present();
        if (pending.size && !STILL) await pause(SETTLE);
        if (ticket !== drawing) return;
      }
    }
    if (count() > presented) await present();
    if (ticket !== drawing) return;
    if (!count()) empty('模型暂未读入，请在下方重试。');
    // 图里不能少掉读者选中的建筑。
    save.disabled = count() !== list.length;
  } catch {
    if (ticket !== drawing) return;
    empty(failText('对比内容读入失败，请切换选项后重试。'));
  } finally {
    clearTimeout(timeout);
    if (ticket === drawing) {
      stage.classList.remove('loading');
      delete stage.dataset.wait;
      stage.setAttribute('aria-busy', 'false');
      showFailures();
      if (EMBED && !told) reportEmbedHeight();
      told = true;
    }
  }
}

function fillLegend(got: { i: Info; s: Dimensions }[], hasTints: boolean) {
  legend.innerHTML = got
    .map(
      ({ i, s }) => `<li data-model="${i.e.id}">
        ${hasTints ? `<i class="sw" style="background:var(${tintOf(i.e.id)})"></i>` : ''}
        <b>${esc(i.name)}</b><span class="era">${esc(i.era)}</span>
        <span class="tag${i.precision === '示意' ? '' : ' tag-model'}">${esc(i.precision)}</span>
        <span class="dim">最宽 ${formatMeters(s.w)} 米 · 高 ${formatMeters(s.h)} 米</span>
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
  // Motion Prompt #030 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#030
  // 以整排模型为中心，走最短圆弧；切换未完时从当前机位接上，拖动或滚轮随时接管。
  let arc: ((now: number) => void) | undefined;
  let lastGroup = '';
  let lastSide: Side | undefined;
  let manual = false;
  let fitDistance = 0;
  let fitY = 0;
  const stop = () => { arc = undefined; };
  const grab = () => { manual = true; stop(); };
  st.controls.addEventListener('start', grab);
  box.addEventListener('wheel', grab, {passive: true});
  st.beforeRender.push(() => arc?.(performance.now()));
  let rowAngle = 0;
  function orbit(to: THREE.Vector3, dir: THREE.Vector3, dist: number, animate: boolean, angle: number, layout: (angle:number) => number) {
    const oldAngle = rowAngle;
    const t0 = performance.now();
    const from = st.controls.target.clone();
    const start = new THREE.Spherical().setFromVector3(st.camera.position.clone().sub(from));
    const end = new THREE.Spherical().setFromVector3(dir);
    const azimuth = end.theta - start.theta;
    const delta = Math.atan2(Math.sin(azimuth), Math.cos(azimuth));
    arc = (now: number) => {
      const t = animate && !STILL ? Math.min(1, (now - t0) / 640) : 1;
      const f = t < .5 ? 4*t*t*t : 1 - 4*(1-t)**3;
      rowAngle = THREE.MathUtils.lerp(oldAngle, angle, f);
      const pathDistance = layout(rowAngle);
      st.controls.target.lerpVectors(from, to, f);
      st.camera.position.setFromSphericalCoords(
        THREE.MathUtils.lerp(start.radius, dist, f) + (oldAngle === angle ? 0 : Math.sin(f * Math.PI) * Math.max(0, pathDistance - dist)),
        THREE.MathUtils.lerp(start.phi, end.phi, f),
        start.theta + delta*f,
      ).add(st.controls.target);
      st.controls.update();
      if (t === 1) stop();
    };
    arc(t0);
  }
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
      const groupKey = got.map(({i}) => i.e.id).join(',') + ':' + box.clientWidth;
      const same = groupKey === lastGroup;
      // 剪影往返时保留读者手调的相机。换方向时只转镜头，模型和标签都复用。
      if (same && side === lastSide) return;
      const animate = !!lastGroup;
      if (side !== lastSide) manual = false;
      lastGroup = groupKey;
      lastSide = side;
      if (!same) holder.clear();
      const gap = 6;
      // 用各座沿画面横轴的投影范围排开；转动时渐次让位，避免大殿挡住另一座。
      const boxes = got.map(({ m }) => m.box);
      const cam = st.camera;
      const tangent = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      const H = Math.max(...boxes.map((b) => b.max.y));
      const angle = side === 'front' ? 0 : Math.PI / 2;
      const widths = (a: number) => boxes.map(b => (b.max.x-b.min.x)*Math.cos(a) + (b.max.z-b.min.z)*Math.sin(a));
      const total = (w: number[]) => w.reduce((a, b) => a + b + gap, 0) - gap;
      const span = total(widths(angle));
      const depth = Math.max(...widths(Math.PI / 2 - angle));
      const distance = (span: number) => Math.max((span/2 + 6) / (tangent*cam.aspect), H*.72 / tangent)*1.14 + depth*.21;
      function layout(a: number) {
        const sizes = widths(a);
        const length = total(sizes);
        const dx = Math.cos(a), dz = -Math.sin(a);
        let x = -length / 2;
        person.position.x = (x - 2.5)*dx;
        person.position.z = (x - 2.5)*dz;
        boxes.forEach((b, n) => {
          const mid = x + sizes[n]/2;
          holder.children[n].position.set(mid*dx - (b.min.x+b.max.x)/2, 0, mid*dz - (b.min.z+b.max.z)/2);
          tags[n].at.set(mid*dx, b.max.y + 1.5, mid*dz);
          x += sizes[n] + gap;
        });
        return distance(length);
      }
      if (!same) { tags = []; labels.innerHTML = ''; }
      if (!same) got.forEach(({ i, m }) => {
        const anchor = new THREE.Group();
        weather(m.group);
        anchor.add(m.group);
        holder.add(anchor);
        const el = document.createElement('span');
        el.className = 'cmp-3d-tag';
        el.textContent = i.name;
        labels.append(el);
        tags.push({ el, at: new THREE.Vector3(), w: el.offsetWidth, h: el.offsetHeight });
      });
      // 阴影、雾、镜头距离按整排的大小放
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
      const dist = distance(span);
      const fog = st.scene.fog as THREE.Fog;
      fog.near = dist * 1.2;
      fog.far = dist * 4;
      st.camera.far = dist * 6;
      st.camera.updateProjectionMatrix();
      st.controls.maxDistance = dist * 2;
      // 局部补齐时保留已拖动的方向、相对缩放和平移，不强制回到预设机位。
      const to = new THREE.Vector3(0, H * 0.35, 0);
      const dir = side === 'front' ? new THREE.Vector3(0.18, 0.22, 1) : new THREE.Vector3(1, 0.22, 0.12);
      let zoom = 1;
      if (manual && fitDistance) {
        dir.subVectors(cam.position, st.controls.target);
        zoom = dir.length() / fitDistance;
        to.copy(st.controls.target);
        to.y += H * 0.35 - fitY;
      }
      fitDistance = dist;
      fitY = H * 0.35;
      orbit(to, dir, dist * zoom, animate, angle, layout);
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
    if (!split.box.hidden) split.show(shown);
    else if (scene && !flat.hidden) paint(shown, 0);
    // 3D 重新取景会把读者转好的角度放回去：手机收起地址栏只变高，不算
    else if (state.look === '3d' && window.innerWidth !== lastWidth) draw();
    lastWidth = window.innerWidth;
  }, 100);
});

draw();
