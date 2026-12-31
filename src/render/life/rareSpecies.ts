import { TorusGeometry, type BufferGeometry } from 'three';
import { ball, bar, block, box, cone, merge, paint, taper } from '../shapes';
import type { Species } from './species';
import { both, eyes, hips, spread, tuft, wedge } from './wildParts';

/** The rare ones who came last; the last names are not animals of their own but the same animal in another shape. */
export type RareName = 'eagle' | 'roadrunner' | 'armadillo' | 'armadilloball' | 'raccoon' | 'raccoonup' | 'raccoonwash' | 'jerboa';

type V3 = [number, number, number];
const grown = (k: number, g: BufferGeometry) => g.scale(k, k, k);

/** A golden eagle: dark brown, a golden nape, a yellow hook. */
function eagle(): Species {
  const [brown, dark, mid, gold, yellow, black] = [0x55391f, 0x35230f, 0x7a5530, 0xd69a3a, 0xf2bf2c, 0x1a1410];
  return {
    body: merge([
      // It sits upright: chest high in front, the back runs down to the tail.
      ball(0.17, 0, 0.45, 0.04, brown, 0.95, 1.2, 1.05, 1),
      ball(0.15, 0, 0.35, -0.09, brown, 0.92, 0.95, 1.4, 1),
      ball(0.12, 0, 0.43, 0.11, mid, 0.95, 1.2, 0.8, 1),
      // Folded wings lie flat against the sides: a light patch at the shoulder, long dark quills that cross over the tail.
      ...both((s) => [
        block(
          [[s * 0.17, 0.35, 0.09], [s * 0.13, 0.35, 0.09], [s * 0.085, 0.27, -0.24], [s * 0.115, 0.27, -0.24]],
          [[s * 0.17, 0.56, 0.06], [s * 0.12, 0.57, 0.06], [s * 0.07, 0.37, -0.25], [s * 0.1, 0.36, -0.25]],
          dark,
        ),
        ball(0.09, s * 0.155, 0.505, 0.005, mid, 0.28, 0.8, 1.15, 1),
        bar([s * 0.11, 0.34, -0.2], [s * 0.02, 0.23, -0.48], 0.022, black),
        bar([s * 0.12, 0.3, -0.19], [s * 0.06, 0.18, -0.4], 0.017, black),
        bar([s * 0.1, 0.38, -0.2], [s * 0.015, 0.29, -0.46], 0.017, dark),
      ]),
    ]),
    // Feathered trousers, yellow toes with black claws.
    leg: merge([
      taper(-0.15, 0.03, [0.028, 0.03, -0.03], [0.065, 0.07, -0.065], mid),
      box(0.038, 0.09, 0.038, 0, -0.19, 0, yellow),
      ...[-0.05, 0, 0.05].flatMap((x) => [bar([0, -0.225, 0], [x, -0.245, 0.09], 0.016, yellow), bar([x, -0.245, 0.09], [x * 1.1, -0.262, 0.12], 0.008, black)]),
      bar([0, -0.225, 0], [0, -0.25, -0.07], 0.016, yellow),
    ]),
    hips: [[0.08, 0.265, 0.02], [-0.08, 0.265, 0.02]],
    head: {
      at: [0, 0.6, 0.1],
      down: 0.9,
      shape: grown(1.22, merge([
        ball(0.085, 0, 0.02, -0.005, gold, 1, 1.15, 1, 1),
        ball(0.082, 0, 0.11, 0.045, brown, 0.98, 0.92, 1.15, 1),
        // Golden hackles down the nape.
        ...[-0.05, 0, 0.05].map((x) => tuft(0.035, 0.13, x, 0.09, -0.045, gold, 4)),
        box(0.128, 0.011, 0.062, 0, 0.143, 0.078, dark),
        // A yellow cere, then a grey hook that bends down to a black point.
        wedge(0.11, 0.152, [0.027, 0.078, 0.127], [0.017, 0.086, 0.121], yellow),
        wedge(0.15, 0.187, [0.015, 0.088, 0.12], [0.01, 0.088, 0.115], 0x6c6a70),
        wedge(0.185, 0.208, [0.01, 0.088, 0.115], [0.006, 0.072, 0.103], 0x4a474e),
        wedge(0.206, 0.22, [0.006, 0.072, 0.103], [0.001, 0.05, 0.056], black),
        wedge(0.11, 0.17, [0.018, 0.064, 0.08], [0.006, 0.078, 0.087], 0xc9962a),
        ...both((s) => [ball(0.024, s * 0.064, 0.118, 0.092, yellow, 0.7, 1, 1, 0), box(0.012, 0.018, 0.018, s * 0.08, 0.118, 0.098, black)]),
      ])),
    },
    tail: { at: [0, 0.3, -0.24], shape: merge([wedge(-0.2, 0.02, [0.11, -0.085, -0.055], [0.07, -0.02, 0.02], brown), wedge(-0.27, -0.19, [0.12, -0.11, -0.085], [0.11, -0.082, -0.052], black)]) },
    wing: { at: [0.13, 0.52, 0], shape: spread(0.95, 0.42, brown, dark) },
    shine: [0.098, 0.146, 0.122],
    run: 3,
    shy: 20,
    leap: 0,
  };
}

