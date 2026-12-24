// 转发和搜索用的页头信息：标题、说明、配图（Open Graph）、规范网址，和站点地图。
// 抓取转发信息的程序多半不跑页面脚本，所以每座建筑构建时另出一份 building-<id>.html（内容和 building.html 一样，只有页头不同）。
// vite.config.ts 构建时调用；配图由 npm run og 画（scripts/og.mjs）。
import { readFileSync } from 'node:fs';
import { catalog, modelList, modelSignature } from './catalog.mjs';

/** 线上地址：og:image、canonical、站点地图要写完整网址。换域名改这里 */
export const SITE = 'https://h25qs85hy2-sudo.github.io/shanxi-gujian/';

const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** 每张配图上有什么。变了要重画：npm run check:data 拿它和 data/og.json 比 */
export function ogCards() {
  const photos = read('data/photos.json').units;
  const cutouts = read('data/cutouts.json').units ?? read('data/cutouts.json');
  const cards = catalog().map((b) => {
    const file = b.cover?.replace(/-m\.jpg$/, '.jpg');
    const ph = file && photos[b.unitId].find((p) => p.file === file);
    const era = b.era.split('（')[0];
    if (ph) return { id: b.id, name: b.name, era, place: b.place, image: 'photos/' + ph.file, focus: ph.focus?.banner ?? [0.5, 0.5], credit: `照片：${ph.author} · ${ph.license}（裁切、加字）` };
    const cut = cutouts[b.unitId];
    return { id: b.id, name: b.name, era, place: b.place, image: cut.file, drawing: true, credit: cut.render.startsWith('roof') ? '通用的示意殿堂，不是这座殿的实际尺寸' : '示意图，按本站的复原模型画的' };
  });
  return [{ id: 'site', name: '观晋', era: '', place: '看懂山西古建筑', image: 'cutouts/foguang.webp', drawing: true, credit: siteCredit(photos, cutouts) }, modelsCard(), ...cards];
}
/** 模型总页：九座剪影按同一比例站一排 */
function modelsCard() {
  const sizes = read('data/model-shapes.json');
  const lineup = modelList().map(({ id }) => ({ id, w: sizes[id].w, h: sizes[id].h }));
  return { id: 'models', name: '九座能拆开的古建筑', era: '', place: '同一比例，从唐到元', image: 'shapes/' + lineup.map((x) => x.id + modelSignature(x.id)).join(), lineup, credit: '剪影按本站的复原模型照出' };
}
function siteCredit(photos, cutouts) {
  const c = Object.values(cutouts).find((x) => x?.file === 'cutouts/foguang.webp');
  const ph = Object.values(photos).flat().find((p) => p.file === c.photo);
  return `佛光寺东大殿，照片：${ph.author} · ${ph.license}（抠图修改）`;
}
export const cardSignature = (c) => [c.name, c.era, c.place, c.image, c.focus ?? '', c.credit].join('|');

/** 名片前两句当说明；太长就只留第一句 */
function describe(b) {
  const card = read('data/curated.json').units[b.unitId].card;
  const two = card.what.text + card.feature.text;
  return two.length <= 120 ? two : card.what.text;
}

function tags({ title, desc, url, image, alt, type = 'website' }) {
  const og = { 'og:site_name': '观晋｜看懂山西古建筑', 'og:locale': 'zh_CN', 'og:type': type, 'og:title': title, 'og:description': desc, 'og:url': url, 'og:image': image, 'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': alt };
  return [
    `<link rel="canonical" href="${esc(url)}" />`,
    ...Object.entries(og).map(([k, v]) => `<meta property="${k}" content="${esc(v)}" />`),
    '<meta name="twitter:card" content="summary_large_image" />',
  ].map((l) => '    ' + l).join('\n') + '\n  ';
}
const TITLE = /<title>([\s\S]*?)<\/title>/;
const DESC = /<meta name="description" content="([^"]*)" \/>/;
const image = (id) => `${SITE}og/${id}.jpg`;

/** 普通页面和模型页：标题、说明照页面自己写的；模型页用那座建筑的配图。map.html 只转旧链接、building.html 不知道是哪座，不加 */
export function withShareMeta(html, page) {
  if (page === 'map' || page === 'building') return html;
  const b = page === 'models' ? { id: 'models', name: '九座古建筑模型的剪影，同一比例' } : catalog().find((x) => x.models.includes(page));
  const meta = tags({ title: TITLE.exec(html)[1], desc: DESC.exec(html)[1], url: SITE + (page === 'index' ? '' : page + '.html'), image: image(b?.id ?? 'site'), alt: b?.name ?? '观晋｜看懂山西古建筑' });
  return html.replace('</head>', () => meta + '</head>');
}

/** 从构建好的 building.html 出每座建筑自己的一份：{ 文件名: HTML } */
export function buildingPages(html) {
  return Object.fromEntries(catalog().map((b) => {
    const title = `${b.name}｜观晋`;
    const desc = describe(b);
    const meta = tags({ title, desc, url: `${SITE}building-${b.id}.html`, image: image(b.id), alt: b.name, type: 'article' });
    return [`building-${b.id}.html`, html
      .replace(TITLE, () => `<title>${esc(title)}</title>`)
      .replace(DESC, () => `<meta name="description" content="${esc(desc)}" />`)
      .replace('</head>', () => meta + '</head>')];
  }));
}

export function sitemap() {
  const list = catalog();
  const urls = ['', 'intro.html', 'buildings.html', 'models.html', 'roof.html', 'compare.html', 'topic.html', ...list.map((b) => `building-${b.id}.html`), ...list.flatMap((b) => b.models.map((m) => m + '.html'))];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`;
}
