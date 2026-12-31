// 构建前检查 data/：每条事实必须带出处（src，指向 data/sources.json）和类型（kind）。
// 有一条不合格就退出码 1，npm run build 随之失败。
import { modelList, modelSignature } from './catalog.mjs';
import { cardSignature, ogCards } from './share-meta.mjs';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { REGIONS } from './regions.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
const sources = read('sources.json');
const units = read('units.json');
const curated = read('curated.json').units;
const boundaries = read('boundaries.json');
const rivers = read('rivers.json');
const terrain = read('terrain.json');
const photos = read('photos.json').units;
const cutouts = read('cutouts.json').units;

const KINDS = ['史料记载', '民间传说'];
const FORMS = ['庑殿', '歇山', '悬山', '硬山', '攒尖', '重檐', '塔'];
const HIGHLIGHTS = ['彩塑', '壁画', '斗拱', '琉璃'];
const TIERS = ['S', 'A', 'B'];
const errors = [];
const err = (where, msg) => errors.push(`${where}：${msg}`);

/** 一条事实：src 非空且都登记过，kind 是两种之一 */
function fact(where, f, { needKind = true } = {}) {
  if (!f || typeof f !== 'object') return err(where, '缺这条事实');
  if (!Array.isArray(f.src) || f.src.length === 0) err(where, '缺出处 src');
  else for (const s of f.src) if (!sources[s]) err(where, `出处 ${s} 没在 data/sources.json 里登记`);
  if (needKind && !KINDS.includes(f.kind)) err(where, `类型 kind 必须是 ${KINDS.join(' / ')}，现在是 ${f.kind}`);
}

for (const [id, s] of Object.entries(sources)) if (!s.title) err(`sources.${id}`, '缺 title');

const ids = new Set();
for (const u of units) {
  const w = `units ${u.id} ${u.name}`;
  if (ids.has(u.id)) err(w, 'id 重复');
  ids.add(u.id);
  if (!u.name) err(w, '缺名称');
  fact(`${w} 名录信息`, u.record);
  for (const k of ['batch', 'category', 'era', 'prefecture', 'county'])
    if (u.record?.[k] === undefined || u.record[k] === '') err(w, `名录信息缺 ${k}`);
  if (!REGIONS[u.region]) err(w, `片区 ${u.region} 不对`);
  if (u.location) {
    fact(`${w} 坐标`, u.location, { needKind: false });
    const { lat, lng } = u.location;
    if (!(lat > 34.4 && lat < 40.9 && lng > 110.1 && lng < 114.7)) err(w, `坐标 ${lat},${lng} 不在山西范围内`);
    if (!u.location.precision) err(w, '坐标缺精度标注');
  }
}

for (const [id, c] of Object.entries(curated)) {
  const w = `curated ${id}`;
  if (!ids.has(id)) err(w, '在 units.json 里找不到这个单位');
  if (c.tier && !TIERS.includes(c.tier)) err(w, `层级 ${c.tier} 不对`);
  if (c.suggested && !TIERS.includes(c.suggested)) err(w, `建议层级 ${c.suggested} 不对`);
  if (c.tier && c.suggested) err(w, '最终层级定了就不要再写建议层级');
  if (c.locationNote) {
    fact(`${w} 点位说明`, c.locationNote);
    if (!c.locationNote.text?.trim() || !c.locationNote.check?.trim()) err(w, '点位说明须写已核实的地点和待核事项');
  }
  if (c.card) {
    for (const k of ['what', 'feature', 'value']) {
      fact(`${w} 名片.${k}`, c.card[k]);
      if (!c.card[k]?.text) err(w, `名片.${k} 缺文字`);
    }
  }
  if (c.highlights) {
    fact(`${w} 看点`, c.highlights);
    for (const v of c.highlights.value ?? []) if (!HIGHLIGHTS.includes(v)) err(w, `看点 ${v} 不在 ${HIGHLIGHTS.join('、')} 里`);
  }
  const hallIds = new Set();
  for (const b of c.buildings ?? []) {
    if (hallIds.has(b.id)) err(w, `单体 id 重复：${b.id}`);
    hallIds.add(b.id);
    const wb = `${w} 单体 ${b.name}`;
    if (!b.id || !b.name) err(wb, '缺 id 或名称');
    if (b.noSketch !== undefined && b.noSketch !== true) err(wb, 'noSketch 只能写 true，不需要就删掉');
    if (b.year) {
      fact(`${wb} 年代`, b.year);
      if (!Number.isInteger(b.year.value)) err(wb, '年代 value 要写公元年份');
      if (!b.year.label) err(wb, '年代缺 label（年号写法，建筑页的年代签要用）');
    }
    if (b.form) {
      fact(`${wb} 形制`, b.form);
      for (const v of b.form.value ?? []) if (!FORMS.includes(v)) err(wb, `形制 ${v} 不在 ${FORMS.join('、')} 里`);
    }
    if (b.highlights) {
      fact(`${wb} 看点`, b.highlights);
      for (const v of b.highlights.value ?? []) if (!HIGHLIGHTS.includes(v)) err(wb, `看点 ${v} 不在 ${HIGHLIGHTS.join('、')} 里`);
    }
  }
}

