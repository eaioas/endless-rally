import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, TorusGeometry } from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng';
import type { PropKind } from '../../world/props';
import type { LiveDesign } from '../life/living';
import type { Part } from '../propShapes';
import { ball, bar, blob, box, cone, cyl, lying, merge, paint, ring } from '../shapes';
import { DARK, WOOD, part } from './common';

/**
 * What the later villages are proud of: a garmon that breathes, one lamp for everybody, a starling house like a
 * skyscraper, a dumpling on a fork and a pike that shows the wind. All face the road, +Z; left is +X.
 */

type V = [number, number, number];
const TAU = Math.PI * 2;
const GOLD = 0xe8b23c;
const BRASS = 0xc99a3e;
const IRON = 0x3a4144;
const PEARL = 0xf6f2e6;
const SNOW = 0xffffff;
const WHITE = new Color();
const tint = (k: number) => WHITE.setScalar(k);

/** A skin stretched over u × v; every point gets its colour from where it is and which way it faces. Smooth unless `flat`. */
function skin(nu: number, nv: number, at: (u: number, v: number) => V, colour: (u: number, v: number, n: { x: number; y: number; z: number }) => Color | number, flat = false): BufferGeometry {
  const points = new Float32Array((nu + 1) * (nv + 1) * 3);
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) points.set(at(i / nu, j / nv), (i * (nv + 1) + j) * 3);
  const index: number[] = [];
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j;
      const b = a + nv + 1;
      index.push(a, b + 1, b, a, a + 1, b + 1);
    }
  }
  let g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(points, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g = g.toNonIndexed();
  if (flat) g.computeVertexNormals();
  const colors = new Float32Array(index.length * 3);
  const { normal } = g.attributes;
  const c = new Color();
  const n = { x: 0, y: 0, z: 0 };
  index.forEach((k, i) => {
    [n.x, n.y, n.z] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
    const got = colour(Math.floor(k / (nv + 1)) / nu, (k % (nv + 1)) / nv, n);
    (typeof got === 'number' ? c.setHex(got) : c.copy(got)).toArray(colors, i * 3);
  });
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

/** A turned body around the Y axis from (radius, height) pairs. */
const turned = (profile: [number, number][], colour: number | ((y: number) => number), sides = 14, x = 0, z = 0) =>
  profile.slice(1).map(([r, y], i) => cyl(profile[i][0], r, y - profile[i][1], x, profile[i][1], z, typeof colour === 'number' ? colour : colour((y + profile[i][1]) / 2), sides));

/** A line through points. */
const line = (points: V[], r: number, colour: number) => points.slice(1).map((p, i) => bar(points[i], p, r, colour));

/** A sitting cat, about 0.9 high, looking along +Z and a little up. */
function cat(coat: number, pale: number): BufferGeometry {
  return merge([
    ball(0.27, 0, 0.3, -0.06, coat, 0.95, 1.15, 1),
    ball(0.17, 0, 0.3, 0.14, pale, 0.85, 1.25, 0.7),
    ball(0.2, 0, 0.72, 0.1, coat, 1.1, 0.95, 0.95),
    ball(0.08, 0, 0.67, 0.27, pale, 1.3, 0.8, 0.8, 0),
    ...[0.12, -0.12].flatMap((x) => [cone(0.08, 0.17, x, 0.84, 0.08, coat, 4), ball(0.038, x * 0.66, 0.77, 0.28, 0x9fd05a, 1, 1, 0.7, 0), ball(0.075, x, 0.05, 0.2, pale, 1, 0.8, 1.4, 0)]),
    ball(0.03, 0, 0.7, 0.33, 0xe8756a, 1, 1, 1, 0),
    ...line([[0.1, 0.08, -0.3], [0.36, 0.08, -0.16], [0.42, 0.1, 0.14], [0.3, 0.16, 0.32]], 0.055, coat),
  ]);
}

// The garmon.

/** Floor of its stage, height and depth of its boxes, where the bellows begin, how many folds. */
const FLOOR = 0.62;
const TALL = 4.15;
const DEEP = 1.9;
const FROM = -1.45;
const FOLDS = 9;
const LACQUER = 0xb5202c;
const LACQUER_DARK = 0x7d121c;
/** Where the pearl buttons of the keyboard sit. */
const KEYS: V[] = Array.from({ length: 19 }, (_, i): V => [-3.62 + (i % 2) * 0.34, FLOOR + 0.66 + i * 0.178, DEEP / 2 + 0.2]);

/** One of the two wooden ends of the garmon around x = 0 and its own middle height. */
function end(wide: number): BufferGeometry[] {
  const [w, h, d] = [wide / 2, TALL / 2, DEEP / 2];
  return [
    box(wide, TALL, DEEP - 0.16, 0, 0, 0, LACQUER),
    box(wide - 0.16, TALL - 0.16, DEEP, 0, 0, 0, LACQUER),
    // A raised panel in front and behind, framed in gold.
    ...[1, -1].flatMap((s) => [
      box(wide - 0.34, TALL - 0.34, 0.04, 0, 0, s * (d + 0.01), GOLD),
      box(wide - 0.46, TALL - 0.46, 0.06, 0, 0, s * (d + 0.02), LACQUER_DARK),
    ]),
    // Golden corners.
    ...[1, -1].flatMap((sx) => [1, -1].flatMap((sy) => [1, -1].flatMap((sz) => [
      box(0.34, 0.11, 0.11, sx * (w - 0.15), sy * (h - 0.03), sz * (d - 0.03), GOLD),
      box(0.11, 0.34, 0.11, sx * (w - 0.03), sy * (h - 0.15), sz * (d - 0.03), GOLD),
      box(0.11, 0.11, 0.3, sx * (w - 0.03), sy * (h - 0.03), sz * (d - 0.13), GOLD),
      ball(0.09, sx * (w - 0.04), sy * (h - 0.04), sz * (d - 0.02), 0xffd66a, 1, 1, 1, 0),
    ]))),
  ];
}

/** A golden flower of fretwork with eight petals. */
const flower = (x: number, y: number, z: number, r: number) => [
  ring(r, r * 0.09, x, y, z, GOLD),
  ...Array.from({ length: 8 }, (_, i) => ball(r * 0.34, x + Math.sin((i / 8) * TAU) * r * 0.56, y + Math.cos((i / 8) * TAU) * r * 0.56, z, i % 2 ? GOLD : 0xf4cf62, 0.62, 1.25, 0.3, 0).translate(0, 0, 0)),
  ball(r * 0.3, x, y, z + 0.03, PEARL, 1, 1, 0.6),
  ball(r * 0.12, x, y, z + 0.1, LACQUER, 1, 1, 0.6, 0),
];

function garmonStill(): Part[] {
  const y = FLOOR + TALL / 2;
  const d = DEEP / 2;
  const planks = Array.from({ length: 14 }, (_, i) => box(0.6, 0.14, 3.3, -3.96 + i * 0.61, FLOOR - 0.07, 0.15, i % 3 === 1 ? 0xb98a55 : i % 3 ? 0xa97c4c : 0xc69761));
  return [
    part('accordion', 'plain', [
      ...planks,
      box(8.56, 0.22, 3.34, 0, FLOOR - 0.25, 0.15, 0x7a5638),
      ...[-4, -2, 0, 2, 4].flatMap((x) => [1.6, -1.3].map((z) => box(0.34, FLOOR - 0.1, 0.34, x, (FLOOR - 0.5) / 2, z, 0x5d4029))),
      box(1.8, 0.14, 0.6, 0.2, 0.2, 2.15, 0xa97c4c),
      // The keyboard end with its neck of buttons.
      ...end(1.7).map((g) => g.translate(-2.3, y, 0)),
      box(0.78, TALL - 0.55, 0.22, -3.45, y - 0.05, d + 0.02, 0x241c1c),
      box(0.86, 0.14, 0.3, -3.45, y + TALL / 2 - 0.26, d + 0.02, GOLD),
      box(0.86, 0.14, 0.3, -3.45, y - TALL / 2 + 0.16, d + 0.02, GOLD),
      ...flower(-2.12, y + 0.72, d + 0.08, 0.55),
      ...flower(-2.12, y - 0.78, d + 0.08, 0.4),
      // Bars of the voice box behind the flowers.
      ...[-0.2, 0, 0.2].map((e) => box(0.08, 0.5, 0.04, -2.12 + e * 1.4, y - 0.04, d + 0.06, GOLD)),
      // The shoulder strap has slipped down to the boards.
      ...[1, -1].flatMap((s) => line([[-2.5, FLOOR + TALL + 0.02, s * 0.35], [-3.3, FLOOR + TALL + 0.06, s * 0.35], [-3.34, FLOOR + TALL - 0.1, s * 0.4]], 0.07, 0x6b3f26)),
      ...line([[-3.2, FLOOR + TALL, 0.35], [-3.55, FLOOR + TALL - 0.9, 0.2], [-4.02, FLOOR + 1.3, 0.55], [-3.95, FLOOR + 0.06, 1.1], [-3.2, FLOOR + 0.04, 1.6]], 0.09, 0x6b3f26),
      box(0.3, 0.34, 0.08, -4.02, FLOOR + 1.35, 0.55, BRASS, 0.3),
      // The player went for tea: his cap with a flower and his felt boots.
      cyl(0.4, 0.36, 0.2, 2.2, FLOOR, 1.35, 0x2f3b4a, 12),
      cyl(0.46, 0.4, 0.08, 2.2, FLOOR + 0.2, 1.35, 0x2f3b4a, 12),
      box(0.42, 0.04, 0.26, 2.2, FLOOR + 0.04, 1.76, DARK),
      ...Array.from({ length: 6 }, (_, i) => ball(0.085, 2.52 + Math.sin(i * 1.05) * 0.1, FLOOR + 0.26 + Math.cos(i * 1.05) * 0.1, 1.68, 0xe8455a, 1, 1, 0.5, 0)),
      ball(0.06, 2.52, FLOOR + 0.26, 1.73, 0xf7c92b, 1, 1, 1, 0),
      ...[3.3, 3.72].flatMap((x, i) => [cyl(0.17, 0.18, 0.62, x, FLOOR, 1.3 - i * 0.12, 0x8d8a86, 9), ball(0.19, x, FLOOR + 0.11, 1.48 - i * 0.12, 0x8d8a86, 0.95, 0.65, 1.3), cyl(0.19, 0.19, 0.08, x, FLOOR + 0.6, 1.3 - i * 0.12, 0xc8402b, 9)]),
      // Two lanterns on posts at the corners of the stage.
      ...[-4.1, 4.1].flatMap((x) => [box(0.12, 1.5, 0.12, x, FLOOR + 0.75, 1.65, DARK), cyl(0.24, 0.05, 0.22, x, FLOOR + 1.93, 1.65, IRON, 6), cyl(0.14, 0.18, 0.08, x, FLOOR + 1.48, 1.65, IRON, 6)]),
    ]),
    part('accordion', 'snow', [
      box(1.5, 0.14, 1.7, -2.3, FLOOR + TALL + 0.05, -0.05, SNOW),
      blob(0.5, -2.6, FLOOR + TALL + 0.1, -0.3, 0.45, SNOW),
      ...[[-3.6, -0.8, 0.6], [3.4, -0.6, 0.75], [0.4, -1.1, 0.5], [-1.2, 1.55, 0.35]].map(([x, z, r]) => blob(r, x, FLOOR - 0.02, z, 0.3, SNOW)),
    ]),
  ];
}

/** Half height and half depth of the bellows in the valleys and on the ridges. */
const PLEAT: V[] = [[-0.5, TALL / 2 - 0.56, DEEP / 2 - 0.5], [0, TALL / 2 - 0.1, DEEP / 2 - 0.08], [0.5, TALL / 2 - 0.56, DEEP / 2 - 0.5]];

/** The cloth of one fold, one metre wide: a ridge in the middle and valleys at both sides, one slope lit and one in shade. */
function fold(): BufferGeometry {
  const corner = ([x, h, d]: V, k: number): V => [x, [1, 1, -1, -1][k % 4] * h, [-1, 1, 1, -1][k % 4] * d];
  const [, h, d] = PLEAT[1];
  return merge([
    skin(2, 4, (u, v) => corner(PLEAT[Math.round(u * 2)], Math.round(v * 4)), (u) => (u < 0.5 ? 0xc4434c : 0x4a141c), true),
    // Metal shoes on the corners of the ridge.
    ...[1, -1].flatMap((sy) => [1, -1].map((sz) => box(0.42, 0.18, 0.18, 0, sy * (h - 0.03), sz * (d - 0.03), GOLD))),
  ]);
}

/** The bright tape over the edges of one fold: it draws the zigzag. White takes the colour of the fold. */
function tape(): BufferGeometry {
  const [, h, d] = PLEAT[1];
  return merge([
    ...[1, -1].flatMap((sy) => [1, -1].flatMap((sz) => line(PLEAT.map(([x, y, z]): V => [x, sy * y, sz * z]), 0.075, 0xffffff))),
    ...[1, -1].map((sz) => box(0.13, h * 2, 0.07, 0, 0, sz * d, 0xffffff)),
  ]);
}

/** The bass end, around its middle: it is pulled away and comes back. */
function bassEnd(): BufferGeometry {
  const w = 0.75;
  const d = DEEP / 2;
  return merge([
    ...end(1.5),
    ...flower(0, 1.05, d + 0.08, 0.38),
    ...Array.from({ length: 8 }, (_, i) => [ball(0.17, -0.22 + (i % 2) * 0.44, -1.25 + Math.floor(i / 2) * 0.44, d + 0.1, i === 3 ? LACQUER : PEARL, 1, 1, 0.6), ring(0.19, 0.035, -0.22 + (i % 2) * 0.44, -1.25 + Math.floor(i / 2) * 0.44, d + 0.07, GOLD)]).flat(),
    // The strap the left hand goes through.
    box(0.09, 2.5, 0.5, w + 0.22, 0, 0, 0x6b3f26),
    box(0.11, 0.9, 0.62, w + 0.23, 0, 0, 0x85502f),
    ...[1.3, -1.3].flatMap((y) => [box(0.3, 0.2, 0.6, w + 0.1, y, 0, 0x6b3f26), ball(0.09, w + 0.28, y, 0.18, GOLD, 1, 1, 1, 0), ball(0.09, w + 0.28, y, -0.18, GOLD, 1, 1, 1, 0)]),
    // Air button.
    cyl(0.14, 0.14, 0.12, 0.3, TALL / 2, 0.3, PEARL, 10),
  ]);
}

/** A golden note that rises from the music. */
const note = () => merge([ball(0.15, 0, 0, 0, 0xffffff, 1.25, 0.9, 0.7), box(0.05, 0.55, 0.05, 0.16, 0.26, 0, 0xffffff), box(0.2, 0.09, 0.05, 0.25, 0.49, 0, 0xffffff, -0.5)]);

/** A cat curled up asleep, about 1 m across. */
const sleeper = () => merge([
  ball(0.42, 0, 0.22, 0, 0xd98c3c, 1.25, 0.66, 1),
  ball(0.22, 0.4, 0.24, 0.24, 0xe39a45, 1.05, 0.95, 1),
  ...[0.3, 0.52].map((x) => cone(0.085, 0.17, x, 0.39, 0.22, 0xd98c3c, 4)),
  ball(0.1, 0.44, 0.17, 0.42, 0xf6ead6, 1.3, 0.8, 0.8, 0),
  ...[0.36, 0.53].map((x) => box(0.09, 0.02, 0.02, x, 0.27, 0.45, DARK)),
  ...line([[-0.45, 0.14, 0.1], [-0.3, 0.1, 0.42], [0.05, 0.09, 0.47], [0.3, 0.09, 0.45]], 0.08, 0xc97b30),
  ...[-0.22, 0, 0.2].map((x) => box(0.09, 0.05, 0.62, x, 0.49 - Math.abs(x) * 0.2, -0.02, 0xb8702c)),
]);

const garmon: LiveDesign = {
  parts: () => [
    { geometry: fold(), look: 'plain', count: FOLDS },
    { geometry: bassEnd(), look: 'plain' },
    { geometry: ball(0.115, 0, 0, 0, PEARL, 1, 1, 0.75), look: 'plain', count: KEYS.length, shadow: false },
    { geometry: note(), look: 'glow', count: 4 },
    { geometry: sleeper(), look: 'soft' },
    { geometry: merge([-4.1, 4.1].map((x) => cyl(0.17, 0.2, 0.38, x, FLOOR + 1.56, 1.65, 0xffffff, 6))), look: 'lamp' },
    { geometry: merge([box(1.4, 0.14, 1.7, 0, 0.06, -0.05, SNOW), blob(0.45, 0.15, 0.1, 0.2, 0.45, SNOW)]), look: 'soft' },
    { geometry: tape(), look: 'plain', count: FOLDS },
  ],
  move: (now, puppet, mind) => {
    const awake = smoothstep(46, 26, now.near);
    // Breathes all the time; with somebody near it takes it seriously.
    mind.air = (mind.air ?? 0) + now.dt * lerp(0.9, 1.55, awake);
    mind.deep = (mind.deep ?? 0) + (awake - (mind.deep ?? 0)) * Math.min(1, now.dt * 1.5);
    const pull = 0.5 - 0.5 * Math.cos(mind.air);
    const gap = lerp(2.55, 2.2, mind.deep) + pull * lerp(0.45, 1.25, mind.deep);
    const open = 0.02 + pull * lerp(0.03, 0.13, mind.deep);
    const middle = FLOOR + TALL / 2;
    const reach = gap + Math.sin(open) * TALL * 0.5;
    const colours = [0xff3a44, 0xffc23a, 0x3a9ad8];
    for (let i = 0; i < FOLDS; i++) {
      const t = (i + 0.5) / FOLDS;
      const wide: V = [(reach / FOLDS) * 1.04, 1, 1];
      puppet.put(0, i, FROM + reach * t, middle, 0, 0, 0, -open * t, wide);
      puppet.put(7, i, FROM + reach * t, middle, 0, 0, 0, -open * t, wide, colours[i % 3]);
    }
    const bx = FROM + reach + 0.73;
    puppet.put(1, 0, bx, middle, 0, 0, 0, -open);
    // With every half of a breath another chord: three keys go down.
    const breath = Math.floor(mind.air / Math.PI);
    if (breath !== mind.breath) {
      mind.breath = breath;
      // One sound lasts a whole breath and starts when the pull does.
      if (awake > 0.3 && breath % 2 === 0) puppet.say('bellows', 0.75 * awake, 0, 3, 1);
    }
    const down = Math.sin((mind.air / Math.PI - breath) * Math.PI) ** 0.3;
    for (let i = 0; i < KEYS.length; i++) {
      const pressed = awake > 0.3 && (i === (breath * 7 + 2) % KEYS.length || i === (breath * 7 + 6) % KEYS.length || i === (breath * 5 + 11) % KEYS.length);
      const [x, y, z] = KEYS[i];
      puppet.put(2, i, x, y, z - (pressed ? 0.11 * down : 0));
    }
    // Notes float up out of the bellows.
    for (let i = 0; i < 4; i++) {
      const t = (now.time * 0.22 + i * 0.25) % 1;
      const k = Math.sin(t * Math.PI) ** 0.5 * mind.deep;
      if (k < 0.05) continue;
      puppet.put(3, i, FROM + 0.4 + i * 0.66 + Math.sin(t * 5 + i * 2) * 0.35, FLOOR + TALL + 0.3 + t * 2.4, 0.3 + Math.sin(i * 3) * 0.4, 0, 0, Math.sin(t * 6 + i) * 0.3, k, i % 2 ? 0xffd86a : 0xfff0c0);
    }
    if (now.winter < 0.5 && now.rain < 0.3) puppet.put(4, 0, -2.3, FLOOR + TALL - 0.02, 0.15, 0, 0.25, 0, [1, 1 + Math.sin(now.time * 1.7) * 0.05, 1]);
    puppet.put(5, 0, 0, 0, 0);
    if (now.winter > 0.5) puppet.put(6, 0, bx + Math.sin(open) * (TALL / 2), middle + TALL / 2, 0, 0, 0, -open);
  },
};

// The one lamp of the village.

/** Outline of the glass: radius by height. */
const GLASS: [number, number][] = [[1.12, 2.75], [1.2, 3.25], [1.55, 3.85], [2.18, 4.55], [2.72, 5.35], [2.95, 6.25], [2.82, 7.15], [2.4, 7.95], [1.68, 8.6], [0.85, 8.98], [0.02, 9.1]];
/** The glass at a share of its height, a little inside or outside. */
function glassAt(v: number): [number, number] {
  const p = clamp(v, 0, 0.9999) * (GLASS.length - 1);
  const i = Math.floor(p);
  return [lerp(GLASS[i][0], GLASS[i + 1][0], p - i), lerp(GLASS[i][1], GLASS[i + 1][1], p - i)];
}
const HEART = 6.3;

/** The rim of the glass as seen from the front (+Z): light gathers at the edge and fades inwards. */
function rimLight(): BufferGeometry {
  const c = new Color();
  return merge([1, -1].map((s) => skin(
    20,
    3,
    (u, v) => {
      const [r, y] = glassAt(u);
      const k = [1.005, 0.965, 0.86, 0.66][Math.round(v * 3)];
      return [s * r * k, HEART + (y - HEART) * (0.4 + 0.6 * k), 0];
    },
    (_u, v) => c.setRGB(0.5, 0.66, 0.78).multiplyScalar([0.75, 0.4, 0.12, 0][Math.round(v * 3)]),
  )));
}

/** The thin edge of the glass and two streaks of light that lie on it. */
function glints(): BufferGeometry {
  const at = (s: number, k: number, lift: number) => (i: number): V => {
    const [r, y] = glassAt(i);
    return [s * r * k, y, lift * r];
  };
  const run = (from: number, to: number, f: (i: number) => V, r: number, colour: number) => line(Array.from({ length: 9 }, (_, i) => f(lerp(from, to, i / 8))), r, colour);
  return merge([
    ...[1, -1].flatMap((s) => run(0, 1, at(s, 1, 0), 0.034, 0xdcebf2)),
    // Streaks: a long one on the upper left shoulder and a short one below on the right.
    ...[[-1, 0.42, 0.8, 0.82, 0.075], [-1, 0.34, 0.37, 0.82, 0.075], [1, 0.3, 0.46, 0.8, 0.045]].flatMap(([s, from, to, k, r]) => run(from, to, at(s, k, 0.58), r, 0xffffff)),
  ]);
}

/** The body of the glass: light in the air, more of it low and near the edges. */
const shell = (scale: number, r: number, g: number, b: number) => {
  const c = new Color();
  return skin(20, 16, (u, v) => {
    const [rad, y] = glassAt(v);
    return [Math.sin(u * TAU) * rad * scale, HEART + (y - HEART) * scale, Math.cos(u * TAU) * rad * scale];
  }, () => c.setRGB(r, g, b));
};

/** A soft shine around the glass: one disc, turned to whoever looks, fading to nothing without a single edge. */
function halo(): BufferGeometry {
  const c = new Color();
  return skin(40, 12, (u, v) => {
    const r = 2 + v * 4.6;
    return [Math.sin(u * TAU) * r, Math.cos(u * TAU) * r, 0];
  }, (_u, v) => c.setRGB(1, 0.68, 0.3).multiplyScalar(0.13 * (1 - v) ** 2.2));
}

/** Warm light on the ground around. */
function pool(): BufferGeometry {
  const c = new Color();
  const radii = [2, 4.5, 8, 11.5, 15];
  return skin(28, 4, (u, v) => {
    const r = radii[Math.round(v * 4)];
    return [Math.sin(u * TAU) * r, 0.22, Math.cos(u * TAU) * r];
  }, (_u, v) => c.setRGB(1, 0.66, 0.28).multiplyScalar([0.3, 0.2, 0.1, 0.035, 0][Math.round(v * 4)]));
}

/** The glowing thread: a coil stretched in a crown around the top of the stem. */
function thread(): BufferGeometry {
  const points: V[] = [];
  for (let i = 0; i <= 72; i++) {
    const t = i / 72;
    const a = t * Math.PI * 1.7 - Math.PI * 0.85;
    const coil = t * TAU * 14;
    points.push([Math.sin(a) * 1.25 + Math.sin(a) * Math.cos(coil) * 0.11, HEART + 0.12 - Math.cos(a * 2.4) * 0.22 + Math.sin(coil) * 0.11, Math.cos(a) * 0.55 + Math.cos(a) * Math.cos(coil) * 0.11]);
  }
  return merge(line(points, 0.052, 0xffffff));
}

/** A ladder that leans on the glass from +X, where it is widest. */
function ladder(): BufferGeometry[] {
  const at = (t: number, side: number): V => [4.6 - 1.62 * t, 6.5 * t, side * (0.5 - 0.14 * t)];
  return [
    bar(at(0, 1), at(1, 1), 0.075, 0xc69a62),
    bar(at(0, -1), at(1, -1), 0.075, 0xc69a62),
    ...Array.from({ length: 11 }, (_, i) => bar(at(0.07 + i * 0.086, 1), at(0.07 + i * 0.086, -1), 0.05, 0xc69a62)),
    box(0.16, 0.08, 0.62, 3.91, 2.82, 0, 0xd8382b),
    box(0.05, 0.7, 0.56, 4.02, 2.48, 0, 0xd8382b, 0.1),
    box(0.05, 0.34, 0.34, 3.82, 2.66, 0, 0xc8402b, -0.2),
  ];
}

function lampStill(): Part[] {
  const hooks = [-0.85, -0.3, 0.3, 0.85].map((t): V => {
    const a = t * Math.PI * 0.85;
    return [Math.sin(a) * 1.25, HEART + 0.12 - Math.cos(a * 2.4) * 0.22, Math.cos(a) * 0.55];
  });
  const brass = (y: number) => (Math.floor(y * 4) % 2 ? BRASS : 0xdfb455);
  return [
    part('bigLamp', 'plain', [
      // A cradle of timber: two frames crossed, on a floor of beams.
      ...[0, Math.PI / 2].flatMap((turn) => [
        box(5, 0.32, 0.55, 0, 0.14, 0, 0x8a6a45).rotateY(turn),
        ...[1, -1].flatMap((s) => [
          bar([s * 2.25, 0.25, 0], [s * 1.16, 2.0, 0], 0.17, 0x9a6b3f).rotateY(turn),
          box(0.55, 0.3, 0.5, s * 1.36, 2.05, 0, 0xb98a55).rotateY(turn),
          box(0.3, 1.7, 0.34, s * 1.38, 1.05, 0, 0x7a5638).rotateY(turn),
        ]),
      ]),
      // The brass screw base with its thread, and the dark foot it stands on.
      cyl(0.5, 0.62, 0.3, 0, 0.3, 0, 0x2b2f31, 14),
      cyl(0.62, 0.98, 0.3, 0, 0.6, 0, 0x2b2f31, 14),
      ...turned([[0.98, 0.9], [1.06, 1.1], [1.06, 2.5], [1.2, 2.68], [1.14, 2.86]], brass, 16),
      ...[1.22, 1.55, 1.88, 2.21].map((y, i) => paint(new TorusGeometry(1.09, 0.1, 5, 20).rotateX(Math.PI / 2 + 0.05).rotateY(i * 0.8).translate(0, y, 0), 0xf0cd72)),
      // Inside: the glass stem and the wires that hold the thread.
      ...turned([[0.36, 2.8], [0.11, 3.5], [0.08, 4.9], [0.17, 5.05], [0.05, 5.25]], (y) => (y > 4.9 ? 0xe6f2f6 : 0xcfe2ea), 8),
      ...hooks.flatMap((h) => line([[0, 4.98, 0], [h[0] * 0.5, 5.35, h[2] * 0.5], h], 0.022, 0x6d6459)),
      bar([0.1, 2.8, 0], [1.22, HEART - 0.1, -0.1], 0.026, 0x6d6459),
      bar([-0.1, 2.8, 0], [-1.22, HEART - 0.1, -0.1], 0.026, 0x6d6459),
      // The ladder of the one who polishes it, with his cloth over a rung.
      ...ladder().map((g) => g.rotateY(-0.85)),
      // A bucket of water with a brush, and a stool.
      cyl(0.3, 0.4, 0.62, 3.4, 0, 2.1, 0x8c989c, 12),
      cyl(0.41, 0.41, 0.06, 3.4, 0.56, 2.1, 0x6d7678, 12),
      cyl(0.36, 0.36, 0.02, 3.4, 0.61, 2.1, 0x8fc6d8, 12),
      paint(new TorusGeometry(0.4, 0.025, 4, 10, Math.PI).translate(3.4, 0.62, 2.1), IRON),
      box(0.42, 0.14, 0.2, 3.52, 0.68, 2.2, WOOD, 0.4),
      // The great switch on its post, and the cable.
      box(0.16, 1.2, 0.16, -3.6, 0.6, 1.5, 0x7a5638),
      box(0.8, 1.0, 0.3, -3.6, 1.6, 1.55, 0x4d6f8f),
      box(0.62, 0.8, 0.04, -3.6, 1.6, 1.72, 0xf1ede2),
      ...[-0.15, 0.15].map((e) => box(0.09, 0.14, 0.08, -3.6 + e, 1.35, 1.76, BRASS)),
      bar([-3.75, 1.35, 1.8], [-3.6, 1.9, 2.05], 0.035, BRASS),
      bar([-3.45, 1.35, 1.8], [-3.6, 1.9, 2.05], 0.035, BRASS),
      lying(0.09, 0.42, -3.6, 1.94, 2.07, 'x', 0x1b2a2d, 8),
      ball(0.08, -3.6, 1.95, 1.75, 0xd8382b, 1, 1, 1, 0),
      ...line([[-3.6, 1.1, 1.45], [-3.5, 0.1, 1.2], [-2.6, 0.08, 1.9], [-1.4, 0.08, 1.5], [-0.8, 0.3, 0.7], [-0.55, 0.62, 0.3]], 0.085, 0x26282a),
    ]),
    part('bigLamp', 'snow', [
      ...[[2.1, 0], [-2.1, 0], [0, 2.1], [0, -2.1]].map(([x, z]) => blob(0.55, x, 0.28, z, 0.35, SNOW)),
      box(0.84, 0.14, 0.4, -3.6, 2.17, 1.55, SNOW),
      blob(0.7, -1.9, 0.0, -1.8, 0.4, SNOW),
      blob(0.6, 2.2, 0.0, -1.4, 0.4, SNOW),
    ]),
  ];
}

const moth = () => merge([box(0.05, 0.05, 0.2, 0, 0, 0, 0x8a7a66), ...[1, -1].map((s) => box(0.17, 0.015, 0.15, s * 0.1, 0.02, 0, 0xffffff, s * 0.35))]);
/** A four-pointed star of light. */
const spark = () => merge([box(0.05, 0.8, 0.02, 0, 0, 0, 0xffffff), box(0.6, 0.05, 0.02, 0, 0, 0, 0xffffff), box(0.16, 0.16, 0.02, 0, 0, 0, 0xffffff, 0.785)]);

const bigLamp: LiveDesign = {
  parts: () => [
    { geometry: thread(), look: 'glow' },
    { geometry: rimLight(), look: 'beam' },
    { geometry: glints(), look: 'glow' },
    { geometry: merge([shell(1, 0.018, 0.03, 0.045), shell(0.985, 0.01, 0.018, 0.028)]), look: 'beam' },
    { geometry: merge([shell(0.97, 0.2, 0.12, 0.035), shell(0.6, 0.18, 0.12, 0.04), shell(0.34, 0.16, 0.12, 0.06)]), look: 'beam' },
    { geometry: halo(), look: 'beam' },
    { geometry: pool(), look: 'beam' },
    { geometry: moth(), look: 'glow', count: 7 },
    { geometry: spark(), look: 'glow' },
  ],
  move: (now, puppet, mind) => {
    // Switched on at dusk; it warms up slowly, as big things do.
    mind.on = mind.on ?? smoothstep(0.3, 0.55, now.dark);
    mind.on += clamp(smoothstep(0.3, 0.55, now.dark) - mind.on, -now.dt * 0.4, now.dt * 0.4);
    const on = mind.on;
    const breathe = 1 + Math.sin(now.time * 1.3) * 0.025 + Math.sin(now.time * 3.1) * 0.012;
    // The edge of the glass is drawn towards whoever looks.
    const face = Math.atan2(now.carX, now.carZ);
    puppet.put(0, 0, 0, 0, 0, 0, 0, 0, 1, WHITE.setRGB(lerp(0.3, 1.0, on), lerp(0.19, 0.8, on), lerp(0.1, 0.42, on)));
    if (on > 0.05) {
      // A second, thicker copy makes the thread blaze.
      puppet.put(4, 0, 0, 0, 0, 0, 0, 0, 1, tint(on * breathe));
      puppet.put(5, 0, 0, HEART, 0, 0, face, 0, breathe, tint(on));
      puppet.put(6, 0, 0, 0, 0, 0, 0, 0, 1, tint(on * breathe));
    }
    puppet.put(1, 0, 0, 0, 0, 0, face, 0, 1, WHITE.setRGB(1, lerp(1, 0.75, on), lerp(1, 0.4, on)));
    puppet.put(2, 0, 0, 0, 0, 0, face, 0, 1, WHITE.setRGB(lerp(1 - now.dark * 0.6, 1, on), lerp(1 - now.dark * 0.55, 0.82, on), lerp(1 - now.dark * 0.45, 0.5, on)));
    if (on < 0.9) puppet.put(3, 0, 0, 0, 0, 0, 0, 0, 1, tint((1 - on) * (1 - now.dark * 0.6)));
    // Moths come to the light in the warm half of the year and hide from rain.
    if (on > 0.5 && now.winter < 0.3 && now.rain < 0.2) {
      for (let i = 0; i < 7; i++) {
        const a = now.time * (0.7 + (i % 3) * 0.22) * (i % 2 ? 1 : -1) + i * 2.4;
        const r = 3.4 + Math.sin(now.time * 1.1 + i * 3) * 0.6;
        const y = HEART + Math.sin(now.time * 0.8 + i * 1.7) * 2.2;
        const flap = 0.55 + 0.45 * Math.abs(Math.sin(now.time * 9 + i));
        puppet.put(7, i, Math.sin(a) * r, y, Math.cos(a) * r, 0, a + (i % 2 ? 1.57 : -1.57), 0, [flap, 1, 1], 0xf2e6c8);
      }
    }
    // By day the sun finds the glass now and then.
    const t = (now.time / 3.7) % 1;
    if (on < 0.5 && t < 0.18 && now.rain < 0.2) {
      const [r, y] = glassAt(0.72);
      const k = Math.sin((t / 0.18) * Math.PI) ** 2;
      const x = -r * 0.62;
      const z = r * 0.82;
      puppet.put(8, 0, x * Math.cos(face) + z * Math.sin(face), y, z * Math.cos(face) - x * Math.sin(face), 0, face, t * 3, k * 1.1);
    }
  },
};

// The starling house with storeys.

interface Flat {
  x: number;
  y: number;
  w: number;
  h: number;
  d: number;
  lean: number;
  turn: number;
  colour: number;
  roof: number;
}
const PINKS = [0xe4a05c, 0x6fa8b8, 0xd9d0b4, 0xc95f4a, 0x8cae62, 0xe8c14e, 0x9c86b8, 0x5f93c2, 0xd98a9a];
/** The storeys of the middle column, from the bottom. */
const TOWER: Flat[] = [
  [0, 1.15, 2.1, 1.35, 0.02], [0.14, 2.62, 1.8, 1.3, -0.05], [-0.1, 4.05, 1.95, 1.25, 0.04], [0.06, 5.46, 1.6, 1.3, -0.07], [-0.16, 6.9, 1.75, 1.2, 0.06], [0.08, 8.24, 1.45, 1.2, -0.03], [-0.04, 9.58, 1.3, 1.15, 0.08],
].map(([x, y, w, h, lean], i) => ({ x, y, w, h, d: w * 0.82, lean, turn: [0.04, -0.14, 0.1, -0.06, 0.16, -0.12, 0.05][i], colour: PINKS[i], roof: i % 2 ? 0xa8452f : 0x4f6d7a }));
/** Flats that stick out at the sides. */
const WINGS: Flat[] = [
  [-1.62, 2.95, 1.15, 1.0, 0.09], [1.58, 4.5, 1.1, 1.05, -0.08], [-1.46, 6.55, 1.0, 0.95, -0.06], [1.34, 7.95, 0.95, 0.9, 0.1],
].map(([x, y, w, h, lean], i) => ({ x, y, w, h, d: w * 0.95, lean, turn: i % 2 ? -0.22 : 0.22, colour: PINKS[(i * 2 + 7) % 9], roof: i % 2 ? 0x4f6d7a : 0xa8452f }));
const FLATS = [...TOWER, ...WINGS];
/** A point on a flat: across, up and forward from its middle. */
const on = (f: Flat, x: number, y: number, z: number): V => {
  const [rx, ry] = [x * Math.cos(f.lean) - y * Math.sin(f.lean), x * Math.sin(f.lean) + y * Math.cos(f.lean)];
  return [f.x + rx * Math.cos(f.turn) + z * Math.sin(f.turn), f.y + ry, z * Math.cos(f.turn) - rx * Math.sin(f.turn)];
};
const HOLES: { flat: Flat; x: number; at: V }[] = FLATS.flatMap((f, i) => (i < 3 ? [-0.42, 0.42] : [i % 2 ? 0.14 : -0.14]).map((x) => ({ flat: f, x, at: on(f, x, 0.1, f.d / 2) })));
/** Where starlings like to sit: the pegs under the holes, the rails and the ridge. */
const PERCHES: V[] = [
  ...[1, 4, 6, 8, 10].map((i): V => { const h = HOLES[i]; const p = on(h.flat, h.x, -0.22, h.flat.d / 2 + 0.28); return [p[0], p[1] + 0.04, p[2]]; }),
  on(TOWER[6], 0, 1.33, 0.2),
  [-2.8, 5.62, 0.45],
  on(TOWER[2], 0.75, -0.12, TOWER[2].d / 2 + 0.55),
  on(WINGS[1], 0.3, 0.93, 0.2),
];

/** A pitched roof over a flat, ridge running from front to back; `up` = lifted above the eaves. */
function pitched(f: Flat, rise: number, over: number, colour: number, lift = 0): BufferGeometry[] {
  return [1, -1].map((s) => {
    const half = f.w / 2 + over;
    const long = Math.hypot(half, rise);
    const g = paint(new CylinderGeometry(1, 1, 1, 4).rotateY(Math.PI / 4).scale(long / Math.SQRT2, 0.11 / 1, (f.d + over * 2) / Math.SQRT2), colour);
    g.rotateZ(-s * Math.atan2(rise, half)).translate(s * half * 0.5, f.h / 2 + rise * 0.5 + lift, 0);
    return g.rotateZ(f.lean).rotateY(f.turn).translate(f.x, f.y, 0);
  });
}

/** The front and back of a roof space. */
function gableOf(f: Flat, rise: number, colour: number): BufferGeometry {
  const g = paint(new CylinderGeometry(0.001, 1, 1, 4).rotateY(Math.PI / 4).scale(f.w / Math.SQRT2, rise, f.d / Math.SQRT2), colour);
  // A pyramid squeezed to a ridge: the two points of its top are pulled apart from front to back.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setZ(i, p.getZ(i) >= 0 ? f.d / 2 : -f.d / 2);
  return g.translate(0, f.h / 2 + rise / 2, 0).rotateZ(f.lean).rotateY(f.turn).translate(f.x, f.y, 0);
}

function towerStill(): Part[] {
  const flatBody = (f: Flat) => {
    const place = (g: BufferGeometry) => g.rotateZ(f.lean).rotateY(f.turn).translate(f.x, f.y, 0);
    return [
      place(box(f.w, f.h, f.d, 0, 0, 0, f.colour)),
      // Sill boards below and above, and boards on the front corners.
      place(box(f.w + 0.14, 0.09, f.d + 0.14, 0, -f.h / 2, 0, 0xf1ede2)),
      ...[1, -1].map((s) => place(box(0.09, f.h, 0.09, s * (f.w / 2 - 0.03), 0, f.d / 2, 0xf1ede2))),
    ];
  };
  const hole = (h: (typeof HOLES)[number]) => {
    const f = h.flat;
    const place = (g: BufferGeometry) => g.rotateZ(f.lean).rotateY(f.turn).translate(f.x, f.y, 0);
    return [
      place(ring(0.25, 0.055, h.x, 0.1, f.d / 2 + 0.03, 0xf6f1e4)),
      place(lying(0.23, 0.04, h.x, 0.1, f.d / 2 + 0.01, 'z', 0x241a14, 12)),
      place(lying(0.035, 0.34, h.x, -0.25, f.d / 2 + 0.15, 'z', 0x8a6a45, 6)),
    ];
  };
  const top = TOWER[6];
  const rail = (f: Flat, y: number) => [
    box(f.w + 0.8, 0.09, 0.62, 0, 0, 0, 0xb98a55).translate(f.x, y, f.d / 2 + 0.3),
    box(f.w + 0.8, 0.06, 0.06, f.x, y + 0.42, f.d / 2 + 0.58, 0xf1ede2),
    ...Array.from({ length: 8 }, (_, i) => box(0.05, 0.42, 0.05, f.x + (i / 7 - 0.5) * (f.w + 0.72), y + 0.21, f.d / 2 + 0.58, 0xf1ede2)),
    ...[1, -1].map((s) => bar([f.x + s * f.w * 0.42, y - 0.5, f.d / 2], [f.x + s * f.w * 0.5, y, f.d / 2 + 0.52], 0.05, 0x8a6a45)),
  ];
  const ladderAt = (from: V, to: V) => {
    const steps = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.27);
    const side = (e: number) => bar([from[0] + e, from[1], from[2]], [to[0] + e, to[1], to[2]], 0.035, 0xc69a62);
    return [side(-0.17), side(0.17), ...Array.from({ length: steps }, (_, i) => {
      const t = (i + 0.5) / steps;
      return box(0.34, 0.045, 0.05, lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t), 0xc69a62);
    })];
  };
  return [
    part('birdTower', 'plain', [
      // The trunk it all stands on, with braces.
      cyl(0.4, 0.3, 1.2, 0, -0.3, 0, 0x6a5443, 8),
      ...[0, 1, 2, 3].map((i) => bar([Math.sin(i * 1.57 + 0.785) * 1.35, 0, Math.cos(i * 1.57 + 0.785) * 1.1], [Math.sin(i * 1.57 + 0.785) * 0.55, 0.65, Math.cos(i * 1.57 + 0.785) * 0.45], 0.1, 0x7a5638)),
      ...FLATS.flatMap(flatBody),
      ...HOLES.flatMap(hole),
      // Ledges of roof between the storeys.
      ...TOWER.slice(0, 6).map((f) => box(f.w + 0.42, 0.1, f.d + 0.42, 0, f.h / 2 + 0.03, 0, f.roof).rotateZ(f.lean).rotateY(f.turn).translate(f.x, f.y, 0)),
      // Struts under the flats that stick out, and their own roofs.
      ...WINGS.flatMap((f) => [bar([f.x * 0.45, f.y - f.h / 2 - 0.6, 0.15], [f.x, f.y - f.h / 2, 0.15], 0.07, 0x7a5638), gableOf(f, 0.42, f.colour), ...pitched(f, 0.42, 0.17, f.roof, 0.04)]),
      // The top: a steep roof, a chimney, a spire with a flag and a sun window.
      gableOf(top, 0.8, top.colour),
      ...pitched(top, 0.8, 0.24, 0xc8402b, 0.05),
      box(0.22, 0.55, 0.22, top.x + 0.4, top.y + 1.05, -0.2, 0x9b5a45),
      box(0.3, 0.09, 0.3, top.x + 0.4, top.y + 1.35, -0.2, DARK),
      cyl(0.045, 0.03, 1.0, top.x - 0.12, top.y + 1.3, 0, IRON, 5),
      ball(0.1, top.x - 0.12, top.y + 2.34, 0, GOLD),
      box(0.55, 0.3, 0.025, top.x + 0.17, top.y + 2.06, 0, 0xf2b632),
      ...rail(TOWER[2], 3.38),
      ...rail(TOWER[4], 6.27),
      // Zigzag of ladders from the grass to the upper balcony.
      ...ladderAt([1.9, 0, 1.3], [0.8, 3.42, 1.4]),
      ...ladderAt([-0.5, 3.45, 1.45], [0.55, 6.3, 1.15]),
      // Washing for birds on a line to a pole.
      cyl(0.09, 0.06, 6.0, -2.9, -0.2, 0.4, 0x8a6a45, 6),
      box(0.5, 0.07, 0.07, -2.8, 5.55, 0.45, 0x8a6a45),
      bar([-2.9, 5.5, 0.45], [-0.95, 5.15, 0.85], 0.014, DARK),
      ...([[0.2, 0xd8382b, 0.34], [0.38, PEARL, 0.24], [0.55, 0x3f7fa6, 0.3], [0.72, 0xf7c92b, 0.2], [0.86, 0x4d8f5f, 0.26]] as const).flatMap(([t, colour, w], i) => {
        const [x, y, z] = [lerp(-2.9, -0.95, t), lerp(5.5, 5.15, t), lerp(0.45, 0.85, t)];
        const cloth = [box(w, i % 2 ? 0.26 : 0.36, 0.035, x, y - (i % 2 ? 0.17 : 0.21), z, colour, -0.1)];
        // Little shirts have sleeves, socks have heels.
        cloth.push(...(i % 2 ? [box(w * 0.7, 0.09, 0.04, x + w * 0.4, y - 0.29, z, colour)] : [1, -1].map((s) => box(0.13, 0.1, 0.035, x + s * (w / 2 + 0.04), y - 0.11, z, colour, s * -0.6))));
        return [...cloth, box(0.035, 0.11, 0.06, x, y - 0.02, z, 0xc69a62)];
      }),
      // A letter box and a door for those who walk.
      box(0.42, 0.34, 0.26, 0.55, 1.0, 1.02, 0x3f7fa6),
      box(0.3, 0.03, 0.02, 0.55, 1.07, 1.16, DARK),
      box(0.52, 0.8, 0.08, -0.45, 0.93, TOWER[0].d / 2 + 0.03, 0x6b4a30),
      ball(0.05, -0.28, 0.9, TOWER[0].d / 2 + 0.09, GOLD, 1, 1, 1, 0),
    ]),
    part('birdTower', 'bush', [blob(0.55, -1.2, 0.2, 0.9, 0.8, 0xf0f0f0), blob(0.42, -0.6, 0.1, 1.25, 0.8, 0xffffff), blob(0.6, 1.25, 0.15, -0.8, 0.8, 0xe4e4e4), blob(0.35, 1.3, 0.05, 1.1, 0.8, 0xffffff)]),
    part('birdTower', 'snow', [
      ...pitched(top, 0.8, 0.27, SNOW, 0.17),
      ...WINGS.flatMap((f) => pitched(f, 0.42, 0.19, SNOW, 0.15)),
      ...TOWER.slice(0, 6).map((f) => box(f.w + 0.44, 0.09, f.d + 0.44, 0, f.h / 2 + 0.11, 0, SNOW).rotateZ(f.lean).rotateY(f.turn).translate(f.x, f.y, 0)),
      box(2.5, 0.07, 0.5, TOWER[2].x, 3.46, TOWER[2].d / 2 + 0.32, SNOW),
      blob(0.9, -0.9, 0.0, 0.8, 0.35, SNOW),
      blob(0.8, 1.0, 0.0, -0.7, 0.35, SNOW),
    ]),
  ];
}

