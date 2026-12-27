import type { BufferGeometry } from 'three';
import { hashInts, mulberry32 } from '../core/rng';
import { carById } from '../physics/cars';
import { DARK, css, type Colors, type Face, type Graphics, type Livery } from './carPaint';
import { WHEEL_Y, barrel, curve, fin, flap, join, skin, slab, wing, type Plan, type Rim } from './carShell';

/** One car: its lines, its paintwork and the parts bolted onto the shell. */
export interface Design {
  plan: Plan;
  art: Graphics;
  /** Round lamps: x, y, z of the glass, radius. */
  lamps: [number, number, number, number][];
  exhaust: [number, number, number];
  rim: { kind: Rim; color: string };
  extras(c: Colors, p: Plan): BufferGeometry[];
}

const STEEL = '#9aa3a8';
const LENS = '#fff2c2';
const both = (make: (side: number) => BufferGeometry[]) => [...make(1), ...make(-1)];

/** Universal hatchback: clean angular nose, small wing on the edge of the roof, stepped stripes. */
const spark: Design = {
  plan: {
    axle: 1.28, track: 0.77, nose: 2.02, tail: -1.92, archR: 0.4, flare: 0.1, swell: 1.28,
    top: curve([[-1.92, 0.4], [-1.86, 0.45], [-1.5, 0.47], [0.6, 0.42], [1.3, 0.36], [1.85, 0.28], [1.98, 0.23], [2.02, 0.18]]),
    belt: curve([[-1.92, 0.31], [-1, 0.325], [0.6, 0.31], [1.7, 0.225], [2.02, 0.15]]),
    half: curve([[-1.92, 0.75], [-1.8, 0.8], [-1, 0.815], [0.4, 0.815], [1.3, 0.79], [1.85, 0.745], [1.97, 0.7], [2.02, 0.64]]),
    sill: curve([[-1.92, -0.05], [-1.75, -0.12], [-1.35, -0.24], [1.3, -0.25], [1.75, -0.2], [2.02, -0.14]]),
    cab: {
      front: 0.66, roofFront: 0.1, roofBack: -1.32, back: -1.8,
      roof: curve([[-1.8, 0.47], [-1.38, 0.775], [-1.28, 0.8], [-0.6, 0.835], [0.04, 0.825], [0.12, 0.8], [0.66, 0.4]]),
      low: curve([[-1.8, 0.68], [-1.3, 0.735], [0.1, 0.74], [0.66, 0.69]]),
      high: curve([[-1.8, 0.62], [-1.25, 0.575], [-0.5, 0.59], [0.1, 0.575], [0.66, 0.63]]),
    },
  },
  art: {
    number: '8', door: [0.05, 0.07, 0.17], doorLines: [0.52, -0.42], pillar: -0.5, glassEnd: -1.46,
    tail: [0.38, 0.7, 0.27, 0.16], head: [0.34, 0.58, 0.14, 0.12], grille: [0.62, 0.15, 0.14],
    side(f, c) {
      const band = (y: number, h: number, color: string, shift: number) =>
        f.fill(color, [[2.2, y], [-0.6 - shift, y], [-0.86 - shift, y + 0.24], [-2.2, y + 0.24], [-2.2, y + 0.24 - h], [-0.9 - shift - h * 0.4, y + 0.24 - h], [-0.64 - shift - h * 0.4, y - h], [2.2, y - h]]);
      band(0.07, 0.075, c.stripe, 0);
      band(-0.03, 0.05, c.second, 0.05);
      band(-0.105, 0.025, c.stripe, 0.09);
    },
    roof(f, c) {
      for (const [x, w, color] of [[0.42, 0.13, c.stripe], [0.25, 0.06, c.second], [-0.36, 0.06, c.second], [-0.42, 0.13, c.stripe]] as const) f.rect(color, -2.2, x, 4.4, w);
    },
    ends(f, c) {
      f.rect(c.stripe, -1, 0.09, 2, 0.05);
    },
  },
  lamps: [[0.42, 0.13, 2.17, 0.1], [0.15, 0.13, 2.17, 0.1], [-0.15, 0.13, 2.17, 0.1], [-0.42, 0.13, 2.17, 0.1]],
  exhaust: [0.45, -0.12, -2.02],
  rim: { kind: 'five', color: '#f1ede2' },
  extras: (c, p) => [
    slab(0.3, 0.085, 0.34, 0, 0.875, -0.2, DARK, 0.035),
    wing(1.26, 0.32, 0.04, 0.14, 0.855, -1.44, c.stripe),
    ...both((s) => [fin([[-1.3, 0.8], [-1.3, 0.92], [-1.6, 0.94], [-1.63, 0.82]], 0.02, s * 0.63, c.second)]),
    slab(1.2, 0.07, 0.07, 0, 0.0, p.nose + 0.02, DARK, 0.03),
  ],
};

