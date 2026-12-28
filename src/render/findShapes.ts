import { CylinderGeometry, type BufferGeometry } from 'three';
import type { Part, Role } from './propShapes';
import { STROKES, ball, bar, blob, box, branch, cone, crown, cyl, lying, merge, paint, pole, taper } from './shapes';
import type { PropKind } from '../world/props';

const RUST = 0x9a5a3a;
const WOOD = 0x9a6b3f;
const DARK = 0x3a2f28;
const MOSS = 0x6f8a45;
const INK = 0x1b2a2d;

const part = (kind: PropKind, role: Role, parts: BufferGeometry[]): Part => ({ kind, role, geometry: merge(parts) });

/** Things worth leaving the road for. All of them face the road, +Z. */
export function findParts(): Part[] {
  const wheel = (x: number, y: number, z: number, r: number, color = 0x2a2c2c) => lying(r, 0.3, x, y, z, 'z', color, 10);
  return [
    // A bus that will not leave any more: no wheels in front, flowers on the roof.
    part('oldBus', 'plain', [
      box(8, 1.1, 2.3, 0, 1.1, 0, 0x7f9a86).rotateZ(-0.05),
      box(7.7, 0.95, 2.2, 0.05, 2.1, 0, 0x2a3638).rotateZ(-0.05),
      ...Array.from({ length: 8 }, (_, i) => box(0.16, 1, 2.32, -3.75 + i * 1.08, 2.12, 0, 0xd9d2bc).rotateZ(-0.05)),
      box(8, 0.3, 2.3, 0.1, 2.75, 0, 0x7f9a86).rotateZ(-0.05),
      box(8.04, 0.2, 2.34, 0, 1.55, 0, 0xd9d2bc).rotateZ(-0.05),
      ...[[-2.6, 0.9], [1.1, 0.7], [2.9, 1.2]].map(([x, y]) => box(1.1, 0.5, 2.33, x, y, 0, RUST).rotateZ(-0.05)),
      wheel(-2.5, 0.42, 1.0, 0.46),
      wheel(-2.5, 0.42, -1.0, 0.46),
      box(0.9, 0.3, 0.9, 2.6, 0.1, 0.7, 0x8d8a80),
    ]),
    part('oldBus', 'bush', [blob(0.9, -1.6, 3.2, 0, 0.6, 0xe8e8e8), blob(0.7, 0.6, 3.05, 0.4, 0.6, 0xf4f4f4), blob(1.1, 4.4, 0.6, 0.6, 0.8, 0xdddddd), blob(0.8, -4.3, 0.5, 0.9, 0.8, 0xe4e4e4)]),
    // Nine stones that stood here before the road.
    part('stones', 'stone', [
      ...Array.from({ length: 9 }, (_, i) => {
        const a = i * 0.698;
        const h = 2.3 + ((i * 37) % 10) * 0.09;
        return taper(-0.4, h, [0.62, 0.36, -0.36], [0.48, 0.28, -0.28], i % 2 ? 0xffffff : 0xdcdcdc).rotateZ(((i % 3) - 1) * 0.06).rotateY(a).translate(Math.sin(a) * 4.8, 0, Math.cos(a) * 4.8);
      }),
      ...[0, 3, 6].map((i) => {
        const a = (i + 0.5) * 0.698;
        return box(3.6, 0.5, 0.8, 0, 2.95, 0, 0xf0f0f0).rotateY(a).translate(Math.sin(a) * 4.6, 0, Math.cos(a) * 4.6);
      }),
      taper(0, 0.9, [1.3, 0.75, -0.75], [1.15, 0.65, -0.65], 0xffffff),
    ]),
    // A lighthouse without a sea.
    part('beacon', 'plain', [
      ...[0, 1, 2, 3, 4].map((i) => cyl(1.75 - i * 0.16, 1.59 - i * 0.16, 2, 0, -0.2 + i * 2, 0, i % 2 ? 0xf4f0e4 : 0x3f7fa6, 10)),
      cyl(1.6, 1.6, 0.18, 0, 9.8, 0, 0x3a4144, 10),
      ...Array.from({ length: 8 }, (_, i) => box(0.06, 0.7, 0.06, Math.sin(i * 0.785) * 1.5, 10.3, Math.cos(i * 0.785) * 1.5, 0x3a4144)),
      cone(1, 1, 0, 11.3, 0, 0x3f7fa6, 10),
      box(0.9, 1.7, 0.2, 0, 0.85, 1.68, 0x5b4636),
      bar([2.5, 0.2, 1.4], [2.5, 1.5, 1.4], 0.07, DARK),
      taper(0, 0.5, [0.5, 1.4, -1.1], [0.7, 1.6, -1.2], 0xc8402b).rotateY(0.7).translate(3.2, 0, 1.2),
    ]),
    part('beacon', 'window', [cyl(0.7, 0.7, 1.3, 0, 10, 0, 0xffffff, 10)]),
    // A little yellow crop duster that landed for a minute.
    part('biplane', 'plain', [
      taper(1.0, 2.0, [0.42, 2.4, -3.2], [0.36, 2.2, -3.2], 0xf0b83a),
      lying(0.5, 0.7, 0, 1.55, 2.55, 'z', 0x3a4144, 10),
      box(0.12, 2.5, 0.07, 0, 1.6, 2.98, WOOD, 0.5),
      ball(0.16, 0, 1.55, 3, 0xc8402b, 1, 1, 1.2, 0),
      box(9.2, 0.14, 1.5, 0, 2.95, 0.7, 0xf0b83a),
      box(7.6, 0.14, 1.35, 0, 1.15, 0.5, 0xf0b83a),
      ...[3, -3].flatMap((x) => [box(0.08, 1.75, 0.08, x, 2.05, 1.1, WOOD), box(0.08, 1.75, 0.08, x, 2.05, 0.2, WOOD), box(1.3, 0.16, 1.54, x * 1.25, 2.95, 0.7, 0xc8402b)]),
      ...[0.35, -0.35].map((x) => box(0.07, 0.95, 0.07, x, 2.45, 0.8, WOOD)),
      box(2.8, 0.1, 0.9, 0, 1.85, -3, 0xf0b83a),
      box(0.1, 1.2, 0.95, 0, 2.4, -3.1, 0xc8402b),
      ...[0.75, -0.75].flatMap((x) => [lying(0.38, 0.18, x, 0.38, 1.4, 'x', 0x24282a, 10), bar([x, 0.4, 1.4], [x * 0.5, 1.15, 1.2], 0.05, 0x3a4144)]),
      box(0.5, 0.4, 0.06, 0, 2.2, 1.0, 0x8fc6d8),
    ]),
    // A house in the crown of an old oak.
    part('treeHouse', 'plain', [
      pole(0.75, 0.5, 6, 0x6a5443, 8),
      branch(3, 3.2, 0.6, 0.9, 0x6a5443, 0.24),
      branch(3, 3.4, 3.4, 0.85, 0x6a5443, 0.24),
      branch(2.8, 4.2, 5, 0.6, 0x6a5443, 0.2),
      box(4, 0.2, 3.6, 0, 4, 0.5, WOOD),
      box(2.6, 1.9, 2.2, 0.2, 5.05, 0.2, 0xb98a55),
      box(0.8, 1.3, 0.1, -0.3, 4.75, 1.32, DARK),
      box(0.6, 0.6, 0.1, 0.9, 5.2, 1.32, 0xffd98a),
      box(3.2, 0.14, 1.7, 0.2, 6.45, 0.95, 0xa8452f, 0).rotateX(0.0),
      box(3.2, 0.14, 1.7, 0.2, 6.2, -0.6, 0x8a3626),
      ...[1.95, -1.95].flatMap((x) => [box(0.07, 0.8, 3.5, x, 4.75, 0.5, 0xc69a62)]),
      box(4, 0.08, 0.08, 0, 5.1, 2.25, 0xc69a62),
      ...[-1.6, -0.8, 0.8, 1.6].map((x) => box(0.07, 1, 0.07, x, 4.6, 2.25, 0xc69a62)),
      ...[-0.45, 0.45].map((x) => box(0.08, 4.4, 0.08, x - 1.1, 2.1, 2.55, WOOD).rotateX(-0.06)),
      ...Array.from({ length: 8 }, (_, i) => box(0.95, 0.07, 0.07, -1.1, 0.5 + i * 0.5, 2.55 - i * 0.03, WOOD)),
      // A swing.
      ...[2.7, 3.3].map((x) => box(0.04, 3.2, 0.04, x, 2.4, -0.4, 0xd9d2bc)),
      box(0.9, 0.08, 0.34, 3, 0.8, -0.4, 0xc8402b),
    ]),
    part('treeHouse', 'leaf', [crown(7.5, [blob(2.2, -1.9, 7.4, -0.6, 0.8, 0xdedede), blob(2.4, 1.7, 7.9, -0.9, 0.8, 0xeeeeee), blob(2.1, 0, 9.0, -0.4, 0.85, 0xffffff), blob(1.7, 3.1, 6.2, -0.6, 0.8, 0xd2d2d2), blob(1.6, -3, 6, 0, 0.8, 0xd6d6d6)])]),
    // Somebody plays here at night.
    part('piano', 'plain', [
      ...[[-1.1, 0.9], [1.1, 0.9], [0.1, -1.4]].map(([x, z]) => cyl(0.09, 0.13, 0.95, x, 0, z, INK, 6)),
      box(2.7, 0.42, 1.1, 0, 1.12, 0.55, INK),
      box(1.9, 0.42, 1.5, -0.4, 1.12, -0.6, INK),
      cyl(0.95, 0.95, 0.42, 0.1, 0.91, -0.9, INK, 12),
      box(2.4, 0.08, 0.4, 0, 1.2, 1.22, 0xf4f6f0),
      ...Array.from({ length: 9 }, (_, i) => box(0.1, 0.06, 0.24, -1.05 + i * 0.26, 1.27, 1.14, INK)),
      box(2.5, 0.08, 2.3, -0.65, 2.0, -0.4, 0x2b3a3e, 0.85),
      box(0.06, 1.1, 0.06, 0.7, 1.8, 0.2, INK, 0.25),
      box(1.1, 0.1, 0.45, 0, 0.62, 2.1, 0xc8402b),
      ...[0.45, -0.45].flatMap((x) => [box(0.07, 0.6, 0.07, x, 0.3, 2.25, INK), box(0.07, 0.6, 0.07, x, 0.3, 1.95, INK)]),
      ...[0.9, 0.7].map((x, i) => cyl(0.05, 0.05, 0.2 + i * 0.1, x, 1.33, 0.75, 0xf4efe0, 6)),
    ]),
    part('piano', 'window', [ball(0.07, 0.9, 1.64, 0.75, 0xffffff, 1, 1.6, 1, 0), ball(0.07, 0.7, 1.74, 0.75, 0xffffff, 1, 1.6, 1, 0)]),
    // A giant asleep on his back under a blanket of moss: nose and feet stick up, hands lie on the belly.
    part('giant', 'plain', [
      ball(1.55, -4.1, 1.05, 0, 0xb9b2a4, 1.05, 0.95, 0.95, 1),
      cone(0.42, 1.15, -4.0, 2.15, 0, 0xc4bdae, 5),
      ...[0.62, -0.62].flatMap((z) => [box(0.34, 0.14, 0.62, -4.55, 2.28, z, 0x4a443c), ball(0.36, -4.2, 1.2, z * 2.4, 0xa79f90, 0.7, 1.2, 0.6, 0)]),
      box(0.3, 0.2, 1.0, -3.15, 2.12, 0, 0x8a4f42),
      box(0.36, 0.3, 1.7, -5.0, 2.12, 0, 0x7d8f58),
      ball(0.62, -2.7, 1.3, 0, 0xb3ab9c, 1, 0.9, 1.3, 0),
      // Arms and hands over the blanket.
      ...[1.75, -1.75].flatMap((z) => [bar([-1.9, 1.3, z], [0.1, 1.75, z], 0.42, 0xb9b2a4), bar([0.1, 1.75, z], [0.5, 2.75, z * 0.3], 0.36, 0xc4bdae)]),
      ball(0.6, 0.5, 2.95, 0, 0xc4bdae, 0.9, 0.55, 1.4, 0),
      // Feet with toes.
      ...[0.75, -0.75].flatMap((z) => [ball(0.8, 4.6, 1.15, z, 0xb9b2a4, 0.62, 1.5, 0.8, 1), ...[-0.42, -0.14, 0.14, 0.42].map((t) => ball(0.2, 4.5, 2.3 - Math.abs(t) * 0.5, z + t, 0xc4bdae, 1, 1, 1, 0))]),
    ]),
    part('giant', 'bush', [blob(2.1, 0.3, 0.5, 0, 0.95, 0xf4f4f4), blob(1.5, 2.6, 0.4, 0, 0.9, 0xe6e6e6), blob(1.1, -1.7, 0.6, 0.2, 0.9, 0xffffff), blob(0.8, -5.4, 1.3, 0.3, 0.9, 0xdadada), blob(0.7, -5.3, 1.2, -0.7, 0.9, 0xe2e2e2)]),
    // A door that leads nowhere. Or does it?
    part('door', 'plain', [
      ...[0.75, -0.75].map((x) => box(0.24, 2.9, 0.3, x, 1.4, 0, 0xf1ede2)),
      box(1.74, 0.26, 0.34, 0, 2.95, 0, 0xf1ede2),
      box(1.26, 2.6, 0.09, 0.36, 1.45, 0.42, 0xc8402b).rotateY(0.0),
      ...[0.85, 2.05].map((y) => box(0.8, 0.8, 0.12, 0.36, y, 0.42, 0xa93322)),
      ball(0.09, -0.12, 1.4, 0.52, 0xf7c92b, 1, 1, 1, 1),
      box(1.7, 0.18, 1, 0, 0.09, 0.5, 0x8d8a80),
      box(1.2, 0.05, 0.6, 0, 0.21, 0.75, 0x6f8a45),
      ...[-1.6, 1.6].flatMap((x) => [cyl(0.24, 0.3, 0.45, x, 0, 0.5, 0xb8653c, 8), ball(0.36, x, 0.75, 0.5, MOSS, 1, 1, 1, 1)]),
    ]),
    // An engine that ran out of rails.
    part('oldTrain', 'plain', [
      ...[-1.7, -0.2, 1.3].flatMap((x) => [0.8, -0.8].map((z) => lying(0.7, 0.14, x, 0.62, z, 'z', 0x7a4a34, 12))),
      box(8.2, 0.24, 1.9, 0, 1.4, 0, RUST),
      lying(0.86, 5.2, 1.3, 2.4, 0, 'x', 0x5c4a40, 12),
      ...[-0.4, 1.2, 2.8].map((x) => lying(0.89, 0.12, x, 2.4, 0, 'x', RUST, 12)),
      cyl(0.24, 0.36, 1, 3, 3.1, 0, 0x5c4a40, 8),
      cyl(0.32, 0.3, 0.5, 1.4, 3.15, 0, RUST, 8),
      box(2, 2, 2.2, -2.7, 2.5, 0, 0x6a5044),
      box(2.6, 0.16, 2.6, -2.7, 3.62, 0, RUST, 0.04),
      box(0.8, 0.7, 2.24, -2.7, 2.85, 0, 0x2a2320),
      ...[-4.4, 0, 4.4].map((x) => box(0.24, 0.14, 2.6, x, 0.02, 0, WOOD)),
    ]),
    part('oldTrain', 'bush', [blob(0.9, 3.6, 0.6, 1.2, 0.8, 0xe8e8e8), blob(0.8, -3.8, 0.5, -1.2, 0.8, 0xffffff), blob(0.55, 3, 4.3, 0, 0.8, 0xf4f4f4), blob(0.6, -1.2, 3.5, 0, 0.5, 0xeeeeee)]),
    // A chair for somebody very tall.
    part('chair', 'plain', [
      ...[[1.6, 1.6], [-1.6, 1.6]].map(([x, z]) => box(0.42, 3.4, 0.42, x, 1.7, z, 0xc69a62)),
      ...[[1.6, -1.6], [-1.6, -1.6]].map(([x, z]) => box(0.42, 7.6, 0.42, x, 3.8, z, 0xc69a62)),
      box(4, 0.4, 4, 0, 3.5, 0, 0xd9ae74),
      ...[4.9, 6, 7.1].map((y, i) => box(3.3, 0.6, 0.26, 0, y, -1.6, i === 1 ? 0xc8402b : 0xd9ae74)),
      ...[1.6, -1.6].map((x) => box(0.22, 0.22, 3.2, x, 1.5, 0, 0xb98a55)),
      box(3.2, 0.34, 3.2, 0, 3.86, 0.1, 0xc8402b),
      // Someone small left a ladder.
      ...[0.4, -0.4].map((x) => box(0.08, 4.2, 0.08, x + 0.4, 2, 2.4, WOOD)),
      ...Array.from({ length: 7 }, (_, i) => box(0.85, 0.07, 0.07, 0.4, 0.45 + i * 0.52, 2.4, WOOD)),
    ]),
  ];
}

