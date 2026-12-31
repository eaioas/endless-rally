import { BufferAttribute, BufferGeometry, Color, ShapeUtils, TorusGeometry, Vector2 } from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng';
import type { PropKind } from '../../world/props';
import type { LiveDesign } from '../life/living';
import type { Part } from '../propShapes';
import { ball, bar, blob, box, cone, cyl, lying, merge, paint, taper } from '../shapes';
import { DARK, part } from './common';

/** Finds of the countries further off, and the telephone box. All face the road, +Z. */
export function parts(): Part[] {
  return [...temple(), ...paintings(), ...submarine(), ...sodaMachine(), ...termiteCastle(), ...phoneBox()];
}

// ---------- little tools ----------

type V3 = [number, number, number];
type V2 = [number, number];

/** Triangles, corners counter-clockwise seen from outside. */
function tris(points: number[], hex: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  g.computeVertexNormals();
  return paint(g, hex);
}

/** A flat cut shape facing +Z. */
function flat(outline: V2[], z: number, hex: number): BufferGeometry {
  const pts = outline.map(([x, y]) => new Vector2(x, y));
  if (ShapeUtils.isClockWise(pts)) pts.reverse();
  return tris(ShapeUtils.triangulateShape(pts, []).flatMap((t) => t.flatMap((i) => [pts[i].x, pts[i].y, z])), hex);
}

/** A flat stroke of a brush from one point to another, thinning from w0 to w1. */
function stroke([x0, y0]: V2, [x1, y1]: V2, w0: number, w1: number, z: number, hex: number): BufferGeometry {
  const l = Math.hypot(x1 - x0, y1 - y0) || 1;
  const [nx, ny] = [-(y1 - y0) / l / 2, (x1 - x0) / l / 2];
  return flat([[x0 - nx * w0, y0 - ny * w0], [x1 - nx * w1, y1 - ny * w1], [x1 + nx * w1, y1 + ny * w1], [x0 + nx * w0, y0 + ny * w0]], z, hex);
}
const chain = (points: V2[], w0: number, w1: number, z: number, hex: number) => points.slice(1).map((p, i) => stroke(points[i], p, lerp(w0, w1, i / (points.length - 1)), lerp(w0, w1, (i + 1) / (points.length - 1)), z, hex));
const oval = (x: number, y: number, rx: number, ry: number, z: number, hex: number, n = 10, turn = 0) =>
  flat(Array.from({ length: n }, (_, i): V2 => {
    const a = (i / n) * Math.PI * 2;
    const [px, py] = [Math.cos(a) * rx, Math.sin(a) * ry];
    return [x + px * Math.cos(turn) - py * Math.sin(turn), y + px * Math.sin(turn) + py * Math.cos(turn)];
  }), z, hex);

interface Ring {
  y: number;
  r: number;
  x?: number;
  z?: number;
  /** Flattened along Z. */
  flat?: number;
}

/** A lumpy turned shape through rings, closed on top. The same ring always gets the same lumps. */
function loft(rings: Ring[], sides: number, lump: number, hex: number, seed = 0): BufferGeometry {
  const at = (k: number, i: number): V3 => {
    const { y, r, x = 0, z = 0, flat: f = 1 } = rings[k];
    const a = (i / sides) * Math.PI * 2;
    const rr = r * (1 + lump * (Math.sin(i * 2.9 + k * 1.7 + seed) * 0.6 + Math.sin(i * 5.3 - k * 2.9 + seed * 3) * 0.4));
    return [x + Math.sin(a) * rr, y + lump * 0.4 * r * Math.sin(i * 3.7 + k + seed), z + Math.cos(a) * rr * f];
  };
  const out: number[] = [];
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < sides; i++) out.push(...at(k, i), ...at(k, i + 1), ...at(k + 1, i + 1), ...at(k, i), ...at(k + 1, i + 1), ...at(k + 1, i));
  }
  const top = rings.length - 1;
  const middle: V3 = [rings[top].x ?? 0, rings[top].y, rings[top].z ?? 0];
  for (let i = 0; i < sides; i++) out.push(...at(top, i), ...at(top, i + 1), ...middle);
  return tris(out, hex);
}

/** A bent limb: a root, a cable, a rail. */
const snake = (points: V3[], r0: number, r1: number, hex: number, sides = 5) =>
  points.slice(1).map((b, i) => {
    const a = points[i];
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(dx, dy, dz);
    const ra = lerp(r0, r1, i / (points.length - 1));
    const rb = lerp(r0, r1, (i + 1) / (points.length - 1));
    return cyl(ra, rb, l + ra * 0.5, 0, 0, 0, hex, sides).rotateX(Math.acos(clamp(dy / l, -1, 1))).rotateY(Math.atan2(dx, dz)).translate(...a);
  });

/** A leaf as a folded diamond, both sides. */
function leafShape(w: number, h: number, hex: number): BufferGeometry {
  const t: V3 = [0, 0, 0];
  const b: V3 = [0, -h, 0];
  const l: V3 = [-w, -h * 0.45, 0.03];
  const r: V3 = [w, -h * 0.45, 0.03];
  return tris([...t, ...l, ...b, ...t, ...b, ...r, ...t, ...b, ...l, ...t, ...r, ...b], hex);
}
const leafAt = (x: number, y: number, z: number, turn: number, lean: number, size: number, hex: number) => leafShape(size * 0.5, size, hex).rotateZ(lean).rotateY(turn).translate(x, y, z);

/**
 * A soft shine for the 'beam' look: a disc, bright in the middle and black at the rim, so that it has no edge.
 * It faces +Z, so whoever puts it turns it to the car.
 */
function halo(r: number, k: number): BufferGeometry {
  const rings: V2[] = [[0, k], [0.25, k * 0.66], [0.5, k * 0.3], [0.75, k * 0.09], [1, 0]];
  const n = 20;
  const place: number[] = [];
  const colour: number[] = [];
  const point = (i: number, j: number) => {
    const a = (j / n) * Math.PI * 2;
    place.push(Math.cos(a) * r * rings[i][0], Math.sin(a) * r * rings[i][0], 0);
    colour.push(rings[i][1], rings[i][1], rings[i][1]);
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < n; j++) {
      for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) point(i + di, j + dj);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  return g;
}
/** The turn that shows a flat shine to the car. */
const toCar = (now: { carX: number; carZ: number }) => Math.atan2(now.carX, now.carZ);

/** Firelight baked on a carving: added at night to what is there, from lamps low at both sides. */
function firelight(shapes: BufferGeometry[], lamps: V3[]): BufferGeometry {
  const g = merge(shapes);
  const { position: p, normal, color } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    let light = 0;
    for (const [x, y, z] of lamps) {
      const [dx, dy, dz] = [x - p.getX(i), y - p.getY(i), z - p.getZ(i)];
      const d = Math.hypot(dx, dy, dz) || 1;
      // From below and from the sides, dying away upwards.
      light += Math.max(0, (normal.getX(i) * dx + normal.getY(i) * dy + normal.getZ(i) * dz) / d) ** 1.5 * Math.min(1, (10 / (d * d)) ** 1.4);
    }
    const dim = color.getX(i);
    color.setXYZ(i, light * dim * 0.19, light * dim * 0.085, light * dim * 0.028);
    p.setZ(i, p.getZ(i) + 0.025);
  }
  return g;
}

/** Shared colour, scaled; no new one in a frame. */
const TINT = new Color();
const tint = (hex: number, k = 1) => TINT.setHex(hex).multiplyScalar(k);
/** Eases towards a value, the same at any frame rate. */
const ease = (from: number, to: number, speed: number, dt: number) => from + (to - from) * Math.min(1, speed * dt);
const towards = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);

// ---------- the temple in the jungle ----------

const FACE_Z = -1.55;
const CHIN = 0.95;
const BROW = 5.15;
const EYE_X = 0.74;
const EYE_Y = 3.62;

/** Half width of the face by height. */
function cheek(y: number): number {
  const t = (y - CHIN) / (BROW - CHIN);
  const w: V2[] = [[0, 0.62], [0.12, 1.12], [0.3, 1.48], [0.55, 1.74], [0.8, 1.72], [1, 1.6]];
  let i = 0;
  while (i < w.length - 2 && w[i + 1][0] < t) i++;
  return lerp(w[i][1], w[i + 1][1], clamp((t - w[i][0]) / (w[i + 1][0] - w[i][0]), 0, 1));
}

const bump = (dx: number, dy: number) => {
  const q = dx * dx + dy * dy;
  return q < 1 ? (1 - q) ** 1.5 : 0;
};

/** How far the carved face stands out of the wall at a point. */
function relief(x: number, y: number): number {
  const u = Math.min(1, Math.abs(x) / cheek(y));
  let z = 0.12 + 0.62 * (1 - u ** 4) ** 0.5;
  // Nose: a ridge that widens downwards.
  if (y > 2.62 && y < 4.15) {
    const t = (y - 2.62) / 1.53;
    const half = lerp(0.42, 0.14, t);
    z += lerp(0.44, 0.12, t) * Math.max(0, 1 - (Math.abs(x) / half) ** 2) ** 0.7;
  }
  // Brows, arched and meeting over the nose.
  const brow = 4.02 + 0.2 * Math.sin(Math.min(1, Math.abs(x) / 1.4) * Math.PI);
  z += 0.2 * Math.max(0, 1 - Math.abs(y - brow) / 0.17) * (Math.abs(x) < 1.45 ? 1 : 0);
  for (const s of [-1, 1]) {
    z -= 0.2 * bump((x - s * EYE_X) / 0.66, (y - EYE_Y) / 0.4);
    z += 0.12 * bump((x - s * 0.95) / 0.62, (y - 2.85) / 0.55);
  }
  // Calm lips with lifted corners.
  const lift = 0.1 * (x / 0.85) ** 2;
  z += 0.24 * bump(x / 0.9, (y - lift - 2.27) / 0.17) + 0.2 * bump(x / 0.72, (y - lift - 1.93) / 0.17) - 0.1 * bump(x / 0.98, (y - lift - 2.1) / 0.09);
  z += 0.22 * bump(x / 0.66, (y - 1.38) / 0.36);
  return z;
}

function face(): BufferGeometry[] {
  const rows = [CHIN, 1.1, 1.3, 1.5, 1.7, 1.86, 1.97, 2.08, 2.18, 2.3, 2.45, 2.62, 2.8, 3.0, 3.2, 3.38, 3.55, 3.72, 3.9, 4.04, 4.18, 4.32, 4.55, 4.85, BROW];
  const cols = [-1, -0.93, -0.82, -0.68, -0.54, -0.41, -0.29, -0.17, -0.08, 0, 0.08, 0.17, 0.29, 0.41, 0.54, 0.68, 0.82, 0.93, 1];
  const point = (i: number, j: number): V3 => {
    const y = rows[j];
    const x = cols[i] * cheek(y);
    return [x, y, FACE_Z + relief(x, y)];
  };
  const groups: Record<number, number[]> = {};
  const add = (hex: number, ...pts: V3[]) => (groups[hex] ??= []).push(...pts.flat());
  for (let j = 0; j + 1 < rows.length; j++) {
    const y = (rows[j] + rows[j + 1]) / 2;
    for (let i = 0; i + 1 < cols.length; i++) {
      const x = ((cols[i] + cols[i + 1]) / 2) * cheek(y);
      const lift = 0.1 * (x / 0.85) ** 2;
      const mouth = Math.abs(x) < 0.9 && Math.abs(y - lift - 2.1) < 0.29;
      const hex = mouth ? (Math.abs(y - lift - 2.08) < 0.06 ? 0x6a6a66 : 0xc4bcb0) : bump((Math.abs(x) - EYE_X) / 0.6, (y - EYE_Y) / 0.36) > 0 ? 0xbcbcb8 : 0xf0efe8;
      const [a, b, c, d] = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
      if (cols[i] < 0) add(hex, a, b, d, b, c, d);
      else add(hex, a, b, c, a, c, d);
    }
    // The sides go back into the wall.
    for (const s of [-1, 1]) {
      const i = s < 0 ? 0 : cols.length - 1;
      const [a, d] = [point(i, j), point(i, j + 1)];
      const [b, c]: V3[] = [[a[0], a[1], FACE_Z - 0.3], [d[0], d[1], FACE_Z - 0.3]];
      if (s < 0) add(0xc8c8c4, b, a, d, b, d, c);
      else add(0xc8c8c4, a, b, c, a, c, d);
    }
  }
  return Object.entries(groups).map(([hex, p]) => tris(p, Number(hex)));
}

/** The outline of an open eye, corners at y = 0. */
function almond(w: number, up: number, down: number): V2[] {
  const n = 6;
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) out.push([lerp(-w, w, i / n), -down * Math.sin((i / n) * Math.PI) ** 0.8]);
  for (let i = n - 1; i > 0; i--) out.push([lerp(-w, w, i / n), up * Math.sin((i / n) * Math.PI) ** 0.8]);
  return out;
}

const EYE_Z = FACE_Z + relief(EYE_X, EYE_Y) + 0.14;

/** Blocks with open joints, each a little different. */
function ashlar(x0: number, x1: number, y0: number, y1: number, z: number, deep: number, tall: number, seed: number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const rows = Math.max(1, Math.round((y1 - y0) / tall));
  const h = (y1 - y0) / rows;
  for (let j = 0; j < rows; j++) {
    let x = x0;
    let i = 0;
    while (x < x1 - 0.01) {
      const k = Math.sin(seed * 7.3 + j * 3.1 + i * 5.7);
      let w = 0.95 + 0.35 * k + (j % 2) * 0.12;
      if (x1 - x - w < 0.55) w = x1 - x;
      const out2 = 0.06 * Math.sin(seed + j * 9.7 + i * 4.3);
      const grey = [0xc9c9c4, 0xb4b4ae, 0xd8d6cc, 0xbebcb2][Math.abs(Math.round(seed + j * 3 + i * 5)) % 4];
      out.push(box(w - 0.05, h - 0.05, deep, x + w / 2, y0 + j * h + h / 2, z + out2, grey));
      x += w;
      i++;
    }
  }
  return out;
}

const BOWL_X = 2.95;
const BOWL_Z = 1.5;
/** Where strands of the vine hang: x, y of the top, z. */
const VINES: V3[] = [[-2.35, 6.05, -0.5], [-1.95, 6.05, -0.45], [2.15, 6.05, -0.5], [-4.3, 5.0, -0.85], [3.55, 5.0, -0.8], [4.45, 3.3, -0.55], [-3.2, 3.3, -0.55], [0.9, 7.15, -1.05]];

/** Grey drawing colours into mossy sandstone: the stone of the jungle is nearly black, and a face needs light. */
function sandstone(parts: BufferGeometry[]): BufferGeometry[] {
  for (const g of parts) {
    const c = g.attributes.color;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 0.5, c.getY(i) * 0.49, c.getZ(i) * 0.37);
  }
  return parts;
}

