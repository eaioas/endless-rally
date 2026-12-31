import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, ExtrudeGeometry, LatheGeometry, Quaternion, Shape, Vector2, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng';
import type { PropKind } from '../../world/props';
import type { LiveDesign, LiveNow, Puppet } from '../life/living';
import type { Part } from '../propShapes';
import { ball, bar, blob, box, cone, cyl, merge, paint, ring, taper } from '../shapes';
import { part } from './common';

/** Big toys and lost machines. */
export function parts(): Part[] {
  return [...chessParts(), ...robotParts(), ...driveInParts(), ...carouselParts(), ...satelliteParts(), ...clockParts()];
}

// ---------------------------------------------------------------- helpers

type P2 = [number, number];
type P3 = [number, number, number];

/** Turned on a lathe: the profile as radius and height, bottom up. */
const turned = (profile: P2[], sides: number, color: number) => paint(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), sides), color);

/** A flat outline in x and y, `deep` thick around z = 0. */
function cut(outline: P2[], deep: number, color: number): BufferGeometry {
  const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
  return paint(new ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false }).translate(0, 0, -deep / 2), color);
}

const disc = (r: number, sides: number, color: number, deep = 0.02) => cut(Array.from({ length: sides }, (_, i) => [Math.cos((i / sides) * 6.2832) * r, Math.sin((i / sides) * 6.2832) * r]), deep, color);

const moved = (g: BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);

/** A lump of snow of radius 1. */
const lump = () => blob(1, 0, 0, 0, 0.4, 0xf6f8fc);

/** Where snow lies on a thing: x, y, z and the size of the lump. */
type Lie = [x: number, y: number, z: number, r: number];

/**
 * Lays the lumps in winter. They are moving parts: the still role 'snow' shrinks a shape towards the foot of the whole find,
 * so that on the way into winter its lumps would hang in the air.
 */
function snowed(now: LiveNow, puppet: Puppet, part: number, at: readonly Lie[], from = 0) {
  const k = smoothstep(0.35, 0.9, now.winter);
  if (k <= 0) return;
  for (let i = 0; i < at.length; i++) puppet.put(part, from + i, at[i][0], at[i][1], at[i][2], 0, i * 2.4, 0, at[i][3] * k);
}

/** Tufts of grass or a little bush. */
const tuft = (x: number, z: number, h: number, seed: number) =>
  Array.from({ length: 5 }, (_, i) => {
    const a = seed + i * 1.9;
    return moved(cone(0.05, h * (0.7 + ((i * 7) % 5) * 0.12), 0, 0, 0, i % 2 ? 0xdfe6c8 : 0xc4d0a8, 4), x + Math.sin(a) * 0.12, 0, z + Math.cos(a) * 0.12, a, 0.3 + (i % 3) * 0.12);
  });

const C = new Color();
const V = new Vector3();
const E = new Euler(0, 0, 0, 'YXZ');
/** A colour of the given brightness; over 1 it blooms. Used at once by put(). */
const tone = (hex: number, k = 1) => C.setHex(hex).multiplyScalar(k);
/** Eases towards a value, the same at every frame rate. */
const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

// ---------------------------------------------------------------- the giant's chess

const SQUARE = 1.2;
const fileX = (f: number) => (f - 3.5) * SQUARE;
const rankZ = (r: number) => (3.5 - r) * SQUARE;
const WOODEN = 0xe0ab62;
const SLATE = 0x46525f;

type Man = 'pawn' | 'rook' | 'knight' | 'bishop' | 'queen' | 'king';

/** One chessman standing at the origin, painted white and light greys so that it can be tinted. Looks towards +X. */
function chessman(man: Man): BufferGeometry {
  const SIDES = 9;
  const W = 0xffffff;
  const DEEP = 0x9c968e;
  const foot = (r: number): BufferGeometry[] => [
    turned([[0, 0], [r, 0], [r, 0.14], [r * 0.9, 0.2], [r * 0.78, 0.24], [r * 0.8, 0.34], [r * 0.62, 0.4], [0, 0.4]], SIDES, W),
    turned([[r * 0.83, 0.23], [r * 0.85, 0.3]], SIDES, DEEP),
  ];
  const collar = (r: number, y: number) => turned([[0, y - 0.07], [r * 0.7, y - 0.07], [r, y], [r * 0.7, y + 0.07], [0, y + 0.07]], SIDES, DEEP);
  const body = (from: number, to: number, r0: number, r1: number) => turned([[r0, from], [r0 * 0.72, lerp(from, to, 0.25)], [r1 * 1.05, lerp(from, to, 0.65)], [r1, to]], SIDES, W);
  switch (man) {
    case 'pawn':
      return merge([...foot(0.42), body(0.38, 1.02, 0.3, 0.14), collar(0.3, 1.05), moved(turned([[0, -0.3], [0.2, -0.24], [0.31, -0.05], [0.29, 0.13], [0.18, 0.27], [0, 0.31]], SIDES, W), 0, 1.38, 0)]);
    case 'rook':
      return merge([
        ...foot(0.52),
        body(0.38, 1.35, 0.4, 0.31),
        collar(0.44, 1.38),
        turned([[0, 1.44], [0.36, 1.44], [0.46, 1.62], [0.46, 1.72], [0.3, 1.72], [0.3, 1.66], [0, 1.66]], SIDES, W),
        ...Array.from({ length: 5 }, (_, i) => moved(box(0.16, 0.24, 0.24, 0, 0, 0, W), Math.cos(i * 1.2566) * 0.38, 1.83, Math.sin(i * 1.2566) * 0.38, -i * 1.2566)),
        moved(box(0.02, 0.34, 0.12, 0, 0, 0, 0x55504a), 0.335, 0.95, 0),
        moved(box(0.12, 0.34, 0.02, 0, 0, 0, 0x55504a), 0, 0.95, 0.335),
      ]);
    case 'bishop':
      return merge([
        ...foot(0.48),
        body(0.38, 1.3, 0.34, 0.17),
        collar(0.36, 1.33),
        collar(0.26, 1.46),
        turned([[0, 1.5], [0.2, 1.52], [0.33, 1.74], [0.31, 1.92], [0.17, 2.12], [0, 2.24]], SIDES, W),
        // The slit of the mitre.
        moved(box(0.5, 0.07, 0.7, 0, 0, 0, 0x55504a), 0.05, 1.86, 0, 0, 0, 0.75),
        ball(0.1, 0, 2.3, 0, W, 1, 1, 1, 1),
      ]);
    case 'queen':
      return merge([
        ...foot(0.55),
        body(0.38, 1.65, 0.42, 0.18),
        collar(0.4, 1.68),
        collar(0.3, 1.8),
        turned([[0, 1.85], [0.2, 1.86], [0.4, 2.24], [0.3, 2.24], [0.18, 2.16], [0, 2.3]], SIDES, W),
        ...Array.from({ length: 8 }, (_, i) => ball(0.075, Math.cos(i * 0.785) * 0.38, 2.3, Math.sin(i * 0.785) * 0.38, W, 1, 1.2, 1, 0)),
        ball(0.13, 0, 2.42, 0, W, 1, 1, 1, 1),
      ]);
    case 'king':
      return merge([
        ...foot(0.58),
        body(0.38, 1.75, 0.45, 0.21),
        collar(0.44, 1.79),
        collar(0.34, 1.92),
        turned([[0, 1.96], [0.24, 1.98], [0.4, 2.34], [0.36, 2.4], [0.16, 2.46], [0, 2.48]], SIDES, W),
        box(0.13, 0.5, 0.13, 0, 2.68, 0, W),
        box(0.13, 0.13, 0.4, 0, 2.74, 0, W),
        box(0.4, 0.13, 0.13, 0, 2.74, 0, W),
      ]);
    case 'knight': {
      // A horse's head in profile: chest, throat, jaw, muzzle, forehead, ears, neck.
      const head: P2[] = [[-0.34, 0.5], [0.33, 0.5], [0.42, 0.86], [0.3, 1.16], [0.16, 1.34], [0.34, 1.34], [0.66, 1.26], [0.78, 1.32], [0.8, 1.52], [0.66, 1.62], [0.4, 1.74], [0.24, 1.94], [0.08, 2.0], [-0.14, 1.96], [-0.32, 1.76], [-0.44, 1.44], [-0.46, 1.0]];
      return merge([
        ...foot(0.52),
        collar(0.46, 0.46),
        cut(head, 0.34, W),
        // Ears, a mane in locks, eyes, nostrils and the line of the mouth.
        ...[0.1, -0.1].map((z) => moved(cone(0.09, 0.3, 0, 0, 0, W, 4), 0.02, 1.95, z, 0, 0, -0.18)),
        ...[[-0.2, 1.9, -0.7], [-0.36, 1.68, -1.05], [-0.45, 1.44, -1.3], [-0.48, 1.18, -1.55], [-0.47, 0.92, -1.6]].map(([x, y, a]) => moved(taper(0, 0.34, [0.1, 0.09, -0.09], [0.02, 0.02, -0.02], DEEP), x + 0.05, y, 0, 0, 0, -a)),
        ...[0.175, -0.175].flatMap((z) => [
          ball(0.085, 0.2, 1.73, z, 0xc9c4bc, 1.2, 1, 0.5, 0),
          ball(0.05, 0.21, 1.73, z * 1.2, 0x2c2826, 1, 1, 0.6, 0),
          ball(0.04, 0.71, 1.48, z, 0x55504a, 1, 1.3, 0.5, 0),
          box(0.32, 0.028, 0.02, 0.6, 1.37, z, 0x55504a),
          moved(box(0.4, 0.035, 0.02, 0, 0, 0, DEEP), 0.14, 1.2, z, 0, 0, 0.9),
        ]),
      ]);
    }
  }
}

/** The men that never move: kind, file, rank, white, and where the head looks. */
const STILL: [Man, number, number, boolean][] = [
  ['king', 6, 0, true], ['rook', 3, 0, true], ['pawn', 0, 1, true], ['pawn', 1, 1, true], ['pawn', 6, 1, true], ['pawn', 4, 3, true],
  ['king', 6, 7, false], ['pawn', 5, 6, false], ['pawn', 6, 6, false], ['pawn', 4, 4, false],
];
/** The four that play, and where each stands after every half-move of a round that returns to the start. */
const MOVERS: { man: Man; white: boolean; at: P2 }[] = [
  { man: 'bishop', white: true, at: [2, 3] },
  { man: 'knight', white: false, at: [2, 5] },
  { man: 'knight', white: true, at: [5, 2] },
  { man: 'queen', white: false, at: [4, 6] },
];
/** mover, file, rank */
export const PLIES: [number, number, number][] = [
  [0, 1, 2], [1, 3, 3], [2, 3, 1], [3, 3, 5], [0, 2, 3], [1, 2, 5], [2, 5, 2], [3, 4, 6],
];
export const CHESS_START = { still: STILL, movers: MOVERS };
/** Where snow settles on each of them, above the ground. */
const TOPS: Record<Man, number> = { pawn: 1.82, rook: 1.86, knight: 2.15, bishop: 2.46, queen: 2.6, king: 2.62 };
const KING_SPOTS: P2[] = [[fileX(6), rankZ(0)], [fileX(6), rankZ(7)]];

function chessParts(): Part[] {
  const slabs: BufferGeometry[] = [];
  const moss: BufferGeometry[] = [];
  const CRACKED = [11, 26, 45, 54, 33];
  for (let f = 0; f < 8; f++) {
    for (let r = 0; r < 8; r++) {
      const i = f * 8 + r;
      const dark = (f + r) % 2 === 0;
      const color = dark ? (i % 3 ? 0x6b7078 : 0x62676e) : i % 3 ? 0xe4dcc6 : 0xd6cdb6;
      const y = 0.15 + ((i * 37) % 7) * 0.007;
      const [x, z] = [fileX(f), rankZ(r)];
      const h = SQUARE / 2 - 0.025;
      if (CRACKED.includes(i)) {
        // Broken across: two pieces, one a little sunk.
        const k = ((i % 5) - 2) * 0.12;
        slabs.push(moved(cut([[-h, -h], [k - 0.04, -h], [-k * 0.3, 0], [-k - 0.03, h], [-h, h]], 0.14, color), x, y - 0.07, z, 0, -Math.PI / 2));
        slabs.push(moved(cut([[k + 0.04, -h], [h, -h], [h, h], [-k + 0.05, h], [-k * 0.3 + 0.08, 0]], 0.14, color), x, y - 0.105, z, 0, -Math.PI / 2));
      } else slabs.push(moved(taper(0, y, [h, h, -h], [h - 0.04, h - 0.04, -h + 0.04], color), x, 0, z));
    }
  }
  // Moss lives in the joints: little cushions where four slabs meet and long ones between two.
  for (let i = 0; i < 40; i++) {
    const long = i % 3 === 0;
    const x = (((i * 5) % 9) - 4) * SQUARE + (long ? 0 : (((i * 7) % 5) - 2) * 0.1);
    const z = (((i * 4 + Math.floor(i / 9)) % 9) - 4) * SQUARE + (long ? SQUARE / 2 : 0);
    moss.push(blob(0.11 + (i % 4) * 0.03, 0, 0, 0, 0.5, i % 2 ? 0xc8d8a8 : 0xb4c890, 0).scale(1, 1, long ? 3 : 1.2).translate(x, 0.13, z));
  }
  const edge = 4 * SQUARE + 0.3;
  const kerb: BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const at = -edge + 0.55 + i * 1.11;
    for (const [n, [x, z, ry]] of ([[at, edge, 0], [at, -edge, 0], [edge, at, 1.5708], [-edge, at, 1.5708]] as P3[]).entries()) {
      // A few stones of the rim have wandered off.
      const gone = (i * 4 + n) % 11 === 5;
      kerb.push(moved(taper(0, 0.26 + ((i + n) % 3) * 0.03, [0.52, 0.27, -0.27], [0.47, 0.21, -0.21], (i + n) % 2 ? 0xf2f2f2 : 0xd4d4d4), x * (gone ? 1.07 : 1), gone ? -0.06 : 0, z * (gone ? 1.05 : 1), ry + (gone ? 0.35 : ((i % 3) - 1) * 0.03)));
    }
  }
  const men = STILL.map(([man, f, r, white]) => {
    const g = chessman(man);
    tintAll(g, white ? WOODEN : SLATE);
    return moved(g, fileX(f), 0.14, rankZ(r), white ? 0.9 : -2.2);
  });
  // Taken off the board long ago and forgotten in the grass.
  const lost = (man: Man, color: number, x: number, y: number, z: number, ry: number, rz: number) => {
    const g = chessman(man);
    tintAll(g, color);
    return moved(g, x, y, z, ry, 0, rz);
  };
  men.push(
    lost('rook', SLATE, -5.9, 0.42, -1.2, 0.5, -1.62),
    lost('pawn', WOODEN, 5.8, 0.3, 1.9, -0.9, 1.75),
    lost('pawn', SLATE, -5.7, 0, -3.6, 0, 0.1),
  );
  // The clock of the game: two dials in one wooden case.
  const clockAt = (g: BufferGeometry) => moved(g, 6.0, 0, -0.9, -1.2);
  const timer = [
    box(2.1, 0.8, 0.6, 0, 0.55, 0, 0x8a5430),
    box(2.3, 0.12, 0.72, 0, 1.0, 0, 0xa96b3c),
    box(2.3, 0.14, 0.72, 0, 0.1, 0, 0x6a3f24),
    ...[-0.52, 0.52].flatMap((x) => [
      moved(disc(0.34, 14, 0xc9a04a, 0.06), x, 0.57, 0.31),
      moved(disc(0.28, 14, 0xf6f1e2, 0.04), x, 0.57, 0.345),
      ...Array.from({ length: 12 }, (_, i) => box(0.025, i % 3 ? 0.04 : 0.08, 0.02, x + Math.sin((i / 12) * 6.283) * 0.22, 0.57 + Math.cos((i / 12) * 6.283) * 0.22, 0.372, 0x2a2420)),
      cyl(0.04, 0.04, 0.1, x * 0.8, 1.04, 0, 0x8a7440, 8),
    ]),
  ].map(clockAt);
  moss.push(...[[-5.6, -0.7, 0.55], [-6.2, -1.7, 0.45], [6.1, 2.3, 0.45], [-5.2, -3.9, 0.4], [6.3, -1.6, 0.35], [4.9, -5.2, 0.5], [-4.9, 5.2, 0.45]].map(([x, z, r]) => blob(r, x, r * 0.45, z, 0.75, 0xe8e8e8)));
  moss.push(...[[-5.3, -1.9], [5.3, 2.4], [-5.6, -3], [5.5, -0.2], [-5, 3.3], [3.2, -5.4], [-2, 5.5]].flatMap(([x, z], i) => tuft(x, z, 0.55, i)));
  return [part('chess', 'plain', [...slabs, ...men, ...timer]), part('chess', 'stone', kerb), part('chess', 'bush', moss)];
}

