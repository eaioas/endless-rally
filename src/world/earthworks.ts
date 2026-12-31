import { clamp, lerp, smoothstep } from '../core/rng';
import { ROAD_STEP, type Road } from './road';

/** Distance between stored points of a railway, metres. */
export const RAIL_STEP = 4;
/** The bed is flat this far from the middle of the track, and the land is untouched from here on. */
const BED = 2.8;
const BANK = 15;
/** Nothing grows closer to the track. */
export const RAIL_CLEAR = 6.5;
/** The track never comes closer to the road. */
const KEEP = 17.5;
/** Smallest radius of a bend. */
const TIGHT = 95;
/** Road points over which the course of the road is smoothed: trains do not take rally corners. */
const CALM = 56;

/** A flat place for something worth finding, with a path that leads to it from the road. */
export interface Pad {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Where the path leaves the road. */
  gateX: number;
  gateZ: number;
  /** Width of the slope around it; 10 m unless said otherwise. */
  bank?: number;
  /** So much further out than its radius it is still level: the mesh of the land is coarse, and a steep cut would reach into it. */
  cut?: number;
  /** The way to it is not trodden: ice or pavement. */
  bare?: boolean;
  /** A free view: half its width, and the place on the road, back from the path, from which one looks. */
  view?: { wide: number; x: number; z: number };
  /** Not level but rising away from the road, metres per metre; y is its height in the middle. */
  tilt?: number;
  /** Radius that stays free of grass and small things. */
  mown?: number;
}

/** A piece of railway beside the road, from one tunnel to the next. */
export class Rail {
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly z: number[] = [];
  /** Distance between road and track at every road point from `from` on. */
  readonly gap: number[] = [];

  constructor(
    /** Road distance at both ends. */
    readonly from: number,
    readonly to: number,
    readonly side: number,
  ) {}

  get length(): number {
    return (this.x.length - 1) * RAIL_STEP;
  }

  /** Point `m` metres along the track; before the first and after the last point it goes on straight. */
  at(values: readonly number[], m: number): number {
    const f = m / RAIL_STEP;
    const i = clamp(Math.floor(f), 0, values.length - 2);
    return values[i] + (values[i + 1] - values[i]) * (f - i);
  }

  heading(m: number): number {
    const i = clamp(Math.floor(m / RAIL_STEP), 0, this.x.length - 2);
    return Math.atan2(this.x[i + 1] - this.x[i], this.z[i + 1] - this.z[i]);
  }

  /** Closest place on the track: distance to it and metres along it. */
  near(x: number, z: number, out: { d: number; m: number }) {
    const last = this.x.length - 1;
    let best = Infinity;
    let at = 0;
    for (let i = 0; i <= last; i += 6) {
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < best) [best, at] = [d, i];
    }
    out.d = Infinity;
    for (let i = Math.max(0, at - 6); i < Math.min(last, at + 6); i++) {
      const dx = this.x[i + 1] - this.x[i];
      const dz = this.z[i + 1] - this.z[i];
      const t = clamp(((x - this.x[i]) * dx + (z - this.z[i]) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = Math.hypot(x - this.x[i] - dx * t, z - this.z[i] - dz * t);
      if (d < out.d) [out.d, out.m] = [d, (i + t) * RAIL_STEP];
    }
    return out;
  }
}

/** The road as a train would like it: the average over a hundred metres, and how far the real road strays from it. */
export class Course {
  readonly x: number[] = [];
  readonly z: number[] = [];
  readonly heading: number[] = [];
  /** How far the road lies to the left of the course. */
  readonly stray: number[] = [];
  private readonly first: number;

