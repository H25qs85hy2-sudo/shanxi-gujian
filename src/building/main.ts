// 建筑页：S 级、A 级建筑一座一页，内容在 data/buildings/<id>.json，页面用 building.html?id=<id> 打开。
// 顺序按 CLAUDE.md：名片三句话、时间轴、故事、三把钥匙（认形制、读等级、拆结构）、到现场必看、实用信息。
// 每条文字都带类型和出处，出处缺了 scripts/check-data.mjs 让构建失败。
import { towerKeys } from './tower';
import { wireJiwang } from './entry-jiwang';
import { wireCamera } from './entry-camera';
import { wireStory } from './entry-story';
import { wireHero } from './entry-hero';
import { buildingId, buildingUrl, useOwnUrl } from '../page-url';
import { holdFocus } from '../modal';
import '../style.css';
import '../map/map.css';
import './building.css';
import { wireContinuation } from './continuation';
import './reading.css';
import { units, type Unit } from '../map/data';
import { sources } from '../sources';
import { backdrop, coverOf, focusPos, galleryBlock, openPhoto, photosOf, wireGallery, type Photo } from '../map/photos';
/** 头图的裁切焦点：电脑、手机各一组，CSS 按窄屏挑（building.css 的 .bp-banner-img） */
const focusStyle = (f: Photo['focus']) =>
  [f?.banner && `--focus:${focusPos(f.banner)}`, (f?.mobile ?? f?.banner) && `--focus-m:${focusPos(f.mobile ?? f.banner)}`].filter(Boolean).join(';');
import type { MorphState } from '../roof/params';
import { morphHref, thumbFor } from '../map/thumbspec';
import { photoPoster } from './poster';
import { scaleFigure, wireScaleFigure } from './scalefig';
import { MODEL_PLAN_IDS, hasPlan, loadModelPlans, planSvg, type PlanSpec } from './plan';
import { reveal } from '../reveal';
import { nearby } from '../map/geo';
import { wireShare } from '../share/ui';
import { MARKS_KEY, marksBlock, wireMarks } from '../marks';
import { trackReading } from '../reading-log';
import { COMPARE_MODEL_IDS } from '../compare/ids';
import { citationKind, createCitations, sectionNumber, type Citation } from '../cite';
import { timelineBlock, wireTimeline } from './timeline';
import { icon } from '../icons';
import { dots } from '../dots';
import { keepWords } from '../phrase';
import { fieldProgress, openField, type FieldItem } from './field';
import { wireTerms } from './terms';
import { wirePhotoReading } from './photo-reading';
import { readSequence, sequenceBounds, sequenceCenter } from './sh-sequence';
import { guidePace } from './guide-pace';
import { betweenCards, fadeCards, type ShCamera, type Blend } from './sh-motion';
import { wireReading, type StudyTopic } from './study';
import { readPosition } from './foguang-reading';
import { wireOnsite } from './onsite';
import { mountOffline } from './offline';
import { fitEmbedHeights } from '../embed-height';

fitEmbedHeights();

type Kind = '史料记载' | '民间传说' | '学界推断';
interface Item extends Citation {
  text: string;
  kind: Kind;
  where: string;
}
interface Page {
  id: string;
  unitId: string;
  buildingId: string;
  /** 一页讲几座殿、头图下面每座都写名字、年代、屋顶时用（curated.json 里的单体 id，头图照片拍的那座放第一） */
  halls?: string[];
  name: string;
  place: string;
  /** 名片旁的轮播先显示哪一张，不写就从封面的下一张开始 */
  galleryStart?: string;
  /** 没有照片的页：头图右边放封面用的那张示意线稿（data/cutouts.json 里登记的），sketchNote 写明它照什么画、哪些是推测 */
  sketch?: string;
  sketchNote?: string;
  model?: string;
  /** 一页讲几座殿、各有模型时用，代替 model */
  models?: { id: string; title: string }[];
  /** 没有模型时，到现场必看的方位图按这里的实测柱网画 */
  plan?: PlanSpec & Item;
  /** 一页讲几座殿时，每座一张方位图；看点用 hall 指明在第几张（从 0 数） */
  plans?: (PlanSpec & Item & { title: string })[];
  review: string;
  timeline: (Item & { date: string })[];
  /** A 级可以不写 */
  /** photo：配一张拍到故事主角的实拍照片（photos.json 里这个单位的） */
  stories?: { title: string; photo?: string; scene?: Scene; paras: Item[] }[];
  keys: {
    /** photo：和示意对照的实拍照片，marks 是本项目读图加的标注（x、y 是照片宽高的比例） */
    form?: { text: string; facts: Item[]; photo?: { file: string; first?: boolean; marks: { x: number; y: number; label: string }[] } };
    grade?: {
      text: string;
      rule: Item;
      with: string;
      /** 对比的那座也有模型时：它的模型 id，读等级上画两座的同比例剪影 */
      withModel?: string;
      rows: (Citation & { label: string; a: string; b: string; kind: Kind })[];
    };
    /** 有模型的页：拆结构的每条可以带 scene，滚动到这一条时模型跟着换视角、高亮（见 docs/agents/data.md 的 5.7） */
    /** photos：没有模型的页，拆结构配的实拍（一到两张，要拍到文字说的那座殿、那种做法） */
    /** facts 的 photo：讲的东西模型里没有做时，画面换成这张实拍；photoZoom 是 [x, y, 倍数]，凑近看照片的这一处 */
    structure?: { text: string; photos?: string[]; scene?: Scene; facts?: (Item & StudyTopic & { terms?: string[]; comparePhoto?: string; scene?: Scene; photo?: string; photoZoom?: [number, number, number] })[]; pending?: string };
  };
  /** match：和模型同一机位的实拍，左右拖着比（2026-12-14，外部评估 11.1）；照片的机位要在模型页 photoPoses 里算好 */
  onsite?: { note: string; match?: { photos: string[] }; items: (Item & { n: number; title: string; at?: [number, number]; hall?: number; photo?: string; photoPart?: [number, number]; links?: { label: string; url: string }[] })[] };
  practical: { address?: Item; pending?: string };
}

/** 滚动讲解里模型的一个画面：只是演示，不是事实，不要出处 */
// 讲解和故事里的模型默认用陈列模式（2026-12-13 作者定）：拆结构是看构件，天、山、树、院子只会分心。
// 网址带 look=nature 时换回自然场景，方便对照
const LOOK = new URLSearchParams(location.search).get('look') === 'nature' ? '' : '&look=museum';

interface Scene {
  /** 一页几个模型时写是哪个（models 里的 id），不写就是第一个 */
  model?: string;
  view?: 'front' | 'corner' | 'eave' | 'inside' | 'top';
  /** 高亮一层或一类构件，二选一 */
  layer?: string;
  part?: string;
  /** 拆开几成，0–1 */
  explode?: number;
  /** 藏起来的层 */
  hide?: string[];
  /** 挑几个代表构件拉引线写名字（col 指定哪一根柱） */
  tags?: { part: string; col?: string }[];
  /** 讲解标注（模型参数表 guides 里登记的名字）：地上的区块、尺寸线、编号 */
  guides?: string[];
  /** 斗拱逐跳点亮（模型参数表要登记 jumpSeq） */
  jumps?: boolean;
  /** 剖开看：axis 是 x 横剖、z 纵剖、y 平剖，k 是位置 0–1；写了就不另写 view，镜头自己飞到正对剖面处；
   * tilt 只给平剖：镜头从正上方往殿前歪多少度，斜着看才看得出柱子的高 */
  cut?: { axis: 'x' | 'z' | 'y'; k: number; tilt?: number };
}

const REPO = 'https://github.com/H25qs85hy2-sudo/shanxi-gujian';
const COMPARE_MODELS = new Set<string>(COMPARE_MODEL_IDS);
// 各页的数据分开打包，只下载打开的这一页
const loaders = import.meta.glob<Page>('../../data/buildings/*.json', { import: 'default' });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// 对读者写“旗舰”“标准”，不写 S、A（2026-12-13 按外部评估 4.4，和地图、总目录一致）
const TIER_NAMES: Record<string, string> = { S: '旗舰', A: '标准' };
/** 附近国保列表里的层级小印：只标旗舰、标准；没定级的按建议层级写“（建议）” */
function nearTier(c: Unit['curated']) {
  const t = c?.tier ?? c?.suggested;
  const name = t ? TIER_NAMES[t] : undefined;
  return name ? `<span class="bp-tier sm">${esc(name + (c?.tier ? '' : '（建议）'))}</span>` : '';
}
const root = document.querySelector<HTMLElement>('#page')!;

const id = buildingId();
// 导航“建筑”下拉里标出这一页
document.querySelector(`.nav-col a[data-bid="${CSS.escape(id)}"]`)?.setAttribute('aria-current', 'page');
const load = loaders[`../../data/buildings/${id}.json`];
// 方位图按模型参数表画的几页，先把参数表读进来
if (load)
  load().then(async (p) => {
    if (!p.plan && !p.plans && p.model && MODEL_PLAN_IDS.includes(p.model)) await loadModelPlans();
    useOwnUrl(id);
    render(p);
  }).catch((e) => {
    console.error(e); // 数据写错、渲染抛错也会走到这里，留下报错，冒烟测试才抓得到
    // 多半是没网：离线缓存里只有读过的页（public/sw.js），这一页的内容还没读过
    root.innerHTML = `<section class="bp-missing"><h1>这一页没读出来</h1><p>${navigator.onLine ? '网络不太好，' : '现在没有网络，'}这一页的内容还没读过，离线时打不开。连上网后<a href="${esc(location.href)}">再试一次</a>；到现场前在建筑页“到现场必看”里点“存下离线资料包”，没信号时也能看。</p></section>`;
  });
// 网址里的 id 不对：指到建筑总目录
else root.innerHTML = `<section class="bp-missing"><h1>没有这座建筑的页面</h1><p>已经写好的建筑页都在<a href="./buildings.html">建筑总目录</a>里。</p></section>`;

/**
 * 故事的版式跟着内容走（2026-12-13 按外部评估 5.3），不拿别的照片凑：
 * - 竖幅照片：占满一行，照片窄、文字宽（tall），不裁成横条
 * - 横幅照片配长文（第一个故事，或 180 字以上）：占满一行，图文左右并排；几个这样的故事左右交替（flip）
 * - 横幅照片配短文、没有照片的：两个一行；照片在上
 * - 两个一行的落了单（夹在整行之间、或在最后）：它也占满一行，有照片的照上面并排，没照片的长文分两栏（solo）
 */
function storyLayouts(stories: NonNullable<Page['stories']>, unitId: string) {
  const items = stories.map((s) => {
    const ph = s.photo ? photosOf(unitId).find((x) => x.file === s.photo) : undefined;
    const len = s.paras.reduce((n, x) => n + x.text.length, 0);
    return { s, ph, len, full: false, cls: '' };
  });
  items.forEach((it, i) => {
    if (it.ph && (it.ph.h > it.ph.w * 0.87 || i === 0 || it.len >= 180)) it.full = true;
  });
  // 半行的两个一对：都有照片或都没有，文字长短也差不多。不然矮的那张会被拉高、空着大半；配不成对的各占一行
  const alike = (a: (typeof items)[number], b?: (typeof items)[number]) => !!b && !a.ph === !b.ph && Math.min(a.len, b.len) >= Math.max(a.len, b.len) * 0.7;
  let run: typeof items = [];
  const close = () => {
    for (let i = 0; i < run.length; i++) {
      if (alike(run[i], run[i + 1])) i++;
      else run[i].full = true;
    }
    run = [];
  };
  for (const it of items) {
    if (it.full) close();
    else run.push(it);
  }
  close();
  let side = 0;
  for (const it of items) {
    if (!it.full) continue;
    if (it.ph) {
      it.cls = ' wide' + (it.ph.h > it.ph.w * 0.87 ? ' tall' : '') + (side++ % 2 ? ' flip' : '');
    } else it.cls = ' solo' + (it.len >= 140 ? ' cols' : '');
  }
  return items;
}

/** 头图右边的示意线稿。scripts/catalog.mjs 的 earlyBannerScript 里有同样一段，要一起改 */
const sketchHtml = (file: string, note = '') =>
  `<figure class="bp-banner-sketch"><img src="${esc(import.meta.env.BASE_URL + file)}" alt="示意线稿，不是照片" /><figcaption>示意线稿 · ${esc(note)}</figcaption></figure>`;