/** A starling: dark with a green shine, a yellow beak. Looks along +Z, its feet at 0. */
const starling = () => merge([
  ball(0.17, 0, 0.2, -0.02, 0x2a3040, 0.95, 0.95, 1.35),
  ball(0.11, 0, 0.19, 0.11, 0x2f4a48, 1, 1.05, 0.9, 0),
  ball(0.11, 0, 0.36, 0.17, 0x33294a),
  cone(0.042, 0.17, 0, 0, 0, 0xf2c23c, 4).rotateX(Math.PI / 2).translate(0, 0.35, 0.26),
  ...[0.075, -0.075].flatMap((x) => [ball(0.022, x, 0.4, 0.23, 0xffffff, 1, 1, 1, 0), box(0.025, 0.13, 0.025, x * 0.7, 0.05, 0.02, 0xd98a3a)]),
  box(0.12, 0.035, 0.26, 0, 0.21, -0.31, 0x1c2130),
]);
const wing = () => merge([box(0.3, 0.028, 0.18, 0.15, 0, 0, 0x28304a), box(0.18, 0.022, 0.11, 0.37, 0, -0.03, 0x1c2130)]);
const peeker = () => merge([
  ball(0.16, 0, 0, 0, 0x33294a),
  cone(0.055, 0.22, 0, 0, 0, 0xf2c23c, 4).rotateX(Math.PI / 2).translate(0, -0.02, 0.22),
  ...[0.09, -0.09].flatMap((x) => [ball(0.045, x, 0.05, 0.12, 0xffffff, 1, 1, 1, 0), ball(0.022, x * 1.05, 0.05, 0.16, 0x111111, 1, 1, 1, 0)]),
]);