/** Multiplies the white and grey paint of a shape by one colour. */
function tintAll(g: BufferGeometry, hex: number) {
  const c = g.attributes.color;
  C.setHex(hex);
  for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * C.r, c.getY(i) * C.g, c.getZ(i) * C.b);
}

/** A pigeon: body with its foot at the origin, looking towards +Z. */
function bird(color: number, breast: number): BufferGeometry {
  return merge([
    ball(0.17, 0, 0.2, 0, color, 0.85, 0.85, 1.3),
    ball(0.11, 0, 0.19, 0.12, breast, 0.95, 1, 0.95),
    ball(0.095, 0, 0.36, 0.17, color),
    moved(cone(0.035, 0.1, 0, 0, 0, 0xe0a030, 4), 0, 0.35, 0.25, 0, Math.PI / 2),
    ...[0.06, -0.06].map((x) => ball(0.022, x, 0.39, 0.22, 0x1b1b1b, 1, 1, 1, 0)),
    moved(box(0.13, 0.03, 0.26, 0, 0, 0, color), 0, 0.2, -0.28, 0, -0.25),
    ...[0.05, -0.05].map((x) => box(0.02, 0.1, 0.02, x, 0.04, 0.02, 0xd8702a)),
  ]);
}
const wing = () => merge([cut([[0, -0.08], [0.34, -0.05], [0.42, 0.02], [0.2, 0.08], [0, 0.08]], 0.02, 0xaab4c0).rotateX(Math.PI / 2)]);

/**
 * A bird that sits somewhere and goes up in a ring when the car comes close, then settles again.
 * Parts: body and one wing. Returns nothing; its flight is kept in mind under `key`.
 */
function perched(now: LiveNow, puppet: Puppet, mind: Record<string, number>, body: number, wings: number, copy: number, x: number, y: number, z: number, scared: number, size = 1) {
  const key = `b${copy}`;
  mind[key] ??= 0;
  if (now.near < scared && now.speed > 0.6 && mind[key] === 0) mind[key] = 0.001;
  if (mind[key] > 0) mind[key] += now.dt;
  const T = 9;
  if (mind[key] > T) mind[key] = 0;
  const t = mind[key];
  const up = t > 0 ? smoothstep(0, 1.6, t) * smoothstep(T, T - 2.4, t) : 0;
  const a = copy * 2.1 + smoothstep(0, T, t) * 12.566;
  const px = x + Math.sin(a) * 4 * up - Math.sin(copy * 2.1) * 4 * up;
  const pz = z + Math.cos(a) * 4 * up - Math.cos(copy * 2.1) * 4 * up;
  const py = y + up * (3 + copy * 0.7);
  const flying = up > 0.02;
  const look = flying ? a + 1.57 : Math.sin(now.time * 0.37 + copy * 3) * 1.6;
  const peck = flying ? 0 : Math.max(0, Math.sin(now.time * 1.7 + copy * 2) - 0.86) * 4;
  puppet.put(body, copy, px, py, pz, peck, look, 0, size);
  if (flying) {
    const flap = Math.sin(now.time * 11 + copy) * 0.8;
    for (const side of [1, -1]) puppet.put(wings, copy * 2 + (side > 0 ? 0 : 1), px + Math.cos(look) * side * 0.1 * size, py + 0.24 * size, pz - Math.sin(look) * side * 0.1 * size, 0, look, side * flap, [side * size, size, size]);
  }
}

