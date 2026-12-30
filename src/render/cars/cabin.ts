import { SphereGeometry, type BufferGeometry } from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng';
import { block, join, solid, tube, type Plan } from '../carShell';

type P3 = [number, number, number];

/** A dial or a screen on an instrument panel. */
export interface Dial {
  shows: 'rpm' | 'speed' | 'boost' | 'still';
  /** Middle on its panel, metres to the left and up as the driver sees it, and radius. */
  x: number;
  y: number;
  r: number;
  /** Last figure of the scale; a red field from `red` on. A figure stands at every `step`. */
  max: number;
  step: number;
  red?: number;
  /** Where the needle of a dial that shows nothing real rests, 0..1. */
  rest?: number;
}

export const dial = (shows: Dial['shows'], x: number, y: number, r: number, max: number, step: number, more: Partial<Dial> = {}): Dial => ({ shows, x, y, r, max, step, ...more });

export interface Panel {
  /** Middle in space, size, and how far it leans back, radians. */
  at: P3;
  size: [w: number, h: number];
  tilt: number;
  back: string;
  dials: Dial[];
  face: string;
  ink: string;
  needle: string;
  /** Lamps and switches between the dials: x, y, size, colour. */
  lamps?: [number, number, number, string][];
  /** A display instead of dials: gear, speed, bar of revs and shift lights, always lit. order = what stands in the middle. */
  screen?: { order: 'gear' | 'speed'; maxRpm: number; ink: string; accent: string };
}

/** A lever that turns around its lower end. */
export interface Stick {
  at: P3;
  long: number;
  lean: number;
  color: string;
}

/** What is inside one car. All lengths as in its Plan: from the middle of the wheelbase, forward is positive. */
export interface CabinPlan {
  /** 1 = the driver sits on the left, -1 = on the right. */
  side: 1 | -1;
  /** How far from the middle the crew sits. */
  apart: number;
  /** The driver's eyes: height and place along the car. */
  eye: [y: number, z: number];
  /** Where the hoop of the cage stands behind the seats. */
  hoop: number;
  /** The engine stands behind the seats, not a spare wheel: a wall with a window, and the block behind it. */
  engine?: boolean;
  trim: string;
  seat: string;
  belts: string;
  suit: string;
  helmet: string;
  cage: string;
  wheel: { y: number; z: number; tilt: number; r: number; spokes: number[]; rim: string; metal: string; hub: string; mark?: string; buttons?: string[] };
  panels: Panel[];
  gear: Stick;
  brake: Stick;
  /** Dashboard, console, doors: whatever makes this cabin its own. */
  fit(p: Plan): BufferGeometry[];
}

/** The deeper something lies in the car, the less light gets there. */
export function sink(g: BufferGeometry): BufferGeometry {
  const { position, color } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const k = lerp(0.5, 1.25, smoothstep(-0.2, 0.44, position.getY(i)));
    color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k);
  }
  return g;
}

/** Bucket seat with high sides. z = where the back of the one who sits there rests. */
function seat(x: number, z: number, o: CabinPlan): BufferGeometry[] {
  const back = block(0.44, 0.66, 0.08, 0, 0.33, 0, o.seat, 0.035).rotateX(-0.2).translate(x, -0.1, z - 0.03);
  const sides = [1, -1].map((s) => block(0.06, 0.5, 0.17, s * 0.215, 0.27, 0.05, '#14171a', 0.025).rotateX(-0.2).translate(x, -0.1, z - 0.03));
  const ears = [1, -1].map((s) => block(0.05, 0.16, 0.14, s * 0.15, 0.62, 0.06, '#14171a', 0.02).rotateX(-0.2).translate(x, -0.1, z - 0.03));
  return [back, ...sides, ...ears, block(0.46, 0.13, 0.48, x, -0.13, z + 0.22, o.seat, 0.04)];
}

