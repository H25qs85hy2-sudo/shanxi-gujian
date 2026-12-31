import { drawQR, loadImage, loadSeal, SITE, tinted } from '../share/canvas';
import { arrange, formatMeters, opacityFor, PERSON, PERSON_BODY, PERSON_WIDTH, type Mode, type Shape, type Side } from './layout';

interface ComparisonItem {
  name: string;
  era: string;
  precision: string;
  shape: Shape;
  /** 颜色变量名，和页面上一样 */
  tint: string;
}

const WIDTH = 1080;
const INSET = 54;
const CONTENT = WIDTH - 2 * INSET;
const QR_SIZE = 245;
const SEAL_SIZE = 84;
/** 剪影从这里往下画 */
const TOP = 262;
/** 一排剪影最高画多高 */
const MAX_ROW = 760;
/** 并排超过这么多座就分两排，名字写在剪影下面 */
const ONE_ROW = 4;
const TITLE = '同比例对比';
const CREDIT = '模型最宽处 × 总高，含台基。尺寸依据见各模型页';
const ROUGH = '标“示意”的模型不少尺寸是推测，只看大概';
const SCAN = '扫码打开这一组，还能换着比';
const PERSON_LABEL = `${PERSON} 米`;

/** 按次序分成两排，让宽的那一排尽量窄（剪影才画得大） */
function split(shapes: Shape[]) {
  const span = (list: Shape[]) => arrange(list, false).spanW;
  const cuts = shapes.slice(1).map((_, i) => i + 1);
  const widest = (cut: number) => Math.max(span(shapes.slice(0, cut)), span(shapes.slice(cut)));
  return cuts.reduce((best, cut) => widest(cut) < widest(best) ? cut : best);
}

