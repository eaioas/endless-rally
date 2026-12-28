import { BoxGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, SphereGeometry, type BufferGeometry } from 'three';
import type { Part } from './propShapes';
import { settlementParts } from './settlementShapes';
import { beads, blob, block, box, branch, crown, merge, paint, pole, taper } from './shapes';

/** The first village: houses, church, farm things and yards. Parts with these roles are painted grey here and get their colour from the house, see PropField.dress(). */
export const PLASTER = 0xffffff;
export const FRAME = 0xf6f1e4;
export const BRICK = 0x9b5a45;
export const STONE = 0x8c857a;
export const PLANK = 0x8a6a45;

/** Two slopes with the ridge along Z. */
export const gable = (y0: number, y1: number, w: number, l: number, color: number, z = 0) =>
  block(
    [[w, y0, z + l], [-w, y0, z + l], [-w, y0, z - l], [w, y0, z - l]],
    [[0.05, y1, z + l], [-0.05, y1, z + l], [-0.05, y1, z - l], [0.05, y1, z - l]],
    color,
  );
/** The two slopes as thin slabs, so the gable below stays visible. thick = thickness, over = how far they hang over. */
export const slopes = (y0: number, y1: number, w: number, l: number, thick: number, color: number, lift = 0): BufferGeometry[] =>
  [1, -1].map((s) =>
    block(
      [[s * w, y0 + lift, s * l], [0, y1 + lift, s * l], [0, y1 + lift, -s * l], [s * w, y0 + lift, -s * l]],
      [[s * w, y0 + thick + lift, s * l], [0, y1 + thick + lift, s * l], [0, y1 + thick + lift, -s * l], [s * w, y0 + thick + lift, -s * l]],
      color,
    ),
  );
/** The same roof covered with rows of boards: the lower edge of every row stands off and throws a line of shade. */
export function roofing(y0: number, y1: number, w: number, l: number, thick: number): BufferGeometry[] {
  const rows = Math.max(3, Math.round(Math.hypot(w, y1 - y0) / 0.52));
  const tones = [0xffffff, 0xe2e2e2, 0xf1f1f1, 0xd9d9d9];
  const out: BufferGeometry[] = [box(0.34, 0.12, l * 2 + 0.06, 0, y1 + thick + 0.03, 0, 0xd2d2d2)];
  for (const s of [1, -1]) {
    for (let i = 0; i < rows; i++) {
      const [a, b] = [i / rows, (i + 1) / rows];
      const at = (t: number, z: number, up: number): [number, number, number] => [s * w * (1 - t), y0 + (y1 - y0) * t + up, z];
      out.push(
        block(
          [at(a, s * l, 0), at(b, s * l, 0), at(b, -s * l, 0), at(a, -s * l, 0)],
          [at(a, s * l, thick + 0.09), at(b, s * l, thick), at(b, -s * l, thick), at(a, -s * l, thick + 0.09)],
          tones[(i * 3 + (s > 0 ? 0 : 1)) % 4],
        ),
      );
    }
  }
  return out;
}
/** Pale boards along the edges of a gable, under the roof. */
export const barge = (y0: number, y1: number, w: number, l: number): BufferGeometry[] =>
  [1, -1].flatMap((end) => [1, -1].map((s) => {
    const z = end * (l + 0.02);
    const [near, far] = s * end > 0 ? [z + 0.05, z - 0.05] : [z - 0.05, z + 0.05];
    return block(
      [[s * w, y0 - 0.2, near], [0, y1 - 0.2, near], [0, y1 - 0.2, far], [s * w, y0 - 0.2, far]],
      [[s * w, y0 + 0.08, near], [0, y1 + 0.08, near], [0, y1 + 0.08, far], [s * w, y0 + 0.08, far]],
      FRAME,
    );
  }));
