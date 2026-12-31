import { CircleGeometry, CylinderGeometry, LatheGeometry, SphereGeometry, Vector2, type BufferGeometry } from 'three';
import type { VehicleKind } from '../modes/company';
import { ball, bar, block, box, cone, cyl, lying, merge, paint, ring, taper } from './shapes';

const RUBBER = 0x24282a;
const STEEL = 0x8c979b;
const GLASS = 0x2d4450;
const CHROME = 0xdfe6e6;
const WHITE = 0xffffff;

/** A vehicle drives towards +Z and stands on y = 0. `paint` takes its own colour, `lamps` shine by themselves. */
export interface VehicleShape {
  paint: BufferGeometry;
  rest: BufferGeometry;
  lamps: BufferGeometry;
}

const wheels = (r: number, w: number, x: number, ...along: number[]) =>
  along.flatMap((z) => [1, -1].flatMap((s) => [lying(r, w, s * x, r, z, 'x', RUBBER, 12), lying(r * 0.52, w + 0.03, s * x, r, z, 'x', CHROME, 8)]));
const lamps = (x: number, y: number, front: number, back: number) =>
  merge([1, -1].flatMap((s) => [box(0.24, 0.2, 0.05, s * x, y, front, 0xfff1bd), box(0.22, 0.2, 0.05, s * x, y, back, 0xff4a30)]));