/** A soft shine: a flat round of light that dies away towards its edge, to be turned towards the car. */
function shine(r: number, rgb: P3): BufferGeometry {
  const rings: P2[] = [[0, 1], [0.25, 0.7], [0.5, 0.34], [0.75, 0.1], [1, 0]];
  const place: number[] = [];
  const colour: number[] = [];
  const SIDES = 20;
  const push = (ring: number, i: number) => {
    const [at, k] = rings[ring];
    const a = (i / SIDES) * 6.2832;
    place.push(Math.cos(a) * at * r, Math.sin(a) * at * r, 0);
    colour.push(rgb[0] * k, rgb[1] * k, rgb[2] * k);
  };
  for (let n = 0; n < rings.length - 1; n++) {
    for (let i = 0; i < SIDES; i++) for (const [j, k] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) push(n + j, i + k);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  return g;
}

/** The turn that shows a flat thing at x, z to the car. */
const toCarFrom = (now: LiveNow, x: number, z: number) => Math.atan2(now.carX - x, now.carZ - z);

const CHESS_SNOW: Lie[] = [...STILL.map(([man, f, r]): Lie => [fileX(f), TOPS[man], rankZ(r), man === 'pawn' ? 0.22 : 0.33]), [-5.9, 0.85, -1.2, 0.55], [6.0, 1.08, -0.9, 0.55]];

const chessGame: LiveDesign = {
  parts: () => {
    const kingLamps = merge(
      Array.from({ length: 4 }, (_, i) => {
        const a = i * 1.5708 + 0.4;
        return moved(cut([[-0.055, -0.3], [0.055, -0.3], [0.055, 0.16], [0, 0.25], [-0.055, 0.16]], 0.03, 0xffffff), Math.sin(a) * 0.3, 1.14, Math.cos(a) * 0.3, a, -0.02);
      }).concat(Array.from({ length: 5 }, (_, i) => ball(0.055, Math.sin(i * 1.2566) * 0.36, 2.2, Math.cos(i * 1.2566) * 0.36, 0xffffff, 1, 1.4, 1, 0))),
    );
    return [
      { geometry: chessman('bishop'), look: 'plain' },
      { geometry: chessman('knight'), look: 'plain', count: 2 },
      { geometry: chessman('queen'), look: 'plain' },
      { geometry: kingLamps, look: 'glow', count: 2 },
      { geometry: shine(1.3, [0.3, 0.17, 0.05]), look: 'beam', count: 2 },
      { geometry: bird(0x8d99a8, 0xb8a0b0), look: 'plain' },
      { geometry: wing(), look: 'plain', count: 2 },
      // A hand of the clock, turning around its foot.
      { geometry: box(0.03, 0.23, 0.02, 0, 0.09, 0, 0xc0392b), look: 'plain', count: 2 },
      { geometry: merge([cyl(0.09, 0.09, 0.1, 0, 0, 0, 0xc9a04a), ball(0.09, 0, 0.1, 0, 0xe0bc62, 1, 0.5, 1)]), look: 'plain', count: 2 },
      { geometry: lump(), look: 'plain', count: 16 },
    ];
  },
  move: (now, puppet, mind) => {
    mind.ply ??= 0;
    mind.go ??= -1;
    mind.rest ??= 3;
    const GLIDE = 2.6;
    if (mind.go < 0) {
      mind.rest -= now.dt;
      if (mind.rest <= 0 && !now.seen && now.near < 120) mind.go = 0;
    } else {
      mind.go += now.dt / GLIDE;
      if (mind.go >= 1) {
        mind.go = -1;
        mind.ply++;
        mind.rest = 4 + (mind.ply % 3) * 2;
        if (now.near < 70) puppet.say('chessKnock', 0.9);
      }
    }
    const playing = mind.go < 0 ? -1 : PLIES[mind.ply % PLIES.length][0];
    // Where every one stands: the start, then all the half-moves made in this round.
    for (let m = 0; m < MOVERS.length; m++) {
      const who = MOVERS[m];
      let [f, r] = who.at;
      for (let k = 0; k < mind.ply % PLIES.length; k++) if (PLIES[k][0] === m) [, f, r] = PLIES[k];
      let [x, z, y, lean] = [fileX(f), rankZ(r), 0.14, 0];
      if (playing === m) {
        const [, tf, tr] = PLIES[mind.ply % PLIES.length];
        const k = smoothstep(0, 1, mind.go);
        x = lerp(x, fileX(tf), k);
        z = lerp(z, rankZ(tr), k);
        // A knight jumps over the others, the rest are dragged with a little lift.
        y += Math.sin(Math.PI * k) * (who.man === 'knight' ? 1.6 : 0.22);
        lean = Math.sin(mind.go * 6.283) * 0.05;
      }
      const slot = who.man === 'bishop' ? 0 : who.man === 'knight' ? 1 : 2;
      puppet.put(slot, 0, x, y, z, lean, who.white ? 0.9 : -2.2, 0, 1, tone(who.white ? WOODEN : SLATE));
      snowed(now, puppet, 9, [[x, y - 0.14 + TOPS[who.man], z, 0.27]], m);
    }
    const dusk = smoothstep(0.3, 0.7, now.dark);
    if (dusk > 0) {
      for (let k = 0; k < 2; k++) {
        const [x, z] = KING_SPOTS[k];
        const breath = 0.86 + 0.14 * Math.sin(now.time * 1.1 + k * 3);
        puppet.put(3, k, x, 0.14, z, 0, k ? -2.2 : 0.9, 0, 1, tone(0xffb54d, dusk * breath * 1.5));
        const way = toCarFrom(now, x, z);
        puppet.put(4, k, x + Math.sin(way) * 0.6, 1.55, z + Math.cos(way) * 0.6, 0, way, 0, [1, 1.4, 1], tone(0xffffff, dusk * breath));
      }
    }
    snowed(now, puppet, 9, CHESS_SNOW, MOVERS.length);
    perched(now, puppet, mind, 5, 6, 0, -0.22, 2.08, 4.2, 17);
    // The clock ticks for whoever is to move.
    const white = mind.ply % 2 === 0;
    for (let k = 0; k < 2; k++) {
      const [lx, lz] = [k ? 0.52 : -0.52, 0.39];
      const [cos, sin] = [Math.cos(-1.2), Math.sin(-1.2)];
      const ticking = (k === 0) === white;
      mind[`h${k}`] ??= k * 2;
      if (ticking) mind[`h${k}`] += now.dt;
      puppet.put(7, k, 6.0 + cos * lx + sin * lz, 0.57, -0.9 - sin * lx + cos * lz, 0, -1.2, -Math.floor(mind[`h${k}`]) * 0.2094);
      puppet.put(8, k, 6.0 + cos * lx * 0.8, ticking ? 1.13 : 1.05, -0.9 - sin * lx * 0.8, 0, -1.2);
    }
  },
};

// ---------------------------------------------------------------- the rusty robot

const TEAL = 0x4e9c94;
const TEAL_DARK = 0x39776f;
const RUSTY = 0xa5572f;
const RUSTY_DARK = 0x74391f;
const STEEL = 0x808a8a;
const IRON = 0x4a5152;
const BRASS = 0xd0a447;

/** A rounded drum: a turned body with soft ends. */
const drum = (r: number, h: number, color: number, sides = 10) => turned([[0, 0], [r * 0.8, 0], [r, h * 0.12], [r, h * 0.88], [r * 0.8, h], [0, h]], sides, color);

/** A tube from a to b with a ball joint at its end. */
function limb(a: P3, b: P3, r: number, color: number, joint = RUSTY): BufferGeometry[] {
  return [bar(a, b, r, color), ball(r * 1.3, b[0], b[1], b[2], joint)];
}

/** A bar without ends, of so many sides: for thin things whose ends are hidden. */
function rod(a: P3, b: P3, r: number, color: number, sides = 4): BufferGeometry {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(dx, dy, dz);
  return paint(new CylinderGeometry(r, r, l, sides, 1, true).rotateX(Math.acos(dy / l)).rotateY(Math.atan2(dx, dz)).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color);
}

/** A round band around a limb, part of the way from a to b. */
function band(a: P3, b: P3, t: number, r: number, color: number): BufferGeometry {
  const at = (k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  return bar(at(t - 0.07), at(t + 0.07), r, color);
}

/** Rivets along a line. */
const rivets = (from: P3, to: P3, n: number, r = 0.045) => Array.from({ length: n }, (_, i) => ball(r, lerp(from[0], to[0], i / (n - 1)), lerp(from[1], to[1], i / (n - 1)), lerp(from[2], to[2], i / (n - 1)), IRON, 1, 1, 0.7, 0));

/** Where the head turns, and where the arm with the flower bends. */
const NECK: P3 = [0, 2.86, -0.3];
const ELBOW: P3 = [-1.42, 1.42, 0.15];

function robotParts(): Part[] {
  const body: BufferGeometry[] = [
    // The seat of the pants and the belly, leaning back against the stump.
    moved(drum(0.82, 0.62, IRON), 0, 0.12, -0.2),
    moved(drum(0.62, 0.3, STEEL), 0, 0.7, -0.25, 0, -0.08),
    moved(turned([[0, 0], [0.7, 0], [0.92, 0.22], [1.0, 1.1], [0.95, 1.55], [0.72, 1.8], [0, 1.82]], 12, TEAL).scale(1.08, 1, 0.82), 0, 0.92, -0.26, 0, -0.1),
    moved(turned([[0.99, 0.2], [1.03, 0.3], [1.0, 0.4]], 12, RUSTY_DARK).scale(1.08, 1, 0.82), 0, 0.92, -0.26, 0, -0.1),
    // Chest hatch with a dial and three buttons.
    moved(cut([[-0.55, -0.42], [0.55, -0.42], [0.55, 0.36], [0.4, 0.5], [-0.4, 0.5], [-0.55, 0.36]], 0.1, TEAL_DARK), 0, 1.9, 0.52, 0, -0.04),
    ...rivets([-0.47, 2.31, 0.57], [0.47, 2.31, 0.57], 5),
    ...rivets([-0.47, 1.54, 0.6], [0.47, 1.54, 0.6], 5),
    moved(disc(0.23, 12, BRASS, 0.08), -0.2, 2.03, 0.58),
    moved(disc(0.18, 12, 0xf2ecd8, 0.04), -0.2, 2.03, 0.62),
    moved(box(0.025, 0.17, 0.02, 0, 0.06, 0, 0xb83a28), -0.2, 2.03, 0.65, 0, 0, -0.7),
    ...[[0.25, 2.14, 0xc8402b], [0.25, 1.95, 0xe8b830], [0.25, 1.76, 0x5a9a4a]].map(([x, y, c]) => ball(0.075, x, y, 0.59, c, 1, 1, 0.6)),
    ...[-0.3, -0.18, -0.06].map((x) => box(0.05, 0.26, 0.04, x, 1.69, 0.58, IRON)),
    // Rust has eaten through the paint in places.
    moved(cut([[-0.2, -0.14], [0.12, -0.2], [0.24, 0.02], [0.06, 0.2], [-0.14, 0.1]], 0.05, RUSTY), 0.72, 1.45, 0.44, 0.55),
    moved(cut([[-0.14, -0.1], [0.14, -0.06], [0.05, 0.16], [-0.1, 0.1]], 0.05, RUSTY), -0.66, 2.32, 0.4, -0.6),
    // Neck: rings like a bellows.
    ...[0, 1, 2].map((i) => cyl(0.3 - i * 0.02, 0.26 - i * 0.02, 0.13, 0, 2.66 + i * 0.1, -0.3, i % 2 ? IRON : STEEL, 10)),
    // Shoulders.
    ...[1.18, -1.18].flatMap((x) => [ball(0.4, x, 2.35, -0.3, RUSTY, 1, 1, 1, 1), moved(ring(0.28, 0.06, 0, 0, 0, STEEL), x * 1.1, 2.35, -0.3, Math.PI / 2)]),
  ];
  // Legs stretched out in the grass, soles towards the road.
  for (const s of [1, -1]) {
    const hip: P3 = [s * 0.55, 0.45, 0.1];
    const knee: P3 = [s * 0.88, s > 0 ? 1.06 : 0.55, 1.1];
    const heel: P3 = [s * 1.02, 0.36, 2.15];
    body.push(...limb(hip, knee, 0.24, TEAL), ...limb(knee, heel, 0.22, TEAL, IRON), band(hip, knee, 0.55, 0.3, RUSTY), band(knee, heel, 0.6, 0.27, BRASS));
    body.push(
      moved(cut([[-0.34, -0.34], [0.34, -0.34], [0.4, 0.2], [0.24, 0.55], [-0.24, 0.55], [-0.4, 0.2]], 0.42, TEAL_DARK), heel[0], 0.46, 2.36, s * 0.16, -0.14),
      moved(cut([[-0.3, -0.3], [0.3, -0.3], [0.35, 0.18], [0.2, 0.48], [-0.2, 0.48], [-0.35, 0.18]], 0.08, IRON), heel[0] + s * 0.035, 0.46, 2.59, s * 0.16, -0.14),
      ...[[-0.2, 0.3], [0.2, 0.3], [0, 0.7], [-0.16, 0.86], [0.16, 0.86]].map(([x, y]) => ball(0.05, heel[0] + x + s * 0.06, y * 0.9, 2.64 - y * 0.13, RUSTY, 1, 1, 0.6, 0)),
    );
  }
  // The resting arm: over the raised knee, the fingers hanging.
  const shoulder: P3 = [1.3, 2.3, -0.28];
  const elbow: P3 = [1.62, 1.3, 0.25];
  const wrist: P3 = [1.0, 1.38, 1.14];
  body.push(...limb(shoulder, elbow, 0.19, STEEL), ...limb(elbow, wrist, 0.17, TEAL), band(elbow, wrist, 0.5, 0.23, RUSTY));
  body.push(moved(box(0.44, 0.16, 0.34, 0, 0, 0, RUSTY), 0.92, 1.42, 1.22, -0.5, 0.2));
  for (const [i, x] of [0.74, 0.92, 1.1].entries()) body.push(...limb([x, 1.38, 1.36], [x - 0.06, 1.08 - i * 0.03, 1.5], 0.06, STEEL, IRON), ball(0.07, x - 0.06, 1.0 - i * 0.03, 1.49, RUSTY, 1, 1.3, 1, 0));
  // Its other upper arm; the forearm lives.
  body.push(...limb([-1.3, 2.3, -0.28], ELBOW, 0.19, STEEL), band([-1.3, 2.3, -0.28], ELBOW, 0.45, 0.26, TEAL));
  // What has fallen off over the years: a cog, a spring, bolts, an oil can.
  const cog = (x: number, z: number, r: number) => [
    moved(disc(r, 10, STEEL, 0.1), x, 0.1, z, 0, -Math.PI / 2 + 0.16),
    ...Array.from({ length: 8 }, (_, i) => box(r * 0.3, 0.1, r * 0.3, x + Math.sin(i * 0.785) * r * 1.08, 0.1, z + Math.cos(i * 0.785) * r * 1.08, STEEL)),
    moved(disc(r * 0.3, 8, IRON, 0.05), x, 0.17, z, 0, -Math.PI / 2 + 0.16),
  ];
  body.push(
    ...cog(-2.0, 1.6, 0.36),
    ...cog(2.15, 0.9, 0.22),
    ...[0, 1, 2, 3, 4].map((i) => moved(ring(0.15, 0.028, 0, 0, 0, IRON), 0.15 + i * 0.07, 0.17, 2.15, 1.57 + i * 0.05, 0, 0.1)),
    cyl(0.18, 0.2, 0.3, -1.9, 0, 0.6, 0xb8452f, 10),
    cone(0.18, 0.16, -1.9, 0.3, 0.6, 0xb8452f, 10),
    bar([-1.9, 0.42, 0.6], [-1.5, 0.66, 0.85], 0.025, BRASS),
    ring(0.12, 0.025, -2.1, 0.24, 0.6, IRON),
  );

  // An old stump behind its back.
  const stump: BufferGeometry[] = [
    moved(turned([[0, 0], [1.25, 0], [0.98, 0.5], [0.86, 1.3], [0.88, 2.0], [0.8, 2.0], [0, 2.0]], 11, 0x6f553d), 0, 0, -1.85),
    moved(turned([[0, 2.0], [0.8, 2.0]], 11, 0xd2ae7c).rotateX(0), 0, 0.02, -1.85),
    ...[0.24, 0.46, 0.66].map((r) => moved(ring(r, 0.018, 0, 0, 0, 0xa98255), 0, 2.03, -1.85, 0, Math.PI / 2)),
    // Splinters left where it broke.
    ...[[-0.62, -2.3, 0.7], [-0.25, -2.55, 1.0], [0.3, -2.5, 0.55]].map(([x, z, h]) => moved(cone(0.2, h, 0, 0, 0, 0x8a6b4a, 4), x, 1.95, z)),
    ...[0.5, 1.8, 3.0, 4.1, 5.4].map((a) => moved(taper(0, 0.3, [0.24, 0.95, 0], [0.08, 0.25, 0], 0x6f553d), Math.sin(a) * 0.75, 0, -1.85 + Math.cos(a) * 0.75, a)),
    ...[[0.93, 1.1, -1.75], [1.0, 0.82, -1.95]].map(([x, y, z], i) => ball(0.22 - i * 0.04, x, y, z, 0xd8a860, 1, 0.35, 1)),
  ];
  const green: BufferGeometry[] = [
    blob(0.5, -0.7, 1.95, -2.2, 0.55, 0xe0e8c0),
    blob(0.45, 0.95, 0.3, -2.5, 0.7, 0xd0dcb0),
    blob(0.32, -1.25, 0.2, -1.3, 0.7, 0xf0f0d8),
    blob(0.26, 0.3, 2.68, -0.62, 0.45, 0xc8d8a0, 0),
    blob(0.2, -1.05, 2.72, -0.42, 0.45, 0xc8d8a0, 0),
    // Grass has found its way up through the feet.
    ...[[1.0, 2.1], [-1.05, 2.15], [1.45, 2.4], [-1.5, 2.25], [0.7, 2.6], [-0.75, 1.6], [1.6, 1.4], [-1.7, -0.4], [2.0, -1.1], [0.1, 1.3]].flatMap(([x, z], i) => tuft(x, z, 0.55 + (i % 3) * 0.12, i)),
    ...Array.from({ length: 5 }, (_, i) => blob(0.11, 1.3 + i * 0.03, 0.4 + i * 0.22, 2.3 - i * 0.22, 0.6, 0xd8e8b8, 0)),
  ];
  // A nest on the shoulder.
  const nest: BufferGeometry[] = [
    ...Array.from({ length: 16 }, (_, i) => moved(box(0.34, 0.045, 0.05, 0, 0, 0, i % 2 ? 0x8a6a40 : 0xb08c54), 1.18 + Math.sin(i * 0.8) * 0.22, 2.74 + (i % 3) * 0.05, -0.3 + Math.cos(i * 0.8) * 0.22, i * 0.8 + 0.25, 0, ((i % 5) - 2) * 0.09)),
    cyl(0.2, 0.26, 0.08, 1.18, 2.7, -0.3, 0x77592f, 9),
    ...[[1.12, -0.26], [1.27, -0.33], [1.14, -0.4]].map(([x, z]) => ball(0.075, x, 2.83, z, 0xcfe4e4, 1, 1.25, 1)),
  ];
  return [part('robot', 'plain', [...body, ...stump, ...nest]), part('robot', 'bush', green)];
}

/** The head, turning about its neck (the origin). */
function robotHead(): BufferGeometry {
  return merge([
    moved(turned([[0, 0], [0.5, 0], [0.74, 0.14], [0.78, 0.66], [0.68, 0.94], [0.4, 1.1], [0, 1.14]], 12, TEAL).scale(1.04, 1, 0.86), 0, 0.04, 0),
    moved(turned([[0.76, 0.1], [0.82, 0.18], [0.78, 0.26]], 12, RUSTY).scale(1.04, 1, 0.86), 0, 0.04, 0),
    // Face plate, dark round eyes in brass rims, a grille of a smile.
    ...[0.3, -0.3].flatMap((x) => [moved(disc(0.27, 14, BRASS, 0.14), x, 0.66, 0.64, x * 0.4), moved(disc(0.19, 14, 0x23302f, 0.06), x, 0.66, 0.72, x * 0.4), moved(box(0.4, 0.07, 0.1, 0, 0, 0, TEAL_DARK), x, 0.97, 0.66, x * 0.4, 0, -x * 0.5)]),
    ...[-0.24, -0.12, 0, 0.12, 0.24].map((x) => box(0.055, 0.13 - Math.abs(x) * 0.12, 0.06, x, 0.28 + x * x * 0.9, 0.685 - x * x * 0.5, IRON)),
    // Ears like radio knobs, and one bent antenna with a red ball.
    ...[1, -1].flatMap((s) => [moved(drum(0.22, 0.18, RUSTY), s * 0.78, 0.6, 0, 0, 0, -s * Math.PI / 2), moved(drum(0.11, 0.1, BRASS), s * 0.94, 0.6, 0, 0, 0, -s * Math.PI / 2)]),
    bar([0.2, 1.1, -0.1], [0.28, 1.42, -0.1], 0.03, IRON),
    bar([0.28, 1.42, -0.1], [0.48, 1.56, -0.1], 0.03, IRON),
    ball(0.1, 0.52, 1.58, -0.1, 0xc8402b),
    ...rivets([-0.5, 1.02, 0.45], [0.5, 1.02, 0.45], 4, 0.038),
  ]);
}

/** The forearm with the flower, from the elbow (the origin). */
function flowerArm(): BufferGeometry {
  const wrist: P3 = [0.62, 0.22, 0.8];
  return merge([
    ...limb([0, 0, 0], wrist, 0.17, TEAL),
    band([0, 0, 0], wrist, 0.55, 0.23, RUSTY),
    moved(box(0.3, 0.26, 0.26, 0, 0, 0, RUSTY), 0.68, 0.27, 0.9, 0.6),
    // Fingers closed around the stalk.
    ...[0.18, 0.28, 0.38].map((y) => moved(ring(0.085, 0.04, 0, 0, 0, STEEL), 0.73, y, 1.02, 0, Math.PI / 2)),
    bar([0.73, -0.02, 1.02], [0.74, 1.02, 1.06], 0.028, 0x4f8a3a),
    moved(cut([[0, 0], [0.18, 0.06], [0.34, 0.2], [0.14, 0.17]], 0.02, 0x5e9a40), 0.74, 0.55, 1.05),
    // A big daisy, a little turned up.
    ...Array.from({ length: 9 }, (_, i) => moved(cut([[0, -0.05], [0.24, -0.1], [0.34, 0], [0.24, 0.1], [0, 0.05]], 0.03, i % 2 ? 0xfdf6ee : 0xf4e6e0).rotateZ((i / 9) * 6.283), 0.74, 1.08, 1.08, 0, -0.5)),
    ball(0.11, 0.74, 1.11, 1.11, 0xf2b81c, 1, 0.9, 0.8),
  ]);
}

const EYE: P3[] = [[0.31, 0.66, 0.775], [-0.31, 0.66, 0.775]];

/** On the stump, the free shoulder, the knee and the toes. */
const ROBOT_SNOW: Lie[] = [[0, 2.04, -2.1, 0.68], [-1.18, 2.72, -0.3, 0.34], [0.9, 1.3, 1.1, 0.26], [1.04, 0.95, 2.36, 0.3], [-1.04, 0.95, 2.36, 0.3], [-0.5, 2.72, -0.5, 0.3]];

const robot: LiveDesign = {
  parts: () => [
    { geometry: robotHead(), look: 'plain' },
    { geometry: flowerArm(), look: 'plain' },
    { geometry: merge([disc(0.165, 14, 0xffffff, 0.04), moved(disc(0.07, 10, 0xfff6d8, 0.02), 0.04, 0.04, 0.035)]), look: 'glow', count: 2 },
    { geometry: shine(0.42, [0.14, 0.2, 0.17]), look: 'beam', count: 2 },
    { geometry: bird(0x4c6f9a, 0xe0894a), look: 'plain' },
    // The beak of the chick, opening and shutting.
    { geometry: merge([ball(0.07, 0, 0.02, 0, 0xe8c858), moved(cone(0.03, 0.08, 0, 0, 0, 0xe09028, 4), 0, 0.05, 0.04, 0, 0.5)]), look: 'plain' },
    { geometry: lump(), look: 'plain', count: 6 },
  ],
  move: (now, puppet, mind) => {
    snowed(now, puppet, 6, ROBOT_SNOW);
    const awake = now.near < 24;
    if (awake !== !!mind.awake) {
      mind.awake = awake ? 1 : 0;
      if (now.near < 60) puppet.say('servo', awake ? 0.9 : 0.6);
    }
    // It wakes quickly and looks after the car for a while before the head sinks.
    mind.stay = awake ? 3.5 : Math.max(0, (mind.stay ?? 0) - now.dt);
    const up = mind.stay > 0 ? 1 : 0;
    mind.lift = ease(mind.lift ?? 0, up, up ? 2.4 : 0.9, now.dt);
    mind.eyes = ease(mind.eyes ?? 0, up, up ? 3.5 : 1.6, now.dt);
    const toCar = Math.atan2(now.carX - NECK[0], now.carZ - NECK[2]);
    mind.yaw = ease(mind.yaw ?? 0, up ? clamp(toCar, -1.25, 1.25) : 0, 1.8, now.dt);
    const breath = Math.sin(now.time * 0.9);
    const lift = mind.lift;
    const pitch = lerp(0.5 + breath * 0.02, clamp(Math.atan2(2.4, Math.max(now.near, 4)), 0.08, 0.42), lift);
    const roll = lift * (0.17 + Math.sin(now.time * 0.6) * 0.07) * smoothstep(20, 9, now.near);
    const yaw = mind.yaw;
    puppet.put(0, 0, NECK[0], NECK[1], NECK[2], pitch, yaw, roll);
    // The arm comes forward and up, offering the flower.
    const offer = ease(mind.offer ?? 0, now.near < 17 ? 1 : 0, 1.6, now.dt);
    mind.offer = offer;
    puppet.put(1, 0, ELBOW[0], ELBOW[1], ELBOW[2], -offer * 0.32 + breath * 0.015, offer * 0.06, 0, 1 + offer * 0.04);
    if (mind.eyes > 0.02) {
      const blink = (now.time + 1.3) % 4.6 < 0.16 ? 0.12 : 1;
      for (let k = 0; k < 2; k++) {
        V.fromArray(EYE[k]).applyEuler(E.set(pitch, yaw, roll));
        const [x, y, z] = [NECK[0] + V.x, NECK[1] + V.y, NECK[2] + V.z];
        puppet.put(2, k, x, y, z, pitch, yaw + (k ? -0.12 : 0.12), roll, [1, blink, 1], tone(0x9ff6e0, mind.eyes * (1.1 + now.dark * 0.3)));
        if (now.dark > 0.25) puppet.put(3, k, x, y, z, pitch, yaw, 0, 1, tone(0xffffff, mind.eyes * now.dark));
      }
    }
    if (now.rain < 0.4 && now.winter < 0.5 && now.dark < 0.55) {
      const chick = Math.max(0, Math.sin(now.time * 3.1)) * (Math.sin(now.time * 0.43) > 0.2 ? 0.07 : 0);
      puppet.put(5, 0, 1.3, 2.82 + chick, -0.22, 0, 0.6 + Math.sin(now.time * 0.8) * 0.4);
      puppet.put(4, 0, 0.92, 2.82, -0.22, Math.max(0, Math.sin(now.time * 1.3) - 0.8) * 2, 1.4 + Math.sin(now.time * 0.5) * 0.5, 0, 1.05);
    }
  },
};

// ---------------------------------------------------------------- cinema under the open sky

/** The screen: half its width, its foot and its top, and the plane it stands in. */
const HALF = 4.5;
const FOOT = 2.2;
const TOP = 7.2;
const SCREEN = -7;
const FACE = SCREEN + 0.1;
/** Where the projector stands. */
const BOOTH: P3 = [-6.2, 2.05, 3.4];
const PLANK = 0x7a5a3e;
const PLANK_DARK = 0x5c432f;
const CANVAS = 0xeeebe0;

/** The torn corner of the screen. */
const TEAR: P2[] = [[HALF, TOP - 1.35], [HALF - 0.6, TOP - 1.05], [HALF - 0.48, TOP - 0.55], [HALF - 1.0, TOP - 0.42], [HALF - 1.5, TOP]];

function driveInParts(): Part[] {
  const wood: BufferGeometry[] = [];
  for (const x of [-4.75, -1.6, 1.6, 4.75]) {
    wood.push(box(0.3, 7.6, 0.3, x, 3.6, SCREEN - 0.3, PLANK_DARK), bar([x, 4.8, SCREEN - 0.4], [x, 0, SCREEN - 2.3], 0.11, PLANK));
    wood.push(box(0.55, 0.25, 0.55, x, 0.1, SCREEN - 0.3, 0x8d8a80));
  }
  for (const y of [1.5, 2.05, 4.7, 7.38]) wood.push(box(9.9, 0.22, 0.26, 0, y, SCREEN - 0.2, y > 7 ? PLANK_DARK : PLANK));
  for (const [a, b] of [[-4.75, -1.6], [1.6, 4.75]]) wood.push(bar([a, 0.2, SCREEN - 0.45], [b, 1.9, SCREEN - 0.45], 0.07, PLANK), bar([b, 0.2, SCREEN - 0.45], [a, 1.9, SCREEN - 0.45], 0.07, PLANK));
  // A wooden surround that hides the edge of the film.
  for (const s of [1, -1]) wood.push(box(0.32, TOP - FOOT + (s > 0 ? -1.3 : 0.2), 0.22, s * (HALF + 0.14), (FOOT + TOP) / 2 - (s > 0 ? 0.75 : 0), SCREEN + 0.16, 0x8a6a48));
  wood.push(box(9.5, 0.3, 0.3, 0, FOOT - 0.14, SCREEN + 0.16, 0x8a6a48), box(7.9, 0.24, 0.22, -0.82, TOP + 0.1, SCREEN + 0.12, 0x8a6a48));
  // The canvas with its torn top corner and the flap that hangs.
  const canvas = [
    moved(cut([[-HALF, FOOT], [HALF, FOOT], ...TEAR, [-HALF, TOP]], 0.08, CANVAS), 0, 0, SCREEN),
    moved(cut([[0, 0], [1.0, 0.1], [0.45, -0.45], [0.55, -1.2]], 0.04, 0xcfc9b8), HALF - 0.66, TOP - 1.02, SCREEN + 0.16, 0, 0.16),
  ];
  // The booth of the projector: a little hut on legs with a lantern.
  const [bx, by, bz] = BOOTH;
  const way = Math.atan2(-bx, FACE - bz);
  const at = (g: BufferGeometry) => moved(g, bx, 0, bz, way);
  const booth = [
    ...[[-0.6, -0.55], [0.6, -0.55], [-0.6, 0.55], [0.6, 0.55]].map(([x, z]) => box(0.14, 1.2, 0.14, x, 0.6, z, PLANK_DARK)),
    box(1.5, 0.12, 1.4, 0, 1.22, 0, PLANK),
    box(1.4, 1.1, 1.3, 0, 1.83, 0, 0x6f8f8a),
    ...[-0.46, -0.15, 0.15, 0.46].map((x) => box(0.025, 1.1, 1.33, x, 1.83, 0, 0x5c7a76)),
    // The window of the projector, its lens, and two reels beside the door.
    box(0.52, 0.42, 0.06, 0, by, 0.66, 0x23282a),
    moved(turned([[0, 0], [0.14, 0], [0.12, 0.34], [0.17, 0.38], [0, 0.38]], 10, IRON), 0, by, 0.66, 0, Math.PI / 2),
    ...[[-0.78, 1.85, 0.25], [-0.8, 1.7, -0.35]].flatMap(([x, y, z]) => [moved(disc(0.3, 12, STEEL, 0.05), x, y, z, Math.PI / 2), moved(disc(0.09, 8, IRON, 0.08), x, y, z, Math.PI / 2), ...[0, 2.1, 4.2].map((a) => moved(disc(0.07, 6, 0x2c3232, 0.07), x, y + Math.sin(a) * 0.19, z + Math.cos(a) * 0.19, Math.PI / 2))]),
    // Steps up to it.
    ...[0, 1, 2].map((i) => box(0.5, 0.09, 0.25, 0.95, 0.25 + i * 0.38, -0.9 + i * 0.25, PLANK)),
    bar([0.85, 1.2, 0.72], [0.85, 2.2, 0.72], 0.025, IRON),
    bar([0.85, 2.2, 0.72], [0.62, 2.2, 0.72], 0.02, IRON),
  ].map(at);
  const roof = [1, -1].map((s) => at(moved(box(1.7, 0.1, 0.95, 0, 0, 0, s > 0 ? 0xffffff : 0xd8d8d8), 0, 2.55, s * 0.36, 0, s * 0.28)));
  // Two rows of posts with speakers, one speaker dropped on its wire.
  const posts: BufferGeometry[] = [];
  for (const [row, z] of [-2.6, 0.8].entries()) {
    for (const [i, x] of [-3.9, -1.3, 1.3, 3.9].entries()) {
      const off = row === 1 && i === 2;
      const lean = ((i * 3 + row) % 5 - 2) * 0.05;
      const post = [
        cyl(0.055, 0.07, 1.15, 0, 0, 0, STEEL, 7),
        box(0.46, 0.07, 0.09, 0, 1.15, 0, IRON),
        ...[0.22, -0.22].flatMap((s) =>
          off && s > 0
            ? [bar([0.22, 1.15, 0], [0.34, 0.3, 0.14], 0.012, 0x222222), box(0.24, 0.16, 0.3, 0.38, 0.1, 0.2, 0xb8452f)]
            : [box(0.24, 0.32, 0.16, s, 0.98, 0.02, row ? 0x4e8c92 : 0xc0663a), ...[0.92, 0.98, 1.04].map((y) => box(0.17, 0.022, 0.02, s, y, 0.11, 0x2a2420)), box(0.1, 0.05, 0.1, s, 1.17, 0, BRASS)],
        ),
      ];
      posts.push(...post.map((g) => moved(g, x, 0, z + lean * 2, 0, 0, lean)));
    }
  }
  // Somebody came to the cinema once and never left.
  const old = [
    cut([[-1.75, 0.35], [1.75, 0.35], [1.8, 0.8], [1.6, 1.02], [0.85, 1.1], [0.35, 1.72], [-0.75, 1.74], [-1.2, 1.12], [-1.72, 1.0]], 1.5, 0x6f9a96),
    ...[0.76, -0.76].flatMap((z) => [
      moved(cut([[-0.7, 1.16], [-0.42, 1.58], [-0.14, 1.6], [-0.14, 1.16]], 0.02, 0x27353a), 0, 0, z),
      moved(cut([[0.0, 1.16], [0.0, 1.6], [0.3, 1.58], [0.66, 1.16]], 0.02, 0x27353a), 0, 0, z),
      ...[1.15, -1.15].flatMap((x) => [moved(disc(0.36, 12, 0x2a2c2c, 0.22), x, 0.32, z), moved(disc(0.17, 10, 0xc8ccc4, 0.04), x, 0.32, z * 1.16)]),
      moved(cut([[-0.55, 0], [0.55, 0], [0.4, 0.34], [0, 0.46], [-0.4, 0.34]], 0.1, 0x5d8580), -1.15, 0.42, z * 1.04),
      moved(cut([[-0.55, 0], [0.55, 0], [0.4, 0.34], [0, 0.46], [-0.4, 0.34]], 0.1, 0x5d8580), 1.15, 0.42, z * 1.04),
      moved(cut([[-0.24, -0.11], [0.2, -0.13], [0.26, 0.07], [-0.08, 0.14]], 0.03, RUSTY), -0.5, 0.75, z * 1.015),
    ]),
    ...[0.48, -0.48].map((z) => ball(0.13, 1.79, 0.82, z, 0xe8e2c4, 0.6, 1, 1)),
    box(0.1, 0.14, 1.6, 1.82, 0.45, 0, 0xc4c8c0),
    box(0.1, 0.14, 1.6, -1.77, 0.45, 0, 0xc4c8c0),
  ].map((g) => moved(g, 6.5, -0.12, -2.2, -2.0, 0, 0.04));
  const green = [
    blob(0.8, 7.2, 0.4, -3.1, 0.8, 0xf0f0f0), blob(0.55, 6.9, 0.3, -1.2, 0.7, 0xd8d8d8), blob(0.4, 5.6, 0.25, -3.3, 0.7, 0xe4e4e4),
    blob(0.32, 6.4, 1.6, -2.3, 0.45, 0xc8d8a0, 0),
    blob(0.7, -5.4, 0.35, -6.6, 0.8, 0xe0e0e0), blob(0.55, 5.5, 0.3, -7.3, 0.8, 0xf4f4f4),
    ...[[6, -0.7], [5.3, -2.4], [-4.9, -6.4], [4.4, -6.5], [-3.9, 1.1], [1.6, -2.5], [-6.9, 2.7], [-5.3, 4.2], [7.4, -2]].flatMap(([x, z], i) => tuft(x, z, 0.5, i)),
  ];
  return [part('driveIn', 'plain', [...wood, ...canvas, ...booth, ...posts, ...old]), part('driveIn', 'roof', roof), part('driveIn', 'bush', green)];
}

/** The tones of the old film, warm black and white. */
const PAPER = 0xd9c9a6;
const HAZE = 0xa8987a;
const MID = 0x716452;
const INKY = 0x2a221c;
const PALE = 0xfff4da;

/** Height of the ground in the film above the foot of the screen. u = metres from the middle. */
const near = (u: number) => 1.05 + Math.sin(u * 0.95 + 0.4) * 0.36 + Math.sin(u * 2.1) * 0.09;
const RIVER: P2 = [0.5, 1.9];

/** A band of hills that fills the screen from the foot up to a line. */
function hills(from: number, to: number, line: (u: number) => number, steps: number): BufferGeometry {
  const top: P2[] = Array.from({ length: steps + 1 }, (_, i) => {
    const u = lerp(from, to, i / steps);
    return [u, FOOT + line(u)];
  });
  return cut([[from, FOOT + 0.02], [to, FOOT + 0.02], ...top.reverse()], 0.005, 0xffffff);
}

/** A rally car cut out of paper, looking towards +X, its wheels on y = 0. */
const paperCar = () =>
  merge([
    cut([[-0.66, 0.16], [0.68, 0.16], [0.72, 0.38], [0.36, 0.44], [0.08, 0.7], [-0.38, 0.7], [-0.52, 0.46], [-0.7, 0.44]], 0.01, 0xffffff),
    // Spoiler, lamp, and two heads in the window.
    cut([[-0.8, 0.64], [-0.52, 0.66], [-0.5, 0.58], [-0.64, 0.56], [-0.6, 0.44], [-0.72, 0.44]], 0.01, 0xffffff),
    moved(disc(0.07, 8, 0xffffff, 0.01), 0.7, 0.33, 0.006),
    moved(cut([[-0.3, 0.45], [0.03, 0.45], [0.01, 0.6], [-0.08, 0.63], [-0.3, 0.63]], 0.005, 0x000000), 0, 0, 0.01),
  ]);

/** Where the cow stands in the film. */
const COW = -2.15;

/** Forty seconds of film, again and again. */
const FILM = 40;

/** Draws the frame of the film at time t. All coordinates on the screen; each layer a little before the last. */
function film(puppet: Puppet, t: number, bright: number) {
  const fade = smoothstep(0, 1.6, t) * smoothstep(FILM, FILM - 1.6, t);
  const paint1 = (hex: number) => tone(hex, bright * (0.25 + 0.75 * fade));
  const layer = (n: number) => FACE + n * 0.06;
  let dot = 0;
  let flag = 0;
  const circle = (x: number, y: number, n: number, r: number, hex: number, sy = 1) => puppet.put(4, dot++, x, FOOT + y, layer(n), 0, 0, 0, [r, r * sy, 1], paint1(hex));
  const wedge = (x: number, y: number, n: number, w: number, h: number, turn: number, hex: number) => puppet.put(5, flag++, x, FOOT + y, layer(n), 0, 0, turn, [w, h, 1], paint1(hex));
  puppet.put(0, 0, 0, 0, layer(0), 0, 0, 0, 1, paint1(PAPER));
  // Sky: the moon rises and sets, stars turn slowly, clouds drift.
  const moon = t / FILM;
  const [mx, my] = [lerp(-3.4, 3.4, moon), 2.9 + Math.sin(moon * Math.PI) * 1.25];
  circle(mx, my, 1, 0.42, PALE);
  circle(mx + 0.18, my + 0.1, 2, 0.34, PAPER);
  for (let i = 0; i < 6; i++) {
    const [x, y] = [-3.9 + i * 1.55, 3.55 + ((i * 7) % 5) * 0.24];
    const s = 0.09 + 0.03 * Math.sin(t * 2 + i * 2.2);
    wedge(x, y, 1, s, s, t * 0.4 + i, PALE);
    wedge(x, y, 1, s, s, t * 0.4 + i + Math.PI, PALE);
  }
  for (let i = 0; i < 2; i++) {
    const x = ((t * 0.16 + i * 4.3) % 7.6) - 3.8;
    const k = smoothstep(3.8, 2.9, Math.abs(x));
    for (const [dx, dy, r] of [[-0.3, 0, 0.22], [0, 0.12, 0.32], [0.34, 0, 0.24]]) circle(x + dx, 3.0 + i * 0.75 + dy, 2, r * k, PALE, 0.75);
  }
  puppet.put(1, 0, 0, 0, FACE, 0, 0, 0, 1, paint1(HAZE));
  // Water in the gorge.
  for (let i = 0; i < 4; i++) wedge(RIVER[0] + 0.25 + i * 0.32 + Math.sin(t * 2 + i * 1.7) * 0.06, 0.12 + (i % 2) * 0.11, 6, 0.16, 0.07, Math.PI / 2, PAPER);
  // Trees on the far hill sway.
  for (const [i, u] of [-3.9, -3.3, -1.0, 3.1, 3.8].entries()) puppet.put(2, i, u, FOOT + near(u) - 0.06, layer(4), 0, 0, Math.sin(t * 1.3 + i) * 0.05, 1.2 + (i % 3) * 0.22, paint1(MID));
  // The car: in from the left, up the ramp, over the river, to the flags.
  const [a, b] = [RIVER[0] - 0.35, RIVER[1] + 0.45];
  let u: number;
  let y: number;
  let turn: number;
  if (t < 14) u = lerp(-4.0, a, t / 14);
  else if (t < 17) u = lerp(a, b, (t - 14) / 3);
  else u = lerp(b, 3.55, smoothstep(17, 25, t));
  const slope = (at: number) => Math.atan((near(at + 0.2) - near(at - 0.2)) / 0.4);
  if (t >= 14 && t < 17) {
    const k = (t - 14) / 3;
    y = lerp(near(a), near(b), k) + Math.sin(k * Math.PI) * 1.5;
    turn = lerp(0.5, -0.42, k);
  } else {
    const bumps = Math.abs(Math.sin(t * 6)) * 0.035 * (t < 25 ? 1 : 0);
    y = near(u) + bumps;
    turn = slope(u) + (t > 13.2 && t < 14 ? (t - 13.2) * 0.4 : 0);
    // It bounces after landing.
    if (t >= 17 && t < 19) y += Math.abs(Math.sin((t - 17) * 6)) * 0.22 * (19 - t);
  }
  const hop = t > 28 && t < 33 ? Math.abs(Math.sin((t - 28) * 3.2)) * 0.25 : 0;
  // The hero is drawn large.
  const gone = smoothstep(0.2, 1.4, t) * 1.6;
  const base = y + hop;
  puppet.put(3, 0, u, FOOT + base, layer(8), 0, 0, turn, gone, paint1(INKY));
  /** A point of the car on the screen. */
  const px = (dx: number, dy: number) => u + (Math.cos(turn) * dx - Math.sin(turn) * dy) * gone;
  const py = (dx: number, dy: number) => base + (Math.sin(turn) * dx + Math.cos(turn) * dy) * gone;
  const spin = -(u * 4 + (t < 25 ? t * 2 : 0));
  for (const [k, dx] of [0.4, -0.4].entries()) {
    const [wx, wy] = [px(dx, 0.14), py(dx, 0.14)];
    circle(wx, wy, 9, 0.19 * gone, INKY);
    circle(wx, wy, 10, 0.08 * gone, PAPER);
    wedge(wx, wy, 11, 0.04 * gone, 0.17 * gone, spin + k, INKY);
  }
  // A scarf streams from the window.
  if (t < 26) for (let i = 0; i < 3; i++) wedge(px(-0.34 - i * 0.22, 0.68), py(-0.34 - i * 0.22, 0.68) + Math.sin(t * 9 - i * 1.5) * 0.08 * (i + 1), 8, 0.14, 0.46 - i * 0.09, Math.PI / 2 + Math.sin(t * 9 - i * 1.5) * 0.3, MID);
  // Dust behind it while it drives on the ground.
  if (t < 13.5 || (t > 17 && t < 24)) {
    for (let i = 0; i < 4; i++) {
      const k = (t * 1.7 + i / 4) % 1;
      circle(u - 1.25 - k * 0.9, y + 0.16 + k * 0.4, 7, (0.07 + k * 0.18) * smoothstep(1, 0.7, k) * Math.min(1, gone), HAZE);
    }
  }
  // A cow that has seen it all, and only turns its head.
  const cow = COW;
  const look = smoothstep(-3.4, -2.2, u) * smoothstep(1.6, 0.6, u);
  puppet.put(6, 0, cow + 0.47, FOOT + near(cow) + 0.72, layer(7), 0, 0, lerp(-0.55, 0.3, look) + Math.sin(t * 3) * 0.03, 1.4, paint1(MID));
  // Flags at the finish, waved harder when the car arrives.
  const wild = t > 23 && t < 34 ? 1 : 0;
  for (const [i, x] of [2.75, 4.2].entries()) {
    const h = near(x);
    wedge(x, h + 0.55, 6, 0.028, 1.15, Math.PI, INKY);
    for (let j = 0; j < 3; j++) wedge(x + 0.13 + j * 0.19, h + 1.0 + Math.sin(t * (3 + wild * 6) - j - i) * 0.05 * j, 7, 0.14, 0.24 - j * 0.02, -Math.PI / 2 + Math.sin(t * (3 + wild * 6) - j * 1.3) * 0.2, j % 2 ? PALE : INKY);
  }
  // And fireworks over the finish.
  if (t > 27 && t < 36) {
    for (let burst = 0; burst < 2; burst++) {
      const k = ((t - 27 + burst * 1.2) / 2.4) % 1;
      const [fx, fy] = [burst ? 1.2 : 3.0, burst ? 3.5 : 2.7];
      for (let i = 0; i < 8; i++) {
        const ang = i * 0.785 + burst;
        wedge(fx + Math.sin(ang) * k * 0.8, fy + Math.cos(ang) * k * 0.8, 2, 0.05 * (1 - k), 0.3 * (1 - k) + 0.02, -ang, INKY);
      }
    }
  }
}

const cinema: LiveDesign = {
  parts: () => {
    const far = (u: number) => 2.0 + Math.sin(u * 0.62 + 2) * 0.62 + Math.sin(u * 1.7) * 0.14;
    const [a, b] = RIVER;
    const tree = merge([cut([[-0.045, 0], [0.045, 0], [0.03, 0.4], [-0.03, 0.4]], 0.005, 0xffffff), cut([[-0.34, 0.3], [0.34, 0.3], [0.1, 0.66], [0.24, 0.66], [0, 1.15], [-0.24, 0.66], [-0.1, 0.66]], 0.005, 0xffffff)]);
    const cow = merge([
      cut([[-0.42, 0.2], [0.3, 0.2], [0.38, 0.52], [0.24, 0.62], [-0.4, 0.6], [-0.48, 0.46]], 0.005, 0xffffff),
      ...[-0.36, -0.22, 0.12, 0.26].map((x) => cut([[x - 0.035, 0], [x + 0.035, 0], [x + 0.045, 0.24], [x - 0.045, 0.24]], 0.005, 0xffffff)),
      cut([[-0.46, 0.56], [-0.6, 0.24], [-0.56, 0.22], [-0.42, 0.5]], 0.005, 0xffffff),
    ]);
    const head = merge([cut([[-0.08, -0.08], [0.1, -0.1], [0.34, 0.0], [0.36, 0.14], [0.14, 0.2], [-0.02, 0.17]], 0.005, 0xffffff), cut([[0.02, 0.17], [-0.02, 0.32], [0.09, 0.19]], 0.005, 0xffffff), cut([[0.12, 0.19], [0.18, 0.33], [0.2, 0.18]], 0.005, 0xffffff)]);
    const near3 = merge([hills(-HALF, a, (u) => near(u) + 0.12 * smoothstep(a - 1, a, u), 22), hills(a, b, () => 0.07, 2), hills(b, HALF, near, 14)]);
    const shade = (g: BufferGeometry, hex: number) => {
      const [dark, base] = [new Color(hex), new Color(HAZE)];
      const c = g.attributes.color;
      for (let i = 0; i < c.count; i++) c.setXYZ(i, dark.r / base.r, dark.g / base.g, dark.b / base.b);
      return g;
    };
    const land = merge([hills(-HALF, HALF, far, 26).translate(0, 0, 0.18), shade(near3, INKY).translate(0, 0, 0.3), shade(cow, MID).scale(1.4, 1.4, 1).translate(COW, FOOT + near(COW) - 0.03, 0.36)]);
    // The beam: soft sheets from the lens to the screen.
    const beam = (() => {
      const from = new Vector3(BOOTH[0], BOOTH[1], BOOTH[2]);
      from.add(V.set(-BOOTH[0], 0, FACE - BOOTH[2]).normalize().multiplyScalar(1.05));
      const place: number[] = [];
      const colour: number[] = [];
      const corner: P3[] = [[-HALF, FOOT, FACE + 0.75], [HALF, FOOT, FACE + 0.75], [HALF, TOP, FACE + 0.75], [-HALF, TOP, FACE + 0.75]];
      const push = (p: P3, along: number, k: number) => {
        place.push(lerp(from.x, p[0], along), lerp(from.y, p[1], along), lerp(from.z, p[2], along));
        colour.push(k, k * 0.86, k * 0.64);
      };
      const rows = [0, 0.18, 0.5, 0.82, 1];
      const glow = [0, 0.075, 0.035, 0.012, 0];
      for (let side = 0; side < 4; side++) {
        const [p, q] = [corner[side], corner[(side + 1) % 4]];
        for (let i = 0; i < 4; i++) {
          push(p, rows[i], glow[i]);
          push(q, rows[i], glow[i]);
          push(q, rows[i + 1], glow[i + 1]);
          push(p, rows[i], glow[i]);
          push(q, rows[i + 1], glow[i + 1]);
          push(p, rows[i + 1], glow[i + 1]);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
      return g;
    })();
    return [
      { geometry: cut([[-HALF, FOOT], [HALF, FOOT], ...TEAR, [-HALF, TOP]], 0.005, 0xffffff), look: 'glow' },
      // The land does not move: far hills, near hills and the cow in one, the nearer darker than the tone it is given.
      { geometry: land, look: 'glow' },
      { geometry: tree, look: 'glow', count: 5 },
      { geometry: paperCar(), look: 'glow' },
      { geometry: disc(1, 16, 0xffffff, 0.005), look: 'glow', count: 32 },
      // A thin triangle, its point up, its middle at the origin.
      { geometry: cut([[-1, -0.5], [1, -0.5], [0, 0.5]], 0.005, 0xffffff), look: 'glow', count: 64 },
      { geometry: head, look: 'glow' },
      { geometry: beam, look: 'beam' },
      { geometry: bird(0x46505a, 0x8a8f96), look: 'plain', count: 3 },
      { geometry: wing(), look: 'plain', count: 6 },
    ];
  },
  move: (now, puppet, mind) => {
    const dusk = smoothstep(0.22, 0.5, now.dark);
    if (dusk > 0) {
      if (mind.film === undefined || mind.on !== 1) mind.film = 3;
      mind.on = 1;
      mind.film = (mind.film + now.dt) % FILM;
      mind.bright = ease(mind.bright ?? 0.7, now.near < 35 ? 0.92 : 0.68, 1.2, now.dt);
      film(puppet, mind.film, mind.bright * dusk);
      puppet.put(7, 0, 0, 0, 0, 0, 0, 0, 1, tone(0xffffff, dusk * mind.bright * (now.near < 35 ? 1 : 0.6)));
      mind.whirr = (mind.whirr ?? 0) - now.dt;
      if (mind.whirr <= 0 && now.near < 40) {
        puppet.say('projector', 0.55);
        mind.whirr = 3.6 + now.rng() * 0.6;
      }
    } else {
      mind.on = 0;
      // Fresh white by day, whatever side the sun is on.
      puppet.put(0, 0, 0, 0, FACE, 0, 0, 0, 1, tone(0xc6c4ba, lerp(1, 0.45, now.dark * 2.5) * (1 - 0.25 * now.rain)));
      // By day the birds have the screen to themselves.
      if (now.rain < 0.5) for (let k = 0; k < 3; k++) perched(now, puppet, mind, 8, 9, k, -2.6 + k * 1.3 + (k === 2 ? 0.8 : 0), TOP + 0.21, SCREEN + 0.12, 26, 1.25);
    }
    const way = Math.atan2(-BOOTH[0], FACE - BOOTH[2]);
    const [cos, sin] = [Math.cos(way), Math.sin(way)];
    puppet.put(4, 31, BOOTH[0] + cos * 0.62 + sin * 0.74, 2.08, BOOTH[2] - sin * 0.62 + cos * 0.74, 0, way, 0, 0.09, tone(0xffc870, 0.55 + dusk * 0.9));
  },
};

// ---------------------------------------------------------------- the old carousel

const CREAM = 0xf2e7cc;
const FADED_RED = 0xc4574a;
const FADED_BLUE = 0x5c93a8;
const GILT = 0xd8ac48;

/** The body of a horse, white to be tinted, looking towards +X, its middle at the origin. kind 0 gallops, 1 prances. */
function horse(kind: number): BufferGeometry {
  const W = 0xffffff;
  const leg = (hip: P3, knee: P3, hoof: P3) => [rod(hip, knee, 0.075, W), rod(knee, hoof, 0.052, W)];
  const legs = [0.13, -0.13].flatMap((z, i) => {
    if (kind === 0) {
      return [...leg([0.34, -0.08, z], [0.68 - i * 0.1, -0.24, z], [0.78 - i * 0.1, -0.54, z]), ...leg([-0.36, -0.06, z], [-0.66 + i * 0.1, -0.24, z], [-0.94 + i * 0.1, -0.4, z])];
    }
    return [...leg([0.34, -0.08, z], i ? [0.46, -0.4, z] : [0.66, -0.14, z], i ? [0.46, -0.76, z] : [0.56, -0.46, z]), ...leg([-0.36, -0.06, z], [-0.28, -0.42, z], [-0.4, -0.76, z])];
  });
  return merge([
    ball(0.3, 0, 0, 0, W, 1.55, 0.95, 0.85),
    ball(0.24, 0.3, 0.05, 0, W, 1, 1.05, 0.95),
    ball(0.25, -0.3, 0.04, 0, W, 1, 1, 0.95),
    moved(cut([[0.2, -0.02], [0.52, 0.04], [0.68, 0.48], [0.5, 0.62], [0.36, 0.4]], 0.2, W), 0, 0, 0),
    // Head with muzzle and ears.
    moved(cut([[0.48, 0.66], [0.62, 0.74], [0.92, 0.52], [0.94, 0.38], [0.82, 0.34], [0.62, 0.46], [0.48, 0.48]], 0.18, W), 0, 0, 0),
    ...[0.06, -0.06].map((z) => moved(cone(0.045, 0.16, 0, 0, 0, W, 4), 0.53, 0.68, z, 0, 0, 0.1)),
    ...legs,
  ]);
}

/** Mane, tail, saddle, bridle and hooves of the same horse. */
function harness(kind: number): BufferGeometry {
  const shoe = (x: number, y: number, z: number) => box(0.11, 0.09, 0.11, x, y, z, 0x4a3a2c);
  const hoof = (x: number, y: number) => [0.13, -0.13].map((z) => shoe(x, y, z));
  const hooves = kind === 0 ? [...hoof(0.78, -0.56), ...hoof(-0.93, -0.42)] : [shoe(0.56, -0.48, 0.13), shoe(0.46, -0.78, -0.13), ...hoof(-0.4, -0.78)];
  return merge([
    ...hooves,
    // Locks of the mane and forelock.
    ...[[0.52, 0.68, 1.3], [0.42, 0.58, 1.0], [0.34, 0.45, 0.85], [0.27, 0.32, 0.75], [0.2, 0.2, 0.65]].map(([x, y, a]) => moved(taper(0, 0.26, [0.09, 0.07, -0.07], [0.02, 0.02, -0.02], 0xffffff), x, y - 0.04, 0, 0, 0, a)),
    moved(cone(0.05, 0.18, 0, 0, 0, 0xffffff, 4), 0.6, 0.72, 0, 0, 0, -2.2),
    // A full tail.
    bar([-0.46, 0.12, 0], [-0.74, 0.12, 0], 0.07, 0xffffff),
    moved(turned([[0, 0], [0.11, 0.14], [0.13, 0.3], [0, 0.62]], 6, 0xffffff), -0.68, 0.16, 0, 0, 0, 2.45),
    // Saddle cloth with a gilt edge, the seat, the girth.
    moved(cut([[-0.26, 0.06], [0.22, 0.06], [0.2, -0.16], [-0.02, -0.24], [-0.24, -0.16]], 0.56, 0xc0392b), 0, 0.1, 0),
    moved(box(0.4, 0.035, 0.575, 0, 0, 0, GILT), -0.02, -0.01, 0),
    ball(0.19, -0.03, 0.27, 0, 0x6a3a24, 1.15, 0.45, 1),
    ...[0.17, -0.23].map((x) => ball(0.07, x, 0.34, 0, GILT, 0.8, 1.1, 1.4, 0)),
    // Bridle, eyes and reins.
    box(0.035, 0.2, 0.21, 0.8, 0.45, 0, GILT, 0.6),
    ...[0.1, -0.1].flatMap((z) => [ball(0.032, 0.66, 0.6, z, 0x1b1b1b, 1, 1, 0.7, 0), rod([0.82, 0.4, z], [0.16, 0.3, z * 1.2], 0.016, 0xc0392b, 3), ball(0.04, 0.6, 0.5, z, GILT, 1, 1, 0.6, 0)]),
  ]);
}

/** The eight places around the drum: which pose, coat and mane. One is empty. */
const HORSES: [pose: number, coat: number, mane: number][] = [
  [0, 0xc4beae, 0xc8963a], [1, 0x5fa0a8, 0xf4efe2], [0, 0xd9914a, 0x6a3a22], [1, 0x8a8fc4, 0xf0e4d0], [0, 0x6a4a3a, 0xe4d2b0], [1, 0xb86878, 0xd8cfc0], [0, 0x7fae72, 0xf4e4b8],
];
const EMPTY = 7;
const RING = 2.35;
const DECK = 0.55;

function carouselParts(): Part[] {
  const plinth: BufferGeometry[] = [
    turned([[0, 0], [3.3, 0], [3.3, 0.2], [3.12, 0.24], [3.12, 0.4], [0, 0.4]], 24, 0x8a6a4a),
    ...Array.from({ length: 24 }, (_, i) => moved(box(0.5, 0.11, 0.05, 0, 0, 0, i % 2 ? CREAM : FADED_RED), Math.sin((i / 24) * 6.283) * 3.13, 0.32, Math.cos((i / 24) * 6.283) * 3.13, (i / 24) * 6.283)),
    // Steps on the side of the road.
    box(1.5, 0.14, 0.55, 0, 0.1, 3.45, 0x7a5a3e),
    box(1.2, 0.14, 0.3, 0, 0.26, 3.3, 0x9a7a52),
  ];
  // The eighth horse lies in the grass beside its place.
  const fallen = merge([horse(0), harness(0)]);
  const colors = fallen.attributes.color;
  C.setHex(0xe8d9b8);
  const coat = horse(0).attributes.position.count;
  for (let i = 0; i < coat; i++) colors.setXYZ(i, C.r, C.g, C.b);
  plinth.push(
    moved(fallen, 4.5, 0.27, 1.4, 0.5, -1.45),
    // Its pole, broken off.
    bar([3.6, 0.08, 2.5], [5.2, 0.1, 2.2], 0.035, GILT),
    ball(0.07, 3.6, 0.08, 2.5, GILT),
  );
  const green = [blob(0.45, -3.6, 0.25, 0.9, 0.7, 0xf0f0f0), blob(0.55, -3.2, 0.3, -2.3, 0.7, 0xdcdcdc), blob(0.35, 3.4, 0.2, -1.9, 0.7, 0xe8e8e8), ...[[4.0, 1.9], [4.9, 0.8], [5.1, 1.7], [4.2, 0.7], [3.6, 1.2], [-3.4, 1.9], [-2.6, 3.0], [2.9, -2.6], [-1.2, -3.5], [1.9, 3.2]].flatMap(([x, z], i) => tuft(x, z, 0.45 + (i % 3) * 0.1, i))];
  return [part('carousel', 'plain', [...plinth, ...middle()]), part('carousel', 'bush', green)];
}

/** The floor and the drum in the middle: all round, so they need not turn. */
function middle(): BufferGeometry[] {
  return [
    turned([[0, 0.4], [2.95, 0.4], [3.0, DECK], [2.86, DECK], [0, DECK]], 24, 0xb98a55),
    ...Array.from({ length: 8 }, (_, i) => moved(box(0.035, 0.012, 1.9, 0, 0, 1.9, 0x8a6238), 0, DECK + 0.01, 0, (i / 8) * 6.283 + 0.39)),
    // The drum in the middle, eight sides of mirrors in gilt frames.
    turned([[0.95, DECK], [0.95, 0.85], [0.82, 0.92]], 8, FADED_BLUE),
    turned([[0.82, 0.92], [0.82, 2.75]], 8, 0xaca083),
    turned([[0.82, 2.75], [1.0, 2.9], [1.0, 3.1], [0.6, 3.25]], 8, FADED_RED),
    ...Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * 6.283 + 0.3927;
      const at = (g: BufferGeometry, out: number, y: number) => moved(g, Math.sin(a) * out, y, Math.cos(a) * out, a);
      const oval = (w: number, h: number, color: number, deep: number) => cut(Array.from({ length: 8 }, (_, k) => [Math.cos(k * 0.785) * w, Math.sin(k * 0.785) * h] as P2), deep, color);
      return [at(oval(0.25, 0.6, GILT, 0.04), 0.775, 1.85), at(oval(0.19, 0.52, 0x7fa3ae, 0.04), 0.795, 1.85), at(box(0.05, 0.6, 0.012, 0, 0, 0, 0xb8ccd2, -0.35), 0.822, 1.9), at(ball(0.07, 0, 0, 0, GILT), 0.8, 2.55), at(box(0.5, 0.08, 0.05, 0, 0, 0, GILT), 0.79, 1.08)];
    }).flat(),
  ];
}

/** Everything that turns but the horses: poles and the roof. */
function turning(): BufferGeometry {
  const list: BufferGeometry[] = [];
  // The roof: faded stripes, a scalloped edge with a gilt bead at every seam, a golden ball.
  const SIDES = 16;
  for (let i = 0; i < SIDES; i++) {
    const [a, b] = [(i / SIDES) * 6.283, ((i + 1) / SIDES) * 6.283];
    const color = i % 2 ? CREAM : i % 4 ? FADED_BLUE : FADED_RED;
    const at = (ang: number, r: number, y: number): P3 => [Math.sin(ang) * r, y, Math.cos(ang) * r];
    const tri: number[] = [];
    const rows: P2[] = [[3.35, 3.45], [2.2, 3.9], [1.05, 4.5], [0.22, 5.05]];
    for (let k = 0; k < 3; k++) {
      const [p, q, r, s] = [at(a, ...rows[k]), at(b, ...rows[k]), at(b, ...rows[k + 1]), at(a, ...rows[k + 1])];
      tri.push(...p, ...q, ...r, ...p, ...r, ...s);
    }
    // Seen from below as well.
    tri.push(...at(a, 3.33, 3.43), ...at(a, 0.2, 3.7), ...at(b, 3.33, 3.43), ...at(b, 3.33, 3.43), ...at(a, 0.2, 3.7), ...at(b, 0.2, 3.7));
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(tri), 3));
    g.computeVertexNormals();
    list.push(paint(g, color));
    const mid = (a + b) / 2;
    const chord = 2 * 3.35 * Math.sin(Math.PI / SIDES);
    const flap: P2[] = [[-chord / 2, 0.18], [chord / 2, 0.18], [chord * 0.36, -0.22], [0, -0.34], [-chord * 0.36, -0.22]];
    list.push(moved(cut(flap, 0.04, i % 2 ? FADED_RED : 0xd6c9a8), Math.sin(mid) * 3.29, 3.32, Math.cos(mid) * 3.29, mid));
    list.push(moved(box(chord, 0.09, 0.08, 0, 0, 0, GILT), Math.sin(mid) * 3.31, 3.48, Math.cos(mid) * 3.31, mid));
    if (i % 2 === 0) list.push(ball(0.095, Math.sin(a) * 3.36, 3.44, Math.cos(a) * 3.36, GILT, 1, 1, 1, 0));
    list.push(rod(at(a, 3.3, 3.5), at(a, 0.22, 5.08), 0.024, GILT, 3));
  }
  list.push(cyl(0.24, 0.1, 0.34, 0, 5.0, 0, GILT), ball(0.28, 0, 5.56, 0, 0xf0c445), bar([0, 5.7, 0], [0, 6.45, 0], 0.025, IRON));
  // Brass poles with a knob in the middle, one for every place.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    const [x, z] = [Math.sin(a) * RING, Math.cos(a) * RING];
    if (i !== EMPTY) list.push(rod([x, DECK, z], [x, 3.6, z], 0.035, GILT), ball(0.075, x, 2.75, z, GILT, 1, 1, 1, 0));
    else list.push(bar([x, 2.9, z], [x, 3.6, z], 0.033, GILT), cyl(0.11, 0.09, 0.06, x, DECK, z, IRON));
  }
  return merge(list);
}