function render(p: Page) {
  const unit = units.find((u) => u.id === p.unitId)!;
  const card = unit.curated!.card!;
  const building = unit.curated!.buildings!.find((b) => b.id === p.buildingId)!;
  document.title = `${p.name}｜观晋`;

  const cite = createCitations();
  const sections: [string, string][] = [];
  const add = (sid: string, title: string, html: string) => {
    sections.push([sid, title]);
    return `<section class="bp-sec" id="${sid}"><h2>${sectionNumber(sections.length)}${esc(title)}</h2>${html}</section>`;
  };

  // ---------- 名片 ----------
  const tier = unit.curated?.tier ? `<span class="bp-tier">${esc(TIER_NAMES[unit.curated.tier] ?? unit.curated.tier)}</span>` : '';
  // 单体没写年份（年代有争议、没定）时照录名录
  const era = building.year
    ? building.year.label + (building.year.check
      ? `（${p.id === 'zhenguo' ? '通行折算为 ' + building.year.value + ' 年，' : ''}${building.year.check}）`
      : '')
    : `名录作“${unit.record.era}”`;
  // 竖排的名字：括号里的别名（“千佛庵（小西天）”）小一号接在后面，竖排时括号不占大字的位置
  const nameMain = p.name.replace(/（.*）$/, '');
  const nameAlt = p.name.slice(nameMain.length);
  const nameHtml = esc(nameMain) + (nameAlt ? `<small>${esc(nameAlt)}</small>` : '');
  const nameLen = [...nameMain].length + [...nameAlt].length * 0.5;
  // 头图上竖排名字旁边的朱砂年代签：只写年代本身（括注里的说明留在下面一行）；单体没定年份的照录名录年代
  // 一页讲几座殿的：年代签按先后写各座的朝代，下面每座殿一行写全，不把一座的年代安到另一座的照片上
  const halls = (p.halls ?? []).map((h) => unit.curated!.buildings!.find((b) => b.id === h)!);
  const eraSeal = halls.length
    ? [...new Set([...halls].sort((a, b) => (a.year?.value ?? 0) - (b.year?.value ?? 0)).map((h) => h.year?.label[0]).filter(Boolean))].join('')
    : building.year ? building.year.label.split('（')[0] : unit.record.era;
  // 头图：整幅封面照片，标题压在照片上；没有照片的单位用墨色底
  const cover = coverOf(unit.id);
  // 有复原模型的（旗舰八座），头图上直接给入口：拆结构一节在好几屏以后
  const bannerModel = p.model ?? p.models?.[0]?.id;
  const banner = `<section class="bp-banner${unit.curated?.tier === 'A' ? ' bp-standard' : ''}${cover ? '' : ' no-photo'}" aria-label="${esc(p.name)}">
    ${cover ? `<div class="bp-banner-media"><img class="bp-banner-img" src="${esc(cover.mid)}" data-big="${esc(cover.big)}" alt="${esc(cover.photo.caption)}" fetchpriority="high" style="${focusStyle(cover.photo.focus)}" /></div>` : p.sketch ? sketchHtml(p.sketch, p.sketchNote) : ''}
    <div class="bp-banner-in">
      <h1 style="--name-len:${nameLen}">${nameHtml}</h1>
      <p class="bp-era-seal" aria-hidden="true">${esc(eraSeal)}</p>
      <div class="bp-banner-meta">
      <p class="bp-kicker dots">${dots([esc(p.place), esc(unit.name), `第${'一二三四五六七八'[unit.record.batch - 1] ?? unit.record.batch}批国保 ${tier}`])}</p>
      ${(halls.length
        ? halls.map((h) => [h.name, h.year?.label.split('（')[0], h.form?.value.join('、')])
        : [[era, building.form?.value.join('、')]]
      )
        .map((parts) => `<p class="bp-sub dots${halls.length ? ' is-hall' : ''}">${dots(parts.map((x) => x && esc(x)))}</p>`)
        .join('')}
      <div class="bp-banner-actions">
        ${bannerModel ? `<a class="bp-banner-model" href="./${esc(bannerModel)}.html">${icon('explode')}拆开看模型</a>` : ''}
        <button type="button" class="share-trigger share-trigger-banner" aria-haspopup="dialog">生成分享图</button>
        ${marksBlock(unit.id)}
      </div>
      </div>
    </div>
    ${
      cover
        ? `<button type="button" class="bp-banner-credit" data-photo="${esc(cover.photo.file)}" title="看大图和授权"><i>${esc(cover.photo.caption)}</i><span>&nbsp;· ${esc(cover.photo.author)} · ${esc(cover.photo.license)}</span></button>`
        : ''
    }
  </section>`;
  const hero = `<header class="bp-hero${p.sketch ? ' is-wide' : ''}" id="card">
    <div class="bp-hero-text">
      <dl class="bp-three">
        ${(
          [
            ['是什么', card.what],
            ['特点', card.feature],
            ['价值', card.value],
          ] as const
        )
          .map(([k, f]) => `<div><dt>${k}</dt><dd><p>${cite.text(f)}</p></dd></div>`)
          .join('')}
      </dl>
      <!--path-->
      <p class="bp-review">${esc(p.review)}<a href="#errata">我发现了错误</a></p>
    </div>
    <div class="bp-hero-photo">${galleryBlock(unit.id, p.galleryStart ? photosOf(unit.id).findIndex((x) => x.file === p.galleryStart) : cover ? photosOf(unit.id).indexOf(cover.photo) + 1 : 0)}</div>
  </header>`;

  // ---------- 时间轴 ----------
  const timeline = add('timeline', '时间轴', timelineBlock(p.timeline, esc, cite.ref));

  // ---------- 故事 ----------
  // 讲到构件的故事带一个“在模型里看”：弹出模型，摆成 scene 写的画面
  const pageModels = p.models ?? (p.model ? [{ id: p.model, title: '' }] : []);
  const storyBtn = (sc: Scene | undefined) => {
    if (!sc || !pageModels.length) return '';
    const m = pageModels.find((x) => x.id === (sc.model ?? pageModels[0].id))!;
    return `<button type="button" class="bp-story-3d" data-scene="${esc(JSON.stringify({ ...sc, model: m.id }))}" data-title="${esc(m.title || p.name)}">在模型里看<span aria-hidden="true">→</span></button>`;
  };
  const stories = !p.stories?.length
    ? ''
    : add(
      'stories',
      '故事与典故',
      `<p class="bp-legend">段首的“传说”和“推断”标出内容类型，段末的数字角标可查看出处和待核说明。</p>
      <div class="bp-stories">${storyLayouts(p.stories, unit.id)
        .map(({ s, ph, cls }, i) => {
          const fig = ph
            ? `<figure class="bp-story-img"><button type="button" data-open-photo="${esc(ph.file)}" title="看大图"><img loading="lazy" src="${esc(import.meta.env.BASE_URL + 'photos/' + ph.file.replace(/\.jpg$/, '-m.jpg'))}" alt="${esc(ph.caption)}" style="--ar:${(ph.w / ph.h).toFixed(3)}${ph.focus?.gallery ? `;--focus:${focusPos(ph.focus.gallery)}` : ''}" /></button><figcaption><span class="tag real">实拍</span>${esc(ph.caption)}</figcaption></figure>`
            : '';
          return `<article class="${ph ? 'has-photo' : 'no-photo'}${cls}">${fig}<div class="bp-story-text"><p class="bp-story-n">${'一二三四五六七八九十'[i] ?? i + 1}</p><h3>${esc(s.title)}</h3>${s.paras.map((x) => `<p>${cite.text(x)}</p>`).join('')}${storyBtn(s.scene)}</div></article>`;
        })
        .join('')}</div>`,
    );

  // ---------- 三把钥匙 ----------
  const k = p.keys;
  // 讲几座殿的页，示意摆头图照片拍的那座，和右边的实拍是同一座
  const thumb = thumbFor(unit, halls[0]?.id ?? p.buildingId);
  const models = pageModels;
  // 没有按测绘尺寸的模型（A 级）：示意小图上直接点开屋顶变形器，按这座殿的形制和年代摆好，标“示意”
  const sketch3d = !!thumb && !models.length;
  // 认形制的实拍对照：照片上按读图结果标出正脊、山花、翼角这些部位
  const fp = k.form?.photo;
  const fph = fp ? photosOf(unit.id).find((x) => x.file === fp.file) : undefined;
  const realFig =
    fp && fph
      ? `<figure class="bp-real">
          <button type="button" class="bp-real-img" data-open-photo="${esc(fph.file)}" title="看大图" style="--ar:${fph.w} / ${fph.h}">
            <img loading="lazy" src="${esc(import.meta.env.BASE_URL + 'photos/' + fph.file.replace(/\.jpg$/, '-m.jpg'))}" alt="${esc(fph.caption)}" />
            ${fp.marks
              .map((m) => `<span class="bp-mark" style="left:${(m.x * 100).toFixed(1)}%;top:${(m.y * 100).toFixed(1)}%"><i></i><b>${esc(m.label)}</b></span>`)
              .join('')}
          </button>
          <figcaption><span class="tag real">实拍</span>${esc(fph.caption)}${fph.date ? `（${esc(fph.date)}）` : ''}。标注是本项目读图加的。<button type="button" class="bp-read-photo" data-open-photo="${esc(fph.file)}">放大识读 ↗</button> <button type="button" class="bp-marks-toggle" aria-pressed="false">隐藏标注</button></figcaption>
        </figure>`
      : '';
  const thumbFig = thumb ? `<figure class="bp-thumb"><div class="bp-thumb-box skeleton${sketch3d ? ' bp-model' : ''}"${sketch3d ? ` data-src="${esc(morphHref(thumb.state, true))}" data-title="${esc(p.name)}示意"` : ''}><img data-thumb alt="${esc(thumb.caption)}" />${sketch3d ? `<button type="button" class="bp-thumb-3d" aria-label="在这里打开示意 3D">${icon('explode')}打开示意 3D</button>` : ''}</div><figcaption><span class="tag">示意</span>${esc(thumb.caption)}${sketch3d ? '。按形制和年代摆的通用殿堂，不是这座殿的复原' : ''}</figcaption></figure>` : '';
  const formText = k.form
    ? `<div><p class="bp-lead">${esc(k.form.text)}</p>${k.form.facts.map((x) => `<p>${cite.text(x)}</p>`).join('')}
        ${thumb ? `<p><a class="bp-go" href="${esc(morphHref(thumb.state))}">到屋顶变形器里拖一拖：庑殿、歇山、悬山怎么互相变过去&nbsp;→</a></p>` : ''}</div>`
    : '';
  // 示意和实拍都有：两张并排在上，左边通用殿堂、右边这座殿，文字在下；只有一样：图在左、文字在右
  const formKey = k.form
    ? `<div class="bp-key" id="key-form"><h3><span>一</span>认形制</h3>
      ${
        thumbFig && realFig
          ? `<div class="bp-compare${fp?.first ? ' real-first' : ''}">${fp?.first ? realFig + thumbFig : thumbFig + realFig}</div><div class="bp-form-text">${formText}</div>`
          : `<div class="bp-form">${thumbFig || realFig}${formText}</div>`
      }</div>`
    : '';
  const g = k.grade;
  const compareIds = models.map((m) => m.id).filter((id) => COMPARE_MODELS.has(id));
  // 参照的就是读等级对比的那座；没写的用佛光寺东大殿
  const [referenceId, referenceName] =
    g?.withModel && COMPARE_MODELS.has(g.withModel) ? [g.withModel, g.with] : ['foguang', '佛光寺东大殿'];
  const compareLink = compareIds.length
    ? `<p class="bp-go-row"><a class="bp-go" href="./compare.html?ids=${[...new Set([...compareIds, referenceId])].join(',')}">和${referenceName}按同一比例摆在一起看&nbsp;→</a></p>`
    : '';
  // 读等级的同比例剪影：本页这座和对比的那座都有模型时才有
  const selfShape = compareIds[0];
  const gradeShapes =
    g?.withModel && selfShape && COMPARE_MODELS.has(g.withModel)
      ? scaleFigure(selfShape, g.withModel)
      : '';
  const gradeKey = g
    ? `<div class="bp-key" id="key-grade"><h3><span>二</span>读等级</h3>
      <p class="bp-lead">${esc(g.text)}</p>
      <p>${cite.text(g.rule)}</p>${gradeShapes}
      <table class="bp-grade"><thead><tr><th></th><th>${esc(p.name)}</th><th>${esc(g.with)}</th></tr></thead>
      <tbody>${g.rows
        .map(
          (r) =>
            `<tr><th scope="row">${citationKind(r)}${esc(r.label)}</th><td>${esc(r.a)}</td><td>${esc(r.b)}${cite.ref(r)}</td></tr>`,
        )
        .join('')}</tbody></table>${compareLink}</div>`
    : '';
  // 有模型、而且拆结构的文字里写了 scene：做成滚动讲解，模型铺满整屏固定住，卡片浮在上面一条条往上走
  const scrolly = models.length > 0 && (k.structure?.facts ?? []).some((x) => x.scene);
  // 剖开看的条目不写视角，镜头由剖切摆
  const sceneAttr = (sc: Scene | undefined) => `data-scene="${esc(JSON.stringify({ model: models[0].id, ...(sc?.cut ? {} : { view: 'corner' }), ...sc }))}"`;
  // 没有模型的页：导语下面先摆实拍，两张并排、高度取齐；只有一张时照片在左、文字在右
  const structPhotos = (k.structure?.photos ?? []).flatMap((f) => photosOf(unit.id).filter((x) => x.file === f));
  const structFigs = structPhotos.length
    ? `<div class="bp-struct-photos">${structPhotos
        .map(
          (x) => `<figure style="--ar:${(x.w / x.h).toFixed(3)}"><button type="button" data-open-photo="${esc(x.file)}" title="看大图"><img loading="lazy" src="${esc(import.meta.env.BASE_URL + 'photos/' + x.file.replace(/\.jpg$/, '-m.jpg'))}" alt="${esc(x.caption)}" /></button><figcaption><span class="tag real">实拍</span>${esc(x.caption)}${x.date ? `（${esc(x.date)}）` : ''}</figcaption></figure>`,
        )
        .join('')}</div>`
    : '';
  const structFacts = (k.structure?.facts ?? []).map((x) => `<p>${cite.text(x)}</p>`).join('');
  // 每张卡片都有同一排快捷入口，各条仍由原有滚动阅读线驱动，避免维护两套镜头状态。
  // 同一剖面由斗拱特写拉回梁架。保留原有 guideId、出处与照片对应。
  const facts = k.structure?.facts ?? [];
  const topics = p.id === 'nanchan'
    ? [...facts.filter(x => x.guideId !== 'braces'), ...facts.filter(x => x.guideId === 'braces')]
        .map(x => x.guideId === 'braces' ? { ...x, topic: '梁架' } : x)
    : p.id === 'muta'
      ? [...facts].sort((a, b) => {
          const order = ['levels', 'bracing', 'columns', 'stack', 'height'];
          return order.indexOf(a.guideId!) - order.indexOf(b.guideId!);
        })
      : facts;
  const guide = (at: number) => `<div class="bp-guide" role="group" aria-label="跳到讲解">
    ${topics.map((x, i) => `<button type="button" data-step="${i + 1}" aria-pressed="${i === at}">${esc(x.topic!)}</button>`).join('')}
  </div>`;
  const structKey = k.structure && scrolly
    ? `<div class="bp-key" id="key-structure"><h3><span>三</span>拆结构</h3>
      <div class="bp-scrolly">
        <div class="bp-steps">
          <div class="bp-step" ${sceneAttr(k.structure.scene)}><p class="bp-lead">${esc(k.structure.text)}</p><p class="bp-step-hint">往下滚动，模型跟着文字换视角、亮出说到的构件；也可以直接拖动模型。</p>${guide(-1)}</div>
          ${topics
            .map((x, i) => `<div class="bp-step" ${x.scene ? sceneAttr(x.scene) : 'data-scene="{}"'}${x.photo ? ` data-shot="${esc(x.photo)}"${x.photoZoom ? ` data-zoom="${x.photoZoom.join()}"` : ''}` : ''} tabindex="0"><div class="bp-guide-head"><span class="bp-step-n">${i + 1}</span>${x.comparePhoto ? `<button type="button" data-open-photo="${esc(x.comparePhoto)}">对照实拍 ↗</button>` : ''}</div><p>${cite.text(x)}</p>${x.scene ? '' : `<p class="bp-step-none">${x.photo ? '模型里没有做这座殿，画面是实拍照片' : '这一条模型里看不到'}</p>`}${guide(i)}</div>`)
            .join('')}
          ${k.structure.pending ? `<p class="todo">${esc(k.structure.pending)}</p>` : ''}
        </div>
        <div class="bp-stage">
          ${models.map((md) => `<div class="bp-stage-frame" data-model="${esc(md.id)}" data-title="${esc(md.title || p.name)}"${md === models[0] ? '' : ' hidden'}><button type="button" class="bp-model-open">读入 3D 模型<small>要读入不少贴图，比较占内存</small></button></div>`).join('')}
          ${[...new Set((k.structure.facts ?? []).flatMap((x) => (x.photo ? [x.photo] : [])))]
            .flatMap((f) => photosOf(unit.id).filter((x) => x.file === f))
            .map((x) => `<figure class="bp-stage-shot" data-file="${esc(x.file)}" style="--ar:${(x.w / x.h).toFixed(3)}" inert><button type="button" data-open-photo="${esc(x.file)}" title="看大图和授权"><img loading="lazy" src="${esc(import.meta.env.BASE_URL + 'photos/' + x.file)}" alt="${esc(x.caption)}" /></button><figcaption><span class="tag real">实拍</span>${esc(x.caption)}${x.date ? `（${esc(x.date)}）` : ''} · ${esc(x.author)} · ${esc(x.license)}</figcaption></figure>`)
            .join('')}
          <div class="bp-stage-lane"></div>
          <div class="bp-stage-top"><span class="bp-stage-title"></span><span class="bp-stage-prec" hidden></span></div>
          <p class="bp-stage-cap" aria-live="polite"></p>
          <p class="bp-stage-links"><a class="bp-stage-full" href="./${esc(models[0].id)}.html">打开模型页，点构件看尺寸&nbsp;→</a><a class="bp-stage-skip" href="#${p.onsite ? 'onsite' : 'practical'}">下一节&nbsp;↓</a></p>
        </div>
      </div></div>`
    : k.structure
    ? `<div class="bp-key" id="key-structure"><h3><span>三</span>拆结构</h3>
      <p class="bp-lead">${esc(k.structure.text)}</p>
      ${structPhotos.length === 1 ? `<div class="bp-struct-one">${structFigs}<div>${structFacts}</div></div>` : `${structFigs}${structFacts}`}
      ${
        models.length
          ? `${k.structure.pending ? `<p class="todo">${esc(k.structure.pending)}</p>` : ''}${models
              .map(
                (md) => `${md.title ? `<h4>${esc(md.title)}</h4>` : ''}<div class="bp-model" data-model="${esc(md.id)}" data-title="${esc(md.title || p.name)}"><button type="button" class="bp-model-open">在这里打开 3D 模型<small>要读入不少贴图，比较占内存，用完可以刷新页面</small></button></div>
             <p class="bp-go-row"><a class="bp-go" href="./${esc(md.id)}.html">在新页面全屏打开&nbsp;→</a></p>`,
              )
              .join('')}`
          : `<p class="todo">${esc(k.structure.pending ?? '3D 模型还在做，做好后放在这里。')}</p>`
      }</div>`
    : '';
  const keys = add('keys', '三把钥匙', `<p class="bp-go-row bp-keys-intro"><a class="bp-go" href="./intro.html">第一次看？先读古建入门：三把钥匙各是什么、怎么用&nbsp;→</a>　<a class="bp-go" href="./intro.html#terms">名词看不懂？查常见名词&nbsp;→</a></p>` + formKey + gradeKey + structKey);

  // ---------- 到现场必看 ----------
  const os = p.onsite;
  const planned = !!p.plans || hasPlan(p.model, p.plan);
  const markersOf = (hall?: number) => (os?.items ?? []).flatMap((o) => (o.at && (hall === undefined || (o.hall ?? 0) === hall) ? [{ n: o.n, at: o.at, title: o.title }] : []));
  const planHtml = () =>
    p.plans
      ? p.plans
          .map((s, i) => `<div class="bp-plan-sheet"><h4>${esc(s.title)}</h4>${planSvg(undefined, markersOf(i), s)}<p class="bp-plan-src">${cite.text(s)}${printCitation(s)}</p></div>`)
          .join('')
      : planSvg(p.model, markersOf(), p.plan);
  const unitPhotos = photosOf(unit.id);
  // 实拍和模型左右拖着比：同一机位，竖线左边照片、右边模型。框的宽高比跟第一张照片，免得上下留边
  const matchBlock = () => {
    const model = p.model ?? p.models?.[0].id;
    const shots = (os?.match?.photos ?? []).flatMap((f) => unitPhotos.filter((x) => x.file === f));
    if (!model || !shots.length) return '';
    const idOf = (f: string) => f.replace(/^.*\/|\.jpg$/g, '');
    return `<figure class="bp-match" data-model="${esc(model)}" data-photo="${esc(idOf(shots[0].file))}">
      <figcaption>
        <h3>照片和模型对上号</h3>
        <p>同一个机位：竖线左边是实拍，右边是模型。按住画面左右拖比较；在照片上点一下柱子、斗拱、屋檐，看它叫什么、做什么用。模型和照片差几厘米到几十厘米，点在两样东西交界处可能认成旁边那件。</p>
        ${shots.length > 1 ? `<div class="bp-match-tabs" role="group" aria-label="选照片">${shots.map((s, i) => `<button type="button" data-photo="${esc(idOf(s.file))}" data-ratio="${s.w} / ${s.h}" data-ar="${(s.w / s.h).toFixed(3)}" aria-pressed="${i === 0}">${esc(s.caption)}</button>`).join('')}</div>` : ''}
        <p class="bp-match-part" aria-live="polite" hidden></p>
        <p class="bp-match-prec" hidden></p>
        <a class="bp-go" href="./${esc(model)}.html">到模型页看机位怎么定、差多少&nbsp;→</a>
      </figcaption>
      <div class="bp-match-stage skeleton" style="aspect-ratio:${shots[0].w} / ${shots[0].h};--ar:${(shots[0].w / shots[0].h).toFixed(3)}">${photoPoster(shots[0])}<button type="button" class="bp-model-open">读入对照</button></div>
    </figure>`;
  };
  const onsite = os
    ? add(
        'onsite',
        '到现场必看',
        `<div class="bp-onsite-tools"><button type="button" class="bp-field-trigger">${icon('pin')}<span>我在现场<small>一处一处看，记下看过哪些</small></span></button><button type="button" class="chip bp-print-trigger">打印现场手卡</button></div>
        <div class="bp-offline" aria-live="polite"></div>
        ${matchBlock()}
        <div class="bp-onsite"${planned ? '' : ' style="grid-template-columns:minmax(0,1fr)"'}>
        ${planned ? `<figure class="bp-plan">${planHtml()}<figcaption><span class="tag">示意</span>${p.plan ? citationKind(p.plan) : ''}${esc(os.note)}${p.plan ? cite.ref(p.plan) + printCitation(p.plan) : ''}</figcaption></figure>` : ''}
        <ol class="bp-spots">${os.items
          .map((o) => {
            const photo = unitPhotos.find((p) => p.file === o.photo);
            const credit = photo
              ? photo.source
                ? `<a class="bp-spot-credit" href="${esc(photo.source)}">照片：${esc(photo.author)} · ${esc(photo.license)}</a>`
                : `<span class="bp-spot-credit">照片：${esc(photo.author)} · ${esc(photo.license)}</span>`
              : '';
            // photoPart：只显示照片的一截，不整张放
            const whole = photo?.whole && !o.photoPart;
            const at = o.photoPart ?? photo?.focus?.gallery;
            const thumb = photo
              ? `<div class="bp-spot-photo">${whole ? `<span class="photo-back" style="${backdrop(photo)}"></span>` : ''}
                  <img${whole ? ' class="is-whole"' : ''} fetchpriority="low" src="${import.meta.env.BASE_URL}photos/${esc(photo.file.replace(/\.jpg$/, '-s.jpg'))}" alt=""${at ? ` style="--focus:${focusPos(at)}"` : ''} />
                  <button type="button" data-photo="${esc(photo.file)}" aria-label="看照片" title="看照片"></button>
                </div>`
              : '';
            // 照片版权不在本项目、不能放进来的，只链到原网页去看
            const links = o.links?.length
              ? `<p class="bp-spot-links dots">${dots(o.links.map((l, i) => `${i ? '' : '照片在外站：'}<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`))}</p>`
              : '';
            return `<li data-n="${o.n}" id="spot-${o.n}"><b class="n">${o.n}</b>${thumb}<div><h3>${esc(o.title)}</h3><p>${cite.text(o)}</p>${printCitation(o)}${links}${credit}</div></li>`;
          })
          .join('')}</ol></div>`,
      )
    : '';

  // ---------- 实用信息 ----------
  const near = nearby(unit, units, 8, 60);
  const practical = add(
    'practical',
    '实用信息',
    `<div class="bp-practical">
      <div class="bp-practical-top">
        ${p.practical.address ? `<h3 class="bp-address-label">地址</h3><p class="bp-address">${cite.text(p.practical.address)}${printCitation(p.practical.address)}</p>` : ''}
        <h3>开放时间、门票、交通</h3><p class="todo">${esc(p.practical.pending ?? '待核实。')}</p>
      </div>
      <div>
        <h3>附近的国保</h3>
        ${
          near.length
            ? `<ol class="bp-near">${near
                .map(
                  ({ u, km }) =>
                    `<li data-unit="${esc(u.id)}"><a href="./#${esc(u.id)}">${esc(u.name)}</a>${nearTier(u.curated)}<span class="bp-near-meta">${esc(u.record.era)} · ${esc(u.record.county)} · ${km.toFixed(0)} 公里</span></li>`,
                )
                .join('')}</ol>
              <p class="bp-note">直线距离，按 Wikidata 坐标算，不是路程。点名字到地图上看名片。</p>`
            : '<p class="todo">60 公里内没有别的国保。</p>'
        }
      </div>
    </div>`,
  );

  // ---------- 出处、勘误 ----------
  const issue = `${REPO}/issues/new?title=${encodeURIComponent(`勘误：${p.name}`)}&body=${encodeURIComponent(
    `页面：${p.name}（building.html?id=${p.id}）\n\n哪一条有问题：\n\n应该是：\n\n依据（书名、页码或链接）：\n`,
  )}`;
  const body = timeline + stories + keys + onsite + practical;
  const biblio = add(
    'sources',
    '出处',
    `${cite.list()}
    <div class="bp-errata" id="errata"><h3>我发现了错误</h3>
      <p>${esc(p.review)}发现年代、尺寸、说法有错，或者有更好的出处，请<a href="${esc(issue)}" target="_blank" rel="noopener">在 GitHub 上提一条勘误</a>（需要 GitHub 账号），写明哪一条、应该是什么、依据是什么。</p></div>`,
  );

  const toc = `<nav class="bp-toc" aria-label="本页目录"><a href="#card">名片</a>${sections
    .map(([sid, t]) => `<a href="#${sid}">${esc(t)}</a>`)
    .join('')}</nav>`;
  const pageUrl = buildingUrl(p.id);
  const printFooter = os ? `<footer class="bp-print-footer"><span>观晋｜看懂山西古建筑</span><span>${esc(pageUrl)}</span></footer>` : '';
  // 三句话之后的“接着读”（2026-12-14 按外部评估 5.2）：按读者想做什么，跳到这页已有的几节；
  // 每条下面的小字只取这页数据里已有的（故事题目、形制、看点数），不另写新内容
  const forms = halls.length ? halls.map((h) => h.form?.value.join('、')).filter(Boolean).join('、') : building.form?.value.join('、');
  const paths = [
    p.stories?.length && {
      href: '#stories', ic: 'book' as const, title: '听一段故事',
      sub: `${p.stories[0].title}${p.stories.length > 1 ? `等 ${p.stories.length} 个` : ''}`,
    },
    {
      href: '#keys', ic: 'layers' as const, title: '看懂这座建筑',
      sub: [k.form && (forms ? `认形制（${forms}）` : '认形制'), g && '读等级', k.structure && (models.length ? '拆开 3D 模型' : '拆结构')].filter(Boolean).join(' · '),
    },
    os && {
      href: '#onsite', ic: 'pin' as const, title: '准备去现场',
      sub: [planned && '方位图', `${os.items.length} 个看点`, '现场手卡'].filter(Boolean).join(' · '),
    },
  ].filter((x): x is { href: string; ic: 'book' | 'layers' | 'pin'; title: string; sub: string } => !!x);
  const pathNav = `<nav class="bp-path" aria-label="接着读"><p class="bp-path-h">接着读</p><div class="bp-path-list">${paths
    .map((x) => `<a href="${x.href}"><b>${icon(x.ic)}${esc(x.title)}</b><small class="dots">${dots(x.sub.split(' · ').map(esc))}</small></a>`)
    .join('')}</div></nav>`;
  const rest = `${hero.replace('<!--path-->', pathNav)}<div class="bp-body">${toc}<div class="bp-main">${body}${biblio}</div></div>${printFooter}`;
  // building.html 末尾的小脚本可能已经先摆好了头图（scripts/catalog.mjs 的 earlyBannerScript，2026-12-14 按外部评估 7.3）。
  // 照片是同一张中图时接着用它：照片那个节点不动（动了会重新淡入、闪一下），只换上完整的名字、地点、按钮这些
  const early = root.querySelector<HTMLElement>(':scope > .bp-early');
  const earlyImg = early?.querySelector<HTMLImageElement>('.bp-banner-img');
  if (early && (cover ? earlyImg && earlyImg.src === new URL(cover.mid, location.href).href : !earlyImg)) {
    const tmp = document.createElement('div');
    tmp.innerHTML = banner;
    const full = tmp.firstElementChild as HTMLElement;
    if (earlyImg && cover) earlyImg.dataset.big = cover.big;
    for (const el of [...early.children]) if (!el.classList.contains('bp-banner-media')) el.remove();
    for (const el of [...full.children]) if (!el.classList.contains('bp-banner-media')) early.append(el);
    early.className = full.className;
    for (const el of [...root.children]) if (el !== early) el.remove();
    early.insertAdjacentHTML('afterend', rest);
  } else root.innerHTML = banner + rest;
  keepWords(root);
  void pageEnd(p.id, p.unitId);

  cite.wire(root);
  const refreshMarks = wireMarks(root, unit.id);
  if (refreshMarks) {
    window.addEventListener('storage', (e) => {
      if (e.key === MARKS_KEY || e.key === null) refreshMarks();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) refreshMarks();
    });
  }
  wireShare(root.querySelector<HTMLButtonElement>('.share-trigger')!, {
    unit,
    name: p.name,
    era,
    place: p.place,
    page: { id: p.id, review: p.review },
  });
  readPosition(root, ['foguang', 'nanchan', 'muta', 'shengmudian', 'huayansi', 'shanhuasi', 'yonglegong', 'jiwangmiao'].includes(p.id));
  trackReading(root, p.id);
  // 横屏分栏须早于 wireScrolly 的首次取景测量。
  if (p.id === 'foguang') root.classList.add('entry-fg');
  if (p.id === 'nanchan') root.classList.add('entry-nc');
  if (p.id === 'muta') root.classList.add('entry-mt');
  if (p.id === 'shengmudian') root.classList.add('entry-jc');
  if (p.id === 'huayansi') root.classList.add('entry-hy');
  if (p.id === 'jiwangmiao') root.classList.add('entry-jw');
  if (p.id === 'yonglegong') root.classList.add('entry-yl');
  if (p.id === 'shanhuasi') root.classList.add('entry-sh');
  const jump = wireScrolly(topics);
  if (topics.some(t => t.guideId) && jump) {
    const reading = wireReading(root, p, unit.id, photosOf(unit.id), topics, jump);
    wireTerms(root, unit.id, topics, reading);
  } else wireTerms(root, unit.id, topics, jump);
  if (fp?.marks.length && fph && k.form) wirePhotoReading(root, fp, k.form.text);
  wireGallery(root);
  const query = new URLSearchParams(location.search);
  const field = os ? query.get('field') : null;
  let waitingForField = field !== null;
  if (!waitingForField) upgradeBanner(query.has('guide') || !!location.hash);
  wire(unit, thumb?.state);
  if (p.id === 'jiwangmiao') {
    wireJiwang(root);
    wireCamera(root);
  } else if (p.id === 'foguang' || p.id === 'nanchan' || p.id === 'muta' || p.id === 'shengmudian' || p.id === 'huayansi' || p.id === 'shanhuasi' || p.id === 'yonglegong') {
    wireHero(root);
    wireStory(root, unit.id);
    wireCamera(root);
  }

  // 现场模式（2026-12-15，外部评估 10.2）：按钮在“到现场必看”开头；网址带 ?field=看点号 时直接打开
  if (os) {
    const model = p.model ?? p.models?.[0].id;
    const matchIds = new Set(os.match?.photos ?? []);
    // 离线资料包（2026-12-16，offline.ts）：这一页、模型或示意 3D、这个单位的全部照片
    const threeD = model ? '模型' : thumb ? '示意 3D' : '';
    mountOffline(root.querySelector<HTMLElement>('.bp-offline')!, p.id, { name: p.name, threeD });
    const fieldBtn = root.querySelector<HTMLButtonElement>('.bp-field-trigger')!;
    const label = () => {
      const k = fieldProgress(p.id);
      fieldBtn.querySelector('small')!.textContent = k ? `已看 ${k} / ${os.items.length} 处，接着看` : '一处一处看，记下看过哪些';
    };
    label();
    const open = (start?: number) =>
      openField({
        pageId: p.id,
        unitId: unit.id,
        name: p.name,
        items: os.items as FieldItem[],
        photos: unitPhotos,
        plan: (hall) =>
          !planned ? '' : p.plans ? planSvg(undefined, markersOf(hall ?? 0), p.plans[hall ?? 0], true) : planSvg(p.model, markersOf(), p.plan, true),
        planTitles: p.plans?.map((s) => s.title),
        origin: p.plan && 'outline' in p.plan ? '城中心' : p.model === 'muta' ? '塔身中心' : '殿身中心',
        cite: (it) => printCitation(it as unknown as Citation),
        kindTag: (it) => citationKind(it as unknown as Citation),
        matchHref: (file) => (model && matchIds.has(file) ? `./${model}.html?photo=${file.replace(/^.*\/|\.jpg$/g, '')}` : undefined),
        threeD,
        start,
        next: async () => {
          const { next } = await routeStops(p.id, p.unitId);
          return next && { href: `./building.html?id=${next.b.id}`, name: next.b.name, place: next.b.place };
        },
        onClose: (n) => {
          label();
          guide.restore(n);
          // 现场模式会盖住整页。退出并定位到看点后，才开始观察头图是否靠近视口。
          if (waitingForField) {
            waitingForField = false;
            upgradeBanner(true);
          }
        },
      });
    const guide = wireOnsite(root, open);
    fieldBtn.addEventListener('click', () => open(guide.selected()));
    // 关闭现场模式后前进，或刷新正文再前进。现场内的层级变化由 field.ts 接管。
    window.addEventListener('popstate', (event) => {
      if (!event.state?.field || document.querySelector('.bp-field')) return;
      const point = new URLSearchParams(location.search).get('field');
      if (point !== null) open(Number(point));
    });
    if (field !== null) open(Number(field) || undefined);
  }
}