const birds: LiveDesign = {
  parts: () => [
    { geometry: starling(), look: 'plain', count: 16 },
    { geometry: wing(), look: 'plain', count: 14, shadow: false },
    { geometry: peeker(), look: 'plain', count: 5, shadow: false },
    // Somebody left the lamp on.
    { geometry: merge([6, 9].map((i) => lying(0.2, 0.02, HOLES[i].at[0], HOLES[i].at[1], HOLES[i].at[2] + 0.035, 'z', 0xffffff, 12))), look: 'lamp' },
  ],
  move: (now, puppet, mind) => {
    puppet.put(3, 0, 0, 0, 0);
    // Starlings fly south for the winter, and sleep at night.
    if (now.winter > 0.45 || now.dark > 0.6) return;
    const near = now.near < 48;
    if (near && !mind.was) {
      mind.flight = now.time;
      puppet.say('tit', 0.6, 0, 7, 1);
    }
    mind.was = near ? 1 : 0;
    mind.next = mind.next ?? now.time + 3;
    if (now.time > mind.next) {
      mind.next = now.time + 5 + Math.random() * 7;
      if (now.near < 80) puppet.say(Math.random() < 0.6 ? 'blackbird' : 'tit', 0.45, 0, 8, 1);
    }
    for (let i = 0; i < PERCHES.length; i++) {
      // A hop and a look to the other side, each in his own time.
      const t = now.time * 0.45 + i * 1.37;
      const beat = t - Math.floor(t);
      const hop = beat < 0.16 ? Math.sin((beat / 0.16) * Math.PI) : 0;
      const look = (Math.floor(t * 1.7 + i) % 3) - 1;
      const [x, y, z] = PERCHES[i];
      puppet.put(0, i, x, y + hop * 0.16, z, 0, look * 0.9 + Math.sin(i * 2.3) * 0.5, 0, 1.15);
    }
    for (let i = 0; i < 5; i++) {
      // Heads look out of the holes and draw back.
      const h = HOLES[[0, 3, 5, 7, 2][i]];
      const out = smoothstep(-0.3, 0.3, Math.sin(now.time * (0.5 + i * 0.11) + i * 2.1));
      if (out < 0.05) continue;
      const [x, y, z] = h.at;
      puppet.put(2, i, x, y - 0.02, z - 0.1 + out * 0.2, 0, h.flat.turn + Math.sin(now.time * 1.3 + i * 4) * 0.6, 0, 0.55 + out * 0.45);
    }
    // A small flight round the house when somebody comes.
    const since = now.time - (mind.flight ?? -99);
    if (since > 11) return;
    for (let i = 0; i < 7; i++) {
      const t = clamp((since - i * 0.22) / 9, 0, 1);
      if (t <= 0 || t >= 1) continue;
      const away = smoothstep(0, 0.22, t) * smoothstep(1, 0.75, t);
      const a = t * TAU * 1.6 + i * 0.5;
      const r = 1.3 + away * (3.4 + (i % 3) * 0.6);
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      const y = 8.6 + (i % 4) * 0.45 + away * 1.8 + Math.sin(now.time * 3 + i) * 0.15;
      const way = a + Math.PI / 2;
      const flap = Math.sin(now.time * 16 + i * 2) * 0.9;
      puppet.put(0, 9 + i, x, y, z, 0, way, 0, 0.85);
      puppet.put(1, i * 2, x + Math.cos(way) * 0.08, y + 0.18, z - Math.sin(way) * 0.08, 0, way, flap, 0.85);
      puppet.put(1, i * 2 + 1, x - Math.cos(way) * 0.08, y + 0.18, z + Math.sin(way) * 0.08, 0, way + Math.PI, flap, 0.85);
    }
  },
};