/** Window with a pale carved frame and bars; the pane is a separate glowing part. */
export const frame = (x: number, y: number, z: number, side: boolean): BufferGeometry[] =>
  side
    ? [box(0.1, 1.2, 1.12, x, y, z, FRAME), box(0.16, 0.16, 1.4, x, y + 0.66, z, FRAME), box(0.2, 0.1, 1.3, x, y - 0.62, z, FRAME), box(0.15, 0.84, 0.06, x, y, z, FRAME), box(0.15, 0.06, 0.78, x, y + 0.13, z, FRAME)]
    : [box(1.12, 1.2, 0.1, x, y, z, FRAME), box(1.4, 0.16, 0.16, x, y + 0.66, z, FRAME), box(1.3, 0.1, 0.2, x, y - 0.62, z, FRAME), box(0.06, 0.84, 0.15, x, y, z, FRAME), box(0.78, 0.06, 0.15, x, y + 0.13, z, FRAME)];
/** Boards on the four corners of a plastered house. */
export const corners = (w: number, l: number, y: number, h: number): BufferGeometry[] => [[w, l], [-w, l], [w, -l], [-w, -l]].map(([x, z]) => box(0.24, h, 0.24, x, y + h / 2, z, FRAME));
export const shutters = (x: number, y: number, z: number, side: boolean): BufferGeometry[] =>
  [-0.78, 0.78].map((d) => (side ? box(0.08, 1.1, 0.4, x, y, z + d, 0xffffff) : box(0.4, 1.1, 0.08, x + d, y, z, 0xffffff)));
export const pane = (x: number, y: number, z: number, side: boolean): BufferGeometry => (side ? box(0.12, 0.84, 0.78, x, y, z, 0xffffff) : box(0.78, 0.84, 0.12, x, y, z, 0xffffff));
/** Coloured lamps under the eaves for the winter holidays. */
const LAMPS = [0xff4b3a, 0xffd23e, 0x4fd06a, 0x4aa8ff];
export const lights = (points: [number, number, number][]) => merge(points.map(([x, y, z], i) => paint(new IcosahedronGeometry(0.09, 0).translate(x, y, z), LAMPS[i % 4])));

function izba(): Part[] {
  const [w, l] = [2.7, 3.5];
  const logs: BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const y = 0.45 + i * 0.36;
    const tone = [0xffffff, 0xe2e2e2, 0xf2f2f2][i % 3];
    logs.push(paint(new CylinderGeometry(0.2, 0.2, l * 2 + 0.7, 6).rotateX(Math.PI / 2).translate(w, y, 0), tone));
    logs.push(paint(new CylinderGeometry(0.2, 0.2, l * 2 + 0.7, 6).rotateX(Math.PI / 2).translate(-w, y, 0), tone));
    logs.push(paint(new CylinderGeometry(0.2, 0.2, w * 2 + 0.7, 6).rotateZ(Math.PI / 2).translate(0, y + 0.18, l), tone));
    logs.push(paint(new CylinderGeometry(0.2, 0.2, w * 2 + 0.7, 6).rotateZ(Math.PI / 2).translate(0, y + 0.18, -l), tone));
  }
  const front: [number, number, number][] = [[-1.35, 1.7, l + 0.2], [1.35, 1.7, l + 0.2]];
  const flank: [number, number, number][] = [[w + 0.2, 1.7, -1.5], [w + 0.2, 1.7, 1.5], [-w - 0.2, 1.7, -1.5], [-w - 0.2, 1.7, 1.5]];
  return [
    { kind: 'izba', role: 'log', geometry: merge([box(w * 2 - 0.1, 2.7, l * 2 - 0.1, 0, 1.6, 0, 0xbdbdbd), ...logs, gable(2.9, 5.1, w + 0.02, l - 0.06, 0xd8d8d8)]) },
    {
      kind: 'izba',
      role: 'plain',
      geometry: merge([
        box(w * 2 + 0.3, 2.0, l * 2 + 0.3, 0, -0.7, 0, STONE),
        box(0.62, 1.7, 0.62, 0.7, 4.9, -1.2, BRICK),
        ...front.flatMap(([x, y, z]) => frame(x, y, z, false)),
        ...flank.flatMap(([x, y, z]) => frame(x, y, z, true)),
        // Carved boards along the edge of the gable, and an attic window.
        box(3.7, 0.2, 0.1, 1.5, 4.0, l + 0.42, FRAME, -0.72),
        box(3.7, 0.2, 0.1, -1.5, 4.0, l + 0.42, FRAME, 0.72),
        box(0.8, 0.8, 0.12, 0, 3.7, l + 0.02, FRAME),
        // Porch at the side.
        box(1.7, 0.3, 1.9, -w - 1, 0.1, l - 1.2, PLANK),
        box(0.1, 1.9, 0.95, -w - 0.22, 1.25, l - 1.2, 0x5d4a38),
        box(0.12, 2.1, 0.12, -w - 1.7, 1.2, l - 0.4, FRAME),
        box(0.12, 2.1, 0.12, -w - 1.7, 1.2, l - 2, FRAME),
      ]),
    },
    { kind: 'izba', role: 'trim', geometry: merge([...front.flatMap(([x, y, z]) => shutters(x, y, z, false)), ...flank.flatMap(([x, y, z]) => shutters(x, y, z, true))]) },
    { kind: 'izba', role: 'roof', geometry: merge([...roofing(2.55, 5.3, w + 0.65, l + 0.5, 0.14), taper(2.35, 2.55, [1, l - 0.1, l - 2.3], [0.9, l - 0.2, l - 2.2], 0xe8e8e8).translate(-w - 0.9, 0, 0)]) },
    { kind: 'izba', role: 'window', geometry: merge([...front.map(([x, y, z]) => pane(x, y, z, false)), ...flank.map(([x, y, z]) => pane(x, y, z, true)), box(0.5, 0.5, 0.14, 0, 3.7, l + 0.03, 0xffffff)]) },
    { kind: 'izba', role: 'snow', geometry: merge([...slopes(2.5, 5.36, w + 0.8, l + 0.62, 0.3, 0xffffff, 0.12), box(0.8, 0.22, 0.8, 0.7, 5.82, -1.2, 0xffffff), taper(2.52, 2.75, [1.15, l, l - 2.4], [0.95, l - 0.15, l - 2.25], 0xffffff).translate(-w - 0.9, 0, 0)]) },
    { kind: 'izba', role: 'garland', geometry: lights(Array.from({ length: 11 }, (_, i) => [(i - 5) * 0.62, 5.12 - Math.abs(i - 5) * 0.52, l + 0.56])) },
  ];
}