/** Short coupe with a heavy nose: lamp pod, vented bonnet, biplane wing between tall plates. */
const granite: Design = {
  plan: {
    axle: 1.11, track: 0.79, nose: 1.89, tail: -1.83, archR: 0.4, flare: 0.105, swell: 1.38,
    top: curve([[-1.83, 0.36], [-1.75, 0.415], [-1.21, 0.44], [0.59, 0.42], [1.19, 0.37], [1.71, 0.29], [1.85, 0.24], [1.89, 0.2]]),
    belt: curve([[-1.83, 0.3], [-1.11, 0.325], [0.59, 0.315], [1.59, 0.235], [1.89, 0.17]]),
    half: curve([[-1.83, 0.75], [-1.73, 0.8], [-1.01, 0.82], [0.29, 0.825], [1.19, 0.81], [1.69, 0.77], [1.83, 0.73], [1.89, 0.67]]),
    sill: curve([[-1.83, -0.06], [-1.63, -0.13], [-1.21, -0.24], [1.09, -0.26], [1.59, -0.23], [1.89, -0.17]]),
    cab: {
      front: 0.67, roofFront: 0.11, roofBack: -0.83, back: -1.31,
      roof: curve([[-1.31, 0.43], [-0.89, 0.795], [-0.81, 0.82], [-0.36, 0.84], [0.07, 0.825], [0.14, 0.8], [0.67, 0.4]]),
      low: curve([[-1.31, 0.66], [-0.91, 0.735], [0.19, 0.74], [0.67, 0.69]]),
      high: curve([[-1.31, 0.6], [-0.86, 0.575], [-0.31, 0.59], [0.11, 0.575], [0.67, 0.63]]),
    },
  },
  art: {
    number: '27', door: [0.1, 0.1, 0.19], doorLines: [0.5, -0.4], pillar: -0.43, glassEnd: -1.02,
    tail: [0.33, 0.7, 0.275, 0.17], head: null, grille: [0.62, 0.17, 0.17],
    side(f, c) {
      f.fill(c.second, [[2.2, -0.5], [2.2, -0.07], [0.39, -0.07], [-0.63, 0.36], [-0.71, 0.5], [-2.2, 0.5], [-2.2, -0.5]]);
      f.fill(c.stripe, [[2.2, -0.07], [2.2, 0.03], [0.51, 0.03], [-0.27, 0.36], [-0.63, 0.36], [0.39, -0.07]]);
      for (let i = 0; i < 4; i++) f.line([[-0.53 - i * 0.055, 0.3], [-0.59 - i * 0.055, 0.14]], 5, '#14181c');
    },
    roof(f, c) {
      f.fill(c.second, [[-2.2, 1], [-1.11, 1], [-1.11, -1], [-2.2, -1]]);
      f.rect(c.stripe, -1.2, 0.2, 3.4, 0.18);
      f.rect(c.second, -1.2, -0.02, 3.4, 0.08);
      for (const s of [1, -1]) for (let i = 0; i < 6; i++) f.line([[1.41 - i * 0.075, s * 0.24], [1.41 - i * 0.075, s * 0.54]], 8, '#14181c');
    },
    ends(f, c, back) {
      if (back) f.rect(c.second, -1, 0.5, 2, 1);
    },
  },
  lamps: [[0.48, 0.165, 2.06, 0.106], [0.17, 0.165, 2.06, 0.106], [-0.17, 0.165, 2.06, 0.106], [-0.48, 0.165, 2.06, 0.106]],
  exhaust: [0.47, -0.13, -1.94],
  rim: { kind: 'spokes', color: '#dfb65c' },
  extras: (c, p) => {
    const z = p.tail + 0.02;
    return [
      slab(1.3, 0.2, 0.1, 0, 0.165, p.nose + 0.03, DARK, 0.05),
      slab(1.64, 0.035, 0.3, 0, -0.205, p.nose - 0.02, c.stripe, 0.015),
      slab(0.34, 0.09, 0.4, 0, 0.885, -0.11, DARK, 0.035),
      wing(1.56, 0.36, 0.045, 0.16, 0.74, z, c.stripe),
      wing(1.56, 0.22, 0.035, 0.24, 0.57, z - 0.06, DARK),
      ...both((s) => [
        fin([[z + 0.24, 0.47], [z + 0.2, 0.81], [z - 0.22, 0.84], [z - 0.26, 0.62], [z + 0.02, 0.4]], 0.022, s * 0.78, c.second),
        fin([[z + 0.13, 0.4], [z + 0.06, 0.74], [z - 0.04, 0.74], [z, 0.4]], 0.03, s * 0.42, DARK),
      ]),
    ];
  },
};