// The dumpling on a fork.

/** Height of its middle, how far forward the top of the fork leans, and how far the dumpling hangs towards the road. */
const HIGH = 6.35;
const LEAN = 0.2;
const TILT = 1.12;
const DOUGH = new Color(0xffecc0);
const BAKED = new Color(0xe9b974);
const FILLING = new Color(0xf5a48c);
const CREASE = new Color(0xc08c50);
const SHINE = new Color(0xfffcf0);
const shade = new Color();

/*
 * A pelmen is a half-moon of dough with the filling along its straight side, and the two corners drawn together and stuck.
 * Here it is lying flat: the plump belly at the back, the two arms that meet in front, a small hole between them. `a` goes
 * round from the joint in front (0) by the left to the belly (PI) and back; `b` goes round the cross section, 0 = outwards,
 * PI / 2 = up. At the end it all hangs tilted, the top towards the road.
 */
const belly = (a: number) => smoothstep(0.12, 0.8, 1 - Math.abs(((a % TAU) + TAU) % TAU - Math.PI) / Math.PI);
function hang(x: number, y: number, z: number): V {
  const [px, py, pz] = [x * 1.08, y * 0.92, (z + 0.42) * 0.84];
  return [px, py * Math.cos(TILT) - pz * Math.sin(TILT), py * Math.sin(TILT) + pz * Math.cos(TILT)];
}
/** Half the distance between the middles of the two arms. */
const AWIDE = 1.45;
/** The middle of the roll at `a`, its half width and half height. */
function roll(a: number): [x: number, y: number, z: number, wide: number, high: number] {
  const s = belly(a);
  const long = lerp(0.9, 1.3, (1 - Math.cos(a)) / 2);
  return [Math.sin(a) * AWIDE, s * 0.12, Math.cos(a) * long, lerp(0.34, 1.04, s ** 1.5), lerp(0.32, 1.04, s ** 1.5)];
}
/** A point on its skin, `lift` above it. */
function onDough(a: number, b: number, lift = 0): V {
  const [x, y, z, w, h] = roll(a);
  return hang(x + Math.sin(a) * Math.cos(b) * (w + lift), y + Math.sin(b) * (h + lift), z + Math.cos(a) * Math.cos(b) * (w + lift));
}

