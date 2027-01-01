import catalog from 'virtual:catalog';
import { units } from '../map/data';
import { allMarks, marksAvailable, MARK_LABELS, setMark, type Mark } from '../marks';
import { chapters, forgetReading, recentReading } from '../reading-log';
import { buildingUrl } from '../page-url';
import { icon } from '../icons';
import './exploration.css';

const tabs = ['recent', 'want', 'been'] as const;
const labels = { recent: '最近阅读', ...MARK_LABELS };
const byId = new Map(catalog.map(b => [b.id, b]));
const byUnit = new Map(catalog.map(b => [b.unitId, b]));
const empty = {
  recent: '打开一座建筑，回来就能接着读。',
  want: '在图录照片上点“想去”，把感兴趣的建筑收在这里。',
  been: '到访后点“去过”，在这里回看走过的地方。',
};

export function exploration(root: HTMLElement, refresh: () => void) {
  const header = document.createElement('div');
  header.className = 'ex-heading';
  const title = root.querySelector('h1')!;
  title.before(header);
  header.append(title);
  header.insertAdjacentHTML('beforeend', `<a class="ex-last"></a>
    <button type="button" class="ex-open" aria-haspopup="dialog">${icon('book')}我的探索</button>`);
  const last = header.querySelector<HTMLAnchorElement>('a')!;
  const open = header.querySelector<HTMLButtonElement>('button')!;
  const drawer = document.createElement('dialog');
  drawer.className = 'ex-drawer';
  drawer.setAttribute('aria-labelledby', 'ex-title');
  drawer.innerHTML = `<div class="ex-top"><h2 id="ex-title">我的探索</h2>
    <button type="button" aria-label="关闭我的探索" autofocus>${icon('close')}</button></div>
    <div class="ex-tabs" role="group" aria-label="查看记录">
      ${tabs.map(t => `<button type="button">${labels[t]} <span></span></button>`).join('')}
    </div>
    <div class="ex-body"><p role="status"></p><ul></ul></div>
    <div class="ex-foot"><span></span><button type="button">清空阅读记录</button></div>`;
  document.body.append(drawer);
  const bar = drawer.querySelector<HTMLElement>('.ex-tabs')!;
  const buttons = [...bar.querySelectorAll('button')];
  const ul = drawer.querySelector('ul')!;
  const body = ul.parentElement!;
  const status = drawer.querySelector('p')!;
  const clear = drawer.querySelector<HTMLButtonElement>('.ex-foot button')!;
  const tip = drawer.querySelector<HTMLElement>('.ex-foot span')!;
  let current: typeof tabs[number] = 'recent';
  let confirming = false;
  const reset = () => { confirming = false; clear.textContent = '清空阅读记录'; };
  function render() {
    reset();
    const recent = recentReading().filter(e => byId.has(e.id));
    const first = recent[0];
    last.hidden = !first;
    if (first) {
      last.href = buildingUrl(first.id) + '#' + first.chapter;
      last.textContent = '接着读 · ' + byId.get(first.id)!.name + ' · ' + chapters[first.chapter] + ' →';
    }
    if (!drawer.open) return;
    const marks = allMarks();
    const matched = (m: Mark) => units.filter(u => marks[u.id] === m);
    const counts = { recent: recent.length, want: matched('want').length, been: matched('been').length };
    buttons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(tabs[i] === current));
      b.querySelector('span')!.textContent = String(counts[tabs[i]]);
    });
    bar.style.setProperty('--ex-slot', tabs.indexOf(current) * 100 + '%');
    const reading = current === 'recent';
    clear.hidden = !reading || !recent.length;
    tip.textContent = reading ? '只在本机保留最近 12 座' : '参观标记只保存在本机';
    status.hidden = counts[current] > 0;
    status.textContent = empty[current];
    ul.replaceChildren();
    function add(id: string, name: string, detail: string, url: string, cover?: string | null) {
      const row = document.createElement('li');
      const link = document.createElement('a');
      link.href = url;
      link.innerHTML = `<span class="ex-pic">${icon('pin')}</span><span><b></b><small></small></span>`;
      if (cover) {
        const photo = new Image();
        photo.alt = '';
        photo.loading = 'lazy';
        photo.src = import.meta.env.BASE_URL + 'photos/' + cover.replace(/-m\.jpg$/, '-s.jpg');
        link.firstElementChild!.replaceChildren(photo);
      }
      link.querySelector('b')!.textContent = name;
      link.querySelector('small')!.textContent = detail + ' →';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.innerHTML = icon('close');
      remove.title = (reading ? '移除阅读记录' : '取消' + labels[current]) + ' · ' + name;
      remove.setAttribute('aria-label', remove.title);
      remove.onclick = () => {
        const i = [...ul.children].indexOf(row);
        if (reading) { forgetReading(id); render(); }
        else { setMark(id, null); refresh(); }
        const next = ul.children[Math.min(i, ul.childElementCount - 1)];
        (next?.querySelector('button') ?? buttons[tabs.indexOf(current)]).focus({ preventScroll: true });
      };
      row.append(link, remove);
      ul.append(row);
    }
    if (current === 'recent') {
      for (const { id, chapter } of recent) {
        const b = byId.get(id)!;
        add(id, b.name, '接着读 · ' + chapters[chapter], buildingUrl(id) + '#' + chapter, b.cover);
      }
    } else for (const unit of matched(current)) {
      const b = byUnit.get(unit.id);
      add(unit.id, b?.name ?? unit.name, b?.place ?? unit.record.county + ' · 地图名片',
        b ? buildingUrl(b.id) : './?map#' + encodeURIComponent(unit.id), b?.cover);
    }
  }
  buttons.forEach((b, i) => b.onclick = () => {
    if (current === tabs[i]) return;
    current = tabs[i];
    render();
    body.scrollTop = 0;
    remember();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      body.getAnimations().forEach(a => a.cancel());
      body.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 200);
    }
  });
  clear.onblur = reset;
  clear.onclick = () => {
    if (!confirming) { confirming = true; clear.textContent = '确认清空阅读记录？'; return; }
    forgetReading();
    render();
    buttons[0].focus();
  };
  // 只给抽屉增加一步。切换标签、滚动列表只更新这一步，不把个人记录写进网址。
  function remember() {
    if (!drawer.open || location.hash !== '#records') return;
    history.replaceState({ ...history.state, records: { tab: current, top: body.scrollTop } }, '');
  }
  function route() {
    if (location.hash === '#records' && marksAvailable()) {
      if (drawer.open) return;
      const saved = history.state?.records;
      if (saved && tabs.includes(saved.tab)) current = saved.tab;
      open.getAnimations().forEach(a => a.cancel());
      drawer.showModal();
      render();
      body.scrollTop = saved?.top ?? 0;
    } else if (drawer.open) {
      drawer.close();
      open.focus({ preventScroll: true });
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        open.animate([{backgroundColor:'var(--accent-tint)',borderColor:'var(--accent)'},{backgroundColor:'var(--panel)',borderColor:'var(--line)'}],{duration:680,delay:180,easing:'ease-out'});
      }
    }
  }
  function show() {
    if (drawer.open || !marksAvailable()) return;
    history.pushState({ ...history.state, records: { tab: current, top: 0 } }, '', '#records');
    route();
  }
  function close() {
    remember();
    history.back();
  }
  open.onclick = show;
  drawer.querySelector<HTMLButtonElement>('.ex-top button')!.onclick = close;
  drawer.oncancel = e => { e.preventDefault(); close(); };
  drawer.onclick = e => { if (e.target === drawer && e.clientX > drawer.getBoundingClientRect().right) close(); };
  ul.addEventListener('click', remember, true);
  let timer = 0;
  body.addEventListener('scroll', () => {
    clearTimeout(timer);
    timer = window.setTimeout(remember, 120);
  });
  window.addEventListener('popstate', route);
  window.addEventListener('hashchange', route);
  // 从外部直达，先留下目录作为返回目标。刷新、前进、从建筑页返回都沿用原历史。
  if (location.hash === '#records' && marksAvailable() && !history.state?.records) {
    history.replaceState(history.state, '', location.pathname + location.search);
    show();
  }
  route();
  return () => { header.classList.toggle('ex-disabled', !marksAvailable()); render(); };
}
