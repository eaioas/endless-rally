import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, IcosahedronGeometry, TorusGeometry } from 'three';
import { approach, clamp, lerp, mulberry32, smoothstep } from '../../core/rng';
import { FIELD, MOONS, RINGS, TILT, flattened } from '../../world/finds';
import type { PropKind } from '../../world/props';
import type { LiveDesign, Puppet } from '../life/living';
import type { Part } from '../propShapes';
import { ball, bar, blob, box, cone, cyl, lying, merge, paint, taper } from '../shapes';
import { part } from './common';

/** Finds of the woods, the steppe, the lakes, the taiga, the red rocks and the desert: each stands only at home. */

type V3 = [number, number, number];
const TAU = Math.PI * 2;

/** A loose list of triangles, each with its own colour. */
function facets(tris: [V3, V3, V3, number][]): BufferGeometry {
  const pos = new Float32Array(tris.length * 9);
  const col = new Float32Array(tris.length * 9);
  const c = new Color();
  tris.forEach(([a, b, d, hex], i) => {
    pos.set([...a, ...b, ...d], i * 9);
    c.setHex(hex);
    for (let k = 0; k < 3; k++) c.toArray(col, i * 9 + k * 3);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A round thing turned on a lathe: rings of [height, radius, colour of the band above]. */
function turned(rings: [y: number, r: number, hex: number][], sides: number): BufferGeometry {
  const tris: [V3, V3, V3, number][] = [];
  for (let k = 0; k + 1 < rings.length; k++) {
    const [y0, r0, hex] = rings[k];
    const [y1, r1] = rings[k + 1];
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * TAU, ((i + 1) / sides) * TAU];
      const at = (w: number, r: number, y: number): V3 => [Math.sin(w) * r, y, Math.cos(w) * r];
      if (r0 > 0) tris.push([at(a, r0, y0), at(b, r0, y0), at(b, r1, y1), hex]);
      if (r1 > 0) tris.push([at(a, r0, y0), at(b, r1, y1), at(a, r1, y1), hex]);
    }
  }
  return facets(tris);
}

/** A bent thing of round section that gets thinner: a bone, a rod, a claw. */
function tube(path: V3[], radii: number[], hex: number | number[], sides = 6, caps = true): BufferGeometry {
  const rings: V3[][] = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    let [tx, ty, tz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(tx, ty, tz) || 1;
    [tx, ty, tz] = [tx / l, ty / l, tz / l];
    // Two directions across the way.
    let [ux, uy, uz] = Math.abs(ty) < 0.9 ? [tz, 0, -tx] : [0, -tz, ty];
    const m = Math.hypot(ux, uy, uz) || 1;
    [ux, uy, uz] = [ux / m, uy / m, uz / m];
    const [vx, vy, vz] = [ty * uz - tz * uy, tz * ux - tx * uz, tx * uy - ty * ux];
    const r = radii[Math.min(i, radii.length - 1)];
    return Array.from({ length: sides }, (_, k): V3 => {
      const w = (k / sides) * TAU;
      const [c, s] = [Math.cos(w) * r, Math.sin(w) * r];
      return [p[0] + ux * c + vx * s, p[1] + uy * c + vy * s, p[2] + uz * c + vz * s];
    });
  });
  const tris: [V3, V3, V3, number][] = [];
  const tone = (i: number) => (typeof hex === 'number' ? hex : hex[i % hex.length]);
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < sides; k++) {
      const n = (k + 1) % sides;
      tris.push([rings[i][k], rings[i][n], rings[i + 1][n], tone(i)], [rings[i][k], rings[i + 1][n], rings[i + 1][k], tone(i)]);
    }
  }
  if (caps) {
    const last = rings.length - 1;
    for (let k = 1; k + 1 < sides; k++) tris.push([rings[0][0], rings[0][k + 1], rings[0][k], tone(0)], [rings[last][0], rings[last][k], rings[last][k + 1], tone(last - 1)]);
  }
  return facets(tris);
}

/** A block of rock: an uneven many-sided prism with a slightly uneven top. */
function rock(x: number, y0: number, z: number, rx: number, rz: number, h: number, hex: number, seed: number, sides = 9, pinch = 0.86): BufferGeometry {
  const rng = mulberry32(seed);
  const low: V3[] = [];
  const high: V3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = ((i + rng() * 0.5) / sides) * TAU;
    const k = 0.84 + rng() * 0.3;
    low.push([x + Math.sin(a) * rx * k, y0, z + Math.cos(a) * rz * k]);
    const t = k * pinch * (0.9 + rng() * 0.16);
    high.push([x + Math.sin(a) * rx * t, y0 + h * (0.86 + rng() * 0.28), z + Math.cos(a) * rz * t]);
  }
  const tris: [V3, V3, V3, number][] = [];
  const mid: V3 = [x, y0 + h * 1.08, z];
  for (let i = 0; i < sides; i++) {
    const n = (i + 1) % sides;
    tris.push([low[i], low[n], high[n], hex], [low[i], high[n], high[i], hex], [high[i], high[n], mid, hex]);
  }
  return facets(tris);
}

/** A thin slanting board between two points of a plane facing +z. */
const plank = (x0: number, y0: number, x1: number, y1: number, wide: number, deep: number, z: number, hex: number) =>
  box(Math.hypot(x1 - x0, y1 - y0), wide, deep, (x0 + x1) / 2, (y0 + y1) / 2, z, hex, Math.atan2(y1 - y0, x1 - x0));

// ---------------------------------------------------------------- The hut on hen's legs

const LOG = [0x8a5a34, 0x7a4d2d, 0x966540];
const LOG_END = 0xd3a873;
const SHINGLE = [0x5d6b3a, 0x6f7f3f, 0x55482f, 0x748a44];
const CARVED = 0xcfc09c;
const BLUE = 0x3d7d9a;
const RED = 0xb8432f;
const LEG = 0xe0a53a;
const LEG_DARK = 0xc4862a;
const CLAW = 0x3b3029;

const WALL = { half: 1.7, deep: 1.45 };
/** Where the eaves and the ridge of the roof are. */
const EAVE = 2.35;
const RIDGE = 3.9;
const WINDOWS: [x: number, y: number][] = [[-1.0, 1.35], [1.05, 1.42]];

/** The house itself: y = 0 is the underside of its floor. */
function house(): BufferGeometry {
  const { half: w, deep: d } = WALL;
  const rng = mulberry32(5101);
  const parts: BufferGeometry[] = [box(3.5, 0.2, 3.0, 0, 0.1, 0, 0x5a3d27)];
  /** A log lying along x or z, pale where it was sawn. */
  const log = (long: number, x: number, y: number, z: number, along: 'x' | 'z', hex: number, ends = true) => {
    const h = long / 2;
    const at = (t: number): V3 => (along === 'x' ? [x + t, y, z] : [x, y, z + t]);
    const bark = tube([at(-h), at(h)], [0.15], hex, 6, false);
    if (!ends) return bark;
    const cut: [V3, V3, V3, number][] = [];
    for (const s of [-1, 1]) {
      const rim = Array.from({ length: 6 }, (_, k): V3 => {
        const [c, d] = [Math.cos((k / 6) * TAU) * 0.13, Math.sin((k / 6) * TAU) * 0.13];
        return along === 'x' ? [x + s * h, y + c, z + d] : [x + d, y + c, z + s * h];
      });
      for (let k = 1; k < 5; k++) cut.push((along === 'x') === s > 0 ? [rim[0], rim[k], rim[k + 1], LOG_END] : [rim[0], rim[k + 1], rim[k], LOG_END]);
    }
    return merge([bark, facets(cut)]);
  };
  for (let i = 0; i < 8; i++) {
    const y = 0.32 + i * 0.27;
    const hex = LOG[i % 3];
    for (const s of [1, -1]) parts.push(log(2 * w + 0.46, 0, y, s * d, 'x', hex), log(2 * d + 0.44, s * w, y + 0.13, 0, 'z', LOG[(i + 1) % 3]));
  }
  // Gables of shorter and shorter logs, with a round loft window.
  for (const s of [1, -1]) {
    for (let i = 0; i < 4; i++) {
      const y = 2.5 + i * 0.27;
      const long = 2 * w * (1 - (y - EAVE + 0.12) / (RIDGE - EAVE));
      parts.push(log(long, 0, y, s * d, 'x', LOG[i % 3], false));
    }
  }
  parts.push(lying(0.34, 0.1, 0, 2.85, d + 0.14, 'z', CARVED, 8), lying(0.24, 0.12, 0, 2.85, d + 0.15, 'z', 0x2a2019, 8));
  // The roof: rows of mossy shingles, each a little askew.
  const out = w + 0.45;
  const slope = Math.atan2(RIDGE - EAVE, w);
  for (const s of [1, -1]) {
    for (let row = 0; row < 6; row++) {
      const t = row / 6;
      const x = s * lerp(out + 0.05, 0.16, t);
      const y = lerp(EAVE - 0.3, RIDGE + 0.06, t);
      for (let k = 0; k < 5; k++) {
        const z = -1.6 + k * 0.8 + (row % 2 ? 0.14 : -0.06);
        const long = 0.56 + rng() * 0.12;
        const hex = SHINGLE[Math.floor(rng() * (row < 2 ? 4 : 3))];
        parts.push(box(long, 0.085, 0.78, 0, 0, 0, hex).rotateZ(-s * (slope - 0.07 + (rng() - 0.5) * 0.08)).translate(x - s * 0.16, y + 0.12, z));
      }
    }
    // Carved boards along the gable, with little teeth.
    for (const front of [1, -1]) {
      const z = front * (d + 0.62);
      parts.push(plank(s * out, EAVE - 0.3, 0, RIDGE + 0.12, 0.2, 0.08, z, CARVED));
      for (let i = 1; i < 7; i++) {
        const t = i / 7;
        parts.push(box(0.12, 0.12, 0.05, s * lerp(out, 0, t), lerp(EAVE - 0.3, RIDGE + 0.12, t) - 0.15, z, CARVED, Math.PI / 4));
      }
    }
  }
  // The ridge log ends in a horse's head.
  parts.push(lying(0.14, 2 * d + 1.2, 0, RIDGE + 0.14, 0, 'z', 0x5a3d27, 6));
  parts.push(tube([[0, RIDGE + 0.14, d + 0.5], [0, RIDGE + 0.52, d + 0.78], [0, RIDGE + 0.78, d + 0.8], [0, RIDGE + 0.62, d + 1.14]], [0.15, 0.12, 0.13, 0.07], 0xa4713f, 5));
  for (const x of [-0.07, 0.07]) parts.push(cone(0.04, 0.18, x, RIDGE + 0.86, d + 0.74, 0x5a3d27, 4));
  // A crooked pipe.
  const brick = [0xa65a45, 0x94503e];
  parts.push(box(0.42, 0.62, 0.42, -0.95, 3.3, -0.5, brick[0], 0.1), box(0.4, 0.52, 0.4, -1.05, 3.83, -0.5, brick[1], 0.26), box(0.38, 0.46, 0.38, -1.12, 4.27, -0.5, brick[0], -0.05), box(0.54, 0.12, 0.54, -1.12, 4.54, -0.5, 0x4a423c, -0.05));
  // Window frames with a little roof and sill, painted white and blue.
  for (const [x, y] of WINDOWS) {
    parts.push(box(0.86, 0.1, 0.12, x, y + 0.42, d + 0.17, CARVED), box(1.0, 0.11, 0.2, x, y - 0.43, d + 0.19, CARVED));
    for (const s of [1, -1]) parts.push(box(0.09, 0.84, 0.12, x + s * 0.39, y, d + 0.17, CARVED), plank(x + s * 0.52, y + 0.48, x, y + 0.74, 0.1, 0.1, d + 0.19, BLUE), box(0.1, 0.1, 0.06, x + s * 0.3, y - 0.55, d + 0.2, CARVED, Math.PI / 4));
    parts.push(ball(0.07, x, y + 0.57, d + 0.22, RED, 1, 1, 0.6, 0), box(0.12, 0.12, 0.06, x, y - 0.56, d + 0.2, BLUE, Math.PI / 4));
  }
  // A window at each side.
  for (const s of [1, -1]) {
    const x = s * (w + 0.16);
    parts.push(box(0.1, 0.1, 0.86, x, 1.82, -0.15, CARVED), box(0.14, 0.11, 0.96, x, 1.0, -0.15, CARVED), box(0.1, 0.9, 0.09, x, 1.4, 0.26, BLUE), box(0.1, 0.9, 0.09, x, 1.4, -0.56, BLUE));
  }
  // The porch: a floor, two turned posts, a little roof, a railing and three steps into the air.
  const front = d + 0.1;
  parts.push(box(1.4, 0.12, 0.9, 0, 0.2, front + 0.42, 0x9a6b3f));
  parts.push(box(0.72, 1.5, 0.1, 0, 1.01, d + 0.14, 0x4f7a5a), box(0.86, 0.12, 0.14, 0, 1.82, d + 0.16, CARVED), ball(0.055, 0.22, 0.98, d + 0.22, 0xf2c14e, 1, 1, 1, 0));
  for (const y of [0.62, 1.4]) parts.push(box(0.64, 0.07, 0.12, 0, y, d + 0.15, 0x3f6147));
  for (const x of [-0.64, 0.64]) {
    parts.push(cyl(0.07, 0.07, 1.62, x, 0.22, front + 0.8, CARVED, 6), ball(0.11, x, 0.95, front + 0.8, RED, 1, 1.3, 1, 0));
    parts.push(box(0.07, 0.07, 0.7, x, 0.82, front + 0.45, CARVED), box(0.05, 0.56, 0.05, x, 0.52, front + 0.3, BLUE), box(0.05, 0.56, 0.05, x, 0.52, front + 0.55, BLUE));
  }
  for (const s of [1, -1]) parts.push(box(1.0, 0.09, 1.05, 0, 0, 0, SHINGLE[1]).rotateZ(-s * 0.42).translate(s * 0.44, 2.02, front + 0.45), plank(s * 0.92, 1.82, 0, 2.23, 0.12, 0.07, front + 0.99, CARVED));
  parts.push(cone(0.07, 0.24, 0, 2.2, front + 0.98, RED, 4));
  for (let i = 0; i < 3; i++) parts.push(box(0.82, 0.09, 0.3, 0, 0.05 - i * 0.25, front + 0.98 + i * 0.26, i % 2 ? 0x84572f : 0x9a6b3f));
  for (const x of [-0.45, 0.45]) parts.push(tube([[x, 0.2, front + 0.82], [x, -0.58, front + 1.58]], [0.05], 0x5a3d27, 4));
  // Straw and feathers hang out from under the floor.
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + 0.1;
    const x = clamp(Math.sin(a) * 2.6, -1.72, 1.72);
    const z = clamp(Math.cos(a) * 2.4, -1.48, 1.48);
    if (z > 1.3 && Math.abs(x) < 0.8) continue;
    parts.push(cone(0.13, 0.34 + (i % 3) * 0.1, 0, 0, 0, i % 3 ? 0xc99a4c : 0xa8652f, 3).rotateZ(Math.PI).translate(x, 0.12, z));
  }
  return merge(parts);
}