/** One of the crew from the hips up. */
function person(x: number, z: number, o: CabinPlan): BufferGeometry[] {
  const eye = 0.58;
  const helmet = solid(new SphereGeometry(0.132, 14, 10).scale(0.98, 1.06, 1.14), o.helmet);
  return [
    block(0.36, 0.44, 0.22, x, 0.13, z + 0.12, o.suit, 0.08),
    block(0.44, 0.13, 0.2, x, 0.32, z + 0.1, o.suit, 0.06),
    block(0.13, 0.12, 0.13, x, 0.42, z + 0.13, '#22262b', 0.04),
    helmet.translate(x, eye + 0.015, z + 0.16),
    block(0.2, 0.088, 0.06, x, eye + 0.01, z + 0.285, '#10161c', 0.03),
    block(0.19, 0.02, 0.1, x, eye + 0.085, z + 0.31, '#15181b', 0.008),
    ...[1, -1].map((s) => block(0.05, 0.42, 0.02, x + s * 0.09, 0.17, z + 0.235, o.belts, 0.006)),
    ...[1, -1].map((s) => tube([x + s * 0.1, -0.04, z + 0.12], [x + s * 0.11, 0.02, z + 0.52], 0.075, o.suit)),
  ];
}

const arm = (shoulder: P3, elbow: P3, hand: P3, suit: string): BufferGeometry[] => [
  tube(shoulder, elbow, 0.05, suit),
  tube(elbow, hand, 0.042, suit),
  block(0.075, 0.08, 0.09, ...hand, '#1d2126', 0.025),
];

/** Bars along the pillars and the roof, a cross behind the seats. */
function cage(p: Plan, o: CabinPlan): BufferGeometry[] {
  const { cab } = p;
  const top = (z: number, x = cab.high(z) - 0.085): P3 => [x, cab.roof(z) - 0.04, z];
  const low = (z: number): P3 => [cab.low(z) - 0.085, -0.1, z];
  const r = 0.018;
  const front = cab.roofFront + 0.03;
  const foot: P3 = [cab.low(cab.front) - 0.1, p.top(cab.front) - 0.12, cab.front - 0.2];
  const rear: P3 = [0.52, 0.12, clamp(cab.back + 0.45, -p.axle - 0.4, o.hoop - 0.4)];
  const flip = ([x, y, z]: P3): P3 => [-x, y, z];
  const bar = (a: P3, b: P3) => tube(a, b, r, o.cage);
  const pairs: [P3, P3][] = [
    [low(o.hoop), top(o.hoop)],
    [foot, top(front)],
    [top(front), top(o.hoop)],
    [top(o.hoop), rear],
    [low(o.hoop), [cab.low(0) - 0.085, 0.1, cab.front - 0.24]],
  ];
  return [
    ...pairs.flatMap(([a, b]) => [bar(a, b), bar(flip(a), flip(b))]),
    bar(top(o.hoop), flip(top(o.hoop))),
    bar(top(front), flip(top(front))),
    bar(top(o.hoop), flip(rear)),
    bar(flip(top(o.hoop)), rear),
  ];
}

/** The shelf under the windscreen and the front of the board under it. face = how far back it reaches, high = height of its upper side. */
export const board = (p: Plan, o: { face: number; high: number; deep: number; soft: string; hard: string }): BufferGeometry[] => {
  const end = p.cab.front - 0.05;
  const wide = 2 * p.cab.low(end) - 0.08;
  return [
    block(wide, 0.05, end - o.face, 0, o.high - 0.025, (end + o.face) / 2, o.soft, 0.02),
    block(wide, o.deep, 0.08, 0, o.high - 0.04 - o.deep / 2, o.face + 0.05, o.hard, 0.02),
  ];
};

/** Hood and cheeks around a panel. */
export const hood = (at: P3, size: [w: number, h: number], color: string, out = 0.13): BufferGeometry[] => {
  const [x, y, z] = at;
  const [w, h] = size;
  return [
    block(w + 0.06, 0.02, out, x, y + h / 2 + 0.018, z + 0.04, color, 0.01),
    ...[1, -1].map((s) => block(0.022, h + 0.03, out - 0.02, x + s * (w / 2 + 0.018), y, z + 0.04, color, 0.008)),
    block(w + 0.03, h + 0.02, 0.02, x, y, z + 0.034, color, 0.006),
  ];
};

/** A row of switches. */
export const switches = (x: number, y: number, z: number, n: number, step: number, colors: string[], h = 0.028): BufferGeometry[] =>
  Array.from({ length: n }, (_, i) => block(step * 0.5, h, 0.016, x - ((n - 1) / 2 - i) * step, y, z, colors[i % colors.length], 0.004));