// 手卡沿用原来的短式出处、位置和待核说明，留在各看点旁。
function printCitation(f: Citation) {
  const refs = f.src.map((sid) => {
    const s = sources[sid];
    if (!s.author) return `《${esc(s.title)}》`;
    const names = s.author.split('、');
    const who = esc(names[0]) + (names.length > 1 ? '等' : '');
    const twin = Object.entries(sources).find(([k, o]) => o.author === s.author && o.date === s.date && k !== sid);
    const ids = Object.keys(sources);
    if (twin && ids.indexOf(sid) > ids.indexOf(twin[0])) return `${who}《${esc(s.title)}》`;
    return who + (s.date ? ' ' + esc(s.date) : '');
  }).join('；');
  return `<span class="bp-print-cite">${f.kind ? `<span class="cite-kind">${esc(f.kind)}</span>` : ''}${refs}${f.where ? `，${esc(f.where)}` : ''}${f.check ? `<span class="cite-check">· ${esc(f.check)}</span>` : ''}</span>`;
}

/** 手卡右上角的二维码，指向这一页（纸上的网址点不了）。屏幕上不显示 */
async function printQr() {
  const banner = root.querySelector('.bp-banner');
  if (!banner || banner.querySelector('.bp-print-qr')) return;
  const { default: qrcode } = await import('qrcode-generator');
  if (banner.querySelector('.bp-print-qr')) return;
  const qr = qrcode(0, 'M');
  qr.addData(buildingUrl(id));
  qr.make();
  banner.insertAdjacentHTML('beforeend', `<div class="bp-print-qr" aria-hidden="true">${qr.createSvgTag({ cellSize: 1, margin: 0, scalable: true })}<span>扫码看这一页</span></div>`);
}