/** Snow on both slopes and on the pipe. */
function roofSnow(): BufferGeometry {
  const { half: w } = WALL;
  const out = w + 0.45;
  const slope = Math.atan2(RIDGE - EAVE, w);
  const long = Math.hypot(out, RIDGE - EAVE + 0.3);
  const parts: BufferGeometry[] = [];
  for (const s of [1, -1]) {
    parts.push(box(long * 0.8, 0.16, 3.6, 0, 0, 0, 0xf2f7fa).rotateZ(-s * slope).translate(s * out * 0.4, lerp(RIDGE, EAVE, 0.4) + 0.36, 0));
  }
  parts.push(lying(0.2, 4.0, 0, RIDGE + 0.24, 0, 'z', 0xffffff, 6), box(0.6, 0.14, 0.6, -1.12, 4.66, -0.5, 0xf4f8fb), box(1.3, 0.1, 0.5, 0, 2.3, WALL.deep + 0.55, 0xf2f7fa));
  return merge(parts);
}

/** One shutter, hinged at x = 0 and reaching to +x, with a carved diamond. */
const shutter = () =>
  merge([
    box(0.36, 0.78, 0.06, 0.18, 0, 0, BLUE),
    ...[0.31, -0.31].map((y) => box(0.34, 0.08, 0.09, 0.18, y, 0, CARVED)),
    box(0.16, 0.16, 0.08, 0.18, 0, 0, CARVED, Math.PI / 4),
    box(0.08, 0.08, 0.09, 0.18, 0, 0, RED, Math.PI / 4),
  ]);
/** A pane with its crossbars in front of it, so that the light shows in four squares. */
const pane = () => box(0.7, 0.74, 0.06, 0, 0, 0, 0xffffff);
const crossbars = () => merge([box(0.05, 0.74, 0.04, 0, 0, 0, CARVED), box(0.7, 0.05, 0.04, 0, 0, 0, CARVED)]);

const THIGH = 1.5;
const SHIN = 1.65;
/** From the hip down: a fluffy feathered leg. */
const thigh = () =>
  merge([
    tube([[0, 0, 0], [0, -0.75, 0], [0, -THIGH, 0]], [0.4, 0.3, 0.17], 0xa8652f, 6),
    ...Array.from({ length: 7 }, (_, i) => cone(0.14, 0.5, 0, 0, 0, i % 2 ? 0xc07c38 : 0x8d5227, 4).rotateX(Math.PI - 0.3).translate(0, -0.3 - (i % 3) * 0.2, 0.22).rotateY((i / 7) * TAU)),
    ball(0.17, 0, -THIGH, 0, LEG_DARK, 1, 1, 1, 0),
  ]);
/** From the joint down: yellow, ringed with scales. */
const shin = () => {
  const path: V3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= 9; i++) {
    const y = -(i / 9) * SHIN;
    path.push([0, y, 0], [0, y - (SHIN / 9) * 0.7, 0]);
    radii.push(0.16, 0.2);
  }
  path.length = radii.length = 19;
  return merge([
    tube(path, radii, [LEG, LEG_DARK], 6),
    ...Array.from({ length: 8 }, (_, i) => box(0.2, 0.13, 0.05, 0, -0.14 - i * 0.19, 0.2, 0xf0c058, 0)),
  ]);
};
/** Three toes forward, one back, each with a claw. y = 0 is the ground. */
const foot = () => {
  const toes: BufferGeometry[] = [ball(0.2, 0, 0.19, 0, LEG, 1, 0.8, 1, 0)];
  for (const [a, long] of [[-0.6, 0.9], [0, 1.1], [0.6, 0.9], [Math.PI, 0.6]]) {
    const at = (k: number, y: number): V3 => [Math.sin(a) * long * k, y, Math.cos(a) * long * k];
    toes.push(tube([at(0, 0.18), at(0.5, 0.22), at(0.95, 0.08)], [0.15, 0.11, 0.085], LEG, 5));
    toes.push(tube([at(0.92, 0.1), at(1.13, 0.13), at(1.28, 0.0)], [0.075, 0.05, 0.005], CLAW, 4));
  }
  return merge(toes);
};
const puff = () => paint(new IcosahedronGeometry(0.5, 1), 0xffffff);
const flame = () => merge([ball(0.05, 0, 0.14, 0, 0xfff3c0, 1, 1.7, 1, 0), box(0.06, 0.16, 0.06, 0, 0.02, 0, 0xf4efe0)]);

/** What lies around: a fence with pots on the stakes, a mortar with a broom, stumps and mushrooms. */
function hutYard(): Part[] {
  const rng = mulberry32(5102);
  const fence: BufferGeometry[] = [];
  const stakes: V3[] = [];
  // Behind and at the sides only: the way from the road is open.
  for (let i = 0; i <= 13; i++) {
    const a = lerp(Math.PI * 0.42, Math.PI * 1.58, i / 13);
    const [x, z] = [Math.sin(a) * 5.6, Math.cos(a) * 5.6];
    const h = 1.15 + rng() * 0.35;
    const lean = (rng() - 0.5) * 0.14;
    fence.push(box(0.14, h, 0.14, 0, h / 2, 0, 0x76563b).rotateZ(lean).translate(x, -0.05, z));
    stakes.push([x - Math.sin(lean) * h, h - 0.05, z]);
    // Pots and jugs dry on some of them.
    if (i % 3 === 1) {
      const [px, py, pz] = stakes[i];
      const hex = [0xb8653c, 0x8d4a30, 0xc98a52, 0x3f6e82, 0xb8653c][(i / 3) | 0];
      fence.push(turned([[0, 0.12, hex], [0.14, 0.26, hex], [0.32, 0.2, 0x5a3326], [0.4, 0.13, hex], [0.47, 0.16, hex], [0.47, 0, hex]], 8).translate(px, py - 0.04, pz));
    }
  }
  for (let i = 0; i < 13; i++) {
    for (const k of [0.45, 0.8]) fence.push(bar([stakes[i][0], stakes[i][1] * k, stakes[i][2]], [stakes[i + 1][0], stakes[i + 1][1] * k, stakes[i + 1][2]], 0.05, 0x8c6a48));
  }
  const STAVE = 0x8a5f3c;
  const mortar = merge([
    turned([[0, 0.5, STAVE], [0.14, 0.56, 0x4a4440], [0.24, 0.5, STAVE], [0.75, 0.62, STAVE], [1.02, 0.72, 0x4a4440], [1.14, 0.73, STAVE], [1.22, 0.74, 0x2e2118], [1.22, 0.6, 0x2e2118], [1.0, 0.54, 0x2e2118], [1.0, 0, 0x2e2118]], 10),
    // The pestle stands in it.
    tube([[0.1, 0.8, 0], [0.55, 2.0, 0.1]], [0.11, 0.08], 0xa4744a, 6),
    ball(0.12, 0.57, 2.06, 0.1, 0xa4744a, 1, 1, 1, 0),
  ]).translate(3.7, 0, 2.3);
  const broom = merge([
    tube([[0, 0.55, 0], [-0.5, 2.3, 0]], [0.045], 0xa4744a, 5),
    ...Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * TAU;
      return tube([[-0.02, 0.62, 0], [Math.sin(a) * 0.24 + 0.14, -0.02, Math.cos(a) * 0.24]], [0.05, 0.012], i % 2 ? 0xb08a48 : 0x8a6a34, 3);
    }),
    box(0.16, 0.1, 0.16, -0.01, 0.6, 0, RED, 0.27),
  ]).translate(4.55, 0, 1.5);
  const stump = (x: number, z: number, r: number, h: number) =>
    merge([cyl(r * 1.15, r, h, x, -0.05, z, 0x6d5238, 8), cyl(r * 0.96, r * 0.96, 0.03, x, h - 0.05, z, 0xcfa874, 8), cyl(r * 0.5, r * 0.5, 0.035, x, h - 0.05, z, 0xb98d58, 8), cone(r * 0.4, r * 0.8, x + r, -0.05, z, 0x6d5238, 4)]);
  const block = merge([stump(-3.8, 2.6, 0.45, 0.55), stump(-4.6, 0.6, 0.3, 0.38), stump(3.2, -3.3, 0.35, 0.5),
    // An axe left in the chopping block, and split wood.
    tube([[-3.8, 0.58, 2.6], [-3.35, 1.18, 2.75]], [0.04], 0xc69a62, 5), box(0.26, 0.2, 0.06, -3.8, 0.6, 2.6, 0x8b939a, 0.9),
    ...[0, 1, 2, 3, 4].map((i) => lying(0.13, 0.7, -4.5 + (i % 3) * 0.28 + (i > 2 ? 0.14 : 0), 0.1 + (i > 2 ? 0.22 : 0), 3.2, 'z', i % 2 ? 0xd3a873 : 0xa87a4c, 5))]);
  const fungi: BufferGeometry[] = [];
  for (const [cx, cz, n] of [[-3.0, 3.6, 5], [4.0, -0.6, 4], [-2.2, -4.0, 3], [2.4, 3.9, 3]]) {
    for (let i = 0; i < n; i++) {
      const [x, z] = [cx + (rng() - 0.5) * 1.1, cz + (rng() - 0.5) * 1.1];
      const r = 0.1 + rng() * 0.16;
      fungi.push(cyl(r * 0.4, r * 0.3, r * 1.6, x, -0.03, z, 0xf1e8d2, 6), turned([[r * 1.35, r * 0.3, 0xf1e8d2], [r * 1.35, r, 0xd63c2a], [r * 1.85, r * 0.72, 0xd63c2a], [r * 2.15, 0, 0xd63c2a]], 8).translate(x, 0, z));
      for (let k = 0; k < 4; k++) fungi.push(ball(r * 0.16, x + Math.sin(k * 1.8 + i) * r * 0.62, r * 1.9 - 0.02, z + Math.cos(k * 1.8 + i) * r * 0.62, 0xfaf4e4, 1, 0.5, 1, 0));
    }
  }
  return [
    part('legHut', 'plain', [...fence, mortar, broom, block]),
    part('legHut', 'cloth', fungi),
    part('legHut', 'bush', [blob(0.6, -5.2, 0.25, 2.6, 0.7, 0xe8e8e8), blob(0.45, -4.7, 0.2, -3.2, 0.7, 0xf6f6f6), blob(0.7, 1.2, 0.2, -5.0, 0.6, 0xdddddd), blob(0.4, 5.0, 0.15, 0.2, 0.7, 0xf0f0f0)]),
  ];
}

/** Pose of the house while its pieces are being placed. */
const pose = { y: 0, yaw: 0, roll: 0, at: [0, 0, 0] as V3 };
/** Where a point of the house is now. */
function on(x: number, y: number, z: number): V3 {
  const [c, s] = [Math.cos(pose.roll), Math.sin(pose.roll)];
  const [rx, ry] = [x * c - y * s, x * s + y * c];
  const [cy, sy] = [Math.cos(pose.yaw), Math.sin(pose.yaw)];
  pose.at[0] = cy * rx + sy * z;
  pose.at[1] = pose.y + ry;
  pose.at[2] = cy * z - sy * rx;
  return pose.at;
}

const shade = new Color();
/** For sizes that differ along the three ways. */
const size3: V3 = [1, 1, 1];
const sized = (x: number, y: number, z: number): V3 => {
  size3[0] = x;
  size3[1] = y;
  size3[2] = z;
  return size3;
};
const WARM = new Color(0xffc56b);
const GLASS = new Color(0x1c2a30);

/** Puts a piece that rides with the house. */
function aboard(puppet: Puppet, i: number, copy: number, x: number, y: number, z: number, ry = 0, size = 1, colour?: Color | number) {
  const p = on(x, y, z);
  puppet.put(i, copy, p[0], p[1], p[2], 0, pose.yaw + ry, pose.roll, size, colour);
}

/** Metres: it wakes when the car comes nearer than this and sleeps again beyond the other. */
const WAKE = 24;
const SLEEP = 34;

