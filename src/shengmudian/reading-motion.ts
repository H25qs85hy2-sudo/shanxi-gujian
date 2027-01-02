import { fadeGroup as fade } from '../model/reading-layers';
import * as THREE from 'three';
import { LAYERS, type BuiltModel } from '../model/kit';
import { createCut } from '../model/cut';
import { sectionPose } from '../model/section-pose';
import type { createSpotlight } from '../model/spotlight';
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
  detail: (kind:'col'|'bu') => THREE.Group, spot: ReturnType<typeof createSpotlight>) {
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
      const focus: number[] = ['depth','langfu','tongzhu','eave','pingang','ang'].map(name => +(s===name));
      focus.push(+plan(s), +(s==='short'), +(s==='inner'));
      return {p,t,fov,clips,weights,focus};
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
    // 檐下特写会同时转向、推近和退去背景。放缓三者交叠的中段，两端仍按原机位停稳。
    const cross = Math.abs(a.focus[3] - b.focus[3]) * Math.abs((a.focus[4]+a.focus[5]) - (b.focus[4]+b.focus[5]));
    k += .72 * cross * k * (1-k) * (1-2*k);
    const angle = (v:Pick<Shot,'p'|'t'>) => new THREE.Spherical().setFromVector3(v.p.clone().sub(v.t));
    const pose = sectionPose(angle(a),angle(b),a.t,b.t,a.fov,b.fov,k);
    // 两朵原位铺作沿面阔相邻。侧面平移会让昂尾相互穿插，中途绕向前檐，同时把两朵收入画面。
    const n = LAYERS.length;
    const pair = (a.weights[n]-b.weights[n])*(b.weights[n+1]-a.weights[n+1]);
    if (pair > 0) {
      const arc = 4*k*(1-k)*pair;
      const side = angle(pose);
      side.theta = lerp(side.theta,.19,arc);
      side.radius *= 1+.23*arc;
      pose.p.setFromSpherical(side).add(pose.t);
    }
    const clips = a.clips.clone().lerp(b.clips,k);
    const mix = (x: number[],y: number[]) => x.map((v,i)=>lerp(v,y[i],k));
    return {...pose,clips,weights:mix(a.weights,b.weights),focus:mix(a.focus,b.focus)};
  }
  let active: Shot | undefined;
  let flight: {a:Shot;b:Shot;start:number;duration:number;flow:boolean} | undefined;
  const home = new V();
  let tolerance=0;
  // 灯光和构件强调也属于机位。停在两个构件之间时，保留此处的着色比例。
  const sun = stage.scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight && o.castShadow);
  const shadow = sun?.shadow.intensity ?? 1;
  let previous: number[] = [];
  function light(focus:number[]) {
    if (focus.every((v,i)=>i>=7 || v===previous[i])) return;
    previous=focus;
    const [depth,beam,post,eave,flat,ang,columns] = focus;
    const strength = depth+beam+post+eave+flat+ang+columns;
    spot.set(strength ? mesh => {
      const {part,col} = mesh.userData;
      const main = part==='langfu' || part==='tongzhu';
      const loss = (main || col==='A4' || col==='C4' ? 0 : .9*depth)
        + (main ? .55*(part==='langfu'?post:beam) : .94*(post+beam))
        + (part==='pingang'||part==='ang'?0:.87*eave)
        + (part==='pingang'?0:.88*flat) + (part==='ang'?0:.88*ang)
        + (part==='zhu'?0:.78*columns);
      return 1-loss;
    } : null,0,strength);
    spot.tick(true);
  }
  function present(frame: Shot) {
    active=frame;
    place(frame.p,frame.t,frame.fov);
    cut.slice(limits.copy(frame.clips));
    // 向柱网俯转时先让出屋面，逆向沿同一条轨迹复原。
    const toPlan = 1-smoothstep(frame.clips.y,low,farY);
    const detailWeight = Math.max(frame.weights[LAYERS.length],frame.weights[LAYERS.length+1]);
    light(frame.focus);
    layers.forEach((set,i) => {
      const visible = i>=6 ? 1-smoothstep(toPlan,.005,.31) : i>=2 ? 1-smoothstep(toPlan,.08,.82) : 1;
      // 特写进出时各层已有独立权重；避免重复淡出令整殿在数帧内骤然变白。
      const layer = smoothstep(frame.weights[i],.05,.84);
      // 从檐下转向平昂时分批收起屋顶和殿身，保留檐柱指示原位，近景稳定后再隐去。
      const end = LAYERS[i] === '柱' ? 1 : i >= 6 ? .88 : .97;
      const normal = visible * lerp(layer,Math.sqrt(layer),smoothstep(detailWeight,0,.26));
      const fromEave = Math.min(1,4*frame.focus[3]);
      const opacity = lerp(normal,Math.sqrt(1 - smoothstep(detailWeight, .04, end)),fromEave*detailWeight*2*(1-detailWeight/2));
      set(opacity);
      if (LAYERS[i]==='屋面') {
        // 屋面、墙体淡入时的遮蔽随不透明度变化，避免第一片瓦出现就遮住整座殿。
        model.layers['屋面'].userData.aoReveal = smoothstep(opacity,.33,.92) * smoothstep(frame.weights[2],.1,.78);
        if (sun) sun.shadow.intensity = shadow*(1-smoothstep(opacity,0,.19)+smoothstep(opacity,.31,.91));
      }
    });
    // 从檐下接近时，先在原位完成材质交接，再淡出殿身。两朵特写互换时让它们在中间一同显现。
    const assembled = smoothstep(frame.weights[LAYERS.indexOf('铺作')],.1,.55);
    const both = Math.min(frame.weights[LAYERS.length], frame.weights[LAYERS.length+1]);
    const handover = lerp(lerp(.72,.38,smoothstep(both,0,.36)),.22,assembled);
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
  return { move,
    // 柱位组与相机共用当前机位权重，点击换组或反向滚动时也能保留柱网。
    get onPlan(){ return active?.focus[6] === 1; },
    emphasis(front:boolean){ return 1 - (active?.focus[front ? 8 : 7] ?? 0); },
    tick(){
    if (!flight) return 1;
    const {a,b,start,duration,flow}=flight;
    const time=Math.min(1,(performance.now()-start)/duration);
    const u=flow?1-(1-time)**3:smoothstep(time,0,1);
    present(between(a,b,u));
    if (time>=1) flight=undefined;
    return flow?1:smoothstep(time,.68,.96);
  }, get moving(){return !!flight}, get away(){return !flight && camera.position.distanceToSquared(home)>tolerance} };
}
