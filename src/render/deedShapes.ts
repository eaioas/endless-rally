import { CylinderGeometry, type BufferGeometry } from 'three';
import type { PropKind } from '../world/props';
import type { Part } from './propShapes';
import { findParts, findSign, festoonParts, tunnelParts } from './findShapes';
import { FIGURES, STROKES, bar, blob, block, box, crown, merge, paint, pole, taper } from './shapes';

const INK = 0x1b2a2d;
const WHITE = 0xf4f6f0;
const YELLOW = 0xf7c92b;
const RED = 0xd8382b;
const WOOD = 0x9a6b3f;

/** Half the width of the arches, the same as ARCH in world/props. */
const HALF = 6;

/** A number on a board that faces +Z; size = height of the figures. */
function figures(text: string, y: number, z: number, size: number, color: number): BufferGeometry[] {
  const k = size / 2;
  const out: BufferGeometry[] = [];
  [...text].forEach((c, i) => {
    const mid = (i - (text.length - 1) / 2) * k * 1.36;
    STROKES.forEach(([x, up, wide], n) => {
      if (FIGURES[Number(c)][n] === '1') out.push(box((wide ? 0.98 : 0.24) * k, (wide ? 0.24 : 0.98) * k, 0.03, mid + x * k, y + up * k, z, color));
    });
  });
  return out;
}

/** The legs reach deep, because the ground beside the road may lie lower. */
const legs = (color: number) => [HALF, -HALF].flatMap((x) => [box(0.34, 8, 0.34, x, 1.8, 0, INK), box(0.42, 0.7, 0.42, x, 1.1, 0, color), box(0.42, 0.7, 0.42, x, 2.5, 0, color)]);

/** Two skid marks swinging across a yellow banner. */
function skids(z: number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const wave = (x: number) => 0.26 * Math.sin(x * 0.95);
  for (const lift of [0.17, -0.17]) {
    for (let x = -4.4; x < 4.4; x += 0.4) {
      const [a, b] = [wave(x) + lift, wave(x + 0.4) + lift];
      const [y, r] = [4.95, 0.07];
      out.push(block([[x + 0.4, y + b - r, z + 0.02], [x, y + a - r, z + 0.02], [x, y + a - r, z - 0.02], [x + 0.4, y + b - r, z - 0.02]], [[x + 0.4, y + b + r, z + 0.02], [x, y + a + r, z + 0.02], [x, y + a + r, z - 0.02], [x + 0.4, y + b + r, z - 0.02]], INK));
    }
  }
  return out;
}

function startArch(): BufferGeometry {
  const parts = [...legs(YELLOW), box(HALF * 2 + 0.34, 1.15, 0.2, 0, 4.95, 0, YELLOW)];
  for (const z of [0.12, -0.12]) parts.push(...skids(z));
  for (const y of [4.32, 5.58]) parts.push(box(HALF * 2 + 0.4, 0.12, 0.24, 0, y, 0, INK));
  return merge(parts);
}

function endArch(): BufferGeometry {
  const parts = legs(WHITE);
  const cells = 18;
  const w = (HALF * 2 + 0.34) / cells;
  for (let i = 0; i < cells; i++) for (let r = 0; r < 3; r++) parts.push(box(w, 0.4, 0.2, -HALF - 0.17 + (i + 0.5) * w, 4.55 + r * 0.4, 0, (i + r) % 2 ? YELLOW : INK));
  return merge(parts);
}

/** Where the lit figures of the radar board are, see DeedView. */
export const BOARD = { y: 2.7, z: 0.115, size: 0.82 };

const radar = () =>
  merge([
    ...[0.85, -0.85].map((x) => box(0.12, 3, 0.12, x, 1, -0.02, 0x59666b)),
    box(2.5, 1.5, 0.2, 0, 2.7, 0, INK),
    ...[3.4, 2.0].map((y) => box(2.62, 0.1, 0.24, 0, y, 0, YELLOW)),
    ...[1.26, -1.26].map((x) => box(0.1, 1.5, 0.24, x, 2.7, 0, YELLOW)),
    // The eye of the radar on top.
    box(0.5, 0.34, 0.5, 0, 3.62, 0, WHITE),
    paint(new CylinderGeometry(0.13, 0.13, 0.06, 10).rotateX(Math.PI / 2).translate(0, 3.62, 0.27), INK),
  ]);

/** Tall narrow flag with an arrow that points up. It hangs along +Z and is seen from the side. */
const flag = () => {
  const sheet = (x: number, y0: number, y1: number, low: [number, number], high: [number, number], color: number) =>
    block([[x, y0, low[1]], [-x, y0, low[1]], [-x, y0, low[0]], [x, y0, low[0]]], [[x, y1, high[1]], [-x, y1, high[1]], [-x, y1, high[0]], [x, y1, high[0]]], color);
  return merge([
    pole(0.05, 0.03, 4, INK, 5),
    sheet(0.03, 1.2, 3.9, [0.03, 0.95], [0.03, 0.7], YELLOW),
    sheet(0.045, 1.6, 2.6, [0.36, 0.56], [0.36, 0.56], INK),
    sheet(0.045, 2.55, 3.35, [0.12, 0.8], [0.44, 0.48], INK),
  ]);
};

