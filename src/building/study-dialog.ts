import { backCloses } from '../back';

export function popup(label: string, cls: string, body: string, done: () => void) {
  const d = document.createElement('dialog');
  d.className = 'fg-modal ' + cls;
  d.setAttribute('aria-label', label);
  d.innerHTML = body;
  document.body.append(d);
  const back = backCloses(() => d.close(), done);
  d.querySelector<HTMLButtonElement>('.fg-close')!.onclick = () => d.close();
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  });
  d.onclose = () => {
    back();
    d.remove();
  };
  d.showModal();
  return d;
}
