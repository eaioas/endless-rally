import {
  BoxGeometry,
  BufferAttribute,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import type { PropKind } from '../world/props';
import { block, merge, paint, taper } from './shapes';

/** How a part gets its colour: as painted, or from the season. */
export type Role = 'plain' | 'leaf' | 'needle' | 'bush' | 'stone' | 'hay' | 'mushroom' | 'window' | 'berry' | 'bloom';

export interface Part {
  kind: PropKind;
  role: Role;
  /** near / far = only on that side of the detail distance; missing = always. */
  lod?: 'near' | 'far';
  geometry: BufferGeometry;
}

const box = (w: number, h: number, l: number, x: number, y: number, z: number, color: number, rz = 0) =>
  paint(new BoxGeometry(w, h, l).rotateZ(rz).translate(x, y, z), color);
const pole = (r0: number, r1: number, h: number, color: number, sides = 5) =>
  paint(new CylinderGeometry(r1, r0, h, sides).translate(0, h / 2, 0), color);
const branch = (length: number, y: number, turn: number, lean: number, color: number, r = 0.06) =>
  paint(new CylinderGeometry(r * 0.4, r, length, 4).translate(0, length / 2, 0).rotateZ(lean).rotateY(turn).translate(0, y, 0), color);

/** Blends flat facets with a round normal: the crown keeps its cut shape but takes light softly. */
function soften(g: BufferGeometry, cy: number, amount: number): BufferGeometry {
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
function blob(r: number, x: number, y: number, z: number, squash: number, grey: number, detail = 1): BufferGeometry {
  const g = new IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.16 * Math.sin(px * 5.1 + x * 9) * Math.cos(pz * 4.3 + z * 7) + 0.08 * Math.sin(py * 7.7 + y);
    p.setXYZ(i, px * k, py * k * squash, pz * k);
  }
  return paint(g.translate(x, y, z), grey);
}

function crown(cy: number, parts: BufferGeometry[]): BufferGeometry {
  return soften(merge(parts), cy, 0.62);
}

/** Small balls sprinkled over a crown: berries, hips or blossom. */
function beads(spots: [number, number, number][], r: number): BufferGeometry {
  return merge(spots.map(([x, y, z]) => paint(new IcosahedronGeometry(r, 0).scale(1, 0.8, 1).translate(x, y, z), 0xffffff)));
}

/** Later additions to the forest: five trees and four kinds of undergrowth. */
function newPlants(): Part[] {
  const skirt = (r: number, h: number, y: number, turn: number, grey: number, sides: number) => {
    const g = new ConeGeometry(r, h, sides, 1).rotateY(turn);
    const p = g.attributes.position;
    // Every other corner hangs lower: airy, feathery branches.
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) - 0.22 * Math.cos(Math.atan2(p.getX(i), p.getZ(i)) * sides * 0.5 - turn));
    return paint(g.translate(0, y, 0), grey);
  };
  const larch = 0x8a5f43;
  const poplar = 0x9aa08c;
  const willow = 0x6f6048;
  const rowan = 0x7d6f63;
  const maple = 0x6a5443;
  const ring = (n: number, r: number, y: number, turn = 0): [number, number, number][] =>
    Array.from({ length: n }, (_, i) => [Math.sin(turn + (i / n) * 6.283) * r, y + 0.12 * Math.sin(i * 2.3), Math.cos(turn + (i / n) * 6.283) * r]);
  const stalks = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4;
    const r = 0.12 + (i % 4) * 0.13;
    const h = 0.95 + ((i * 29) % 10) * 0.05;
    return { x: Math.sin(a) * r, z: Math.cos(a) * r, h };
  });
  return [
    { kind: 'larch', role: 'plain', lod: 'near', geometry: merge([pole(0.24, 0.05, 8.4, larch, 6), ...[2.2, 3.1, 4.2].map((y, i) => branch(1.5 - i * 0.25, y, i * 2.1, 1.35, larch, 0.05))]) },
    {
      kind: 'larch',
      role: 'leaf',
      lod: 'near',
      geometry: soften(merge([skirt(1.55, 1.05, 2.5, 0, 0xc6c6c6, 7), skirt(1.4, 1.05, 3.5, 0.5, 0xd2d2d2, 7), skirt(1.18, 1.05, 4.5, 1.1, 0xdedede, 7), skirt(0.95, 1.05, 5.5, 1.7, 0xe8e8e8, 7), skirt(0.7, 1.05, 6.5, 2.2, 0xf4f4f4, 6), skirt(0.42, 1.3, 7.7, 0.3, 0xffffff, 6)]), 4, 0.4),
    },
    { kind: 'larch', role: 'plain', lod: 'far', geometry: merge([pole(0.24, 0.08, 7.5, larch, 3)]) },
    { kind: 'larch', role: 'leaf', lod: 'far', geometry: soften(merge([skirt(1.4, 2.6, 3.3, 0, 0xcfcfcf, 5), skirt(1.0, 2.6, 5.2, 0.6, 0xe6e6e6, 5), skirt(0.55, 2.2, 7.1, 1.2, 0xffffff, 4)]), 4, 0.4) },

    { kind: 'poplar', role: 'plain', lod: 'near', geometry: merge([pole(0.26, 0.1, 4.4, poplar, 6), branch(1.6, 1.8, 0.5, 0.35, poplar, 0.07), branch(1.6, 2.2, 3.1, 0.32, poplar, 0.07)]) },
    {
      kind: 'poplar',
      role: 'leaf',
      lod: 'near',
      geometry: crown(5, [blob(0.8, 0.05, 3.1, 0, 1.7, 0xd0d0d0), blob(0.88, -0.1, 5.0, 0.1, 1.75, 0xe2e2e2), blob(0.72, 0.1, 6.9, -0.05, 1.75, 0xf2f2f2), blob(0.42, 0, 8.4, 0, 2.0, 0xffffff)]),
    },
    { kind: 'poplar', role: 'plain', lod: 'far', geometry: merge([pole(0.24, 0.14, 2.6, poplar, 3)]) },
    { kind: 'poplar', role: 'leaf', lod: 'far', geometry: crown(5, [blob(0.98, 0, 5.2, 0, 3.6, 0xe8e8e8, 0)]) },

    { kind: 'willow', role: 'plain', lod: 'near', geometry: merge([pole(0.42, 0.3, 1.9, willow, 7), branch(1.9, 1.6, 0.4, 0.6, willow, 0.16), branch(1.9, 1.7, 2.5, 0.65, willow, 0.15), branch(1.8, 1.7, 4.6, 0.55, willow, 0.15)]) },
    {
      kind: 'willow',
      role: 'leaf',
      lod: 'near',
      // A low dome with long strands hanging around it.
      geometry: crown(3, [
        blob(1.7, 0, 3.9, 0, 0.62, 0xffffff),
        ...ring(7, 1.55, 3.0).map(([x, y, z], i) => blob(0.62, x, y - 0.1 * (i % 3), z, 1.75, i % 2 ? 0xd4d4d4 : 0xe6e6e6, 0)),
        ...ring(5, 2.05, 2.35, 0.4).map(([x, y, z], i) => blob(0.4, x, y - 0.15 * (i % 2), z, 2.3, 0xc4c4c4, 0)),
      ]),
    },
    { kind: 'willow', role: 'plain', lod: 'far', geometry: merge([pole(0.4, 0.3, 1.8, willow, 3)]) },
    { kind: 'willow', role: 'leaf', lod: 'far', geometry: crown(3, [blob(2.2, 0, 3.1, 0, 0.82, 0xe2e2e2, 0)]) },

    { kind: 'rowan', role: 'plain', lod: 'near', geometry: merge([pole(0.11, 0.06, 2.9, rowan, 5), branch(2.4, 0.2, 0.8, 0.22, rowan, 0.09), branch(2.2, 0.2, 3.7, 0.28, rowan, 0.08)]) },
    { kind: 'rowan', role: 'leaf', lod: 'near', geometry: crown(3, [blob(0.95, 0, 3.3, 0, 0.95, 0xf0f0f0), blob(0.7, 0.65, 2.6, 0.35, 0.9, 0xd8d8d8), blob(0.68, -0.6, 2.7, -0.3, 0.9, 0xdedede)]) },
    { kind: 'rowan', role: 'berry', lod: 'near', geometry: beads([...ring(6, 0.98, 2.95), ...ring(5, 1.05, 2.3, 0.5), ...ring(4, 0.72, 3.75, 0.9)], 0.17) },
    { kind: 'rowan', role: 'plain', lod: 'far', geometry: merge([pole(0.12, 0.08, 2.4, rowan, 3)]) },
    { kind: 'rowan', role: 'leaf', lod: 'far', geometry: crown(3, [blob(1.25, 0, 3.0, 0, 0.9, 0xe8e8e8, 0)]) },

    { kind: 'maple', role: 'plain', lod: 'near', geometry: merge([pole(0.3, 0.18, 2.8, maple, 6), branch(1.9, 2.2, 0.9, 0.65, maple, 0.11), branch(1.8, 2.4, 3.0, 0.6, maple, 0.1), branch(1.8, 2.5, 5.1, 0.55, maple, 0.1)]) },
    {
      kind: 'maple',
      role: 'leaf',
      lod: 'near',
      geometry: crown(4.2, [blob(1.45, 0, 4.6, 0, 1.05, 0xeeeeee), blob(1.0, 1.0, 3.9, 0.4, 0.95, 0xd6d6d6), blob(1.0, -0.95, 3.9, 0.35, 0.95, 0xdcdcdc), blob(0.95, 0, 3.8, -1.0, 0.95, 0xd0d0d0), blob(0.8, 0.15, 5.9, 0, 1.05, 0xffffff)]),
    },
    { kind: 'maple', role: 'plain', lod: 'far', geometry: merge([pole(0.3, 0.2, 2.8, maple, 3)]) },
    { kind: 'maple', role: 'leaf', lod: 'far', geometry: crown(4.2, [blob(1.75, 0, 4.6, 0, 1.08, 0xe8e8e8, 0)]) },

    { kind: 'juniper', role: 'needle', geometry: crown(0.9, [blob(0.42, 0, 0.75, 0, 2.0, 0xe2e2e2, 0), blob(0.3, 0.34, 0.5, 0.12, 1.9, 0xcccccc, 0), blob(0.28, -0.28, 0.55, -0.16, 1.9, 0xf4f4f4, 0)]) },
    { kind: 'briar', role: 'bush', lod: 'far', geometry: crown(0.45, [blob(0.9, 0, 0.42, 0, 0.74, 0xeaeaea, 0)]) },
    { kind: 'briar', role: 'bush', lod: 'near', geometry: crown(0.45, [blob(0.72, 0, 0.45, 0, 0.8, 0xe4e4e4), blob(0.5, 0.55, 0.36, 0.2, 0.85, 0xffffff), blob(0.48, -0.5, 0.34, -0.25, 0.85, 0xdadada)]) },
    { kind: 'briar', role: 'berry', lod: 'near', geometry: beads([...ring(6, 0.66, 0.72), ...ring(5, 0.86, 0.42, 0.6), [0.1, 1.02, 0.1]], 0.1) },
    {
      kind: 'log',
      role: 'plain',
      geometry: merge([
        paint(new CylinderGeometry(0.2, 0.3, 4.2, 7).rotateX(Math.PI / 2).translate(0, 0.24, 0), 0x6d5842),
        paint(new CylinderGeometry(0.27, 0.27, 0.04, 7).rotateX(Math.PI / 2).translate(0, 0.24, -2.11), 0xcfae80),
        // Moss along the top.
        paint(new CylinderGeometry(0.21, 0.27, 2.6, 7, 1, false, -0.9, 1.8).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0.29, -0.2), 0x6f8a3c),
        branch(0.9, 0.35, 0.8, 0.7, 0x6d5842, 0.07),
        branch(0.7, 0.3, 3.6, 0.9, 0x6d5842, 0.06),
      ]),
    },
    {
      kind: 'fireweed',
      role: 'bloom',
      lod: 'far',
      geometry: merge([[0.2, 0.1, 1.15], [-0.22, 0.16, 1.05], [0, -0.26, 1.25]].flatMap(([x, z, h]) => [
        paint(new ConeGeometry(0.17, h * 0.6, 3).translate(x, h * 0.3, z), 0x5d8a3c),
        paint(new ConeGeometry(0.16, h * 0.5, 3).translate(x, h * 0.78, z), 0xd2479a),
      ])),
    },
    {
      kind: 'fireweed',
      role: 'bloom',
      lod: 'near',
      geometry: merge(stalks.flatMap(({ x, z, h }, i) => [
        paint(new ConeGeometry(0.09, h * 0.62, 4).translate(x, h * 0.31, z), 0x5d8a3c),
        paint(new ConeGeometry(0.085, h * 0.5, 5).translate(x, h * 0.78, z), i % 3 ? 0xd2479a : 0xe676b8),
      ])),
    },
  ];
}