const mark = (metres: number): Part => ({
  kind: `mark${metres}` as PropKind,
  role: 'plain',
  geometry: merge([box(0.1, 1.6, 0.1, 0, 0.5, -0.02, WOOD), box(1.24, 0.86, 0.08, 0, 1.4, 0, metres % 20 ? WHITE : YELLOW), ...figures(String(metres), 1.4, 0.05, 0.56, INK)]),
});

/** Stands on the first arch and says how long the stretch is, to those who drive up to it. */
function lengthPlate(metres: number): Part {
  const text = String(metres);
  const [y, z, size] = [6.34, 0.08, 0.86];
  const wide = text.length * 0.585;
  const m = wide / 2 + 0.12;
  const [low, high] = [y - size / 2, y + size / 2 - 0.2];
  return {
    kind: `long${metres}` as PropKind,
    role: 'plain',
    geometry: merge([
      box(wide + 1.3, 1.24, 0.1, 0, y, 0, INK),
      box(wide + 1.12, 1.06, 0.12, 0, y, 0.01, YELLOW),
      ...[-0.8, 0.8].map((x) => box(0.12, 0.3, 0.1, x, 5.68, 0, INK)),
      ...figures(text, y, z, size, INK).map((g) => g.translate(-0.36, 0, 0)),
      ...[0, 0.5].map((x) => box(0.11, high - low, 0.03, m - 0.24 + x, (low + high) / 2, z, INK)),
      bar([m - 0.24, high - 0.05, z], [m + 0.01, low + 0.2, z], 0.05, INK),
      bar([m + 0.26, high - 0.05, z], [m + 0.01, low + 0.2, z], 0.05, INK),
    ]),
  };
}

/** A blue booth with an envelope on the sign and boxes at its feet. Looks towards the road like every house. */
function mail(): BufferGeometry {
  const BLUE = 0x2f6fb0;
  const CARD = 0xc69658;
  const TAPE = 0xe9d9b0;
  const parcel = (w: number, h: number, x: number, y: number, z: number) => [box(w, h, w, x, y + h / 2, z, CARD), box(w * 0.16, h + 0.02, w + 0.02, x, y + h / 2, z, TAPE)];
  return merge([
    box(1.9, 2.1, 1.5, 0, 0.95, 0, BLUE),
    box(2.2, 0.16, 1.9, 0, 2.08, 0.05, WHITE),
    // The window with its counter.
    box(1.1, 0.72, 0.05, 0, 1.35, 0.76, INK),
    box(1.3, 0.08, 0.4, 0, 0.95, 0.9, WHITE),
    box(1.9, 0.14, 0.03, 0, 0.42, 0.765, WHITE),
    // An envelope that can be seen from both directions of the road.
    ...[0.5].flatMap((x) => [box(0.1, 1.2, 0.1, x, 2.7, 0, INK), box(0.1, 0.95, 1.45, x, 3.3, 0, WHITE)]),
    ...[0.56, 0.44].flatMap((x) => [
      box(0.02, 0.08, 1.5, x, 3.76, 0, BLUE),
      box(0.02, 0.08, 1.5, x, 2.84, 0, BLUE),
      ...[1, -1].map((s) => paint(box(0.02, 0.08, 0.86, 0, 0, 0, BLUE).rotateX(s * 0.55).translate(x, 3.52, s * 0.36), BLUE)),
    ]),
    ...parcel(0.62, 0.5, 1.35, -0.05, 0.5),
    ...parcel(0.44, 0.36, 1.32, 0.45, 0.46),
    ...parcel(0.5, 0.42, -1.3, -0.05, 0.55),
  ]);
}

/** The box on the roof of the car, with its straps. Stands on y = 0. */
export const parcelShape = () =>
  merge([
    box(0.74, 0.44, 0.74, 0, 0.24, 0, 0xc69658),
    box(0.13, 0.46, 0.76, 0, 0.24, 0, 0xe9d9b0),
    box(0.78, 0.03, 0.09, 0, 0.47, 0.2, RED),
    box(0.78, 0.03, 0.09, 0, 0.47, -0.2, RED),
    ...[0.38, -0.38].flatMap((x) => [box(0.03, 0.47, 0.09, x, 0.24, 0.2, RED), box(0.03, 0.47, 0.09, x, 0.24, -0.2, RED)]),
    box(1.0, 0.04, 0.06, 0, 0.01, 0.3, INK),
    box(1.0, 0.04, 0.06, 0, 0.01, -0.3, INK),
  ]);

const warn = () =>
  merge([
    pole(0.05, 0.05, 2.2, 0x8c979b, 5),
    paint(new CylinderGeometry(0.62, 0.62, 0.06, 3).rotateX(Math.PI / 2).translate(0, 2.15, 0), RED),
    paint(new CylinderGeometry(0.44, 0.44, 0.07, 3).rotateX(Math.PI / 2).translate(0, 2.15, 0.01), WHITE),
    box(0.09, 0.3, 0.03, 0, 2.2, 0.06, INK),
    box(0.09, 0.09, 0.03, 0, 1.98, 0.06, INK),
  ]);