const BULBS = 24;

/** On the fallen horse, round the floor and on top of the roof. */
const CAROUSEL_SNOW: Lie[] = [[4.5, 0.55, 1.4, 0.45], ...[0.9, 2.2, 3.6, 5.2].map((a): Lie => [Math.sin(a) * 2.9, 0.55, Math.cos(a) * 2.9, 0.45]), [0, 5.14, 0, 0.5]];

const merryGoRound: LiveDesign = {
  parts: () => [
    { geometry: turning(), look: 'plain', shadow: true },
    { geometry: horse(0), look: 'plain', count: 4 },
    { geometry: harness(0), look: 'plain', count: 4 },
    { geometry: horse(1), look: 'plain', count: 3 },
    { geometry: harness(1), look: 'plain', count: 3 },
    { geometry: ball(0.085, 0, 0, 0, 0xffffff, 1, 1.2, 1, 0), look: 'glow', count: BULBS + 8 },
    { geometry: cut([[0, 0], [0.7, -0.14], [0, -0.3]], 0.02, 0xd8473a), look: 'plain' },
    { geometry: shine(4.6, [0.024, 0.016, 0.007]), look: 'beam' },
    { geometry: lump(), look: 'plain', count: 8 },
  ],
  move: (now, puppet, mind) => {
    snowed(now, puppet, 8, CAROUSEL_SNOW);
    const on = now.near < 30;
    mind.lit = clamp((mind.lit ?? 0) + (on ? now.dt / 2.6 : -now.dt / 4), 0, 1);
    // The bulbs light one after another, then it gets under way; it runs down when left.
    const speed = (mind.speed = ease(mind.speed ?? 0, on && mind.lit > 0.45 ? 0.55 : 0, on ? 0.7 : 0.35, now.dt));
    const turn = (mind.turn = (mind.turn ?? 0.2) + speed * now.dt);
    if (speed > 0.3) mind.beat = (mind.beat ?? 0) + now.dt;
    if (on && mind.lit > 0.45) {
      mind.tune = (mind.tune ?? 0) - now.dt;
      if (mind.tune <= 0) {
        puppet.say('waltz', 0.85);
        mind.tune = 11.4;
      }
    } else mind.tune = 0;
    puppet.put(0, 0, 0, 0, 0, 0, turn, 0);
    const used = [0, 0];
    for (let i = 0; i < HORSES.length; i++) {
      const [pose, coat, mane] = HORSES[i];
      const a = turn + (i / 8) * 6.283;
      const lift = Math.sin((mind.beat ?? 0) * 2.6 + i * 2.4);
      // They stand still at different heights and rise and fall as it goes.
      const y = 1.62 + lift * 0.3;
      const [x, z] = [Math.sin(a) * RING, Math.cos(a) * RING];
      const pitch = (pose ? 0.16 : 0) + Math.cos((mind.beat ?? 0) * 2.6 + i * 2.4) * 0.08;
      // They run counterclockwise: nose along the turn.
      puppet.put(pose ? 3 : 1, used[pose], x, y, z, 0, a, pitch, 1.08, tone(coat));
      puppet.put(pose ? 4 : 2, used[pose], x, y, z, 0, a, pitch, 1.08, tone(mane, 1));
      used[pose]++;
    }
    for (let i = 0; i < BULBS + 8; i++) {
      const rim = i < BULBS;
      const a = turn + (rim ? (i / BULBS) * 6.283 + 0.065 : ((i - BULBS) / 8) * 6.283);
      const r = rim ? 3.36 : 1.0;
      const lit = smoothstep(i / (BULBS + 8), i / (BULBS + 8) + 0.06, mind.lit * 1.06);
      // A slow wave of light runs round the rim.
      const wave = 0.82 + 0.3 * Math.sin(now.time * 2.4 - i * 0.8);
      // Those on the drum are close to the paint and burn lower.
      const colour = lit > 0.01 ? tone(i % 3 === 0 ? 0xff9a6a : 0xffd98a, lerp(0.55, (1.05 + now.dark * 0.4) * wave * (rim ? 1 : 1 - 0.45 * now.dark), lit)) : tone(0xb8a878, lerp(0.7, 0.22, now.dark));
      puppet.put(5, i, Math.sin(a) * r, rim ? 3.14 : 2.98, Math.cos(a) * r, 0, 0, 0, rim ? 1 : 0.8, colour);
    }
    puppet.put(6, 0, 0, 6.42, 0, 0, 0.6 + Math.sin(now.time * (1.2 + now.wind * 2)) * 0.35, Math.sin(now.time * 4) * 0.05);
    if (mind.lit > 0.05 && now.dark > 0.3) puppet.put(7, 0, 0, 3.3, 0, 0, toCarFrom(now, 0, 0), 0, [1, 0.6, 1], tone(0xffffff, mind.lit * now.dark));
  },
};

