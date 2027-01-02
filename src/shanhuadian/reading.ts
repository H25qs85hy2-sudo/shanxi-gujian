import * as THREE from 'three';
import { board, V, type Guide, type XY } from '../model/huayan';
import { derive } from '../wudian/hall';
import table from '../../data/models/shanhuadian.json';
import type { ModelTable } from '../model/kit';
import './reading.css';

export const shanhua: Guide = (...args) => {
  const {
    model,
    pt,
    spot,
    area,
    details,
    shotFrame: frame,
    project,
    tag,
    line,
    dot,
    add,
    mark,
    mode,
    startMotion,
    onPick,
  } = board(...args);
  const { COLUMNS, XS, ZS, Wb, Db, cejS, cejF, NI, NR, fotan, fotanH } = derive(table as unknown as ModelTable);
  let picked = 4,
    side = 2,
    filled = false;
  onPick((i) => {
    if (i === 99) {
      filled = !filled;
      reload();
    } else if (i === 2 || i === 7) side = i;
    else picked = i;
  });

  const panel = document.createElement('div');
  panel.className = 'sh-action';
  args[0].append(panel);
  const toggle = document.createElement('button');
  panel.append(toggle);
  let tilt = false;
  const isFan = () => mode() === 'fan';
  const isVoid = () => mode() === 'voids';
  const isPlan = () => mode() === 'rows' || isVoid();
  const reload = () => {
    enter(mode());
  };
  toggle.onclick = () => {
    if (isFan()) tilt = !tilt;
    else filled = !filled;
    reload();
  };
  // 三圣殿次间补间：图解一跳的出栱方向，不模拟整朵铺作或榫卯。
  const fan = new THREE.Group();
  details.add(fan);
  const wood = (color: number) => {
    const m = (
      model.meshes.find((m) => m.userData.part === 'huagong')!.userData.material as THREE.MeshStandardMaterial
    ).clone();
    m.color.set(color).multiplyScalar(1.9);
    m.emissive.set(0x291507);
    m.clippingPlanes = null;
    return m;
  };
  const red = wood(0xb74424),
    oak = wood(0xaa7548),
    dark = wood(0x715341),
    light = wood(0xc6a372);
  const place = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, a = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pt(x, y, z));
    mesh.rotation.y = a;
    mesh.castShadow = mesh.receiveShadow = true;
    fan.add(mesh);
  };
  const block = (l: number, h: number, d: number, m: THREE.Material, y: number, z = 0) =>
    place(new THREE.BoxGeometry(l, h, d), m, 0, y, z);
  block(5, 0.33, 0.41, dark, 0.15);
  block(5.05, 0.095, 0.52, oak, 0.36);
  block(0.62, 0.2, 0.62, dark, 0.49);
  block(0.74, 0.13, 0.74, oak, 0.64);
  block(0.86, 0.21, 0.86, light, 0.785);
  function arm(a: number, L: number, mat: THREE.Material) {
    const profile = new THREE.Shape();
    profile.moveTo(-L, 1.18);
    profile.lineTo(L, 1.18);
    profile.lineTo(L, 1.02);
    profile.lineTo(L - 0.1, 1.02);
    profile.quadraticCurveTo(L - 0.17, 0.89, L - 0.32, 0.89);
    profile.lineTo(L - 0.39, 0.83);
    profile.lineTo(0.25, 0.8);
    profile.lineTo(-0.25, 0.8);
    profile.lineTo(-L + 0.39, 0.83);
    profile.lineTo(-L + 0.32, 0.89);
    profile.quadraticCurveTo(-L + 0.17, 0.89, -L + 0.1, 1.02);
    profile.lineTo(-L, 1.02);
    profile.closePath();
    const geo = new THREE.ExtrudeGeometry(profile, {
      depth: 0.22,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.009,
      bevelThickness: 0.009,
    })
      .translate(0, 0, -0.11)
      .rotateY(-Math.PI / 2);
    place(geo, mat, 0, a ? 0 : 0.008, 0, a);
  }
  arm(0, 1.42, oak);
  for (const a of [-Math.PI / 4, Math.PI / 4]) arm(a, 2, red);
  const colFoot = (c: (typeof COLUMNS)[number]) =>
    pt(
      c.x + (!c.inner && (c.i === 1 || c.i === NI) ? Math.sign(c.x) * cejS * c.top : 0),
      0.12,
      c.z + (!c.inner && (c.r === 0 || c.r === NR - 1) ? Math.sign(c.z) * cejF * c.top : 0),
    );
  function change() {
    panel.hidden = !(isFan() || isVoid());
    toggle.textContent = isFan() ? (tilt ? '俯看方向' : '斜看构件') : filled ? '移开假设柱' : '补上内柱';
    toggle.setAttribute('aria-pressed', String(isFan() ? tilt : filled));
    if (!isPlan() && mode() !== 'inside') {
      lastFocus = undefined;
      spot.set(null);
    }
  }
  // 俯视柱网转向殿内时，柱础、内柱与佛坛共用镜头进度。越过讲解分界不会整殿换色。
  let lastFocus: number | undefined;
  function lightColumns(_: number, shot: { plan: number; open: number }) {
    if (!isPlan() && mode() !== 'inside') return;
    const inside = Math.max(0, shot.open - shot.plan);
    if (inside === lastFocus) return;
    lastFocus = inside;
    spot.set((m) => {
      const part = m.userData.part;
      const plan = part === 'zhuchu' ? 1 : part === 'fotan' ? 0.46 : 0.18;
      const hall = part === 'fotan' || part === 'neizhu' ? 1 : part === 'zhu' ? 0.13 : 0.48;
      return plan + (hall - plan) * inside;
    });
    spot.tick(true);
  }
  function pose(s: string) {
    if (s === 'fan') return frame(pt(0, 0.95), tilt ? new V(1.1, 1.85, 2) : new V(0, 1, 0.001), 6.8, 5.35, 18, 0, 1);
    if (s === 'inside') return frame(pt(0, 2.8), new V(0, 0.055, 1), 23, 11, 47, 0, 0, 1);
    if (s === 'facade') return frame(pt(0, 7), new V(0, .07, 1), Wb * 2.98, Db * 2.62, 30);
    if (s === 'overview') return frame(pt(0, 7), new V(.37, .97, .76), Wb * 3.29, Db * 3.78, 30);
    if (s === 'corner') return frame(pt(0, 7), new V(.79, .31, 1), Wb * 3.25, Db * 3.5, 32);
    // 平面和殿内均已揭去屋顶和墙体。保持打开，避免两层显隐曲线相乘时短暂回闪。
    const gap = s === 'voids' ? 0.94 : 1;
    return frame(pt(0, 0), new V(0, 1, 0.005), (2 * Wb + 11) * gap, (2 * Db + 19) * gap, 27, 1, 0, 1);
  }
  function retreat(s: string) {
    if (s === 'overview') return frame(pt(0, 4), new V(.40, .63, 1), Wb * 3.85, Db * 4, 30);
    if (s === 'fan') {
      // 回拉时降低观察中心，让斜栱退到上方，给下方入画的善化寺大雄宝殿留出空间。
      return frame(pt(0, -2.6, 2.4), new V(0.32, 0.54, 1), 12.6, 9.6, 24, 0, 1);
    }
    if (s === 'inside') return frame(pt(0, 3.8), new V(0.15, 0.36, 1), 2.7 * Wb, 2 * Db, 34, 0, 0, 1);
    return frame(pt(0, 5.5), new V(0.32, 0.94, 1), 3.4 * Wb, 3.7 * Db, 29);
  }
  const stageAbove = () =>
    Math.abs(args[1].camera.position.y - args[1].controls.target.y) /
      args[1].camera.position.distanceTo(args[1].controls.target) >
    0.99;
  function draw() {
    if (mode() === 'overview') return;
    const { w, h, l, t, mini } = area();
    panel.style.left = l + (isFan() || l > 0 || !mini ? 72 : w / 2) + 'px';
    panel.style.top = t + h - 43 + 'px';
    panel.style.bottom = 'auto';
    args[0].style.setProperty('--in-left', l + 'px');
    if (isFan()) {
      const O = project(pt(0, 1.21, 0));
      const U = (x: number, z: number) => pt(x, 1.21, z);
      if (!tilt && stageAbove()) {
        for (const s of [-1, 1]) {
          const P = (a: number, r: number) => project(U(s * Math.sin(a) * r, Math.cos(a) * r));
          const ends = Array.from({ length: 18 }, (_, i) => P(((i / 17) * Math.PI) / 4, 0.86));
          add(`<path d="M${ends.join('L')}"/>`);
          tag('45°', P(Math.PI / 8, 1.16), '', 'note');
        }
      }
      dot(O, 4);
      mark('斜栱', 0.15, 0.73, U(-1.24, 1.24), '', 'hot');
      mark('斜栱', 0.85, 0.73, U(1.24, 1.24), '', 'hot');
      mark('正出华栱', 0.27, 0.16, U(0, -1.12));
      tag('檐 外', project(U(0, 2.04)), '', 'note');
      return;
    }
    if (mode() === 'inside') {
      const [x0, , x1, z1] = fotan['佛坛'].map((v) => v / 1000);
      mark('佛坛', 0.73, 0.8, pt((x0 + x1) / 2, fotanH, z1), '', 'hot');
      const c = COLUMNS.find((c) => c.inner && c.i === 4 && c.z > 0)!;
      mark('前排内柱', 0.19, 0.18, pt(c.x, c.top * 0.42, c.z), 'rows');
      return;
    }
    if (!isPlan()) return;
    const P = (x: number, z: number): XY => project(pt(x, 0.12, z));
    const r = Math.min(8, Math.max(3, w / 85));
    for (const z of ZS) line(P(-Wb, z), P(Wb, z), 'soft');
    for (const x of XS) line(P(x, Db), P(x, -Db), 'soft');
    const tagY = Math.max(t + (mini ? 42 : 55), P(0, -Db)[1] - 35);
    const cx = P(0, 0)[0];
    const stripe = (i: number, color: string, width: number) =>
      add(
        `<path style="stroke:${color};stroke-width:${width};opacity:.19" d="M${P(XS[i - 1], -Db)} L${P(XS[i - 1], Db)}"/>`,
      );

    for (let i = 3; i <= 6; i++) stripe(i, '#b04429', picked === i && !isVoid() ? 3.6 * r : 1.45 * r);
    if (!isVoid()) {
      stripe(side, '#83654a', 3 * r);
      const inner = picked;
      for (const i of [side, inner]) {
        const v = P(XS[i - 1], -Db);
        const x = i === side ? (side === 2 ? l + w * 0.17 : l + w * 0.83) : l + w * (side === 2 ? 0.62 : 0.38);
        line(v, [x, tagY], i === side ? 'dim' : '');
        tag(i === side ? '内柱 4 根' : '内柱 2 根', [x, tagY], 'voids', i === side ? '' : 'hot');
      }
    } else {
      tag(filled ? '假设按两侧排满' : '虚圈 · 对照空位', [cx, tagY], '', 'hot');
      for (let i = 3; i <= 6; i++)
        for (let j of [1, 3]) {
          const [x, y] = P(XS[i - 1], ZS[j]);
          add(`<circle class="sh-void ${filled ? 'fill' : ''}" data-row="99" cx="${x}" cy="${y}" r="${r * 1.26}"/>`);
        }
    }
    for (const c of COLUMNS) {
      const v = project(colFoot(c));
      const main = c.inner && c.i > 2 && c.i < 7;
      dot(v, c.inner ? r : r * 0.77, main ? '' : c.inner ? 'ref' : 'weak');
      if (!isVoid() && c.i > 1 && c.i < 8)
        add(`<circle class="hy-hit" cx="${v[0]}" cy="${v[1]}" r="${2 * r}" data-row="${c.i}"/>`);
    }
    if (!isVoid()) {
      const y = P(0, Db)[1] + r * 2;
      const a = P(XS[2], Db)[0],
        b = P(XS[5], Db)[0];
      add(`<path d="M${a} ${y}v6 H${b}v-6"/>`);
      tag('中间四缝', [cx, y + 24], 'voids', 'note');
    }
  }
  const enter = startMotion(pose, draw, change, lightColumns, retreat);
  return (mode, opts) => {
    if (['overview', 'rows', 'voids', 'inside', 'fan'].includes(mode)) enter(mode, opts);
  };
};
