import * as THREE from 'three';
import { LAYERS, type BuiltModel } from '../model/kit';
import { createCut } from '../model/cut';
import { sectionPose } from '../model/section-pose';
import type { createStage } from '../stage';
import { XS, ZS, SIZES, col, Wo } from './params';

const V = THREE.Vector3;
const H = SIZES.platformH;
const bay = XS[3];
const base = col('A4').top + SIZES.pupai[1];
const {lerp, smoothstep} = THREE.MathUtils;
export const plan = (s: string) => ['voids','short','inner'].includes(s);
export const close = (s: string) => s === 'ang' || s === 'pingang';
export const porch = (s: string) => ['depth','langfu','tongzhu'].includes(s);

// 每一朵单独展示的铺作都留在它在正立面上的原位，近景和殿身共用坐标。
export function origin(s: string) {
  return new V(s === 'pingang' ? bay : 0, 0, ZS.A);
}
function fade(group: THREE.Group, foreground = false) {
  const mats = new Set<THREE.Material>();
  group.traverse(o => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) mats.add(m); });
  const original = [...mats].map(m => {
    const { blending, blendAlpha, blendSrc, blendDst } = m;
    return {m, restore: () => Object.assign(m,{blending,blendAlpha,blendSrc,blendDst})};
  });
  const order = group.renderOrder;
  let last = -1;
  return (alpha: number) => {
    if (last === alpha) return;
    const partial = alpha > 0 && alpha < 1;
    group.visible = alpha > 0;
    // 近景先写深度，防止正在淡出的梁架或同位置的整殿铺作把昂尾切碎。
    group.renderOrder = foreground ? -10 : partial ? 20 : order;
    if (partial || (last > 0 && last < 1)) for (const {m,restore} of original) {
      if (!partial) restore();
      else {
        m.blending = THREE.CustomBlending;
        m.blendSrc = THREE.ConstantAlphaFactor;
        m.blendDst = THREE.OneMinusConstantAlphaFactor;
        m.blendAlpha = alpha * alpha;
      }
    }
    last = alpha;
  };
}