// 实拍照片：授权必须允许转载，署名和原图链接不能缺，文件必须在
const LICENSES = /^(Public domain|CC0|CC BY(-SA)? \d\.\d)$/;
const PHOTO_KINDS = ['全景', '立面', '屋顶', '斗拱', '梁架', '彩塑', '壁画', '题记', '细部', '环境', '历史'];
for (const [id, list] of Object.entries(photos)) {
  const w = `photos ${id}`;
  if (!ids.has(id)) err(w, '在 units.json 里找不到这个单位');
  if (list.filter((p) => p.cover).length > 1) err(w, '封面 cover 一个单位最多标一张');
  for (const p of list) {
    if (p.cover !== undefined && p.cover !== true) err(`${w} ${p.file}`, '封面 cover 只能写 true');
    const wp = `${w} ${p.file}`;
    if (!LICENSES.test(p.license ?? '')) err(wp, `授权 ${p.license} 不在允许的范围（公有领域、CC0、CC BY、CC BY-SA）`);
    if (!p.author) err(wp, '缺作者（CC 授权要求署名）');
    // 原图页：维基共享资源的文件页，或 Flickr 的照片页（2026-12-08 作者同意放宽）；
    // 本项目作者自己拍的（作者写“本项目作者”）没有原图页，可以不写（2026-12-17）
    if (p.author === '本项目作者' && p.source === undefined) { /* 自拍，不要原图页 */ }
    else if (!/^https:\/\/(commons\.wikimedia\.org\/wiki\/File:|www\.flickr\.com\/photos\/[^/]+\/\d+\/?$)/.test(p.source ?? ''))
      err(wp, '缺原图链接（维基共享资源文件页或 Flickr 照片页）');
    if (!p.caption) err(wp, '缺说明');
    if (!PHOTO_KINDS.includes(p.kind)) err(wp, `类别 ${p.kind} 不在 ${PHOTO_KINDS.join('、')} 里`);
    // 裁切焦点：banner、mobile、card、gallery 四个可选，每个是 [x, y]，0–1
    if (p.whole !== undefined) {
      if (p.whole !== true) err(wp, 'whole 只能写 true，不用就删掉');
      if (p.w >= p.h) err(wp, 'whole 只给竖幅照片用');
      if (p.focus?.gallery) err(wp, '写了 whole 就是整张放，不用再写 focus.gallery');
    }
    if (p.focus !== undefined) {
      for (const [k, v] of Object.entries(p.focus)) {
        if (!['banner', 'mobile', 'card', 'gallery'].includes(k)) err(wp, `focus 里不认识 ${k}，只能写 banner、mobile、card、gallery`);
        else if (!Array.isArray(v) || v.length !== 2 || v.some((n) => typeof n !== 'number' || n < 0 || n > 1)) err(wp, `focus.${k} 要写 [x, y]，都在 0 到 1 之间`);
      }
    }
    for (const f of [p.file, p.file?.replace(/\.jpg$/, '-s.jpg'), p.file?.replace(/\.jpg$/, '-m.jpg')])
      if (!f || !existsSync(new URL(`../public/photos/${f}`, import.meta.url))) err(wp, `文件 public/photos/${f} 不在`);
  }
}

// 首页封面的建筑抠图只能用本单位的照片，成品文件沿用照片目录名。
for (const [id, entry] of Object.entries(cutouts)) {
  const w = `cutouts ${id}`;
  if (!ids.has(id)) err(w, '在 units.json 里找不到这个单位');
  if (!['S', 'A'].includes(curated[id]?.tier)) err(w, '单位的层级 tier 必须是 S 或 A');
  // 没有授权合用照片的，可以用本项目自己的示意渲染（render 写明来源），二者只写一个
  if (entry?.render !== undefined && entry?.photo !== undefined) err(w, 'photo 和 render 只写一个');
  if (entry?.render !== undefined && (typeof entry.render !== 'string' || !entry.render)) err(w, 'render 要写明是哪里渲染的');
  const photo = (photos[id] ?? []).find((p) => p.file === entry?.photo);
  if (entry?.render === undefined && !photo) err(w, `照片 ${entry?.photo} 不在 photos.json 这个单位下`);
  if (entry?.fill !== undefined && !(typeof entry.fill === 'number' && entry.fill > 0 && entry.fill <= 1)) err(w, 'fill 是不透明像素的占比，0 到 1 之间的数');
  if (entry?.scale !== undefined && !(typeof entry.scale === 'number' && entry.scale >= 0.5 && entry.scale <= 2)) err(w, 'scale 是另加的放大倍数，0.5 到 2 之间');
  const file = entry?.file;
  const dir = photo?.file.split('/')[0];
  if (typeof file !== 'string' || !/^cutouts\/[a-z0-9_-]+\.(webp|png)$/.test(file)) {
    err(w, 'file 必须指向 cutouts/ 下的 PNG 或 WebP 文件');
  } else {
    if (dir && file.slice(8, file.lastIndexOf('.')) !== dir) err(w, `文件名应沿用照片目录名 ${dir}`);
    if (!statSync(new URL(`../public/${file}`, import.meta.url), { throwIfNoEntry: false })?.isFile())
      err(w, `文件 public/${file} 不在`);
  }
}