/** Letters are not needed: a question mark on a post says it all. */
export function findSign(): BufferGeometry {
  const strokes = [0, 2, 3].map((n) => STROKES[n]);
  const k = 0.32;
  return merge([
    box(0.12, 2.2, 0.12, 0, 0.8, -0.03, WOOD),
    box(1.05, 1.15, 0.08, 0, 2, 0, 0xf0b7d4),
    box(1.17, 0.1, 0.1, 0, 2.6, 0, WOOD),
    ...strokes.map(([x, y, wide]) => box((wide ? 0.98 : 0.24) * k, (wide ? 0.24 : 0.98) * k, 0.03, x * k, 2.1 + y * k, 0.05, INK)),
    box(0.24 * k, 0.5 * k, 0.03, 0, 1.98, 0.05, INK),
    box(0.26 * k, 0.26 * k, 0.03, 0, 1.68, 0.05, INK),
  ]);
}

/** A rock with a tunnel in it. The track comes out along +Z at y = 0.4, the hill lies behind. */
export function tunnelParts(): Part[] {
  const BRICK = 0x8f8578;
  const PALE = 0xb3a898;
  const BLACK = 0x0c1012;
  const arch: BufferGeometry[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    arch.push(box(0.95, 0.8, 1.1, 0, 0, 0, i % 2 ? PALE : 0xc6bcac).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * 2.75, 3.4 + Math.sin(a) * 2.5, 0.1));
  }
  return [
    part('tunnel', 'plain', [
      box(3.4, 8, 0.9, 4.2, 2.6, -0.5, BRICK),
      box(3.4, 8, 0.9, -4.2, 2.6, -0.5, BRICK),
      box(5.2, 1.4, 0.9, 0, 6.6, -0.5, BRICK),
      box(12.4, 0.5, 1.3, 0, 7.4, -0.4, PALE),
      ...arch,
      ...[1, -1].map((s) => box(0.9, 4.6, 1.1, s * 2.85, 1.2, 0.1, PALE)),
      // The dark inside.
      box(0.5, 7, 6, 2.6, 2.6, -3.6, BLACK),
      box(0.5, 7, 6, -2.6, 2.6, -3.6, BLACK),
      box(5.4, 0.5, 6, 0, 6.2, -3.6, BLACK),
      box(5.4, 7, 0.3, 0, 2.6, -6.4, BLACK),
      ...[1, -1].map((s) => taper(-1.2, 2.4, [0.5, 0.4, -0.4], [0.4, 0.4, -0.4], BRICK).scale(1, 1, 1).translate(s * 6.2, 0, 0.4)),
    ]),
    part('tunnel', 'stone', [
      blob(5.2, 8, 1.4, -5.4, 1.0, 0xe6e6e6),
      blob(5.2, -8, 1.4, -5.4, 1.0, 0xdadada),
      blob(6.8, 0, 5.6, -10.5, 0.75, 0xf4f4f4),
      blob(7.4, 3.6, 1, -14, 0.9, 0xe2e2e2),
      blob(7.4, -3.6, 0.6, -14, 0.9, 0xeeeeee),
      blob(4, 0.6, 8.2, -6, 0.6, 0xffffff),
    ]),
    part('tunnel', 'bush', [blob(1.1, 4.4, 8.3, -3.4, 0.8, 0xf0f0f0), blob(0.9, -3.8, 8.4, -3, 0.8, 0xffffff), blob(1.2, 8.2, 5.8, -5, 0.8, 0xe4e4e4), blob(1, -8, 6, -6, 0.8, 0xeaeaea)]),
  ];
}