function plastered(): Part[] {
  const [w, l] = [3, 4];
  const side: [number, number, number][] = [-2.2, 0.2, 2.6].flatMap((z) => [[w, 1.9, z], [-w, 1.9, z]] as [number, number, number][]);
  const front: [number, number, number][] = [[1.9, 1.9, l], [-2.1, 1.9, l]];
  return [
    { kind: 'house', role: 'wall', geometry: merge([box(w * 2, 2.9, l * 2, 0, 1.7, 0, PLASTER), gable(3.1, 5.45, w, l, PLASTER)]) },
    {
      kind: 'house',
      role: 'plain',
      geometry: merge([
        box(6.2, 2.2, 8.2, 0, -0.7, 0, STONE),
        ...barge(2.95, 5.6, w + 0.6, l + 0.5),
        ...corners(w, l, 0.35, 2.8),
        box(0.7, 1.7, 0.7, 1.3, 5.2, -1.8, BRICK),
        box(1.1, 2, 0.1, -0.2, 1.2, 4.02, 0x5d7f86),
        box(0.12, 2, 0.12, 0.65, 1.3, 5.2, FRAME),
        box(0.12, 2, 0.12, -1.05, 1.3, 5.2, FRAME),
        box(1.9, 0.2, 1.5, -0.2, 0.15, 4.7, STONE),
        ...side.flatMap(([x, y, z]) => frame(x, y, z, true)),
        ...front.flatMap(([x, y, z]) => frame(x, y, z, false)),
        paint(new CylinderGeometry(0.52, 0.52, 0.1, 10).rotateX(Math.PI / 2).translate(0, 4.1, l), FRAME),
      ]),
    },
    { kind: 'house', role: 'roof', geometry: merge([...roofing(2.95, 5.6, w + 0.6, l + 0.5, 0.16), box(2, 0.14, 1.6, -0.2, 2.45, 4.6, 0xf0f0f0)]) },
    { kind: 'house', role: 'trim', geometry: merge(front.flatMap(([x, y, z]) => shutters(x, y, z + 0.02, false))) },
    { kind: 'house', role: 'window', geometry: merge([...side.map(([x, y, z]) => pane(x, y, z, true)), ...front.map(([x, y, z]) => pane(x, y, z, false)), paint(new CylinderGeometry(0.36, 0.36, 0.14, 10).rotateX(Math.PI / 2).translate(0, 4.1, l), 0xffffff)]) },
    { kind: 'house', role: 'snow', geometry: merge([...slopes(2.9, 5.66, w + 0.76, l + 0.62, 0.32, 0xffffff, 0.12), box(2.2, 0.26, 1.8, -0.2, 2.64, 4.6, 0xffffff), box(0.9, 0.22, 0.9, 1.3, 6.12, -1.8, 0xffffff)]) },
    { kind: 'house', role: 'garland', geometry: lights(Array.from({ length: 13 }, (_, i) => [(i - 6) * 0.58, 5.42 - Math.abs(i - 6) * 0.45, l + 0.56])) },
  ];
}