/** Compact hatchback, engine behind the seats: air scoops on the flanks, wing over the rear window. */
const swift: Design = {
  plan: {
    axle: 1.27, track: 0.75, nose: 1.9, tail: -1.8, archR: 0.4, flare: 0.115, swell: 1.55,
    top: curve([[-1.8, 0.42], [-1.74, 0.48], [-1.3, 0.5], [0.9, 0.43], [1.35, 0.36], [1.75, 0.26], [1.87, 0.2], [1.9, 0.16]]),
    belt: curve([[-1.8, 0.33], [-0.9, 0.34], [0.8, 0.3], [1.6, 0.21], [1.9, 0.13]]),
    half: curve([[-1.8, 0.74], [-1.68, 0.79], [-0.9, 0.805], [0.4, 0.8], [1.25, 0.775], [1.7, 0.73], [1.86, 0.68], [1.9, 0.62]]),
    sill: curve([[-1.8, -0.05], [-1.6, -0.13], [-1.27, -0.24], [1.27, -0.25], [1.65, -0.2], [1.9, -0.15]]),
    cab: {
      front: 0.96, roofFront: 0.38, roofBack: -0.98, back: -1.56,
      roof: curve([[-1.56, 0.5], [-1.04, 0.8], [-0.94, 0.825], [-0.3, 0.85], [0.3, 0.835], [0.4, 0.81], [0.96, 0.42]]),
      low: curve([[-1.56, 0.66], [-1, 0.725], [0.3, 0.73], [0.96, 0.67]]),
      high: curve([[-1.56, 0.6], [-0.95, 0.56], [-0.2, 0.575], [0.38, 0.56], [0.96, 0.6]]),
    },
  },
  art: {
    number: '14', door: [0.3, 0.06, 0.17], doorLines: [0.76, -0.2], pillar: -0.28, glassEnd: -1.16,
    tail: [0.4, 0.68, 0.3, 0.2], head: [0.36, 0.6, 0.1, 0.11], grille: [0.3, 0.09, 0.09],
    side(f, c) {
      // Three slashes, then the whole tail in the second colour.
      const slash = (z: number, w: number, color: string) => f.fill(color, [[z + 0.3, -0.5], [z - 0.32, 1], [z - 0.32 - w, 1], [z + 0.3 - w, -0.5]]);
      slash(-0.12, 3, c.second);
      slash(-0.02, 0.1, c.stripe);
      slash(-0.2, 0.05, c.paint);
      slash(-0.32, 0.05, c.paint);
      f.fill(c.stripe, [[2.2, 0.0], [2.2, -0.06], [0.05, -0.06], [0.08, 0.0]]);
    },
    roof(f, c) {
      f.fill(c.second, [[-2.2, 1], [-0.62, 1], [-0.5, 0], [-0.62, -1], [-2.2, -1]]);
      f.fill(c.stripe, [[-0.5, 1], [-0.62, 1], [-0.5, 0], [-0.62, -1], [-0.5, -1], [-0.36, 0]]);
      f.fill(c.second, [[1.9, 1], [1.42, 1], [1.24, 0], [1.42, -1], [1.9, -1]]);
      f.fill(c.stripe, [[1.36, 1], [1.28, 1], [1.1, 0], [1.28, -1], [1.36, -1], [1.18, 0]]);
      for (let i = 0; i < 5; i++) f.line([[-1.1 - i * 0.085, 0.44], [-1.1 - i * 0.085, -0.44]], 9, '#11151a');
    },
    ends(f, c) {
      f.rect(c.second, -1, 0.6, 2, 1);
    },
  },
  lamps: [[0.27, 0.36, 1.78, 0.13], [-0.27, 0.36, 1.78, 0.13]],
  exhaust: [0, -0.1, -1.9],
  rim: { kind: 'mesh', color: '#dfe4e6' },
  extras: (c, p) => [
    slab(1.2, 0.09, 0.08, 0, -0.03, p.nose + 0.01, DARK, 0.03),
    slab(0.44, 0.1, 0.36, 0, 0.9, 0.02, DARK, 0.04),
    wing(1.34, 0.44, 0.045, 0.1, 0.94, -1.3, c.stripe),
    ...both((s) => [
      fin([[-1.04, 0.8], [-1.08, 1.0], [-1.52, 1.03], [-1.56, 0.86], [-1.34, 0.68]], 0.022, s * 0.67, c.second),
      // Air scoops standing proud of the rear wings.
      fin([[-0.42, 0.24], [-0.5, 0.52], [-0.6, 0.56], [-1.18, 0.42], [-1.28, 0.28]], 0.13, s * 0.79, c.second),
      slab(0.115, 0.24, 0.03, s * 0.79, 0.385, -0.44, '#0b0d0f', 0.01),
    ]),
  ],
};

