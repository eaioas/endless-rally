import type { BufferGeometry } from 'three';
import { ball, bar, block, box, cone, merge, taper } from '../shapes';
import type { Species } from './species';

type V3 = [number, number, number];

/** Six-sided block along the body: half the width, lower and upper edge, at its back and at its front end. The stuff muzzles and necks are made of. */
export const wedge = (z0: number, z1: number, [bw, bl, bh]: V3, [fw, fl, fh]: V3, color: number): BufferGeometry =>
  block([[fw, fl, z1], [-fw, fl, z1], [-bw, bl, z0], [bw, bl, z0]], [[fw, fh, z1], [-fw, fh, z1], [-bw, bh, z0], [bw, bh, z0]], color);

/** The same thing on both sides. */
export const both = (make: (side: number) => BufferGeometry[]): BufferGeometry[] => [1, -1].flatMap(make);

export const hips = (x: number, y: number, z: number, back = -z): V3[] => [[x, y, z], [-x, y, z], [x, y, back], [-x, y, back]];

/** A leg with a joint in it: thick above, thin below, and a foot. */
export const limb = (h: number, thigh: number, shin: number, color: number, foot: number, toe = 1.25): BufferGeometry =>
  merge([taper(-h * 0.55, 0.05, [shin * 0.6, shin * 0.6, -shin * 0.6], [thigh * 0.5, thigh * 0.65, -thigh * 0.65], color), box(shin, h * 0.5, shin, 0, -h * 0.7, 0, color), box(shin * 1.15, h * 0.1, shin * toe, 0, -h * 0.95, shin * 0.1, foot)]);

/** A thin leg of a bird with its toes. */
export const stilt = (h: number, r: number, color: number): BufferGeometry =>
  merge([box(r * 2, h, r * 2, 0, -h / 2, 0, color), box(r * 7, r, r * 2.4, 0, -h + r / 2, r * 3.4, color), box(r * 2.4, r, r * 9, 0, -h + r / 2, r * 2.4, color)]);

/** A cone that hangs: its base at y, its tip `h` below. */
export const tuft = (r: number, h: number, x: number, y: number, z: number, color: number, sides = 5): BufferGeometry => cone(r, h, 0, 0, 0, color, sides).rotateX(Math.PI).translate(x, y, z);

export const eyes = (x: number, y: number, z: number, r: number, color = 0x17130f): BufferGeometry[] => both((s) => [box(r * 0.7, r, r, s * x, y, z, color)]);

/** A wing seen from above: broad at the body, with fingers of long feathers at its end. */
export function spread(length: number, wide: number, arm: number, tips: number): BufferGeometry {
  const thin = 0.02 * length;
  const slab = (x0: number, x1: number, f0: number, b0: number, f1: number, b1: number, color: number) =>
    block([[x0, -thin, f0], [x0, -thin, b0], [x1, -thin, b1], [x1, -thin, f1]], [[x0, thin, f0], [x0, thin, b0], [x1, thin, b1], [x1, thin, f1]], color);
  return merge([
    slab(0, length * 0.5, wide * 0.4, -wide * 0.2, wide * 0.48, -wide * 0.12, arm),
    slab(0, length * 0.52, -wide * 0.2, -wide * 0.62, -wide * 0.12, -wide * 0.55, tips),
    slab(length * 0.5, length * 0.8, wide * 0.48, -wide * 0.5, wide * 0.3, -wide * 0.42, tips),
    ...[0, 1, 2, 3].map((i) => slab(length * 0.76, length * (1 - i * 0.045), wide * (0.28 - i * 0.18), wide * (0.13 - i * 0.18), wide * (0.2 - i * 0.24), wide * (0.13 - i * 0.24), tips)),
  ]);
}

