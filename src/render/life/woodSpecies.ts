import type { BufferGeometry } from 'three';
import { ball, bar, box, cone, merge, taper } from '../shapes';
import type { Species } from './species';
import { both, canine, eyes, hips, limb, spread, stilt, tuft, wedge } from './wildParts';

export type WoodName = 'boar' | 'piglet' | 'hedgehog' | 'squirrel' | 'badger' | 'stork' | 'moose' | 'moosecow' | 'brownbear' | 'wolf' | 'lynx' | 'grouse';

function boar(): Species {
  const [hide, dark, light] = [0x6e5545, 0x45362b, 0x92785f];
  return {
    body: merge([
      ball(0.4, 0, 0.64, 0.2, hide, 0.8, 1, 1.25, 1),
      ball(0.36, 0, 0.6, -0.34, hide, 0.82, 0.95, 1.25, 1),
      taper(0.28, 0.42, [0.16, 0.42, -0.6], [0.24, 0.5, -0.66], light),
      // Bristles stand up along the back.
      taper(0.9, 1.12, [0.07, 0.52, -0.42], [0.015, 0.42, -0.24], dark),
      ball(0.3, 0, 0.72, 0.42, dark, 0.86, 1, 0.8, 1),
    ]),
    leg: limb(0.42, 0.2, 0.09, dark, 0x1d1713),
    hips: hips(0.17, 0.42, 0.34, -0.5),
    head: {
      at: [0, 0.68, 0.56],
      down: 0.62,
      shape: merge([
        wedge(-0.12, 0.26, [0.19, -0.22, 0.22], [0.12, -0.19, 0.06], hide),
        wedge(0.24, 0.52, [0.095, -0.18, 0.05], [0.07, -0.17, -0.03], light),
        box(0.16, 0.13, 0.04, 0, -0.1, 0.53, 0xb98379),
        ...eyes(0.13, 0.07, 0.2, 0.035),
        ...both((s) => [cone(0.08, 0.2, s * 0.13, 0.15, 0.04, dark, 4), bar([s * 0.075, -0.14, 0.4], [s * 0.13, -0.04, 0.43], 0.016, 0xf4ecd8), box(0.06, 0.18, 0.16, s * 0.15, -0.12, 0.08, light)]),
      ]),
    },
    tail: { at: [0, 0.74, -0.76], shape: merge([bar([0, 0, 0], [0, -0.22, -0.06], 0.02, dark), box(0.05, 0.1, 0.05, 0, -0.25, -0.065, dark)]) },
    shine: [0.145, 0.07, 0.21],
    run: 9,
    shy: 15,
    leap: 0.12,
  };
}

/** Striped like a little melon. */
function piglet(): Species {
  const [ginger, cream, brown] = [0xb97a42, 0xf2dcae, 0x7a4c28];
  const [rx, ry, rz] = [0.8, 0.86, 1.4];
  // A band around an egg is as wide as the egg is at that height.
  const band = (dy: number, color: number) => {
    const wide = Math.sqrt(1 - (dy / (0.19 * ry)) ** 2);
    return ball(0.19, 0, 0.3 + dy, 0, color, rx * wide * 1.05, 0.1, rz * wide * 1.03, 1);
  };
  return {
    body: merge([ball(0.19, 0, 0.3, 0, ginger, rx, ry, rz, 1), band(0.115, cream), band(0.06, cream), band(0.0, cream), band(0.142, brown)]),
    leg: limb(0.19, 0.07, 0.045, brown, 0x2a1e16),
    hips: hips(0.08, 0.2, 0.15),
    head: { at: [0, 0.34, 0.2], down: 0.5, shape: merge([wedge(-0.05, 0.15, [0.1, -0.1, 0.1], [0.06, -0.08, 0.03], ginger), wedge(0.14, 0.24, [0.05, -0.08, 0.02], [0.04, -0.075, 0], 0xd09a72), box(0.08, 0.07, 0.02, 0, -0.04, 0.245, 0xd98f86), ...eyes(0.07, 0.03, 0.12, 0.025), ...both((s) => [cone(0.045, 0.1, s * 0.07, 0.07, 0.02, brown, 4)])]) },
    tail: { at: [0, 0.36, -0.25], shape: merge([bar([0, 0, 0], [0.03, 0.04, -0.08], 0.012, brown)]) },
    run: 8.6,
    shy: 15,
    leap: 0.2,
  };
}

