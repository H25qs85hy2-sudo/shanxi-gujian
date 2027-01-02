import { wireShanhua } from './shanhua';
import { mountSequence } from './sh-sequence';
import { wireDetails } from './study-details';
import { wireTower, towerLink } from './tower';
import { icon } from '../icons';
import { popup } from './study-dialog';
import { openPhoto, type Photo } from '../map/photos';
import { buildingUrl } from '../page-url';
import { compareStudy, type Mark, type Comparison } from './study-pair';
import './study.css';

export interface StudyTopic {
  text?: string;
  topic?: string;
  guideId?: string;
  comparison?: Comparison;
  details?: { id: string; label: string; text: string }[];
}

const link =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 15 6-6m-4-3 2-2a5 5 0 0 1 7 7l-3 3M13 18l-2 2a5 5 0 0 1-7-7l3-3"/></svg>';

type PageInfo = { id: string; name: string };
// 卡片由调用处传进来：下一张刚露出来、还没轮到它时也能点，不能去找当前亮着的那张
function shareStudy(page: PageInfo, card: HTMLElement, topic: StudyTopic, k: number, focused: Mark | undefined, done: () => void) {
  const url = new URL(buildingUrl(page.id));
  url.searchParams.set('guide', topic.guideId!);
  if (topic.guideId === 'jumps') url.searchParams.set('jump', String(k));
  const detail = topic.details?.find(m => m.id === card.dataset.focus);
  const part = detail?.id ?? focused?.part;
  if (part) url.searchParams.set('part', part);
  const compareJump = page.id === 'jiwangmiao' && (part === 'post' || part === 'between') && k > 0;
  if (compareJump) url.searchParams.set('jump', String(k));
  if (part === 'bays' && card.dataset.bay) url.searchParams.set('bay', card.dataset.bay);
  if (card.dataset.rows) url.searchParams.set('rows', card.dataset.rows);
  if (card.dataset.seat) url.searchParams.set('seat', card.dataset.seat);
  const title = (page.id === 'muta' ? towerLink(url, card, topic.topic!) : detail?.label ?? focused?.name ?? topic.topic) + (topic.guideId === 'jumps' || compareJump ? ' · 第' + '一二三四'[k - 1] + '跳' : '');
  const d = popup(
    '分享讲解',
    'fg-share',
    `<section>
    <header><h2>分享讲解</h2><button type="button" class="fg-close" aria-label="关闭">${icon('close')}</button></header>
    <p>${page.name} · <b>${title}${card.dataset.seat ? ' · ' + card.dataset.seat : ''}</b></p>
    <div class="fg-link"><input readonly aria-label="讲解链接"><button>复制链接</button></div>
    <footer><small role="status">打开链接会直接定位到这段讲解</small><a target="_blank" rel="noopener">打开链接 ↗</a></footer>
  </section>`,
    done,
  );
  const input = d.querySelector('input')!;
  input.value = url.href;
  input.onclick = () => input.select();
  d.querySelector('a')!.href = url.href;
  const copy = d.querySelector<HTMLButtonElement>('.fg-link button')!;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url.href);
      copy.textContent = '已复制';
    } catch {
      input.select();
      if (document.execCommand('copy')) copy.textContent = '已复制';
      else d.querySelector('small')!.textContent = '链接已选中，可手动复制';
    }
  };
}