export function vehicleShapes(): Record<VehicleKind, VehicleShape> {
  return {
    tractor: {
      paint: merge([taper(0.95, 1.65, [0.42, 2.9, 1.2], [0.36, 2.8, 1.2], WHITE), box(1.5, 0.12, 1.5, 0, 2.62, 0.4, WHITE), box(0.4, 0.14, 1.35, 0.86, 1.62, 0.2, WHITE), box(0.4, 0.14, 1.35, -0.86, 1.62, 0.2, WHITE)]),
      rest: merge([
        ...wheels(0.82, 0.42, 0.88, 0.2),
        ...wheels(0.46, 0.28, 0.68, 2.35),
        box(1.1, 0.7, 1.3, 0, 1.15, 0.3, 0x3a3e40),
        ...[[0.66, 1.05], [-0.66, 1.05], [0.66, -0.25], [-0.66, -0.25]].map(([x, z]) => box(0.08, 1.1, 0.08, x, 2.05, z, 0x33383a)),
        box(0.44, 0.62, 0.3, 0, 1.75, 0.1, 0x3f7fa6),
        ball(0.17, 0, 2.2, 0.12, 0xe8b48e, 1, 1, 1, 0),
        cyl(0.05, 0.05, 1.1, 0.24, 1.6, 2.1, 0x3a3e40, 5),
        // The cart with hay.
        box(0.12, 0.1, 1.5, 0, 0.7, -1.1, STEEL),
        box(1.9, 0.14, 3, 0, 0.86, -3, 0x8a6a42),
        ...[0.95, -0.95].map((x) => box(0.08, 0.5, 3, x, 1.15, -3, 0x9a7448)),
        ...wheels(0.42, 0.24, 0.92, -3.5, -2.5),
        ...[[0.45, 1.25, -2.2], [-0.45, 1.25, -2.3], [0.42, 1.25, -3.4], [-0.46, 1.25, -3.5], [0.02, 1.95, -2.7], [0, 1.95, -3.4]].map(([x, y, z], i) => box(0.86, 0.72, 1.05, x, y, z, i % 2 ? 0xe2bd58 : 0xd2a94a, i * 0.02 - 0.04)),
      ]),
      lamps: merge([lamps(0.3, 1.35, 2.92, 2.9), box(0.2, 0.16, 0.05, 0.8, 1, -4.53, 0xff4a30), box(0.2, 0.16, 0.05, -0.8, 1, -4.53, 0xff4a30)]),
    },
    truck: {
      paint: merge([taper(0.75, 1.7, [0.98, 3.3, 1.5], [0.94, 3.1, 1.5], WHITE), taper(1.7, 2.55, [0.94, 2.85, 1.5], [0.8, 2.5, 1.55], WHITE), box(1.8, 0.1, 1.05, 0, 2.58, 2, WHITE)]),
      rest: merge([
        ...wheels(0.5, 0.34, 0.92, 2.5, -1.5, -2.6),
        box(1.1, 0.24, 6.1, 0, 0.72, -0.1, 0x3a3e40),
        box(1.6, 0.55, 0.06, 0, 2.08, 2.74, GLASS),
        ...[0.9, -0.9].map((x) => box(0.05, 0.5, 0.7, x, 2.1, 2.1, GLASS)),
        box(1.2, 0.5, 0.06, 0, 1.2, 3.28, 0x33383a),
        box(2.05, 0.22, 0.14, 0, 0.75, 3.35, CHROME),
        // A tank for milk.
        lying(1.02, 4.3, 0, 1.95, -1.15, 'z', 0xeef2f0, 14),
        lying(1.05, 0.2, 0, 1.95, 0.3, 'z', 0x4d9ac2, 14),
        lying(1.05, 0.2, 0, 1.95, -2.6, 'z', 0x4d9ac2, 14),
        cyl(0.36, 0.36, 0.25, 0, 2.9, -1.15, STEEL, 10),
      ]),
      lamps: lamps(0.78, 1.15, 3.32, -3.31),
    },
    bus: {
      paint: merge([taper(0.6, 1.55, [1.1, 4.0, -4.0], [1.12, 4.0, -4.0], WHITE), taper(2.4, 2.9, [1.1, 3.8, -3.95], [0.9, 3.4, -3.8], WHITE)]),
      rest: merge([
        ...wheels(0.5, 0.32, 0.98, 2.6, -2.4),
        taper(1.55, 2.4, [1.08, 3.92, -3.94], [1.04, 3.74, -3.9], GLASS),
        ...Array.from({ length: 7 }, (_, i) => box(2.2, 0.85, 0.12, 0, 1.98, 3.2 - i * 1.15, 0xf4f1e6)),
        box(2.27, 0.14, 7.9, 0, 1.52, 0, 0xf4f1e6),
        box(2.2, 0.2, 0.12, 0, 0.72, 4.04, CHROME),
        box(1.3, 0.3, 0.05, 0, 1.12, 4.02, 0x33383a),
        // Luggage on the roof.
        ...[[0.3, -1, 0x9a6b3f], [-0.35, -0.2, 0xc8402b], [0.2, 0.7, 0x4d8f5f], [-0.2, -2, 0x3f7fa6]].map(([x, z, c]) => box(0.7, 0.36, 0.75, x, 3.08, z, c)),
        ...[0.75, -0.75].map((x) => box(0.05, 0.22, 4.4, x, 3.02, -0.6, STEEL)),
      ]),
      lamps: lamps(0.8, 1.12, 4.03, -4.03),
    },
    van: {
      paint: merge([taper(0.5, 1.25, [0.86, 2.2, -2.2], [0.88, 2.1, -2.2], WHITE), taper(1.25, 2.05, [0.86, 1.6, -2.18], [0.74, 1.05, -2.1], WHITE)]),
      rest: merge([
        ...wheels(0.38, 0.26, 0.76, 1.4, -1.35),
        taper(1.36, 1.9, [0.83, 1.52, 1.2], [0.72, 1.12, 0.95], GLASS),
        ...[0.85, -0.85].flatMap((x) => [box(0.05, 0.44, 0.75, x * 0.98, 1.62, 0.55, GLASS), box(0.05, 0.44, 1.5, x * 0.96, 1.62, -1.1, GLASS)]),
        box(1.3, 0.44, 0.05, 0, 1.62, -2.16, GLASS),
        box(1.72, 0.16, 0.12, 0, 0.58, 2.22, CHROME),
        box(1.72, 0.16, 0.12, 0, 0.58, -2.22, CHROME),
        // A boat goes to the lake.
        taper(2.2, 2.6, [0.3, 1.5, -1.7], [0.52, 1.9, -1.8], 0x4d9ac2),
        box(0.8, 0.05, 3.2, 0, 2.6, 0, 0xe8e2d0),
      ]),
      lamps: lamps(0.66, 0.92, 2.17, -2.2),
    },
    lorry: lorryShape(),
  };
}

const CANVAS = 0xc2ae82;
const HOOP = 0x9d8a62;