function temple(): Part[] {
  const stone: BufferGeometry[] = [
    // The wall behind the face and the frame around it.
    ...ashlar(-2.5, 2.5, 0.2, 5.9, -2.25, 1.1, 0.72, 1),
    ...[-2.12, 2.12].flatMap((x) => [box(0.62, 5.1, 0.55, x, 3.1, -1.5, 0xa9a9a2), box(0.85, 0.32, 0.75, x, 0.95, -1.42, 0xd5d3c8), box(0.85, 0.3, 0.75, x, 5.55, -1.42, 0xd5d3c8), ...[2.1, 3.5, 4.6].map((y) => box(0.74, 0.16, 0.68, x, y, -1.46, 0xd5d3c8))]),
    // Crown of the face: a band, little squares and a fan of petals.
    box(3.55, 0.36, 0.85, 0, 5.3, -1.2, 0xe2e0d6),
    ...[-1.45, -0.87, -0.29, 0.29, 0.87, 1.45].map((x) => box(0.34, 0.2, 0.1, x, 5.3, -0.74, 0x8e8e88)),
    ...[-3, -2, -1, 0, 1, 2, 3].map((i) => taper(0, 1.05 - Math.abs(i) * 0.14, [0.2, 0.16, -0.16], [0.07, 0.1, -0.1], i % 2 ? 0xc6c4ba : 0xe6e4da).rotateZ(-i * 0.17).translate(i * 0.45, 5.47, -1.05 - Math.abs(i) * 0.02)),
    ball(0.24, 0, 5.62, -0.82, 0x9a9a92, 1, 1.15, 0.6, 1),
    // Long ears with round plugs.
    ...[-1, 1].flatMap((s) => [box(0.3, 1.75, 0.4, s * 1.76, 3.2, -1.25, 0xd0cec4), box(0.36, 0.3, 0.46, s * 1.76, 4.05, -1.24, 0xb8b6ac), lying(0.3, 0.2, s * 1.78, 2.25, -1.0, 'z', 0xe4e2d8, 9), lying(0.12, 0.24, s * 1.78, 2.25, -0.98, 'z', 0x77776f, 7)]),
    // Lintel and three steps of the roof.
    box(5.9, 0.42, 1.9, 0, 6.3, -1.75, 0xd9d7cc),
    ...Array.from({ length: 11 }, (_, i) => box(0.26, 0.2, 0.16, -2.5 + i * 0.5, 6.04, -0.86, 0xb0aea4)),
    ...ashlar(-2.3, 2.3, 6.5, 7.05, -1.95, 1.3, 0.55, 4),
    box(4.9, 0.2, 1.6, 0, 7.16, -1.95, 0xd9d7cc),
    ...ashlar(-1.55, 1.55, 7.26, 7.76, -2.05, 1.1, 0.5, 8),
    box(3.4, 0.18, 1.35, 0, 7.85, -2.05, 0xd9d7cc),
    taper(7.94, 8.55, [0.75, -1.65, -2.45], [0.45, -1.8, -2.3], 0xc4c2b8),
    ball(0.3, 0, 8.82, -2.05, 0xd9d7cc, 1, 1.2, 1, 1),
    cone(0.14, 0.5, 0, 9.05, -2.05, 0xd9d7cc, 6),
    // Curled ends of the eaves.
    ...[-1, 1].flatMap((s) => [[2.85, 6.6, -0.95], [2.32, 7.36, -1.3], [1.62, 8.05, -1.55]].map(([x, y, z]) => taper(0, 0.42, [0.16, 0.16, -0.16], [0.04, 0.06, -0.06], 0xe2e0d6).rotateZ(-s * 0.55).translate(s * x, y - 0.05, z))),
    // Towers at both sides, in three tiers, one of them broken.
    ...[-1, 1].flatMap((s) => [
      ...ashlar(s * 3.75 - 0.95, s * 3.75 + 0.95, 0.2, 3.3, -1.85, 1.9, 0.62, 2 + s),
      box(2.25, 0.3, 2.2, s * 3.75, 3.44, -1.85, 0xd9d7cc),
      ...ashlar(s * 3.8 - 0.7, s * 3.8 + 0.7, 3.6, 4.95, -2.0, 1.4, 0.66, 6 + s),
      box(1.7, 0.24, 1.7, s * 3.8, 5.07, -2.0, 0xd9d7cc),
      // A small niche with a round stone in it.
      box(0.62, 0.9, 0.1, s * 3.8, 4.25, -1.28, 0x55554f),
      ball(0.2, s * 3.8, 4.15, -1.24, 0xd5d3c8, 1, 1.4, 0.5, 1),
      box(0.8, 0.12, 0.2, s * 3.8, 4.78, -1.22, 0xd9d7cc),
    ]),
    ...ashlar(-4.3, -3.3, 5.2, 6.2, -2.05, 0.9, 0.5, 11),
    cone(0.62, 0.8, -3.8, 6.2, -2.05, 0xc4c2b8, 6),
    box(0.9, 0.45, 0.8, 3.55, 5.42, -2.05, 0xbebcb2, 0.12),
    // Broad stairs with cheeks.
    ...[0, 1, 2].map((i) => box(4.5 - i * 0.35, 0.3, 2.5 - i * 0.62, 0, 0.12 + i * 0.28, -0.3 - i * 0.3, i % 2 ? 0xc9c7bc : 0xdcdad0)),
    ...[-1, 1].map((s) => taper(0, 0.95, [0.28, 1.05, -1.2], [0.22, 0.3, -1.2], 0xb4b2a8).translate(s * 2.42, 0, -0.1)),
    // Paving, and blocks that have fallen.
    ...[[-1.3, 1.6, 0.3], [0.05, 1.75, -0.2], [1.35, 1.55, 0.1], [-0.6, 2.55, 0.5], [0.75, 2.6, -0.4], [0.1, 3.45, 0.15]].map(([x, z, t]) => box(1.1, 0.12, 0.8, 0, 0.02, 0, 0xb8b6ac).rotateY(t * 0.3).translate(x, 0, z)),
    box(0.95, 0.55, 0.7, 0, 0, 0, 0xc4c2b8).rotateZ(0.3).rotateY(0.7).translate(-4.6, 0.25, 0.4),
    box(0.7, 0.45, 0.6, 0, 0, 0, 0xb0aea4).rotateZ(-0.15).rotateY(-0.4).translate(4.9, 0.2, -0.2),
    box(0.55, 0.35, 0.5, 0, 0, 0, 0xbebcb2).rotateY(0.3).translate(4.45, 0.17, 0.7),
    // Stands of the bowls.
    ...[-1, 1].flatMap((s) => [box(0.8, 0.2, 0.8, s * BOWL_X, 0.1, BOWL_Z, 0xc9c7bc), cyl(0.24, 0.18, 0.7, s * BOWL_X, 0.2, BOWL_Z, 0xd5d3c8, 8), cyl(0.3, 0.3, 0.1, s * BOWL_X, 0.55, BOWL_Z, 0xa9a9a2, 8), cyl(0.24, 0.55, 0.34, s * BOWL_X, 0.9, BOWL_Z, 0xdcdad0, 10)]),
  ];
  const BARK = 0x6e5138;
  const BARK2 = 0x86684a;
  const plain: BufferGeometry[] = [
    // A carved collar under the chin, and striped cloth of stone beside the ears.
    ...sandstone([
      box(1.5, 0.2, 0.7, 0, 0.93, -1.25, 0xd9d7cc),
      ...[-0.54, -0.18, 0.18, 0.54].map((x) => ball(0.13, x, 0.93, -0.88, 0xa9a9a2, 1, 1, 0.5, 0)),
      ...[-1, 1].flatMap((s) => [2.0, 2.36, 2.72, 3.08, 3.44, 3.8, 4.16, 4.52, 4.88].map((y, i) => box(0.3, 0.3, 0.3 + (i % 2) * 0.08, s * 2.04, y, -1.2, i % 2 ? 0xdcdad0 : 0x9c9c94))),
    ]),
    ...sandstone(face()).map((g) => {
      // A little paler than the wall it comes out of.
      const c = g.attributes.color;
      for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 1.12, c.getY(i) * 1.13, c.getZ(i) * 1.12);
      return g;
    }),
    // The dark of the eyes, and the lines of the closed face.
    ...[-1, 1].map((s) => flat(almond(0.47, 0.24, 0.17), EYE_Z - 0.07, 0x23261c).translate(s * EYE_X, EYE_Y, 0)),
    ...[-1, 1].map((s) => ball(0.09, s * 0.2, 2.68, FACE_Z + relief(0.2, 2.7) - 0.02, 0x46483c, 1, 0.55, 0.6, 1)),
    // Ash in the bowls.
    ...[-1, 1].map((s) => cyl(0.48, 0.42, 0.05, s * BOWL_X, 1.2, BOWL_Z, 0x33261e, 10)),
    // Roots that hold the stones.
    ...snake([[-3.3, 6.6, -1.2], [-2.75, 5.5, -0.8], [-2.55, 4.2, -1.05], [-2.8, 2.9, -0.82], [-2.45, 1.7, -0.75], [-2.85, 0.7, -0.3], [-3.3, -0.1, 0.5]], 0.14, 0.24, BARK, 6),
    ...snake([[-2.55, 4.2, -1.05], [-3.5, 3.55, -0.7], [-3.55, 2.5, -0.8], [-4.3, 1.5, -0.75], [-4.55, -0.1, -0.2]], 0.13, 0.1, BARK2),
    ...snake([[-3.3, 6.6, -1.2], [-1.9, 6.55, -0.75], [-0.9, 6.62, -0.78], [0.1, 6.45, -0.75]], 0.14, 0.07, BARK2),
    ...snake([[4.1, 5.6, -1.8], [4.6, 4.2, -1.15], [4.35, 3.5, -0.68], [4.85, 2.2, -0.8], [4.55, 1.1, -0.72], [4.9, -0.1, -0.1]], 0.13, 0.22, BARK, 6),
    ...snake([[4.35, 3.5, -0.68], [3.2, 2.6, -0.82], [3.35, 1.4, -0.8], [2.75, 0.6, -0.55], [2.9, -0.1, 0.2]], 0.11, 0.08, BARK2),
    ...snake([[3.6, 6.2, -2.4], [3.1, 6.65, -1.3], [2.2, 6.62, -0.76], [2.5, 5.6, -0.95], [2.42, 4.6, -1.3]], 0.16, 0.06, BARK),
    // A thick liana from tower to tower.
    ...snake([[-4.3, 6.2, -1.4], [-3.0, 5.35, -0.6], [-1.8, 5.95, -0.55]], 0.05, 0.05, 0x55702c),
    ...snake([[2.0, 7.1, -1.0], [3.0, 5.6, -0.7], [4.4, 5.15, -1.2]], 0.05, 0.05, 0x55702c),
  ];
  // Still vines lie flat on the stones.
  const vine = (x: number, y: number, z: number, long: number, seed: number) => [
    bar([x, y, z], [x + 0.06 * Math.sin(seed), y - long, z + 0.02], 0.025, 0x9a9a9a),
    ...Array.from({ length: Math.round(long / 0.2) }, (_, i) => leafAt(x + 0.06 * Math.sin(seed) * ((i * 0.2) / long), y - 0.1 - i * 0.2, z + 0.05, 0.5 * Math.sin(i * 2.7 + seed), (i % 2 ? 1 : -1) * 0.9, 0.24 - i * 0.004, i % 3 ? 0xffffff : 0xd4d4d4)),
  ];
  const green: BufferGeometry[] = [
    ...vine(-4.45, 3.3, -0.84, 2.2, 1), ...vine(-3.95, 4.9, -1.2, 1.3, 2), ...vine(3.15, 3.3, -0.84, 1.3, 3), ...vine(4.25, 4.9, -1.2, 1.5, 4), ...vine(-1.35, 7.1, -1.2, 0.9, 5), ...vine(1.75, 6.1, -0.72, 0.8, 6), ...vine(-2.1, 7.1, -1.12, 1.2, 7),
    // Moss and tufts on the ledges.
    ...[[-4.55, 5.25, -1.6, 0.5], [3.3, 5.3, -1.45, 0.42], [-2.5, 6.6, -1.2, 0.55], [2.75, 6.6, -1.5, 0.65], [1.9, 7.35, -1.6, 0.42], [-1.2, 8.0, -1.9, 0.38], [4.55, 3.65, -1.0, 0.5], [-4.8, 3.6, -1.6, 0.55], [-4.9, 0.3, 0.8, 0.4], [5.2, 0.25, 0.3, 0.45], [3.4, 0.15, 0.4, 0.3], [-3.6, 0.2, -0.4, 0.45]].map(([x, y, z, r]) => blob(r, x, y, z, 0.55, 0xd8d8d8)),
    ...Array.from({ length: 26 }, (_, i) => {
      const s = i % 2 ? 1 : -1;
      const spots: V3[] = [[2.7, 6.65, -1.0], [4.5, 5.2, -1.4], [3.0, 3.6, -0.75], [1.5, 7.3, -1.2], [4.6, 0.55, -0.6]];
      const [x, y, z] = spots[i % 5];
      return leafAt(s * x + Math.sin(i * 7) * 0.45, y + 0.12, z + Math.cos(i * 5) * 0.25, Math.sin(i * 3), 1.5 * Math.sin(i * 2.3) + 1.6, 0.55, i % 3 ? 0xffffff : 0xc8c8c8);
    }),
  ];
  // Trees that grew up behind it, so that it stands in the forest and not before the sky alone.
  const trees: V3[] = [[-3.4, 5.0, -4.3], [3.7, 5.7, -4.5], [0.5, 6.7, -4.9], [-4.9, 2.9, -3.6], [5.1, 3.1, -3.5]];
  const trunks = trees.flatMap(([x, y, z], i) => [...snake([[x * 0.82, -0.2, z - 0.2], [x * 0.95 + 0.25 * Math.sin(i * 3), y * 0.55, z], [x, y, z]], 0.3, 0.13, 0x5e4a36, 6), ...snake([[x * 0.95, y * 0.55, z], [x + (i % 2 ? 0.9 : -0.9), y * 0.82, z + 0.2]], 0.1, 0.06, 0x5e4a36)]);
  const crowns = trees.flatMap(([x, y, z], i) => {
    const r = i < 3 ? 1.15 : 0.85;
    return [
      blob(r, x, y + 0.2, z, 0.55, 0xd8d8d8),
      ...[0, 1, 2, 3, 4].map((k) => blob(r * 0.55, x + Math.cos(k * 1.26 + i) * r, y + Math.sin(k * 2.3 + i) * r * 0.3, z + Math.sin(k * 1.26 + i) * r * 0.7, 0.5, k % 2 ? 0xf8f8f8 : 0xb8b8b8, 0)),
      ...Array.from({ length: 12 }, (_, k) => leafAt(x + Math.cos(k * 0.52 + i) * r * 1.35, y - 0.05 + Math.sin(k * 1.9) * 0.3, z + Math.sin(k * 0.52 + i) * r, k * 1.3, 0.9 * Math.sin(k * 2.7), 0.6, k % 3 ? 0xffffff : 0xc8c8c8)),
    ];
  });
  const flowers = [[-4.3, 6.55, -1.5], [2.95, 6.95, -1.15], [4.75, 3.9, -0.8], [-2.3, 6.95, -1.0], [-4.95, 0.65, 0.9], [5.25, 0.55, 0.45]].flatMap(([x, y, z], i) => [
    ...[0, 1, 2, 3, 4].map((k) => ball(0.09, x + Math.cos(k * 1.257) * 0.11, y + Math.sin(k * 1.257) * 0.11, z, i % 2 ? 0xe4567a : 0xf2a23c, 1, 1, 0.45, 0)),
    ball(0.06, x, y, z + 0.05, 0xf7e27a, 1, 1, 1, 0),
  ]);
  return [part('temple', 'plain', [...sandstone(stone), ...plain, ...flowers, ...trunks]), part('temple', 'bush', green), part('temple', 'leaf', crowns)];
}

/** A heavy lid hanging from y = 0, with the line of the lashes at its lower edge. */
function lid(): BufferGeometry {
  const w = 0.49;
  const n = 6;
  const top = (i: number) => 0.25 * Math.sin((i / n) * Math.PI) ** 0.8 - 0.26;
  const bottom = (i: number) => -0.26 - 0.19 * Math.sin((i / n) * Math.PI) ** 0.8;
  const out: BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [lerp(-w, w, i / n), lerp(-w, w, (i + 1) / n)];
    const z = (k: number) => 0.09 * Math.sin((k / n) * Math.PI);
    const q = (y0: (k: number) => number, y1: (k: number) => number, z0: number, z1: number, hex: number) =>
      tris([x0, y0(i), z(i) + z0, x1, y0(i + 1), z(i + 1) + z0, x1, y1(i + 1), z(i + 1) + z1, x0, y0(i), z(i) + z0, x1, y1(i + 1), z(i + 1) + z1, x0, y1(i), z(i) + z1], hex);
    out.push(q(bottom, top, 0.04, 0, 0x8b9678), q((k) => bottom(k) - 0.055, bottom, 0.03, 0.05, 0x333a2a));
  }
  return merge(out);
}

