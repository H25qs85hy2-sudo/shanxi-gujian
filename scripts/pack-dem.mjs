// 把 build-terrain.swift 出的高程图重新排一遍，无损，小三分之一：node scripts/pack-dem.mjs 原图.png public/terrain/dem.png
//
// 原图每个像素 R = 高 8 位、G = 低 8 位，两种起伏差很多的字节挨着放，压不下去。这里把低 8 位、高 8 位各拼成一层，
// 每层再从上到下切成三段分放在 R、G、B 里（仍是普通 RGB 图：灰度图有的浏览器会做色彩换算，把高度读偏）。
// 读法见 src/map/terrain3d.ts 的 loadDem。写完会读回来逐格核对。
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const paeth = (a, b, c) => {
  const x = Math.abs(b - c), y = Math.abs(a - c), z = Math.abs(a + b - 2 * c);
  return x <= y && x <= z ? a : y <= z ? b : c;
};
const guess = (f, a, b, c) => (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c));

function decode(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), ch = { 2: 3, 6: 4 }[buf[25]];
  if (buf[24] !== 8 || !ch || buf[28]) throw new Error('只认 8 位、不隔行的 RGB 或 RGBA 图');
  const idat = [];
  for (let o = 8; o < buf.length; o += 12 + buf.readUInt32BE(o)) if (buf.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(buf.subarray(o + 8, o + 8 + buf.readUInt32BE(o)));
  const raw = inflateSync(Buffer.concat(idat)), n = w * ch, px = new Uint8Array(n * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < n; x++) {
    const a = x >= ch ? px[y * n + x - ch] : 0, b = y ? px[(y - 1) * n + x] : 0, c = x >= ch && y ? px[(y - 1) * n + x - ch] : 0;
    px[y * n + x] = raw[y * (n + 1) + 1 + x] + guess(raw[y * (n + 1)], a, b, c);
  }
  return { w, h, ch, px };
}
function encode(px, w, h) {
  const n = w * 3, out = Buffer.alloc((n + 1) * h);
  for (let y = 0; y < h; y++) {
    let best = Infinity;
    for (let f = 0; f < 5; f++) {
      const line = Buffer.alloc(n);
      let sum = 0;
      for (let x = 0; x < n; x++) {
        const a = x >= 3 ? px[y * n + x - 3] : 0, b = y ? px[(y - 1) * n + x] : 0, c = x >= 3 && y ? px[(y - 1) * n + x - 3] : 0;
        const d = (px[y * n + x] - guess(f, a, b, c)) & 255;
        line[x] = d;
        sum += Math.min(d, 256 - d);
      }
      if (sum < best) { best = sum; out[y * (n + 1)] = f; line.copy(out, y * (n + 1) + 1); }
    }
  }
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'latin1');
    data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(out, { level: 9, memLevel: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const [from, to] = process.argv.slice(2);
const src = decode(readFileSync(from));
if (src.w !== 801 || src.h !== 901) throw new Error(`尺寸不对：${src.w}×${src.h}，这张可能已经排过了`);
const rows = Math.ceil(src.h / 3), N = src.w * rows; // 一层里一段多少行、多少格
const px = new Uint8Array(N * 2 * 3);
/** 第 k 格的低位（layer 0）或高位（layer 1）放在哪 */
const at = (k, layer) => ((k % N) + layer * N) * 3 + Math.floor(k / N);
for (let k = 0; k < src.w * src.h; k++) { px[at(k, 0)] = src.px[k * src.ch + 1]; px[at(k, 1)] = src.px[k * src.ch]; }
const png = encode(px, src.w, rows * 2);
const back = decode(png).px;
for (let k = 0; k < src.w * src.h; k++) if (back[at(k, 0)] !== src.px[k * src.ch + 1] || back[at(k, 1)] !== src.px[k * src.ch]) throw new Error(`第 ${k} 格读回来不一样`);
writeFileSync(to, png);
console.log(`${readFileSync(from).length >> 10} KB → ${png.length >> 10} KB，${src.w * src.h} 格逐格核对一致`);