// 直达章节、导读或现场看点时先保留中图，把带宽让给正在看的内容。
function upgradeBanner(whenNear: boolean) {
  const img = root.querySelector<HTMLImageElement>('.bp-banner-img[data-big]');
  if (!img) return;
  const enlarge = () => {
    const big = new Image();
    big.onload = () => {
      if (img.isConnected) img.src = big.src;
    };
    big.src = img.dataset.big!;
  };
  if (!whenNear) return enlarge();
  void document.fonts.ready.then(() => requestAnimationFrame(() => {
    const near = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      near.disconnect();
      enlarge();
    }, { rootMargin: '800px 0px' });
    near.observe(img);
  }));
}

function wire(unit: Unit, thumbState: MorphState | undefined) {
  const print = root.querySelector<HTMLButtonElement>('.bp-print-trigger');
  // 用浏览器菜单打印的不经过按钮，空下来先备好
  if (print) (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 3000)))(() => void printQr());
  print?.addEventListener('click', async () => {
    print.disabled = true;
    const thumbs = root.querySelectorAll<HTMLImageElement>('.bp-spot-photo img');
    try {
      await Promise.allSettled([printQr(), ...[...thumbs].map((img) => img.decode())]);
      window.print();
    } finally {
      print.disabled = false;
    }
  });

  // 头图：滚动时照片比文字走得慢一点（视差）；系统要求减少动效时不动
  const media = root.querySelector<HTMLElement>('.bp-banner-media');
  if (media && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let ticking = false;
    const move = () => {
      ticking = false;
      const y = Math.min(window.scrollY, media.offsetHeight);
      media.style.transform = `translate3d(0, ${(y * 0.35).toFixed(1)}px, 0)`;
    };
    const queue = () => {
      if (!ticking) (ticking = true), requestAnimationFrame(move);
    };
    // 深入正文后无需每帧测量首图（会强制刷新刚刚切换的导读布局）。
    // 观察不参与视差的外框，回到首图前同步一次当前位置。
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        addEventListener('scroll', queue, { passive: true });
        queue();
      } else removeEventListener('scroll', queue);
    }, { rootMargin: '160px 0px' }).observe(media.parentElement!);
  }

  // 认形制的实拍：点了全屏看；标注可以藏起来看原样
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-open-photo]')) b.addEventListener('click', () => openPhoto(unit.id, b.dataset.openPhoto!));
  for (const t of root.querySelectorAll<HTMLButtonElement>('.bp-marks-toggle'))
    t.addEventListener('click', () => {
      const off = t.getAttribute('aria-pressed') !== 'true';
      t.setAttribute('aria-pressed', String(off));
      t.textContent = off ? '显示标注' : '隐藏标注';
      t.closest('.bp-real')!.classList.toggle('no-marks', off);
    });
  // 标签方向：右上、左上、右下、左下四选一（靠右的点优先左边）。先量出每个标签四个方向各占哪块，
  // 再在所有组合里挑出照片外、压别的标签、压别的标点最少的一种；一样少时取更顺手的方向。照片宽度变了重排。
  for (const pic of root.querySelectorAll<HTMLElement>('.bp-real-img')) {
    const marks = [...pic.querySelectorAll<HTMLElement>('.bp-mark')];
    if (!marks.length) continue;
    const place = () => {
      const frame = pic.getBoundingClientRect();
      if (!frame.width || pic.closest('.no-marks')) return;
      const overlap = (a: DOMRect, b: DOMRect) =>
        Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      const dots = marks.map((m) => m.querySelector('i')!.getBoundingClientRect());
      const dirs: [boolean, boolean][] = [[false, false], [true, false], [false, true], [true, true]];
      const set = (m: HTMLElement, d: [boolean, boolean]) => {
        m.classList.toggle('left', d[0]);
        m.classList.toggle('down', d[1]);
      };
      // 每个标签每个方向：占的框、自身代价（出照片、压别的点）、偏好次序
      const opts = marks.map((m, i) => {
        const leftFirst = Number.parseFloat(m.style.left) > 62;
        const order = leftFirst ? [1, 0, 3, 2] : [0, 1, 2, 3];
        return order.map((k, rank) => {
          set(m, dirs[k]);
          const r = m.querySelector('b')!.getBoundingClientRect();
          const out =
            Math.max(0, frame.left + 2 - r.left) + Math.max(0, r.right - frame.right + 2) + Math.max(0, frame.top + 2 - r.top) + Math.max(0, r.bottom - frame.bottom + 2);
          let cost = out * r.height * 4;
          dots.forEach((d, j) => j !== i && (cost += overlap(r, d) * 2));
          return { k, r, cost, rank };
        });
      });
      let best: number[] = [];
      let bestCost = Infinity;
      const pick: number[] = [];
      const walk = (i: number, cost: number) => {
        if (cost >= bestCost) return;
        if (i === opts.length) {
          bestCost = cost;
          best = [...pick];
          return;
        }
        opts[i].forEach((o, n) => {
          let c = cost + o.cost + o.rank * 0.01;
          for (let j = 0; j < i; j++) c += overlap(o.r, opts[j][pick[j]].r);
          pick[i] = n;
          walk(i + 1, c);
        });
      };
      walk(0, 0);
      marks.forEach((m, i) => set(m, dirs[opts[i][best[i]].k]));
    };
    new ResizeObserver(place).observe(pic);
    pic.closest('.bp-real')?.querySelector('.bp-marks-toggle')?.addEventListener('click', place);
  }

  // 认形制的示意小图
  const img = root.querySelector<HTMLImageElement>('img[data-thumb]');
  // three.js 很大，只有这张小图要用：快滚到时才下载、才画
  if (img && thumbState) {
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        near.disconnect();
        // 画好、解码完才露出来，之前只有占位，不让浏览器摆破图图标和替代文字
        const box = img.parentElement!;
        import('../map/thumbs')
          .then(({ renderThumb }) => renderThumb(thumbState))
          .then((url) => {
            img.src = url;
            return img.decode();
          })
          .then(() => {
            box.classList.add('ready');
          })
          .catch(() => box.classList.add('failed'))
          .finally(() => box.classList.remove('skeleton'));
      },
      { rootMargin: '400px 0px' },
    );
    near.observe(img);
  }

  // 拆结构、示意 3D：点了才读（另一个 WebGL 页面，很占内存）
  for (const box of root.querySelectorAll<HTMLElement>('.bp-model'))
    box.querySelector('button')?.addEventListener('click', () => {
      box.classList.add('open', 'loading', 'skeleton');
      const src = box.dataset.src ?? `./${box.dataset.model}.html?embed`;
      box.innerHTML = `<iframe src="${src}" title="${box.dataset.title}三维模型" loading="eager"></iframe><p class="bp-loading">正在读入 3D 模型……</p>`;
      // 模型页读好会发 model-ready；屋顶变形器不发，等 iframe 读完
      const done = () => box.classList.remove('loading', 'skeleton');
      const frame = box.querySelector('iframe')!;
      if (box.dataset.src) frame.addEventListener('load', done, { once: true });
      else
        addEventListener('message', function ok(e) {
          if (e.source === frame.contentWindow && (e.data?.type === 'model-ready' || e.data?.type === 'model-failed')) {
            done();
            removeEventListener('message', ok);
          }
        });
    });

  wireScaleFigure();
  wireMatch(unit.id);
  wireTimeline(root);
  wireStoryModels();
  // 各节、时间轴各条滚到眼前再渐显
  reveal(root, '.bp-sec > *:not(.bp-tl-body), .bp-tl > li');

  // 看点照片
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-photo]')) b.addEventListener('click', () => openPhoto(unit.id, b.dataset.photo!));
}

