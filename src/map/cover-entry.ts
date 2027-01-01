/** 这次打开要不要先上封面：只有不带参数、不带 #单位 的首页地址才要 */
export function wantCover() {
  if (new URLSearchParams(location.search).has('intro')) return true; // 旧的“再看一遍开场”地址
  if (location.hash) return false;
  // ?cover=a 是原来样片的地址（2026-12-14 起已是默认）；idle=calm 是 2026-12-13 待机放慢样片的旧地址（放慢已是默认），照样认
  const q = new URLSearchParams(location.search);
  const keys = [...q.keys()];
  // ?pace=b 是开场节奏样片的旧地址（2026-12-14 起已是默认），照样认
  if (q.get('pace') === 'b' && keys.every((k) => k === 'pace')) return true;
  // ?detail=b 是封面细节样片的旧地址（引线退淡、地形降反差 2026-12-15 已是默认），照样认
  if (q.get('detail') === 'b' && keys.every((k) => k === 'detail')) return true;
  return !keys.length || (q.get('cover') === 'a' && keys.every((k) => k === 'cover' || k === 'idle'));
}