const temples: LiveDesign = {
  parts: () => [
    { geometry: lid(), look: 'plain', count: 2, shadow: false },
    { geometry: merge([flat(almond(0.44, 0.22, 0.15), 0, 0xffffff), flat(almond(0.3, 0.15, 0.1), 0.012, 0xffffcc)]), look: 'glow', count: 2 },
    { geometry: merge([oval(0, 0, 0.1, 0.14, 0, 0x14200c, 8), oval(0.035, 0.045, 0.028, 0.028, 0.008, 0xf4ffd0, 6)]), look: 'glow', count: 2 },
    { geometry: halo(0.62, 0.2), look: 'beam', count: 2 },
    // Tongues of fire: white, coloured by the copy.
    { geometry: merge([cone(0.2, 0.75, 0, 0.1, 0, 0xffffff, 5), cyl(0.04, 0.2, 0.12, 0, -0.02, 0, 0xffffff, 5)]), look: 'glow', count: 8 },
    { geometry: halo(1.7, 0.32), look: 'beam', count: 2 },
    { geometry: leafShape(0.11, 0.3, 0xffffff).translate(0, 0.15, 0), look: 'plain', count: 6 },
    { geometry: merge([bar([0, 0, 0], [0, -1.7, 0], 0.022, 0x4c6a2a), ...Array.from({ length: 9 }, (_, i) => leafAt(0, -0.12 - i * 0.19, 0, Math.sin(i * 2.1) * 0.9, (i % 2 ? 1 : -1) * 0.85, 0.27 - i * 0.012, i % 3 ? 0x5f9a3a : 0x86b847))]), look: 'plain', count: 8 },
    { geometry: ball(0.1, 0, 0, 0, 0xc9cec4, 1, 1, 1, 0), look: 'soft', count: 8, shadow: false },
    { geometry: firelight([...face(), ...[-2.12, 2.12].flatMap((x) => [box(0.62, 5.1, 0.55, x, 3.1, -1.5, 0x8a8a84), box(0.85, 0.3, 0.75, x, 5.55, -1.42, 0x9a9a92)]), ...[0, 1, 2].map((i) => box(4.5 - i * 0.35, 0.3, 2.5 - i * 0.62, 0, 0.12 + i * 0.28, -0.3 - i * 0.3, 0x8a8a84))], [[-BOWL_X, 1.9, BOWL_Z], [BOWL_X, 1.9, BOWL_Z]]), look: 'beam' },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near, rng } = now;
    const wake = near < (mind.wake ? 40 : 34) ? 1 : 0;
    if (wake !== (mind.wake ?? 0)) puppet.say('stoneGrind', wake ? 0.9 : 0.6, 0, 3.5, -1);
    mind.wake = wake;
    mind.open = towards(mind.open ?? 0, wake, dt * (wake ? 0.55 : 0.4));
    const open = smoothstep(0, 1, mind.open);
    // The eyes go after the car.
    mind.lx = ease(mind.lx ?? 0, clamp(now.carX / Math.max(6, Math.abs(now.carZ)), -1, 1), 2.5, dt);
    for (const s of [-1, 1]) {
      const x = s * EYE_X;
      if (open > 0.01) {
        puppet.put(1, 0, x, EYE_Y, EYE_Z - 0.045, 0, 0, 0, 1, tint(0xc4e84a, open * (0.95 + now.dark * 0.35 + 0.08 * Math.sin(time * 1.6))));
        puppet.put(2, 0, x + mind.lx * 0.19, EYE_Y - 0.01, EYE_Z - 0.015);
        if (now.dark > 0.3) puppet.put(3, 0, x, EYE_Y, EYE_Z + 0.12, 0, 0, 0, [1.25, 0.75, 1], tint(0xb8e848, open * now.dark));
      }
      puppet.put(0, 0, x, EYE_Y + 0.26, EYE_Z + 0.02, 0, 0, 0, [1, 1 - 0.66 * open, 1]);
    }
    mind.fire = towards(mind.fire ?? 0, near < 48 && now.dark > 0.4 ? 1 : 0, dt * 0.7);
    for (let b = 0; b < 2; b++) {
      const bx = (b ? 1 : -1) * BOWL_X;
      const f = mind.fire;
      if (f > 0.01) {
        for (let k = 0; k < 4; k++) {
          const phase = rng() * 6.28;
          const a = k * 2.1 + b;
          const r = k ? 0.19 : 0;
          const tall = f * (k ? 0.75 : 1.35) * (1 + 0.22 * Math.sin(time * 7 + phase) + 0.14 * Math.sin(time * 11.3 + phase * 2));
          puppet.put(4, 0, bx + Math.cos(a) * r, 1.22, BOWL_Z + Math.sin(a) * r, Math.sin(time * 3.1 + phase) * 0.1, a, Math.sin(time * 4.3 + phase) * 0.12, [f, tall, f], tint(k === 0 ? 0xffa42c : k === 3 ? 0xffd25a : 0xf4641c, 1.1));
        }
        puppet.put(5, 0, bx, 1.65, BOWL_Z + 0.25, 0, toCar(now), 0, 1 + 0.06 * Math.sin(time * 5 + b * 2), tint(0xff8a2c, f));
      }
      // A thread of incense by day.
      if (now.dark < 0.6) {
        for (let k = 0; k < 4; k++) {
          const t = (time * 0.22 + k / 4 + b * 0.13) % 1;
          puppet.put(8, 0, bx + Math.sin(t * 5 + b) * 0.16 * t + now.wind * t * 0.4, 1.3 + t * 1.7, BOWL_Z, t * 3, t * 4, 0, Math.sin(t * Math.PI) * (0.55 + t * 0.5));
        }
      } else {
        rng();
      }
    }
    if (mind.fire > 0.01) puppet.put(9, 0, 0, 0, 0, 0, 0, 0, 1, tint(0xffffff, mind.fire * (1 + 0.12 * Math.sin(time * 6.1) + 0.08 * Math.sin(time * 9.7))));
    for (let i = 0; i < 6; i++) {
      const [x, z, off] = [(rng() - 0.5) * 9, -0.4 + rng() * 2.6, rng()];
      const t = (time * 0.09 + off) % 1;
      const y = 6.4 * (1 - t) + 0.08;
      puppet.put(6, 0, x + Math.sin(t * 17 + i) * 0.45, y, z, t * 21, t * 13 + i, Math.sin(t * 25) * 0.9, Math.min(1, t * 8, (1 - t) * 8), tint(i % 3 ? 0x7fa83c : 0xd2a33a));
    }
    for (let i = 0; i < VINES.length; i++) {
      const [x, y, z] = VINES[i];
      const phase = i * 1.9;
      puppet.put(7, 0, x, y, z, Math.sin(time * 0.9 + phase) * 0.035, 0, Math.sin(time * 0.7 + phase) * (0.03 + now.wind * 0.05), [1, i > 5 ? 0.7 : 0.8 + 0.35 * ((i * 37) % 5) / 5, 1]);
    }
  },
};

// ---------- paintings on the rock ----------

/** The face of the slab, and the paint a little before it. */
const WALL_Z = -2.6;
const PAINT_Z = WALL_Z + 0.07;
// The stone is dark, so that headlights leave it a calm brown, and the paint is bright or nearly black on it.
const RED = 0xc8461a;
const UMBER = 0x2c1208;
const OCHRE = 0xe09a30;
const COAL = 0x1c0e09;
const CLAY = 0xe8cc98;

/** A bison running to the left (+X is its tail); pose = how far the legs are flung out. */
function bison(x: number, y: number, s: number, pose: number, z: number): BufferGeometry[] {
  const P = (px: number, py: number): V2 => [x + px * s, y + py * s + pose * 0.05 * s];
  const body: V2[] = [[-0.72, 0.2], [-1.05, 0.12], [-1.12, 0.34], [-0.95, 0.66], [-0.62, 0.98], [-0.28, 1.04], [0.1, 0.82], [0.55, 0.68], [0.95, 0.6], [1.08, 0.38], [0.94, 0.08], [0.6, -0.02], [0.3, 0.14], [-0.15, 0.04], [-0.52, -0.06]];
  const leg = (hipX: number, hipY: number, knee: V2, foot: V2) => chain([P(hipX, hipY), P(knee[0], knee[1]), P(foot[0], foot[1])], 0.17 * s, 0.07 * s, z + 0.004, 0x8c2a0e);
  const out = pose;
  return [
    flat(body.map(([px, py]) => P(px, py)), z, RED),
    // Mane and head, darker.
    flat([P(-0.72, 0.2), P(-1.05, 0.12), P(-1.12, 0.34), P(-0.95, 0.66), P(-0.62, 0.98), P(-0.28, 1.04), P(-0.34, 0.7), P(-0.55, 0.36)], z + 0.008, UMBER),
    ...chain([P(-0.94, 0.62), P(-1.14, 0.82), P(-1.02, 1.0)], 0.1 * s, 0.03 * s, z + 0.012, COAL),
    ...chain([P(-0.82, 0.68), P(-0.86, 0.9), P(-0.72, 1.02)], 0.09 * s, 0.03 * s, z + 0.012, COAL),
    oval(...P(-0.93, 0.44), 0.045 * s, 0.045 * s, z + 0.016, 0xe8c48a, 6),
    ...leg(-0.55, 0.1, [-0.7 - out * 0.2, -0.22 + out * 0.04], [-0.62 - out * 0.68, -0.55 + out * 0.14]),
    ...leg(-0.34, 0.08, [-0.3 - out * 0.28, -0.24], [-0.5 - out * 0.34 + (1 - out) * 0.5, -0.56]),
    ...leg(0.62, 0.14, [0.52 + out * 0.3, -0.18], [0.7 + out * 0.34 - (1 - out) * 0.5, -0.56]),
    ...leg(0.9, 0.2, [1.02 + out * 0.2, -0.14 + out * 0.04], [0.9 + out * 0.7, -0.52 + out * 0.12]),
    ...chain([P(1.04, 0.5), P(1.28, 0.62 + out * 0.1), P(1.36, 0.42 + out * 0.3)], 0.07 * s, 0.03 * s, z + 0.012, UMBER),
    oval(...P(1.37, 0.4 + out * 0.32), 0.07 * s, 0.11 * s, z + 0.016, UMBER, 6, 0.6),
  ];
}

/** A hunter running to the right (towards -X... the beast is on his right hand), seen as cave painters saw him. */
function hunter(x: number, y: number, s: number, stride: number, z: number, hex: number): BufferGeometry[] {
  // Faces +X: the herd is that way.
  const P = (px: number, py: number): V2 => [x + px * s, y + py * s + (1 - stride) * 0.04];
  const k = stride;
  return [
    flat([P(-0.1, 0.52), P(0.06, 0.5), P(0.27, 0.93), P(0.05, 0.99)], z, hex),
    oval(...P(0.21, 1.13), 0.105 * s, 0.11 * s, z, hex, 8),
    ...chain([P(0.19, 1.2), P(0.02, 1.34), P(-0.12, 1.28)], 0.06 * s, 0.015 * s, z + 0.003, OCHRE),
    ...chain([P(-0.02, 0.55), P(lerp(0.14, 0.34, k), lerp(0.28, 0.36, k)), P(lerp(0.02, 0.62, k), 0.02)], 0.13 * s, 0.055 * s, z + 0.004, hex),
    ...chain([P(-0.06, 0.55), P(lerp(-0.02, -0.3, k), lerp(0.25, 0.3, k)), P(lerp(-0.28, -0.68, k), lerp(0.16, 0.14, k))], 0.13 * s, 0.055 * s, z + 0.006, hex),
    // Bow arm forward, the other drawn back.
    ...chain([P(0.16, 0.88), P(0.52, 0.86)], 0.065 * s, 0.045 * s, z + 0.008, hex),
    ...chain([P(0.12, 0.88), P(-0.12, 0.78), P(0.14, 0.82)], 0.065 * s, 0.045 * s, z + 0.01, hex),
    ...chain([P(0.42, 1.34), P(0.56, 1.14), P(0.6, 0.86), P(0.54, 0.58), P(0.4, 0.4)], 0.05 * s, 0.05 * s, z + 0.012, OCHRE),
    ...chain([P(0.42, 1.34), P(0.14, 0.83), P(0.4, 0.4)], 0.022, 0.022, z + 0.012, COAL),
  ];
}

const arrow = (x: number, y: number, z: number, tilt: number): BufferGeometry[] => {
  const P = (px: number, py: number): V2 => [x + px * Math.cos(tilt) - py * Math.sin(tilt), y + px * Math.sin(tilt) + py * Math.cos(tilt)];
  return [stroke(P(-0.34, 0), P(0.3, 0), 0.045, 0.045, z, COAL), flat([P(0.46, 0), P(0.27, 0.09), P(0.27, -0.09)], z + 0.002, COAL), stroke(P(-0.34, 0), P(-0.46, 0.09), 0.035, 0.035, z, OCHRE), stroke(P(-0.34, 0), P(-0.46, -0.09), 0.035, 0.035, z, OCHRE)];
};

/** Six pictures of the shadow play; picture 0 is how it stands when nobody looks. */
function frame(n: number): BufferGeometry {
  const z = PAINT_Z;
  const gait = (k: number) => [1, 0.62, 0.15, 0, 0.45, 0.85][k % 6];
  return merge([
    ...bison(1.45, 2.05, 1.12, gait(n), z),
    ...bison(3.0, 3.35, 0.56, gait(n + 3), z),
    // In the pictures the men face the beasts, which flee to the right.
    ...hunter(-2.95, 1.0, 1.15, gait(n), z, CLAY),
    ...hunter(-1.75, 1.35, 1.0, gait(n + 2), z, OCHRE),
    ...hunter(-2.45, 2.55, 0.8, gait(n + 4), z, CLAY),
    ...arrow(lerp(-0.9, 0.25, n / 5), lerp(2.45, 2.55, n / 5) + Math.sin((n / 5) * Math.PI) * 0.18, z + 0.03, 0.35 - n * 0.13),
    // The sun, its rays a sixth of their spacing further in every picture.
    oval(-0.35, 3.85, 0.27, 0.27, z, OCHRE, 12),
    oval(-0.35, 3.85, 0.13, 0.13, z + 0.008, RED, 8),
    ...Array.from({ length: 10 }, (_, i) => {
      const a = ((i + n / 6) / 10) * Math.PI * 2;
      return stroke([-0.35 + Math.cos(a) * 0.36, 3.85 + Math.sin(a) * 0.36], [-0.35 + Math.cos(a) * 0.58, 3.85 + Math.sin(a) * 0.58], 0.09, 0.03, z, OCHRE);
    }),
  ]);
}

/** A hand blown round with paint. */
function hand(x: number, y: number, turn: number, s: number, hex: number, z: number): BufferGeometry[] {
  const P = (px: number, py: number): V2 => [x + (px * Math.cos(turn) - py * Math.sin(turn)) * s, y + (px * Math.sin(turn) + py * Math.cos(turn)) * s];
  return [
    flat([P(-0.11, -0.16), P(0.09, -0.16), P(0.13, 0.06), P(-0.12, 0.07)], z, hex),
    ...([[-0.095, 0.04, -0.16, 0.24], [-0.03, 0.06, -0.05, 0.31], [0.04, 0.06, 0.06, 0.3], [0.1, 0.03, 0.16, 0.22]] as const).map(([a, b, c, d]) => stroke(P(a, b), P(c, d), 0.055 * s, 0.045 * s, z + 0.002, hex)),
    stroke(P(0.09, -0.08), P(0.25, 0.04), 0.07 * s, 0.05 * s, z + 0.004, hex),
  ];
}