// 故事模型占一条独立历史。后退先回原文，前进、刷新或从完整模型返回可重新打开。
function wireStoryModels() {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.bp-story-3d')];
  if (!buttons.length) return;
  let hide: (() => void) | undefined;
  function route() {
    const button = buttons[history.state?.storyModel];
    if (button && !hide) {
      hide = openModelScene(JSON.parse(button.dataset.scene!) as Scene & { model: string }, button.dataset.title!, button);
    } else if (!button && hide) {
      hide();
      hide = undefined;
    }
  }
  buttons.forEach((button, index) => button.addEventListener('click', () => {
    history.pushState({ ...history.state, storyModel: index, storyTop: button.getBoundingClientRect().top }, '');
    route();
  }));
  addEventListener('popstate', route);
  route();
}

/**
 * 故事里的“在模型里看”：弹出一个框，读入 ?bare 模式的模型页，读好后摆成 scene 写的画面。
 * 关掉时把焦点还给按钮。
 */
function openModelScene(sc: Scene & { model: string }, title: string, from: HTMLElement) {
  const top = history.state?.storyTop;
  const el = document.createElement('div');
  el.className = 'bp-modal';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `${title}三维模型`);
  el.innerHTML = `<div class="bp-modal-box">
      <div class="bp-modal-head"><p>${esc(title)}<small></small></p><a href="./${esc(sc.model)}.html">打开完整模型&nbsp;→</a><button type="button" class="bp-modal-close" aria-label="关闭（Esc）">×</button></div>
      <div class="bp-modal-stage loading skeleton"><iframe src="./${esc(sc.model)}.html?bare&nohint${LOOK}" title="${esc(title)}三维模型"></iframe><p class="bp-loading">正在读入 3D 模型……</p></div>
      <p class="bp-modal-cap">${sc.layer ? `正在讲：${esc(sc.layer)}层` : ''}</p>
    </div>`;
  document.body.append(el);
  const release = holdFocus(el, from);
  const frame = el.querySelector('iframe')!;
  const stage = el.querySelector<HTMLElement>('.bp-modal-stage')!;
  const cap = el.querySelector<HTMLElement>('.bp-modal-cap')!;
  const send = (msg: Record<string, unknown>) => frame.contentWindow?.postMessage(msg, location.origin);
  const onMsg = (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    const d = e.data as { type: string; precision?: string; name?: string | null; layer?: string | null };
    if (d.type === 'model-ready') {
      stage.classList.remove('loading', 'skeleton');
      if (d.precision) el.querySelector('.bp-modal-head small')!.textContent = `精度：${d.precision}`;
      send({ cmd: 'hide', layers: sc.hide ?? [] });
      send({ cmd: 'explode', k: sc.explode ?? 0 });
      if (sc.view) send({ cmd: 'view', view: sc.view, now: true });
      if (sc.part) send({ cmd: 'part', part: sc.part });
      else send({ cmd: 'layer', layer: sc.layer ?? null });
      send({ cmd: 'tags', tags: sc.tags ?? [] });
    } else if (d.type === 'model-failed') {
      stage.classList.remove('loading', 'skeleton');
    } else if (d.type === 'model-part') {
      cap.textContent = d.name ? `正在讲：${d.name}（${d.layer}层）` : '';
    }
  };
  const close = () => history.back();
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return;
    e.preventDefault();
    close();
  };
  addEventListener('message', onMsg);
  addEventListener('keydown', key);
  // 万一模型页没发 model-ready，读完几秒后也把占位撤掉
  let timer = 0;
  frame.addEventListener('load', () => {
    // iframe 的键盘事件不会冒泡到父页。模型未处理的 Esc 交给外层弹窗。
    frame.contentDocument?.defaultView?.addEventListener('keydown', key);
    clearTimeout(timer);
    timer = window.setTimeout(() => stage.classList.remove('loading', 'skeleton'), 4000);
  });
  el.addEventListener('click', (e) => {
    if (e.target === el) close();
  });
  el.querySelector('.bp-modal-close')!.addEventListener('click', close);
  document.documentElement.classList.add('bp-modal-on');
  el.querySelector<HTMLButtonElement>('.bp-modal-close')!.focus();
  return () => {
    clearTimeout(timer);
    frame.contentDocument?.defaultView?.removeEventListener('keydown', key);
    el.remove();
    removeEventListener('message', onMsg);
    removeEventListener('keydown', key);
    document.documentElement.classList.remove('bp-modal-on');
    release();
    // 浏览器在 popstate 之后还可能定位到 #stories。等锚点定位结束再对齐原来的按钮。
    requestAnimationFrame(() => {
      if (!from.isConnected || from.closest('[inert]')) return;
      if (Number.isFinite(top)) {
        const y = Math.min(top, innerHeight - from.offsetHeight);
        scrollBy({ top: from.getBoundingClientRect().top - y, behavior: 'instant' });
      }
      if (document.activeElement === document.body) from.focus({ preventScroll: true });
    });
  };
}

/**
 * 读入一座模型要占住主线程零点几秒到一秒多；拆结构讲解的镜头正在走时开始读，画面会顿一下。
 * 等最近一次换画面过去一秒半（镜头 0.8 秒走完、标签也出来了）再读
 */
let lastMove = -Infinity;
function whenStill(fn: () => void) {
  const wait = lastMove + 1500 - performance.now();
  if (wait > 0) setTimeout(() => whenStill(fn), wait);
  else fn();
}

