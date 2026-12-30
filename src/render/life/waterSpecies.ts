import type { BufferGeometry } from 'three';
import { ball, bar, box, cone, merge } from '../shapes';
import type { Species } from './species';
import { both, eyes, hips, limb, spread, stilt, wedge } from './wildParts';

export type WaterName = 'swan' | 'drake' | 'duck' | 'goose' | 'heron' | 'beaver';

const beak = (r: number, l: number, y: number, z: number, color: number, lean = 0): BufferGeometry => cone(r, l, 0, 0, 0, color, 5).rotateX(Math.PI / 2 + lean).translate(0, y, z);

/** Heights are those of a bird that stands; on the water it lies as deep as its legs are long. */
function swan(): Species {
  const [white, shade, bill] = [0xffffff, 0xe4e9ee, 0xee7a2c];
  return {
    body: merge([
      ball(0.3, 0, 0.42, 0, white, 0.8, 0.68, 1.6, 1),
      wedge(-0.66, -0.36, [0.05, 0.56, 0.6], [0.17, 0.36, 0.58], white),
      // Wings a little raised, as they do when somebody looks.
      ...both((s) => [ball(0.27, s * 0.13, 0.54, -0.12, shade, 0.5, 0.72, 1.45, 1), wedge(-0.6, -0.3, [0.03, 0.6, 0.68], [0.09, 0.44, 0.68], white).translate(s * 0.11, 0, 0)]),
    ]),
    leg: stilt(0.26, 0.03, 0x2f2c2a),
    hips: [[0.11, 0.27, -0.04], [-0.11, 0.27, -0.04]],
    head: {
      at: [0, 0.5, 0.36],
      down: 1.7,
      shape: merge([
        bar([0, -0.08, -0.06], [0, 0.18, 0.13], 0.075, white),
        bar([0, 0.16, 0.12], [0, 0.46, 0.06], 0.055, white),
        bar([0, 0.44, 0.06], [0, 0.62, 0.12], 0.05, white),
        ball(0.075, 0, 0.65, 0.17, white, 0.85, 0.9, 1.25, 1),
        beak(0.04, 0.15, 0.63, 0.25, bill, 0.3),
        ball(0.028, 0, 0.67, 0.25, 0x201c1a, 1, 1, 1, 0),
        ...eyes(0.058, 0.665, 0.21, 0.022),
      ]),
    },
    wing: { at: [0.16, 0.6, 0.1], shape: spread(1.15, 0.5, white, shade) },
    run: 2.2,
    shy: 14,
    leap: 0.01,
  };
}

interface Duck {
  body: number;
  breast: number;
  wing: number;
  tail: number;
  head: number;
  collar?: number;
  bill: number;
  feet: number;
}
/** Everything that quacks: sizes are those of a mallard, a little larger than life. */
const paddler = (o: Duck, long = 0.12): Species => ({
  body: merge([
    ball(0.15, 0, 0.22, -0.02, o.body, 0.85, 0.72, 1.5, 1),
    ball(0.12, 0, 0.23, 0.14, o.breast, 0.95, 0.85, 0.95, 1),
    ...both((s) => [ball(0.13, s * 0.085, 0.255, -0.05, o.wing, 0.4, 0.62, 1.4, 1), box(0.012, 0.035, 0.08, s * 0.135, 0.255, -0.09, 0x3a66c4)]),
    wedge(-0.34, -0.18, [0.045, 0.27, 0.31], [0.08, 0.17, 0.3], o.tail),
  ]),
  leg: stilt(0.11, 0.016, o.feet),
  hips: [[0.055, 0.13, 0], [-0.055, 0.13, 0]],
  head: {
    at: [0, 0.27, 0.19],
    down: 1.5,
    shape: merge([
      bar([0, -0.03, -0.02], [0, long, 0.03], 0.045, o.collar === undefined ? o.head : o.breast),
      ...(o.collar === undefined ? [] : [bar([0, long * 0.42, 0.012], [0, long * 0.62, 0.018], 0.052, o.collar), bar([0, long * 0.62, 0.018], [0, long, 0.03], 0.05, o.head)]),
      ball(0.068, 0, long + 0.05, 0.05, o.head, 0.88, 0.92, 1.15, 1),
      wedge(0.1, 0.2, [0.03, long + 0.01, long + 0.055], [0.034, long + 0.01, long + 0.025], o.bill),
      ...eyes(0.055, long + 0.065, 0.08, 0.02),
    ]),
  },
  wing: { at: [0.08, 0.3, 0.05], shape: spread(0.5, 0.26, o.wing, 0x4a4038) },
  run: 2,
  shy: 24,
  leap: 0.02,
});

const drake = (): Species => paddler({ body: 0xc9c7c0, breast: 0x6d3f2a, wing: 0x9a938a, tail: 0x23211f, head: 0x1f7a4c, collar: 0xf6f4ec, bill: 0xe4bc3a, feet: 0xe8782c });
const duck = (): Species => paddler({ body: 0xa98558, breast: 0xb48f62, wing: 0x7f5f3e, tail: 0x8f6d48, head: 0x9c7a50, bill: 0xd98a3a, feet: 0xe8782c });