/** Half bird, half arrow: a shaggy crest, a long beak, a longer tail. */
function roadrunner(): Species {
  const [brown, dark, cream, grey] = [0x8a6a45, 0x3b2f27, 0xeadfc0, 0x8fa0a8];
  // Pale flecks in rows along the back: they are what one knows it by.
  const flecks = [-0.09, -0.045, 0, 0.045, 0.09].flatMap((z, i) => both((s) => [box(0.008, 0.008, 0.022, s * (0.022 + (i % 2) * 0.022), 0.376 - (i % 2) * 0.01 - Math.abs(z) * 0.12, z - 0.02, cream), box(0.008, 0.008, 0.026, s * (0.078 - Math.abs(z) * 0.1), 0.337 - Math.abs(z) * 0.1, z, dark)]));
  return {
    body: merge([
      ball(0.105, 0, 0.29, -0.02, brown, 0.85, 0.85, 1.55, 1),
      ball(0.085, 0, 0.265, 0.03, cream, 0.85, 0.75, 1.45, 1),
      ...both((s) => [ball(0.064, s * 0.072, 0.3, -0.05, dark, 0.3, 0.62, 1.7, 1), bar([s * 0.075, 0.32, -0.06], [s * 0.035, 0.305, -0.21], 0.012, dark)]),
      ...flecks,
    ]),
    leg: merge([
      bar([0, 0, 0], [0, -0.08, -0.03], 0.018, brown), bar([0, -0.08, -0.03], [0, -0.215, 0.005], 0.0095, grey),
      bar([0, -0.215, 0], [0.025, -0.228, 0.065], 0.007, grey), bar([0, -0.215, 0], [-0.025, -0.228, 0.065], 0.007, grey), bar([0, -0.215, 0], [0, -0.228, -0.055], 0.007, grey),
    ]),
    hips: [[0.05, 0.23, 0], [-0.05, 0.23, 0]],
    head: {
      at: [0, 0.33, 0.13],
      down: 1.2,
      shape: merge([
        bar([0, -0.02, -0.02], [0, 0.14, 0.05], 0.035, brown),
        bar([0, -0.035, 0], [0, 0.12, 0.07], 0.027, cream),
        ball(0.055, 0, 0.165, 0.07, brown, 0.9, 0.9, 1.15, 1),
        // The crest stands up in ragged points.
        ...[0, 1, 2, 3].map((i) => bar([0, 0.195, 0.09 - i * 0.028], [(i % 2 ? 0.012 : -0.012), 0.262 - i * 0.012, 0.075 - i * 0.04], 0.012, i % 2 ? brown : dark)),
        wedge(0.11, 0.19, [0.022, 0.14, 0.18], [0.012, 0.15, 0.17], 0x565058),
        wedge(0.19, 0.245, [0.012, 0.15, 0.17], [0.004, 0.142, 0.152], 0x2e2a2e),
        ...eyes(0.048, 0.175, 0.098, 0.022),
        ...both((s) => [box(0.008, 0.02, 0.03, s * 0.05, 0.176, 0.066, 0x63b6dc), box(0.008, 0.017, 0.024, s * 0.05, 0.171, 0.04, 0xe0572c), box(0.012, 0.012, 0.03, s * 0.047, 0.19, 0.1, cream)]),
      ]),
    },
    tail: {
      at: [0, 0.31, -0.16],
      shape: merge([
        wedge(-0.2, 0.01, [0.03, -0.012, 0.006], [0.036, -0.02, 0.015], brown),
        wedge(-0.36, -0.19, [0.04, -0.014, 0.002], [0.03, -0.012, 0.006], dark),
        box(0.086, 0.012, 0.035, 0, -0.006, -0.375, cream),
        ...both((s) => [box(0.02, 0.012, 0.03, s * 0.04, -0.006, -0.3, cream)]),
      ]),
    },
    shine: [0.052, 0.175, 0.1],
    run: 9,
    shy: 11,
    leap: 0.05,
  };
}