  constructor(readonly road: Road, from: number, to: number) {
    road.ensureLength(to + (CALM + 90) * ROAD_STEP);
    this.first = Math.round(from / ROAD_STEP);
    const last = Math.round(to / ROAD_STEP);
    const smooth = (values: readonly number[], out: number[]) => {
      let v = 0;
      for (let i = this.first - CALM; i <= this.first + CALM; i++) v += values[Math.max(0, i)];
      for (let i = this.first; i <= last; i++) {
        out.push(v / (CALM * 2 + 1));
        v += values[i + CALM + 1] - values[Math.max(0, i - CALM)];
      }
    };
    smooth(road.x, this.x);
    smooth(road.z, this.z);
    for (let i = 0; i < this.x.length; i++) {
      const [a, b] = [Math.max(0, i - 2), Math.min(this.x.length - 1, i + 2)];
      const h = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]);
      this.heading.push(h);
      this.stray.push((road.x[this.first + i] - this.x[i]) * Math.cos(h) - (road.z[this.first + i] - this.z[i]) * Math.sin(h));
    }
  }

  /** Number of the point at a place on the road. */
  index(s: number): number {
    return Math.round(s / ROAD_STEP) - this.first;
  }
}

/** Looks for a track beside the road between two places. `ground` gives the height of untouched land. */
export function layRail(course: Course, from: number, to: number, side: number, ground: (x: number, z: number) => number, clear: (x: number, z: number) => boolean): Rail | null {
  const { road } = course;
  const first = Math.round(from / ROAD_STEP);
  const last = Math.round(to / ROAD_STEP);
  const [start, end] = [course.index(from), course.index(to)];
  let [stray, back] = [-Infinity, -Infinity];
  for (let i = start; i <= end; i++) {
    stray = Math.max(stray, course.stray[i] * side);
    back = Math.max(back, -course.stray[i] * side);
  }
  for (const out of [24, 30, 36, 43]) {
    // Most places fail here, before anything is worked out.
    if (out - stray < KEEP + 1 || out + back > 60) continue;
    const px: number[] = [];
    const pz: number[] = [];
    let ok = true;
    for (let i = start; i <= end && ok; i++) {
      const h = course.heading[i];
      const x = course.x[i] + Math.cos(h) * out * side;
      const z = course.z[i] - Math.sin(h) * out * side;
      if (i % 8 === 0) ok = clear(x, z);
      px.push(x);
      pz.push(z);
    }
    if (!ok) continue;
    const rail = new Rail(from, to, side);
    // Points at equal distances along the new course.
    let [x, z] = [px[0], pz[0]];
    rail.x.push(x);
    rail.z.push(z);
    for (let i = 1; i < px.length; i++) {
      let d = Math.hypot(px[i] - x, pz[i] - z);
      while (d >= RAIL_STEP) {
        x += ((px[i] - x) / d) * RAIL_STEP;
        z += ((pz[i] - z) / d) * RAIL_STEP;
        rail.x.push(x);
        rail.z.push(z);
        d = Math.hypot(px[i] - x, pz[i] - z);
      }
    }
    // Every fifth height is measured, the rest lies between: asking the ground is the slow part.
    const coarse: number[] = [];
    for (let i = 0; i < rail.x.length + 5; i += 5) coarse.push(ground(rail.x[Math.min(i, rail.x.length - 1)], rail.z[Math.min(i, rail.x.length - 1)]));
    const raw = rail.x.map((_, i) => lerp(coarse[Math.floor(i / 5)], coarse[Math.floor(i / 5) + 1], (i % 5) / 5));
    const wide = 24;
    for (let i = 0; i < raw.length; i++) {
      let [v, w] = [0, 0];
      for (let k = -wide; k <= wide; k++) {
        const share = 1 + Math.cos((k / (wide + 1)) * Math.PI);
        v += raw[clamp(i + k, 0, raw.length - 1)] * share;
        w += share;
      }
      rail.y.push(v / w + 0.35);
    }
    // Trains need wide bends.
    let bends = false;
    for (let i = 6; i < rail.x.length - 6 && !bends; i++) {
      const turn = rail.heading((i + 4) * RAIL_STEP) - rail.heading((i - 5) * RAIL_STEP);
      bends = Math.abs(turn) > (9 * RAIL_STEP) / TIGHT;
    }
    if (bends) continue;
    const hit = { d: 0, m: 0 };
    let keeps = true;
    // Bends just before and behind may come back to the track as well.
    for (let i = Math.max(0, first - 60); i <= last + 60 && keeps; i += i < first || i >= last ? 4 : 1) {
      const { d } = rail.near(road.x[i], road.z[i], hit);
      if (i >= first && i <= last) rail.gap.push(d);
      keeps = d > KEEP - 0.5;
    }
    if (!keeps || rail.gap.length < last - first + 1) continue;
    // Neither deep cuttings nor tall dams.
    if (raw.some((v, i) => Math.abs(v - rail.y[i]) > 5.5) || rail.y.some((v, i) => i > 0 && Math.abs(v - rail.y[i - 1]) > 0.095 * RAIL_STEP)) continue;
    return rail;
  }
  return null;
}

