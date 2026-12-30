import { ball, bar, box, cone, merge, taper } from '../shapes';
import type { Species } from './species';
import { both, canine, eyes, feline, hips, limb, spread, stilt, trunk, tuft, wedge } from './wildParts';

export type HotName = 'meerkat' | 'fennec' | 'monitor' | 'tiger' | 'crocodile' | 'ostrich' | 'hippo' | 'rhino' | 'warthog' | 'lioncub' | 'flamingo';

/** Stands up to look around, and somebody of them always does. */
function meerkat(): Species {
  const [fur, dark, pale] = [0xc9a06a, 0x4a3426, 0xecd3a4];
  return {
    body: merge([ball(0.1, 0, 0.17, -0.1, fur, 0.95, 0.92, 1.3, 1), ball(0.085, 0, 0.17, 0.08, fur, 0.95, 0.95, 1.5, 1), ball(0.075, 0, 0.13, 0.02, pale, 0.9, 0.6, 2.4, 1), ...[-0.14, -0.07, 0, 0.07].map((z) => box(0.13, 0.012, 0.02, 0, 0.262 - Math.abs(z) * 0.06, z, dark))]),
    leg: limb(0.12, 0.055, 0.032, fur, dark, 1.9),
    hips: hips(0.062, 0.125, 0.13, -0.15),
    head: { at: [0, 0.21, 0.2], down: 0.6, shape: merge([ball(0.072, 0, 0.03, 0.03, pale, 0.95, 0.95, 1.05, 1), wedge(0.07, 0.15, [0.04, 0.0, 0.05], [0.014, 0.01, 0.028], pale), box(0.02, 0.018, 0.015, 0, 0.022, 0.155, dark), ...both((s) => [ball(0.026, s * 0.042, 0.052, 0.072, dark, 1, 1, 0.7, 0), ball(0.011, s * 0.046, 0.054, 0.09, 0xf3e6c8, 1, 1, 0.6, 0), ball(0.02, s * 0.068, 0.055, 0.005, dark, 0.6, 1, 0.8, 0)])]) },
    tail: { at: [0, 0.16, -0.23], shape: merge([bar([0, 0, 0.02], [0, -0.07, -0.14], 0.018, fur), bar([0, -0.07, -0.13], [0, -0.1, -0.3], 0.012, dark)]) },
    run: 5,
    shy: 18,
    leap: 0.06,
  };
}

/** Mostly ears. */
const fennec = (): Species => canine({ high: 0.4, coat: 0xe9c892, back: 0xd9ae72, belly: 0xfdf3df, legs: 0xf0d6a8, ears: 2.7, slim: 0.95, run: 8, shy: 18, tip: 0x3a2a20, brush: 1.35, nose: 0.62 });

/** A lizard as long as a man, and in no hurry. */
function monitor(): Species {
  const [skin, dark, pale] = [0xb39a68, 0x5f5136, 0xdac48f];
  const body = trunk([[0.17, 0.27, 0.12, 0.9, 0.62, 2.0], [0.17, 0.26, -0.25, 0.95, 0.62, 1.7]], skin);
  return {
    body: merge([...body.shape, ball(0.14, 0, 0.2, -0.05, pale, 0.9, 0.5, 3, 1), ...[0.32, 0.18, 0.04, -0.1, -0.24, -0.38].map((z) => body.stripe(z, 0.018, dark)), ...both((s) => [0.26, -0.36].map((z) => bar([s * 0.1, 0.25, z], [s * 0.27, 0.24, z + 0.03], 0.045, skin)))]),
    leg: merge([bar([0, 0.01, 0], [0, -0.21, 0.04], 0.034, dark), box(0.11, 0.025, 0.17, 0, -0.22, 0.09, dark)]),
    hips: [[0.27, 0.24, 0.29], [-0.27, 0.24, 0.29], [0.27, 0.24, -0.33], [-0.27, 0.24, -0.33]],
    head: { at: [0, 0.29, 0.42], down: 0.4, shape: merge([bar([0, -0.02, -0.05], [0, 0.06, 0.2], 0.085, skin), wedge(0.14, 0.32, [0.085, 0.0, 0.14], [0.07, 0.03, 0.13], skin), wedge(0.32, 0.5, [0.065, 0.03, 0.12], [0.03, 0.035, 0.07], dark), bar([0, 0.045, 0.48], [0.02, 0.03, 0.62], 0.006, 0x7a3a6a), ...eyes(0.075, 0.115, 0.28, 0.026)]) },
    tail: { at: [0, 0.25, -0.5], shape: merge([bar([0, 0, 0.04], [0.04, -0.09, -0.32], 0.095, skin), bar([0.04, -0.09, -0.3], [-0.05, -0.17, -0.7], 0.06, dark), bar([-0.05, -0.17, -0.68], [0.04, -0.21, -1.15], 0.028, skin)]) },
    run: 5,
    shy: 12,
    leap: 0.01,
  };
}