export function jinciMotion(wrap: HTMLElement, stage: ReturnType<typeof createStage>, model: BuiltModel,
  place: (p: THREE.Vector3,t: THREE.Vector3,f: number) => void,
  detail: (kind:'col'|'bu') => THREE.Group) {
  const {camera,controls} = stage;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layers = LAYERS.map(key => fade(model.layers[key]));
  const parts = ['pingang','ang'].map(s => {
    const group = detail(s === 'pingang' ? 'col' : 'bu');
    group.position.copy(origin(s));
    group.visible = false;
    return fade(group,true);
  });
  const cut = createCut(stage,model,still,[],true);
  const bounds = new THREE.Box3().setFromObject(model.group);
  const farX = bounds.max.x + .05;
  const farY = bounds.max.y + .05;
  const low = lerp(bounds.min.y,bounds.max.y,.17);
  const limits = new V(farX,farY,-1);
  // 等查看器暂停绘制、准备预热后再挂剖切面。第一次出画就使用导读的材质。
  queueMicrotask(() => {
    cut.set('x',.5);
    cut.slice(limits);
    // 地砖紧贴台明，远处斜看时剖切背面的深度偏移会透过砖面。只画这层地砖的正面。
    for (const m of model.meshes) {
      if (m.userData.part === 'taiming' && m.userData.mat === 'floorIn') {
        m.userData.material.side = THREE.FrontSide;
      }
    }
  });
  function shot(s: string, oblique: boolean) {
    const {left,right,top,bottom} = stage.inset;
    const w = wrap.clientWidth-left-right, h = wrap.clientHeight-top-bottom;
    const compact = h < 440;
    const look = (t: THREE.Vector3, d: THREE.Vector3, width: number, height: number, fov = 28) => {
      const span = Math.max(width*h/w, height*(compact?1.09:1));
      const distance = span / (2 * Math.tan(fov*Math.PI/360));
      controls.maxDistance = Math.max(controls.maxDistance,distance*1.03);
      const p = t.clone().addScaledVector(d.normalize(),distance);
      const clips = new V(porch(s) ? 0 : farX,plan(s)?low:farY,-1);
      const weights = LAYERS.map((name,i):number => {
        if (close(s)) return 0;
        if (!s) return +['台基','柱','墙门窗'].includes(name);
        if (plan(s)) return +(i <= 1);
        if (porch(s) && (i===2 || (s !== 'depth' && i>=6))) return 0;
        return 1;
      });
      weights.push(+(s==='pingang'),+(s==='ang'));
      return {p,t,fov,clips,weights};
    };
    if (!s) return look(new V(0,H+2,0),new V(.44,1,.65),Wo*3.4,Wo*2.95,32);
    if (plan(s)) return look(new V(0,H,0), oblique?new V(.43,1,.71):new V(0,1,.045),Wo*(oblique?2.93:2.41),Wo*(oblique?2.40:2.15),16);
    if (close(s)) return look(origin(s).add(new V(0,H+base+.74,0)),oblique?new V(.86,.52,.95):new V(1,.24,.33),4.55,3.05,23);
    if (s==='eave') return look(new V(bay*.5,H+base+.45,ZS.A), oblique?new V(.72,-.33,1):new V(.25,-.35,1),6.65,4.5,36);
    const full=s==='depth';
    const t=full?new V(bay,H+4.3,(ZS.A+ZS.C)/2):new V(bay,H+6.12,ZS.B);
    return look(t,oblique?new V(1,.19,.65):new V(1,full?.06:.025,.15),full?15.6:11.85,full?13.7:8.35);
  }
  type Shot=ReturnType<typeof shot>;
  function between(a: Shot,b: Shot,k: number): Shot {
    if (k >= 1) return b;
    if (k <= 0) return a;
    const angle = (v:Shot) => new THREE.Spherical().setFromVector3(v.p.clone().sub(v.t));
    const pose = sectionPose(angle(a),angle(b),a.t,b.t,a.fov,b.fov,k);
    const clips = a.clips.clone().lerp(b.clips,k);
    return {...pose,clips,weights:a.weights.map((v,i)=>lerp(v,b.weights[i],k))};
  }
  let active: Shot | undefined;
  let flight: {a:Shot;b:Shot;start:number;duration:number;flow:boolean} | undefined;
  const home = new V();
  let tolerance=0;
  function present(frame: Shot) {
    active=frame;
    place(frame.p,frame.t,frame.fov);
    cut.slice(limits.copy(frame.clips));
    // 向柱网俯转时先让出屋面，逆向沿同一条轨迹复原。
    const toPlan = 1-smoothstep(frame.clips.y,low,farY);
    const detailWeight = Math.max(frame.weights[LAYERS.length],frame.weights[LAYERS.length+1]);
    layers.forEach((set,i) => {
      const visible = i>=6 ? 1-smoothstep(toPlan,.005,.31) : i>=2 ? 1-smoothstep(toPlan,.08,.82) : 1;
      const keep = i >= 2 ? 1 - smoothstep(detailWeight,.23,.72) : 1;
      set(keep * visible * smoothstep(frame.weights[i],.05,.84));
    });
    parts.forEach((set,i) => set(smoothstep(frame.weights[LAYERS.length+i],.03,.72)));
    controls.update();
    camera.updateMatrixWorld();
  }
  function move(s:string, oblique:boolean, now=false, next?:string, weight=0, nextAngle=false) {
    const flow=next!==undefined;
    if (!cut.axis) cut.set('x',.5);
    const goal=shot(s,oblique);
    home.copy(goal.p);
    tolerance=goal.p.distanceToSquared(goal.t)*1e-8;
    const target=flow?between(goal,shot(next,nextAngle),weight):goal;
    if (!flight) {
      const damping=controls.enableDamping;
      controls.enableDamping=false;
      controls.update();
      controls.enableDamping=damping;
    }
    if (now || still || !active) {
      flight=undefined;
      present(target);
      return;
    }
    const start={...active,p:camera.position.clone(),t:controls.target.clone(),fov:camera.fov};
    const same = start.p.distanceToSquared(target.p)<1e-7 && start.t.distanceToSquared(target.t)<1e-7 && start.clips.equals(target.clips) && start.weights.every((x,i)=>x===target.weights[i]);
    if (same) {
      flight=undefined;
      present(target);
      return;
    }
    flight={a:start,b:target,start:performance.now()-(flow?12:0),duration:flow?174:820,flow};
  }
  controls.addEventListener('start',()=>{
    if (!flight) return;
    // 接管相机时仍需完成构件的显隐，不能把半透明屋面留在画面上。
    present({...flight.b,p:camera.position.clone(),t:controls.target.clone(),fov:camera.fov});
    flight=undefined;
  });
  return { move, tick(){
    if (!flight) return 1;
    const {a,b,start,duration,flow}=flight;
    const time=Math.min(1,(performance.now()-start)/duration);
    const u=flow?1-(1-time)**3:smoothstep(time,0,1);
    present(between(a,b,u));
    if (time>=1) flight=undefined;
    return flow?1:smoothstep(time,.68,.96);
  }, get moving(){return !!flight}, get away(){return !flight && camera.position.distanceToSquared(home)>tolerance} };
}
