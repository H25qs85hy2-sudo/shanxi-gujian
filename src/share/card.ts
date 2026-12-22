import { buildingUrl } from '../page-url';
import qrcode from 'qrcode-generator';
import { BATCH_DATES, type Source, type Unit } from '../map/data';
import { sources } from '../sources';
import { coverOf } from '../map/photos';
import { rankLabel } from '../map/view';

export interface ShareCard {
  unit: Unit;
  name: string;
  era: string;
  place: string;
  page?: { id: string; review: string };
}

const WIDTH = 1080;
const HEIGHT = 1920;
const COVER_HEIGHT = 768;
const INSET = 60;
const TEXT_WIDTH = WIDTH - 2 * INSET;
const QR_SIZE = 192;

function sourceTitle(source: Source) {
  const [first, ...others] = source.author?.split(/、|，|,\s*|\s+(?:和|and)\s+/) ?? [];
  return `${first ?? source.publisher ?? ''}${others.length && !first?.endsWith('等') ? '等' : ''}《${source.title}》`;
}

function cardContent(unit: Unit, place: string) {
  const card = unit.curated?.card;
  if (!card) {
    const r = unit.record;
    const source = sources[r.src[0]];
    return {
      rows: [
        { label: '批次', text: `第${'一二三四五六七八'[r.batch - 1]}批（${BATCH_DATES[r.batch]}公布）` },
        { label: '年代', text: r.era },
        { label: '类别', text: r.category },
        { label: '所在地', text: place },
      ],
      bibliography: [`${sourceTitle(source)}（${source.date?.slice(0, 4)}）`],
      note: '这一处的名片还没写',
    };
  }

  const ids = [...new Set([card.what, card.feature, card.value].flatMap((fact) => fact.src))];
  const rows = ([
    ['是什么', card.what],
    ['特点', card.feature],
    ['价值', card.value],
  ] as const).map(([label, fact]) => ({
    label,
    text: fact.kind && fact.kind !== '史料记载' ? `【${fact.kind}】${fact.text}` : fact.text,
    ref: fact.src.map((id) => ids.indexOf(id) + 1).join(','),
  }));
  return { rows, bibliography: ids.map((id, i) => `${i + 1}. ${sourceTitle(sources[id])}`) };
}

/** 按字折行，将行尾标点和前一个字一起度量，留出最后一行的角标位置。 */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, refWidth: number) {
  const lines: string[] = [];
  const paragraphs = text.split('\n');
  for (const [p, paragraph] of paragraphs.entries()) {
    const tokens = paragraph.match(/[^\n][，。、；：！？）」”》】]*/gu) ?? [];
    let line = '';
    for (const [i, token] of tokens.entries()) {
      const reserved = p === paragraphs.length - 1 && i === tokens.length - 1 ? refWidth : 0;
      if (line && ctx.measureText(line + token).width + reserved > width) {
        lines.push(line.trimEnd());
        line = token.trimStart();
      } else {
        line += token;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

async function loadCover(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement) {
  const scale = Math.max(WIDTH / img.naturalWidth, COVER_HEIGHT / img.naturalHeight);
  const w = WIDTH / scale;
  const h = COVER_HEIGHT / scale;
  ctx.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, WIDTH, COVER_HEIGHT);
}

function drawQR(ctx: CanvasRenderingContext2D, url: string, y: number, ink: string, paper: string) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const step = Math.floor(QR_SIZE / (count + 2 * quiet));
  const offset = Math.floor((QR_SIZE - count * step) / 2);
  ctx.fillStyle = paper;
  ctx.fillRect(INSET, y, QR_SIZE, QR_SIZE);
  ctx.fillStyle = ink;
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) ctx.fillRect(INSET + offset + col * step, y + offset + row * step, step, step);
    }
  }
}

