// 佛光寺第一则故事。两张实拍均取自本页，第三步对读原文，不假定照片中能读清特定字迹。
import './entry-story.css';
import { openPhoto, photosOf } from '../map/photos';

export function wireStory(root: HTMLElement, unitId: string) {
  const article = root.querySelector<HTMLElement>('#stories .bp-stories article:first-child');
  const figure = article?.querySelector<HTMLElement>('.bp-story-img');
  const beam = figure?.querySelector<HTMLButtonElement>('[data-open-photo="foguang/08.jpg"]');
  const caption = figure?.querySelector('figcaption');
  const paras = [...article?.querySelectorAll<HTMLElement>('.bp-story-text p:not(.bp-story-n)') ?? []];
  const pillar = photosOf(unitId).find(photo => photo.file === 'foguang/12.jpg');
  if (!article || !figure || !beam || !caption || !pillar || paras.length !== 3) return;

  const stage = document.createElement('div');
  stage.className = 'story-views';
  const stone = document.createElement('button');
  stone.type = 'button';
  stone.title = beam.title;
  stone.addEventListener('click', () => openPhoto(unitId, pillar.file));
  const image = new Image();
  image.alt = pillar.caption;
  image.loading = 'lazy';
  image.decoding = 'async';
  stone.append(image);
  beam.replaceWith(stage);
  stage.append(beam, stone);

  const rail = document.createElement('div');
  rail.className = 'story-cues';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', '跟随段落看实拍，也可手动切换');
  const buttons = ['梁下题记', '殿前经幢', '两处对读'].map((label, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => show(i));
    rail.append(button);
    return button;
  });
  figure.append(rail);
  const note = caption.lastChild!;
  const captions = [note.textContent!, pillar.caption, '梁下题记与殿前经幢'];
  article.classList.add('story-pair');

  // 只给原句加书线，不重排出处、推断标签和年份锚点。
  for (const [i, para] of paras.entries()) {
    const phrase = i === 2 ? '大中十一年（857）' : '女弟子宁公遇';
    for (const node of para.childNodes) {
      if (!(node instanceof Text)) continue;
      const offset = node.data.indexOf(phrase);
      if (offset < 0) continue;
      const excerpt = node.splitText(offset);
      excerpt.splitText(phrase.length);
      const mark = document.createElement('span');
      mark.className = 'story-clue';
      excerpt.replaceWith(mark);
      mark.append(excerpt);
      break;
    }
  }

  let ready = false;
  let chosen = 0;
  let current = -1;
  function show(index: number) {
    chosen = index;
    const next = ready ? index : 0;
    if (current === next) return;
    current = next;
    article!.dataset.view = String(next);
    note.textContent = captions[next];
    beam!.inert = next === 1;
    stone.inert = next === 0;
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === next));
      button.disabled = i > 0 && !ready;
      paras[i].classList.toggle('reading-cue', i === next);
    });
  }
  show(0);
  image.onload = async () => {
    await image.decode().catch(() => {});
    ready = true;
    show(chosen);
    buttons.forEach(button => button.disabled = false);
  };
  image.onerror = () => { rail.hidden = true; };
  image.src = import.meta.env.BASE_URL + 'photos/' + pillar.file.replace('.jpg', '-m.jpg');

  // 自然滚动经过下一段时才接管手动选择。图和段落都在原文流里，不截获手势。
  const small = matchMedia('(max-width: 760px)');
  let reading = -1;
  let frame = 0;
  function sync() {
    frame = 0;
    const line = small.matches ? Math.min(590, innerHeight * .67) : Math.min(385, innerHeight * .43);
    const next = paras[2].getBoundingClientRect().top <= line ? 2 :
      paras[1].getBoundingClientRect().top <= line ? 1 : 0;
    if (next === reading) return;
    reading = next;
    show(next);
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(sync); };
  const visible = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      window.addEventListener('scroll', schedule, { passive: true });
      schedule();
    } else window.removeEventListener('scroll', schedule);
  });
  visible.observe(article);
  const measure = () => {
    article.style.setProperty('--story-photo-h', figure.offsetHeight + 'px');
    schedule();
  };
  measure();
  new ResizeObserver(() => requestAnimationFrame(measure)).observe(figure);
  // 由年份链接跳来时，受屏高影响，标题和三段可能同时可见。优先采用被定位的那段。
  paras.forEach((para, index) => {
    new MutationObserver(([change]) => {
      if (para.classList.contains('history-mark') && !change.oldValue?.includes('history-mark')) show(index);
    }).observe(para, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  });
}