/** A shield in front, a shield behind and bands between them. */
const PLATE = 0xbd977a;
const BAND = 0x755544;
const HIDE = 0xd9ab92;

function armadillo(): Species {
  const bands: BufferGeometry[] = [-0.07, -0.035, 0, 0.035, 0.07].map((z, i) => ball(0.157 - Math.abs(z) * 0.1, 0, 0.158, z, i % 2 ? PLATE : BAND, 0.98, 0.95, 0.19, 1));
  return {
    body: merge([
      ball(0.13, 0, 0.152, 0.11, PLATE, 0.98, 0.95, 0.95, 1),
      ...bands,
      ball(0.15, 0, 0.152, -0.11, PLATE, 0.98, 0.98, 1, 1),
      ball(0.1, 0, 0.1, 0, HIDE, 1, 0.6, 2, 1),
      // Knobs on both shields.
      ...[[0.12, 0.262], [0.17, 0.235], [-0.11, 0.29], [-0.18, 0.26]].flatMap(([z, y]) => [box(0.03, 0.014, 0.022, 0, y, z, BAND), ...both((s) => [box(0.014, 0.022, 0.022, s * 0.08, y - 0.035, z, BAND)])]),
    ]),
    leg: merge([box(0.05, 0.08, 0.055, 0, -0.035, 0, HIDE), box(0.048, 0.025, 0.07, 0, -0.078, 0.015, 0x8a6a5c), ...[-0.015, 0.015].map((x) => box(0.012, 0.012, 0.025, x, -0.084, 0.055, 0xf1e4cc))]),
    hips: hips(0.085, 0.09, 0.11),
    head: {
      at: [0, 0.155, 0.2],
      down: 0.55,
      shape: merge([
        wedge(-0.04, 0.09, [0.07, -0.05, 0.065], [0.04, -0.045, 0.025], HIDE),
        wedge(0.085, 0.2, [0.038, -0.045, 0.022], [0.017, -0.05, -0.018], HIDE),
        wedge(-0.02, 0.11, [0.045, 0.05, 0.078], [0.022, 0.015, 0.035], BAND),
        box(0.036, 0.03, 0.022, 0, -0.033, 0.205, 0xe7877c),
        ...eyes(0.05, 0.006, 0.07, 0.022),
        // Ears like a little donkey.
        ...both((s) => [cone(0.026, 0.085, 0, 0, 0, HIDE, 4).rotateX(-0.6).rotateZ(-s * 0.55).translate(s * 0.042, 0.045, -0.012)]),
      ]),
    },
    tail: { at: [0, 0.13, -0.24], shape: merge([bar([0, 0, 0.02], [0, -0.04, -0.09], 0.035, PLATE), bar([0, -0.04, -0.08], [0, -0.075, -0.17], 0.022, BAND), bar([0, -0.075, -0.16], [0, -0.09, -0.24], 0.01, PLATE)]) },
    shine: [0.055, 0.006, 0.075],
    run: 3.4,
    shy: 12,
    leap: 0.02,
  };
}

/** The same one, shut: its middle is at the origin, so that it can roll. */
function armadilloball(): Species {
  const R = 0.17;
  const hoop = (x: number, color: number) => {
    const r = Math.sqrt(R * R - x * x);
    return paint(new TorusGeometry(r, 0.014, 4, 14).rotateY(Math.PI / 2).translate(x, 0, 0), color);
  };
  return {
    body: merge([
      ball(R, 0, 0, 0, PLATE, 1, 1, 1, 1),
      ...[-0.07, -0.035, 0, 0.035, 0.07].map((x) => hoop(x, BAND)),
      // The rims of the two shields show on both flanks, ring within ring.
      ...both((s) => [
        paint(new TorusGeometry(0.1, 0.012, 4, 12).rotateY(Math.PI / 2).translate(s * 0.138, 0, 0), PLATE),
        paint(new TorusGeometry(0.052, 0.01, 4, 9).rotateY(Math.PI / 2).translate(s * 0.162, 0, 0), BAND),
        ball(0.022, s * 0.165, 0, 0, PLATE, 0.6, 1, 1, 0),
        ...[0, 1, 2, 3, 4, 5].map((i) => box(0.014, 0.022, 0.022, s * 0.15, Math.sin(i * 1.05) * 0.077, Math.cos(i * 1.05) * 0.077, HIDE)),
      ]),
      // Head plate and ringed tail close the gap between the two shields.
      ball(0.075, 0, 0.11, 0.115, BAND, 0.75, 0.75, 1, 1),
      box(0.05, 0.02, 0.05, 0, 0.165, 0.09, PLATE),
      ...[0, 1, 2].map((i) => ball(0.042 - i * 0.009, 0, 0.035 - i * 0.045, 0.172 - i * 0.008, i % 2 ? BAND : HIDE, 1, 1, 0.8, 1)),
      ...both((s) => [cone(0.028, 0.075, 0, 0, 0, HIDE, 4).rotateX(0.9).translate(s * 0.05, 0.12, 0.13)]),
    ]),
    leg: box(0.01, 0.01, 0.01, 0, 0, 0, PLATE),
    hips: [[0, 0, 0]],
    run: 0,
    shy: 12,
    leap: 0,
  };
}

