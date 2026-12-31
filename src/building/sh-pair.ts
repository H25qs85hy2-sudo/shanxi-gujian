import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildHallAsync, derive } from '../wudian/hall';
import type { ModelTable } from '../model/kit';
import shData from '../../data/models/shanhuadian.json';
import hyData from '../../data/models/huayandian.json';
import { photosReady, releasePhotos } from '../roof/textures';

// 同一台正交相机、同一套光照。只在转动时重画，两张画布不各占一个 WebGL 上下文。
import { pairView, orbitView } from './sh-view';

export { pairView };

async function prepare() {
  const both = [];
  for (const data of [shData, hyData]) {
    const hall = derive(data as unknown as ModelTable);
    const { group } = await buildHallAsync(hall);
    both.push({ group, hall });
  }
  releasePhotos();
  await photosReady();
  const r = new T.WebGLRenderer({
    canvas: typeof document === 'undefined' ? new OffscreenCanvas(1, 1) : undefined,
    alpha: true,
    antialias: true,
  });
  r.toneMapping = T.ACESFilmicToneMapping;
  r.toneMappingExposure = 0.9;
  r.shadowMap.enabled = true;
  r.shadowMap.type = T.PCFShadowMap;
  const pmrem = new T.PMREMGenerator(r);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  const scenes = both.map(({ group, hall }) => {
    const foot = hall.platform[0];
    const top = foot + hall.colH;
    const span = new T.Vector2(hall.Wb, hall.Db);
    // 独立对照视图里按檐柱范围让殿内的环境光渐暗，避免门洞亮如室外。
    const finishes = new Set<T.Material>();
    group.traverse((node) => {
      if (!(node instanceof T.Mesh)) return;
      for (const mat of [node.material].flat()) if (mat.isMeshStandardMaterial) finishes.add(mat);
    });
    for (const material of finishes) {
      const original = material.onBeforeCompile.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        original(shader, renderer);
        shader.uniforms.hallBox = { value: new T.Vector4(span.x, span.y, foot, top) };
        shader.vertexShader =
          'varying vec3 hallXYZ;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
         hallXYZ = (inverseTransformDirection(normalize(mvPosition.xyz),viewMatrix)*length(mvPosition.xyz))+cameraPosition;`,
          );
        shader.fragmentShader =
          'varying vec3 hallXYZ; uniform vec4 hallBox;\n' +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          vec2 insideHall=hallBox.xy-abs(hallXYZ.xz);
          float shade=smoothstep(0.0,3.4,min(insideHall.x,insideHall.y))*smoothstep(hallBox.z-.15,hallBox.z,hallXYZ.y)*(1.-smoothstep(hallBox.w,hallBox.w+2.,hallXYZ.y));
          outgoingLight*=mix(1.,.105,shade);
          #include <opaque_fragment>`,
          );
      };
    }
    const scene = new T.Scene();
    scene.environment = env.texture;
    scene.environmentIntensity = 0.39;
    const sun = new T.DirectionalLight(0xfff0de, 3.1);
    sun.position.set(-30, 46, 40);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 1, far: 150 });
    sun.shadow.mapSize.setScalar(2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true;
    const bounce = new T.DirectionalLight(0xffe9cf, 0.44);
    bounce.position.set(10, -6, 40);
    const rim = new T.DirectionalLight(0xfff3e2, 1.3);
    rim.position.set(36, 30, -52);
    const ground = new T.Mesh(new T.PlaneGeometry(145, 145), new T.ShadowMaterial({ opacity: 0.24, color: 0x462f20 }));
    ground.material.onBeforeCompile = (shader) => {
      shader.uniforms.extent = { value: span };
      shader.vertexShader =
        'varying vec2 deck;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n deck=position.xy;');
      shader.fragmentShader =
        'varying vec2 deck;uniform vec2 extent;\n' +
        shader.fragmentShader.replace(
          '#include <premultiplied_alpha_fragment>',
          `
        float edgeDist=length(max(abs(deck)-extent,vec2(0.)));
        gl_FragColor.a*=1.-smoothstep(1.,10.,edgeDist);
        #include <premultiplied_alpha_fragment>`,
        );
    };
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(group, sun, bounce, rim, new T.HemisphereLight(0xf4eee4, 0xcdbfa8, 0.88), ground);
    return scene;
  });
  return (
    targets: (HTMLCanvasElement | OffscreenCanvas)[],
    roof: boolean,
    yaw: number,
    density: number,
    pitch?: number,
  ) => {
    const { width, top, bottom, tilt } = pitch === undefined ? pairView(roof) : orbitView(pitch);
    const camera = new T.OrthographicCamera(-width / 2, width / 2, top, bottom, 0.1, 300);
    camera.position.setFromSphericalCoords(100, Math.PI / 2 - tilt, yaw);
    camera.lookAt(0, 0, 0);
    const x = width * density,
      y = Math.round((top - bottom) * density);
    if (r.domElement.width !== x || r.domElement.height !== y) r.setSize(x, y, false);
    scenes.forEach((scene, i) => {
      r.render(scene, camera);
      const c = targets[i];
      if (c.width !== x || c.height !== y) {
        c.width = x;
        c.height = y;
      }
      const ctx = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
      ctx.clearRect(0, 0, x, y);
      ctx.drawImage(r.domElement, 0, 0);
    });
  };
}
let prepared: ReturnType<typeof prepare> | undefined;
export async function pairRenderer() {
  return (prepared ??= prepare());
}
