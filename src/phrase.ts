// 标题和表格格子窄的时候别断在词中间（“出一跳／一跳”“用／材”）：只在词和词之间留断行的地方。
// 词由浏览器自带的分词（Intl.Segmenter）认，古建的术语它不认得，补在 TERMS 里。
// 断行的地方插 <wbr>，不加看不见的字符，复制、页内查找都不受影响。正文段落不用：行长，照常断更匀。

/** 浏览器不认得的术语。新写的标题、表格里有断错的，加在这里 */
const TERMS = [
  '斗拱', '斗口', '华栱', '横栱', '斜栱', '令栱', '栱眼壁', '下昂', '昂尾', '耍头', '跳头', '补间', '柱头枋', '铺作', '计心', '偷心', '重栱', '单栱', '双杪', '单杪',
  '用材', '等材', '特等材', '内槽', '外槽', '前槽', '后槽', '内柱', '檐柱', '角柱', '柱网', '通檐', '乳栿', '梁栿', '梁架', '平梁', '叉手', '槫距', '举高', '起翘', '出檐', '悬山', '歇山', '庑殿', '硬山', '重檐', '单檐', '攒尖',
  '屋顶', '屋面', '屋脊', '正脊', '垂脊', '抱厦', '月台', '台基', '御路', '望柱', '栏板', '佛坛', '悬塑', '彩塑', '壁画', '题记', '藻井', '平闇', '板门', '面阔', '进深', '开间', '当心间', '次间', '梢间', '尽间', '通面阔', '通进深',
  '大殿', '东大殿', '大雄宝殿', '前殿', '正殿', '主殿', '配殿', '西配殿', '牌楼', '木牌楼', '书楼', '御书楼', '刀楼', '印楼', '钟鼓楼', '三垣殿', '圣母殿', '营造法式', '文物局', '省文物局', '哪一年', '哪一座', '哪座',
  '中轴线', '内额', '普拍枋', '扶壁栱', '隐刻', '踏道', '城垣', '敌楼', '垛口', '副阶', '平坐', '暗层', '天宫楼阁', '戏台', '拱眼', '鸱吻', '直棂窗', '经幢', '彩画', '柱头', '柱间', '斗口跳', '双下昂', '石栏板', '石踏道', '塔底', '上寺', '下寺', '雁门关', '前廊', '外廊', '前檐', '后檐', '天地水',
].sort((a, b) => b.length - a.length);
const TERM = new RegExp(TERMS.join('|'), 'g');
/** 数目和量词连着：“三间”“七铺作”“四椽栿”“第二层” */
const COUNT = /第?[一二两三四五六七八九十百零几半]+(?:铺作|椽栿|等材|开间|踩|间|跳|朵|根|椽|层|座|级|重|样|条|道|位|尊|只|处|步|米|年)/g;
/** 跟在词后面、不该排在行首的字 */
const TAIL = /[的了着里上下中内外前后边面处们]/;
/** 自己站得住的单字，两边都能断；别的单字多半是分词不认得的词拆剩下的 */
const ALONE = /[是在和与或有没不从把被到比只都也就对用由而出作看找去约共各每]/;
/** 单字里跟着前一个词的（“弥陀殿”“广仁王庙”），其余的跟着后一个词（“铁罗汉”“石栏板”） */
const SUFFIX = /[殿寺院庙塔楼阁坊门墙台柱枋栱像画壁顶馆网市县城村镇堂宫洞年式]/;
const HAN = /\p{Script=Han}/u;

const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;

/** 把一段字切成不可拆的小段 */
export function phrases(text: string): string[] {
  if (!segmenter) return [text];
  const cut = new Set<number>();
  const words = [...segmenter.segment(text)];
  words.forEach(({ index, segment }, i) => {
    if (!i) return;
    const last = words[i - 1].segment;
    if (HAN.test(segment[0]) && HAN.test(last.at(-1)!)) {
      const one = segment.length === 1;
      if (one && TAIL.test(segment)) return;
      if (one && SUFFIX.test(segment)) return;
      // 前面落单的那个字跟过来
      if (last.length === 1 && !ALONE.test(last) && !TAIL.test(last) && !SUFFIX.test(last) && !ALONE.test(segment)) return;
    }
    cut.add(index);
  });
  // 先术语后数目：“七铺作”里的“铺作”也是术语，最后要连成一个
  for (const re of [TERM, COUNT])
    for (const m of text.matchAll(re)) {
      for (let i = m.index + 1; i < m.index + m[0].length; i++) cut.delete(i);
      if (m.index) cut.add(m.index);
      const end = m.index + m[0].length;
      if (end < text.length && !TAIL.test(text[end])) cut.add(end);
    }
  const at = [0, ...[...cut].sort((a, b) => a - b), text.length];
  return at.slice(1).map((end, i) => text.slice(at[i], end));
}

/** root 里的标题、表格格子：词内不断行 */
export function keepWords(root: ParentNode) {
  if (!segmenter) return;
  for (const el of root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, th, td')) {
    if (el.classList.contains('keep-words')) continue;
    const nodes: Text[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) nodes.push(walk.currentNode as Text);
    for (const n of nodes) {
      n.data = n.data.replace(/(\d) (?=[\p{Script=Han}°])/gu, '$1\u00a0'); // 数字和单位不拆开
      const parts = phrases(n.data);
      if (parts.length < 2) continue;
      n.replaceWith(...parts.flatMap((p, i) => {
        // 只在两个汉字之间才要补断点：标点、空格旁边浏览器自己会断
        const need = i > 0 && HAN.test(parts[i - 1].at(-1)!) && HAN.test(p[0]);
        return need ? [document.createElement('wbr'), p] : [p];
      }));
    }
    el.classList.add('keep-words');
  }
}
