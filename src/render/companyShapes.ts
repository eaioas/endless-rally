import { CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three';
import type { VehicleKind } from '../modes/company';
import { ball, box, cone, cyl, lying, merge, paint, taper } from './shapes';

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
  };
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
