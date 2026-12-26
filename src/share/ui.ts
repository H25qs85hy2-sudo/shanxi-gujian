import { backCloses } from '../back';
import type { ShareCard } from './card';

export function wireShare(button: HTMLButtonElement, card: ShareCard) {
  wireImageDialog(button, {
    title: '分享图',
    alt: `${card.name}的观晋分享图`,
    filename: `观晋-${card.name}.jpg`,
    async draw(isOpen) {
      const { drawShareCard } = await import('./card');
      if (isOpen()) return drawShareCard(card);
    },
  });
}

export function wireImageDialog(button: HTMLButtonElement, image: {
  title: string;
  alt: string;
  filename: string;
  draw: (isOpen: () => boolean) => Promise<Blob | undefined>;
}) {
  button.addEventListener('click', async () => {
    const dialog = document.createElement('dialog');
    dialog.className = 'share-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-labelledby', 'share-title');
    dialog.innerHTML = `<div class="share-panel">
      <div class="share-head">
        <h2 id="share-title"></h2>
        <button type="button" class="share-close" aria-label="关闭" autofocus>×</button>
      </div>
      <p class="share-status" role="status">正在生成……</p>
      <div class="share-result" hidden>
        <img />
        <div class="share-actions">
          <button type="button" class="share-send" hidden>发给朋友</button>
          <a class="share-download">下载图片</a>
        </div>
        <p class="share-hint"></p>
      </div>
    </div>`;

    dialog.querySelector('h2')!.textContent = image.title;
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
      button.focus({ preventScroll: true });
      leave();
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    const leave = backCloses(close);

    const status = dialog.querySelector<HTMLElement>('.share-status')!;
    try {
      const blob = await image.draw(() => dialog.open);
      if (!dialog.open || !blob) return;

      objectUrl = URL.createObjectURL(blob);
      const img = dialog.querySelector('img')!;
      img.alt = image.alt;
      img.src = objectUrl;
      const download = dialog.querySelector<HTMLAnchorElement>('.share-download')!;
      download.href = objectUrl;
      download.download = image.filename;
      const hint = dialog.querySelector('.share-hint')!;
      const touch = matchMedia('(hover: none)').matches;
      hint.textContent = touch ? '长按图片保存，再发给朋友' : '下载后发给朋友';
      // 手机浏览器能把图直接交给系统的分享菜单；微信里打开的页面不行，仍是长按
      const file = new File([blob], image.filename, { type: blob.type });
      if (touch && navigator.canShare?.({ files: [file] })) {
        const send = dialog.querySelector<HTMLButtonElement>('.share-send')!;
        send.hidden = false;
        hint.textContent = '也可以长按图片保存';
        send.addEventListener('click', async () => {
          try {
            await navigator.share({ files: [file] });
          } catch (error) {
            // 读者自己取消的不用提示
            if ((error as DOMException).name !== 'AbortError') hint.textContent = '没能打开分享菜单，请长按图片保存';
          }
        });
      }
      dialog.querySelector<HTMLElement>('.share-result')!.hidden = false;
      status.hidden = true;
    } catch {
      status.textContent = `${image.title}生成失败，请关闭后重试。`;
    }
  });
}