/** What the co-driver works with: distance meter with two red displays, and a lamp on a bent neck. */
export const tripmeter = (x: number, y: number, z: number, side: number, shell = '#b9bfc2'): BufferGeometry[] => [
  block(0.24, 0.1, 0.07, x, y, z, shell, 0.01),
  ...[0.052, -0.053].map((k) => block(0.09, 0.03, 0.01, x + k, y + 0.015, z - 0.038, '#5a120e', 0.003)),
  ...[0.07, 0.03, -0.03, -0.07].map((k) => block(0.014, 0.014, 0.014, x + k, y - 0.025, z - 0.038, '#22262a', 0.004)),
  tube([x - side * 0.19, y - 0.085, z - 0.04], [x - side * 0.17, y + 0.065, z - 0.14], 0.006, '#22262a'),
];

/** Inner side of the doors, and the mirror under the roof. */
export const doors = (p: Plan, middle: number, color: string): BufferGeometry[] => [1, -1].map((s) => block(0.03, 0.3, 0.95, s * (p.cab.low(middle) - 0.05), p.top(middle) - 0.23, middle, color, 0.01));
export const mirror = (p: Plan, ahead = 0.09): BufferGeometry => block(0.19, 0.045, 0.02, -0.02, p.cab.roof(p.cab.roofFront) - 0.09, p.cab.roofFront + ahead, '#0e1114', 0.01);

/** Everything inside that does not move. The driver is apart: from the first person one does not see oneself. */
export function furnish(p: Plan, o: CabinPlan): { room: BufferGeometry; driver: BufferGeometry } {
  const back = o.eye[1] - 0.17;
  const [me, mate] = [o.side * o.apart, -o.side * o.apart];
  const { wheel } = o;
  const knees = back + 0.42;
  // Bodies are drawn for eyes at this height; in a low car everybody sits deeper.
  const drop = o.eye[0] - 0.58;
  const sunk = (parts: BufferGeometry[]) => parts.map((g) => g.translate(0, drop, 0));
  const { cab } = p;
  const room = [
    ...sunk([
      ...seat(me, back, o),
      ...seat(mate, back - 0.04, o),
      ...person(mate, back - 0.04, o),
      ...[1, -1].flatMap((s) => arm([mate + s * 0.22, 0.31, back + 0.06], [mate + s * 0.26, 0.08, back + 0.2], [mate + s * 0.1, 0.13, knees], o.suit)),
      // The notes the bends are read from.
      block(0.2, 0.012, 0.15, 0, 0, 0, '#efe9d6', 0.004).rotateX(-0.55).translate(mate, 0.17, knees + 0.03),
      block(0.21, 0.02, 0.16, 0, 0, 0, '#262b31', 0.004).rotateX(-0.55).translate(mate, 0.158, knees + 0.037),
    ]),
    block(0.2, 0.17, 1.25, 0, -0.17, back + 0.55, o.trim, 0.04),
    block(1.3, 0.03, 1.5, 0, -0.24, back + 0.5, '#1a1d20', 0.01),
    ...(o.engine
      ? [
          // Lower half of the wall, then the engine: a dark block, bright pipes, a red box of air.
          block(1.2, p.top(o.hoop) - 0.02, 0.03, 0, p.top(o.hoop) / 2 - 0.1, o.hoop - 0.06, o.trim, 0.01),
          block(0.62, 0.3, 0.55, 0, 0.14, (o.hoop + cab.back) / 2, '#1b1e21', 0.04),
          ...[0.2, 0.07, -0.07, -0.2].map((x) => tube([x, 0.27, (o.hoop + cab.back) / 2 + 0.2], [x * 0.8, 0.31, (o.hoop + cab.back) / 2 - 0.22], 0.03, '#9aa3a8', 8)),
          block(0.3, 0.09, 0.2, 0.2, 0.33, (o.hoop + cab.back) / 2 + 0.16, '#8c2a22', 0.03),
        ]
      : [
          // A spare wheel lies behind.
          block(1.2, 0.05, 0.8, 0, 0.06, cab.back + 0.5, '#1c1f22', 0.02),
          solid(new SphereGeometry(0.3, 16, 8).scale(1, 0.36, 1), '#17191b').translate(0, 0.14, cab.back + 0.55),
        ]),
    ...cage(p, o),
    ...o.fit(p),
  ];
  const hand = (s: number): P3 => [me + s * wheel.r, wheel.y + 0.02, wheel.z];
  const driver = [...sunk(person(me, back, o)), ...[1, -1].flatMap((s) => arm([me + s * 0.22, 0.31 + drop, back + 0.08], [me + s * 0.27, 0.1 + drop, back + 0.24], hand(s), o.suit))];
  return { room: sink(join(room)), driver: sink(join(driver)) };
}
