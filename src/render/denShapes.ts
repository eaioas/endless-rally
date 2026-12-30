import type { Part } from './propShapes';
import { ball, bar, blob, box, cone, cyl, merge, paint } from './shapes';
import { TorusGeometry } from 'three';

type V3 = [number, number, number];

/** Sticks laid in a ring, one over the other. */
const heap = (n: number, r0: number, r1: number, y0: number, y1: number, long: number, thick: number, colors: number[]) =>
  Array.from({ length: n }, (_, i) => {
    const a = i * 2.4;
    const t = i / n;
    const [r, y] = [r0 + (r1 - r0) * t, y0 + (y1 - y0) * t];
    const way = a + Math.PI / 2 + Math.sin(i * 1.7) * 0.5;
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    const lift = Math.sin(i * 3.1) * long * 0.12;
    const from: V3 = [x - (Math.sin(way) * long) / 2, y - lift, z - (Math.cos(way) * long) / 2];
    const to: V3 = [x + (Math.sin(way) * long) / 2, y + lift, z + (Math.cos(way) * long) / 2];
    return bar(from, to, thick, colors[i % colors.length]);
  });

export function denParts(): Part[] {
  const TWIGS = [0x8a7356, 0x6f5a42, 0xa08a68];
  const mud = 0x6b5138;
  return [
    // A cartload of branches on top of a pole, soft inside.
    { kind: 'nest', role: 'plain', lod: 'near', geometry: merge([cyl(0.5, 0.72, 0.34, 0, -0.02, 0, 0x5f4c38, 9), ...heap(30, 0.72, 0.8, 0.02, 0.42, 0.95, 0.028, TWIGS), paint(new TorusGeometry(0.62, 0.12, 5, 11).rotateX(Math.PI / 2).translate(0, 0.38, 0), TWIGS[0]), ball(0.55, 0, 0.32, 0, 0xc9b27a, 1, 0.16, 1, 1)]) },
    { kind: 'nest', role: 'plain', lod: 'far', geometry: merge([cyl(0.5, 0.85, 0.46, 0, -0.02, 0, 0x7a6549, 7)]) },
    // Bare earth thrown out of a hole.
    { kind: 'burrow', role: 'plain', geometry: merge([blob(0.9, 0, -0.35, -0.15, 0.78, 0xa37a4c, 1), blob(0.62, 0.1, -0.42, 0.42, 0.92, 0xb98f5c, 1), ball(0.27, 0, 0.17, 0.32, 0x241a12, 1, 0.8, 0.55, 1)]) },
    { kind: 'lodge', role: 'plain', lod: 'near', geometry: merge([blob(1.9, 0, 0.05, 0, 0.62, mud, 1), ...heap(46, 2.05, 0.25, 0.05, 1.42, 1.9, 0.055, TWIGS), ...[0.6, 2.4, 4.4].map((a) => bar([Math.sin(a) * 1.4, 0.3, Math.cos(a) * 1.4], [Math.sin(a + 0.3) * 2.6, -0.1, Math.cos(a + 0.3) * 2.6], 0.07, 0xc9ab7c))]) },
    { kind: 'lodge', role: 'plain', lod: 'far', geometry: merge([blob(2.05, 0, 0.05, 0, 0.72, 0x7a6248, 1)]) },
    { kind: 'nest', role: 'snow', geometry: merge([ball(0.66, 0, 0.42, 0, 0xffffff, 1, 0.22, 1, 1)]) },
    { kind: 'lodge', role: 'snow', geometry: merge([blob(1.55, 0.05, 0.62, 0, 0.6, 0xffffff, 1)]) },
    // Two cones that meet at their tips: that is how a beaver fells a tree.
    { kind: 'gnawed', role: 'plain', geometry: merge([cyl(0.2, 0.19, 0.3, 0, -0.08, 0, 0x6f5038, 7), cone(0.2, 0.42, 0, 0.2, 0, 0xe2c08a, 7), ...[0, 1, 2, 3, 4, 5].map((i) => box(0.1, 0.03, 0.06, Math.sin(i * 1.1) * (0.3 + (i % 3) * 0.1), 0.05, Math.cos(i * 1.1) * (0.3 + (i % 2) * 0.12), 0xf0d6a2))]) },
  ];
}
