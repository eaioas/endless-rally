import { BufferAttribute, ConeGeometry, CylinderGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry, type BufferGeometry } from 'three';
import type { PropKind } from '../world/props';
import type { Part, Role } from './propShapes';
import { ball, bar, blob, box, cone, crown, cyl, lying, merge, paint, ring, soften, taper } from './shapes';
import { BRICK, FRAME, PLANK, PLASTER, STONE, barge, corners, frame, gable, lights, pane, roofing, shutters, slopes } from './villageShapes';

type V = [number, number, number];

interface HomePlan {
  /** Half width, half length, height of the walls, height of the roof. */
  w: number;
  l: number;
  h: number;
  roof: number;
  /** Floor above the ground: houses on stilts and on tall stone feet. */
  lift?: number;
  skin?: 'wall' | 'log';
  /** Windows in the front by storey, and in each flank. */
  front: number[];
  flank: number;
  over?: number;
  door?: [x: number, color: number];
  chimney?: [number, number];
  attic?: boolean;
  shutter?: boolean;
  garland?: boolean;
  more?: BufferGeometry[];
}

/** Puts a house together from its measurements. */
function home(kind: PropKind, o: HomePlan): Part[] {
  const { w, l, h, roof } = o;
  const base = o.lift ?? 0.3;
  const over = o.over ?? 0.55;
  const top = base + h;
  const panes: [V, boolean][] = [];
  o.front.forEach((n, floor) => {
    const y = base + 1.5 + floor * 2.6;
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : -w * 0.6 + (i / (n - 1)) * w * 1.2;
      if (floor > 0 || !o.door || Math.abs(x - o.door[0]) > 1.1) panes.push([[x, y, l], false]);
    }
  });
  for (let floor = 0; floor < Math.max(1, o.front.length); floor++)
    for (let i = 0; i < o.flank; i++)
      for (const s of [1, -1]) panes.push([[s * w, base + 1.5 + floor * 2.6, o.flank === 1 ? 0 : -l * 0.55 + (i / (o.flank - 1)) * l * 1.1], true]);
  const skin: Role = o.skin ?? 'wall';
  const boards = skin === 'log' ? Array.from({ length: Math.floor(h / 0.42) }, (_, i) => box(w * 2 + 0.1, 0.09, l * 2 + 0.1, 0, base + 0.3 + i * 0.42, 0, 0xb4b4b4)) : [];
  const parts: Part[] = [
    { kind, role: skin, geometry: merge([box(w * 2, h, l * 2, 0, base + h / 2, 0, PLASTER), gable(top, top + roof, w, l, 0xf0f0f0), ...boards]) },
    {
      kind,
      role: 'plain',
      geometry: merge([
        ...(o.lift ? [] : [box(w * 2 + 0.2, 2.2, l * 2 + 0.2, 0, base - 1.08, 0, STONE)]),
        ...panes.flatMap(([p, side]) => frame(...p, side)),
        ...barge(top - 0.12, top + roof + 0.12, w + over, l + over),
        ...(skin === 'wall' ? corners(w, l, base, h) : []),
        ...(o.door ? [box(0.62, 0.62, 0.05, o.door[0], base + 1.35, l + 0.09, FRAME), box(0.5, 0.5, 0.07, o.door[0], base + 1.35, l + 0.09, 0x4a6470), box(0.07, 0.07, 0.1, o.door[0] + 0.36, base + 0.92, l + 0.1, 0xd9b04a), box(1, 1.95, 0.12, o.door[0], base + 0.98, l + 0.02, o.door[1]), box(1.3, 0.16, 1, o.door[0], base - 0.06, l + 0.5, STONE)] : []),
        ...(o.chimney ? [box(0.65, 1.7, 0.65, o.chimney[0], top + roof * 0.72, o.chimney[1], BRICK), box(0.8, 0.16, 0.8, o.chimney[0], top + roof * 0.72 + 0.8, o.chimney[1], 0x7c4736)] : []),
        ...(o.attic ? [box(0.9, 0.9, 0.12, 0, top + roof * 0.36, l + 0.02, FRAME)] : []),
        ...(o.more ?? []),
      ]),
    },
    { kind, role: 'roof', geometry: merge(roofing(top - 0.12, top + roof + 0.12, w + over, l + over, 0.15)) },
    { kind, role: 'window', geometry: merge([...panes.map(([p, side]) => pane(...p, side)), ...(o.attic ? [box(0.6, 0.6, 0.14, 0, top + roof * 0.36, l + 0.03, 0xffffff)] : [])]) },
    { kind, role: 'snow', geometry: merge([...slopes(top - 0.17, top + roof + 0.18, w + over + 0.14, l + over + 0.12, 0.3, 0xffffff, 0.12), ...(o.chimney ? [box(0.85, 0.2, 0.85, o.chimney[0], top + roof * 0.72 + 0.92, o.chimney[1], 0xffffff)] : [])]) },
  ];
  if (o.shutter) parts.push({ kind, role: 'trim', geometry: merge(panes.flatMap(([p, side]) => shutters(...p, side))) });
  if (o.garland !== false) {
    const n = 11;
    parts.push({ kind, role: 'garland', geometry: lights(Array.from({ length: n }, (_, i) => { const t = i / (n - 1) - 0.5; return [t * 2 * (w + over), top + roof - Math.abs(t) * 2 * (roof + 0.2), l + over + 0.08] as V; })) });
  }
  return parts;
}

const posts = (w: number, l: number, h: number, color = 0x74604c) => [[w, l], [-w, l], [w, -l], [-w, -l], [w, 0], [-w, 0]].map(([x, z]) => cyl(0.14, 0.12, h + 1.4, x, -1.4, z, color, 6));