// 实拍和模型左右拖着比：快滚到才读入模型（省流量时等读者点），换照片发 { cmd: 'photo' }
function wireMatch(unitId: string) {
  const fig = root.querySelector<HTMLElement>('.bp-match');
  if (!fig) return;
  const stage = fig.querySelector<HTMLElement>('.bp-match-stage')!;
  let frame: HTMLIFrameElement | null = null;
  let ready = false;
  let want = fig.dataset.photo!;
  const first = want;
  const load = () => {
    if (frame) return;
    stage.classList.add('loading');
    stage.querySelector('button')!.remove();
    // 照片先留着，模型读好后从它上面淡入
    stage.insertAdjacentHTML('beforeend', `<iframe src="./${fig.dataset.model}.html?bare&nohint&photo=${encodeURIComponent(first)}" title="实拍和模型左右对照"></iframe><p class="bp-loading">正在读入 3D 模型……</p>`);
    frame = stage.querySelector('iframe')!;
    const done = () => {
      if (!stage.classList.contains('loading')) return;
      stage.classList.remove('loading', 'skeleton');
      stage.querySelector('.bp-match-credit')?.remove();
      setTimeout(() => stage.querySelector('.bp-match-poster')?.remove(), 700);
    };
    // 没等到模型的消息时的兜底；慢手机上建模型要好几秒，照片摆着不碍事，别撤早了
    frame.addEventListener('load', () => setTimeout(done, 20000), { once: true });
    addEventListener('message', (e) => {
      if (e.source !== frame?.contentWindow) return;
      // 照片上点到的构件：名字和一句说明写在左边（说明取自模型参数表）
      if (e.data?.type === 'model-part') {
        const out = fig.querySelector<HTMLElement>('.bp-match-part')!;
        out.hidden = !e.data.name;
        out.innerHTML = e.data.name ? `<b>${esc(e.data.name)}</b><span class="bp-match-layer">${esc(e.data.layer ?? '')}层${e.data.sound ? `　${esc(e.data.sound)}` : ''}</span>${e.data.desc ? `<br>${esc(e.data.desc)}` : ''}` : '';
        return;
      }
      if (e.data?.type === 'model-failed') done();
      if (e.data?.type !== 'model-ready') return;
      ready = true;
      done();
      // 精度跟模型页发来的走；示意模型对不上的地方多，说一句，免得把差别当成实物
      const prec = fig.querySelector<HTMLElement>('.bp-match-prec')!;
      const level = typeof e.data.precision === 'string' ? e.data.precision : '';
      prec.hidden = !level;
      prec.innerHTML = level ? `<span class="tag">${esc(level)}</span>${level === '示意' ? '这座的模型不少尺寸是推测的，门窗、屋脊对不上的地方，就是还没核实的地方。' : '主要尺寸取自测绘图和论文，和照片差多少记在模型页。'}` : '';
      if (want !== first) frame.contentWindow!.postMessage({ cmd: 'photo', id: want, split: true }, location.origin);
    });
  };
  stage.querySelector('button')!.addEventListener('click', load);
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!saveData && 'IntersectionObserver' in window) {
    // 木塔“塔高”停稳时，对照区还在屏外，提前建第二座塔会阻塞反向运镜。
    const margin = fig.dataset.model === 'muta' ? 0 : 400;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        io.disconnect();
        whenStill(() => {
          // 快速反向滚动已经离开对照区时，留到真正回来再建第二个舞台。
          const rect = stage.getBoundingClientRect();
          if (rect.top <= innerHeight + margin && rect.bottom >= -margin) load();
          else io.observe(stage);
        });
      }
    }, { rootMargin: `${margin}px 0px` });
    io.observe(stage);
  }
  for (const b of fig.querySelectorAll<HTMLButtonElement>('.bp-match-tabs button')) {
    b.addEventListener('click', () => {
      want = b.dataset.photo!;
      stage.style.aspectRatio = b.dataset.ratio!;
      stage.style.setProperty('--ar', b.dataset.ar!);
      for (const x of fig.querySelectorAll('.bp-match-tabs button')) x.setAttribute('aria-pressed', String(x === b));
      if (!frame || stage.classList.contains('loading')) {
        const shot = photosOf(unitId).find((x) => x.file.endsWith(`/${want}.jpg`));
        stage.querySelectorAll('.bp-match-poster, .bp-match-credit').forEach((el) => el.remove());
        if (shot) stage.insertAdjacentHTML('afterbegin', photoPoster(shot));
      }
      if (!frame) load();
      else if (ready) frame.contentWindow!.postMessage({ cmd: 'photo', id: want, split: true }, location.origin);
    });
  }
}

/**
 * 拆结构的滚动讲解：模型（?bare 模式的模型页）铺满整屏固定住，读到哪一条，就照这一条的 scene 换视角、藏层、拆开、高亮。
 * 卡片压着的那一边量出来告诉模型，取景时让开。模型在快滚到这一节时才读入；省流量模式下等读者点按钮。
 */
