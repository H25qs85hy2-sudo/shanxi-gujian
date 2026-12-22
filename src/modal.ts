/**
 * 铺满全屏的弹层（看照片、现场模式、在模型里看）打开时，把页面其余部分设为 inert：
 * Tab 键和读屏都不会漏到背后；弹层要直接挂在 body 下。
 * 返回的函数在关掉时调：恢复背后的页面，焦点还给打开它的那个按钮。
 * 弹层上再开弹层（现场模式里看照片）各记各的，先开的不会被后关的提前放开。
 */
export function holdFocus(layer: HTMLElement, from: Element | null = document.activeElement) {
  const behind = [...document.body.children].filter(
    (e): e is HTMLElement => e instanceof HTMLElement && e !== layer && !e.inert && !/^(SCRIPT|STYLE)$/.test(e.tagName),
  );
  for (const e of behind) e.inert = true;
  return () => {
    for (const e of behind) e.inert = false;
    if (from instanceof HTMLElement && from !== document.body && from.isConnected) from.focus({ preventScroll: true });
  };
}