const legHut: LiveDesign = {
  parts: () => [
    { geometry: house(), look: 'plain' },
    { geometry: roofSnow(), look: 'plain' },
    { geometry: shutter(), look: 'plain', count: 4 },
    { geometry: pane(), look: 'glow', count: 4 },
    { geometry: thigh(), look: 'plain', count: 2 },
    { geometry: shin(), look: 'plain', count: 2 },
    { geometry: foot(), look: 'plain', count: 2 },
    { geometry: puff(), look: 'smoke', count: 10 },
    { geometry: flame(), look: 'glow', count: 1 },
    { geometry: crossbars(), look: 'plain', count: 4 },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near } = now;
    if (mind.up === undefined) Object.assign(mind, { up: 0, vel: 0, yaw: 0, spin: 0, awake: 0, open: 0, f0: 0, f1: 0, k0: 1, k1: 1, from0: 0, from1: 0, idle: 0, cluck: 4 });
    const was = mind.awake;
    if (near < WAKE) mind.awake = 1;
    else if (near > SLEEP) mind.awake = 0;
    if (was !== mind.awake) puppet.say('hutCreak', 0.9);
    // Shutters first, then the legs.
    mind.open = approach(mind.open, mind.awake, dt * 1.4);
    const goal = mind.awake && mind.open > 0.6 ? 1 : 0;
    // A soft spring: up with a little swing over the top.
    mind.vel += ((goal - mind.up) * 5 - mind.vel * 2.6) * dt;
    mind.up = clamp(mind.up + mind.vel * dt, -0.02, 1.15);
    const up = mind.up;
    // It turns its porch to the car, not too far and not too fast.
    const bearing = mind.awake && up > 0.6 ? clamp(Math.atan2(now.carX, now.carZ), -2.4, 2.4) : 0;
    const want = clamp((bearing - mind.yaw) * 1.6, -0.9, 0.9);
    mind.spin = approach(mind.spin, want, dt * 1.6);
    mind.yaw += mind.spin * dt * smoothstep(0.3, 0.8, up);
    // Feet step after the house, one at a time; standing, it shifts its weight now and then.
    mind.idle += dt;
    for (let k = 0; k < 2; k++) {
      const f = k ? 'f1' : 'f0';
      const t = k ? 'k1' : 'k0';
      const from = k ? 'from1' : 'from0';
      const other = k ? mind.k0 : mind.k1;
      const turn = mind.idle > 3.5 && k === (Math.floor(time / 3.5) & 1);
      if (mind[t] >= 1 && other >= 1 && up > 0.8 && (Math.abs(mind.yaw - mind[f]) > 0.22 || turn)) {
        mind[from] = mind[f];
        mind[f] = mind.yaw;
        mind[t] = 0;
        mind.idle = 0;
      }
      mind[t] = Math.min(1, mind[t] + dt * 2.4);
    }
    const breathe = Math.sin(time * 1.3) * 0.035 * (1 - up);
    pose.y = lerp(0.34, 2.45, up) + breathe + up * Math.sin(time * 1.9) * 0.05;
    pose.yaw = mind.yaw;
    pose.roll = Math.sin(time * 1.1) * 0.025 * up + ((mind.k0 < 1 ? Math.sin(mind.k0 * Math.PI) : 0) - (mind.k1 < 1 ? Math.sin(mind.k1 * Math.PI) : 0)) * 0.045;
    aboard(puppet, 0, 0, 0, 0, 0);
    if (now.winter > 0.5) aboard(puppet, 1, 0, 0, 0, 0);

    const night = smoothstep(0.35, 0.65, now.dark);
    const front = WALL.deep + 0.14;
    for (let k = 0; k < 2; k++) {
      const [x, y] = WINDOWS[k];
      const open = smoothstep(0, 1, mind.open);
      // Closed they cover the window, open they stand out from the wall.
      aboard(puppet, 2, k * 2, x - 0.36, y, front + 0.1, open * -2.75);
      aboard(puppet, 2, k * 2 + 1, x + 0.36, y, front + 0.1, Math.PI + open * 2.75);
      // Asleep only one candle; awake both windows are warm.
      const glow = Math.max(mind.open * (0.35 + 0.65 * night), k ? night * 0.55 : 0);
      aboard(puppet, 3, k, x, y, front, 0, 1, shade.copy(GLASS).lerp(WARM, glow));
      aboard(puppet, 9, k, x, y, front + 0.04);
    }
    for (let k = 0; k < 2; k++) {
      const s = k ? -1 : 1;
      aboard(puppet, 3, 2 + k, s * (WALL.half + 0.11), 1.4, -0.15, Math.PI / 2, 1, shade.copy(GLASS).lerp(WARM, Math.max(mind.open * 0.3, 0.8 * night)));
      aboard(puppet, 9, 2 + k, s * (WALL.half + 0.16), 1.4, -0.15, Math.PI / 2);
    }
    if (night > 0) aboard(puppet, 8, 0, WINDOWS[1][0], WINDOWS[1][1] - 0.3, front + 0.12, 0, 1 + 0.12 * Math.sin(time * 9) * Math.sin(time * 5.3), shade.setScalar(night));

    // Legs: the hip under the house, the foot on the ground, the joint bent backwards.
    for (let k = 0; k < 2; k++) {
      const s = k ? -1 : 1;
      const step = k ? mind.k1 : mind.k0;
      const stood = lerp(k ? mind.from1 : mind.from0, k ? mind.f1 : mind.f0, smoothstep(0, 1, step));
      const way = up > 0.8 ? stood : mind.yaw;
      const lift = step < 1 && up > 0.8 ? Math.sin(step * Math.PI) * 0.6 : 0;
      const hip = on(s * 1.05, 0.22, -0.15);
      const [hx, hy, hz] = hip;
      // Sitting, the feet come forward and show from under the floor.
      const ahead = lerp(1.0, 0.1, up);
      const wide = s * lerp(1.45, 1.2, up);
      const fx = Math.cos(way) * wide + Math.sin(way) * ahead;
      const fz = Math.cos(way) * ahead - Math.sin(way) * wide;
      const fy = lift + 0.18;
      const [sn, cs] = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
      const forward = (fx - hx) * sn + (fz - hz) * cs;
      const down = hy - fy;
      const reach = Math.hypot(forward, down);
      const d = clamp(reach, Math.abs(SHIN - THIGH) + 0.1, THIGH + SHIN - 0.02);
      const swing = Math.atan2(forward, down);
      const a = swing - Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
      const [kf, ky] = [Math.sin(a) * THIGH, hy - Math.cos(a) * THIGH];
      const b = Math.atan2(forward - kf, ky - fy);
      puppet.put(4, k, hx, hy, hz, -a, pose.yaw, 0);
      puppet.put(5, k, hx + sn * kf, ky, hz + cs * kf, -b, pose.yaw, 0);
      puppet.put(6, k, fx, lift, fz, lift * 0.7, way + s * 0.12, 0);
      if (step >= 1 && mind.landed !== k && up > 0.8 && Math.abs(mind.spin) > 0.2) {
        mind.landed = k;
        puppet.say('hutCreak', 0.35);
      }
    }
    // Smoke from the crooked pipe: it grows as it rises, thins out and leans with the wind, as over the villages.
    const pipe = on(-1.12, 4.65, -0.5);
    for (let i = 0; i < 10; i++) {
      const t = (time * 0.13 + i / 10) % 1;
      const drift = t * t * (2 + now.wind * 3);
      const size = (0.35 + t * 1.9) * Math.min(1, (1 - t) * 2.2) * Math.min(1, t * 12);
      puppet.put(7, i, pipe[0] + drift + Math.sin(time * 0.7 + i * 2) * 0.16 * t, pipe[1] + t * 5.5, pipe[2] + drift * 0.45, 0, i * 1.7 + time * 0.2, 0, size);
    }
    mind.cluck -= dt;
    if (mind.cluck < 0 && near < 40) {
      mind.cluck = mind.awake ? 5 + now.rng() * 2 + (time % 3) * 1.5 : 11 + (time % 7);
      puppet.say('hutCluck', mind.awake ? 0.8 : 0.3);
    }
  },
};

// ---------------------------------------------------------------- Circles in the field

/** The straw of the circles, lying flat. What still stands around it is grass of the meadow itself, see grass.ts. */
function field(): Part[] {
  const rng = mulberry32(5103);
  const slope = TILT.circles!;
  const ground = (z: number) => -slope * z;
  const SIDE = 0.62;
  const cols = Math.ceil((FIELD + 1) / SIDE);
  const rows = Math.ceil((FIELD + 1) / (SIDE * 0.866));
  /** Corners of a net of triangles. */
  interface Knot { x: number; z: number; d: number }
  const knots: Knot[][] = [];
  for (let j = -rows; j <= rows; j++) {
    const line: Knot[] = [];
    for (let i = -cols; i <= cols; i++) {
      let x = (i + (j & 1) * 0.5) * SIDE;
      let z = j * SIDE * 0.866;
      let r = Math.hypot(x, z);
      // What sticks out is pulled onto the circle, so the edge is round.
      if (r > FIELD) [x, z, r] = [(x * FIELD) / r, (z * FIELD) / r, FIELD];
      line.push({ x, z, d: Math.max(flattened(x, z), -1) });
    }
    knots.push(line);
  }
  const flat: [V3, V3, V3, number][] = [];
  // Well above the ground: what stands there is sunk a little into it.
  const up = (k: Knot): V3 => [k.x, ground(k.z) + 0.1, k.z];
  /** One triangle of the net: only what lies inside the pattern. */
  const lay = (tri: Knot[]) => {
    const lies: Knot[] = [];
    for (let i = 0; i < 3; i++) {
      const [a, b] = [tri[i], tri[(i + 1) % 3]];
      if (a.d <= 0) lies.push(a);
      if (a.d > 0 !== b.d > 0) {
        const t = a.d / (a.d - b.d);
        lies.push({ x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), d: 0 });
      }
    }
    for (let i = 1; i + 1 < lies.length; i++) flat.push([up(lies[0]), up(lies[i]), up(lies[i + 1]), 0xecd583]);
  };
  for (let j = 0; j + 1 < knots.length; j++) {
    const odd = (j - rows) & 1;
    for (let i = 0; i + 1 < knots[j].length; i++) {
      const [a, b, c, d] = [knots[j][i], knots[j][i + 1], knots[j + 1][i], knots[j + 1][i + 1]];
      for (const tri of odd ? [[a, d, b], [a, c, d]] : [[a, c, b], [b, c, d]]) {
        if (Math.hypot((tri[0].x + tri[1].x + tri[2].x) / 3, (tri[0].z + tri[1].z + tri[2].z) / 3) < FIELD - 0.08) lay(tri);
      }
    }
  }
  // The stems are combed along the rings, one way round in one ring and back in the next.
  const laid: [V3, V3, V3, number][] = [];
  const straw = (cx: number, cz: number, radius: number, a: number, long: number, turn: number, hex: number) => {
    const at = (da: number, dr: number): V3 => {
      const [x, z] = [cx + Math.sin(a + da) * (radius + dr), cz + Math.cos(a + da) * (radius + dr)];
      return [x, ground(z) + 0.15, z];
    };
    const [p, q] = [at(0, -0.08), at(0, 0.08)];
    const tip = at((turn * long) / Math.max(radius, 0.5), 0.07);
    laid.push(turn > 0 ? [p, q, tip, hex] : [q, p, tip, hex]);
  };
  const swirl = (cx: number, cz: number, inner: number, outer: number, turn: number) => {
    for (let r = Math.max(0.35, inner + 0.2); r < outer - 0.1; r += 0.36) {
      const n = Math.max(3, Math.round((TAU * r) / 0.95));
      for (let i = 0; i < n; i++) straw(cx, cz, r, (i / n) * TAU + r * 2.2 + rng() * 0.3, 0.9 + rng() * 0.35, turn, rng() < 0.5 ? 0xfbe9ac : 0xc4a454);
    }
  };
  swirl(0, 0, 0, 2.9, 1);
  swirl(0, 0, RINGS[0][0] - RINGS[0][1], RINGS[0][0] + RINGS[0][1], -1);
  swirl(0, 0, RINGS[1][0] - RINGS[1][1], RINGS[1][0] + RINGS[1][1], 1);
  MOONS.forEach(([a, far, size], i) => swirl(Math.sin(a) * far, Math.cos(a) * far, 0, size, i % 2 ? 1 : -1));
  // Under snow the straw is gone: the rings lie white between the dry stalks.
  const white = flat.map(([a, b, c]): [V3, V3, V3, number] => [[a[0], a[1] + 0.02, a[2]], [b[0], b[1] + 0.02, b[2]], [c[0], c[1] + 0.02, c[2]], 0xe8f0f8]);
  return [part('circles', 'cloth', [facets(flat), facets(laid)]), part('circles', 'snow', [facets(white)])];
}

/** Places of the lights: on the rings and in the little circles, in the order they light up. */
const GLIMS: [x: number, z: number, at: number][] = [
  [0, 0, 0],
  ...RINGS.flatMap(([r], k) => Array.from({ length: k ? 24 : 14 }, (_, i, ) => {
    const n = k ? 24 : 14;
    const a = (i / n) * TAU + 0.2;
    return [Math.sin(a) * r, Math.cos(a) * r, (k ? 0.66 : 0.33) + (i / n) * 0.25] as [number, number, number];
  })),
  ...MOONS.map(([a, far], i) => [Math.sin(a) * far, Math.cos(a) * far, 0.92 + i * 0.015] as [number, number, number]),
];