function hedgehog(): Species {
  const [quill, pale, face] = [0x5d4a3a, 0xb59d7c, 0xd8bf9a];
  const quills: BufferGeometry[] = [];
  for (let i = 0; i < 44; i++) {
    const up = 1 - (i + 0.5) / 44 * 0.95;
    const a = i * 2.4;
    const r = Math.sqrt(1 - up * up);
    const [x, y, z] = [Math.sin(a) * r, up, Math.cos(a) * r];
    // The face stays free.
    if (z > 0.72) continue;
    quills.push(bar([x * 0.13, 0.13 + y * 0.12, z * 0.19 - 0.02], [x * 0.24, 0.13 + y * 0.23, z * 0.27 - 0.07], 0.012, i % 3 ? quill : pale));
  }
  return {
    body: merge([ball(0.17, 0, 0.14, -0.02, quill, 0.95, 0.85, 1.25, 1), ball(0.13, 0, 0.09, 0.06, face, 0.95, 0.6, 1.2, 1), ...quills]),
    leg: limb(0.08, 0.05, 0.035, 0x8a7258, 0x4a3a2c, 1.8),
    hips: hips(0.08, 0.08, 0.1),
    head: { at: [0, 0.13, 0.15], down: 0.3, shape: merge([wedge(-0.03, 0.09, [0.08, -0.07, 0.07], [0.045, -0.05, 0.03], face), wedge(0.09, 0.19, [0.035, -0.045, 0.02], [0.012, -0.03, 0], face), box(0.035, 0.035, 0.03, 0, -0.012, 0.2, 0x17130f), ...eyes(0.05, 0.025, 0.08, 0.022), ...both((s) => [ball(0.03, s * 0.065, 0.065, 0.02, 0x9a7f60, 1, 1, 0.5, 0)])]) },
    run: 1.9,
    shy: 9,
    leap: 0.01,
  };
}

/** Red in summer, grey in winter: that is why it is painted in greys itself. */
function squirrel(): Species {
  const [fur, belly, dark] = [0xe2e2e2, 0xffffff, 0xa8a8a8];
  return {
    body: merge([ball(0.12, 0, 0.13, -0.05, fur, 0.85, 0.85, 1.3, 1), ball(0.1, 0, 0.13, 0.1, fur, 0.8, 0.85, 1.1, 1), ball(0.09, 0, 0.09, 0.03, belly, 0.8, 0.5, 1.7, 1)]),
    leg: limb(0.1, 0.06, 0.032, fur, dark, 2.2),
    hips: hips(0.07, 0.1, 0.12, -0.13),
    head: { at: [0, 0.18, 0.19], down: 0.6, shape: merge([ball(0.085, 0, 0.02, 0.03, fur, 0.85, 0.9, 1.05, 1), wedge(0.07, 0.115, [0.05, -0.045, 0.025], [0.03, -0.035, 0.01], belly), box(0.022, 0.02, 0.015, 0, 0.0, 0.12, 0x2a2622), ...eyes(0.062, 0.035, 0.07, 0.024, 0x1a1614), ...both((s) => [cone(0.036, 0.06, s * 0.05, 0.065, 0, fur, 4), cone(0.018, 0.04, s * 0.052, 0.1, 0, dark, 3)])]) },
    // As long as all the rest of it, and twice as thick.
    tail: { at: [0, 0.16, -0.18], shape: merge([ball(0.075, 0, 0.05, -0.05, dark, 0.8, 1, 1, 1), ball(0.1, 0, 0.17, -0.12, fur, 0.75, 1.15, 0.9, 1), ball(0.1, 0, 0.32, -0.14, fur, 0.75, 1.1, 0.85, 1), ball(0.07, 0, 0.42, -0.2, dark, 0.75, 0.8, 1.1, 1)]) },
    run: 5,
    shy: 13,
    leap: 0.2,
  };
}

