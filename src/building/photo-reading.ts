import './photo-reading.css';
import { registerPhotoLayer } from '../map/photos';
import { icon } from '../icons';
import intro from '../../data/intro.json';

type Mark = { x: number; y: number; label: string };

/** 坐标和文字均来自这张照片所属的“认形制”，不把其他视角的点套在大图上。 */
export function wirePhotoReading(root: HTMLElement, { file, marks }: {file: string; marks: Mark[]}, context: string) {
  const original = root.querySelector<HTMLButtonElement>('.bp-real-img')!;
  let selected = -1;
  let near = false;
  let clean = false;
  original.addEventListener('click', e => {
    const hit = (e.target as Element).closest('.bp-mark');
    if (hit) selected = [...original.querySelectorAll('.bp-mark')].indexOf(hit);
    clean = !!original.closest('.no-marks');
  });
  root.querySelector('.bp-read-photo')!.addEventListener('click', () => { clean = false; });

  // 按标注序号直达。关闭时仍回到这张实拍所在的正文。
  const initial = Number(new URLSearchParams(location.search).get('readphoto')) - 1;
  if (marks[initial]) void document.fonts.ready.then(() => requestAnimationFrame(() => {
    selected = initial;
    original.scrollIntoView({ block: 'center', behavior: 'instant' });
    original.focus({ preventScroll: true });
    original.click();
  }));

  registerPhotoLayer(file, (el, img, photo) => {
    const stage = document.createElement('div');
    stage.className = 'pr-stage';
    stage.style.setProperty('--ratio', String(photo.w / photo.h));
    stage.style.setProperty('--natural', photo.w + 'px');
    const panel = document.createElement('section');
    panel.className = 'pr-panel';
    panel.setAttribute('aria-label', '实拍识读');
    panel.innerHTML = `
      <header><b>实拍识读</b><button type="button" class="pr-plain">${icon('view')} 看原图</button></header>
      <div class="pr-list" role="group" aria-label="选择照片上的部位"></div>
      <p aria-live="polite"></p>
      <button class="pr-zoom" type="button"></button>`;
    const zoom = panel.querySelector<HTMLButtonElement>('.pr-zoom')!;
    const text = panel.querySelector('p')!;
    const list = panel.querySelector<HTMLElement>('.pr-list')!;
    const plain = panel.querySelector<HTMLButtonElement>('.pr-plain')!;
    const restore = document.createElement('button');
    restore.className = 'pr-restore';
    restore.innerHTML = `${icon('view')} 显示识读`;
    restore.type = 'button';
    img.before(stage);
    stage.append(img);
    stage.after(panel, restore);
    el.classList.add('pr-open');

    const parts = marks.map(({label}, i) => {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'pr-pin';
      pin.setAttribute('aria-label', label);
      const title = document.createElement('span');
      title.textContent = label.split('：')[0];
      pin.append(title);
      const row = document.createElement('button');
      row.type = 'button';
      const n = document.createElement('small');
      n.textContent = String(i + 1).padStart(2, '0');
      row.append(n, label.split('：')[0]);
      list.append(row);
      stage.append(pin);
      row.onclick = pin.onclick = () => {
        selected = selected === i ? -1 : i;
        if (selected < 0) near = false;
        update();
      };
      return { pin, row };
    });
    // 图签和箭头分别定位。两侧预留白边，放大后按新的归一化位置重新避让。
    function fitTips() {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      parts.forEach(({pin}) => {
        const side = pin.firstElementChild!.getBoundingClientRect().width / 2 + 6;
        const x = parseFloat(pin.style.left) * width / 100;
        pin.style.setProperty('--nudge', Math.max(side - x, Math.min(width - x - side, 0)) + 'px');
        pin.classList.toggle('pr-below', parseFloat(pin.style.top) * height / 100 < 64);
      });
    }
    const observer = new ResizeObserver(fitTips);
    observer.observe(stage);
    function update() {
      const point = marks[selected];
      const scale = near && point && !clean ? 2.1 : 1;
      const shift = (v: number) => Math.min(0, Math.max(1 - scale, .5 - v * scale));
      const dx = shift(point?.x ?? .5), dy = shift(point?.y ?? .5);
      img.style.transform = `translate(${dx * 100}%,${dy * 100}%) scale(${scale})`;

      stage.classList.toggle('pr-closeup', scale > 1);
      parts.forEach(({pin, row}, i) => {
        const x = marks[i].x * scale + dx;
        const y = marks[i].y * scale + dy;
        pin.style.left = x * 100 + '%';
        pin.style.top = y * 100 + '%';

        pin.inert = clean || (scale > 1 && i !== selected);
        pin.setAttribute('aria-pressed', String(i === selected));
        row.setAttribute('aria-pressed', String(i === selected));
      });
      fitTips();
      const label = point?.label ?? '';
      const detail = label.split('：')[1];
      // 斗拱直接复用与正文相同的词条；其余读图回到所在建筑的原文，避免虚构释义。
      const excerpt = /斗[栱拱]/.test(label) ? intro.grade.dougong.text :
        ((detail && context.split('。').find(s => s.includes(detail))) ||
         (label && context.split('。').find(s => s.includes(label))) || '');
      if (!point) text.textContent = context;
      else if (excerpt) text.textContent = excerpt.endsWith('。') ? excerpt : excerpt + '。';
      else if (detail) text.textContent = label + '。';
      else {
        // 无单独释义时仅按已核对的点位指路，不从其他建筑借用构造判断。
        const x = point.x < .35 ? '左' : point.x > .65 ? '右' : '中';
        const y = point.y < .35 ? '上' : point.y > .65 ? '下' : '中';
        const region = y === '中' ? (x === '中' ? '中央' : x + '侧') : (x === '中' ? y + '方' : x + y + '方');
        text.textContent = near ? '已放大' + label + '。切换标记可对照其他部位。' : '在照片' + region + '找' + label + '，点“看细部”放大这一处。';
      }
      zoom.disabled = !point;
      zoom.innerHTML = point ? near ? `${icon('zoomOut')} 回到全图` : `${icon('search')} 看细部` : '点选图上的标记';
      panel.hidden = clean;
      restore.hidden = !clean;
      el.classList.toggle('pr-clean', clean);
    }
    zoom.onclick = () => { near = !near; update(); };
    plain.onclick = () => { clean = true; update(); restore.focus(); };
    restore.onclick = () => { clean = false; update(); plain.focus(); };
    update();
    return () => {
      if (stage.contains(document.activeElement) || panel.contains(document.activeElement) || restore === document.activeElement)
        el.querySelector<HTMLButtonElement>('.lb-close')!.focus({preventScroll:true});
      observer.disconnect();
      el.classList.remove('pr-open', 'pr-clean');
      img.style.removeProperty('transform');
      stage.replaceWith(img);
      panel.remove();
      restore.remove();
    };
  });
}