/** Creamy dough with the sun baked into it: warmer below, a rosy hint of the filling in the belly, a soft gloss where the light falls. */
function dough(n: { x: number; y: number; z: number }, at: V, rosy: number): Color {
  const gloss = Math.max(0, n.x * -0.36 + n.y * 0.62 + n.z * 0.7) ** 9;
  return shade.copy(BAKED).lerp(DOUGH, smoothstep(-1.4, 0.7, at[1])).lerp(FILLING, rosy).lerp(SHINE, gloss * 0.9);
}

function pelmen(): BufferGeometry {
  // The two corners run past each other in front, one over the other.
  const past = 0.22;
  const angle = (u: number) => -past + u * (TAU + past * 2);
  const body = skin(52, 18, (u, v) => {
    const a = angle(u);
    const b = -v * TAU;
    const [x, y, z, w, h] = roll(a < 0 || a > TAU ? 0 : a);
    const end = Math.min(u, 1 - u) * (TAU + past * 2);
    const cap = Math.sqrt(Math.max(0.02, 1 - Math.max(0, 1 - end / 0.3) ** 2));
    const over = (u < 0.5 ? 0.13 : -0.13) * smoothstep(0.9, 0.1, end);
    const px = a < 0 || a > TAU ? Math.sin(a) * AWIDE : x;
    return hang(px + Math.sin(a) * Math.cos(b) * w * cap, y + over + Math.sin(b) * h * cap, z + Math.cos(a) * Math.cos(b) * w * cap);
  }, (u, v, n) => {
    const a = angle(u);
    const at = onDough(a, -v * TAU);
    const rosy = belly(a) ** 3 * Math.max(0, Math.sin(-v * TAU + 0.5)) * 0.75;
    return dough(n, at, rosy);
  });
  // The brim: the two sheets of the half-moon pressed together along its back, thin, wavy and pinched with a finger.
  const reach = 2.05;
  const brim = (side: number) => skin(90, 3, (s, v) => {
    const u = side > 0 ? s : 1 - s;
    const a = Math.PI + (u - 0.5) * 2 * reach;
    const k = Math.round(v * 3);
    const end = smoothstep(0, 0.16, u) * smoothstep(1, 0.84, u);
    const wave = Math.sin(u * TAU * 10);
    const [x, y, z, w] = roll(a);
    const out = w * 0.82 + [0, 0.32, 0.56, 0.72 + wave * 0.035][k] * end;
    const up = [0.1, 0.22, 0.36, 0.46][k] * end + wave * [0, 0.01, 0.045, 0.07][k] * end;
    return hang(x + Math.sin(a) * out, y + up + side * [0.22, 0.13, 0.1, 0.035][k], z + Math.cos(a) * out);
  }, (s, v, n) => {
    const u = side > 0 ? s : 1 - s;
    const press = 0.5 + 0.5 * Math.cos(u * TAU * 10);
    const c = dough({ x: n.x, y: Math.abs(n.y), z: Math.abs(n.z) }, onDough(Math.PI + (u - 0.5) * 2 * reach, 0.6), 0);
    // A groove where the two sheets were squeezed together, pale ridges further out.
    if (v < 0.5) return c.lerp(CREASE, v < 0.2 ? 0.2 : 0.7);
    return c.lerp(SHINE, 0.4 * (1 - press)).lerp(CREASE, 0.28 * press);
  });
  // Where the corners are stuck: a squeezed knob of dough.
  const knot = skin(14, 10, (u, v) => {
    const [a, b] = [u * TAU, v * Math.PI];
    return hang(Math.sin(b) * Math.cos(a) * 0.46, -Math.cos(b) * 0.36 + 0.04, 0.9 + Math.sin(b) * Math.sin(a) * 0.36);
  }, (u, v, n) => {
    const c = dough(n, hang(0, -Math.cos(v * Math.PI) * 0.3, 0.9), 0);
    return Math.abs(u - 0.25) < 0.05 ? c.lerp(CREASE, 0.7) : c;
  });
  const g = [body, brim(1), brim(-1), knot];
  // Not merge(): that would cut the smooth dough into facets.
  const total = g.reduce((n, p) => n + p.attributes.position.count, 0);
  const out = new BufferGeometry();
  for (const name of ['position', 'normal', 'color'] as const) {
    const all = new Float32Array(total * 3);
    let at = 0;
    for (const p of g) {
      all.set(p.attributes[name].array, at);
      at += p.attributes[name].array.length;
    }
    out.setAttribute(name, new BufferAttribute(all, 3));
    for (const p of g) p.deleteAttribute(name);
  }
  return out;
}

