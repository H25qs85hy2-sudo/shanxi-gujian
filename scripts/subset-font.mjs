// 给思源宋体做子集：只留网站上用得到的字。
//
// @fontsource/noto-serif-sc 按谷歌的切法把一种粗细切成约 100 片（每片几百个字，按常用程度分组），
// 页面用到哪片的字就下载哪片。可一页文字一多，几十片都要下，每片平均 32 KB，第一次打开建筑页要下 2 MB 多。
// 这个脚本把网站用不到的字去掉，再重新切片：data/font-slices.json 里按“总在同样几页出现”并好的字各成一片
// （scripts/font-slices.mjs 量出来的），取自字体包的整份简体文件；清单里没有的字、整份文件里没有的生僻字
// （栱、槫这类），照字体包原来的切法放在备用小片里。英文、数字和破折号一直用 latin 那片。
// 中文标点（连引号）单独成一片：浏览器只收紧同一个字体文件里挨着的标点，引号在 latin、逗号在中文片时，
// “重修”，这种地方会空出一个多字。
//
// 用到的字从 data/、src/ 和根目录的 .html 里收：网站上显示的文字都从这几处来。
// 以后加了新内容、有新字，构建时会重新生成（npm run build、npm run dev 都先跑这个脚本）；
// 万一漏了字（例如读者在输入框里打的字），那个字由系统自带的宋体显示，不会显示成方框。
//
// 输出到 src/fonts/（不进仓库，见 .gitignore），src/style.css 读 src/fonts/serif.css。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import subsetFont from 'subset-font';

const ROOT = new URL('..', import.meta.url).pathname;
const PKG = join(ROOT, 'node_modules/@fontsource/noto-serif-sc');
const OUT = join(ROOT, 'src/fonts');
const WEIGHTS = [400, 700];

// ---------- 收集用到的字 ----------
function walk(dir, exts, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'fonts' && dir.endsWith('src')) continue;
    if (statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some((e) => name.endsWith(e))) out.push(p);
  }
  return out;
}
const files = [
  ...walk(join(ROOT, 'data'), ['.json']),
  ...walk(join(ROOT, 'src'), ['.ts', '.css']),
  ...readdirSync(ROOT).filter((n) => n.endsWith('.html')).map((n) => join(ROOT, n)),
];
const used = new Set();
for (const f of files) for (const ch of readFileSync(f, 'utf8')) used.add(ch.codePointAt(0));
// 读者可能打的字：英文字母、数字和常用标点，总是留着
for (let c = 0x20; c <= 0x7e; c++) used.add(c);
for (const ch of '，。、；：？！“”‘’（）《》〈〉「」【】—…·　％') used.add(ch.codePointAt(0));

// ---------- 读字体包的分片 ----------
const version = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8')).version;
const parseRange = (r) =>
  r.split(',').map((part) => {
    const [a, b] = part.trim().replace(/^U\+/i, '').split('-');
    return [parseInt(a, 16), parseInt(b ?? a, 16)];
  });
const slices = [];
for (const w of WEIGHTS) {
  const css = readFileSync(join(PKG, `${w}.css`), 'utf8');
  for (const block of css.match(/@font-face\s*{[^}]*}/g) ?? []) {
    const file = block.match(/url\(\.\/files\/([^)]+\.woff2)\)/)?.[1];
    const range = block.match(/unicode-range:\s*([^;]+);/)?.[1];
    if (!file || !range) continue;
    const ranges = parseRange(range);
    const chars = [...used].filter((c) => ranges.some(([a, b]) => c >= a && c <= b)).sort((x, y) => x - y);
    if (chars.length) slices.push({ w, file, from: file, chars });
  }
}