const tiger = (): Species => feline({ high: 1.02, coat: 0xe8842c, belly: 0xfaf0de, dark: 0x2a1e18, pattern: 'stripes', tail: 1, brush: 1, ears: 1, head: 1.15, eyes: 0xd9b93a, run: 11, shy: 14 });
const lioncub = (): Species => feline({ high: 0.44, coat: 0xdcae6c, belly: 0xf3ddb0, dark: 0x9a6a3a, pattern: 'spots', tail: 0.9, brush: 1.1, ears: 1, head: 1.6, eyes: 0x8a6a2a, run: 7, shy: 0, leap: 0.25 });

/** The upper jaw is what moves: asleep with an open mouth it looks as if it smiled. */
function crocodile(): Species {
  const [hide, dark, pale] = [0x6b7348, 0x4a5234, 0xc9c391];
  const ridge = [0.9, 0.62, 0.34, 0.06, -0.22, -0.5, -0.78].flatMap((z) => both((s) => [cone(0.045, 0.1, s * 0.11, 0.46 - Math.abs(z) * 0.06, z, dark, 4)]));
  return {
    body: merge([
      ball(0.32, 0, 0.27, 0.12, hide, 1.05, 0.62, 2.6, 1), ball(0.27, 0, 0.17, 0.1, pale, 1.05, 0.5, 3, 1), ...ridge,
      // Neck and lower jaw with its teeth.
      wedge(0.7, 1.12, [0.24, 0.12, 0.4], [0.21, 0.13, 0.27], hide), wedge(1.1, 1.82, [0.2, 0.13, 0.23], [0.1, 0.16, 0.22], pale),
      ...both((s) => [1.25, 1.42, 1.6, 1.74].map((z, i) => cone(0.014, 0.06, s * (0.165 - i * 0.022), 0.225, z, 0xfbf6e4, 3))),
      ...both((s) => [0.5, -0.55].map((z) => bar([s * 0.22, 0.25, z], [s * 0.45, 0.24, z + 0.05], 0.075, hide))),
    ]),
    leg: merge([bar([0, 0.02, 0], [0, -0.2, 0.05], 0.058, dark), box(0.17, 0.04, 0.24, 0, -0.22, 0.1, dark)]),
    hips: [[0.45, 0.24, 0.55], [-0.45, 0.24, 0.55], [0.45, 0.24, -0.5], [-0.45, 0.24, -0.5]],
    head: { at: [0, 0.27, 1.08], down: 0.02, shape: merge([wedge(-0.06, 0.24, [0.2, -0.02, 0.14], [0.17, -0.02, 0.1], hide), wedge(0.22, 0.76, [0.16, -0.02, 0.09], [0.1, -0.01, 0.05], hide), ball(0.075, 0, 0.055, 0.72, dark, 1.1, 0.7, 0.8, 0), ...both((s) => [ball(0.055, s * 0.1, 0.15, 0.06, hide, 1, 1, 1, 0), box(0.03, 0.05, 0.02, s * 0.115, 0.165, 0.11, 0xd9b93a), ...[0.28, 0.44, 0.6].map((z, i) => tuft(0.013, 0.05, s * (0.145 - i * 0.02), -0.01, z, 0xfbf6e4, 3))])]) },
    tail: { at: [0, 0.27, -0.6], shape: merge([wedge(-0.62, 0.1, [0.13, -0.2, 0.07], [0.24, -0.14, 0.13], hide), wedge(-1.25, -0.6, [0.045, -0.24, -0.06], [0.13, -0.2, 0.07], hide), wedge(-1.75, -1.23, [0.02, -0.25, -0.2], [0.045, -0.24, -0.06], dark), ...[-0.15, -0.4, -0.65, -0.9, -1.15].map((z, i) => cone(0.05, 0.13, 0, 0.09 - i * 0.045, z, dark, 4))]) },
    draught: 0.36,
    shine: [0.115, 0.17, 0.12],
    run: 3.6,
    shy: 15,
    leap: 0,
  };
}

