import { BoxGeometry, ConeGeometry, IcosahedronGeometry, type BufferGeometry } from 'three';
import { bar, merge, paint, taper } from '../shapes';
import { coldSpecies, type ColdName } from './coldSpecies';
import { homeSpecies, type HomeName } from './homeSpecies';
import { hotSpecies, type HotName } from './hotSpecies';
import { plainSpecies, type PlainName } from './plainSpecies';
import { rareSpecies, type RareName } from './rareSpecies';
import { waterSpecies, type WaterName } from './waterSpecies';
import { woodSpecies, type WoodName } from './woodSpecies';

type OldName = 'deer' | 'fox' | 'hare' | 'cow' | 'sheep' | 'camel' | 'elephant' | 'monkey' | 'goat' | 'bear' | 'seal' | 'giraffe' | 'zebra' | 'antelope' | 'lion' | 'lioness';
export type SpeciesName = OldName | WoodName | PlainName | WaterName | HotName | ColdName | HomeName | RareName;

/** A part that turns by itself. */
export interface Joint {
  shape: BufferGeometry;
  /** Where it is fixed to the body. */
  at: [number, number, number];
}

export interface Species {
  body: BufferGeometry;
  leg: BufferGeometry;
  /** Hip positions: x, y, z. */
  hips: [number, number, number][];
  run: number;
  /** Distance at which a standing car would be noticed. */
  shy: number;
  /** Bounding gait instead of a trot. */
  leap: number;
  /** Neck and head; `down` = how far they turn until the mouth is at the ground. */
  head?: Joint & { down: number };
  tail?: Joint;
  /** How deep it lies in the water, metres; without it as deep as its legs are long. */
  draught?: number;
  /** The left eye, measured from the neck: those that give the light of a lamp back at night. */
  shine?: [number, number, number];
  /** The left wing, spread; the other one is its mirror image. Only seen in flight. */
  wing?: Joint;
  /** Colours of the coat, one for each animal. */
  coats?: number[];
}

export const box = (w: number, h: number, l: number, x: number, y: number, z: number, c: number) => paint(new BoxGeometry(w, h, l).translate(x, y, z), c);
const legs = (x: number, y: number, z: number): [number, number, number][] => [[x, y, z], [-x, y, z], [x, y, -z], [-x, y, -z]];
const leg = (w: number, h: number, c: number, hoof: number) => merge([box(w, h, w, 0, -h / 2, 0, c), box(w * 1.1, h * 0.14, w * 1.2, 0, -h * 0.94, 0.01, hoof)]);