/** Low wedge with a long tail: twin-hump roof, slatted engine cover, ducktail wing. */
const arrow: Design = {
  plan: {
    axle: 1.22, track: 0.77, nose: 2.06, tail: -1.94, archR: 0.4, flare: 0.085, swell: 1.5,
    top: curve([[-1.94, 0.33], [-1.88, 0.37], [-1.4, 0.39], [-0.8, 0.4], [0.9, 0.36], [1.3, 0.3], [1.8, 0.2], [2.0, 0.13], [2.06, 0.08]]),
    belt: curve([[-1.94, 0.25], [-1.0, 0.27], [0.8, 0.255], [1.5, 0.18], [2.06, 0.03]]),
    half: curve([[-1.94, 0.77], [-1.8, 0.825], [-1, 0.84], [0.3, 0.825], [1.2, 0.81], [1.75, 0.765], [1.98, 0.71], [2.06, 0.65]]),
    sill: curve([[-1.94, -0.06], [-1.6, -0.15], [-1.3, -0.24], [1.2, -0.25], [1.7, -0.2], [2.06, -0.15]]),
    cab: {
      front: 1.0, roofFront: 0.26, roofBack: -0.34, back: -0.98,
      roof: curve([[-0.98, 0.4], [-0.42, 0.635], [-0.3, 0.655], [0, 0.665], [0.2, 0.655], [0.28, 0.635], [1.0, 0.35]]),
      low: curve([[-0.98, 0.62], [-0.4, 0.72], [0.3, 0.73], [1.0, 0.66]]),
      high: curve([[-0.98, 0.56], [-0.35, 0.55], [0, 0.56], [0.26, 0.55], [1.0, 0.6]]),
    },
  },
  art: {
    number: '4', door: [0.22, 0.05, 0.16], doorLines: [0.7, -0.28], pillar: -0.36, glassEnd: -0.72,
    tail: [0.36, 0.72, 0.25, 0.14], head: null, grille: [0.5, -0.03, 0.07],
    side(f, c) {
      f.fill(c.second, [[2.2, -0.5], [2.2, -0.02], [-0.2, 0.02], [-2.2, 0.12], [-2.2, -0.5]]);
      f.fill(c.stripe, [[2.2, -0.02], [2.2, 0.02], [-0.2, 0.06], [-2.2, 0.19], [-2.2, 0.12], [-0.2, 0.02]]);
      // Arrowheads fly forward along the flank.
      for (let i = 0; i < 3; i++) {
        const z = -0.42 - i * 0.16;
        f.fill(i === 1 ? c.paint : c.stripe, [[z, 0.06], [z - 0.13, 0.19], [z - 0.22, 0.19], [z - 0.09, 0.06], [z - 0.22, -0.07], [z - 0.13, -0.07]]);
      }
    },
    roof(f, c) {
      f.fill(c.stripe, [[1.95, 0], [1.2, 0.3], [1.2, 0.16], [-2.2, 0.16], [-2.2, -0.16], [1.2, -0.16], [1.2, -0.3]]);
      f.fill(c.second, [[1.6, 0], [1.12, 0.09], [-2.2, 0.09], [-2.2, -0.09], [1.12, -0.09]]);
    },
    ends(f, c, back) {
      if (back) f.rect(c.second, -1, 0.12, 2, 0.5);
    },
  },
  lamps: [[0.58, 0.2, 2.0, 0.1], [0.34, 0.2, 2.02, 0.1], [-0.34, 0.2, 2.02, 0.1], [-0.58, 0.2, 2.0, 0.1]],
  exhaust: [0.3, -0.12, -2.04],
  rim: { kind: 'dish', color: '#ece7da' },
  extras: (c, p) => [
    slab(1.5, 0.03, 0.26, 0, -0.185, p.nose - 0.02, DARK, 0.012),
    ...[0, 1, 2, 3, 4].map((i) => slab(1.02, 0.022, 0.055, 0, 0.415 - i * 0.002, -1.06 - i * 0.1, DARK, 0.01)),
    wing(1.62, 0.36, 0.04, 0.2, 0.5, -1.86, c.stripe),
    ...both((s) => [
      slab(0.4, 0.06, 0.5, s * 0.25, 0.68, -0.05, c.paint, 0.03),
      fin([[-1.58, 0.36], [-1.62, 0.53], [-2.02, 0.58], [-2.06, 0.42], [-1.9, 0.31]], 0.022, s * 0.8, c.second),
      slab(0.05, 0.15, 0.34, s * 0.86, 0.16, -0.62, '#0b0d0f', 0.02),
    ]),
  ],
};

