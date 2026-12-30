// 通用词条来自“古建入门”，木塔专有解释仅在应县木塔页使用。只在读者展开时取图，不在正文插入第二份讲解。
import intro from '../../data/intro.json';
import { citationDetails, type Citation } from '../cite';
import { photosOf, openPhoto } from '../map/photos';
import type { StudyTopic } from './study';
import { backCloses } from '../back';

interface Entry {
  text: string;
  source: Citation;
  shape?: string;
  link: string;
}

const terms = new Map<string, Entry>();
for (const d of intro.form.dimensions) terms.set(d.term, { text: d.text, source: d, link: '#key-form' });
for (const { form, text } of intro.form.shapes) {
  const entry = { text, source: intro.form.shapesSrc, shape: form, link: './intro.html#form' };
  terms.set(form, entry);
  if (form !== '重檐') terms.set(form + '顶', entry);
}
for (const group of intro.structure.terms.groups) {
  for (const [name, text] of group.items) {
    for (const term of name.split(/[、（）]/).filter(Boolean)) {
      terms.set(term, { text: text + '。', source: group, link: './intro.html#terms' });
    }
  }
}
const rule = intro.grade.puzuo;
const dougong: Entry = { text: intro.grade.dougong.text, source: intro.grade.dougong, link: './intro.html#grade' };
terms.set('斗拱', dougong);
terms.set('斗栱', dougong);
for (const term of ['铺作', '四铺作', '五铺作', '六铺作', '七铺作', '八铺作']) {
  terms.set(term, { text: rule.text, source: rule, link: './intro.html#grade' });
}

