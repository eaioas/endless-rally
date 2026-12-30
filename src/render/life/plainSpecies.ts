import { ball, bar, box, cone, merge, taper } from '../shapes';
import type { Species } from './species';
import { both, canine, eyes, hips, limb, spread, stilt, tuft, wedge } from './wildParts';

export type PlainName = 'saiga' | 'marmot' | 'bustard' | 'horse' | 'bison' | 'coyote' | 'lizard';

/** An antelope from the ice age, with a nose like a small trunk. */
function saiga(): Species {
  const [sand, cream, horn] = [0xd3a469, 0xf5ead2, 0xe9cd98];
  return {
    body: merge([ball(0.24, 0, 0.64, 0.22, sand, 0.82, 0.95, 1.25, 1), ball(0.24, 0, 0.64, -0.24, sand, 0.84, 0.98, 1.2, 1), taper(0.42, 0.56, [0.09, 0.42, -0.42], [0.18, 0.44, -0.46], cream), ball(0.13, 0, 0.68, -0.46, cream, 0.95, 1, 0.55, 1)]),
    leg: limb(0.5, 0.15, 0.055, 0xdcb884, 0x3a2d20),
    hips: hips(0.11, 0.51, 0.28, -0.32),
    head: {
      at: [0, 0.74, 0.44],
      down: 1.25,
      shape: merge([
        wedge(-0.08, 0.14, [0.1, -0.12, 0.1], [0.07, 0.1, 0.27], sand),
        wedge(0.06, 0.26, [0.085, 0.1, 0.29], [0.075, 0.08, 0.25], sand),
        // The nose hangs over the mouth.
        ball(0.09, 0, 0.13, 0.31, sand, 0.85, 1.05, 1, 1),
        wedge(0.28, 0.4, [0.06, 0.02, 0.17], [0.05, -0.02, 0.09], 0xc49160),
        ...both((s) => [box(0.025, 0.035, 0.02, s * 0.025, 0.015, 0.405, 0x2a1d16), cone(0.035, 0.11, s * 0.09, 0.26, 0.07, sand, 4)]),
        ...eyes(0.082, 0.2, 0.2, 0.035),
        ...both((s) => [bar([s * 0.045, 0.27, 0.12], [s * 0.1, 0.42, 0.08], 0.021, horn), bar([s * 0.1, 0.42, 0.08], [s * 0.07, 0.56, 0.06], 0.015, horn), box(0.05, 0.015, 0.05, s * 0.07, 0.34, 0.1, 0xa9834e), box(0.045, 0.015, 0.045, s * 0.092, 0.4, 0.085, 0xa9834e)]),
      ]),
    },
    shine: [0.09, 0.2, 0.21],
    run: 14,
    shy: 26,
    leap: 0.4,
  };
}

function marmot(): Species {
  const [fur, dark, pale] = [0xc79a58, 0x6b4a2c, 0xe6c48a];
  return {
    body: merge([ball(0.17, 0, 0.19, -0.1, fur, 1, 0.95, 1.15, 1), ball(0.145, 0, 0.19, 0.1, fur, 0.95, 0.95, 1.15, 1), ball(0.13, 0, 0.13, 0, pale, 0.95, 0.6, 1.7, 1)]),
    leg: limb(0.11, 0.08, 0.05, dark, 0x3a291a, 1.9),
    hips: hips(0.1, 0.12, 0.13, -0.14),
    head: { at: [0, 0.23, 0.2], down: 0.5, shape: merge([ball(0.105, 0, 0.03, 0.04, fur, 0.95, 0.9, 1.1, 1), box(0.13, 0.035, 0.14, 0, 0.115, 0.03, dark), wedge(0.11, 0.18, [0.055, -0.05, 0.04], [0.035, -0.04, 0.01], pale), box(0.035, 0.03, 0.02, 0, 0.01, 0.185, 0x2a1d16), box(0.035, 0.035, 0.012, 0, -0.045, 0.175, 0xf6efd8), ...eyes(0.078, 0.06, 0.1, 0.026), ...both((s) => [ball(0.028, s * 0.085, 0.095, -0.01, dark, 1, 1, 0.6, 0)])]) },
    tail: { at: [0, 0.18, -0.27], shape: merge([bar([0, 0, 0.02], [0, -0.03, -0.13], 0.035, fur), bar([0, -0.03, -0.12], [0, -0.05, -0.22], 0.042, dark)]) },
    run: 4.5,
    shy: 21,
    leap: 0.08,
  };
}