function badger(): Species {
  const [grey, black, white] = [0x9b978f, 0x2b2725, 0xf2eee4];
  return {
    body: merge([ball(0.27, 0, 0.36, -0.12, grey, 0.95, 0.72, 1.55, 1), ball(0.22, 0, 0.35, 0.22, grey, 0.9, 0.75, 1.2, 1), taper(0.14, 0.27, [0.13, 0.42, -0.4], [0.2, 0.44, -0.44], black)]),
    leg: limb(0.2, 0.14, 0.09, black, 0x1a1716, 1.7),
    hips: hips(0.15, 0.2, 0.26, -0.34),
    head: {
      at: [0, 0.38, 0.42],
      down: 0.5,
      shape: merge([
        wedge(-0.08, 0.16, [0.13, -0.12, 0.11], [0.09, -0.08, 0.07], white),
        wedge(0.15, 0.33, [0.065, -0.08, 0.055], [0.035, -0.06, 0.01], white),
        // Two black bands from the nose over the eyes to the ears.
        ...both((s) => [bar([s * 0.105, 0.1, -0.07], [s * 0.075, 0.055, 0.17], 0.035, black), bar([s * 0.075, 0.05, 0.16], [s * 0.035, 0.0, 0.31], 0.022, black), ball(0.035, s * 0.12, 0.13, -0.03, black, 1, 1, 0.6, 0), box(0.02, 0.025, 0.03, s * 0.125, 0.165, -0.03, white)]),
        box(0.06, 0.05, 0.04, 0, -0.02, 0.34, black),
      ]),
    },
    tail: { at: [0, 0.38, -0.5], shape: merge([tuft(0.07, 0.24, 0, 0, 0, white).rotateX(0.9)]) },
    shine: [0.1, 0.06, 0.12],
    run: 5.5,
    shy: 12,
    leap: 0.05,
  };
}

function stork(): Species {
  const [white, black, red] = [0xf7f5ee, 0x24262b, 0xe2502c];
  return {
    body: merge([
      ball(0.2, 0, 0.86, 0.02, white, 0.78, 0.82, 1.35, 1),
      // Folded wings: white above, black where the long feathers end.
      ...both((s) => [wedge(-0.34, 0.16, [0.03, 0.78, 0.9], [0.05, 0.82, 1.0], white).translate(s * 0.13, 0, 0), wedge(-0.5, -0.1, [0.02, 0.66, 0.76], [0.045, 0.74, 0.9], black).translate(s * 0.125, 0, 0)]),
      box(0.1, 0.04, 0.2, 0, 0.8, -0.3, white),
    ]),
    leg: merge([stilt(0.72, 0.017, red), taper(-0.12, 0.05, [0.03, 0.03, -0.03], [0.05, 0.06, -0.06], white)]),
    hips: [[0.07, 0.73, 0], [-0.07, 0.73, 0]],
    head: { at: [0, 0.94, 0.2], down: 1.75, shape: merge([bar([0, -0.05, -0.04], [0, 0.16, 0.08], 0.062, white), bar([0, 0.14, 0.07], [0, 0.4, 0.09], 0.045, white), ball(0.068, 0, 0.44, 0.12, white, 0.9, 0.9, 1.15, 1), cone(0.028, 0.34, 0, 0, 0, red, 5).rotateX(Math.PI / 2 + 0.12).translate(0, 0.43, 0.17), ...eyes(0.05, 0.455, 0.15, 0.024)]) },
    wing: { at: [0.1, 0.95, 0.05], shape: spread(1.05, 0.46, white, black) },
    run: 1.2,
    shy: 0,
    leap: 0,
  };
}