// ---------------------------------------------------------------- the fallen satellite

const FOIL = [0xd9a52e, 0xf0c44a, 0xc58a22, 0xe8b838];
const CELL = [0x2456a6, 0x2b66bc, 0x1f4a92];
const SILVER = 0xb4bdc0;
/** The whole wreck is drawn this much larger than it was laid out. */
const BIG = 1.22;
/** Where the body lies, and how it leans. */
const HULL: P3 = [0, 0.82, 0];
const LEAN = new Euler(0.06, 0.45, -0.2, 'YXZ');
const LEANING = new Quaternion().setFromEuler(LEAN);
/** A point of the leaning body. */
const onHull = (x: number, y: number, z: number): P3 => {
  V.set(x, y, z).applyEuler(LEAN);
  return [HULL[0] + V.x, HULL[1] + V.y, HULL[2] + V.z];
};

/** A wing of solar cells: a silver frame and blue plates, standing in x and y from its foot. */
function solar(rows: number, broken: boolean): BufferGeometry[] {
  const list: BufferGeometry[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 3; c++) {
      if (broken && r === rows - 1 && c === 2) continue;
      list.push(box(0.36, 0.44, 0.05, (c - 1) * 0.4, 0.3 + r * 0.48, 0, CELL[(r * 2 + c) % 3]));
      list.push(box(0.33, 0.012, 0.012, (c - 1) * 0.4, 0.3 + r * 0.48, 0.03, 0x7fa8dc), box(0.33, 0.012, 0.012, (c - 1) * 0.4, 0.3 + r * 0.48, -0.03, 0x7fa8dc));
    }
  }
  const h = rows * 0.48 + 0.04;
  for (const x of [-0.61, -0.2, 0.2, broken ? 0.2 : 0.61]) list.push(box(0.035, broken && x > 0 ? h - 0.45 : h, 0.07, x, 0.06 + (broken && x > 0 ? h - 0.45 : h) / 2, 0, SILVER));
  for (let r = 0; r <= rows; r++) list.push(box(broken && r === rows ? 0.82 : 1.25, 0.035, 0.07, broken && r === rows ? -0.21 : 0, 0.06 + r * 0.48, 0, SILVER));
  return list;
}