/** Upright little box on wide square arches: side tanks, front plane, tall rear wing, pixel paint. */
const hedgehog: Design = {
  plan: {
    axle: 1.205, track: 0.8, nose: 1.7, tail: -1.62, archR: 0.4, flare: 0.155, swell: 1.14,
    top: curve([[-1.62, 0.46], [-1.56, 0.5], [-1.2, 0.52], [0.85, 0.47], [1.3, 0.42], [1.58, 0.36], [1.68, 0.3], [1.7, 0.25]]),
    belt: curve([[-1.62, 0.36], [-0.8, 0.365], [0.8, 0.35], [1.4, 0.28], [1.7, 0.2]]),
    half: curve([[-1.62, 0.73], [-1.52, 0.78], [-0.8, 0.79], [0.5, 0.785], [1.2, 0.77], [1.55, 0.73], [1.67, 0.68], [1.7, 0.62]]),
    sill: curve([[-1.62, -0.05], [-1.45, -0.12], [-1.2, -0.24], [1.2, -0.25], [1.5, -0.2], [1.7, -0.14]]),
    cab: {
      front: 0.9, roofFront: 0.45, roofBack: -1.12, back: -1.5,
      roof: curve([[-1.5, 0.53], [-1.18, 0.825], [-1.08, 0.86], [-0.3, 0.885], [0.38, 0.875], [0.47, 0.845], [0.9, 0.46]]),
      low: curve([[-1.5, 0.66], [-1.1, 0.71], [0.4, 0.715], [0.9, 0.66]]),
      high: curve([[-1.5, 0.62], [-1.05, 0.585], [-0.3, 0.6], [0.45, 0.585], [0.9, 0.61]]),
    },
  },
  art: {
    number: '6', door: [0.2, 0.17, 0.15], doorLines: [0.68, -0.22], pillar: -0.3, glassEnd: -1.24,
    tail: [0.42, 0.68, 0.34, 0.2], head: [0.36, 0.6, 0.2, 0.15], grille: [0.62, 0.21, 0.17],
    side(f, c) {
      dissolve(f, c, 1);
    },
    roof(f, c) {
      dissolve(f, c, 2);
      f.rect(c.stripe, 0.95, 0.3, 0.7, 0.6);
    },
    ends(f, c, back) {
      if (back) f.rect(c.second, -1, 0.6, 2, 1);
    },
  },
  lamps: [[0.45, 0.47, 1.62, 0.115], [0.16, 0.47, 1.62, 0.115], [-0.16, 0.47, 1.62, 0.115], [-0.45, 0.47, 1.62, 0.115]],
  exhaust: [0.3, -0.1, -1.72],
  rim: { kind: 'spokes', color: '#f0ece0' },
  extras: (c, p) => [
    slab(1.3, 0.07, 0.08, 0, 0.0, p.nose + 0.02, DARK, 0.03),
    wing(1.9, 0.3, 0.03, 0.06, -0.19, p.nose + 0.1, c.stripe),
    slab(0.36, 0.12, 0.34, 0, 0.94, 0.12, DARK, 0.04),
    wing(1.7, 0.42, 0.05, 0.16, 1.06, -1.48, c.stripe),
    ...both((s) => [
      fin([[p.nose + 0.26, -0.24], [p.nose + 0.24, -0.08], [p.nose - 0.08, -0.05], [p.nose - 0.08, -0.24]], 0.02, s * 0.95, DARK),
      slab(0.17, 0.2, 0.62, s * 0.85, -0.13, 0, c.second, 0.05),
      slab(0.13, 0.12, 0.02, s * 0.855, -0.12, 0.31, '#0b0d0f', 0.01),
      fin([[-1.2, 0.86], [-1.22, 1.12], [-1.7, 1.16], [-1.74, 0.98], [-1.5, 0.84]], 0.022, s * 0.85, c.second),
      fin([[-1.32, 0.5], [-1.4, 1.06], [-1.52, 1.06], [-1.48, 0.46]], 0.03, s * 0.4, DARK),
    ]),
  ],
};