/** A soft round spot of light lying in the air, bright in the middle and nothing at the rim. */
function glimmer(r: number, k: number, sides = 8): BufferGeometry {
  const g = new BufferGeometry();
  const pos: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < sides; i++) {
    const [a, b] = [(i / sides) * TAU, ((i + 1) / sides) * TAU];
    pos.push(0, 0.1, 0, Math.sin(a) * r, 0, Math.cos(a) * r, Math.sin(b) * r, 0, Math.cos(b) * r);
    col.push(k, k, k, 0, 0, 0, 0, 0, 0);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

/** A shine around a point: balls inside each other, each hardly there. */
const halo = (r: number, k: number, detail = 1) =>
  merge([0.3, 0.52, 0.76, 1].map((s) => {
    const g = ball(r * s, 0, 0, 0, 0, 1, 1, 1, detail);
    const c = g.attributes.color;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, k * 0.75, k * 0.75, k * 0.75);
    return g;
  }));

const LIGHT = new Color(0xcfe8ff);

const circles: LiveDesign = {
  parts: () => [
    { geometry: ball(0.17, 0, 0, 0, 0xffffff, 1, 1, 1, 0), look: 'glow', count: GLIMS.length },
    { geometry: glimmer(1.3, 0.4), look: 'beam', count: GLIMS.length },
    { geometry: merge([0, 1, 2, 3, 4].map((i) => cone(0.035, 0.6 + (i % 3) * 0.12, Math.sin(i * 2.4) * 0.12, 0, Math.cos(i * 2.4) * 0.12, i % 2 ? 0xf2d277 : 0xd9ae4e, 3).rotateZ(Math.sin(i * 1.7) * 0.2))), look: 'soft', count: 18, shadow: false },
    { geometry: merge([box(0.13, 0.015, 0.05, 0, 0, 0, 0xf6e2a4)]), look: 'soft', count: 24, shadow: false },
  ],
  move: (now, puppet, mind) => {
    const slope = TILT.circles!;
    const { time, near } = now;
    const inside = Math.hypot(now.carX, now.carZ) < 4;
    mind.fast = approach(mind.fast ?? 0, inside && now.speed < 6 ? 1 : 0, now.dt * 0.8);
    mind.run = (mind.run ?? 0) + now.dt * lerp(0.22, 0.75, mind.fast);
    const night = smoothstep(0.35, 0.65, now.dark);
    if (night > 0) {
      for (let i = 0; i < GLIMS.length; i++) {
        const [x, z, at] = GLIMS[i];
        // A wave of light goes outwards along the rings.
        const phase = (((mind.run - at) % 1) + 1) % 1;
        const pulse = Math.max(0.16, Math.exp(-phase * 5) * smoothstep(0, 0.08, phase) * 1.6 + 0.6 * mind.fast * (0.5 + 0.5 * Math.sin(time * 4 - at * 9)));
        const y = -slope * z + 0.45 + Math.sin(time * 1.1 + i) * 0.08 + mind.fast * 0.4;
        const k = night * Math.min(1, pulse);
        puppet.put(0, i, x, y, z, 0, 0, 0, 0.35 + k * 0.75, shade.copy(LIGHT).multiplyScalar(0.25 + 0.75 * k));
        puppet.put(1, i, x, -slope * z + 0.2, z, Math.atan(slope), 0, 0, 0.6 + k * 0.6, shade.copy(LIGHT).multiplyScalar(k));
      }
    }
    // Stems round the middle shiver by themselves.
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      const [x, z] = [Math.sin(a) * 3.4, Math.cos(a) * 3.4];
      if (flattened(x, z) < 0.1) continue;
      const shiver = Math.sin(time * 11 + i * 2.7) * 0.09 * Math.max(0, Math.sin(time * 0.9 + i * 0.7)) * (near < 40 ? 1 : 0.4);
      puppet.put(2, i, x, -slope * z + 0.3, z, shiver, a, shiver * 0.6, 1.2, shade.setScalar(now.winter > 0.5 ? 1.3 : 1));
    }
    // And chaff turns slowly above the centre.
    if (night < 0.5 && now.winter < 0.5) {
      for (let i = 0; i < 24; i++) {
        const t = (time * 0.11 + i / 24) % 1;
        const a = time * (0.7 + mind.fast) + i * 2.4;
        const r = 0.4 + 1.9 * t + Math.sin(i * 5) * 0.2;
        puppet.put(3, i, Math.sin(a) * r, -slope * Math.cos(a) * r + 0.2 + t * (1.6 + mind.fast), Math.cos(a) * r, time * 3 + i, a, 0, Math.sin(t * Math.PI) * 1.2);
      }
    }
    mind.hum = (mind.hum ?? 0) - now.dt;
    if (mind.hum < 0 && near < 40) {
      mind.hum = 7 + (time % 4) * 1.4 - mind.fast * 3;
      puppet.say('fieldHum', 0.45 + 0.4 * mind.fast + 0.2 * night);
    }
  },
};

// ---------------------------------------------------------------- The giant's float

const POND = 7;
/** Where the tip of the rod is. */
const TIP: V3 = [-3.2, 15.5, -5.5];
/** Where the line comes out of the water and goes over the bank. */
const LEAVES_WATER: V3 = [-1.4, 0.12, -1.1];

function pondShore(): Part[] {
  const rng = mulberry32(5104);
  const stones: BufferGeometry[] = [];
  const reeds: BufferGeometry[] = [];
  const heads: BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * TAU;
    // The jetty comes down at the front.
    if (Math.abs(a - 0.55) < 0.14) continue;
    const r = POND + 0.15 + rng() * 0.45;
    const s = 0.28 + rng() * 0.34;
    stones.push(blob(s, Math.sin(a) * r, s * 0.15, Math.cos(a) * r, 0.62, rng() < 0.5 ? 0xf0f0f0 : 0xd2d2d2, 0));
  }
  // Reeds behind and at the sides: the view from the road stays open.
  for (const [a, n] of [[2.0, 16], [2.75, 22], [3.9, 18], [4.6, 14], [1.3, 9], [5.4, 9]]) {
    for (let i = 0; i < n; i++) {
      const at = a + (rng() - 0.5) * 0.55;
      const r = POND + (rng() - 0.3) * 1.2;
      const [x, z] = [Math.sin(at) * r, Math.cos(at) * r];
      const h = 0.9 + rng() * 1.1;
      const [lx, lz] = [(rng() - 0.5) * 0.4, (rng() - 0.5) * 0.4];
      reeds.push(tube([[x, 0, z], [x + lx, h, z + lz]], [0.035, 0.008], rng() < 0.5 ? 0xffffff : 0xdddddd, 3, false));
      if (i % 4 === 0) heads.push(cyl(0.075, 0.075, 0.36, x + lx * 0.8, h * 0.82, z + lz * 0.8, 0x6b4228, 6), cyl(0.012, 0.012, 0.18, x + lx * 0.8, h * 0.82 + 0.36, z + lz * 0.8, 0xc8b070, 3));
    }
  }
  // Lily pads with flowers.
  const lilies: BufferGeometry[] = [];
  const blooms: BufferGeometry[] = [];
  for (const [x, z, s] of [[-4.6, 2.6, 0.7], [-3.6, 3.9, 0.5], [-5.3, 0.9, 0.45], [4.8, -2.4, 0.65], [3.6, -4.1, 0.5], [3.4, 4.2, 0.4], [-2.2, -5.2, 0.55]]) {
    lilies.push(paint(new CylinderGeometry(s, s, 0.04, 10, 1, false, rng() * 6, 5.6).translate(x, 0.14, z), 0xffffff));
    if (s > 0.5) for (let k = 0; k < 7; k++) blooms.push(cone(0.09, 0.28, 0, 0, 0, k % 2 ? 0xffffff : 0xf6c6d8, 3).rotateX(0.75).rotateY((k / 7) * TAU).translate(x, 0.15, z), ball(0.07, x, 0.24, z, 0xf7c92b, 1, 0.7, 1, 0));
  }
  // A jetty with a tin of giant worms and a lantern: somebody comes here to fish.
  const jetty: BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) jetty.push(box(1.5, 0.1, 0.36, 0, 0.36, 8.3 - i * 0.42, i % 2 ? 0x8e6a48 : 0xa07a54, (rng() - 0.5) * 0.04));
  for (const z of [7.9, 6.3, 5.0]) for (const x of [-0.68, 0.68]) jetty.push(cyl(0.09, 0.09, 0.9, x, -0.25, z, 0x5e4430, 6));
  jetty.push(cyl(0.05, 0.05, 1.5, 0.68, 0.3, 5.0, 0x5e4430, 5), box(0.5, 0.05, 0.05, 0.45, 1.75, 5.0, 0x5e4430));
  jetty.push(box(0.26, 0.05, 0.26, 0.22, 1.62, 5.0, 0x2e3436), cone(0.19, 0.14, 0.22, 1.64, 5.0, 0x2e3436, 4), box(0.24, 0.04, 0.24, 0.22, 1.26, 5.0, 0x2e3436), bar([0.22, 1.62, 5.0], [0.22, 1.76, 5.0], 0.012, 0x2e3436));
  const tin = turned([[0, 0.42, 0x9aa6aa], [0.1, 0.44, 0xc8402b], [0.62, 0.44, 0x9aa6aa], [0.72, 0.45, 0x6e787c], [0.72, 0.38, 0x4a3526], [0.6, 0, 0x4a3526]], 10).translate(-0.42, 0.4, 7.6);
  jetty.push(tin, box(0.5, 0.04, 0.5, -0.42, 0.42, 6.75, 0xc7ced0, 0.02).rotateY(0.1));
  return [
    part('floater', 'stone', stones),
    part('floater', 'bush', reeds),
    part('floater', 'plain', [...heads, ...jetty]),
    part('floater', 'cloth', [...lilies.map((g) => paintOver(g, 0x4f8a3c)), ...blooms]),
    part('floater', 'window', [box(0.16, 0.3, 0.16, 0.22, 1.45, 5.0, 0xffffff)]),
    part('floater', 'plain', rod()),
  ];
}

function paintOver(g: BufferGeometry, hex: number): BufferGeometry {
  const c = new Color(hex);
  const a = g.attributes.color;
  for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b);
  return g;
}

/** A fishing rod as tall as the trees, leaning in from behind, with its reel. */
function rod(): BufferGeometry[] {
  const path: V3[] = [[8.4, -1.5, -10.5], [6.9, 4.5, -10.2], [4.8, 9.2, -9.2], [2.2, 12.6, -8], [-0.6, 14.7, -6.7], TIP];
  const out: BufferGeometry[] = [tube(path, [0.4, 0.32, 0.24, 0.17, 0.11, 0.05], 0xc59a56, 7)];
  // Bindings and rings for the line.
  for (let i = 1; i < 5; i++) out.push(tube([path[i], [lerp(path[i][0], path[i + 1][0], 0.07), lerp(path[i][1], path[i + 1][1], 0.07), path[i][2]]], [0.36 - i * 0.055], 0x6a2f26, 7));
  for (const i of [2, 3, 4, 5]) out.push(paint(new TorusGeometry(0.26 - i * 0.025, 0.04, 4, 10).rotateY(0.7).translate(path[i][0], path[i][1] - 0.3, path[i][2] + 0.1), 0x39444a));
  // A cork handle and a great reel.
  out.push(tube([[8.5, -1.5, -10.52], [7.6, 2.0, -10.35]], [0.55, 0.5], 0xd9b27a, 9));
  const [rx, ry, rz] = [6.75, 3.1, -9.9];
  out.push(lying(0.95, 0.16, rx, ry, rz - 0.34, 'z', 0x9aa6aa, 12), lying(0.95, 0.16, rx, ry, rz + 0.34, 'z', 0x9aa6aa, 12), lying(0.62, 0.6, rx, ry, rz, 'z', 0x3f6e82, 12), lying(0.2, 0.2, rx, ry, rz + 0.5, 'z', 0x39444a, 8), bar([rx, ry, rz + 0.56], [rx + 0.75, ry - 0.35, rz + 0.6], 0.07, 0x39444a), ball(0.18, rx + 0.78, ry - 0.36, rz + 0.66, 0xc8402b), bar([rx, ry, rz], [7.4, 2.9, -10.25], 0.12, 0x39444a));
  return out;
}

const RED_FLOAT = 0xd63b28;
const WHITE_FLOAT = 0xf3efe2;
/** y = 0 at the water line when it rests. */
const bobber = () =>
  merge([
    turned([[-1.5, 0, WHITE_FLOAT], [-1.0, 0.75, WHITE_FLOAT], [-0.1, 1.55, WHITE_FLOAT], [0.75, 1.82, 0x2b3236], [0.95, 1.83, RED_FLOAT], [1.9, 1.62, RED_FLOAT], [2.8, 1.05, RED_FLOAT], [3.35, 0.5, WHITE_FLOAT], [3.55, 0.24, WHITE_FLOAT]], 14),
    // The cane tip in bands.
    turned([[3.5, 0.17, 0xd9b26a], [4.3, 0.15, 0x2b3236], [4.45, 0.15, RED_FLOAT], [5.1, 0.13, WHITE_FLOAT], [5.6, 0.12, RED_FLOAT], [6.2, 0.1, RED_FLOAT]], 8),
    paint(new TorusGeometry(0.3, 0.06, 5, 10).rotateY(Math.PI / 2).translate(0, -1.65, 0), 0x39444a),
    // A shine on the lacquer.
    box(0.2, 0.7, 0.05, 0, 0, 0, 0xf49a86).rotateZ(0.2).rotateX(-0.38).translate(0, 0, 1.56).rotateY(0.6).translate(0, 1.75, 0),
  ]);