function paintings(): Part[] {
  const z = PAINT_Z;
  const GOAT = 0xc4a478;
  // The slab: a flat smooth face, rough sides that run back into the rock.
  const rim: V2[] = [[-4.1, -0.3], [-4.25, 1.3], [-3.85, 2.5], [-3.95, 3.7], [-3.0, 4.45], [-1.7, 4.55], [-0.5, 4.95], [1.0, 4.7], [2.1, 4.95], [3.35, 4.45], [3.95, 3.5], [3.8, 2.3], [4.2, 1.1], [4.0, -0.3]];
  const back = rim.map(([x, y], i): V3 => [x * (1.14 + 0.05 * Math.sin(i * 2.7)), y * 1.08 + 0.25 * Math.sin(i * 4.1), WALL_Z - 2.1]);
  const mid = rim.map(([x, y], i): V3 => [x * (1.08 + 0.03 * Math.sin(i * 5.3)), y * 1.05, WALL_Z - 0.35 - 0.2 * Math.abs(Math.sin(i * 1.9))]);
  const front = rim.map(([x, y]): V3 => [x, y, WALL_Z]);
  const sides: number[] = [];
  for (const [near, far] of [[front, mid], [mid, back]]) {
    for (let i = 0; i < rim.length; i++) {
      const j = (i + 1) % rim.length;
      // The rim runs clockwise as seen from the road.
      sides.push(...near[i], ...far[i], ...far[j], ...near[i], ...far[j], ...near[j]);
    }
  }
  const stone: BufferGeometry[] = [
    tris(sides, 0xf2f2f2),
    flat(back.map(([x, y]): V2 => [x, y]), WALL_Z - 2.1, 0xcccccc),
    // Boulders that grew round it.
    ...[[-4.7, 0.5, -2.9, 1.15], [-4.6, 2.0, -3.9, 1.35], [4.7, 0.4, -3.0, 1.2], [4.55, 1.9, -3.8, 1.2], [-3.2, 4.3, -4.3, 1.4], [3.0, 4.5, -4.2, 1.5], [0.2, 4.6, -4.6, 1.7], [-5.0, 0.2, -1.8, 0.65], [5.0, 0.15, -1.8, 0.6], [-4.3, 0.1, -1.2, 0.35], [4.3, 0.05, -0.9, 0.3], [-1.7, 5.0, -3.9, 0.9]].map(([x, y, bz, r], i) => blob(r, x, y, bz, 0.85, [0xffffff, 0xdcdcdc, 0xececec][i % 3])),
    // A ledge of a roof over the paintings.
    loft([{ y: 4.75, r: 1.9, z: -3.3, flat: 0.55 }, { y: 5.15, r: 2.3, z: -3.35, flat: 0.6 }, { y: 5.6, r: 1.3, z: -3.6, flat: 0.6 }], 9, 0.14, 0xe0e0e0, 3).scale(1.35, 1, 1),
    // Hearth stones.
    ...Array.from({ length: 8 }, (_, i) => blob(0.17 + 0.04 * (i % 3), -0.3 + Math.sin(i * 0.785) * 0.55, 0.09, -0.7 + Math.cos(i * 0.785) * 0.55, 0.7, i % 2 ? 0xc4c4c4 : 0x999999, 0)),
  ];
  const painted: BufferGeometry[] = [
    // The worn face, pale, in two tones of one stone.
    flat(rim.map(([x, y]): V2 => [x, y]), WALL_Z, 0x60412c),
    flat([[-3.55, 0.45], [-3.7, 2.3], [-3.3, 3.55], [-2.3, 4.15], [-0.6, 4.5], [1.6, 4.45], [3.2, 4.05], [3.65, 2.9], [3.45, 1.5], [3.7, 0.55], [1.5, 0.3], [-1.2, 0.5]], WALL_Z + 0.012, 0x6c4a33),
    // What never stirs: a goat, hands and spots.
    flat([[2.05, 0.85], [2.75, 0.8], [2.9, 1.15], [3.12, 1.28], [3.05, 1.42], [2.8, 1.36], [2.65, 1.16], [2.1, 1.18], [1.95, 1.05]], z, GOAT),
    ...[[2.1, 0.9, 1.98, 0.5], [2.3, 0.88, 2.34, 0.5], [2.6, 0.86, 2.56, 0.5], [2.75, 0.9, 2.9, 0.52]].map(([a, b, c, d]) => stroke([a, b], [c, d], 0.08, 0.04, z, GOAT)),
    ...chain([[2.98, 1.4], [2.9, 1.75], [2.62, 1.88], [2.42, 1.72]], 0.085, 0.025, z + 0.004, GOAT),
    ...chain([[3.04, 1.4], [3.05, 1.7], [2.88, 1.9]], 0.065, 0.02, z + 0.004, GOAT),
    stroke([1.98, 1.1], [1.8, 1.32], 0.07, 0.03, z, GOAT),
    ...hand(-3.2, 3.55, 0.25, 1.25, RED, z),
    ...hand(-3.35, 2.75, 0.45, 1.05, OCHRE, z),
    ...hand(1.4, 0.82, -0.2, 1.15, RED, z),
    ...hand(0.8, 0.7, 0.15, 1.1, OCHRE, z),
    ...hand(1.55, 4.05, -0.35, 1.0, RED, z),
    ...Array.from({ length: 6 }, (_, i) => oval(-1.3 + i * 0.3, 0.75 + Math.sin(i * 1.3) * 0.06, 0.065, 0.065, z, RED, 7)),
    ...chain([[-0.6, 1.25], [-0.25, 1.45], [0.1, 1.22], [0.45, 1.45], [0.8, 1.25]], 0.08, 0.08, z, OCHRE),
    // Charred sticks and ash.
    cyl(0.45, 0.4, 0.04, -0.3, 0, -0.7, 0x4a423c, 10),
    ...[0.3, 1.5, 2.6].map((t) => lying(0.06, 0.75, 0, 0, 0, 'x', 0x2c2019, 5).rotateY(t).translate(-0.3, 0.1, -0.7)),
    // Painter's things: a shell of ochre and a flat stone with red.
    cyl(0.14, 0.18, 0.08, 0.75, 0, -0.9, 0xe8d8b8, 8), cyl(0.12, 0.12, 0.03, 0.75, 0.07, -0.9, RED, 8),
    cyl(0.2, 0.16, 0.1, 1.15, 0, -1.25, 0x8a7a6a, 6), cyl(0.11, 0.11, 0.03, 1.15, 0.09, -1.25, OCHRE, 7),
    bar([0.9, 0.04, -0.6], [1.35, 0.04, -0.9], 0.03, 0x6b4a2a),
  ];
  const green = [[-4.4, 3.35, -3.2, 0.55], [4.3, 3.2, -3.1, 0.5], [-4.9, 0.2, -1.1, 0.35], [4.75, 0.25, -1.3, 0.45], [1.6, 5.7, -3.5, 0.5]].map(([x, y, bz, r]) => blob(r, x, y, bz, 0.6, 0xe0e0e0, 0));
  return [part('paintings', 'stone', stone), part('paintings', 'plain', painted), part('paintings', 'bush', green)];
}

const rockArt: LiveDesign = {
  parts: () => [
    // At rest the paint takes the light like the rock; alive it has a light of its own.
    { geometry: frame(0), look: 'plain', shadow: false },
    ...[0, 1, 2, 3, 4, 5].map((n) => ({ geometry: frame(n), look: 'glow' as const })),
    { geometry: halo(1.15, 0.13), look: 'beam', count: 7 },
    { geometry: merge([cone(0.09, 0.3, 0, 0, 0, 0xffffff, 5), cone(0.06, 0.2, 0.12, 0, 0.08, 0xffffff, 4), cone(0.06, 0.18, -0.11, 0, -0.06, 0xffffff, 4)]), look: 'glow' },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near } = now;
    const woken = now.lit > 0.15 || (near < 17 && now.carZ > -1);
    mind.alive = towards(mind.alive ?? 0, woken ? 1 : 0, dt * (woken ? 0.8 : 0.6));
    const a = mind.alive;
    if (a > 0) {
      // Six pictures a second, like a shadow play.
      mind.t = (mind.t ?? 0) + dt;
      const n = Math.floor(mind.t * 6) % 6;
      const warm = 1 + a * (0.15 + now.dark * 0.7 + now.lit * 0.7) + 0.06 * Math.sin(time * 5.3);
      const base = lerp(0.85, 0.35, now.dark);
      puppet.put(1 + n, 0, 0, 0, 0, 0, 0, 0, 1, TINT.setRGB(lerp(base, warm * 1.35, a), lerp(base, warm * 0.9, a), lerp(base, warm * 0.6, a)));
      const spots: V2[] = [[1.45, 2.4], [3.0, 3.6], [-2.8, 1.7], [-1.65, 2.0], [-2.4, 3.1], [-0.35, 3.85]];
      for (const [x, y] of spots) puppet.put(7, 0, x, y, PAINT_Z + 0.08, 0, 0, 0, 1, tint(0xff5a14, a * (0.1 + now.dark * 0.4 + now.lit * 0.1)));
      if (!(mind.next > time) && near < 45) {
        puppet.say('drums', 0.75, 0, 2, WALL_Z);
        mind.next = time + 5 + now.rng() * 3;
      }
    } else {
      mind.t = 0;
      puppet.put(0, 0, 0, 0, 0);
    }
    // Embers still glow in the hearth, as if someone had just gone.
    const ember = Math.max(now.dark * 0.8, a * 0.6);
    if (ember > 0.05) {
      puppet.put(8, 0, -0.3, 0.08, -0.7, 0, 0, 0, [1, 0.6 + a * 0.7 + 0.15 * Math.sin(time * 4.1) + 0.1 * Math.sin(time * 6.7), 1], tint(0xf4621c, 0.5 + ember));
      puppet.put(7, 0, -0.3, 0.35, -0.45, 0, toCar(now), 0, 0.9, tint(0xff6a1c, ember * 1.3));
    }
  },
};

// ---------- the submarine in the ice ----------

const HULL = 0x3c4a54;
const HULL_DARK = 0x26323a;
const HULL_LIGHT = 0x566772;
const SAIL_TOP = 4.55;
const LAMPS: V3[] = [[-0.75, 3.05, 0.74], [0.75, 3.05, 0.74], [-4.0, 1.52, 1.12], [3.4, 1.6, 1.1]];
const VENT: V3 = [-2.7, 1.95, 0.2];

/** A slab of broken ice: pale on top, blue at the edges. */
function floe(x: number, z: number, r: number, thick: number, tilt: number, turn: number, lift: number, seed: number): BufferGeometry[] {
  const n = 6;
  const pts = Array.from({ length: n }, (_, i): V2 => {
    const a = (i / n) * Math.PI * 2 + seed;
    const k = r * (0.75 + 0.35 * Math.abs(Math.sin(i * 2.3 + seed * 5)));
    return [Math.sin(a) * k, Math.cos(a) * k * 0.7];
  });
  const top: number[] = [];
  const side: number[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [pts[i], pts[(i + 1) % n]];
    top.push(0, thick, 0, a[0], thick, a[1], b[0], thick, b[1]);
    side.push(a[0], 0, a[1], b[0], 0, b[1], b[0], thick, b[1], a[0], 0, a[1], b[0], thick, b[1], a[0], thick, a[1]);
  }
  return [tris(top, 0xeaf5fb), tris(side, 0x86c2dc)].map((g) => g.rotateX(tilt).rotateY(turn).translate(x, lift, z));
}

/** A tube along X through sections: x, half width, half height, middle height. */
function hull(sections: [number, number, number, number][], sides: number, colour: (a: number) => number): BufferGeometry[] {
  const at = (k: number, i: number): V3 => {
    const [x, w, h, y] = sections[k];
    const a = (i / sides) * Math.PI * 2;
    return [x, y + Math.cos(a) * h, Math.sin(a) * w];
  };
  const groups: Record<number, number[]> = {};
  for (let k = 0; k + 1 < sections.length; k++) {
    for (let i = 0; i < sides; i++) {
      (groups[colour(((i + 0.5) / sides) * Math.PI * 2)] ??= []).push(...at(k, i), ...at(k, i + 1), ...at(k + 1, i + 1), ...at(k, i), ...at(k + 1, i + 1), ...at(k + 1, i));
    }
  }
  return Object.entries(groups).map(([hex, p]) => tris(p, Number(hex)));
}

/** An upright rounded section, long along X. */
const sailRing = (y: number, long: number, wide: number, x: number) => Array.from({ length: 14 }, (_, i): V3 => {
  const a = (i / 14) * Math.PI * 2;
  const c = Math.cos(a);
  return [x + Math.sign(c) * Math.abs(c) ** 0.7 * long, y, -Math.sin(a) * wide * (1 - 0.18 * Math.max(0, -c))];
});
function sail(rings: V3[][], hex: number, lid: boolean): BufferGeometry {
  const out: number[] = [];
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < 14; i++) {
      const j = (i + 1) % 14;
      out.push(...rings[k][i], ...rings[k][j], ...rings[k + 1][j], ...rings[k][i], ...rings[k + 1][j], ...rings[k + 1][i]);
    }
  }
  if (lid) {
    const top = rings[rings.length - 1];
    for (let i = 1; i < 13; i++) out.push(...top[0], ...top[i], ...top[i + 1]);
  }
  return tris(out, hex);
}

function icicles(from: V3, to: V3, n: number, long: number, seed: number): BufferGeometry[] {
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n;
    const l = long * (0.35 + 0.65 * Math.abs(Math.sin(i * 4.7 + seed)));
    return cone(0.05, l, 0, 0, 0, 0xd4effa, 4).rotateX(Math.PI).translate(lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t));
  });
}

function submarine(): Part[] {
  const rail: BufferGeometry[] = [];
  const deckY = (x: number) => lerp(1.55, 2.0, clamp((x + 6) / 7, 0, 1)) - clamp((x - 3) / 3, 0, 1) * 0.5;
  // A wire rail along the deck fore and aft of the sail.
  for (const [a, b] of [[-5.2, -1.9], [1.9, 5.0]]) {
    for (const s of [-1, 1]) {
      const posts = Array.from({ length: 4 }, (_, i): V3 => {
        const x = lerp(a, b, i / 3);
        return [x, deckY(x) + 0.62, s * 0.62];
      });
      rail.push(...posts.map((p) => bar([p[0], p[1] - 0.8, p[2]], p, 0.03, 0x9fb0b8)), ...posts.slice(1).flatMap((p, i) => [bar(posts[i], p, 0.022, 0x9fb0b8), ...icicles(posts[i], p, 4, 0.22, i + s * 3 + a)]));
    }
  }
  const bridge = Array.from({ length: 14 }, (_, i) => sailRing(SAIL_TOP + 0.55, 1.35, 0.66, -0.05)[i]);
  const body: BufferGeometry[] = [
    // The back of the boat coming up through the ice, its nose to the left.
    ...hull(
      [[-6.4, 0.05, 0.05, 0.35], [-5.8, 0.55, 0.6, 0.45], [-4.4, 1.05, 1.1, 0.45], [-2.2, 1.3, 1.4, 0.55], [0.4, 1.35, 1.45, 0.6], [2.6, 1.3, 1.4, 0.55], [4.4, 1.05, 1.15, 0.4], [5.4, 0.7, 0.75, 0.3], [5.95, 0.05, 0.05, 0.2]],
      14,
      (a) => (Math.cos(a) > 0.82 ? HULL_DARK : Math.cos(a) > 0.1 ? HULL : 0x6d3b34),
    ),
    // The deck: a flat walkway.
    ...[-4.6, -3.5, -2.4, 2.1, 3.2, 4.3].map((x) => box(1.08, 0.08, 0.95, x, deckY(x) - 0.07, 0, HULL_LIGHT, x < 0 ? 0.09 : -0.12)),
    // Slots along the side that let the water in: the mark of a submarine.
    ...Array.from({ length: 15 }, (_, i) => {
      const x = -4.2 + i * 0.55;
      const [, w, h, y] = x < -2.2 ? [0, 1.18, 1.25, 0.5] : x > 2.6 ? [0, 1.17, 1.27, 0.47] : [0, 1.33, 1.43, 0.58];
      return box(0.26, 0.12, 0.1, x, y + h * 0.56, w * 0.81, 0x10181d);
    }),
    // The sail.
    sail([sailRing(1.6, 1.75, 0.82, 0), sailRing(2.3, 1.5, 0.68, 0), sailRing(SAIL_TOP - 0.25, 1.35, 0.6, -0.05), sailRing(SAIL_TOP, 1.42, 0.66, -0.05)], HULL, true),
    sail([sailRing(SAIL_TOP, 1.42, 0.66, -0.05), bridge], HULL_LIGHT, false),
    sail([bridge, sailRing(SAIL_TOP + 0.55, 1.25, 0.56, -0.05), sailRing(SAIL_TOP, 1.25, 0.56, -0.05)], HULL_DARK, false),
    sail([sailRing(3.55, 1.45, 0.66, -0.03), sailRing(3.68, 1.45, 0.66, -0.03)], HULL_LIGHT, false),
    // Fins on the sail.
    ...[-1, 1].map((s) => taper(3.82, 3.95, [0.6, s * 1.75, s * 0.4], [0.6, s * 1.75, s * 0.4], HULL_DARK).translate(0.15, 0, 0)),
    // Round windows with brass rims.
    ...[-0.75, 0.75].flatMap((x) => [lying(0.23, 0.08, x, 3.05, 0.63, 'z', 0xc69a4a, 10), lying(0.15, 0.1, x, 3.05, 0.65, 'z', 0x1a262e, 10)]),
    ...[[-4.0, 1.52, 1.0], [3.4, 1.6, 0.99]].map(([x, y, z]) => lying(0.17, 0.14, x, y, z, 'z', 0xc69a4a, 8)),
    // Hatch on the bridge, thrown open, and the mast of the aerial.
    cyl(0.36, 0.36, 0.2, -0.55, SAIL_TOP, 0, HULL_LIGHT, 10),
    cyl(0.34, 0.34, 0.08, 0, 0, 0, HULL_LIGHT, 10).rotateZ(1.25).translate(-0.98, SAIL_TOP + 0.45, 0),
    ball(0.06, -0.55, SAIL_TOP + 0.25, 0, 0xc69a4a, 1, 1, 1, 0),
    bar([-0.95, SAIL_TOP, -0.2], [-0.95, 7.1, -0.2], 0.04, 0x9fb0b8),
    ...[6.2, 6.65].map((y) => box(0.5, 0.04, 0.04, -0.95, y, -0.2, 0x9fb0b8)),
    bar([-0.95, 6.9, -0.2], [-5.9, 1.3, 0], 0.012, 0x222a30),
    bar([-0.95, 6.9, -0.2], [5.5, 1.0, 0], 0.012, 0x222a30),
    // The red lamp on its stalk.
    cyl(0.09, 0.07, 0.3, 0.95, SAIL_TOP + 0.5, 0, HULL_DARK, 6),
    ball(0.13, 0.95, SAIL_TOP + 0.9, 0, 0x8c2a22, 1, 1.1, 1, 1),
    // The collar the periscope comes out of.
    cyl(0.2, 0.16, 0.55, 0.3, SAIL_TOP, 0, HULL_LIGHT, 8),
    // A vent aft.
    cyl(0.17, 0.17, 0.35, VENT[0], VENT[1] - 0.32, VENT[2], HULL_DARK, 8),
    cyl(0.25, 0.25, 0.07, VENT[0], VENT[1], VENT[2], HULL_LIGHT, 8),
    // Rudder, standing out of the ice astern.
    taper(-0.2, 2.1, [0.75, 0.09, -0.09], [0.4, 0.05, -0.05], HULL_DARK).translate(-7.0, 0, 0),
    taper(0.75, 0.88, [0.5, 0.95, -0.95], [0.45, 0.85, -0.85], HULL_LIGHT).translate(-7.0, 0.35, 0),
    box(0.55, 0.08, 0.2, -7.0, 1.9, 0, HULL_LIGHT),
    // A rope ladder down the side.
    ...[-0.32, 0.12].flatMap((x) => snake([[x + 0.35, SAIL_TOP + 0.55, 0.62], [x + 0.35, 3.6, 0.72], [x + 0.35, 2.05, 0.98], [x + 0.35, 1.2, 1.42], [x + 0.35, 0.15, 1.65]], 0.025, 0.025, 0xc9a46a, 4)),
    ...[[4.7, 0.65], [4.25, 0.68], [3.8, 0.71], [3.35, 0.75], [2.9, 0.8], [2.45, 0.9], [2.0, 1.0], [1.6, 1.2], [1.15, 1.43], [0.7, 1.55], [0.3, 1.65]].map(([y, z]) => box(0.5, 0.06, 0.09, 0.25, y, z + 0.02, 0x9a6b3f)),
    ...rail,
    ...icicles([-1.35, 3.55, 0.68], [-0.95, 3.55, 0.68], 3, 0.5, 1),
    ...icicles([0.9, SAIL_TOP, 0.68], [1.25, SAIL_TOP, 0.64], 3, 0.42, 5),
    ...icicles([0.35, 3.82, 1.75], [0.75, 3.82, 1.75], 2, 0.55, 2),
  ];
  const ice: BufferGeometry[] = [
    ...floe(-4.8, 1.55, 1.25, 0.28, -0.45, 0.15, 0.25, 1),
    ...floe(-2.5, 2.0, 1.4, 0.3, 0.38, -0.2, 0.05, 2),
    ...floe(1.9, 1.95, 1.35, 0.3, -0.34, 0.25, 0.25, 3),
    ...floe(4.4, 1.65, 1.2, 0.26, 0.55, -0.1, 0.1, 4),
    ...floe(6.5, 0.4, 1.15, 0.3, 0.2, 1.4, 0.2, 5).map((g) => g),
    ...floe(-7.5, 1.2, 0.9, 0.24, -0.5, 1.1, 0.2, 6),
    ...floe(-3.4, -1.9, 1.5, 0.3, -0.5, 2.9, 0.4, 7),
    ...floe(2.9, -1.9, 1.6, 0.32, -0.6, -2.9, 0.45, 8),
    ...floe(0, -2.1, 1.2, 0.3, -0.3, 3.2, 0.25, 9),
    ...floe(0.1, 2.9, 0.7, 0.18, 0.12, 0.7, 0, 10),
    ...floe(-6.2, 2.5, 0.55, 0.16, -0.2, 0.3, 0, 11),
    ...floe(5.8, 2.6, 0.65, 0.18, 0.25, -0.8, 0, 12),
    // Lumps of snow and shards standing on end.
    ...[[-5.9, 0.15, 1.0, 0.45], [-0.9, 0.05, 2.3, 0.35], [3.3, 0.1, 2.35, 0.4], [5.8, 0.1, -0.6, 0.6], [-6.2, 0.1, -0.8, 0.5]].map(([x, y, z, r]) => blob(r, x, y, z, 0.6, 0xf4fafd, 0)),
    ...[[-1.55, 1.75, 0.3, 0.9], [5.3, 1.35, -0.35, 0.8], [-5.7, 1.0, 0.45, 0.65], [1.0, 2.45, -0.5, 0.55]].map(([x, z, t, h]) => taper(-0.1, h, [0.28, 0.12, -0.12], [0.03, 0.03, -0.03], 0xbfe4f2).rotateZ(t * 0.6).rotateY(t * 2).translate(x, 0, z)),
    // Snow lying on the deck, the sail and its fins.
    ...[[-1.0, 1.98, 0.55, 0.35], [-4.9, 1.52, 0, 0.45], [2.6, 1.9, -0.2, 0.4], [5.0, 1.0, 0.1, 0.35]].map(([x, y, z, r]) => blob(r, x, y, z, 0.4, 0xf6fbfe, 0)),
    ...[-1, 1].map((s) => blob(0.3, 0.15, 3.98, s * 1.35, 0.28, 0xf6fbfe, 0)),
  ];
  return [part('submarine', 'plain', [...body, ...ice])];
}