/** An old lorry with a bonnet and a covered back. Its paint is on the cab, the wings and the boards. */
function lorryShape(): VehicleShape {
  // The cover: a rounded roof over straight walls, and the hoops show through it.
  const arch = (r: number, l: number, z: number, color: number) => paint(new CylinderGeometry(r, r, l, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(0, 2.55, z), color);
  return {
    paint: merge([
      // Bonnet, narrower towards the nose, and the cab behind it.
      taper(1.05, 1.85, [0.72, 3.55, 2.4], [0.6, 3.45, 2.4], WHITE),
      taper(0.95, 1.95, [1.08, 2.45, 0.95], [1.08, 2.45, 0.95], WHITE),
      taper(2.6, 2.85, [1.02, 2.2, 0.98], [0.8, 1.95, 1.08], WHITE),
      ...[1, 0, -1].map((x) => box(0.12, 0.68, 0.12, x * 0.99, 2.28, 2.28, WHITE)),
      box(2.1, 0.68, 0.14, 0, 2.28, 1.04, WHITE),
      // Round wings over the front wheels and a running board.
      ...[1, -1].flatMap((s) => [
        block([[s * 0.95 + 0.27, 1.02, 3.5], [s * 0.95 - 0.27, 1.02, 3.5], [s * 0.95 - 0.27, 1.02, 3.05], [s * 0.95 + 0.27, 1.02, 3.05]], [[s * 0.95 + 0.27, 1.14, 3.45], [s * 0.95 - 0.27, 1.14, 3.45], [s * 0.95 - 0.27, 1.34, 3.05], [s * 0.95 + 0.27, 1.34, 3.05]], WHITE),
        box(0.54, 0.12, 0.85, s * 0.95, 1.28, 2.65, WHITE),
        block([[s * 0.95 + 0.27, 0.9, 2.2], [s * 0.95 - 0.27, 0.9, 2.2], [s * 0.95 - 0.27, 0.9, 1.9], [s * 0.95 + 0.27, 0.9, 1.9]], [[s * 0.95 + 0.27, 1.34, 2.3], [s * 0.95 - 0.27, 1.34, 2.3], [s * 0.95 - 0.27, 1.34, 2.2], [s * 0.95 + 0.27, 1.34, 2.2]], WHITE),
      ]),
      // Drop sides and the tailboard.
      ...[1.16, -1.16].map((x) => box(0.1, 0.62, 4.35, x, 1.5, -1.45, WHITE)),
      box(2.42, 0.62, 0.1, 0, 1.5, -3.66, WHITE),
      box(2.42, 0.62, 0.1, 0, 1.5, 0.74, WHITE),
    ]),
    rest: merge([
      ...wheels(0.52, 0.36, 0.95, 2.65, -1.55, -2.8),
      ...[0.5, -0.5].map((x) => box(0.14, 0.26, 6.9, x, 0.78, -0.1, 0x33383a)),
      box(2.3, 0.14, 4.35, 0, 1.15, -1.45, 0x6e5338),
      // Iron on the boards.
      ...[-3.2, -2.0, -0.8, 0.4].flatMap((z) => [1.22, -1.22].map((x) => box(0.05, 0.66, 0.1, x, 1.5, z, 0x3a3e40))),
      ...[0.8, -0.8].map((x) => box(0.1, 0.66, 0.05, x, 1.5, -3.72, 0x3a3e40)),
      ...[1.16, -1.16].map((x) => box(0.07, 0.8, 4.3, x, 2.18, -1.45, CANVAS)),
      arch(1.2, 4.3, -1.45, CANVAS),
      ...[-3.55, -2.15, -0.75, 0.65].flatMap((z) => [arch(1.235, 0.1, z, HOOP), ...[1.2, -1.2].map((x) => box(0.04, 0.8, 0.1, x, 2.18, z, HOOP))]),
      // Open at the back: dark inside, a rolled flap and a few crates.
      box(2.1, 0.76, 0.05, 0, 2.18, -3.61, 0x2b2a26),
      arch(1.06, 0.05, -3.61, 0x2b2a26),
      lying(0.13, 2.2, 0, 2.95, -3.66, 'x', HOOP),
      ...[[0.55, 1.95, 0x9a7448], [-0.4, 2.02, 0x7c6a3e]].map(([x, y, c]) => box(0.66, 0.5, 0.16, x, y, -3.66, c)),
      // Windows, grille, bumper, mirrors.
      box(1.9, 0.66, 0.05, 0, 2.28, 2.26, GLASS),
      ...[1.04, -1.04].map((x) => box(0.05, 0.66, 1.05, x, 2.28, 1.64, GLASS)),
      box(0.95, 0.62, 0.06, 0, 1.45, 3.55, 0x3a3e40),
      ...[-0.3, -0.1, 0.1, 0.3].map((x) => box(0.07, 0.56, 0.05, x, 1.45, 3.59, CHROME)),
      box(2.3, 0.2, 0.18, 0, 0.82, 3.72, 0x3a3e40),
      ...[1, -1].flatMap((s) => [bar([s * 1.08, 2.0, 2.3], [s * 1.38, 2.2, 2.42], 0.025, 0x33383a), box(0.08, 0.36, 0.2, s * 1.4, 2.24, 2.42, 0x33383a)]),
      // Exhaust stack, tank, spare wheel, mud flaps.
      cyl(0.09, 0.09, 1.9, -0.95, 1.1, 0.88, 0x4a5054, 6),
      lying(0.34, 0.95, 0.98, 0.82, 0.45, 'z', STEEL, 10),
      box(0.5, 0.45, 0.8, -0.98, 0.8, 0.45, 0x4a5054),
      lying(0.46, 0.22, 0, 0.82, -3.55, 'z', RUBBER, 12),
      ...[0.98, -0.98].map((x) => box(0.5, 0.55, 0.05, x, 0.62, -3.5, RUBBER)),
    ]),
    lamps: merge([
      ...[1, -1].flatMap((s) => [lying(0.16, 0.14, s * 0.9, 1.5, 3.46, 'z', 0xfff4c8, 10), box(0.2, 0.18, 0.05, s * 0.96, 1.05, -3.7, 0xff4a30)]),
      ...[-0.6, 0, 0.6].map((x) => box(0.14, 0.09, 0.09, x, 2.9, 1.95, 0xffb13d)),
    ]),
  };
}

/** What the first lorry of a column carries: a red pennant and an amber lamp on the cab. */
export function flagShape(): BufferGeometry {
  return merge([
    cyl(0.035, 0.03, 1.5, 0.92, 2.8, 1.15, 0x6d7478, 5),
    block([[0.93, 3.72, 1.15], [0.91, 3.72, 1.15], [0.91, 3.98, 0.1], [0.93, 3.98, 0.1]], [[0.93, 4.3, 1.15], [0.91, 4.3, 1.15], [0.91, 4.04, 0.1], [0.93, 4.04, 0.1]], 0xf0402c),
    ball(0.07, 0.92, 4.34, 1.15, 0xffe08a),
    cyl(0.16, 0.13, 0.2, -0.5, 2.85, 1.55, 0xffa024, 8),
  ]);
}

const SILVER = 0xd3dade;
const DURAL = 0xaab4ba;
const COWL = 0x565f66;
const TRIM = 0xb9493a;

export interface PlaneShape {
  body: BufferGeometry;
  lamps: BufferGeometry;
  /** One propeller, around the origin, turning about z. */
  blades: BufferGeometry;
  disc: BufferGeometry;
  /** Where the two propellers sit. */
  props: [x: number, y: number, z: number][];
}

/** A piece of a wing from xa to xb (xa < xb): leading edge, trailing edge, height and thickness at both ends. */
const panel = (xa: number, xb: number, [fa, ba, ya, ta]: number[], [fb, bb, yb, tb]: number[], color = SILVER) =>
  block([[xb, yb, fb], [xa, ya, fa], [xa, ya, ba], [xb, yb, bb]], [[xb, yb + tb, fb], [xa, ya + ta, fa], [xa, ya + ta, ba], [xb, yb + tb, bb]], color);
/** The same on both sides of the fuselage. */
const both = (x0: number, x1: number, inner: number[], outer: number[], color = SILVER) => [panel(x0, x1, inner, outer, color), panel(-x1, -x0, outer, inner, color)];

/** An old silver airliner with two radial engines, in the spirit of the thirties. Flies towards +Z. */
export function planeShape(): PlaneShape {
  const profile = [[0.03, -10], [0.34, -8.6], [0.78, -6], [1.18, -3], [1.36, 0], [1.38, 3.5], [1.3, 6], [1.06, 7.6], [0.7, 8.6], [0.34, 9.1], [0.02, 9.25]];
  const fuselage = new LatheGeometry(profile.map(([r, z]) => new Vector2(r, z)), 16).rotateX(Math.PI / 2);
  const p = fuselage.attributes.position;
  // The tail rises.
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.max(0, -p.getZ(i) - 2) ** 2 * 0.012);
  const engine = (x: number) => [
    lying(0.84, 1.7, x, -0.55, 4.15, 'z', SILVER, 14),
    lying(0.88, 0.34, x, -0.55, 5.05, 'z', COWL, 14),
    lying(0.66, 0.06, x, -0.55, 5.24, 'z', 0x20262a, 14),
    // The cylinders of the star show in the mouth of the cowl.
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => bar([x, -0.55, 5.29], [x + Math.sin(i * 0.898) * 0.58, -0.55 + Math.cos(i * 0.898) * 0.58, 5.29], 0.07, 0x8d979e)),
    cone(0.22, 0.45, 0, 0, 0, DURAL, 10).rotateX(Math.PI / 2).translate(x, -0.55, 5.25),
    ring(0.82, 0.06, x, -0.55, 3.3, TRIM),
    // The nacelle runs out under the wing.
    paint(new CylinderGeometry(0.8, 0.18, 3.6, 12).rotateX(Math.PI / 2).translate(x, -0.62, 1.55), SILVER),
    lying(0.12, 1.2, x - Math.sign(x) * 0.62, -1.08, 3.0, 'z', 0x6b5a4c, 8),
    // The wheels never go away all the way.
    lying(0.56, 0.34, x, -1.22, 2.55, 'x', RUBBER, 14),
    lying(0.24, 0.38, x, -1.22, 2.55, 'x', CHROME, 8),
  ];
  const body = merge([
    paint(fuselage, SILVER),
    // Wings: a straight middle, swept outer panels that rise, and round tips.
    ...both(0, 4.4, [3.1, -1.7, -0.95, 0.56], [3.1, -1.7, -0.95, 0.5]),
    ...both(4.4, 11.2, [3.1, -1.7, -0.95, 0.5], [0.95, -1.15, -0.2, 0.2]),
    ...both(11.2, 12.3, [0.95, -1.15, -0.2, 0.2], [0.25, -0.75, -0.06, 0.08]),
    // Ailerons and flaps as a darker edge.
    ...both(1.4, 4.4, [-1.7, -2.05, -0.82, 0.14], [-1.7, -2.05, -0.82, 0.14], DURAL),
    ...both(4.4, 10.8, [-1.7, -2.05, -0.82, 0.14], [-1.15, -1.45, -0.17, 0.08], DURAL),
    ...engine(3.35),
    ...engine(-3.35),
    // The tail.
    ...both(0, 4.0, [-6.7, -9.3, 0.55, 0.26], [-8.1, -9.5, 0.62, 0.1]),
    ...both(4.0, 4.6, [-8.1, -9.5, 0.62, 0.1], [-8.7, -9.4, 0.65, 0.05]),
    ...both(0.3, 3.9, [-9.3, -9.75, 0.6, 0.14], [-9.5, -9.85, 0.66, 0.07], DURAL),
    block([[0.13, 1.1, -5.6], [-0.13, 1.1, -5.6], [-0.1, 1.1, -10], [0.1, 1.1, -10]], [[0.08, 3.5, -7.9], [-0.08, 3.5, -7.9], [-0.06, 3.5, -10.15], [0.06, 3.5, -10.15]], SILVER),
    block([[0.08, 3.5, -7.9], [-0.08, 3.5, -7.9], [-0.06, 3.5, -10.15], [0.06, 3.5, -10.15]], [[0.04, 4.2, -8.7], [-0.04, 4.2, -8.7], [-0.03, 4.2, -9.8], [0.03, 4.2, -9.8]], TRIM),
    box(0.18, 1.9, 0.06, 0, 2.3, -9.5, COWL),
    lying(0.24, 0.14, 0, 0, -8.4, 'x', RUBBER, 10),
    bar([0, 0.5, -8.4], [0, 0.05, -8.4], 0.06, COWL),
    // Windows along both sides, a red line under them, and the glass of the cockpit.
    ...[-3.4, -2.3, -1.2, -0.1, 1.0, 2.1, 3.2, 4.3, 5.4].flatMap((z) => [1, -1].map((s) => box(0.08, 0.42, 0.56, s * (z < -2 ? 1.2 : 1.34), 0.34 + (z < -2 ? 0.05 : 0), z, 0x27414f))),
    ...[1, -1].flatMap((s) => [box(0.05, 0.16, 9.4, s * 1.355, -0.05, 1.3, TRIM), bar([s * 1.35, -0.05, 6], [s * 1.08, -0.05, 7.6], 0.07, TRIM), bar([s * 1.08, -0.05, 7.6], [s * 0.71, -0.05, 8.62], 0.07, TRIM), bar([s * 1.33, -0.05, -3.4], [s * 0.62, 0.15, -7], 0.06, TRIM)]),
    taper(0.5, 1.2, [0.86, 8.25, 7.0], [0.56, 7.55, 6.7], 0x27414f),
    box(0.07, 0.8, 0.09, 0, 0.9, 7.92, SILVER),
    // Door, mast and wire.
    box(0.08, 1.2, 0.75, 1.17, -0.1, -4.4, DURAL),
    bar([0, 1.25, 5.6], [0, 2.1, 5.3], 0.04, COWL),
    bar([0, 2.1, 5.3], [0, 4.2, -8.8], 0.015, COWL),
  ]);
  const lamps = merge([
    ball(0.16, 12.3, -0.02, -0.25, 0xff3a2a),
    ball(0.16, -12.3, -0.02, -0.25, 0x3dff7a),
    ball(0.14, 0, 0.75, -10.15, 0xfff6de),
    ball(0.16, 0, -1.35, 1.0, 0xff5a3a),
    ...[1, -1].map((s) => ball(0.2, s * 5.2, -0.55, 2.82, 0xfff1bd, 1, 0.8, 0.6)),
  ]);
  const blades = merge([0, 1, 2].map((i) => merge([box(0.2, 1.62, 0.05, 0, 0.88, 0, 0x3b4248), box(0.21, 0.2, 0.06, 0, 1.6, 0, 0xf2c230)]).rotateZ((i * Math.PI * 2) / 3)));
  const disc = paint(new CircleGeometry(1.72, 18), 0xc9d2d8);
  return { body, lamps, blades, disc, props: [[3.35, -0.55, 5.45], [-3.35, -0.55, 5.45]] };
}