function wireScrolly(topics: StudyTopic[]) {
  const box = root.querySelector<HTMLElement>('.bp-scrolly');
  if (!box) return;
  const steps = [...box.querySelectorAll<HTMLElement>('.bp-step')];
  const frames = new Map([...box.querySelectorAll<HTMLElement>('.bp-stage-frame')].map((f) => [f.dataset.model!, f]));
  const iframes = new Map<string, HTMLIFrameElement>();
  const ready = new Set<string>();
  const precision = new Map<string, string>();
  const title = box.querySelector<HTMLElement>('.bp-stage-title')!;
  const prec = box.querySelector<HTMLElement>('.bp-stage-prec')!;
  const cap = box.querySelector<HTMLElement>('.bp-stage-cap')!;
  const full = box.querySelector<HTMLAnchorElement>('.bp-stage-full')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 善化寺由 sh-motion 同步模型机位、实拍和双殿，避免通用取景同时写入相机。
  const follow = !still && root.classList.contains('fg-page') && !frames.has('shanhuadian');
  const scenes = follow ? steps.map(s => JSON.parse(s.dataset.scene!) as Scene) : [];
  let seeking = false;
  const first = steps[0] ? (JSON.parse(steps[0].dataset.scene!) as Scene) : {};
  let current: Scene & { model?: string } = first;
  let shown = first.model ?? [...frames.keys()][0];
  const huayan = shown === 'huayandian';
  const hallSequence = shown === 'sanqing' || shown === 'jiwang';
  const beams = shown === 'nanchan';
  const towerSequence = shown === 'muta';
  const detailSequence = shown === 'shengmudian' || huayan;
  let detailProgress: number | undefined;
  const jumpSequence = follow && (beams || shown === 'foguang');
  const hasSequence = jumpSequence || detailSequence || towerSequence || hallSequence || shown === 'shanhuadian' || beams;
  const beamIndex = beams ? topics.findIndex(t => t.guideId === 'braces') : -1;
  const beamParts = beamIndex < 0 ? [] : (topics[beamIndex].comparison?.items ?? [])
    .flatMap(mark => mark.part ? [mark.part] : []).reverse();
  let partProgress: number | undefined;
  // 与数两跳相邻的永远是四椽栿。之后由梁架卡自己的滚动进度接手。
  if (beamIndex >= 0 && follow) scenes[beamIndex + 1].part = beamParts[0];
  const hallModeOf = (el: HTMLElement) => el.dataset.focus || el.dataset.station || 'overview';
  // 从对照链接直达时，两殿在自己的画布上渲染。等读者回到单殿讲解再读 iframe。
  const pairOnly = (card?: HTMLElement) => shown === 'shanhuadian' && card?.dataset.jc === 'compare';
  let deferredHall = false;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

  const load = (id: string, manual = false) => {
    // 分享链接和切换讲解都能走到这里。省流量时先等读者主动打开这页导读的 3D。
    if (saveData && !manual && !iframes.size) return;
    const f = frames.get(id);
    if (!f || iframes.has(id)) return;
    if (huayan) f.inert = id !== shown;
    f.classList.add('open', 'loading', 'skeleton');
    // layermap：模型画面左上角一张小线稿，标出讲到哪一层（2026-12-14，外部评估 6.3）
    f.innerHTML = `<iframe src="./${id}.html?bare&nohint&layermap${LOOK}" title="${esc(f.dataset.title!)}三维模型"></iframe><div class="shape-wait"><i aria-hidden="true" style="-webkit-mask-image:url(./shapes/${id}.webp);mask-image:url(./shapes/${id}.webp)"></i><p>正在读入 3D 模型……</p></div>`;
    const frame = f.querySelector('iframe')!;
    iframes.set(id, frame);
    // 万一模型页没发 model-ready，也把占位撤掉。模型页自己最多等贴图 15 秒，要比它晚，不然剪影撤了模型还没来
    frame.addEventListener('load', () => setTimeout(() => shownUp(id), 20000), { once: true });
  };
  /** 模型画出来了（或读不出来）：撤掉占位，剪影慢慢淡 */
  const shownUp = (id: string) => {
    const f = frames.get(id);
    f?.classList.remove('loading', 'skeleton');
    f?.querySelector('.shape-wait')?.classList.add('gone');
  };
  for (const [id, f] of frames) f.querySelector('button')?.addEventListener('click', () => load(id, true));

  const send = (id: string, msg: Record<string, unknown>) => iframes.get(id)?.contentWindow?.postMessage(msg, location.origin);
  // 两殿各保留一个画布。后台只在切换前画一帧，避免在隐藏的零宽画框里取景。
  const prepareHall = (id: string, card: HTMLElement) => {
    send(id, { cmd: 'inset', ...inset });
    send(id, { cmd: 'study-detail', mode: hallModeOf(card), seat: card.dataset.seat, rows: card.dataset.rows, now: true });
    send(id, { cmd: 'study-covered', on: true, prepare: true });
  };
  const boundary = (id: string) => steps.find(s => s.dataset.station === (id === 'bojia' ? 'lean' : 'base'))!;
  // shown 跟随讲解，data-hall 记录已经画好的殿。慢加载时保留上一帧，
  // 只在新机位绘制完成后交接，快速折返时忽略已经过期的回执。
  let handoff = 0;
  // 上寺柱础、下寺檐柱分别定格在交界机位。两个画布都画好后才移动柔边。
  let lowerProgress: number | undefined;
  let crossing: Set<string> | undefined;
  function revealHalls() {
    if (!crossing || crossing.size || lowerProgress === undefined) return;
    stage.dataset.hall = shown;
    stage.classList.add('hy-crossing');
    stage.style.setProperty('--hy-lower', String(lowerProgress));
  }
  function prepareCrossing() {
    if (crossing || lowerProgress === undefined || ready.size !== frames.size) return;
    crossing = new Set(frames.keys());
    ++handoff;
    for (const id of crossing) {
      send(id, { cmd: 'study-covered', on: true });
      send(id, { cmd: 'inset', ...inset });
      send(id, { cmd: 'study-detail', mode: hallModeOf(boundary(id)), now: true, handoff });
    }
  }
  function leaveHalls() {
    lowerProgress = undefined;
    if (!crossing) return;
    crossing = undefined;
    ++handoff;
    stage.classList.remove('hy-crossing');
    stage.style.removeProperty('--hy-lower');
    stage.dataset.hall = shown;
    send(shown, { cmd: 'study-covered', on: false });
  }
  // 铺满窗口宽：正文左边还有目录一栏，往左挪多少要量；宽度不含滚动条
  const stage = box.querySelector<HTMLElement>('.bp-stage')!;
  const lane = box.querySelector<HTMLElement>('.bp-stage-lane')!;
  const links = box.querySelector<HTMLElement>('.bp-stage-links')!;
  const topBox = box.querySelector<HTMLElement>('.bp-stage-top')!;
  const shots = [...box.querySelectorAll<HTMLElement>('.bp-stage-shot')];
  const inset = { left: 0, bottom: 0 };
  /** 量一遍版面；卡片占的地方变了返回 true */
  const layout = () => {
    box.style.setProperty('--off', `${-box.parentElement!.getBoundingClientRect().left}px`);
    box.style.setProperty('--full', `${document.documentElement.clientWidth}px`);
    // 卡片占的那一条（.bp-stage-lane）：桌面在左边，手机、窄窗在下面，连同压在它上沿的“正在讲”、链接那一排
    const wide = lane.offsetHeight === stage.clientHeight;
    const next = { left: wide ? lane.offsetWidth : 0, bottom: wide ? 0 : lane.offsetHeight + links.offsetHeight + 12 };
    const changed = Math.abs(next.left - inset.left) > 8 || Math.abs(next.bottom - inset.bottom) > 8;
    if (changed) Object.assign(inset, next);
    // “读入 3D 模型”的按钮、“正在读入”也居中在没被卡片压着的空处
    stage.style.setProperty('--in-left', `${inset.left}px`);
    stage.style.setProperty('--in-bottom', `${inset.bottom}px`);
    return changed;
  };
  layout();

  let blend: Blend | undefined;
  // 善化寺的画面跨 iframe、实拍和双殿。统一由图层时间线控制相机，模型晚到时追上当前帧。
  let shShot: ShCamera | null = null;
  let lastShot: ShCamera | null = null;
  let lastMode = '';
  function syncShanhua(now = false) {
    if (shown !== 'shanhuadian') return;
    if (deferredHall && shShot) {
      deferredHall = false;
      load(shown);
    }
    if (!ready.has(shown)) return;
    const prev = lastShot;
    lastShot = shShot;
    if (!shShot) {
      if (prev || now) send(shown, { cmd: 'study-covered', on: true });
      return;
    }
    const { mode, away } = shShot;
    const changed = lastMode !== mode;
    lastMode = mode;
    if (!prev || now) send(shown, { cmd: 'inset', ...inset });
    if (!prev || now || !prev.away) send(shown, { cmd: 'study-covered', on: false });
    const scrub = !still && (!!shShot.next || (!!prev?.next && !away && shShot.now));
    if (scrub) send(shown, { cmd: 'jc-flow', mode, next: shShot.next ?? mode, weight: shShot.weight ?? 0, now: true });
    else if (changed || now || prev?.next) send(shown, { cmd: 'study-detail', mode, ms: shShot.ms, now: now || !prev || !!away || still || !!shShot.now });
    if (now || changed || !prev || (prev.away > 0.06) !== (away > 0.06))
      send(shown, { cmd: 'hall-blend', on: away > 0.06 });
    if (!still && !scrub && (away || prev?.away || (!prev && !changed)))
      send(shown, { cmd: 'jc-flow', mode, next: 'recede', weight: away, now: now || changed });
    if (!changed && mode === 'rows' && prev?.away && !away)
      send(shown, { cmd: 'study-covered', on: false, park: true });
  }
  if (shown === 'shanhuadian') stage.addEventListener('sh-camera', e => {
    shShot = (e as CustomEvent<ShCamera | null>).detail;
    syncShanhua();
  });
  // 每次读取当前楼层与剖切状态，不能复用进入页面时的默认机位。
  const towerShot = (el: HTMLElement, focus = el.dataset.focus) => {
    const { tower: topic, level, ring, outside, brace } = el.dataset;
    const hide = (JSON.parse(el.dataset.scene!) as Scene).hide ?? [];
    return { topic, outside, hide,
      level: topic === 'levels' ? focus ?? level : level,
      ring: topic === 'columns' ? focus ?? ring : ring,
      brace: topic === 'bracing' ? focus ?? brace : brace };
  };

  const apply = (sc: Scene, now = false, card = steps.find(s => s.classList.contains('on')), ms?: number, scrub = false) => {
    const id = sc.model ?? shown;
    if (id !== shown) {
      if (huayan) {
        send(shown, { cmd: 'study-covered', on: true });
        if (!crossing) ++handoff;
      }
      shown = id;
      for (const [k, f] of frames) {
        f.hidden = k !== id;
        if (huayan) f.inert = k !== id;
      }
      load(id);
      now = true;
    }
    title.textContent = (frames.get(id)?.dataset.title ?? '') +
      (huayan && stage.dataset.hall && !ready.has(id) ? ' · 正在读入' : '');
    prec.hidden = !precision.has(id);
    prec.textContent = precision.get(id) ?? '';
    full.href = `./${id}.html`;
    cap.textContent = sc.layer ? `正在讲：${sc.layer}层` : '';
    if (id === 'shanhuadian') {
      if (now) syncShanhua(true);
      return;
    }
    if (!ready.has(id)) return;
    lastMove = performance.now();
    // 右上角的名字签、精度签也压着画面，构件标签别摆到它们底下
    const tr = topBox.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const lowBadge = (id === 'nanchan' || id === 'muta' || id === 'shengmudian') && tr.top > sr.top + sr.height / 3;
    send(id, { cmd: 'inset', ...inset, badge: lowBadge ? [0, 0] : [sr.right - tr.left, tr.bottom - sr.top] });
    if (hallSequence && card) {
      send(id, { cmd: 'study-detail', mode: hallModeOf(card), ms, now: now || still });
      return;
    }
    if (huayan && card) {
      if (crossing) return;
      const switching = !!stage.dataset.hall && stage.dataset.hall !== id;
      send(id, { cmd: 'study-covered', on: false, hideLabels: switching });
      send(id, {
        cmd: 'study-detail', mode: hallModeOf(card), seat: card.dataset.seat, rows: card.dataset.rows, ms,
        now: now || still || switching, handoff: switching ? ++handoff : undefined,
      });
      if (!stage.dataset.hall) stage.dataset.hall = id;
      return;
    }
    if (id === 'shengmudian') {
      send(id, { cmd: 'guides', names: sc.guides ?? [] });
      send(id, { cmd: 'study-detail', mode: card?.dataset.focus, ms, seat: card?.dataset.seat, now: now || still });
      return;
    }
    if (!scrub && id !== 'muta') send(id, { cmd: 'hide', layers: sc.hide ?? [] });
    if (!scrub) send(id, { cmd: 'explode', k: sc.explode ?? 0 });
    // 剖开看时镜头由剖切自己摆到正对剖面处，不另换视角
    if (!scrub && id !== 'muta') {
      send(id, { cmd: 'cut', axis: sc.cut?.axis ?? null, k: sc.cut?.k, tilt: sc.cut?.tilt });
      if (sc.view && !sc.cut) send(id, { cmd: 'view', view: sc.view, now: now || still });
    }
    if (sc.part) send(id, { cmd: 'part', part: sc.part });
    else send(id, { cmd: 'layer', layer: sc.layer ?? null });
    send(id, { cmd: 'tags', tags: sc.tags ?? [], tagPlane: scrub && jumpSequence ? sc.cut?.k ?? null : undefined });
    send(id, { cmd: 'guides', names: sc.guides ?? [] });
    send(id, { cmd: 'jumps', on: !!sc.jumps, step: sc.jumps ? Number(card?.dataset.focus) : undefined, ms, scrub, ...(!scrub && beams && card?.classList.contains('nc-beams') ? { part: sc.part, now } : {}) });
    if (!scrub && id === 'muta') {
      if (card) send(id, {cmd: 'tower-study', ...towerShot(card), ms, now: now || still});
    }
  };
  let settle = 0;
  // 从实拍返回同一张导读卡，滚动位置没有变化，只更新模型的选中构件。
  box.addEventListener('guide-part', (e) => {
    const card = e.target as HTMLElement;
    if (!card.classList.contains('on') || !card.dataset.scene) return;
    current = JSON.parse(card.dataset.scene) as Scene;
    if (hasSequence && card.closest('.sh-sequence')) jumpTo(steps.indexOf(card));
    apply(current);
  });
  const activate = (el: HTMLElement, ms?: number, fromScroll = false) => {
    if (el.classList.contains('on')) return;
    lastMove = performance.now();
    const at = steps.indexOf(el);
    steps.forEach((s, i) => {
      s.classList.toggle('on', i === at);
      s.classList.toggle('past', i < at);
      const guide = s.querySelector<HTMLElement>('.bp-guide')!;
      guide.inert = i !== at;
      if (i === at) {
        const chosen = guide.querySelector<HTMLElement>('[aria-pressed="true"]');
        if (chosen && shown !== 'shanhuadian') guide.scrollLeft = chosen.offsetLeft + (chosen.offsetWidth - guide.clientWidth) / 2;
      }
    });
    // 讲的那座殿没有做模型：画面换成实拍照片，模型先隐去
    for (const f of shots) {
      const here = f.dataset.file === el.dataset.shot;
      f.classList.toggle('on', here);
      f.inert = !here;
      if (!here) continue;
      const [x, y, zoom] = (el.dataset.zoom ?? '0.5,0.5,1').split(',').map(Number);
      f.style.setProperty('--at', `${x * 100}% ${y * 100}%`);
      f.style.setProperty('--zoom', String(zoom));
    }
    stage.classList.toggle('has-shot', !!el.dataset.shot);
    const sc = JSON.parse(el.dataset.scene!) as Scene;
    // 模型里看不到的那几条：模型复原成整座、不高亮，视角不动
    current = Object.keys(sc).length ? sc : { model: shown };
    // 一口气滚过好几条时只摆最后停下的那条，镜头不跟着乱跳
    clearTimeout(settle);
    // 同一画布跨卡时由本帧的 jc-flow 一次摆好机位。先发整卡终点会让中途出现一帧跳切。
    if (fromScroll && (hallSequence || detailSequence)) {
      seeking = true;
      // 华严寺换殿还要切换可操作的画框、殿名与加载状态。
      if (huayan && current.model !== shown) apply(current, true, el, ms);
    }
    else if (fromScroll) {
      // 唐殿和木塔只切换讲解、引线及选择状态，机位与显隐由同一帧的滚动位置给出。
      seeking = true;
      apply(current, false, el, ms, true);
    }
    else if (huayan || hasSequence || follow) apply(current, false, el, ms);
    else settle = window.setTimeout(() => apply(current), ready.has(shown) ? 90 : 0);
  };

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const id = [...iframes].find(([, f]) => f.contentWindow === e.source)?.[0];
    if (!id) return;
    const d = e.data as { type: string; precision?: string; name?: string | null; layer?: string | null };
    if (huayan && d.type === 'hall-painted') {
      const ticket = e.data.handoff;
      if (ticket !== handoff) return;
      if (crossing) {
        crossing.delete(id);
        revealHalls();
        return;
      }
      if (id !== shown) return;
      stage.dataset.hall = id;
      // 等遮罩完全经过构件，才显示新标注。反向切换会取消上一次过渡。
      const wipe = frames.get('bojia')!.getAnimations();
      void Promise.allSettled(wipe.map(a => a.finished)).then(() => {
        if (id === shown && ticket === handoff) send(id, { cmd: 'study-covered', on: false });
      });
    } else if (d.type === 'model-ready') {
      ready.add(id);
      shownUp(id);
      if (d.precision) precision.set(id, `精度：${d.precision}`);
      // 慢加载时直接进入当前交接进度，不先显示整座新殿再退回分界线。
      if (huayan) prepareCrossing();
      if (id === shown) {
        apply(current, true);
        if (huayan && !saveData) whenStill(() => {
          const r = box.getBoundingClientRect();
          if (r.top < innerHeight && r.bottom > 0) load(id === 'bojia' ? 'huayandian' : 'bojia');
        });
        if (follow) onScroll();
      } else if (huayan) {
        if (!crossing) prepareHall(id, boundary(id));
        if (follow) onScroll();
      }
    } else if (d.type === 'model-failed') {
      shownUp(id);
      // 一开始就打不开 3D：不留一整屏空的，收回成一条条文字，上面一块说明。画到一半断掉的不收，还能重新读入
      if (huayan && id === shown) delete stage.dataset.hall;
      if (!ready.size) {
        box.classList.add('no-model');
        if (id === 'shanhuadian') frames.get(id)!.inert = false;
      }
    } else if (d.type === 'model-part' && id === shown) {
      cap.textContent = d.name ? `正在讲：${d.name}（${d.layer}层）` : '';
    }
  });

  // 读到哪一条：离阅读线最近的那张卡片。桌面的线在屏幕正中，手机、窄窗在下面那条卡片区的正中；
  // 滚得再快、停在两张之间，也总有一张亮着
  const readLine = () => (inset.bottom ? stage.getBoundingClientRect().bottom - lane.offsetHeight / 2 : innerHeight / 2);
  const pace = guidePace();
  let measuredWidth = innerWidth, measuredHeight = stage.clientHeight;
  let pinnedStep: HTMLElement | undefined;
  function segmentAt(progress: number, topic?: string) {
    const at = Math.round(progress);
    const dir = Math.sign(progress - at);
    const rest = .09;
    const u = Math.min(.5, Math.max(0, (Math.abs(progress - at) - rest) / (1 - 2 * rest)));
    // 稷王庙两朵铺作之间的中间机位已经分段缓动，保留输入的线性进度。
    const glide = shown === 'jiwang' && ((topic === 'brackets' && progress > 1) || (topic === 'ends' && progress < 1));
    const weight = glide ? u : u * u * (3 - 2 * u);
    return { at, next: at + dir, weight, position: at + dir * weight };
  }
  function detailSegment(parts: { id: string }[], progress: number, topic?: string) {
    const { at, next, weight, position } = segmentAt(progress, topic);
    return { from: parts[at].id, to: parts[next].id, weight, position };
  }
  const pick = () => {
    const timing = still ? undefined : pace.read();
    const view = box.getBoundingClientRect();
    pinnedStep = undefined;
    if (view.bottom < 0 || view.top > innerHeight) return;
    if (timing) lastMove = performance.now();
    const line = readLine();
    let best = steps[0];
    let least = Infinity;
    const rects: DOMRect[] = [];
    const sequential = hasSequence && !box.classList.contains('no-model');
    for (const s of steps) {
      const r = sequential ? sequenceBounds(s) : s.getBoundingClientRect();
      rects.push(r);
      const away = Math.max(r.top - line, line - r.bottom, 0);
      if (away < least) [least, best] = [away, s];
    }
    // 同殿各节共用一条可逆轨迹。越过子项分界只换讲解，不另起定时动画。
    const scrubHall = follow && (hallSequence || detailSequence);
    // 善化寺的卡片已按最长讲解留高。先一次读完吸顶后的实际位置，再切换正文和图层；
    // 否则快速越过数个子项时，淡出和避让会各强制整座舞台重新排版一次。
    const shScroll = sequential && shown === 'shanhuadian' && !still;
    const cardRects = shScroll ? steps.map(s => s.getBoundingClientRect()) : undefined;
    const linkRect = shScroll && inset.bottom ? links.getBoundingClientRect() : undefined;
    const previous = best.dataset.focus;
    let progress: number | undefined;
    if (sequential && best) {
      progress = readSequence(best, line);
      if (beams && best.classList.contains('nc-beams') && previous !== best.dataset.focus && best.classList.contains('on')) {
        current = JSON.parse(best.dataset.scene!);
        apply(current, false, best, timing?.move, follow);
        if (follow) seeking = true;
      }
      if (!scrubHall && (hallSequence || detailSequence) && previous !== best.dataset.focus && best.classList.contains('on')) apply(current, false, best, timing?.move);
    }
    const parts = topics[steps.indexOf(best) - 1]?.details;
    const segment = parts && progress !== undefined && !beams && !towerSequence ? detailSegment(parts, progress, best.dataset.jc) : undefined;
    if (cardRects) {
      fadeCards(steps, cardRects, line, !!inset.bottom);
      const last = blend;
      blend = betweenCards(steps, rects, best, line);
      if (blend) {
        const at = steps.indexOf(blend.neighbor);
        readSequence(blend.neighbor, line, rects[at], cardRects[at]);
      }
      const scrub = !blend && segment?.weight ? segment : undefined;
      if (blend || last || scrub || detailProgress !== undefined || previous !== best.dataset.focus || !best.classList.contains('on')) {
        stage.dispatchEvent(new CustomEvent('sh-progress', { detail: { blend, timing, scrub, scrolling: true } }));
      }
      detailProgress = scrub?.position;
    }
    const adjacent = follow && best && !box.classList.contains('no-model') ? betweenCards(steps, rects, best, line) : undefined;
    // 快速从入场越过首卡时，不能再由入场终点覆盖已经开始的跨卡镜头。
    if (best === steps[0]) best.toggleAttribute('data-leaving', !!adjacent);
    if (huayan && follow && best) {
      if (!best.classList.contains('on') || adjacent) stage.classList.add('hy-scrubbing');
      if (adjacent && scenes[steps.indexOf(best)].model !== scenes[steps.indexOf(adjacent.neighbor)].model) {
        lowerProgress = best.dataset.station === 'lean' ? 1 - adjacent.weight : adjacent.weight;
        prepareCrossing();
      } else leaveHalls();
    }
    if (best) activate(best, timing?.move, follow && !box.classList.contains('no-model'));
    if (crossing) revealHalls();
    // 避让属于布局。开启减少动效时也要避开进入画面的卡片。
    const visibleRects = cardRects ?? (hasSequence ? steps.map(s => s.getBoundingClientRect()) : rects);
    if (inset.bottom && !box.classList.contains('no-model')) {
      const rect = linkRect ?? links.getBoundingClientRect();
      const covering = visibleRects.some(r => r.top < rect.bottom + 6 && r.bottom > rect.top && r.right > rect.left);
      links.classList.toggle('jc-covered', covering);
    } else links.classList.remove('jc-covered');
    if (follow && best && !box.classList.contains('no-model')) {
      fadeCards(steps, visibleRects, line, !!inset.bottom);
      if (hasSequence && adjacent) readSequence(adjacent.neighbor, line);
      if (scrubHall) {
        // 读到子项时让镜头停稳。两个子项交界处用相同的半程姿态，倒退也按原路走。
        if (segment && !adjacent && ready.has(shown)) {
          const { from, to, weight, position } = segment;
          if (seeking || previous !== best.dataset.focus || (position !== detailProgress && (weight || (detailProgress !== undefined && !Number.isInteger(detailProgress))))) {
            send(shown, {cmd: 'jc-flow', mode: from, next: to, weight, seat: best.dataset.seat, rows: best.dataset.rows, now: true});
          }
          detailProgress = position;
          seeking = false;
        } else detailProgress = undefined;
      }
      // 两座唐殿的逐跳、梁架和木塔的三组子项都在停留区让出视角控制权。
      if ((towerSequence || jumpSequence) && progress !== undefined && !adjacent && ready.has(shown)) {
        const { at, next, weight, position } = segmentAt(progress);
        if (seeking || previous !== best.dataset.focus ||
            (position !== partProgress && (weight > 0 || partProgress !== undefined))) {
          if (towerSequence) {
            const ids = towerKeys[best.dataset.tower!];
            send(shown, { cmd: 'tower-flow', now: true, a: towerShot(best, ids[at]), b: towerShot(best, ids[next]), weight, ms: timing?.track });
          } else {
            const part = (n: number) => current.jumps ? { ...current, step: n + 1 } : { ...current, part: beamParts[n] };
            send(shown, { cmd: 'fg-flow', a: part(at), b: part(next), weight });
          }
        }
        partProgress = position;
        seeking = false;
      } else partProgress = undefined;
      const i = steps.indexOf(best);
      if ((adjacent || seeking) && ready.has(shown)) {
        const j = adjacent ? steps.indexOf(adjacent.neighbor) : i;
        const track = { weight: adjacent?.weight ?? 0, ms: timing?.track };
        if (huayan && scenes[i].model !== scenes[j].model) {
          if (!saveData) load(scenes[j].model!);
        } else if (huayan || hallSequence || shown === 'shengmudian') {
          const mode = shown === 'shengmudian' ? (s: HTMLElement) => s.dataset.focus ?? '' : hallModeOf;
          // 柱头退回前檐、出跳退回檐下时已有两段缓动，避免中间机位停得过久。
          if (huayan && adjacent && ['height', 'brackets'].includes(steps[Math.min(i, j)].dataset.station!))
            track.weight = adjacent.linear;
          send(shown, { cmd: 'jc-flow', mode: mode(best), next: mode(steps[j]), ...track,
            seat: best.dataset.seat, rows: best.dataset.rows, now: true });
        } else if (shown === 'muta') send(shown, { cmd: 'tower-flow', now: true, a: towerShot(best), b: towerShot(steps[j]), ...track });
        else {
          const shot = (n: number) => scenes[n].jumps ? { ...scenes[n], step: Number(steps[n].dataset.focus) } : scenes[n];
          send(shown, { cmd: 'fg-flow', a: shot(i), b: shot(j), ...track });
        }
        seeking = !!adjacent;
      }
    }
    if (view.top <= 45 && view.bottom >= innerHeight - 1 && !box.classList.contains('no-model')) {
      pinnedStep = best;
    }
  };
  let frame = 0;
  const onScroll = () => (frame ||= requestAnimationFrame(() => ((frame = 0), pick())));
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => {
    const changed = layout();
    // 侧栏宽度和短屏高度都会影响卡片排版。用舞台高度，忽略手机地址栏的伸缩。
    if ((innerWidth !== measuredWidth || stage.clientHeight !== measuredHeight) && pinnedStep?.classList.contains('on')) {
      const line = inset.bottom ? innerHeight - lane.offsetHeight / 2 : innerHeight / 2;
      scrollBy({ top: sequenceCenter(pinnedStep) - line, behavior: 'instant' });
    }
    pace.reset();
    measuredWidth = innerWidth;
    measuredHeight = stage.clientHeight;
    if (changed && crossing) leaveHalls();
    if (changed) partProgress = undefined;
    if (changed || shown === 'muta') apply(current, true);
    onScroll();
  });
  /** 点了、用键盘走到别的卡片：把它滚到阅读线上 */
  const goto = (s: HTMLElement) => {
    if (s.classList.contains('on')) return;
    scrollBy({ top: sequenceCenter(s) - readLine(), behavior: still ? 'auto' : 'smooth' });
  };
  // 也能从页首释义直达讲解，此时舞台还没贴顶，按贴顶后的阅读线定位。
  const jumpTo = (index: number, focus = false) => {
    const dest = steps[index];
    if (huayan) {
      stage.classList.remove('hy-scrubbing');
      leaveHalls();
    }
    partProgress = undefined;
    const resetLayers = shown === 'shanhuadian' && (blend || detailProgress !== undefined);
    detailProgress = undefined;
    if (shown === 'nanchan' && !still && !dest.classList.contains('on')) {
      const old = steps.find(s => s.classList.contains('on'));
      if ((old?.matches('.fg-jumps') && dest.matches('.nc-beams')) || (old?.matches('.nc-beams') && dest.matches('.fg-jumps'))) {
        send(shown, { cmd: 'nc-direct' });
      }
    }
    if (follow && seeking) {
      seeking = false;
      if (beams || shown === 'foguang') send(shown, { cmd: 'fg-release' });
      if ((towerSequence || beams || shown === 'foguang') && dest.classList.contains('on')) apply(current, false, dest);
    }
    if (resetLayers) {
      blend = undefined;
      stage.dispatchEvent(new Event('sh-progress'));
    }
    if (box.closest('.fg-reading')) {
      if (pairOnly(dest)) deferredHall = !iframes.has(shown);
      else load(huayan ? JSON.parse(dest.dataset.scene!).model : shown);
    }
    if (box.classList.contains('no-model')) {
      dest.scrollIntoView({ block: 'center' });
    } else {
      const line = inset.bottom ? innerHeight - lane.offsetHeight / 2 : innerHeight / 2;
      scrollBy({ top: sequenceCenter(dest) - line, behavior: 'instant' });
      pace.reset();
      if (follow || hasSequence) {
        dest.style.removeProperty('--leaving');
        dest.classList.remove('sh-passed');
      }
      activate(dest);
    }
    if (focus) dest.focus({ preventScroll: true });
  };
  for (const s of steps) {
    s.addEventListener('click', (e) => {
      const target = e.target as Element;
      const jump = target.closest<HTMLButtonElement>('[data-step]');
      if (jump) {
        const index = Number(jump.dataset.step);
        jumpTo(index);
        if (e.detail === 0) steps[index].querySelector<HTMLButtonElement>('.bp-guide [aria-pressed="true"]')?.focus({ preventScroll: true });
      } else if (target.closest('.bp-guide-head button, .sh-sequence .jc-bar button')) {
        // 点了还没轮到的那张的“对照实拍”“分享讲解”：弹窗底下先换到这一张，回模型时对得上
        if (!s.classList.contains('on')) jumpTo(steps.indexOf(s));
      } else if (!target.closest('button, a, .cite-ref, .cite-card')) goto(s);
    });
    s.addEventListener('focus', () => s.matches(':focus-visible') && goto(s));
  }
  if (steps[0]) activate(steps[0]);

  // 快滚到这一节时读入第一个模型；省流量模式下等读者点
  if (!saveData) {
    // 分享直达时让建模和字体并行。等字体稳定再定位卡片，避免滚错位置。
    const guide = new URLSearchParams(location.search).get('guide');
    const target = topics.findIndex(t => t.guideId === guide);
    if (target >= 0 && !(shown === 'shanhuadian' && guide === 'compare')) {
      load(huayan ? JSON.parse(steps[target + 1].dataset.scene!).model : shown);
    }
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        near.disconnect();
        if (pairOnly(steps.find(s => s.classList.contains('on')))) deferredHall = !iframes.has(shown);
        else load(shown);
      },
      { rootMargin: `${Math.max(600, Math.min(1400, Math.round(innerHeight * 1.6)))}px 0px` },
    );
    near.observe(box);
  }
  return jumpTo;
}