/** Two floors of brick with a wooden attic and a glazed veranda. */
function cottage(): Part[] {
  const [w, l] = [3.3, 3.2];
  const low: [number, number, number][] = [[-1.8, 1.6, l], [w, 1.6, -1.4], [w, 1.6, 1.4], [-w, 1.6, -1.4], [-w, 1.6, 1.4]];
  const high: [number, number, number][] = [[-1.5, 4.3, l], [1.5, 4.3, l], [w, 4.3, 0], [-w, 4.3, 0]];
  const isSide = ([x]: [number, number, number]) => Math.abs(x) === w;
  return [
    { kind: 'cottage', role: 'plain', geometry: merge([box(6.8, 2.2, 6.6, 0, -0.75, 0, STONE), ...barge(5.4, 7.5, w + 0.6, l + 0.55), box(w * 2, 2.9, l * 2, 0, 1.6, 0, 0xb5694d), box(w * 2 + 0.16, 0.2, l * 2 + 0.16, 0, 3.05, 0, FRAME), box(0.7, 1.9, 0.7, -1.4, 7, -1.2, BRICK), ...[...low, ...high].flatMap((p) => frame(...p, isSide(p))), box(2.7, 0.3, 2, 1.5, 0.2, l + 1, PLANK), ...[0.2, 1.5, 2.8].map((x) => box(0.12, 2, 0.12, x, 1.3, l + 1.95, FRAME)), box(2.7, 0.14, 0.12, 1.5, 0.95, l + 1.95, FRAME), box(1, 1.95, 0.1, 1.5, 1.25, l + 0.03, 0x5b4636)]) },
    { kind: 'cottage', role: 'wall', geometry: merge([box(w * 2 - 0.1, 2.5, l * 2 - 0.1, 0, 4.35, 0, PLASTER), gable(5.55, 7.3, w - 0.05, l - 0.05, PLASTER)]) },
    { kind: 'cottage', role: 'roof', geometry: merge([...roofing(5.4, 7.5, w + 0.6, l + 0.55, 0.16), box(3.1, 0.14, 2.3, 1.5, 2.45, l + 1.05, 0xf0f0f0)]) },
    { kind: 'cottage', role: 'window', geometry: merge([...low, ...high].map((p) => pane(...p, isSide(p)))) },
    { kind: 'cottage', role: 'snow', geometry: merge([...slopes(5.35, 7.56, w + 0.76, l + 0.67, 0.32, 0xffffff, 0.12), box(3.3, 0.26, 2.5, 1.5, 2.64, l + 1.05, 0xffffff), box(0.9, 0.22, 0.9, -1.4, 8.02, -1.2, 0xffffff)]) },
    { kind: 'cottage', role: 'garland', geometry: lights([...Array.from({ length: 13 }, (_, i) => [(i - 6) * 0.62, 7.3 - Math.abs(i - 6) * 0.34, l + 0.6] as [number, number, number]), ...Array.from({ length: 6 }, (_, i) => [0.1 + i * 0.56, 2.3, l + 2.25] as [number, number, number])]) },
  ];
}