/** The heaviest bird that still flies. */
function bustard(): Species {
  const [rust, white, grey, bar1] = [0xc07f42, 0xf5f1e6, 0xbfc6c9, 0x59391f];
  const bars = [-0.34, -0.2, -0.06, 0.08].flatMap((z, i) => both((s) => [box(0.02, 0.16 - i * 0.01, 0.035, s * (0.2 + i * 0.012), 0.72, z, bar1)]));
  return {
    body: merge([ball(0.27, 0, 0.68, -0.06, rust, 0.82, 0.78, 1.35, 1), ball(0.24, 0, 0.6, -0.02, white, 0.84, 0.78, 1.35, 1), ball(0.17, 0, 0.72, 0.24, rust, 0.95, 0.95, 0.9, 1), wedge(-0.6, -0.3, [0.14, 0.74, 0.8], [0.13, 0.66, 0.84], rust), box(0.26, 0.06, 0.05, 0, 0.78, -0.61, white), ...bars]),
    leg: stilt(0.5, 0.024, 0x8c8371),
    hips: [[0.09, 0.5, 0], [-0.09, 0.5, 0]],
    head: { at: [0, 0.8, 0.28], down: 1.5, shape: merge([bar([0, -0.06, -0.02], [0, 0.3, 0.06], 0.07, grey), ball(0.075, 0, 0.36, 0.1, grey, 0.9, 0.9, 1.2, 1), cone(0.028, 0.12, 0, 0, 0, 0x6d6a62, 5).rotateX(Math.PI / 2).translate(0, 0.35, 0.17), ...eyes(0.06, 0.38, 0.13, 0.024), ...both((s) => [bar([s * 0.03, 0.33, 0.14], [s * 0.13, 0.25, 0.02], 0.012, white)])]) },
    wing: { at: [0.13, 0.78, 0.06], shape: spread(1.05, 0.5, white, 0x4a3524) },
    run: 5,
    shy: 28,
    leap: 0.04,
  };
}

/** Grey, so that every horse can have a colour of its own; mane and tail stay darker than the coat. */
function horse(): Species {
  const [coat, mane, hoof] = [0xf2f2f2, 0x4a4644, 0x3a3634];
  return {
    body: merge([
      ball(0.36, 0, 1.18, 0.4, coat, 0.8, 1, 1.1, 1),
      ball(0.38, 0, 1.2, -0.44, coat, 0.82, 0.98, 1.1, 1),
      taper(0.88, 1.46, [0.2, 0.5, -0.5], [0.17, 0.5, -0.5], coat),
    ]),
    leg: limb(0.98, 0.24, 0.085, coat, hoof),
    hips: hips(0.16, 0.99, 0.5, -0.56),
    head: {
      at: [0, 1.32, 0.62],
      down: 1.35,
      shape: merge([
        wedge(-0.14, 0.42, [0.15, -0.26, 0.2], [0.085, 0.3, 0.68], coat),
        wedge(0.28, 0.52, [0.1, 0.34, 0.7], [0.095, 0.34, 0.62], coat),
        wedge(0.5, 0.86, [0.085, 0.34, 0.6], [0.06, 0.2, 0.36], coat),
        box(0.13, 0.13, 0.08, 0, 0.26, 0.86, mane),
        ...eyes(0.095, 0.53, 0.5, 0.045),
        ...both((s) => [cone(0.045, 0.15, s * 0.065, 0.68, 0.34, coat, 4)]),
        // The mane falls along the back of its neck, a lock hangs over its forehead.
        wedge(-0.24, 0.32, [0.035, 0.04, 0.27], [0.035, 0.42, 0.78], mane),
        box(0.06, 0.16, 0.08, 0, 0.62, 0.46, mane),
      ]),
    },
    tail: { at: [0, 1.36, -0.82], shape: merge([bar([0, 0, 0.04], [0, -0.14, -0.14], 0.05, mane), wedge(-0.22, -0.08, [0.05, -0.78, -0.12], [0.075, -0.6, -0.08], mane)]) },
    shine: [0.105, 0.53, 0.51],
    run: 13,
    shy: 14,
    leap: 0.3,
    coats: [0x8c5230, 0x6a3d24, 0x3c2f2a, 0xc79a5e, 0xb9aea2, 0xa5622f],
  };
}

