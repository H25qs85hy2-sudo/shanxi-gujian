import * as THREE from 'three';
import { LAYERS } from './kit';
import { fadeGroup } from './reading-layers';
import { sectionPose } from './section-pose';
import type { Guide } from './huayan';

export type Shot = {
  p: THREE.Vector3;
  t: THREE.Vector3;
  fov: number;
  plan: number;
  detail: number;
  open: number;
  gap: number;
  keepHeight?: boolean;
  // 各殿构件的强调强度，正反向均由镜头位置决定。
  focus?: number[];
};
const { lerp, smoothstep } = THREE.MathUtils;
const orbit = (s: Shot) => new THREE.Spherical().setFromVector3(s.p.clone().sub(s.t));

function between(a: Shot, b: Shot, u: number): Shot {
  if (u <= 0) return a;
  if (u >= 1) return b;
  const camera = sectionPose(orbit(a), orbit(b), a.t, b.t, a.fov, b.fov, u);
  // 从殿内仰望藻井时沿两端机位的实际高度前进，避免绕目标旋转时钻入月台。
  if ((a.keepHeight || b.keepHeight) && a.detail !== b.detail) camera.p.y = lerp(a.p.y, b.p.y, u);
  return {
    ...camera,
    keepHeight: a.keepHeight || b.keepHeight,
    plan: lerp(a.plan, b.plan, u),
    detail: lerp(a.detail, b.detail, u),
    open: lerp(a.open, b.open, u),
    focus: (a.focus ?? b.focus)?.map((_, i) => lerp(a.focus?.[i] ?? 0, b.focus?.[i] ?? 0, u)),
    gap: a.gap && b.gap ? lerp(a.gap, b.gap, u) : a.gap || b.gap,
  };
}

// 从近景离开时先回到它在整座殿上的位置。反向沿同一轨迹进入，
// 不会把并排的两根柱从殿角拖到柱础，也不会让斗拱悬在整座殿的远景里。
function route(a: Shot, b: Shot, k: number, via?: Shot, split = .5) {
  if (!via) return between(a, b, k);
  return k < split ? between(a, via, smoothstep(k, 0, split)) : between(via, b, smoothstep(k, split, 1));
}

// 同殿各节共用世界坐标和同一条可逆轨迹。切殿由建筑页合成两张独立画布。
export function hallMotion(
  args: Parameters<Guide>,
  details: THREE.Group,
  arrange?: (gap: number, shot: Shot) => void,
  openFrom?: '槫' | '椽',
  reveal?: (layer: typeof LAYERS[number], open: number) => number,
) {
  const [, stage, model, , place] = args;
  const { camera, controls } = stage;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const roof = openFrom ? LAYERS.indexOf(openFrom) : LAYERS.length;
  const layers = LAYERS.map((k) => fadeGroup(model.layers[k]));
  const close = fadeGroup(details, true);
  let active: Shot | undefined;
  let flight: { a: Shot; b: Shot; start: number; duration: number; flow: boolean; via?: Shot; split?: number } | undefined;
  let home: Shot;
  function present(s: Shot) {
    active = s;
    place(s.p, s.t, s.fov);
    arrange?.(s.gap, s);
    // 先揭屋面，再退柱身。近景在原构件前显现，避免两套铺作重叠闪烁。
    const hall = 1 - smoothstep(s.detail, 0.08, 0.63);
    const bracket = details.userData.bracketContext && details.userData.inPlace;
    layers.forEach((fade, i) => {
      const plan =
        i === 0 ? 1 : 1 - smoothstep(s.plan, i >= 6 ? 0 : i === 1 ? 0.33 : 0.12, i >= 6 ? 0.43 : i === 1 ? 0.96 : 0.73);
      const walls = reveal ? reveal(LAYERS[i], s.open) : i === 2 || i >= roof ? 1 - smoothstep(s.open, 0.05, 0.68) : 1;
      // 檐下进入原位铺作特写时，先让开屋面与密集梁栿，柱头和墙身稍后退去。
      // fadeGroup 的混合系数会平方，取平方根让背景明度铺满整个滚动区间。
      if (bracket) {
        const layer = LAYERS[i];
        const end = layer === '柱' ? 1 : layer === '墙门窗' || layer === '额枋' ? .91 : i >= 6 ? .72 : .81;
        const opacity = Math.sqrt(1 - smoothstep(s.detail, .01, end));
        fade(opacity * plan * walls);
      } else fade(hall * plan * walls);
    });
    const opacity = smoothstep(s.detail, .04, details.userData.detailEnd ?? (details.userData.inPlace ? .2 : .65));
    close(opacity);
    if (details.userData.inPlace && opacity > 0 && opacity < 1) details.renderOrder = 30;
    controls.update();
    camera.updateMatrixWorld();
  }
  controls.addEventListener('start', () => {
    if (!flight) return;
    present({ ...flight.b, p: camera.position.clone(), t: controls.target.clone(), fov: camera.fov });
    flight = undefined;
  });
  return {
    // 复位目标始终是讲解的标准机位，不能覆盖成读者手动拖到的离场点。
    seek(goal: Shot, from: Shot, to: Shot, weight: number) {
      home = goal;
      flight = undefined;
      present(between(from, to, weight));
    },
    move(goal: Shot, now: boolean, next?: Shot, weight = 0, via?: Shot, ms?: number) {
      const target = next ? route(goal, next, weight, via) : goal;
      home = target;
      if (!flight) {
        const damping = controls.enableDamping;
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = damping;
      }
      const a = active && { ...active, p: camera.position.clone(), t: controls.target.clone(), fov: camera.fov };
      if (
        still ||
        now ||
        !a ||
        (a.p.distanceToSquared(target.p) < 1e-7 &&
          a.t.distanceToSquared(target.t) < 1e-7 &&
          a.plan === target.plan &&
          a.open === target.open &&
          a.detail === target.detail &&
          a.gap === target.gap)
      ) {
        flight = undefined;
        present(target);
      } else {
        // 从滚动中的实际机位接手。中间机位已到达时只走后半段，接近时按余程分配时间。
        let split = .5;
        let duration = next ? ms ?? 172 : via ? (ms ? ms * 1.35 : 1050) : ms ?? 790;
        if (details.userData.scrub && !next && via) {
          const stop = via;
          const distance = (s: Shot) => s.p.distanceTo(stop.p) + s.t.distanceTo(stop.t);
          const first = distance(a), second = distance(target);
          if (second > 0 && first < second) {
            split = first / (first + second);
            duration *= .5 * (1 + first / second);
            if (split < .08) via = undefined;
          }
        }
        flight = {
          a,
          b: target,
          start: performance.now() - (next ? 12 : 0),
          // 跨过定位机位的两段行程多留一点时间，快滚也要看清构件来自哪里。
          duration, split,
          flow: !!next,
          via: next ? undefined : via,
        };
      }
    },
    tick() {
      if (!flight) return 1;
      const { a, b, start, duration, flow, via, split } = flight;
      const time = Math.min(1, (performance.now() - start) / duration);
      present(route(a, b, flow ? 1 - (1 - time) ** 3 : via ? time : smoothstep(time, 0, 1), via, split));
      if (time >= 1) flight = undefined;
      return flow ? 1 : smoothstep(time, 0.65, 0.96);
    },
    get moving() {
      return !!flight;
    },
    get away() {
      return !flight && camera.position.distanceToSquared(home.p) > home.p.distanceToSquared(home.t) * 1e-8;
    },
  };
}