/**
 * 页尾落款（2026-12-19 作者看过样片定下）：正文末尾加印章、一句项目名，
 * 再按建议路线（data/routes.json）给上一站、下一站，只连有建筑页的站；四条路线首尾相接成一圈。
 * 建筑页目录和路线到这里才按需读入，不压在首屏要下载的脚本里。
 */
/** 建议路线上的上一站、下一站：四条路线首尾相接成一圈，只留有建筑页的站 */
async function routeStops(pageId: string, unitId: string) {
  const [{ default: list }, { default: routes }] = await Promise.all([import('virtual:catalog'), import('../../data/routes.json')]);
  const byUnit = new Map(list.map((b) => [b.unitId, b]));
  const ring = routes.routes.flatMap((r) => r.stops.map((u) => ({ b: byUnit.get(u), region: r.region }))).filter((x): x is { b: (typeof list)[number]; region: string } => !!x.b);
  const i = ring.findIndex((x) => x.b.id === pageId || x.b.unitId === unitId);
  const at = (k: number) => (i < 0 ? undefined : ring[(k + ring.length) % ring.length]);
  return { byUnit, prev: at(i - 1), next: at(i + 1), route: routes.routes.find(r => r.stops.includes(unitId)) };
}

async function pageEnd(pageId: string, unitId: string) {
  const { byUnit, prev, next, route } = await routeStops(pageId, unitId);
  // “附近的国保”里有建筑页的，补一个直接打开的链接
  for (const li of root.querySelectorAll<HTMLElement>('.bp-near li')) {
    const b = byUnit.get(li.dataset.unit!);
    if (b) li.insertAdjacentHTML('beforeend', `<a class="bp-near-page" href="./building.html?id=${esc(b.id)}" aria-label="打开${esc(b.name)}的建筑页">建筑页&nbsp;→</a>`);
  }
  const main = root.querySelector('.bp-main');
  if (!main) return;
  const seal = document.querySelector('.site-header .seal')?.cloneNode(true) as SVGElement | undefined;
  const link = (x: typeof prev, dir: string) =>
    x ? `<a href="./building.html?id=${esc(x.b.id)}"><small>${dir} · ${esc(x.region)}路线</small><b>${esc(x.b.name)}</b><span>${esc(x.b.place)} · ${esc(x.b.era)}</span></a>` : '<span></span>';
  const box = document.createElement('footer');
  box.className = 'bp-end';
  box.innerHTML = `<p>观晋 · 看懂山西古建筑</p>${
    !next ? '' : `<nav class="bp-end-nav" aria-label="建议路线上的上一站、下一站">${link(prev, '← 上一站')}${link(next, '下一站 →')}</nav>`
  }<a class="bp-go" href="./buildings.html">全部建筑页&nbsp;→</a>`;
  if (seal) box.prepend(seal);
  main.append(box);
  if (route && prev && next) wireContinuation(root, box, unitId, route, [prev, next]);
}