const cone = () =>
  merge([box(0.5, 0.06, 0.5, 0, 0.06, 0, INK), paint(new CylinderGeometry(0.05, 0.2, 0.74, 8).translate(0, 0.44, 0), 0xf0672a), paint(new CylinderGeometry(0.105, 0.145, 0.18, 8).translate(0, 0.48, 0), WHITE)]);

/** Lies along +Z: torn roots at the origin, the crown at the far end. */
function fallen(): Part[] {
  const BARK = 0x7a5a42;
  const trunk = (z: number, l: number, r0: number, r1: number) => paint(new CylinderGeometry(r1, r0, l, 7).rotateX(Math.PI / 2).translate(0, 0.62, z + l / 2), BARK);
  const limb = (z: number, x: number, y: number, dz: number) => bar([0, 0.7, z], [x, y, z + dz], 0.09, BARK);
  return [
    { kind: 'fallen', role: 'plain', geometry: merge([trunk(0, 5, 0.44, 0.34), trunk(5, 3, 0.34, 0.16), paint(new CylinderGeometry(1.25, 0.8, 0.5, 9).rotateX(Math.PI / 2).translate(0, 0.75, -0.2), 0x5a4030), ...Array.from({ length: 7 }, (_, i) => bar([Math.sin(i * 0.9) * 0.7, 0.75 + Math.cos(i * 0.9) * 0.7, -0.3], [Math.sin(i * 0.9) * 1.7, Math.max(0.05, 0.75 + Math.cos(i * 0.9) * 1.6), -0.8], 0.08, 0x5a4030)), limb(4.4, 1.5, 1.6, 1.2), limb(4.8, -1.4, 1.5, 1.3), limb(5.6, 0.5, 2.1, 1.1), limb(6.2, -0.9, 1.2, 1.4), limb(6.4, 1, 0.9, 1.4)]) },
    { kind: 'fallen', role: 'leaf', geometry: crown(1.1, [blob(1.5, 1.6, 1.5, 5.4, 0.85, 0xe0e0e0), blob(1.45, -1.6, 1.4, 5.8, 0.85, 0xd4d4d4), blob(1.4, 0.2, 2.1, 6.5, 0.85, 0xffffff), blob(1.25, 1.2, 1.1, 7.6, 0.85, 0xeaeaea), blob(1.2, -1, 1.1, 7.9, 0.85, 0xdadada)]) },
  ];
}

/** A shelter where slow cars wait until everybody has passed. */
const busStop = () =>
  merge([
    box(4.2, 0.12, 2, 0, 0.02, 0, 0xa39c8c),
    box(4, 2.2, 0.12, 0, 1.2, -0.8, 0xd9e2d6),
    ...[1.95, -1.95].map((x) => box(0.12, 2.2, 1.5, x, 1.2, -0.1, 0xb9c8bd)),
    taper(2.3, 2.5, [2.25, 1.15, -1.05], [2.2, 1.25, -1.05], 0x3f7fa6),
    box(3.2, 0.12, 0.45, 0, 0.6, -0.5, WOOD),
    box(0.08, 2.7, 0.08, 2.7, 1.3, 0.7, 0x8c979b),
    box(0.7, 0.5, 0.06, 2.7, 2.5, 0.7, YELLOW),
    ...[0.18, -0.18].map((x) => box(0.12, 0.12, 0.08, 2.7 + x, 2.4, 0.71, INK)),
    box(0.5, 0.22, 0.08, 2.7, 2.54, 0.71, INK),
  ]);

/** What stands at the places to do something: arches, radar, flags, distances, post offices. */
export const deedParts = (): Part[] => [
  { kind: 'archStart', role: 'plain', geometry: startArch() },
  { kind: 'archEnd', role: 'plain', geometry: endArch() },
  { kind: 'radar', role: 'plain', geometry: radar() },
  { kind: 'flag', role: 'plain', geometry: flag() },
  { kind: 'mail', role: 'plain', geometry: mail() },
  { kind: 'warn', role: 'plain', geometry: warn() },
  { kind: 'cone', role: 'plain', geometry: cone() },
  { kind: 'busStop', role: 'plain', geometry: busStop() },
  { kind: 'findSign', role: 'plain', geometry: findSign() },
  { kind: 'slab', role: 'plain', geometry: merge([paint(new CylinderGeometry(0.62, 0.7, 0.16, 6).scale(1, 1, 0.8).translate(0.1, 0.1, 0), 0xd8cfbb), paint(new CylinderGeometry(0.3, 0.36, 0.14, 5).translate(-0.75, 0.08, 0.35), 0xc6bca6)]) },
  ...fallen(),
  ...findParts(),
  ...tunnelParts(),
  ...festoonParts(),
  ...[10, 20, 30, 40, 50, 60].map(mark),
  ...[400, 500, 600, 700, 800, 900, 1000].map(lengthPlate),
];
