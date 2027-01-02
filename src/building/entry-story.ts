// 佛光寺第一则故事。两张实拍均取自本页，第三步对读原文，不假定照片中能读清特定字迹。
import './entry-story.css';
import { openPhoto, photosOf } from '../map/photos';

export function wireStory(root: HTMLElement, unitId: string) {
  if (root.matches('.entry-jc,.entry-hy,.entry-sh,.entry-yl')) return wireGlimpse(root, unitId);
  if (root.classList.contains('entry-mt')) return wireLetter(root, unitId);
  if (root.classList.contains('entry-nc')) return wireInk(root);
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

// 南禅寺不拼成两幅图。两处文字都在同一张四椽栿下的题记实拍上。
// 照片的实际取景由原图比例决定，坐标相对 nanchan/10.jpg 的完整画幅。
function wireInk(root: HTMLElement) {
  const article = root.querySelector<HTMLElement>('#stories .bp-stories article:first-child');
  const figure = article?.querySelector<HTMLElement>('.bp-story-img');
  const photo = figure?.querySelector<HTMLButtonElement>('[data-open-photo="nanchan/10.jpg"]');
  const image = photo?.querySelector('img');
  const [first, report] = article?.querySelectorAll<HTMLElement>('.bp-story-text p:not(.bp-story-n)') ?? [];
  if (!article || !figure || !photo || !image || !first || !report) return;

  const words = ['看全行', '建中三年', '重修殿'];
  const clues: HTMLElement[] = [];
  for (const word of words.slice(1)) {
    const node = [...first.childNodes].find(n => n instanceof Text && n.data.includes(word));
    if (!(node instanceof Text)) return;
    const text = node.splitText(node.data.indexOf(word));
    text.splitText(word.length);
    const span = document.createElement('span');
    span.className = 'story-clue';
    text.replaceWith(span);
    span.append(text);
    clues.push(span);
  }

  article.classList.add('story-pair', 'nc-ink');
  photo.classList.add('ink-window');
  const plane = document.createElement('span');
  plane.className = 'ink-plane';
  const surround = image.cloneNode() as HTMLImageElement;
  surround.alt = '';
  surround.setAttribute('aria-hidden', 'true');
  photo.append(surround, plane);
  plane.append(image);
  // 将题记的两处原文定位在照片旁，书线按梁身的斜度贴近原字，随照片一起移动。
  for (const word of words.slice(1)) {
    const mark = document.createElement('span');
    mark.dataset.word = word;
    mark.setAttribute('aria-hidden', 'true');
    mark.className = 'ink-line';
    plane.append(mark);
  }
  const rail = document.createElement('div');
  rail.className = 'story-cues';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', '沿四椽栿下的墨书逐处细看');
  const buttons = words.map((word, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = word;
    b.addEventListener('click', () => show(i));
    rail.append(b);
    return b;
  });
  figure.append(rail);
  rail.addEventListener('keydown', e => {
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (i < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (i + (e.key === 'ArrowLeft' ? 2 : 1)) % 3;
    buttons[next].focus({ preventScroll: true });
    show(next);
  });

  // 先用原中图。只有读到这一则才解码清晰原图，失败就保留中图和原相册入口。
  let high = false;
  const upgrade = () => {
    if (high || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    high = true;
    const hd = new Image();
    hd.src = image.src.replace('-m.jpg', '.jpg');
    void hd.decode().then(() => { image.src = hd.src; }).catch(() => {});
  };

  let frame = 0, reading = -1;
  const small = matchMedia('(max-width: 760px)');
  function step() {
    const line = small.matches ? Math.min(548, innerHeight * .72) : Math.min(215, innerHeight * .34);
    const start = first.getBoundingClientRect().top;
    if (report.getBoundingClientRect().top <= line - 32) return 0;
    if (start <= line - first.offsetHeight * .62) return 2;
    return start <= line ? 1 : 0;
  }
  function show(i: number) {
    article!.dataset.view = String(i);
    buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(j === i)));
    clues.forEach((span, j) => span.classList.toggle('ink-read', i === j + 1));
  }
  show(0);
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const next = step();
      if (reading !== next) show(next);
      reading = next;
    });
  };
  const measure = () => {
    article.style.setProperty('--story-photo-h', figure.offsetHeight + 'px');
    schedule();
  };
  measure();
  new ResizeObserver(() => requestAnimationFrame(measure)).observe(figure);
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      upgrade();
      window.addEventListener('scroll', schedule, { passive: true });
      schedule();
    } else window.removeEventListener('scroll', schedule);
  }, { rootMargin: '180px' }).observe(article);

  // 782 年定位到“建中三年”，1953 年的发现经过回到原照。手动滚过下一处再接管。
  for (const [i, paragraph] of [first, report].entries()) {
    new MutationObserver(() => {
      if (paragraph.classList.contains('history-mark')) {
        reading = step();
        show(i === 0 ? 1 : 0);
      }
    }).observe(paragraph, { attributes: true, attributeFilter: ['class'] });
  }
}