function houses(): Part[] {
  return [
    ...home('dacha', { w: 1.9, l: 2.2, h: 2.1, roof: 2.5, front: [2], flank: 1, door: [0, 0xf1ede2], attic: true, shutter: true, more: [box(3.8, 0.14, 1.4, 0, 0.22, 2.9, PLANK), box(0.09, 1.9, 0.09, 1.8, 1.2, 3.5, FRAME), box(0.09, 1.9, 0.09, -1.8, 1.2, 3.5, FRAME), box(3.9, 0.1, 1.6, 0, 2.2, 2.95, 0x6a6f70)] }),
    ...home('shop', { w: 4.2, l: 2.9, h: 3, roof: 1.3, front: [4], flank: 1, door: [0, 0x3c677c], garland: true, more: [box(5.6, 0.9, 0.2, 0, 3.7, 3.2, 0xc9573f), box(5.2, 0.18, 0.22, 0, 3.86, 3.22, FRAME), box(4.2, 0.16, 0.22, 0, 3.56, 3.22, FRAME), ...[-2.4, 0, 2.4].map((x) => taper(2.62, 2.84, [1.05, 4.2, 2.9], [1.05, 2.96, 2.9], x ? 0xf1ede2 : 0x4d8f5f).translate(x, 0, 0)), box(1.2, 0.9, 0.7, 3.2, 0.7, 3.5, 0x4a86b8)] }),
    ...home('farmhouse', { w: 4.6, l: 3.8, h: 5.2, roof: 2.6, front: [4, 4], flank: 2, door: [0, 0x7a3626], chimney: [2.6, -1], attic: true, shutter: true, more: [box(9.4, 0.18, 2.2, 0, 0.25, 4.9, PLANK), ...[-4.4, -2.2, 2.2, 4.4].map((x) => box(0.16, 2.5, 0.16, x, 1.6, 5.8, FRAME)), box(9.6, 0.16, 2.5, 0, 2.9, 5, 0x6a6f70), box(4, 0.1, 0.1, -3.2, 1.1, 5.8, FRAME), box(4, 0.1, 0.1, 3.2, 1.1, 5.8, FRAME)] }),
    ...home('stilt', { w: 2.3, l: 2.7, h: 2.4, roof: 1.7, lift: 1.9, front: [2], flank: 1, skin: 'wall', attic: false, shutter: true, chimney: [-1.2, -1], more: [...posts(2.1, 2.5, 1.9), box(5.4, 0.16, 7.4, 0, 1.82, 0.5, PLANK), ...[-2.6, 2.6].map((x) => box(0.08, 0.08, 7.2, x, 2.75, 0.5, FRAME)), box(5.2, 0.08, 0.08, 0, 2.75, 4.1, FRAME), ...[0, 1, 2, 3, 4].map((i) => box(1.1, 0.12, 0.4, 1.4, 1.6 - i * 0.38, 4.4 + i * 0.4, PLANK)), ring(0.34, 0.09, -1.6, 2.75, 4.16, 0xf1ede2), box(1, 1.9, 0.1, 0.1, 2.85, 2.76, 0x3c677c)] }),
    ...home('chalet', { w: 3.4, l: 3.6, h: 4.4, roof: 1.9, front: [3, 3], flank: 2, skin: 'log', over: 1.15, door: [1.9, 0x5b4636], chimney: [-1.6, -1.2], attic: true, shutter: true, more: [box(7, 1.5, 7.4, 0, 0.5, 0, 0xb3aa9b), box(6.6, 0.16, 1.4, 0, 2.95, 4.2, PLANK), ...[-3.2, -1.6, 0, 1.6, 3.2].map((x) => box(0.1, 0.9, 0.1, x, 3.45, 4.8, 0x8a5e3b)), box(6.6, 0.14, 0.14, 0, 3.92, 4.8, 0x8a5e3b), ...[-2.4, -0.8, 0.8, 2.4].map((x) => ball(0.24, x, 3.75, 4.95, 0xd84a5a, 1.7, 0.8, 0.8, 0)), box(6, 1.1, 0.7, 0, 0.7, -4.1, 0xb08450)] }),
    ...home('barrack', { w: 2.4, l: 4.8, h: 2.5, roof: 1.4, front: [2], flank: 4, skin: 'log', door: [0, 0x5b4636], chimney: [0, -2.4], garland: false }),
    // A tall false front hides a low shed behind it.
    ...home('saloon', { w: 3, l: 3.4, h: 3, roof: 1.2, front: [3], flank: 1, skin: 'log', door: [0, 0x7a3626], garland: true, more: [box(6.6, 2.6, 0.24, 0, 4.4, 3.42, 0xb99a72), box(6.9, 0.24, 0.42, 0, 5.75, 3.44, 0x7a5638), box(3.8, 0.85, 0.12, 0, 4.5, 3.6, 0xf1ede2), box(3, 0.2, 0.14, 0, 4.62, 3.62, 0x7a3626), box(2.2, 0.16, 0.14, 0, 4.32, 3.62, 0x7a3626), box(6.6, 0.16, 1.9, 0, 0.26, 4.4, PLANK), taper(2.95, 3.15, [3.35, 5.5, 3.4], [3.3, 5.3, 3.4], 0x7a5638), ...[-3, -1, 1, 3].map((x) => box(0.12, 2.7, 0.12, x, 1.6, 5.2, 0x7a5638))] }),
  ];
}

