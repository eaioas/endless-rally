import { ball, bar, box, cone, merge } from '../shapes';
import type { Species } from './species';
import { both, canine, eyes, feline, spread, stilt, tuft, wedge } from './wildParts';

/** Those who live with people, or used to. */
export type HomeName = 'cat' | 'dog' | 'husky' | 'hen' | 'rooster' | 'chick' | 'whitegoose';

/** Light grey, so that every cat can have a coat of its own; stripes stay darker. */
const cat = (): Species => feline({ high: 0.34, coat: 0xf0f0f0, belly: 0xffffff, dark: 0xb4b4b4, pattern: 'stripes', tail: 1.05, brush: 1, ears: 1.5, head: 1.5, eyes: 0x9fd04a, run: 8, shy: 10, leap: 0.25, coats: [0xe08a3c, 0x4a4644, 0x9a9690, 0xf3ede0, 0xb58a5c, 0x6f6660] });
const dog = (): Species => canine({ high: 0.6, coat: 0xf0f0f0, back: 0xc4c4c4, belly: 0xffffff, legs: 0xe6e6e6, ears: 1, slim: 1.08, run: 9, shy: 6, tame: true, nose: 0.85, coats: [0xb9773f, 0x3f3a38, 0xd9b98a, 0xece5d6, 0x7a5a42, 0x9a8f84] });
/** Pulls a sledge and laughs at the frost. */
const husky = (): Species => {
  const own = canine({ high: 0.66, coat: 0x6f7781, back: 0x3d434b, belly: 0xf6f7f7, legs: 0xf0f1f1, ears: 1.05, slim: 1.12, run: 10, shy: 5, nose: 0.85, brush: 1.2 });
  // Its tail lies in a ring on its back.
  return { ...own, tail: { at: own.tail!.at, shape: merge([bar([0, 0, 0.02], [0, 0.17, -0.12], 0.055, 0x3d434b), bar([0, 0.16, -0.12], [0.03, 0.29, 0.02], 0.065, 0x6f7781), ball(0.075, 0.03, 0.28, 0.06, 0xf6f7f7, 1, 0.9, 1.3, 1)]) } };
};

