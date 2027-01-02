import { dimensionPosition, labelSpace, type Badge } from './guide-layout';
import { sectionPose } from './section-pose';
// 按实测尺寸生成的模型页共用的查看器（南禅寺大殿、佛光寺东大殿）：
// 可以分层拆开，点构件看尺寸和出处，按依据着色，叠实拍照片校验。
import '../style.css';
import '../nanchan/nanchan.css';
import * as THREE from 'three';
import { fadeReadingLayers } from './reading-layers';
import { LYING, STACK } from '../mq';
import { drawLayers, warmDrawing, type LayerDrawing } from './layerdraw';
import sourcesJson from '../../data/sources.json';
import { icon, type IconName } from '../icons';
import { openPhoto, photosOf, sourceLink } from '../map/photos';
import { choose, chosen, autoTier, TIER_NAMES, TIERS, type Tier } from '../quality';
import { createStage, pinchZoom, scrollThrough, ZOOM_KEY } from '../stage';
import { createJumpLabel, type Jump } from './jump-label';
import { createCut, type CutAxis } from './cut';
import { createCutBar } from './cutbar';
import { plantScenery } from '../scenery';
import { weather, weatherStrength, woodSkyOcc } from './weathering';
import { onPhotoArrive, sharpenPhotos, useSmallPhotos } from '../roof/textures';
import { aoStrength, applyAo, exportForBake, guideAo, readAo, loadAo, packAo, prepareSteps } from './ao';
import { BASES, BASIS_COLOR, LAYERS, PART_BASES, paramText, outerScrolling, runSteps, runStepsSliced, yieldToMain, type BuiltModel, type Layer, type ModelTable } from './kit';
import { createTour, type TourParts, type TourStop } from './tour';
import { layerGuide } from './layer-guide';
import { createApart, extremes, extremesSteps, uprightRange } from './apart';
import { convexHull, touches } from './hull';
import { createAssemble } from './assemble';
import { createBasisBar } from './basisbar';
import { createPhotoBar } from './photobar';
import { soundOf } from './readings';
import { whereSeen } from './seen';
import { setupSide } from './side';
import type { towerGuide } from '../muta/tower-guide';
import { createSpotlight } from './spotlight';

export type View = 'front' | 'corner' | 'eave' | 'inside' | 'top';
export interface Pose {
  p: THREE.Vector3;
  t: THREE.Vector3;
  fov?: number;
}
/** 建筑页细看模式。普通讲解传空字符串，交还取景和标注。 */
export type DetailGuide = (
  wrap: HTMLElement,
  stage: ReturnType<typeof createStage>,
  model: BuiltModel,
  spot: ReturnType<typeof createSpotlight>,
  place: (position: THREE.Vector3, target: THREE.Vector3, fov: number) => void,
  badge: Badge,
) => (mode: string, opts?: {seat?: string; rows?: string; now?: boolean; next?: string; weight?: number; ms?: number}) => void;
export interface ViewerConfig {
  /** 控制台里调试用的名字 */
  name: string;
  /** 应县木塔建筑页自行标注楼层、柱网，不再生成角落的分层小图。 */
  towerGuide?: typeof towerGuide;
  detailGuide?: DetailGuide;
  /** 建模型；可以给 Promise（木塔分段建，段间让出主线程） */
  build: () => BuiltModel | Promise<BuiltModel>;
  table: ModelTable;
  /** 1 分° 合多少米 */
  fen: number;
  /** 各种依据的说明 */
  basisDesc: Record<string, string>;
  pose: (v: View) => Pose;
  /** 点到某根柱子时多显示的一行 */
  columnInfo: (id: string) => string;
  /** 和实拍照片对照：照片编号 → 拍摄位置 [x, y, z, 水平转角, 俯仰, 竖直视角（度）, 侧倾，可选：上下平移]；say 一句话说清哪里对得上、哪里有偏差，note 是怎么反推的、残差多少 */
  photoPoses: Record<string, { q: number[]; say?: string; note: string }>;
  maxDistance: number;
  /** 名片小窗里室外视角往后退多少倍 */
  miniBack?: number;
  /** 阴影范围（米），高的建筑要放大 */
  shadowSpan?: number;
  /** 最大仰角对应的极角；高塔要能抬头看 */
  maxPolar?: number;
  /** 自定义导览站点，省略时按参数表生成 */
  tour?: TourStop[];
  /** 导览每一层讲哪个构件，和默认不同的才写（见 tour.ts 的 SPEAK） */
  tourParts?: TourParts;
  /**
   * 讲解用的标注（2026-12-14，外部评估 6.6）：按名字登记几组画在模型上的区块、尺寸线、编号、字签，
   * 外面的页面发 { cmd: 'guides', names } 打开。名字要和参数表 guides 里登记的对上（数据检查核对）。
   * 坐标是世界坐标（米），数字从参数表读，不在这里另写
   */
  guides?: Record<string, GuideSet>;
  /** 剖切取景时不算进去的构件 key（圣母殿的飞梁） */
  cutFrameSkip?: string[];
  /** 殿里比别的更暗时多提一点亮（stage.setIndoors），默认 1 */
  indoors?: number;
  /** 剖开时画面上那句“该看什么”，不写用通用的（木塔是一层层摞起来的，另写） */
  cutSay?: Partial<Record<CutAxis, string>>;
  /**
   * 逐跳点亮（2026-12-15，外部评估 6.6）：柱头铺作从里往外每一跳是什么，按跳的顺序写（佛光寺：华栱、华栱、下昂、下昂）。
   * 模型里要给这些构件标跳号（Collector.add 的 jump）。外面的页面发 { cmd: 'jumps', on: true } 开始轮播
   */
  jumps?: Jump[];
  /** 逐跳点亮时镜头摆到哪（一朵柱头铺作的侧面；配横剖过这根柱子的中线看轮廓） */
  jumpsPose?: () => Pose;
}

type V3 = [number, number, number];
export type GuideItem =
  /** 地上的一块：pts 是一圈或几圈（几圈时按奇偶填，外圈套内圈就是一圈回廊）；strong 用朱砂，否则淡墨；ghost 是朱砂虚线圈，表示“本来该有、现在没有” */
  | { t: 'zone'; rings: V3[][]; label?: string; at?: V3; strong?: boolean; ghost?: boolean }
  /** 尺寸线：从 a 到 b，两头画短竖，label 写在中间 */
  | { t: 'dim'; a: V3; b: V3; label: string }
  /** 编号小圆 */
  | { t: 'num'; at: V3; label: string; strong?: boolean }
  /** 一块字签（不画区块），比如剖面上写“明层”“暗层” */
  | { t: 'text'; at: V3; label: string; strong?: boolean };
export interface GuideSet {
  items: GuideItem[];
  /** 画面底下一行小字，说明数字是什么、从哪来 */
  note?: string;
  /** 窄框里默认不放这行小字；图上的记号离了它看不懂的，照样放 */
  noteOnPhone?: boolean;
}

// 环境光遮蔽（ao.ts）：Blender 烘好的，按顶点读进来。大块面先细分，和烘焙时同一套顶点。
// ?ao=none 不用（对照），?ao=export 给 npm run ao 导出顶点
const params = new URLSearchParams(location.search);
const AO = params.get('ao') ?? 'on';
// 只有固定陈列光的导读不切换室外环境。独立模型页和自然光导读仍按原路径准备场景。
const museumGuide = params.has('bare') && params.has('layermap') && params.get('look') === 'museum';

// 贴图读完了没有。从建模型之前就记着：模型分段建，贴图常在舞台建好之前就全读完了，那时再去听“读完”就等不到了
let reading = false;
let onRead = () => {};
function watchReading() {
  THREE.DefaultLoadingManager.onStart = () => (reading = true);
  THREE.DefaultLoadingManager.onLoad = () => {
    reading = false;
    onRead();
  };
}

export function startViewer(cfg: ViewerConfig) {
  watchReading();
  // 返回给模型页的接口；模型异步建好之前先是空的，建好后补上
  const handle = { refreshCutBounds: () => {} };
  // 先用缩小的照片贴图，模型早几秒露出来；露出来以后再换成大的（下面 sharpen）
  useSmallPhotos();
  const guide = museumGuide && cfg.name === 'shengmudian' && AO === 'on'
    ? readAo('./ao/shengmudian-guide.ao').catch(() => null) : null;
  const built = cfg.build();
  if (built instanceof Promise) {
    // 建模型这段时间先铺读入中的占位
    document.querySelector('.stage-wrap')?.classList.add('stage-loading', 'skeleton');
    void built.then(async (m) => {
      // 细分也分段做：嵌在地图、建筑页里时，外面的画面不断
      const data = await guide;
      const prepared = data ? await guideAo(m.meshes, new Uint8Array(data)).catch(e => {
        console.warn('导读包无效，按模型重新计算', e);
        return null;
      }) : null;
      const hash = prepared || AO === 'none' ? 0 : await runStepsSliced(prepareSteps(m.meshes));
      // 建舞台要一口气做完，里面重的两样（种树、挑最靠外的顶点）先分段算好
      await runStepsSliced(extremesSteps(m.meshes));
      if (!museumGuide) await plantScenery();
      await yieldToMain();
      Object.assign(handle, runViewer(cfg, m, hash, prepared));
    });
  } else {
    const hash = AO === 'none' ? 0 : runSteps(prepareSteps(built.meshes));
    Object.assign(handle, runViewer(cfg, built, hash));
  }
  return handle;
}

