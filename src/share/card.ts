import { buildingUrl } from '../page-url';
import catalog from 'virtual:catalog';
import models from 'virtual:models';
import modelShapes from '../../data/model-shapes.json';
import { BATCH_DATES, type Source, type Unit } from '../map/data';
import { sources } from '../sources';
import { coverOf } from '../map/photos';
import { drawQR, loadImage, loadSeal, SITE, tinted } from './canvas';

export interface ShareCard {
  unit: Unit;
  name: string;
  era: string;
  place: string;
  page?: { id: string; review: string };
}

const WIDTH = 1080;
const HEIGHT = 1920;
/** 照片的高：文字占得少就放高，占得多就压矮 */
const COVER_MIN = 660;
const COVER_MAX = 860;
/** 没有照片、放模型剪影的那一块 */
const SHAPE_HEIGHT = 560;
const INSET = 60;
const TEXT_WIDTH = WIDTH - 2 * INSET;
const QR_SIZE = 205;
const SEAL_SIZE = 84;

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

/** 数字和外文不拆开；开头的括号、引号跟着后面的字，行尾标点跟着前面的字 */
const TOKEN = /[（“‘《【]*(?:[A-Za-z0-9][A-Za-z0-9.,:%–-]*|[^\n])[，。、；：！？）」”’》】…—]*/gu;

/** 按字折行，留出最后一行的角标位置；最后一行不留单独一个字。 */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, refWidth: number) {
  const lines: string[] = [];
  const paragraphs = text.split('\n');
  for (const [p, paragraph] of paragraphs.entries()) {
    const tokens = paragraph.match(TOKEN) ?? [];
    const rows: string[][] = [[]];
    for (const [i, token] of tokens.entries()) {
      const reserved = p === paragraphs.length - 1 && i === tokens.length - 1 ? refWidth : 0;
      const row = rows.at(-1)!;
      if (row.length && ctx.measureText(row.join('') + token).width + reserved > width) rows.push([token]);
      else row.push(token);
    }
    const last = rows.at(-1)!;
    const before = rows.at(-2);
    if (last.length === 1 && before && before.length > 4) {
      if (before.at(-1) === ' ') last.unshift(before.pop()!);
      last.unshift(before.pop()!);
    }
    lines.push(...rows.map((row) => row.join('').trim()));
  }
  return lines;
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, height: number) {
  const scale = Math.max(WIDTH / img.naturalWidth, height / img.naturalHeight);
  const w = WIDTH / scale;
  const h = height / scale;
  ctx.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, WIDTH, height);
}

/** 没有合用照片、但做了模型的（稷王庙），上面放模型的正面剪影 */
function shapeOf(unitId: string) {
  const ids = catalog.find((b) => b.unitId === unitId)?.models ?? [];
  const id = ids.length === 1 ? ids[0] : undefined;
  const size = id && (modelShapes as Record<string, { w: number; h: number }>)[id];
  return size ? { url: `${import.meta.env.BASE_URL}shapes/${id}.webp`, precision: models.find((m) => m.id === id)?.precision, ...size } : undefined;
}

