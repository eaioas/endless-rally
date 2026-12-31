import { BoxGeometry, CylinderGeometry, type BufferGeometry } from 'three';
import type { PropKind } from '../../world/props';
import type { Part, Role } from '../propShapes';
import { STROKES, ball, bar, blob, box, merge, paint, taper } from '../shapes';

export const RUST = 0x9a5a3a;
export const WOOD = 0x9a6b3f;
export const DARK = 0x3a2f28;
export const MOSS = 0x6f8a45;
export const INK = 0x1b2a2d;

export const part = (kind: PropKind, role: Role, parts: BufferGeometry[]): Part => ({ kind, role, geometry: merge(parts) });

/** Stands in until a find gets its real shape: one box, z = how far back its middle is. */
export const placeholder = (kind: PropKind, wide: number, high: number, deep: number, color: number, z = 0): Part => part(kind, 'plain', [paint(new BoxGeometry(wide, high, deep).translate(0, high / 2, z), color)]);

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