// 按测绘尺寸建的模型（data/models/）：每个参数、每类构件都要写依据和出处，模型要有精度标注
const PRECISIONS = ['测绘级', '依据图纸复原', '示意'];
const BASES = ['实测', '材分推算', '修缮做法', '推测'];
// 构件多一种：自己的尺寸里实测、推测都有
const PART_BASES = [...BASES, '部分实测'];
const LAYERS = ['台基', '柱', '墙门窗', '额枋', '铺作', '梁架', '槫', '椽', '屋面'];
const UNITS = ['mm', '分', '比例'];
const modelsDir = new URL('../data/models/', import.meta.url);
// 构件名的注音：每个字有读音、有登记过的出处；读法没定的（pending）不能同时注上
const readings = read('readings.json');
for (const [c, r] of Object.entries(readings.chars)) {
  if ([...c].length !== 1 || !/^[a-zü]*[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ][a-z]*$/.test(r.py ?? '')) err(`readings ${c}`, '要一个字配一个带声调的读音 py');
  fact(`readings ${c}`, r, { needKind: false });
  if (c in readings.pending) err(`readings ${c}`, '读法还没定，不能注音');
}
for (const f of existsSync(modelsDir) ? readdirSync(modelsDir).filter((n) => n.endsWith('.json')) : []) {
  const m = read(`models/${f}`);
  const w = `models/${f}`;
  if (!PRECISIONS.includes(m.precision)) err(w, `精度标注 precision 必须是 ${PRECISIONS.join(' / ')}`);
  if (!ids.has(m.unitId)) err(w, `unitId ${m.unitId} 在 units.json 里找不到`);
  const basis = (where, x, list = BASES) => {
    fact(where, x, { needKind: false });
    if (!list.includes(x?.basis)) err(where, `依据 basis 必须是 ${list.join(' / ')}，现在是 ${x?.basis}`);
  };
  for (const [k, p] of Object.entries(m.params ?? {})) {
    const wp = `${w} 参数 ${k}`;
    basis(wp, p);
    if (p.value === undefined) err(wp, '缺 value');
    if (!UNITS.includes(p.unit)) err(wp, `单位 unit 必须是 ${UNITS.join(' / ')}`);
    if (!p.label) err(wp, '缺 label');
  }
  for (const [k, part] of Object.entries(m.parts ?? {})) {
    const wp = `${w} 构件 ${k}`;
    basis(wp, part, PART_BASES);
    // 颜色照依据上：含推测的不能标成“实测”
    const from = (part.params ?? []).map((key) => m.params?.[key]?.basis);
    if (part.basis === '实测' && from.includes('推测')) err(wp, '有的尺寸是推测，依据要写“部分实测”；全是推测的写“推测”');
    if (part.basis === '部分实测' && !from.includes('实测')) err(wp, '没有一项尺寸是实测，不能写“部分实测”');
    if (!part.name || !part.desc) err(wp, '缺名称或说明');
    if (!LAYERS.includes(part.layer)) err(wp, `层 ${part.layer} 不在 ${LAYERS.join('、')} 里`);
    for (const key of part.params ?? []) if (!m.params?.[key]) err(wp, `参数 ${key} 不在参数表里`);
  }
  // 构件的实拍照片：键是构件 key 或层名，照片要是这个单位 photos.json 里的
  const own = new Set((photos[m.unitId] ?? []).map((p) => p.file));
  for (const [k, files] of Object.entries(m.partPhotos ?? {})) {
    const wp = `${w} partPhotos.${k}`;
    if (!m.parts?.[k] && !LAYERS.includes(k)) err(wp, `${k} 既不是构件 key 也不是层名`);
    for (const f of files) if (!own.has(f)) err(wp, `照片 ${f} 不在 photos.json 这个单位（${m.unitId}）下`);
  }
}

