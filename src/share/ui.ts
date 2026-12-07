import type { ShareCard } from './card';

export function wireShare(button: HTMLButtonElement, card: ShareCard) {
  button.addEventListener('click', async () => {
    const dialog = document.createElement('dialog');
    dialog.className = 'share-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-labelledby', 'share-title');
    dialog.innerHTML = `<div class="share-panel">
      <div class="share-head">
        <h2 id="share-title">分享图</h2>
        <button type="button" class="share-close" aria-label="关闭" autofocus>×</button>
      </div>
      <p class="share-status" role="status">正在生成……</p>
      <div class="share-result" hidden>
        <img />
        <a class="share-download">下载图片</a>
        <p class="share-hint"></p>
      </div>
    </div>`;

    let objectUrl: string | undefined;
    const close = () => dialog.close();
    dialog.querySelector('.share-close')!.addEventListener('click', close);
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) close();
    });
    dialog.addEventListener('keydown', (e) => e.stopPropagation());
    dialog.addEventListener('close', () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      dialog.remove();
      button.focus();
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();

    const status = dialog.querySelector<HTMLElement>('.share-status')!;
    try {
      const { drawShareCard } = await import('./card');
      if (!dialog.open) return;
      const blob = await drawShareCard(card);
      if (!dialog.open) return;

      objectUrl = URL.createObjectURL(blob);
      const img = dialog.querySelector('img')!;
      img.alt = `${card.name}的观晋分享图`;
      img.src = objectUrl;
      const download = dialog.querySelector<HTMLAnchorElement>('.share-download')!;
      download.href = objectUrl;
      download.download = `观晋-${card.name}.jpg`;
      dialog.querySelector('.share-hint')!.textContent = matchMedia('(hover: none)').matches
        ? '长按图片保存，再发给朋友'
        : '下载后发给朋友';
      dialog.querySelector<HTMLElement>('.share-result')!.hidden = false;
      status.hidden = true;
    } catch {
      status.textContent = '分享图生成失败，请关闭后重试。';
    }
  });
}