const [FUR, GREY, MASK, WHITE, PAW] = [0x8b847c, 0xa9a29a, 0x26211f, 0xeee9df, 0x2f2926];

/** The mask is what everybody knows: dark around the eyes, white above and below. */
function raccoonHead(): BufferGeometry {
  return merge([
    ball(0.105, 0, 0.02, 0.02, GREY, 1.12, 0.92, 0.95, 1),
    wedge(0.07, 0.19, [0.055, -0.065, 0.025], [0.022, -0.035, 0.008], WHITE),
    box(0.032, 0.026, 0.022, 0, -0.012, 0.195, MASK),
    box(0.022, 0.085, 0.015, 0, 0.055, 0.108, MASK),
    ...both((s) => [
      ball(0.048, s * 0.058, 0.025, 0.087, MASK, 1.15, 0.75, 0.55, 1),
      box(0.062, 0.018, 0.02, s * 0.05, 0.068, 0.098, WHITE, s * -0.18),
      // Dark eyes that stand out of the mask, each with a glint.
      ball(0.017, s * 0.046, 0.031, 0.112, 0x070504, 1, 1, 0.8, 0),
      box(0.008, 0.008, 0.004, s * 0.041, 0.039, 0.126, WHITE),
      ball(0.038, s * 0.083, 0.102, 0.002, WHITE, 0.95, 1.15, 0.5, 1),
      ball(0.025, s * 0.083, 0.098, 0.016, MASK, 0.9, 1.1, 0.5, 1),
      // Cheeks that stick out.
      cone(0.045, 0.085, 0, 0, 0, GREY, 4).rotateZ(-s * 1.75).translate(s * 0.1, -0.015, 0.025),
    ]),
  ]);
}

/** Rings, dark and light by turns, thick to the end. */
const raccoonTail = () => merge([0, 1, 2, 3, 4, 5, 6].map((i) => ball(0.062 - Math.abs(i - 3) * 0.004, 0, -i * i * 0.0028, -0.02 - i * 0.05, i % 2 ? MASK : GREY, 1, 1, 0.75, 1)));
const raccoonLeg = () => merge([box(0.065, 0.14, 0.07, 0, -0.06, 0, FUR), box(0.052, 0.05, 0.05, 0, -0.145, 0.002, PAW), ...[-0.018, 0, 0.018].map((x) => box(0.012, 0.016, 0.05, x, -0.172, 0.035, PAW))]);
const SHINE: V3 = [0.05, 0.03, 0.13];

function raccoon(): Species {
  return {
    body: merge([ball(0.15, 0, 0.25, -0.08, FUR, 0.95, 0.98, 1.2, 1), ball(0.12, 0, 0.23, 0.1, GREY, 0.95, 0.95, 1.1, 1), ball(0.1, 0, 0.19, 0, WHITE, 0.9, 0.6, 1.9, 1), ball(0.09, 0, 0.33, -0.07, MASK, 0.7, 0.55, 2, 1)]),
    leg: raccoonLeg(),
    hips: hips(0.08, 0.19, 0.14, -0.16),
    head: { at: [0, 0.3, 0.2], down: 0.75, shape: raccoonHead() },
    tail: { at: [0, 0.28, -0.23], shape: raccoonTail() },
    shine: SHINE,
    run: 4.5,
    shy: 14,
    leap: 0.1,
  };
}