/** The wild one is grey; the white one lives in villages. */
function goose(): Species {
  const [grey, back, pale] = [0xb0a596, 0x857a6d, 0xf2ede2];
  return {
    body: merge([ball(0.22, 0, 0.42, -0.02, grey, 0.82, 0.78, 1.45, 1), ball(0.17, 0, 0.36, -0.14, pale, 0.85, 0.7, 1.4, 1), ...both((s) => [ball(0.18, s * 0.12, 0.47, -0.08, back, 0.42, 0.66, 1.5, 1)]), wedge(-0.46, -0.26, [0.06, 0.48, 0.54], [0.11, 0.36, 0.54], back), box(0.13, 0.03, 0.03, 0, 0.52, -0.47, pale)]),
    leg: stilt(0.26, 0.022, 0xe58a6a),
    hips: [[0.08, 0.28, 0], [-0.08, 0.28, 0]],
    head: { at: [0, 0.5, 0.24], down: 1.65, shape: merge([bar([0, -0.05, -0.04], [0, 0.18, 0.05], 0.06, grey), bar([0, 0.16, 0.045], [0, 0.36, 0.06], 0.045, grey), ball(0.065, 0, 0.4, 0.1, grey, 0.85, 0.9, 1.25, 1), beak(0.036, 0.12, 0.385, 0.16, 0xf0874a, 0.12), ...eyes(0.05, 0.415, 0.13, 0.02)]) },
    wing: { at: [0.1, 0.52, 0.06], shape: spread(0.85, 0.36, back, 0x4a433c) },
    run: 3,
    shy: 24,
    leap: 0.02,
  };
}

/** Stands in the shallows for hours. It has time. */
function heron(): Species {
  const [grey, dark, pale] = [0xa3adb5, 0x2f3740, 0xf0f1ee];
  return {
    body: merge([ball(0.17, 0, 0.84, 0, grey, 0.75, 0.85, 1.45, 1), ...both((s) => [wedge(-0.42, 0.14, [0.025, 0.66, 0.76], [0.045, 0.8, 0.96], grey).translate(s * 0.11, 0, 0), wedge(-0.44, -0.14, [0.018, 0.62, 0.7], [0.035, 0.68, 0.8], dark).translate(s * 0.112, 0, 0)]), bar([0, 0.86, 0.18], [0, 0.68, 0.24], 0.022, pale)]),
    leg: stilt(0.72, 0.014, 0x7d6f4a),
    hips: [[0.05, 0.73, 0], [-0.05, 0.73, 0]],
    head: {
      at: [0, 0.92, 0.18],
      down: 1.5,
      // Folded like an S: it can shoot forward.
      shape: merge([bar([0, -0.08, -0.04], [0, 0.1, 0.14], 0.045, pale), bar([0, 0.09, 0.135], [0, 0.26, 0.02], 0.035, pale), bar([0, 0.25, 0.02], [0, 0.45, 0.08], 0.032, pale), ball(0.055, 0, 0.48, 0.12, pale, 0.8, 0.85, 1.35, 1), beak(0.024, 0.26, 0.475, 0.18, 0xe0a63a), bar([0, 0.52, 0.12], [0, 0.45, -0.14], 0.016, dark), ...eyes(0.042, 0.49, 0.15, 0.02)]),
    },
    wing: { at: [0.09, 0.92, 0.04], shape: spread(0.95, 0.44, grey, dark) },
    run: 1.2,
    shy: 22,
    leap: 0,
  };
}

function beaver(): Species {
  const [fur, dark, paddle] = [0x7a5232, 0x5a3b24, 0x3a322e];
  return {
    body: merge([ball(0.27, 0, 0.28, -0.12, fur, 0.92, 0.88, 1.3, 1), ball(0.2, 0, 0.27, 0.16, fur, 0.95, 0.92, 1.1, 1), ball(0.2, 0, 0.18, 0, dark, 0.95, 0.6, 1.7, 1)]),
    leg: limb(0.14, 0.11, 0.07, dark, 0x2f2622, 2),
    hips: hips(0.15, 0.15, 0.18, -0.24),
    head: { at: [0, 0.33, 0.32], down: 0.45, shape: merge([ball(0.155, 0, 0.02, 0.05, fur, 0.95, 0.9, 1.1, 1), wedge(0.16, 0.27, [0.09, -0.08, 0.06], [0.07, -0.06, 0.03], fur), box(0.06, 0.045, 0.03, 0, 0.015, 0.28, 0x201a17), box(0.055, 0.06, 0.02, 0, -0.085, 0.26, 0xf0a13a), ...eyes(0.105, 0.07, 0.17, 0.028), ...both((s) => [ball(0.04, s * 0.12, 0.13, 0.0, dark, 1, 1, 0.6, 0)])]) },
    // The famous tail.
    tail: { at: [0, 0.16, -0.42], shape: merge([box(0.12, 0.05, 0.12, 0, 0, -0.04, paddle), ball(0.17, 0, -0.03, -0.26, paddle, 0.72, 0.13, 1.25, 1)]) },
    run: 3.4,
    shy: 15,
    leap: 0.03,
  };
}

export const waterSpecies: Record<WaterName, () => Species> = { swan, drake, duck, goose, heron, beaver };