/** What lies on it and goes through it: butter, dill, pepper and the head of the fork. Around the middle of the dumpling. */
function topping(): BufferGeometry {
  const steel = 0xb9c4c9;
  const green = 0x3f7f30;
  const foot = 3.85 - HIGH;
  const bar1 = 4.2 - HIGH;
  const tines = ([[-0.82, 0.1, 0.18], [0, 0.55, -0.45], [0.82, 0.1, 0.18]] as V[]).flatMap(([x, y, z]) => {
    const from: V = [x, bar1, -0.55];
    const tip: V = [x, y, z];
    return [bar(from, tip, 0.11, steel), bar([x - 0.05, from[1], from[2] + 0.09], [x - 0.05, tip[1], tip[2] + 0.09], 0.025, 0xeef3f5)];
  });
  const up: V = [0, Math.cos(TILT), Math.sin(TILT)];
  const [bx, by, bz] = onDough(Math.PI, 0.85, 0.08);
  const run = [0.95, 1.3, 1.65, 2.0, 2.35].map((b, i) => onDough(Math.PI - 0.3 - i * 0.05, b, 0.03));
  return merge([
    bar([0, foot - 0.3, 0], [0, bar1, -0.55], 0.15, steel),
    box(1.86, 0.24, 0.24, 0, bar1, -0.55, steel),
    ...tines,
    // A piece of butter on top, going soft, and one run of it down towards the hole.
    box(0.56, 0.3, 0.48, 0, 0, 0, 0xffd23e).rotateX(0.3).rotateY(0.5).translate(bx, by + up[1] * 0.14, bz),
    box(0.46, 0.04, 0.38, 0, 0.16, 0, 0xffea8a).rotateX(0.3).rotateY(0.5).translate(bx, by + up[1] * 0.14, bz),
    ball(0.5, bx + 0.05, by - 0.03, bz + 0.05, 0xffdc62, 1.15, 0.3, 1),
    ...line(run, 0.075, 0xffdc62),
    ball(0.13, ...run[4], 0xffdc62, 1, 1.35, 1),
    // Tufts of dill.
    ...([[2.3, 0.9], [3.7, 1.6], [4.35, 0.8], [1.75, 1.15], [2.75, 1.9], [5.1, 1.2]] as const).flatMap(([a, b], i) => {
      const at = onDough(a, b, 0.05);
      return [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => {
        const long = 0.4 + ((k * 5 + i * 3) % 7) / 8;
        const to = onDough(a + Math.cos(k * 0.72 + i) * 0.12 * long, b + Math.sin(k * 0.72 + i) * 0.22 * long, 0.04 + (k % 3) * 0.04);
        return bar(at, to, 0.016, k % 3 ? green : 0x6fae4a);
      });
    }),
    // Peppercorns, pressed a little into the dough.
    ...([[2.55, 1.25], [3.6, 0.55], [4.7, 1.5]] as const).map(([a, b]) => ball(0.055, ...onDough(a, b, 0.02), 0x3a2f28, 1, 1, 1, 0)),
  ]);
}

/** A sprig of dill: a stem with airy umbels of needles. */
function dill(from: V, to: V): BufferGeometry[] {
  const out = [bar(from, to, 0.045, 0x5d8a3c)];
  for (const [t, s] of [[0.42, 1], [0.58, -1], [0.76, 1], [0.92, -1], [1, 1]]) {
    const at: V = [lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t)];
    const tip: V = [at[0] + s * 0.3, at[1] + 0.34, at[2] + 0.1 * s];
    out.push(bar(at, tip, 0.022, 0x5d8a3c), ...[0, 1, 2, 3, 4].map((i) => bar(tip, [tip[0] + Math.sin(i * 1.26) * 0.24, tip[1] + 0.14 + (i % 2) * 0.08, tip[2] + Math.cos(i * 1.26) * 0.24], 0.016, i % 2 ? 0x6aa84a : 0x7fb85a)));
  }
  return out;
}

const BOWL = 1.15;
function dumplingStill(): Part[] {
  const steel = 0xb9c4c9;
  const neck: V[] = [[0, -0.2, -1.55], [0, 1.0, -1.42], [0, 2.1, -1.1], [0, 3.0, -0.45], [0, 3.6, LEAN - 0.03]];
  const glaze = (y: number) => (y > 0.5 && y < 0.68 ? 0x3f6fa6 : y > 0.74 ? 0x3f6fa6 : PEARL);
  return [
    part('dumpling', 'plain', [
      // A round handle stuck deep in the ground, the thin neck above it.
      ...neck.slice(1).map((p, i) => {
        const a = neck[i];
        const [dy, dz] = [p[1] - a[1], p[2] - a[2]];
        const w = [0.62, 0.5, 0.26, 0.24][i];
        return box(w, Math.hypot(dy, dz) + 0.08, 0.17, 0, 0, 0, steel).rotateX(Math.atan2(dz, dy)).translate(0, (a[1] + p[1]) / 2, (a[2] + p[2]) / 2);
      }),
      cyl(0.2, 0.2, 0.3, 0, 3.55, LEAN, steel, 10),
      // A stamped ornament on the handle.
      ring(0.19, 0.035, 0, 1.05, -1.3, 0xe4eaec),
      ball(0.09, 0, 1.05, -1.3, 0xe4eaec, 1, 1, 0.5, 0),
      ...[0.55, 1.55].map((y) => box(0.46, 0.07, 0.05, 0, y, -1.34 + (y - 1) * 0.16, 0xe4eaec)),
      // Turned earth where it went in.
      ...[[0.45, -1.5, 0.3], [-0.4, -1.75, 0.34], [-0.5, -1.25, 0.22], [0.25, -1.95, 0.26]].map(([x, z, r]) => blob(r, x, 0.02, z, 0.55, 0x6b4a32)),
      // A bowl of sour cream on a red napkin.
      box(3.5, 0.05, 3.1, 0.1, 0.03, BOWL, 0xc8402b).rotateY(0.06),
      ...turned([[0.75, 0.04], [0.86, 0.22], [1.24, 0.5], [1.44, 0.68], [1.52, 0.86], [1.6, 0.94]], glaze, 22, 0, BOWL),
      paint(new TorusGeometry(1.55, 0.07, 6, 26).rotateX(Math.PI / 2).translate(0, 0.94, BOWL), PEARL),
      cyl(1.5, 1.5, 0.06, 0, 0.82, BOWL, 0xfdf8e8, 22),
      // A swirl of cream in the middle, and a wooden spoon.
      ...[[0.75, 0.88], [0.5, 0.98], [0.28, 1.08]].map(([r, y], i) => paint(new TorusGeometry(r, 0.13, 6, 18, TAU * 0.82).rotateX(Math.PI / 2).rotateY(i * 2.3).translate(0, y - 0.06, BOWL), 0xfffdf2)),
      cone(0.2, 0.34, 0, 1.02, BOWL, 0xfffdf2, 8),
      bar([-0.75, 0.9, BOWL + 0.25], [-2.1, 1.75, BOWL + 0.6], 0.085, 0xc69a62),
      ball(0.24, -0.72, 0.9, BOWL + 0.24, 0xc69a62, 1.3, 0.4, 0.9),
      // Two lanterns beside the bowl.
      ...[-2.1, 2.1].flatMap((x) => [box(0.1, 0.9, 0.1, x, 0.45, BOWL + 0.7, DARK), cyl(0.2, 0.2, 0.06, x, 0.86, BOWL + 0.7, IRON, 6), cone(0.24, 0.2, x, 1.38, BOWL + 0.7, IRON, 6)]),
      // Salt for the one who likes it.
      cyl(0.2, 0.16, 0.55, -1.95, 0.05, BOWL - 0.9, 0xbcd2dc, 10),
      ball(0.18, -1.95, 0.64, BOWL - 0.9, 0x8c989c, 1, 0.7, 1),
      ...dill([1.45, 0.05, BOWL + 1.0], [2.15, 1.7, BOWL + 0.5]),
      ...dill([1.3, 0.05, BOWL + 0.7], [1.75, 1.15, BOWL + 0.9]),
      ...dill([0.55, 0.9, BOWL + 0.45], [1.15, 1.25, BOWL + 0.75]).slice(0, 13),
    ]),
    part('dumpling', 'snow', [
      paint(new TorusGeometry(1.58, 0.1, 5, 26).rotateX(Math.PI / 2).scale(1, 0.6, 1).translate(0, 1.0, BOWL), SNOW),
      blob(0.7, 0.4, 0.0, -1.6, 0.4, SNOW),
      blob(0.85, -1.5, 0.0, -0.3, 0.35, SNOW),
      blob(0.6, 1.9, 0.0, 0.1, 0.35, SNOW),
    ]),
  ];
}

/** A puff of steam: a few balls of light, one in another. */
const puff = () => merge([0.24, 0.35, 0.45, 0.55].map((r, i) => {
  const g = blob(r, Math.sin(i * 2) * 0.09, i * 0.03, 0, 0.85, 0);
  const c = g.attributes.color;
  for (let k = 0; k < c.count; k++) c.setXYZ(k, 0.025, 0.025, 0.027);
  return g;
}));
const drop = () => merge([ball(0.13, 0, 0, 0, 0xfff3c0, 1, 1.15, 1, 1), cone(0.11, 0.2, 0, 0.06, 0, 0xfff3c0, 8), ball(0.035, -0.05, 0.02, 0.11, 0xffffff, 1, 1, 0.5, 0)]);