const boat: LiveDesign = {
  parts: () => [
    // The periscope: its head at y = 0, looking along +Z.
    { geometry: merge([cyl(0.085, 0.085, 1.9, 0, -1.9, 0, 0x8fa0a9, 8), cyl(0.11, 0.11, 0.1, 0, -0.55, 0, HULL_DARK, 8), box(0.3, 0.34, 0.34, 0, 0.14, 0.04, HULL_LIGHT), box(0.34, 0.07, 0.46, 0, 0.34, 0.08, HULL_DARK), lying(0.12, 0.08, 0, 0.14, 0.23, 'z', 0xc69a4a, 10)]), look: 'plain' },
    { geometry: merge([oval(0, 0.14, 0.085, 0.085, 0.28, 0xffffff, 10), oval(0.028, 0.17, 0.025, 0.025, 0.285, 0x808080, 6)]), look: 'glow' },
    { geometry: ball(0.15, 0, 0, 0, 0xffffff, 1, 1.1, 1, 1), look: 'glow' },
    { geometry: halo(0.75, 0.3), look: 'beam', count: 5 },
    { geometry: oval(0, 0, 0.14, 0.14, 0, 0xffffff, 10), look: 'glow', count: 4 },
    { geometry: blob(0.22, 0, 0, 0, 0.85, 0xf2f7fa, 0), look: 'soft', count: 9, shadow: false },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near, rng } = now;
    // Very close: down it goes, and after a while it peeps out again.
    mind.down ??= 0;
    if (near < 13 && !mind.hid && !(mind.shy > time)) {
      mind.hid = time;
      puppet.say('hiss', 0.7, 0.3, 5, 0);
    }
    if (mind.hid && (time - mind.hid > 4.5 || near > 16)) {
      mind.hid = 0;
      mind.shy = time + 9;
    }
    mind.down = ease(mind.down, mind.hid ? 1 : 0, mind.hid ? 4 : 1.3, dt);
    const look = near < 70 ? Math.atan2(now.carX - 0.3, now.carZ) : Math.sin(time * 0.25) * 1.6;
    const turn = ease(mind.turn ?? 0, Math.atan2(Math.sin(look), Math.cos(look)), 1.8, dt);
    mind.turn = turn;
    const y = SAIL_TOP + 1.65 - mind.down * 1.05;
    puppet.put(0, 0, 0.3, y, 0, 0, turn);
    puppet.put(1, 0, 0.3, y, 0, 0, turn, 0, 1, tint(0x7fd8d0, 0.75 + now.dark * 0.5));
    // The red lamp breathes.
    const beat = smoothstep(-0.3, 0.9, Math.sin(time * 2.4));
    puppet.put(2, 0, 0.95, SAIL_TOP + 0.9, 0, 0, 0, 0, 1, tint(0xff3a24, 0.45 + beat * (0.55 + now.dark * 0.6)));
    if (beat > 0.02 && now.dark > 0.2) puppet.put(3, 0, 0.95, SAIL_TOP + 0.9, 0.15, 0, toCar(now), 0, 1, tint(0xff3a24, beat * now.dark));
    const lamp = smoothstep(0.3, 0.6, now.dark);
    if (lamp > 0) {
      for (const [x, ly, z] of LAMPS) {
        puppet.put(4, 0, x, ly, z + 0.02, 0, 0, 0, 1, tint(0xffc878, lamp * 1.15));
        puppet.put(3, 0, x, ly, z + 0.16, 0, 0, 0, 1.1, tint(0xffb45a, lamp * 0.9));
      }
    }
    // Steam from the vent, warm breath of those inside.
    for (let i = 0; i < 9; i++) {
      const t = (time * 0.3 + i / 9) % 1;
      const size = Math.sin(Math.min(1, t * 1.25) * Math.PI) * (0.45 + t * 1.3) * (t < 0.8 ? 1 : (1 - t) * 5);
      puppet.put(5, 0, VENT[0] + (now.wind * 1.6 + 0.25) * t * t + Math.sin(i * 2.7) * 0.14 * t, VENT[1] + 0.15 + t * 2.3, VENT[2] + Math.cos(i * 1.9) * 0.2 * t, i, i * 2 + time, 0, size);
    }
    if (near < 45 && !(mind.next > time)) {
      puppet.say('sonar', 0.7, 0, 3, 0);
      mind.next = time + 4.5 + rng() * 4;
    }
  },
};

// ---------- the machine for drinks ----------

const SODA_RED = 0xc33a2c;
const CREAM = 0xf0e8d4;
const PORT_Y = 1.93;
const GLASS: V3 = [0.02, 0.86, 0.5];

/** A tumbler's picture: for signs, since there are no letters. */
const glassIcon = (x: number, y: number, z: number, s: number, rim: number, water: number) => [
  flat([[x - 0.3 * s, y + 0.38 * s], [x - 0.22 * s, y - 0.38 * s], [x + 0.22 * s, y - 0.38 * s], [x + 0.3 * s, y + 0.38 * s]], z, rim),
  flat([[x - 0.23 * s, y + 0.17 * s], [x - 0.17 * s, y - 0.31 * s], [x + 0.17 * s, y - 0.31 * s], [x + 0.23 * s, y + 0.17 * s]], z + 0.006, water),
  ...[[0.04, 0.27, 0.06], [-0.1, 0.02, 0.045], [0.08, -0.12, 0.035]].map(([a, b, r]) => oval(x + a * s, y + b * s, r * s, r * s, z + 0.012, 0xf4fbff, 7)),
];

function sodaMachine(): Part[] {
  const W = 1.34;
  const arch = (half: number, foot: number, top: number, rise: number): V2[] => [[-half, foot], [half, foot], ...Array.from({ length: 9 }, (_, i): V2 => [half * Math.cos((i / 8) * Math.PI), top + rise * Math.sin((i / 8) * Math.PI)])];
  /** The body: an arched outline with a depth. */
  const slab = (half: number, foot: number, top: number, rise: number, z0: number, z1: number, hex: number) => {
    const o = arch(half, foot, top, rise);
    const side: number[] = [];
    for (let i = 0; i < o.length; i++) {
      const [a, b] = [o[i], o[(i + 1) % o.length]];
      side.push(a[0], a[1], z1, a[0], a[1], z0, b[0], b[1], z0, a[0], a[1], z1, b[0], b[1], z0, b[0], b[1], z1);
    }
    return [tris(side, hex), flat(o, z1, hex)];
  };
  const body: BufferGeometry[] = [
    box(W + 0.12, 0.16, 0.92, 0, 0.12, 0, 0x6b6660),
    ...[-0.55, 0.55].map((x) => box(0.14, 0.1, 0.7, x, 0.02, 0, DARK)),
    ...slab(W / 2, 0.18, 2.2, 0.26, -0.42, 0.38, SODA_RED),
    ...slab(W / 2 - 0.09, 0.28, 2.16, 0.2, 0.38, 0.4, CREAM),
    // Red lower front with two cream stripes.
    box(W - 0.18, 0.4, 0.03, 0, 0.49, 0.41, SODA_RED),
    ...[0.44, 0.55].map((y) => box(W - 0.18, 0.035, 0.035, 0, y, 0.415, CREAM)),
    // The round window: a chrome ring with bolts, water behind.
    oval(0, PORT_Y, 0.36, 0.36, 0.41, 0x2f86a6, 16),
    oval(-0.06, PORT_Y + 0.09, 0.2, 0.16, 0.415, 0x58adc6, 12, 0.6),
    paint(new TorusGeometry(0.38, 0.055, 6, 18).translate(0, PORT_Y, 0.43), 0xc9d0d4),
    ...Array.from({ length: 6 }, (_, i) => ball(0.026, Math.cos(i * 1.047) * 0.38, PORT_Y + Math.sin(i * 1.047) * 0.38, 0.49, 0x7a868c, 1, 1, 1, 0)),
    // The niche.
    box(0.72, 0.62, 0.02, 0, 1.03, 0.405, 0x3a3f44),
    ...[-0.37, 0.37].map((x) => box(0.06, 0.7, 0.2, x, 1.03, 0.46, 0xc9d0d4)),
    box(0.8, 0.07, 0.2, 0, 1.38, 0.46, 0xc9d0d4),
    box(0.8, 0.07, 0.34, 0, 0.71, 0.53, 0xc9d0d4),
    ...[-0.24, -0.12, 0, 0.12, 0.24].map((x) => box(0.03, 0.02, 0.26, x, 0.755, 0.54, 0x555e64)),
    // Tap.
    cyl(0.035, 0.035, 0.12, GLASS[0], 1.23, GLASS[2], 0xdde3e6, 7),
    bar([GLASS[0], 1.34, 0.4], [GLASS[0], 1.34, GLASS[2]], 0.035, 0xdde3e6),
    // The faceted glass: foot, rim and twelve edges.
    cyl(0.085, 0.085, 0.03, GLASS[0], 0.77, GLASS[2], 0xcfeaf2, 12),
    paint(new TorusGeometry(0.115, 0.011, 4, 12).rotateX(Math.PI / 2).translate(GLASS[0], 1.06, GLASS[2]), 0xe4f6fc),
    paint(new TorusGeometry(0.108, 0.008, 4, 12).rotateX(Math.PI / 2).translate(GLASS[0], 0.99, GLASS[2]), 0xe4f6fc),
    ...Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return bar([GLASS[0] + Math.cos(a) * 0.084, 0.79, GLASS[2] + Math.sin(a) * 0.084], [GLASS[0] + Math.cos(a) * 0.108, 0.99, GLASS[2] + Math.sin(a) * 0.108], 0.006, 0xd8f0f8);
    }),
    // Coin slot, a lever and the chute for change.
    box(0.14, 0.24, 0.05, 0.47, 1.3, 0.42, 0xc9d0d4),
    box(0.022, 0.11, 0.02, 0.47, 1.33, 0.45, 0x14181a),
    cyl(0.028, 0.028, 0.07, 0.47, 1.18, 0.45, 0xf0b83a, 8),
    box(0.16, 0.1, 0.06, 0.47, 0.86, 0.42, 0x8d979c),
    box(0.12, 0.05, 0.02, 0.47, 0.86, 0.455, 0x14181a),
    // Little pictures: a drop and a coin.
    oval(-0.47, 1.2, 0.07, 0.07, 0.43, 0x2f86a6, 10),
    flat([[-0.535, 1.22], [-0.405, 1.22], [-0.47, 1.36]], 0.431, 0x2f86a6),
    oval(-0.47, 0.98, 0.075, 0.075, 0.43, 0xd9a92e, 12),
    oval(-0.47, 0.98, 0.045, 0.045, 0.436, 0xf0c95a, 10),
    // Rust where rain runs.
    flat([[-0.58, 0.28], [-0.4, 0.28], [-0.47, 0.36], [-0.53, 0.43]], 0.435, 0x9a5a3a),
    flat([[0.56, 2.05], [0.58, 2.16], [0.54, 2.17], [0.55, 1.8]], 0.405, 0xa8693e),
    // Sign on top: a disc with a glass.
    bar([0, 2.4, 0], [0, 2.95, 0], 0.05, 0x8d979c),
    lying(0.5, 0.1, 0, 3.28, 0, 'z', SODA_RED, 18),
    paint(new TorusGeometry(0.5, 0.04, 5, 20).translate(0, 3.28, 0.05), 0xc9d0d4),
  ];
  // The rusty awning on two posts, with a scalloped edge.
  const awning: BufferGeometry[] = [
    ...[-1.02, 1.02].flatMap((x) => [bar([x, 0, -0.62], [x, 2.68, -0.62], 0.045, 0x7a5240), bar([x, 2.2, -0.62], [x, 2.6, 0.1], 0.028, 0x7a5240), cyl(0.12, 0.09, 0.08, x, 0, -0.62, 0x6b6660, 7)]),
    ...Array.from({ length: 10 }, (_, i) => {
      const x = -1.17 + i * 0.26;
      const hex = [0x8a4a32, 0xa0583a, 0x7e4a38, 0x96603f][(i * 3) % 4];
      return [
        box(0.25, 0.05, 1.55, x, 0, 0, hex).rotateX(0.2).translate(0, 2.71 + (i % 2) * 0.025, -0.05),
        flat([[x - 0.12, 2.56], [x + 0.12, 2.56], [x + 0.11, 2.47], [x, 2.4], [x - 0.11, 2.47]], 0.72, i % 2 ? CREAM : SODA_RED),
      ];
    }).flat(),
    bar([-1.3, 2.565, 0.71], [1.3, 2.565, 0.71], 0.022, 0x7a5240),
  ];
  const yard: BufferGeometry[] = [
    // Cracked slabs of the pavement.
    ...[[-1.15, -0.1, 0.02], [0.02, -0.12, -0.015], [1.19, -0.06, 0.03], [-1.2, 0.98, -0.03], [-0.03, 1.02, 0.02], [1.14, 1.05, -0.05]].map(([x, z, t], i) => box(1.1, 0.11, 1.04, 0, 0, 0, [0x97938c, 0x8a867f, 0xa19d95][i % 3]).rotateY(t).translate(x, 0.0, z)),
    ...chain([[-0.3, 0.6], [-0.05, 0.9], [-0.18, 1.2], [0.12, 1.5]], 0.035, 0.012, 0, 0x4a4844).map((g) => g.rotateX(Math.PI / 2).translate(0, 0.062, 0)),
    ...chain([[0.85, 0.55], [1.1, 0.75], [1.05, 1.0], [1.4, 1.2]], 0.03, 0.01, 0, 0x4a4844).map((g) => g.rotateX(Math.PI / 2).translate(0, 0.062, 0)),
    // A bench.
    ...[-0.22, 0, 0.22].map((z) => box(1.35, 0.05, 0.19, -2.05, 0.5, z + 0.15, 0x6f8c6a)),
    ...[0.76, 0.96].map((y) => box(1.35, 0.14, 0.05, -2.05, y, -0.19, 0x7d9c76)),
    ...[-2.6, -1.5].flatMap((x) => [box(0.07, 0.5, 0.07, x, 0.25, 0.4, 0x3a4144), box(0.07, 1.05, 0.07, x, 0.52, -0.16, 0x3a4144), box(0.07, 0.07, 0.6, x, 0.46, 0.13, 0x3a4144)]),
    // A bin with a ring, and a bottle beside it.
    cyl(0.2, 0.27, 0.6, 1.5, 0.04, -0.05, 0x56707a, 10),
    paint(new TorusGeometry(0.28, 0.03, 4, 12).rotateX(Math.PI / 2).translate(1.5, 0.65, -0.05), 0x3f545c),
    lying(0.055, 0.24, 1.3, 0.09, 0.62, 'x', 0x4d8f5f, 8).rotateY(0.3).translate(-0.05, 0, 0.4),
    // The bowl of a cat, with milk and a fish bone.
    cyl(0.12, 0.17, 0.1, 0.92, 0.03, 0.82, 0x3f7fa6, 10),
    cyl(0.125, 0.125, 0.02, 0.92, 0.115, 0.82, 0xfaf6ea, 10),
    bar([1.12, 0.07, 1.06], [1.36, 0.07, 0.98], 0.012, 0xe8e2d0),
    ...[0.3, 0.55, 0.8].map((t) => bar([lerp(1.12, 1.36, t) - 0.02, 0.07, lerp(1.06, 0.98, t) - 0.06], [lerp(1.12, 1.36, t) + 0.02, 0.07, lerp(1.06, 0.98, t) + 0.06], 0.008, 0xe8e2d0)),
    cone(0.045, 0.07, 0, 0, 0, 0xe8e2d0, 3).rotateZ(Math.PI / 2).translate(1.12, 0.07, 1.06),
  ];
  const weeds = [[-0.85, -0.45], [0.82, 0.3], [-1.45, 0.65], [1.85, 0.4], [-2.8, 0.1], [0.6, 1.55], [-0.75, 1.5], [1.75, -0.5]].flatMap(([x, z], k) =>
    Array.from({ length: 6 }, (_, i) => cone(0.035, 0.22 + 0.12 * Math.abs(Math.sin(i * 3 + k)), 0, 0, 0, i % 2 ? 0xffffff : 0xcccccc, 3).rotateZ(Math.sin(i * 2.2 + k) * 0.55).rotateX(Math.cos(i * 1.7) * 0.45).translate(x + Math.sin(i * 2.4) * 0.1, 0, z + Math.cos(i * 2.4) * 0.1)),
  );
  const lit = [box(0.5, 0.11, 0.02, 0, 1.49, 0.41, 0xffffff)];
  const icons = [oval(0, 3.28, 0.42, 0.42, 0.055, CREAM, 18), ...glassIcon(0, 3.27, 0.074, 0.74, 0x1f6f92, 0x58c0dc), ...[-0.15, 0, 0.15].map((x, i) => oval(x, 1.49, 0.035, 0.035, 0.425, [0xc33a2c, 0xd9a92e, 0x3f8f5f][i], 8))];
  const snow = [
    ...Array.from({ length: 5 }, (_, i) => blob(0.34, -0.9 + i * 0.45, 2.79, -0.1 - (i % 2) * 0.12, 0.3, 0xffffff, 0)),
    ...[-2.45, -2.05, -1.65].map((x) => blob(0.22, x, 0.54, 0.15, 0.3, 0xffffff, 0)),
    blob(0.26, 1.5, 0.66, -0.05, 0.35, 0xffffff, 0),
    blob(0.2, 0, 3.78, 0, 0.35, 0xffffff, 0),
  ];
  return [part('sodaMachine', 'plain', [...body, ...awning, ...yard, ...icons]), part('sodaMachine', 'window', lit), part('sodaMachine', 'bush', weeds), part('sodaMachine', 'snow', snow)];
}

