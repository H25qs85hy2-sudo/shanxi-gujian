import { backCloses } from '../back';

export function popup(label: string, cls: string, body: string, done: () => void) {
  const d = document.createElement('dialog');
  d.className = 'fg-modal ' + cls;
  d.setAttribute('aria-label', label);
  d.innerHTML = body;
  document.body.append(d);
  d.querySelector<HTMLButtonElement>('.fg-close')!.onclick = () => d.close();
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  });
  // 两个弹层分时使用历史记录。保留原节点，包括选中项、原图开关与展开的依据。
  let temporary: (() => void) | undefined;
  function show() {
    const back = backCloses(
      () => d.close(),
      () => {
        const next = temporary;
        temporary = undefined;
        if (next) next();
        else {
          d.remove();
          done();
        }
      },
    );
    d.onclose = back;
    d.showModal();
  }
  show();
  return Object.assign(d, {
    inspect(open: (restore: () => void) => void) {
      const top = d.scrollTop;
      const active = document.activeElement;
      temporary = () =>
        open(() => {
          show();
          if (active instanceof HTMLElement) active.focus({ preventScroll: true });
          d.scrollTop = top;
        });
      d.close();
    },
  });
}