const dumpling: LiveDesign = {
  parts: () => [
    { geometry: pelmen(), look: 'lit' },
    { geometry: topping(), look: 'plain' },
    { geometry: puff(), look: 'beam', count: 14 },
    { geometry: drop(), look: 'plain', shadow: false },
    { geometry: paint(new TorusGeometry(0.3, 0.05, 5, 16).rotateX(Math.PI / 2), 0xfffdf2), look: 'plain', shadow: false },
    // Lanterns by the bowl.
    { geometry: merge([-2.1, 2.1].map((x) => cyl(0.15, 0.18, 0.36, x, 1.02, BOWL + 0.7, 0xffffff, 6))), look: 'lamp' },
  ],
  move: (now, puppet, mind) => {
    // The wind sways it on the fork, 35 degrees to either side of the way it hangs: the hole and the pinched edge stay in sight.
    mind.way = (mind.way ?? 0) + now.dt * (0.18 + Math.min(1, now.wind) * 0.5);
    const turn = Math.sin(mind.way) * (0.43 + Math.min(1, now.wind) * 0.18);
    const rock = Math.sin(mind.way * 2.3) * 0.02;
    // By day a touch brighter than it is, so that the shaded side stays appetising; by night its lanterns are enough.
    const day = 1 - smoothstep(0.3, 0.7, now.dark);
    puppet.put(0, 0, 0, HIGH, LEAN, 0, turn, rock, 1, WHITE.setRGB(0.55 + day * 0.59, 0.5 + day * 0.6, 0.42 + day * 0.6));
    puppet.put(1, 0, 0, HIGH, LEAN, 0, turn, rock);
    puppet.put(5, 0, 0, 0, 0);
    // Steam, and more of it in the cold and the rain.
    const cold = clamp(now.winter + now.dark * 0.4 + now.rain * 0.5, 0, 1);
    const count = Math.round(lerp(8, 14, cold));
    const bright = lerp(1, 0.3, now.dark) * (1 - now.winter * 0.25);
    for (let i = 0; i < count; i++) {
      const t = (now.time * 0.2 + i / count) % 1;
      const k = Math.sin(t * Math.PI) ** 0.8 * bright;
      const x = Math.sin(i * 2.4) * (0.6 + t * 0.6) + now.wind * t * t * 1.8 + Math.sin(t * 7 + i) * 0.22;
      puppet.put(2, i, x, HIGH + 1.8 + t * (2.6 + cold * 1.4), LEAN + Math.cos(i * 2.4) * 0.45, t * 2, i, t * 3, lerp(0.5, 1.5 + cold * 0.5, t), tint(k * (1 + cold * 0.6)));
    }
    // A drop of butter gathers below, hangs, and falls into the cream.
    const period = 4.5;
    const t = (now.time % period) / period;
    const from = HIGH - 1.12;
    if (t < 0.72) {
      const k = smoothstep(0, 0.65, t);
      puppet.put(3, 0, 0, from - k * 0.16, LEAN + 0.55, 0, 0, 0, [k, k * (1 + smoothstep(0.55, 0.72, t) * 0.5), k]);
    } else {
      const s = (t - 0.72) * period;
      const y = from - 0.16 - 5 * s * s;
      const z = LEAN + 0.55 + Math.min(1, s / 0.9) * 0.25;
      if (y > 1.05) puppet.put(3, 0, 0, y, z, 0, 0, 0, [0.85, 1.4, 0.85]);
      else {
        const ripple = (s - Math.sqrt((from - 1.21) / 5)) * 2.2;
        if (ripple >= 0 && ripple < 1) puppet.put(4, 0, 0, 0.9, BOWL - 0.4, 0, 0, 0, [0.5 + ripple * 1.6, 1 - ripple, 0.5 + ripple * 1.6]);
        if (!mind.fell) puppet.say('plop', 0.4 * smoothstep(40, 14, now.near), 0, 1, BOWL);
        mind.fell = 1;
        return;
      }
    }
    mind.fell = 0;
  },
};

// The pike on the mast.

/** Height of its middle. */
const UP = 9.3;
/** Half height and half width of the fish along it: x = towards the snout. */
const FISH: [x: number, high: number, wide: number, lift: number][] = [
  [-2.6, 0.24, 0.1, 0], [-2.0, 0.36, 0.17, 0], [-1.2, 0.55, 0.28, 0], [-0.2, 0.72, 0.4, -0.02], [0.8, 0.74, 0.44, -0.02], [1.6, 0.66, 0.42, 0], [2.2, 0.5, 0.36, 0.06], [2.7, 0.3, 0.3, 0.12], [3.3, 0.17, 0.24, 0.12], [3.75, 0.08, 0.14, 0.14],
];
function girth(x: number): [number, number, number] {
  let i = 0;
  while (i < FISH.length - 2 && x > FISH[i + 1][0]) i++;
  const [a, b] = [FISH[i], FISH[i + 1]];
  const t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
/** A point on its side: `v` 0..1 from the back over the flank to the belly and up the other flank. */
const onFish = (x: number, v: number, out = 1): V => {
  const [h, w, lift] = girth(x);
  const a = v * TAU;
  return [x, lift + Math.cos(a) * h * out, Math.sin(a) * w * out];
};
const BACK = new Color(0x1f5a5c);
const FLANK = new Color(0x3f9380);
const BELLY = new Color(0xe3dfa8);
const sheet = new Color();

/** A length of the body made of riveted sheets, each a shade of its own. */
function plates(from: number, to: number, count: number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const long = (to - from) / count;
  for (let k = 0; k < count; k++) {
    const [a, b] = [from + k * long, from + (k + 1) * long];
    // Every sheet lies over the next one: its front edge stands off a little.
    out.push(skin(2, 14, (u, v) => onFish(lerp(a - 0.06, b, u), v, lerp(1.035, 0.985, u)), (_u, v) => {
      const up = Math.cos(v * TAU);
      sheet.copy(FLANK).lerp(BACK, smoothstep(0.15, 0.7, up)).lerp(BELLY, smoothstep(-0.3, -0.75, up));
      return sheet.multiplyScalar(k % 2 ? 1.1 : 0.94);
    }, true));
    for (const v of [0.07, 0.2, 0.33, 0.67, 0.8, 0.93]) out.push(ball(0.045, ...onFish(a + 0.07, v, 1.05), GOLD, 1, 1, 1, 0));
  }
  return out;
}

/** A golden fin: a flat fan of rays from its root. */
function fin(root: V[], tips: V[], z = 0): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const n = tips.length;
  const at = (i: number): V => {
    const t = (i / (n - 1)) * (root.length - 1);
    const k = Math.min(root.length - 2, Math.floor(t));
    return [lerp(root[k][0], root[k + 1][0], t - k), lerp(root[k][1], root[k + 1][1], t - k), lerp(root[k][2], root[k + 1][2], t - k)];
  };
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [at(i), at(i + 1), tips[i + 1], tips[i]];
    // A notch between two rays.
    const mid: V = [(c[0] + d[0]) / 2 * 0.9 + (a[0] + b[0]) * 0.05, (c[1] + d[1]) / 2 * 0.9 + (a[1] + b[1]) * 0.05, (c[2] + d[2]) / 2];
    out.push(flat([a, d, mid], i % 2 ? 0xf0b83a : 0xe39a2c, z), flat([a, mid, b], i % 2 ? 0xf0b83a : 0xe39a2c, z), flat([b, mid, c], i % 2 ? 0xf0b83a : 0xe39a2c, z));
  }
  for (let i = 0; i < n; i++) out.push(bar(at(i), tips[i], 0.028, 0xffd566));
  return out;
}
/** A triangle seen from both sides, as thin sheet metal. */
function flat(p: V[], colour: number, z: number): BufferGeometry {
  const g = new BufferGeometry();
  const front = p.map(([x, y, w]) => [x, y, w + z + 0.012]);
  const back = p.map(([x, y, w]) => [x, y, w + z - 0.012]);
  g.setAttribute('position', new BufferAttribute(new Float32Array([...front[0], ...front[1], ...front[2], ...back[0], ...back[2], ...back[1]]), 3));
  g.computeVertexNormals();
  return paint(g, colour);
}

const JOINTS = [-0.5, -1.7];
function head(): BufferGeometry {
  const jaw = (x: number, y: number, z: number): V => [x, y, z];
  const teeth: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const x = 2.55 + i * 0.22;
    const [h, w, lift] = girth(x);
    const low = -0.3 - (x - 2.2) * 0.3;
    for (const s of [1, -1]) {
      teeth.push(cone(0.045, i % 2 ? 0.16 : 0.22, 0, 0, 0, 0xfbf7ea, 4).rotateX(Math.PI).translate(x, lift - h * 0.8, s * w * 0.72));
      teeth.push(cone(0.045, i % 2 ? 0.2 : 0.14, x + 0.11, low + 0.04, s * w * 0.7, 0xfbf7ea, 4));
    }
  }
  return merge([
    ...plates(JOINTS[0], 2.3, 4),
    // The long flat snout, the dark red mouth and the lower jaw that juts out.
    skin(6, 14, (u, v) => {
      const x = lerp(2.3, 3.75, u);
      const [h, w, lift] = girth(x);
      const a = v * TAU;
      return [x, lift + Math.cos(a) * h * (Math.cos(a) < 0 ? 0.55 : 1), Math.sin(a) * w];
    }, (_u, v) => (Math.cos(v * TAU) > 0.45 ? 0x245f60 : Math.cos(v * TAU) > -0.6 ? 0x3f9380 : 0x8e2f28), true),
    ...[1, -1].flatMap((s) => [
      flat([jaw(2.2, 0.08, s * 0.35), jaw(3.4, 0.04, s * 0.18), jaw(2.15, -0.42, s * 0.33)], 0x8e2f28, 0),
      flat([jaw(2.15, -0.42, s * 0.33), jaw(3.4, 0.04, s * 0.18), jaw(3.8, -0.74, s * 0.05)], 0x8e2f28, 0),
    ]),
    skin(4, 8, (u, v) => {
      const x = lerp(1.9, 3.95, u);
      const w = lerp(0.37, 0.08, u);
      const a = Math.PI * 0.5 + v * Math.PI;
      const y = lerp(-0.36, -0.72, u);
      return [x, y + Math.cos(a) * lerp(0.26, 0.12, u), Math.sin(a) * w];
    }, (u) => (u > 0.9 ? 0x3f9380 : 0xd3d29a), true),
    flat([[1.9, -0.36, 0.37], [3.95, -0.72, 0.08], [1.9, -0.36, -0.37]], 0x8e2f28, 0),
    flat([[3.95, -0.72, 0.08], [3.95, -0.72, -0.08], [1.9, -0.36, -0.37]], 0x8e2f28, 0),
    ...teeth,
    // Gill cover.
    ...[1, -1].flatMap((s) => line([0.1, 0.18, 0.28, 0.38, 0.46].map((v, i) => onFish(1.55 + [0, 0.18, 0.24, 0.16, -0.04][i], s > 0 ? v : 1 - v, 1.06)), 0.055, 0x1b4a4c)),
    // Eyes high on the head, under golden brows.
    ...[1, -1].flatMap((s) => [
      lying(0.22, 0.06, 2.3, 0.28, s * 0.33, 'z', GOLD, 12),
      ball(0.17, 2.3, 0.28, s * 0.35, 0xfff1b0, 1, 1, 0.5),
      ball(0.085, 2.36, 0.28, s * 0.43, 0x14181a, 1, 1.25, 0.6, 0),
      ball(0.03, 2.33, 0.34, s * 0.47, 0xffffff, 1, 1, 0.6, 0),
      bar([2.02, 0.48, s * 0.36], [2.6, 0.52, s * 0.3], 0.05, 0x1b4a4c),
    ]),
    // Spots of pale brass.
    ...[[1.3, 0.2], [0.8, 0.29], [0.3, 0.18], [0.9, 0.15], [-0.1, 0.3], [0.45, 0.36], [1.35, 0.33]].flatMap(([x, v]) => [v, 1 - v].map((k) => ball(0.12, ...onFish(x, k, 1.0), 0xe6d98a, 1.7, 0.62, 0.62, 0))),
    ...[1, -1].flatMap((s) => fin([[1.35, -0.42, s * 0.34], [0.95, -0.5, s * 0.34]], [[1.0, -0.98, s * 0.66], [0.62, -1.02, s * 0.66], [0.34, -0.86, s * 0.62], [0.24, -0.64, s * 0.55]])),
  ]);
}

/** Middle of the fish, around its joint. */
function waist(): BufferGeometry {
  return merge([
    ...plates(JOINTS[1], JOINTS[0], 2),
    ...[[-0.8, 0.22], [-1.3, 0.3], [-1.1, 0.14]].flatMap(([x, v]) => [v, 1 - v].map((k) => ball(0.1, ...onFish(x, k, 1.0), 0xe6d98a, 1.7, 0.62, 0.62, 0))),
    ...[1, -1].flatMap((s) => fin([[-0.6, -0.6, s * 0.22], [-1.0, -0.52, s * 0.2]], [[-1.0, -1.02, s * 0.4], [-1.3, -0.98, s * 0.4], [-1.5, -0.78, s * 0.34]])),
  ]).translate(-JOINTS[0], 0, 0);
}

