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
  build: () => Promise<BuiltModel>;
}

const wudian = (json: () => Promise<{ default: unknown }>) => async () => {
  const [{ derive, buildHall }, t] = await Promise.all([import('../wudian/hall'), json()]);
  return buildHall(derive(t.default as ModelTable));
};
const table = (json: () => Promise<{ default: unknown }>) => async () => (await json()).default as ModelTable;

export const ENTRIES: Record<ModelId, Omit<Entry, 'id'>> = {
  nanchan: { buildingId: 'dadian', table: table(() => import('../../data/models/nanchan.json')), build: async () => (await import('../nanchan/model')).buildNanchan() as BuiltModel },
  foguang: { buildingId: 'dongdadian', table: table(() => import('../../data/models/foguang.json')), build: async () => (await import('../foguang/model')).buildFoguang() },
  shengmudian: { buildingId: 'shengmudian', table: table(() => import('../../data/models/shengmudian.json')), build: async () => (await import('../shengmudian/model')).buildShengmudian() },
  jiwang: { buildingId: 'zhengdian', table: table(() => import('../../data/models/jiwang.json')), build: wudian(() => import('../../data/models/jiwang.json')) },
  bojia: { buildingId: 'bojiajiaozangdian', table: table(() => import('../../data/models/bojia.json')), build: async () => (await import('../bojia/model')).buildBojia() },
  muta: { buildingId: 'shijiata', table: table(() => import('../../data/models/muta.json')), build: async () => (await import('../muta/model')).buildMuta() },
  shanhuadian: { buildingId: 'daxiongbaodian', table: table(() => import('../../data/models/shanhuadian.json')), build: wudian(() => import('../../data/models/shanhuadian.json')) },
  huayandian: { buildingId: 'daxiongbaodian', table: table(() => import('../../data/models/huayandian.json')), build: wudian(() => import('../../data/models/huayandian.json')) },
  sanqing: { buildingId: 'sanqingdian', table: table(() => import('../../data/models/sanqing.json')), build: wudian(() => import('../../data/models/sanqing.json')) },
};
