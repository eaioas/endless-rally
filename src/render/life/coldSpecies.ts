import { ball, bar, box, merge, taper } from '../shapes';
import type { Species } from './species';
import { both, canine, feline, spread, stilt, tuft } from './wildParts';

export type ColdName = 'walrus' | 'arcticfox' | 'snowowl' | 'snowleopard' | 'puma';

/** Lies on the ice like a sack, and takes its teeth seriously. */
function walrus(): Species {
  const [hide, dark, pale] = [0xa8785e, 0x7d5644, 0xcfa58a];
  return {
    body: merge([
      ball(0.72, 0, 0.62, 0.1, hide, 0.95, 0.82, 1.55, 1), ball(0.62, 0, 0.72, 0.72, hide, 0.95, 1.05, 0.95, 1),
      taper(0.03, 0.72, [0.5, -0.5, -1.35], [0.3, -0.45, -1.1], hide), taper(0.03, 0.34, [0.28, -1.3, -1.85], [0.16, -1.25, -1.75], dark),
      // Wrinkles round the neck.
      ...[0.5, 0.72, 0.94].map((z, i) => ball(1, 0, 0.74 + i * 0.05, z, dark, 0.6 - i * 0.02, 0.64 - i * 0.03, 0.03, 1)),
      ...both((s) => [box(0.34, 0.06, 0.5, 0, 0, 0, dark).rotateY(s * 0.5).translate(s * 0.22, 0.07, -1.95)]),
    ]),
    leg: merge([taper(-0.1, 0.08, [0.13, 0.2, -0.2], [0.1, 0.12, -0.12], dark), box(0.42, 0.06, 0.34, 0, -0.1, 0.04, dark)]),
    hips: [[0.72, 0.14, 0.7], [-0.72, 0.14, 0.7]],
    head: {
      at: [0, 1.08, 1.0], down: 0.45,
      shape: merge([
        ball(0.36, 0, 0.08, 0.04, hide, 0.95, 0.95, 1, 1), ball(0.27, 0, 0.0, 0.32, pale, 1.2, 0.85, 0.75, 1), box(0.13, 0.08, 0.05, 0, 0.13, 0.5, dark),
        ...both((s) => [bar([s * 0.13, -0.1, 0.44], [s * 0.15, -0.62, 0.52], 0.042, 0xfbf5e2), tuft(0.04, 0.12, s * 0.15, -0.6, 0.52, 0xfbf5e2), box(0.05, 0.055, 0.04, s * 0.2, 0.2, 0.33, 0x17130f), ...[0, 1, 2, 3].map((i) => bar([s * (0.1 + i * 0.05), -0.02 - (i % 2) * 0.06, 0.5], [s * (0.13 + i * 0.075), -0.14 - (i % 2) * 0.06, 0.6], 0.009, 0xf0e2c4))]),
      ]),
    },
    run: 1.6,
    shy: 9,
    leap: 0,
  };
}

/** White in winter, brown in summer: its colour comes from the season. */
const arcticfox = (): Species => canine({ high: 0.44, coat: 0xffffff, back: 0xf0f0f0, belly: 0xffffff, legs: 0xf4f4f4, ears: 0.8, slim: 1.15, run: 8.5, shy: 18, brush: 1.7, nose: 0.7, tip: 0xffffff });

function snowowl(): Species {
  const [white, bars] = [0xfafcfc, 0x6f7478];
  const rows = [0.18, 0.27, 0.36, 0.45].flatMap((y, i) => both((s) => [0, 1, 2].map((n) => box(0.05, 0.014, 0.012, s * (0.05 + n * 0.055), y, -0.145 + n * 0.028 + (i % 2) * 0.004, bars))));
  return {
    body: merge([ball(0.18, 0, 0.32, 0, white, 0.95, 1.45, 0.88, 1), ...both((s) => [ball(0.13, s * 0.13, 0.31, -0.03, 0xeef2f3, 0.42, 1.75, 0.95, 1)]), box(0.16, 0.12, 0.05, 0, 0.08, -0.14, white), ...rows]),
    leg: merge([stilt(0.1, 0.02, 0x2f2c2a), taper(-0.07, 0.04, [0.035, 0.05, -0.03], [0.05, 0.06, -0.05], white)]),
    hips: [[0.07, 0.11, 0.03], [-0.07, 0.11, 0.03]],
    head: { at: [0, 0.54, 0], down: 0.6, shape: merge([ball(0.155, 0, 0.05, 0.01, white, 1, 0.9, 0.95, 1), ...both((s) => [ball(0.068, s * 0.062, 0.06, 0.1, 0xe9eef0, 1, 1, 0.45, 1), ball(0.036, s * 0.062, 0.065, 0.128, 0xf6c51e, 1, 1, 0.5, 1), ball(0.018, s * 0.062, 0.065, 0.146, 0x17130f, 1, 1, 0.5, 0)]), tuft(0.018, 0.05, 0, 0.045, 0.15, 0x2a2624, 4)]) },
    wing: { at: [0.09, 0.42, 0.03], shape: spread(0.78, 0.4, white, 0xdfe5e8) },
    shine: [0.066, 0.065, 0.155],
    run: 1,
    shy: 17,
    leap: 0,
  };
}

/** The ghost of the mountains: grey as the rock, with a tail to wrap itself in. */
const snowleopard = (): Species => feline({ high: 0.72, coat: 0xc3bfb4, belly: 0xf4f1e8, dark: 0x55504c, pattern: 'spots', tail: 1.25, brush: 1.9, ears: 1, head: 1.05, eyes: 0x9fc0a8, run: 10, shy: 15, leap: 0.35 });
/** Its cousin in the red canyon. */
const puma = (): Species => feline({ high: 0.74, coat: 0xc98d55, belly: 0xf2dfc0, dark: 0x5f4030, pattern: 'plain', tail: 1.1, brush: 1.1, ears: 1, head: 0.95, eyes: 0xb7a13c, run: 11, shy: 16, leap: 0.35 });

export const coldSpecies: Record<ColdName, () => Species> = { walrus, arcticfox, snowowl, snowleopard, puma };