const spot = { d: 0, m: 0 };

/** 1 between the road and the track, 0 behind them. d = distance to the road, r = to the track. */
export function between(rail: Rail, s: number, d: number, r: number): number {
  const i = clamp(Math.round((s - rail.from) / ROAD_STEP), 0, rail.gap.length - 1);
  const near = Math.max(0, rail.from - s, s - rail.to);
  return smoothstep(1.3, 1.1, (d + r) / rail.gap[i]) * smoothstep(46, 10, near);
}

/** Cuts and fills the land along a track. d and halfWidth belong to the road, which stays as it is. */
export function railShape(rail: Rail, x: number, z: number, y: number, s: number, d: number, halfWidth: number, roadY: number): number {
  rail.near(x, z, spot);
  const open = between(rail, s, d, spot.d);
  if (open > 0) {
    // No hill hides the train: the land falls to a line from the road to the track.
    const line = lerp(roadY, rail.at(rail.y, spot.m) - 0.4, d / (d + spot.d)) + 0.25;
    if (y > line) y = lerp(y, line, open * smoothstep(halfWidth + 2.5, halfWidth + 7, d));
  }
  if (spot.d > BANK) return y;
  const bed = rail.at(rail.y, spot.m) - 0.4;
  return lerp(y, bed, smoothstep(BANK, BED, spot.d) * smoothstep(halfWidth + 3, halfWidth + 9, d));
}

export function padShape(pad: Pad, x: number, z: number, y: number, d: number, halfWidth: number): number {
  const far = Math.hypot(x - pad.x, z - pad.z);
  const flat = pad.radius + (pad.cut ?? 0);
  const bank = pad.bank ?? 10;
  if (far > flat + bank) return y;
  let level = pad.y;
  if (pad.tilt) {
    const [ax, az] = [pad.x - pad.gateX, pad.z - pad.gateZ];
    level += (pad.tilt * clamp(((x - pad.x) * ax + (z - pad.z) * az) / Math.hypot(ax, az), -flat - 2, flat + 2));
  }
  return lerp(y, level, smoothstep(flat + bank, flat, far) * smoothstep(halfWidth + 3, halfWidth + 9, d));
}

/** Distance to the path from the road to a pad, or to another straight way to it from (fromX, fromZ). */
export function pathDistance(pad: Pad, x: number, z: number, fromX = pad.gateX, fromZ = pad.gateZ): number {
  const dx = pad.x - fromX;
  const dz = pad.z - fromZ;
  const t = clamp(((x - fromX) * dx + (z - fromZ) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - fromX - dx * t, z - fromZ - dz * t);
}

/** Is it in the way of the look at a pad: near the path, near the line of sight, or between the two? */
export function inSight(pad: Pad, x: number, z: number, room: number): boolean {
  const { view } = pad;
  if (!view) return false;
  if (pathDistance(pad, x, z) < view.wide + room || pathDistance(pad, x, z, view.x, view.z) < view.wide + room) return true;
  const side = (ax: number, az: number, bx: number, bz: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax) > 0;
  const a = side(pad.gateX, pad.gateZ, pad.x, pad.z);
  return side(pad.x, pad.z, view.x, view.z) === a && side(view.x, view.z, pad.gateX, pad.gateZ) === a;
}
