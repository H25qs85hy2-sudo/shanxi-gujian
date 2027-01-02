import './entry-camera.css';
import { guidePace } from './guide-pace';

// 保留原来的导读起点和所有直达地址。只在第一张卡之前铺一段可逆的入殿镜头。
export function wireCamera(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('.bp-scrolly');
  const jw = root.classList.contains('entry-jw');
  const yl = root.classList.contains('entry-yl');
  const sh = root.classList.contains('entry-sh');
  const hy = root.classList.contains('entry-hy');
  const jc = root.classList.contains('entry-jc');
  const mt = root.classList.contains('entry-mt');
  const nc = root.classList.contains('entry-nc');
  const frame = box?.querySelector<HTMLElement>(jw ? '.bp-stage-frame[data-model="jiwang"]' : yl ? '.bp-stage-frame[data-model="sanqing"]' : sh ? '.bp-stage-frame[data-model="shanhuadian"]' : hy ? '.bp-stage-frame[data-model="huayandian"]' : jc ? '.bp-stage-frame[data-model="shengmudian"]' : mt ? '.bp-stage-frame[data-model="muta"]' : nc ? '.bp-stage-frame[data-model="nanchan"]' : '.bp-stage-frame[data-model="foguang"]');
  const lead = box?.querySelector<HTMLElement>('.bp-step');
  if (!box || !frame || !lead || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stage = box.querySelector<HTMLElement>('.bp-stage')!;
  const track = document.createElement('div');
  track.className = 'fg-approach';
  const labels = jw ? ['殿前','檐角','梁架'] : yl ? ['月台','檐角','俯瞰'] : sh ? ['正面','转角','屋脊'] : hy ? ['正面','殿角','俯瞰'] : jc ? ['殿前', '盘龙柱', '俯瞰'] : mt ? ['仰望', '全塔', '纵剖'] : nc ? ['前檐', '檐角', '横剖'] : ['全殿', '梁架', '柱网'];
  const titles = jw ? ['从殿前看五间','绕到檐角，看庑殿顶','揭开屋面，沿进深看梁架'] : yl ? ['从月台正看七间','转到檐角，看庑殿顶','俯看殿身，准备数金柱'] : sh ? ['正看大雄宝殿，数七间','绕到殿角，看庑殿顶','从上往下，沿脊看檐角'] : hy ? ['正看大雄宝殿，数九间','绕到殿角，看庑殿顶','从上往下，准备看柱网'] : jc ? ['从殿前看重檐', '走近廊柱，看木雕盘龙', '揭去屋面，看前廊有多深'] : mt ? ['从塔下抬头看', '退后，看六道檐', '剖开看，明暗相间'] : nc
    ? ['正看前檐，数三间', '绕过檐角，看山面', '从侧面看梁架']
    : ['往下滚动，揭开屋顶', '透过梁架，看两圈柱', '俯看内槽与外槽'];
  track.innerHTML = `<div class="fg-approach-rail">
    <strong>${titles[0]}</strong>
    <div class="fg-approach-points" role="group" aria-label="选择模型视角">
    ${labels.map(label => `<button type="button">${label}</button>`).join('<i></i>')}
  </div></div>`;
  lead.before(track);
  const heading = track.querySelector('strong')!;
  const buttons = [...track.querySelectorAll('button')];
  const pace = guidePace();
  const distance = () => track.offsetHeight - (parseFloat(getComputedStyle(track).getPropertyValue('--approach-end')) || 0);
  let ready = false, last = -1, pending = 0;
  function approach(k: number, ms?: number, now = false) {
    const message = jc || hy || sh || yl || jw ? {cmd: 'jc-flow', mode: hy || sh || yl || jw ? 'overview' : '', next: 'approach', weight: k}
      : {cmd: mt ? 'tower-approach' : 'fg-approach', k};
    frame!.querySelector('iframe')?.contentWindow?.postMessage({...message, ms, now}, location.origin);
  }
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
    if (nc) box!.classList.toggle('nc-outside', k < .86);
    const timing = pace.read();
    track.style.setProperty('--approach', String(k));
    const active = k < .30 ? 0 : k < .69 ? 1 : 2;
    if (heading.textContent !== titles[active] || !buttons[0].hasAttribute('aria-pressed')) {
      heading.textContent = titles[active];
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === active)));
    }
    if (ready && lead!.classList.contains('on') && (k < 1 || (last >= 0 && last < 1))) {
      approach(k, timing?.track, now || sh || yl || hy || jc);
    }
    last = k;
  }
  const queue = () => pending ||= requestAnimationFrame(() => update());
  buttons.forEach((button, i) => button.onclick = () => {
    // 由页面滚动驱动相机，触控板和反向划动可随时打断。
    const r = box.getBoundingClientRect();
    const top = parseFloat(getComputedStyle(stage).top) || 0;
    const delta = r.top - top + i * .5 * distance();
    if ((nc || mt || jc || hy || sh || yl || jw) && Math.abs(delta) < 1 && ready && lead.classList.contains('on')) {
      // 读者刚拖过模型，同一个按钮也能回到选中的机位。
      approach(i * .5, 420);
      return;
    }
    scrollBy({ top: delta, behavior: 'smooth' });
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
