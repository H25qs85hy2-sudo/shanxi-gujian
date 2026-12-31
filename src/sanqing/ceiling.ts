import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 独立的读图教具。只取杜仙洲文中两种轮廓和五层承托关系，
// 半径和间距都是图解排版单位，不参加殿身建模，也不推断六个藻井的排布。
export function ceilingStudy(parent: T.Group, origin: T.Vector3) {
  const layers: T.Group[] = [];
  const paint: T.MeshStandardMaterial[][] = [];
  const spacing = 1.67;
  const colors = [0x795036, 0xbc894e, 0x51706b, 0xa2492f];
  const center = new T.Group();
  center.position.copy(origin);
  parent.add(center);
  for (let k = 0; k < 5; k++) {
    const layer = new T.Group();
    center.add(layer);
    layers.push(layer);
    const mats = colors.map(color => new T.MeshStandardMaterial({ color, roughness: 0.83, emissive: color, emissiveIntensity: 0.16 }));
    paint.push(mats);
    const parts: T.BufferGeometry[][] = colors.map(() => []);
    for (const sign of [-1, 1]) {
      const x = sign * spacing;
      const r = 1.39 - k * 0.216;
      const sides = sign < 0 ? 64 : 8;
      function rim(radius: number, band: number, y: number, height: number, color: number) {
        const outline = (path: T.Path, a: number) => {
          for (let j = 0; j < sides; j++) {
            const t = (j + 0.5) * 2 * Math.PI / sides;
            const u = a * Math.sin(t), v = a * Math.cos(t);
            if (!j) path.moveTo(u, v);
            else path.lineTo(u, v);
          }
          path.closePath();
        };
        const shape = new T.Shape(), hole = new T.Path();
        outline(shape, radius);
        outline(hole, radius - band);
        shape.holes.push(hole);
        parts[color].push(new T.ExtrudeGeometry(shape, {
          depth: height, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1,
        }).rotateX(-Math.PI / 2).translate(x, y, 0));
      }
      rim(r, 0.118, 0, 0.076, 0);
      rim(r + 0.014, 0.032, 0.014, 0.021, 1);
      rim(r - 0.103, 0.043, -0.014, 0.051, 2);
      // 短木块只提示每一层向内收进的方向，不表达真实朵数或榫卯。
      for (let j = 0; j < 16; j++) {
        const theta = j * Math.PI / 8;
        const d = sides === 8 && !(j % 2) ? Math.cos(Math.PI / 8) : 1;
        const block = (w: number, h: number, depth: number, dr: number, y: number, color: number) => {
          parts[color].push(new T.BoxGeometry(w, h, depth).toNonIndexed().translate(0, y, (r - dr) * d).rotateY(theta).translate(x, 0, 0));
        };
        block(0.11, 0.065, 0.12, 0.06, 0.105, 1);
        block(0.075, 0.074, 0.34, 0.155, 0.17, 3);
        block(0.13, 0.04, 0.086, 0.26, 0.22, 2);
      }
    }
    parts.forEach((list, i) => {
      const mesh = new T.Mesh(mergeGeometries(list), mats[i]);
      layer.add(mesh);
      list.forEach(g => g.dispose());
    });
  }
  return {
    spacing,
    arrange(gap: number) {
      layers.forEach((layer, k) => layer.position.y = gap * (k - 2));
    },
    select(active: number) {
      paint.forEach((set, k) => set.forEach((mat, i) => {
        mat.color.set(colors[i]);
        if (active >= 0 && k !== active) mat.color.lerp(new T.Color(0xc5b9a6), 0.77);
        mat.emissive.copy(mat.color);
      }));
    },
  };
}
