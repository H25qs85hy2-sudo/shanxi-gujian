// 给思源宋体做子集：只留网站上用得到的字。
//
// @fontsource/noto-serif-sc 按谷歌的切法把一种粗细切成约 100 片（每片几百个字，按常用程度分组），
// 页面用到哪片的字就下载哪片。可一页文字一多，几十片都要下，每片平均 32 KB，第一次打开建筑页要下 2 MB 多。
// 这个脚本把每一片里网站用不到的字去掉，片的切法不变：仍是用到哪片才下载哪片，只是每片小得多。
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
    if (chars.length) slices.push({ w, file, chars });
  }
}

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
    const src = readFileSync(join(PKG, 'files', s.file));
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
  `/* 由 scripts/subset-font.mjs 生成，不要手改。思源宋体（Noto Serif SC，SIL OFL 1.1），@fontsource/noto-serif-sc ${version}，只留网站用到的 ${used.size} 个字符 */\n` +
    faces.map((f) => f.css).join('\n'),
);
writeFileSync(join(OUT, 'stamp'), stamp);
console.log(`字体子集：${slices.length} 片，${(before / 1048576).toFixed(2)} MB → ${(after / 1048576).toFixed(2)} MB（用到 ${used.size} 个字符）`);