function church(): Part[] {
  const dome = (x: number, y: number, z: number, r: number) => [
    paint(new CylinderGeometry(r * 0.62, r * 0.66, r * 1.5, 8).translate(x, y - r * 1.2, z), 0xf4f0e4),
    paint(new SphereGeometry(r, 9, 6).scale(1, 1.05, 1).translate(x, y, z), 0xe2ab2f),
    paint(new ConeGeometry(r * 0.55, r * 1.3, 8).translate(x, y + r * 1.35, z), 0xe2ab2f),
    box(0.08, 1.1, 0.08, x, y + r * 2.4, z, 0xf0c04a),
    box(0.5, 0.08, 0.08, x, y + r * 2.5, z, 0xf0c04a),
  ];
  const arched = (x: number, y: number, z: number, side: boolean) => [side ? box(0.1, 1.9, 0.9, x, y, z, 0xdad3c2) : box(0.9, 1.9, 0.1, x, y, z, 0xdad3c2)];
  return [
    { kind: 'church', role: 'plain', geometry: merge([box(7.4, 2.2, 13.4, 0, -0.7, -1, STONE), box(7, 6, 7, 0, 3.2, -3.5, 0xf4f0e4), box(5, 4.2, 4, 0, 2.3, 1.8, 0xf4f0e4), box(3.6, 9, 3.6, 0, 4.7, 4.4, 0xf4f0e4), box(7.3, 0.3, 7.3, 0, 6.2, -3.5, 0xe4ddcb), box(3.9, 0.3, 3.9, 0, 9.2, 4.4, 0xe4ddcb), box(1.5, 2.6, 0.12, 0, 1.6, 6.23, 0x6b4a38), ...[-3.5].flatMap((z) => [arched(3.52, 3.4, z - 1.7, true), arched(3.52, 3.4, z + 1.7, true), arched(-3.52, 3.4, z - 1.7, true), arched(-3.52, 3.4, z + 1.7, true)]).flat(), ...dome(0, 10.2, -3.5, 1.7), ...dome(0, 12.2, 4.4, 0.95)]) },
    { kind: 'church', role: 'roof', geometry: merge([taper(6.3, 8, [3.8, 0.3, -7.3], [1.2, -2.3, -4.7], 0xffffff), taper(4.4, 5.6, [2.7, 3.9, -0.2], [0.1, 3.8, -0.1], 0xffffff), taper(9.3, 11, [2.05, 6.45, 2.35], [0.6, 5, 3.8], 0xffffff)]) },
    { kind: 'church', role: 'window', geometry: merge([pane(3.54, 3.4, -5.2, true), pane(3.54, 3.4, -1.8, true), pane(-3.54, 3.4, -5.2, true), pane(-3.54, 3.4, -1.8, true), box(0.8, 1.3, 0.1, 0, 7.6, 6.22, 0xffffff)]) },
    { kind: 'church', role: 'snow', geometry: merge([taper(6.42, 8.2, [3.95, 0.45, -7.45], [1.25, -2.25, -4.75], 0xffffff), taper(4.5, 5.8, [2.85, 4, -0.3], [0.15, 3.9, -0.2], 0xffffff), taper(9.42, 11.15, [2.2, 6.6, 2.2], [0.62, 5.02, 3.78], 0xffffff)]) },
  ];
}