export async function drawComparison(items: ComparisonItem[], side: Side, mode: Mode, url: string, cutAt = 0.5): Promise<Blob> {
  const overlay = mode !== 'row';
  const subtitle = `${side === 'front' ? '正面' : '侧面'} · ${mode === 'split' ? '拉线对照' : overlay ? '叠在一起' : '并排'}`;
  const credit = items.some((item) => item.name.includes('木塔')) ? '模型最宽处 × 总高，含台基。木塔含月台，伸出量为推测' : CREDIT;
  const note = items.some((item) => item.precision === '示意') ? ROUGH : '';
  const rows = items.map(({ name, era, precision, shape }) => ({
    name, era, details: `${formatMeters(shape.w)} × ${formatMeters(shape.h)} 米 · ${precision}`,
  }));
  const css = getComputedStyle(document.documentElement);
  const variable = (name: string) => css.getPropertyValue(name).trim();
  const ink = variable('--ink');
  const paper = variable('--paper');
  const accent = variable('--accent');
  const muted = variable('--muted');
  const font = variable('--font-serif');
  const fontFace = (token: string, weight: number) => `${weight} ${2 * Number.parseFloat(variable(token))}px ${font}`;
  const text = [TITLE, subtitle, SITE, credit, SCAN, note, PERSON_LABEL, '红色小人高；', ...rows.flatMap(Object.values)].join('');
  const [images, seal] = await Promise.all([
    Promise.all(items.map(({ shape }) => loadImage(shape.url))),
    loadSeal(),
    document.fonts.load(fontFace('--fs-3xl', 700), text),
    document.fonts.load(fontFace('--fs-sm', 400), text),
  ]);

  // 每一排各有一条地平线，所有剪影和人共用一个比例
  const twoRows = !overlay && items.length > ONE_ROW;
  const cut = twoRows ? split(items.map(({ shape }) => shape)) : items.length;
  const lines = [items.slice(0, cut), items.slice(cut)].filter((list) => list.length)
    .map((list) => ({ list, ...arrange(list.map(({ shape }) => shape), overlay) }));
  const scale = Math.min(...lines.map(({ spanW, spanH }) => Math.min(CONTENT / spanW, MAX_ROW / spanH)));
  const rowGap = twoRows ? 100 : 70;
  let bottom = TOP;
  const grounds = lines.map(({ spanH }) => {
    const ground = bottom + spanH * scale;
    bottom = ground + rowGap;
    return ground;
  });
  const cols = Math.min(2, items.length);
  const colW = (CONTENT - (cols - 1) * 36) / cols;
  const rowH = 104;
  const legendTop = bottom;
  const footer = legendTop + Math.ceil(items.length / cols) * rowH + (note || twoRows ? 66 : 28);
  // 图多高看内容，不留空白
  const height = Math.ceil(footer + 24 + QR_SIZE + INSET);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建对比图画布');

  ctx.textBaseline = 'middle';
  const print = (text: string, x: number, y: number, token: string, color: string, maxWidth = CONTENT, weight = 400) => {
    ctx.font = fontFace(token, weight);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, maxWidth);
  };
  const rule = (y: number) => {
    ctx.fillStyle = variable('--line-strong');
    ctx.fillRect(INSET, y, CONTENT, 2);
  };

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, WIDTH, height);
  print(TITLE, INSET, 106, '--fs-3xl', ink, CONTENT, 700);
  print(subtitle, INSET, 178, '--fs-md', accent);
  rule(222);

  const tints = items.map(({ tint }) => variable(tint));
  // 叠在一起时大的先画、淡，小的后画、实，和页面上一样
  const area = ({ shape }: ComparisonItem) => shape.w * shape.h;
  lines.forEach(({ list, lefts, spanW }, line) => {
    const start = line ? cut : 0;
    const ground = grounds[line];
    const left = (WIDTH - spanW * scale) / 2;
    const order = list.map((_, n) => n);
    if (overlay) order.sort((a, b) => area(list[b]) - area(list[a]));
    const divider = left + (PERSON_WIDTH + 3 + (spanW - PERSON_WIDTH - 3) * cutAt) * scale;
    order.forEach((n, depth) => {
      const { shape, precision } = list[n];
      const w = shape.w * scale;
      const h = shape.h * scale;
      ctx.save();
      if (mode === 'split') {
        ctx.beginPath();
        ctx.rect(n ? divider : 0, 0, n ? WIDTH - divider : divider, height);
        ctx.clip();
      } else ctx.globalAlpha = opacityFor(overlay, precision, list.length > 1 ? depth / (list.length - 1) : 1);
      ctx.drawImage(tinted(images[start + n], w, h, tints[start + n]), left + lefts[n] * scale, ground - h, w, h);
      ctx.restore();
    });

    ctx.save();
    if (mode === 'split') {
      ctx.fillStyle = paper;
      ctx.fillRect(divider - 2, TOP, 4, ground - TOP);
      ctx.fillStyle = accent;
      ctx.fillRect(divider, TOP, 1, ground - TOP);
    }
    ctx.translate(left, ground - PERSON * scale);
    ctx.scale(PERSON_WIDTH * scale / 30, PERSON * scale / 85);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(15, 7, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fill(new Path2D(PERSON_BODY));
    ctx.restore();
    ctx.fillStyle = variable('--ink-2');
    ctx.fillRect(left, ground, spanW * scale, 2);
    if (!twoRows) print(PERSON_LABEL, left, ground + 24, '--fs-xs', accent);
    else {
      ctx.textAlign = 'center';
      list.forEach(({ name, shape }, n) => {
        const w = shape.w * scale;
        const x = left + lefts[n] * scale;
        ctx.font = fontFace('--fs-xs', 700);
        // 小殿的名字比剪影宽，两头别出画
        const half = ctx.measureText(name).width / 2;
        print(name, Math.min(WIDTH - INSET - half, Math.max(INSET + half, x + w / 2)), ground + 24, '--fs-xs', ink, CONTENT, 700);
      });
      ctx.textAlign = 'left';
    }
  });

  rows.forEach(({ name, era, details }, n) => {
    const x = INSET + n % cols * (colW + 36);
    const y = legendTop + Math.floor(n / cols) * rowH;
    ctx.fillStyle = tints[n];
    ctx.fillRect(x, y - 7, 14, 14);
    print(name, x + 24, y, '--fs-ui', ink, colW - 24, 700);
    print(era, x + 24, y + 27, '--fs-xs', muted, colW - 24);
    print(details, x + 24, y + 54, '--fs-xs', muted, colW - 24);
  });
  const remarks = [twoRows ? `红色小人高 ${PERSON} 米` : '', note].filter(Boolean).join('；');
  if (remarks) print(remarks, INSET, footer - 30, '--fs-xs', variable('--ochre'));

  rule(footer);
  const qrX = WIDTH - INSET - QR_SIZE;
  const qrY = footer + 24;
  drawQR(ctx, url, qrX, qrY, QR_SIZE, ink, variable('--surface'));
  const siteX = INSET + (seal ? SEAL_SIZE + 22 : 0);
  if (seal) ctx.drawImage(seal, INSET, qrY + 28, SEAL_SIZE, SEAL_SIZE);
  print(SITE, siteX, qrY + 50, '--fs-lg', ink, qrX - siteX - 24, 700);
  print(SCAN, siteX, qrY + 94, '--fs-ui', muted, qrX - siteX - 24);
  print(credit, INSET, qrY + 186, '--fs-sm', muted, qrX - INSET - 24);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('无法导出对比图')), 'image/png');
  });
}