/** Water: rings of a disc, darker in the deep middle, lighter at the shore. */
const water = () => {
  const g = turned([[0.0, POND, 0xd2d2d2], [0.02, POND * 0.88, 0xb4b4b4], [0.03, POND * 0.55, 0xaaaaaa], [0.04, 0, 0xaaaaaa]], 36);
  return g;
};
const ripple = () => turned([[0.0, 1.0, 0xffffff], [0.02, 0.965, 0xffffff], [0.0, 0.93, 0xffffff]], 36);
const twine = () => paint(new CylinderGeometry(0.075, 0.075, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5), 0xe9e2cc);
const drop = () => paint(new IcosahedronGeometry(0.13, 0).scale(1, 1.5, 1), 0xffffff);
const worm = () => merge([tube([[0, 0, 0], [0.05, 0.35, 0.02], [0.2, 0.55, 0.06], [0.36, 0.5, 0.1]], [0.11, 0.11, 0.1, 0.09], [0xd98a80, 0xc9766f, 0xd98a80], 6), ball(0.025, 0.34, 0.58, 0.14, 0x2b1d1a, 1, 1, 1, 0), ball(0.025, 0.38, 0.57, 0.06, 0x2b1d1a, 1, 1, 1, 0)]);
const frog = () =>
  merge([
    ball(0.22, 0, 0.14, 0, 0x5f9a34, 1, 0.7, 1.15),
    ball(0.15, 0, 0.24, 0.17, 0x6fae3c, 1.1, 0.8, 1, 0),
    ...[-0.09, 0.09].flatMap((x) => [ball(0.065, x, 0.34, 0.2, 0xf4e27a, 1, 1, 1, 0), ball(0.03, x, 0.35, 0.26, 0x1b1b1b, 1, 1, 1, 0), ball(0.12, x * 2.2, 0.08, -0.1, 0x4d8030, 0.7, 0.6, 1.3, 0)]),
  ]);

/** A length of line from where it leaves the water to a point. */
function twined(puppet: Puppet, copy: number, x: number, y: number, z: number) {
  const dx = x - LEAVES_WATER[0];
  const dy = y - LEAVES_WATER[1];
  const dz = z - LEAVES_WATER[2];
  const long = Math.hypot(dx, dy, dz);
  puppet.put(2, copy, LEAVES_WATER[0], LEAVES_WATER[1], LEAVES_WATER[2], -Math.asin(dy / long), Math.atan2(dx, dz), 0, sized(1, 1, long));
}

const DAY_WATER = new Color(0x4f97b8);
const DUSK_WATER = new Color(0xb07a78);
const NIGHT_WATER = new Color(0x2c4a70);
const ICE = new Color(0xd4ecf6);
const NIGHT_TIP = new Color(0x9dff7a);

const floater: LiveDesign = {
  parts: () => [
    { geometry: water(), look: 'plain', shadow: false },
    { geometry: bobber(), look: 'soft', shadow: true },
    { geometry: twine(), look: 'plain', count: 3 },
    { geometry: ripple(), look: 'soft', count: 5, shadow: false },
    { geometry: drop(), look: 'soft', count: 12, shadow: false },
    { geometry: ball(0.22, 0, 0, 0, 0xffffff, 1, 1.4, 1, 1), look: 'glow' },
    { geometry: halo(1.3, 0.05), look: 'beam', count: 2 },
    { geometry: worm(), look: 'soft' },
    { geometry: frog(), look: 'soft' },
    { geometry: paint(new CylinderGeometry(2.5, 2.5, 0.02, 14), 0xffffff), look: 'plain', shadow: false },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near } = now;
    const night = smoothstep(0.35, 0.65, now.dark);
    const iced = now.winter > 0.5;
    // Somebody down there bites: little twitches, then under, then up with a jump.
    mind.wait = (mind.wait ?? 3) - dt * (near < 26 ? 1 : 0.15);
    if (mind.bite === undefined && mind.wait < 0) mind.bite = 0;
    let y = Math.sin(time * 1.3) * 0.14;
    let lean = Math.sin(time * 0.8) * 0.045;
    let splash = -1;
    let under = 0;
    if (mind.bite !== undefined) {
      const t = (mind.bite += dt);
      if (t < 1.4) {
        y -= Math.max(0, Math.sin(t * 11)) * 0.42 * (t < 0.5 || t > 0.8 ? 1 : 0.2);
        lean += Math.sin(t * 9) * 0.07;
      } else if (t < 3.2) {
        under = smoothstep(1.4, 2.0, t) * smoothstep(3.2, 2.9, t);
        y = lerp(y, -3.4, smoothstep(1.4, 2.0, t));
        lean = 0.4 * under;
      } else if (t < 6) {
        const u = t - 3.2;
        // Up with a jump, and it rocks itself quiet.
        y = lerp(-3.4, 0, smoothstep(0, 0.35, u)) + Math.sin(u * 5.5) * 1.5 * Math.exp(-u * 1.7);
        lean = 0.3 * Math.sin(u * 4.2) * Math.exp(-u * 1.2);
        splash = u;
      } else {
        delete mind.bite;
        mind.wait = 5 + (time % 5);
      }
      if (t >= 1.4 && !mind.gulp) {
        mind.gulp = 1;
        puppet.say('plop', 0.7);
      }
      if (t >= 3.3 && mind.gulp === 1) {
        mind.gulp = 2;
        puppet.say('plop', 1);
      }
    } else mind.gulp = 0;
    // In winter the float is held by the ice and only nods.
    if (iced) y *= 0.3;

    const hour = now.hour;
    const dusk = Math.max(0, 1 - Math.abs(hour - 19.3) / 1.8, 1 - Math.abs(hour - 6) / 1.5);
    shade.copy(DAY_WATER).lerp(DUSK_WATER, dusk).lerp(NIGHT_WATER, night);
    if (iced) shade.copy(ICE).multiplyScalar(1 - 0.25 * night);
    puppet.put(0, 0, 0, 0.09, 0, 0, 0, 0, 1, shade);
    if (iced) puppet.put(9, 0, 0, 0.125, 0, 0, 0, 0, 1, shade.setHex(0x1d3a4a));
    const x = Math.sin(time * 0.31) * 0.2;
    puppet.put(1, 0, x, y * 1.15 + 0.1, 0, -lean * 0.5, time * 0.05, lean, 1.15);
    // The line: from the foot of the float over the bank and up to the tip of the rod.
    twined(puppet, 0, TIP[0], TIP[1] - under * 0.8, TIP[2]);
    twined(puppet, 1, x, Math.max(0.1, y - 0.3) + 0.05, 0);

    if (!iced) {
      for (let i = 0; i < 3; i++) {
        const fast = mind.bite !== undefined;
        const t = (time * (fast ? 0.55 : 0.22) + i / 3) % 1;
        const r = 2.2 + t * (POND - 2.9);
        puppet.put(3, i, x, 0.125, 0, 0, 0, 0, sized(r, Math.max(0.05, 1 - t), r), shade.setHex(0xe6f6ff).multiplyScalar(0.9 - 0.6 * night).lerp(DAY_WATER, 0.35 + 0.65 * t));
      }
      if (splash >= 0 && splash < 1.1) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          const r = 1.9 + splash * (1.4 + (i % 3) * 0.5);
          const h = splash * (7 + (i % 4)) - splash * splash * 9;
          if (h > 0) puppet.put(4, i, Math.sin(a) * r, h, Math.cos(a) * r, 0, a, 0, 1.3 - splash, shade.setHex(0xe8f8ff).multiplyScalar(1 - 0.6 * night));
        }
      }
    }
    // The tip glows like a float for night fishing.
    // The lamp at the very top of the cane, turned with the float.
    const up = 6.25 * 1.15;
    const tilt = -lean * 0.5;
    const [ax, ay] = [-Math.sin(lean) * up, Math.cos(lean) * up];
    const az = ay * Math.sin(tilt);
    const spin = time * 0.05;
    const tx = x + ax * Math.cos(spin) + az * Math.sin(spin);
    const tz = az * Math.cos(spin) - ax * Math.sin(spin);
    const tip = y * 1.15 + 0.1 + ay * Math.cos(tilt);
    const pulse = 0.85 + 0.15 * Math.sin(time * 2.2);
    puppet.put(5, 0, tx, tip, tz, 0, 0, 0, 1, shade.setHex(0xd63b28).lerp(NIGHT_TIP, night));
    if (night > 0) {
      puppet.put(6, 0, tx, tip, tz, 0, 0, 0, pulse, shade.copy(NIGHT_TIP).multiplyScalar(night * pulse));
      puppet.put(6, 1, 0.22, 1.45, 5.0, 0, 0, 0, 0.7, shade.setHex(0xffb454).multiplyScalar(night * 1.6));
    }
    // A giant worm peeps out of the tin, and a frog sits and hops round to look.
    if (!iced) {
      const peep = smoothstep(-0.2, 0.6, Math.sin(time * 0.55)) * (near < 9 ? 0.25 : 1);
      puppet.put(7, 0, -0.45, 0.68 + peep * 0.35, 7.6, Math.sin(time * 2.3) * 0.12, Math.sin(time * 0.7) * 1.6, Math.sin(time * 1.9) * 0.18);
      const t = clamp((time % 9) / 0.6, 0, 1);
      const side = Math.floor(time / 9) & 1;
      const from = side ? 0.4 : -0.5;
      const to = side ? -0.5 : 0.4;
      puppet.put(8, 0, -4.6 + lerp(from, to, t) * 0.5, 0.15 + Math.sin(t * Math.PI) * 0.6, 2.6, 0, lerp(from, to, t) + 1.2, 0);
    }
  },
};

// ---------------------------------------------------------------- The warm stone

/** The stone itself: a lumpy dark icosahedron, half sunk. */
function cosmic(): { body: BufferGeometry; cracks: BufferGeometry } {
  const base = new IcosahedronGeometry(1, 1);
  const p = base.attributes.position;
  const rng = mulberry32(5105);
  const moved = new Map<string, V3>();
  const points: V3[] = [];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const key = `${x.toFixed(3)} ${y.toFixed(3)} ${z.toFixed(3)}`;
    let q = moved.get(key);
    if (!q) {
      const k = 0.74 + rng() * 0.48;
      q = [x * 2.1 * k, y * 1.55 * k + 0.75, z * 1.8 * k];
      moved.set(key, q);
    }
    points.push(q);
  }
  const tris: [V3, V3, V3, number][] = [];
  for (let i = 0; i < points.length; i += 3) tris.push([points[i], points[i + 1], points[i + 2], [0x4a4250, 0x383240, 0x5c5058][Math.floor(rng() * 3)]]);
  // Cracks run along the edges between facets: walks from the top downwards, forking.
  const corners = [...moved.values()];
  const near = (a: V3) => {
    const out: V3[] = [];
    for (const t of tris) {
      if (t[0] === a || t[1] === a || t[2] === a) for (const c of [t[0], t[1], t[2]] as V3[]) if (c !== a && !out.includes(c)) out.push(c);
    }
    return out;
  };
  const cracks: BufferGeometry[] = [];
  const done = new Set<string>();
  const lift = (a: V3): V3 => [a[0] * 1.025, (a[1] - 0.75) * 1.025 + 0.75, a[2] * 1.025];
  const starts = [...corners].sort((a, b) => b[1] - a[1]).slice(0, 3);
  starts.push([...corners].sort((a, b) => b[2] - a[2])[0], [...corners].sort((a, b) => b[0] - a[0])[0]);
  for (const start of starts) {
    let a = start;
    for (let k = 0; k < 6 && a[1] > 0.15; k++) {
      const next = near(a).sort((u, v) => u[1] - v[1] + (rng() - 0.5) * 1.6)[0];
      const key = [corners.indexOf(a), corners.indexOf(next)].sort().join(' ');
      if (!done.has(key)) {
        done.add(key);
        const wide = 0.085 - k * 0.01;
        const mid: V3 = [(a[0] + next[0]) / 2 + (rng() - 0.5) * 0.16, (a[1] + next[1]) / 2 + (rng() - 0.5) * 0.16, (a[2] + next[2]) / 2];
        cracks.push(tube([lift(a), lift(mid), lift(next)], [wide, wide * 0.85, wide * 0.7], [0xff7a1c, 0xffa53a], 4, false));
      }
      a = next;
    }
  }
  // A few bright pits.
  for (let i = 0; i < 7; i++) {
    const t = tris[Math.floor(rng() * tris.length)];
    const c: V3 = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, (t[0][2] + t[1][2] + t[2][2]) / 3];
    if (c[1] > 0.3) cracks.push(ball(0.11 + rng() * 0.08, ...lift(c), 0xffb14a, 1, 1, 1, 0));
  }
  return { body: facets(tris), cracks: merge(cracks) };
}

