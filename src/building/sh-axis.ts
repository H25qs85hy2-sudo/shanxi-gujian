// 以参观顺序组织的轴测插画。图中长度仅用于排版，不能当作院落实测图。
type Pt = [number, number];
const n = (x: number) => +x.toFixed(2);
const surfaces = `<defs><linearGradient id="sha-tiles" x2=".1" y2="1"><stop stop-color="#635f57"/><stop offset=".72" stop-color="#a9a596"/><stop offset="1" stop-color="#827966"/></linearGradient>
<linearGradient id="sha-side" x2="1" y2=".15"><stop stop-color="#514d44"/><stop offset="1" stop-color="#827e72"/></linearGradient>
<filter id="sha-blur" x="-.2" y="-.6" width="1.4" height="2.2"><feGaussianBlur stdDeviation="7"/></filter></defs>`;
function hall(index: number, x: number, y: number, scale: number) {
  const gate = index === 0,
    back = index === 2;
  const w = back ? 160 : 142,
    d = back ? 58 : 51,
    h = gate ? 41 : 49,
    base = back ? 22 : gate ? 8 : 14;
  const P = (x: number, z: number, a: number): Pt => [n(x - 0.45 * z), n(0.11 * x + 0.55 * z - a)];
  const path = (v: Pt[], fill: string, c = '#584539', sw = 0.85) =>
    `<path d="M${v.join('L')}Z" fill="${fill}" stroke="${c}" stroke-width="${sw}"/>`;
  const line = (v: Pt[], color: string, sw: number) =>
    `<path d="M${v.join('L')}" fill="none" stroke="${color}" stroke-width="${sw}"/>`;
  function block(
    x: number,
    z: number,
    l: number,
    b: number,
    a: number,
    t: number,
    top: string,
    face: string,
    side: string,
    c = '#69503d',
    sw = 0.55,
  ) {
    const q = (i: number, j: number, k: number) => P(x + (i * l) / 2, z + (j * b) / 2, a + k * t);
    return (
      path([q(-1, 1, 0), q(1, 1, 0), q(1, 1, 1), q(-1, 1, 1)], face, c, sw) +
      path([q(1, 1, 0), q(1, -1, 0), q(1, -1, 1), q(1, 1, 1)], side, c, sw) +
      path([q(1, -1, 1), q(-1, -1, 1), q(-1, 1, 1), q(1, 1, 1)], top, c, sw)
    );
  }
  const stone = (x: number, z: number, l: number, b: number, a: number, t: number) =>
    block(x, z, l, b, a, t, '#dfd3bc', '#c3b59f', '#a08f7a', '#857762');
  const timber = (x: number, z: number, l: number, b: number, a: number, t: number) =>
    block(x, z, l, b, a, t, '#cf9b69', '#9e5536', '#683823', '#553820', 0.5);
  const group = `<g class="sha-hall" data-mode="${['gate', 'middle', 'main'][index]}" transform="translate(${x} ${y}) scale(${scale})" stroke-linejoin="round" stroke-linecap="round">`;
  let art = `<path d="M${[P(-w, -d, 0), P(w + 16, -d - 19, 0), P(w + 11, d, 0), P(-w, d + 5, 0)].join('L')}Z" fill="#684622" opacity=".23" filter="url(#sha-blur)"/>`;
  art += stone(0, 0, w * 2, d * 2, 0, base) + stone(0, 0, w * 2 + 3, d * 2 + 3, base - 2, 2);
  for (let j = -w + 9; j < w; j += 12) art += line([P(j, d, 0), P(j, d, base - 2)], '#9b8b75', 0.45);
  for (let i = 0; i < base / 2; i++) art += stone(0, d + base - i * 2, back ? 91 : 59, 2.3, 0, (i + 1) * 2);
  const W = w - 22,
    D = d - 13;
  art += block(0, 0, W * 2, 2 * D, base, h, '#9c5735', back ? '#b46442' : '#ae5d49', '#8d4b36');
  art += stone(0, D, 2 * W + 2, 2, base, 3);
  const bays = back ? 7 : 5,
    l = (2 * W) / bays;
  for (let i = 0; i <= bays; i++) {
    const a = -W + l * i;
    art += timber(a, D, 4, 5, base + 2, h - 1);
    art += stone(a, D, 6, 6, base, 3);
    if (i < bays) {
      const mid = a + l / 2;
      const central = i === (bays - 1) / 2;
      const window = !gate && !back && Math.abs(mid) < l * 1.2;
      if (central || window || (back && (i === 1 || i === 5))) {
        const off = window && !central ? 12 : 2;
        art += block(
          mid,
          D + 2,
          l * 0.83,
          2,
          base + off,
          h - off - 7,
          '#754329',
          back ? '#41291b' : '#663b28',
          '#654028',
        );
        if (back)
          art += path(
            [
              P(mid - l * 0.39, D + 3, base + 2),
              P(mid - l * 0.39, D + 3, base + h - 18),
              P(mid - l * 0.19, D + 3, base + h - 15),
              P(mid, D + 3, base + h - 11),
              P(mid + l * 0.19, D + 3, base + h - 15),
              P(mid + l * 0.39, D + 3, base + h - 18),
              P(mid + l * 0.39, D + 3, base + 2),
            ],
            '#30231b',
          );
        else {
          for (let j = -5; j <= 5; j++)
            art += line(
              [P(mid + (j * l) / 14, D + 3, base + off + 6), P(mid + (j * l) / 14, D + 3, base + h - 9)],
              '#c48655',
              0.65,
            );
          for (let j = 0; j < 3; j++)
            art += line(
              [P(mid - l * 0.41, D + 3, base + h - 10 - j * 6), P(mid + l * 0.41, D + 3, base + h - 10 - j * 6)],
              '#aa6847',
              0.9,
            );
        }
      } else if (!back) {
        art += block(mid, D + 1, l * 0.84, 1, base + h - 17, 11, '#ab8158', '#633b2b', '#633b2b');
        for (let j = -6; j <= 6; j++)
          art += line(
            [P(mid + (j * l) / 16, D + 2, base + h - 17), P(mid + (j * l) / 16, D + 2, base + h - 6)],
            '#ac805d',
            0.75,
          );
      }
    }
  }
  art += timber(0, 0, 2 * W + 7, D * 2 + 7, base + h - 6, 5);
  const top = base + h;
  for (let i = 0; i <= bays * 2; i++) {
    const a = -W + (l * i) / 2;
    for (let j = 0; j < 3; j++) art += timber(a, D + 3 + j * 2.4, 5 + 5 * j, 6 + j * 2, top + j * 3, 3);
  }
  art += block(0, D + 9, 2 * w - 19, 6, top + 9, 4, '#72442c', '#482e21', '#52301c');
  art += block(0, D + 12, 12, 2, top - 12, 19, '#342615', '#3e3020', '#604833', '#d0a064', 1);
  for (let i = 0; i < 3; i++)
    art += line([P(-2, D + 13, top - 8 + i * 5), P(2, D + 13, top - 7 + i * 5)], '#d9b374', 1.8);
  const A = w + 15,
    B = d + 10,
    L = back ? 84 : gate ? 68 : 54,
    O = top + 17,
    rise = gate ? 35 : 44;
  // 四坡、弯曲檐口、瓦垄与正脊
  function tile(a: number, z: number) {
    const k = Math.max(0, (Math.abs(a) - L) / (A - L), Math.abs(z) / B);
    return P(a, z, O + rise * Math.max(0, 1 - k) ** 1.54 + Math.pow(Math.abs(a) / A, 7) * 9 * (Math.abs(z) / B) ** 2);
  }
  const sample = (a: number, b: number, f: (k: number) => Pt, m = 28) =>
    Array.from({ length: m + 1 }, (_, i) => f(a + ((b - a) * i) / m));
  const right = sample(-B, B, (z) => tile(A, z)),
    front = sample(-A, A, (a) => tile(a, B), 68);
  const hip = (s: number, t: number) => sample(0, 1, (k) => tile(s * (L + (A - L) * k), t * B * k));
  const edge = [...front, ...right.slice().reverse()];
  art += line(edge, '#3d2b1b', 7) + line(edge, '#ccb18a', 4);
  // 先铺后坡、西山面，再盖东侧与前坡。四个坡面共用同一条垂脊，屋角不留缝。
  const rear = sample(-A, A, (a) => tile(a, -B), 68);
  const left = sample(-B, B, (z) => tile(-A, z));
  art += path([...hip(-1, -1).reverse(), ...hip(1, -1), ...rear.slice().reverse()], 'url(#sha-side)');
  for (let a = -A + 2; a < A; a += 3.15) {
    const p = sample(Math.max(0, (Math.abs(a) - L) / (A - L)), 1, (k) => tile(a, -B * k), 12);
    art += line(p, '#413e39', 1.9) + line(p, '#b5ab95', 0.83);
  }
  art += path([...hip(-1, -1).reverse(), ...hip(-1, 1), ...left.slice().reverse()], 'url(#sha-side)');
  for (let z = -B; z < B; z += 2.6) {
    const a = tile(-(L + ((A - L) * Math.abs(z)) / B), z),
      b = tile(-A, z);
    const p = sample(
      0,
      1,
      (k) => [n(a[0] + (b[0] - a[0]) * k), n(a[1] + (b[1] - a[1]) * k + Math.sin(Math.PI * k) * 0.043 * (a[0] - b[0]))],
      12,
    );
    art += line(p, '#403832', 1.15) + line(p, '#bdb299', 0.52);
  }
  art += line(left, '#58483a', 2.6) + line(left, '#cfb08a', 1);
  art += path([...hip(1, -1).reverse(), ...hip(1, 1), ...right.slice().reverse()], 'url(#sha-side)');
  art += path([...hip(-1, 1).reverse(), ...hip(1, 1), ...front.slice().reverse()], 'url(#sha-tiles)');
  for (let a = -A + 2; a < A; a += 3.15) {
    const p = sample(Math.max(0, (Math.abs(a) - L) / (A - L)), 1, (k) => tile(a, B * k), 9);
    art += line(p, '#443931', 1.7) + line(p, '#c8bda5', 0.73);
    art += `<circle cx="${p.at(-1)![0]}" cy="${p.at(-1)![1]}" r="1.27" fill="#b49a6b" stroke="#473a2a" stroke-width=".7"/>`;
  }
  for (let z = -B; z < B; z += 3.15)
    art += line(
      sample(Math.abs(z) / B, 1, (k) => tile(L + (A - L) * k, z), 9),
      '#afa895',
      0.85,
    );
  for (let j = 1; j < 16; j++) {
    let k = j / 16;
    const a = L + (A - L) * k;
    art += line(
      sample(-a, a, (x) => tile(x, B * k), 24),
      '#4c453c55',
      0.65,
    );
  }
  const ridges = [hip(-1, -1), hip(-1, 1), hip(1, 1), hip(1, -1), [tile(-L, 0), tile(L, 0)]];
  ridges.forEach((p, i) => {
    art +=
      line(p, '#4c3c2e', i === 4 ? 6 : 4.4) +
      line(p, back ? '#ab884a' : '#a2614d', i === 4 ? 4.3 : 3) +
      line(
        p.map(([x, y]) => [x, y - 1]),
        '#edcf92',
        1,
      );
  });
  for (const sign of [-1, 1]) {
    const [xx, yy] = tile(L * sign, 0);
    art += `<g transform="translate(${xx} ${yy}) scale(${sign} 1)"><path d="M-6 1Q-9 -5 -3 -7Q3 -9 0 -17Q12 -12 6 -3L8 2Z" fill="${back ? '#95733b' : '#615f53'}" stroke="#443628"/><path d="M-4 -2Q5 -2 3 -10M-3 -4L-1 -6" fill="none" stroke="#eed391" stroke-width="1.3"/></g>`;
  }
  // 瓦垄和木构的形状始终不变。每座殿保留一幅独立矢量图，让样式更新只作用于
  // 外部的殿身、描脊线和标注。用屋面与台基轮廓接收点击，留白处仍能点到后殿。
  const [leftEdge, topEdge, width, height] = [-232, -172, 464, 248];
  const bounds = [leftEdge, topEdge, width, height].join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds}" stroke-linejoin="round" stroke-linecap="round">${surfaces}${art}</svg>`;
  const hit = [...rear, ...right, P(w, d, 0), P(-w, d, 0), ...left.slice().reverse()];
  art = group + `<image x="${leftEdge}" y="${topEdge}" width="${width}" height="${height}" pointer-events="none" href="data:image/svg+xml,${encodeURIComponent(svg)}"/>`
    + path(hit, 'transparent', 'none');
  art += '<g class="sha-trace">' + ridges.map((p) => (line(p, '#ffecd1', 6) + line(p, '#b03620', 3)).replaceAll('<path ', '<path pathLength="1" ')).join('') + '</g>';
  return art + '</g>';
}
export function axis() {
  return `<svg class="sha-map" viewBox="0 0 664 628" aria-label="善化寺中轴三殿，依进寺顺序自下向上" xmlns="http://www.w3.org/2000/svg">
<path d="M87 600L354 86H415L154 605Z" fill="#c8ad86" opacity=".13"/>
<path d="M120 602L150 546 M182 496L246 371 M270 324L354 165" stroke="#ad442c" stroke-width="2" stroke-dasharray="6 5" />
${hall(2, 356, 166, 1.02)}${hall(1, 256, 360, 0.93)}${hall(0, 165, 536, 0.82)}
${[
  [165, 469, 429],
  [256, 274, 491],
  [356, 59, 550],
]
  .map(
    ([x, y, u], i) =>
      `<g class="sha-line" data-mode="${['gate', 'middle', 'main'][i]}"><path d="M${x} ${y} l44 -27 H${u + 15}" stroke="#fff7e9" fill="none" stroke-width="4"/><path d="M${x} ${y} l44 -27 H${u + 15}" stroke="currentColor" fill="none" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="4.8" fill="currentColor" stroke="#fff9ee" stroke-width="2"/></g>`,
  )
  .join('')}</svg>
${['天王殿', '三圣殿', '大雄宝殿'].map((name, i) => `<button type="button" class="sha-pin" data-mode="${['gate', 'middle', 'main'][i]}" style="left:${[65, 74, 83][i]}%;top:${[70.38, 39.33, 5.1][i]}%"><small>${'一二三'[i]}</small>${name}</button>`).join('')}
<span class="sha-entry">入寺</span>`;
}