/** Two metres and a half of bird, and most of it legs. */
function ostrich(): Species {
  const [black, white, skin] = [0x2b2a2c, 0xf6f1e6, 0xd9a894];
  const plume = [-2, -1, 0, 1, 2].map((i) => bar([i * 0.05, 1.4, -0.42], [i * 0.14, 1.52 - Math.abs(i) * 0.05, -0.74], 0.075, white));
  return {
    body: merge([ball(0.42, 0, 1.36, 0, black, 0.82, 0.82, 1.18, 1), ball(0.3, 0, 1.24, 0.1, 0x3a3838, 0.8, 0.8, 1.2, 1), ...both((s) => [ball(0.27, s * 0.26, 1.4, -0.06, black, 0.5, 0.95, 1.4, 1), bar([s * 0.3, 1.24, -0.2], [s * 0.27, 1.16, -0.48], 0.07, white)]), ...plume]),
    leg: merge([taper(-0.5, 0.1, [0.045, 0.05, -0.05], [0.11, 0.15, -0.15], skin), box(0.055, 0.62, 0.06, 0, -0.8, 0, skin), box(0.09, 0.06, 0.24, 0, -1.09, 0.07, 0x9a7a68)]),
    hips: [[0.14, 1.12, 0], [-0.14, 1.12, 0]],
    head: { at: [0, 1.48, 0.36], down: 2.6, shape: merge([bar([0, -0.08, -0.06], [0, 0.22, 0.12], 0.075, 0x4a4442), bar([0, 0.2, 0.11], [0, 0.86, 0.14], 0.045, skin), ball(0.085, 0, 0.92, 0.2, skin, 0.9, 0.85, 1.25, 1), wedge(0.27, 0.42, [0.05, 0.87, 0.93], [0.03, 0.87, 0.9], 0xe0a15a), ...eyes(0.07, 0.95, 0.24, 0.04)]) },
    shine: [0.08, 0.95, 0.25],
    run: 16,
    shy: 22,
    leap: 0.16,
  };
}

/** In the water only its back, its ears and two eyes are to be seen. */
function hippo(): Species {
  const [hide, dark, pink] = [0x8a6a6e, 0x64494e, 0xc9908a];
  return {
    body: merge([ball(0.72, 0, 0.92, 0, hide, 0.86, 0.82, 1.55, 1), ball(0.62, 0, 0.92, 0.55, hide, 0.88, 0.9, 1.0, 1), ball(0.6, 0, 0.72, 0, pink, 0.86, 0.6, 1.75, 1), bar([0, 1.05, -1.08], [0, 0.75, -1.16], 0.05, dark)]),
    leg: limb(0.52, 0.46, 0.34, hide, dark, 1.1),
    hips: hips(0.36, 0.54, 0.6),
    head: { at: [0, 0.98, 0.98], down: 0.45, shape: merge([wedge(-0.15, 0.42, [0.42, -0.42, 0.36], [0.31, -0.3, 0.26], hide), wedge(0.38, 0.86, [0.3, -0.32, 0.2], [0.36, -0.36, 0.14], hide), box(0.66, 0.16, 0.4, 0, -0.36, 0.62, pink), ...both((s) => [ball(0.075, s * 0.19, 0.17, 0.82, dark, 1, 0.8, 1, 0), ball(0.075, s * 0.24, 0.35, 0.3, hide, 1, 1, 1, 0), box(0.04, 0.05, 0.05, s * 0.29, 0.37, 0.33, 0x17130f), ball(0.075, s * 0.3, 0.42, 0.02, pink, 0.8, 1, 0.6, 0)])]) },
    draught: 1.16,
    shine: [0.31, 0.37, 0.36],
    run: 5.5,
    shy: 9,
    leap: 0.03,
  };
}

function rhino(): Species {
  const [hide, dark, horn] = [0x928c84, 0x6d6862, 0xd9d0ba];
  return {
    body: merge([ball(0.7, 0, 1.16, 0.32, hide, 0.82, 0.96, 1.2, 1), ball(0.72, 0, 1.14, -0.5, hide, 0.84, 0.94, 1.2, 1), ball(0.62, 0, 1.0, -0.1, hide, 0.94, 0.9, 1.7, 1), ball(0.36, 0, 1.68, 0.5, hide, 0.7, 0.7, 1.3, 1),
      // Folds, as if it wore a coat that is too big.
      ...both((s) => [bar([s * 0.5, 1.5, 0.02], [s * 0.56, 0.75, 0.1], 0.035, dark), bar([s * 0.52, 1.45, -0.62], [s * 0.57, 0.8, -0.5], 0.035, dark)])]),
    leg: limb(0.72, 0.42, 0.27, dark, 0x55504a, 1.1),
    hips: hips(0.36, 0.74, 0.52, -0.72),
    head: { at: [0, 1.22, 1.02], down: 0.72, shape: merge([wedge(-0.22, 0.3, [0.32, -0.36, 0.34], [0.22, -0.36, 0.2], hide), wedge(0.28, 0.82, [0.21, -0.36, 0.18], [0.17, -0.42, -0.08], hide), box(0.28, 0.2, 0.08, 0, -0.28, 0.83, dark), cone(0.1, 0.62, 0, 0, 0, horn, 7).rotateX(0.18).translate(0, -0.06, 0.68), cone(0.075, 0.3, 0, 0, 0, horn, 7).rotateX(0.06).translate(0, 0.1, 0.4), ...eyes(0.225, 0.02, 0.36, 0.05), ...both((s) => [cone(0.075, 0.2, s * 0.2, 0.3, 0.08, dark, 5)])]) },
    tail: { at: [0, 1.4, -1.32], shape: merge([bar([0, 0, 0], [0, -0.5, -0.06], 0.03, hide), box(0.06, 0.14, 0.05, 0, -0.55, -0.065, 0x3a3632)]) },
    shine: [0.235, 0.02, 0.38],
    run: 10,
    shy: 14,
    leap: 0.05,
  };
}