interface Dog {
  /** Height of the back. */
  high: number;
  coat: number;
  back: number;
  belly: number;
  legs: number;
  ears: number;
  /** Width of the body, 1 = a wolf. */
  slim: number;
  run: number;
  shy: number;
  tip?: number;
  /** Ears that hang, a tail that is carried high: dogs of the house. */
  tame?: boolean;
  /** How bushy the tail is, 1 = a wolf. */
  brush?: number;
  /** Length of the muzzle, 1 = a wolf. */
  nose?: number;
  coats?: number[];
}
/** Wolves, coyotes and all who are related to them. */
export function canine(o: Dog): Species {
  const k = o.high / 0.8;
  const w = o.slim * k;
  const { coat, back, belly, nose: n = 1, brush: b = 1 } = o;
  const at: V3 = [0, 0.72 * k, 0.46 * k];
  return {
    body: merge([
      ball(0.2 * k, 0, 0.6 * k, 0.26 * k, coat, 0.78 * o.slim, 1.06, 1.35, 1),
      ball(0.185 * k, 0, 0.625 * k, -0.08 * k, coat, 0.76 * o.slim, 0.94, 1.75, 1),
      ball(0.18 * k, 0, 0.62 * k, -0.4 * k, coat, 0.82 * o.slim, 1.02, 1.15, 1),
      ball(0.13 * k, 0, 0.73 * k, -0.02 * k, back, 0.85 * o.slim, 0.62, 3.6, 1),
      ball(0.13 * k, 0, 0.49 * k, 0.12 * k, belly, 0.8 * o.slim, 0.7, 2.4, 1),
      // A thick collar of fur.
      ball(0.2 * k, 0, 0.66 * k, 0.42 * k, coat, 0.9 * o.slim, 1.05, 0.95, 1),
      ball(0.15 * k, 0, 0.52 * k, 0.5 * k, belly, 0.85 * o.slim, 1, 0.8, 1),
    ]),
    leg: limb(0.5 * k, 0.17 * w, 0.075 * k, o.legs, back, 1.6),
    hips: hips(0.095 * w, 0.5 * k, 0.36 * k, -0.44 * k),
    head: {
      at,
      down: 0.85,
      shape: merge([
        wedge(-0.08 * k, 0.16 * k, [0.1 * w, -0.12 * k, 0.12 * k], [0.09 * w, 0.02 * k, 0.24 * k], coat),
        wedge(0.08 * k, 0.32 * k, [0.115 * k, 0.01 * k, 0.25 * k], [0.085 * k, 0.03 * k, 0.2 * k], coat),
        wedge(0.3 * k, (0.3 + 0.22 * n) * k, [0.06 * k, 0.03 * k, 0.145 * k], [0.04 * k, 0.03 * k, 0.1 * k], belly),
        wedge(0.3 * k, (0.3 + 0.2 * n) * k, [0.045 * k, 0.12 * k, 0.17 * k], [0.03 * k, 0.09 * k, 0.12 * k], back),
        box(0.05 * k, 0.045 * k, 0.04 * k, 0, 0.1 * k, (0.31 + 0.22 * n) * k, 0x17130f),
        ...eyes(0.08 * k, 0.175 * k, 0.31 * k, 0.03 * k, 0x2a1c08),
        ...both((s) => [o.tame ? wedge(-0.05 * k, 0.05 * k, [0.02 * k, -0.02 * k, 0.12 * k], [0.02 * k, 0.0, 0.12 * k], back).rotateZ(s * 0.35).translate(s * 0.115 * k, 0.12 * k, 0.14 * k) : cone(0.055 * k * o.ears, 0.15 * k * o.ears, s * 0.075 * k * Math.max(1, o.ears * 0.62), 0.21 * k, 0.12 * k, back, 4), ball(0.07 * k, s * 0.085 * k, 0.07 * k, 0.17 * k, belly, 0.7, 1, 1.1, 1)]),
      ]),
    },
    shine: [0.09 * k, 0.175 * k, 0.32 * k],
    tail: {
      at: [0, 0.68 * k, -0.52 * k],
      shape: o.tame
        ? merge([bar([0, 0, 0.02], [0, 0.2 * k, -0.12 * k], 0.04 * k, back), bar([0, 0.18 * k, -0.115 * k], [0, 0.34 * k, -0.02 * k], 0.035 * k, coat)])
        : merge([bar([0, 0, 0.02], [0, -0.2 * k, -0.2 * k], 0.055 * k * b, back), bar([0, -0.18 * k, -0.18 * k], [0, -0.42 * k, -0.26 * k], 0.08 * k * b, coat), tuft(0.075 * k * b, 0.17 * k, 0, -0.41 * k, -0.26 * k, o.tip ?? back)]),
    },
    run: o.run,
    shy: o.shy,
    leap: 0.16,
    coats: o.coats,
  };
}

type Lump = [r: number, y: number, z: number, sx: number, sy: number, sz: number];
/** A body made of a few eggs, and a way to find points on its skin for stripes and spots. */
export function trunk(lumps: Lump[], color: number) {
  const at = (z: number) => {
    let [half, top, low] = [0, 0, Infinity];
    for (const [r, y, z0, sx, sy, sz] of lumps) {
      const k = 1 - ((z - z0) / (r * sz)) ** 2;
      if (k <= 0) continue;
      const q = Math.sqrt(k);
      half = Math.max(half, r * sx * q);
      top = Math.max(top, y + r * sy * q);
      low = Math.min(low, y - r * sy * q);
    }
    return { half, top, low };
  };
  return {
    shape: lumps.map(([r, y, z, sx, sy, sz]) => ball(r, 0, y, z, color, sx, sy, sz, 1)),
    /** A dark band around the back and down the flanks. */
    stripe: (z: number, long: number, dark: number): BufferGeometry => {
      const { half, top, low } = at(z);
      const middle = (top + low) / 2;
      return ball(1, 0, middle + (top - middle) * 0.12, z, dark, half * 1.05, (top - middle) * 0.98, long, 1);
    },
    /** A spot on one flank; up = 0 at the middle of the side, 1 on the back. */
    spot: (side: number, z: number, up: number, r: number, dark: number): BufferGeometry => {
      const { half, top, low } = at(z);
      const a = up * 1.4;
      const middle = (top + low) / 2;
      return ball(r, side * half * Math.cos(a) * 0.97, middle + (top - middle) * Math.sin(a) * 0.97, z, dark, 0.7, 0.8, 1, 0);
    },
  };
}