// 建筑页（data/buildings/）：每条文字都要有类型、出处和页码位置；建筑页多一种类型“学界推断”，
// 用来标论文作者的推测和假说，和史料记载、民间传说分开
const PAGE_KINDS = [...KINDS, '学界推断'];
// 有方位图的模型（src/building/plan.ts 的 MODEL_PLAN_IDS，和那里保持一致）：建筑页写了这些模型，看点就要写 at
const PLAN_MODELS = new Set(['nanchan', 'shengmudian', 'muta']);
const buildingsDir = new URL('../data/buildings/', import.meta.url);
const photoFiles = new Set(Object.values(photos).flat().map((p) => p.file));
for (const f of existsSync(buildingsDir) ? readdirSync(buildingsDir).filter((n) => n.endsWith('.json')) : []) {
  const b = read(`buildings/${f}`);
  const w = `buildings/${f}`;
  if (!b.review?.trim()) err(w, '缺少研究者审核说明');
  if (`${b.id}.json` !== f) err(w, `id ${b.id} 要和文件名一致`);
  if (!ids.has(b.unitId)) err(w, `unitId ${b.unitId} 在 units.json 里找不到`);
  else if (!curated[b.unitId]?.buildings?.some((x) => x.id === b.buildingId)) err(w, `单体 ${b.buildingId} 在 curated.json 的这个单位下找不到`);
  if (!curated[b.unitId]?.card) err(w, '这个单位在 curated.json 里还没写名片三句话');
  if (b.model && !existsSync(new URL(`../data/models/${b.model}.json`, import.meta.url))) err(w, `模型 data/models/${b.model}.json 不在`);
  if (b.models && b.model) err(w, 'model 和 models 只写一个');
  for (const md of b.models ?? []) {
    if (!md.id || !md.title) err(w, 'models 每项要写 id 和 title');
    else if (!existsSync(new URL(`../data/models/${md.id}.json`, import.meta.url))) err(w, `模型 data/models/${md.id}.json 不在`);
  }
  if (!b.name || !b.review) err(w, '缺名称或审核状态 review');
  const item = (where, x) => {
    fact(where, x, { needKind: false });
    if (!PAGE_KINDS.includes(x?.kind)) err(where, `类型 kind 必须是 ${PAGE_KINDS.join(' / ')}，现在是 ${x?.kind}`);
    if (!x?.where) err(where, '缺出处里的位置 where（页码、卷次或表号）');
    if (!x?.text && x?.a === undefined) err(where, '缺文字');
  };
  // 到现场必看的“照片和模型对上号”：要有模型，照片在这个单位下（机位在模型页 photoPoses 里算，这里查不到）
  if (b.onsite?.match) {
    if (!b.model && !b.models?.length) err(`${w} onsite.match`, '这一页没有模型');
    for (const f of b.onsite.match.photos ?? []) if (!(photos[b.unitId] ?? []).some((p) => p.file === f)) err(`${w} onsite.match`, `照片 ${f} 不在 photos.json 这个单位下`);
    if (!b.onsite.match.photos?.length) err(`${w} onsite.match`, '缺 photos');
  }
  (b.timeline ?? []).forEach((t, i) => {
    item(`${w} 时间轴 ${i + 1}`, t);
    if (!t.date) err(`${w} 时间轴 ${i + 1}`, '缺日期');
    // event：手动指定事件类型（不写就按文字里的关键词判，判不准时写这一项；“无”就不标）
    const EVENTS = ['建造', '重建', '修缮', '考察', '保护', '毁损', '无'];
    if (t.event !== undefined && !EVENTS.includes(t.event)) err(`${w} 时间轴 ${i + 1}`, `event 只能是 ${EVENTS.join(' / ')}`);
  });
  for (const s of b.stories ?? []) {
    if (!s.title || !s.paras?.length) err(`${w} 故事`, '缺标题或段落');
    if (s.photo && !(photos[b.unitId] ?? []).some((p) => p.file === s.photo)) err(`${w} 故事「${s.title}」`, `照片 ${s.photo} 不在 photos.json 这个单位下`);
    (s.paras ?? []).forEach((p, i) => item(`${w} 故事「${s.title}」第 ${i + 1} 段`, p));
  }
  const k = b.keys ?? {};
  (k.form?.facts ?? []).forEach((x, i) => item(`${w} 认形制 ${i + 1}`, x));
  // 认形制的实拍对照：照片是这个单位的，标注点在照片范围里（标注是读图判断，不算事实，不要出处）
  if (k.form?.photo) {
    const ph = k.form.photo;
    if (!(photos[b.unitId] ?? []).some((p) => p.file === ph.file)) err(`${w} 认形制 照片`, `${ph.file} 不在 photos.json 这个单位下`);
    for (const m of ph.marks ?? [])
      if (!m.label || !(m.x >= 0 && m.x <= 1 && m.y >= 0 && m.y <= 1)) err(`${w} 认形制 标注`, `标注要有 label，x、y 是 0–1 的比例：${JSON.stringify(m)}`);
  }
  // 拆结构配的实拍、轮播先显示的那张：都要是这个单位的照片；头图线稿要和 cutouts.json 登记的一致
  const ownPhoto = (f) => (photos[b.unitId] ?? []).some((p) => p.file === f);
  for (const f of k.structure?.photos ?? []) if (!ownPhoto(f)) err(`${w} 拆结构 照片`, `${f} 不在 photos.json 这个单位下`);
  const guideIds = new Set();
  for (const [i, x] of (k.structure?.facts ?? []).entries()) {
    if ((b.model || b.models) && !x.topic?.trim()) err(`${w} 拆结构 ${i + 1}`, '缺导读短标题 topic');
    if (x.terms && (!x.scene || !Array.isArray(x.terms) || x.terms.some((v) => typeof v !== 'string' || !v.trim()))) err(`${w} 拆结构 ${i + 1}`, 'terms 需要配模型画面和非空术语');
    if (x.comparePhoto && (!x.scene || !ownPhoto(x.comparePhoto))) err(`${w} 拆结构 ${i + 1}`, 'comparePhoto 需要配模型画面及本单位实拍');
    if (x.guideId || ['foguang', 'nanchan', 'muta', 'shengmudian', 'huayansi'].includes(b.id)) {
      if (!x.guideId || !/^[a-z-]+$/.test(x.guideId) || guideIds.has(x.guideId)) err(w, '导读 guideId 缺失、重复或格式不对');
      guideIds.add(x.guideId);
    }
    if (b.id === 'huayansi') {
      const upper = ['columns', 'height', 'base'];
      const lower = ['lean', 'brackets', 'ceiling'];
      if (x.guideId !== [...upper, ...lower][i] || x.scene?.model !== (upper.includes(x.guideId) ? 'huayandian' : 'bojia'))
        err(w, '华严寺导读与上下寺分组不符');
      const modes = { columns: 'pair,inside,total', height: 'frontage,compare,tops', brackets: 'locate,first,second,both' };
      if (x.details?.map(d => d.id).join() !== modes[x.guideId] || x.details?.some(d => !d.label || !d.text))
        err(w, '华严寺导读子项与模型视角不符');
      if (['height', 'brackets'].includes(x.guideId) && (x.comparison?.items?.map(m => m.model).join() !== modes[x.guideId] || !x.comparison.items[0].at || x.comparison.items.some(m => !m.part)))
        err(w, '华严寺实拍必须有定位标注，各子项须能返回对应模型');
    }
    if (b.id === 'yonglegong' || b.id === 'jiwangmiao') {
      const modes = b.id === 'jiwangmiao'
        ? { frame: 'section,posts,beams', brackets: 'bay,post,between', ends: 'head,tip,pair', repair: 'survey,inscription,whole' }
        : { columns: 'plan,posts,aisle', diameter: 'eaves,corner,gold', brackets: 'between,arm,ang', ceiling: 'shrine,forms,tiers' };
      if (x.guideId !== Object.keys(modes)[i] || !x.details?.length || x.details.map(d => d.id).join() !== modes[x.guideId] || x.details.some(d => !d.label || !d.text))
        err(w, '导读顺序或子项与模型视角不符');
    }
    if (b.id === 'shengmudian') {
      const modes = { porch: 'depth,langfu,tongzhu', ang: 'eave,pingang,ang', columns: 'voids,short,inner' };
      if (!x.details?.length || x.details.map(d => d.id).join() !== modes[x.guideId] || x.details.some(d => !d.label || !d.text)) err(w, '圣母殿导读子项与模型视角不符');
    }
    if (x.comparison) {
      const c = x.comparison;
      const label = `${w} 对照实拍 ${x.topic}`;
      if (!x.comparePhoto || !c.name || !c.view || !c.photoView || !c.items?.length) err(label, '缺实拍、标题、视角或标注');
      for (const m of c.items ?? []) {
        item(label, m);
        if (!m.name || !m.hint || !m.model || !/^[a-z-]+$/.test(m.model) || !existsSync(new URL(`../public/study/${b.id}/${m.model}.jpg`, import.meta.url))) err(label, '缺构件名、提示或模型图');
        for (const a of (m.at === undefined && ['shengmudian', 'huayansi'].includes(b.id) ? [m.side] : [m.at, m.side])) if (!Array.isArray(a) || a.length !== 4 || !a.every(v => Number.isFinite(v) && v >= 0 && v <= 100)) err(label, '标注坐标应为四个 0–100 的百分数');
        const count = b.id === 'nanchan' ? 2 : 4;
        if (m.jump != null && (!x.scene?.jumps || !Number.isInteger(m.jump) || m.jump < 1 || m.jump > count)) err(label, `逐跳定位只能填 1–${count}`);
        if (m.definition && !x.terms?.includes(m.name)) err(label, '构件释义需要对应的术语');
      }
    }
    if (x.photo && !ownPhoto(x.photo)) err(`${w} 拆结构 ${i + 1}`, `照片 ${x.photo} 不在 photos.json 这个单位下`);
    if (x.photo && x.scene) err(`${w} 拆结构 ${i + 1}`, 'photo 和 scene 只写一个：模型里有的摆模型，没有的才放照片');
    const z = x.photoZoom;
    if (z && !(x.photo && z.length === 3 && z[0] >= 0 && z[0] <= 1 && z[1] >= 0 && z[1] <= 1 && z[2] >= 1 && z[2] <= 2)) err(`${w} 拆结构 ${i + 1}`, 'photoZoom 写成 [x, y, 倍数]，x、y 是 0–1，倍数 1–2，要有 photo');
  }
  if (['yonglegong', 'jiwangmiao'].includes(b.id) && guideIds.size !== 4) err(w, '需有四条导读');
  if (b.id === 'huayansi' && guideIds.size !== 6) err(w, '华严寺上下寺需各有三条导读');
  if (b.id === 'muta') {
    for (const id of ['levels', 'columns', 'stack', 'bracing', 'height']) if (!guideIds.has(id)) err(w, '木塔导读缺 ' + id);
    if (!k.structure?.facts?.find(x => x.guideId === 'levels')?.comparePhoto) err(w, '数九层缺对照实拍');
    for (let i = 1; i <= 9; i++) {
      if (!existsSync(new URL(`../public/study/muta/level${i}.jpg`, import.meta.url))) err(w, '缺木塔剖面图 ' + i);
    }
  }
  if ((k.structure?.photos ?? []).length > 2) err(`${w} 拆结构 照片`, '最多两张');
  for (const h of b.halls ?? []) if (!curated[b.unitId]?.buildings?.some((x) => x.id === h)) err(`${w} halls`, `${h} 不在 curated.json 这个单位的 buildings 里`);
  if (b.galleryStart && !ownPhoto(b.galleryStart)) err(`${w} galleryStart`, `${b.galleryStart} 不在 photos.json 这个单位下`);
  if (b.sketch && !Object.values(cutouts).some((c) => c.render !== undefined && c.file === b.sketch)) err(`${w} sketch`, `${b.sketch} 不是 cutouts.json 里登记的示意线稿`);
  if (b.sketch && !b.sketchNote) err(`${w} sketch`, '缺 sketchNote：写明线稿照什么画、哪些是推测');
  (k.structure?.facts ?? []).forEach((x, i) => item(`${w} 拆结构 ${i + 1}`, x));
  // 拆结构的滚动讲解：scene 里的模型、视角、层、构件都要对得上
  const pageModels = b.models?.map((m) => m.id) ?? (b.model ? [b.model] : []);
  const VIEWS = ['front', 'corner', 'eave', 'inside', 'top'];
  const SCENE_KEYS = ['model', 'view', 'layer', 'part', 'explode', 'hide', 'tags', 'guides', 'cut', 'jumps'];
  // 故事的“在模型里看”也用 scene，规则一样
  for (const [ws, sc, comparison] of [
    [`${w} 拆结构导语`, k.structure?.scene],
    ...(k.structure?.facts ?? []).map((x, i) => [`${w} 拆结构 ${i + 1}`, x.scene, x.comparison]),
    ...(b.stories ?? []).map((x, i) => [`${w} 故事 ${i + 1}`, x.scene]),
  ]) {
    if (sc === undefined) continue;
    if (!pageModels.length) { err(ws, '没有模型的页不能写 scene'); continue; }
    for (const key of Object.keys(sc)) if (!SCENE_KEYS.includes(key)) err(ws, `scene 里不认识 ${key}，只能写 ${SCENE_KEYS.join('、')}`);
    const mid = sc.model ?? pageModels[0];
    if (!pageModels.includes(mid)) { err(ws, `scene.model ${mid} 不是这一页的模型`); continue; }
    const model = read(`models/${mid}.json`);
    const parts = model.parts;
    for (const m of comparison?.items ?? []) {
      if (m.part && (!Object.hasOwn(parts, m.part) || sc.hide?.includes(parts[m.part].layer))) err(ws, `对照构件 ${m.part} 不在当前模型画面中`);
    }
    if (sc.view !== undefined && !VIEWS.includes(sc.view)) err(ws, `scene.view 只能是 ${VIEWS.join(' / ')}`);
    if (sc.layer !== undefined && !LAYERS.includes(sc.layer)) err(ws, `scene.layer ${sc.layer} 不在 ${LAYERS.join('、')} 里`);
    if (sc.part !== undefined && !parts[sc.part]) err(ws, `scene.part ${sc.part} 不在 models/${mid}.json 的构件里`);
    if (sc.part !== undefined && sc.layer !== undefined) err(ws, 'scene 的 layer 和 part 只写一个');
    if (sc.explode !== undefined && !(typeof sc.explode === 'number' && sc.explode >= 0 && sc.explode <= 1)) err(ws, 'scene.explode 是 0 到 1 的数');
    for (const l of sc.hide ?? []) if (!LAYERS.includes(l)) err(ws, `scene.hide 里的 ${l} 不在 ${LAYERS.join('、')} 里`);
    if (sc.part && sc.hide?.includes(parts[sc.part]?.layer)) err(ws, `scene 高亮的 ${sc.part} 所在的${parts[sc.part].layer}层被藏起来了`);
    if (sc.layer && sc.hide?.includes(sc.layer)) err(ws, `scene 高亮的${sc.layer}层被藏起来了`);
    // tags：挑代表构件拉引线写名字，构件要在参数表里、所在的层没被藏起来；col 是模型里柱子的编号（参数表 colTop 里有就核对）
    if (sc.tags !== undefined && !Array.isArray(sc.tags)) err(ws, 'scene.tags 是数组');
    for (const t of Array.isArray(sc.tags) ? sc.tags : []) {
      if (!parts[t?.part]) { err(ws, `scene.tags 里的 ${t?.part} 不在 models/${mid}.json 的构件里`); continue; }
      if (sc.hide?.includes(parts[t.part].layer)) err(ws, `scene.tags 标的 ${t.part} 所在的${parts[t.part].layer}层被藏起来了`);
      const cols = model?.params?.colTop?.value;
      if (t.col !== undefined && cols && typeof cols === 'object' && !(t.col in cols)) err(ws, `scene.tags 的 col ${t.col} 不在 models/${mid}.json 的 colTop 里`);
    }
    // jumps：斗拱逐跳点亮，模型参数表要登记 jumpSeq（模型里给构件标了跳号），铺作层不能藏，也不和 layer、part 同写
    if (sc.jumps !== undefined) {
      if (sc.jumps !== true) err(ws, 'scene.jumps 只能写 true');
      if (!model.jumpSeq) err(ws, `models/${mid}.json 没有登记 jumpSeq，这个模型不能逐跳点亮`);
      if (sc.hide?.includes('铺作')) err(ws, 'scene.jumps 要看铺作，铺作层不能藏');
      if (sc.layer !== undefined || sc.part !== undefined) err(ws, 'scene.jumps 不和 layer、part 同写');
    }
    // guides：讲解标注的名字要在参数表的 guides 里登记过（画法在模型页的 main.ts 里）
    if (sc.guides !== undefined && !Array.isArray(sc.guides)) err(ws, 'scene.guides 是数组');
    for (const g of Array.isArray(sc.guides) ? sc.guides : []) if (!model.guides?.[g]) err(ws, `scene.guides 里的 ${g} 没在 models/${mid}.json 的 guides 里登记`);
    // cut：剖开看，写了就不写 view（镜头由剖切摆）
    if (sc.cut !== undefined) {
      if (!['x', 'z', 'y'].includes(sc.cut?.axis) || !(typeof sc.cut?.k === 'number' && sc.cut.k >= 0 && sc.cut.k <= 1)) err(ws, 'scene.cut 写成 { axis: x / z / y, k: 0–1 }');
      if (sc.cut?.tilt !== undefined && !(sc.cut.axis === 'y' && typeof sc.cut.tilt === 'number' && sc.cut.tilt > 0 && sc.cut.tilt <= 75)) err(ws, 'scene.cut.tilt 只给平剖（axis: y），写 0–75 的度数');
      if (sc.view !== undefined) err(ws, 'scene 写了 cut 就不写 view，镜头由剖切摆到正对剖面处');
    }
  }
  // 没有模型时方位图按实测柱网画：尺寸要带出处，门窗要和开间对上
  for (const [i, pl] of [...(b.plan ? [b.plan] : []), ...(b.plans ?? [])].entries()) {
    const wp = `${w} 平面 ${i + 1}`;
    fact(wp, pl, { needKind: false });
    if (!PAGE_KINDS.includes(pl.kind)) err(wp, `类型 kind 不对：${pl.kind}`);
    if (!pl.where) err(wp, '缺出处里的位置 where');
    if (b.plans && !pl.title) err(wp, '缺标题 title');
    const pt = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number');
    // 城池平面（城墙页）：写城墙线 outline，不写柱网
    if (pl.outline) {
      if (!Array.isArray(pl.outline) || pl.outline.length < 3 || !pl.outline.every(pt)) err(wp, '城墙线 outline 要写成 [x, z] 米数点列（至少 3 点）');
      if (pl.gates && !pl.gates.every(pt)) err(wp, '城门 gates 要写成 [x, z]');
      for (const t of pl.texts ?? []) if (!pt(t.at) || !t.text) err(wp, '图上的字 texts 每条要有 at 和 text');
      continue;
    }
    const nums = (a) => Array.isArray(a) && a.length > 0 && a.every((v) => typeof v === 'number' && v > 0);
    if (!nums(pl.bays) || !nums(pl.depths)) err(wp, '开间 bays、进深 depths 要写成米数数组');
    if (!['S', 'W', 'N', 'E'].includes(pl.facing)) err(wp, '朝向 facing 要写 S / W / N / E');
    if (pl.front?.length !== pl.bays?.length) err(wp, '前檐门窗 front 要和开间一一对应');
    for (const t of pl.texts ?? []) if (!pt(t?.at) || !t.text) err(wp, '图上的字 texts 每条要写成 { at: [x, z], text }');
    if (pl.innerAt && !pl.innerAt.every(pt)) err(wp, '内柱 innerAt 要写成 [x, z]');
    if (pl.boxes && !pl.boxes.every((q) => Array.isArray(q) && q.length === 4 && q.every((v) => typeof v === 'number'))) err(wp, '佛坛等 boxes 要写成 [x0, z0, x1, z1]');
    for (const k of pl.front ?? []) if (!['门', '窗', '墙', '空'].includes(k)) err(wp, `前檐 front 每间只能写 门 / 窗 / 墙 / 空，现在有 ${k}`);
    if (pl.sideWall !== undefined && !(pl.sideWall > 0 && pl.sideWall <= 1)) err(wp, '山墙 sideWall 要写 0 到 1 之间的比例');
  }
  if (k.grade) {
    item(`${w} 读等级 规则`, k.grade.rule);
    // withModel：对比的那座也有模型时写它的模型 id，读等级上画两座的同比例剪影；本页自己也要有模型
    if (k.grade.withModel !== undefined) {
      if (!existsSync(new URL(`../data/models/${k.grade.withModel}.json`, import.meta.url))) err(`${w} 读等级`, `withModel 的参数表 data/models/${k.grade.withModel}.json 不在`);
      if (!b.model && !b.models?.length) err(`${w} 读等级`, '写了 withModel，本页自己也要有模型');
    }
    for (const r of k.grade.rows ?? []) {
      if (!r.label || r.a === undefined || r.b === undefined) err(`${w} 读等级`, '每行要有 label、a、b');
      fact(`${w} 读等级「${r.label}」`, r, { needKind: false });
      if (!PAGE_KINDS.includes(r.kind)) err(`${w} 读等级「${r.label}」`, `类型 kind 不对：${r.kind}`);
    }
  }
  const ns = new Set();
  for (const o of b.onsite?.items ?? []) {
    const wo = `${w} 现场看点 ${o.n} ${o.title}`;
    item(wo, o);
    if (ns.has(o.n)) err(wo, '编号重复');
    ns.add(o.n);
    // 没有方位图的（没模型也没实测平面）不用写方位
    if (o.hall !== undefined && !b.plans?.[o.hall]) err(wo, `hall ${o.hall} 没有对应的平面`);
    if ((PLAN_MODELS.has(b.model) || b.plan || b.plans || o.at) && !o.far && (!Array.isArray(o.at) || o.at.length !== 2)) err(wo, '方位 at 要写 [x, z]（米，x 向东、z 向南）');
    if (o.photo && !photoFiles.has(o.photo)) err(wo, `照片 ${o.photo} 不在 data/photos.json 里`);
    // 只显示照片的一截（同一张照片讲两处时）：竖幅照片按 [x, y] 裁成横的
    if (o.photoPart !== undefined) {
      const ph = Object.values(photos).flat().find((p) => p.file === o.photo);
      if (!Array.isArray(o.photoPart) || o.photoPart.length !== 2 || o.photoPart.some((v) => !(v >= 0 && v <= 1))) err(wo, 'photoPart 要写 [x, y]，0 到 1');
      if (!ph || ph.w >= ph.h) err(wo, 'photoPart 只给竖幅照片用');
    }
    // 外站照片：版权不在本项目，只链到原网页，不放图
    for (const l of o.links ?? [])
      if (!l.label || !/^https:\/\//.test(l.url ?? '')) err(wo, '外站照片链接 links 每条要有 label 和 https 网址');
  }
  if (b.practical?.address) item(`${w} 地址`, b.practical.address);
}

// 古建入门（data/intro.json）：每条文字带类型、出处、位置；嵌入的模型构件要在参数表里
{
  const w = 'intro.json';
  const it = read('intro.json');
  const nanchanParts = read('models/nanchan.json').parts;
  const foguangParts = read('models/foguang.json').parts;
  const item = (where, x) => {
    fact(where, x, { needKind: false });
    if (!PAGE_KINDS.includes(x?.kind)) err(where, `类型 kind 必须是 ${PAGE_KINDS.join(' / ')}，现在是 ${x?.kind}`);
    if (!x?.where) err(where, '缺出处里的位置 where');
  };
  if (!it.review) err(w, '缺审核状态 review');
  for (const s of it.form?.shapes ?? []) if (!FORMS.includes(s.form)) err(`${w} 认形制`, `形制 ${s.form} 不在 ${FORMS.join('、')} 里`);
  for (const image of ['bays', ...it.form.shapes.map((s) => s.form)]) {
    if (!existsSync(new URL(`../public/terms/${image}.webp`, import.meta.url))) err(w, `缺释义插图 ${image}，运行 node scripts/term-figures.mjs`);
  }
  item(`${w} 认形制 名称出处`, it.form?.shapesSrc);
  for (const d of it.form.dimensions) item(`${w} 认形制 ${d.term}`, d);
  (it.form?.era?.facts ?? []).forEach((x, i) => item(`${w} 认形制 时代 ${i + 1}`, x));
  item(`${w} 读等级 材`, it.grade?.rule);
  item(`${w} 读等级 八等材`, it.grade?.tiers);
  item(`${w} 读等级 斗拱`, it.grade.dougong);
  item(`${w} 读等级 铺作`, it.grade?.puzuo);
  for (const [part] of it.grade?.count?.parts ?? []) if (!foguangParts[part]) err(`${w} 数出跳`, `佛光寺参数表里没有构件 ${part}`);
  for (const [layer, part] of it.structure?.layers ?? []) {
    if (!nanchanParts[part]) err(`${w} 拆结构`, `南禅寺参数表里没有构件 ${part}`);
    else if (nanchanParts[part].layer !== layer) err(`${w} 拆结构`, `${part} 在 ${nanchanParts[part].layer} 层，不在 ${layer} 层`);
  }
  for (const g of it.structure?.terms?.groups ?? []) {
    item(`${w} 常见名词 ${g.title}`, g);
    for (const x of g.items ?? []) if (x.length !== 2 || !x[0] || !x[1]) err(`${w} 常见名词 ${g.title}`, `每条要写 [名词, 解释]：${JSON.stringify(x)}`);
  }
  item(`${w} 试一试`, it.tryit);
}

// 建议路线（data/routes.json）：本项目建议，不是事实，不要出处；只核对每站都是已整理的单位、在这个片区里、不重复
const routes = read('routes.json').routes;
const routeRegions = new Set();
for (const [i, r] of routes.entries()) {
  const w = `routes[${i}]`;
  if (!REGIONS[r.region]) err(w, `片区 ${r.region} 不对`);
  if (routeRegions.has(r.region)) err(w, `片区 ${r.region} 已经有一条路线`);
  routeRegions.add(r.region);
  if (!r.title || !r.reason) err(w, '缺 title 或 reason');
  if (!Array.isArray(r.stops) || r.stops.length < 2) err(w, '至少要两站');
  if (new Set(r.stops).size !== r.stops.length) err(w, '有重复的站');
  for (const id of r.stops ?? []) {
    const u = units.find((x) => x.id === id);
    if (!u) err(w, `单位 ${id} 在 units.json 里找不到`);
    else {
      if (u.region !== r.region) err(w, `${u.name} 在${u.region}，不在${r.region}`);
      if (!u.location) err(w, `${u.name} 没有坐标，算不出距离`);
    }
    if (!curated[id]?.card) err(w, `单位 ${id} 还没有名片`);
  }
}

fact('boundaries', boundaries, { needKind: false });
fact('rivers', rivers, { needKind: false });
fact('terrain', terrain, { needKind: false });
for (const [where, d] of [['boundaries', boundaries], ['rivers', rivers], ['terrain', terrain]]) {
  if (!d.precision) err(where, '缺精度标注');
}

// 坐标落在名录所写地级市之外的，只提醒、不算失败（跨界的单位和省界上的点会这样）
const inside = ([x, y], ring) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const warnings = [];
for (const u of units) {
  if (!u.location) continue;
  const p = [u.location.lng, u.location.lat];
  const city = Object.entries(boundaries.cities).find(([, c]) => c.rings.some((r) => inside(p, r)))?.[0];
  if (city !== u.record.prefecture.split('、')[0]) warnings.push(`${u.name}：名录写${u.record.prefecture}，坐标落在${city ?? '省界外'}`);
}

// 根目录的项目说明每次会话都整份读进去；Codex 默认只读前 32 KiB，超过的尾部会被悄悄截掉。
// 细节写进 docs/agents/ 的分册（见 AGENTS.md 第 7 节）
{
  const size = statSync(new URL('../AGENTS.md', import.meta.url)).size;
  if (size > 32 * 1024) err('AGENTS.md', `${size} 字节，超过 32 KiB：细节挪进 docs/agents/ 的分册`);
  else if (size > 28 * 1024) warnings.push(`AGENTS.md 已 ${size} 字节，快到 32 KiB 上限了：新内容写进 docs/agents/ 的分册`);
}

// 转发配图（npm run og）：缺了不行，内容变了提醒重画
{
  const drawn = JSON.parse(readFileSync(new URL('../data/og.json', import.meta.url), 'utf8'));
  for (const c of ogCards()) {
    if (!existsSync(new URL(`../public/og/${c.id}.jpg`, import.meta.url))) err(`public/og/${c.id}.jpg`, `缺转发配图：npm run og -- ${c.id}`);
    else if (drawn[c.id] !== cardSignature(c)) warnings.push(`${c.name} 的转发配图旧了（名字、年代、封面照片或署名变过）：npm run og -- ${c.id}`);
  }
}

// 模型总页的剪影（npm run shapes）：缺了不行，参数表的数值变过提醒重照
{
  const shapes = read('model-shapes.json');
  for (const { id, name } of modelList()) {
    if (!shapes[id] || !existsSync(new URL(`../public/shapes/${id}.webp`, import.meta.url))) err(`public/shapes/${id}.webp`, '缺模型总页的剪影：npm run shapes');
    else if (shapes[id].sig !== modelSignature(id)) warnings.push(`${name} 的剪影可能旧了（参数表的数值变过）：npm run shapes`);
  }
}

if (errors.length) {
  console.error(`data/ 检查没通过，共 ${errors.length} 处：`);
  for (const e of errors.slice(0, 50)) console.error('  ' + e);
  process.exit(1);
}
for (const w of warnings) console.warn('  提醒 ' + w);
const located = units.filter((u) => u.location).length;
console.log(`data/ 检查通过：${units.length} 条名录（${located} 条有坐标），${Object.keys(curated).length} 处有人工整理的内容`);
