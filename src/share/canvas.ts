// 分享图和对比图共用的画法：读图、二维码、印章。
import qrcode from 'qrcode-generator';

export const SITE = '观晋｜看懂山西古建筑';

export async function loadImage(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** 二维码：四格留白，按整像素画码点。纠错用最低一级，码点大，缩到手机屏幕宽也读得出 */
export function drawQR(ctx: CanvasRenderingContext2D, url: string, x: number, y: number, size: number, ink: string, paper: string) {
  const qr = qrcode(0, 'L');
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const step = Math.floor(size / (count + 8));
  const inset = Math.floor((size - count * step) / 2);
  ctx.fillStyle = paper;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = ink;
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) ctx.fillRect(x + inset + col * step, y + inset + row * step, step, step);
    }
  }
}

/** 标志的白文方印。取网站图标那一份；它没写宽高，有的浏览器画不出来，所以补上。读不到就不画，不耽误出图 */
export async function loadSeal() {
  try {
    const svg = await (await fetch(import.meta.env.BASE_URL + 'favicon.svg')).text();
    return await loadImage('data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg width="200" height="200" ')));
  } catch {
    return undefined;
  }
}

/** 剪影涂成一色：用它的透明度作遮罩，保留屋面和镂空处的轮廓 */
export function tinted(img: CanvasImageSource, w: number, h: number, color: string) {
  const mask = document.createElement('canvas');
  mask.width = Math.ceil(w);
  mask.height = Math.ceil(h);
  const ctx = mask.getContext('2d')!;
  ctx.drawImage(img, 0, 0, mask.width, mask.height);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, mask.width, mask.height);
  return mask;
}