function works(): Part[] {
  const steel = 0x8c989c;
  const lattice = (w0: number, w1: number, h: number, color: number, steps: number): BufferGeometry[] => {
    const out: BufferGeometry[] = [];
    const at = (k: number, i: number): V => { const w = w0 + (w1 - w0) * (k / steps); return [[w, w], [-w, w], [-w, -w], [w, -w]][i % 4].reduce<number[]>((v, n, j) => (j ? [v[0], (k / steps) * h, n] : [n]), []) as V; };
    for (let k = 0; k < steps; k++) for (let i = 0; i < 4; i++) out.push(bar(at(k, i), at(k + 1, i), 0.09, color), bar(at(k, i), at(k + 1, i + 1), 0.05, color), bar(at(k + 1, i), at(k + 1, i + 1), 0.05, color));
    return out;
  };
  return [
    { kind: 'silo', role: 'plain', geometry: merge([cyl(1.7, 1.7, 7.6, 0, -0.6, 0, 0xb9c2c4, 12), ...[1.4, 3, 4.6, 6.2].map((y) => cyl(1.75, 1.75, 0.14, 0, y, 0, steel, 12)), paint(new SphereGeometry(1.72, 12, 5, 0, 6.29, 0, 1.57).translate(0, 7, 0), 0xc9573f), box(0.5, 7, 0.1, 0, 3.3, 1.72, 0x6d7678)]) },
    { kind: 'silo', role: 'snow', geometry: merge([paint(new SphereGeometry(1.85, 12, 4, 0, 6.29, 0, 1.1).translate(0, 7.05, 0), 0xffffff)]) },
    { kind: 'windpump', role: 'plain', geometry: merge([...lattice(0.9, 0.18, 8, 0x74604c, 4), ...Array.from({ length: 12 }, (_, i) => box(0.3, 1.1, 0.04, 0, 0.85, 0, i % 3 ? 0xd9dedd : 0xc9573f).rotateZ((i / 12) * 6.283).translate(0, 8.2, 0.35)), box(0.08, 0.08, 2.2, 0, 8.2, -0.7, steel), box(0.05, 0.9, 0.9, 0, 8.2, -1.9, 0xc9573f), cyl(1, 1, 0.8, 1.6, -0.1, 0.6, steel, 10)]) },
    { kind: 'tower', role: 'plain', geometry: merge([...[[1.2, 1.2], [-1.2, 1.2], [-1.2, -1.2], [1.2, -1.2]].map(([x, z]) => bar([x * 1.25, -0.6, z * 1.25], [x, 5.4, z], 0.13, 0x74604c)), bar([1.4, 1, 1.4], [-1.25, 4.4, 1.25], 0.06, 0x74604c), bar([-1.4, 1, -1.4], [1.25, 4.4, -1.25], 0.06, 0x74604c), cyl(1.75, 1.65, 2.7, 0, 5.4, 0, 0xa1764c, 12), ...[5.9, 7.4].map((y) => cyl(1.8, 1.78, 0.12, 0, y, 0, 0x4a4d50, 12)), cone(2, 1.2, 0, 8.1, 0, 0x5f676e, 12), box(0.1, 5.4, 0.4, 0, 2.6, 1.5, 0x8a6a45)]) },
    { kind: 'tower', role: 'snow', geometry: merge([cone(2.1, 1.2, 0, 8.25, 0, 0xffffff, 12)]) },
    { kind: 'headframe', role: 'plain', geometry: merge([...lattice(1.9, 1.1, 9, 0x7a5638, 3), bar([0, 9, 0.8], [0, 0, 6.4], 0.16, 0x7a5638), bar([0.9, 9, 0.8], [0.9, 0, 6.4], 0.16, 0x7a5638), ring(1.05, 0.1, 0, 9.9, 0, 0x4a4d50), box(0.1, 2, 0.1, 0, 9.9, 0, 0x4a4d50), box(2, 0.1, 0.1, 0, 9.9, 0, 0x4a4d50), box(5, 2.8, 4.4, 0, 1.2, -3.4, 0x9a8468), taper(2.6, 3.5, [2.8, -0.9, -5.9], [2.6, -3.2, -3.6], 0x5f676e)]) },
    { kind: 'sawmill', role: 'plain', geometry: merge([...[-5, -1.7, 1.7, 5].flatMap((x) => [box(0.24, 3.4, 0.24, x, 1.5, 2.8, 0x74604c), box(0.24, 4.2, 0.24, x, 1.9, -2.8, 0x74604c)]), box(3, 0.7, 1.4, 2, 0.7, 0, 0x5f676e), cyl(0.95, 0.95, 0.06, 0, 0, 0, 0xcfd6d8, 16).rotateZ(Math.PI / 2).translate(0.4, 1.3, 0), lying(0.32, 4, -2.6, 1.25, 0, 'x', 0xb08450), ...[0, 1, 2, 3].map((i) => box(4, 0.12, 1.3, -2.6, 0.1 + i * 0.16, 2, 0xd9b98a)), cone(1.3, 1, 4, 0, 1.4, 0xe3c48a)]) },
    { kind: 'sawmill', role: 'roof', geometry: merge([taper(3.2, 4.4, [5.7, 3.5, 3.4], [5.7, -3.4, -3.5], 0xffffff)]) },
    { kind: 'sawmill', role: 'snow', geometry: merge([taper(3.32, 4.56, [5.85, 3.6, 3.4], [5.85, -3.4, -3.6], 0xffffff)]) },
    { kind: 'logstack', role: 'plain', geometry: merge([4, 3, 2].flatMap((n, k) => Array.from({ length: n }, (_, i) => lying(0.36, 5.2, (i - (n - 1) / 2) * 0.74, 0.34 + k * 0.63, 0, 'z', [0x9a7350, 0x8a6344, 0xa67f59][(i + k) % 3], 7))).concat([4, 3, 2].flatMap((n, k) => Array.from({ length: n }, (_, i) => lying(0.29, 5.26, (i - (n - 1) / 2) * 0.74, 0.34 + k * 0.63, 0, 'z', 0xdcb982, 7))))) },
    { kind: 'logstack', role: 'snow', geometry: merge([taper(1.8, 2.12, [0.8, 2.6, -2.6], [0.4, 2.4, -2.4], 0xffffff)]) },
    { kind: 'lighthouse', role: 'plain', geometry: merge([cyl(1.9, 1.75, 2.2, 0, -0.4, 0, 0xf4f0e4, 10), ...[0, 1, 2, 3].map((i) => cyl(1.75 - i * 0.15, 1.6 - i * 0.15, 2.2, 0, 1.8 + i * 2.2, 0, i % 2 ? 0xf4f0e4 : 0xc8402b, 10)), cyl(1.7, 1.7, 0.2, 0, 10.6, 0, 0x3a4144, 10), ...Array.from({ length: 8 }, (_, i) => box(0.06, 0.7, 0.06, Math.sin(i * 0.785) * 1.6, 11.1, Math.cos(i * 0.785) * 1.6, 0x3a4144)), cone(1.05, 1, 0, 12.1, 0, 0xc8402b, 10), box(0.9, 1.7, 0.2, 0, 1, 1.75, 0x5b4636)]) },
    { kind: 'lighthouse', role: 'window', geometry: merge([cyl(0.75, 0.75, 1.3, 0, 10.8, 0, 0xffffff, 10)]) },
    // The lift: a mast with a cable that runs on to the next one, and a chair on it.
    { kind: 'pylon', role: 'plain', geometry: merge([cyl(0.28, 0.18, 8.6, 0, -0.6, 0, 0x5c7d8a, 8), box(3, 0.24, 0.24, 0, 7.8, 0, 0x5c7d8a), ...[1.4, -1.4].flatMap((x) => [lying(0.2, 0.16, x, 7.95, 0, 'x', 0x33383a), box(0.05, 0.05, 13.2, x, 8.12, -6.5, 0x33383a), box(0.05, 1.7, 0.05, x, 7.2, x > 0 ? -4 : -9, 0x33383a), box(1, 0.1, 0.5, x, 6.35, x > 0 ? -4 : -9, 0xf0a52f), box(1, 0.6, 0.08, x, 6.65, x > 0 ? -4.25 : -9.25, 0xf0a52f)])]) },
  ];
}