/** The end with the two back fins and the forked tail, around its joint. */
function tail(): BufferGeometry {
  return merge([
    ...plates(-2.6, JOINTS[1], 2),
    ...fin([[-1.75, 0.45, 0], [-2.45, 0.27, 0]], [[-2.05, 1.05, 0], [-2.45, 1.18, 0], [-2.85, 1.02, 0], [-2.95, 0.64, 0]]),
    ...fin([[-1.8, -0.4, 0], [-2.4, -0.26, 0]], [[-2.1, -0.9, 0], [-2.45, -0.98, 0], [-2.8, -0.82, 0], [-2.85, -0.5, 0]]),
    ...fin([[-2.55, 0.26, 0], [-2.5, 0, 0], [-2.55, -0.24, 0]], [[-3.55, 0.98, 0], [-3.42, 0.62, 0], [-3.14, 0.24, 0], [-3.05, 0, 0], [-3.14, -0.24, 0], [-3.42, -0.6, 0], [-3.55, -0.94, 0]]),
  ]).translate(-JOINTS[1], 0, 0);
}

function pikeStill(): Part[] {
  const wood = 0x8a6a45;
  return [
    part('pike', 'plain', [
      cyl(0.3, 0.14, UP - 1.0, 0, 0.3, 0, IRON, 8),
      ...[1.4, 3.6, 7.4].map((y) => cyl(0.33 - y * 0.018, 0.33 - y * 0.018, 0.22, 0, y, 0, BRASS, 10)),
      ball(0.3, 0, UP - 0.78, 0, BRASS),
      cyl(0.09, 0.09, 0.4, 0, UP - 0.75, 0, BRASS, 8),
      // Three iron stays.
      ...[0.5, 2.6, 4.7].flatMap((a) => [bar([0, 5.0, 0], [Math.sin(a) * 2.4, 0.1, Math.cos(a) * 2.4], 0.025, 0x5d6669), box(0.18, 0.35, 0.18, Math.sin(a) * 2.4, 0.12, Math.cos(a) * 2.4, IRON)]),
      // The four quarters of the world: arrows, one of them red.
      ...[0, 1, 2, 3].flatMap((i) => {
        const turn = (i * Math.PI) / 2;
        const colour = i ? GOLD : 0xd8382b;
        return [
          bar([0, 6.1, 0], [1.45, 6.1, 0], 0.045, BRASS),
          cone(0.2, 0.46, 0, 0, 0, colour, 4).rotateZ(-Math.PI / 2).translate(1.45, 6.1, 0),
          box(0.2, 0.34, 0.035, 0.55, 6.1, 0, colour),
          paint(new TorusGeometry(0.14, 0.03, 4, 10, Math.PI * 1.5).translate(0.28, 5.93, 0), BRASS),
        ].map((g) => g.rotateY(turn));
      }),
      // A fisherman was here: his rod against the mast, his bucket with the catch.
      bar([1.5, 0.05, 1.5], [0.05, 3.3, 0.25], 0.035, wood),
      bar([0.05, 3.3, 0.25], [-0.25, 3.95, 0.0], 0.018, wood),
      bar([-0.25, 3.95, 0.0], [1.0, 0.7, 1.9], 0.006, PEARL),
      ball(0.1, 1.0, 0.72, 1.9, 0xd8382b, 1, 1.3, 1, 0),
      ball(0.075, 1.0, 0.85, 1.9, PEARL, 1, 1, 1, 0),
      cyl(0.32, 0.42, 0.6, 1.9, 0, 0.9, 0x8c989c, 12),
      cyl(0.43, 0.43, 0.06, 1.9, 0.54, 0.9, 0x6d7678, 12),
      cyl(0.39, 0.39, 0.02, 1.9, 0.6, 0.9, 0x6fa8b8, 12),
      // Very small pikes.
      ...[[1.82, 0.9, 0.3], [2.05, 1.02, -0.4]].flatMap(([x, z, lean]) => [ball(0.09, x, 0.78, z, 0x3f9380, 0.6, 2, 0.8, 0).rotateZ(0), flat([[x, 0.92, z], [x - 0.11, 1.1, z + lean * 0.1], [x + 0.11, 1.1, z + lean * 0.1]], 0xf0b83a, 0)]),
      // A lamp in the grass looks up at the fish.
      box(0.34, 0.12, 0.34, 0.5, 0.06, 0.95, IRON),
      cyl(0.13, 0.22, 0.3, 0.5, 0.12, 0.95, IRON, 10),
      ring(0.22, 0.035, 0, 0, 0, BRASS).rotateX(Math.PI / 2).translate(0.5, 0.42, 0.95),
      // His lantern stands on the stump.
      cyl(0.17, 0.17, 0.05, -1.6, 0.69, 1.05, IRON, 8),
      cone(0.19, 0.16, -1.6, 1.04, 1.05, IRON, 8),
      ...[0, 1, 2, 3].map((i) => box(0.025, 0.34, 0.025, -1.6 + Math.sin(i * 1.57) * 0.15, 0.89, 1.05 + Math.cos(i * 1.57) * 0.15, IRON)),
      paint(new TorusGeometry(0.1, 0.015, 4, 10).translate(-1.6, 1.25, 1.05), IRON),
      // A stump with a tin of worms.
      cyl(0.42, 0.36, 0.5, -1.6, 0, 1.2, 0x7a5638, 9),
      cyl(0.34, 0.34, 0.02, -1.6, 0.5, 1.2, 0xd9b98a, 9),
      cyl(0.13, 0.13, 0.22, -1.32, 0.52, 1.35, 0x8c989c, 8),
      ...line([[-1.32, 0.72, 1.35], [-1.27, 0.85, 1.4], [-1.17, 0.8, 1.43]], 0.022, 0xd98a7a),
    ]),
    part('pike', 'stone', [blob(0.8, 0, 0.1, 0, 0.7, 0xffffff), blob(0.55, 0.75, 0.05, -0.35, 0.7, 0xe4e4e4), blob(0.5, -0.65, 0.05, 0.4, 0.7, 0xdadada), blob(0.45, -0.55, 0.0, -0.65, 0.7, 0xf0f0f0)]),
    part('pike', 'bush', [blob(0.45, 1.0, 0.1, -1.0, 0.8, 0xffffff), blob(0.38, -1.15, 0.05, -0.35, 0.8, 0xe4e4e4)]),
    part('pike', 'snow', [blob(0.6, -0.9, 0.0, -0.8, 0.4, SNOW), blob(0.7, 0.7, 0.3, -0.3, 0.3, SNOW), box(0.6, 0.1, 0.6, -1.6, 0.55, 1.2, SNOW)]),
  ];
}

/** The beam of the lamp in the grass: a cone of light that thins out on the way up. */
function upLight(): BufferGeometry {
  const c = new Color();
  return skin(16, 6, (u, v) => {
    const r = lerp(0.18, 1.5, v);
    return [lerp(0.5, 0, v) + Math.sin(u * TAU) * r, lerp(0.45, UP - 0.3, v), lerp(0.95, 0, v) + Math.cos(u * TAU) * r];
  }, (_u, v) => c.setRGB(1, 0.78, 0.45).multiplyScalar(0.055 * (1 - v) ** 1.5));
}

/** Snow that lies along its back. */
const snowBack = () => merge(Array.from({ length: 9 }, (_, i) => {
  const x = -0.35 + i * 0.3;
  const [h, w, lift] = girth(x);
  return ball(0.24, x, lift + h * 1.0, 0, SNOW, 1.25, 0.62, w * 3, 1);
}));

const pike: LiveDesign = {
  parts: () => [
    { geometry: head(), look: 'lit' },
    { geometry: waist(), look: 'lit' },
    { geometry: tail(), look: 'lit' },
    { geometry: snowBack(), look: 'soft' },
    { geometry: cat(0xd98c3c, 0xf6ead6), look: 'soft' },
    // Its eyes shine at night, and so does the lantern the fisherman left.
    { geometry: merge([1, -1].map((s) => ball(0.13, 2.3, 0.28, s * 0.4, 0xffffff, 1, 1, 0.3))), look: 'lamp' },
    { geometry: merge([cyl(0.13, 0.15, 0.3, -1.6, 0.74, 1.05, 0xffffff, 8), cyl(0.19, 0.19, 0.02, 0.5, 0.42, 0.95, 0xffffff, 10)]), look: 'lamp' },
    { geometry: upLight(), look: 'beam' },
  ],
  move: (now, puppet, mind) => {
    // The wind holds it across the road; a passing car makes it look round, though never quite end on.
    const gusts = Math.sin(now.time * 0.23) * 0.35 + Math.sin(now.time * 0.61 + 2) * 0.12;
    const at = Math.atan2(-now.carZ, now.carX);
    const curious = smoothstep(36, 24, now.near);
    // It looks with one eye, from a side.
    const stare = at + (at > -Math.PI / 2 ? 0.6 : -0.6);
    let target = gusts * (0.4 + now.wind);
    target += Math.atan2(Math.sin(stare - target), Math.cos(stare - target)) * curious;
    mind.yaw = mind.yaw ?? target;
    mind.spin = mind.spin ?? 0;
    const off = Math.atan2(Math.sin(target - mind.yaw), Math.cos(target - mind.yaw));
    const step = Math.min(0.05, now.dt);
    mind.spin += (off * 2.6 - mind.spin * 2.2) * step;
    mind.yaw += mind.spin * step;
    if (Math.abs(mind.spin) > 0.4 && now.time > (mind.creak ?? 0)) {
      mind.creak = now.time + 2.5;
      puppet.say('hutCreak', 0.35 * smoothstep(55, 20, now.near), 0, UP, 0);
    }
    // It swims: the tail follows the body a moment later.
    mind.swim = (mind.swim ?? 0) + step * (1.8 + now.wind * 1.5 + Math.min(1.5, Math.abs(mind.spin)) * 2);
    const bend = (lag: number) => Math.sin(mind.swim - lag);
    const yaw = mind.yaw + bend(0) * 0.035;
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    puppet.put(0, 0, 0, UP, 0, 0, yaw, 0);
    if (now.dark > 0.35) puppet.put(7, 0, 0, 0, 0, 0, 0, 0, 1, tint(smoothstep(0.35, 0.7, now.dark)));
    puppet.put(5, 0, 0, UP, 0, 0, yaw, 0);
    puppet.put(6, 0, 0, 0, 0);
    const a = yaw + bend(1.1) * 0.17 - mind.spin * 0.08;
    puppet.put(1, 0, c * JOINTS[0], UP, -s * JOINTS[0], 0, a, 0);
    const long = JOINTS[1] - JOINTS[0];
    const b = a + bend(2.2) * 0.24 - mind.spin * 0.12;
    puppet.put(2, 0, c * JOINTS[0] + Math.cos(a) * long, UP, -s * JOINTS[0] - Math.sin(a) * long, 0, b, 0);
    if (now.winter > 0.5) puppet.put(3, 0, 0, UP, 0, 0, yaw, 0);
    // The cat waits under the fish of its dreams, and stays at home in snow and rain.
    else if (now.rain < 0.3) puppet.put(4, 0, -1.0, 0, 1.6, -0.14, 2.1 + Math.sin(now.time * 0.4) * 0.15, 0, 1.25);
  },
};

export function parts(): Part[] {
  return [...garmonStill(), ...lampStill(), ...towerStill(), ...dumplingStill(), ...pikeStill()];
}

export const live: Partial<Record<PropKind, LiveDesign>> = { accordion: garmon, bigLamp, birdTower: birds, dumpling, pike };
