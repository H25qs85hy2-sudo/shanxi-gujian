/**
 * 嵌进来的屋顶变形器（roof.html?embed）报自己整页的高度，框跟着变高，读者不用在小框里再滚一次
 * （2026-12-18 体检：古建入门、专题、建筑页的示意 3D 里，右边面板在框里被截断）。
 */
export function fitEmbedHeights() {
  addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const d = e.data as { type?: string; h?: number } | null;
    if (d?.type !== 'embed-height' || !d.h) return;
    for (const f of document.querySelectorAll('iframe'))
      if (f.contentWindow === e.source && f.parentElement) {
        // 边框算在框高里，要补上：少这两像素，框里就能滚两像素，手指在画面上一划先被它接走，页面不动
        const box = f.parentElement;
        box.style.height = `${Math.ceil(d.h) + box.offsetHeight - box.clientHeight}px`;
      }
  });
}

/** 被嵌的页面这边：整页高度一变就告诉外面 */
export function reportEmbedHeight() {
  if (parent === window) return;
  let last = 0;
  const send = () => {
    const h = document.documentElement.scrollHeight;
    if (Math.abs(h - last) < 2) return;
    last = h;
    parent.postMessage({ type: 'embed-height', h }, location.origin);
  };
  new ResizeObserver(send).observe(document.body);
  send();
}
