import type { Part } from './propShapes';
import { ball, bar, blob, box, cone, crown, cyl, merge, pole } from './shapes';

type V3 = [number, number, number];

/** An umbrella: a leaning trunk that forks low, and above it leaves in flat layers, one beside and over the other. */
function acacia(): Part[] {
  const BARK = 0x7d6248;
  const limbs: [V3, V3, number][] = [
    [[0, -0.3, 0], [0.25, 2.2, 0.05], 0.26],
    [[0.25, 2.1, 0.05], [1.5, 4.6, 0.5], 0.17],
    [[0.25, 2.1, 0.05], [-0.9, 4.5, -0.5], 0.18],
    [[1.5, 4.5, 0.5], [2.9, 5.9, 1.1], 0.1],
    [[1.5, 4.5, 0.5], [1.4, 6.1, -0.9], 0.09],
    [[-0.9, 4.4, -0.5], [-2.5, 5.9, 0.4], 0.1],
    [[-0.9, 4.4, -0.5], [-0.7, 6.1, -1.9], 0.09],
    [[-0.9, 4.4, -0.5], [0.1, 6.2, 1.2], 0.08],
  ];
  // Wide and thin, seen from below as a dark plate.
  const plate = (r: number, x: number, y: number, z: number, tone: number, detail = 1) => blob(r, x, y, z, 0.2, tone, detail);
  return [
    { kind: 'acacia', role: 'plain', lod: 'near', geometry: merge(limbs.map(([a, b, r]) => bar(a, b, r, BARK))) },
    { kind: 'acacia', role: 'leaf', lod: 'near', geometry: crown(5.6, [plate(2.3, 2.5, 6.15, 0.9, 0xf0f0f0), plate(2.4, -2.1, 6.2, 0.3, 0xe2e2e2), plate(2.0, -0.6, 6.45, -1.9, 0xd6d6d6), plate(1.9, 1.3, 6.4, -1.1, 0xffffff), plate(2.1, 0.1, 6.75, 0.9, 0xffffff), plate(1.2, -3.5, 5.75, -0.9, 0xcacaca)]) },
    { kind: 'acacia', role: 'plain', lod: 'far', geometry: merge([bar([0, -0.3, 0], [0.2, 2.4, 0], 0.27, BARK), bar([0.2, 2.3, 0], [1.6, 5.9, 0.4], 0.16, BARK), bar([0.2, 2.3, 0], [-1.6, 5.9, -0.3], 0.16, BARK)]) },
    { kind: 'acacia', role: 'leaf', lod: 'far', geometry: crown(5.6, [plate(2.9, 1.9, 6.2, 0.5, 0xe8e8e8, 0), plate(2.9, -1.7, 6.3, -0.4, 0xdadada, 0), plate(2.2, 0.1, 6.8, 0, 0xffffff, 0)]) },
  ];
}

/** The tree that stands on its head: a trunk like a tower, and a few crooked roots for branches. */
function baobab(): Part[] {
  const [BARK, LIGHT] = [0xb39480, 0xc6a892];
  const trunk = (sides: number) => [cyl(2.25, 1.75, 1.3, 0, -0.5, 0, BARK, sides), cyl(1.75, 1.85, 2.4, 0, 0.75, 0, LIGHT, sides), cyl(1.85, 1.35, 3.6, 0, 3.1, 0, BARK, sides), cyl(1.35, 0.7, 1.5, 0, 6.6, 0, LIGHT, sides)];
  const boughs = Array.from({ length: 7 }, (_, i) => {
    const a = i * 0.9 + (i % 2) * 0.2;
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    const long = 2.3 + ((i * 5) % 4) * 0.35;
    const up = 1.1 + ((i * 3) % 4) * 0.4;
    return { a, elbow: [sx * long, 7.1 + up, sz * long] as V3, root: [sx * 0.6, 6.5, sz * 0.6] as V3, sx, sz, long, up };
  });
  const branches = boughs.flatMap(({ a, elbow, root, long, up }) => [
    bar(root, elbow, 0.34, BARK),
    ...[-0.5, 0.35].map((d) => bar([elbow[0] * 0.94, elbow[1] * 0.99, elbow[2] * 0.94], [Math.sin(a + d) * (long + 1.35), 7.5 + up * 1.5, Math.cos(a + d) * (long + 1.35)], 0.13, LIGHT)),
  ]);
  const tufts = boughs.flatMap(({ a, long, up }, i) =>
    [-0.5, 0.35].flatMap((d, k) => {
      const at = (r: number, turn: number, y: number, size: number, tone: number) => blob(size, Math.sin(a + turn) * r, y, Math.cos(a + turn) * r, 0.46, tone, 1);
      const y = 7.7 + up * 1.5;
      return [at(long + 1.35, d, y, 0.95, (i + k) % 2 ? 0xf4f4f4 : 0xdcdcdc), at(long + 0.75, d * 1.45, y + 0.22, 0.78, 0xffffff), at(long + 1.9, d * 0.75, y - 0.2, 0.7, 0xc6c6c6)];
    }),
  );
  // Folds of old bark run down to the roots.
  const folds = Array.from({ length: 9 }, (_, i) => bar([Math.sin(i * 0.7) * 2.2, -0.5, Math.cos(i * 0.7) * 2.2], [Math.sin(i * 0.7) * 1.62, 4.6 + (i % 3) * 0.5, Math.cos(i * 0.7) * 1.62], 0.2, i % 2 ? 0xa58672 : 0xbd9e89));
  return [
    { kind: 'baobab', role: 'plain', lod: 'near', geometry: merge([...trunk(11), ...folds, ...branches]) },
    { kind: 'baobab', role: 'leaf', lod: 'near', geometry: crown(8, [...tufts, blob(0.9, 0.3, 8.9, 0.2, 0.6, 0xffffff), blob(0.7, -0.7, 8.6, -0.5, 0.6, 0xd4d4d4)]) },
    { kind: 'baobab', role: 'plain', lod: 'far', geometry: merge([cyl(2.1, 1.8, 3.2, 0, -0.5, 0, BARK, 6), cyl(1.8, 0.8, 4.6, 0, 2.7, 0, LIGHT, 6), ...boughs.filter((_, i) => i % 2 === 0).map(({ elbow, root }) => bar(root, elbow, 0.34, BARK))]) },
    { kind: 'baobab', role: 'leaf', lod: 'far', geometry: crown(8, boughs.map(({ a, long, up }, i) => blob(1.35, Math.sin(a) * (long + 1), 7.7 + up * 1.4, Math.cos(a) * (long + 1), 0.55, i % 2 ? 0xffffff : 0xd8d8d8, 0))) },
  ];
}

