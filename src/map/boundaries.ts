// 省界、市界（OSM 简化的示意底图）。只有地图页画底图要用，单独放，建筑页不用下载它。
import boundariesJson from '../../data/boundaries.json';

interface Rings {
  osm: string;
  rings: [number, number][][];
}
export const boundaries = boundariesJson as unknown as {
  note: string;
  province: Rings;
  cities: Record<string, Rings>;
};