function crater(): Part[] {
  const rng = mulberry32(5106);
  const earth: BufferGeometry[] = [];
  // Scorched ground, black in the middle.
  earth.push(turned([[0.02, 5.6, 0x6e5034], [0.07, 4.2, 0x46342a], [0.1, 2.6, 0x2a201d], [0.11, 0, 0x2a201d]], 22));
  // A rim of earth thrown up: one uneven ridge, lower at the front so that the stone is seen.
  const N = 40;
  const ridge = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * TAU;
    const low = 1 - 0.6 * Math.max(0, Math.cos(a)) ** 3;
    return { a, h: (0.55 + rng() * 0.6) * low, r: 4.35 + rng() * 0.55, w: 0.75 + rng() * 0.35 };
  });
  const at = (i: number, k: 0 | 1 | 2 | 3): V3 => {
    const { a, h, r, w } = ridge[i % N];
    const [d, y] = k === 0 ? [r - w * 0.8, 0] : k === 1 ? [r - 0.1, h * 0.8] : k === 2 ? [r + 0.35, h] : [r + w + 0.5, 0];
    return [Math.sin(a) * d, y, Math.cos(a) * d];
  };
  const soil = [0x8a5f3e, 0x9a6c45, 0x7a5236];
  for (let i = 0; i < N; i++) {
    for (const [k, hex] of [[0, 0x5c4030], [1, soil[i % 3]], [2, soil[(i + 1) % 3]]] as const) {
      earth.push(facets([[at(i, k), at(i, k + 1 as 1), at(i + 1, k + 1 as 1), hex], [at(i, k), at(i + 1, k + 1 as 1), at(i + 1, k), hex]]));
    }
  }
  for (let i = 0; i < 34; i++) {
    const a = rng() * TAU;
    const r = 4.1 + rng() * 2.3;
    const s = 0.13 + rng() * 0.22;
    const onTop = r < 4.9 ? 0.45 * (1 - 0.6 * Math.max(0, Math.cos(a)) ** 3) : 0;
    earth.push(blob(s, Math.sin(a) * r, s * 0.3 + onTop, Math.cos(a) * r, 0.75, soil[i % 3], 0));
  }
  const stones: BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const a = rng() * TAU;
    const r = 3 + rng() * 4;
    const s = 0.14 + rng() * 0.3;
    stones.push(blob(s, Math.sin(a) * r, s * 0.3, Math.cos(a) * r, 0.7, 0xdddddd, 0));
  }
  // Dead spruces lie in a fan, their tops away from the blow. None across the way from the road.
  const wood: BufferGeometry[] = [];
  const needles: BufferGeometry[] = [];
  for (const [a, long, from] of [[1.15, 5, 5.5], [1.75, 6, 5.2], [2.35, 5.2, 5.9], [2.95, 6.4, 5.3], [3.5, 5, 6], [4.1, 6.2, 5.4], [4.7, 4.6, 5.8], [5.2, 5.4, 5.6]]) {
    const at = (k: number, y: number, side = 0): V3 => {
      const d = from + k * long;
      return [Math.sin(a) * d + Math.cos(a) * side, y, Math.cos(a) * d - Math.sin(a) * side];
    };
    const thick = 0.3 + rng() * 0.08;
    wood.push(tube([at(0, thick * 0.9), at(0.55, thick * 0.75), at(1, 0.12)], [thick, thick * 0.7, 0.04], 0x8a7568, 6));
    wood.push(tube([at(-0.02, thick * 0.9), at(0, thick * 0.9)], [thick * 0.92], 0xc9a577, 6));
    // Broken roots at the near end.
    for (let k = 0; k < 4; k++) wood.push(tube([at(0.02, thick), at(-0.1 - rng() * 0.06, thick + Math.sin(k * 1.7) * 0.5, Math.cos(k * 1.7) * 0.55)], [0.09, 0.02], 0x4e3f36, 4));
    for (let k = 0; k < 7; k++) {
      const t = 0.22 + k * 0.1;
      const s = k % 2 ? 1 : -1;
      const reach = (1 - t) * 1.4 + 0.3;
      const end = at(t + 0.14, 0.15 + rng() * 0.75, s * reach * (0.5 + rng() * 0.5));
      wood.push(tube([at(t, thick * 0.7), end], [0.085, 0.015], 0x9a8676, 4, false));
      if (k % 2 === 0 && k > 1) needles.push(cone(0.2, 0.55, 0, -0.1, 0, 0xffffff, 4).rotateX(1.57).rotateY(a + s * 0.6).translate(...end));
    }
    // A stump where it stood.
    if (rng() < 0.55) wood.push(cyl(0.28, 0.2, 0.5 + rng() * 0.6, ...at(-0.14, -0.05), 0x5c4c42, 7), cone(0.1, 0.5, at(-0.14, 0)[0] + 0.05, 0.5, at(-0.14, 0)[2], 0xc9a577, 3));
  }
  // Young shoots have already come up where it is warm.
  const shoots: BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU;
    const r = 2.9 + rng() * 1.2;
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    const s = 0.7 + rng() * 0.7;
    for (const side of [-1, 1]) shoots.push(cone(0.035 * s, 0.26 * s, 0, 0, 0, 0x8ccf4a, 3).rotateZ(side * 0.6).rotateY(a).translate(x, 0.07, z));
    if (i % 4 === 0) shoots.push(cyl(0.012, 0.012, 0.3, x, 0.06, z, 0x6aa83a, 3), ball(0.06, x, 0.38, z, 0xf2f2ff, 1, 0.8, 1, 0));
  }
  return [part('meteor', 'plain', [...earth, ...wood, ...shoots, cosmic().body]), part('meteor', 'stone', stones), part('meteor', 'needle', needles)];
}

const spark = () => paint(new IcosahedronGeometry(0.055, 0), 0xffc060);
/** A ragged wisp of steam: three small soft shines that overlap. */
const steam = () => merge([halo(0.3, 0.03, 0), halo(0.22, 0.03, 0).translate(0.24, 0.22, 0.08)]);

const meteor: LiveDesign = {
  parts: () => [
    { geometry: cosmic().cracks, look: 'glow' },
    { geometry: spark(), look: 'glow', count: 14 },
    { geometry: steam(), look: 'beam', count: 10 },
    { geometry: glimmer(4.6, 0.3, 16), look: 'beam' },
  ],
  move: (now, puppet, mind) => {
    const { time, near } = now;
    const night = smoothstep(0.35, 0.65, now.dark);
    // It breathes slowly, quicker and brighter when somebody stands close.
    mind.warm = approach(mind.warm ?? 0, near < 20 ? 1 : 0, now.dt * 0.5);
    mind.breath = (mind.breath ?? 0) + now.dt * lerp(1.1, 2.2, mind.warm);
    const breath = 0.5 + 0.5 * Math.sin(mind.breath);
    const k = lerp(0.55, 1, breath) * (0.85 + 0.15 * mind.warm);
    puppet.put(0, 0, 0, 0, 0, 0, 0, 0, 1, shade.setRGB(k, k * lerp(0.62, 0.95, breath), k * 0.8));
    puppet.put(3, 0, 0, 0.18, 0, 0, 0, 0, 0.92 + 0.08 * breath, shade.setHex(0xff6a1c).multiplyScalar((0.15 + 0.85 * night) * k));
    for (let i = 0; i < 14; i++) {
      const t = (time * (0.2 + (i % 3) * 0.05) + i * 0.381) % 1;
      const a = i * 2.4 + Math.sin(time * 0.7 + i) * 0.4;
      const r = 0.4 + (i % 4) * 0.35;
      puppet.put(1, i, Math.sin(a) * r + now.wind * t * t, 1.8 + t * (2 + mind.warm * 1.5), Math.cos(a) * r, t * 7, a, 0, Math.sin(t * Math.PI) * (near < 60 ? 1 : 0), shade.setRGB(1, 1 - t * 0.5, 1 - t));
    }
    // Snow and rain turn to steam on it.
    const wet = Math.max(now.rain, now.winter > 0.5 ? 0.7 : 0);
    const many = Math.round(4 + 6 * wet);
    for (let i = 0; i < many; i++) {
      const t = (time * 0.17 + i / many) % 1;
      const a = i * 2.4;
      puppet.put(2, i, Math.sin(a) * 1.1 + t * t * (0.5 + now.wind), 1.6 + t * 3.4, Math.cos(a) * 1.0, 0, a, 0, (0.4 + t * 1.5) * (1 + wet * 0.4), shade.setScalar(Math.sin(t * Math.PI) * lerp(1, 0.45, night) * (1 + wet * 0.5)));
    }
    mind.hiss = (mind.hiss ?? 1) - now.dt * (1 + wet);
    if (mind.hiss < 0 && near < 35) {
      mind.hiss = 4 + (time % 5);
      puppet.say('sizzle', 0.5 + 0.4 * wet);
    }
  },
};

// ---------------------------------------------------------------- The cart with gold

/** Top of the rails above the ground. */
const RAIL = 0.72;
const WOODS = [0x8a5c38, 0x77502f, 0x9a6b42];

function mine(): Part[] {
  const rng = mulberry32(5107);
  // A boulder of red rock in layers, with a flat face towards the road.
  const rocks = [
    rock(-2.55, -0.3, -4.2, 1.5, 1.7, 2.1, 0xf0f0f0, 1),
    rock(2.6, -0.3, -4.1, 1.55, 1.75, 1.8, 0xe4e4e4, 2),
    rock(0, -0.3, -5.6, 3.3, 2.2, 2.6, 0xdadada, 3, 11),
    rock(-0.2, 2.45, -4.6, 3.5, 2.3, 0.55, 0xb8b8b8, 4, 11, 1.02),
    rock(-0.4, 2.95, -4.8, 2.9, 2.0, 1.2, 0xf4f4f4, 5, 10),
    rock(-0.9, 4.1, -5.0, 2.3, 1.6, 0.4, 0xbcbcbc, 6, 9, 1.05),
    rock(-1.1, 4.45, -5.1, 1.6, 1.25, 1.25, 0xe8e8e8, 7, 8, 0.7),
    rock(2.3, 1.5, -5.0, 1.3, 1.3, 1.8, 0xcccccc, 8, 8, 0.75),
    rock(-3.9, -0.3, -2.9, 0.8, 0.8, 1.0, 0xdddddd, 9, 7, 0.7),
    rock(3.9, -0.3, -2.3, 0.7, 0.65, 0.75, 0xeeeeee, 10, 7, 0.7),
  ];
  for (let i = 0; i < 9; i++) rocks.push(blob(0.16 + rng() * 0.26, (rng() < 0.5 ? -1 : 1) * (1.6 + rng() * 3), 0.1, -2.2 + rng() * 2.6, 0.7, 0xdcdcdc, 0));
  const wood: BufferGeometry[] = [];
  const front = -2.2;
  // The mouth: a black hole in a frame of heavy timber.
  wood.push(box(2.1, 2.45, 0.5, 0, 1.15, front - 0.45, 0x0d0a09));
  for (const s of [1, -1]) {
    wood.push(box(0.3, 2.55, 0.34, s * 1.14, 1.2, front, WOODS[0], s * 0.03), box(0.22, 0.8, 0.22, s * 0.86, 2.2, front + 0.03, WOODS[1], s * 0.75));
    for (const y of [0.35, 1.9]) wood.push(box(0.36, 0.1, 0.4, s * (1.16 - y * 0.03), y, front, 0x3a3432));
  }
  wood.push(box(3.0, 0.34, 0.42, 0, 2.6, front + 0.02, WOODS[2], -0.025), box(2.6, 0.16, 0.5, 0, 2.86, front, WOODS[1], 0.02));
  for (const x of [-1.25, 1.25]) wood.push(lying(0.07, 0.06, x, 2.6, front + 0.26, 'z', 0x3a3432, 6));
  // Boards nailed crosswise over the top; one has come loose and hangs.
  wood.push(plank(-1.2, 2.45, 0.75, 1.88, 0.2, 0.07, front + 0.22, 0xb4885a));
  wood.push(plank(1.2, 2.4, 0.66, 1.3, 0.19, 0.07, front + 0.2, 0xa67a4e));
  for (const [x, y] of [[-1.16, 2.44], [0.68, 1.9], [1.16, 2.33]]) wood.push(ball(0.04, x, y, front + 0.27, 0x3a3432, 1, 1, 1, 0));
  // A sign with a pick and a shovel: no words.
  wood.push(box(1.0, 0.62, 0.08, 0.1, 3.28, front - 0.05, 0xc9a06a, 0.04), bar([-0.2, 3.05, front + 0.02], [0.4, 3.5, front + 0.02], 0.035, 0x5a4232), bar([0.4, 3.05, front + 0.02], [-0.2, 3.5, front + 0.02], 0.035, 0x5a4232), tube([[-0.38, 3.38, front + 0.03], [-0.2, 3.52, front + 0.04], [0.02, 3.53, front + 0.03]], [0.015, 0.06, 0.015], 0x6e787c, 4), box(0.17, 0.2, 0.04, 0.44, 3.52, front + 0.03, 0x6e787c, -0.7));
  // An arm for the lantern.
  wood.push(box(0.12, 0.12, 0.9, -1.2, 2.3, front + 0.5, WOODS[1]), bar([-1.2, 1.85, front + 0.15], [-1.2, 2.26, front + 0.75], 0.035, 0x3a3432));
  // Rails on sleepers come out over a little trestle to a stop block.
  for (let i = 0; i < 12; i++) wood.push(box(1.35, 0.1, 0.22, 0, RAIL - 0.13, -2.45 + i * 0.55, WOODS[i % 3], (rng() - 0.5) * 0.05));
  for (const x of [-0.48, 0.48]) {
    wood.push(box(0.08, 0.1, 6.6, x, RAIL - 0.03, 0.8, 0x7d7a78), box(0.16, 0.14, 6.6, x * 1.1, RAIL - 0.22, 0.8, WOODS[1]));
  }
  for (const z of [-1.2, 0.8, 2.8, 4.0]) {
    for (const s of [1, -1]) wood.push(bar([s * 0.85, -0.1, z], [s * 0.55, RAIL - 0.2, z], 0.085, WOODS[0]));
    wood.push(bar([-0.75, 0.05, z], [0.55, RAIL - 0.3, z], 0.045, WOODS[2]), box(1.5, 0.1, 0.12, 0, RAIL - 0.3, z, WOODS[1]));
  }
  wood.push(box(1.45, 0.34, 0.3, 0, RAIL + 0.14, 4.2, 0xb8432f), box(0.16, 0.5, 0.16, -0.48, RAIL, 4.38, WOODS[1]), box(0.16, 0.5, 0.16, 0.48, RAIL, 4.38, WOODS[1]));
  for (const x of [-0.5, 0, 0.5]) wood.push(box(0.14, 0.36, 0.04, x, RAIL + 0.14, 4.35, 0xf1ede2, 0.6));
  // A barrel, a pickaxe, a sack and fallen nuggets.
  const barrel = turned([[0, 0.36, 0x8a5c38], [0.12, 0.4, 0x3a3432], [0.2, 0.42, 0x9a6b42], [0.72, 0.42, 0x3a3432], [0.8, 0.4, 0x8a5c38], [0.92, 0.36, 0x6a472c], [0.92, 0, 0x6a472c]], 10);
  wood.push(barrel.translate(2.15, -0.02, -1.5));
  wood.push(tube([[-2.15, 0, -1.3], [-1.75, 1.25, -1.95]], [0.05], 0xc69a62, 5), tube([[-2.35, 1.05, -1.85], [-1.8, 1.33, -1.97], [-1.35, 1.12, -1.95]], [0.015, 0.09, 0.015], 0x70787c, 4));
  wood.push(turned([[0, 0.3, 0xb99a68], [0.25, 0.38, 0xb99a68], [0.52, 0.2, 0x6a4a30], [0.6, 0.12, 0xb99a68], [0.72, 0.19, 0xb99a68], [0.72, 0, 0xb99a68]], 8).translate(-1.75, -0.02, -0.7));
  for (let i = 0; i < 9; i++) wood.push(ball(0.06 + rng() * 0.07, 0.8 + rng() * 0.9 * (i % 2 ? 1 : -2.3), 0.05, 2.2 + rng() * 2.2, i % 2 ? 0xffc62e : 0xe8a818, 1, 0.75, 1, 0));
  return [part('goldCart', 'stone', rocks), part('goldCart', 'plain', wood), part('goldCart', 'bush', [blob(0.55, -3.4, 0.2, -1.7, 0.6, 0xe8e8e8), blob(0.4, 3.3, 0.15, -1.2, 0.6, 0xf4f4f4), blob(0.6, -1.8, 4.3, -4.4, 0.5, 0xd8d8d8)])];
}

