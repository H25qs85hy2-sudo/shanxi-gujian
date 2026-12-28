// 模型读出来之前先摆的实拍照片，带署名（建筑页“照片和模型对上号”、古建入门的两个模型框共用）
import { dots } from '../dots';
import type { photosOf } from '../map/photos';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const photoPoster = (x: ReturnType<typeof photosOf>[number]) =>
  `<img class="bp-match-poster" loading="lazy" src="${esc(import.meta.env.BASE_URL + 'photos/' + x.file.replace(/\.jpg$/, '-m.jpg'))}" alt="${esc(x.caption)}" />
  <p class="bp-match-credit"><span class="dots">${dots([`照片：${esc(x.caption)}`, esc(x.author), esc(x.license), x.source && `<a href="${esc(x.source)}" target="_blank" rel="noopener">原图</a>`])}</span></p>`;