export async function drawShareCard({ unit, name, era, place, page }: ShareCard): Promise<Blob> {
  const cover = coverOf(unit.id);
  const url = page ? buildingUrl(page.id) : new URL(`./#${unit.id}`, location.href).href;
  const subtitle = [era, place, rankLabel(unit)].filter(Boolean).join(' · ');
  const { rows, bibliography, note } = cardContent(unit, place);
  const scan = page ? '扫码看完整建筑页' : '扫码在地图上看';
  const credits = [
    cover ? `照片：${cover.photo.author}，${cover.photo.license}` : '',
    `观晋｜看懂山西古建筑 · 个人公益作品 · ${page?.review ?? '内容未经古建研究者审核'}`,
  ].filter(Boolean);
  const more = `等 ${bibliography.length} 条，详见网页`;
  const allText = [name, subtitle, ...rows.flatMap((r) => [r.label, r.text]), note, '出处', ...bibliography, more, scan, url, ...credits, '0123456789,'].join('');
  const [photo] = await Promise.all([
    cover ? loadCover(cover.big) : undefined,
    document.fonts.load('700 64px "Noto Serif SC"', allText),
    document.fonts.load('400 64px "Noto Serif SC"', allText),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建分享图画布');
  const css = getComputedStyle(document.documentElement);
  const variable = (name: string) => css.getPropertyValue(name).trim();
  const ink = variable('--ink');
  const paper = variable('--paper');
  const surface = variable('--surface');
  const muted = variable('--muted');
  const accent = variable('--accent');
  const font = variable('--font-serif');
  const size = (token: string) => 2 * Number.parseFloat(variable(token));

  const block = (text: string, px: number, width = TEXT_WIDTH, weight = 400, refWidth = 0) => {
    const face = `${weight} ${px}px ${font}`;
    ctx.font = face;
    const lines = wrap(ctx, text, width, refWidth);
    const lineHeight = Math.ceil(px * 1.34);
    return { lines, face, lineHeight, height: lines.length * lineHeight };
  };
  const print = (b: ReturnType<typeof block>, x: number, y: number, color: string) => {
    ctx.font = b.face;
    ctx.fillStyle = color;
    b.lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * b.lineHeight));
    return y + b.height;
  };
  const rule = (y: number) => {
    ctx.fillStyle = variable('--line-strong');
    ctx.fillRect(INSET, y, TEXT_WIDTH, 1);
  };

  const creditBlocks = credits.map((line) => block(line, size('--fs-xs')));
  const creditTop = HEIGHT - 42 - creditBlocks.reduce((h, b) => h + b.height + 4, 0);
  const qrTop = creditTop - QR_SIZE - 16;
  const sourceBottom = qrTop - 28;
  const scanX = INSET + QR_SIZE + 28;
  const scanTitle = block(scan, size('--fs-read'), WIDTH - INSET - scanX, 700);
  const scanLink = block(url, size('--fs-xs'), WIDTH - INSET - scanX);

  // 先量全段。长标题或三句话占得多时，给出处和页脚留足位置。
  const layout = (scale: number) => {
    const title = block(name, size('--fs-3xl') * scale, TEXT_WIDTH, 700);
    const sub = block(subtitle, size('--fs-body') * scale);
    const refPx = size('--fs-2xs') * scale;
    const textX = INSET + 124;
    const textSize = size(note ? '--fs-lg' : '--fs-md') * scale;
    const facts = rows.map((row) => {
      const ref = 'ref' in row ? row.ref : undefined;
      const marker = ref ? block(ref, refPx, TEXT_WIDTH, 700) : undefined;
      const refWidth = marker ? ctx.measureText(ref!).width + 6 : 0;
      return {
        label: block(row.label, size('--fs-ui') * scale, TEXT_WIDTH, 700),
        body: block(row.text, textSize, WIDTH - INSET - textX, 400, refWidth),
        marker,
      };
    });
    const message = note ? block(note, size('--fs-sm') * scale) : undefined;
    const titleY = photo ? COVER_HEIGHT + 31 : (COVER_HEIGHT - title.height - sub.height) / 2;
    const factsY = photo ? titleY + title.height + sub.height + 40 : COVER_HEIGHT + (message ? 74 : 55);
    const rowGap = Math.round((message ? 32 : 15) * scale);
    const sourceY = factsY + facts.reduce((y, f) => y + f.body.height + rowGap, 0) + (message ? message.height + 23 : 18);
    const sourceLabel = block('出处', size('--fs-sm') * scale, TEXT_WIDTH, 700);
    const sourcePx = size('--fs-sm') * scale;
    const extra = block(more, sourcePx);
    const entries = bibliography.map((line) => block(line, sourcePx));
    return { title, sub, titleY, factsY, facts, textX, rowGap, message, sourceY, sourceLabel, extra, entries };
  };

  let scale = 1;
  let content = layout(scale);
  const fits = () => content.sourceY + content.sourceLabel.height + content.entries[0].height
    + (content.entries.length > 1 ? content.extra.height : 0) <= sourceBottom;
  while (!fits()) {
    scale *= 0.94;
    content = layout(scale);
  }

  ctx.textBaseline = 'middle';
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, WIDTH, COVER_HEIGHT);
  if (photo) drawCover(ctx, photo);

  const subY = print(content.title, INSET, content.titleY, photo ? ink : variable('--on-dark'));
  print(content.sub, INSET, subY + 5, photo ? muted : variable('--on-dark-muted'));
  if (photo) rule(content.factsY - 14);

  let y = content.factsY;
  for (const { label, body, marker } of content.facts) {
    print(label, INSET, y + (body.lineHeight - label.lineHeight) / 2, accent);
    const end = print(body, content.textX, y, ink);
    if (marker) {
      const x = content.textX + ctx.measureText(body.lines.at(-1)!).width + 6;
      print(marker, x, end - body.lineHeight * 0.52 - marker.lineHeight * 0.85, muted);
    }
    y = end + content.rowGap;
  }
  if (content.message) print(content.message, INSET, y, muted);

  rule(content.sourceY - 9);
  y = print(content.sourceLabel, INSET, content.sourceY, ink);
  const allFit = y + content.entries.reduce((h, b) => h + b.height, 0) <= sourceBottom;
  for (const entry of content.entries) {
    if (!allFit && y + entry.height + content.extra.height > sourceBottom) {
      print(content.extra, INSET, y, muted);
      break;
    }
    y = print(entry, INSET, y, muted);
  }

  rule(qrTop - 14);
  drawQR(ctx, url, qrTop, ink, surface);
  y = qrTop + (QR_SIZE - scanTitle.height - scanLink.height - 5) / 2;
  y = print(scanTitle, scanX, y, ink);
  print(scanLink, scanX, y + 5, muted);
  y = creditTop;
  for (const credit of creditBlocks) y = print(credit, INSET, y, muted) + 4;

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('无法导出分享图')), 'image/jpeg', 0.9);
  });
}