const soda: LiveDesign = {
  parts: () => [
    // Bubbles of the window.
    { geometry: oval(0, 0, 1, 1, 0, 0xffffff, 8), look: 'glow', count: 12 },
    // Water in the glass, from its foot; and the stream from the tap, from above.
    { geometry: cyl(0.08, 0.098, 0.2, 0, 0, 0, 0xffffff, 12), look: 'glow' },
    { geometry: cyl(0.018, 0.022, 1, 0, -1, 0, 0xffffff, 6), look: 'glow' },
    { geometry: ball(0.016, 0, 0, 0, 0xffffff, 1, 1, 1, 0), look: 'glow', count: 8 },
    { geometry: merge([lying(0.055, 0.016, 0, 0, 0, 'z', 0xf0b83a, 10), lying(0.035, 0.02, 0, 0, 0, 'z', 0xf7d465, 8)]), look: 'plain' },
    { geometry: halo(1, 0.16), look: 'beam', count: 4 },
    // The lamp under the awning.
    { geometry: merge([box(1.1, 0.035, 0.09, 0, 0, 0, 0xffffff)]), look: 'glow' },
    // The sign lit from inside, behind its picture.
    { geometry: oval(0, 0, 0.42, 0.42, 0, 0xffffff, 18), look: 'glow' },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near, rng } = now;
    // A coin, a pour, a while, and the glass is empty again.
    if (near < 22 && mind.pour === undefined && !(mind.again > time)) mind.pour = 0;
    if (mind.pour !== undefined) {
      const before = mind.pour;
      const t = (mind.pour += dt);
      if (before === 0) puppet.say('soda', 0.8, 0, 1, 0.4);
      if (t < 0.55) {
        const k = t / 0.55;
        puppet.put(4, 0, 0.47, lerp(1.85, 1.34, k * k), lerp(0.9, 0.47, k), 0, k * 9);
      }
      const fill = smoothstep(0.7, 2.9, t) * (1 - smoothstep(10, 12.5, t));
      if (fill > 0.02) puppet.put(1, 0, GLASS[0], 0.8, GLASS[2], 0, 0, 0, [lerp(0.9, 1, fill), fill * 1.15, lerp(0.9, 1, fill)], tint(0x6fc4e0, 0.8 + now.dark * 0.35));
      if (t > 0.65 && t < 2.9) puppet.put(2, 0, GLASS[0], 1.23, GLASS[2], 0, 0, 0, [1 + 0.15 * Math.sin(time * 9), Math.min(0.4, (t - 0.65) * 2), 1], tint(0xbdeaf6, 0.9 + now.dark * 0.3));
      if (fill > 0.3 && t < 9) {
        for (let i = 0; i < 8; i++) {
          const k = (time * 1.3 + i * 0.37) % 1;
          puppet.put(3, 0, GLASS[0] + Math.sin(i * 2.4) * 0.065, 0.83 + 0.22 * fill + k * 0.16, GLASS[2] + Math.cos(i * 2.4) * 0.065, 0, 0, 0, Math.sin(k * Math.PI), tint(0xe8fbff, 1));
        }
      }
      if (t > 14) {
        mind.pour = undefined as unknown as number;
        delete mind.pour;
        mind.again = time + 3 + rng() * 5;
      }
    }
    // Bubbles rise in the round window, livelier while it pours.
    const busy = mind.pour !== undefined && mind.pour < 4 ? 1 : 0;
    mind.fizz = (mind.fizz ?? 0) + dt * (0.28 + 0.4 * busy);
    for (let i = 0; i < 12; i++) {
      const k = (mind.fizz * (0.75 + (i % 4) * 0.14) + i * 0.618) % 1;
      const x = Math.sin(i * 4.1) * 0.22 + Math.sin(k * 9 + i) * 0.025;
      const half = Math.sqrt(Math.max(0, 0.105 - x * x));
      const size = (0.018 + (i % 3) * 0.011) * Math.min(1, k * 6, (1 - k) * 6);
      puppet.put(0, 0, x, PORT_Y - half + k * half * 2, 0.425 + i * 0.001, 0, 0, 0, size, tint(0xd8f6ff, 0.85 + now.dark * 0.4));
    }
    // The tube lamp: warm, and it wavers gently when someone comes.
    const waver = near < 25 ? smoothstep(0.55, 1, Math.sin(time * 4.4)) * smoothstep(0.3, 1, Math.sin(time * 0.9)) : 0;
    const on = clamp(now.dark * 1.4 - 0.2, 0, 1) * (1 - waver * 0.45);
    puppet.put(6, 0, 0, 2.55, 0.45, 0, 0, 0, 1, tint(0xffd9a0, 0.35 + on * 0.95));
    if (on > 0.02) {
      puppet.put(7, 0, 0, 3.28, 0.064, 0, 0, 0, 1, tint(0xffe2ac, on * 0.95));
      const turn = toCar(now);
      puppet.put(5, 0, 0, 2.3, 0.95, 0, turn, 0, [1.5, 0.75, 1], tint(0xffb864, on * 0.9));
      puppet.put(5, 0, 0, 1.05, 0.9, 0, turn, 0, [0.9, 1, 1], tint(0xffa850, on * 0.7));
      puppet.put(5, 0, 0, PORT_Y, 0.85, 0, turn, 0, 0.75, tint(0x58c4e8, on));
      puppet.put(5, 0, 0, 3.28, 0.2, 0, turn, 0, 0.95, tint(0xffc070, on));
    }
  },
};

// ---------- the castle of the termites ----------

const EARTH = 0xb45c34;
const EARTH_DARK = 0x923f22;
const EARTH_PALE = 0xd0824e;

/** A turret: x, z, foot, radius, height of the shaft, height of the cap. */
type Tower = [number, number, number, number, number, number];
const TOWERS: Tower[] = [
  [0, -0.35, 0, 1.15, 4.3, 1.9],
  [-1.6, 0.25, 0, 0.62, 2.75, 1.25],
  [1.55, 0.1, 0, 0.68, 3.35, 1.35],
  [-0.85, -1.15, 0, 0.6, 3.9, 1.35],
  [0.95, -1.2, 0, 0.55, 3.2, 1.1],
  [-2.3, 0.95, 0, 0.42, 1.45, 0.85],
  [2.3, 0.9, 0, 0.45, 1.75, 0.9],
  [-0.72, 0.62, 2.55, 0.3, 1.35, 0.8],
  [0.8, 0.5, 2.1, 0.28, 1.05, 0.7],
];

/** Radius of a tower at a height above its foot: a little waist and a swelling foot. */
const girth = ([, , , r, tall]: Tower, h: number) => r * (1.28 - 0.42 * smoothstep(0, tall * 0.45, h) + 0.08 * smoothstep(tall * 0.8, tall, h));

/** Places of the windows: x, y, z and which way they look. */
const WINDOWS: [number, number, number, number][] = (() => {
  const out: [number, number, number, number][] = [];
  const at = (t: number, h: number, a: number) => {
    const [x, z, foot] = TOWERS[t];
    const r = girth(TOWERS[t], h) * 1.07;
    out.push([x + Math.sin(a) * r, foot + h, z + Math.cos(a) * r, a]);
  };
  for (const [h, a] of [[1.55, -0.55], [1.55, 0.6], [2.35, 0.05], [3.0, -0.6], [3.0, 0.65], [3.75, -0.2], [3.75, 0.35], [2.3, 1.5], [2.3, -1.45], [3.6, 1.2], [3.55, -1.2]]) at(0, h, a);
  for (const [h, a] of [[1.0, -0.4], [1.75, 0.3], [2.3, -0.3]]) at(1, h, a);
  for (const [h, a] of [[1.0, 0.45], [1.9, -0.25], [2.7, 0.35], [2.75, -0.55]]) at(2, h, a);
  for (const [h, a] of [[3.3, -0.55], [2.6, -0.9]]) at(3, h, a);
  for (const [h, a] of [[2.6, 0.75]]) at(4, h, a);
  at(5, 0.9, -0.2);
  at(6, 0.85, 0.15);
  at(6, 1.4, -0.25);
  at(7, 0.85, 0);
  at(8, 0.65, 0.1);
  return out;
})();

/** The ways of the carriers, up the walls and along them. */
const WAYS: V3[][] = [
  // Over the bridge and into the gate.
  [[-2.4, 0.05, 3.0], [-1.0, 0.08, 2.6], [-0.1, 0.33, 2.0], [0, 0.3, 1.35], [0, 0.2, 0.9]],
  [[2.6, 0.05, 2.9], [1.1, 0.08, 2.55], [0.15, 0.33, 2.0], [0.05, 0.3, 1.3], [0, 0.2, 0.9]],
  // Up the great tower in a slow spiral.
  Array.from({ length: 24 }, (_, i): V3 => {
    const h = 0.95 + i * 0.14;
    const a = -0.9 + i * 0.27;
    const r = girth(TOWERS[0], h) * 1.1;
    return [Math.sin(a) * r, h, -0.35 + Math.cos(a) * r];
  }),
  // Along the tops of the walls.
  [[-2.3, 1.14, 1.25], [-1.6, 1.3, 1.08], [-0.75, 1.45, 1.05], [0, 1.72, 1.12], [0.75, 1.45, 1.05], [1.6, 1.32, 1.02], [2.3, 1.14, 1.22]],
];

function tower(t: Tower, i: number): BufferGeometry[] {
  const [x, z, foot, r, tall, cap] = t;
  const n = Math.max(4, Math.round(tall / 0.45));
  const rings: Ring[] = Array.from({ length: n + 1 }, (_, k) => ({ y: foot + (k / n) * tall - (k ? 0 : 0.2), r: girth(t, (k / n) * tall), x, z }));
  const top = foot + tall;
  const R = girth(t, tall);
  return [
    loft(rings, r > 0.8 ? 14 : 9, 0.13, i % 2 ? EARTH : EARTH_PALE, i * 1.7),
    // Knobs of clay stuck on by countless little jaws.
    ...Array.from({ length: Math.round(tall * 4) }, (_, k) => {
      const a = k * 2.4 + i;
      const h = ((k * 0.618 + i * 0.3) % 1) * tall * 0.95;
      const out = girth(t, h) * 0.98;
      return blob(r * 0.17 + 0.05 * ((k * 7) % 3), x + Math.sin(a) * out, foot + h, z + Math.cos(a) * out, 1.5, k % 3 ? EARTH : EARTH_PALE, 0);
    }),
    // A rim under the cap, and a pointed cap that leans a little.
    loft([{ y: top - 0.14, r: R * 1.0, x, z }, { y: top, r: R * 1.28, x, z }, { y: top + 0.14, r: R * 1.18, x, z }], r > 0.8 ? 14 : 9, 0.08, EARTH_DARK, i),
    loft([{ y: top + 0.1, r: R * 1.04, x, z }, { y: top + cap * 0.35, r: R * 0.66, x: x + 0.02, z }, { y: top + cap * 0.72, r: R * 0.3, x: x + 0.07 * Math.sin(i * 3), z }, { y: top + cap, r: 0.05, x: x + 0.1 * Math.sin(i * 3), z }], r > 0.8 ? 11 : 8, 0.2, i % 3 ? EARTH_PALE : EARTH, i * 2.3),
    ball(0.07 + r * 0.04, x + 0.1 * Math.sin(i * 3), top + cap + 0.04, z, EARTH_PALE, 1, 1.3, 1, 0),
  ];
}

