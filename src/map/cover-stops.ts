import routesJson from '../../data/routes.json';

// 镜头和高清抠图预取走同一条航线，各片区倒序以保持从南往北。
export const coverStops = ['晋南', '晋中', '晋东南', '晋北'].flatMap((region) =>
  [...(routesJson.routes.find((r) => r.region === region)?.stops ?? [])].reverse(),
);