/** On its hind legs: the last two limbs are feet, the first two are hands. */
function upright(extra: BufferGeometry[] = []): Species {
  return {
    body: merge([
      ball(0.15, 0, 0.27, -0.03, FUR, 0.98, 1.15, 0.95, 1),
      ball(0.12, 0, 0.45, 0.01, GREY, 0.95, 1.2, 0.9, 1),
      ball(0.095, 0, 0.36, 0.065, WHITE, 0.85, 1.6, 0.65, 1),
      ...both((s) => [ball(0.075, s * 0.085, 0.2, -0.01, FUR, 0.9, 1.1, 1.2, 1)]),
      ...extra,
    ]),
    leg: raccoonLeg(),
    hips: [[0.1, 0.5, 0.05], [-0.1, 0.5, 0.05], [0.085, 0.18, 0], [-0.085, 0.18, 0]],
    head: { at: [0, 0.57, 0.04], down: 0.9, shape: raccoonHead() },
    tail: { at: [0, 0.18, -0.14], shape: raccoonTail() },
    shine: SHINE,
    run: 4.5,
    shy: 14,
    leap: 0,
  };
}
const raccoonup = () => upright();
/** Something red that wants washing, between its hands. */
const raccoonwash = () => upright([ball(0.056, 0, 0.385, 0.225, 0xc83c2c, 1, 0.92, 1, 0), box(0.035, 0.008, 0.02, 0.028, 0.45, 0.228, 0x6c9a3c, 0.4)]);

/** A ball of sand-coloured fur on two very long legs, with ears it has borrowed from a bigger animal. */
function jerboa(): Species {
  const [sand, cream, pink, black] = [0xdcab6a, 0xf7ecd4, 0xe7a193, 0x17130f];
  return {
    body: merge([
      ball(0.062, 0, 0.135, -0.015, sand, 0.95, 0.95, 1.2, 1),
      ball(0.048, 0, 0.115, 0.005, cream, 0.95, 0.8, 1.3, 1),
      ...both((s) => [bar([s * 0.025, 0.11, 0.045], [s * 0.022, 0.075, 0.075], 0.008, cream)]),
    ]),
    leg: merge([ball(0.03, 0, -0.008, -0.01, sand, 0.7, 1, 1.3, 1), bar([0, -0.02, -0.02], [0, -0.07, -0.045], 0.012, sand), bar([0, -0.07, -0.045], [0, -0.108, 0.005], 0.0075, cream), box(0.018, 0.012, 0.075, 0, -0.11, 0.035, cream)]),
    hips: [[0.042, 0.115, -0.025], [-0.042, 0.115, -0.025]],
    head: {
      at: [0, 0.165, 0.04],
      down: 0.6,
      shape: merge([
        ball(0.052, 0, 0.012, 0.022, sand, 1, 0.95, 1.05, 1),
        ball(0.03, 0, -0.005, 0.064, cream, 1.1, 0.85, 1, 1),
        box(0.018, 0.015, 0.012, 0, 0.004, 0.096, pink),
        ...both((s) => [
          ball(0.017, s * 0.038, 0.025, 0.053, black, 0.85, 1, 1, 1),
          box(0.006, 0.006, 0.004, s * 0.043, 0.033, 0.069, 0xffffff),
          // Ears longer than its head.
          ball(0.03, 0, 0.065, 0, sand, 0.78, 2.2, 0.4, 1).rotateX(-0.18).rotateZ(-s * 0.42).translate(s * 0.026, 0.038, 0),
          ball(0.02, 0, 0.065, 0.008, pink, 0.7, 2.5, 0.35, 1).rotateX(-0.18).rotateZ(-s * 0.42).translate(s * 0.026, 0.038, 0),
          bar([s * 0.02, -0.005, 0.085], [s * 0.085, 0.005, 0.07], 0.0018, cream),
        ]),
      ]),
    },
    // A long thread with a brush at its end: black, then white.
    tail: { at: [0, 0.12, -0.08], shape: merge([bar([0, 0, 0.01], [0, -0.055, -0.08], 0.008, sand), bar([0, -0.055, -0.08], [0, -0.035, -0.19], 0.007, sand), ball(0.026, 0, -0.022, -0.21, black, 0.75, 0.9, 1.2, 1), ball(0.032, 0, -0.008, -0.248, 0xffffff, 0.75, 0.9, 1.35, 1)]) },
    shine: [0.042, 0.026, 0.062],
    run: 6.5,
    shy: 6,
    leap: 0,
  };
}

export const rareSpecies: Record<RareName, () => Species> = { eagle, roadrunner, armadillo, armadilloball, raccoon, raccoonup, raccoonwash, jerboa };