/** Taller than a horse, on stilts, with a nose that seems to belong to somebody else. */
function moose(bull: boolean): Species {
  const [hide, dark, pale] = [0x6a4a35, 0x46332a, 0xbcae9b];
  const palm = both((s) => [
    bar([s * 0.08, 0.36, 0.2], [s * 0.42, 0.5, 0.16], 0.045, 0xc3a67c),
    // The palm: a plate that leans outwards, and fingers along its edge.
    taper(0.42, 0.82, [0.035, 0.3, 0.02], [0.03, 0.32, -0.3], 0xd2b78c).rotateZ(-s * 0.85).translate(s * 0.1, 0.18, -0.02),
    ...[-0.27, -0.12, 0.03, 0.17, 0.29].map((z, i) => cone(0.03, 0.2 + (i % 2) * 0.05, 0, 0.78, z, 0xe4cda4, 4).rotateZ(-s * 0.85).translate(s * 0.1, 0.18, -0.02)),
    ...[0, 1].map((i) => bar([s * 0.38, 0.5, 0.2], [s * (0.4 + i * 0.12), 0.72, 0.52 - i * 0.06], 0.026, 0xe4cda4)),
  ]);
  return {
    body: merge([
      ball(0.44, 0, 1.52, 0.42, hide, 0.7, 1, 1.15, 1),
      ball(0.42, 0, 1.5, -0.46, hide, 0.72, 0.94, 1.15, 1),
      ball(0.4, 0, 1.5, 0, hide, 0.7, 0.94, 2.0, 1),
      // Withers like a hill, and a pale patch behind.
      ball(0.3, 0, 1.86, 0.42, dark, 0.62, 0.72, 1.35, 1),
      taper(1.06, 1.2, [0.16, 0.6, -0.5], [0.24, 0.72, -0.6], dark),
      ball(0.18, 0, 1.44, -0.88, pale, 0.9, 1.15, 0.5, 1),
    ]),
    leg: limb(1.18, 0.26, 0.1, pale, 0x241c17),
    hips: hips(0.19, 1.2, 0.6, -0.66),
    head: {
      at: [0, 1.72, 0.76],
      down: 1.15,
      shape: merge([
        wedge(-0.2, 0.34, [0.2, -0.34, 0.24], [0.15, 0.04, 0.42], hide),
        wedge(0.2, 0.5, [0.15, 0.06, 0.42], [0.12, -0.02, 0.36], hide),
        wedge(0.48, 0.92, [0.1, -0.02, 0.33], [0.12, -0.16, 0.14], hide),
        box(0.22, 0.22, 0.14, 0, -0.04, 0.93, dark),
        // The beard under its throat.
        wedge(0.1, 0.34, [0.03, -0.42, -0.04], [0.02, -0.26, 0.06], dark),
        ...eyes(0.13, 0.27, 0.46, 0.045),
        ...both((s) => [box(0.24, 0.1, 0.05, s * 0.24, 0.42, 0.2, hide)]),
        ...(bull ? palm : []),
      ]),
    },
    shine: [0.145, 0.27, 0.47],
    run: 9.5,
    shy: 20,
    leap: 0.1,
  };
}

function brownbear(): Species {
  const [fur, dark, light] = [0x6e4a2c, 0x4a3120, 0xa8815a];
  return {
    body: merge([
      ball(0.5, 0, 0.86, -0.34, fur, 0.84, 0.86, 1.3, 1),
      ball(0.46, 0, 0.88, 0.34, fur, 0.82, 0.9, 1.15, 1),
      // The hump over its shoulders.
      ball(0.3, 0, 1.14, 0.34, fur, 0.85, 0.75, 1.15, 1),
      ball(0.4, 0, 0.62, 0, dark, 0.84, 0.6, 1.8, 1),
    ]),
    leg: limb(0.58, 0.34, 0.21, dark, 0x2b1d13, 1.6),
    hips: hips(0.25, 0.6, 0.42, -0.6),
    head: {
      at: [0, 0.98, 0.7],
      down: 0.7,
      shape: merge([
        ball(0.27, 0, 0, 0.02, fur, 0.92, 1, 1, 1),
        ball(0.25, 0, 0.06, 0.28, fur, 1, 0.92, 0.95, 1),
        wedge(0.42, 0.66, [0.11, -0.1, 0.08], [0.08, -0.08, 0.03], light),
        box(0.09, 0.07, 0.05, 0, 0.01, 0.67, 0x17130f),
        ...eyes(0.13, 0.12, 0.46, 0.04),
        ...both((s) => [ball(0.09, s * 0.19, 0.28, 0.2, dark, 1, 1, 0.55, 1)]),
      ]),
    },
    shine: [0.14, 0.12, 0.47],
    run: 9,
    shy: 20,
    leap: 0.12,
  };
}

const wolf = (): Species => canine({ high: 0.86, coat: 0x8f8b84, back: 0x4d4a48, belly: 0xd5cfc2, legs: 0xb0a692, ears: 1, slim: 1.05, run: 10.5, shy: 20 });