function houseParts(): Part[] {
  const wall = 0xe9dcc0;
  const roof = 0xa8452f;
  const roofBlock = (y0: number, y1: number, w: number, l: number, color: number) =>
    block(
      [[w, y0, l], [-w, y0, l], [-w, y0, -l], [w, y0, -l]],
      [[0.04, y1, l * 0.94], [-0.04, y1, l * 0.94], [-0.04, y1, -l * 0.94], [0.04, y1, -l * 0.94]],
      color,
    );
  const windows = (xs: [number, number, number][]) =>
    merge(xs.flatMap(([x, y, z]) => (Math.abs(x) > 2.9 ? [box(0.06, 0.8, 0.8, x, y, z, 0xffffff)] : [box(0.8, 0.8, 0.06, x, y, z, 0xffffff)])));
  return [
    {
      kind: 'house',
      role: 'plain',
      geometry: merge([
        box(6.2, 2.2, 8.2, 0, -0.7, 0, 0x8c857a),
        box(6, 2.9, 8, 0, 1.7, 0, wall),
        roofBlock(3.1, 5.7, 3.6, 4.5, roof),
        box(0.7, 1.7, 0.7, 1.3, 5.2, -1.8, 0x9b5a45),
        box(1.1, 2, 0.1, -0.2, 1.2, 4.02, 0x5d7f86),
        box(1.9, 0.14, 1.5, -0.2, 2.45, 4.6, roof),
        box(0.12, 2, 0.12, 0.65, 1.3, 5.2, 0xf4efe0),
        box(0.12, 2, 0.12, -1.05, 1.3, 5.2, 0xf4efe0),
        ...[-2.2, 0.2, 2.6].flatMap((z) => [box(0.1, 1.05, 1.05, 3.0, 1.9, z, 0xf4efe0), box(0.1, 1.05, 1.05, -3.0, 1.9, z, 0xf4efe0)]),
        box(1.05, 1.05, 0.1, 1.9, 1.9, 4.0, 0xf4efe0),
        box(1.05, 1.05, 0.1, -2.1, 1.9, 4.0, 0xf4efe0),
      ]),
    },
    {
      kind: 'house',
      role: 'window',
      geometry: windows([[3.05, 1.9, -2.2], [3.05, 1.9, 0.2], [3.05, 1.9, 2.6], [-3.05, 1.9, -2.2], [-3.05, 1.9, 0.2], [-3.05, 1.9, 2.6], [1.9, 1.9, 4.05], [-2.1, 1.9, 4.05]]),
    },
    {
      kind: 'barn',
      role: 'plain',
      geometry: merge([
        box(7, 2.2, 9.4, 0, -0.7, 0, 0x857d70),
        box(6.8, 3.4, 9.2, 0, 1.9, 0, 0x9c4a35),
        taper(3.6, 5.4, [3.75, 5, -5], [2.4, 4.9, -4.9], 0x5b5450),
        taper(5.4, 6.4, [2.4, 4.9, -4.9], [0.1, 4.8, -4.8], 0x655d58),
        box(2.6, 2.7, 0.1, 0, 1.6, 4.65, 0x7a3626),
        box(2.8, 0.14, 0.14, 0, 3.0, 4.68, 0xefe6d2),
        box(0.14, 3.5, 0.12, 0, 1.6, 4.72, 0xefe6d2, 0.74),
        box(0.14, 3.5, 0.12, 0, 1.6, 4.72, 0xefe6d2, -0.74),
        box(1.1, 0.9, 0.1, 0, 4.4, 4.75, 0x3a3230),
      ]),
    },
    {
      kind: 'mill',
      role: 'plain',
      geometry: merge([
        paint(new CylinderGeometry(1.7, 2.5, 7.4, 8).translate(0, 3, 0), 0xe6dcc6),
        paint(new ConeGeometry(2.0, 1.8, 8).translate(0, 7.6, 0), 0x6b4a38),
        box(0.9, 1.9, 0.2, 0, 1, 2.3, 0x5b4232),
        box(0.36, 0.36, 1.4, 0, 6.3, 1.9, 0x4d3a2d),
      ]),
    },
  ];
}

