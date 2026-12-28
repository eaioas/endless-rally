import { hashInts, lerp, mulberry32, smoothstep } from '../core/rng';
import type { Land } from './land';
import { landMix, type Lands } from './lands';
import { ROAD_STEP, type Road } from './road';

/** The road runs at the bottom, this many metres below the land around it. */
export const DEPTH = 37;
/** Pieces of road that may hold one tunnel each. */
const BLOCK = 560;
/** A tunnel is put together from rings of this length. */
export const RING = 4;
const ONLY = landMix({ canyon: 1 });

export interface Tunnel {
  from: number;
  to: number;
}

/** Walls on both sides of the road in steps, and tunnels where the rock closes over it. Elsewhere there is nothing of it. */
export class Canyon {
  private readonly tunnels = new Map<number, Tunnel | null>();

  constructor(
    private readonly seed: number,
    private readonly road: Road,
    private readonly land: Land,
    private readonly lands: Lands,
    private readonly noise: (x: number, y: number) => number,
    private readonly noise2: (x: number, y: number) => number,
  ) {}

  /** How much of a canyon this place is, 0..1. */
  share(s: number): number {
    return this.lands.varied ? this.lands.value(s, ONLY) : 0;
  }

  /** How far the land rises above the bottom at d metres from the middle of the road. */
  wall(x: number, z: number, s: number, d: number): number {
    if (d >= 62) return DEPTH;
    // Narrow places and wide ones take turns; at a tunnel the walls come close.
    const near = this.closeness(s);
    const foot = lerp(lerp(12.5, 20, 0.5 + 0.5 * this.noise(s / 210, 19)), 11.5, near);
    const ragged = (this.noise(x / 36, z / 36) * 4.5 + this.noise2(x / 12, z / 12) * 1.7) * (1 - 0.75 * near);
    const e = d - foot - ragged;
    return 16 * smoothstep(0, 6.5, e) + 13 * smoothstep(11, 17.5, e) + (DEPTH - 29) * smoothstep(23, 30, e);
  }

  /** Too steep, too high or too dark for anything to grow. */
  barren(x: number, z: number, s: number, d: number): boolean {
    return this.share(s) > 0.4 && (this.wall(x, z, s, d) > 0.8 || this.inside(s) > 0);
  }

  /** 1 inside a tunnel and right in front of it, 0 a little further away. */
  private closeness(s: number): number {
    let out = 0;
    for (const t of this.near(s - 40, s + 40)) out = Math.max(out, smoothstep(36, 8, Math.max(t.from - s, s - t.to, 0)));
    return out;
  }

  /** Metres from the nearest mouth to a place inside a tunnel; 0 outside. */
  inside(s: number): number {
    for (const t of this.near(s, s)) return Math.min(s - t.from, t.to - s);
    return 0;
  }

  /** The same as a share: 0 outside, 1 from a few metres behind the mouth on. No rain and no wind there. */
  roof(s: number): number {
    return smoothstep(0, 9, this.inside(s));
  }

  *near(a: number, b: number): Generator<Tunnel> {
    if (!this.lands.varied) return;
    for (let k = Math.max(0, Math.floor(a / BLOCK) - 1); k <= Math.floor(b / BLOCK); k++) {
      const t = this.tunnelIn(k);
      if (t && t.to >= a && t.from <= b) yield t;
    }
  }

  private tunnelIn(block: number): Tunnel | null {
    let t = this.tunnels.get(block);
    if (t === undefined) this.tunnels.set(block, (t = this.dig(block)));
    return t;
  }

  /** The first drawn place without a sharp bend, a jump or a stream. */
  private dig(block: number): Tunnel | null {
    // Most of the world is no canyon: nothing is drawn there.
    if (this.share((block + 0.5) * BLOCK) < 1 && this.share((block + 1) * BLOCK) < 1) return null;
    const rng = mulberry32(hashInts(this.seed, 621, block));
    if (rng() > 0.6) return null;
    const { road } = this;
    const long = Math.round(lerp(32, 116, rng() ** 1.4) / RING) * RING;
    for (let i = 0; i < 14; i++) {
      const from = Math.round(((block + rng() * 0.8) * BLOCK) / ROAD_STEP) * ROAD_STEP;
      const to = from + long;
      if (from < 300 || this.share(from - 40) < 1 || this.share(to + 40) < 1) continue;
      road.ensureLength(to + 60);
      let fine = !road.jumps.some((j) => j.s > from - 40 && j.s < to + 30);
      // One sees the mouth before one is in it.
      for (let s = from - 36; s <= to + 14 && fine; s += ROAD_STEP) fine = Math.abs(road.curvature[Math.round(s / ROAD_STEP)]) < 1 / 70;
      for (const f of this.land.fordsNear((from + to) / 2, long)) fine &&= f.s < from - 60 || f.s > to + 60;
      if (fine) return { from, to };
    }
    return null;
  }
}