function farm(): Part[] {
  const slab = (lift: number, over: number, color: number, color2: number) => [taper(3.6 + lift, 5.4 + lift, [3.75 + over, 5 + over, -5 - over], [2.4, 4.9 + over, -4.9 - over], color), taper(5.4 + lift, 6.4 + lift, [2.4, 4.9 + over, -4.9 - over], [0.1, 4.8 + over, -4.8 - over], color2)];
  return [
    { kind: 'barn', role: 'plain', geometry: merge([box(7, 2.2, 9.4, 0, -0.7, 0, 0x857d70), box(6.8, 3.4, 9.2, 0, 1.9, 0, 0x9c4a35), ...slab(0, 0, 0x5b5450, 0x655d58), box(2.6, 2.7, 0.1, 0, 1.6, 4.65, 0x7a3626), box(2.8, 0.14, 0.14, 0, 3.0, 4.68, 0xefe6d2), box(0.14, 3.5, 0.12, 0, 1.6, 4.72, 0xefe6d2, 0.74), box(0.14, 3.5, 0.12, 0, 1.6, 4.72, 0xefe6d2, -0.74), box(1.1, 0.9, 0.1, 0, 4.4, 4.98, 0x3a3230)]) },
    { kind: 'barn', role: 'snow', geometry: merge(slab(0.16, 0.12, 0xffffff, 0xffffff)) },
    { kind: 'mill', role: 'plain', geometry: merge([paint(new CylinderGeometry(1.7, 2.5, 7.4, 8).translate(0, 3, 0), 0xe6dcc6), paint(new ConeGeometry(2.0, 1.8, 8).translate(0, 7.6, 0), 0x6b4a38), box(0.9, 1.9, 0.2, 0, 1, 2.3, 0x5b4232), box(0.36, 0.36, 1.4, 0, 6.3, 1.9, 0x4d3a2d)]) },
    { kind: 'mill', role: 'snow', geometry: merge([paint(new ConeGeometry(2.12, 1.9, 8).translate(0, 7.76, 0), 0xffffff)]) },
    { kind: 'shed', role: 'plain', geometry: merge([box(3, 2.2, 3.4, 0, 1, 0, 0x8b7355), ...[-1.2, -0.4, 0.4, 1.2].map((x) => box(0.08, 2.2, 0.06, x, 1, 1.72, 0x6d5842)), box(1, 1.8, 0.08, 0.4, 0.9, 1.74, 0x5d4a38), taper(2.0, 2.6, [1.75, 2, -2], [1.7, 1.9, -1.9], 0x6a6f70)]) },
    { kind: 'shed', role: 'snow', geometry: merge([taper(2.55, 2.85, [1.85, 2.05, -2.05], [1.6, 1.8, -1.8], 0xffffff)]) },
    // A little old tractor.
    { kind: 'tractor', role: 'trim', geometry: merge([box(0.9, 0.75, 1.7, 0, 1.15, 0.75, 0xffffff), box(1.3, 0.12, 1.4, 0, 2.35, -0.55, 0xffffff), box(0.34, 0.12, 1.3, 0.78, 1.42, -0.6, 0xffffff), box(0.34, 0.12, 1.3, -0.78, 1.42, -0.6, 0xffffff)]) },
    {
      kind: 'tractor',
      role: 'plain',
      geometry: merge([
        ...[0.78, -0.78].flatMap((x) => [paint(new CylinderGeometry(0.72, 0.72, 0.36, 12).rotateZ(Math.PI / 2).translate(x, 0.7, -0.6), 0x26282a), paint(new CylinderGeometry(0.4, 0.4, 0.38, 10).rotateZ(Math.PI / 2).translate(x, 0.7, -0.6), 0xd9b23a), paint(new CylinderGeometry(0.42, 0.42, 0.26, 10).rotateZ(Math.PI / 2).translate(x * 0.86, 0.4, 1.25), 0x26282a)]),
        ...[[0.55, 0], [-0.55, 0], [0.55, -1.15], [-0.55, -1.15]].map(([x, z]) => box(0.07, 1.1, 0.07, x, 1.8, z, 0x33383a)),
        paint(new CylinderGeometry(0.05, 0.05, 0.9, 5).translate(0.28, 1.95, 0.95), 0x3a3e40),
        box(1, 0.6, 1.2, 0, 0.95, -0.6, 0x3a3e40),
      ]),
    },
  ];
}