export function propParts(): Part[] {
  const bark = 0x6b4a30;
  const arrow = [box(0.1, 1, 0.1, -0.4, 0.4, 0, 0x6d6f70), box(0.1, 1, 0.1, 0.4, 0.4, 0, 0x6d6f70), box(1.35, 0.62, 0.05, 0, 1.05, 0, 0xf3efe2)];
  // Two chevrons pointing to the car's left (+X) on both faces of the board.
  for (const x of [-0.28, 0.3]) {
    arrow.push(box(0.36, 0.13, 0.08, x, 1.16, 0, 0xcf3f27, -0.82), box(0.36, 0.13, 0.08, x, 0.94, 0, 0xcf3f27, 0.82));
  }
  const tier = (r: number, h: number, y: number, turn: number, grey: number, sides = 8) => {
    const g = new ConeGeometry(r, h, sides, 1).rotateY(turn);
    const p = g.attributes.position;
    // Droopy, uneven hem.
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0) {
        const a = Math.atan2(p.getX(i), p.getZ(i));
        const k = 1 + 0.13 * Math.sin(a * 4 + y * 3);
        p.setXYZ(i, p.getX(i) * k, p.getY(i) - 0.14 * Math.sin(a * 4 + y * 3), p.getZ(i) * k);
      }
    }
    return paint(g.translate(0, y, 0), grey);
  };
  const birchBark = 0xeeeae0;
  const parts: Part[] = [
    { kind: 'spruce', role: 'plain', lod: 'near', geometry: merge([pole(0.24, 0.12, 1.8, bark)]) },
    {
      kind: 'spruce',
      role: 'needle',
      lod: 'near',
      geometry: soften(merge([tier(1.75, 2.1, 1.9, 0, 0xc4c4c4), tier(1.45, 1.9, 3.0, 0.5, 0xd8d8d8), tier(1.1, 1.8, 4.1, 1, 0xececec), tier(0.72, 1.8, 5.3, 1.6, 0xffffff)]), 2.6, 0.45),
    },
    { kind: 'spruce', role: 'needle', lod: 'far', geometry: soften(merge([tier(1.65, 3.2, 2.3, 0, 0xcccccc, 5), tier(1.05, 3, 4.5, 0.6, 0xf6f6f6, 5)]), 2.6, 0.45) },

    { kind: 'pine', role: 'plain', lod: 'near', geometry: merge([pole(0.22, 0.13, 5.2, 0xb5754a, 6), branch(1.3, 4.0, 0.6, 1.0, 0xa06a45), branch(1.2, 4.4, 3.4, 0.9, 0xa06a45)]) },
    { kind: 'pine', role: 'needle', lod: 'near', geometry: crown(5.4, [blob(1.35, 0.1, 5.5, 0, 0.62, 0xe4e4e4), blob(1.0, -0.9, 4.9, 0.4, 0.55, 0xcfcfcf), blob(0.95, 0.8, 4.7, -0.5, 0.55, 0xcfcfcf), blob(0.8, 0, 6.3, 0.1, 0.7, 0xffffff)]) },
    { kind: 'pine', role: 'plain', lod: 'far', geometry: merge([pole(0.22, 0.14, 4.8, 0xb5754a, 3)]) },
    { kind: 'pine', role: 'needle', lod: 'far', geometry: crown(5.4, [blob(1.7, 0, 5.5, 0, 0.72, 0xe8e8e8, 0)]) },

    {
      kind: 'birch',
      role: 'plain',
      lod: 'near',
      geometry: merge([
        pole(0.17, 0.08, 4.2, birchBark, 6),
        ...[0.7, 1.35, 1.9, 2.7].map((y, i) => box(0.2, 0.09, 0.12, (i % 2 ? 1 : -1) * 0.09, y, 0.1, 0x34322f)),
        branch(1.8, 2.4, 0.4, 0.6, 0xd6d0c4, 0.05),
        branch(1.6, 2.8, 2.5, 0.55, 0xd6d0c4, 0.05),
        branch(1.5, 3.1, 4.4, 0.65, 0xd6d0c4, 0.05),
        branch(1.6, 3.5, 5.6, 0.2, 0xd6d0c4, 0.05),
      ]),
    },
    { kind: 'birch', role: 'leaf', lod: 'near', geometry: crown(4, [blob(1.15, 0.1, 3.5, 0, 1.15, 0xd8d8d8), blob(0.95, -0.55, 4.5, 0.3, 1.1, 0xf0f0f0), blob(0.8, 0.5, 4.7, -0.3, 1.1, 0xe6e6e6), blob(0.65, 0, 5.6, 0, 1.2, 0xffffff)]) },
    { kind: 'birch', role: 'plain', lod: 'far', geometry: merge([pole(0.17, 0.1, 3, birchBark, 3)]) },
    { kind: 'birch', role: 'leaf', lod: 'far', geometry: crown(4, [blob(1.25, 0, 4.2, 0, 1.45, 0xececec, 0)]) },

    {
      kind: 'oak',
      role: 'plain',
      lod: 'near',
      geometry: merge([pole(0.42, 0.24, 2.6, 0x7a5c42, 7), branch(2, 2.1, 0.3, 0.9, 0x7a5c42, 0.14), branch(1.9, 2.3, 2.4, 0.85, 0x7a5c42, 0.13), branch(1.9, 2.4, 4.3, 0.8, 0x7a5c42, 0.13), branch(1.9, 2.5, 5.4, 0.25, 0x7a5c42, 0.12)]),
    },
    {
      kind: 'oak',
      role: 'leaf',
      lod: 'near',
      geometry: crown(3.6, [blob(1.6, 0, 4.3, 0, 0.85, 0xf2f2f2), blob(1.25, -1.4, 3.6, 0.4, 0.8, 0xd6d6d6), blob(1.25, 1.35, 3.7, -0.3, 0.8, 0xdedede), blob(1.1, 0.2, 3.5, 1.3, 0.8, 0xcccccc), blob(1.1, -0.1, 3.5, -1.3, 0.8, 0xcccccc), blob(1.05, 0.3, 5.3, 0.1, 0.85, 0xffffff)]),
    },
    { kind: 'oak', role: 'plain', lod: 'far', geometry: merge([pole(0.4, 0.26, 2.6, 0x7a5c42, 3)]) },
    { kind: 'oak', role: 'leaf', lod: 'far', geometry: crown(3.6, [blob(2.3, 0, 4.1, 0, 0.78, 0xe8e8e8, 0)]) },

    {
      kind: 'dead',
      role: 'plain',
      geometry: merge([pole(0.24, 0.05, 5, 0x9a9084, 5), branch(1.6, 2.3, 0.7, 0.9, 0x9a9084), branch(1.3, 3.0, 3.2, 0.8, 0x9a9084), branch(1.1, 3.6, 5, 0.7, 0x9a9084)]),
    },
    { kind: 'rock', role: 'stone', geometry: paint(new DodecahedronGeometry(0.85, 0).scale(1.1, 0.8, 0.95).translate(0, 0.25, 0), 0xffffff) },
    { kind: 'bush', role: 'bush', lod: 'far', geometry: crown(0.3, [blob(0.74, 0.03, 0.3, 0, 0.72, 0xf0f0f0, 0)]) },
    { kind: 'bush', role: 'bush', lod: 'near', geometry: crown(0.3, [blob(0.62, 0, 0.32, 0, 0.8, 0xe0e0e0), blob(0.45, 0.46, 0.28, 0.2, 0.85, 0xffffff), blob(0.4, -0.4, 0.22, -0.2, 0.85, 0xeeeeee)]) },
    { kind: 'stump', role: 'plain', geometry: merge([paint(new CylinderGeometry(0.3, 0.4, 0.55, 7).translate(0, 0.18, 0), 0x6f5038), paint(new CylinderGeometry(0.27, 0.27, 0.03, 7).translate(0, 0.46, 0), 0xd9b98a)]) },
    {
      kind: 'mushroom',
      role: 'mushroom',
      geometry: merge([
        ...[[0, 0, 1], [0.26, 0.14, 0.7], [-0.16, 0.22, 0.55]].flatMap(([x, z, k]) => [
          paint(new CylinderGeometry(0.05 * k, 0.07 * k, 0.26 * k, 5).translate(x, 0.12 * k, z), 0xf3ead8),
          paint(new ConeGeometry(0.2 * k, 0.17 * k, 7).translate(x, 0.32 * k, z), 0xcf3a26),
        ]),
      ]),
    },
    { kind: 'haystack', role: 'hay', geometry: soften(merge([paint(new CylinderGeometry(1.35, 1.6, 1.5, 9).translate(0, 0.6, 0), 0xdddddd), paint(new ConeGeometry(1.5, 1.5, 9).translate(0, 2.05, 0), 0xffffff)]), 0.8, 0.4) },
    { kind: 'post', role: 'plain', geometry: merge([box(0.12, 1, 0.12, 0, 0.42, 0, 0xf1eee2), box(0.13, 0.18, 0.13, 0, 0.74, 0, 0xc8402b)]) },
    {
      kind: 'fence',
      role: 'plain',
      geometry: merge([box(0.14, 1.15, 0.14, 0, 0.45, -1.9, 0x8a6a45), box(0.07, 0.14, 4.05, 0, 0.85, 0, 0xa5825a), box(0.07, 0.14, 4.05, 0, 0.45, 0, 0x9a7850)]),
    },
    { kind: 'arrow', role: 'plain', geometry: merge(arrow) },
    {
      kind: 'tape',
      role: 'plain',
      geometry: merge([box(0.07, 1.1, 0.07, 0, 0.45, -1.95, 0x54585a), ...Array.from({ length: 8 }, (_, i) => box(0.03, 0.13, 0.51, 0, 0.88, -1.78 + i * 0.51, i % 2 ? 0xf4f1e6 : 0xd8382b))]),
    },
    {
      kind: 'tent',
      role: 'plain',
      geometry: merge([
        ...[[1.4, 1.4], [-1.4, 1.4], [-1.4, -1.4], [1.4, -1.4]].map(([x, z]) => box(0.08, 2.4, 0.08, x, 1, z, 0xdfe3e2)),
        paint(new ConeGeometry(2.2, 0.95, 4).rotateY(Math.PI / 4).translate(0, 2.65, 0), 0xf7c92b),
        box(3.0, 0.3, 3.0, 0, 2.1, 0, 0xf4f1e6),
        box(2, 0.08, 0.8, 0, 0.8, 0.5, 0x8a6a45),
      ]),
    },
    {
      kind: 'banner',
      role: 'plain',
      geometry: merge([box(0.08, 2.4, 0.08, 0, 1.0, -1.2, 0x54585a), box(0.08, 2.4, 0.08, 0, 1.0, 1.2, 0x54585a), box(0.06, 1.0, 2.4, 0, 1.6, 0, 0x1f6f78), box(0.075, 0.24, 2.4, 0, 1.72, 0, 0xf7c92b), box(0.075, 0.16, 2.4, 0, 1.36, 0, 0xf4f1e6)]),
    },
    {
      kind: 'pole',
      role: 'plain',
      geometry: merge([pole(0.17, 0.11, 7.4, 0x74604c, 6), box(1.7, 0.13, 0.13, 0, 6.7, 0, 0x74604c), ...[-0.72, 0.72, 0].map((x) => box(0.1, 0.2, 0.1, x, x === 0 ? 7.45 : 6.86, 0, 0xdfe8ea))]),
    },
    ...newPlants(),
    ...houseParts(),
  ];
  // Every part needs the same attributes, whichever way it was made.
  for (const p of parts) if (!p.geometry.attributes.normal) p.geometry.setAttribute('normal', new BufferAttribute(new Float32Array(p.geometry.attributes.position.count * 3), 3));
  return parts;
}