function bison(): Species {
  const [hide, wool, beard] = [0x7d5636, 0x4f3524, 0x34241a];
  return {
    body: merge([
      ball(0.52, 0, 1.12, -0.6, hide, 0.72, 0.88, 1.25, 1),
      // A mountain of wool over the shoulders.
      ball(0.72, 0, 1.24, 0.34, wool, 0.68, 1, 0.98, 1),
      ball(0.42, 0, 1.62, 0.26, wool, 0.72, 0.86, 1.25, 1),
      taper(0.62, 0.95, [0.24, 0.72, -0.9], [0.34, 0.8, -1.0], wool),
    ]),
    leg: limb(0.72, 0.32, 0.14, beard, 0x1c1512),
    hips: hips(0.25, 0.74, 0.5, -0.92),
    head: {
      at: [0, 1.12, 0.92],
      down: 0.62,
      shape: merge([
        ball(0.36, 0, 0, 0.06, wool, 0.86, 1.05, 0.9, 1),
        wedge(0.1, 0.58, [0.23, -0.34, 0.26], [0.13, -0.36, -0.1], beard),
        box(0.22, 0.13, 0.06, 0, -0.27, 0.58, 0x1c1512),
        tuft(0.16, 0.42, 0, -0.24, 0.24, beard),
        ball(0.2, 0, 0.26, 0.2, beard, 1, 0.75, 0.9, 1),
        ...eyes(0.215, -0.04, 0.3, 0.05),
        ...both((s) => [bar([s * 0.22, 0.18, 0.16], [s * 0.43, 0.22, 0.17], 0.055, 0x6e6255), bar([s * 0.42, 0.21, 0.17], [s * 0.46, 0.42, 0.18], 0.035, 0x2a2420)]),
      ]),
    },
    tail: { at: [0, 1.24, -1.22], shape: merge([bar([0, 0, 0], [0, -0.42, -0.08], 0.028, hide), box(0.08, 0.2, 0.08, 0, -0.5, -0.09, beard)]) },
    shine: [0.23, -0.04, 0.31],
    run: 8.5,
    shy: 13,
    leap: 0.12,
  };
}

const coyote = (): Species => canine({ high: 0.66, coat: 0xc49a68, back: 0x8a6d4e, belly: 0xefe0c4, legs: 0xc9935a, ears: 1.35, slim: 0.85, run: 11, shy: 22, tip: 0x2a2420 });

/** A big one that knows how well it looks. */
function lizard(): Species {
  const [skin, dark, sky] = [0xffffff, 0x8a8a8a, 0x5ab8b4];
  return {
    body: merge([
      ball(0.13, 0, 0.09, 0, skin, 0.85, 0.5, 1.6, 1),
      ...[-0.12, -0.04, 0.04, 0.12].map((z) => box(0.15, 0.03, 0.025, 0, 0.145, z, dark)),
      box(0.17, 0.07, 0.03, 0, 0.1, 0.17, 0x26221e),
      // Elbows out: the legs belong to the body, only the toes move.
      ...both((s) => [0.12, -0.14].flatMap((z) => [bar([s * 0.08, 0.09, z], [s * 0.2, 0.1, z + 0.04], 0.026, skin), bar([s * 0.2, 0.1, z + 0.04], [s * 0.23, 0.01, z + 0.09], 0.02, dark)])),
    ]),
    leg: merge([box(0.05, 0.015, 0.09, 0, 0, 0.03, dark)]),
    hips: [[0.23, 0.01, 0.21], [-0.23, 0.01, 0.21], [0.23, 0.01, -0.05], [-0.23, 0.01, -0.05]],
    head: { at: [0, 0.11, 0.19], down: 0.15, shape: merge([wedge(-0.02, 0.1, [0.075, -0.04, 0.05], [0.07, -0.03, 0.06], sky), wedge(0.1, 0.21, [0.065, -0.03, 0.055], [0.025, -0.02, 0.01], sky), ...eyes(0.066, 0.04, 0.1, 0.022)]) },
    tail: { at: [0, 0.08, -0.18], shape: merge([bar([0, 0, 0.02], [0.03, -0.03, -0.2], 0.045, skin), bar([0.03, -0.03, -0.19], [-0.05, -0.05, -0.42], 0.025, dark), bar([-0.05, -0.05, -0.41], [-0.02, -0.055, -0.6], 0.012, skin)]) },
    run: 6.5,
    shy: 9,
    leap: 0.01,
    coats: [0xc98f4a, 0xa9b04e, 0xd06a3a, 0x9fae8a],
  };
}

export const plainSpecies: Record<PlainName, () => Species> = { saiga, marmot, bustard, horse, bison, coyote, lizard };