export function wireTerms(
  root: HTMLElement,
  unitId: string,
  topics: (StudyTopic & { terms?: string[] })[],
  jumpTo?: (index: number, focus: boolean, source?: HTMLButtonElement, top?: number) => void,
) {
  const pageTerms = new Map(terms);
  if (unitId === '1-0088-3-041') {
    const source = { kind: '史料记载', src: ['dt-1933-scan'], where: '第 123、126 页' };
    pageTerms.set('斜栱', { text: '从上方看，栱斜着向两侧伸出。三圣殿次间的补间铺作里，斜栱与正出的华栱夹角为 45°。', source, link: './intro.html#terms' });
    pageTerms.set('减柱造', { text: '在部分梁架下少用内柱，让殿内更开阔。', source: { ...source, where: '第 85 页' }, link: './intro.html#terms' });
  }
  if (unitId === '1-0091-3-044') {
    const source = { kind: '史料记载', src: ['zhou-qian-2023'], where: '1.2.1、2.1 及图 14' };
    for (const [name, text] of [
      ['减柱造', '减少部分内柱，让殿内更空敞。大雄宝殿中央六缝梁架各少用两根柱子。'],
      ['角柱', '位于建筑四角的檐柱。大雄宝殿角柱高 7.30 米。'],
      ['生起', '从明间往两端，檐柱逐渐加高的做法。'],
    ])
      pageTerms.set(name, { text, source, link: '#key-form' });
  }
  if (unitId === '1-0085-3-038') {
    const source = { kind: '史料记载', src: ['lin-liang-1935'], where: '“太原县 晋祠”' };
    for (const [name, text] of [
      ['前廊', '从前檐廊柱到殿门之间的空间。圣母殿前廊深两间。'],
      ['廊柱', '立在围廊外沿、支撑下檐的柱子。'],
      ['童柱', '立在梁上的短柱。圣母殿的童柱托着上檐。'],
      ['四椽栿', '这里指跨过前廊、承托童柱的梁。'],
      ['下昂', '圣母殿下檐的下昂有两种做法，柱头上平放，补间的昂尾向里挑起。'],
      ['平昂', '平放的昂，外端做成昂嘴。'],
      ['柱头铺作', '位于柱子正上方的一组斗拱。'],
    ])
      pageTerms.set(name, { text, source, link: '#key-form' });
    pageTerms.set('减柱法', {
      text: '在柱网中减少部分内柱的做法。',
      source: { kind: '史料记载', src: ['sxwwj-jinci'], where: '介绍正文' },
      link: '#key-form',
    });
  }
  if (unitId === '1-0071-3-024') {
    const source = { src: ['sxwwj-muta', 'chen-mingda'], kind: '史料记载', where: '介绍正文' };
    pageTerms.set('明层', { text: '从塔外能辨认的楼层。木塔有五个明层。', source, link: '#key-form' });
    pageTerms.set('暗层', { text: '夹在相邻两个明层之间的结构层。木塔有四道暗层，从外面很难看出它们也是一层。', source, link: '#key-form' });
    pageTerms.set('副阶', {
      text: '绕首层外面一圈的围廊。木塔最下方那道檐就属于这圈围廊。',
      source: { src: ['li-zehui-2021'], kind: '史料记载', where: '面阔折线图里副阶、一至五层分列' },
      link: '#key-form',
    });
  }
  // 长词优先，防止把“补间铺作”拆成两个词。
  const pattern = new RegExp([...pageTerms.keys()].sort((a, b) => b.length - a.length).join('|'), 'g');
  const photos = photosOf(unitId);
  const definitions = topics.flatMap(t => t.comparison?.items ?? []).filter(m => m.definition);
  const note = document.createElement('aside');
  note.className = 'bp-term-note';
  const dialog = document.createElement('dialog');
  dialog.className = 'bp-term-dialog';
  let active: HTMLButtonElement | undefined;
  let back: (() => void) | undefined;

  const close = () => {
    active?.setAttribute('aria-expanded', 'false');
    active = undefined;
    note.remove();
    if (dialog.open) {
      dialog.close();
      back?.();
    }
  };
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !active || dialog.open) return;
    const button = active;
    close();
    button.focus({ preventScroll: true });
  });

  function show(button: HTMLButtonElement, word: string, entry: Entry) {
    const same = active === button;
    close();
    if (same) return;
    active = button;
    button.setAttribute('aria-expanded', 'true');
    const floating = !!button.closest('table, .bp-step');
    // 读等级表的第一列是本殿，第二列是作对比的另一座建筑。
    const canFollow = ['1-0079-3-032', '1-0085-3-038'].includes(unitId) && button.closest('#key-grade td:first-of-type');
    // 例如南禅寺的叉手现状没有侏儒柱，释义和依据取本殿的对应条目。
    const localTerm = definitions.find(m => m.name === word);
    const topic = floating && !canFollow ? -1 : topics.findIndex(t => t.terms?.includes(word));
    const href = entry.link;
    const local = href.startsWith('#');
    const follow = local && (floating || button.closest(href) || !root.querySelector(href))
      ? '' : `<a href="${href}">${local ? '去看认形制' : '古建入门'} →</a>`;
    note.innerHTML = `<div class="bp-term-top"><b></b><button type="button" aria-label="收起释义">×</button></div>
      <div class="bp-term-body"></div>
      <div class="bp-term-foot"><details><summary>释义依据</summary>${citationDetails(localTerm ?? entry.source, undefined, true)}</details>
      ${follow}</div>`;
    if (jumpTo && topic >= 0) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.textContent = '看讲解 · ' + topics[topic].topic + ' →';
      jump.onclick = () => { const top=button.getBoundingClientRect().top; close(); jumpTo(topic + 1, true, button, top); };
      const foot = note.querySelector('.bp-term-foot')!;
      foot.querySelector(':scope > a')?.remove();
      foot.append(jump);
    }
    note.querySelector('b')!.textContent = word;
    note.querySelector('button')!.onclick = () => { close(); button.focus({ preventScroll: true }); };
    const body = note.querySelector<HTMLElement>('.bp-term-body')!;
    body.textContent = localTerm?.definition ?? entry.text;
    // 斗拱只取本单位明确拍到铺作的实拍，放大沿用有授权和署名的原相册。
    const shot = !floating && /^斗[拱栱]$/.test(word) && photos.find(p => p.kind === '斗拱' && /柱头铺作|檐下的斗拱|前檐斗拱/.test(p.caption));
    if (shot) {
      const zoom = document.createElement('button');
      zoom.type = 'button';
      zoom.className = 'bp-term-shot';
      const img = new Image();
      img.src = import.meta.env.BASE_URL + 'photos/' + shot.file.replace('.jpg', '-s.jpg');
      img.width = shot.w;
      img.height = shot.h;
      img.alt = shot.caption;
      zoom.append(img, '实拍 ↗');
      zoom.onclick = () => openPhoto(unitId, shot.file);
      body.prepend(zoom);
    } else if (entry.shape || word === '面阔') {
      const figure = document.createElement('figure');
      const img = new Image();
      img.src = import.meta.env.BASE_URL + 'terms/' + (entry.shape || 'bays') + '.webp';
      img.style.aspectRatio = entry.shape ? '5/3' : '2.1';
      img.alt = entry.shape ? word + '示意' : '佛光寺东大殿正立面，八根檐柱之间按顺序标出七间';
      img.onerror = () => figure.remove();
      const caption = document.createElement('figcaption');
      caption.textContent = entry.shape ? '通用殿堂示意' : '佛光寺东大殿 · 依据图纸复原';
      figure.append(img, caption);
      body.prepend(figure);
    }
    // 表格和滚动讲解有固定列宽或阅读线，弹层避免撑宽表格、挪动模型画面。
    if (floating) {
      if (!dialog.isConnected) document.body.append(dialog);
      dialog.append(note);
      dialog.showModal();
      back = backCloses(close);
    } else {
      button.closest('p')!.after(note);
      note.scrollIntoView({ block: 'nearest' });
    }
  }

  // 每个小节只标首次出现的词。只处理正文文本节点，保留原有角标、链接和手卡。
  for (const block of root.querySelectorAll('.bp-three, .bp-key')) {
    const seen = new Set<string>();
    for (const p of block.querySelectorAll('p, .bp-grade tbody td')) {
      if (p.closest('[data-jc], figure, .bp-stage, .bp-step-hint, .bp-step-none, .todo')) continue;
      for (const node of [...p.childNodes]) {
        if (!(node instanceof Text)) continue;
        const parts = document.createDocumentFragment();
        let start = 0;
        for (const match of node.data.matchAll(pattern)) {
          const word = match[0], entry = pageTerms.get(word)!;
          const name = entry.shape ?? word;
          if (seen.has(name)) continue;
          seen.add(name);
          const btn = document.createElement('button');
          btn.className = 'bp-term';
          btn.type = 'button';
          btn.textContent = word;
          btn.setAttribute('aria-expanded', 'false');
          btn.setAttribute('aria-label', word + '，查看释义');
          btn.onclick = () => show(btn, word, entry);
          parts.append(node.data.slice(start, match.index), btn);
          start = match.index + word.length;
        }
        if (start) {
          parts.append(node.data.slice(start));
          node.replaceWith(parts);
        }
      }
    }
  }
}