/** Runs with its tail up like an aerial, so that the children do not get lost. */
function warthog(): Species {
  const [hide, dark, mane] = [0x8a6f5c, 0x5f4a3c, 0xa8683a];
  return {
    body: merge([ball(0.3, 0, 0.56, 0.12, hide, 0.8, 0.98, 1.3, 1), ball(0.27, 0, 0.55, -0.32, hide, 0.82, 0.95, 1.25, 1), taper(0.78, 1.02, [0.05, 0.48, -0.4], [0.012, 0.42, -0.2], mane)]),
    leg: limb(0.4, 0.15, 0.065, dark, 0x2f251e),
    hips: hips(0.14, 0.42, 0.28, -0.4),
    head: { at: [0, 0.66, 0.46], down: 0.75, shape: merge([wedge(-0.1, 0.24, [0.17, -0.2, 0.18], [0.15, -0.2, 0.08], hide), wedge(0.22, 0.52, [0.12, -0.2, 0.05], [0.09, -0.2, -0.05], hide), box(0.2, 0.13, 0.05, 0, -0.13, 0.53, dark), ...eyes(0.12, 0.11, 0.17, 0.032), ...both((s) => [ball(0.045, s * 0.16, -0.04, 0.24, dark, 1, 1, 1, 0), bar([s * 0.09, -0.13, 0.42], [s * 0.22, -0.08, 0.46], 0.022, 0xfbf3df), bar([s * 0.22, -0.08, 0.46], [s * 0.2, 0.09, 0.44], 0.017, 0xfbf3df), cone(0.045, 0.14, s * 0.12, 0.16, 0.0, dark, 4)])]) },
    tail: { at: [0, 0.68, -0.62], shape: merge([bar([0, 0, 0], [0, 0.4, -0.05], 0.016, hide), ball(0.04, 0, 0.44, -0.055, 0x3a2a20, 0.8, 1.5, 0.8, 0)]) },
    shine: [0.13, 0.11, 0.18],
    run: 11,
    shy: 20,
    leap: 0.12,
  };
}

/** Pink from what it eats. It stands on one leg more often than on two. */
function flamingo(): Species {
  const [pink, deep, pale] = [0xf79a9c, 0xe8606c, 0xfcc7c2];
  return {
    body: merge([ball(0.17, 0, 0.98, 0, pink, 0.78, 0.85, 1.4, 1), ...both((s) => [wedge(-0.36, 0.14, [0.02, 0.88, 0.98], [0.045, 0.92, 1.08], deep).translate(s * 0.11, 0, 0)]), box(0.12, 0.05, 0.14, 0, 0.95, -0.27, pale)]),
    leg: stilt(0.86, 0.012, 0xe8707a),
    hips: [[0.05, 0.87, 0], [-0.05, 0.87, 0]],
    head: { at: [0, 1.03, 0.19], down: 2.2, shape: merge([bar([0, -0.06, -0.04], [0, 0.12, 0.13], 0.034, pink), bar([0, 0.11, 0.125], [0, 0.34, 0.02], 0.028, pink), bar([0, 0.33, 0.02], [0, 0.53, 0.08], 0.026, pink), ball(0.052, 0, 0.56, 0.11, pink, 0.85, 0.85, 1.25, 1), wedge(0.15, 0.22, [0.028, 0.53, 0.575], [0.026, 0.49, 0.54], pale), wedge(0.21, 0.26, [0.026, 0.47, 0.54], [0.014, 0.43, 0.47], 0x2a2426), ...eyes(0.04, 0.575, 0.14, 0.017, 0xf6d23a)]) },
    wing: { at: [0.09, 1.04, 0.04], shape: spread(0.78, 0.34, deep, 0x2a2426) },
    run: 1.4,
    shy: 26,
    leap: 0,
  };
}

export const hotSpecies: Record<HotName, () => Species> = { meerkat, fennec, monitor, tiger, crocodile, ostrich, hippo, rhino, warthog, lioncub, flamingo };