function things(): Part[] {
  const planks = 0x8a6a45;
  const hull = (l: number, w: number, h: number, color: number, inner: number) => {
    const outer = taper(0, h, [w * 0.45, l * 0.8, -l * 0.86], [w, l, -l], color);
    const p = outer.attributes.position;
    // Sharp bow.
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > l * 0.7) p.setXYZ(i, p.getX(i) * 0.08, p.getY(i) + h * 0.16, p.getZ(i));
    return [outer, taper(h - 0.02, h + 0.03, [w * 0.8, l * 0.5, -l * 0.88], [w * 0.8, l * 0.5, -l * 0.88], inner)];
  };
  return [
    { kind: 'greenhouse', role: 'plain', geometry: merge([...[-2, -0.7, 0.7, 2].map((z) => paint(new TorusGeometry(1.3, 0.05, 4, 9, Math.PI).translate(0, 0.5, z), 0xf1ede2)), ...[-1.3, 1.3].map((x) => box(0.08, 1, 4, x, 0.3, 0, 0xf1ede2)), box(0.06, 0.06, 4.1, 0, 1.8, 0, 0xf1ede2)]) },
    { kind: 'greenhouse', role: 'window', geometry: merge([paint(new CylinderGeometry(1.24, 1.24, 3.9, 9, 1, false, -1.571, 3.1416).rotateX(-Math.PI / 2).translate(0, 0.5, 0), 0xffffff)]) },
    { kind: 'stall', role: 'plain', geometry: merge([box(2.4, 0.9, 1, 0, 0.45, 0, planks), ...[[1.15, 0.6], [-1.15, 0.6], [1.15, -0.6], [-1.15, -0.6]].map(([x, z]) => box(0.08, 2.2, 0.08, x, 1.1, z, 0xf1ede2)), ...[-0.96, -0.32, 0.32, 0.96].map((x, i) => taper(2.05, 2.5, [0.32, 1.15, -0.75], [0.32, -0.2, -0.75], i % 2 ? 0xf4f1e6 : 0xd8382b).translate(x, 0, 0)), ...Array.from({ length: 9 }, (_, i) => ball(0.13, -0.95 + i * 0.24, 1, i % 2 ? 0.2 : -0.1, [0xe8812a, 0xd6301f, 0x74a03a, 0xf2c23c][i % 4], 1, 1, 1, 0))]) },
    { kind: 'bale', role: 'hay', geometry: soften(merge([lying(0.75, 1.3, 0, 0.72, 0, 'x', 0xf4f4f4, 12), lying(0.42, 1.34, 0, 0.72, 0, 'x', 0xd0d0d0, 10)]), 0.7, 0.2) },
    { kind: 'boat', role: 'trim', geometry: merge([hull(1.9, 0.75, 0.62, 0xffffff, 0xffffff)[0]]) },
    { kind: 'boat', role: 'plain', geometry: merge([hull(1.9, 0.75, 0.62, 0xffffff, 0x9c7048)[1], box(1.1, 0.07, 0.3, 0, 0.66, 0.3, 0xd9b98a), box(1.1, 0.07, 0.3, 0, 0.66, -0.8, 0xd9b98a), bar([0.9, 0.7, -1.4], [0.75, 0.8, 1.2], 0.04, 0xd9b98a), box(0.12, 0.3, 3, 0.3, 0, 0, planks), box(0.12, 0.3, 3, -0.3, 0, 0, planks)]) },
    { kind: 'boat', role: 'snow', geometry: merge([taper(0.64, 0.86, [0.72, 1.4, -1.8], [0.5, 1.1, -1.6], 0xffffff)]) },
    { kind: 'nets', role: 'plain', geometry: merge([...[-2, 0, 2].map((z) => cyl(0.06, 0.05, 1.9, 0, -0.2, z, planks, 5)), box(0.05, 0.05, 4.1, 0, 1.65, 0, planks), ...Array.from({ length: 15 }, (_, i) => bar([0, 1.62, -1.95 + i * 0.28], [0.12, 0.35 + 0.18 * Math.sin(i), -1.85 + i * 0.27], 0.018, 0x4f7d86)), ...[0.55, 0.95, 1.3].map((y) => box(0.03, 0.03, 3.9, 0.07, y, 0, 0x4f7d86)), ...[-1.4, -0.2, 1.2].map((z) => ball(0.14, 0.1, 0.4, z, 0xe8812a, 1, 1, 1, 0))]) },
    { kind: 'barrel', role: 'plain', geometry: merge([cyl(0.32, 0.38, 0.5, 0, 0, 0, 0x9c7048, 9), cyl(0.38, 0.32, 0.5, 0, 0.5, 0, 0x9c7048, 9), ...[0.2, 0.78].map((y) => cyl(0.39, 0.39, 0.07, 0, y, 0, 0x4a4d50, 9))]) },
    { kind: 'cart', role: 'plain', geometry: merge([taper(0.35, 1.15, [0.45, 0.7, -0.7], [0.62, 0.9, -0.9], 0x6d7678), ...[[0.45, 0.5], [-0.45, 0.5], [0.45, -0.5], [-0.45, -0.5]].map(([x, z]) => lying(0.24, 0.1, x, 0.24, z, 'x', 0x33383a, 9)), ...[[0.1, 0.3], [-0.2, -0.2], [0.2, -0.4]].map(([x, z]) => ball(0.34, x, 1.18, z, 0xa9553a, 1, 0.8, 1, 0)), box(0.08, 0.08, 4, 0.45, 0, 0, 0x5d5a55), box(0.08, 0.08, 4, -0.45, 0, 0, 0x5d5a55)]) },
    { kind: 'beehive', role: 'trim', geometry: merge([box(0.62, 0.4, 0.55, 0, 0.5, 0, 0xffffff), box(0.62, 0.36, 0.55, 0, 0.9, 0, 0xe2e2e2)]) },
    { kind: 'beehive', role: 'plain', geometry: merge([box(0.76, 0.1, 0.7, 0, 1.13, 0, 0x6a6f70), box(0.36, 0.06, 0.1, 0, 0.38, 0.3, 0x33383a), ...[0.24, -0.24].map((x) => box(0.07, 0.4, 0.5, x, 0.15, 0, planks))]) },
    { kind: 'flowerbed', role: 'plain', geometry: merge([taper(-0.1, 0.22, [1.25, 0.8, -0.8], [1.1, 0.65, -0.65], 0x6b4a32), ...Array.from({ length: 12 }, (_, i) => box(0.24, 0.3, 0.24, Math.sin(i * 0.524) * 1.28, 0.08, Math.cos(i * 0.524) * 0.84, 0xf1ede2))]) },
    { kind: 'flowerbed', role: 'bloom', geometry: merge(Array.from({ length: 17 }, (_, i) => [Math.sin(i * 2.4) * Math.sqrt(i / 17), Math.cos(i * 2.4) * Math.sqrt(i / 17) * 0.6, i] as V).flatMap(([x, z, i]) => [cone(0.05, 0.4, x, 0.15, z, 0x5d8a3c, 3), ball(0.13, x, 0.6, z, [0xe8455a, 0xf7c92b, 0xffffff, 0xb06ad8][i % 4], 1, 0.7, 1, 0)])) },
    { kind: 'parasol', role: 'cloth', geometry: merge([cyl(0.04, 0.04, 2.2, 0, 0, 0, 0xf1ede2, 5), ...Array.from({ length: 8 }, (_, i) => paint(new ConeGeometry(1.35, 0.55, 1, 1, true, (i / 8) * 6.283, 0.786).translate(0, 2.2, 0), i % 2 ? 0xf4f1e6 : 0x3f7fa6)), cyl(0.55, 0.55, 0.06, 0, 0.72, 0, 0xd9b98a, 9), ...[0, 2.1, 4.2].map((a) => cyl(0.2, 0.2, 0.42, Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95, 0xc9573f, 7))]) },
    { kind: 'pumpkins', role: 'plain', geometry: merge([taper(0, 0.3, [1.5, 1.1, -1.1], [1.4, 1, -1], 0xb08450), ...([[0, 0.6, 0, 0.5], [0.8, 0.5, 0.4, 0.38], [-0.8, 0.5, 0.3, 0.42], [0.4, 0.5, -0.6, 0.36], [-0.5, 0.48, -0.6, 0.34], [0.2, 1.15, 0.1, 0.32], [1.7, 0.2, 1, 0.3], [-1.6, 0.22, 0.9, 0.34]] as [number, number, number, number][]).flatMap(([x, y, z, r], i) => [ball(r, x, y, z, i % 3 ? 0xe8812a : 0xd66a1e, 1.1, 0.8, 1.1), box(0.07, 0.18, 0.07, x, y + r * 0.85, z, 0x5d8a3c)])]) },
    // Winter: a fir with lights, a rink, a fortress of snow blocks.
    { kind: 'xmasTree', role: 'needle', geometry: soften(merge([cone(2.3, 3, 0, 0.9, 0, 0xd8d8d8, 9), cone(1.85, 2.7, 0, 2.7, 0, 0xe4e4e4, 9), cone(1.4, 2.4, 0, 4.4, 0, 0xf0f0f0, 9), cone(0.9, 2.2, 0, 6, 0, 0xffffff, 9)]), 3, 0.4) },
    { kind: 'xmasTree', role: 'garland', geometry: merge([lights(Array.from({ length: 44 }, (_, i) => { const y = 1.2 + i * 0.145; const r = 2.25 - i * 0.045; return [Math.sin(i * 1.13) * r, y, Math.cos(i * 1.13) * r] as V; })), paint(new IcosahedronGeometry(0.38, 0).translate(0, 8.4, 0), 0xffd23e)]) },
    { kind: 'xmasTree', role: 'plain', geometry: merge([cyl(0.22, 0.2, 1.2, 0, -0.1, 0, 0x6b4a30, 7), ...Array.from({ length: 5 }, (_, i) => box(0.5, 0.4, 0.5, Math.sin(i * 1.26) * 1.5, 0.2, Math.cos(i * 1.26) * 1.5, [0xd8382b, 0x3f7fa6, 0xf7c92b, 0x4d8f5f, 0xb06ad8][i]))]) },
    { kind: 'rink', role: 'snow', geometry: merge([paint(new CylinderGeometry(5.4, 5.6, 0.14, 20).scale(1, 1, 0.62).translate(0, 0.06, 0), 0xa8d4ec), ...Array.from({ length: 22 }, (_, i) => box(1.5, 0.45, 0.3, 0, 0.2, 0, 0xffffff).rotateY((i / 22) * 6.283).translate(Math.sin((i / 22) * 6.283) * 5.6, 0, Math.cos((i / 22) * 6.283) * 3.5))]) },
    { kind: 'snowFort', role: 'snow', geometry: merge(Array.from({ length: 26 }, (_, i) => { const a = (i % 13) * 0.4 - 2.4; const y = Math.floor(i / 13); return box(0.86, 0.5, 0.5, 0, 0.25 + y * 0.5, 0, i % 2 ? 0xffffff : 0xdcebf4).rotateY(a).translate(Math.sin(a) * 2.2, 0, Math.cos(a) * 2.2); }).concat([-2.4, 2.4].flatMap((a) => [cyl(0.55, 0.5, 1.7, Math.sin(a) * 2.2, 0, Math.cos(a) * 2.2, 0xf0f6fa, 8), cone(0.6, 0.7, Math.sin(a) * 2.2, 1.7, Math.cos(a) * 2.2, 0xa8d4ec, 8)]))) },
  ];
}