function lynx(): Species {
  const [fur, pale, dark] = [0xc09a6c, 0xf0e6d2, 0x2c2420];
  const spots = Array.from({ length: 12 }, (_, i) => box(0.02, 0.05, 0.06, (i % 2 ? 1 : -1) * 0.158, 0.52 + ((i * 7) % 3) * 0.06, -0.42 + i * 0.07, 0x7a5a3a));
  return {
    body: merge([taper(0.42, 0.7, [0.13, 0.42, -0.5], [0.13, 0.38, -0.46], fur), ball(0.2, 0, 0.58, -0.36, fur, 0.85, 1, 1.05, 1), ball(0.18, 0, 0.58, 0.3, fur, 0.85, 1, 1, 1), taper(0.38, 0.46, [0.08, 0.38, -0.4], [0.12, 0.42, -0.44], pale), ...spots]),
    leg: limb(0.48, 0.17, 0.1, fur, pale, 1.7),
    hips: hips(0.1, 0.48, 0.3, -0.38),
    head: {
      at: [0, 0.64, 0.42],
      down: 0.7,
      shape: merge([
        ball(0.12, 0, 0, 0, fur, 0.9, 1, 1, 1),
        ball(0.145, 0, 0.12, 0.14, fur, 1, 0.92, 0.95, 1),
        wedge(0.24, 0.32, [0.07, 0.02, 0.12], [0.045, 0.04, 0.1], pale),
        box(0.04, 0.03, 0.02, 0, 0.1, 0.325, 0xb5695c),
        ...eyes(0.075, 0.155, 0.25, 0.035, 0x3a3408),
        // Tufts on the ears and a beard on both cheeks.
        ...both((s) => [cone(0.05, 0.11, s * 0.09, 0.21, 0.1, fur, 4), cone(0.016, 0.1, s * 0.095, 0.29, 0.1, dark, 3), tuft(0.06, 0.15, s * 0.115, 0.09, 0.15, pale, 4)]),
      ]),
    },
    tail: { at: [0, 0.64, -0.52], shape: merge([bar([0, 0, 0], [0, -0.05, -0.1], 0.045, fur), bar([0, -0.05, -0.1], [0, -0.08, -0.17], 0.05, dark)]) },
    shine: [0.08, 0.155, 0.26],
    run: 10,
    shy: 14,
    leap: 0.35,
  };
}

/** A capercaillie at his dance: neck up, beard out, tail like a fan. */
function grouse(): Species {
  const [black, brown, green] = [0x2a2b30, 0x5b4332, 0x1f6a62];
  const fan = Array.from({ length: 9 }, (_, i) => bar([0, 0.4, -0.22], [Math.sin((i - 4) * 0.3) * 0.42, 0.44 + Math.cos((i - 4) * 0.3) * 0.38, -0.36], 0.04, i % 2 ? 0x1e1f23 : 0x33343a));
  return {
    body: merge([ball(0.23, 0, 0.4, 0, black, 0.85, 0.85, 1.2, 1), ball(0.17, 0, 0.44, 0.15, green, 0.9, 0.9, 0.9, 1), ...both((s) => [ball(0.17, s * 0.13, 0.42, -0.06, brown, 0.45, 0.8, 1.3, 1), box(0.03, 0.06, 0.06, s * 0.2, 0.5, 0.06, 0xf4f1e8)]), ...fan, ...[-3, -1, 1, 3].map((i) => box(0.04, 0.03, 0.02, Math.sin(i * 0.3) * 0.3, 0.44 + Math.cos(i * 0.3) * 0.27, -0.29, 0xf4f1e8))]),
    leg: stilt(0.2, 0.025, 0x6d6257),
    hips: [[0.08, 0.22, 0.02], [-0.08, 0.22, 0.02]],
    head: { at: [0, 0.52, 0.17], down: 1.2, shape: merge([bar([0, -0.04, 0], [0, 0.22, 0.06], 0.07, black), ball(0.075, 0, 0.27, 0.09, black, 0.9, 0.9, 1.1, 1), cone(0.03, 0.1, 0, 0, 0, 0xeae3cc, 5).rotateX(Math.PI / 2 + 0.3).translate(0, 0.265, 0.15), tuft(0.04, 0.1, 0, 0.23, 0.12, black, 4), ...both((s) => [box(0.02, 0.03, 0.05, s * 0.062, 0.315, 0.11, 0xe03a26)])]) },
    wing: { at: [0.12, 0.48, 0.04], shape: spread(0.52, 0.34, brown, black) },
    run: 3,
    shy: 16,
    leap: 0.03,
  };
}

export const woodSpecies: Record<WoodName, () => Species> = { boar, piglet, hedgehog, squirrel, badger, stork, moose: () => moose(true), moosecow: () => moose(false), brownbear, wolf, lynx, grouse };
