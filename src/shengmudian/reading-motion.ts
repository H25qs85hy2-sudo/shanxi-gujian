import { fadeGroup as fade } from '../model/reading-layers';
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
    const blend = fade(group,true);
    return (alpha: number) => {
      blend(alpha);
      // 整殿先铺底，半透明特写最后叠上；否则近景会提前写入深度、露出纸色背景。
      if (alpha > 0 && alpha < 1) group.renderOrder = 30;
    };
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
    if (s==='facade') return look(new V(0,farY*(bottom && h < 300 ? .66 : .49),0),new V(.16,.037,1),farX*(bottom && h < 300 ? 3.04 : 2.57),farY*1.23,29);
    if (s==='dragon') return look(new V(bay*.89,H+base*.71,ZS.A),new V(.40,-.09,1),6.65,base*1.03,33);
    if (!s) return look(new V(0,H+2,bottom && h < 300 ? -Wo*.12 : 0),new V(.44,1,.65),Wo*3.4,Wo*(bottom && h < 300 ? 3.18 : 3.10),32);
    const tiny = bottom && h < 300;
    const centerZ = tiny ? -Wo*.18 : 0;
    if (s==='short') return look(new V(0,H,centerZ+ZS.B*.07),oblique?new V(.34,1,.69):new V(0,1,.27),Wo*2.35,Wo*(tiny ? 2.35 : 2.17),18);
    if (s==='inner') return look(new V(0,H,centerZ-.035*Wo),oblique?new V(.52,1,.62):new V(0,1,.065),Wo*2.27,Wo*(tiny ? 2.38 : 2.13),16);
    if (plan(s)) return look(new V(0,H,centerZ), oblique?new V(.43,1,.71):new V(0,1,.045),Wo*(oblique?2.93:2.41),Wo*(oblique?2.54:tiny?2.48:2.28),16);
    if (close(s)) return look(origin(s).add(new V(0,H+base+.74,0)),oblique?new V(.86,.52,.95):new V(1,.24,.33),4.55,3.05,23);
    if (s==='eave') return look(new V(bay*.5,H+base+.45,ZS.A), oblique?new V(.72,-.33,1):new V(.25,-.35,1),6.65,4.5,36);
    if (s==='tongzhu') return look(new V(bay,H+base+1.18,ZS.B),oblique?new V(1,.13,.49):new V(1,.04,-.09),8.92,6.78);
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
    // 从檐下接近时，先在原位完成材质交接，再淡出殿身。两朵特写互换仍按原节奏。
    const assembled = smoothstep(frame.weights[LAYERS.indexOf('铺作')],.1,.55);
    const handover = lerp(.72,.22,assembled);
    parts.forEach((set,i) => set(smoothstep(frame.weights[LAYERS.length+i],.03,handover)));
    controls.update();
    camera.updateMatrixWorld();
  }
  function move(s:string, oblique:boolean, now=false, next?:string, weight=0, nextAngle=false, ms?:number) {
    const flow=next!==undefined;
    if (!cut.axis) cut.set('x',.5);
    const goal=shot(s,oblique);
    const target=flow?between(goal,shot(next,nextAngle),weight):goal;
    // 在两站之间停下也属于正常滚动，只有读者拖开相机才提示恢复。
    home.copy(target.p);
    tolerance=target.p.distanceToSquared(target.t)*1e-8;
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
    flight={a:start,b:target,start:performance.now()-(flow?12:0),duration:ms ?? (flow?174:820),flow};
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
