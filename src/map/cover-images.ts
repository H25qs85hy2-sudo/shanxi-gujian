import { CUTOUTS } from './cutouts';

type Picture = HTMLImageElement | null;
type Receive = (img: Picture) => void;

// 只把成功解码的图交给封面。预览与原图同源同构图，任一失败都可以使用另一张。
async function read(src?: string): Promise<Picture> {
  if (!src) return null;
  const image = new Image();
  image.alt = '';
  image.decoding = 'async';
  image.fetchPriority = 'low';
  image.src = src;
  try {
    await image.decode();
  } catch {
    if (!image.naturalWidth) return null;
  }
  return image;
}

/** 封面在读地形时只取预览包。高清图最多并行三张，换页时不再发下一批。 */
export function createCoverImages() {
  // index.html 在模块执行前发起请求。预览包缺失时继续取原图，不再请求一遍。
  const previews = (window as Window & {
    __guanjinCoverPreviews?: Promise<Record<string, string> | undefined>;
  }).__guanjinCoverPreviews;
  const full = new Map<string, Picture>();
  const small = new Map<string, Picture>();
  const loading = new Set<string>();
  const decoding = new Set<string>();
  const pins = new Map<string, Receive>();
  let wanted = new Set<string>();

  function show(id: string) {
    const receive = pins.get(id);
    if (!receive || !wanted.has(id)) return;
    const img = full.get(id) || small.get(id);
    if (img) receive(img);
    else if (full.has(id) && small.has(id)) receive(null);
  }

  function preview(id: string) {
    if (full.get(id) || small.has(id) || decoding.has(id)) return;
    if (!previews) {
      small.set(id, null);
      return;
    }
    decoding.add(id);
    void previews.then(data => {
      const src = data?.[id];
      return typeof src === 'string' && src.startsWith('data:image/webp;base64,') ? read(src) : null;
    }).then((img) => {
      decoding.delete(id);
      if (!full.get(id)) small.set(id, img);
      show(id);
    });
  }

  function pump() {
    for (const id of wanted) {
      if (loading.size >= 3) break;
      if (loading.has(id) || full.has(id)) continue;
      loading.add(id);
      void read(import.meta.env.BASE_URL + CUTOUTS[id].file).then((img) => {
        loading.delete(id);
        full.set(id, img);
        if (img) small.delete(id);
        show(id);
        pump();
      });
    }
  }

  function request(order: string[]) {
    wanted = new Set(order.filter((id) => CUTOUTS[id]));
    for (const id of wanted) {
      if (!pins.has(id)) continue;
      preview(id);
      show(id);
    }
    pump();
  }

  function retry() {
    for (const [id, img] of full) if (!img) full.delete(id);
    pump();
  }
  window.addEventListener('online', retry);

  return {
    request, retry,
    bind(id: string, receive: Receive) {
      pins.set(id, receive);
      if (wanted.has(id)) {
        preview(id);
        show(id);
      }
    },
    pause() { wanted.clear(); },
  };
}