/** What a place is proud of. Big, silly and seen from far away. */
function prides(): Part[] {
  const plinth = (w: number, color = STONE) => [box(w * 2, 1.2, w * 2, 0, 0, 0, color), box(w * 1.7, 0.5, w * 1.7, 0, 0.8, 0, 0xb3aa9b)];
  const gold = 0xe2ab2f;
  const lathe = (rings: [number, number][], x: number, z: number, color: (y: number) => number, sides = 12) => rings.slice(1).map(([r, y], i) => cyl(rings[i][0], r, y - rings[i][1], x, rings[i][1], z, color(y), sides));
  const doll = (x: number, z: number, k: number, coat: number, scarf: number) => [
    ...lathe([[0.8, 0], [1.15, 0.6], [1.1, 1.5], [0.72, 2.3], [0.86, 2.8], [0.74, 3.4], [0.2, 3.8]].map(([r, y]) => [r * k, y * k] as [number, number]), x, z, (y) => (y > 2.35 * k ? scarf : y > 1.2 * k ? coat : 0xf1ede2)),
    ball(0.55 * k, x, 2.95 * k, z + 0.42 * k, 0xf6d9bd, 1, 1, 0.72),
    ...[0.2, -0.2].map((e) => ball(0.07 * k, x + e * k, 3.02 * k, z + 0.84 * k, 0x2a2f33, 1, 1, 1, 0)),
    ...[0.32, -0.32].map((e) => ball(0.12 * k, x + e * k, 2.82 * k, z + 0.72 * k, 0xe8756a, 1, 1, 0.6, 0)),
    ...[0, 1.05, -1.05, 2.1, -2.1].map((a) => ball(0.2 * k, x + Math.sin(a) * 1.08 * k, 1.1 * k, z + Math.cos(a) * 1.08 * k, a === 0 ? 0xf7c92b : 0xd8382b, 1, 1, 1, 0)),
  ];
  return [
    { kind: 'samovar', role: 'plain', geometry: merge([...plinth(1.7), ...lathe([[1.3, 1], [1.1, 1.5], [0.9, 1.9], [1.75, 2.8], [1.95, 4.4], [1.7, 5.6], [1.1, 6.1], [0.8, 6.6], [0.95, 7]], 0, 0, () => gold, 14), ...[1, -1].flatMap((s) => [bar([s * 1.8, 4.9, 0], [s * 2.6, 5.3, 0], 0.12, gold), bar([s * 2.6, 5.3, 0], [s * 2.5, 4.2, 0], 0.12, 0x6b4a30)]), bar([0, 3, 1.7], [0, 2.8, 2.7], 0.14, gold), box(0.5, 0.12, 0.12, 0, 3.15, 2.5, gold), ball(0.75, 0, 7.6, 0, 0xf1ede2, 1.1, 0.85, 1), ball(0.16, 0, 8.35, 0, 0xd8382b), bar([0.6, 7.6, 0.2], [1.3, 7.9, 0.4], 0.12, 0xf1ede2), ...[0, 1.26, 2.5, 3.77, 5].map((a) => ball(0.2, Math.sin(a) * 0.78, 7.55, Math.cos(a) * 0.78, 0xd8382b, 1, 1, 1, 0))]) },
    { kind: 'goose', role: 'plain', geometry: merge([...plinth(1.6), box(0.9, 0.5, 0.1, 0, 0.6, 1.62, gold), ball(1.5, 0, 3.1, -0.3, 0xf6f6f2, 0.8, 0.72, 1.25), cone(0.7, 1.5, 0, 0, 0, 0xf6f6f2, 6).rotateX(-1.9).translate(0, 3.5, -1.9), bar([0, 3.6, 1], [0, 6, 1.4], 0.32, 0xf6f6f2), ball(0.52, 0, 6.3, 1.5, 0xf6f6f2, 0.85, 0.85, 1.1), cone(0.26, 0.95, 0, 0, 0, 0xf0782a, 6).rotateX(1.57).translate(0, 6.2, 2), ...[0.33, -0.33].flatMap((x) => [ball(0.09, x * 1.15, 6.45, 1.8, 0x222222, 1, 1, 1, 0), cyl(0.1, 0.1, 1.3, x * 1.4, 1, 0, 0xf0782a, 5), box(0.5, 0.12, 0.8, x * 1.4, 1.08, 0.3, 0xf0782a)]), ...[1, -1].map((s) => ball(1.2, s * 1.05, 3.3, -0.4, 0xe4e6e0, 0.25, 0.6, 1.1)), ring(0.42, 0.13, 0, 0, 0, 0xd8382b).rotateX(1.4).translate(0, 5.2, 1.27)]) },
    { kind: 'rocket', role: 'plain', geometry: merge([...plinth(1.9), ...[0, 1, 2, 3].map((i) => taper(1, 4, [0.09, 2.1, 0.6], [0.09, 1, 0.6], 0xc8402b).rotateY(i * 1.571 + 0.785)), ...lathe([[0.75, 1.6], [1.15, 3], [1.25, 6], [1.15, 8.6], [0.8, 10.6], [0.05, 12.6]], 0, 0, (y) => (y > 10 ? 0xc8402b : y > 8 ? 0xf1ede2 : y > 5 ? 0xf1ede2 : 0x8c989c)), cyl(0.9, 0.6, 0.8, 0, 1, 0, 0x4a4d50, 10), lying(0.42, 0.2, 0, 7.6, 1.13, 'z', gold, 12), lying(0.31, 0.24, 0, 7.6, 1.13, 'z', 0x3f7fa6, 12), box(0.7, 0.14, 0.1, 0, 5.4, 1.24, 0xc8402b), box(0.7, 0.14, 0.1, 0, 5, 1.24, 0xc8402b)]) },
    { kind: 'busHouse', role: 'plain', geometry: merge([box(2.5, 2, 7.4, 0, 1.6, 0, 0xe8b23a), box(2.54, 0.5, 7.44, 0, 1.05, 0, 0xc9573f), taper(2.6, 2.95, [1.25, 3.7, -3.7], [1, 3.5, -3.5], 0xf1ede2), ...[1, -1].flatMap((x) => [lying(0.5, 0.3, x * 1.1, 0.5, 2.2, 'x', 0x26282a, 10), lying(0.5, 0.3, x * 1.1, 0.5, -2.2, 'x', 0x26282a, 10)]), cyl(0.16, 0.16, 1.8, 0.6, 2.8, -2, 0x4a4d50, 6), cone(0.32, 0.3, 0.6, 4.6, -2, 0x4a4d50, 6), box(1.6, 0.14, 2.4, 2, 0.4, 0.5, PLANK), taper(2.4, 2.55, [0.95, 1.8, -0.8], [0.95, 1.8, -0.8], 0x4d8f5f).translate(2.1, 0, 0), ...[1.8, -0.8].map((z) => box(0.08, 2.1, 0.08, 2.95, 1.4, z, FRAME)), ...[-2.6, -1.3, 0.6, 1.9].map((z) => box(0.3, 0.24, 0.9, 1.36, 1.5, z, 0x8a5e3b)), ...[-2.6, -1.3, 0.6, 1.9].flatMap((z) => [ball(0.16, 1.42, 1.72, z - 0.25, 0xe8455a, 1, 1, 1, 0), ball(0.16, 1.42, 1.72, z + 0.2, 0xffffff, 1, 1, 1, 0)])]) },
    { kind: 'busHouse', role: 'window', geometry: merge([...[1.27, -1.27].flatMap((x) => [-2.7, -1.35, 0, 1.35, 2.7].map((z) => box(0.06, 0.75, 1, x, 2.1, z, 0xffffff))), box(2.1, 0.9, 0.06, 0, 2, 3.72, 0xffffff)]) },
    { kind: 'ship', role: 'plain', geometry: merge([...(() => { const h = taper(-0.6, 3, [1.2, 5.6, -5], [2.6, 7.6, -6], 0x3c5d78); const p = h.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 5) p.setX(i, p.getX(i) * 0.05); return [h]; })(), box(4.7, 0.3, 8.6, 0, 2.9, -1.4, 0xc8402b), box(3.4, 2, 4, 0, 4, -2.6, 0xf1ede2), box(2.8, 1.6, 2.4, 0, 5.7, -2.9, 0xf1ede2), box(3.1, 0.2, 2.8, 0, 6.6, -2.9, 0xc8402b), cyl(0.6, 0.55, 2, 0, 6.6, -3.6, 0xf0a52f, 10), cyl(0.62, 0.62, 0.4, 0, 8.1, -3.6, 0x26282a, 10), cyl(0.12, 0.08, 6, 0, 2.8, 3.4, 0x8a6a45, 6), bar([0, 8.6, 3.4], [0, 3.4, 7], 0.03, 0x33383a), box(0.05, 0.8, 1.2, 0, 8.2, 2.8, 0xd8382b), ...[1, -1].flatMap((s) => [ring(0.45, 0.13, 0, 0, 0, 0xf1ede2).rotateY(1.571).translate(s * 2.4, 3.5, 0.6)])]) },
    { kind: 'ship', role: 'window', geometry: merge([...[-0.9, 0, 0.9].map((x) => box(0.6, 0.7, 0.08, x, 5.9, -1.68, 0xffffff)), ...[1, -1].flatMap((s) => [-3.8, -2.6, -1.4].map((z) => box(0.08, 0.7, 0.7, s * 1.72, 4.2, z, 0xffffff)))]) },
    { kind: 'saucer', role: 'plain', geometry: merge([paint(new SphereGeometry(3, 18, 6).scale(1, 0.26, 1).translate(0, 1.5, 0), 0xaab6ba), cyl(3.05, 3.05, 0.12, 0, 1.45, 0, 0x6d7678, 18), ...[0, 2.09, 4.19].map((a) => bar([Math.sin(a) * 1.4, 1.2, Math.cos(a) * 1.4], [Math.sin(a) * 2.2, -0.3, Math.cos(a) * 2.2], 0.1, 0x6d7678)), taper(0.1, 1.15, [0.5, 3.4, 3.2], [0.5, 2.1, 1.9], 0x8c989c), ...[[2.2, 4.1], [-1.6, 4.4]].flatMap(([x, z]) => [ball(0.34, x, 0.55, z, 0x74c05a, 0.8, 1.3, 0.8), ball(0.36, x, 1.2, z, 0x74c05a, 1.1, 1, 1), ball(0.1, x + 0.13, 1.25, z + 0.3, 0x111111, 1, 1.4, 1, 0), ball(0.1, x - 0.13, 1.25, z + 0.3, 0x111111, 1, 1.4, 1, 0)])]) },
    { kind: 'saucer', role: 'window', geometry: merge([paint(new SphereGeometry(1.25, 12, 5, 0, 6.29, 0, 1.57).translate(0, 1.95, 0), 0xffffff), ...Array.from({ length: 12 }, (_, i) => paint(new IcosahedronGeometry(0.17, 0).translate(Math.sin(i * 0.524) * 2.7, 1.72, Math.cos(i * 0.524) * 2.7), 0xffffff))]) },
    { kind: 'dolls', role: 'plain', geometry: merge([...doll(-1.6, 0, 1.45, 0xc8402b, 0xf7c92b), ...doll(1.15, 0.5, 1.1, 0x3f7fa6, 0xd8382b), ...doll(2.9, 0.9, 0.74, 0x4d8f5f, 0xf0a52f), ...doll(4, 1.2, 0.46, 0xb06ad8, 0x3f7fa6)]) },
    { kind: 'boot', role: 'plain', geometry: merge([cyl(1.25, 1.15, 4.6, 0, 1.2, -0.5, 0x8d8a86, 12), ball(1.3, 0, 1.25, -0.4, 0x8d8a86, 1, 0.9, 1.1), ball(1.25, 0, 1.1, 1.3, 0x8d8a86, 0.95, 0.85, 1.35), cyl(1.22, 1.3, 0.35, 0, 5.6, -0.5, 0x7a7773, 12), box(2.3, 0.4, 5, 0, 0.1, 0.4, 0x33383a), ...[0, 1, 2].map((i) => box(1.3, 0.22, 0.1, 0, 4.7 - i * 0.55, 0.68, [0xd8382b, 0xf1ede2, 0xd8382b][i])), box(0.8, 1.5, 0.12, 0, 1.2, 2.86, 0x5b4636), ball(0.36, 0, 3.3, 0.7, 0xf1ede2, 1, 1, 0.3, 0)]) },
    { kind: 'boot', role: 'window', geometry: merge([box(0.6, 0.6, 0.1, 0, 2.6, 0.68, 0xffffff), box(0.1, 0.6, 0.6, 1.2, 4, -0.5, 0xffffff), box(0.1, 0.6, 0.6, -1.2, 4, -0.5, 0xffffff)]) },
    { kind: 'bigPumpkin', role: 'plain', geometry: merge([(() => { const g = new SphereGeometry(2.6, 20, 9); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)); const k = 1 - 0.1 * Math.abs(Math.sin(a * 5)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.76, p.getZ(i) * k); } return paint(g.translate(0, 1.9, 0), 0xe8812a); })(), cyl(0.42, 0.26, 1.1, 0, 3.6, 0, 0x5d8a3c, 6).rotateZ(0.15), ball(0.7, 1.1, 3.8, 0.4, 0x5d8a3c, 1.3, 0.25, 0.9), ...[0.8, -0.8].map((x) => taper(2.1, 2.9, [0.4, 2.56, 2.2], [0.03, 2.4, 2.1], 0x2a1a10).translate(x, 0, 0)), box(1.9, 0.34, 0.5, 0, 1.3, 2.28, 0x2a1a10), box(0.3, 0.26, 0.5, 0.4, 1.46, 2.36, 0xe8812a), box(0.3, 0.26, 0.5, -0.45, 1.18, 2.36, 0xe8812a), box(3, 0.24, 0.2, 0, 0.7, 3.6, 0xf1ede2), box(0.1, 0.8, 0.1, 1.2, 0.3, 3.6, PLANK), box(0.1, 0.8, 0.1, -1.2, 0.3, 3.6, PLANK)]) },
    { kind: 'dino', role: 'bush', geometry: crown(2.6, [blob(1.6, 0, 2.7, -0.4, 0.85, 0xe4e4e4), blob(1.15, 0, 2.9, 1, 0.9, 0xf0f0f0), blob(0.75, 0, 4.3, 1.9, 1, 0xf4f4f4), blob(0.62, 0, 5.4, 2.4, 0.9, 0xffffff), blob(0.55, 0, 5.6, 3.1, 0.7, 0xffffff), blob(0.95, 0, 2.2, -2, 0.8, 0xdcdcdc), blob(0.6, 0, 1.6, -3.2, 0.7, 0xd0d0d0), blob(0.34, 0, 1.2, -4.2, 0.7, 0xc8c8c8), ...[[0.9, 0.7], [-0.9, 0.7], [0.9, -1.3], [-0.9, -1.3]].map(([x, z]) => blob(0.55, x, 0.9, z, 1.7, 0xd4d4d4))]) },
    { kind: 'dino', role: 'plain', geometry: merge([...[0.42, -0.42].flatMap((x) => [ball(0.17, x, 5.75, 2.9, 0xffffff, 1, 1, 1, 0), ball(0.09, x * 1.15, 5.77, 3.02, 0x111111, 1, 1, 1, 0)]), ...[-3, -2, -1, 0, 1].map((z, i) => cone(0.3, 0.7, 0, 0, 0, 0xe8812a, 4).translate(0, [2, 2.9, 3.9, 4.2, 4][i], z)), box(2.4, 0.5, 0.1, 0, 0.5, 2.6, 0xf1ede2)]) },
    { kind: 'toadstool', role: 'plain', geometry: merge([...lathe([[1.75, -0.3], [1.5, 1.5], [1.3, 3]], 0, 0, () => 0xf3ead8), paint(new SphereGeometry(3, 16, 6, 0, 6.29, 0, 1.6).scale(1, 0.85, 1).translate(0, 2.8, 0), 0xcf3a26), cyl(2.95, 1.3, 0.35, 0, 2.6, 0, 0xe9dcc4, 16).rotateX(Math.PI).translate(0, 5.5, 0), ...Array.from({ length: 13 }, (_, i) => { const a = i * 2.4; const t = 0.25 + (i / 13) * 1.05; return ball(0.34, Math.sin(a) * Math.sin(t) * 2.95, 2.8 + Math.cos(t) * 2.5, Math.cos(a) * Math.sin(t) * 2.95, 0xfdf8ee, 1, 0.6, 1, 0); }), box(0.95, 1.8, 0.14, 0, 0.9, 1.62, 0x5b8a4a), cyl(0.26, 0.26, 1.4, 1.2, 4.6, -0.6, BRICK, 6)]) },
    { kind: 'toadstool', role: 'window', geometry: merge([ball(0.38, 0.9, 1.9, 1.05, 0xffffff, 1, 1, 0.5), ball(0.38, -0.9, 1.9, 1.05, 0xffffff, 1, 1, 0.5)]) },
    { kind: 'bigCat', role: 'plain', geometry: merge([box(4.4, 0.8, 3.6, 0, 0, 0, STONE), ball(1.7, 0, 2, -0.2, 0xe39a45, 1, 1.05, 0.95), ball(1.2, 0, 1.6, 0.75, 0xf6ead6, 0.8, 1, 0.6), ball(1.25, 0, 4.3, 0.35, 0xe39a45, 1.1, 0.95, 0.95), ...[0.8, -0.8].flatMap((x) => [cone(0.46, 0.95, x, 5.05, 0.3, 0xe39a45, 4), cone(0.25, 0.55, x, 5.15, 0.46, 0xf4b8a8, 4), ball(0.27, x * 0.58, 4.5, 1.35, 0x9fd05a, 1, 1.1, 0.7, 1), box(0.08, 0.42, 0.1, x * 0.58, 4.5, 1.56, 0x111111), ball(0.5, x * 0.72, 0.65, 1.35, 0xf6ead6, 1, 0.75, 1.2), ...[-0.12, 0.05].map((y) => bar([x * 0.4, 4.05, 1.45], [x * 1.9, 4.05 + y * 3, 1.5], 0.02, 0xffffff))]), ball(0.13, 0, 4.15, 1.6, 0xe8756a, 1.2, 0.8, 1, 0), ...[3.6, 3, 2.4].map((y) => box(2.6, 0.16, 0.2, 0, y - 0.6, -1.65, 0xb8702c)), ball(0.4, 1.6, 0.8, 0.2, 0xe39a45, 0.9, 0.8, 3), ball(0.36, 1.5, 0.85, 1.5, 0xb8702c)]) },
    ...(['goose', 'samovar', 'rocket', 'ship', 'saucer', 'boot', 'bigPumpkin', 'toadstool', 'bigCat', 'busHouse'] as PropKind[]).map((kind): Part => {
      const cap: Partial<Record<PropKind, BufferGeometry[]>> = {
        goose: [ball(1.3, 0, 3.95, -0.4, 0xffffff, 0.8, 0.3, 1.2), ball(0.42, 0, 6.72, 1.45, 0xffffff, 0.9, 0.35, 1)],
        samovar: [box(3.6, 0.25, 3.6, 0, 1.15, 0, 0xffffff), ball(0.7, 0, 8.1, 0, 0xffffff, 1, 0.4, 1)],
        rocket: [box(4, 0.25, 4, 0, 1.15, 0, 0xffffff), cone(0.7, 1.2, 0, 11.6, 0, 0xffffff, 12)],
        ship: [box(4.5, 0.3, 3.4, 0, 3.15, 1.6, 0xffffff), box(3.3, 0.3, 3, 0, 6.8, -2.9, 0xffffff)],
        saucer: [paint(new SphereGeometry(3.02, 18, 3, 0, 6.29, 0, 1.05).scale(1, 0.32, 1).translate(0, 1.52, 0), 0xffffff)],
        boot: [cyl(1.35, 1.2, 0.35, 0, 5.9, -0.5, 0xffffff, 12), ball(1.1, 0, 1.95, 1.5, 0xffffff, 0.9, 0.3, 1.1)],
        bigPumpkin: [ball(2.1, 0, 3.4, 0, 0xffffff, 1, 0.3, 1)],
        toadstool: [paint(new SphereGeometry(3.1, 16, 4, 0, 6.29, 0, 0.95).scale(1, 0.9, 1).translate(0, 2.8, 0), 0xffffff)],
        bigCat: [ball(1.05, 0, 5.35, 0.2, 0xffffff, 1.05, 0.3, 0.9), box(4.5, 0.2, 3.7, 0, 0.48, 0, 0xffffff)],
        busHouse: [taper(2.9, 3.2, [1.15, 3.7, -3.7], [0.9, 3.4, -3.4], 0xffffff)],
      };
      return { kind, role: 'snow', geometry: merge(cap[kind]!) };
    }),
  ];
}

export function settlementParts(): Part[] {
  const parts = [...houses(), ...works(), ...things(), ...prides()];
  for (const { geometry } of parts) if (!geometry.attributes.normal) geometry.setAttribute('normal', new BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3));
  return parts;
}