export function wireReading(
  root: HTMLElement,
  page: PageInfo,
  unitId: string,
  photos: Photo[],
  topics: StudyTopic[],
  jump: (index: number, focus?: boolean) => void,
) {
  root.classList.add('fg-reading');
  const cards = [...root.querySelectorAll<HTMLElement>('.bp-scrolly .bp-step')];
  const frame = () => root.querySelector<HTMLIFrameElement>('.bp-stage-frame:not([hidden]) iframe')?.contentWindow;
  if (page.id === 'huayansi') root.classList.add('hy-reading');
  if (page.id === 'yonglegong' || page.id === 'jiwangmiao') root.classList.add('hall-sequence');
  if (topics.some(t => t.details)) wireDetails(cards, topics, frame, page.id);
  if (page.id === 'shanhuasi') wireShanhua(root, cards, photos, unitId);
  if (page.id === 'muta') wireTower(cards, topics, photos, unitId, jump);
  const control = (v: number | boolean) =>
    frame()?.postMessage({ cmd: 'jump-control', ...(typeof v === 'number' ? { k: v } : { on: v }) }, location.origin);
  const query = new URLSearchParams(location.search);
  const nanchan = page.id === 'nanchan';
  if (nanchan && query.get('guide') === 'beams') query.set('guide', 'braces');
  const total = nanchan ? 2 : 4;
  let k = matchMedia('(prefers-reduced-motion: reduce)').matches ? total : 1;
  if (page.id === 'jiwangmiao') {
    const n = Number(query.get('jump'));
    k = query.get('guide') === 'brackets' && ['post', 'between'].includes(query.get('part') ?? '') && [1, 2].includes(n) ? n : 0;
  }
  const jumpCard = (page.id === 'foguang' || nanchan) && !matchMedia('(prefers-reduced-motion: reduce)').matches
    ? cards[topics.findIndex(t => t.guideId === 'jumps') + 1] : undefined;
  if (jumpCard) {
    const requested = Number(query.get('jump'));
    if (query.get('guide') === 'jumps' && Number.isInteger(requested) && requested > 0 && requested <= total) k = requested;
    jumpCard.dataset.focus = String(k);
    mountSequence(jumpCard, Array.from({length: total}, (_, i) => ({ id: String(i + 1), text: '' })),
      id => { jumpCard.dataset.focus = id; });
  }
  let playing = !jumpCard && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pending: number | undefined;
  let locked = false;
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== frame()) return;
    if (page.id === 'jiwangmiao' && e.data?.type === 'model-ready' && k)
      frame()?.postMessage({ cmd: 'jw-jump', k }, location.origin);
    if (e.data?.type !== 'jump-state') return;
    k = e.data.k;
    playing = e.data.playing;
    // 只有按钮、实拍返回和读者主动播放会反向定位正文，滚动回执不能再推动页面。
    if (jumpCard && e.data.align && jumpCard.classList.contains('on') && !locked) {
      jumpCard.dataset.focus = String(k);
      jump(cards.indexOf(jumpCard));
    }
    if (pending) {
      control(pending);
      pending = undefined;
    } else if (locked && playing) control(false);
  });
  let source: HTMLButtonElement | undefined;
  let returnTop: number | undefined;
  const fromTerm = (i: number, focus: boolean, origin?: HTMLButtonElement, top?: number) => {
    returnTop = top;
    source = origin;
    const chapter = origin?.closest('#card')
      ? '名片'
      : origin?.closest('#key-form')
        ? '认形制'
        : origin?.closest('#key-grade')
          ? '读等级'
          : origin?.closest('#key-structure')
            ? '拆结构'
            : '原文';
    for (const back of cards.flatMap((c) => [...c.querySelectorAll<HTMLButtonElement>('.fg-back')])) {
      back.hidden = !origin;
      back.dataset.brief = '← ' + (origin?.textContent || '返回');
      back.textContent = origin ? '← 返回' + chapter + '中的「' + origin.textContent + '」' : '';
    }
    if (nanchan && origin && topics[i - 1]?.guideId === 'braces')
      cards[i]?.dispatchEvent(new CustomEvent('nc-term', { detail: origin.textContent }));
    if (topics[i - 1]?.details && origin) cards[i]?.dispatchEvent(new CustomEvent('jc-word', { detail: origin.textContent }));
    if (page.id === 'muta' && origin) cards[i]?.dispatchEvent(new CustomEvent('tower-term', { detail: origin.textContent }));
    jump(i, focus);
  };
  function goBack() {
    const el = source;
    if (!el) return;
    source = undefined;
    for (const b of root.querySelectorAll<HTMLButtonElement>('.fg-back')) b.hidden = true;
    const floating = el.closest('table');
    if (!floating && el.getAttribute('aria-expanded') !== 'true') el.click();
    const rect = el.getBoundingClientRect();
    const spot = returnTop ?? Math.min(innerHeight * 0.44, innerHeight - 400);
    scrollBy({ top: rect.top - Math.max(75, Math.min(spot, innerHeight - 95)), behavior: 'instant' });
    returnTop = undefined;
    el.focus({ preventScroll: true });
    if (floating) el.click();
    if (root.classList.contains('fg-page')) {
      const word = floating ? document.querySelector<HTMLElement>('.bp-term-dialog[open] .bp-term-top b') ?? el : el;
      word.classList.add('fg-returned');
      window.setTimeout(() => word.classList.remove('fg-returned'), 1800);
    }
  }
  cards.forEach((c, i) => {
    const back = document.createElement('button');
    back.className = 'fg-back';
    back.hidden = true;
    back.onclick = (e) => {
      e.stopPropagation();
      goBack();
    };
    c.append(back);
    const topic = topics[i - 1];
    if (!topic?.guideId) return;
    c.classList.toggle('fg-jumps', topic.guideId === 'jumps');
    const head = c.querySelector<HTMLElement>('.bp-guide-head')!;
    const share = document.createElement('button');
    share.innerHTML = link + '分享讲解';
    share.className = 'fg-share-btn';
    share.setAttribute('aria-haspopup', 'dialog');
    head.append(share);
    const pause = () => {
      const resume = topic.guideId === 'jumps' && playing;
      if (topic.guideId === 'jumps') {
        locked = true;
        control(false);
      }
      return (mark?: Mark) => {
        locked = false;
        if (topic.guideId === 'jumps' && mark?.jump) control(mark.jump);
        else if (resume) control(true);
      };
    };
    let focused: Mark | undefined;
    const initialScene = JSON.parse(c.dataset.scene!);
    const buttons = new Map<string, HTMLButtonElement>();
    const focusPart = (part?: string | null) => {
      if (!part) return;
      const mark = topic.comparison?.items.find((entry) => entry.part === part);
      if (!mark) return;
      focused = mark;
      if (c.classList.contains('nc-beams')) c.dataset.focus = part;
      buttons.forEach((b, key) => b.setAttribute('aria-pressed', String(key === part)));
      const tags = part === initialScene.part ? initialScene.tags : [{ part }];
      c.dataset.scene = JSON.stringify({ ...initialScene, part, tags });
    };
    if (nanchan && topic.guideId === 'braces') {
      c.classList.add('nc-beams');
      const choices = document.createElement('div');
      choices.className = 'jc-bar nc-parts';
      choices.setAttribute('role', 'group');
      choices.setAttribute('aria-label', '在梁架中定位构件');
      for (const mark of [...(topic.comparison?.items ?? [])].reverse()) {
        const part = mark.part;
        if (!part) continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = mark.name;
        b.onclick = () => {
          focusPart(part);
          if (!c.classList.contains('on')) return jump(i);
          c.dispatchEvent(new CustomEvent('guide-part', { bubbles: true }));
        };
        choices.append(b);
        buttons.set(part, b);
      }
      c.querySelector('.bp-guide')!.before(choices);
      // 沿剖面从下往上读。同一段原文、同一组按钮，点选和滚动共用构件状态。
      const parts = [...buttons.keys()];
      focusPart(parts[0]);
      mountSequence(c, parts.map(id => ({ id, text: '' })), focusPart);
      c.addEventListener('nc-term', e => {
        const mark = topic.comparison?.items.find(m => m.name === (e as CustomEvent).detail);
        focusPart(mark?.part);
        c.dispatchEvent(new CustomEvent('guide-part', { bubbles: true }));
      });
    }
    if (topic.details) {
      const sync = () => { focused = topic.comparison?.items.find(t => t.model === c.dataset.focus); };
      sync();
      c.addEventListener('jc-update', sync);
    } else if (query.get('guide') === topic.guideId) focusPart(query.get('part'));
    share.onclick = () => shareStudy(page, c, topic, k, focused, pause());
    const opener = head.querySelector<HTMLButtonElement>('button[data-open-photo]');
    if (!opener) return;
    const ph = photos.find((p) => p.file === opener.dataset.openPhoto);
    const pair = topic.comparison;
    if (!ph || !pair) return;
    opener.removeAttribute('data-open-photo');
    opener.innerHTML = icon('photo') + '对照实拍';
    opener.setAttribute('aria-haspopup', 'dialog');
    opener.onclick = () => {
      const finish = pause();
      compareStudy(page, pair, ph, k, focused, (mark, large) => {
        finish(mark);
        if (mark?.part) {
          if (topic.details) c.dispatchEvent(new CustomEvent('jc-return', { detail: mark.model }));
          else focusPart(mark.part);
          c.dispatchEvent(new CustomEvent('guide-part', { bubbles: true }));
        }
        if (large) openPhoto(unitId, ph.file);
      }, root.classList.contains('fg-page') ? restore => openPhoto(unitId, ph.file, restore) : undefined);
    };
  });
  const selected = topics.findIndex((t) => t.guideId === query.get('guide'));
  if (selected >= 0)
    void document.fonts.ready.then(() =>
      requestAnimationFrame(() => {
        const n = Number(query.get('jump'));
        if (!jumpCard && topics[selected].guideId === 'jumps' && Number.isInteger(n) && n > 0 && n <= total) pending = n;
        jump(selected + 1, false);
      }),
    );
  return fromTerm;
}
