// 模型出场：从台基开始一层层搭起来。先立柱，再落枋、斗拱、梁架，铺椽铺瓦，最后砌墙装门窗：
// 木构架先立起来、墙不承重，正好是这类建筑的搭法。减少动效、小窗、讲解框、照片对照时不做。
import * as THREE from 'three';
import type { BuiltModel, Layer } from './kit';
import type { StackUnit } from './apart';

interface Move {
  obj: THREE.Object3D;
  /** 最后停在的高度 */
  y: number;
  /** 从多高的地方来（负的是从台基底下长出来） */
  from: number;
  start: number;
  dur: number;
}

const ORDER: Layer[] = ['台基', '柱', '额枋', '铺作', '梁架', '槫', '椽', '屋面', '墙门窗'];
const FALL = 0.75;
const STEP = 0.38;

export function createAssemble(model: BuiltModel, stack: StackUnit[], camera: THREE.PerspectiveCamera, controls: { target: THREE.Vector3 }) {
  const units = model.tiers ? stack : ORDER.map((l) => stack.find((u) => u.layer === l)).filter((u): u is StackUnit => !!u);
  const moves: Move[] = [];
  /** 每一块什么时候在动，层名跟着亮 */
  const spans = new Map<StackUnit, [number, number]>();
  // 从画面上沿外面落下来
  const away = camera.position.distanceTo(controls.target) * Math.tan((camera.fov * Math.PI) / 360) * 1.25;
  const step = model.tiers ? 0.32 : STEP;
  let t = 0.35;
  for (const u of units.slice(1)) {
    const t0 = t;
    if (u.layer === '柱' || u.aside) {
      // 柱子从左到右一根根立起来，墙一起升上来
      const box = new THREE.Box3();
      const at = u.meshes.map((m) => (box.setFromObject(m), { m, x: (box.min.x + box.max.x) / 2, h: box.max.y }));
      const x0 = Math.min(...at.map((a) => a.x));
      const wide = Math.max(1, Math.max(...at.map((a) => a.x)) - x0);
      const sweep = u.aside ? 0 : 0.7;
      for (const { m, x, h } of at) moves.push({ obj: m, y: m.position.y, from: -h - 0.5, start: t + ((x - x0) / wide) * sweep, dur: u.aside ? 0.9 : 0.6 });
      t += u.aside ? 0.9 : sweep + 0.25;
      spans.set(u, [t0, t0 + sweep + 0.6]);
    } else {
      for (const obj of u.objs) moves.push({ obj, y: obj.position.y, from: away, start: t, dur: FALL });
      spans.set(u, [t0, t0 + FALL]);
      t += step;
    }
  }
  const total = Math.max(...moves.map((m) => m.start + m.dur));
  for (const m of moves) m.obj.visible = false;

  // 镜头从偏一点、远一点的地方慢慢推到预设的位置
  const t1 = controls.target.clone();
  // 往正面那一侧偏：树都种在后方和两侧，镜头不会从树跟前过
  const swing = camera.position.x < t1.x ? 0.38 : -0.38;
  const s1 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(t1));
  let steer = true;
  let clock = 0;
  let rate = 1;
  let last = 0;
  let done = false;
  const place = () => {
    for (const m of moves) {
      const k = Math.min(1, Math.max(0, (clock - m.start) / m.dur));
      m.obj.visible = k > 0;
      m.obj.position.y = m.y + m.from * (1 - k) ** 3;
    }
    if (steer) {
      const k = Math.min(1, clock / (total + 0.4));
      const e = 1 - k * k * (3 - 2 * k);
      camera.position.setFromSphericalCoords(s1.radius * (1 + 0.14 * e), s1.phi - 0.05 * e, s1.theta + swing * e).add(t1);
      controls.target.copy(t1);
    }
  };
  place();
  return {
    get done() {
      return done;
    },
    /** 某一块的名字多浓：正在落的最浓，落稳后半秒淡掉 */
    nameAlpha(u: StackUnit) {
      const s = spans.get(u);
      if (!s || done) return 0;
      return Math.min(1, Math.max(0, (clock - s[0] - 0.15) / 0.2)) * Math.min(1, Math.max(0, (s[1] + 0.45 - clock) / 0.3));
    },
    tick() {
      if (done) return;
      const now = performance.now();
      clock += last ? Math.min(0.1, (now - last) / 1000) * rate : 0;
      last = now;
      if (clock >= total + 0.4) this.finish();
      else place();
    },
    /** 读者动手转模型：镜头交给读者，剩下的几层快快落完 */
    hurry() {
      steer = false;
      rate = 9;
    },
    /** 窗口大小变了，已经按新比例重新取过景：推到新的位置去 */
    retarget() {
      t1.copy(controls.target);
      s1.setFromVector3(camera.position.clone().sub(t1));
    },
    /** 立刻搭完 */
    finish() {
      if (done) return;
      clock = total + 0.4;
      place();
      done = true;
    },
  };
}
