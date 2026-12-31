import { hashInts, lerp, mulberry32, smoothstep } from '../core/rng';
import { PLOT_LENGTH, type Land } from './land';
import { landMix, type LandLook, type Lands } from './lands';
import { ROAD_STEP, type Road } from './road';

/** Height of the ice. The land comes down to it, see Lands.coast(). */
export const SEA_LEVEL = -15;
const ONLY = landMix({ sea: 1 });

/** The ship that never got home: one in every sea, close to the road. */
export interface Wreck {
  s: number;
  x: number;
  z: number;
  /** The way its bow points. */
  turn: number;
  side: number;
}

interface Hole {
  x: number;
  z: number;
  side: number;
  /** Road point it lies beside. */
  i: number;
}

/** A frozen sea: flat ice to the horizon, ridges where the floes were pushed over each other, and a ship. Elsewhere there is nothing of it. */
export class Sea {
  private readonly wrecks = new Map<number, Wreck | null>();

  constructor(
    private readonly seed: number,
    private readonly road: Road,
    private readonly land: Land,
    private readonly lands: Lands,
    private readonly noise: (x: number, y: number) => number,
    private readonly noise2: (x: number, y: number) => number,
  ) {}

  /** How much of a sea this place is, 0..1. */
  share(s: number): number {
    return this.lands.varied ? this.lands.value(s, ONLY) : 0;
  }

  /** Hills sink to the level of the ice before it begins. k = Lands.coast(). */
  static lower(y: number, k: number): number {
    if (k <= 0) return y;
    // No hollow behind the beach lies deeper than the sea itself.
    return lerp(Math.max(y, lerp(y, SEA_LEVEL + 2, Math.min(1, k * 3))), SEA_LEVEL, k);
  }

  /** How close to a line where floes were pushed over each other, 0..1. */
  ridge(x: number, z: number, look: LandLook['sea']): number {
    const whole = smoothstep(-0.45, 0.05, this.noise2(x / 47, z / 47));
    if (whole === 0) return 0;
    const long = 1 - Math.abs(this.noise(x / 170 + 400, z / 120)) / 0.105;
    if (look === 'glass') return Math.max(0, long * 0.8 - 0.35) * whole;
    const cross = 1 - Math.abs(this.noise2(x / 230, z / 260 + 70)) / 0.075;
    return Math.max(0, long, cross) * whole;
  }

  /** Height of snow drifts and ridges above the ice, away from the road. */
  swell(x: number, z: number, look: LandLook['sea']): number {
    if (look === 'glass') return 0.9 * this.ridge(x, z, look);
    // The wind lays the snow in long low waves.
    return 0.22 * this.noise(x / 26, z / 9) + 0.16 * this.noise2(x / 60, z / 60) + 1.3 * this.ridge(x, z, look);
  }

  /** Snow that the plough has thrown to both sides. edge = metres from the edge of the road. */
  bank(s: number, u: number, edge: number, look: LandLook['sea']): number {
    if (edge < 0.3 || edge > 4.4) return 0;
    const high = look === 'glass' ? 0.12 : 0.46 + 0.2 * this.noise2(s / 13, u > 0 ? 4 : 9);
    return high * smoothstep(0.3, 1.5, edge) * smoothstep(4.4, 2.1, edge);
  }

  /** A hole that seals keep open in the ice, on every tenth piece of road; null where there is none. stretch = as in props. */
  holeOn(stretch: number, points: number): Hole | null {
    const hole = this.holeDrawn(stretch, points);
    const s = hole ? hole.i * ROAD_STEP : 0;
    if (!hole || this.inhabited(s, 40)) return null;
    // Away from the ship.
    const w = this.wreckAt(s);
    return w && Math.hypot(w.x - hole.x, w.z - hole.z) < 40 ? null : hole;
  }

  /** The same before stations and the ship have had their say. */
  holeDrawn(stretch: number, points: number): Hole | null {
    const rng = mulberry32(hashInts(this.seed, 633, stretch));
    const [roll, side, i, out] = [rng(), rng() < 0.5 ? 1 : -1, stretch * points + 10 + Math.floor(rng() * (points - 20)), 15 + rng() * 7];
    const s = i * ROAD_STEP;
    if (roll > 0.1 || this.share(s - 60) < 1 || this.share(s + 60) < 1) return null;
    const { road } = this;
    road.ensureLength(s + 200);
    const h = road.heading[i];
    const x = road.x[i] + Math.cos(h) * out * side;
    const z = road.z[i] - Math.sin(h) * out * side;
    // Away from the road where it comes back.
    for (let k = Math.max(0, i - 60); k < i + 60; k++) if (Math.hypot(road.x[k] - x, road.z[k] - z) < 13) return null;
    return { x, z, side, i };
  }

  /** Is there a station within so many metres of road? */
  inhabited(s: number, reach: number): boolean {
    for (let k = Math.floor((s - reach) / PLOT_LENGTH); k <= Math.floor((s + reach) / PLOT_LENGTH); k++) if (this.land.plot(k, 1) === 'village' || this.land.plot(k, -1) === 'village') return true;
    return false;
  }

  wreckAt(s: number): Wreck | null {
    const part = this.lands.seaAt(s);
    if (!part) return null;
    let w = this.wrecks.get(part.from);
    if (w === undefined) this.wrecks.set(part.from, (w = this.strand(part.from, part.to)));
    return w;
  }

  /** The first drawn place where the road does not come back to the ship. */
  private strand(from: number, to: number): Wreck | null {
    const { road } = this;
    const rng = mulberry32(hashInts(this.seed, 631, Math.round(from)));
    for (let n = 0; n < 24; n++) {
      const s = Math.round(lerp(from + 700, Math.min(to - 800, from + 1900), rng()) / ROAD_STEP) * ROAD_STEP;
      if (this.inhabited(s, 130)) continue;
      const side = rng() < 0.5 ? 1 : -1;
      const out = lerp(27, 36, rng());
      const slant = lerp(0.35, 0.8, rng()) * (rng() < 0.5 ? 1 : -1);
      road.ensureLength(s + 300);
      const i = s / ROAD_STEP;
      const h = road.heading[i];
      const x = road.x[i] + Math.cos(h) * out * side;
      const z = road.z[i] - Math.sin(h) * out * side;
      let clear = Infinity;
      for (let k = i - 100; k < i + 100; k++) clear = Math.min(clear, Math.hypot(road.x[k] - x, road.z[k] - z));
      if (clear > 25) return { s, x, z, turn: h + slant, side };
    }
    return null;
  }
}