function satelliteParts(): Part[] {
  // The body: eight sides of crumpled golden foil, some dented.
  const foil: BufferGeometry[] = [];
  const point = (i: number, k: number): P3 => {
    const a = (i / 8) * 6.283;
    const dent = 1 + Math.sin(i * 5.3 + k * 3.1) * 0.09 - (i === 1 && k === 2 ? 0.25 : 0);
    const r = [0.6, 0.76, 0.72, 0.76, 0.58][k] * dent;
    return [Math.sin(a) * r, -0.8 + k * 0.4 + Math.sin(i * 2.7 + k) * 0.04, Math.cos(a) * r];
  };
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 4; k++) {
      const [a, b, c, d] = [point(i, k), point(i + 1, k), point(i + 1, k + 1), point(i, k + 1)];
      for (const [n, tri] of [[a, b, c], [a, c, d]].entries()) {
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array(tri.flat()), 3));
        g.computeVertexNormals();
        foil.push(paint(g, FOIL[(i * 3 + k + n * ((i + k) % 2)) % 4]));
      }
    }
  }
  const body = [
    ...foil,
    turned([[0, 0.78], [0.5, 0.78], [0.62, 0.84], [0.52, 0.96], [0, 0.96]], 8, SILVER),
    turned([[0, -0.9], [0.66, -0.86], [0.66, -0.74], [0, -0.74]], 8, IRON),
    // A round window of an instrument, a silver box with a hatch, a nozzle.
    moved(disc(0.22, 12, SILVER, 0.1), 0, 0.12, 0.74),
    moved(disc(0.15, 12, 0x1e2c3c, 0.06), 0, 0.12, 0.79),
    ball(0.045, -0.05, 0.18, 0.83, 0x9fd0ff, 1, 1, 0.4),
    box(0.42, 0.5, 0.3, -0.74, 0.1, 0, SILVER),
    box(0.04, 0.36, 0.2, -0.96, 0.1, 0, 0x8a9294),
    moved(turned([[0.1, 0], [0.28, 0.34], [0.2, 0.32]], 10, IRON), 0.66, -0.3, -0.1, 0, 0, -1.35),
    bar([0.7, 0.2, 0.1], [1.15, 0.45, 0.2], 0.045, SILVER),
    bar([0.7, -0.1, 0.1], [1.15, 0.45, 0.2], 0.03, SILVER),
    // The mast of the dish and the stump of the other wing.
    bar([-0.1, 0.9, 0], [-0.1, 1.35, 0], 0.06, SILVER),
    bar([-0.66, -0.3, -0.2], [-1.05, -0.45, -0.35], 0.04, SILVER),
  ].map((g) => moved(g.applyQuaternion(LEANING), ...HULL));
  const joint = onHull(1.15, 0.45, 0.2);
  const wingUp = [
    ...solar(6, false).map((g) => moved(g, 2.25, -0.18, -0.35, -0.2, 0.04, -0.14)),
    bar(joint, [2.3, 0.5, -0.33], 0.045, SILVER),
  ];
  // The other one lies flat where it came off.
  const wingDown = solar(4, true).map((g) => moved(moved(g, 0, 0, 0, 0, -Math.PI / 2 + 0.05), -2.2, 0.1, 2.75, 1.2));
  // The furrow it ploughed on the way down, from behind.
  const soil = [0x6a4830, 0x84603e, 0x4a3020];
  const furrow: BufferGeometry[] = [];
  const way: P2 = [-0.55, -0.83];
  for (let i = 0; i < 11; i++) {
    const far = 0.5 + i * 0.55;
    const [x, z] = [way[0] * far, way[1] * far];
    const k = 1 - i / 14;
    furrow.push(moved(box(1.0 * k + 0.2, 0.08, 0.62, 0, 0, 0, soil[2]), x, 0.07 - i * 0.002, z, Math.atan2(way[0], way[1])));
    for (const s of [1, -1]) {
      const [cx, cz] = [x - way[1] * s * (0.7 * k + 0.24), z + way[0] * s * (0.7 * k + 0.24)];
      furrow.push(moved(taper(0, 0.3 * k + 0.07, [0.26 * k + 0.09, 0.32, -0.32], [0.05, 0.2, -0.2], soil[(i + (s > 0 ? 1 : 0)) % 2]), cx, 0, cz, Math.atan2(way[0], way[1]) + s * 0.12));
      furrow.push(ball(0.13 * k + 0.05, cx + way[0] * 0.25, 0.3 * k + 0.06, cz + way[1] * 0.25, soil[0], 1, 0.7, 1, 0));
      if (i % 2 === 0) furrow.push(ball(0.11 * k + 0.04, cx - way[1] * s * 0.3, 0.08, cz + way[0] * s * 0.3, soil[1], 1, 0.7, 1, 0));
    }
  }
  // Soil heaped up where it stopped.
  furrow.push(...[[0.55, 0.62, 0.34], [-0.1, 0.85, 0.3], [0.95, 0.15, 0.26], [0.2, 0.75, 0.42]].map(([x, z, r], i) => ball(r, x, 0.1, z, soil[i % 2], 1, 0.65, 1, 0)));
  // Loose bits: a panel of foil, bolts, a bent tube.
  const bits = [
    moved(cut([[-0.3, -0.2], [0.25, -0.28], [0.32, 0.15], [-0.1, 0.24]], 0.03, FOIL[1]), 1.7, 0.14, 1.4, 0.4, -1.4),
    moved(box(0.34, 0.03, 0.26, 0, 0, 0, SILVER), -1.6, 0.1, -0.9, 0.7, 0.14),
    bar([1.0, 0.06, 1.9], [1.6, 0.12, 2.2], 0.035, SILVER),
    ...[[0.6, 2.1], [-0.9, 1.4], [2.1, 0.5], [-1.9, 0.9]].map(([x, z]) => ball(0.07, x, 0.07, z, IRON, 1, 0.8, 1, 0)),
  ];
  // The parachute lies spread over a bush and the grass, tipped towards the road: orange and white gores, a scalloped hem.
  const chute: BufferGeometry[] = [];
  const [cx, cz] = [-3.05, 0.3];
  const GORES = 12;
  // Not a neat circle, or it would be a sunshade: drawn out towards the body, one side folded in, the hem rumpled.
  const REACHES = [1.05, 1.0, 1.3, 1.7, 1.35, 0.9, 1.25, 1.45, 0.75, 0.6, 1.2, 1.3];
  /** A point of the cloth: k = 0 at the crown, 1 at the hem. */
  const cloth = (i: number, k: number, lift = 0): P3 => {
    const a = (i / GORES) * 6.283;
    const r = k * REACHES[((Math.floor(i) % GORES) + GORES) % GORES];
    const [x, z] = [Math.sin(a) * r * 1.08, Math.cos(a) * r];
    const rumple = k > 0.9 ? [0.12, -0.08, 0.02, -0.12, 0.16, -0.04][Math.round(i) % 6] : 0;
    // Highest on the bush, sagging to the grass; the far side stands higher, so that it is seen from the road.
    return [cx - 0.25 * (1 - k) + x, 0.8 - k * k * 0.22 - z * 0.3 + lift + rumple, cz + z];
  };
  for (let i = 0; i < GORES; i++) {
    const [m, n] = [cloth(i, 0.6), cloth(i + 1, 0.6)];
    const [p, q] = [cloth(i, 1), cloth(i + 1, 1)];
    const fold = cloth(i + 0.5, 0.6, i % 3 ? 0.12 : -0.1);
    const hem = cloth(i + 0.5, 0.86, 0.04);
    const top = cloth(0, 0, 0.06);
    const tris = [top, m, fold, top, fold, n, m, p, hem, m, hem, fold, fold, hem, n, n, hem, q];
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([...tris, ...[...tris].reverse()].flatMap((v, k) => [v[0], v[1] - (k >= tris.length ? 0.012 : 0), v[2]])), 3));
    g.computeVertexNormals();
    chute.push(paint(g, i % 2 ? 0xfaf7f0 : 0xe4521a));
  }
  // The vent at the crown is a dark hole.
  chute.push(cyl(0.17, 0.15, 0.06, cx - 0.25, 0.83, cz, 0x3a2a22, 10));
  // Cords run from the hem to a ring, and one strap from there to the body.
  const tie = onHull(-0.6, 0.6, 0.15);
  const eye: P3 = [tie[0] - 0.4, tie[1] - 0.05, tie[2] + 0.12];
  for (const i of [1, 2, 3, 4, 5]) chute.push(bar(cloth(i, 1), eye, 0.014, 0x4a4038));
  chute.push(bar(eye, tie, 0.03, 0x4a4038), ball(0.07, ...eye, IRON, 1, 1, 1, 0));
  const green = [blob(0.7, -2.95, 0.22, -0.1, 0.7, 0xeeeeee), blob(0.5, -3.6, 0.2, 0.5, 0.6, 0xd8d8d8), blob(0.45, -2.3, 0.2, -0.9, 0.7, 0xe4e4e4), ...[[2.6, 0.1], [1.9, -0.9], [-1.4, 1.9], [0.9, -2.4], [-2.6, 2.6], [2.3, 1.7], [-1.5, -2.6]].flatMap(([x, z], i) => tuft(x, z, 0.42, i))];
  const larger = (p: Part): Part => ({ ...p, geometry: p.geometry.scale(BIG, BIG, BIG) });
  return [part('satellite', 'plain', [...body, ...wingUp, ...wingDown, ...furrow, ...bits, ...chute]), part('satellite', 'bush', green)].map(larger);
}