/** y = 0 is the top of the rails. */
const tub = () => {
  const out: BufferGeometry[] = [];
  out.push(taper(0.3, 1.02, [0.42, 0.55, -0.55], [0.64, 0.82, -0.82], WOODS[0]));
  for (const y of [0.45, 0.9]) {
    const k = (y - 0.3) / 0.72;
    const [w, l] = [lerp(0.42, 0.64, k) + 0.02, lerp(0.55, 0.82, k) + 0.02];
    out.push(taper(y - 0.045, y + 0.045, [w - 0.01, l - 0.015, -l + 0.015], [w + 0.015, l + 0.02, -l - 0.02], 0x3a3432));
  }
  for (const s of [1, -1]) for (const z of [-0.35, 0.35]) out.push(ball(0.035, s * 0.63, 0.9, z, 0xb9b2a4, 1, 1, 1, 0));
  out.push(box(0.9, 0.1, 1.2, 0, 0.26, 0, 0x3a3432));
  for (const z of [-0.42, 0.42]) out.push(lying(0.05, 1.04, 0, 0.21, z, 'x', 0x4a4644, 6));
  return merge(out);
};
const wheel = () =>
  merge([lying(0.21, 0.09, 0, 0, 0, 'x', 0x4a4644, 10), lying(0.25, 0.03, -0.045, 0, 0, 'x', 0x5c5754, 10), box(0.11, 0.3, 0.06, 0, 0, 0, 0xb9b2a4), box(0.11, 0.06, 0.3, 0, 0, 0, 0xb9b2a4)]);
/** A heap of nuggets that sits on the tub. */
const gold = () => {
  const rng = mulberry32(5108);
  const out: BufferGeometry[] = [];
  for (let i = 0; i < 30; i++) {
    const x = (rng() - 0.5) * 1.0;
    const z = (rng() - 0.5) * 1.35;
    const y = 0.42 * Math.max(0, 1 - (x / 0.62) ** 2 - (z / 0.8) ** 2);
    out.push(paint(new IcosahedronGeometry(0.11 + rng() * 0.09, 0).rotateX(rng() * 3).rotateY(rng() * 3).translate(x, y, z), [0xffc62e, 0xe8a818, 0xffd954, 0xd4940f][i % 4]));
  }
  return merge(out);
};
/** A four-rayed glint. */
const glint = () => {
  const t: [V3, V3, V3, number][] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const at = (w: number, r: number): V3 => [Math.sin(w) * r, Math.cos(w) * r, 0];
    t.push([at(a - 0.6, 0.035), at(a, i % 2 ? 0.2 : 0.3), at(a + 0.6, 0.035), 0xfff6cc], [[0, 0, 0], at(a - 0.6, 0.035), at(a + 0.6, 0.035), 0xfff6cc]);
  }
  return facets([...t, ...t.map(([a, b, c, h]) => [a, c, b, h] as [V3, V3, V3, number])]);
};
/** Hangs from y = 0. */
const lantern = () =>
  merge([
    bar([0, 0, 0], [0, -0.14, 0], 0.015, 0x3a3432),
    cone(0.19, 0.13, 0, -0.26, 0, 0x3a3432, 6),
    box(0.3, 0.04, 0.3, 0, -0.62, 0, 0x3a3432),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => box(0.025, 0.36, 0.025, x * 0.11, -0.43, z * 0.11, 0x3a3432)),
  ]);
const wick = () => box(0.17, 0.3, 0.17, 0, -0.43, 0, 0xffffff);

const goldCart: LiveDesign = {
  parts: () => [
    { geometry: tub(), look: 'plain' },
    { geometry: wheel(), look: 'plain', count: 4 },
    { geometry: gold(), look: 'plain' },
    { geometry: glint(), look: 'glow', count: 7 },
    { geometry: lantern(), look: 'plain' },
    { geometry: wick(), look: 'glow' },
    { geometry: halo(1.1, 0.06), look: 'beam' },
    { geometry: ball(0.1, 0, 0, 0, 0xffc62e, 1, 1, 1, 0), look: 'glow', count: 8 },
    { geometry: glimmer(3.2, 0.35, 12), look: 'beam' },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near } = now;
    if (mind.z === undefined) Object.assign(mind, { z: -3.6, v: 0, stay: 0, roll: 0, bump: 9 });
    // It comes out when somebody is near, waits, and rolls home.
    if (near < 30 && mind.stay <= 0) {
      mind.stay = 14;
      puppet.say('cartRoll', 0.9);
    }
    mind.stay = Math.max(near < 30 && mind.stay > 0 ? 0.01 : 0, mind.stay - dt);
    if (near > 45) mind.stay = 0;
    const home = mind.stay > 3 || (mind.stay > 0 && mind.stay < 0.02 && mind.z > 3) ? 0 : 1;
    if (mind.stay > 0 && mind.stay <= 0.02 && near < 30) {
      // Still being looked at: it takes another run after a while.
      mind.again = (mind.again ?? 0) + dt;
      if (mind.again > 9) {
        mind.again = 0;
        mind.stay = 0;
      }
    }
    const STOP = 3.28;
    if (mind.stay > 0 && !home) mind.v = Math.min(3.2, mind.v + dt * 1.8);
    else if (mind.stay > 0 && mind.z > STOP - 0.02) mind.v = Math.max(mind.v, 0);
    else mind.v = mind.z > -3.55 ? Math.max(-1.3, mind.v - dt * 1.2) : 0;
    mind.z += mind.v * dt;
    mind.bump += dt;
    if (mind.z > STOP) {
      mind.z = STOP;
      if (mind.v > 0.5) {
        mind.bump = 0;
        puppet.say('cartRoll', 0.35);
      }
      mind.v = mind.v > 0.5 ? -mind.v * 0.3 : 0;
    }
    if (mind.z < -3.6) mind.z = -3.6;
    mind.roll += (mind.v * dt) / 0.23;
    const { z, bump } = mind;
    const jolt = bump < 1 ? Math.sin(bump * 14) * Math.exp(-bump * 4) : 0;
    const rattle = Math.abs(mind.v) > 0.2 ? Math.sin(z * 9) * 0.012 : 0;
    const y = RAIL + 0.02 + rattle;
    puppet.put(0, 0, 0, y, z, jolt * 0.14, 0, rattle);
    for (let i = 0; i < 4; i++) puppet.put(1, i, i < 2 ? 0.48 : -0.48, RAIL + 0.21, z + (i % 2 ? 0.42 : -0.42), mind.roll, i < 2 ? 0 : Math.PI);
    const jump = Math.max(0, jolt) * 0.45;
    puppet.put(2, 0, 0, y + 1.0 + jump, z, jolt * 0.14);
    // A few nuggets fly up at the bump.
    if (bump < 0.8) {
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4;
        const h = 1.2 + bump * (3 + (i % 3)) - bump * bump * 7;
        puppet.put(7, i, Math.sin(a) * bump * 1.4, RAIL + h, z + 0.5 + Math.abs(Math.cos(a)) * bump * 1.8, bump * 7, a, 0, 1, shade.setScalar(1));
      }
    }
    // Glints on the gold, one after another; in the sun and by the lantern.
    for (let i = 0; i < 7; i++) {
      const t = (time * 0.45 + i * 0.37) % 1;
      const s = Math.max(0, Math.sin(t * Math.PI * 2.2)) * (z > -2.2 && near < 70 ? 1 : 0);
      const gx = Math.sin(i * 4.3 + Math.floor(time * 0.45 + i * 0.37)) * 0.45;
      const gz = Math.cos(i * 2.9 + Math.floor(time * 0.45 + i * 0.37) * 2) * 0.55;
      if (s > 0.05) puppet.put(3, i, gx, y + 1.3 + 0.42 * (1 - gx * gx * 2.5) + jump, z + gz, 0, 0, time, s);
    }
    // The lantern swings, more after the bump.
    const swing = Math.sin(time * 2.1) * (0.08 + now.wind * 0.1 + (bump < 3 ? (3 - bump) * 0.09 : 0));
    const night = smoothstep(0.3, 0.6, now.dark);
    const [lx, ly, lz] = [-1.2, 2.24, -1.35];
    puppet.put(4, 0, lx, ly, lz, swing * 0.5, 0, swing);
    puppet.put(5, 0, lx, ly, lz, swing * 0.5, 0, swing, 1, shade.setHex(0x5a4a34).lerp(WARM, night));
    if (night > 0) {
      const flick = 0.93 + 0.07 * Math.sin(time * 7) * Math.sin(time * 4.3);
      puppet.put(6, 0, lx + Math.sin(swing) * 0.43, ly - 0.43, lz, 0, 0, 0, flick, shade.setHex(0xffa84a).multiplyScalar(night));
      puppet.put(8, 0, -0.5, 0.12, -0.6, 0, 0, 0, flick, shade.setHex(0xffa040).multiplyScalar(night * 0.8));
    }
  },
};

// ---------------------------------------------------------------- The whale

const BONE = 0xfff5e2;
const BONE_DARK = 0xf0dcbc;
const SAND = 0xd8ae72;
/** Places of the great ribs along the whale (+x is its head) and how tall each arch is. */
const RIBS: [x: number, high: number][] = [[-4.6, 3.3], [-2.55, 4.3], [-0.4, 5.0], [1.8, 5.1], [3.9, 4.4]];
/** The backbone from the neck to the end of the tail. */
const SPINE: V3[] = [[5.6, 3.5, 0], [3.9, 4.45, 0], [1.8, 5.15, 0], [-0.4, 5.05, 0], [-2.55, 4.35, 0], [-4.6, 3.35, 0], [-6.4, 1.9, 0.2], [-8.2, 0.7, 0.8], [-10, 0.15, 1.7]];

/** A point of the backbone, t = 0..1 from neck to tail. */
function spineAt(t: number, out: V3): V3 {
  const f = clamp(t, 0, 0.9999) * (SPINE.length - 1);
  const i = Math.floor(f);
  for (let k = 0; k < 3; k++) out[k] = lerp(SPINE[i][k], SPINE[i + 1][k], f - i);
  return out;
}