export async function drawShareCard({ unit, name, era, place, page }: ShareCard): Promise<Blob> {
  const cover = coverOf(unit.id);
  const url = page ? buildingUrl(page.id) : new URL(`./#${unit.id}`, location.href).href;
  const subtitle = [era, place].filter(Boolean).join(' · ');
  const { rows, bibliography, note } = cardContent(unit, place);
  const scan = page ? '扫码看完整建筑页' : '扫码在地图上看';
  const shape = cover ? undefined : shapeOf(unit.id);
  const shapeNote = ['本站模型的正面剪影', shape?.precision].filter(Boolean).join(' · ');
  // 审核说明只取头一句：哪篇资料没读到之类的细节留在网页上
  const review = (page?.review ?? '内容还没有请古建研究者审核').split('。')[0];
  const credits = [
    cover ? `照片：${cover.photo.author}，${cover.photo.license}` : '',
    `个人公益作品 · ${review}`,
  ].filter(Boolean);
  const more = `等 ${bibliography.length} 条，详见网页`;
  const allText = [name, subtitle, ...rows.flatMap((r) => [r.label, r.text]), note, '出处', ...bibliography, more, scan, SITE, shapeNote, ...credits, '0123456789,'].join('');
  const [photo, silhouette, seal] = await Promise.all([
    cover ? loadImage(cover.big) : undefined,
    shape ? loadImage(shape.url) : undefined,
    loadSeal(),
    document.fonts.load('700 64px "Noto Serif SC"', allText),
    document.fonts.load('400 64px "Noto Serif SC"', allText),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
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
  const creditHeight = creditBlocks.reduce((h, b) => h + b.height + 4, 0);
  /** 二维码上面那条线到图的下沿 */
  const footerHeight = 14 + QR_SIZE + 16 + creditHeight + 42;
  const scanX = INSET + QR_SIZE + 32;
  const siteX = scanX + (seal ? SEAL_SIZE + 22 : 0);
  const site = block(SITE, size('--fs-lg'), WIDTH - INSET - siteX, 700);
  const scanLine = block(scan, size('--fs-read'), WIDTH - INSET - siteX);

  // 先量文字（从照片下沿往下算），剩下的高度给照片。
  const layout = (scale: number, all: boolean) => {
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
    const headed = !!(photo || silhouette);
    const factsY = headed ? 31 + title.height + sub.height + 40 : 55;
    const rowGap = Math.round((message ? 32 : 15) * scale);
    const sourceY = factsY + facts.reduce((y, f) => y + f.body.height + rowGap, 0) + (message ? message.height + 23 : 18);
    const sourcePx = size('--fs-sm') * scale;
    const sourceLabel = block('出处', sourcePx, TEXT_WIDTH, 700);
    const blocks = bibliography.map((line) => block(line, sourcePx));
    const entries = all || blocks.length === 1 ? blocks : [blocks[0], block(more, sourcePx)];
    const bottom = sourceY + sourceLabel.height + entries.reduce((h, b) => h + b.height, 0) + 28;
    return { title, sub, headed, factsY, facts, textX, rowGap, message, sourceY, sourceLabel, entries, bottom };
  };

  // 出处尽量列全：先略缩一点字，还放不下才只列头一条
  const room = HEIGHT - footerHeight - COVER_MIN;
  let content = layout(1, true);
  for (let step = 1; photo && content.bottom > room; step++) content = layout(0.94 ** step, step < 2);

  // 有照片的一律 1080×1920，正好一屏；没有照片的按内容定高，不留大块空白
  const coverHeight = photo ? Math.min(COVER_MAX, HEIGHT - footerHeight - content.bottom)
    : silhouette ? SHAPE_HEIGHT
    : content.title.height + content.sub.height + 2 * 76;
  const height = photo ? HEIGHT : coverHeight + content.bottom + footerHeight;
  canvas.height = height;

  ctx.textBaseline = 'middle';
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, WIDTH, height);
  if (photo) drawCover(ctx, photo, coverHeight);
  else {
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, WIDTH, coverHeight);
  }
  if (silhouette && shape) {
    const k = Math.min(TEXT_WIDTH * 0.86 / shape.w, (coverHeight - 190) / shape.h);
    const w = shape.w * k;
    const h = shape.h * k;
    const ground = coverHeight - 84;
    ctx.drawImage(tinted(silhouette, w, h, variable('--line-strong')), (WIDTH - w) / 2, ground - h, w, h);
    ctx.fillStyle = variable('--on-dark-muted');
    ctx.fillRect(INSET, ground, TEXT_WIDTH, 2);
    print(block(shapeNote, size('--fs-xs')), INSET, ground + 18, variable('--on-dark-muted'));
  }

  const titleY = content.headed ? coverHeight + 31 : 72;
  const subY = print(content.title, INSET, titleY, content.headed ? ink : variable('--on-dark'));
  print(content.sub, INSET, subY + 5, content.headed ? muted : variable('--on-dark-muted'));
  if (content.headed) rule(coverHeight + content.factsY - 14);

  let y = coverHeight + content.factsY;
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

  rule(coverHeight + content.sourceY - 9);
  y = print(content.sourceLabel, INSET, coverHeight + content.sourceY, ink);
  for (const entry of content.entries) y = print(entry, INSET, y, muted);

  const footer = height - footerHeight;
  const qrTop = footer + 14;
  rule(footer);
  drawQR(ctx, url, INSET, qrTop, QR_SIZE, ink, surface);
  const brandHeight = site.height + scanLine.height + 6;
  y = qrTop + (QR_SIZE - brandHeight) / 2;
  if (seal) ctx.drawImage(seal, scanX, qrTop + (QR_SIZE - SEAL_SIZE) / 2, SEAL_SIZE, SEAL_SIZE);
  y = print(site, siteX, y, ink);
  print(scanLine, siteX, y + 6, muted);
  y = qrTop + QR_SIZE + 16;
  for (const credit of creditBlocks) y = print(credit, INSET, y, muted) + 4;

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('无法导出分享图')), 'image/jpeg', 0.9);
  });
}