/** An island of round granite in the sea of grass. A flat block on top is a good place to look out from. */
function kopje(): Part[] {
  const stones: [r: number, x: number, y: number, z: number, squash: number, tone: number][] = [
    [4.2, 0, 1.2, 0, 0.85, 0xe2e2e2], [3.1, 4.6, 0.8, 1.2, 0.8, 0xd2d2d2], [2.9, -4.4, 0.7, -1.0, 0.85, 0xdcdcdc], [2.6, 1.2, 0.7, 4.4, 0.8, 0xc8c8c8], [2.7, -1.6, 0.6, -4.2, 0.8, 0xd0d0d0],
    [2.6, 1.9, 4.7, 0.4, 0.8, 0xf2f2f2], [2.3, -2.0, 4.4, -0.6, 0.9, 0xe6e6e6], [1.9, 0.1, 7.0, 0.1, 0.8, 0xffffff], [1.3, 6.9, 0.4, -1.7, 0.8, 0xdadada], [1.1, -6.4, 0.3, 2.2, 0.8, 0xcccccc], [0.9, 4.0, 3.4, 2.4, 0.9, 0xf0f0f0],
  ];
  return [
    { kind: 'kopje', role: 'stone', lod: 'near', geometry: merge([...stones.map(([r, x, y, z, k, t]) => blob(r, x, y, z, k, t, r > 2 ? 2 : 1)), blob(2.3, 0.5, 8.2, 0.2, 0.36, 0xffffff, 2)]) },
    { kind: 'kopje', role: 'stone', lod: 'far', geometry: merge([...stones.slice(0, 8).map(([r, x, y, z, k, t]) => blob(r, x, y, z, k, t, 1)), blob(2.3, 0.5, 8.2, 0.2, 0.36, 0xffffff, 1)]) },
  ];
}

/** A castle of red clay, higher than a man, that somebody very small has built. */
function mound(): Part[] {
  const [CLAY, DARK] = [0xb4683f, 0x965434];
  return [
    { kind: 'termite', role: 'plain', lod: 'near', geometry: merge([cone(1.0, 1.5, 0, -0.3, 0, CLAY, 8), cone(0.58, 2.7, 0.08, -0.2, 0.05, CLAY, 7), cone(0.42, 1.9, 0.52, -0.2, 0.2, DARK, 6), cone(0.4, 1.7, -0.48, -0.2, 0.12, CLAY, 6), cone(0.34, 1.35, 0.05, -0.2, -0.58, DARK, 6), cone(0.3, 1.0, -0.3, -0.2, 0.62, CLAY, 5)]) },
    { kind: 'termite', role: 'plain', lod: 'far', geometry: merge([cone(0.95, 1.5, 0, -0.3, 0, DARK, 5), cone(0.6, 2.7, 0.05, -0.2, 0, CLAY, 5)]) },
  ];
}