// 木塔首则故事。用画报配图和今景对照，逐一注明照片年代，避免将配图误作来信中的照片。
function wireLetter(root: HTMLElement, unitId: string) {
  const article = root.querySelector<HTMLElement>('#stories .bp-stories article:first-child.no-photo');
  const paras = [...article?.querySelectorAll<HTMLElement>('.bp-story-text p:not(.bp-story-n)') ?? []];
  const list = photosOf(unitId);
  const [town, old, gate] = ['02', '13', '14'].map(id => list.find(p => p.file === 'yingxian/' + id + '.jpg'));
  if (!article || !town || !old || !gate || paras.length !== 3 || !article.querySelector('h3')?.textContent.includes('照相馆')) return;

  const figure = document.createElement('figure');
  figure.className = 'bp-story-img';
  const stage = document.createElement('div');
  stage.className = 'mt-prints';
  const caption = document.createElement('figcaption');
  const kind = document.createElement('span');
  kind.className = 'tag real';
  const note = document.createTextNode('');
  caption.append(kind, note);
  const rail = document.createElement('div');
  rail.className = 'story-cues';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', '随故事看木塔，可点选配图');
  const captions = [town.date + ' 年 · 木塔与应县县城', old.date + ' 年《人民画报》上的木塔', old.date + ' 年与 ' + gate.date + ' 年的木塔'];
  const cues = ['县城远眺', '画报旧影', '今昔对照'].map((name, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.onclick = () => show(i);
    rail.append(button);
    return button;
  });
  const frames = [town, old, gate].map(photo => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = '看大图';
    button.onclick = () => openPhoto(unitId, photo.file, () => button.focus({ preventScroll: true }));
    const image = new Image();
    image.alt = photo.caption;
    image.decoding = 'async';
    image.loading = 'lazy';
    image.src = import.meta.env.BASE_URL + 'photos/' + photo.file.replace('.jpg', '-m.jpg');
    image.onerror = () => {
      // 单张失败也保留整篇正文及年表入口。
      figure.hidden = true;
      article.classList.remove('wide', 'story-pair', 'mt-letter');
      article.classList.add('solo', 'no-photo');
    };
    button.append(image);
    stage.append(button);
    return button;
  });

  const phrases = ['应县最高等照相馆', '店主拍了木塔寄来', '1933 年'];
  for (const [i, para] of paras.entries()) {
    const node = [...para.childNodes].find(n => n instanceof Text && n.data.includes(phrases[i]));
    if (!(node instanceof Text)) continue;
    const text = node.splitText(node.data.indexOf(phrases[i]));
    text.splitText(phrases[i].length);
    const clue = document.createElement('span');
    clue.className = 'story-clue';
    text.replaceWith(clue);
    clue.append(text);
  }
  figure.append(stage, caption, rail);
  article.classList.remove('solo', 'no-photo', 'cols');
  article.classList.add('wide', 'has-photo', 'story-pair', 'mt-letter');
  article.prepend(figure);

  function show(i: number) {
    article!.dataset.view = String(i);
    note.data = captions[i];
    kind.textContent = ['实拍', '资料照', '对照'][i];
    frames[0].inert = i !== 0;
    frames[1].inert = i === 0;
    frames[2].inert = i !== 2;
    cues.forEach((button, j) => {
      button.setAttribute('aria-pressed', String(j === i));
      paras[j].classList.toggle('reading-cue', i === j);
    });
  }
  const small = matchMedia('(max-width: 760px)');
  function step() {
    const line = small.matches ? Math.min(590, innerHeight * .72) : Math.min(355, innerHeight * .44);
    return paras[2].getBoundingClientRect().top <= line ? 2 : paras[1].getBoundingClientRect().top <= line ? 1 : 0;
  }
  let frame = 0, reading = -1;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      const next = step();
      if (next !== reading) show(next);
      reading = next;
    });
  };
  show(0);
  new ResizeObserver(() => {
    article.style.setProperty('--story-photo-h', figure.offsetHeight + 'px');
    schedule();
  }).observe(figure);
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) {
      window.addEventListener('scroll', schedule, { passive: true });
      schedule();
    } else window.removeEventListener('scroll', schedule);
  }).observe(article);
  new MutationObserver(() => {
    if (paras[2].classList.contains('history-mark')) {
      reading = step();
      show(2);
    }
  }).observe(paras[2], {attributes:true, attributeFilter:['class']});
}