/** Pieces of the train, each with its middle at z = 0, on rails at y = 0. */
export function trainShapes(): { engine: BufferGeometry; tender: BufferGeometry; wagon: BufferGeometry; body: BufferGeometry; windows: BufferGeometry } {
  const BLACK = 0x23292c;
  const RED = 0xb8372a;
  const wheel = (r: number, z: number) => [1, -1].flatMap((s) => [lying(r, 0.14, s * 0.78, r + 0.02, z, 'x', RED, 12), lying(r * 0.3, 0.18, s * 0.8, r + 0.02, z, 'x', CHROME, 6)]);
  return {
    engine: merge([
      ...[-1.7, -0.1, 1.5].flatMap((z) => wheel(0.72, z)),
      ...[2.9, 3.7].flatMap((z) => wheel(0.4, z)),
      ...[0.92, -0.92].map((x) => box(0.08, 0.16, 3.6, x, 0.75, -0.1, CHROME)),
      box(1.9, 0.2, 8.6, 0, 1.5, 0, RED),
      lying(0.86, 5.6, 0, 2.5, 1.4, 'z', BLACK, 14),
      lying(0.9, 0.16, 0, 2.5, 4.1, 'z', 0x3c4549, 14),
      ...[-0.6, 1, 2.6].map((z) => lying(0.88, 0.09, 0, 2.5, z, 'z', 0xd9b23a, 14)),
      cyl(0.24, 0.34, 1.0, 0, 3.2, 3.2, BLACK, 9),
      cyl(0.36, 0.36, 0.12, 0, 4.18, 3.2, RED, 9),
      cyl(0.34, 0.3, 0.55, 0, 3.25, 1.5, 0xd9b23a, 9),
      cyl(0.26, 0.24, 0.4, 0, 3.3, 0, BLACK, 8),
      box(2.3, 2.1, 2.1, 0, 2.6, -2.7, BLACK),
      box(2.6, 0.16, 2.7, 0, 3.74, -2.75, RED),
      ...[1.17, -1.17].map((x) => box(0.05, 0.7, 0.9, x, 2.95, -2.6, 0xffd98a)),
      taper(0.3, 1.35, [1.05, 5.0, 4.3], [1.1, 4.45, 4.3], RED),
      box(0.42, 0.42, 0.2, 0, 3.0, 4.22, 0xfff1bd),
      ball(0.24, 0, 2.5, 4.2, RED, 1, 1, 0.5, 1),
    ]),
    tender: merge([...[-1.6, 0, 1.6].flatMap((z) => wheel(0.45, z)), box(2.1, 0.22, 5.4, 0, 1.0, 0, RED), box(2.2, 1.5, 5.2, 0, 1.85, 0, BLACK), box(1.9, 0.4, 4.4, 0, 2.6, 0, 0x15191b), ball(0.6, 0.2, 2.7, 0.4, 0x15191b, 1.2, 0.5, 2, 0)]),
    wagon: merge([
      ...[-3.9, -2.7, 2.7, 3.9].flatMap((z) => wheel(0.42, z)),
      box(2.0, 0.24, 10.6, 0, 1.02, 0, 0x33383a),
      ...[1.36, -1.36].flatMap((x) => [box(0.05, 0.1, 10.4, x, 1.9, 0, 0xf1dca0), box(0.05, 0.1, 10.4, x, 3.02, 0, 0xf1dca0)]),
      // A rounded roof.
      paint(new CylinderGeometry(1.5, 1.5, 10.7, 14, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).scale(1, 0.42, 1).translate(0, 3.3, 0), 0x5f676e),
      ...[-3, 0, 3].map((z) => box(0.4, 0.2, 0.6, 0, 3.98, z, 0x4a5358)),
      box(0.5, 0.2, 11.4, 0, 0.95, 0, 0x24282a),
    ]),
    body: merge([box(2.66, 2.24, 10.5, 0, 2.2, 0, WHITE)]),
    windows: merge([1.35, -1.35].flatMap((x) => Array.from({ length: 8 }, (_, i) => box(0.05, 0.78, 0.86, x, 2.46, -4.35 + i * 1.24, WHITE)))),
  };
}