// ---------- 按本站用字重新切 ----------
/** 字体文件里有哪些字：转成 TrueType 读 cmap 表（格式 4、12） */
async function covered(buf, text) {
  const t = Buffer.from(await subsetFont(buf, text, { targetFormat: 'truetype' }));
  const got = new Set();
  let cmap = 0;
  for (let i = 0; i < t.readUInt16BE(4); i++) if (t.toString('latin1', 12 + 16 * i, 16 + 16 * i) === 'cmap') cmap = t.readUInt32BE(20 + 16 * i);
  for (let i = 0; i < t.readUInt16BE(cmap + 2); i++) {
    const o = cmap + t.readUInt32BE(cmap + 8 + 8 * i);
    const format = t.readUInt16BE(o);
    if (format === 12) {
      for (let g = 0; g < t.readUInt32BE(o + 12); g++) for (let c = t.readUInt32BE(o + 16 + 12 * g); c <= t.readUInt32BE(o + 20 + 12 * g); c++) got.add(c);
    } else if (format === 4) {
      const seg = t.readUInt16BE(o + 6);
      for (let g = 0; g < seg; g += 2) {
        const end = t.readUInt16BE(o + 14 + g);
        const start = t.readUInt16BE(o + 16 + seg + g);
        const delta = t.readUInt16BE(o + 16 + 2 * seg + g);
        const at = o + 16 + 3 * seg + g;
        const off = t.readUInt16BE(at);
        for (let c = start; c <= end && c !== 0xffff; c++) if (off ? t.readUInt16BE(at + off + 2 * (c - start)) : (c + delta) & 0xffff) got.add(c);
      }
    }
  }
  return got;
}
/** 挨在一起时要互相收紧的标点 */
const PUNCT = [...'，。、；：？！“”‘’（）《》〈〉「」【】'].map((ch) => ch.codePointAt(0));
const plan = JSON.parse(readFileSync(join(ROOT, 'data/font-slices.json'), 'utf8'));
for (const w of WEIGHTS) {
  const own = slices.filter((s) => s.w === w);
  const latin = own.filter((s) => !/-sc-\d+-/.test(s.file));
  const from = `noto-serif-sc-chinese-simplified-${w}-normal.woff2`;
  const has = await covered(readFileSync(join(PKG, 'files', from)), String.fromCodePoint(...used));
  const punct = PUNCT.filter((c) => has.has(c)).sort((x, y) => x - y);
  for (const s of latin) s.chars = s.chars.filter((c) => !punct.includes(c));
  const keep = new Set([...latin.flatMap((s) => s.chars), ...punct]);
  slices.push({ w, file: `serif-${w}-punct.woff2`, from, chars: punct });
  const taken = new Set();
  plan[w].forEach((text, i) => {
    const chars = [...text].map((ch) => ch.codePointAt(0)).filter((c) => used.has(c) && has.has(c) && !keep.has(c)).sort((x, y) => x - y);
    if (!chars.length) return;
    chars.forEach((c) => taken.add(c));
    slices.push({ w, file: `serif-${w}-${String(i + 1).padStart(2, '0')}.woff2`, from, chars });
  });
  // 量到要用、整份文件里却没有的（箭头、栱这类），和没量到的分开放，免得为一个箭头下一整片
  const want = new Set([...plan[w].join('')].map((ch) => ch.codePointAt(0)));
  for (const s of own) {
    if (latin.includes(s)) continue;
    s.chars = s.chars.filter((c) => !taken.has(c) && !keep.has(c));
    const hit = s.chars.filter((c) => want.has(c));
    if (!hit.length || hit.length === s.chars.length) continue;
    s.chars = s.chars.filter((c) => !want.has(c));
    slices.push({ w, file: s.file.replace('noto-serif-sc-', 'serif-extra-'), from: s.file, chars: hit });
  }
}
for (let i = slices.length - 1; i >= 0; i--) if (!slices[i].chars.length) slices.splice(i, 1);

// 字没变、字体包版本没变，就不重做（npm run dev 每次都跑，要快）
const stamp = createHash('sha1')
  .update(version + '|' + readFileSync(new URL(import.meta.url), 'utf8') + '|' + slices.map((s) => s.file + ':' + s.chars.join(',')).join('|'))
  .digest('hex');
if (existsSync(join(OUT, 'stamp')) && readFileSync(join(OUT, 'stamp'), 'utf8') === stamp) {
  console.log('字体子集没变，跳过');
  process.exit(0);
}

// ---------- 做子集 ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const toRange = (chars) => {
  const out = [];
  for (let i = 0; i < chars.length; i++) {
    let j = i;
    while (j + 1 < chars.length && chars[j + 1] === chars[j] + 1) j++;
    const hex = (c) => c.toString(16);
    out.push(j > i ? `U+${hex(chars[i])}-${hex(chars[j])}` : `U+${hex(chars[i])}`);
    i = j;
  }
  return out.join(',');
};
let before = 0;
let after = 0;
const faces = [];
await Promise.all(
  slices.map(async (s) => {
    const src = readFileSync(join(PKG, 'files', s.from));
    const out = await subsetFont(src, String.fromCodePoint(...s.chars), { targetFormat: 'woff2' });
    writeFileSync(join(OUT, s.file), out);
    before += src.length;
    after += out.length;
    faces.push({ ...s, css: `@font-face {\n  font-family: 'Noto Serif SC';\n  font-style: normal;\n  font-display: swap;\n  font-weight: ${s.w};\n  src: url(./${s.file}) format('woff2');\n  unicode-range: ${toRange(s.chars)};\n}\n` });
  }),
);
faces.sort((a, b) => a.w - b.w || a.file.localeCompare(b.file, 'en', { numeric: true }));
writeFileSync(
  join(OUT, 'serif.css'),
  `/* 由 scripts/subset-font.mjs 生成，不要手改。思源宋体（Noto Serif SC，SIL OFL 1.1），@fontsource/noto-serif-sc ${version}，只留网站用到的 ${used.size} 个字符，切法见 data/font-slices.json */\n` +
    faces.map((f) => f.css).join('\n'),
);
writeFileSync(join(OUT, 'stamp'), stamp);
console.log(`字体子集：${slices.length} 片，${(before / 1048576).toFixed(2)} MB → ${(after / 1048576).toFixed(2)} MB（用到 ${used.size} 个字符）`);