/** Lamps and little flags on a rope across the road, for a holiday. Half the span as the arches of the slides. */
export function festoonParts(): Part[] {
  const HALF = 6;
  const sag = (x: number) => 5.2 - 0.9 * (1 - (x / HALF) ** 2);
  const COLORS = [0xd8382b, 0xf7c92b, 0x3f7fa6, 0x4d8f5f, 0xe07ab0];
  const rope: BufferGeometry[] = [];
  const flags: BufferGeometry[] = [];
  const bulbs: BufferGeometry[] = [];
  for (let i = 0; i < 20; i++) {
    const x = -HALF + (i + 0.5) * 0.6;
    rope.push(bar([x - 0.3, sag(x - 0.3), 0], [x + 0.3, sag(x + 0.3), 0], 0.02, INK));
    if (i % 2) flags.push(paint(new CylinderGeometry(0.02, 0.24, 0.5, 3).scale(1, 1, 0.2).rotateZ(Math.PI).translate(x, sag(x) - 0.3, 0), COLORS[(i >> 1) % 5]));
    else bulbs.push(ball(0.13, x, sag(x) - 0.16, 0, [0xffd98a, 0xff8a5a, 0x9fe0ff, 0xfff1bd][(i >> 1) % 4], 1, 1.2, 1, 0));
  }
  return [
    part('festoon', 'plain', [...[HALF, -HALF].flatMap((x) => [box(0.16, 6.6, 0.16, x, 2.2, 0, 0xf1ede2), ball(0.2, x, 5.6, 0, 0xf7c92b, 1, 1, 1, 0), ...[1, 2.4, 3.8].map((y) => box(0.18, 0.5, 0.18, x, y, 0, 0xd8382b))]), ...rope, ...flags]),
    part('festoon', 'garland', bulbs),
  ];
}