/** A hot-air balloon; the stripes are lighter and darker shades of its own colour. Stands on the ground with its basket. */
export function balloonShape(): { bag: BufferGeometry; rest: BufferGeometry } {
  const gores = 12;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < gores; i++) {
    const g = new SphereGeometry(5.2, 2, 9, (i / gores) * Math.PI * 2, (Math.PI * 2) / gores, 0, Math.PI * 0.86);
    const p = g.attributes.position;
    // Narrow at the mouth like a drop.
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      if (y < 0) p.setXYZ(k, p.getX(k) * (1 + y * 0.03), y * 1.32, p.getZ(k) * (1 + y * 0.03));
    }
    parts.push(paint(g.translate(0, 10.6, 0), [0xffffff, 0xffffff, 0xf6d98a][i % 3]));
  }
  return {
    bag: merge(parts),
    rest: merge([box(1.5, 1.1, 1.5, 0, 0.55, 0, 0x9a6b3f), box(1.66, 0.16, 1.66, 0, 1.1, 0, 0x6e4a2c), ...[[0.66, 0.66], [-0.66, 0.66], [0.66, -0.66], [-0.66, -0.66]].map(([x, z]) => box(0.05, 3.2, 0.05, x * 1.25, 2.6, z * 1.25, 0x5a4632)), cone(0.16, 0.6, 0, 1.9, 0, 0xffb347, 5), ball(0.22, 0.3, 1.5, 0.2, 0xe8b48e, 1, 1, 1, 0), box(0.4, 0.5, 0.3, 0.3, 1.1, 0.2, 0xc8402b)]),
  };
}
