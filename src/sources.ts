// 出处全文（data/sources.json，压缩后约 50 KB）。单独一个模块：地图首页打开名片才用得到，在那里按需读入，别从 map/data.ts 里引回去。
import sourcesJson from '../data/sources.json';
import type { Source } from './map/data';

export const sources = sourcesJson as Record<string, Source>;