/** The same hands, with everything that many times larger. Kept for the design, nothing is made per frame. */
function scaled(to: Puppet, k: number): Puppet {
  larger.to = to;
  larger.k = k;
  return larger;
}
const larger = {
  to: null as unknown as Puppet,
  k: 1,
  put(part: number, copy: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, size: number | readonly [number, number, number] = 1, colour?: number | Color) {
    const { k } = this;
    // Every part of this wreck is sized with one number.
    this.to.put(part, copy, x * k, y * k, z * k, rx, ry, rz, (size as number) * k, colour);
  },
  say(voice: Parameters<Puppet['say']>[0], level: number) {
    this.to.say(voice, level);
  },
};

/** The dish with its feed, opening towards +Z, turning about its foot. */
function dish(): BufferGeometry {
  const bowl = (r: number, deep: number, color: number, inside: boolean) => {
    const profile: P2[] = [[0, 0], [r * 0.4, deep * 0.16], [r * 0.72, deep * 0.52], [r, deep]];
    return turned(inside ? profile.slice().reverse() : profile, 16, color);
  };
  return merge([
    ...[
      bowl(0.82, 0.3, 0x68726f, false),
      bowl(0.82, 0.3, 0x78827f, true).translate(0, 0.025, 0),
      moved(ring(0.82, 0.035, 0, 0, 0, 0x9ca29e), 0, 0.31, 0, 0, Math.PI / 2),
      moved(ring(0.45, 0.012, 0, 0, 0, 0xc8402b), 0, 0.1, 0, 0, Math.PI / 2),
      ...[0, 2.09, 4.19].map((a) => bar([Math.sin(a) * 0.74, 0.27, Math.cos(a) * 0.74], [0, 0.72, 0], 0.014, IRON)),
      cyl(0.09, 0.06, 0.14, 0, 0.66, 0, FOIL[0], 8),
    ].map((g) => g.rotateX(Math.PI / 2).translate(0, 0.28, 0.02)),
    ball(0.1, 0, 0, 0, IRON),
    bar([0, 0, 0], [0, 0.28, 0], 0.045, SILVER),
  ]);
}

/** On the wing that stands, on the one that lies, on the parachute and in the furrow. */
const SATELLITE_SNOW: Lie[] = [[2.66, 2.72, -0.42, 0.3], [-2.2, 0.2, 2.75, 0.4], [-3.3, 0.86, 0.3, 0.45], [-0.9, 0.2, -1.4, 0.4]];

const satellite: LiveDesign = {
  parts: () => [
    { geometry: dish(), look: 'plain', shadow: true },
    // A whip antenna from its foot.
    { geometry: merge([bar([0, 0, 0], [0, 0.9, 0], 0.018, IRON), bar([0, 0.9, 0], [0, 1.35, 0], 0.01, SILVER), ball(0.05, 0, 1.37, 0, 0xc8402b)]), look: 'plain' },
    { geometry: ball(0.1, 0, 0, 0, 0xffffff, 1, 1, 1, 1), look: 'glow' },
    { geometry: shine(0.85, [0.4, 0.05, 0.03]), look: 'beam' },
    // The eye of the instrument that lights when somebody comes.
    { geometry: disc(0.085, 10, 0xffffff, 0.02), look: 'glow' },
    { geometry: ball(0.04, 0, 0, 0, 0xffffff, 1, 1, 1, 0), look: 'glow', count: 3 },
    { geometry: lump(), look: 'plain', count: 4 },
  ],
  move: (now, hands, mind) => {
    const puppet = scaled(hands, BIG);
    snowed(now, puppet, 6, SATELLITE_SNOW);
    const close = now.near < 28;
    mind.wait = (mind.wait ?? 0) - now.dt;
    if (mind.wait <= 0) {
      // It looks for the sky in little jerks.
      mind.wait = 1.6 + ((mind.n = (mind.n ?? 0) + 1) % 3) * 0.7;
      mind.yawTo = Math.sin(mind.n * 2.4) * 1.8;
      mind.pitchTo = -0.5 - (mind.n % 4) * 0.22;
    }
    const top = onHull(-0.1, 1.35, 0);
    const toCar = Math.atan2(now.carX - top[0] * BIG, now.carZ - top[2] * BIG);
    const yawTo = close ? toCar : (mind.yawTo ?? 0);
    const pitchTo = close ? -0.16 : (mind.pitchTo ?? -0.8);
    // A spring: it overshoots a little and settles.
    mind.yaw ??= yawTo;
    mind.pitch ??= pitchTo;
    const turn = Math.atan2(Math.sin(yawTo - mind.yaw), Math.cos(yawTo - mind.yaw));
    const dt = Math.min(now.dt, 0.05);
    mind.spin = (mind.spin ?? 0) * Math.exp(-6 * dt) + turn * 22 * dt;
    mind.yaw += mind.spin * dt;
    mind.pitch = ease(mind.pitch, pitchTo, 4, now.dt);
    puppet.put(0, 0, ...top, mind.pitch, mind.yaw, 0);
    const foot = onHull(0.35, 0.95, -0.3);
    const shake = (close ? 0.045 : 0.015) * Math.sin(now.time * 17) * (0.6 + 0.4 * Math.sin(now.time * 2.3));
    puppet.put(1, 0, ...foot, shake - 0.18, 0, shake * 1.4 - 0.22);
    // The red lamp: a slow soft blink.
    const beat = (now.time % 1.9) / 1.9;
    const on = smoothstep(0, 0.06, beat) * smoothstep(0.34, 0.2, beat);
    const lamp = onHull(0.3, 1.04, 0.32);
    puppet.put(2, 0, ...lamp, 0, 0, 0, 1, tone(0xff3a24, 0.3 + on * (1.4 + now.dark)));
    if (on > 0.02) puppet.put(3, 0, ...lamp, 0, toCarFrom(now, lamp[0] * BIG, lamp[2] * BIG), 0, 1, tone(0xffffff, on * (0.25 + now.dark * 0.75)));
    mind.eye = ease(mind.eye ?? 0, close ? 1 : 0, 2.5, now.dt);
    if (mind.eye > 0.02) puppet.put(4, 0, ...onHull(0, 0.12, 0.84), LEAN.x, LEAN.y, LEAN.z, 1, tone(0x7fd8ff, mind.eye * 1.3));
    // Now and then a spark drops from the torn joint.
    const t = (now.time % 3.7) / 0.7;
    if (t < 1 && now.rain < 0.3) {
      const from = onHull(-1.05, -0.45, -0.35);
      for (let i = 0; i < 3; i++) puppet.put(5, i, from[0] - (i - 1) * 0.3 * t, Math.max(0.08, from[1] + (0.8 + i * 0.3) * t - 2.6 * t * t), from[2] + (i % 2 ? 0.2 : -0.35) * t, 0, 0, 0, 1 - t * 0.8, tone(0xffd070, 1.8));
    }
    if (close) {
      mind.pip = (mind.pip ?? 0.4) - now.dt;
      if (mind.pip <= 0) {
        puppet.say('beep', 0.6);
        mind.pip = 3.5 + now.rng() * 1.5 + ((mind.n ?? 0) % 3);
      }
    }
  },
};

