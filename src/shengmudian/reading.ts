import { labelSpace, type Badge } from '../model/guide-layout';
import { icon } from '../icons';
import { jinciMotion, plan, close, origin, porch } from './reading-motion';
import * as THREE from 'three';
import { Collector, type BuiltModel } from '../model/kit';
import type { createStage } from '../stage';
import type { createSpotlight } from '../model/spotlight';
import { XS, ZS, ROWS, col, COLUMNS, SIZES, MODEL, T, F, LOW } from './params';
import { lowerSet } from './model';
import './reading.css';
const V = THREE.Vector3;
const H = SIZES.platformH;
const point = (x: number, y: number, z: number) => new V(x, H + y, z);
const beam = SIZES.lowBeam('四椽栿（上）', 0);
const base = col('A4').top + SIZES.pupai[1];
const bay = XS[3];
const post = col('B4');
type Label = [string, THREE.Vector3, number, number, string?];
export function jinciGuide(
  wrap: HTMLElement,
  stage: ReturnType<typeof createStage>,
  model: BuiltModel,
  spot: ReturnType<typeof createSpotlight>,
  place: (p: THREE.Vector3, t: THREE.Vector3, f: number) => void,
  badge: Badge,
) {
  const art = document.createElement('div');
  art.className = 'jc-art';
  art.hidden = true;
  wrap.append(art);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const home = document.createElement('button');
  home.className = 'jc-home';
  home.textContent = '↺ 恢复视角';
  home.hidden = true;
  const bar = document.createElement('div');
  bar.className = 'jc-angles';
  bar.setAttribute('role','group');
  bar.ariaLabel = '切换当前讲解视角';
  bar.innerHTML = icon('view') + '<button></button><button>斜看</button>';
  const views = [...bar.querySelectorAll('button')];
  const angles = new Set<string>();
  const key = (s:string) => plan(s)?'columns':close(s)?'part':porch(s)?'porch':s;
  const tilted = (s: string) => angles.has(key(s));
  let seat = '', fade = 1, initialized = false;
  const lines = document.createElement('div');
  lines.className = 'jc-lines';
  art.append(lines,bar,home);
  let mode = '',
    labels: Label[] = [],
    buttons: HTMLElement[] = [],
    last = '',
    size = '';
  const sets = new Map<string, THREE.Group>();
  // 直接调用模型里的两种下檐铺作，使用同一视角和比例。
  function detail(kind: 'col' | 'bu') {
    if (sets.has(kind)) return sets.get(kind)!;
    const group = new THREE.Group();
    const c: Parameters<typeof lowerSet>[0] = new Collector(MODEL);
    lowerSet(c, point(0, base, 0), [0, 1], kind);
    const plain = new THREE.MeshStandardMaterial({ color: 0xaa9985, roughness: 0.95 });
    const wood = model.meshes.find((m) => m.userData.part === 'pingang')!.userData.material as THREE.MeshStandardMaterial;
    const lit = wood.clone();
    lit.color.set(0xc49060).multiplyScalar(2.22);
    lit.clippingPlanes = null;
    const mats = Object.fromEntries([...c.buckets.values()].map((b) => [b.mat, plain])) as unknown as Parameters<
      typeof c.build
    >[0];
    for (const m of c.build(mats)) {
      const active = m.userData.part === (kind === 'col' ? 'pingang' : 'ang');
      const from = model.meshes.find((k) => k.userData.part === m.userData.part)?.userData.material;
      const mat = from ? (from.clone() as THREE.MeshStandardMaterial) : plain;
      mat.clippingPlanes = null;
      mat.color.set(0xb3a490).multiplyScalar(1.54);
      mat.emissive.set(0x554e42);
      // 特写与整殿的同一朵铺作共面。只调整导读材质的深度优先级，昂与耍头再分一级。
      const surface = active ? lit : mat;
      surface.polygonOffset = true;
      surface.polygonOffsetUnits = active ? -16 : -8;
      m.material = surface;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    stage.scene.add(group);
    sets.set(kind, group);
    return group;
  }
  const motion = jinciMotion(wrap,stage,model,place,detail);
  const pick = (target: SVGElement) => {
    const area = target.dataset.area ?? target.dataset.hit;
    const pin = target.dataset.pin ?? target.dataset.target;
    if (!area || !pin) return;
    parent.postMessage({type:'jc-select',action:area,seat:pin===seat?'':pin}, location.origin);
  };
  svg.onclick = e => pick(e.target as SVGElement);
  svg.onkeydown = e => {
    if (e.key!=='Enter' && e.key!==' ') return;
    e.preventDefault();
    pick(e.target as SVGElement);
  };
  const isPlan = () => plan(mode);
  const detached = () => close(mode);
  const room = () => {
    const { left, right, top, bottom } = stage.inset,
      w = wrap.clientWidth - left - right,
      h = wrap.clientHeight - top - bottom;
    return { left, top, w, h };
  };
  const fit = (now=false, ms?: number) => {
    const {w,h} = room();
    size = w+':'+h;
    const angle = tilted(mode);
    views[0].textContent = isPlan()?'俯视':detached()?'侧看':mode==='eave'?'檐下':'侧剖';
    views.forEach((b,i)=>b.ariaPressed=String(!!i===angle));
    fade = 1;
    motion.move(mode,angle,now,undefined,0,false,ms);
    // 换主题的第一帧就收起引线，画面和标签到位前不可点。
    if (motion.moving) {
      lines.inert = true;
      lines.style.visibility = 'hidden';
      priorAlpha = -1;
    }
    home.hidden = true;
    last = '';
  };
  views.forEach((b,i)=>b.onclick=()=>{
    if (i) angles.add(key(mode));
    else angles.delete(key(mode));
    fit();
  });
  home.onclick = () => fit();
  function enter(next:string, opts: {seat?:string;now?:boolean;next?:string;weight?:number;ms?:number} = {}) {
    if (opts.next !== undefined) {
      if (next !== mode || !initialized) return;
      const w = opts.weight ?? 0;
      if (!mode && opts.next === 'approach') {
        fade = THREE.MathUtils.smoothstep(w,.90,.99);
        const k = w * 2;
        motion.move(k < 1 ? 'facade' : 'dragon', false, !!opts.now, k < 1 ? 'dragon' : '',
          THREE.MathUtils.smoothstep(k < 1 ? k : k - 1, .06, .94), false, opts.ms);
        return;
      }
      fade = 1-THREE.MathUtils.smoothstep(w,.045,.32);
      motion.move(mode,tilted(mode),false,opts.next,w,tilted(opts.next),opts.ms);
      return;
    }
    mode = next;
    initialized = true;
    const pin = opts.seat ?? '';
    seat = (mode === 'inner' && /^[DE][3-6]$/.test(pin)) || (mode === 'short' && /^B[3-6]$/.test(pin)) ? pin : '';
    art.hidden = !mode;
    wrap.classList.toggle('jc-focus', !!mode);
    labels = [];
    const inFront = point(bay, col('A4').top * 0.54, ZS.A);
    const an = point(bay, base + (T(1) + 0.35 * F.cai) / 1000, ZS.A + (F.low[1] + F.tip[2] * 0.52) / 1000);
    const tip = (k: number) => point(0, base + (T(k) + 0.27 * F.cai) / 1000, (F.low[k] + F.tip[2] * 0.58) / 1000);
    if (!mode) {
      spot.set(null);
      fit(opts.now, opts.ms);
      return;
    }
    if (detached()) {
      spot.set(m => m.userData.part === mode ? 1 : .12);
      if (mode === 'pingang')
        labels = [
          ['上层平昂', tip(1), 0.15, 0.34],
          ['下层平昂', tip(0), 0.18, 0.73],
        ];
      else {
        const at = (d: number) => point(0, base + (T(2) - 93 - F.cai * 0.55) / 1000 + F.slope * (F.low[1] / 1000 - d), d);
        labels = [
          ['昂头', at((F.low[1] + F.tip[0] * 0.6) / 1000), 0.13, 0.7],
          ['昂尾挑起', at(-LOW.inset * 0.86), 0.86, 0.53],
        ];
      }
    } else if (mode === 'eave') {
      spot.set((m) => (['pingang', 'ang'].includes(m.userData.part) ? 1 : 0.13));
      labels = [
        ['柱头铺作', an, 0.2, 0.72, 'pingang'],
        ['补间铺作', point(0, base + (T(2) - 93 - F.cai * 0.68) / 1000, ZS.A + F.low[1] / 1000), 0.78, 0.72, 'ang'],
      ];
    } else if (isPlan()) {
      spot.set((m) => (m.userData.part === 'zhu' ? 1 : 0.22));
    } else {
      const main = ['langfu', 'tongzhu'];
      spot.set((m) =>
        mode === 'depth'
          ? main.includes(m.userData.part) || m.userData.col === 'A4' || m.userData.col === 'C4'
            ? 1
            : 0.1
          : m.userData.part === mode
            ? 1
            : main.includes(m.userData.part)
              ? 0.45
              : 0.06,
      );
      const a: Label = ['童柱', point(bay, (post.foot + post.top) / 2, ZS.B), 0.73, 0.2, 'tongzhu'];
      const b: Label = ['四椽栿', point(bay, beam.top - beam.h * 0.5, (ZS.C + ZS.B) / 2), 0.79, 0.49, 'langfu'];
      labels = [a, b];
      if (mode === 'depth') labels.push(['廊柱', inFront, 0.13, 0.6]);
      else {
        a[2] = 0.24;
        a[3] = 0.25;
        b[3] = 0.68;
      }
    }
    if (detached()) labels.forEach(l => l[1].add(origin(mode)));
    lines.replaceChildren(svg);
    buttons = labels.map(([text, , , , action]) => {
      const tag = document.createElement(action ? 'button' : 'span');
      tag.className = 'jc-pin' + (action === mode || detached() ? ' selected' : '');
      tag.textContent = text;
      if (action) tag.onclick = () => parent.postMessage({ type: 'jc-select', action }, location.origin);
      lines.append(tag);
      return tag;
    });
    fit(opts.now, opts.ms);
  }
  const v = new V();
  let priorAlpha = -1;
  stage.beforeRender.push(() => {
    if (!initialized) return;
    const { w, h, left, top } = room();
    // 从宽窗切到手机时，父页的新占位可能晚一帧到，不能拿负的可用宽度算柱圈。
    if (w < 10 || h < 10) return;
    if (size !== w + ':' + h) fit(true);
    const alpha = fade * motion.tick();
    wrap.classList.toggle('jc-moving', motion.moving);
    if (priorAlpha !== alpha) {
      priorAlpha = alpha;
      wrap.style.setProperty('--jc-label',String(alpha));
      lines.inert = alpha < .06;
      lines.style.visibility = lines.inert ? 'hidden' : '';
    }
    const hide = !motion.away || fade < 1;
    if (home.hidden !== hide) home.hidden = hide;
    if (!mode) return;
    const sig = [w, h, left, top, hide, ...badge, ...stage.camera.matrixWorld.elements, ...stage.camera.projectionMatrix.elements].join();
    if (last === sig) return;
    last = sig;

    const mini = w < 520 || h < 440;
    art.classList.toggle('mini', mini);
    const proj = (p: THREE.Vector3) => {
      v.copy(p).project(stage.camera);
      return [((1 + v.x) * wrap.clientWidth) / 2, ((1 - v.y) * wrap.clientHeight) / 2];
    };
    const line = (p: number[], q: number[], cls = '') => `<path class="${cls}" d="M${p} L${q}"/>`;
    const txt = (x: number, y: number, t: string, s = 0) =>
      `<g transform="translate(${x} ${y})"><rect width="${s}" x="${-s / 2}" y="-13" height="26" rx="4"/><text y="5">${t}</text></g>`;
    let paths = '';
    const placeLabel = labelSpace(wrap, stage.inset, badge, [bar, home]);
    labels.forEach(([, p, fx, fy], i) => {
      const [x, y] = proj(p);
      const el = buttons[i];
      el.hidden = x < left || x > left + w || y < top || y > top + h || v.z > 1;
      if (el.hidden) return;
      const [a, b] = placeLabel(el, left + Math.max(44, Math.min(w - 44, w * fx)), top + Math.max(54, h * fy))!;
      el.style.left = a + 'px';
      el.style.top = b + 'px';
      const d = `M${a} ${b} H${(a + x) / 2} L${x} ${y}`;
      paths += `<g class="${el.classList.contains('selected') ? 'active' : ''}"><path class="light" d="${d}"/><path d="${d}"/><circle cx="${x}" cy="${y}" r="4"/></g>`;
    });
    if (mode === 'depth') {
      const coords = [ZS.A, ZS.B, ZS.C].map((z) => proj(point(bay, 0, z)));
      const y = Math.min(top + h - 27, Math.max(...coords.map((c) => c[1])) + (mini ? 18 : 36));
      if (coords[2][0] - coords[0][0] > 106) {
        coords.forEach(([x, yy]) => (paths += line([x, yy], [x, y + 7], 'tick')));
        paths += line([coords[0][0], y], [coords[2][0], y]);
        ['第一间', '第二间'].forEach((t, i) => (paths += txt((coords[i][0] + coords[i + 1][0]) / 2, y, t, mini ? 46 : 62)));
      }
    }
    if (isPlan()) {
      const floor = (x: number, z: number) => proj(point(x, 0.13, z));
      for (const x of XS) paths += line(floor(x, ZS.A), floor(x, ZS.G), 'grid');
      for (const k of ROWS) paths += line(floor(XS[0], ZS[k]), floor(XS[7], ZS[k]), 'grid');
      for (const x of XS)
        for (const k of ROWS) {
          const c = COLUMNS.find((c) => c.x === x && c.row === k);
          const [u, b] = floor(x, ZS[k]);
          const empty = !c || !!c.foot,
            hot = mode === 'voids' || (mode === 'short' && c?.foot) || (mode === 'inner' && !c);
          const pin = k + (XS.indexOf(x)+1);
          const picked = empty && seat === pin;
          const r = Math.min(12, w*.017, h*.018);
          if (picked) paths += `<circle class="halo" cx="${u}" cy="${b}" r="${r+4}"/>`;
          if (empty) paths += `<circle data-hit="${c?'short':'inner'}" data-target="${pin}" class="hit" cx="${u}" cy="${b}" r="${Math.max(r,Math.min(13,w*.033,h*.032))}"/>`;
          const attrs = empty ? `data-pin="${pin}" role="button" tabindex="0" aria-pressed="${picked}" aria-label="${c?'前廊':'殿内'}推测空位 ${pin}"` : '';
          paths += `<circle ${attrs} data-area="${empty ? (c ? 'short' : 'inner') : ''}" class="${empty ? (picked ? 'vacant picked' : hot ? 'vacant' : 'vacant off') : 'real'}" cx="${u}" cy="${b}" r="${(empty ? 1 : 0.58) * r}"/>`;
        }
      const [x, y] = floor(0, ZS.A);
      paths += txt(x, Math.min(y + (mini ? 22 : 38), top + h - 17), '前廊', 54);
    }
    const focus = (document.activeElement as SVGElement | null)?.dataset?.pin;
    svg.innerHTML = paths;
    if (focus && /^[BDE][3-6]$/.test(focus)) svg.querySelector<SVGElement>(`[data-pin="${focus}"]`)?.focus({preventScroll:true});
  });
  return enter;
}
