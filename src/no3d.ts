// 3D 打不开、画到一半断掉时给读者的说明。模型页、屋顶变形器、对比页的 3D 都经 createStage（stage.ts）用到它；
// 剪影、线稿（同样要 WebGL）失败时用 failText。
export const NO_3D = '这台设备或浏览器打不开 3D';
const HOW = '换新版的 Chrome、Edge 或 Safari，或在浏览器设置里打开“硬件加速”再试。文字、照片和平面图不受影响。';

/** 只在已经失败时才调：要新开一个 WebGL 来试 */
export function has3d() {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}
export const failText = (other: string) => (has3d() ? other : `${NO_3D}，这里的图画不出来。${HOW}`);

/** 盖在画布上的一块说明；lost 是画到一半被浏览器收走，可以重新读入 */
export function showNo3d(canvas: HTMLElement, lost = false) {
  const box = canvas.parentElement;
  if (!box) return () => {};
  box.querySelector('.no3d')?.remove();
  box.classList.remove('stage-loading', 'skeleton');
  const el = document.createElement('div');
  el.className = 'no3d';
  el.setAttribute('role', 'status');
  el.innerHTML = lost
    ? '<b>3D 画面断了</b><span>多半是内存不够，浏览器把它收走了。关掉几个别的页面再读一次。</span><button type="button">重新读入</button>'
    : `<b>${NO_3D}</b><span>${HOW}</span>`;
  el.querySelector('button')?.addEventListener('click', () => location.reload());
  box.append(el);
  // 嵌在别的页面里时告诉外面，好收起“正在读入”
  if (parent !== window) parent.postMessage({ type: 'model-failed' }, location.origin);
  return () => el.remove();
}