interface Cat {
  high: number;
  coat: number;
  belly: number;
  dark: number;
  pattern: 'stripes' | 'spots' | 'plain';
  /** Length and thickness of the tail, 1 = a tiger. */
  tail: number;
  brush: number;
  ears: number;
  /** Size of the head: cubs and house cats have big ones. */
  head: number;
  eyes: number;
  run: number;
  shy: number;
  leap?: number;
  coats?: number[];
}
/** Cats of every size, from the fence to the jungle. */
export function feline(o: Cat): Species {
  const k = o.high / 0.95;
  const { coat, belly, dark } = o;
  const body = trunk([[0.25 * k, 0.72 * k, 0.4 * k, 0.78, 1.0, 1.25], [0.23 * k, 0.72 * k, 0, 0.78, 0.92, 2.0], [0.25 * k, 0.74 * k, -0.42 * k, 0.8, 1.0, 1.2]], coat);
  const marks =
    o.pattern === 'stripes' ? [0.56, 0.42, 0.28, 0.12, -0.04, -0.2, -0.36, -0.52].map((z) => body.stripe(z * k, 0.022 * k, dark)) :
    o.pattern === 'spots' ? both((s) => Array.from({ length: 13 }, (_, i) => body.spot(s, (0.56 - i * 0.095) * k, 0.12 + ((i * 7) % 4) * 0.24, 0.034 * k, dark))) : [];
  const h = o.head * k;
  const bend: V3[] = [[0, 0, 0.03 * k], [0, -0.22 * k * o.tail, -0.24 * k * o.tail], [0, -0.42 * k * o.tail, -0.42 * k * o.tail], [0, -0.46 * k * o.tail, -0.7 * k * o.tail], [0, -0.34 * k * o.tail, -0.88 * k * o.tail]];
  const thick = 0.045 * k * o.brush;
  return {
    body: merge([...body.shape, ball(0.2 * k, 0, 0.6 * k, 0, belly, 0.72, 0.62, 2.7, 1), ...marks]),
    leg: limb(0.62 * k, 0.24 * k, 0.12 * k, coat, belly, 1.6),
    hips: hips(0.13 * k, 0.63 * k, 0.4 * k, -0.48 * k),
    head: {
      at: [0, 0.84 * k, 0.6 * k],
      down: 0.85,
      shape: merge([
        ball(0.16 * k, 0, 0.0, 0.02 * k, coat, 0.95, 1, 1.1, 1),
        ball(0.19 * h, 0, 0.09 * k + 0.02 * h, 0.12 * k + 0.08 * h, coat, 1.02, 0.94, 0.98, 1),
        ball(0.1 * h, 0, 0.05 * k + 0.02 * h, 0.12 * k + 0.24 * h, belly, 1.05, 0.72, 0.85, 1),
        box(0.06 * h, 0.045 * h, 0.03 * h, 0, 0.05 * k + 0.07 * h, 0.12 * k + 0.33 * h, 0xb8695c),
        ...both((s) => [
          ball(0.026 * h, s * 0.085 * h, 0.09 * k + 0.085 * h, 0.12 * k + 0.245 * h, o.eyes, 1, 1, 0.7, 0),
          ball(0.012 * h, s * 0.088 * h, 0.09 * k + 0.085 * h, 0.12 * k + 0.265 * h, 0x17130f, 0.8, 1.6, 0.7, 0),
          o.ears > 1 ? cone(0.062 * h * o.ears, 0.1 * h * o.ears, s * 0.115 * h, 0.09 * k + 0.15 * h, 0.12 * k + 0.06 * h, coat, 4) : ball(0.058 * h, s * 0.13 * h, 0.09 * k + 0.19 * h, 0.12 * k + 0.05 * h, dark, 1, 1, 0.5, 1),
        ]),
        // Bands over the forehead and the cheeks.
        ...(o.pattern === 'stripes' ? [box(0.16 * h, 0.018 * h, 0.05 * h, 0, 0.09 * k + 0.195 * h, 0.12 * k + 0.14 * h, dark), box(0.1 * h, 0.018 * h, 0.05 * h, 0, 0.09 * k + 0.18 * h, 0.12 * k + 0.2 * h, dark), ...both((s) => [box(0.02 * h, 0.03 * h, 0.12 * h, s * 0.185 * h, 0.09 * k, 0.12 * k + 0.1 * h, dark)])] : []),
      ]),
    },
    shine: [0.095 * h, 0.09 * k + 0.085 * h, 0.12 * k + 0.27 * h],
    tail: {
      at: [0, 0.82 * k, -0.66 * k],
      shape: merge([...bend.slice(1).map((b, i) => bar(bend[i], b, thick, i % 2 && o.pattern !== 'plain' ? dark : coat)), ball(thick * 1.15, 0, bend[4][1], bend[4][2], o.pattern === 'plain' ? coat : dark, 1, 1, 1.3, 1)]),
    },
    run: o.run,
    shy: o.shy,
    leap: o.leap ?? 0.3,
    coats: o.coats,
  };
}
