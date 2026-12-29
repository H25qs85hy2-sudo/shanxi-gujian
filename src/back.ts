// 盖在页面上的一层（全屏大图、分享图弹窗）打开时在浏览记录里添一步：手机上按“后退”只关这一层，不离开这一页，
// 也不退出底下的现场模式。返回的函数给 × 之类的关闭用，把添的那一步退掉。
// 这两种后退都不让页面上别的 popstate 处理看到。
export function backCloses(hide: () => void, afterBack?: () => void) {
  let open = true;
  // 退回来时不让浏览器自己摆滚动位置：开着时页面上方读好了东西、变高了，摆回去会错开
  const restore = history.scrollRestoration;
  const onPop = (e: PopStateEvent) => {
    e.stopImmediatePropagation();
    window.removeEventListener('popstate', onPop, true);
    requestAnimationFrame(() => {
      history.scrollRestoration = restore;
      // 前一层退出后才能安全地打开下一层（例如从对照图切换到相册）。
      afterBack?.();
    });
    if (!open) return;
    open = false;
    hide();
  };
  window.addEventListener('popstate', onPop, true);
  history.scrollRestoration = 'manual';
  history.pushState(history.state, '', location.href);
  return () => {
    if (!open) return;
    open = false;
    history.back();
  };
}