/** aoHash 是细分后顶点的指纹（ao.ts） */
function runViewer(cfg: ViewerConfig, model: BuiltModel, aoHash: number, prepared?: Awaited<ReturnType<typeof loadAo>>) {
  const MODEL = cfg.table;

  const sources = sourcesJson as Record<string, { title: string; author?: string; publisher?: string; date?: string }>;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 嵌在建筑页里（?embed）时去掉站点页头和返回链接；
  // 嵌在地图名片里（?mini）时只留模型和视角按钮，只能转、缩放，拆开、点构件、照片对照都在完整页面
  const query = new URLSearchParams(location.search);
  const MINI = query.has('mini');
  // 嵌在古建入门里（?bare）：去掉右边的面板，拆开、高亮由外面的页面发消息控制
  const BARE = query.has('bare');
  // 出场时一层层搭起来（assemble.ts）：只在完整页面，每座每次访问放一遍
  const ENTERED = `guanjin-enter-${cfg.name}`;
  const ENTER = !MINI && !BARE && !STILL && !query.has('photo') && sessionStorage.getItem(ENTERED) !== '1';
  // 建筑页拆结构的滚动讲解（?bare&layermap）：画面铺满整屏，滚轮、手指上下划都留给页面滚动
  const LAYERMAP = BARE && query.has('layermap');
  // 嵌在长页面里（?bare&flow，古建入门）：上下划、滚轮留给页面滚动，左右划才转模型，按住 Ctrl 或 ⌘ 的滚轮才缩放
  const TOUCH = matchMedia('(hover: none)').matches;
  const FLOW = LAYERMAP || (BARE && query.has('flow'));
  // 模型总页的陈列台（?bare&plinth）：没有面板和视角条，留着“拆开”那一条和层名，铺在整页后面
  const PLINTH = BARE && query.has('plinth');
  if (PLINTH) document.body.classList.add('plinth');
  if (query.has('embed') || MINI || BARE) document.body.classList.add('embed');
  if (BARE) {
    document.documentElement.classList.add('bare');
    document.body.classList.add('bare');
    if (LAYERMAP) document.body.classList.add('lecture');
  }
  // 建筑页的滚动讲解（?bare&nohint）：画面底下要写说明，操作提示由外面的页面写
  if (query.has('nohint')) document.body.classList.add('nohint');
  const tell = (type: string, extra: Record<string, unknown> = {}) => parent !== window && parent.postMessage({ type, ...extra }, location.origin);
  if (MINI) {
    document.documentElement.classList.add('mini');
    document.body.classList.add('mini');
  }

  const canvas = $<HTMLCanvasElement>('#stage');
  const wrapEl = $('.stage-wrap');
  // 完整页面的右栏能拖宽窄、能收起（side.ts）；先摆好再建舞台，画布一开始就是对的尺寸
  const side = query.has('embed') || MINI || BARE ? null : setupSide(cfg.name, query.has('photo'));
  const stage = createStage(canvas, { museumOnly: museumGuide });
  const { camera, controls, scene } = stage;
  scene.add(model.group);
  // 讲到哪里，哪里留本色，其余褪成素坯（spotlight.ts）
  const spot = createSpotlight(model, STILL, (part) => MODEL.parts[part]?.layer === '屋面');
  stage.beforeRender.push(spot.tick);
  // 父页测量的右上角名字签和精度签，各套标注共享同一份占位。
  const badge: Badge = [0, 0];
  const detailGuide = LAYERMAP ? cfg.detailGuide?.(wrapEl, stage, model, spot, placeCamera, badge) : undefined;
  const tower = LAYERMAP ? cfg.towerGuide?.(wrapEl, stage, spot, model) : undefined;
  /** 点亮一类构件（写了 colId 就只亮那一根柱） */
  const lightPart = (part: string | null, colId: string | null) =>
    spot.set(part ? (m) => (m.userData.part === part && (!colId || m.userData.col === colId) ? 1 : 0) : null);
  let entering: ReturnType<typeof createAssemble> | null = null;

  if (cfg.shadowSpan) {
    const s = cfg.shadowSpan;
    scene.traverse((o) => {
      if (!(o instanceof THREE.DirectionalLight) || !o.castShadow) return;
      const cam = o.shadow.camera;
      cam.left = cam.bottom = -s;
      cam.right = cam.top = s;
      o.position.multiplyScalar(1.6);
      cam.far = 260;
      cam.updateProjectionMatrix();
    });
  }
  controls.minDistance = 1.5;
  controls.maxDistance = cfg.maxDistance;
  controls.maxPolarAngle = cfg.maxPolar ?? Math.PI * 0.62;
  stage.beforeRender.push(() => {
    if (camera.position.y < 0.4) camera.position.y = 0.4;
  });

  // ---------- 精度标注 ----------
  $('#precision').textContent = MODEL.precision;
  $('#precision-note').textContent = MODEL.precisionNote;

  // ---------- 视角 ----------
  const pose = cfg.pose;
  const ncReading = cfg.name === 'nanchan' && LAYERMAP;
  const fgReader = (cfg.name === 'foguang' || ncReading || !!tower) && LAYERMAP && !STILL;
  let directSection = false;
  type Flight = { sectionX?: [number, number]; blendTower?: (k:number) => void; slices?: [THREE.Vector3,THREE.Vector3]; section?: boolean; tracking?: boolean; p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; f0: number; f1: number; start: number; ms?: number; orbit?: [THREE.Spherical, THREE.Spherical] };
  let flight: Flight | null = null;
  stage.beforeRender.push(() => {
    if (!flight) return;
    // 视角切换 0.8 秒（2026-12-13 按外部评估 7.1：600–900 毫秒看得出方向，又不拖）；中途拖动立即接管
    const k = Math.min(1, (performance.now() - flight.start) / (flight.ms ?? 800));
    const e = flight.tracking ? 1 - Math.pow(1 - k, 3) : k * k * (3 - 2 * k);
    if (flight.sectionX && cut?.axis === 'x') {
      cutK = THREE.MathUtils.lerp(flight.sectionX[0], flight.sectionX[1], e);
      cut.set('x', cutK);
    }
    if (flight.slices) {
      const [start, end] = flight.slices;
      towerLimits.lerpVectors(start,end,e);
      if (!flight.tracking) towerLimits.z = THREE.MathUtils.lerp(start.z, end.z, start.z > end.z ? THREE.MathUtils.smoothstep(e,0,.60) : THREE.MathUtils.smoothstep(e,.40,1));
      flight.blendTower?.(e);
      cut?.slice(towerLimits);
    }
    if (flight.section && flight.orbit) {
      const [a, b] = flight.orbit;
      const shot = readingSection(a, b, flight.t0, flight.t1, flight.f0, flight.f1, e);
      camera.position.copy(shot.p);
      controls.target.copy(shot.t);
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
      if (k >= 1) flight = null;
      return;
    }
    controls.target.lerpVectors(flight.t0, flight.t1, e);
    if (flight.orbit) {
      const [a, b] = flight.orbit;
      const lerp = THREE.MathUtils.lerp;
      camera.position.setFromSphericalCoords(lerp(a.radius, b.radius, e), lerp(a.phi, b.phi, e), lerp(a.theta, b.theta, e)).add(controls.target);
    } else camera.position.lerpVectors(flight.p0, flight.p1, e);
    camera.fov = flight.f0 + (flight.f1 - flight.f0) * e;
    camera.updateProjectionMatrix();
    if (k >= 1) flight = null;
  });
  /** 镜头正对着剖面（或正飞过去）；飞去别处就清掉 */
  let cutView: { from?: THREE.Vector3 | 'flying' } | null = null;
  /** 剖切、照片对照、导览之前镜头在哪，退出时回去 */
  let before: { p: THREE.Vector3; t: THREE.Vector3; fov: number } | null = null;
  function rememberView() {
    if (photoOn || cut?.axis) return; // 从剖切进照片对照，或反过来：记的还是最早那处
    before = flight ? { p: flight.p1, t: flight.t1, fov: flight.f1 } : { p: camera.position.clone(), t: controls.target.clone(), fov: camera.fov };
  }
  /** 自己转过模型的、单独看着一层的，回到原来的位置；没转过的回到原来那个视角，按现在的画面大小取景 */
  function goBack() {
    if (!userMoved && !focus && lastView) {
      goTo(lastView);
      // 从侧面、背面回来时绕着建筑走，不从里面穿过去
      if (flight) flyTo(flight.p1, flight.t1, flight.f1, true);
    } else if (before) {
      controls.maxDistance = Math.max(controls.maxDistance, before.p.distanceTo(before.t) * 1.02);
      flyTo(before.p, before.t, before.fov, true);
    }
  }
  /** 手指刚碰到画面时打断的那次飞行：原来是要上下滚页面的话，接着飞完 */
  let cutShort: { flight: Flight | null; moved: boolean } | null = null;
  controls.addEventListener('start', () => {
    // 剖切时读者动手了：记下动手前镜头在哪，退出时看它挪没挪（点一下构件也算动手，镜头并没有挪）
    if (cutView && !cutView.from) cutView.from = flight ? 'flying' : camera.position.clone();
    cutShort = { flight, moved: userMoved };
    flight = null;
  });
  // 手机、平板没有滚轮和右键
  if (TOUCH && !MINI) $('.hint').textContent = `${FLOW ? '左右划转动' : '拖动旋转'} · 双指缩放 · 点构件看名称`;
  else if (PLINTH) $('.hint').textContent = '拖动旋转 · 滚轮缩放 · 点构件看名称';
  else if (FLOW) $('.hint').textContent = `拖动旋转 · ${ZOOM_KEY} 加滚轮缩放 · 点构件看名称`;
  if (!MINI && !query.has('nohint')) $('.hint').classList.add('nc-hint');
  if (!MINI && (!BARE || PLINTH) && !query.has('nohint')) {
    const hint = $('.hint');
    function dismissHint() {
      hint.classList.add('is-dismissed');
      controls.removeEventListener('start', dismissHint);
    }
    controls.addEventListener('start', dismissHint);
    // 动手拆了也收起，别压着台基
    wrapEl.addEventListener('input', dismissHint, { once: true });
    wrapEl.addEventListener('click', (e) => (e.target as HTMLElement).closest('.nc-apart button') && dismissHint());
  }
  function flyTo(p: THREE.Vector3, t: THREE.Vector3, fov: number, around = false) {
    cutView = null;
    if (STILL) {
      placeCamera(p, t, fov);
      return;
    }
    flight = { p0: camera.position.clone(), t0: controls.target.clone(), p1: p, t1: t, f0: camera.fov, f1: fov, start: performance.now() };
    if (around) {
      // 飞到剖面时绕过模型，避免从反面飞来时穿过构件。
      const a = new THREE.Spherical().setFromVector3(flight.p0.clone().sub(flight.t0));
      const b = new THREE.Spherical().setFromVector3(p.clone().sub(t));
      b.theta = a.theta + Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta));
      flight.orbit = [a, b];
    }
  }
  function placeCamera(p: THREE.Vector3, t: THREE.Vector3, fov: number) {
    flight = null;
    camera.position.copy(p);
    controls.target.copy(t);
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  // 拆开程度：exNow 是眼下的，exTo 是要去的（下面“拆开、分层”里用；取景要按拆开到位后的大小算，放在这里先声明）
  let exNow = 0;
  let exTo = 0;
  // 按“拆开 / 合拢”按钮时，目标值自己从头走到尾（滑块跟着走），两秒左右看完一层层分开
  let reader: ReturnType<typeof layerGuide> | undefined;
  let ramp: { from: number; to: number; start: number; duration?: number } | null = null;
  // 模型还在拆、镜头已经按拆到位后的大小飞过去了：拆完之前镜头等着，不再跟
  let apartHold = false;

  // ---------- 自动取景（2026-12-13） ----------
  // 预设视角是按某个窗口比例调的；窗口窄了（建筑页里的竖框、名片小窗），两头屋檐、边柱会被切掉。
  // 室外几个视角（正面、斜看、俯瞰）按眼下看得见的那几层、拆开到位后的外框，把 8 个角投到画面上，
  // 出了安全框就沿原方向往后退到刚好装下；装得下就不动，作者调好的远近不变。
  // 檐下、殿内是有意的近景，照片对照用校过的机位，都不管。
  const OUTDOOR: readonly View[] = ['front', 'corner', 'top'];
  const probe = new THREE.PerspectiveCamera();
  /** 画面四边要让出的比例（NDC，-1 到 1）：留边，再让开压在画面上的视角条 */
  /** 陈列台的滑轨是不是横在模型底下（窄屏，又不是横过来的手机；和 nanchan.css 的断点一致） */
  const railBelow = () => canvas.clientWidth <= 960 && canvas.clientHeight > 480;
  // “拆开”的滑轨竖在画面右边（样式 .rail），底下留给台基。完整页面画面够宽够高才竖，窄了、手机上横在底下；
  // 竖着时右边让出一条，取景、层名、构件标签都避开它。和照片对照时机位按整幅画面校的，不让
  const RAIL_ROOM = 96;
  let upright = false;
  let onRail = () => {};
  function layRail(photo = false) {
    const was = upright;
    if (PLINTH) upright = innerWidth > 960;
    else if (side) {
      // 手机横过来画面又宽又矮，横在底下的滑轨会压掉一截，也竖在右边
      upright = matchMedia(LYING).matches || (!matchMedia(STACK).matches && wrapEl.clientWidth >= 620 && wrapEl.clientHeight >= 480);
      const right = upright && !photo ? RAIL_ROOM : 0;
      if (stage.inset.right !== right) stage.setInset({ right });
    }
    wrapEl.classList.toggle('rail', PLINTH || upright);
    if (was !== upright) onRail();
  }
  layRail();
  /** 陈列台左下角那几行字占的地方（NDC）：外面告诉的尺寸那几行（inset 的 corner），加上操作提示 */
  let corner: [number, number] | null = null;
  function cornerText() {
    if (!corner || railBelow()) return null;
    const hint = $('.hint').getBoundingClientRect();
    const w = canvas.clientWidth - stage.inset.left - stage.inset.right;
    const h = canvas.clientHeight - stage.inset.top - stage.inset.bottom;
    const right = Math.max(corner[0], hint.right) + 8;
    const top = Math.min(corner[1], hint.top || Infinity) - 8;
    return { left: -9, right: ((right - stage.inset.left) / w) * 2 - 1, top: -9, bottom: 1 - ((top - stage.inset.top) / h) * 2 };
  }
  /** 正在导览（tour 在后面才建，取景先要用到） */
  let touring = false;
  /** 导览的字幕条压在画面底下的那一截（NDC）；手机上它在画面外面，不算 */
  function captionEdge(wr: { bottom: number; height: number }) {
    const fr = touring ? wrapEl.parentElement!.querySelector('.nc-tour')?.getBoundingClientRect() : null;
    return fr && fr.height && fr.top < wr.bottom && wr.height > 0 ? (2 * (wr.bottom - fr.top + 10)) / wr.height : 0;
  }
  function safeEdges() {
    const edge = 0.1;
    let top = edge;
    let bottom = edge;
    const bar = document.querySelector<HTMLElement>('.nc-views');
    const cr = canvas.getBoundingClientRect();
    const wr = { top: cr.top + stage.inset.top, bottom: cr.bottom - stage.inset.bottom, height: cr.height - stage.inset.top - stage.inset.bottom };
    if (bar && bar.offsetParent && wr.height > 0) {
      const br = bar.getBoundingClientRect();
      // 视角条盖在画面上沿（完整页面、讲解）就按它的下沿让，盖在下沿（地图名片小窗）就按它的上沿让
      if (br.bottom > wr.top && br.top < wr.top + wr.height / 3) top = Math.max(top, (2 * (br.bottom - wr.top + 6)) / wr.height);
      else if (br.top < wr.bottom && br.bottom > wr.bottom - wr.height / 3) bottom = Math.max(bottom, (2 * (wr.bottom - br.top + 6)) / wr.height);
    }
    // 滚动讲解：桌面上画面底下压着“正在讲”、链接和一行图注（手机上那一排已经算在 inset 里）
    if (LAYERMAP && wr.height > 0 && !stage.inset.bottom) bottom = Math.max(bottom, 168 / wr.height);
    // 陈列台：尽量装满。滑轨竖在右边，不占上下；窄屏拆开后底下有一条细滑轨
    if (PLINTH) return !railBelow() ? { x: 0.02, top: 0.03, bottom: 0.04 } : { x: 0.06, top: 0.03, bottom: 0.1 };
    // 导览时滑轨和操作提示都收起，底下换成字幕条
    if (side && touring) return { x: upright ? 0.05 : edge, top, bottom: Math.max(bottom, captionEdge(wr)) };
    // 滑轨横在底下时（窄窗口、手机），台基让到它和上面那行操作提示之上（样式里提示离画面底 72，高 28）；
    // 竖着时底下只有左下角那行提示（离底 20，高 29）
    if (side && wr.height > 0) bottom = Math.max(bottom, (2 * (upright ? 54 : 104)) / wr.height);
    // 滑轨已经在右边让出一条，两边少留一点，殿不会小下去
    return { x: side && upright ? 0.05 : edge, top, bottom };
  }
  // 拖分隔线、收起面板时每帧都要取一次景，模型没变，只是画面宽窄在变：第一次挑出各个方向最靠外的一两百个点，后面几十帧只看它们
  const outer = new Map<string, THREE.Vector3[]>();
  let outerAt = 0;
  function outermost(pts: THREE.Vector3[]) {
    const N = 240;
    const hit = new Set<THREE.Vector3>();
    for (let i = 0; i < N; i++) {
      // 均匀撒在球面上的方向
      const y = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      let best = pts[0];
      let top = -Infinity;
      for (const c of pts) {
        const d = c.x * x + c.y * y + c.z * z;
        if (d > top) (top = d), (best = c);
      }
      hit.add(best);
    }
    return [...hit];
  }
  /** quick：正在拖着改宽窄（见 outermost） */
  function framed(p: THREE.Vector3, t: THREE.Vector3, fov: number, lift = false, quick = false): { p: THREE.Vector3; t: THREE.Vector3 } {
    if (!quick || performance.now() - outerAt > 500) outer.clear();
    outerAt = performance.now();
    const key = `${exTo}|${LAYERS.map((l) => Number(model.layers[l].visible)).join('')}`;
    let corners = outer.get(key);
    if (!corners) {
      corners = framePoints();
      if (quick && corners.length) outer.set(key, (corners = outermost(corners)));
    }
    if (!corners.length) return { p, t };
    return fitPoints(corners, p, t, fov, lift);
  }
  function framePoints() {
    // 从看得见的那几层的构件顶点里均匀抽样（最多约 2 万个点）；用外接长方体的角会把庑殿顶上角算宽，退得过远
    const k0 = exNow;
    if (exTo !== exNow) model.explode(exTo);
    model.group.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    let total = 0;
    for (const l of LAYERS) {
      if (!model.layers[l].visible) continue;
      model.layers[l].traverseVisible((o) => {
        const pos = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry.getAttribute('position') : null;
        if (!pos) return;
        meshes.push(o as THREE.Mesh);
        total += pos.count;
      });
    }
    const stride = Math.max(1, Math.ceil(total / 20000));
    const corners: THREE.Vector3[] = [];
    for (const mesh of meshes) {
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        // 成排的椽这类实例：顶点只是一根的，按全部实例的外框算（椽子低、扁，外框的角不会多算多少）
        const im = mesh as THREE.InstancedMesh;
        im.computeBoundingBox();
        const bb = im.boundingBox!;
        for (let i = 0; i < 8; i++)
          corners.push(new THREE.Vector3(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(im.matrixWorld));
        continue;
      }
      const pos = mesh.geometry.getAttribute('position');
      // 顶点少的构件（台基、踏步、栏杆这类盒子）一个不落：按总数均匀跳着取会正好跳过它们的角，
      // 台基前角、栏杆头就出了画（2026-12-16，npm run visual 查出来的：华严寺俯瞰、木塔和圣母殿窄框）
      const step = pos.count <= 256 ? 1 : stride;
      for (let i = 0; i < pos.count; i += step) corners.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
      // 大构件另外加上各方向最靠外的几个顶点（合并过的飞梁、台基，跳着取会漏掉最外头，窄框里就切掉一截）
      if (step > 1) for (const i of extremes(mesh.geometry)) corners.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    }
    if (exTo !== k0) model.explode(k0);
    return corners;
  }
  /**
   * 陈列台：一屏只有这一座，整座的外框（连飞梁、月台）左右居中、装满空处；上下有富余时多留在上面，拆开往上升。
   * 别处看的是殿身，不用这个：圣母殿殿前的飞梁会把殿身挤到一边
   */
  function fitPlinth(all: THREE.Vector3[], p: THREE.Vector3, t: THREE.Vector3, fov: number): { p: THREE.Vector3; t: THREE.Vector3 } {
    const pts = outermost(all);
    const m = safeEdges();
    const [w, h] = [2 - 2 * m.x, 2 - m.top - m.bottom];
    const back = p.clone().sub(t);
    const d0 = back.length();
    back.normalize();
    const look = t.clone();
    const v = new THREE.Vector3();
    /** 从 look 往后退 d 看过去的外框 */
    const box = (d: number) => {
      probe.position.copy(look).addScaledVector(back, d);
      probe.lookAt(look);
      probe.updateMatrixWorld();
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const c of pts) {
        v.copy(c).project(probe);
        if (v.z > 1) return null;
        [x0, x1, y0, y1] = [Math.min(x0, v.x), Math.max(x1, v.x), Math.min(y0, v.y), Math.max(y1, v.y)];
      }
      return { x0, x1, y0, y1 };
    };
    const right = new THREE.Vector3(back.z, 0, -back.x).normalize();
    const up = new THREE.Vector3().crossVectors(back, right);
    const T = Math.tan((fov * Math.PI) / 360);
    /** 退到 d 时把外框摆正：左右居中，上下的富余有多少（rise）留在下面 */
    const settle = (d: number, rise: number) => {
      const b = box(d);
      if (!b) return;
      const want = -1 + m.bottom + (h - (b.y1 - b.y0)) * rise;
      look.addScaledVector(right, ((b.x0 + b.x1) / 2) * T * camera.aspect * d).addScaledVector(up, (b.y0 - want) * T * d);
    };
    let d = d0;
    for (let n = 0; n < 8; n++) {
      // 先只看大小装不装得下，再把中心挪正；近大远小，挪了要再量，几遍就稳了
      let [near, far] = [d0 * 0.3, d0 * 4];
      for (let i = 0; i < 14; i++) {
        const mid = (near + far) / 2;
        const b = box(mid);
        if (b && b.x1 - b.x0 <= w && b.y1 - b.y0 <= h) far = mid;
        else near = mid;
      }
      d = far;
      settle(d, 0.38);
    }
    // 左下角有字（尺寸、操作提示）：碰到了先往上提，还不够再退一点
    const text = cornerText();
    const free = (dd: number) => {
      box(dd);
      return !text || !touches(convexHull(pts.map((c) => (v.copy(c).project(probe), [v.x, v.y]))), text);
    };
    const [d1, look1] = [d, look.clone()];
    for (const back1 of [1, 1.05, 1.1, 1.16, 1.22])
      for (const rise of [0.38, 0.55, 0.72, 0.9]) {
        d = d1 * back1;
        for (let n = 0; n < 4; n++) settle(d, rise);
        if (free(d)) return { p: look.clone().addScaledVector(back, d), t: look };
      }
    return { p: look1.clone().addScaledVector(back, d1), t: look1 };
  }
  function fitPoints(corners: THREE.Vector3[], p: THREE.Vector3, t: THREE.Vector3, fov: number, lift: boolean): { p: THREE.Vector3; t: THREE.Vector3 } {
    probe.fov = fov;
    probe.aspect = camera.aspect;
    probe.near = camera.near;
    probe.far = camera.far;
    probe.updateProjectionMatrix();
    if (PLINTH) return fitPlinth(corners, p, t, fov);
    const dir = p.clone().sub(t);
    const d0 = dir.length();
    dir.normalize();
    const m = safeEdges();
    const v = new THREE.Vector3();
    const fitsAt = (pos: THREE.Vector3, look: THREE.Vector3) => {
      probe.position.copy(pos);
      probe.lookAt(look);
      probe.updateMatrixWorld();
      return corners.every((c) => {
        v.copy(c).project(probe);
        return v.z < 1 && v.x > -1 + m.x && v.x < 1 - m.x && v.y > -1 + m.bottom && v.y < 1 - m.top;
      });
    };
    const at = (d: number) => t.clone().addScaledVector(dir, d);
    let d = d0;
    if (!fitsAt(at(d0), t)) {
      let lo = d0;
      let hi = d0 * 1.4;
      while (!fitsAt(at(hi), t) && hi < d0 * 6) [lo, hi] = [hi, hi * 1.4];
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        if (fitsAt(at(mid), t)) hi = mid;
        else lo = mid;
      }
      d = hi;
    }
    const pos = at(d);
    if (!lift) return { p: pos, t };
    // 地面占画面太多（窄框里镜头退到院子外，下半截全是地）：镜头不动，看的中心往上抬，
    // 让地平线以下不超过画面的 30%，整座仍在安全框里（2026-12-16，外部评估 6.1）
    const ground = (look: THREE.Vector3) => {
      probe.position.copy(pos);
      probe.lookAt(look);
      probe.updateMatrixWorld();
      const flat = look.clone().sub(pos).setY(0);
      if (flat.lengthSq() < 1e-6) return 0;
      v.copy(pos).addScaledVector(flat.normalize(), 5000).project(probe);
      return (Math.min(1, Math.max(-1, v.y)) + 1) / 2;
    };
    const up = (k: number) => t.clone().setY(t.y + k);
    if (ground(t) <= 0.34) return { p: pos, t };
    // 抬头以后画面下方的台基左右会撑开一点（透视），原来刚好装下宽度的就要再往后退。
    // 只在竖窄的框里（手机讲解）退，最多两成；横的框里退了整座就变小，宁可少抬一点（2026-12-16 整条路径对比时看出来的）
    const D = pos.distanceTo(t);
    const room = camera.aspect < 0.75 ? 1.2 : 1;
    const placed = (k: number) => {
      const look = up(k);
      const back = pos.clone().sub(look).normalize();
      const atK = (dd: number) => look.clone().addScaledVector(back, dd);
      const d1 = pos.distanceTo(look);
      if (fitsAt(atK(d1), look)) return atK(d1);
      if (room <= 1 || !fitsAt(atK(D * room), look)) return null;
      let a = d1;
      let b = D * room;
      for (let i = 0; i < 9; i++) {
        const mid = (a + b) / 2;
        if (fitsAt(atK(mid), look)) b = mid;
        else a = mid;
      }
      return atK(b);
    };
    // 整座也不能压到画面太靠下：中心最多在画面高度的 62% 处，不然天空占了大半，比地多还空
    const lowCenter = (q: THREE.Vector3, look: THREE.Vector3) => {
      probe.position.copy(q);
      probe.lookAt(look);
      probe.updateMatrixWorld();
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const c of corners) {
        v.copy(c).project(probe);
        y0 = Math.min(y0, v.y);
        y1 = Math.max(y1, v.y);
      }
      return (y0 + y1) / 2 < -0.24;
    };
    const span = D * Math.tan(((fov / 2) * Math.PI) / 180) * 2;
    let lo = 0;
    let hi = span;
    let best = { p: pos, t };
    // 找地面刚好降到 30% 的抬法；做不到就取还装得下的最高处
    for (let i = 0; i < 11; i++) {
      const mid = (lo + hi) / 2;
      const q = placed(mid);
      if (!q || lowCenter(q, up(mid))) {
        hi = mid;
        continue;
      }
      best = { p: q, t: up(mid) };
      if (ground(up(mid)) <= 0.3) hi = mid;
      else lo = mid;
    }
    return best;
  }
  // 完整页面上拆开时镜头跟着退、层名标在旁边（apart.ts）；建筑页讲解、地图名片有自己的取景
  let apartBar: HTMLElement | null = null;
  /** 窄屏上“剖开看、看依据、比照片”在视角条下面另占一行：拆开后塔尖和层名都让到它下面（像素，从画面上沿量；没有这一行是 0） */
  function apartHead() {
    const gos = PLINTH || touring ? null : wrapEl.querySelector<HTMLElement>(':scope > .nc-gos');
    const row = gos?.offsetHeight ? gos : gos && wrapEl.querySelector<HTMLElement>('.nc-views');
    if (!row?.offsetHeight) return 0;
    return row.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top - stage.inset.top + 8;
  }
  function apartEdges() {
    const { x, top, bottom } = safeEdges();
    const cr = canvas.getBoundingClientRect();
    const wr = { bottom: cr.bottom - stage.inset.bottom, height: cr.height - stage.inset.top - stage.inset.bottom, width: cr.width - stage.inset.left - stage.inset.right };
    // 画面底下：拆开的控制条，导览时换成字幕条
    const fr = upright || PLINTH ? null : apartBar?.getBoundingClientRect();
    const low = touring ? captionEdge(wr) : fr && fr.height && fr.top < wr.bottom ? (2 * (wr.bottom - fr.top + 10)) / wr.height : 0;
    // 右边留一列层名；窄屏让不出这么宽，层名压着檐角一点
    return { left: x, right: Math.max(x, Math.min(0.24, 200 / wr.width)), top: Math.max(top, (2 * apartHead()) / wr.height), bottom: Math.max(bottom, low) };
  }
  const apart =
    MINI || (BARE && !PLINTH)
      ? null
      : createApart({
          camera,
          controls,
          model,
          wrap: wrapEl,
          baseMax: cfg.maxDistance,
          pick: (layer) => reader?.active ? reader.open(layer) : pinLayer(layer),
          edges: apartEdges,
          span: () =>
            PLINTH
              ? { head: railBelow() ? stage.inset.top + 14 : 70, foot: stage.inset.bottom + (railBelow() ? 42 : 12) }
              : { head: Math.max(70, apartHead() + 12), foot: (canvas.clientHeight * apartEdges().bottom) / 2 + 16 },
        });
  let lastView: View | null = null;
  let userMoved = false;
  controls.addEventListener('start', () => (userMoved = true));
  /** 讲解时自己标名字的那类构件（见 tagPart） */
  let autoTag: { part: string; since: number; done: boolean } | null = null;
  function goTo(v: View, animate = true, quick = false) {
    if (autoTag) tagPart(autoTag.part);
    const { p: p0, t: t0, fov = 32 } = pose(v);
    let p = p0;
    let t = t0;
    // 名片里的小窗比完整页面窄，室外几个视角往后退，台基、月台才框得全
    if (MINI && v !== 'inside' && v !== 'eave') p.sub(t).multiplyScalar(cfg.miniBack ?? 1.45).add(t);
    const goal = ramp?.to ?? exTo;
    apart?.begin(false);
    apartHold = false;
    if (OUTDOOR.includes(v)) {
      if (apart && (goal > 0.02 || exNow !== goal)) {
        // 先按合拢时取景，再从那里退到拆开后装得下；合拢时镜头按原路回来
        const k0 = exNow;
        const keep = exTo;
        exTo = exNow = 0;
        model.explode(0);
        ({ p, t } = framed(p, t, fov, v !== 'top', quick));
        if (goal > 0.02) {
          model.explode(goal);
          ({ p, t } = apart.pose(p, t, fov, goal));
        }
        exTo = keep;
        exNow = k0;
        model.explode(k0);
        apartHold = k0 !== goal;
      } else ({ p, t } = framed(p, t, fov, v !== 'top', quick));
    }
    // 窄框里要装下整座得退得比参数表的最远距离还远（圣母殿斜看连着殿前飞梁）：放宽到刚好装下，不然轨道控制会把镜头拽回来、切掉一截
    controls.maxDistance = Math.max(cfg.maxDistance, p.distanceTo(t) * 1.02);
    lastView = v;
    userMoved = false;
    if (animate) flyTo(p, t, fov, fgReader);
    else placeCamera(p, t, fov);
  }
  // 窗口、嵌入框大小明显变了：读者没自己转过的话，按新比例重新取景
  let frameSize = '';
  // 完整页面拖分隔线、收起面板时画面是一点点变的，步子取小，镜头才不一顿一顿；单独看一层、导览有自己的镜头，不管
  const STEP = side ? 6 : 40;
  let aspect0 = 0;
  /** 剖开时镜头正对剖面的位置 */
  let cutAt: THREE.Vector3 | null = null;
  // 读者自己转过的不重新取景；但原来整座都在画面里的，画面拖窄了就跟着退一点，别切掉殿角，拖回来镜头也回来
  let keep: { d: number; aspect: number; whole: boolean; p: THREE.Vector3 } | null = null;
  function keepWhole(before: number) {
    if (!apart) return;
    if (!keep || keep.p.distanceToSquared(camera.position) > 1e-6) {
      const now = camera.aspect;
      camera.aspect = before;
      camera.updateProjectionMatrix();
      keep = { d: camera.position.distanceTo(controls.target), aspect: before, whole: apart.whole(), p: camera.position.clone() };
      camera.aspect = now;
      camera.updateProjectionMatrix();
    }
    if (!keep.whole) return;
    const dir = camera.position.clone().sub(controls.target).normalize();
    const to = (d: number) => {
      camera.position.copy(controls.target).addScaledVector(dir, d);
      return apart.whole(0.98);
    };
    // 原来就贴着边的，退到和原来一样的宽度为止
    const far = keep.d * Math.max(1, keep.aspect / camera.aspect);
    let d = keep.d;
    while (!to(d) && d < far) d = Math.min(far, d * 1.01);
    controls.maxDistance = Math.max(controls.maxDistance, d * 1.02);
    keep.p.copy(camera.position);
  }
  new ResizeObserver(() => {
    const size = `${Math.round(canvas.clientWidth / STEP)}x${Math.round(canvas.clientHeight / STEP)}`;
    if (size === frameSize) return;
    const first = !frameSize;
    frameSize = size;
    layRail(!!photoOn);
    const before = aspect0;
    aspect0 = camera.aspect;
    if (first || flight || photoOn || focus || tour.active) return;
    if (tower && towerState) {
      if (!userMoved && !towerAway) goTower(towerState, undefined, 0, true);
      return;
    }
    // 剖开着：镜头还在正对剖面的地方，就按新的宽窄重新对正，长的那一剖两头不切掉
    if (cut?.axis) {
      if (!cutAt || cutAt.distanceToSquared(camera.position) > 1e-4) return;
      const { p, t, fov } = cut.pose(cut.axis, cutRoom(), cutTilt);
      cutAt.copy(p);
      stage.clearTrees({ p, t }, true);
      return placeCamera(p, t, fov);
    }
    if (side && userMoved) return keepWhole(before);
    if (userMoved || !lastView || !OUTDOOR.includes(lastView)) return;
    goTo(lastView, false, !!side);
    if (entering && !entering.done) entering.retarget();
  }).observe(canvas);
  if (!MINI) $('.nc-views').insertAdjacentHTML('afterbegin', icon('view'));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-view]')) {
    b.addEventListener('click', () => {
      if (photoOn) setPhoto(null);
      if (tower && towerState) {
        const view = b.dataset.view as View;
        goTower(towerState,undefined,0,false,view);
        if (towerState.topic === 'bracing') tagPart('xiecheng');
        return;
      }
      goTo(b.dataset.view as View);
    });
  }
  // ?view=eave：一开始就在这个视角（古建入门的斗拱照片撤掉时，底下就是檐下，不先闪一下整座殿）
  const VIEWS: View[] = ['front', 'corner', 'eave', 'inside', 'top'];
  goTo(VIEWS.find((v) => v === query.get('view')) ?? 'corner', false);

  function markToolTitle(heading: HTMLElement, name: IconName) {
    heading.classList.add('nc-tool-title');
    heading.insertAdjacentHTML('afterbegin', icon(name));
  }
  const updateRange = (input: HTMLInputElement) => input.style.setProperty('--range-progress', input.value);

  // ---------- 拆开、分层 ----------
  const explode = $<HTMLInputElement>('#explode');
  const explodeOut = $<HTMLOutputElement>('#explode-out');
  const explodeSection = explode.closest('section')!;
  const explodeLabel = $<HTMLLabelElement>('label[for="explode"]');
  const explodeTitle = document.createElement('h3');
  explodeLabel.before(explodeTitle);
  explodeTitle.append(explodeLabel);
  markToolTitle(explodeTitle, 'explode');
  explode.classList.add('nc-range');
  updateRange(explode);
  // 完整页面：滑块搬到画面底下，旁边一个“拆开 / 合拢”按钮，手不用离开模型
  let apartGo: HTMLButtonElement | null = null;
  if (apart) {
    apartBar = document.createElement('div');
    apartBar.className = 'nc-apart';
    apartBar.setAttribute('role', 'group');
    apartBar.setAttribute('aria-label', '拆开模型');
    apartBar.innerHTML = `<button type="button">${icon('explode')}<span>拆开</span></button>`;
    explode.setAttribute('aria-label', '拆开程度');
    apartBar.append(explode, explodeOut);
    wrapEl.append(apartBar);
    apartGo = apartBar.querySelector('button')!;
    uprightRange(explode, () => upright);
    onRail = () => {
      if (upright) explode.setAttribute('aria-orientation', 'vertical');
      else explode.removeAttribute('aria-orientation');
      showState();
    };
    onRail();
  }
  // 拖滑块、外面页面发指令时，模型不是一下跳到位，而是追着目标值走（约半秒），配合各层错开先后，看得出一层层飞出去
  let cut: ReturnType<typeof createCut> | undefined;
  let exLast = performance.now();
  const setExplode = (k: number) => {
    exNow = k;
    model.explode(k);
    cut?.updateBounds();
    if (!flight && !apartHold) apart?.follow(k);
    if (k === exTo && !ramp) apartHold = false;
  };
  function showState() {
    const state = reader?.layer ?? (exTo < 0.02 ? '合拢' : exTo > 0.98 ? '全部拆开' : '拆开中');
    explode.setAttribute('aria-valuetext', state);
    // 滑轨竖着时字在它上头：合拢时写怎么用
    explodeOut.textContent = (PLINTH || upright) && exTo < 0.02 ? '往上推' : state;
  }
  function aimExplode(k: number, instant: boolean) {
    explode.value = String(k);
    exTo = Number(explode.value);
    updateRange(explode);
    if (instant) setExplode(exTo);
    showState();
    const open = (ramp?.to ?? exTo) > 0.02;
    if (apartBar && apartBar.classList.toggle('open', open) !== wrapEl.classList.contains('apart-short')) {
      // 很矮的手机（320×568）：视角条、那一行按钮、滑轨去掉以后剩不到两百像素，拆开时先收起那一行，合拢再出来
      const views = wrapEl.querySelector<HTMLElement>(':scope > .nc-gos') && wrapEl.querySelector<HTMLElement>('.nc-views');
      const free = views ? canvas.getBoundingClientRect().bottom - views.getBoundingClientRect().bottom - 48 - 104 : Infinity;
      wrapEl.classList.toggle('apart-short', open && free < 190);
    }
    if (apartGo) apartGo.querySelector('span')!.textContent = reader?.active || (ramp?.to ?? exTo) > 0.5 ? '合拢' : '拆开';
  }
  function setExplodeTarget(k: number, instant = STILL) {
    ramp = null;
    aimExplode(k, instant);
  }
  /** 读者动手拆之前：整座都在画面里，镜头才跟着退；凑近看斗拱、站在殿里、剖开、单独看一层时不拽走 */
  function armApart() {
    if (!apart || exNow !== exTo || ramp) return;
    apart.begin(!cut?.axis && !photoOn && !focus && (!!flight || apart.whole()));
  }
  /** 正在飞去某个视角（或飞到了、模型还没拆完）时动手拆：按拆到位后的大小重新飞 */
  function reaim() {
    if (apart && (flight || apartHold) && lastView && OUTDOOR.includes(lastView)) goTo(lastView);
  }
  /** 剖着时动手拆：先退出剖切，不然屋顶飞出画面、镜头又不跟 */
  const leaveCutFirst = () => {
    if (!BARE && cut?.axis) leaveCut();
  };
  explode.addEventListener('input', () => {
    endReader();
    const k = Number(explode.value);
    tour.stop();
    leaveCutFirst();
    explode.value = String(k); // 导览停下时会把滑块放回导览前的位置
    armApart();
    setExplodeTarget(k);
    reaim();
  });
  apartGo?.addEventListener('click', () => {
    if (reader?.active) return guideStep(null, 0);
    tour.stop();
    leaveCutFirst();
    armApart();
    const to = (ramp?.to ?? exTo) > 0.5 ? 0 : 1;
    if (STILL) setExplodeTarget(to);
    else {
      ramp = { from: exTo, to, start: performance.now() };
      aimExplode(exTo, false);
    }
    reaim();
  });
  stage.beforeRender.push(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - exLast) / 1000);
    exLast = now;
    if (ramp) {
      const k = Math.min(1, (now - ramp.start) / (ramp.duration ?? 1800));
      const to = ramp.from + (ramp.to - ramp.from) * k * k * (3 - 2 * k);
      const done = k >= 1;
      aimExplode(done ? ramp.to : to, false);
      if (done) ramp = null;
    }
    if (exNow === exTo) return;
    const next = exNow + (exTo - exNow) * (1 - Math.exp(-dt * 6));
    setExplode(Math.abs(exTo - next) < 0.002 ? exTo : next);
  });
  const layerBox = $('#layers');
  const layerSection = document.createElement('section');
  layerSection.innerHTML = '<h3>分层</h3>';
  markToolTitle(layerSection.querySelector('h3')!, 'layers');
  layerSection.append(layerBox);
  explodeSection.after(layerSection);
  if (apart) explodeSection.remove();

  // 按钮记住所选的层。单独看一层时只暂时改模型，退出后按按钮还原。
  const layerButtons = new Map<Layer, HTMLButtonElement>();
  let previewedLayer: Layer | null = null;
  // 分层线稿（layerdraw.ts）：点了亮着的层；悬停预演退回时落到它上面
  let pinnedLayer: Layer | null = null;
  let drawing: LayerDrawing | null = null;
  /** 线稿上标着的状态，拖宽面板重描一张时照搬 */
  let drawState: Parameters<LayerDrawing['update']>[0] | null = null;
  function syncDraw() {
    if (!drawing) return;
    drawState = {
      // 讲解里亮着的层（layer 指令）或亮着的构件所在的层也算
      active: previewedLayer ?? highlightedLayer ?? (partHighlighted && current ? MODEL.parts[current].layer : null),
      pinned: pinnedLayer,
      hidden: new Set(LAYERS.filter((l) => layerButtons.get(l)?.getAttribute('aria-pressed') === 'false')),
    };
    drawing.update(drawState);
  }
  function setLayerVisible(layer: Layer, visible: boolean) {
    layerButtons.get(layer)!.setAttribute('aria-pressed', String(visible));
    model.layers[layer].visible = visible;
    if (!visible && pinnedLayer === layer) {
      endReader();
      pinnedLayer = null;
    }
    if (!visible && previewedLayer === layer) previewLayer(null);
    syncDraw();
  }
  for (const layer of LAYERS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.layer = layer;
    button.textContent = layer;
    layerButtons.set(layer, button);
    setLayerVisible(layer, true);
    button.addEventListener('click', () => {
      if (focus) endFocus(false);
      setLayerVisible(layer, button.getAttribute('aria-pressed') !== 'true');
    });
    layerBox.append(button);
  }
  const restoreLayers = () => {
    for (const [layer, button] of layerButtons) model.layers[layer].visible = button.getAttribute('aria-pressed') === 'true';
  };

  // ---------- 剖切 ----------
  let cutK = 0.5;
  let cutInput: HTMLInputElement | undefined;
  let cutBar: ReturnType<typeof createCutBar> | undefined;
  let cutButtons: HTMLButtonElement[] = [];
  const readCutAxis = (value: unknown): value is CutAxis => value === 'x' || value === 'z' || value === 'y';
  /** 读者点了退出或“不剖”：剖面是按切开的那半座取景的，前半座回来就离得太近，镜头退回剖切之前的地方；自己转动过的不动 */
  function leaveCut() {
    const from = cutView?.from;
    const held = cutView && from !== 'flying' && (!from || from.distanceTo(camera.position) < 0.05);
    setCut(null, cutK);
    if (held) goBack();
  }
  const makeCut = () => createCut(stage, model, STILL, cfg.cutFrameSkip, !!tower, fgReader && !tower);
  /** 剖切时画面上下被压着的地方：上面剖法那一条，下面退出按钮（滑轨横在底下时更高，见 nanchan.css 的 .nc-exits）。嵌在别的页面里没有这些 */
  function cutRoom() {
    const h = canvas.clientHeight - stage.inset.top - stage.inset.bottom;
    if (tower) return { top: h < 400 ? 0.17 : 0.086, bottom: 0.07, fill: 0.838 };
    return side && h > 0 ? { top: 66 / h, bottom: (upright ? 92 : 112) / h } : undefined;
  }
  /** 读者选了一种剖法：先合拢，再切在该切的地方 */
  function pickCut(axis: CutAxis) {
    if (cut?.axis === axis) return;
    tour.stop();
    if (exNow || exTo) setExplodeTarget(0, true);
    cut ??= makeCut();
    setCut(axis, cut.home(axis));
  }
  /** 拖滑块：镜头跟着剖面一起走，剖面在画面上一样大 */
  function slideCut(k: number) {
    if (!cut?.axis) return;
    const { axis } = cut;
    if (flight) placeCamera(flight.p1, flight.t1, flight.f1);
    const was = cut.at;
    cutK = k;
    cut.set(axis, k);
    const step = cut.at - was;
    camera.position[axis] += step;
    controls.target[axis] += step;
    if (cutAt) cutAt[axis] += step;
    if (cutView?.from instanceof THREE.Vector3) cutView.from[axis] += step;
    stage.clearTrees({ p: camera.position, t: controls.target }, true);
  }
  /** 平剖斜着看的度数（讲解指令给的）；读者自己剖切一律正对着 */
  let cutTilt = 0;
  function setCut(axis: CutAxis | null, k: number, tilt = 0) {
    if (axis) endReader();
    if (axis) rememberView();
    if (axis && photoOn) setPhoto(null);
    const changed = axis !== (cut?.axis ?? null) || (!!axis && tilt !== cutTilt);
    cutTilt = tilt;
    if (axis && changed) apart?.begin(false);
    if (axis) cut ??= makeCut();
    cutK = k;
    cut?.set(axis, k);
    if (cutInput) {
      cutInput.disabled = axis === null;
      cutInput.value = String(k);
      updateRange(cutInput);
    }
    for (const b of cutButtons) {
      const selected = b.dataset.cut === (axis ?? 'none');
      b.setAttribute('aria-checked', String(selected));
      b.tabIndex = selected ? 0 : -1;
    }
    if (cut && axis && changed) {
      const { p, t, fov } = cut.pose(axis, cutRoom(), tilt);
      cutAt = p.clone();
      stage.clearTrees({ p, t }, STILL);
      flyTo(p, t, fov, true);
      cutView = {};
    } else if (changed) stage.clearTrees(null);
    if (changed) cutBar?.set(axis);
    updateExits();
  }

  if (!MINI && !BARE) {
    const sec = document.createElement('section');
    sec.innerHTML = `<h3 id="cut-heading">剖切</h3>
      <div class="nc-seg" role="radiogroup" aria-labelledby="cut-heading">
        <button type="button" role="radio" aria-checked="true" data-cut="none">不剖</button>
        <button type="button" role="radio" aria-checked="false" tabindex="-1" data-cut="x">横剖</button>
        <button type="button" role="radio" aria-checked="false" tabindex="-1" data-cut="z">纵剖</button>
        <button type="button" role="radio" aria-checked="false" tabindex="-1" data-cut="y">平剖</button>
      </div>
      <input type="range" class="nc-range" id="cut-position" aria-label="剖切位置" min="0.04" max="0.96" step="0.005" value="0.5" disabled />`;
    markToolTitle(sec.querySelector('h3')!, 'cut');
    sec.dataset.tool = 'cut';
    layerSection.after(sec);
    const slider = sec.querySelector<HTMLInputElement>('input')!;
    cutInput = slider;
    updateRange(slider);
    cutButtons = [...sec.querySelectorAll('button')];
    // 滑块搬到画面上，和三种剖法在一条里；嵌入页（?embed）仍在面板
    if (side) {
      cutBar = createCutBar({ wrap: wrapEl, gos: side.gos, slider, say: cfg.cutSay, pick: pickCut, leave: leaveCut });
      sec.insertAdjacentHTML('beforeend', '<p class="desc nc-small">切开看里面。换位置的滑块在画面上。</p>');
    }
    cutButtons.forEach((button, i) => {
      button.addEventListener('click', () => (readCutAxis(button.dataset.cut) ? pickCut(button.dataset.cut) : cut?.axis && leaveCut()));
      button.addEventListener('keydown', (e) => {
        const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = cutButtons[(i + step + cutButtons.length) % cutButtons.length];
        next.click();
        next.focus();
      });
    });
    let dragging: number | null = null;
    slider.addEventListener('pointerdown', (e) => {
      dragging = e.pointerId;
      cut?.showGuide();
    });
    const release = (e: PointerEvent) => {
      if (dragging !== e.pointerId) return;
      dragging = null;
      cut?.releaseGuide();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    slider.addEventListener('input', () => {
      updateRange(slider);
      slideCut(slider.valueAsNumber);
      cut?.showGuide();
      if (dragging === null) cut?.releaseGuide();
    });
  }

  // ---------- 颜色：材质或依据 ----------
  const colorSec = $('#legend').closest('section')!;
  markToolTitle(colorSec.querySelector('h3')!, 'palette');
  const BASIS_DESC: Record<string, string> = { ...cfg.basisDesc, 部分实测: '有的尺寸或做法是实测，其余是推测；点构件看每一项' };
  const hex = (b: string) => `#${BASIS_COLOR[b].toString(16).padStart(6, '0')}`;
  const counts = Object.fromEntries(BASES.map((b) => [b, Object.values(MODEL.params).filter((p) => p.basis === b).length]));
  const onParts = PART_BASES.filter((b) => Object.values(MODEL.parts).some((p) => p.basis === b));
  $('#legend').innerHTML = PART_BASES.filter((b) => counts[b] > 0 || onParts.includes(b)).map((b) => `<li><i style="background:${hex(b)}"></i><b>${b}</b><span>${BASIS_DESC[b]}</span></li>`).join('');
  const countText = `搭这座模型用了 ${Object.keys(MODEL.params).length} 项尺寸和做法：${BASES.filter((b) => counts[b] > 0).map((b) => `${b} ${counts[b]} 项`).join('，')}。`;
  // 图例和说明都在画面上，面板里只留开关；嵌入页（?embed）没有画面上的那一套，仍写在面板里
  const basisBar = side
    ? createBasisBar({ wrap: wrapEl, gos: side.gos, keys: onParts.map((b) => ({ name: b, color: hex(b) })), text: countText, legend: $('#legend'), toggle: (on) => document.querySelector<HTMLButtonElement>(`[data-color="${on ? 'basis' : 'material'}"]`)?.click() })
    : null;
  const colorNote = document.createElement('p');
  colorNote.className = 'desc nc-small';
  colorNote.textContent = side ? '“看依据”用颜色标出每个构件的尺寸从哪里来：实测、推算，还是推测。' : countText;
  colorSec.append(colorNote);
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-color]')) {
    b.addEventListener('click', () => {
      // 正在比照片的先退出：照片盖着，看不到颜色
      if (b.dataset.color === 'basis' && photoOn) leavePhoto();
      for (const o of document.querySelectorAll('[data-color]')) o.setAttribute('aria-checked', String(o === b));
      model.colorBy(b.dataset.color as 'material' | 'basis');
      document.body.classList.toggle('by-basis', b.dataset.color === 'basis');
      basisBar?.set(b.dataset.color === 'basis');
      updateExits();
    });
  }

  // ---------- 在殿里 ----------
  // 镜头站在墙围着的范围里、屋顶还盖着：提高曝光（stage.setIndoors）。剖开、拆开、照片对照（机位的明暗照照片校过）不算
  {
    const walls = new THREE.Box3();
    for (const m of model.meshes) if (m.userData.part === 'qiang') walls.expandByObject(m);
    if (walls.isEmpty()) walls.setFromObject(model.layers['墙门窗']);
    stage.beforeRender.push(() => {
      const on = walls.containsPoint(camera.position) && !cut?.axis && !photoOn && exNow < 0.02 && model.layers['屋面'].visible;
      stage.setIndoors(on ? (cfg.indoors ?? 1) : 0);
      // 陈列时操作提示平常不垫底；殿里、檐下左下角是深色的木头，要垫（nanchan.css）
      wrapEl.classList.toggle('dark-corner', on || lastView === 'eave');
    });
  }

  // ---------- 光线 ----------
  // ?look=museum：一打开就是陈列模式（2026-12-13 样片：建筑页拆结构、独立模型页都可以加这个参数对照）
  // 完整页面里 dawn、dusk 也认：读者选了哪种光写在网址上，刷新、换一座都留着
  type Light = 'morning' | 'dawn' | 'dusk' | 'museum';
  const MUSEUM = query.get('look') === 'museum';
  let light: Light = MUSEUM ? 'museum' : side && (['dawn', 'dusk'] as const).find((l) => l === query.get('look')) || 'morning';
  if (light !== 'morning') stage.setLight(light, true);
  // 屋面和木构质感（2026-12-16，外部评估 6.1，src/model/weathering.ts）：只在自然场景起作用
  if (!museumGuide) weather(model.group);
  weatherStrength.value = MUSEUM ? 0 : 1;
  // 读好、挂上以后才露出画面（下面 texturesReady 那里一起等），免得一打开先亮后暗
  let aoReady: Promise<unknown> = Promise.resolve();
  if (AO === 'on') {
    aoReady = (prepared ? Promise.resolve(prepared) : loadAo(`./ao/${cfg.name}.ao`, model.meshes, aoHash))
      .then((vals) => {
        if (!vals) return;
        applyAo(model.meshes, vals);
        aoStrength.value = 1;
        woodSkyOcc.value = 0;
        // 遮蔽是按合拢、各层都在的样子算的：拆开、藏层、剖开时淡掉
        stage.beforeRender.push(() => {
          const whole = LAYERS.every((l) => model.layers[l].visible) && !cut?.axis && (!entering || entering.done);
          const target = whole ? Math.max(0, 1 - exNow / 0.12) : 0;
          // 导读渐显屋面时，让檐下明暗跟随瓦面进度，停手和折返时都不再追赶。
          const reveal = model.layers['屋面'].userData.aoReveal;
          if (typeof reveal === 'number') aoStrength.value = target * reveal;
          else aoStrength.value += (target - aoStrength.value) * 0.2;
          if (Math.abs(target - aoStrength.value) < 0.005) aoStrength.value = target;
          woodSkyOcc.value = 1 - aoStrength.value;
        });
      })
      .catch((e) => console.warn('[ao] 读不到烘焙的遮蔽', e));
  } else if (AO === 'export') {
    let ex: ReturnType<typeof exportForBake> | null = null;
    (window as unknown as Record<string, unknown>).__guanjinAoExport = () => {
      ex = exportForBake(model.meshes);
      return { hash: ex.hash, count: ex.count };
    };
    (window as unknown as Record<string, unknown>).__guanjinAoMesh = (i: number) => ex!.mesh(i);
    // 刚烘出来的一份（data: 网址）压小
    (window as unknown as Record<string, unknown>).__guanjinAoPack = async (raw: string) => {
      const vals = await loadAo(raw, model.meshes, aoHash);
      if (!vals) return null;
      const u = packAo(model.meshes, vals);
      let s = '';
      for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000));
      return { hash: aoHash, points: model.meshes.reduce((n, m) => n + vals.get(m)!.length, 0), data: btoa(s) };
    };
  }
  // 照片是白天拍的，依据的颜色要和图例对得上：这两种时候借用上午光，退出后换回读者选的。陈列的光是中性的，看依据时不换
  let showLight: (to: Light) => void = () => {};
  let borrowed = false;
  let borrowing = false;
  function syncLight() {
    const byBasis = document.body.classList.contains('by-basis');
    const need = !!photoOn || (byBasis && light !== 'museum');
    if (need !== borrowing) borrowed = borrowing = need;
    showLight(borrowed ? 'morning' : light);
  }
  if (!MINI && !BARE) {
    const sec = document.createElement('section');
    sec.innerHTML = `<h3>光线</h3>
      <div class="nc-seg" role="radiogroup" aria-label="光线">
        <button type="button" role="radio" aria-checked="false" data-light="morning">上午</button>
        <button type="button" role="radio" aria-checked="false" data-light="dawn">清晨</button>
        <button type="button" role="radio" aria-checked="false" data-light="dusk">黄昏</button>
        <button type="button" role="radio" aria-checked="false" data-light="museum">陈列</button>
      </div>
      <p class="desc nc-small">示意的光线，太阳方向不对应这座殿的实际朝向。“陈列”去掉天、山、树和院子，换成展台式的底和光，方便看清构件。</p>`;
    markToolTitle(sec.querySelector('h3')!, 'light');
    sec.dataset.tool = 'light';
    colorSec.before(sec);
    const buttons = sec.querySelectorAll<HTMLButtonElement>('[data-light]');
    let shown = light;
    showLight = (to) => {
      for (const b of buttons) b.setAttribute('aria-checked', String(b.dataset.light === to));
      if (to === shown) return;
      shown = to;
      stage.setLight(to, STILL);
      weatherStrength.value = to === 'museum' ? 0 : 1;
      document.documentElement.classList.toggle('on-stand', to === 'museum');
    };
    showLight(light);
    for (const b of buttons)
      b.addEventListener('click', () => {
        light = b.dataset.light as Light;
        // 比照片、看依据时借用着上午光：读者自己又选了，就照他选的
        borrowed = false;
        showLight(light);
        if (!side) return;
        const url = new URL(location.href);
        if (light === 'morning') url.searchParams.delete('look');
        else url.searchParams.set('look', light);
        history.replaceState(history.state, '', url);
        // 手机上按钮在面板底下，模型还在屏幕外面，回去看得见光变
        if (matchMedia(STACK).matches && wrapEl.getBoundingClientRect().bottom < innerHeight * 0.5) scrollTo({ top: 0, behavior: 'smooth' });
      });
  }

  // ---------- 画质（2026-12-16，src/quality.ts） ----------
  let refreshQuality: (() => void) | undefined;
  if (!MINI && !BARE) {
    const sec = document.createElement('section');
    sec.dataset.tool = 'quality';
    const opts: ('auto' | Tier)[] = ['auto', ...TIERS];
    sec.innerHTML = `<h3>画质</h3>
      <div class="nc-seg" role="radiogroup" aria-label="画质">${opts
        .map((o) => `<button type="button" role="radio" aria-checked="false" data-quality="${o}">${o === 'auto' ? '自动' : TIER_NAMES[o]}</button>`)
        .join('')}</div>
      <p class="desc nc-small" data-quality-note></p>`;
    colorSec.before(sec);
    const note = sec.querySelector<HTMLElement>('[data-quality-note]')!;
    refreshQuality = () => {
      const c = chosen();
      for (const b of sec.querySelectorAll('[data-quality]')) b.setAttribute('aria-checked', String(b.getAttribute('data-quality') === c));
      note.textContent = `${c === 'auto' ? `现在用“${TIER_NAMES[stage.quality()]}”：按这台设备定，转着看卡就自动降一档。` : ''}只改画面细腻程度（像素密度、阴影），模型尺寸和构件不变；手机上默认“中”，转动更顺、更省电。`;
    };
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-quality]'))
      b.addEventListener('click', () => {
        const v = b.dataset.quality as 'auto' | Tier;
        choose(v);
        stage.setQuality(v === 'auto' ? autoTier() : v);
        refreshQuality!();
      });
    refreshQuality();
  }

  // ---------- 点构件看说明 ----------
  const info = $('#info');
  const sourceText = (keys: string[]) =>
    keys
      .map((k) => {
        const s = sources[k];
        return s ? `${s.author ? s.author + '《' + s.title + '》' : '《' + s.title + '》'}` : k;
      })
      .join('；');
  const chip = (basis: string) => `<span class="nc-chip${basis === '部分实测' ? ' light' : ''}" style="--c:#${BASIS_COLOR[basis].toString(16).padStart(6, '0')}">${basis}</span>`;

  // 构件的实拍照片（参数表的 partPhotos）：先找这个构件的，没有再找它所在层的
  const PHOTO_BASE = import.meta.env.BASE_URL + 'photos/';
  const unitPhotos = photosOf(MODEL.unitId);
  function realPhotos(part: string) {
    const own = MODEL.partPhotos?.[part];
    const layer = MODEL.parts[part].layer;
    const files = own ?? MODEL.partPhotos?.[layer] ?? [];
    return { byLayer: !own, layer, list: files.map((f) => unitPhotos.find((p) => p.file === f)!).filter(Boolean) };
  }

  let current: string | null = null;
  let currentCol: string | null = null;
  /** 点在画面哪里（像素），收起面板时说明卡让开它 */
  let pickX: number | null = null;
  let partHighlighted = false;
  let highlightedLayer: Layer | null = null;
  function restoreHighlight() {
    if (highlightedLayer) lightLayer(highlightedLayer);
    else lightPart(partHighlighted ? current : null, currentCol);
  }
  function previewLayer(layer: Layer | null) {
    const want = layer ?? pinnedLayer;
    const next = want && !tour.active && !focus && model.layers[want].visible ? want : null;
    if (next === previewedLayer) return;
    previewedLayer = next;
    if (next) lightLayer(next);
    else restoreHighlight();
    syncDraw();
  }
  /** 线稿上点了一层：亮起来（藏着的先显示），再点同一层取消 */
  function pinLayer(layer: Layer | null) {
    if (focus) endFocus(false);
    if (tour.active) tour.stop();
    pinnedLayer = layer && layer !== pinnedLayer ? layer : null;
    if (pinnedLayer) {
      if (partHighlighted) showPart(null, null);
      if (!model.layers[pinnedLayer].visible) setLayerVisible(pinnedLayer, true);
    }
    previewedLayer = null;
    previewLayer(null);
    if (!pinnedLayer) restoreHighlight();
    syncDraw();
  }
  function showPart(part: string | null, colId: string | null) {
    previewedLayer = null;
    if (!part && !pinnedLayer && reader?.layer) pinnedLayer = reader.layer;
    if (part && pinnedLayer) (pinnedLayer = null), syncDraw();
    lightPart(part, colId);
    current = part;
    currentCol = colId;
    partHighlighted = part !== null;
    highlightedLayer = null;
    if (!part) pin = null;
    if (focus && !part) endFocus(true);
    else if (focus && part && MODEL.parts[part].layer !== focus.layer) endFocus(false);
    if (reader?.active) {
      const layer = part ? MODEL.parts[part].layer : pinnedLayer;
      if (autoTag) setTags([]);
      reader.sync(layer, part);
      if (layer) markName(layer);
      if (pinnedLayer) previewLayer(null);
      showState();
    }
    renderPart(part, colId);
  }
  function renderPart(part: string | null, colId: string | null, touring = false) {
    side?.showCard(part !== null && !touring, pickX, exTo > 0.12);
    if (!part) {
      info.innerHTML = touring || side ? '' : `<p class="desc nc-empty">点模型上的构件，这里显示它叫什么、做什么用、尺寸从哪里来。</p>`;
      return;
    }
    const p = MODEL.parts[part];
    let extra = '';
    if (colId) extra = `<p class="nc-col">${cfg.columnInfo(colId)}</p>`;
    const rows = p.params
      .map((k) => {
        const q = MODEL.params[k];
        return `<li><div class="nc-p"><span>${esc(q.label)}</span>${chip(q.basis)}</div>
          <div class="nc-v">${esc(paramText(MODEL, cfg.fen, k))}</div>
          <div class="nc-s">${esc(sourceText(q.src))}${q.where ? ' · ' + esc(q.where) : ''}</div>
          ${q.note ? `<div class="nc-n">${esc(q.note)}</div>` : ''}</li>`;
      })
      .join('');
    const real = realPhotos(part);
    const photos = real.list.length
      ? `<div class="nc-real">${real.list
          .map(
            (ph) => `<figure><button type="button" data-real="${esc(ph.file)}" title="看大图"><img loading="lazy" src="${PHOTO_BASE + esc(ph.file.replace(/\.jpg$/, '-m.jpg'))}" alt="${esc(ph.caption)}" /></button>
              <figcaption><span class="tag real">实拍</span>${esc(ph.caption)}${ph.date ? `（${esc(ph.date)}）` : ''}</figcaption></figure>`,
          )
          .join('')}${real.byLayer ? `<p class="nc-small">照片拍的是这座建筑的${esc(real.layer)}，不单是这一个构件；对照着找它在哪里。</p>` : ''}</div>`
      : '';
    info.innerHTML = `
      <h3>${esc(p.name)} ${chip(p.basis)}</h3>
      <p class="nc-layer">${esc(p.layer)}层${soundOf(p.name) ? `<span class="nc-sound">${soundOf(p.name)}</span>` : ''}</p>
      <p class="desc">${esc(p.desc)}</p>
      ${extra}
      ${touring ? '' : `<button type="button" class="nc-focus" aria-pressed="${focus ? 'true' : 'false'}">${focus ? '回到整座' : esc(focusLabel(part))}</button>`}
      ${photos}
      ${
        rows
          ? `<details class="nc-basis"><summary>尺寸和依据（${p.params.length} 项）</summary><ul class="nc-params">${rows}</ul></details>`
          : touring
            ? `<details class="nc-basis"><summary>尺寸和依据</summary><p class="nc-s">出处：${esc(sourceText(p.src))}</p></details>`
            : `<p class="nc-s">出处：${esc(sourceText(p.src))}</p>`
      }
      ${touring ? '' : '<button type="button" class="nc-clear">取消选择</button>'}`;
    info.querySelector('.nc-clear')?.addEventListener('click', () => showPart(null, null));
    info.querySelector('.nc-focus')?.addEventListener('click', () => (focus ? endFocus(true) : startFocus()));
    for (const b of info.querySelectorAll<HTMLButtonElement>('[data-real]')) b.addEventListener('click', () => openPhoto(MODEL.unitId, b.dataset.real!));
  }

  // ---------- 单独看一层：别的层都藏起来，镜头凑到点中的构件跟前 ----------
  /** 铺开一大片的构件：凑近了只剩一片瓦、一堵墙，看不出形状，改成退到装得下整层 */
  const BROAD = new Set(['wamian', 'jianbian', 'qiang', 'ban', 'gongyan', 'taiming', 'taiji', 'yuetai', 'loumian', 'shilan', 'langan', 'feiliang']);
  const focusLabel = (part: string) => `单独看${MODEL.parts[part].layer}层${BROAD.has(part) ? '' : '，凑近看'}`;
  let focus: { layer: Layer; back: { p: THREE.Vector3; t: THREE.Vector3; fov: number } } | null = null;
  const focusPill = document.createElement('button');
  focusPill.type = 'button';
  focusPill.className = 'nc-focus-pill';
  focusPill.hidden = true;
  focusPill.addEventListener('click', () => endFocus(true));
  function startFocus() {
    if (!current) return;
    previewLayer(null);
    const layer = MODEL.parts[current].layer;
    focus = { layer, back: { p: camera.position.clone(), t: controls.target.clone(), fov: camera.fov } };
    for (const l of LAYERS) model.layers[l].visible = l === layer;
    // 凑近的点：点中的地方；没有（由外面指定的构件）就取这类构件的中心
    const target = new THREE.Vector3();
    if (pin) {
      pin.obj.updateWorldMatrix(true, false);
      pin.obj.localToWorld(target.copy(pin.local));
    } else {
      const box = new THREE.Box3();
      for (const m of model.meshes) if (m.userData.part === current) box.expandByObject(m);
      box.getCenter(target);
    }
    // 从建筑外面斜上方看过去；点在中轴附近（梁架、屋脊）就顺着现在的方向凑近
    const dir = new THREE.Vector3(target.x, 0, target.z);
    if (dir.length() < 1) dir.copy(camera.position).sub(target).setY(0);
    dir.normalize().multiplyScalar(Math.cos(0.3)).setY(Math.sin(0.3));
    // 离多远：一朵斗拱、一榀梁架能框进画面，又看得清构件
    const d = Math.min(16, Math.max(5, model.height * 0.55));
    let p = target.clone().addScaledVector(dir, d);
    let t = target;
    if (BROAD.has(current)) {
      const box = new THREE.Box3().setFromObject(model.layers[layer]);
      const size = box.getSize(new THREE.Vector3());
      t = box.getCenter(new THREE.Vector3());
      // 人在外面就从现在这一侧看，站在殿里的从点中的那一侧看；斜上方，近处起步，装不下再退
      if (!box.containsPoint(new THREE.Vector3(camera.position.x, t.y, camera.position.z))) dir.copy(camera.position).sub(t);
      dir.setY(0).normalize().multiplyScalar(Math.cos(0.38)).setY(Math.sin(0.38));
      ({ p, t } = framed(t.clone().addScaledVector(dir, Math.max(size.x, size.y, size.z) * 0.7), t, 36));
      controls.maxDistance = Math.max(controls.maxDistance, p.distanceTo(t) * 1.02);
      // 镜头换了地方，说明卡也重新挑一边，别盖住正在看的这件
      probe.position.copy(p);
      probe.lookAt(t);
      probe.updateMatrixWorld();
      side?.showCard(true, (target.clone().project(probe).x * 0.5 + 0.5) * canvas.clientWidth, false);
    }
    if (STILL) {
      camera.position.copy(p);
      controls.target.copy(t);
    } else flyTo(p, t, 36);
    focusPill.textContent = `只显示${layer}层 · 回到整座`;
    focusPill.hidden = false;
    const btn = info.querySelector('.nc-focus');
    if (btn) (btn.textContent = '回到整座'), btn.setAttribute('aria-pressed', 'true');
  }
  function endFocus(flyBack: boolean) {
    if (!focus) return;
    const back = focus.back;
    focus = null;
    restoreLayers();
    focusPill.hidden = true;
    if (flyBack) STILL ? (camera.position.copy(back.p), controls.target.copy(back.t)) : flyTo(back.p, back.t, back.fov);
    const btn = info.querySelector('.nc-focus');
    if (btn && current) (btn.textContent = focusLabel(current)), btn.setAttribute('aria-pressed', 'false');
  }

  const ray = new THREE.Raycaster();
  let down: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  canvas.addEventListener('pointerup', (e) => {
    if (MINI) return;
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    pickAt(e.clientX, e.clientY);
  });
  /** 屏幕上这一点是哪个构件：亮起来、拉引线写名字、面板写说明。照片对照时点照片也走这里（机位和照片一样，点到的就是照片里那一块） */
  function pickAt(cx: number, cy: number) {
    setJumps(false); // 读者自己点构件，逐跳点亮停下
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
    const visible = model.meshes.filter((m) => m.parent?.visible);
    const hits = ray.intersectObjects(visible, false);
    const hit = cut?.axis ? hits.find(({ point }) => cut?.contains(point)) : hits[0];
    const part: string | null = hit ? hit.object.userData.part : null;
    setTags([]);
    pickX = cx - r.left;
    showPart(part, hit?.object.userData.col ?? null);
    pin = hit && part ? { obj: hit.object, local: hit.object.worldToLocal(hit.point.clone()), name: MODEL.parts[part].name } : null;
    calloutText.textContent = pin?.name ?? '';
    if (BARE) tell('model-part', { part, name: part ? MODEL.parts[part].name : null, layer: part ? MODEL.parts[part].layer : null, desc: part ? MODEL.parts[part].desc : null, sound: part ? soundOf(MODEL.parts[part].name) : '' });
  }

  // ---------- 引线标注 ----------
  // 点到构件时，从点到的地方拉一条线到旁边，写构件名。点记在构件自己的坐标里，拆开、转动时跟着走
  const callout = document.createElement('div');
  callout.className = 'nc-callout';
  callout.hidden = true;
  callout.innerHTML = `<svg aria-hidden="true"><line /><circle r="3.5" /></svg><span></span>`;
  wrapEl.append(callout, focusPill);
  const calloutLine = callout.querySelector('line')!;
  const calloutDot = callout.querySelector('circle')!;
  const calloutText = callout.querySelector('span')!;
  let pin: { obj: THREE.Object3D; local: THREE.Vector3; name: string } | null = null;
  const pv = new THREE.Vector3();
  stage.beforeRender.push(() => {
    const show = !!pin && !MINI && !!pin.obj.parent?.visible && !!pin.obj.parent?.parent?.visible;
    callout.hidden = !show;
    if (!show || !pin) return;
    pin.obj.updateWorldMatrix(true, false);
    pv.copy(pin.local);
    pin.obj.localToWorld(pv);
    if ((cut?.axis && !cut.contains(pv)) || pv.project(camera).z > 1) {
      callout.hidden = true;
      return;
    }
    const w = wrapEl.clientWidth;
    const h = wrapEl.clientHeight;
    const x = (pv.x * 0.5 + 0.5) * w;
    const y = (-pv.y * 0.5 + 0.5) * h;
    // 标签放在点的右上方；靠右边、上边时翻到另一侧
    const lw = calloutText.offsetWidth + 4;
    const dx = x + 70 + lw > w ? -70 : 70;
    const dy = y - 60 < 8 ? 50 : -50;
    const lx = x + dx;
    const ly = y + dy;
    calloutDot.setAttribute('cx', x.toFixed(1));
    calloutDot.setAttribute('cy', y.toFixed(1));
    calloutLine.setAttribute('x1', x.toFixed(1));
    calloutLine.setAttribute('y1', y.toFixed(1));
    calloutLine.setAttribute('x2', lx.toFixed(1));
    calloutLine.setAttribute('y2', ly.toFixed(1));
    calloutText.style.transform = `translate(${(dx < 0 ? lx - lw : lx).toFixed(1)}px, ${(ly - 12).toFixed(1)}px)`;
  });

  // ---------- 讲解里的代表构件标注（2026-12-13） ----------
  // { cmd: 'tags', tags: [{ part, col? }] }：在每类构件里挑一个代表（写了 col 就是那一根柱），拉引线写构件名。
  // 讲内柱、檐柱时两类各标一根，读者看得出哪几根是内柱。标签往画面外侧放，免得两个挤在一起
  type Tag = { el: HTMLElement; line: SVGLineElement; dot: SVGCircleElement; text: HTMLElement; obj: THREE.Mesh; local: THREE.Vector3; /** 标签摆在构件的哪边、多高 */ at?: [number, number] };
  let tags: Tag[] = [];
  function setTags(list: { part?: unknown; col?: unknown }[], tagPlane?: number | null) {
    for (const t of tags) t.el.remove();
    tags = [];
    autoTag = null;
    for (const item of list) {
      const part = typeof item.part === 'string' && MODEL.parts[item.part] ? item.part : null;
      if (!part) continue;
      const all = model.meshes.filter((m) => m.userData.part === part && !(m as THREE.InstancedMesh).isInstancedMesh) as THREE.Mesh[];
      const obj = all.find((m) => m.userData.col === item.col) ?? all[0];
      if (!obj) continue;
      obj.geometry.computeBoundingBox();
      const bb = obj.geometry.boundingBox!;
      // 点在构件中段偏上（柱身三分之二高），不压在柱础、柱头斗拱上
      let local = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y + (bb.max.y - bb.min.y) * 0.66, (bb.min.z + bb.max.z) / 2);
      // 剖开时：同一类构件合成一块，包围盒中心常落在剖掉的那边或半空。改取剖面后面 4 米内这类构件的顶点，
      // 找离它们重心最近的那个顶点（落在构件上），标的就是剖面上露出来的那一榀
      // 快滚跨卡时当前剖面可能还在上一处。按目标卡的剖面选取引线落点。
      if (cut && (tagPlane === undefined ? cut.axis : tagPlane !== null)) {
        const x = typeof tagPlane === 'number' ? cut.coordinate('x', tagPlane) : undefined;
        const pos = obj.geometry.getAttribute('position');
        const w = new THREE.Vector3();
        const near: THREE.Vector3[] = [];
        obj.updateWorldMatrix(true, false);
        for (let i = 0; i < pos.count; i += 3) {
          w.fromBufferAttribute(pos, i);
          obj.localToWorld(w);
          const nearPlane = x === undefined ? cut.contains(w) && cut.depth(w) < 4 : w.x <= x && x - w.x < 4;
          if (nearPlane) near.push(new THREE.Vector3().fromBufferAttribute(pos, i));
        }
        if (near.length) {
          const middle = (list: THREE.Vector3[]) => {
            const c = list.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(list.length);
            return { c, at: list.reduce((best, v) => (v.distanceToSquared(c) < best.distanceToSquared(c) ? v : best)) };
          };
          const all = middle(near);
          local = all.at;
          // 取前半根叉手的中点，避开两根叉手相交处的脊槫标签。
          const brace = cfg.name === 'nanchan' && (x !== undefined || cut.axis === 'x') && part === 'chashou';
          if (brace) {
            const slope = near.filter(v => v.z > 0);
            if (slope.length) local = new THREE.Box3().setFromPoints(slope).getCenter(new THREE.Vector3());
          }
          // 前后各有一根的（稷王庙的乳栿），重心落在两根中间的空处，最近的点在梁头、压着柱子：只取前面那一根再找
          const across = (x !== undefined || cut.axis === 'x') ? 'z' : 'x';
          if (!brace && Math.abs(all.at[across] - all.c[across]) > 0.8) {
            const front = near.filter((v) => v[across] > all.c[across]);
            if (front.length) local = middle(front).at;
          }
        }
      }
      addTag(part, obj, local);
    }
  }
  function addTag(part: string, obj: THREE.Mesh, local: THREE.Vector3) {
    const el = document.createElement('div');
    el.className = 'nc-callout nc-tag';
    el.innerHTML = `<svg aria-hidden="true"><line /><circle r="3.5" /></svg><span></span>`;
    el.querySelector('span')!.textContent = MODEL.parts[part].name;
    wrapEl.append(el);
    tags.push({ el, line: el.querySelector('line')!, dot: el.querySelector('circle')!, text: el.querySelector('span')!, obj, local });
  }
  // 讲一类构件、又没指明标哪几个时，自己标一个：等镜头停稳，在看得见的那一片当中落点（seen.ts）；镜头换了视角再找一次
  function tagPart(part: string) {
    setTags([]);
    autoTag = { part, since: performance.now(), done: false };
  }
  stage.beforeRender.push(() => {
    if (!autoTag || autoTag.done) return;
    // 快滚经过暗层时，卡片中央也可能有几帧没有 flight。此时还在滚，别急着读回标注小图。
    if ((fgReader && outerScrolling()) || flight || ramp || photoOn || performance.now() - autoTag.since < 120) return;
    autoTag.done = true;
    // 镜头刚到位的这一帧，朝向要等轨道控制稍后更新，先摆正再找
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    const request = autoTag;
    const result = whereSeen(stage, model, request.part, cut?.axis ? cut.contains : undefined, !!tower);
    const show = (found: Awaited<typeof result>) => {
      if (request === autoTag && found) addTag(request.part, found.obj, found.obj.worldToLocal(found.point.clone()));
    };
    if (result instanceof Promise) void result.then(show);
    else show(result);
  });
  /** 标签离构件多远：依次试上、更高、下、更低，再远一档 */
  const TAG_DY = [-44, -84, 44, 84, -124, 124, -164, 164];
  type Seg = [number, number, number, number];
  const crossing = ([ax, ay, bx, by]: Seg, [cx, cy, dx, dy]: Seg) => {
    const turn = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
    return turn(ax, ay, bx, by, cx, cy) * turn(ax, ay, bx, by, dx, dy) < 0 && turn(cx, cy, dx, dy, ax, ay) * turn(cx, cy, dx, dy, bx, by) < 0;
  };
  stage.beforeRender.push(() => {
    if (!tags.length) return;
    const w = wrapEl.clientWidth;
    const h = wrapEl.clientHeight;
    const io = stage.inset;
    const art = drawing?.el.classList.contains('nc-draw-inset') ? drawing.el : null;
    const live: { t: Tag; x: number; y: number; lw: number }[] = [];
    for (const t of tags) {
      const show = !photoOn && !!t.obj.parent?.visible && !!t.obj.parent?.parent?.visible;
      t.obj.updateWorldMatrix(true, false);
      pv.copy(t.local);
      t.obj.localToWorld(pv);
      if (!show || (cut?.axis && !cut.contains(pv)) || pv.project(camera).z > 1) {
        t.el.hidden = true;
        continue;
      }
      t.el.hidden = false;
      live.push({ t, x: (pv.x * 0.5 + 0.5) * w, y: (-pv.y * 0.5 + 0.5) * h, lw: t.text.offsetWidth + 4 });
    }
    // 从高到低排：高处的构件先挑位置，标签的上下次序才和构件一致
    live.sort((p, q) => p.y - q.y);
    type Box = { x: number; y: number; w: number };
    const boxOf = (p: (typeof live)[number], dx: number, dy: number): Box => ({ x: dx < 0 ? p.x + dx - p.lw : p.x + dx, y: p.y + dy - 12, w: p.lw });
    // 出了画面、压着视角条（顶上 64 像素）、名字签、小线稿
    const out = (b: Box) =>
      b.x < io.left + 6 || b.x + b.w > w - io.right - 6 || b.y < io.top + 64 || b.y > h - io.bottom - 30 ||
      (b.x + b.w > w - badge[0] - 6 && b.y < badge[1] + 6) ||
      (!!art && b.x < art.offsetLeft + art.offsetWidth + 6 && b.y < art.offsetTop + art.offsetHeight + 6);
    /** 引线穿过一个标签没有：沿线取几点看 */
    const through = ([x1, y1, x2, y2]: Seg, b: Box) =>
      [0, 0.2, 0.4, 0.6, 0.8, 0.95].some((k) => {
        const px = x1 + (x2 - x1) * k;
        const py = y1 + (y2 - y1) * k;
        return px > b.x - 3 && px < b.x + b.w + 3 && py > b.y - 3 && py < b.y + 27;
      });
    const put: { box: Box; seg: Seg }[] = [];
    /** 第 i 个标签放在 (dx, dy) 行不行：不和前面放好的叠、引线不交叉、谁也不穿过谁 */
    const fits = (i: number, dx: number, dy: number, strict: boolean) => {
      const p = live[i];
      const box = boxOf(p, dx, dy);
      if (out(box)) return null;
      const seg: Seg = [p.x, p.y, p.x + dx, p.y + dy];
      for (let j = 0; j < i; j++) {
        const q = put[j];
        if (box.x < q.box.x + q.box.w + 6 && q.box.x < box.x + box.w + 6 && Math.abs(box.y - q.box.y) < 30) return null;
        // 高处的构件，名字也在高处（两个差不多高的不论）
        if (strict && p.y - live[j].y > 5 && box.y < q.box.y) return null;
        if (strict && (crossing(seg, q.seg) || through(seg, q.box) || through(q.seg, box))) return null;
      }
      return { box, seg };
    };
    // 上一帧的摆法还放得下就不动，镜头转、页面滚时标签不来回跳
    const keep = live.every((p, i) => {
      const f = p.t.at && fits(i, p.t.at[0], p.t.at[1], true);
      if (f) put[i] = f;
      return !!f;
    });
    if (!keep) {
      // 排得开的摆法里挑最顺的：左半边的往左标、右半边的往右标，离构件近。换到对面、拉远都记代价，取总代价最小的
      const sideOf = (x: number) => (x < (w + io.left - io.right) / 2 ? -1 : 1);
      let best: [number, number][] | null = null;
      let least = Infinity;
      let tries = 0;
      const at: [number, number][] = [];
      const place = (i: number, cost: number, strict: boolean) => {
        if (cost >= least) return;
        if (i === live.length) {
          [least, best] = [cost, at.slice()];
          return;
        }
        for (const s of [1, -1])
          for (const [k, dy] of TAG_DY.entries()) {
            if (++tries > 4000) return;
            // 平时横着拉 56 像素；靠边放不下时短一些
            for (const reach of [56, 34]) {
              const dx = s * sideOf(live[i].x) * reach;
              const f = fits(i, dx, dy, strict);
              if (!f) continue;
              put[i] = f;
              at[i] = [dx, dy];
              place(i + 1, cost + k + (s < 0 ? 5 : 0) + (reach < 56 ? 0.5 : 0), strict);
            }
          }
      };
      place(0, 0, true);
      // 画面太窄、怎么都排不开时才允许引线交叉
      if (!best) {
        tries = 0;
        place(0, 0, false);
      }
      live.forEach((p, i) => (p.t.at = best?.[i] ?? [sideOf(p.x) * 56, -44]));
    }
    for (const { t, x, y, lw } of live) {
      const [dx, dy] = t.at!;
      const lx = x + dx;
      const ly = y + dy;
      t.dot.setAttribute('cx', x.toFixed(1));
      t.dot.setAttribute('cy', y.toFixed(1));
      t.line.setAttribute('x1', x.toFixed(1));
      t.line.setAttribute('y1', y.toFixed(1));
      t.line.setAttribute('x2', lx.toFixed(1));
      t.line.setAttribute('y2', ly.toFixed(1));
      t.text.style.transform = `translate(${(dx < 0 ? lx - lw : lx).toFixed(1)}px, ${(ly - 12).toFixed(1)}px)`;
    }
  });

  // ---------- 讲解标注：区块、尺寸线、编号、字签（2026-12-14，外部评估 6.6） ----------
  const guideEl = document.createElement('div');
  guideEl.className = 'nc-guides';
  guideEl.hidden = true;
  guideEl.innerHTML = '<svg aria-hidden="true"></svg><p class="nc-guide-note"></p>';
  wrapEl.append(guideEl);
  const guideSvg = guideEl.querySelector('svg')!;
  const guideNote = guideEl.querySelector('p')!;
  type Drawn = { item: GuideItem; path?: SVGPathElement; tick?: SVGPathElement; text?: HTMLElement; short?: boolean };
  let drawn: Drawn[] = [];
  const NS = 'http://www.w3.org/2000/svg';
  // ---------- 逐跳点亮，说明与构件同步 ----------
  const jumpLabel = cfg.jumps?.length ? createJumpLabel(wrapEl, stage, () => !!photoOn, cfg.jumps.length) : null;
  let lastJump: { k: number; playing: boolean } | undefined;
  let jumpTimer = 0, index = 1, playing = !STILL;
  function showJump(align = false) {
    clearTimeout(jumpTimer);
    const seq = cfg.jumps;
    if (!seq?.length || !jumpLabel) return;
    const full = index === seq.length;
    lightJumps(index);
    jumpLabel.show(seq[index-1], index, playing);
    if (align && fgReader && !userMoved && !lastView && !photoOn) {
      const shot = stopFor({ jumps: true, step: index });
      if (shot && (controls.target.distanceToSquared(shot.t) > 1e-6 || flight))
        flyTo(shot.p, shot.t, shot.fov, true);
    }
    tell('jump-state', { k: index, playing, align });
    if (playing) jumpTimer = window.setTimeout(() => {
      index = full ? 1 : index + 1;
      showJump(true);
    }, full ? 4500 : 3600);
  }
  function jumpAction(key: string) {
    if (!jumpLabel?.active()) return;
    if (key === 'play') playing = !playing;
    else if (key === 'resume') playing = true;
    else {
      playing = false;
      const n = cfg.jumps!.length;
      if (key === 'prev') index = (index + n - 2) % n + 1;
      else if (key === 'next') index = index % n + 1;
      else if (Number.isInteger(+key) && +key > 0 && +key <= n) index = Number(key);
    }
    showJump(key !== 'pause' && key !== 'resume');
  }
  wrapEl.addEventListener('jump-action', e => jumpAction((e as CustomEvent).detail));
  /** 亮到第 k 跳：第 k 跳全亮，前面几跳褪一半；0 是关掉 */
  const lightJumps = (k: number) => {
    if (!k) restoreHighlight(); // 下一步要亮的层可能已经先亮了，别一起清掉
    else
      spot.set((m) => {
        const j = m.userData.jump as number | undefined;
        return !j || j > k ? 0 : j === k ? 1 : 0.5;
      }, k);
  };
  /** near：镜头离这一朵多近，1 是模型登记的距离 */
  function setJumps(on: boolean, near = 1, scrub = false, step?: number) {
    clearTimeout(jumpTimer);
    const seq = cfg.jumps ?? [];
    if (!jumpLabel) return;
    if (!on || !seq.length) {
      if (!jumpLabel.active()) return;
      if (fgReader) lastJump = { k: index, playing };
      jumpLabel.hide();
      lightJumps(0);
      // 逐跳的镜头凑在一朵斗拱跟前；关掉时还剖着（佛光寺讲解下一条接着横剖看梁架），剖切方向没变不会自己挪镜头，
      // 这里飞回正对剖面的位置（2026-12-16 整条路径对比时看出来的：读到梁架那条，画面还停在斗拱特写）
      if (!scrub && cut?.axis && cfg.jumpsPose) {
        const { p, t, fov } = cut.pose(cut.axis, cutRoom(), cutTilt);
        flyTo(p, t, fov, true);
      }
      return;
    }
    lightLayer(null);
    showPart(null, null);
    const fresh = !jumpLabel.active();
    if (fresh) {
      index = lastJump?.k ?? (STILL ? seq.length : 1);
      playing = lastJump?.playing ?? (!fgReader && !STILL);
    }
    if (step && Number.isInteger(step) && step >= 1 && step <= seq.length) {
      index = step;
      if (fresh) playing = false;
    }
    if (!scrub && fresh && cfg.jumpsPose) {
      const ps = (fgReader && stopFor({ jumps: true, step: index })) || cfg.jumpsPose();
      flyTo(ps.p.clone().sub(ps.t).multiplyScalar(near).add(ps.t), ps.t, ps.fov ?? camera.fov, true);
    }
    showJump();
  }
  function setGuides(names: string[]) {
    guideSvg.replaceChildren();
    for (const d of drawn) d.text?.remove();
    drawn = [];
    const sets = names.map((n) => cfg.guides?.[n]).filter((g): g is GuideSet => !!g);
    guideEl.hidden = !sets.length;
    guideNote.classList.toggle('always', sets.some((g) => g.noteOnPhone));
    guideNote.textContent = sets.map((g) => g.note).filter(Boolean).join('；');
    // 区块先画、在最底下；尺寸线、编号压在上面
    const items = sets.flatMap((g) => g.items).sort((a, b) => Number(b.t === 'zone') - Number(a.t === 'zone'));
    for (const item of items) {
      const d: Drawn = { item };
      if (item.t === 'zone' || item.t === 'dim') {
        d.path = document.createElementNS(NS, 'path');
        d.path.setAttribute('class', `g-${item.t}${'strong' in item && item.strong ? ' strong' : ''}${'ghost' in item && item.ghost ? ' ghost' : ''}`);
        guideSvg.append(d.path);
      }
      if (item.t === 'dim') {
        d.tick = document.createElementNS(NS, 'path');
        d.tick.setAttribute('class', 'g-tick');
        guideSvg.append(d.tick);
      }
      const label = item.label;
      if (label) {
        d.text = document.createElement('span');
        d.text.className = `g-label g-${item.t === 'text' ? 'zone' : item.t}-label${'strong' in item && item.strong ? ' strong' : ''}`;
        d.text.textContent = label;
        guideEl.append(d.text);
      }
      drawn.push(d);
    }
  }
  const gp = new THREE.Vector3();
  stage.beforeRender.push(() => {
    if (!drawn.length) return;
    guideEl.style.visibility = photoOn ? 'hidden' : '';
    const w = wrapEl.clientWidth;
    const h = wrapEl.clientHeight;
    const scr = (p: V3) => {
      gp.set(p[0], p[1], p[2]).project(camera);
      return [(gp.x * 0.5 + 0.5) * w, (-gp.y * 0.5 + 0.5) * h] as const;
    };
    const space = LAYERMAP ? labelSpace(wrapEl, stage.inset, badge, [views, drawing?.el ?? null, guideNote]) : null;
    const moveLabel = (el: HTMLElement, x: number, y: number) => {
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    };
    const put = (el: HTMLElement | undefined, x: number, y: number) => {
      if (!el) return;
      if (space && x >= 0 && x <= w && y >= 0 && y <= h) [x, y] = space(el, x, y)!;
      moveLabel(el, x, y);
    };
    for (const d of drawn) {
      const it = d.item;
      if (it.t === 'zone') {
        const rings = it.rings.map((r) => r.map((p) => [...scr(p)]));
        // 虚线圈在窄框里只剩几个像素：放大到看得清（半宽 5.5 像素），线也改成实的，虚线在这么小的圈上是一堆碎点
        if (it.ghost) {
          const xs = rings[0].map((q) => q[0]);
          const ys = rings[0].map((q) => q[1]);
          const [cx, cy] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
          const grow = 5.5 / Math.max(1, Math.max(...xs) - cx);
          d.path!.classList.toggle('small', grow > 1);
          if (grow > 1) for (const q of rings[0]) [q[0], q[1]] = [cx + (q[0] - cx) * grow, cy + (q[1] - cy) * grow];
        }
        d.path!.setAttribute('d', rings.map((r) => 'M' + r.map((q) => q.map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join(''));
        const at = it.at ?? (it.rings[0].reduce((a, p) => [a[0] + p[0] / it.rings[0].length, a[1] + p[1] / it.rings[0].length, a[2] + p[2] / it.rings[0].length], [0, 0, 0]) as V3);
        const [x, y] = scr(at);
        put(d.text, x, y);
      } else if (it.t === 'dim') {
        const [ax, ay] = scr(it.a);
        const [bx, by] = scr(it.b);
        let path = `M${ax.toFixed(1)},${ay.toFixed(1)}L${bx.toFixed(1)},${by.toFixed(1)}`;
        // 两头的短竖垂直于画面上的线
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const nx = (-(by - ay) / len) * 6;
        const ny = ((bx - ax) / len) * 6;
        d.tick!.setAttribute('d', `M${(ax - nx).toFixed(1)},${(ay - ny).toFixed(1)}l${(2 * nx).toFixed(1)},${(2 * ny).toFixed(1)}M${(bx - nx).toFixed(1)},${(by - ny).toFixed(1)}l${(2 * nx).toFixed(1)},${(2 * ny).toFixed(1)}`);
        // visibility 保留实际字宽，避免 hidden 后量到 0 而逐帧反转。恢复显示多留 3px 余量。
        if (d.text) {
          d.short = len < d.text.offsetWidth * 0.8 + (d.short ? 3 : 0);
          const x = (ax + bx) / 2, y = (ay + by) / 2;
          const height = it.a[0] === it.b[0] && it.a[2] === it.b[2];
          const at = dimensionPosition(space, d.text, d.short, height, x, y, len, nx, ny,
            (w + stage.inset.left) / 2, (h - stage.inset.bottom) / 2);
          d.text.style.visibility = at ? '' : 'hidden';
          if (at) {
            moveLabel(d.text, ...at);
            if (!height && (at[0] !== x || at[1] !== y)) path += `M${x},${y}L${at[0]},${at[1]}`;
          }
        }
        d.path!.setAttribute('d', path);
      } else {
        const [x, y] = scr(it.at);
        put(d.text, x, y);
      }
    }
  });

  // ---------- 和实拍照片对照 ----------
  const PHOTO_POSES = cfg.photoPoses;
  const overlay = $<HTMLImageElement>('#overlay');
  const credit = $('#overlay-credit');
  const photoCtl = $('.nc-photo-ctl');
  const photoOp = $<HTMLInputElement>('#photo-op');
  markToolTitle(photoCtl.closest('section')!.querySelector('h3')!, 'photo');
  const wrap = wrapEl;
  const BASE_FOV = camera.fov;
  let photoOn: string | null = null;
  const photoOf = (id: string) => photosOf(MODEL.unitId).find((x) => x.file.endsWith(`/${id}.jpg`))!;
  function placeForPhoto() {
    if (!photoOn) return;
    const q = PHOTO_POSES[photoOn].q;
    // 照片按原宽高比缩放到画布里（上下或左右留边），相机视角相应放大，让两者重合
    const ph = photoOf(photoOn);
    const aspect = ph.w && ph.h ? ph.w / ph.h : 4 / 3;
    const cw = wrap.clientWidth;
    const ch = wrap.clientHeight;
    const boxH = Math.min(ch, cw / aspect);
    camera.fov = (Math.atan((Math.tan((q[5] * Math.PI) / 360) * ch) / boxH) * 360) / Math.PI;
    camera.updateProjectionMatrix();
    // 第 8 个数：照片的上下平移（照片高度的一半为 1）。拍摄时用了移轴，或后期做过竖线校正的照片，
    // 竖线是平行的、画面却不是对着水平线居中，相当于镜头上下错开了一段
    if (q[7]) {
      camera.projectionMatrix.elements[9] = -q[7] * (boxH / ch);
    }
    // 第 7 个数：相机侧倾。OrbitControls 每次更新都把相机摆正，侧倾只能放进投影矩阵
    if (q[6]) camera.projectionMatrix.multiply(new THREE.Matrix4().makeRotationZ(-q[6]));
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.position.set(q[0], q[1], q[2]);
    const fwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(q[4], q[3], 0, 'YXZ'));
    controls.target.copy(camera.position).addScaledVector(fwd, 10);
    controls.update();
    camera.up.set(0, 1, 0);
  }
  // 照片先放中图（几十 KB），大图到了再换；都没到之前左边盖住、写明在读，不让模型顶着“实拍”两个字露出来
  const photoUrl = (id: string, mid: boolean) => `${import.meta.env.BASE_URL}photos/${mid ? photoOf(id).file.replace(/\.jpg$/, '-m.jpg') : photoOf(id).file}`;
  const fetched = new Map<string, Promise<string>>();
  function fetchPhoto(id: string, mid: boolean) {
    const url = photoUrl(id, mid);
    let job = fetched.get(url);
    if (!job) {
      const img = new Image();
      img.src = url;
      job = img.decode().then(() => url);
      // 没读出来的不记着，下次再试
      job.catch(() => fetched.delete(url));
      fetched.set(url, job);
    }
    return job;
  }
  let loading = 0;
  function loadPhoto(id: string) {
    const turn = ++loading;
    let sharp = false;
    const show = (url: string) => {
      if (turn !== loading) return;
      overlay.src = url;
      photoWait.hidden = true;
    };
    overlay.removeAttribute('src');
    photoWait.textContent = '照片读取中…';
    photoWait.hidden = false;
    const mid = fetchPhoto(id, true).then((url) => !sharp && show(url));
    // 大图等中图下完再开始，不抢网速
    const big = mid.catch(() => {}).then(() => fetchPhoto(id, false)).then((url) => {
      sharp = true;
      show(url);
    });
    void Promise.allSettled([mid, big]).then((r) => {
      if (turn !== loading) return;
      if (r.every((x) => x.status === 'rejected')) photoWait.textContent = BARE ? '照片没读出来，刷新页面再试试' : '照片没读出来，退出后再点一次试试';
      // 别的几张先把中图下好，换照片不用等
      else if (!BARE) for (const o of Object.keys(PHOTO_POSES)) fetchPhoto(o, true).catch(() => {});
    });
  }
  /** 比之前先复原：单独看着的一层、点中的构件、藏起来的层、依据颜色，都会让模型和照片没法比 */
  function clearForPhoto() {
    if (focus) {
      if (!photoOn && !cut?.axis) before = { ...focus.back };
      endFocus(false);
    }
    if (pinnedLayer) pinLayer(null);
    if (current) showPart(null, null);
    for (const l of LAYERS) if (!model.layers[l].visible) setLayerVisible(l, true);
    if (document.body.classList.contains('by-basis')) document.querySelector<HTMLButtonElement>('[data-color="material"]')?.click();
  }
  function setPhoto(id: string | null) {
    if (id) endReader();
    if (id) rememberView();
    if (id && !BARE) clearForPhoto();
    if (id && !photoOn) freeTouch = canvas.style.touchAction;
    photoOn = id;
    wrap.classList.toggle('photo-on', !!id);
    // 镜头锁在拍照的位置，一转就对不上了；手指上下划留给页面翻页。拖动的余势也停下
    if (id || !controls.enabled) canvas.style.touchAction = id ? 'pan-y' : freeTouch;
    controls.enabled = controls.enableDamping = !id;
    if (id) controls.update();
    layRail(!!id);
    if (apartBar) apartBar.hidden = !!id;
    if (id) apart?.begin(false);
    overlay.hidden = credit.hidden = photoCtl.hidden = !id;
    if (!id) setSplit(false);
    else if (!BARE) setSplit(wantSplit);
    photoBar?.set(id, id ? (PHOTO_POSES[id].say ?? '') : '', id ? PHOTO_POSES[id].note : '');
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-photo]')) b.setAttribute('aria-pressed', String(b.dataset.photo === id));
    updateExits();
    if (!id) {
      loading++;
      camera.fov = BASE_FOV;
      camera.updateProjectionMatrix();
      return;
    }
    flight = null;
    if (cut?.axis) setCut(null, cutK);
    const p = photoOf(id);
    loadPhoto(id);
    overlay.style.opacity = split ? '1' : photoOp.value;
    credit.innerHTML = `照片：${esc(p.caption)}${p.date ? `（${p.date}）` : ''} · ${esc(p.author)} · ${esc(p.license)}${sourceLink(p)}`;
    if (!photoBar) $('#photo-note').textContent = PHOTO_POSES[id].note;
    // 拆开的、藏起来的层先复原，才好对照
    setExplodeTarget(0, true);
    placeForPhoto();
  }
  /**
   * 读者点了退出：照片的机位多半贴着檐下，视野收回来就只剩一面墙，所以镜头退回对照之前的地方。
   * 开导览、剖切也会收起照片，那些自己管镜头，不走这里
   */
  function leavePhoto() {
    const { fov } = camera;
    setPhoto(null);
    // 从照片的视野开始收，不先跳一下
    camera.fov = fov;
    camera.updateProjectionMatrix();
    goBack();
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-photo]')) {
    b.addEventListener('click', () => (photoOn === b.dataset.photo ? leavePhoto() : setPhoto(b.dataset.photo!)));
  }
  photoOp.addEventListener('input', () => {
    if (!split) overlay.style.opacity = photoOp.value;
    $('#photo-op-out').textContent = `${Math.round(Number(photoOp.value) * 100)}%`;
  });
  new ResizeObserver(placeForPhoto).observe(wrap);

  // ---------- 左右拖着比（2026-12-14，外部评估 11.1） ----------
  // 照片和模型同一机位，一条竖线左边是照片、右边是模型，拖线比较。对照时不能转动镜头（一转就对不上了）。
  // 模型页在“和照片对照”里切换“叠合 / 左右拖”；建筑页嵌 ?bare&photo=照片号，或发 { cmd: 'photo', id, split }
  let split = false;
  /** 完整页面用哪种方式比，默认左右拖；换照片时不变 */
  let wantSplit = true;
  let freeTouch = '';
  let splitX = 0.5;
  const splitEl = document.createElement('div');
  splitEl.className = 'nc-split';
  splitEl.hidden = true;
  splitEl.tabIndex = 0;
  splitEl.setAttribute('role', 'slider');
  splitEl.setAttribute('aria-label', '左右拖动，比较实拍照片和模型');
  splitEl.setAttribute('aria-valuemin', '0');
  splitEl.setAttribute('aria-valuemax', '100');
  splitEl.innerHTML = '<span class="nc-split-tag l">实拍</span><span class="nc-split-tag r">模型</span><span class="nc-split-line"><span class="nc-split-knob" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/></svg></span></span>';
  const photoWait = document.createElement('p');
  photoWait.className = 'nc-photo-wait';
  photoWait.setAttribute('role', 'status');
  photoWait.hidden = true;
  splitEl.prepend(photoWait);
  wrap.append(splitEl);
  function setSplitX(x: number) {
    splitX = THREE.MathUtils.clamp(x, 0, 1);
    overlay.style.clipPath = `inset(0 ${((1 - splitX) * 100).toFixed(2)}% 0 0)`;
    splitEl.style.setProperty('--x', `${(splitX * 100).toFixed(2)}%`);
    splitEl.setAttribute('aria-valuenow', String(Math.round(splitX * 100)));
    splitEl.setAttribute('aria-valuetext', `照片占左边 ${Math.round(splitX * 100)}%`);
  }
  function setSplit(on: boolean) {
    if (on === split) return;
    split = on;
    splitEl.hidden = !on;
    wrap.classList.toggle('photo-split', on);
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-photo-mode]')) b.setAttribute('aria-pressed', String((b.dataset.photoMode === 'split') === on));
    photoOp.closest('.nc-photo-ctl')?.classList.toggle('is-split', on);
    if (on) {
      overlay.style.opacity = '1';
      setSplitX(splitX);
    } else {
      overlay.style.clipPath = '';
      overlay.style.opacity = photoOp.value;
    }
  }
  // 按住竖线附近就拖；画面别处按住一挪也开始拖，线跟到手指下。不挪、只点一下：认出点到的构件（照片局部进到结构，2026-12-14）
  splitEl.addEventListener('pointerdown', (e) => {
    splitEl.setPointerCapture(e.pointerId);
    const r = wrap.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    let dragging = Math.abs(e.clientX - (r.left + splitX * r.width)) < 22;
    const move = (ev: PointerEvent) => {
      // 上下划是在翻页，不动竖线
      const dx = Math.abs(ev.clientX - sx);
      if (!dragging && dx > 5 && dx > Math.abs(ev.clientY - sy)) dragging = true;
      if (dragging) setSplitX((ev.clientX - r.left) / r.width);
    };
    const up = (ev: PointerEvent) => {
      if (!dragging && ev.type === 'pointerup' && Math.abs(ev.clientY - sy) <= 5) pickAt(ev.clientX, ev.clientY);
      splitEl.removeEventListener('pointermove', move);
      splitEl.removeEventListener('pointerup', up);
      splitEl.removeEventListener('pointercancel', up);
    };
    splitEl.addEventListener('pointermove', move);
    splitEl.addEventListener('pointerup', up);
    splitEl.addEventListener('pointercancel', up);
  });
  splitEl.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.2 : 0.05;
    const to = { ArrowLeft: splitX - step, ArrowRight: splitX + step, Home: 0, End: 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setSplitX(to);
  });
  // 模型页面板：叠合、左右拖两种对照方式
  photoCtl.insertAdjacentHTML('afterbegin', '<div class="nc-seg nc-photo-mode" role="group" aria-label="对照方式"><button type="button" data-photo-mode="split" aria-pressed="false">左右拖着比</button><button type="button" data-photo-mode="fade" aria-pressed="true">叠在一起</button></div>');
  for (const b of photoCtl.querySelectorAll<HTMLButtonElement>('[data-photo-mode]')) {
    b.addEventListener('click', () => setSplit((wantSplit = b.dataset.photoMode === 'split')));
  }

  const shots = [...document.querySelectorAll<HTMLButtonElement>('.nc-panel [data-photo]')].map((b) => ({ id: b.dataset.photo!, name: b.textContent!.trim() }));
  const photoSec = photoCtl.closest<HTMLElement>('section');
  const photoBar = side && shots.length ? createPhotoBar({ wrap, gos: side.gos, shots, ctl: photoCtl, pick: (id) => setPhoto(id), leave: leavePhoto, soon: (id) => void fetchPhoto(id, true).then(() => fetchPhoto(id, false)).catch(() => {}) }) : null;
  // 嵌入页（?embed）没有说明卡，面板里写一句点构件看什么
  if (!side && !MINI && !BARE) renderPart(null, null);
  // 说明写在画面上了，面板里不再写一遍
  if (photoBar) $('#photo-note').remove();

  // ---------- 面板分常用、专业两层（2026-12-14，外部评估 6.4） ----------
  // 常用：拆开、分层（木塔还有倾斜）、点构件的说明；剖切、光线、看依据、照片对照收进“更多工具”，
  // 这次会话里展开过就一直展开（sessionStorage）。陈列模式、网址带 ?photo 时直接展开
  if (!MINI && !BARE) {
    const tools = [
      document.querySelector<HTMLElement>('[data-tool="cut"]'),
      document.querySelector<HTMLElement>('[data-tool="light"]'),
      document.querySelector<HTMLElement>('[data-tool="quality"]'),
      colorSec,
      photoSec,
    ].filter((x): x is HTMLElement => !!x);
    const names = tools.map((s) => s.querySelector('h3')?.textContent?.trim().replace('和实拍照片对照', '照片对照').replace('颜色', '看依据') ?? '');
    const pro = document.createElement('details');
    pro.className = 'nc-pro';
    pro.innerHTML = `<summary><span class="nc-pro-title">更多工具</span><small>${esc(names.join(' · '))}</small></summary>`;
    $('.nc-panel .sources').before(pro);
    pro.before(info);
    pro.append(...tools);
    side?.attachInfo(info, () => showPart(null, null));
    const KEY = 'guanjin-model-pro';
    pro.open = sessionStorage.getItem(KEY) === '1' || MUSEUM || query.has('photo');
    pro.addEventListener('toggle', () => sessionStorage.setItem(KEY, pro.open ? '1' : '0'));
  }

  // 每种状态在画面上有一个明确的“退出”：剖开了、在和照片对照、在看依据颜色（单独看一层的“回到整座”、导览的退出另有）
  function updateExits() {
    const box = document.querySelector<HTMLElement>('.nc-exits');
    if (!box) return;
    syncLight();
    const items: [string, () => void][] = [];
    if (cut?.axis) items.push([`正在${{ x: '横剖', z: '纵剖', y: '平剖' }[cut.axis]} · 退出`, leaveCut]);
    if (photoOn) items.push(['正在和照片对照 · 退出', leavePhoto]);
    if (document.body.classList.contains('by-basis')) items.push(['正在看依据颜色 · 换回材质', () => document.querySelector<HTMLButtonElement>('[data-color="material"]')?.click()]);
    box.replaceChildren(...items.map(([label, act]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nc-focus-pill nc-exit';
      b.textContent = label;
      b.addEventListener('click', act);
      return b;
    }));
  }
  if (!MINI && !BARE) {
    const box = document.createElement('div');
    box.className = 'nc-exits';
    wrap.append(box);
  }

  // ---------- 导览和嵌入页共用的高亮、取景 ----------
  function lightLayer(layer: Layer | null) {
    spot.set(layer ? (m) => (MODEL.parts[m.userData.part]?.layer === layer ? 1 : 0) : null);
  }
  let fitTimer = 0;
  function fitPose(p: THREE.Vector3, t: THREE.Vector3, fov: number): Pose {
    const sphere = new THREE.Box3().setFromObject(model.group).getBoundingSphere(new THREE.Sphere());
    const vf = (fov * Math.PI) / 360;
    const half = Math.min(vf, Math.atan(Math.tan(vf) * camera.aspect));
    const need = (sphere.radius / Math.sin(half)) * 0.92;
    const dir = p.clone().sub(t);
    if (dir.length() >= need) return { p, t, fov };
    const center = t.clone().lerp(sphere.center, 0.6);
    return { p: center.clone().add(dir.setLength(need)), t: center, fov };
  }
  function fitAll() {
    const { p, t } = fitPose(camera.position, controls.target, camera.fov);
    if (p !== camera.position) flyTo(p, t, camera.fov);
  }
  function goToTourView(view: View, split: number) {
    if ((apart && OUTDOOR.includes(view)) || (split === 0 && (camera.aspect >= 1 || view === 'inside' || view === 'eave'))) {
      goTo(view);
      return;
    }
    const shot = pose(view);
    const fov = shot.fov ?? 32;
    // 按拆开到位后的大小取景，取完复原，画面里的拆开仍逐层进行。
    model.explode(split);
    const { p, t } = fitPose(shot.p, shot.t, fov);
    model.explode(exNow);
    flyTo(p, t, fov);
  }

  // ---------- 带我看一遍 ----------
  let beforeTourExplode = 0;
  let beforeTourView: { lastView: View | null; userMoved: boolean } | null = null;
  let miniIdle = 0;
  const views = $('.nc-views');
  const tour = createTour({
    views,
    stage: wrapEl,
    table: MODEL,
    stops: cfg.tour,
    parts: cfg.tourParts,
    names: apart?.stack.map((u) => u.name),
    showButton: !MINI && !BARE,
    onStart() {
      endReader();
      touring = true;
      previewedLayer = null;
      rememberView();
      beforeTourView = { lastView, userMoved };
      beforeTourExplode = ramp?.to ?? exTo;
      apart?.begin(false);
      clearTimeout(fitTimer);
      if (cut?.axis) setCut(null, cutK);
      if (photoOn) setPhoto(null);
      // 导览讲的是木头和瓦，字幕又占着图例的地方：先换回材质
      if (document.body.classList.contains('by-basis')) document.querySelector<HTMLButtonElement>('[data-color="material"]')?.click();
      for (const l of LAYERS) model.layers[l].visible = true;
      if (MINI) kickMini(0);
    },
    onStep(stop, part) {
      // 斗拱、梁架里构件多，只亮正在讲的那一种，才认得出是哪根
      if (part && (stop.layer === '铺作' || stop.layer === '梁架')) lightPart(part, null);
      else lightLayer(stop.layer ?? null);
      if (!MINI && !BARE) renderPart(part, null, true);
      setExplodeTarget(stop.explode ?? 0);
      goToTourView(stop.view, exTo);
    },
    onStop(finished, back) {
      touring = false;
      flight = null;
      apart?.begin(false);
      restoreHighlight();
      if (finished) {
        endFocus(false);
        for (const l of LAYERS) setLayerVisible(l, true);
        setExplodeTarget(0);
        goToTourView('front', 0);
      } else {
        restoreLayers();
        if (focus) for (const l of LAYERS) model.layers[l].visible = l === focus.layer;
        // 导览前是拆开的：恢复时镜头也跟着退，屋顶不顶出画面
        if (!back && apart && beforeTourExplode > exNow) apart.begin(apart.whole());
        setExplodeTarget(beforeTourExplode, true);
        if (back && beforeTourView) {
          ({ lastView, userMoved } = beforeTourView);
          goBack();
        }
        model.group.updateMatrixWorld(true);
      }
      if (!MINI && !BARE) renderPart(current, currentCol);
      if (MINI) kickMini(1600);
    },
    settled: () => !flight && exNow === exTo,
  });
  if (!MINI && !BARE) {
    const canHover = matchMedia('(hover: hover)');
    let hovered: Layer | null = null;
    let focused: Layer | null = null;
    for (const [layer, button] of layerButtons) {
      button.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse' || !canHover.matches) return;
        hovered = layer;
        previewLayer(layer);
      });
      button.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'mouse' || hovered !== layer) return;
        hovered = null;
        previewLayer(focused && layerButtons.get(focused)!.matches(':focus-visible') ? focused : null);
      });
      button.addEventListener('focus', () => {
        if (!button.matches(':focus-visible')) return;
        focused = layer;
        previewLayer(layer);
      });
      button.addEventListener('blur', () => {
        focused = null;
        previewLayer(hovered);
      });
      // 再次显示时，鼠标或键盘焦点可能还停在原按钮上。
      button.addEventListener('click', () => {
        if (hovered === layer || button.matches(':focus-visible')) previewLayer(layer);
      });
    }
  }
  if (apart) {
    // 层名：拆到两三成才淡入；剖开、照片对照、单独看一层时不标
    const fade = THREE.MathUtils.smoothstep;
    stage.beforeRender.push(() => {
      const on = !cut?.axis && !photoOn && !focus ? fade(exNow, 0.12, 0.4) : 0;
      apart.placeNames((i) => (entering && !entering.done ? entering.nameAlpha(apart.stack[i]) : on));
    });
  }
  // 完整殿堂页按模型自身的层序拆读。塔身的分段和普通殿堂的构件层并不一一对应。
  const readLayers = apart?.stack.flatMap(u => u.layer ? [u.layer] : []).reverse() ?? [];
  function markName(layer: Layer | null) {
    for (const n of wrapEl.querySelectorAll('.nc-names span')) n.classList.toggle('lg-on', n.textContent === layer);
  }
  function endReader() {
    if (!reader?.active) return;
    reader.sync(null);
    markName(null);
    if (autoTag) setTags([]);
    if (pinnedLayer) pinLayer(null);
    showState();
  }
  function guideStep(layer: Layer | null, goal: number) {
    tour.stop();
    entering?.finish();
    if (photoOn) leavePhoto();
    leaveCutFirst();
    const wasFocused = !!focus;
    if (focus) endFocus(false);
    if (!layer) endReader();
    if (current) {
      pinnedLayer = layer;
      showPart(null, null);
    }
    if (layer) {
      if (pinnedLayer === layer) pinnedLayer = null;
      pinLayer(layer);
    }
    markName(layer);
    syncDraw();
    armApart();
    if (STILL) setExplodeTarget(goal);
    else {
      ramp = { from: exNow, to: goal, start: performance.now(), duration: layer ? 520 : 720 };
      aimExplode(exNow, false);
    }
    if (!layer || wasFocused || !lastView || !OUTDOOR.includes(lastView) || userMoved) goTo('corner');
    else reaim();
  }
  if (side && apart && !MINI && !BARE && !query.has('embed') && readLayers.length > 1) {
    reader = layerGuide(layerSection, readLayers, MODEL, new Set(model.meshes.map(m => m.userData.part)), guideStep, part => {
      if (focus) endFocus(true);
      pin = null;
      pickX = null;
      const key = current === part ? null : part;
      if (!key) pinnedLayer = MODEL.parts[part].layer;
      showPart(key, null);
      if (key) tagPart(key);
      else previewLayer(null);
      syncDraw();
    });
  }
  stage.beforeRender.push(tour.tick);
  canvas.addEventListener('pointerdown', () => tour.stop(), { capture: true });
  canvas.addEventListener('wheel', () => tour.stop(), { capture: true, passive: true });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && tour.active) {
      e.preventDefault();
      tour.stop(false, true);
    }
  });
  views.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-view]')) tour.stop();
  }, true);
  $('.nc-panel').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) tour.stop();
  }, true);

  // 画框在视口里仍可能被轴线图、实拍或两寺对照完整遮住。
  let guideCovered = false;
  let frameInView = true;
  // 静止的柱网保留真实画布，切入这一节不重启 WebGL。首次点柱、拖动、缩放等再开始画。
  let parked = false;
  if (LAYERMAP && cfg.name === 'shanhuadian') {
    const wake = () => {
      if (!parked) return;
      parked = false;
      if (frameInView && !guideCovered) stage.setRunning(true);
    };
    wrapEl.addEventListener('pointerdown', wake, true);
    wrapEl.addEventListener('click', wake, true);
    wrapEl.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) wake(); }, { passive: true, capture: true });
    window.addEventListener('resize', wake);
    canvas.addEventListener('webglcontextrestored', wake);
  }
  // 同一座殿的五个停靠点。复用原始取景函数，只在首次遇到该机位或画幅改变时量取。
  type ReadingShot = { step?: number; layer?: Layer; part?: string; view?: View; hide?: Layer[]; jumps?: boolean; cut?: { k: number } };
  type Stop = Required<Pick<Pose, 'p' | 't' | 'fov'>>;
  const stops = new Map<string, Stop>();
  const fadeLayer = fgReader && !tower ? fadeReadingLayers(model, scene) : null;
  let firstScene = true;
  let lineReset = 0;
  if (fgReader) {
    window.addEventListener('resize', () => stops.clear());
    wrapEl.classList.add('fg-continuous');
    if (ncReading) wrapEl.classList.add('nc-continuous');
  }
  // 横剖只保留远侧一榀。按实际构件取景，避免月台和基座把梁架挤成一条细线。
  function beamPose(part: string): Stop | undefined {
    const wide = part === 'sichuanfu';
    if (!wide && part !== 'pingliang' && part !== 'chashou') return;
    const mesh = model.meshes.find(m => m.userData.part === part);
    if (!mesh) return;
    const bounds = new THREE.Box3().setFromObject(mesh);
    const t = bounds.getCenter(new THREE.Vector3());
    t.x = bounds.min.x;
    const breadth = bounds.max.z - bounds.min.z;
    const fov = 30;
    const height = Math.max(breadth / ((wide ? .70 : .60) * camera.aspect), breadth * (wide ? .56 : .85));
    // 短屏的视角条占用更多高度，梁端和脊槫留在视角条下方。
    const room = canvas.clientHeight - stage.inset.bottom - stage.inset.top;
    // 相机与目标一起上移，构件在画面中下移，为视角条留出约半行高度。
    const offset = stage.inset.bottom ? Math.min(.15, 26 / Math.max(1, room)) : wide ? .057 : .035;
    t.y += height * offset;
    const p = t.clone();
    p.x += height / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
    return { p, t, fov };
  }
  function stopFor(sc: ReadingShot): Stop | undefined {
    const key = JSON.stringify([sc.view, sc.hide, sc.jumps, sc.step, sc.cut, sc.part, camera.aspect, stage.inset.left, stage.inset.bottom]);
    const known = stops.get(key);
    if (known) return known;
    let shot: Stop;
    const beam = ncReading && sc.cut && sc.part ? beamPose(sc.part) : undefined;
    if (beam) shot = beam;
    else if (sc.jumps && cfg.jumpsPose) {
      const j = cfg.jumpsPose();
      shot = { ...j, fov: j.fov ?? pose('corner').fov ?? 32 };
      // 跟着每一跳的实际出头方向移动，保留柱头作参照。窄屏给引线和说明让位。
      const step = sc.step ?? 1;
      const seq = cfg.jumps;
      if (step > 1 && seq?.[step - 1]) {
        const k = (step - 1) / (seq.length - 1);
        const tight = canvas.clientWidth - stage.inset.left < 495;
        const shift = seq[step - 1].at.clone().sub(seq[0].at).multiplyScalar(tight ? .46 : .36);
        shot.t.add(shift);
        shot.p.add(shift).lerp(shot.t, k * (tight ? .045 : .085));
      }
    } else if (sc.cut) {
      cut ??= makeCut();
      cut.prepareBounds();
      shot = cut.pose('x', cutRoom());
      const r = shot.p.x - shot.t.x;
      shot.t.x = cut.coordinate('x', sc.cut.k);
      shot.p.x = shot.t.x + r;
    } else if (sc.view === 'top' || sc.view === 'corner' || (ncReading && sc.view === 'front')) {
      const { p, t, fov = 32 } = pose(sc.view);
      const visible = LAYERS.map((l) => model.layers[l].visible);
      try {
        for (const l of LAYERS) model.layers[l].visible = !sc.hide?.includes(l);
        shot = { ...framed(p, t, fov, sc.view !== 'top'), fov };
      } finally {
        LAYERS.forEach((l, i) => {
          model.layers[l].visible = visible[i];
        });
      }
    } else return;
    if (stops.size >= 16) stops.clear();
    stops.set(key, shot);
    return shot;
  }
  // 由柱头出跳退到梁架时，先把横剖转正，从前檐四椽栿的梁头过渡到整榀梁架。
  // 方向和停留都取自近景到远景的同一进度，倒滚或在两张卡之间点按时走同一条路。
  let beamEnd: THREE.Vector3 | undefined;
  function readingSection(a: THREE.Spherical, b: THREE.Spherical, t0: THREE.Vector3, t1: THREE.Vector3, f0: number, f1: number, k: number) {
    if (!ncReading || !cfg.jumps?.length) return sectionPose(a,b,t0,t1,f0,f1,k);
    if (!beamEnd) {
      const beam = model.meshes.find(m => m.userData.part === 'sichuanfu');
      if (!beam) return sectionPose(a,b,t0,t1,f0,f1,k);
      const bounds = new THREE.Box3().setFromObject(beam);
      beamEnd = bounds.getCenter(new THREE.Vector3());
      // 左右两根梁合并成一张网格，用正在数的柱头确定横向位置。
      beamEnd.x = cfg.jumps[0].at.x;
      beamEnd.z = bounds.max.z;
    }
    const outward = f0 < f1;
    const u = outward ? k : 1 - k;
    const weight = THREE.MathUtils.smoothstep(Math.abs(f1 - f0), 4, 24);
    const pull = u + weight * .078 * Math.sin(2 * Math.PI * u);
    const shot = sectionPose(a,b,t0,t1,f0,f1,outward ? pull : 1 - pull);
    const delta = new THREE.Spherical().setFromVector3(shot.p.sub(shot.t));
    const reach = weight * Math.sin(Math.PI * u) ** 2;
    shot.t.lerp(beamEnd, reach * .78);
    delta.theta += (Math.PI / 2 - delta.theta) * reach;
    delta.phi += (Math.PI / 2 - delta.phi) * reach * .65;
    shot.p.setFromSpherical(delta).add(shot.t);
    return shot;
  }
  // 唐殿导读中几何、聚光与剖切共用同一滚动进度。切到手动视角或点选时仍可使用原来的缓动。
  const readingSun = fadeLayer && scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight && o.castShadow);
  const shadowStrength = readingSun?.shadow.intensity ?? 1;
  function readLayersAt(alpha: (layer: Layer) => number) {
    let partial = 0;
    for (const layer of LAYERS) {
      const value = alpha(layer);
      const visible = value > 0;
      fadeLayer?.(layer, visible, value);
      if (model.layers[layer].visible !== visible) setLayerVisible(layer, visible);
      if (layer === '屋面') model.layers[layer].userData.aoReveal = value;
      partial = Math.max(partial, 4 * value * (1 - value));
    }
    if (readingSun) readingSun.shadow.intensity = shadowStrength * (1 - .88 * partial);
    firstScene = false;
  }
  const lit = (s: ReadingShot) => !!(s.jumps || s.layer || s.part);
  function lightReading(a: ReadingShot, b: ReadingShot, w: number) {
    const k = a.step || b.step || (jumpLabel?.active() ? index : lastJump?.k ?? 1);
    const step = a.step && b.step ? THREE.MathUtils.lerp(a.step, b.step, w) : k;
    const level = (s: ReadingShot, m: THREE.Object3D) => {
      const { part, jump } = m.userData;
      if (s.jumps) {
        const at = s.step || k;
        return !jump || jump > at ? 0 : jump === at ? 1 : .5;
      }
      if (s.part) return Number(s.part === part);
      return Number(!s.layer || MODEL.parts[part]?.layer === s.layer);
    };
    const strength = THREE.MathUtils.lerp(+lit(a), +lit(b), w);
    spot.set(strength ? m => THREE.MathUtils.lerp(level(a,m), level(b,m), w) : null,
      a.jumps || b.jumps ? step : 0, strength, a.jumps ? 1-w : b.jumps ? w : 0);
    spot.tick(true);
  }
  function followReading(a: ReadingShot, b: ReadingShot, w: number) {
    if (a.jumps && a.step && cfg.jumps?.[a.step - 1] && (index !== a.step || (playing && w > 0))) {
      index = a.step;
      playing = false;
      showJump();
    }
    const start = stopFor(a), end = stopFor(b);
    if (!start || !end) return;
    const { lerp, smoothstep } = THREE.MathUtils;
    const from = new THREE.Spherical().setFromVector3(start.p.clone().sub(start.t));
    const to = new THREE.Spherical().setFromVector3(end.p.clone().sub(end.t));
    controls.maxDistance = Math.max(controls.maxDistance, from.radius * 1.02, to.radius * 1.02);
    const section = a.cut && b.cut && !!a.jumps !== !!b.jumps;
    const shot = (section ? readingSection : sectionPose)(from, to, start.t, end.t, start.fov, end.fov, w);
    // 从殿外沿横向剖到目标柱头。两端的剖面取自各自的讲解，不在卡片分界硬切。
    const plane = lerp(a.cut?.k ?? 1, b.cut?.k ?? 1, w);
    if (plane < 1) {
      cut ??= makeCut();
      cut.set('x', cutK = plane);
    } else if (cut?.axis) cut.set(null, 1);
    cutAt = null;
    lastView = w || a.cut ? null : a.view ?? null;
    userMoved = false;
    // 由下到上合拢，反向先揭瓦再见梁，避免全殿同时半透明。
    readLayersAt(layer => {
      const reveal = lerp(Number(!a.hide?.includes(layer)), Number(!b.hide?.includes(layer)), w);
      const order = LAYERS.indexOf(layer) / (LAYERS.length - 1);
      return smoothstep(reveal, .04 + .42 * order, .54 + .42 * order);
    });
    lightReading(a, b, w);
    placeCamera(shot.p, shot.t, shot.fov);
    const withinBeams = ncReading && a.part && b.part && a.cut && b.cut;
    const lineAlpha = a.jumps && b.jumps ? 1 : withinBeams ? 1 - smoothstep(w, .24, .48)
      : 1 - smoothstep(w, .09, section ? (a.jumps ? .34 : .22) : .45);
    clearTimeout(lineReset);
    wrapEl.style.setProperty('--fg-lines', String(lineAlpha));
  }
  // 从西北角抬高，绕至正面时见梁架，再接原有的俯瞰机位。
  // 滚动直接取景，原地点击入口按钮时从当前相机续走。
  const entryLayers = [
    ['屋面', .22], ['椽', .25], ['槫', .32], ['梁架', .61], ['铺作', .65], ['额枋', .70],
  ] as const;
  const entryHidden = entryLayers.map(([layer]) => layer);
  function approachHall(k: number, now: boolean, ms = 176) {
    if (ncReading) return approachNanchan(k, now, ms);
    const start = stopFor({ view: 'corner' });
    const end = stopFor({ view: 'top', hide: entryHidden });
    if (!start || !end) return;
    const {lerp, smoothstep} = THREE.MathUtils;
    const a = new THREE.Spherical().setFromVector3(start.p.clone().sub(start.t));
    const b = new THREE.Spherical().setFromVector3(end.p.clone().sub(end.t));
    const u = smoothstep(k, 0, 1);
    // 屋脊尚未让开时保留全殿的距离，避开接近正面时两边的出檐。
    const dolly = smoothstep(k, .29, 1);
    const radius = lerp(a.radius, b.radius, dolly) * (1 + .057 * Math.sin(Math.PI * u));
    const t = start.t.clone().lerp(end.t, smoothstep(k, .12, .93));
    const p = new THREE.Vector3().setFromSphericalCoords(radius, lerp(a.phi, b.phi, u), lerp(a.theta, b.theta, u)).add(t);
    const fov = lerp(start.fov, end.fov, u);
    controls.maxDistance = Math.max(controls.maxDistance, radius * 1.02);
    clearTimeout(lineReset);
    wrapEl.style.setProperty('--fg-lines', String(smoothstep(k, .82, 1)));
    if (cut?.axis) cut.set(null, 1);
    readLayersAt(layer => {
      const step = entryLayers.find(([name]) => name === layer);
      return step ? 1 - smoothstep(k, step[1] - .07, step[1] + .09) : 1;
    });
    spot.set(null);
    spot.tick(true);
    lastView = k === 1 ? 'top' : null;
    userMoved = false;
    if (now) placeCamera(p, t, fov);
    else {
      flyTo(p, t, fov, true);
      if (flight) {
        flight.tracking = true;
        flight.ms = ms;
        flight.start -= 12;
      }
    }
  }
  // 南禅寺第一卡本就是横剖。先从正面看明间、次间，越过檐角再从近侧切入。
  // 前半段把同一个剖面留在殿外，免得来回滚动时反复编译剖切材质。
  let enteringNanchan = false;
  function approachNanchan(k: number, now: boolean, ms: number) {
    cut ??= makeCut();
    if (cut.axis !== 'x') cut.set('x', 1);
    readLayersAt(() => 1);
    enteringNanchan = k < 1;
    const front = stopFor({view: 'front'});
    const corner = stopFor({view: 'corner'});
    const section = stopFor({cut: {k: .5}});
    if (!front || !corner || !section) return;
    const {smoothstep, lerp} = THREE.MathUtils;
    const start = k < .5 ? front : corner;
    const end = k < .5 ? corner : section;
    const a = new THREE.Spherical().setFromVector3(start.p.clone().sub(start.t));
    const b = new THREE.Spherical().setFromVector3(end.p.clone().sub(end.t));
    const u = k < .5 ? k * 2 : k * 2 - 1;
    const orbit = k < .5 ? u*u*(2-u) : u*(1+u*(1-u));
    // 山面还在时按整座殿取景，剖面移向殿心后才压近到原来的横剖。
    const push = k < .5 ? smoothstep(u,0,.86) : smoothstep(u,.34,1);
    const radius = lerp(a.radius, b.radius, push);
    const t = start.t.clone().lerp(end.t, push);
    const fov = lerp(start.fov, end.fov, push);
    const p = new THREE.Vector3().setFromSphericalCoords(radius, lerp(a.phi,b.phi,smoothstep(u,0,1)), lerp(a.theta,b.theta,orbit)).add(t);
    controls.maxDistance = Math.max(controls.maxDistance, radius * 1.02);
    const plane = 1 - .5 * smoothstep(k,.57,.92);
    const light = k >= .83 ? '梁架' : null;
    if (highlightedLayer !== light) {
      highlightedLayer = light;
      syncDraw();
    }
    lightReading({}, {layer:'梁架'}, smoothstep(k, .72, .96));
    clearTimeout(lineReset);
    wrapEl.style.setProperty('--fg-lines', String(smoothstep(k,.88,.99)));
    lastView = null;
    userMoved = false;
    if (now) {
      cutK = plane;
      cut.set('x', plane);
      placeCamera(p, t, fov);
    } else {
      flyTo(p, t, fov, true);
      if (flight) {
        flight.sectionX = [cutK, plane];
        flight.tracking = true;
        flight.ms = ms;
        flight.start -= 12;
      }
    }
  }
  type TowerState = Parameters<NonNullable<typeof tower>['shot']>[0];
  const towerLimits = new THREE.Vector3();
  let towerState: TowerState | undefined;
  let towerAway = false;
  const towerBack = tower ? document.createElement('button') : null;
  if (towerBack) {
    towerBack.hidden = true;
    towerBack.className = 'mt-home';
    towerBack.textContent = '↩ 回导读';
    towerBack.onclick = () => {
      if (!towerState || !tower) return;
      tower.select(towerState);
      goTower(towerState);
      if (towerState.topic === 'bracing') tagPart('xiecheng');
    };
    wrapEl.append(towerBack);
  }
  let towerStop = '';
  let towerScrub = false;
  function goTower(a: TowerState, b?: TowerState, weight = 0, now = false, view?: View, ms?: number) {
    if (!tower) return;
    const close = view === 'inside' || view === 'eave';
    if (close) spot.set(null);
    else if (towerAway) {
      if (a.topic === 'stack') lightLayer('柱');
      else tower.select(a);
    }
    towerAway = !!view;
    if (towerBack) towerBack.hidden = !view;
    wrapEl.classList.toggle('mt-away', close);
    const first = !towerStop || !cut?.axis;
    if (first) setCut('z', .5);
    const start = tower.shot(close ? {outside:'1'} : a);
    // 塔内、檐下沿用原来的实景机位。正面、斜看、俯瞰围绕当前剖面旋转。
    if (view && close) Object.assign(start, pose(view));
    else if (view) {
      const detail = a.topic === 'bracing' || a.topic === 'columns';
      const delta = start.p.clone().sub(start.t);
      const radius = delta.length();
      if (view === 'top') delta.set(.22,detail ? 1.7 : .68,detail ? .42 : 1);
      else if (view === 'corner') delta.set(.8,detail ? .39 : -.08,1);
      else delta.set(0,detail ? .24 : 0,1);
      const back = view === 'top' ? (detail ? 1.2 : 1.12) : 1;
      start.p.copy(start.t).add(delta.setLength(radius * back));
    }
    const end = b ? tower.shot(b) : start;
    const from = new THREE.Spherical().setFromVector3(start.p.clone().sub(start.t));
    const to = new THREE.Spherical().setFromVector3(end.p.clone().sub(end.t));
    const goal = sectionPose(from,to,start.t,end.t,start.fov,end.fov,weight);
    const limits = start.limits.clone().lerp(end.limits,weight);
    if (b && a.topic === 'bracing' && b.topic === 'bracing') {
      // 先让相邻暗层进入剖面，再收起上一层。线性移动一条薄切片会在两层之间切空。
      const upper = THREE.MathUtils.smoothstep(weight, 0, .45);
      const lower = THREE.MathUtils.smoothstep(weight, .55, 1);
      limits.y = THREE.MathUtils.lerp(start.limits.y, end.limits.y, start.limits.y < end.limits.y ? upper : lower);
      limits.z = THREE.MathUtils.lerp(start.limits.z, end.limits.z, start.limits.z > end.limits.z ? upper : lower);
    } else if (b) {
      const slice = start.limits.z > end.limits.z ? THREE.MathUtils.smoothstep(weight,0,.60) : THREE.MathUtils.smoothstep(weight,.40,1);
      limits.z = THREE.MathUtils.lerp(start.limits.z,end.limits.z,slice);
    }
    const blend = tower.mix(close ? {} : a,b,weight);
    const immediate = STILL || first || now;
    clearTimeout(lineReset);
    lastView = null;
    userMoved = false;
    cutAt = null;
    if (immediate) {
      placeCamera(goal.p,goal.t,goal.fov);
      cut?.slice(towerLimits.copy(limits));
      blend(1);
      if (b) tower.light(a, b, weight);
    } else {
      flyTo(goal.p,goal.t,goal.fov,true);
      if (flight) {
        flight.slices = [towerLimits.clone(),limits];
        flight.blendTower = blend;
        flight.section = true;
        flight.tracking = !!b;
        flight.ms = ms ?? (b ? 174 : 850);
        if (b) flight.start -= 12;
      }
    }
    // 柱圈和斜撑的定位线必须落在所选构件上。只在两端显示，楼层文字则随同一纵剖连续移动。
    const sameSection = b?.topic === a.topic && (a.topic === 'levels' || (a.ring === b?.ring && a.brace === b?.brace));
    const opacity = !b ? Number(immediate) : sameSection ? 1 : 1 - THREE.MathUtils.smoothstep(weight, .1, .42);
    wrapEl.classList.toggle('mt-muted', opacity === 0 && !!b);
    wrapEl.style.setProperty('--fg-lines',String(opacity));
    if (!immediate && !b) lineReset = window.setTimeout(() => wrapEl.style.setProperty('--fg-lines','1'), ms ? ms * 0.75 : 600);
  }
  // 首次进入导读就快滚时，线稿读回和大贴图传入显卡都让当前镜头先走。
  // 用短期限，避免画布离开视口暂停渲染后，后台工作一直等不到结束。
  let guideBusyUntil = 0;
  if (fgReader) {
    stage.paceCutShadows(() => (!tower || !!flight?.slices || towerScrub) && outerScrolling());
    // 滚轮事件早于父页的滚动位置变化，先给新镜头留出时间。
    wrapEl.addEventListener('wheel', () => {
      guideBusyUntil = Math.max(guideBusyUntil, performance.now() + 300);
    }, { capture: true, passive: true });
  }
  // ---------- 外面的页面发来的指令（古建入门用） ----------
  // { cmd: 'tour', on } 开始或退出导览；其余指令先退出导览，再照常操作。
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || typeof e.data.cmd !== 'string') return;
    const d = e.data as { cmd: string; k?: number; layer?: Layer | null; part?: string | null; view?: View; now?: boolean; ms?: number; layers?: Layer[]; axis?: unknown; tilt?: unknown; on?: boolean; tags?: unknown; names?: unknown; id?: unknown; split?: boolean; left?: unknown; right?: unknown; top?: unknown; bottom?: unknown; badge?: unknown; corner?: unknown; near?: unknown };
    const guideMs = LAYERMAP && e.source === parent && typeof d.ms === 'number' && d.ms >= 50 && d.ms <= 600 ? d.ms : undefined;
    if (fgReader && ['fg-flow','fg-approach','tower-flow','tower-approach'].includes(d.cmd))
      guideBusyUntil = Math.max(guideBusyUntil, performance.now() + 200);
    if (guideMs) guideBusyUntil = Math.max(guideBusyUntil, performance.now() + guideMs + 100);
    // 从入口直接点到任意讲解时也要恢复引线，避免继承空置的入场画面。
    if (enteringNanchan && !directSection && e.source === parent && d.cmd === 'inset') {
      wrapEl.style.setProperty('--fg-lines', '1');
      enteringNanchan = false;
    }
    if (ncReading && !STILL && e.source === parent && d.cmd === 'nc-direct') {
      directSection = true;
      clearTimeout(lineReset);
      wrapEl.style.setProperty('--fg-lines', '0');
      lineReset = window.setTimeout(() => wrapEl.style.setProperty('--fg-lines', '1'), 760);
      return;
    }
    if (fgReader && (cfg.name === 'foguang' || ncReading) && e.source === parent && d.cmd === 'fg-approach') {
      if (typeof d.k === 'number' && d.k >= 0 && d.k <= 1) approachHall(d.k, !!d.now, guideMs);
      return;
    }
    if (fgReader && e.source === parent && d.cmd === 'fg-flow') {
      const { a, b, weight } = e.data;
      if (a && b && typeof weight === 'number' && weight >= 0 && weight <= 0.5) followReading(a, b, weight);
      return;
    }
    if (fadeLayer && e.source === parent && d.cmd === 'fg-release') {
      clearTimeout(lineReset);
      wrapEl.style.setProperty('--fg-lines', '1');
      return;
    }
    if (d.cmd === 'hall-blend' && LAYERMAP && e.source === parent) {
      wrapEl.classList.toggle('hy-crossing', !!d.on);
      return;
    }
    if (d.cmd === 'study-covered' && LAYERMAP && e.source === parent) {
      const wasPaused = guideCovered || parked;
      guideCovered = !!d.on;
      // 跨殿交接期间保留旧画布，先收起它的引线和控件。
      if (cfg.name === 'huayandian' || cfg.name === 'bojia') wrapEl.classList.toggle('hy-covered', guideCovered || !!e.data.hideLabels);
      parked = !guideCovered && e.data.park === true;
      const paused = guideCovered || parked;
      if (wasPaused !== paused) stage.setRunning(frameInView && !paused);
      if (parked || (guideCovered && e.data.prepare === true)) {
        spot.tick(true);
        stage.drawOnce();
      }
      return;
    }
    if (detailGuide && e.source === parent && d.cmd === 'jc-flow') {
      const {mode, next, weight} = e.data;
      const recede = cfg.name === 'shanhuadian' && next === 'recede';
      const approach = next === 'approach' && ((cfg.name === 'shengmudian' && mode === '') || ((cfg.name === 'huayandian' || cfg.name === 'shanhuadian' || cfg.name === 'sanqing' || cfg.name === 'jiwang') && mode === 'overview'));
      if (!STILL && typeof mode === 'string' && typeof next === 'string' && weight >= 0 && weight <= (recede || approach ? 1 : .5))
        detailGuide(mode, { next, weight, seat: e.data.seat, rows: e.data.rows, ms: guideMs, now: !!d.now });
      return;
    }
    if (d.cmd === 'study-detail' && e.source === parent && detailGuide) {
      const mode = typeof e.data.mode === 'string' ? e.data.mode : '';
      if (mode) {
        // 切殿时 iframe 会重新测量尺寸，不能让上次的通用视角覆盖导读取景。
        lastView = null;
        setTags([]);
        autoTag = null;
      }
      if (cfg.name !== 'shanhuadian') lastView = null;
      detailGuide(mode, {seat: e.data.seat, rows: e.data.rows, ms: guideMs, now: !!d.now});
      if (Number.isInteger(e.data.handoff) && LAYERMAP && (cfg.name === 'huayandian' || cfg.name === 'bojia')) {
        stage.drawOnce();
        tell('hall-painted', { handoff: e.data.handoff });
      }
      return;
    }
    if (tower && e.source === parent && !STILL && d.cmd === 'tower-approach' && typeof d.k === 'number') {
      const k = THREE.MathUtils.clamp(d.k,0,1);
      const all = { topic:'height' };
      const section = { topic:'intro' };
      const u = k < .5 ? k * 2 : k * 2 - 1;
      const w = THREE.MathUtils.smoothstep(u,0,1);
      goTower(k < .5 ? {topic:'foot'} : all, k < .5 ? all : section, w, !!d.now, undefined, guideMs);
      wrapEl.classList.toggle('mt-muted', k < .94);
      wrapEl.style.setProperty('--fg-lines',String(THREE.MathUtils.smoothstep(k,.9,1)));
      towerScrub = k < 1;
      return;
    }
    if (tower && e.source === parent && d.cmd === 'tower-study') {
      const s = e.data as TowerState;
      if (!s.hide && s.topic === towerState?.topic) s.hide = towerState?.hide;
      const stop = [s.topic,s.outside,s.brace,s.level,s.ring].join('/');
      towerState = s;
      tower.select(s);
      if (stop !== towerStop || d.now || towerScrub || e.data.restore || towerAway) {
        goTower(s, undefined, 0, !!d.now, undefined, guideMs);
        if (s.topic === 'bracing') tagPart('xiecheng');
      }
      towerStop = stop;
      towerScrub = false;
      return;
    }
    if (tower && e.source === parent && !STILL && d.cmd === 'tower-flow') {
      const {a,b,weight} = e.data;
      if (a && b && Number.isFinite(weight) && weight >= 0 && weight <= .5) {
        const stop = [a.topic,a.outside,a.brace,a.level,a.ring].join('/');
        const changed = towerStop !== stop;
        towerState = a;
        if (changed) tower.select(a);
        towerStop = stop;
        towerScrub = weight > 0;
        goTower(a, b, weight, !!d.now, undefined, guideMs);
        if (a.topic === 'bracing' && (changed || autoTag?.done)) tagPart('xiecheng');
      }
      return;
    }
    if (d.cmd === 'jump-control' && e.source === parent) {
      if (typeof d.k === 'number') jumpAction(String(d.k));
      else jumpAction(d.on ? 'resume' : 'pause');
      return;
    }
    if (d.cmd === 'tour') {
      if (d.on === true) tour.start();
      else if (d.on === false) tour.stop();
      return;
    }
    // 外面的页面来指挥了：出场还没放完就立刻搭完，免得和它抢镜头
    entering?.finish();
    if (['explode', 'layer', 'part', 'hide', 'cut', 'view', 'photo'].includes(d.cmd)) tour.stop();
    // { cmd: 'photo', id: '03', split: true } 摆到这张照片的机位、左右拖着比；id 为 null 收起
    if (d.cmd === 'photo') {
      const id = typeof d.id === 'string' && PHOTO_POSES[d.id] ? d.id : null;
      // 换照片：上一张上点的构件不再对得上，先清掉
      showPart(null, null);
      if (BARE) tell('model-part', { part: null, name: null, layer: null, desc: null });
      setPhoto(id);
      if (id) setSplit(d.split !== false);
      return;
    }
    if (d.cmd === 'explode') {
      setExplodeTarget(Math.min(1, Math.max(0, d.k ?? 0)));
      // 小窗里拆开后各层会顶出画面：停手后往后退，把整个模型框进来
      clearTimeout(fitTimer);
      if (Number(explode.value) > 0.02) {
        if (STILL) fitAll();
        else fitTimer = window.setTimeout(fitAll, 700);
      }
    } else if (d.cmd === 'layer') {
      previewedLayer = null;
      partHighlighted = false;
      highlightedLayer = d.layer && LAYERS.includes(d.layer) ? d.layer : null;
      lightLayer(highlightedLayer);
      setTags([]);
      syncDraw();
    } else if (d.cmd === 'part') {
      lightLayer(null);
      const part = d.part && MODEL.parts[d.part] ? d.part : null;
      highlightedLayer = null;
      showPart(part, null);
      // 讲一类构件时拉一条引线写名字；这一步自己指明了标哪几个的（tags 不空），后面换成那几个
      if (BARE && part) tagPart(part);
      else setTags([]);
      syncDraw();
      // 建筑页的滚动讲解要在画面上写出高亮的是什么
      if (BARE) tell('model-part', { part, name: part ? MODEL.parts[part].name : null, layer: part ? MODEL.parts[part].layer : null, desc: part ? MODEL.parts[part].desc : null, sound: part ? soundOf(MODEL.parts[part].name) : '' });
    } else if (d.cmd === 'hide') {
      // { cmd: 'hide', layers: [...] } 藏起这几层，其余都显示（建筑页滚动讲解：揭掉屋顶看梁架、柱网）
      const off = new Set(d.layers ?? []);
      if (focus) endFocus(false);
      for (const layer of LAYERS) {
        if (!firstScene) fadeLayer?.(layer, !off.has(layer));
        if (fgReader && model.layers[layer].visible === !off.has(layer)) continue;
        setLayerVisible(layer, !off.has(layer));
      }
      if (readingSun) readingSun.shadow.intensity = shadowStrength;
      if (fadeLayer) delete model.layers['屋面'].userData.aoReveal;
      firstScene = false;
    } else if (d.cmd === 'cut' && !MINI && (d.axis === null || readCutAxis(d.axis))) {
      const k = typeof d.k === 'number' && Number.isFinite(d.k) ? THREE.MathUtils.clamp(d.k, 0, 1) : cutK;
      setCut(d.axis, k, d.axis === 'y' && typeof d.tilt === 'number' && Number.isFinite(d.tilt) ? THREE.MathUtils.clamp(d.tilt, 0, 75) : 0);
    } else if (d.cmd === 'view' && d.view) {
      goTo(d.view, !d.now);
      // ms：绕着模型慢慢转过去（模型总页开场）
      if (flight && d.ms) {
        const f = flight as Flight;
        flyTo(f.p1, f.t1, f.f1, true);
        Object.assign(flight, { ms: d.ms });
      }
    }
    else if (d.cmd === 'inset') {
      // { cmd: 'inset', left, right, top, bottom, badge: [宽, 高] } 画面哪几边被外面的卡片压着（像素）：取景和画面上的控件都让开；
      // badge 是外面压在右上角的名字签，构件标签不摆到它底下；corner: [右, 上] 是陈列台左下角那几行字的右边和上边，取景时绕开
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
      const next = { left: n(d.left), right: n(d.right), top: n(d.top), bottom: n(d.bottom) };
      // 手机横过来的滚动讲解：底下的图注和链接占去四分之一屏，取景整个往上挪，不然上面白空一截、模型很小
      stage.setInset(LAYERMAP && !next.bottom && matchMedia(LYING).matches ? { ...next, bottom: 84 } : next);
      for (const [k, v] of Object.entries(next)) wrapEl.style.setProperty(`--in-${k}`, `${v}px`);
      if (Array.isArray(d.badge)) {
        badge[0] = n(d.badge[0]);
        badge[1] = n(d.badge[1]);
      }
      if (PLINTH) {
        corner = Array.isArray(d.corner) ? [n(d.corner[0]), n(d.corner[1])] : null;
        // 外面改了大小：读者没自己转过的，按新的空处重新取景
        if (lastView && !userMoved && !flight) goTo(lastView, false);
      }
    }
    else if (d.cmd === 'tags') {
      const list = Array.isArray(d.tags) ? d.tags : [];
      if (list.length || !autoTag) setTags(list, e.data.tagPlane);
    }
    else if (d.cmd === 'jumps') {
      setJumps(!!d.on, typeof d.near === 'number' && d.near > 0 ? d.near : 1, e.data.scrub === true, e.data.step);
      if (ncReading && cut?.axis === 'x' && d.part && e.source === parent) {
        const beam = stopFor({ part: d.part, cut: { k: cutK } });
        if (beam) {
          if (!directSection) {
            clearTimeout(lineReset);
            wrapEl.style.setProperty('--fg-lines', '1');
          }
          if (d.now) placeCamera(beam.p, beam.t, beam.fov);
          else flyTo(beam.p, beam.t, beam.fov, true);
        }
      }
      // jumps 是这组指令的最后一项。此时剖面、视角和逐跳取景已共同确定最终机位。
      if (guideMs && flight && fgReader) flight.ms = guideMs;
      if (directSection && flight?.orbit) {
        flight.section = true;
        flight.ms = 960;
      }
      directSection = false;
    }
    else if (d.cmd === 'guides') setGuides(Array.isArray(d.names) ? d.names.filter((n): n is string => typeof n === 'string') : []);
  });
  // 陈列台：模型在画面上的外轮廓变了就告诉外面，外面好让被压着的字让开（一秒最多十次）
  if (PLINTH && apart) {
    let last = 0;
    let was = '';
    stage.beforeRender.push(() => {
      const now = performance.now();
      if (now - last < 100) return;
      const key = [...camera.position, ...controls.target, camera.fov, exNow, wrapEl.clientWidth, wrapEl.clientHeight, ...Object.values(stage.inset)].map((v) => v.toFixed(2)).join();
      if (key === was) return;
      [last, was] = [now, key];
      tell('model-outline', { points: apart.outline() });
    });
  }
  // 贴图没读到之前，材质用的是照片的平均色（textures.ts 的 PLAIN），像没上纹理的素模型。
  // 先藏起画布、立着剪影；贴图都读好（LoadingManager.onLoad）、再画出两帧把贴图传上显卡，才淡出来，
  // 这时才告诉外面的页面 model-ready。最多等 15 秒，读不到也照样露出来，照片晚到了再换上
  wrap.classList.add('stage-loading', 'skeleton');
  const texturesReady = new Promise<void>((resolve) => {
    if (!reading) return resolve();
    onRead = resolve;
    setTimeout(resolve, 15000);
  });
  /** 后台把缩小的贴图换成大的：等出场动画放完，两份之间隔几帧。小窗用缩小的就够；开了省流量的读者也不换 */
  async function sharpen() {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    // 刚露出整塔时先下载和解码，给第一次剖切留出显卡带宽。
    if (tower) guideBusyUntil = Math.max(guideBusyUntil, performance.now() + 650);
    await sharpenPhotos(
      (t) => stage.renderer.initTexture(t),
      async () => {
        do await new Promise((r) => setTimeout(r, 60));
        while ((entering && !entering.done) || performance.now() < guideBusyUntil || (fgReader && outerScrolling()));
      },
    );
    // 给自动检查用：换完了
    document.documentElement.dataset.photos = 'full';
  }
  // 藏着的时候不画：画了要先编译一遍着色器，挂上遮蔽又得重编一遍。等都齐了，请浏览器在后台编译好再画
  stage.hold(true);
  Promise.all([texturesReady, aoReady])
    .then(() => {
      // 木塔导读每一站都用同一组剖切面。贴图和遮蔽就绪后直接预热带剖切的材质，
      // 面先放在整塔外侧，避免第一轮滚动时重编全部着色器。
      if (tower) {
        cut = makeCut();
        cut.set('z', 1);
      }
      if (fadeLayer) {
        cut = makeCut();
        cut.set('x', 1);
        cut.set(null, 1);
      }
      return stage.warmUp();
    })
    .then(() => {
      stage.hold(false);
      if (MINI) kickMini(1200);
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })
    .then(() => {
      const initialLayer = readLayers.find(l => l === query.get('layers'));
      if (reader && initialLayer && !query.has('photo')) reader.open(initialLayer);
      else if (ENTER && apart) {
        sessionStorage.setItem(ENTERED, '1');
        enter(apart.stack);
      }
      wrap.classList.remove('stage-loading', 'skeleton');
      wrap.querySelector('.shape-wait')?.classList.add('gone');
      const start = query.get('photo');
      if (start && PHOTO_POSES[start]) {
        setPhoto(start);
        setSplit(true);
      }
      if (!MINI) void sharpen();
      tell('model-ready', MINI ? {} : { precision: MODEL.precision, building: MODEL.building });
      // 给自动检查用（scripts/visual.mjs，2026-12-16）：用眼前这台相机（不是自动取景自己的算法）把看得见的构件顶点投到画面上，
      // 量出模型占到画面的哪一段（-1 到 1，左下到右上）。页面自己不用它
      (window as unknown as { __guanjinFrame?: () => unknown }).__guanjinFrame = () => {
        model.group.updateMatrixWorld(true);
        camera.updateMatrixWorld();
        const v = new THREE.Vector3();
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
        // 四边最靠外的是哪个构件（报告里写出来，好查）
        const who = { left: '', right: '', bottom: '', top: '' };
        let part = '';
        const add = (x: number, y: number, z: number, m: THREE.Matrix4) => {
          v.set(x, y, z).applyMatrix4(m).project(camera);
          if (v.z > 1) return; // 相机背后
          if (v.x < x0) [x0, who.left] = [v.x, part];
          if (v.x > x1) [x1, who.right] = [v.x, part];
          if (v.y < y0) [y0, who.bottom] = [v.y, part];
          if (v.y > y1) [y1, who.top] = [v.y, part];
          n++;
        };
        for (const l of LAYERS) {
          if (!model.layers[l].visible) continue;
          model.layers[l].traverseVisible((o) => {
            const mesh = o as THREE.Mesh;
            const pos = mesh.isMesh ? mesh.geometry.getAttribute('position') : null;
            if (!pos) return;
            part = MODEL.parts[mesh.userData.part]?.name ?? mesh.userData.part ?? l;
            if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
              const im = mesh as THREE.InstancedMesh;
              im.computeBoundingBox();
              const bb = im.boundingBox!;
              for (let i = 0; i < 8; i++) add(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z, im.matrixWorld);
              return;
            }
            const step = Math.max(1, Math.ceil(pos.count / 400));
            for (let i = 0; i < pos.count; i += step) add(pos.getX(i), pos.getY(i), pos.getZ(i), mesh.matrixWorld);
          });
        }
        const bar = document.querySelector('.nc-views')?.getBoundingClientRect();
        const r = stage.renderer.domElement.getBoundingClientRect();
        // 视角条盖住的那一段（比例，从上往下量）：盖在上沿的、盖在下沿的（名片小窗），和 safeEdges 同一个判断
        const barTop = bar && bar.height && bar.bottom > r.top && bar.top < r.top + r.height / 3 ? (bar.bottom - r.top) / r.height : 0;
        const barBottom = bar && bar.height && !barTop && bar.top < r.bottom && bar.bottom > r.bottom - r.height / 3 ? (r.bottom - bar.top) / r.height : 0;
        const barLeft = bar && bar.width ? (bar.left - r.left) / r.width : 0;
        const barRight = bar && bar.width ? (bar.right - r.left) / r.width : 0;
        return { x0, x1, y0, y1, who, n, dist: camera.position.distanceTo(controls.target), maxDist: controls.maxDistance, w: r.width, h: r.height, barTop, barBottom, barLeft, barRight, moving: !!flight || wrapEl.classList.contains('jc-moving') };
      };
      // 自动画质：模型露出来以后量一阵帧率，偏低就降一档（src/quality.ts）
      stage.startAdaptive(() => refreshQuality?.());
      // 分层线稿：贴图读好、画面露出来以后，空闲时照一次
      // ?bare&layermap（建筑页滚动讲解）：小图压在画面左上角，标出讲到哪一层，不能点（2026-12-14，外部评估 6.3）
      // 画面太小（手机上讲解的模型框只有半屏）时不放，免得挡住模型
      if (!MINI && (!BARE || (LAYERMAP && !tower && !detailGuide))) {
        const compact = matchMedia(`(max-width: 479px), (max-height: 419px), ${LYING}`);
        const layerOf = (m: THREE.Object3D) => MODEL.parts[m.userData.part]?.layer;
        let warming = false;
        const make = () => {
          const wait = guideBusyUntil - performance.now();
          if (wait > 0) {
            setTimeout(make, wait);
            return;
          }
          warming = false;
          // 线稿要把模型全拆开照一次，等搭完再照
          if (entering && !entering.done) {
            setTimeout(make, 400);
            return;
          }
          if (BARE) {
            if (compact.matches) return;
            drawing = drawLayers(stage.renderer, model, layerOf, exNow, 164, { hover() {}, pick() {} }, true);
            drawing.el.classList.add('nc-draw-inset');
            wrapEl.append(drawing.el);
          } else {
            const width = side?.drawWidth(layerBox.clientWidth) ?? Math.max(200, layerBox.clientWidth || 260);
            const old = drawing?.el;
            drawing = drawLayers(stage.renderer, model, layerOf, exNow, width, {
              hover: (l) => previewLayer(l),
              pick: (l) => reader?.active && l ? reader.open(l) : pinLayer(l),
            });
            drawnAt = width;
            if (old && drawState) {
              old.replaceWith(drawing.el);
              drawing.update(drawState);
              return;
            }
            layerBox.before(drawing.el);
          }
          syncDraw();
        };
        // 拖分隔线：线稿先跟着缩放，停手后按新宽度重描一张
        let drawnAt = 0;
        let redraw = 0;
        side?.onResize(() => {
          const art = drawing?.el.querySelector<HTMLElement>('.nc-draw-art');
          if (!art) return;
          const want = side.drawWidth(layerBox.clientWidth);
          art.style.zoom = String(want / drawnAt);
          clearTimeout(redraw);
          if (Math.abs(want - drawnAt) >= 4) redraw = window.setTimeout(make, 350);
        });
        const soon = () => ('requestIdleCallback' in window ? requestIdleCallback(make, { timeout: 1500 }) : setTimeout(make, 300));
        // 窄窗先让出标注位置。首次放大时预热三种着色器，再次缩放只切换可见性。
        const fitDrawing = () => {
          if (BARE && drawing) {
            drawing.el.hidden = compact.matches;
            return;
          }
          if (warming || (BARE && compact.matches)) return;
          warming = true;
          void warmDrawing(stage.renderer).then(soon, soon);
        };
        if (BARE) compact.addEventListener('change', fitDrawing);
        fitDrawing();
      }
    });

  // ---------- 出场：一层层搭起来（src/model/assemble.ts） ----------
  function enter(stack: Parameters<typeof createAssemble>[1]) {
    const run = createAssemble(model, stack, camera, controls);
    entering = run;
    aoStrength.value = 0;
    woodSkyOcc.value = 1;
    wrapEl.classList.add('nc-entering');
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'nc-focus-pill nc-skip';
    skip.textContent = '跳过';
    wrapEl.append(skip);
    // 转模型：镜头交给读者，剩下的快快落完；点任何按钮、按键：立刻搭完，再做那件事
    const onDown = (e: Event) => (e.target === canvas ? run.hurry() : run.finish());
    const onKey = () => run.finish();
    const evs = ['pointerdown', 'wheel'] as const;
    for (const ev of evs) window.addEventListener(ev, onDown, { capture: true, passive: true });
    window.addEventListener('keydown', onKey, { capture: true });
    const tick = () => {
      run.tick();
      if (!run.done) return;
      stage.beforeRender.splice(stage.beforeRender.indexOf(tick), 1);
      for (const ev of evs) window.removeEventListener(ev, onDown, { capture: true });
      window.removeEventListener('keydown', onKey, { capture: true });
      skip.remove();
      wrapEl.classList.remove('nc-entering');
    };
    stage.beforeRender.unshift(tick);
  }

  // 调试用：在控制台里看模型
  Object.assign(window, { [cfg.name]: { model, camera, controls, goTo } });

  // ---------- 地图名片里的精简模式 ----------
  // 和完整页面同一套光照、阴影、地面；只是不拆、不点、不对照照片。
  // 地图本身已经占着一个三维画面，这里尽量省：阴影贴图减半，不动的时候停下渲染。
  function kickMini(ms: number) {
    stage.setRunning(true);
    clearTimeout(miniIdle);
    if (ms && !tour.active) miniIdle = window.setTimeout(() => stage.setRunning(false), ms);
  }
  // 滚动讲解里模型占着整屏：滚轮、手指上下划要能滚动页面，不然读者停在模型上就走不动了。
  // 左右划转模型，触控板捏合（浏览器里是按着 Ctrl 的滚轮）、双指缩放
  if (FLOW) {
    controls.enablePan = false;
    scrollThrough(canvas, camera, controls);
    canvas.addEventListener('pointercancel', () => {
      if (!cutShort) return;
      const f = cutShort.flight;
      userMoved = cutShort.moved;
      cutShort = null;
      if (f) flight = { ...f, p0: camera.position.clone(), t0: controls.target.clone(), f0: camera.fov, start: performance.now(), orbit: undefined };
    });
  }
  if (MINI) {
    stage.setShadowCap(2048);
    controls.enablePan = false;
    // 普通滚轮留给名片滚动
    controls.enableZoom = false;
    pinchZoom(canvas, camera, controls, () => {
      kickMini(800);
      tell('model-interacted');
    });
    // 不动的时候停下渲染：拖动、飞到预设视角、贴图读完时跑一阵
    controls.addEventListener('start', () => {
      kickMini(600000);
      tell('model-interacted');
    });
    controls.addEventListener('end', () => kickMini(1500));
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-view]')) b.addEventListener('click', () => kickMini(1600));
    // 贴图读好时跑一阵、告诉名片 model-ready：见上面的 texturesReady
    kickMini(8000);
    // 露出来以后才到的照片：再画一下换上去
    onPhotoArrive(() => wrap.classList.contains('stage-loading') || kickMini(1200));
  }

  // 嵌在别的页面里（建筑页滚动讲解、故事弹窗、古建入门、地图名片）时，画面滚出视野就停下渲染，
  // 滚回来再接着画。iframe 里的 IntersectionObserver 按顶层窗口算可见，不用外面的页面发指令。
  // 标签页切走时浏览器本来就停 requestAnimationFrame，这里不用管。
  if (window.top !== window) {
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting === frameInView) return;
      frameInView = e.isIntersecting;
      if (!frameInView || guideCovered || parked) {
        clearTimeout(miniIdle);
        stage.setRunning(false);
      } else if (MINI) kickMini(1500);
      else stage.setRunning(true);
    }).observe(canvas);
  }

  return { refreshCutBounds: () => cut?.updateBounds() };
}