// 晋祠第三则。按原文的观察顺序看今景，前廊与盘龙柱两幅竖照均可单独放大。
function wireGlimpse(root: HTMLElement, unitId: string) {
  const yl = root.classList.contains('entry-yl');
  const sh = root.classList.contains('entry-sh');
  const hy = yl || sh || root.classList.contains('entry-hy');
  const bridge = root.querySelector<HTMLButtonElement>(yl ? '#stories .bp-story-img [data-open-photo="yongle/11.jpg"]' : sh ? '#stories .bp-story-img [data-open-photo="shanhua/10.jpg"]' : hy ? '#stories .bp-story-img [data-open-photo="huayan/10.jpg"]' : '#stories .bp-story-img [data-open-photo="jinci/07.jpg"]');
  const figure = bridge?.closest('figure');
  const article = figure?.closest('article');
  const paragraph = article?.querySelector<HTMLElement>('.bp-story-text p:not(.bp-story-n)');
  const note = figure?.querySelector('figcaption')?.lastChild;
  const list = photosOf(unitId);
  const files = yl ? ['yongle/03.jpg','yongle/01.jpg','yongle/11.jpg'] : sh ? ['shanhua/06.jpg', 'shanhua/09.jpg', 'shanhua/10.jpg'] : hy ? ['huayan/03.jpg', 'huayan/09.jpg', 'huayan/10.jpg']
    : ['jinci/02.jpg', 'jinci/04.jpg', 'jinci/07.jpg', 'jinci/05.jpg'];
  const [exterior, interior, detail, dragon] = files.map(file => list.find(p => p.file === file));
  if (!bridge || !figure || !article || !paragraph || !note || !exterior || !interior || !detail || (!hy && !dragon)) return;

  const clues = (yl ? ['整座宫','二十多公里外','原构件'] : sh ? ['大殿两侧','二十四诸天','大吉祥功德天'] : hy ? ['薄伽教藏殿','双手合十','微微露出牙齿'] : ['望见了正殿', '前廊“异常空敞”', '殿前的飞梁']).map(phrase => {
    const node = (yl ? [...article.querySelectorAll('.bp-story-text p')].flatMap(p => [...p.childNodes]) : [...paragraph.childNodes]).find(n => n instanceof Text && n.data.includes(phrase));
    if (!(node instanceof Text)) return;
    const text = node.splitText(node.data.indexOf(phrase));
    text.splitText(phrase.length);
    const span = document.createElement('span');
    span.className = 'story-clue';
    text.replaceWith(span);
    span.append(text);
    return span;
  });

  // 把照片和文字一起停在阅读区。短屏容不下整张卡时仍按普通文流排版。
  const passage = hy ? document.createElement('div') : article;
  if (hy) {
    article.classList.remove('tall');
    passage.className = 'hy-passage';
    article.before(passage);
    passage.append(article);
  }
  article.classList.add('story-pair', 'jc-glimpse');
  const stage = document.createElement('div');
  stage.className = 'jc-prints';
  bridge.replaceWith(stage);
  const pair = document.createElement('div');
  const rail = document.createElement('div');
  rail.className = 'story-cues';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', yl ? '对照原址旧图与新址实拍' : '按故事顺序看今日实拍，可手动切换');
  const buttons = (yl ? ['原址旧图','新址月台','今日殿前'] : sh ? ['殿内','诸天像','吉祥天女'] : hy ? ['殿外','佛坛','合掌露齿'] : ['望正殿', '入前廊', '看飞梁']).map((label, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = () => show(i);
    rail.append(b);
    return b;
  });
  figure.append(rail);
  const [front, depth, post] = (dragon ? [exterior, interior, dragon] : [exterior, interior]).map(photo => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = bridge.title;
    b.onclick = () => openPhoto(unitId, photo.file, () => b.focus({ preventScroll: true }));
    const image = new Image();
    image.alt = photo.caption;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.onerror = () => {
      // 配图加载失败时仍能看原有的故事照片与完整故事。
      rail.hidden = true;
      show(yl ? 0 : 2);
    };
    image.src = import.meta.env.BASE_URL + 'photos/' + photo.file.replace('.jpg', '-m.jpg');
    b.append(image);
    return b;
  });
  if (!hy) pair.append(depth, post);
  const views = yl ? [bridge, front, depth] : [front, hy ? depth : pair, bridge];
  stage.append(...views);
  const dates = yl ? [detail.date,exterior.date,interior.date] : hy ? [exterior.date, interior.date, detail.date] : [detail.date, detail.date, detail.date];
  const captions = yl ? ['《蒲州府志》永乐镇原址图','新址 · 从三清殿月台望向山门','新址 · 三清殿正面'] : [exterior.caption, hy ? interior.caption : '前廊与盘龙柱', detail.caption];
  function show(index: number) {
    const i = rail.hidden ? (yl ? 0 : 2) : index;
    article!.dataset.view = String(i);
    if (yl) figure!.querySelector('figcaption span')?.replaceChildren(i ? '实拍' : '旧图');
    note!.textContent = dates[i] + ' 年 · ' + captions[i];
    buttons.forEach((b, j) => {
      views[j].inert = j !== i;
      b.setAttribute('aria-pressed', String(i === j));
      clues[j]?.classList.toggle('jc-reading', i === j && !rail.hidden);
    });
  }
  rail.addEventListener('keydown', e => {
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (i < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (i + (e.key === 'ArrowLeft' ? 2 : 1)) % 3;
    buttons[next].focus({ preventScroll: true });
    show(next);
  });

  // 这则只有一段，以卡片经过阅读区的距离分三步，不依赖偶然的换行，不接管滚动。
  const small = matchMedia('(max-width: 760px)');
  function step() {
    const y = article!.getBoundingClientRect().top;
    if (hy && passage.classList.contains('hold')) {
      const top = passage.getBoundingClientRect().top;
      return top > 60 ? 0 : top > -78 ? 1 : 2;
    }
    if (hy) return y > (small.matches ? 120 : 108) ? 0 : y > (small.matches ? 48 : 12) ? 1 : 2;
    if (small.matches && innerHeight <= 520) return y > 60 ? 0 : y > -42 ? 1 : 2;
    return y > 76 ? 0 : y > (small.matches ? -18 : -56) ? 1 : 2;
  }
  let frame = 0, reading = -1;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      const next = step();
      if (next !== reading) show(next);
      reading = next;
    });
  };
  show(0);
  if (hy) {
    // 图片和按钮就位后再量卡片。更改停留距离会影响整页高度，避开同一轮尺寸通知。
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const fit = () => {
      passage.classList.toggle('hold', !reduced.matches && article.offsetHeight + 84 < innerHeight);
      schedule();
    };
    new ResizeObserver(() => requestAnimationFrame(fit)).observe(article);
    addEventListener('resize', fit);
    reduced.addEventListener('change', fit);
    fit();
  }
  new ResizeObserver(() => {
    article.style.setProperty('--story-photo-h', figure.offsetHeight + 'px');
    schedule();
  }).observe(figure);
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) {
      window.addEventListener('scroll', schedule, { passive: true });
      schedule();
    } else window.removeEventListener('scroll', schedule);
  }).observe(article);
  new MutationObserver(() => {
    if (paragraph.classList.contains('history-mark')) {
      reading = step();
      show(0);
    }
  }).observe(paragraph, { attributes: true, attributeFilter: ['class'] });
}
