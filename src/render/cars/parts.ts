import { ExtrudeGeometry, Shape, TorusGeometry, Vector2, type BufferGeometry } from 'three';
import { groove, type Colors, type Face, type Graphics, type Livery } from '../carPaint';
import { WHEEL_Y, barrel, block, girth, solid, sweep, type Plan, type Rim } from '../carShell';
import type { CabinPlan } from './cabin';
import type { Light } from './lamps';

/** One car: its lines, its paintwork and the parts bolted onto the shell. */
export interface Design {
  plan: Plan;
  art: Graphics;
  /** Headlamps and tail lamps of both sides, laid onto the shell, see lamps.ts. */
  lights(p: Plan): Light;
  exhaust: [number, number, number];
  rim: { kind: Rim; color: string };
  /** Paint schemes of this car alone. */
  looks: Livery[];
  cabin: CabinPlan;
  /** Height of the camera over the bonnet and its place along the plan, where the usual one would not see the bonnet. */
  hood?: [y: number, z: number];
  /** Bumpers, lamps, mirrors, wings: all that stands off the shell. */
  extras(c: Colors, p: Plan): BufferGeometry[];
}

export const STEEL = '#9aa3a8';
export const CHROME = '#cfd6d9';
export const RUBBER = '#15181b';
export const both = (make: (side: number) => BufferGeometry[]) => [...make(1), ...make(-1)];

export const ring = (r: number, thick: number, x: number, y: number, z: number, color: string) => solid(new TorusGeometry(r, thick, 6, 22).translate(x, y, z), color);

export const AMBER = '#e07a22';
export const RED = '#8e1512';

/** Parts built around the origin, turned around the upright axis and put in their place. */
export const place = (parts: BufferGeometry[], turn: number, x: number, y: number, z: number) => parts.map((g) => g.rotateY(turn).translate(x, y, z));

// --- Drawn on the sheet of paint

export type P2 = [number, number];
/** One shape on the left half of the roof and its mirror image on the right. */
export const twice = (f: Face, color: string, pts: P2[]) => {
  f.fill(color, pts);
  f.fill(color, pts.map(([a, b]): P2 => [a, -b]));
};
/** Door handle in its hollow. */
export const handle = (f: Face, z: number, y: number) => {
  f.rect('#101316', z, y, 0.13, 0.04);
  f.rect('rgba(255,255,255,0.3)', z, y, 0.13, 0.008);
};
/** Slats that lie across a bonnet or an engine lid. z = their rear end, x = middle, w = width, n = how many. */
export const slats = (f: Face, z: number, x: number, w: number, n: number) => {
  f.rect('#0e1114', z, x + w / 2, n * 0.044 + 0.012, w);
  for (let i = 0; i < n; i++) f.rect('#59636a', z + 0.014 + i * 0.044, x + w / 2 - 0.012, 0.016, w - 0.024);
};
/** Shut line of a door that ends at the wheel arch behind it. */
export const door = (f: Face, belt: (z: number) => number, front: number, rear: number, foot = -0.19) =>
  groove(f, [[front + 0.03, belt(front) + 0.1], [front + 0.03, 0.1], [front, foot], [rear + 0.04, foot], [rear, 0.05], [rear, belt(rear) + 0.1]]);

/** Flat plate of any outline looking along the car. right = corners of its left half from the top down, x and y. */
export const plate = (right: P2[], z: number, depth: number, color: string): BufferGeometry => {
  const all = [...right, ...[...right].reverse().map(([x, y]): P2 => [-x, y])];
  const g = new ExtrudeGeometry(new Shape(all.map(([x, y]) => new Vector2(x, y))), { depth, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.005, bevelSegments: 1 });
  return solid(g.translate(0, 0, z), color);
};
/** Half the width of such an outline at a height. */
export const reach = (right: P2[], y: number): number => {
  const i = Math.max(1, right.findIndex((q) => q[1] <= y));
  const [a, b] = [right[i - 1], right[i] ?? right[right.length - 1]];
  return a[0] + ((b[0] - a[0]) * (a[1] - y)) / (a[1] - b[1] || 1);
};
/** Lip that runs around the edge of all four wheel arches. */
export const lips = (p: Plan, thick: number, color: string): BufferGeometry[] =>
  both((s) => [p.axle, -p.axle].map((z) => solid(new TorusGeometry(p.archR + 0.004, thick, 5, 16, Math.PI * 1.02).rotateY(Math.PI / 2).translate(s * ((p.wide ? girth(p, z) : p.half(z) + p.flare) + 0.002), WHEEL_Y + 0.02, z), color)));

/** Shell of a rally lamp that stands free; the lamp itself is a `roundLamp`. z = where its glass begins. */
export const podShell = (x: number, y: number, z: number, r: number, color = '#111417'): BufferGeometry[] => [
  barrel(r * 0.62, 0.13, x, y, z - 0.09, color, r * 1.16),
  block(0.03, r * 1.3, 0.03, x, y - r * 0.9, z - 0.09, '#1b1f22', 0.006),
];

/** Mirrors at the foot of the windscreen pillars. */
export const mirrors = (p: Plan, color: string): BufferGeometry[] =>
  both((s) => {
    const z = p.cab.front - 0.26;
    const [x, y] = [s * (p.cab.low(z) + 0.11), p.top(z) + 0.05];
    return [block(0.15, 0.1, 0.09, x, y, z, color, 0.03), block(0.13, 0.08, 0.01, x, y, z - 0.048, '#39444c', 0.004), block(0.08, 0.03, 0.05, x - s * 0.09, y - 0.025, z + 0.01, RUBBER, 0.01)];
  });

/** Bumper that runs around a corner of the car. wrap = how far back along the flank, out = how far it stands off the body, round = radius of the corner. */
export function bumper(p: Plan, end: 1 | -1, o: { low: number; high: number; out: number; wrap: number; round: number; color: string }): BufferGeometry {
  const { low, high, out } = o;
  return apron(p, end, o, [[-0.03, high], [out - 0.018, high], [out, high - 0.02], [out + 0.004, (low + high) / 2], [out - 0.012, low + 0.02], [out - 0.035, low], [-0.05, low]]);
}

/** The same with a section of one's own: [outwards, height] from the upper inner edge around to the lower one. */
export function apron(p: Plan, end: 1 | -1, o: { wrap: number; round: number; color: string }, section: [number, number][]): BufferGeometry {
  const tip = end > 0 ? p.nose : p.tail;
  const x = girth(p, tip - end * (o.round + 0.02));
  const line: [number, number][] = [
    [girth(p, tip - end * o.wrap) - 0.01, tip - end * o.wrap],
    [x, tip - end * o.round],
  ];
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    line.push([x - o.round * (1 - Math.cos(a)), tip - end * o.round * (1 - Math.sin(a))]);
  }
  line.push([x * 0.4, tip], [0, tip]);
  return sweep(line, section, o.color);
}

/** Opening in a bumper with bars standing in it. bars = how many upright, rows = how many lying. */
export function intake(x: number, y: number, z: number, w: number, h: number, bars: number, rows: number, color: string): BufferGeometry[] {
  const end = Math.sign(z);
  const out = [block(w, h, 0.02, x, y, z, '#0a0c0e', 0.006)];
  for (let i = 1; i <= bars; i++) out.push(block(0.016, h, 0.014, x - w / 2 + (w * i) / (bars + 1), y, z + end * 0.01, color, 0.003));
  for (let i = 1; i <= rows; i++) out.push(block(w, 0.012, 0.014, x, y - h / 2 + (h * i) / (rows + 1), z + end * 0.01, color, 0.003));
  return out;
}
