// 画面从触发按钮展开。用同一比例缩放，裁切部分逐渐显露，避免屋顶被拉伸。
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let outgoing: HTMLElement | undefined;

function align(from: DOMRect, full: DOMRect) {
  if (!full.width || !full.height || !from.width || !from.height) return;
  const k = Math.max(from.width / full.width, from.height / full.height);
  const dx = from.left + from.width/2 - full.left - full.width/2;
  const dy = from.top + from.height/2 - full.top - full.height/2;
  const x = Math.max(0, (full.width - from.width / k) / 2);
  const y = Math.max(0, (full.height - from.height / k) / 2);
  return {transform: `translate(${dx}px, ${dy}px) scale(${k})`, clipPath: `inset(${y}px ${x}px round 5px)`};
}

const fullSize = {transform: 'translate(0px,0px) scale(1)', clipPath: 'inset(0px 0px round 0px)'};
export function galleryMotion(el: HTMLElement, img: HTMLImageElement, button: HTMLElement) {
  outgoing?.remove();
  let entering: Animation | undefined;
  if (!reduce()) {
    el.animate([{backgroundColor:'rgba(20,17,14,0)'},{backgroundColor:'rgba(20,17,14,.94)'}], {duration:280, easing:'ease-out'});
    for(const child of el.querySelectorAll<HTMLElement>('.lb-cap, button'))
      child.animate([{opacity:0},{opacity:1}],{duration:180,delay:110,fill:'backwards'});
  }
  let first = true;
  function arrive() {
    if (!first) return;
    first = false;
    if (reduce()) return;
    // 带识读标注时，共同淡入，避免图像与标记各自移动。
    if (el.classList.contains('pr-open')) {
      for (const part of el.querySelectorAll('.pr-stage, .pr-panel'))
        part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
      return;
    }
    const start = align(button.getBoundingClientRect(),img.getBoundingClientRect());
    if (!start) return;
    entering = img.animate([start,fullSize],{duration:340,easing:'cubic-bezier(.2,.75,.18,1)'});
  }
  function leave() {
    if (reduce() || !button.isConnected || !img.naturalWidth || img.classList.contains('skeleton')) return;
    const end = button.getBoundingClientRect();
    if (end.bottom <= 0 || end.top >= innerHeight) return;
    const box = (el.querySelector('.pr-stage') ?? img).getBoundingClientRect();
    const to = align(end,box);
    if (!to) return;
    entering?.cancel();
    // 立即释放焦点和历史栈。只有无交互的影像留在上层完成退场。
    const plane = document.createElement('div');
    plane.inert = true;
    plane.setAttribute('aria-hidden','true');
    plane.className = 'gallery-leaving';
    const copy = new Image();
    copy.src = img.currentSrc || img.src;
    copy.style.cssText = `position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;object-fit:contain`;
    plane.append(copy);
    document.body.append(plane);
    outgoing = plane;
    plane.animate([{backgroundColor:'rgba(20,17,14,.94)'},{backgroundColor:'rgba(20,17,14,0)'}], {duration:230,easing:'ease-in',fill:'forwards'});
    const flight=copy.animate([fullSize,to],{fill:'forwards',duration:280,easing:'cubic-bezier(.35,0,.22,1)'});
    flight.finished.finally(() => {
      plane.remove();
      if (outgoing === plane) outgoing = undefined;
    });
    button.animate([{boxShadow:'0 0 0 2px var(--accent)'},{boxShadow:'0 0 0 5px transparent'}],{delay:225,duration:620,easing:'ease-out'});
  }
  return { arrive, leave };
}
