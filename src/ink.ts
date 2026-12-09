// 按钮墨晕（2026-12-09 作者定）：全站主要按钮按下时，从按下的地方晕开一团墨，晕满整个按钮后再淡掉。
// 不管按多久，墨都完整地晕开一遍（至少 0.5 秒才开始淡），所以平常点一下也看得见；一直按着就一直留着，松手再淡。
// 深色按钮（朱红底）墨更浓，浅色按钮淡一些，两种底上都看得出。墨垫在按钮的底色和字之间（按钮自成一层 isolation，墨的 z-index 为 -1），不盖住字。
// 系统要求减少动效时不做。各页入口都引入这个文件；样式在 src/style.css 的“按钮墨晕”。

/** 哪些算“主要按钮”：加新的主按钮时把类名添进来 */
const SEL = [
  '.btn', // 地图名片：打开建筑页、拆开 3D 模型、到屋顶变形器
  '.cover-enter', // 首页封面：进入地图
  '.play-btn', // 地图时间轴：从唐开始播放
  '.share-trigger', // 生成分享图、保存对比图
  '.share-download', // 分享图弹窗：下载图片
  '.visit-mark', // 想去 / 去过
  '.bp-print-trigger', // 打印现场手卡
  '.bp-story-3d', // 故事：在模型里看
  '.bp-model-open', // 建筑页：打开模型
  '.nc-tour-start', // 模型页：带我看一遍
  '.in-btns button', // 古建入门：数构件
].join(', ');

const still = matchMedia('(prefers-reduced-motion: reduce)');

/** 按钮底色深不深（朱红底、墨色底算深） */
function isDark(el: HTMLElement) {
  const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(getComputedStyle(el).backgroundColor);
  if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return false;
  return 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]) < 140;
}

document.addEventListener(
  'pointerdown',
  (e) => {
    if (still.matches || e.button !== 0) return;
    const host = (e.target as Element | null)?.closest<HTMLElement>(SEL);
    if (!host || host.matches(':disabled, [aria-disabled="true"]')) return;
    const r = host.getBoundingClientRect();
    // 圆要大到从按下的地方能盖满整个按钮
    const size = 2 * Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY));
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.classList.add('ink-host');
    const wrap = document.createElement('span');
    wrap.className = isDark(host) ? 'ink deep' : 'ink';
    wrap.setAttribute('aria-hidden', 'true');
    const dot = document.createElement('span');
    dot.style.cssText = `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px;width:${size}px;height:${size}px`;
    wrap.append(dot);
    host.append(wrap);
    const t0 = performance.now();
    // “想去 / 去过”这类按钮点了会从浅底变成朱红底：等底色变完再看一次深浅，墨跟着换浓淡
    window.setTimeout(() => wrap.classList.toggle('deep', isDark(host)), 220);
    const release = () => {
      removeEventListener('pointerup', release);
      removeEventListener('pointercancel', release);
      // 晕开要 0.35 秒，再停一会儿：松手早了也等它晕满再淡
      window.setTimeout(() => {
        wrap.classList.add('out');
        window.setTimeout(() => wrap.remove(), 700);
      }, Math.max(0, 500 - (performance.now() - t0)));
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
  },
  { passive: true },
);
