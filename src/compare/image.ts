import qrcode from 'qrcode-generator';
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
const HEIGHT = 1350;
const INSET = 54;
const CONTENT = WIDTH - 2 * INSET;
const QR_SIZE = 176;
const TITLE = '同比例对比';
const SITE = '观晋｜看懂山西古建筑';
const CREDIT = '剪影由本站模型照出，每个尺寸的依据见各模型页';
const ROUGH = '标“示意”的模型不少尺寸是推测，只看大概';
const PERSON_LABEL = `${PERSON} 米`;

async function loadShape({ url }: Shape) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

function drawQR(ctx: CanvasRenderingContext2D, url: string, x: number, y: number, ink: string, paper: string) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  // 四格留白，按整像素画码点。
  const step = Math.floor(QR_SIZE / (count + 8));
  const inset = Math.floor((QR_SIZE - count * step) / 2);
  ctx.fillStyle = paper;
  ctx.fillRect(x, y, QR_SIZE, QR_SIZE);
  ctx.fillStyle = ink;
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) ctx.fillRect(x + inset + col * step, y + inset + row * step, step, step);
    }
  }
}

export async function drawComparison(items: ComparisonItem[], side: Side, mode: Mode, url: string): Promise<Blob> {
  const overlay = mode === 'overlay';
  const subtitle = `${side === 'front' ? '正面' : '侧面'} · ${overlay ? '叠在一起' : '并排'}`;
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
  const text = [TITLE, subtitle, SITE, CREDIT, note, PERSON_LABEL, ...rows.flatMap(Object.values)].join('');
  const [images] = await Promise.all([
    Promise.all(items.map(({ shape }) => loadShape(shape))),
    document.fonts.load(fontFace('--fs-3xl', 700), text),
    document.fonts.load(fontFace('--fs-sm', 400), text),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  const mask = document.createElement('canvas');
  const maskCtx = mask.getContext('2d');
  if (!ctx || !maskCtx) throw new Error('无法创建对比图画布');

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
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  print(TITLE, INSET, 106, '--fs-3xl', ink, CONTENT, 700);
  print(subtitle, INSET, 178, '--fs-md', accent);
  rule(222);

  const footer = 1110;
  const cols = Math.min(2, items.length);
  const colW = (CONTENT - (cols - 1) * 36) / cols;
  const rowH = 104;
  const legendTop = footer - (note ? 66 : 28) - Math.ceil(items.length / cols) * rowH;
  const ground = legendTop - 70;
  const { lefts, spanW, spanH } = arrange(items.map(({ shape }) => shape), overlay);
  // 所有剪影和人共用一个比例，画面需同时容下最高和最宽的摆法。
  const scale = Math.min(CONTENT / spanW, (ground - 254) / spanH);
  const left = (WIDTH - spanW * scale) / 2;
  const tints = items.map(({ tint }) => variable(tint));
  // 叠在一起时大的先画、淡，小的后画、实，和页面上一样
  const area = ({ shape }: ComparisonItem) => shape.w * shape.h;
  const order = items.map((_, n) => n);
  if (overlay) order.sort((a, b) => area(items[b]) - area(items[a]));
  order.forEach((n, depth) => {
    const { shape, precision } = items[n];
    const w = shape.w * scale;
    const h = shape.h * scale;
    mask.width = Math.ceil(w);
    mask.height = Math.ceil(h);
    maskCtx.drawImage(images[n], 0, 0, mask.width, mask.height);
    // 用剪影的透明度作遮罩，保留屋面和镂空处的轮廓。
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.fillStyle = tints[n];
    maskCtx.fillRect(0, 0, mask.width, mask.height);
    ctx.save();
    ctx.globalAlpha = opacityFor(overlay, precision, items.length > 1 ? depth / (items.length - 1) : 1);
    ctx.drawImage(mask, left + lefts[n] * scale, ground - h, w, h);
    ctx.restore();
  });

  ctx.save();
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
  print(PERSON_LABEL, left, ground + 24, '--fs-xs', accent);

  rows.forEach(({ name, era, details }, n) => {
    const x = INSET + n % cols * (colW + 36);
    const y = legendTop + Math.floor(n / cols) * rowH;
    ctx.fillStyle = tints[n];
    ctx.fillRect(x, y - 7, 14, 14);
    print(name, x + 24, y, '--fs-ui', ink, colW - 24, 700);
    print(era, x + 24, y + 27, '--fs-xs', muted, colW - 24);
    print(details, x + 24, y + 54, '--fs-xs', muted, colW - 24);
  });
  if (note) print(note, INSET, footer - 30, '--fs-xs', variable('--ochre'));

  rule(footer);
  const qrX = WIDTH - INSET - QR_SIZE;
  const qrY = HEIGHT - INSET - QR_SIZE;
  drawQR(ctx, url, qrX, qrY, ink, variable('--surface'));
  print(SITE, INSET, qrY + 60, '--fs-lg', ink, qrX - INSET - 24, 700);
  print(CREDIT, INSET, qrY + 108, '--fs-sm', muted, qrX - INSET - 24);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('无法导出对比图')), 'image/png');
  });
}
