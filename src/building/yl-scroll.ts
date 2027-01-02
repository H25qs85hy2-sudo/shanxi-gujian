// 长卷独立于照片轮播，保留上次读到的位置，打开时才读取高清图。
export function muralViewer() {
  const dialog = document.createElement('dialog');
  dialog.className = 'yl-scroll';
  dialog.setAttribute('aria-labelledby','yl-heading');
  dialog.innerHTML = `<header><h2 id="yl-heading">朝元图</h2><span>永乐宫 · 三清殿</span>
    <button type="button" aria-label="收起长卷">收起 ×</button></header>
    <div class="yl-window" tabindex="0" aria-label="左右拖动阅读壁画，也可按左右方向键"><img alt="三清殿《朝元图》全景" draggable="false"></div>
    <div class="yl-rail"><button aria-label="向左看">←</button><div class="yl-strip"><i></i><input type="range" min="0" max="1000" aria-label="长卷位置"></div><button aria-label="向右看">→</button></div>
    <footer><span>左右拖动细看</span><a target="_blank" rel="noopener" href="https://commons.wikimedia.org/wiki/File:元_马君祥等_朝元图（永乐宫三清殿壁画）.jpg">维基共享资源 · 公有领域 ↗</a></footer>`;
  const pane = dialog.querySelector<HTMLElement>('.yl-window')!;
  const image = pane.querySelector('img')!;
  const slider = dialog.querySelector('input')!;
  const indicator = dialog.querySelector('i')!;
  const [close,left,right] = dialog.querySelectorAll('button');
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const limit = () => Math.max(0, pane.scrollWidth-pane.clientWidth);
  let position = .155, opener: HTMLElement;
  function sync() {
    if (!limit() || !dialog.open) return;
    position = pane.scrollLeft / limit();
    slider.value = String(Math.round(position*1000));
    slider.setAttribute('aria-valuetext', Math.round(position*100)+'%');
    indicator.style.width = pane.clientWidth / pane.scrollWidth * 100 + '%';
    indicator.style.left = pane.scrollLeft / pane.scrollWidth * 100 + '%';
    left.disabled = pane.scrollLeft < 1;
    right.disabled = limit() - pane.scrollLeft < 1;
  }
  const fit = () => { if (dialog.open) { pane.scrollLeft = position * limit(); sync(); } };
  new ResizeObserver(fit).observe(pane);
  image.onload = fit;
  pane.onscroll = sync;
  slider.oninput = () => { pane.scrollLeft = Number(slider.value)/1000 * limit(); };
  const step = (sign:number) => pane.scrollBy({left: sign*pane.clientWidth*.72, behavior:still.matches?'instant':'smooth'});
  left.onclick = () => step(-1);
  right.onclick = () => step(1);
  close.onclick = () => dialog.close();
  dialog.addEventListener('keydown', e => {
    if(e.target===slider) return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight') {e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}
    if(e.key==='Home'||e.key==='End') {e.preventDefault();pane.scrollLeft=e.key==='Home'?0:limit()}
  });
  let x = 0;
  pane.onpointerdown = e => {
    if(e.pointerType!=='mouse'||e.button!==0)return;
    x=e.clientX+pane.scrollLeft;
    pane.setPointerCapture(e.pointerId);
  };
  pane.onpointermove = e => {if(pane.hasPointerCapture(e.pointerId) && e.pointerType==='mouse')pane.scrollLeft=x-e.clientX};
  dialog.onclose = () => opener.focus({preventScroll:true});
  return (trigger:HTMLElement) => {
    opener=trigger;
    if(!dialog.isConnected) {
      document.body.append(dialog);
      image.src='./study/yonglegong/preview.webp';
      const full = new Image();
      full.src='./study/yonglegong/scroll.webp';
      full.decode().then(()=>{image.src=full.src}).catch(()=>{});
    }
    dialog.showModal();
    fit();
  };
}
