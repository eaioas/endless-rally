import { clamp, hashInts, lerp, mulberry32, smoothstep } from '../core/rng';

/** How uneven the road is. Slopes are height per metre across the road, the rest is in metres. */
export interface Relief {
  /** Greatest lean of the road into a corner. */
  bank: number;
  /** Greatest lean that the hillside gives to a straight. */
  tilt: number;
  /** Height of the long waves. */
  wave: number;
  /** Depth of the two wheel tracks. */
  rut: number;
  /** Chance of a hole in each six metres, and the depth of the deepest one. */
  holes: number;
  holeDepth: number;
  /** Stones per metre of road; the biggest ones can be felt. */
  stones: number;
}

export type ReliefName = 'smooth' | 'country' | 'rough';
export const RELIEFS: Record<ReliefName, Relief> = {
  smooth: { bank: 0.11, tilt: 0.05, wave: 0.12, rut: 0.03, holes: 0, holeDepth: 0, stones: 1.6 },
  country: { bank: 0.18, tilt: 0.08, wave: 0.2, rut: 0.055, holes: 0.3, holeDepth: 0.09, stones: 2.8 },
  rough: { bank: 0.24, tilt: 0.11, wave: 0.32, rut: 0.085, holes: 0.62, holeDepth: 0.14, stones: 4.5 },
};

/** Something round on the road: a hole when height is negative, a stone when positive. */
export interface Dent {
  s: number;
  u: number;
  r: number;
  height: number;
}

const CELL = 6;

/** The small shape of the road surface, the same for the wheels and for the picture. */
export class RoadRelief {
  private readonly cells = new Map<number, Dent[]>();

  constructor(
    private readonly seed: number,
    private readonly noise: (x: number, y: number) => number,
    private readonly noise2: (x: number, y: number) => number,
    readonly kind: Relief,
  ) {}

  /** Slope across the road, positive = the left side is higher. */
  lean(curvature: number, hillside: number): number {
    const { bank, tilt } = this.kind;
    const corner = clamp((curvature * bank * 80) / 3, -bank, bank);
    return clamp(hillside * 0.6, -tilt, tilt) * (1 - Math.min(1, Math.abs(curvature) * 45)) - corner;
  }

  /** Height added to the even road at distance s and offset u. */
  at(s: number, u: number, halfWidth: number): number {
    const { wave } = this.kind;
    const long = wave > 0 ? wave * (0.62 * this.noise2(s / 17, 5) + 0.26 * this.noise(s / 8, 40 + u * 0.13) + 0.1 * this.noise2(s / 3.1, u * 0.5)) : 0;
    return long * smoothstep(halfWidth + 0.1, halfWidth - 0.5, Math.abs(u)) + this.small(s, u, halfWidth);
  }

  /** Depth of the wheel tracks alone, zero or below. */
  ruts(s: number, u: number): number {
    const track = Math.abs(Math.abs(u + 0.25 * this.noise(s / 23, 3)) - 0.98);
    return track > 0.48 ? 0 : -this.kind.rut * (0.55 + 0.45 * this.noise2(s / 11, u > 0 ? 7 : 12)) * smoothstep(0.48, 0.08, track);
  }

  /** The part of it that is ruts, holes and stones. */
  small(s: number, u: number, halfWidth: number): number {
    const { holes, stones } = this.kind;
    const inside = smoothstep(halfWidth + 0.1, halfWidth - 0.5, Math.abs(u));
    if (inside <= 0) return 0;
    let y = this.ruts(s, u);
    if (holes > 0 || stones > 0) {
      const c = Math.floor(s / CELL);
      for (let k = c - 1; k <= c + 1; k++) {
        for (const d of this.dents(k)) {
          const q = ((s - d.s) ** 2 + (u - d.u) ** 2) / (d.r * d.r);
          if (q < 1) y += d.height * (1 - q) * (d.height < 0 ? 1.25 - 0.25 * (1 - q) : 1);
          else if (d.height < 0 && q < 2) y -= d.height * 0.12 * (1 - Math.abs(q - 1.4) / 0.6);
        }
      }
    }
    return y * inside;
  }

  /** Holes and the stones big enough to feel, for one short piece of road. */
  dents(cell: number): Dent[] {
    let out = this.cells.get(cell);
    if (out) return out;
    out = [];
    const { holes, holeDepth, stones } = this.kind;
    const rng = mulberry32(hashInts(this.seed, 977, cell));
    // Broken stretches alternate with better ones.
    const worn = clamp(0.5 + 0.9 * this.noise(cell / 14, 61), 0, 1.3);
    // The very start stays even, so a parked car does not stand in a hole.
    if (cell > 9 && rng() < holes * worn) {
      const n = rng() < 0.35 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const deep = 0.45 + 0.55 * rng();
        out.push({ s: (cell + rng()) * CELL, u: (rng() * 2 - 1) * 2.5, r: lerp(0.42, 0.85, deep), height: -holeDepth * deep });
      }
    }
    if (cell > 9 && rng() < stones * 0.07) {
      const size = rng();
      // The middle and the edges: wheels have pushed them out of the tracks.
      const u = rng() < 0.4 ? (rng() - 0.5) * 0.7 : (rng() < 0.5 ? 1 : -1) * lerp(1.7, 3.1, rng());
      out.push({ s: (cell + rng()) * CELL, u, r: lerp(0.16, 0.3, size), height: lerp(0.05, 0.1, size) });
    }
    if (this.cells.size > 3000) this.cells.clear();
    this.cells.set(cell, out);
    return out;
  }
}
