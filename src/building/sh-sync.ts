// 两座殿共用一个后台渲染器。首次进入或更换视图时只移交画布一次，
// 之后页面只传机位，不接收、复制两张整幅的位图。
export type PairView = { roof: boolean; yaw: number; density: number };
export type PairRequest = PairView & { targets?: OffscreenCanvas[]; base?: string };
type Draw = (targets: HTMLCanvasElement[], view: PairView) => Promise<boolean>;
type Job = { targets: HTMLCanvasElement[]; view: PairView; finish: (ok: boolean) => void };
let cached: Draw | undefined;

function background(): Draw {
  const worker = new Worker(new URL('./sh-pair.worker.ts', import.meta.url), { type: 'module' });
  // 淡入淡出期间两个机位可同时挂载。快速切回时不能重复移交同一张画布。
  const mounted = new Map<boolean, HTMLCanvasElement[]>();
  let active: Job | undefined;
  let next: Job | undefined;
  let failed = false;
  function fail(error: unknown) {
    console.warn('双殿后台渲染不可用，保留模型预览', error);
    worker.terminate();
    failed = true;
    active?.finish(false);
    next?.finish(false);
    active = next = undefined;
    mounted.clear();
    cached = undefined;
  }
  const send = (job: Job) => {
    if (failed || !job.targets[0].isConnected) return job.finish(false);
    active = job;
    const request: PairRequest = { ...job.view };
    try {
      if (!mounted.size) request.base = new URL(import.meta.env.BASE_URL, document.baseURI).href;
      if (mounted.get(job.view.roof) !== job.targets) {
        request.targets = job.targets.map((c) => c.transferControlToOffscreen());
        mounted.set(job.view.roof, job.targets);
      }
      worker.postMessage(request, request.targets ?? []);
    } catch (error) {
      fail(error);
    }
  };
  worker.onerror = fail;
  worker.onmessageerror = fail;
  worker.onmessage = ({ data }) => {
    if (!data.ok) return fail(data.reason);
    if (!active) return;
    active.finish(active.targets[0].isConnected);
    active = undefined;
    if (next) {
      const job = next;
      next = undefined;
      send(job);
    }
  };
  return (targets, view) =>
    new Promise((finish) => {
      const job = { targets, view, finish };
      if (!active) return send(job);
      // 快速拖动时只保留最新角度，松手的高清帧同样遵守这一顺序。
      next?.finish(false);
      next = job;
    });
}

export function getPair(): Draw {
  if (cached) return cached;
  if (typeof Worker !== 'undefined' && typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function') {
    try {
      return (cached = background());
    } catch {
      // 不允许启动后台线程时使用页面内绘制。
    }
  }
  return (cached = async (targets, { roof, yaw, density }) => {
    const render = await (await import('./sh-pair')).pairRenderer();
    if (!targets[0].isConnected) return false;
    render(targets, roof, yaw, density);
    return true;
  });
}