const comb = (y: number, z: number, k: number) => [0, 1, 2].map((i) => box(0.014 * k, (0.04 + (i === 1 ? 0.015 : 0)) * k, 0.026 * k, 0, y + 0.02 * k, z - i * 0.028 * k, 0xe0352c));
function hen(): Species {
  const [coat, pale, dark] = [0xf4f4f4, 0xffffff, 0xc0c0c0];
  return {
    body: merge([ball(0.14, 0, 0.27, -0.01, coat, 0.85, 0.85, 1.25, 1), ball(0.1, 0, 0.28, 0.1, pale, 0.9, 1, 0.9, 1), ...both((s) => [ball(0.1, s * 0.1, 0.28, -0.04, dark, 0.4, 0.75, 1.35, 1)]), wedge(-0.24, -0.1, [0.02, 0.34, 0.46], [0.07, 0.24, 0.36], dark)]),
    leg: stilt(0.15, 0.011, 0xe8a63a),
    hips: [[0.05, 0.17, 0], [-0.05, 0.17, 0]],
    head: { at: [0, 0.35, 0.13], down: 1.7, shape: merge([bar([0, -0.05, -0.03], [0, 0.07, 0.02], 0.05, pale), ball(0.05, 0, 0.1, 0.035, pale, 0.9, 0.95, 1.1, 1), cone(0.018, 0.05, 0, 0, 0, 0xe8a63a, 4).rotateX(Math.PI / 2).translate(0, 0.095, 0.08), ...comb(0.135, 0.06, 0.8), tuft(0.016, 0.045, 0, 0.08, 0.075, 0xe0352c, 4), ...eyes(0.04, 0.11, 0.06, 0.014)]) },
    run: 3.4,
    shy: 9,
    leap: 0.06,
    coats: [0xf6efe2, 0xc9753a, 0x9a5a34, 0x5a4a44, 0xe0b070],
  };
}
/** He thinks that the sun rises because of him. */
function rooster(): Species {
  const [red, gold, green, black] = [0xb5432a, 0xe89a30, 0x1f5a4c, 0x26282c];
  const sickles = [-2, -1, 0, 1, 2].flatMap((i) => [bar([i * 0.012, 0.38, -0.14], [i * 0.05, 0.62 - Math.abs(i) * 0.03, -0.24], 0.022, i % 2 ? green : black), bar([i * 0.05, 0.61 - Math.abs(i) * 0.03, -0.235], [i * 0.075, 0.48 - Math.abs(i) * 0.05, -0.4], 0.016, green)]);
  return {
    body: merge([ball(0.15, 0, 0.32, 0, red, 0.82, 0.88, 1.25, 1), ball(0.11, 0, 0.34, 0.12, black, 0.9, 1.05, 0.9, 1), ...both((s) => [ball(0.105, s * 0.105, 0.33, -0.03, gold, 0.4, 0.75, 1.35, 1)]), ...sickles]),
    leg: stilt(0.19, 0.013, 0xe8b03a),
    hips: [[0.055, 0.21, 0], [-0.055, 0.21, 0]],
    head: { at: [0, 0.42, 0.13], down: 1.6, shape: merge([bar([0, -0.08, -0.05], [0, 0.12, 0.03], 0.062, gold), ball(0.055, 0, 0.16, 0.045, red, 0.9, 0.95, 1.1, 1), cone(0.02, 0.06, 0, 0, 0, 0xe8b03a, 4).rotateX(Math.PI / 2).translate(0, 0.155, 0.095), ...comb(0.2, 0.08, 1.5), ...both((s) => [tuft(0.018, 0.07, s * 0.015, 0.135, 0.085, 0xe0352c, 4)]), ...eyes(0.045, 0.17, 0.07, 0.015)]) },
    run: 3.6,
    shy: 8,
    leap: 0.06,
  };
}
const chick = (): Species => ({
  body: merge([ball(0.065, 0, 0.09, 0, 0xffdf5a, 0.95, 0.95, 1.1, 1)]),
  leg: stilt(0.05, 0.006, 0xf0932e),
  hips: [[0.025, 0.055, 0], [-0.025, 0.055, 0]],
  head: { at: [0, 0.135, 0.045], down: 1.2, shape: merge([ball(0.042, 0, 0.02, 0.01, 0xffe676, 1, 1, 1, 1), cone(0.012, 0.03, 0, 0, 0, 0xf0932e, 4).rotateX(Math.PI / 2).translate(0, 0.015, 0.045), ...eyes(0.034, 0.03, 0.03, 0.01)]) },
  run: 3.2,
  shy: 9,
  leap: 0.03,
});
/** The guard of the village: whoever knows geese goes around them. */
function whitegoose(): Species {
  const [white, shade, bill] = [0xfdfcf8, 0xe6e8ea, 0xf0872e];
  return {
    body: merge([ball(0.23, 0, 0.42, -0.02, white, 0.84, 0.8, 1.42, 1), ball(0.18, 0, 0.34, -0.12, white, 0.9, 0.75, 1.35, 1), ...both((s) => [ball(0.18, s * 0.125, 0.47, -0.08, shade, 0.42, 0.66, 1.5, 1)]), wedge(-0.48, -0.26, [0.05, 0.52, 0.58], [0.12, 0.38, 0.56], white)]),
    leg: stilt(0.26, 0.022, bill),
    hips: [[0.085, 0.28, 0], [-0.085, 0.28, 0]],
    head: { at: [0, 0.5, 0.24], down: 1.65, shape: merge([bar([0, -0.05, -0.04], [0, 0.2, 0.04], 0.062, white), bar([0, 0.18, 0.035], [0, 0.42, 0.06], 0.046, white), ball(0.067, 0, 0.46, 0.1, white, 0.85, 0.9, 1.25, 1), cone(0.038, 0.13, 0, 0, 0, bill, 5).rotateX(Math.PI / 2 + 0.12).translate(0, 0.445, 0.165), ball(0.026, 0, 0.49, 0.165, bill, 1, 1, 1, 0), ...eyes(0.052, 0.475, 0.13, 0.02)]) },
    wing: { at: [0.1, 0.52, 0.06], shape: spread(0.85, 0.36, white, shade) },
    run: 3,
    shy: 10,
    leap: 0.02,
  };
}

export const homeSpecies: Record<HomeName, () => Species> = { cat, dog, husky, hen, rooster, chick, whitegoose };