/** A wall with battlements between two points, its top sagging a little. */
function wall(a: V3, b: V3, high: number, thick: number): BufferGeometry[] {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const long = Math.hypot(dx, dz);
  const turn = Math.atan2(-dz, dx);
  const n = Math.round(long / 0.34);
  return [
    taper(-0.2, high, [long / 2, thick * 0.85, -thick * 0.85], [long / 2, thick / 2, -thick / 2], EARTH),
    box(long, 0.1, thick * 1.35, 0, high, 0, EARTH_DARK),
    ...Array.from({ length: n }, (_, i) => taper(high, high + 0.24 + 0.04 * Math.sin(i * 4), [0.1, thick * 0.6, -thick * 0.6], [0.075, thick * 0.45, -thick * 0.45], EARTH_PALE).translate(-long / 2 + (i + 0.5) * (long / n), 0, 0)),
  ].map((g) => g.rotateY(turn).translate((a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2));
}

/** A dark arched opening looking along +Z. */
const archShape = (w: number, h: number): V2[] => [[-w, 0], [w, 0], ...Array.from({ length: 7 }, (_, i): V2 => [w * Math.cos((i / 6) * Math.PI), h - w + w * Math.sin((i / 6) * Math.PI)])];

function termiteCastle(): Part[] {
  const gate: BufferGeometry[] = [
    // The gatehouse with its round arch.
    taper(-0.2, 1.62, [0.72, 1.3, 0.6], [0.56, 1.18, 0.7], EARTH_PALE),
    flat(archShape(0.34, 0.95), 1.31, 0x2a120a).translate(0, 0.02, 0),
    ...Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8) * Math.PI;
      return box(0.16, 0.14, 0.14, 0, 0, 0, i % 2 ? EARTH_DARK : EARTH).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * 0.43, 0.63 + Math.sin(a) * 0.43, 1.3);
    }),
    ...[-1, 1].map((s) => box(0.16, 0.66, 0.14, s * 0.43, 0.32, 1.3, EARTH_DARK)),
    ...[-0.45, -0.15, 0.15, 0.45].map((x) => taper(1.62, 1.86, [0.09, 1.2, 0.95], [0.07, 1.17, 0.98], EARTH_DARK).translate(x, 0, 0)),
    // Two slim turrets at the gate.
    ...[-0.7, 0.7].flatMap((x, i) => [
      loft([{ y: -0.2, r: 0.26, x, z: 1.12 }, { y: 0.9, r: 0.19, x, z: 1.12 }, { y: 1.85, r: 0.21, x, z: 1.12 }, { y: 1.97, r: 0.26, x, z: 1.12 }], 8, 0.08, EARTH, i),
      loft([{ y: 1.95, r: 0.23, x, z: 1.12 }, { y: 2.3, r: 0.11, x, z: 1.12 }, { y: 2.6, r: 0.02, x, z: 1.12 }], 8, 0.1, EARTH_DARK, i + 4),
    ]),
    // A little moat and a bridge of clay over it.
    ...Array.from({ length: 9 }, (_, i) => {
      const x = -1.8 + i * 0.45;
      return box(0.52, 0.04, 0.55, x, 0.02, 2.02 - 0.12 * Math.abs(x), 0x5a2614).rotateY(0);
    }),
    ...Array.from({ length: 6 }, (_, i) => {
      const z = 1.45 + i * 0.22;
      return box(0.62, 0.09, 0.23, 0, 0.08 + 0.24 * Math.sin(((i + 0.5) / 6) * Math.PI), z, i % 2 ? EARTH_PALE : EARTH);
    }),
    ...[-0.33, 0.33].flatMap((x) => snake([[x, 0.1, 1.42], [x, 0.48, 1.78], [x, 0.56, 2.05], [x, 0.48, 2.32], [x, 0.1, 2.7]], 0.035, 0.035, EARTH_DARK, 4)),
    ...[-0.33, 0.33].flatMap((x) => [1.42, 1.85, 2.28, 2.7].map((z) => cyl(0.05, 0.04, 0.35 + (z > 1.5 && z < 2.5 ? 0.25 : 0), x, 0, z, EARTH_DARK, 5))),
  ];
  const body: BufferGeometry[] = [
    // The mound everything grows from.
    loft([{ y: -0.3, r: 3.1, flat: 0.72, z: -0.3 }, { y: 0.25, r: 2.45, flat: 0.72, z: -0.35 }, { y: 0.85, r: 1.85, flat: 0.75, z: -0.4 }, { y: 1.5, r: 1.3, flat: 0.8, z: -0.4 }], 18, 0.09, EARTH, 5),
    ...TOWERS.flatMap(tower),
    // Brackets under the little hanging turrets.
    ...TOWERS.slice(7).flatMap(([x, z, foot, r]) => [loft([{ y: foot - 0.55, r: 0.05, x: x * 0.8, z: z - 0.25 }, { y: foot - 0.2, r: r * 0.7, x, z: z - 0.05 }, { y: foot + 0.05, r: r * 1.3, x, z }], 8, 0.1, EARTH_DARK, 2)]),
    // Walls to the outer turrets.
    ...wall([-2.3, 0, 0.95], [-0.7, 0, 1.0], 1.05, 0.26),
    ...wall([0.7, 0, 1.0], [2.3, 0, 0.9], 1.05, 0.26),
    ...wall([-2.3, 0, 0.95], [-1.4, 0, -1.0], 1.1, 0.26),
    ...wall([2.3, 0, 0.9], [1.3, 0, -1.1], 1.1, 0.26),
    // Buttresses that lean on the towers.
    ...([[-1.0, 0.45, -2.0, 1.15, 0.6, 2.2], [1.0, 0.4, 2.05, 1.2, 0.6, 2.5], [-0.3, -1.3, -1.2, -2.1, -0.4, 2.6], [1.3, -0.3, 2.6, -0.6, 1.3, -0.3]] as const).flatMap(([x0, z0, x1, z1, x2, high], i) =>
      snake([[x1, -0.1, z1], [lerp(x1, x0, 0.45), high * 0.55, lerp(z1, z0, 0.45)], [x0 + x2 * 0, high * (i === 3 ? 0.9 : 1), z0]], 0.3, 0.13, i % 2 ? EARTH_DARK : EARTH, 6)),
    // A flying bridge from the great tower to the right one.
    ...Array.from({ length: 7 }, (_, i) => {
      const t = (i + 0.5) / 7;
      return box(0.2, 0.12, 0.3, lerp(0.75, 1.35, t), 2.75 + 0.22 * Math.sin(t * Math.PI), lerp(0.25, 0.4, t), i % 2 ? EARTH_PALE : EARTH);
    }),
    ...snake([[0.75, 3.05, 0.4], [1.05, 3.32, 0.5], [1.35, 3.05, 0.55]], 0.025, 0.025, EARTH_DARK, 4),
    ...gate,
    // Windows, dark by day.
    ...WINDOWS.flatMap(([x, y, z, a]) => [flat(archShape(0.085, 0.25), 0.004, 0x35160c).rotateY(a).translate(x, y - 0.12, z), box(0.22, 0.045, 0.08, 0, -0.14, 0, EARTH_DARK).rotateY(a).translate(x, y, z)]),
    // The mast for the flag.
    bar([0.02, 6.1, -0.35], [0.02, 7.15, -0.35], 0.022, 0x6a4a2a),
    // Crumbs, pebbles and little mounds of the outskirts.
    ...[[-3.1, 0.9, 0.28], [3.0, 1.3, 0.22], [-2.8, -0.9, 0.35], [2.9, -0.8, 0.4], [1.9, 2.2, 0.14], [-1.8, 2.45, 0.17]].map(([x, z, r], i) => loft([{ y: -0.1, r: r * 1.6, x, z }, { y: r * 1.2, r: r * 0.8, x, z }, { y: r * 2.8, r: 0.04, x, z }], 7, 0.15, i % 2 ? EARTH : EARTH_DARK, i)),
  ];
  const grass = [[-3.2, 0.2], [3.3, 0.5], [-2.6, 1.9], [2.7, 2.1], [-3.0, -1.6], [2.2, -2.0], [0.9, 2.75]].flatMap(([x, z], k) =>
    Array.from({ length: 7 }, (_, i) => cone(0.04, 0.35 + 0.2 * Math.abs(Math.sin(i * 3 + k)), 0, 0, 0, i % 2 ? 0xe8c872 : 0xc9a24e, 3).rotateZ(Math.sin(i * 2.2 + k) * 0.5).rotateX(Math.cos(i * 1.7) * 0.45).translate(x + Math.sin(i * 2.4) * 0.14, 0, z + Math.cos(i * 2.4) * 0.14)),
  );
  return [part('termiteCastle', 'plain', [...body, ...grass])];
}

/** A carrier, walking along +Z with its piece of leaf held high. Forty of them: every triangle counts. */
function carrier(): BufferGeometry {
  const INKY = 0x241009;
  // A leg is a sliver of two sides.
  const leg = (s: number, z: number) => [0, 1].map((back) => {
    const tri = [s * 0.02, 0.06, z * 0.6 - 0.012, s * 0.02, 0.06, z * 0.6 + 0.012, s * 0.095, 0, z];
    return tris(back ? [...tri.slice(3, 6), ...tri.slice(0, 3), ...tri.slice(6)] : tri, INKY);
  });
  return merge([
    ball(0.055, 0, 0.06, -0.08, INKY, 1, 0.9, 1.25, 0),
    ball(0.045, 0, 0.068, 0.055, 0x3a1a0e, 1, 1, 1.6, 0),
    ...[-0.06, 0.01, 0.09].flatMap((z) => [-1, 1].flatMap((s) => leg(s, z))),
    ...[[0.5, 0x9fd044], [2.1, 0x78ac36]].map(([turn, hex]) => leafShape(0.11, 0.25, hex).rotateX(Math.PI).rotateZ(0.15).rotateY(turn).translate(0, 0.09, 0)),
  ]);
}

const CARRIERS = [7, 7, 14, 12];

const termiteHill: LiveDesign = {
  parts: () => [
    { geometry: carrier(), look: 'plain', count: 40, shadow: false },
    { geometry: flat(archShape(0.075, 0.23), 0, 0xffffff).translate(0, -0.115, 0), look: 'glow', count: WINDOWS.length },
    { geometry: halo(1.3, 0.14), look: 'beam', count: 5 },
    // The gate, hung from the top of the arch.
    { geometry: merge([...[-0.24, -0.12, 0, 0.12, 0.24].map((x) => box(0.08, 0.95, 0.05, x, 0.475, 0, 0x6a4a2a)), ...[0.2, 0.55, 0.85].map((y) => box(0.64, 0.06, 0.07, 0, y, 0.01, 0x46301c))]), look: 'plain' },
    { geometry: merge([tris([0, 0, 0, 0.62, -0.16, 0, 0, -0.34, 0, 0, 0, 0, 0, -0.34, 0, 0.62, -0.16, 0], 0xf0b83a), box(0.05, 0.38, 0.03, 0.02, -0.17, 0, 0xc8402b)]), look: 'plain' },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near, rng } = now;
    const shut = near < (mind.shut ? 26 : 22) ? 1 : 0;
    if (shut !== (mind.shut ?? 0)) puppet.say('termites', 0.9, 0, 1, 1.3);
    mind.shut = shut;
    // The gate falls quickly and bounces, and is drawn up slowly.
    mind.gv = shut ? (mind.gv ?? 0) + dt * 9 : 0;
    mind.gate = shut ? (mind.gate ?? 0) + mind.gv * dt : towards(mind.gate ?? 0, 0, dt * 0.45);
    if (mind.gate > 1) {
      mind.gate = 1;
      mind.gv = -mind.gv * 0.3;
    }
    const up = 1 - mind.gate;
    // The bars go up into the arch: what is above it is not drawn.
    puppet.put(3, 0, 0, 0.04 + up * 0.82, 1.335, 0, 0, 0, [1, 1 - up * 0.82, 1]);
    mind.flag = towards(mind.flag ?? 0, shut, dt * 0.8);
    const flag = smoothstep(0, 1, mind.flag);
    if (flag > 0.01) puppet.put(4, 0, 0.02, lerp(6.45, 7.15, flag), -0.35, 0, Math.sin(time * 2.1) * 0.25 + now.wind, 0, [lerp(0.45, 1, flag), 1, 1]);
    // The carriers go about their business, faster when alarmed.
    mind.walk = (mind.walk ?? 0) + dt * (0.22 + 0.2 * shut);
    for (let w = 0; w < WAYS.length; w++) {
      const way = WAYS[w];
      const last = way.length - 1;
      for (let i = 0; i < CARRIERS[w]; i++) {
        const k = (mind.walk * (w === 2 ? 0.45 : w === 3 ? 0.6 : 1) + i / CARRIERS[w] + rng() * 0.04) % 1;
        const at = k * last;
        const j = Math.min(last - 1, Math.floor(at));
        const f = at - j;
        const [a, b] = [way[j], way[j + 1]];
        const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const x = a[0] + dx * f;
        const y = a[1] + dy * f;
        const z = a[2] + dz * f;
        // On the tower they cling to the wall, feet inwards.
        const size = Math.min(1, k * 14, (1 - k) * 14) * (w === 2 ? 1.25 : 1.1);
        if (w === 2) puppet.put(0, 0, x, y, z, 0, Math.atan2(x, z + 0.35), Math.atan2(-Math.hypot(dx, dz), dy) + Math.PI / 2, size);
        else puppet.put(0, 0, x, y + Math.abs(Math.sin(time * 9 + i * 2)) * 0.015, z, -Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, size);
      }
    }
    // The windows are lit one after another.
    mind.lit = towards(mind.lit ?? 0, now.dark > 0.45 ? 1 : 0, dt * 0.25);
    if (mind.lit > 0) {
      for (let i = 0; i < WINDOWS.length; i++) {
        const turn = (i * 0.618034) % 1;
        const on = smoothstep(turn * 0.85, turn * 0.85 + 0.12, mind.lit);
        if (on <= 0) continue;
        const [x, y, z, a] = WINDOWS[i];
        puppet.put(1, 0, x + Math.sin(a) * 0.015, y, z + Math.cos(a) * 0.015, 0, a, 0, 1, tint(i % 4 ? 0xffb647 : 0xffd27a, on * (0.95 + 0.12 * Math.sin(time * 1.3 + i * 2.1))));
      }
      const turn = toCar(now);
      puppet.put(2, 0, 0, 2.9, 1.2, 0, turn, 0, [1.5, 2, 1], tint(0xff8a34, mind.lit * 0.7));
      puppet.put(2, 0, 0, 0.8, 1.7, 0, turn, 0, [1.3, 0.9, 1], tint(0xff9a40, mind.lit * 0.9));
      puppet.put(2, 0, -1.6, 1.9, 1, 0, turn, 0, 1, tint(0xff8a34, mind.lit * 0.6));
      puppet.put(2, 0, 1.55, 2.2, 1, 0, turn, 0, 1, tint(0xff8a34, mind.lit * 0.6));
    }
    if (near < 40 && !(mind.next > time)) {
      puppet.say('termites', 0.55, 0, 2, 0);
      mind.next = time + 3 + rng() * 4;
    }
  },
};

// ---------- the telephone box ----------

const BOX = 0x2f6f73;
const BOX_DARK = 0x224f55;
/** The box stands askew. */
const LEAN = -0.055;
const lean = (g: BufferGeometry) => g.rotateZ(LEAN);
/** A point of the leaning box in the coordinates of the find. */
const askew = (x: number, y: number): V2 => [x * Math.cos(LEAN) - y * Math.sin(LEAN), x * Math.sin(LEAN) + y * Math.cos(LEAN)];
const PHONE: V2 = [-0.04, 1.42];
const LAMP_AT: V2 = [0, 2.22];
const POLE_X = -1.85;

