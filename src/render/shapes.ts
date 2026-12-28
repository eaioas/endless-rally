import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp, smoothstep } from '../core/rng';

type V3 = [number, number, number];

/** Paints a whole geometry one colour and strips what merged low-poly parts do not need. */
export function paint(geometry: BufferGeometry, hex: number): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new Color(hex);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  if (!g) throw new Error('Parts of a model have different attributes');
  g.computeVertexNormals();
  return g;
}

/** Six-sided block from a bottom and a top quad, each listed as front-left, front-right, back-right, back-left. */
export function block(bottom: V3[], top: V3[], hex: number): BufferGeometry {
  const [a, b, c, d] = bottom;
  const [e, f, g, h] = top;
  const quads = [
    [d, c, b, a],
    [e, f, g, h],
    [a, b, f, e],
    [b, c, g, f],
    [c, d, h, g],
    [d, a, e, h],
  ];
  const out: number[] = [];
  for (const [p, q, r, s] of quads) out.push(...p, ...r, ...q, ...p, ...s, ...r);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
  geo.computeVertexNormals();
  return paint(geo, hex);
}

/** Tapered box: half-widths and front/back ends given separately for the bottom and the top. */
export function taper(
  y0: number,
  y1: number,
  bottom: [half: number, front: number, back: number],
  top: [half: number, front: number, back: number],
  hex: number,
): BufferGeometry {
  const quad = (y: number, [w, f, b]: [number, number, number]): V3[] => [
    [w, y, f],
    [-w, y, f],
    [-w, y, b],
    [w, y, b],
  ];
  return block(quad(y0, bottom), quad(y1, top), hex);
}

export const box = (w: number, h: number, l: number, x: number, y: number, z: number, color: number, rz = 0) =>
  paint(new BoxGeometry(w, h, l).rotateZ(rz).translate(x, y, z), color);
export const pole = (r0: number, r1: number, h: number, color: number, sides = 5) =>
  paint(new CylinderGeometry(r1, r0, h, sides).translate(0, h / 2, 0), color);
export const branch = (length: number, y: number, turn: number, lean: number, color: number, r = 0.06) =>
  paint(new CylinderGeometry(r * 0.4, r, length, 4).translate(0, length / 2, 0).rotateZ(lean).rotateY(turn).translate(0, y, 0), color);

/** Blends flat facets with a round normal: the crown keeps its cut shape but takes light softly. */
export function soften(g: BufferGeometry, cy: number, amount: number): BufferGeometry {
  g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const a = new Vector3();
  const b = new Vector3();
  for (let i = 0; i < p.count; i++) {
    a.set(p.getX(i), (p.getY(i) - cy) * 0.8 + 0.4, p.getZ(i)).normalize();
    b.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(a, amount).normalize();
    n.setXYZ(i, b.x, b.y, b.z);
  }
  return g;
}

/** Lumpy ball: an icosahedron with pushed-about corners. The same corner always moves the same way. */
export function blob(r: number, x: number, y: number, z: number, squash: number, grey: number, detail = 1): BufferGeometry {
  const g = new IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.16 * Math.sin(px * 5.1 + x * 9) * Math.cos(pz * 4.3 + z * 7) + 0.08 * Math.sin(py * 7.7 + y);
    p.setXYZ(i, px * k, py * k * squash, pz * k);
  }
  return paint(g.translate(x, y, z), grey);
}

/** Crowns are dark below and inside, light on top. */
export function crown(cy: number, parts: BufferGeometry[]): BufferGeometry {
  return deepen(soften(merge(parts), cy, 0.62), 0.68, 1.1);
}

/** Tones a shape from its foot to its top. */
export function deepen(g: BufferGeometry, low: number, high: number): BufferGeometry {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const { position: p, color: c } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const k = lerp(low, high, smoothstep(0, 0.85, (p.getY(i) - min.y) / (max.y - min.y || 1)));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** Small balls sprinkled over a crown: berries, hips or blossom. */
export function beads(spots: [number, number, number][], r: number): BufferGeometry {
  return merge(spots.map(([x, y, z]) => paint(new IcosahedronGeometry(r, 0).scale(1, 0.8, 1).translate(x, y, z), 0xffffff)));
}

/** Upright cylinder with its foot at y. */
export const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, color: number, sides = 8) => paint(new CylinderGeometry(r1, r0, h, sides).translate(x, y + h / 2, z), color);
/** Lying cylinder; along = 'x' or 'z'. */
export const lying = (r: number, l: number, x: number, y: number, z: number, along: 'x' | 'z', color: number, sides = 8) => {
  const g = new CylinderGeometry(r, r, l, sides);
  return paint((along === 'x' ? g.rotateZ(Math.PI / 2) : g.rotateX(Math.PI / 2)).translate(x, y, z), color);
};
export const cone = (r: number, h: number, x: number, y: number, z: number, color: number, sides = 8) => paint(new ConeGeometry(r, h, sides).translate(x, y + h / 2, z), color);
export const ball = (r: number, x: number, y: number, z: number, color: number, sx = 1, sy = 1, sz = 1, detail = 1) => paint(new IcosahedronGeometry(r, detail).scale(sx, sy, sz).translate(x, y, z), color);
export const bar = (a: V3, b: V3, r: number, color: number) => {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(dx, dy, dz);
  const g = new CylinderGeometry(r, r, l, 5);
  return paint(g.rotateX(Math.acos(dy / l)).rotateY(Math.atan2(dx, dz)).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color);
};
export const ring = (r: number, thick: number, x: number, y: number, z: number, color: number) => paint(new TorusGeometry(r, thick, 5, 14).translate(x, y, z), color);

/** Which of the seven strokes every figure uses: top, two upper sides, middle, two lower sides, bottom. */
export const FIGURES = ['1110111', '0010010', '1011101', '1011011', '0111010', '1101011', '1101111', '1010010', '1111111', '1111011'];
/** Middle and size of every stroke in a figure that is 1 wide and 2 high. */
export const STROKES: [x: number, y: number, wide: boolean][] = [
  [0, 0.9, true], [-0.42, 0.45, false], [0.42, 0.45, false], [0, 0, true], [-0.42, -0.45, false], [0.42, -0.45, false], [0, -0.9, true],
];