function yard(): Part[] {
  const bark = 0x6d5644;
  const sticks = Array.from({ length: 20 }, (_, i) => [-1.05 + (i % 7) * 0.35 + (Math.floor(i / 7) % 2) * 0.17, 0.22 + Math.floor(i / 7) * 0.31] as const);
  const rows = [-1.6, -0.8, 0, 0.8, 1.6];
  return [
    { kind: 'well', role: 'log', geometry: merge([0, 1, 2, 3].flatMap((i) => [box(1.5, 0.2, 0.18, 0, 0.14 + i * 0.24, 0.62, 0xffffff), box(1.5, 0.2, 0.18, 0, 0.14 + i * 0.24, -0.62, 0xe6e6e6), box(0.18, 0.2, 1.5, 0.62, 0.2 + i * 0.24, 0, 0xf0f0f0), box(0.18, 0.2, 1.5, -0.62, 0.2 + i * 0.24, 0, 0xdcdcdc)])) },
    { kind: 'well', role: 'plain', geometry: merge([box(0.12, 2, 0.12, 0.62, 1.3, 0, PLANK), box(0.12, 2, 0.12, -0.62, 1.3, 0, PLANK), paint(new CylinderGeometry(0.1, 0.1, 1.5, 6).rotateZ(Math.PI / 2).translate(0, 1.55, 0), 0x74604c), box(0.06, 0.5, 0.06, 0.82, 1.35, 0, 0x4a4d50), paint(new CylinderGeometry(0.16, 0.12, 0.28, 7).translate(0, 1.15, 0.05), 0x7f8a90)]) },
    { kind: 'well', role: 'roof', geometry: merge(slopes(2.1, 2.75, 0.95, 0.85, 0.08, 0xffffff)) },
    { kind: 'well', role: 'snow', geometry: merge(slopes(2.08, 2.78, 1.02, 0.92, 0.2, 0xffffff, 0.08)) },
    { kind: 'woodpile', role: 'plain', geometry: merge([...sticks.map(([z, y], i) => paint(new CylinderGeometry(0.16, 0.16, 0.9, 6).rotateZ(Math.PI / 2).translate(0, y, z), i % 3 ? 0xc79a63 : 0xb08450)), box(0.1, 1.3, 0.1, 0, 0.6, 1.42, PLANK), box(0.1, 1.3, 0.1, 0, 0.6, -1.42, PLANK), box(1.1, 0.06, 3.1, 0, 1.24, 0, 0x6a6f70)]) },
    { kind: 'woodpile', role: 'snow', geometry: merge([taper(1.27, 1.5, [0.6, 1.6, -1.6], [0.45, 1.45, -1.45], 0xffffff)]) },
    // Beds of earth, and what grows in them this season.
    { kind: 'garden', role: 'plain', geometry: merge([...rows.map((x) => taper(-0.1, 0.17, [0.3, 2.3, -2.3], [0.2, 2.2, -2.2], 0x6b4a32).translate(x, 0, 0)), pole(0.05, 0.05, 1.8, PLANK, 4).translate(2.2, 0, 0), box(1.1, 0.07, 0.07, 2.2, 1.35, 0, PLANK), paint(new IcosahedronGeometry(0.2, 0).translate(2.2, 1.75, 0), 0xe6cf9a), taper(1.88, 2.1, [0.3, 0.3, -0.3], [0.12, 0.12, -0.12], 0x54483c).translate(2.2, 0, 0), box(0.5, 0.6, 0.16, 2.2, 1.15, 0, 0xa34a3a)]) },
    { kind: 'garden', role: 'snow', geometry: merge(rows.map((x) => taper(-0.1, 0.26, [0.4, 2.45, -2.45], [0.16, 2.15, -2.15], 0xffffff).translate(x, 0, 0))) },
    { kind: 'garden', role: 'crop', geometry: merge(rows.flatMap((x, r) => [-1.9, -1.15, -0.4, 0.4, 1.15, 1.9].map((z) => (r % 2 ? paint(new ConeGeometry(0.2, 0.62, 5).translate(x, 0.42, z), 0xeeeeee) : paint(new IcosahedronGeometry(0.24, 0).scale(1, 0.75, 1).translate(x, 0.3, z), 0xffffff))))) },
    { kind: 'garden', role: 'pumpkin', geometry: merge([[-1.6, 1.2], [-0.7, -1], [0.1, 0.6], [0.9, -1.7], [1.5, 1.5], [0.8, 1.9]].map(([x, z], i) => paint(new IcosahedronGeometry(0.24 + (i % 3) * 0.05, 1).scale(1, 0.78, 1).translate(x, 0.32, z), 0xffffff))) },
    { kind: 'apple', role: 'plain', lod: 'near', geometry: merge([pole(0.17, 0.11, 1.5, bark, 6), branch(1.3, 1.2, 0.5, 0.8, bark, 0.08), branch(1.3, 1.25, 2.6, 0.85, bark, 0.08), branch(1.2, 1.3, 4.6, 0.8, bark, 0.08)]) },
    { kind: 'apple', role: 'leaf', lod: 'near', geometry: crown(2.1, [blob(0.95, 0, 2.5, 0, 0.85, 0xf2f2f2), blob(0.72, 0.8, 2.1, 0.25, 0.85, 0xdcdcdc), blob(0.72, -0.72, 2.1, 0.35, 0.85, 0xe2e2e2), blob(0.66, 0.05, 2.05, -0.8, 0.85, 0xd4d4d4)]) },
    { kind: 'apple', role: 'berry', lod: 'near', geometry: beads(Array.from({ length: 16 }, (_, i) => [Math.sin(i * 2.4) * (0.75 + (i % 4) * 0.17), 1.75 + (i % 5) * 0.27, Math.cos(i * 2.4) * (0.75 + (i % 4) * 0.17)] as [number, number, number]), 0.13) },
    { kind: 'apple', role: 'plain', lod: 'far', geometry: merge([pole(0.16, 0.12, 1.4, bark, 3)]) },
    { kind: 'apple', role: 'leaf', lod: 'far', geometry: crown(2.1, [blob(1.25, 0, 2.3, 0, 0.75, 0xe8e8e8, 0)]) },
    { kind: 'picket', role: 'trim', geometry: merge([...Array.from({ length: 11 }, (_, i) => taper(0, 0.95, [0.035, 0.075, -0.075], [0.03, 0.02, -0.02], i % 2 ? 0xffffff : 0xf0f0f0).translate(0, 0, -1.85 + i * 0.37)), box(0.06, 0.09, 4.05, -0.05, 0.28, 0, 0xdedede), box(0.06, 0.09, 4.05, -0.05, 0.66, 0, 0xdedede)]) },
    { kind: 'picket', role: 'snow', geometry: merge([box(0.16, 0.12, 4.05, -0.05, 0.75, 0, 0xffffff), taper(-0.1, 0.24, [0.5, 2, -2], [0.12, 1.9, -1.9], 0xffffff)]) },
    { kind: 'laundry', role: 'plain', geometry: merge([pole(0.05, 0.05, 1.9, PLANK, 5).translate(0, 0, 2.1), pole(0.05, 0.05, 1.9, PLANK, 5).translate(0, 0, -2.1), box(0.02, 0.02, 4.2, 0, 1.82, 0, 0xdfe3e2)]) },
    { kind: 'laundry', role: 'cloth', geometry: merge([[-1.5, 0.7, 0xffffff], [-0.65, 0.55, 0xc9e4ff], [0.15, 0.85, 0xffffff], [1.05, 0.6, 0xffc9c0], [1.65, 0.35, 0xfff0b0]].map(([z, w, color], i) => paint(new BoxGeometry(0.03, 0.85 - (i % 2) * 0.25, w).translate(0, 1.4 + (i % 2) * 0.12, z), color))) },
    { kind: 'lamp', role: 'plain', geometry: merge([pole(0.09, 0.06, 4.6, 0x4d5558, 6), box(0.06, 0.06, 1.1, 0, 4.55, 0.5, 0x4d5558), box(0.34, 0.1, 0.5, 0, 4.55, 1.05, 0x3a4144)]) },
    { kind: 'lamp', role: 'window', geometry: merge([box(0.26, 0.08, 0.4, 0, 4.47, 1.05, 0xffffff)]) },
    {
      kind: 'snowman',
      role: 'snow',
      geometry: merge([
        ...[[0.55, 0.45], [0.4, 1.2], [0.28, 1.75]].map(([r, y]) => paint(new IcosahedronGeometry(r, 1).translate(0, y, 0), 0xffffff)),
        paint(new ConeGeometry(0.06, 0.34, 5).rotateX(Math.PI / 2).translate(0, 1.75, 0.38), 0xf0782a),
        paint(new CylinderGeometry(0.18, 0.24, 0.32, 7).translate(0, 2.1, 0), 0x3d5d8a),
        ...[[0.1, 1.84], [-0.1, 1.84]].map(([x, y]) => box(0.05, 0.05, 0.05, x, y, 0.25, 0x222222)),
        branch(0.7, 1.25, 0, 1.1, bark, 0.03).translate(-0.3, 0, 0),
        branch(0.7, 1.25, Math.PI, 1.1, bark, 0.03).translate(0.3, 0, 0),
        paint(new CylinderGeometry(0.31, 0.33, 0.13, 8).translate(0, 1.5, 0), 0xcf3a2f),
      ]),
    },
  ];
}

export const villageParts = (): Part[] => [...settlementParts(), ...izba(), ...plastered(), ...cottage(), ...church(), ...farm(), ...yard()];