function phoneBox(): Part[] {
  const HALF = 0.56;
  /** One side: posts are shared; bars make many small panes. */
  const side = (turn: number, door: boolean) => [
    box(HALF * 2, 0.62, 0.05, 0, 0.45, HALF - 0.02, BOX),
    box(HALF * 1.5, 0.36, 0.03, 0, 0.45, HALF + 0.015, BOX_DARK),
    box(HALF * 2, 0.07, 0.07, 0, 0.8, HALF, CREAM),
    box(HALF * 2, 0.16, 0.07, 0, 2.3, HALF - 0.01, BOX),
    ...[-0.17, 0.17].map((x) => box(0.035, 1.42, 0.035, x, 1.52, HALF, CREAM)),
    ...[1.1, 1.39, 1.68, 1.97].map((y) => box(HALF * 2, 0.035, 0.035, 0, y, HALF, CREAM)),
    ...[-0.46, 0.46].map((x) => box(0.05, 1.45, 0.05, x, 1.52, HALF, BOX)),
    ...(door ? [ball(0.035, 0.4, 1.25, HALF + 0.07, 0xe0b04a, 1, 1, 1, 0), box(0.04, 0.16, 0.05, 0.4, 1.25, HALF + 0.035, 0xe0b04a)] : []),
  ].map((g) => g.rotateY(turn));
  const body: BufferGeometry[] = [
    box(1.34, 0.18, 1.34, 0, 0.03, 0, 0x8d8a80),
    box(1.14, 0.06, 1.14, 0, 0.14, 0, 0x4a4038),
    ...[-HALF, HALF].flatMap((x) => [-HALF, HALF].map((z) => box(0.11, 2.3, 0.11, x, 1.27, z, BOX_DARK))),
    ...side(0, true), ...side(Math.PI / 2, false), ...side(-Math.PI / 2, false), ...side(Math.PI, false),
    // The roof: cornice, a domed cap and a knob.
    box(1.3, 0.09, 1.3, 0, 2.43, 0, CREAM),
    box(1.2, 0.3, 1.2, 0, 2.6, 0, BOX),
    box(1.34, 0.08, 1.34, 0, 2.79, 0, CREAM),
    taper(2.83, 3.02, [0.6, 0.6, -0.6], [0.45, 0.45, -0.45], BOX),
    taper(3.02, 3.14, [0.45, 0.45, -0.45], [0.2, 0.2, -0.2], BOX_DARK),
    ball(0.11, 0, 3.22, 0, CREAM, 1, 1, 1, 1),
    // A receiver painted on the signs, no words.
    ...[0, Math.PI / 2, -Math.PI / 2, Math.PI].flatMap((turn) => [
      box(0.82, 0.22, 0.02, 0, 2.6, 0.605, CREAM),
      ...chain([[-0.19, 2.57], [-0.1, 2.645], [0.1, 2.645], [0.19, 2.57]], 0.045, 0.045, 0.62, 0x16282c),
      oval(-0.2, 2.56, 0.06, 0.042, 0.622, 0x16282c, 8, 0.7),
      oval(0.2, 2.56, 0.06, 0.042, 0.622, 0x16282c, 8, -0.7),
    ].map((g) => g.rotateY(turn))),
    // Inside: the phone on its board, a dial, a shelf and a book on a chain.
    box(0.62, 0.92, 0.05, PHONE[0], 1.46, -0.46, 0xe2d8bc),
    box(0.68, 0.06, 0.08, PHONE[0], 1.95, -0.45, 0x8a5f3c),
    box(0.66, 0.96, 0.03, PHONE[0], 1.46, -0.5, 0x8a5f3c),
    box(0.36, 0.44, 0.18, PHONE[0], PHONE[1], -0.35, 0xa8342a),
    taper(PHONE[1] + 0.22, PHONE[1] + 0.3, [0.18, -0.26, -0.44], [0.12, -0.3, -0.42], 0x7e261f).translate(PHONE[0], 0, 0),
    lying(0.135, 0.03, PHONE[0], PHONE[1] - 0.03, -0.25, 'z', 0xd9d2bc, 14),
    ...Array.from({ length: 9 }, (_, i) => {
      const a = 0.6 + i * 0.55;
      return oval(PHONE[0] + Math.cos(a) * 0.092, PHONE[1] - 0.03 + Math.sin(a) * 0.092, 0.024, 0.024, -0.232, 0x2a3236, 6);
    }),
    lying(0.045, 0.02, PHONE[0], PHONE[1] - 0.03, -0.228, 'z', 0xc8402b, 10),
    ...[-0.13, 0.13].map((x) => box(0.05, 0.1, 0.08, PHONE[0] + x, PHONE[1] + 0.34, -0.34, 0xc9d0d4)),
    box(0.95, 0.05, 0.3, 0, 0.98, -0.39, 0x9a6b3f),
    box(0.3, 0.07, 0.22, 0.24, 1.04, -0.39, 0xf2ead2),
    box(0.31, 0.02, 0.23, 0.24, 1.085, -0.39, 0x8a3a30),
    ...snake([[0.38, 1.03, -0.3], [0.45, 0.83, -0.27], [0.36, 0.72, -0.34], [0.27, 0.95, -0.46]], 0.009, 0.009, 0xc9d0d4, 4),
    // Lamp under the ceiling.
    cyl(0.14, 0.05, 0.09, LAMP_AT[0], LAMP_AT[1] + 0.05, 0, 0xc69a4a, 8),
  ].map(lean);
  const around: BufferGeometry[] = [
    // The pole with its cross bar, insulators and the wire that leads nowhere.
    cyl(0.12, 0.08, 4.7, POLE_X, -0.2, -0.3, 0x7a5a3c, 7),
    box(0.95, 0.09, 0.09, POLE_X, 4.25, -0.3, 0x6a4a30),
    box(0.62, 0.08, 0.08, POLE_X, 3.98, -0.3, 0x6a4a30),
    ...[-0.4, -0.2, 0.2, 0.4].map((x) => cyl(0.045, 0.03, 0.1, POLE_X + x, 4.29, -0.3, 0x8fd0c4, 6)),
    ...snake([[POLE_X + 0.4, 4.36, -0.3], [-0.95, 3.55, -0.25], [-0.45, 3.2, -0.15], [-0.17, 3.16, 0]], 0.014, 0.014, 0x1c2225, 4),
    bar([POLE_X - 0.15, 4.0, -0.3], [POLE_X - 0.95, 0, -0.9], 0.015, 0x6a6e70),
    // Stepping stones to the door.
    ...[[0.02, 1.05], [-0.14, 1.6], [0.08, 2.15]].map(([x, z], i) => cyl(0.26, 0.23, 0.07, x, -0.01, z, i % 2 ? 0x9a968c : 0xaaa69c, 7)),
  ];
  const tufts = [[-0.8, 0.45], [0.82, 0.35], [-0.75, -0.6], [0.7, -0.65], [POLE_X, -0.05], [POLE_X - 0.2, -0.55], [1.15, -0.1], [-1.15, 0.85], [0.95, 0.95]].flatMap(([x, z], k) =>
    Array.from({ length: 8 }, (_, i) => cone(0.04, 0.28 + 0.24 * Math.abs(Math.sin(i * 3 + k)), 0, 0, 0, i % 2 ? 0xffffff : 0xcccccc, 3).rotateZ(Math.sin(i * 2.2 + k) * 0.5).rotateX(Math.cos(i * 1.7) * 0.45).translate(x + Math.sin(i * 2.4) * 0.13, 0, z + Math.cos(i * 2.4) * 0.13)),
  );
  const flowers = [[-0.95, 0.55], [-0.72, 0.72], [0.98, 0.28], [-1.6, 0.1], [1.2, 0.85], [0.78, -0.55]].flatMap(([x, z], k) => [
    bar([x, 0, z], [x + 0.03, 0.34 + (k % 3) * 0.06, z], 0.01, 0x5d8a3c),
    ...[0, 1, 2, 3, 4].map((i) => ball(0.038, x + 0.03 + Math.cos(i * 1.257) * 0.05, 0.36 + (k % 3) * 0.06, z + Math.sin(i * 1.257) * 0.05, 0xf4f1e6, 1, 0.45, 1, 0)),
    ball(0.033, x + 0.03, 0.37 + (k % 3) * 0.06, z, 0xf2bc2e, 1, 0.9, 1, 0),
  ]);
  const snow = [
    lean(blob(0.62, 0, 3.0, 0, 0.45, 0xffffff, 1)),
    lean(blob(0.2, 0, 3.3, 0, 0.55, 0xffffff, 0)),
    ...[-0.55, 0.55].map((x) => lean(blob(0.2, x, 2.84, 0.5, 0.35, 0xffffff, 0))),
    blob(0.45, POLE_X, 4.33, -0.3, 0.18, 0xffffff, 0),
    blob(0.45, 0.8, 0.05, 0.55, 0.3, 0xffffff, 0),
    blob(0.4, -0.85, 0.05, -0.4, 0.3, 0xffffff, 0),
  ];
  return [part('phoneBox', 'plain', [...body, ...around, ...flowers]), part('phoneBox', 'bush', tufts), part('phoneBox', 'snow', snow)];
}

/** The warm light behind every pane, brighter near the lamp, and faintly in the signs of the roof. For the 'beam' look. */
function litPanes(): BufferGeometry {
  return merge([0, Math.PI / 2, Math.PI, -Math.PI / 2].flatMap((turn) => [
    [-0.5, 0.5, 0.8, 2.22, 0.525, 0.3, 1],
    [-0.41, 0.41, 2.49, 2.71, 0.628, 0.55, 0.55],
  ].map(([x0, x1, y0, y1, z, low, high]) => {
    const g = tris([x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z], 0xffffff);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = p.getY(i) > (y0 + y1) / 2 ? high : low;
      g.attributes.color.setXYZ(i, k, k, k);
    }
    return lean(g.rotateY(turn));
  })));
}

const telephone: LiveDesign = {
  parts: () => [
    // The receiver lying on its fork, and the curly cord down from one end.
    { geometry: merge([...[-0.13, 0.13].map((x) => cyl(0.065, 0.05, 0.09, x, -0.07, 0, 0x14181a, 9)), ...snake([[-0.13, 0, 0], [-0.07, 0.045, 0], [0.07, 0.045, 0], [0.13, 0, 0]], 0.028, 0.028, 0x14181a, 6)]), look: 'plain' },
    // A bit of cord from the phone's side, by its own, hung from the top.
    { geometry: merge(snake(Array.from({ length: 15 }, (_, i): V3 => [Math.sin(i * 1.9) * 0.022, -i / 14, Math.cos(i * 1.9) * 0.022]), 0.008, 0.008, 0x14181a, 3)), look: 'plain', shadow: false },
    { geometry: ball(0.075, 0, 0, 0, 0xffffff, 1, 0.85, 1, 1), look: 'glow' },
    // Pools of light on the ground.
    { geometry: halo(1, 0.6).rotateX(-Math.PI / 2), look: 'beam', count: 2 },
    // Moths: two pale wings.
    { geometry: tris([0, 0, 0, -0.07, 0.035, -0.01, -0.055, -0.035, 0, 0, 0, 0, -0.055, -0.035, 0, -0.07, 0.035, -0.01, 0, 0, 0, 0.055, -0.035, 0, 0.07, 0.035, -0.01, 0, 0, 0, 0.07, 0.035, -0.01, 0.055, -0.035, 0], 0xffffff), look: 'glow', count: 5 },
    // The loose end of the cut wire, hanging from the pole.
    { geometry: merge([...snake([[0, 0, 0], [0.05, -0.5, 0.05], [-0.06, -0.95, 0.02], [0.03, -1.35, 0.08], [0.14, -1.5, 0.08]], 0.014, 0.014, 0x1c2225, 4), ball(0.03, 0.15, -1.5, 0.08, 0xc9833e, 1, 1, 1, 0)]), look: 'plain' },
    // A ring around the lamp on the roof: three small arcs on each side, seen only while it rings.
    { geometry: merge([-1, 1].flatMap((s) => [0.16, 0.28].flatMap((r) => chain(Array.from({ length: 5 }, (_, i): V2 => [s * Math.cos(-0.7 + i * 0.35) * r, Math.sin(-0.7 + i * 0.35) * r]), 0.045, 0.045, 0, 0xffffff)))), look: 'glow', count: 2 },
    { geometry: litPanes(), look: 'beam' },
  ],
  move: (now, puppet, mind) => {
    const { dt, time, near, rng } = now;
    // Stand right before it for a while, and it is picked up.
    const waiting = near < 9 && now.carZ > 0 && now.speed < 0.6;
    mind.wait = waiting ? (mind.wait ?? 0) + dt : 0;
    if (mind.wait > 2.8) mind.answered = 1;
    if (near > 70) mind.answered = 0;
    if (!mind.answered && near < 45 && !(mind.next > time)) {
      puppet.say('phoneRing', 0.85, PHONE[0], 1.5, 0);
      mind.rang = time;
      mind.next = time + 3.2 + rng() * 1.4;
    }
    const since = mind.answered ? 99 : time - (mind.rang ?? -99);
    // Two strokes, as in the voice.
    const stroke1 = since < 0.45 ? Math.sin((since / 0.45) * Math.PI) : 0;
    const stroke2 = since > 0.7 && since < 1.15 ? Math.sin(((since - 0.7) / 0.45) * Math.PI) : 0;
    const ring = Math.max(stroke1, stroke2);
    mind.up = towards(mind.up ?? 0, mind.answered ? 1 : 0, dt * 1.2);
    const up = smoothstep(0, 1, mind.up);
    // It trembles on its fork, or lifts to someone's ear and hangs there.
    const shake = ring * Math.sin(time * 70);
    const [rx, ry] = askew(PHONE[0] + up * 0.34, PHONE[1] + 0.42 + Math.abs(shake) * 0.025 + up * 0.16);
    const rz = -0.34 + up * 0.5;
    puppet.put(0, 0, rx, ry, rz, 0, -up * 0.6, LEAN + shake * 0.09 + up * 1.25, 1.1);
    const [ex, ey] = askew(PHONE[0] - 0.2, PHONE[1] - 0.1);
    // The cord: from the phone's side to the lower end of the receiver.
    const tx = rx - Math.cos(LEAN + up * 1.25) * 0.14;
    const ty = ry - Math.sin(LEAN + up * 1.25) * 0.14;
    const [dx, dy, dz] = [tx - ex, ty - ey, rz + 0.34];
    const long = Math.hypot(dx, dy, dz);
    // The piece of cord runs down -Y, so it is turned from there to the way it has to go.
    puppet.put(1, 0, ex, ey, -0.34, -Math.asin(clamp(dz / long, -1, 1)), 0, Math.atan2(dx, -dy), [1, long, 1]);
    const glow = clamp(0.3 + now.dark * 0.7 + ring * 0.9 + up * 0.35, 0, 1.7);
    const [lx, ly] = askew(LAMP_AT[0], LAMP_AT[1]);
    puppet.put(2, 0, lx, ly, 0, 0, 0, 0, 1, tint(0xffc46a, glow));
    // At night the warmest thing in the field: amber panes and light on the grass before the door, more with every ring.
    const shine = clamp((now.dark - 0.15) * 1.3 + ring * 0.6 + up * 0.15, 0, 1.6);
    if (shine > 0.03) {
      puppet.put(7, 0, 0, 0, 0, 0, 0, 0, 1, tint(0xff9428, shine * 0.23));
      puppet.put(3, 0, 0, 0.09, 1.9, 0, 0, 0, [1.7, 1, 2.3], tint(0xff9a38, shine * 0.55));
      puppet.put(3, 0, 0, 0.07, 0.2, 0, 0, 0, [2.6, 1, 2.6], tint(0xff8c30, shine * 0.22));
    }
    if (ring > 0.05) puppet.put(6, 0, 0, 3.5, 0, 0, Math.atan2(now.carX, now.carZ), 0, 0.85 + ring * 0.3, tint(0xffd27a, ring * (0.8 + now.dark * 0.5)));
    if (now.dark > 0.45) {
      for (let i = 0; i < 5; i++) {
        const [phase, far] = [rng() * 6.28, 0.62 + rng() * 0.35];
        const a = time * (0.9 + i * 0.17) + phase;
        const flap = 0.35 + 0.65 * Math.abs(Math.sin(time * 9 + i * 2));
        puppet.put(4, 0, lx + Math.sin(a) * far, ly - 0.25 + Math.sin(a * 2.3 + i) * 0.28, Math.cos(a) * far, -0.3, a + 1.57, Math.sin(a * 3) * 0.4, [flap, 1, 1], tint(0xfff0c8, 0.75 + 0.25 * Math.sin(a * 2)));
      }
    }
    puppet.put(5, 0, POLE_X - 0.4, 4.3, -0.3, Math.sin(time * 1.1) * 0.06, 0, Math.sin(time * 1.4) * (0.07 + now.wind * 0.15));
  },
};

export const live: Partial<Record<PropKind, LiveDesign>> = { temple: temples, paintings: rockArt, submarine: boat, sodaMachine: soda, termiteCastle: termiteHill, phoneBox: telephone };