/** Low-poly animals: a body and one leg that is drawn four times and swung. Each is made when the first of its kind is met. */
function oldSpecies(): Record<OldName, () => Species> {
  const deer = 0xa9703f;
  const fox = 0xd9702b;
  const camel = 0xc99a5e;
  const grey = 0x8b8983;
  const fur = 0x7a5236;
  const cream = 0xfff6e2;
  const [sand, patch] = [0xe3b266, 0xa4622f];
  const [white, black] = [0xf6f2e8, 0x2a2624];
  const impala = 0xdc9a58;
  const tawny = 0xcf9a56;
  const paw = (c: number) => merge([box(0.15, 0.15, 0.62, 0, -0.06, 0.2, c), box(0.17, 0.13, 0.16, 0, -0.07, 0.52, c)]);
  const cat = (c: number) => [
    taper(0.05, 0.62, [0.31, 0.6, -0.85], [0.21, 0.55, -0.72], c),
    taper(0.4, 0.98, [0.22, 0.78, 0.35], [0.15, 0.86, 0.5], c),
    box(0.32, 0.3, 0.34, 0, 0.96, 0.9, c),
    box(0.2, 0.17, 0.18, 0, 0.88, 1.12, 0xecd2a0),
    box(0.1, 0.06, 0.05, 0, 0.95, 1.21, black),
    ...[1, -1].flatMap((s) => [box(0.1, 0.1, 0.06, s * 0.15, 1.13, 0.84, c), box(0.05, 0.05, 0.03, s * 0.1, 1.0, 1.075, black)]),
    bar([0, 0.3, -0.8], [0.5, 0.1, -1.25], 0.035, c),
    bar([0.5, 0.1, -1.25], [0.72, 0.12, -1.05], 0.06, 0x5f3a20),
  ];
  return {
    deer: () => ({
      body: merge([
        taper(0.82, 1.3, [0.2, 0.55, -0.62], [0.17, 0.5, -0.58], deer),
        box(0.36, 0.1, 1.0, 0, 0.84, 0, 0xe4cda6),
        taper(1.15, 1.75, [0.1, 0.66, 0.36], [0.08, 0.86, 0.64], deer),
        box(0.18, 0.2, 0.4, 0, 1.78, 0.88, deer),
        box(0.12, 0.1, 0.06, 0, 1.74, 1.1, 0x33271f),
        box(0.14, 0.16, 0.08, 0, 1.2, -0.63, 0xf3ead8),
        ...[1, -1].flatMap((s) => [
          box(0.12, 0.05, 0.05, s * 0.15, 1.9, 0.72, deer),
          paint(new BoxGeometry(0.04, 0.5, 0.04).rotateZ(-s * 0.45).translate(s * 0.2, 2.1, 0.72), 0xe0cfae),
          paint(new BoxGeometry(0.035, 0.28, 0.035).rotateZ(s * 0.5).translate(s * 0.2, 2.22, 0.76), 0xe0cfae),
        ]),
      ]),
      leg: leg(0.09, 0.86, 0x8c5c35, 0x2f251e),
      hips: legs(0.13, 0.88, 0.42),
      run: 12,
      shy: 34,
      leap: 0.45,
    }),
    fox: () => ({
      body: merge([
        taper(0.3, 0.52, [0.11, 0.3, -0.32], [0.09, 0.28, -0.3], fox),
        box(0.16, 0.05, 0.5, 0, 0.31, 0, 0xf5ecdd),
        taper(0.46, 0.7, [0.11, 0.5, 0.24], [0.09, 0.46, 0.28], fox),
        paint(new ConeGeometry(0.075, 0.24, 4).rotateX(Math.PI / 2).translate(0, 0.54, 0.6), 0xf5ecdd),
        ...[1, -1].map((s) => paint(new ConeGeometry(0.045, 0.13, 3).translate(s * 0.07, 0.75, 0.36), 0x3a2a22)),
        paint(new ConeGeometry(0.1, 0.55, 5).rotateX(-Math.PI / 2 - 0.25).translate(0, 0.4, -0.55), fox),
        paint(new ConeGeometry(0.07, 0.2, 5).rotateX(-Math.PI / 2 - 0.25).translate(0, 0.35, -0.82), 0xf5ecdd),
      ]),
      leg: leg(0.05, 0.32, 0x3a2a22, 0x2a1f1a),
      hips: legs(0.07, 0.33, 0.22),
      run: 9.5,
      shy: 27,
      leap: 0.14,
    }),
    hare: () => ({
      body: merge([
        paint(new IcosahedronGeometry(0.19, 0).scale(0.8, 0.85, 1.25).translate(0, 0.24, -0.04), 0xffffff),
        paint(new IcosahedronGeometry(0.11, 0).translate(0, 0.38, 0.2), 0xffffff),
        ...[1, -1].map((s) => box(0.04, 0.24, 0.03, s * 0.045, 0.57, 0.15, 0xf0f0f0)),
        box(0.08, 0.08, 0.08, 0, 0.27, -0.28, 0xffffff),
      ]),
      leg: leg(0.05, 0.16, 0xe6e6e6, 0xcccccc),
      hips: legs(0.08, 0.16, 0.13),
      run: 8.5,
      shy: 20,
      leap: 0.34,
    }),
    cow: () => ({
      body: merge([
        taper(0.62, 1.36, [0.34, 0.85, -0.85], [0.3, 0.8, -0.82], 0xf2ece0),
        box(0.64, 0.42, 0.6, 0.01, 1.12, -0.3, 0x3a302b),
        box(0.62, 0.3, 0.36, -0.02, 1.0, 0.5, 0x3a302b),
        box(0.34, 0.38, 0.52, 0, 1.18, 1.06, 0xf2ece0),
        box(0.36, 0.2, 0.18, 0, 1.06, 1.32, 0xe3a9a0),
        box(0.3, 0.16, 0.34, 0, 0.58, -0.45, 0xe3a9a0),
        ...[1, -1].flatMap((s) => [box(0.2, 0.08, 0.06, s * 0.26, 1.32, 0.92, 0x3a302b), box(0.05, 0.16, 0.05, s * 0.13, 1.44, 0.94, 0xe8dcc0)]),
        box(0.05, 0.6, 0.05, 0, 1.0, -0.88, 0x3a302b),
      ]),
      leg: leg(0.16, 0.66, 0xf2ece0, 0x2f2a26),
      hips: legs(0.22, 0.68, 0.62),
      run: 4,
      shy: 7,
      leap: 0.03,
    }),
    sheep: () => ({
      body: merge([
        paint(new IcosahedronGeometry(0.42, 1).scale(0.85, 0.8, 1.25).translate(0, 0.68, 0), 0xf7f3e8),
        box(0.2, 0.26, 0.3, 0, 0.82, 0.58, 0x3d3632),
        box(0.24, 0.1, 0.2, 0, 0.98, 0.5, 0xf7f3e8),
        ...[1, -1].map((s) => box(0.14, 0.05, 0.06, s * 0.15, 0.9, 0.5, 0x3d3632)),
      ]),
      leg: leg(0.08, 0.36, 0x3d3632, 0x2a2421),
      hips: legs(0.15, 0.38, 0.27),
      run: 5,
      shy: 9,
      leap: 0.1,
    }),
    camel: () => ({
      body: merge([
        taper(1.25, 1.95, [0.36, 0.95, -0.95], [0.26, 0.85, -0.85], camel),
        ...[0.42, -0.38].map((z) => paint(new IcosahedronGeometry(0.36, 0).scale(0.7, 1.15, 0.85).translate(0, 2.05, z), 0xb98a50)),
        // A long neck in a bow: down, forwards and up again.
        bar([0, 1.65, 0.85], [0, 1.45, 1.35], 0.17, camel),
        bar([0, 1.45, 1.35], [0, 2.35, 1.75], 0.13, camel),
        box(0.24, 0.26, 0.5, 0, 2.45, 1.92, camel),
        box(0.18, 0.16, 0.16, 0, 2.38, 2.2, 0xe0bd88),
        ...[1, -1].map((s) => box(0.06, 0.13, 0.05, s * 0.12, 2.64, 1.76, 0xb98a50)),
        // A striped blanket between the humps.
        box(0.6, 0.5, 0.36, 0, 1.76, 0.02, 0xc23f3a),
        box(0.62, 0.1, 0.38, 0, 1.7, 0.02, 0xf2c23c),
        box(0.05, 0.6, 0.05, 0, 1.45, -0.98, 0xa67a44),
      ]),
      leg: leg(0.15, 1.28, 0xb98a50, 0x6d5133),
      hips: legs(0.24, 1.3, 0.68),
      run: 5,
      shy: 8,
      leap: 0.05,
    }),
    elephant: () => ({
      body: merge([
        taper(1.25, 2.75, [0.72, 1.3, -1.35], [0.52, 1.05, -1.15], grey),
        taper(1.9, 2.95, [0.42, 2.05, 1.2], [0.36, 1.9, 1.15], grey),
        // The trunk hangs down and curls at its end.
        bar([0, 2.2, 2.0], [0, 1.2, 2.35], 0.19, grey),
        bar([0, 1.25, 2.33], [0, 0.55, 2.3], 0.14, 0x7d7b75),
        bar([0, 0.58, 2.3], [0, 0.45, 2.55], 0.11, 0x7d7b75),
        ...[1, -1].flatMap((s) => [
          paint(new BoxGeometry(0.1, 1.05, 0.85).rotateY(s * 0.55).translate(s * 0.72, 2.3, 1.3), 0x979590),
          bar([s * 0.28, 1.95, 1.95], [s * 0.34, 1.45, 2.6], 0.06, 0xf3ead2),
          box(0.04, 0.07, 0.07, s * 0.39, 2.5, 1.82, 0x24211e),
        ]),
        box(0.07, 0.95, 0.07, 0, 1.85, -1.38, 0x7d7b75),
      ]),
      leg: leg(0.42, 1.3, 0x82807a, 0x9d9a90),
      hips: legs(0.42, 1.32, 0.88),
      run: 5.5,
      shy: 17,
      leap: 0.02,
    }),
    monkey: () => ({
      body: merge([
        taper(0.3, 0.72, [0.14, 0.16, -0.2], [0.12, 0.24, -0.06], fur),
        paint(new IcosahedronGeometry(0.17, 0).translate(0, 0.86, 0.14), fur),
        box(0.2, 0.18, 0.08, 0, 0.84, 0.29, 0xe2b48c),
        ...[1, -1].map((s) => box(0.05, 0.1, 0.06, s * 0.19, 0.88, 0.13, 0xe2b48c)),
        bar([0, 0.36, -0.2], [0, 0.55, -0.55], 0.03, fur),
        bar([0, 0.55, -0.55], [0, 0.95, -0.5], 0.03, fur),
      ]),
      leg: leg(0.07, 0.36, 0x6a452c, 0xe2b48c),
      hips: legs(0.12, 0.38, 0.15),
      run: 7.5,
      shy: 24,
      leap: 0.3,
    }),
    bear: () => ({
      body: merge([
        // Higher behind than in front, with a long neck: that is how one tells it from a brown one.
        taper(0.72, 1.5, [0.46, 0.35, -1.15], [0.36, 0.25, -0.98], cream),
        taper(0.7, 1.42, [0.42, 1.0, 0.2], [0.32, 0.92, 0.2], cream),
        bar([0, 1.12, 0.8], [0, 1.2, 1.5], 0.27, cream),
        taper(1.02, 1.42, [0.2, 1.78, 1.36], [0.16, 1.68, 1.36], cream),
        box(0.2, 0.18, 0.34, 0, 1.13, 1.9, 0xe6d8b8),
        box(0.13, 0.09, 0.05, 0, 1.18, 2.08, 0x1d1a1a),
        ...[1, -1].flatMap((s) => [box(0.09, 0.1, 0.06, s * 0.15, 1.46, 1.44, 0xe0d0ae), box(0.05, 0.05, 0.04, s * 0.11, 1.3, 1.76, 0x1d1a1a)]),
        box(0.16, 0.14, 0.12, 0, 1.2, -1.14, 0xe6d8b8),
      ]),
      leg: leg(0.27, 0.8, 0xe9dcbd, 0xd6c7a4),
      hips: legs(0.29, 0.82, 0.72),
      run: 8,
      shy: 34,
      leap: 0.12,
    }),
    seal: () => ({
      body: merge([
        // Fat in the middle, thin at both ends, head up.
        taper(0.02, 0.46, [0.3, 0.42, -0.45], [0.2, 0.36, -0.4], 0x9aa3a8),
        taper(0.03, 0.34, [0.2, -0.42, -0.95], [0.12, -0.38, -0.85], 0x8c969c),
        taper(0.1, 0.52, [0.22, 0.72, 0.36], [0.15, 0.7, 0.3], 0xa9b1b5),
        paint(new IcosahedronGeometry(0.17, 1).scale(1, 0.95, 1.15).translate(0, 0.52, 0.78), 0x9aa3a8),
        box(0.14, 0.1, 0.08, 0, 0.48, 0.97, 0xc9cfd1),
        ...[1, -1].flatMap((s) => [box(0.05, 0.06, 0.03, s * 0.08, 0.57, 0.93, 0x14171a), paint(new BoxGeometry(0.16, 0.05, 0.34).rotateY(s * 0.4).translate(s * 0.1, 0.08, -1.05), 0x6f7a80), box(0.1, 0.02, 0.14, s * 0.12, 0.465, -0.1 + s * 0.12, 0x6f7a80)]),
      ]),
      leg: merge([box(0.24, 0.05, 0.13, 0, -0.06, 0, 0x6f7a80)]),
      hips: [[0.34, 0.12, 0.3], [-0.34, 0.12, 0.3], [0.3, 0.1, 0.12], [-0.3, 0.1, 0.12]],
      run: 3,
      shy: 24,
      leap: 0.07,
    }),
    giraffe: () => ({
      body: merge([
        // The back falls away from the shoulders, and the neck is longer than the legs.
        taper(1.95, 2.95, [0.36, 0.8, -0.8], [0.26, 0.78, -0.62], sand),
        taper(2.5, 3.2, [0.27, 0.85, 0.25], [0.2, 0.92, 0.45], sand),
        taper(2.75, 4.95, [0.2, 1.05, 0.5], [0.11, 1.62, 1.36], sand),
        box(0.22, 0.24, 0.62, 0, 5.02, 1.74, sand),
        box(0.18, 0.16, 0.2, 0, 4.94, 2.04, 0xf0d9ac),
        ...[1, -1].flatMap((s) => [bar([s * 0.06, 5.1, 1.55], [s * 0.08, 5.36, 1.5], 0.025, patch), box(0.07, 0.07, 0.07, s * 0.08, 5.38, 1.5, black), box(0.18, 0.07, 0.05, s * 0.18, 5.08, 1.48, sand), box(0.03, 0.05, 0.06, s * 0.12, 5.07, 1.8, black)]),
        // Patches of every size, on both flanks and up the neck.
        ...[1, -1].flatMap((s) => [[2.65, 0.5, 0.34, 0.42], [2.62, 0.02, 0.36, 0.4], [2.6, -0.42, 0.34, 0.34], [2.22, 0.34, 0.26, 0.36], [2.2, -0.12, 0.28, 0.4], [2.24, -0.56, 0.26, 0.26]].map(([y, z, h, l]) => box(0.04, h, l, s * (0.36 - (y - 1.95) * 0.1), y, z, patch))),
        ...[0, 1, 2, 3, 4].map((i) => box(0.4 - i * 0.045, 0.24, 0.3 - i * 0.02, 0, 3.05 + i * 0.38, 0.92 + i * 0.125, patch)),
        bar([0, 3.2, 0.42], [0, 4.95, 1.3], 0.04, patch),
        bar([0, 2.6, -0.72], [0, 1.75, -0.9], 0.03, sand),
        box(0.09, 0.3, 0.09, 0, 1.62, -0.92, black),
      ]),
      leg: leg(0.15, 1.98, sand, 0x5b4633),
      hips: legs(0.21, 2.0, 0.6),
      run: 9,
      shy: 26,
      leap: 0.12,
    }),
    // Both lie like the ones in front of old museums. They have seen cars before.
    lion: () => ({
      body: merge([
        ...cat(tawny),
        paint(new IcosahedronGeometry(0.42, 1).scale(1, 1.1, 0.72).translate(0, 0.86, 0.56), 0x8a4d26),
        paint(new IcosahedronGeometry(0.31, 1).scale(1, 1.05, 0.7).translate(0, 0.92, 0.69), 0xb8702f),
      ]),
      leg: paw(tawny),
      hips: [[0.24, 0.16, 0.72], [-0.24, 0.16, 0.72], [0.34, 0.16, -0.62], [-0.34, 0.16, -0.62]],
      run: 0,
      shy: 0,
      leap: 0,
    }),
    lioness: () => ({
      body: merge(cat(0xd8ab6a)),
      leg: paw(0xd8ab6a),
      hips: [[0.2, 0.15, 0.7], [-0.2, 0.15, 0.7], [0.31, 0.15, -0.6], [-0.31, 0.15, -0.6]],
      run: 0,
      shy: 0,
      leap: 0,
    }),
    zebra: () => ({
      body: merge([
        taper(0.78, 1.42, [0.28, 0.7, -0.72], [0.23, 0.66, -0.68], white),
        taper(1.15, 1.85, [0.15, 0.85, 0.42], [0.1, 1.12, 0.78], white),
        box(0.2, 0.26, 0.5, 0, 1.78, 1.12, white),
        box(0.18, 0.19, 0.14, 0, 1.72, 1.42, black),
        ...[1, -1].map((s) => box(0.05, 0.16, 0.05, s * 0.08, 1.97, 0.92, white)),
        // Stripes go right around: a little wider than the body, a little further in at the top.
        ...[-0.6, -0.38, -0.16, 0.06, 0.28, 0.5].map((z) => taper(0.8, 1.44, [0.29, z + 0.05, z - 0.05], [0.24, z + 0.04, z - 0.04], black)),
        ...[0, 1, 2].map((i) => box(0.28 - i * 0.045, 0.07, 0.36, 0, 1.36 + i * 0.17, 0.74 + i * 0.09, black)),
        ...[1, -1].flatMap((s) => [box(0.05, 0.5, 0.04, s * 0.17, 1.1, -0.72, black), box(0.05, 0.42, 0.04, s * 0.085, 1.06, -0.72, black)]),
        box(0.21, 0.27, 0.05, 0, 1.78, 1.02, black),
        box(0.21, 0.27, 0.05, 0, 1.78, 1.2, black),
        bar([0, 1.42, 0.45], [0, 1.95, 0.8], 0.05, black),
        bar([0, 1.32, -0.7], [0, 0.85, -0.82], 0.035, black),
      ]),
      leg: merge([box(0.12, 0.8, 0.12, 0, -0.4, 0, white), ...[0.12, 0.3, 0.48].map((y) => box(0.13, 0.07, 0.13, 0, -y, 0, black)), box(0.13, 0.11, 0.14, 0, -0.76, 0.01, black)]),
      hips: legs(0.17, 0.82, 0.52),
      run: 11,
      shy: 28,
      leap: 0.22,
    }),
    antelope: () => ({
      body: merge([
        taper(0.66, 1.04, [0.15, 0.44, -0.48], [0.13, 0.4, -0.44], impala),
        box(0.27, 0.1, 0.8, 0, 0.67, 0, 0xf6ead2),
        ...[1, -1].map((s) => box(0.03, 0.09, 0.7, s * 0.15, 0.78, 0, 0x4a3022)),
        taper(0.92, 1.42, [0.08, 0.52, 0.28], [0.06, 0.68, 0.5], impala),
        box(0.14, 0.16, 0.3, 0, 1.45, 0.72, impala),
        box(0.09, 0.08, 0.06, 0, 1.41, 0.88, black),
        box(0.12, 0.16, 0.05, 0, 0.92, -0.49, 0xf6ead2),
        // Horns like a lyre.
        ...[1, -1].flatMap((s) => [bar([s * 0.04, 1.52, 0.62], [s * 0.15, 1.78, 0.52], 0.022, black), bar([s * 0.15, 1.78, 0.52], [s * 0.08, 2.05, 0.5], 0.018, black), box(0.1, 0.05, 0.04, s * 0.12, 1.52, 0.6, impala)]),
      ]),
      leg: leg(0.065, 0.7, 0xd2904e, black),
      hips: legs(0.1, 0.71, 0.34),
      run: 13,
      shy: 34,
      leap: 0.75,
    }),
    goat: () => ({
      body: merge([
        taper(0.5, 0.98, [0.22, 0.48, -0.5], [0.17, 0.42, -0.46], 0xe9e2d2),
        box(0.26, 0.26, 0.5, 0, 0.5, 0.05, 0xd8cdb6),
        taper(0.82, 1.2, [0.11, 0.6, 0.32], [0.09, 0.66, 0.46], 0xe9e2d2),
        box(0.17, 0.2, 0.36, 0, 1.2, 0.68, 0xe9e2d2),
        box(0.08, 0.2, 0.06, 0, 1.02, 0.78, 0xcbbd9f),
        box(0.1, 0.12, 0.1, 0, 0.98, -0.52, 0xd8cdb6),
        // Horns in a bow over the back.
        ...[1, -1].flatMap((s) => [bar([s * 0.06, 1.3, 0.6], [s * 0.12, 1.6, 0.44], 0.035, 0x5b4a3a), bar([s * 0.12, 1.6, 0.44], [s * 0.17, 1.58, 0.16], 0.026, 0x5b4a3a), box(0.1, 0.05, 0.05, s * 0.13, 1.24, 0.56, 0xd8cdb6)]),
      ]),
      leg: leg(0.08, 0.52, 0xcfc4ac, 0x2f2a26),
      hips: legs(0.13, 0.54, 0.34),
      run: 7,
      shy: 10,
      leap: 0.3,
    }),
  };
}

/** How to make one of every kind. */
export const SPECIES: Record<SpeciesName, () => Species> = { ...oldSpecies(), ...woodSpecies, ...plainSpecies, ...waterSpecies, ...hotSpecies, ...coldSpecies, ...homeSpecies, ...rareSpecies };
