import { Color, DirectionalLight, Group, MathUtils, Mesh, MeshStandardMaterial } from 'three';
import { board, V, type Guide } from '../model/huayan';
import type { Shot } from '../model/huayan-motion';
import { fadeGroup } from '../model/reading-layers';
import { derive, frameAndBay, type Column } from '../wudian/hall';
import type { ModelTable } from '../model/kit';
import table from '../../data/models/jiwang.json';
import './reading.css';

const isFrame = (s: string) => ['section', 'posts', 'beams'].includes(s);
const onPost = (s: string) => s === 'post' || s === 'head';
const inBay = (s: string) => s === 'between' || s === 'tip';
const close = (s: string) => onPost(s) || inBay(s);
const wide = (s: string) => s === 'overview' || s === 'survey' || s === 'inscription' || s === 'whole';

export const jiwang: Guide = (...args) => {
  const [wrap, stage, model] = args;
  const { details, pt, shotFrame: frame, mode, area, spot, mark, tag, project, invalidate, startMotion } = board(...args);
  const hall = derive(table as unknown as ModelTable);
  const { NI, Wb, Db, F, T, PU_TOP, LEVELS, yR, zR, TU, REACH } = hall;
  const { row, left, right, mid, support, post, between, bay, frame: beams } = frameAndBay(hall, model, NI / 2);
  const width = right.x - left.x;
  const rise = yR[yR.length - 1];
  const beamY = (LEVELS[0].bot + LEVELS[0].top) / 2;
  const center = (x: number) => pt(x, PU_TOP + T(1) / 1000, Db + REACH * .42);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clay = new Color(0xcbbda7), red = new Color(0xa34b2b);
  const timbers: { mat: MeshStandardMaterial; base: Color; tint: Color; part: string; jump?: number; col?: string; light: number }[] = [];
  const column = (c: Column) => {
    const source = model.meshes.find(m => m.userData.col === c.id)!;
    const mesh = new Mesh(source.geometry, source.userData.material);
    mesh.userData = { col: c.id, part: source.userData.part };
    mesh.position.copy(source.position);
    return mesh;
  };
  // 各组都在原位。只复制材质，避免高亮和淡出影响整殿。
  details.position.copy(model.group.position);
  details.userData.inPlace = true;
  details.userData.scrub = true;
  const group = (meshes: Mesh[]) => {
    const g = new Group();
    details.add(g);
    for (const mesh of meshes) {
      const mat = (mesh.material as MeshStandardMaterial).clone();
      mat.clippingPlanes = null;
      const { part, jump, col } = mesh.userData;
      // 侧看时，等厚的两跳与耍头侧面共面。纵深次序与三清殿一致。
      if (jump) {
        mat.polygonOffset = true;
        mat.polygonOffsetUnits = -8 * (F.jumps.length + 1 - jump);
      }
      mesh.material = mat;
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      timbers.push({ mat, base: mat.color.clone(), tint: mat.color.clone(), part, jump, col, light: 0 });
    }
    return fadeGroup(g, true);
  };
  const rowFade = group([...beams, ...row.slice(1).map(column)]);
  const frontFade = group([column(left), ...support]);
  const bayFade = group([...bay, column(right)]);
  const postFade = group(post), betweenFade = group(between);
  // 1 是进深一缝，2 是前檐一间，3 是单朵。退至两朵同框再平移，避免相机穿过邻朵。
  const sun = stage.scene.children.find((o): o is DirectionalLight => o instanceof DirectionalLight && o.castShadow);
  const shadowStrength = sun?.shadow.intensity ?? 1;
  let lastSurvey = -1, lastInk = -1;
  function arrange(gap: number, shot: Shot) {
    // 半透明屋顶也会投下完整阴影。椽、瓦接入时先柔化直射阴影，再随屋顶合拢恢复烘焙遮蔽。
    const k = 1 - shot.open;
    if (sun) sun.shadow.intensity = shadowStrength * (1 - MathUtils.smoothstep(k, .04, .27) + MathUtils.smoothstep(k, .37, .89));
    model.layers['屋面'].userData.aoReveal = MathUtils.smoothstep(k, .45, .94);
    const [survey, ink] = shot.focus ?? [0, 0];
    if (survey !== lastSurvey || ink !== lastInk) {
      lastSurvey = survey;
      lastInk = ink;
      spot.set(survey || ink ? m => {
        const part = m.userData.part;
        const frame = ['梁架', '柱'].includes(hall.table.parts[part].layer);
        return 1 - (frame ? 0 : .64 * survey) - (part === 'tuan' ? 0 : .8 * ink);
      } : null, 0, survey + ink);
      spot.tick(true);
    }
    const front = MathUtils.smoothstep(gap, 1, 2);
    const single = MathUtils.smoothstep(gap, 2, 2.76);
    const across = MathUtils.smoothstep(stage.controls.target.x, left.x, mid.x);
    rowFade(1 - front);
    frontFade(1 - single);
    bayFade(front * (1 - single));
    postFade(1 - across * single);
    betweenFade(front * (1 - (1 - across) * single));
  }

  // 下方按钮只改变着色。转动视角、换到另一朵，都能继续对照同一跳。
  const bar = document.createElement('div');
  bar.className = 'jw-jumps';
  bar.setAttribute('role', 'group');
  bar.ariaLabel = '逐跳对照';
  wrap.querySelector('.hy-lines')!.append(bar);
  let selected = 0;
  const buttons = ['两跳同看', '第一跳', '第二跳'].map((text, i) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.onclick = () => {
      selectJump(i);
      parent.postMessage({ type: 'jump-state', k: i, playing: false }, location.origin);
    };
    bar.append(b);
    return b;
  });
  function selectJump(index: number) {
    selected = index;
    change();
    invalidate();
  }
  window.addEventListener('message', (e) => {
    if (e.origin === location.origin && e.source === parent && e.data?.cmd === 'jw-jump' && [1, 2].includes(e.data.k))
      selectJump(e.data.k);
  });
  let tinting = false;
  function change() {
    const s = mode();
    const count = s === 'post' || s === 'between';
    bar.hidden = !count;
    bar.ariaLabel = s === 'post' ? '柱头铺作逐跳对照' : '补间铺作逐跳对照';
    buttons.forEach((b, i) => b.ariaPressed = String(i === selected));
    for (const item of timbers) {
      const { part, jump, col, base, tint } = item;
      const lit = s === 'posts' ? !!col : s === 'beams' ? part === 'rufu' :
        s === 'head' ? part === 'shuatou' : s === 'tip' ? part === 'ang' :
        s === 'pair' ? part === 'shuatou' || part === 'ang' :
        count ? !!jump && (!selected || jump === selected) : s === 'bay' && !!jump;
      tint.copy(base).lerp(lit ? red : clay, lit ? .72 : s === 'section' || s === 'bay' ? .32 : .78);
      item.light = lit ? .42 : .16;
    }
    tinting = true;
  }
  stage.beforeRender.push(() => {
    if (!tinting) return;
    tinting = false;
    for (const { mat, tint, light } of timbers) {
      mat.color.lerp(tint, still ? 1 : .27);
      if (Math.abs(mat.color.r - tint.r) + Math.abs(mat.color.g - tint.g) + Math.abs(mat.color.b - tint.b) < .001) mat.color.copy(tint);
      else tinting = true;
      mat.emissive.copy(mat.color).multiplyScalar(light);
    }
  });
  function pose(s: string, tilt: boolean): Shot {
    const x = left.x;
    // 正面起步，向一缝梁架的侧视方向环绕。第三站先露出整架，避免跨过屋顶直接切入单缝。
    const {w,h} = area();
    const low = h < 470;
    const compact = w <= 520 && h < 265;
    if (still && s === 'overview')
      return frame(pt(0, rise * .47), new V(-.68, .29, 1), Wb * 3.36, rise * 2.12, 32);
    if (s === 'facade') return frame(pt(0, rise * (compact ? .54 : .46)), new V(.001, .16, 1), Wb * (compact ? 3.86 : 3.45), rise * (compact ? 2.93 : low ? 2.4 : 1.95), 29);
    if (s === 'entryCorner') return frame(pt(0, rise * (compact ? .43 : .45)), new V(.72, .34, 1), Wb * 3.67, rise * (compact ? 3.72 : low ? 3.1 : 2.49), 29);
    if (s === 'overview') return frame(pt(0, rise * (low ? .35 : .39)), new V(1, .42, .55), Wb * 3, rise * (compact ? 3.12 : low ? 2.78 : 2.32), 26, 0, 0, 1);
    if (isFrame(s)) {
      const higher = s === 'beams';
      const dir = new V(1, s === 'section' ? .24 : .035, tilt ? .57 : s === 'section' ? .34 : .001);
      return frame(pt(x, higher ? beamY : rise * .47), dir, Db * (higher ? 2.56 : 2.82), rise * (higher ? .91 : 1.38), 25, 0, 1, 1, 1);
    }
    if (s === 'joint') return frame(pt(x, beamY - .42, (Db + row[1].z) / 2), new V(1, .12, .65), width * 1.88, 6, 30, 0, 1, 1, 1.12);
    if (s === 'bay' || s === 'pair') {
      const low = s === 'pair';
      return frame(pt(mid.x, low ? PU_TOP + .36 : left.top + .03, Db), new V(tilt ? -.36 : .001, low ? -.26 : -.08, 1),
        width * 1.63, low ? 5.13 : 6.26, 29, 0, 1, 1, 2);
    }
    if (s === 'glide') return frame(center((x + mid.x) / 2), new V(.43, -.18, 1), width * 1.12, 3.5, 33, 0, 1, 1, 2);
    if (close(s)) {
      const end = s === 'head' || s === 'tip';
      const target = center(onPost(s) ? x : mid.x);
      if (end) target.z += REACH * .52;
      return frame(target, new V(1, end ? -.22 : -.08, tilt ? .84 : end ? .43 : .09),
        end ? 3.04 : 3.29, end ? 2.24 : 2.35, 26, 0, 1, 1, 3);
    }
    if (s === 'survey') return { ...frame(pt(0, rise * .43), new V(.68, tilt ? .87 : .49, 1), Wb * 2.98, rise * 2.1, 32, 0, 0, 1), focus: [1, 0] };
    if (s === 'inscription') return { ...frame(pt(mid.x, yR[1] - TU, zR[1]), new V(tilt ? -.48 : .08, .86, 1), width * 1.76, 5.5, 35, 0, 0, 1), focus: [0, 1] };
    return frame(pt(0, rise * .47), new V(tilt ? -.68 : 0, .29, 1), Wb * 3.36, rise * 2.12, 32);
  }
  const tip = (x: number, k: number, ang = false) => {
    const extra = ang ? 12 * F.fen : 0;
    const y = T(k) + F.cai * .55 - (ang ? 6 * F.fen + F.angSlope * extra : 0);
    return pt(x, PU_TOP + y / 1000, Db + (F.jumps[k] + extra) / 1000);
  };
  const head = pt(left.x, PU_TOP + (T(2) + F.cai * .48) / 1000, Db + REACH + 17 * F.fen / 1000);
  function draw() {
    const s = mode();
    const { l, t, w, h, mini } = area();
    wrap.style.setProperty('--in-left', l + 'px');
    bar.style.left = l + w / 2 + 'px';
    bar.style.top = t + h - (stage.inset.bottom ? 9 : 58) + 'px';
    if (s === 'section') {
      mark('前檐', .28, .78, pt(left.x, left.top * .6, Db), 'posts');
      mark('后檐', .74, .78, pt(left.x, left.top * .6, -Db), 'posts');
      mark('厅堂梁架', .26, .24, pt(left.x, beamY, (Db + row[1].z) / 2), 'beams', 'hot');
    } else if (s === 'posts') {
      row.forEach((c, i) => {
        const foot = project(pt(c.x, .12, c.z));
        tag(['前檐柱','内柱','内柱','后檐柱'][i], [foot[0], foot[1] + (mini ? 18 : 27)], '', 'hot', foot);
      });
    } else if (s === 'beams') {
      for (const sign of [1, -1]) mark(sign > 0 ? '前乳栿' : '后乳栿', sign > 0 ? .21 : .79, .28,
        pt(left.x, beamY, sign * (Db + row[1].z) / 2), '', 'hot');
    } else if (s === 'bay') {
      mark('柱头铺作', .18, .21, center(left.x), 'post', 'hot');
      mark('补间铺作', .64, .21, center(mid.x), 'between', 'hot');
    } else if (s === 'post' || s === 'between') {
      const x = onPost(s) ? left.x : mid.x;
      mark('一跳 · 华栱', h < 265 ? .78 : .61, h < 265 ? .66 : .74, tip(x, 0), '', selected === 2 ? '' : 'hot');
      mark(onPost(s) ? '二跳 · 华栱' : '二跳 · 下昂', .22, .28, tip(x, 1, inBay(s)), '', selected === 1 ? '' : 'hot');
    } else if (s === 'head' || s === 'tip') {
      mark(onPost(s) ? '耍头' : '昂头', .2, .25, onPost(s) ? head : tip(mid.x, 1, true), '', 'hot');
      tag('端头轮廓为示意', [l + w / 2, t + h * .81], '', 'note');
    } else if (s === 'pair') {
      mark('柱头 · 耍头', .19, .73, head, 'head', 'hot');
      mark('补间 · 昂头', .63, .73, tip(mid.x, 1, true), 'tip', 'hot');
    } else if (s === 'survey') {
      mark('梁架', .26, .23, pt(left.x, beamY, row[1].z * 1.4), '', 'hot');
    } else if (s === 'inscription') {
      mark('明间下平槫', .61, .28, pt(mid.x, yR[1] - TU / 2, zR[1]), '', 'hot');
      tag('题记在槫下方的襻间枋上', [l + w * .5, t + h * .76], '', 'note');
    }
  }
  return startMotion(pose, draw, change, arrange, undefined, {
    // 镜头离开明间后，先合墙身，再接椽架和瓦面。补偿多层瓦件混合时的叠色。
    reveal(layer, open) {
      const k = 1 - open;
      if (layer === '墙门窗') return Math.sqrt(MathUtils.smoothstep(k, .08, .64));
      if (layer === '椽') return Math.sqrt(MathUtils.smoothstep(k, .27, .84));
      if (layer === '屋面') return MathUtils.smoothstep(k, .36, .97);
      return 1;
    },
    approachCorner: 'entryCorner',
    view: s => isFrame(s) || close(s) ? '侧看' : s === 'inscription' ? '俯看' : s === 'pair' ? '仰看' : s === 'overview' ? '' : s === 'survey' ? '全景' : '正面',
    via(a, b) {
      if (close(a) && close(b) && onPost(a) !== onPost(b)) return 'glide';
      if ((isFrame(a) && b === 'bay') || (isFrame(b) && a === 'bay')) return 'joint';
      if ((close(a) && (wide(b) || isFrame(b))) || (close(b) && (wide(a) || isFrame(a)))) return 'bay';
    },
  });
};
