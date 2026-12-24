// 参加同比例对比的模型：各自的生成程序和参数表（同比例对比页、建筑总目录的剪影和线稿共用）。
// 清单只在 ids.ts 一处写，这里漏写会在类型检查时报错。
import type { BuiltModel, ModelTable } from '../model/kit';
import { COMPARE_MODEL_IDS } from './ids';

export type ModelId = (typeof COMPARE_MODEL_IDS)[number];

export interface Entry {
  /** 模型名（同名的 html 是模型页） */
  id: ModelId;
  /** curated.json 里这个单位的单体 id，年代从那里取 */
  buildingId: string;
  table: () => Promise<ModelTable>;
  /** 先把生成程序取来，不建 */
  load: () => Promise<unknown>;
  build: () => Promise<BuiltModel>;
  /** 分段建、段与段之间让出主线程（建筑页读等级的剪影用，免得滚动时卡一下）；建出来和 build 逐位一样 */
  buildAsync: () => Promise<BuiltModel>;
}

const loadWudian = () => import('../wudian/hall');
const wudian = (json: () => Promise<{ default: unknown }>) => async () => {
  const [{ derive, buildHall }, t] = await Promise.all([import('../wudian/hall'), json()]);
  return buildHall(derive(t.default as ModelTable));
};
const wudianAsync = (json: () => Promise<{ default: unknown }>) => async () => {
  const [{ derive, buildHallAsync }, t] = await Promise.all([import('../wudian/hall'), json()]);
  return buildHallAsync(derive(t.default as ModelTable));
};
const table = (json: () => Promise<{ default: unknown }>) => async () => (await json()).default as ModelTable;

export const ENTRIES: Record<ModelId, Omit<Entry, 'id'>> = {
  nanchan: { buildingId: 'dadian', table: table(() => import('../../data/models/nanchan.json')), load: () => import('../nanchan/model'), build: async () => (await import('../nanchan/model')).buildNanchan() as BuiltModel, buildAsync: async () => (await import('../nanchan/model')).buildNanchanAsync() as Promise<BuiltModel> },
  foguang: { buildingId: 'dongdadian', table: table(() => import('../../data/models/foguang.json')), load: () => import('../foguang/model'), build: async () => (await import('../foguang/model')).buildFoguang(), buildAsync: async () => (await import('../foguang/model')).buildFoguangAsync() as Promise<BuiltModel> },
  shengmudian: { buildingId: 'shengmudian', table: table(() => import('../../data/models/shengmudian.json')), load: () => import('../shengmudian/model'), build: async () => (await import('../shengmudian/model')).buildShengmudian(), buildAsync: async () => (await import('../shengmudian/model')).buildShengmudianAsync() as Promise<BuiltModel> },
  jiwang: { buildingId: 'zhengdian', table: table(() => import('../../data/models/jiwang.json')), load: loadWudian, build: wudian(() => import('../../data/models/jiwang.json')), buildAsync: wudianAsync(() => import('../../data/models/jiwang.json')) },
  bojia: { buildingId: 'bojiajiaozangdian', table: table(() => import('../../data/models/bojia.json')), load: () => import('../bojia/model'), build: async () => (await import('../bojia/model')).buildBojia(), buildAsync: async () => (await import('../bojia/model')).buildBojiaAsync() as Promise<BuiltModel> },
  muta: { buildingId: 'shijiata', table: table(() => import('../../data/models/muta.json')), load: () => import('../muta/model'), build: async () => (await import('../muta/model')).buildMuta(), buildAsync: async () => (await import('../muta/model')).buildMutaAsync() as Promise<BuiltModel> },
  shanhuadian: { buildingId: 'daxiongbaodian', table: table(() => import('../../data/models/shanhuadian.json')), load: loadWudian, build: wudian(() => import('../../data/models/shanhuadian.json')), buildAsync: wudianAsync(() => import('../../data/models/shanhuadian.json')) },
  huayandian: { buildingId: 'daxiongbaodian', table: table(() => import('../../data/models/huayandian.json')), load: loadWudian, build: wudian(() => import('../../data/models/huayandian.json')), buildAsync: wudianAsync(() => import('../../data/models/huayandian.json')) },
  sanqing: { buildingId: 'sanqingdian', table: table(() => import('../../data/models/sanqing.json')), load: loadWudian, build: wudian(() => import('../../data/models/sanqing.json')), buildAsync: wudianAsync(() => import('../../data/models/sanqing.json')) },
};
