import { board, V, type Guide, type XY } from '../model/huayan';
import { Color, DirectionalLight, Group, MathUtils, MeshStandardMaterial } from 'three';
import type { Shot } from '../model/huayan-motion';
import { derive, frontBracket } from '../wudian/hall';
import table from '../../data/models/sanqing.json';
import type { ModelTable } from '../model/kit';
import { ceilingStudy } from './ceiling';
import './reading.css';

export const sanqing: Guide = (...args) => {
  const [wrap, stage, model] = args;
  const { invalidate, pt, details, spot, area, shotFrame: frame, project, tag, line, dot, add, mark, mode, startMotion } = board(...args);
  const hall = derive(table as unknown as ModelTable);
  const { COLUMNS, Wb, Db, XS, ZS, NI, PU_TOP, T, F, drop, colH, fotan, fotanH } = hall;
  const inner = COLUMNS.filter(c => c.inner);
  const mid = NI / 2;
  const front = COLUMNS.find(c => !c.inner && c.r === 0 && c.i === mid)!;
  const corner = COLUMNS.find(c => c.corner && c.r === 0 && c.i === NI)!;
  const gold = inner.reduce((a, b) => b.x > a.x || (b.x === a.x && b.z > a.z) ? b : a);
  const sizes = [
    { id: 'eaves', name: '檐柱', col: front },
    { id: 'corner', name: '角柱', col: corner },
    { id: 'gold', name: '角金柱', col: gold },
  ];
  const width = XS[mid] - XS[mid - 1];
  const altarZ = (fotan['神坛'][1] + fotan['神坛'][3]) / 2000;
  const origin = pt(0, 2 * colH, altarZ);
  const diagram = new Group(), set = new Group();
  details.add(diagram, set);
  details.userData.scrub = true;
  details.userData.bracketContext = true;
  const ceiling = ceilingStudy(diagram, origin);
  set.position.copy(model.group.position);
  const wood = frontBracket(hall, front, model).map(mesh => {
    const mat = (mesh.material as MeshStandardMaterial).clone();
    mat.clippingPlanes = null;
    // 华栱、两道下昂和耍头等厚，侧面共面。只让近景材质按跳数错开深度，保留实际材厚和引线位置。
    const { part, jump } = mesh.userData;
    const rank = part === 'huagong' ? F.jumps.length : part === 'ang' ? F.jumps.length + 1 - jump : 0;
    if (rank) {
      mat.polygonOffset = true;
      mat.polygonOffsetUnits = -8 * rank;
    }
    mesh.material = mat;
    mesh.castShadow = mesh.receiveShadow = true;
    set.add(mesh);
    const plain = mat.color.clone().lerp(new Color(0xbba98d), .82);
    const accent = mat.color.clone().lerp(new Color(0xa34b2b), .67);
    return { mat, part, plain, accent };
  });
  const plaque = model.meshes.filter(m => m.userData.part === 'bian');
  const sun = stage.scene.children.find((o): o is DirectionalLight => o instanceof DirectionalLight && o.castShadow);
  const shadow = sun?.shadow.intensity ?? 1;
  const { smoothstep } = MathUtils;
  let previous: number[] = [];
  function arrange(gap: number, shot: Shot) {
    const focus = shot.focus!;
    const [posts, eaves, angle, innerCorner, dougong, shrine, arm, ang] = focus;
    // 全殿中已隐去的构件不应在第一帧淡入时就投下全黑的影子。
    const roof = 1 - Math.max(shot.open, shot.plan, shot.detail);
    const shadowRoof = 1 - smoothstep(roof, .04, .27) + smoothstep(roof, .37, .89);
    if (sun) sun.shadow.intensity = shadow * shadowRoof *
      (1 - smoothstep(shot.plan, .33, .93)) * (1 - smoothstep(shot.detail, .08, .59) + smoothstep(shot.detail, .65, 1));
    model.layers['屋面'].userData.aoReveal = smoothstep(roof, .45, .94);
    // 讲解卡切换不打断上一根柱或上一跳的着色，滚动停住时保留当下的混合比例。
    if (focus.some((v, i) => i < 6 && v !== previous[i])) {
      const strength = posts + eaves + angle + innerCorner + dougong + shrine;
      spot.set(strength ? m => {
        const { part, col } = m.userData;
        const column = col === front.id ? eaves : col === corner.id ? angle : col === gold.id ? innerCorner : 0;
        const altar = part === 'neizhu' ? 0 : part === 'fotan' ? .45 * posts : .86 * (posts + shrine);
        const bracket = hall.table.parts[part]?.layer === '铺作' ? 0 : .85 * dougong;
        return 1 - .9 * (eaves + angle + innerCorner - column) - altar - bracket;
      } : null, 0, strength);
      spot.tick(true);
    }
    if (arm !== previous[6] || ang !== previous[7]) {
      for (const { mat, part, plain, accent } of wood) {
        const lit = part === 'huagong' ? arm : part === 'ang' ? ang : 0;
        mat.color.copy(plain).lerp(accent, lit);
        mat.emissive.copy(mat.color).multiplyScalar(.1 + .22 * lit);
      }
    }
    previous = focus;
    details.userData.inPlace = gap < 0;
    // 斗拱留在原柱头，只有藻井教具需要做分层演示。
    stage.controls.maxPolarAngle = gap > 0 ? Math.PI - .0001 : Math.PI * .62;
    set.visible = gap < 0;
    diagram.visible = gap > 0;
    if (diagram.visible) ceiling.arrange(gap);
  }
  const brackets = (s: string) => ['between', 'arm', 'ang'].includes(s);
  const abstract = (s: string) => s === 'forms' || s === 'tiers';
  const point = (k: number) => {
    const tip = k ? 12 * F.fen : 0;
    const y = T(k) + F.cai / 2 - drop(k) - (k ? 6 * F.fen + F.angSlope * tip : 0);
    return pt(front.x, PU_TOP + y / 1000, Db + (F.jumps[k] + tip) / 1000);
  };
  const cm = (dia: number) => Math.round(dia * 100) + ' 厘米';
  const panel = document.createElement('div');
  panel.className = 'sq-tools';
  wrap.querySelector('.hy-lines')!.append(panel);
  const section = document.createElement('div');
  section.className = 'sq-sizes';
  section.setAttribute('role', 'group');
  section.ariaLabel = '同比例柱径对照';
  const buttons = sizes.map(({id, name, col}) => {
    const b = document.createElement('button');
    const circle = document.createElement('i');
    circle.style.width = (col.dia / gold.dia * 2.2) + 'em';
    b.append(circle, name + ' ' + cm(col.dia));
    b.onclick = () => parent.postMessage({ type: 'jc-select', action: id }, location.origin);
    section.append(b);
    return b;
  });
  const tiers = document.createElement('div');
  tiers.className = 'sq-tiers';
  tiers.setAttribute('role', 'group');
  tiers.ariaLabel = '从下往上看五层承托';
  let chosen = -1, picked = -1;
  const tierButtons = [...'一二三四五'].map((n, i) => {
    const b = document.createElement('button');
    b.textContent = n;
    b.ariaLabel = '第' + n + '层';
    b.onclick = () => {
      chosen = chosen === i ? -1 : i;
      updateTiers();
    };
    tiers.append(b);
    return b;
  });
  function updateTiers() {
    tierButtons.forEach((b, i) => b.ariaPressed = String(i === chosen));
    ceiling.select(mode() === 'tiers' ? chosen : -1);
  }
  const note = document.createElement('span');
  note.className = 'sq-note';
  panel.append(section, tiers, note);

  function pose(s: string, tilted: boolean): Shot {
    const shot = cameraShot(s, tilted);
    shot.focus = [
      +['plan', 'posts', 'aisle'].includes(s), ...sizes.map(v => +(s === v.id)),
      +(brackets(s) || s === 'innerEave'), +(s === 'shrine'), +(s === 'arm'), +(s === 'ang'),
    ];
    // 由神龛仰视藻井时沿两端机位的实际高度前进，避免相机拐入月台。
    shot.keepHeight = abstract(s);
    return shot;
  }
  function cameraShot(s: string, tilted: boolean): Shot {
    // 矮窗给视角条和模型入口留空，月台前沿也应完整入画。
    const low = area().h < 480;
    if (s === 'facade') return frame(pt(0, 6.9, Db * .26), new V(0, .06, 1), Wb * 3.09, Db * (low ? 4.94 : 4.15), 31);
    if (s === 'entryCorner') return frame(pt(0, 6.8, Db * .28), new V(-.78, .32, 1), Wb * 3.34, Db * (low ? 5.26 : 4.25), 32);
    if (s === 'overview') return frame(pt(0, 5, Db * .28), new V(-.28, 1, .49), Wb * (stage.inset.bottom ? 3.77 : 3.37), Db * (low ? 6.35 : 5.45), 31);
    if (s === 'plan') return frame(pt(0, 0), tilted ? new V(.24, 1, .52) : new V(0, 1, .001), Wb * 2.55, Db * 3.45, 24, 1);
    if (s === 'posts') return frame(pt(0, 2, -Db * .21), tilted ? new V(.31, 1, .55) : new V(0, 1, .32), Wb * 1.88, Db * 2.6, 22, .48, 0, 1);
    if (s === 'aisle') return frame(pt(0, 2.3, -1), new V(.03, .07, 1), Wb * 1.68, colH * 1.7, 45, 0, 0, 1);
    const size = sizes.find(v => v.id === s);
    if (size) {
      const c = size.col;
      const d = s === 'corner' ? .74 : s === 'gold' ? .24 : -.2;
      return frame(pt(c.x, c.top * (stage.inset.bottom ? .43 : .31), c.z), new V(tilted ? d - .48 : d, .18, 1), width * 1.65, c.top * 1.81, 30, 0, 0, 1);
    }
    if (s === 'between' || s === 'innerEave') return frame(pt(0, PU_TOP + .37, Db + .45), new V(tilted ? .52 : .025, -.26, 1), width * 1.6, 4.15, 32, 0, 0, +(s === 'innerEave'));
    if (s === 'arm' || s === 'ang') {
      const q = pt(front.x, PU_TOP + T(2) / 1000, Db + F.jumps[0] / 1000);
      return frame(q, new V(1, s === 'arm' ? -.12 : -.04, tilted ? .78 : s === 'arm' ? .32 : .03), 4.23, 2.87, 27, 0, 1, 1, -1);
    }
    if (s === 'shrine') return frame(pt(0, 3.3, altarZ), new V(tilted ? -.24 : 0, .045, 1), Wb * 1.62, colH * 2.06, 57, 0, 0, 1);
    if (s === 'forms') return frame(origin, new V(0, -1, .001), 7.75, 4.65, 55, 0, 1, 1, .24);
    if (s === 'tiers') return frame(origin, new V(.09, -.24, 1), 7.65, 4.82, 39, 0, 1, 1, .49);
    return frame(pt(0, 6.3, Db * .32), new V(-.65, .36, 1), Wb * 3.42, Db * 3.72, 35);
  }
  function change() {
    const s = mode();
    // 拆结构时略去挡在铺作和神坛前的匾额，整殿外观仍按现状展示。
    for (const mesh of plaque) mesh.visible = s === 'overview';
    section.hidden = !sizes.some(v => v.id === s);
    buttons.forEach((b, i) => b.ariaPressed = String(sizes[i].id === s));
    tiers.hidden = s !== 'tiers';
    note.textContent = abstract(s) ? '藻井形制示意 · 非实测复原' : s === 'posts' || s === 'plan' ? '金柱位置为推测' : '';
    note.hidden = !note.textContent;
    updateTiers();
  }
  function draw() {
    const s = mode();
    const { l, w, t, h, mini } = area();
    wrap.style.setProperty('--in-left', l + 'px');
    panel.style.left = l + w / 2 + 'px';
    panel.style.top = t + h - (stage.inset.bottom ? 7 : 56) + 'px';
    if (s === 'plan' || s === 'posts') {
      const floor = (x: number, z: number): XY => project(pt(x, .12, z));
      if (s === 'plan') {
        for (const x of XS) line(floor(x, Db), floor(x, -Db), 'soft');
        for (const z of ZS) line(floor(-Wb, z), floor(Wb, z), 'soft');
        add(`<path class="stripe" d="M${[floor(-Wb, 0),floor(Wb,0),floor(Wb,Db),floor(-Wb,Db)].join('L')}Z"/>`);
        for (const c of COLUMNS) dot(floor(c.x, c.z), c.inner ? 5 : 3.6, c.inner ? '' : 'weak');
        tag('礼拜空间', floor(0, Db / 2), 'aisle', 'note');
        tag('八根金柱', [l + w * .5, t + Math.max(54, h * .18)], 'posts', 'hot', floor(inner[3].x,inner[3].z));
      } else {
        inner.forEach((c, i) => {
          const [x,y] = project(pt(c.x, c.top, c.z));
          add(`<g role="button" tabindex="0" class="sq-pin" data-post="${i}" aria-label="金柱 ${i+1}" aria-pressed="${i === picked}"><circle cx="${x}" cy="${y}" r="${mini ? 10 : 13}"/><text x="${x}" y="${y}">${i+1}</text></g>`);
        });
        tag(picked < 0 ? '八根金柱' : '金柱 · ' + (picked+1), [l + w / 2, t + Math.max(54, h * .19)], '', 'hot');
      }
    } else if (s === 'aisle' || s === 'shrine') {
      mark('神坛', .74, .73, pt(0, fotanH, altarZ), '', 'hot');
      mark('金柱', .79, .24, pt(gold.x, colH * .57, gold.z), 'posts');
    } else if (brackets(s)) {
      if (s === 'between') {
        for (const dir of [-1,1]) mark('补间铺作', dir < 0 ? .23 : .77, .24, pt(dir * width / 6, PU_TOP+.13, Db+.15), 'arm', 'hot');
      } else {
        mark('华栱 · 一跳', .52, .81, point(0), 'arm', s === 'arm' ? 'hot' : '');
        if (s === 'ang') {
          mark('下昂 · 二跳', .32, .24, point(1), '', 'hot');
          mark('下昂 · 三跳', .13, .73, point(2), '', 'hot');
        }
      }
    } else if (abstract(s)) {
      for (const sign of [-1,1]) {
        const [x] = project(origin.clone().add(new V(sign * ceiling.spacing,0,0)));
        tag(sign < 0 ? '圆形' : '八角形', [x, t + Math.max(56, h * .115)], '', 'note');
      }
    } else {
      const size = sizes.find(v => v.id === s);
      if (size) {
        const {col} = size;
        mark(size.name + ' · ' + cm(col.dia), .73, .33, pt(col.x, col.top*.6, col.z), '', 'hot');
      }
    }
  }
  const enter = startMotion(pose, draw, change, arrange, undefined, {
    reveal(layer, open) {
      const k = 1 - open;
      if (details.userData.inPlace && layer === '墙门窗') return Math.sqrt(smoothstep(k, .02, .74));
      if (layer === '墙门窗') return Math.sqrt(smoothstep(k, .08, .64));
      if (layer === '槫' || layer === '椽') return Math.sqrt(smoothstep(k, .27, .84));
      if (layer === '屋面') return smoothstep(k, .36, .97);
      return 1;
    },
    approachCorner: 'entryCorner',
    view: s => s === 'plan' || s === 'posts' ? '俯视' : brackets(s) ? s === 'between' ? '檐下' : '侧看' : sizes.some(v => v.id === s) || s === 'shrine' ? '正面' : '',
    via(a,b) {
      // 从双下昂退回明间时保持殿身敞开，避免短暂合上屋顶和墙面。
      if ([a,b].includes('shrine') && [a,b].some(s => s === 'ang' || s === 'arm')) return 'innerEave';
      if (brackets(a) !== brackets(b) && [a,b].some(s => s === 'ang' || s === 'arm')) return 'between';
      if (abstract(a) !== abstract(b) && ![a,b].includes('shrine')) return 'shrine';
    },
  });
  function pick(e: Event) {
    const el = (e.target as Element).closest<SVGGElement>('[data-post]');
    if (!el || mode() !== 'posts') return;
    e.preventDefault();
    const n = Number(el.dataset.post);
    picked = n === picked ? -1 : n;
    invalidate();
    if (e.type === 'keydown') requestAnimationFrame(() => wrap.querySelector<SVGGElement>(`[data-post="${n}"]`)?.focus({preventScroll:true}));
  }
  wrap.addEventListener('click', pick);
  wrap.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') pick(e); });
  return enter;
};