// ---------------------------------------------------------------- the clock in the field

/** How crooked it stands, radians about the line of sight. */
const TILT = 0.045;
const CASE = 0x96502e;
const CASE_DARK = 0x693520;
const CASE_LIGHT = 0xbb7040;
const IVORY = 0xf6f0dc;
const DIAL = 5.72;
const HOOD = 0.46;
/** A point of the leaning clock. */
const tilted = (x: number, y: number, z: number): P3 => [x * Math.cos(TILT) - y * Math.sin(TILT), x * Math.sin(TILT) + y * Math.cos(TILT), z];

/** The face: ivory with marks instead of figures, centred on the origin, facing +Z. */
function face(): BufferGeometry[] {
  const list = [disc(0.84, 28, IVORY, 0.04)];
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * 6.283;
    const hour = i % 5 === 0;
    if (!hour) {
      list.push(moved(box(0.012, 0.035, 0.012, 0, 0.755, 0, 0x3a3028).rotateZ(-a), 0, 0, 0.025));
      continue;
    }
    const big = i % 15 === 0;
    list.push(moved(box(big ? 0.09 : 0.045, big ? 0.2 : 0.14, 0.014, 0, 0.66, 0, 0x2a2420).rotateZ(-a), 0, 0, 0.027));
  }
  return list;
}

function clockParts(): Part[] {
  const panel = (w: number, h: number, y: number, z: number, color: number) => cut([[-w / 2, y], [w / 2, y], [w / 2, y + h - 0.16], [w / 4, y + h - 0.04], [0, y + h], [-w / 4, y + h - 0.04], [-w / 2, y + h - 0.16]], 0.05, color).translate(0, 0, z);
  const wood: BufferGeometry[] = [
    // Feet and plinth.
    ...[0.78, -0.78].flatMap((x) => [0.45, -0.45].map((z) => ball(0.2, x, 0.14, z, CASE_DARK, 1, 0.9, 1))),
    box(2.0, 0.22, 1.3, 0, 0.36, 0, CASE_DARK),
    box(1.76, 1.3, 1.08, 0, 1.12, 0, CASE),
    panel(1.2, 1.0, 0.62, 0.55, CASE_LIGHT),
    panel(0.98, 0.82, 0.71, 0.575, CASE),
    box(1.96, 0.16, 1.24, 0, 1.84, 0, CASE_DARK),
    taper(1.92, 2.16, [0.9, 0.56, -0.56], [0.68, 0.42, -0.42], CASE),
    // The waist: two sides, a back and a frame around the opening, where the pendulum swings.
    ...[1, -1].map((s) => box(0.22, 2.5, 0.8, s * 0.54, 3.4, -0.02, CASE)),
    box(1.0, 2.5, 0.12, 0, 3.4, -0.36, 0x2e1a12),
    ...[1, -1].map((s) => box(0.07, 2.36, 0.08, s * 0.42, 3.38, 0.39, BRASS)),
    box(0.9, 0.09, 0.08, 0, 2.22, 0.39, BRASS),
    cut([[-0.46, 4.42], [-0.3, 4.56], [0, 4.62], [0.3, 4.56], [0.46, 4.42], [0.46, 4.68], [-0.46, 4.68]], 0.09, CASE_LIGHT).translate(0, 0, 0.38),
    box(1.32, 0.2, 0.86, 0, 2.14, 0, CASE_LIGHT),
    taper(4.6, 4.84, [0.66, 0.42, -0.42], [0.98, 0.6, -0.56], CASE),
    // The hood.
    box(2.04, 0.14, 1.22, 0, 4.88, 0, CASE_DARK),
    box(1.82, 1.74, 0.9, 0, 5.75, -0.04, CASE),
    ...[1, -1].flatMap((s) => [
      cyl(0.09, 0.09, 1.6, s * 0.98, 4.95, HOOD + 0.02, CASE_LIGHT, 10),
      cyl(0.13, 0.13, 0.1, s * 0.98, 4.95, HOOD + 0.02, BRASS, 10),
      cyl(0.13, 0.13, 0.1, s * 0.98, 6.48, HOOD + 0.02, BRASS, 10),
    ]),
    box(2.24, 0.18, 1.3, 0, 6.68, 0, CASE_DARK),
    // The crown: an arched pediment with scrolls, finials.
    cut([[-0.95, 6.76], [0.95, 6.76], [0.9, 6.98], [0.55, 7.12], [0.42, 7.62], [0.2, 7.78], [-0.2, 7.78], [-0.42, 7.62], [-0.55, 7.12], [-0.9, 6.98]], 0.3, CASE).translate(0, 0, 0.36),
    cut([[-0.99, 6.95], [-0.56, 7.14], [-0.44, 7.66], [-0.2, 7.84], [0.2, 7.84], [0.44, 7.66], [0.56, 7.14], [0.99, 6.95], [0.95, 6.86], [0.46, 7.08], [0.34, 7.58], [0.16, 7.72], [-0.16, 7.72], [-0.34, 7.58], [-0.46, 7.08], [-0.95, 6.86]], 0.4, CASE_DARK).translate(0, 0, 0.36),
    ...[1, -1].flatMap((s) => [box(0.2, 0.34, 0.2, s * 0.94, 6.92, 0.44, CASE_DARK), ball(0.12, s * 0.94, 7.2, 0.44, BRASS), cone(0.05, 0.24, s * 0.94, 7.28, 0.44, BRASS, 6)]),
    ball(0.16, 0, 7.98, 0.36, BRASS),
    cone(0.07, 0.34, 0, 8.08, 0.36, BRASS, 6),
    // The dial in two rings of brass, the dark hole of the little door above.
    moved(disc(0.98, 28, BRASS, 0.08), 0, DIAL, HOOD - 0.01),
    moved(disc(0.9, 28, CASE_DARK, 0.04), 0, DIAL, HOOD + 0.03),
    ...face().map((g) => g.translate(0, DIAL, HOOD + 0.05)),
    ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, y]) => moved(disc(0.1, 8, BRASS, 0.04), x * 0.72, DIAL + y * 0.72, HOOD + 0.02)),
    cut([[-0.2, 6.98], [0.2, 6.98], [0.2, 7.3], [0.12, 7.42], [0, 7.46], [-0.12, 7.42], [-0.2, 7.3]], 0.04, 0x1c100b).translate(0, 0, 0.53),
    cut([[-0.25, 6.93], [0.25, 6.93], [0.25, 7.33], [0.15, 7.47], [0, 7.52], [-0.15, 7.47], [-0.25, 7.33]], 0.03, BRASS).translate(0, 0, 0.515),
    box(0.62, 0.06, 0.3, 0, 6.93, 0.6, CASE_LIGHT),
    // The back has its own panels, a little door to the works and two brass hinges.
    ...[[1.2, 1.0, 0.62, -0.55], [0.7, 2.0, 2.4, -0.43], [1.3, 1.3, 5.05, -0.5]].flatMap(([w, h, y, at]) => [panel(w, h, y, at, CASE_LIGHT), panel(w - 0.16, h - 0.16, y + 0.08, at - 0.012, CASE)]),
    ...[2.8, 3.9].map((y) => box(0.18, 0.08, 0.04, 0.26, y, -0.47, BRASS)),
    ball(0.05, -0.22, 3.4, -0.48, BRASS),
    // A keyhole, a key in the grass.
    moved(disc(0.05, 8, BRASS, 0.03), 0.66, 1.2, 0.56),
  ].map((g) => g.rotateZ(TILT));
  wood.push(
    moved(ring(0.2, 0.05, 0, 0, 0, BRASS), 1.75, 0.1, 1.15, 0, Math.PI / 2),
    moved(box(0.6, 0.07, 0.08, 0.5, 0, 0, BRASS), 1.75, 0.1, 1.15, -0.5),
    moved(box(0.08, 0.07, 0.2, 0.75, 0, 0.08, BRASS), 1.75, 0.1, 1.15, -0.5),
  );
  // Ivy climbs one corner.
  const leaves: BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    const k = i / 46;
    const y = 0.35 + k * 3.5;
    const x = y < 2 ? 0.92 - Math.sin(i * 2.1) * 0.24 : 0.63 - Math.sin(i * 2.1) * 0.13;
    const z = (y < 2 ? 0.56 : 0.4) + Math.sin(i * 1.3) * 0.05;
    leaves.push(moved(blob(0.15 - k * 0.06, 0, 0, 0, 0.45, i % 2 ? 0xf0f0f0 : 0xd4d4d4, 0), ...tilted(x, y, z), 0, 1.2 + Math.sin(i) * 0.4, Math.sin(i * 3) * 0.6));
    if (i % 4 === 0) leaves.push(moved(blob(0.14, 0, 0, 0, 0.5, 0xc8c8c8, 0), ...tilted(x + 0.04, y + 0.1, z - 0.4), 0, 0, 1.4));
  }
  const green = [blob(0.6, -1.15, 0.25, 0.3, 0.75, 0xe4e4e4), blob(0.45, 1.1, 0.2, -0.5, 0.7, 0xf4f4f4), ...[[-1.3, 0.9], [1.35, 0.75], [-0.6, 1.0], [1.9, -0.2], [-1.6, -0.6], [0.5, 1.1]].flatMap(([x, z], i) => tuft(x, z, 0.48, i))];
  return [part('clock', 'plain', wood), part('clock', 'ivy', leaves), part('clock', 'bush', green)];
}

/** A hand from the middle up, with a little tail and a shaped tip. */
const hand = (long: number, wide: number) => merge([cut([[-wide / 2, -0.16], [wide / 2, -0.16], [wide * 0.34, long * 0.68], [wide, long * 0.76], [0, long], [-wide, long * 0.76], [-wide * 0.34, long * 0.68]], 0.02, 0x221a16), disc(wide * 0.9, 10, 0x221a16, 0.03)]);

/** On the hood, the crown and the shoulders of the plinth. */
const CLOCK_SNOW: Lie[] = ([[-0.7, 6.8, 0.1, 0.5], [0.7, 6.8, 0, 0.45], [0, 7.84, 0.36, 0.28], [-0.62, 1.95, 0.42, 0.36], [0.66, 1.95, 0.3, 0.36]] as Lie[]).map(([x, y, z, r]) => [...tilted(x, y, z), r]);

const clockWork: LiveDesign = {
  parts: () => [
    { geometry: hand(0.48, 0.1), look: 'plain', shadow: false },
    { geometry: hand(0.72, 0.065), look: 'plain', shadow: false },
    { geometry: disc(0.045, 10, BRASS, 0.04), look: 'glow' },
    // The pendulum, hanging from the origin.
    { geometry: merge([box(0.05, 1.7, 0.03, 0, -0.85, 0, BRASS), moved(disc(0.27, 18, 0xe0b452, 0.08), 0, -1.75, 0), moved(disc(0.17, 16, 0xf4cf72, 0.04), 0, -1.75, 0.05), moved(disc(0.05, 8, 0xfbe6a8, 0.03), -0.06, -1.69, 0.08)]), look: 'plain' },
    // One leaf of the little door, hinged at the origin and reaching towards +X.
    { geometry: merge([cut([[0, 0], [0.2, 0], [0.2, 0.47], [0.1, 0.44], [0, 0.32]], 0.03, CASE_LIGHT), moved(disc(0.022, 6, BRASS, 0.04), 0.16, 0.22, 0.02)]), look: 'plain', count: 2 },
    // The wooden bird, looking towards +Z from its perch.
    { geometry: bird(0xd8663a, 0xf2d8a0), look: 'plain' },
    { geometry: merge(face()), look: 'glow' },
    { geometry: shine(1.9, [0.075, 0.052, 0.022]), look: 'beam' },
    { geometry: hand(0.48, 0.1), look: 'glow' },
    { geometry: lump(), look: 'plain', count: 5 },
  ],
  move: (now, puppet, mind) => {
    snowed(now, puppet, 9, CLOCK_SNOW);
    const dusk = smoothstep(0.3, 0.65, now.dark);
    const centre = tilted(0, DIAL, 0);
    const z = HOOD + 0.05;
    if (dusk > 0) {
      puppet.put(6, 0, centre[0], centre[1], z + 0.012, 0, 0, TILT, 1, tone(0xffdca0, 0.35 + dusk * 0.6));
      puppet.put(7, 0, centre[0], centre[1], 0.82, 0, 0, 0, 1, tone(0xffffff, dusk));
    }
    const hours = ((now.hour % 12) + 12) % 12;
    // Hands tell the true time of the game.
    puppet.put(0, 0, centre[0], centre[1], z + 0.06, 0, 0, TILT - (hours / 12) * 6.2832);
    puppet.put(1, 0, centre[0], centre[1], z + 0.085, 0, 0, TILT - (hours % 1) * 6.2832);
    puppet.put(2, 0, centre[0], centre[1], z + 0.11, 0, 0, 0, 1, tone(BRASS, 1 - dusk * 0.4));
    const swing = Math.sin(now.time * Math.PI * 0.9) * 0.17;
    const hang = tilted(0, 4.4, 0);
    puppet.put(3, 0, hang[0], hang[1], 0.14, 0, 0, TILT + swing);
    // It strikes the full hour, and once for whoever comes.
    const hour = Math.floor(now.hour);
    if (mind.hour !== undefined && hour !== mind.hour && now.near < 90) {
      mind.left = hour % 12 || 12;
      mind.gap = 0;
      mind.show = Math.max(mind.show ?? 0, 4 + mind.left * 1.6);
    }
    mind.hour = hour;
    if (!mind.came && now.near < 24) {
      mind.came = 1;
      mind.left = 1;
      mind.gap = 0.5;
      mind.show = 6;
    } else if (now.near > 60) mind.came = 0;
    if ((mind.left ?? 0) > 0) {
      mind.gap -= now.dt;
      if (mind.gap <= 0) {
        puppet.say('strike', 1);
        mind.left--;
        mind.gap = 1.7;
      }
    }
    mind.show = Math.max(0, (mind.show ?? 0) - now.dt);
    mind.open = ease(mind.open ?? 0, mind.show > 0.6 ? 1 : 0, 4, now.dt);
    const open = mind.open;
    for (let k = 0; k < 2; k++) {
      const s = k ? -1 : 1;
      const at = tilted(s * 0.2, 6.98, 0);
      // Shut, the two leaves meet in the middle; open, they swing out.
      puppet.put(4, k, at[0], at[1], 0.56, 0, s > 0 ? Math.PI + open * 1.95 : -open * 1.95, s * TILT);
    }
    if (open > 0.05) {
      const bow = Math.max(0, Math.sin(now.time * 6)) * 0.35 * smoothstep(0.8, 1, open);
      const perch = tilted(0, 6.97, 0);
      puppet.put(5, 0, perch[0], perch[1], lerp(0.3, 0.82, smoothstep(0.3, 1, open)), bow, 0, TILT, smoothstep(0.05, 0.5, open) * 0.95);
    }
  },
};

export const live: Partial<Record<PropKind, LiveDesign>> = {
  chess: chessGame,
  robot,
  driveIn: cinema,
  carousel: merryGoRound,
  satellite,
  clock: clockWork,
};
