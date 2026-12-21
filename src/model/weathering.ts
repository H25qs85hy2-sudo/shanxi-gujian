// 自然场景的屋面和木构质感（2026-12-16，作者看过样片定为默认；外部评估 6.1“屋面重复纹理偏强，木构明暗关系偏平”）。
// 不改模型尺寸、构件和贴图文件，只在着色器里加两样：
//   瓦面：几层低频的深浅、冷暖斑驳和顺坡往下的雨痕，盖住照片 16 列一组的重复；粗糙度跟着深浅略变。
//   木构：殿里的木构件几乎都在屋檐底下，天光（半球光、环境光）朝上的那一半被屋面挡住，
//        原来却照单全收，斗拱、椽子和受光面一样亮，显得平。这里按法线朝向把天光打折：
//        朝上的面剩四成多，朝外的剩六成多，朝下的靠地面反光留八成多；再加一点木料的深浅不匀。
//   太阳直射和阴影不动。斑驳按构件自己的坐标算，拆开时跟着构件走，不会“游”。
// 只在自然场景用；陈列模式（灯光是另一套）时强度降到 0。照片对照按上午光校过，这只改明暗、不改位置。
import * as THREE from 'three';

/** 0 关、1 开；viewer.ts 按光线（陈列模式为 0）设 */
export const weatherStrength = { value: 1 };
/** 木构按朝向给天光打折的那一项有多少起作用：模型页挂上烘好的遮蔽（src/model/ao.ts）时让给遮蔽，拆开淡掉遮蔽时再回来 */
export const woodSkyOcc = { value: 1 };

export const NOISE = /* glsl */ `
  float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

const VERT_DECL = /* glsl */ `
  varying vec3 vWeatherP;
  varying vec3 vWeatherN;
`;
const VERT_BODY = /* glsl */ `
  {
    vec4 wp4 = vec4(transformed, 1.0);
    vec3 wn = objectNormal;
    #ifdef USE_INSTANCING
      wp4 = instanceMatrix * wp4;
      wn = mat3(instanceMatrix) * wn;
    #endif
    vWeatherP = wp4.xyz;
    vWeatherN = normalize(wn);
  }
`;

type Kind = 'roof' | 'wood';

const FRAG: Record<Kind, { map: string; rough: string; light: string }> = {
  roof: {
    map: /* glsl */ `
      {
        vec3 p = vWeatherP;
        // 大块深浅（四五米一块）和中块（一米多），亮暗在 0.62–1.12 之间（日光下色调压缩，差得小了看不出）
        float big = wNoise(p.xz / 4.5) * 0.6 + wNoise(p.xz / 1.6 + 7.3) * 0.4;
        // 两层一平均，数值挤在 0.5 附近，按 0.32–0.68 拉开
        float lum = mix(0.62, 1.12, smoothstep(0.32, 0.68, big));
        // 雨痕：顺着坡往下的细长条（横向 0.3 米一变，竖向两米一变）
        vec2 down = vWeatherN.xz;
        down = dot(down, down) > 1e-4 ? normalize(down) : vec2(0.0, 1.0);
        float u = dot(p.xz, vec2(-down.y, down.x));
        lum *= mix(0.78, 1.05, smoothstep(0.25, 0.75, wNoise(vec2(u / 0.28, p.y / 2.2))));
        // 冷暖：偏黄褐的旧瓦、偏青灰的新换瓦
        vec3 hue = mix(vec3(1.05, 1.0, 0.92), vec3(0.95, 0.99, 1.03), wNoise(p.xz / 7.0 + 17.0));
        diffuseColor.rgb *= mix(vec3(1.0), lum * hue, weatherStrength);
        vWeatherBig = big;
      }
    `,
    rough: /* glsl */ `roughnessFactor *= mix(1.0, mix(0.86, 1.0, vWeatherBig), weatherStrength);`,
    light: '',
  },
  wood: {
    map: /* glsl */ `
      {
        vec3 p = vWeatherP;
        // 木料深浅不匀：一米多一块，带一点冷暖
        float v = wNoise(p.xz / 1.3 + p.y / 0.9) * 0.7 + wNoise(p.zy / 0.5 + 3.1) * 0.3;
        vec3 hue = mix(vec3(1.02, 0.99, 0.96), vec3(0.98, 1.0, 1.02), wNoise(p.zx / 2.5 + 5.0));
        diffuseColor.rgb *= mix(vec3(1.0), mix(0.88, 1.08, v) * hue, weatherStrength);
        vWeatherBig = v;
      }
    `,
    rough: '',
    light: /* glsl */ `
      {
        // 屋檐挡住上半边天：朝上 0.42、朝外 0.64、朝下 0.86（没有烘好的遮蔽时的近似）
        float occ = clamp(0.64 - 0.22 * vWeatherN.y, 0.4, 0.9);
        float k = mix(1.0, occ, weatherStrength * woodSkyOcc);
        reflectedLight.indirectDiffuse *= k;
        reflectedLight.indirectSpecular *= k;
      }
    `,
  },
};

function patch(mat: THREE.MeshStandardMaterial, kind: Kind) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.uniforms.weatherStrength = weatherStrength;
    shader.uniforms.woodSkyOcc = woodSkyOcc;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECL}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${VERT_BODY}`);
    const f = FRAG[kind];
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${VERT_DECL}\nuniform float weatherStrength;\nuniform float woodSkyOcc;\nfloat vWeatherBig = 0.5;\n${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${f.map}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${f.rough}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${f.light}`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|weather-${kind}`;
  mat.needsUpdate = true;
}

/** 给模型里用瓦面、木纹照片贴图的材质加上质感；同一个材质只加一次 */
export function weather(root: THREE.Object3D) {
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of [mesh.material, mesh.userData.material].flat()) {
      const mat = m as THREE.MeshStandardMaterial | undefined;
      if (!mat || done.has(mat) || !mat.isMeshStandardMaterial || mat.userData.weathered) continue;
      done.add(mat);
      mat.userData.weathered = true;
      const name = mat.map?.userData?.photo;
      if (name === 'grey_roof_tiles') patch(mat, 'roof');
      else if (name === 'rough_wood') patch(mat, 'wood');
    }
  });
}