/** A tree aloe with candles of orange blossom. */
function aloe(): Part[] {
  const [LEAF, PALE] = [0x7d9a72, 0x95b088];
  const rosette = Array.from({ length: 11 }, (_, i) => {
    const a = i * 2.4;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const high = (i % 3) * 0.24;
    return [bar([s * 0.08, 1.5, c * 0.08], [s * 0.62, 1.72 + high, c * 0.62], 0.075, i % 2 ? LEAF : PALE), bar([s * 0.6, 1.7 + high, c * 0.6], [s * 1.0, 1.5 + high * 1.3, c * 1.0], 0.035, PALE)];
  }).flat();
  const candles = [[0.05, 0.1], [0.24, -0.12], [-0.2, 0.02]].flatMap(([x, z], i) => [bar([x * 0.5, 1.7, z * 0.5], [x, 2.35 + (i % 2) * 0.2, z], 0.03, 0x8a7a4c), cone(0.1, 0.62, x, 2.3 + (i % 2) * 0.2, z, i % 2 ? 0xf2802c : 0xe8562a, 6)]);
  return [
    { kind: 'aloe', role: 'plain', lod: 'near', geometry: merge([pole(0.17, 0.13, 1.6, 0x7a6552, 6), ...rosette, ...candles]) },
    { kind: 'aloe', role: 'plain', lod: 'far', geometry: merge([pole(0.17, 0.13, 1.6, 0x7a6552, 3), ball(0.75, 0, 1.75, 0, LEAF, 1, 0.45, 1, 0), cone(0.16, 0.9, 0, 2, 0, 0xee6c2b, 4)]) },
  ];
}

/** Houses of clay under straw, a store on legs, the thorns around the cattle, and pots. */
function village(): Part[] {
  const [CLAY, BAND, STRAW, PALE, BEAM] = [0xc98f5e, 0xf0e2c4, 0xb99a55, 0xceb26c, 0x6a4c32];
  const zigzag = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const b = ((i + 1) / 16) * Math.PI * 2;
    const [y0, y1] = i % 2 ? [0.95, 1.35] : [1.35, 0.95];
    return bar([Math.sin(a) * 2.13, y0, Math.cos(a) * 2.13], [Math.sin(b) * 2.13, y1, Math.cos(b) * 2.13], 0.06, 0x8c3f2a);
  });
  // Shaggy at the edge: a second cone looks out from under the first.
  const roof = (sides: number) => [cone(3.05, 2.5, 0, 1.85, 0, STRAW, sides), cone(2.5, 2.35, 0, 2.2, 0, PALE, sides), cone(0.4, 0.85, 0, 4.2, 0, BEAM, 6)];
  const thorns = Array.from({ length: 13 }, (_, i) => {
    const a = i * 2.4;
    const r = 0.5 + (i % 4) * 0.22;
    return bar([Math.sin(a) * r, -0.1, Math.cos(a) * r], [Math.sin(a + 2.2) * r * 1.5, 0.75 + (i % 3) * 0.28, Math.cos(a + 2.2) * r * 1.5], 0.04, i % 2 ? 0x8a7458 : 0x6f5a42);
  });
  const pot = (x: number, z: number, r: number, color: number) => [ball(r, x, r * 0.85, z, color, 1, 0.95, 1, 1), cyl(r * 0.45, r * 0.6, r * 0.45, x, r * 1.6, z, color, 7)];
  return [
    { kind: 'rondavel', role: 'plain', lod: 'near', geometry: merge([cyl(2.12, 2.05, 2.5, 0, -0.5, 0, CLAY, 14), cyl(2.15, 2.15, 0.12, 0, 0.72, 0, BAND, 14), cyl(2.13, 2.13, 0.12, 0, 1.5, 0, BAND, 14), ...zigzag, ...roof(13), box(1.0, 1.75, 0.2, 0, 0.88, 2.05, BEAM), box(0.8, 1.6, 0.24, 0, 0.8, 2.05, 0x2b1d14)]) },
    { kind: 'rondavel', role: 'plain', lod: 'far', geometry: merge([cyl(2.15, 2.1, 2.5, 0, -0.5, 0, CLAY, 7), cone(3.05, 2.6, 0, 1.85, 0, STRAW, 7), box(1.0, 1.75, 0.2, 0, 0.88, 2.0, BEAM)]) },
    { kind: 'rondavel', role: 'window', geometry: merge([box(0.5, 0.5, 0.16, 1.45, 1.2, 1.52, 0xffffff).translate(0, 0, 0), box(0.16, 0.5, 0.5, -2.06, 1.25, 0.2, 0xffffff)]) },
    { kind: 'granary', role: 'plain', geometry: merge([...[[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]].map(([x, z]) => cyl(0.09, 0.09, 1.1, x, -0.4, z, BEAM, 5)), cyl(0.75, 0.9, 1.25, 0, 0.65, 0, 0xd9b27a, 9), cyl(0.92, 0.92, 0.1, 0, 1.2, 0, BEAM, 9), cone(1.3, 1.05, 0, 1.8, 0, STRAW, 9), cone(0.95, 1.0, 0, 2.0, 0, PALE, 9)]) },
    { kind: 'boma', role: 'plain', geometry: merge([...thorns, blob(0.8, 0, 0.2, 0, 0.5, 0x7a6448, 0)]) },
    { kind: 'pots', role: 'plain', geometry: merge([...pot(0, 0, 0.42, 0xb5613a), ...pot(0.75, 0.3, 0.3, 0x8f4a30), ...pot(-0.6, 0.45, 0.34, 0xc97f4e), box(0.9, 0.12, 0.6, 0.2, 0.05, -0.8, 0xa98658)]) },
  ];
}

/** Everything that grows and stands only in the savanna. */
export const savannaParts = (): Part[] => [...acacia(), ...baobab(), ...kopje(), ...mound(), ...aloe(), ...village()];