/** The tail colour breaks up into pixels towards the front. */
function dissolve(f: Face, c: Colors, salt: number) {
  const step = 0.085;
  const rng = mulberry32(hashInts(66, salt));
  f.rect(c.second, -2.2, 1.2, 1.55, 2.4);
  for (let z = -0.65; z < 0.75; z += step) {
    const share = 1 - (z + 0.65) / 1.4;
    for (let y = 1.2; y > -1.1; y -= step) {
      const roll = rng();
      if (roll < share * 0.95) f.rect(c.second, z, y, step + 0.004, step + 0.004);
      else if (roll > 0.955) f.rect(c.stripe, z, y, step + 0.004, step + 0.004);
    }
  }
}

const DESIGNS: Record<string, Design> = { spark, granite, swift, arrow, hedgehog };
export const designOf = (id: string): Design => DESIGNS[id] ?? spark;

/** The plan is drawn around the middle of the wheelbase; the car turns around its centre of mass. */
export const shiftOf = (id: string): number => {
  const { frontAxle, rearAxle } = carById(id).config;
  return (frontAxle - rearAxle) / 2;
};

export function shellOf(id: string): BufferGeometry {
  return skin(designOf(id).plan).translate(0, 0, shiftOf(id));
}

/** Everything that is not painted from the drawing: bumpers, mirrors, lamps, wings, flaps. */
export function trimOf(id: string, livery: Livery): BufferGeometry {
  const d = designOf(id);
  const p = d.plan;
  const c: Colors = { paint: css(livery.paint), stripe: css(livery.stripe), second: css(livery.second) };
  const { front } = p.cab;
  const mirror = p.top(front) + 0.06;
  const parts = [
    // A dark floor and wheel wells close the view under the arches.
    slab(1.1, 0.26, p.nose - p.tail - 0.5, 0, -0.1, (p.nose + p.tail) / 2, '#0e1114'),
    ...[p.axle, -p.axle].map((z) => slab(1.34, 0.34, p.archR * 1.9, 0, WHEEL_Y + 0.2, z, '#0b0d0f')),
    slab(p.half(p.nose - 0.05) * 2 + 0.06, 0.12, 0.16, 0, -0.1, p.nose - 0.02, DARK, 0.05),
    slab(p.half(p.tail + 0.05) * 2, 0.12, 0.15, 0, -0.01, p.tail + 0.02, DARK, 0.05),
    barrel(0.055, 0.2, d.exhaust[0], d.exhaust[1], d.exhaust[2] + 0.1, STEEL),
    barrel(0.042, 0.02, d.exhaust[0], d.exhaust[1], d.exhaust[2], '#0a0b0c'),
    ...both((s) => [
      slab(0.17, 0.11, 0.1, s * (p.cab.low(front - 0.2) + 0.13), mirror, front - 0.24, c.paint, 0.035),
      slab(0.1, 0.03, 0.04, s * (p.cab.low(front - 0.2) + 0.03), mirror - 0.03, front - 0.24, DARK, 0.01),
      ...[p.axle, -p.axle].map((z) => flap(s * p.track, z - p.archR - 0.02, c.stripe)),
    ]),
    ...d.lamps.flatMap(([x, y, z, r]) => [barrel(r * 1.12, 0.13, x, y, z - 0.07, DARK), barrel(r, 0.02, x, y, z, LENS, r * 0.86)]),
    ...d.extras(c, p),
  ];
  return join(parts).translate(0, 0, shiftOf(id));
}

