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
  /** 取齐这座的生成程序和参数表，不建。网络失败后可重新调用，不能缓存被拒绝的 Promise */
  load: () => Promise<unknown>;
  build: () => Promise<BuiltModel>;
  /** 分段建、段与段之间让出主线程（建筑页读等级的剪影用，免得滚动时卡一下）；建出来和 build 逐位一样 */
  buildAsync: () => Promise<BuiltModel>;
}

const table = (json: () => Promise<{ default: unknown }>) => async () => (await json()).default as ModelTable;

// 四座庑殿共用生成程序，参数独立。准备阶段就一起读，某座参数慢时不会占住建模队列。
function wudian(buildingId: string, json: () => Promise<{ default: unknown }>) {
  const params = table(json);
  const load = () => Promise.all([import('../wudian/hall'), params()]);
  return {
    buildingId,
    table: params,
    load,
    async build() {
      const [{ derive, buildHall }, t] = await load();
      return buildHall(derive(t));
    },
    async buildAsync() {
      const [{ derive, buildHallAsync }, t] = await load();
      return buildHallAsync(derive(t));
    },
  };
}

export const ENTRIES: Record<ModelId, Omit<Entry, 'id'>> = {
  nanchan: { buildingId: 'dadian', table: table(() => import('../../data/models/nanchan.json')), load: () => import('../nanchan/model'), build: async () => (await import('../nanchan/model')).buildNanchan() as BuiltModel, buildAsync: async () => (await import('../nanchan/model')).buildNanchanAsync() as Promise<BuiltModel> },
  foguang: { buildingId: 'dongdadian', table: table(() => import('../../data/models/foguang.json')), load: () => import('../foguang/model'), build: async () => (await import('../foguang/model')).buildFoguang(), buildAsync: async () => (await import('../foguang/model')).buildFoguangAsync() as Promise<BuiltModel> },
  shengmudian: { buildingId: 'shengmudian', table: table(() => import('../../data/models/shengmudian.json')), load: () => import('../shengmudian/model'), build: async () => (await import('../shengmudian/model')).buildShengmudian(), buildAsync: async () => (await import('../shengmudian/model')).buildShengmudianAsync() as Promise<BuiltModel> },
  jiwang: wudian('zhengdian', () => import('../../data/models/jiwang.json')),
  bojia: { buildingId: 'bojiajiaozangdian', table: table(() => import('../../data/models/bojia.json')), load: () => import('../bojia/model'), build: async () => (await import('../bojia/model')).buildBojia(), buildAsync: async () => (await import('../bojia/model')).buildBojiaAsync() as Promise<BuiltModel> },
  muta: { buildingId: 'shijiata', table: table(() => import('../../data/models/muta.json')), load: () => import('../muta/model'), build: async () => (await import('../muta/model')).buildMuta(), buildAsync: async () => (await import('../muta/model')).buildMutaAsync() as Promise<BuiltModel> },
  shanhuadian: wudian('daxiongbaodian', () => import('../../data/models/shanhuadian.json')),
  huayandian: wudian('daxiongbaodian', () => import('../../data/models/huayandian.json')),
  sanqing: wudian('sanqingdian', () => import('../../data/models/sanqing.json')),
};
