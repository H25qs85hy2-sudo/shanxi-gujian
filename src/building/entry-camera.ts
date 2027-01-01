import './entry-camera.css';
import { guidePace } from './guide-pace';

// 保留原来的导读起点和所有直达地址。只在第一张卡之前铺一段可逆的入殿镜头。
export function wireCamera(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('.bp-scrolly');
  const frame = box?.querySelector<HTMLElement>('.bp-stage-frame[data-model="foguang"]');
  const lead = box?.querySelector<HTMLElement>('.bp-step');
  if (!box || !frame || !lead || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stage = box.querySelector<HTMLElement>('.bp-stage')!;
  const track = document.createElement('div');
  track.className = 'fg-approach';
  track.innerHTML = `<div class="fg-approach-rail">
    <strong>往下滚动，揭开屋顶</strong>
    <div class="fg-approach-points" role="group" aria-label="选择入殿视角">
    <button type="button">全殿</button><i></i><button type="button">梁架</button><i></i><button type="button">柱网</button>
  </div></div>`;
  lead.before(track);
  const heading = track.querySelector('strong')!;
  const titles = ['往下滚动，揭开屋顶', '透过梁架，看两圈柱', '俯看内槽与外槽'];
  const buttons = [...track.querySelectorAll('button')];
  const pace = guidePace();
  const distance = () => track.offsetHeight - (parseFloat(getComputedStyle(track).getPropertyValue('--approach-end')) || 0);
  let ready = false, last = -1, pending = 0;
  function update(now = false) {
    pending = 0;
    const position = box!.getBoundingClientRect().top;
    if (!now && position > innerHeight && last <= 0) return;
    const range = distance();
    if (!range) return;
    const offset = stage.getBoundingClientRect().top - position;
    track.classList.toggle('past', offset > range + 4);
    const k = Math.min(1, Math.max(0, offset / range));
    if (k === last && !now) return;
    const timing = pace.read();
    track.style.setProperty('--approach', String(k));
    const active = k < .30 ? 0 : k < .69 ? 1 : 2;
    if (heading.textContent !== titles[active] || !buttons[0].hasAttribute('aria-pressed')) {
      heading.textContent = titles[active];
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === active)));
    }
    if (ready && lead!.classList.contains('on') && (k < 1 || (last >= 0 && last < 1))) {
      frame!.querySelector('iframe')?.contentWindow?.postMessage({
        cmd: 'fg-approach', k, now, ms: timing?.track,
      }, location.origin);
    }
    last = k;
  }
  const queue = () => pending ||= requestAnimationFrame(() => update());
  buttons.forEach((button, i) => button.onclick = () => {
    // 由页面滚动驱动相机，触控板和反向划动可随时打断。
    const r = box.getBoundingClientRect();
    const top = parseFloat(getComputedStyle(stage).top) || 0;
    scrollBy({ top: r.top - top + i * .5 * distance(), behavior: 'smooth' });
  });
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', () => {
    pace.reset();
    last = -1;
    queue();
  });
  addEventListener('message', e => {
    if (e.origin !== location.origin || e.source !== frame.querySelector('iframe')?.contentWindow) return;
    if (e.data?.type === 'model-ready') {
      ready = true;
      update(true);
    }
    if (e.data?.type === 'model-failed') ready = false;
  });
  update();
}