function skeleton(): Part[] {
  const rng = mulberry32(5109);
  const bones: BufferGeometry[] = [];
  const at: V3 = [0, 0, 0];
  // Vertebrae: a drum, a tall spike above and two short wings.
  for (let i = 0; i < 27; i++) {
    const t = i / 27;
    spineAt(t, at);
    const [x, y, z] = at;
    const next = spineAt(t + 0.03, [0, 0, 0]);
    const tilt = Math.atan2(y - next[1], x - next[0]);
    const s = lerp(1, 0.4, smoothstep(0.45, 1, t));
    const drum = turned([[-0.24, 0, BONE], [-0.24, 0.34, BONE], [-0.1, 0.25, BONE_DARK], [0.1, 0.25, BONE], [0.24, 0.34, BONE], [0.24, 0, BONE]], 7).rotateZ(Math.PI / 2);
    bones.push(drum.scale(s, s, s).rotateZ(tilt).translate(x, y, z));
    if (t < 0.85) bones.push(tube([[x, y + 0.2 * s, z], [x - 0.28 * s, y + (0.75 + 0.1 * Math.sin(i)) * s, z]], [0.13 * s, 0.05 * s], BONE, 4));
    if (t > 0.1 && t < 0.8 && i % 2 === 0) for (const side of [1, -1]) bones.push(tube([[x, y, z + side * 0.2], [x - 0.1, y - 0.08, z + side * 0.66 * s]], [0.11 * s, 0.05 * s], BONE_DARK, 4));
  }
  // Ribs: great arches from the backbone down into the sand. One of them has broken off.
  RIBS.forEach(([x, high], i) => {
    for (const side of [1, -1]) {
      const wide = 1.9 + high * 0.24;
      const path: V3[] = [
        [x, high - 0.05, side * 0.25],
        [x - 0.08, high + 0.12, side * 1.15],
        [x - 0.18, high * 0.84, side * wide * 0.85],
        [x - 0.3, high * 0.55, side * wide],
        [x - 0.38, high * 0.26, side * wide * 0.98],
        [x - 0.42, -0.4, side * wide * 0.82],
      ];
      const radii = [0.26, 0.25, 0.24, 0.22, 0.2, 0.16];
      if (i === 1) {
        // A pair broke off long ago: here one may drive right through.
        bones.push(tube(path.slice(0, 3), radii, BONE, 6));
        bones.push(tube([[x + 1.9, 0.12, side * (wide + 0.9)], [x + 2.9, 0.22, side * (wide + 1.35)], [x + 3.8, 0.08, side * (wide + 1.2)]], [0.17, 0.15, 0.09], BONE_DARK, 6));
      } else bones.push(tube(path, radii, i % 2 ? BONE : 0xfaecd2, 6));
    }
  });
  // Short ribs towards the tail.
  for (const [x, y] of [[-6.2, 2.1], [-7.4, 1.25]]) {
    for (const side of [1, -1]) bones.push(tube([[x, y, side * 0.2], [x - 0.15, y * 0.85, side * 1.0], [x - 0.3, y * 0.3, side * 1.25], [x - 0.35, -0.3, side * 1.1]], [0.13, 0.11, 0.09, 0.07], BONE_DARK, 5));
  }
  // The skull: a domed back and a long flat beak of two bones that curve down to a point.
  const skull: BufferGeometry[] = [];
  skull.push(turned([[0.25, 0.95, BONE_DARK], [0.9, 1.08, BONE], [1.6, 0.92, BONE], [2.1, 0.55, BONE], [2.3, 0, BONE]], 9).scale(1, 1, 1.05).translate(0, 0, -0.15));
  skull.push(taper(0.75, 1.75, [0.8, 1.6, 0.2], [0.42, 1.4, 0.1], BONE));
  for (const side of [1, -1]) {
    skull.push(tube([[side * 0.45, 1.45, 0.9], [side * 0.4, 1.25, 2.2], [side * 0.27, 0.92, 3.6], [side * 0.1, 0.58, 4.8], [side * 0.04, 0.35, 5.4]], [0.3, 0.27, 0.2, 0.13, 0.05], BONE, 6));
  }
  skull.push(tube([[0, 1.55, 0.9], [0, 1.15, 2.6], [0, 0.72, 4.2]], [0.16, 0.12, 0.05], BONE_DARK, 5));
  for (const side of [1, -1]) {
    // The brow arches over the hollow of the eye, the cheek bone runs below it.
    skull.push(tube([[side * 0.5, 1.95, -0.25], [side * 1.05, 2.02, 0.25], [side * 1.12, 1.72, 0.9], [side * 0.55, 1.35, 1.5]], [0.2, 0.19, 0.16, 0.14], BONE, 6));
    skull.push(tube([[side * 0.7, 0.9, -0.3], [side * 1.0, 0.78, 0.55], [side * 0.45, 0.85, 1.6]], [0.17, 0.12, 0.14], BONE_DARK, 5));
    skull.push(ball(0.42, side * 0.66, 1.34, 0.55, 0x3b3128, 0.55, 0.9, 1.2, 1));
    skull.push(ball(0.11, side * 0.3, 2.16, -0.35, 0x4a3f32, 1, 0.7, 1.4, 0));
    // The lower jaw, a long bow lying in the sand.
    skull.push(tube([[side * 1.05, 0.7, -0.5], [side * 1.35, 0.32, 1.2], [side * 1.15, 0.2, 3.1], [side * 0.45, 0.22, 4.7], [side * 0.08, 0.26, 5.25]], [0.24, 0.2, 0.17, 0.14, 0.09], BONE, 6));
  }
  bones.push(merge(skull).rotateY(Math.PI / 2 - 0.14).rotateZ(-0.05).translate(5.9, 0.15, 0));
  // Bones of a flipper lie fanned beside it.
  for (let i = 0; i < 4; i++) {
    let [x, z] = [3.2 + i * 0.15, 3.5];
    const a = -0.7 + i * 0.35;
    for (let k = 0; k < 3; k++) {
      const long = 0.55 - k * 0.12;
      const [nx, nz] = [x + Math.sin(a) * long, z + Math.cos(a) * long];
      bones.push(tube([[x, 0.1, z], [lerp(x, nx, 0.85), 0.1, lerp(z, nz, 0.85)]], [0.11 - k * 0.02], BONE_DARK, 5));
      [x, z] = [nx, nz];
    }
  }
  // Sand heaped at the foot of every rib and against the skull, and long low drifts.
  const sand: BufferGeometry[] = [];
  const heap = (x: number, z: number, rx: number, rz: number, h: number, seed: number) => sand.push(rock(x, -0.12, z, rx, rz, h, seed % 2 ? SAND : 0xe2bb80, seed, 10, 0.3));
  RIBS.forEach(([x, high], i) => i !== 1 && [1, -1].forEach((side) => heap(x - 0.4, side * (1.9 + high * 0.24) * 0.84, 0.75, 0.6, 0.26 + (i % 2) * 0.14, i * 2 + (side > 0 ? 1 : 2))));
  heap(6.4, -1.3, 2.4, 1.1, 0.7, 21);
  heap(-8.6, 0.6, 2.2, 1.4, 0.42, 22);
  heap(1.0, -0.6, 3.4, 1.3, 0.3, 23);
  heap(10.3, 0.4, 1.1, 0.9, 0.42, 24);
  for (let i = 0; i < 14; i++) sand.push(blob(0.09 + rng() * 0.14, (rng() - 0.5) * 19, 0.02, (rng() < 0.5 ? -1 : 1) * (2 + rng() * 3.5), 0.55, rng() < 0.5 ? BONE_DARK : 0xb88c5c, 0));
  // Somebody has been here before: a little red flag tied to a rib.
  const [fx, fh] = RIBS[2];
  sand.push(bar([fx - 0.08, fh + 0.2, 1.2], [fx - 0.08, fh + 1.55, 1.2], 0.03, 0x76563b), ball(0.055, fx - 0.08, fh + 1.58, 1.2, 0xf7c92b, 1, 1, 1, 0));
  return [part('whale', 'bone', bones), part('whale', 'plain', sand)];
}

/** Pennant with its pole at x = 0, waving. */
const pennant = () => facets([
  [[0, 0.22, 0], [0, -0.22, 0], [-0.55, -0.02, 0], 0xd8382b], [[0, 0.22, 0], [-0.55, -0.02, 0], [0, -0.22, 0], 0xd8382b],
]);
const flagTail = () => facets([
  [[0, 0.11, 0], [0, -0.11, 0], [-0.45, 0, 0], 0xb52f24], [[0, 0.11, 0], [-0.45, 0, 0], [0, -0.11, 0], 0xb52f24],
]);
const birdBody = () => merge([ball(0.15, 0, 0.17, 0, 0x8a6a4c, 0.9, 0.85, 1.35), ball(0.1, 0, 0.14, 0.07, 0xe8d8b8, 0.9, 0.9, 1.1, 0), cone(0.07, 0.28, 0, 0, 0, 0x5e4634, 4).rotateX(-1.9).translate(0, 0.2, -0.18), ...[-0.05, 0.05].map((x) => box(0.018, 0.1, 0.018, x, 0.04, 0.02, 0x4a3a2c))]);
const birdHead = () => merge([ball(0.095, 0, 0, 0, 0x6e503a, 1, 1, 1, 1), cone(0.035, 0.11, 0, 0, 0, 0xf2a92e, 4).rotateX(1.57).translate(0, -0.01, 0.08), ball(0.022, 0.07, 0.02, 0.045, 0x1b1b1b, 1, 1, 1, 0), ball(0.022, -0.07, 0.02, 0.045, 0x1b1b1b, 1, 1, 1, 0)]);
const birdWing = () => merge([taper(-0.012, 0.012, [0.17, 0.09, -0.09], [0.15, 0.07, -0.08], 0x6e503a).translate(0.17, 0, 0)]);
const grain = () => paint(new IcosahedronGeometry(0.075, 0), 0xe0b778);

const whale: LiveDesign = {
  parts: () => [
    { geometry: ball(0.2, 0, 0, 0, 0xffffff, 1, 1, 1, 0), look: 'glow', count: 5 },
    { geometry: halo(0.85, 0.06), look: 'beam', count: 5 },
    { geometry: grain(), look: 'plain', count: 20, shadow: false },
    { geometry: pennant(), look: 'soft' },
    { geometry: flagTail(), look: 'soft' },
    { geometry: birdBody(), look: 'soft' },
    { geometry: birdHead(), look: 'soft' },
    { geometry: birdWing(), look: 'soft', count: 2 },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near } = now;
    const night = smoothstep(0.4, 0.7, now.dark);
    const at = pose.at;
    // A blue glimmer wanders from vertebra to vertebra, as if it remembered the sea.
    if (night > 0) {
      mind.swim = (mind.swim ?? 0) + dt * (near < 25 ? 0.11 : 0.07);
      for (let i = 0; i < 5; i++) {
        const u = (((mind.swim - i * 0.04) % 2) + 2) % 2;
        spineAt(u < 1 ? u : 2 - u, at);
        const k = night * (1 - i / 5);
        const y = at[1] + 0.32 + Math.sin(time * 1.7 + i) * 0.08;
        puppet.put(0, i, at[0], y, at[2] + 0.1, 0, 0, 0, 1 - i * 0.11, shade.setRGB(0.25 * k, 0.7 * k, k));
        puppet.put(1, i, at[0], y, at[2], 0, 0, 0, 1 - i * 0.08, shade.setRGB(0.15 * k, 0.55 * k, k));
      }
    }
    // Sand runs out of the eye and off the jaw.
    for (let i = 0; i < 20; i++) {
      const t = (time * 0.75 + i / 10) % 1;
      const second = i >= 10;
      const on = second ? Math.sin(time * 0.45 + 2) > -0.2 : Math.sin(time * 0.3) > -0.6;
      if (!on || near > 80) continue;
      const sx = second ? -0.45 : 6.55;
      const sy = second ? 4.6 : 1.45;
      const sz = second ? 0.3 : 0.85;
      puppet.put(2, i, sx + Math.sin(i * 7) * 0.04, sy * (1 - t * t), sz + Math.cos(i * 5) * 0.05 + t * 0.12, i, i, 0, 1 - t * 0.3);
    }
    const [fx, fh] = RIBS[2];
    const flap = Math.sin(time * 4.2) * (0.18 + now.wind * 0.2);
    puppet.put(3, 0, fx - 0.08, fh + 1.3, 1.2, 0, flap, 0);
    puppet.put(4, 0, fx - 0.08 - Math.cos(flap) * 0.5, fh + 1.29, 1.2 + Math.sin(flap) * 0.5, 0, flap + Math.sin(time * 4.2 - 1.4) * 0.5, 0);
    // A little bird sits on a rib, looks about, and takes off when the car comes too near.
    if (near < 13 && !mind.gone) mind.gone = 0.001;
    if (mind.gone) mind.gone += dt;
    if (near > 60) mind.gone = 0;
    const gone = mind.gone ?? 0;
    const flight = Math.max(0, gone);
    if (flight < 5) {
      const [bx, by, bz] = [RIBS[3][0] - 0.1, RIBS[3][1] + 0.27, 1.2];
      const x = bx + flight * flight * 0.7 + flight;
      const y = by + flight * 1.4 + Math.sin(flight * 7) * 0.15 * Math.min(1, flight);
      const z = bz - flight * flight * 0.5;
      const way = flight > 0 ? Math.atan2(1.4 * flight + 1, -flight) : 0.3 + Math.sin(Math.floor(time / 3.7) * 2.2) * 0.5;
      const size = 1.25 * (1 - smoothstep(3.5, 5, flight));
      puppet.put(5, 0, x, y, z, 0, way, 0, size);
      const look = flight > 0 ? 0 : Math.sin(Math.floor(time * 0.9) * 4.1) * 1.3;
      const peck = flight > 0 ? 0 : Math.max(0, Math.sin(time * 0.53) - 0.93) * 9;
      puppet.put(6, 0, x + Math.sin(way) * 0.17 * size, y + (0.31 - peck * 0.2) * size, z + Math.cos(way) * 0.17 * size, peck, way + look, 0, size);
      const beat = flight > 0 ? Math.sin(time * 24) * 0.9 : -1.25;
      for (let k = 0; k < 2; k++) {
        const side = k ? -1 : 1;
        puppet.put(7, k, x + Math.cos(way) * 0.11 * side * size, y + 0.22 * size, z - Math.sin(way) * 0.11 * side * size, 0, way + (k ? Math.PI : 0) + (flight > 0 ? 0 : side * 1.35), beat * (flight > 0 ? 1 : 0.15), size * (flight > 0 ? 1.5 : 0.8));
      }
    }
    mind.sing = (mind.sing ?? 1) - dt * (0.6 + now.wind);
    if (mind.sing < 0 && near < 45) {
      mind.sing = 6 + (time % 6);
      puppet.say('ribWind', 0.55 + 0.3 * now.wind);
    }
  },
};

export function parts(): Part[] {
  return [...hutYard(), ...field(), ...pondShore(), ...crater(), ...mine(), ...skeleton()];
}

export const live: Partial<Record<PropKind, LiveDesign>> = { legHut, circles, floater, meteor, goldCart, whale };

