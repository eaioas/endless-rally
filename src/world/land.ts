import { COLD, HOT, landMix, type LandMix, type LandName, type Lands } from './lands';
import { clamp, hashInts, lerp, mulberry32, smoothstep } from '../core/rng';
import { ROAD_STEP, type Road } from './road';

export interface Lake {
  x: number;
  z: number;
  radius: number;
  level: number;
  phase: number;
}

/** A stream crossing the road. */
export interface Ford {
  s: number;
  x: number;
  z: number;
  /** Direction of the stream; the water comes from the positive end. */
  dx: number;
  dz: number;
  level: number;
  phase: number;
}

/** How likely lakes and fords are in every country. */
const LAKES: LandMix = { forest: 0.62, steppe: 0.3, lakes: 0.98, taiga: 0.6, red: 0.1, desert: 0.3, jungle: 0.5, canyon: 0, sea: 0, city: 0, savanna: 0.42 };
const FORDS: LandMix = { forest: 0.92, steppe: 0.6, lakes: 1, taiga: 0.95, red: 0.35, desert: 0, jungle: 1, canyon: 0.5, sea: 0, city: 0, savanna: 0.4 };

const DRYSHOD = landMix({ sea: 1, city: 1 });
/** Nobody lives there any more. */
const EMPTY = landMix({ city: 1 });

export type Plot = 'wild' | 'meadow' | 'wheat' | 'sunflower' | 'pasture' | 'hay' | 'village';

/** In a free drive every so many pairs of plots there is one settlement: on average one in ten kilometres. */
const REGION = 40;
/** The nearest it comes to the end of its region, so that two of them never stand side by side. */
const APART = 6;
/** The same for one that makes up for an empty region: so far from the next one, in pairs of plots of 256 m. */
const CLOSE = 9;

const LAKE_BLOCK = 900;
const FORD_BLOCK = 1300;
export const PLOT_LENGTH = 128;
/** Plots start this far from the edge of the road and end there. */
export const PLOT_FROM = 5;
export const PLOT_TO = 50;
export const STREAM_HALF = 4.2;
export const STREAM_REACH = 170;

/** Distance from the lake's centre as a share of its wavy shoreline: 1 = the water's edge. */
export function lakeShare(l: Lake, x: number, z: number): number {
  const dx = x - l.x;
  const dz = z - l.z;
  return Math.hypot(dx, dz) / shoreRadius(l, Math.atan2(dx, dz));
}

export function shoreRadius(l: Lake, a: number): number {
  const p = l.phase;
  return l.radius * (1 + 0.16 * Math.sin(2 * a + p) + 0.09 * Math.sin(3 * a + p * 2.3) + 0.05 * Math.sin(5 * a + p * 4.1));
}

/** Sideways wander of a stream; straight where it meets the road. */
export const streamBend = (f: Ford, t: number) => 9 * Math.sin(t / 34 + f.phase) * smoothstep(12, 60, Math.abs(t));
export const streamLevel = (f: Ford, t: number) => f.level + t * 0.016;

/** What is beside the road in countries with habits of their own; the forest has the original mixture. */
const FIELDS: Partial<Record<LandName, [Plot, number][]>> = {
  steppe: [['wheat', 0.27], ['sunflower', 0.15], ['pasture', 0.13], ['hay', 0.14], ['meadow', 0.17]],
  lakes: [['meadow', 0.34], ['pasture', 0.1], ['hay', 0.05]],
  taiga: [['meadow', 0.12]],
  red: [],
  desert: [],
  jungle: [],
  canyon: [],
  sea: [],
  city: [],
  savanna: [],
};

/** Lakes, streams and fields. They follow from the finished road and never change its shape. */
export class Land {
  private readonly lakes = new Map<number, Lake | null>();
  private readonly fords = new Map<number, Ford | null>();
  private readonly plots = new Map<number, Plot>();
  /** The same without the settlements that came later. */
  private readonly origins = new Map<number, Plot>();
  /** The settlement that came later to each region, or -1 where nothing is missing or nothing fits. */
  private readonly latecomers = new Map<number, number>();
  /** The one that makes up for a region before that has none at all. */
  private readonly strays = new Map<number, number>();
  /**
   * Is there room for houses between two places along the road: no bridge, no slide, no find? Set by the terrain, which knows them.
   * They were there first: whoever asks for this must have decided about them without the later settlements.
   */
  vacant: (a: number, b: number) => boolean = () => true;
  private readonly parts = new Map<number, { lakes: Lake[]; fords: Ford[] }>();
  private lastPart = NaN;
  private last: { lakes: Lake[]; fords: Ford[] } = { lakes: [], fords: [] };

  constructor(
    private readonly seed: number,
    private readonly road: Road,
    private readonly lands: Lands,
  ) {}

  lakeIn(block: number): Lake | null {
    if (block < 0) return null;
    let lake = this.lakes.get(block);
    if (lake === undefined) this.lakes.set(block, (lake = this.findLake(block)));
    return lake;
  }

  fordIn(block: number): Ford | null {
    if (block < 0) return null;
    let ford = this.fords.get(block);
    if (ford === undefined) this.fords.set(block, (ford = this.findFord(block)));
    return ford;
  }

  /** Lakes and fords that may shape the ground here. Asked for every point of land, so the answers are kept. */
  private around(s: number): { lakes: Lake[]; fords: Ford[] } {
    const k = Math.floor(s / 64);
    if (k === this.lastPart) return this.last;
    let part = this.parts.get(k);
    if (!part) {
      part = { lakes: [...this.lakesNear(k * 64 + 32, 292)], fords: [...this.fordsNear(k * 64 + 32, 432)] };
      this.parts.set(k, part);
    }
    this.lastPart = k;
    this.last = part;
    return part;
  }

  /** How close a lake is, 0..1: in the desert everything green grows there. */
  oasis(x: number, z: number, s: number): number {
    let out = 0;
    for (const l of this.around(s).lakes) out = Math.max(out, smoothstep(2.1, 1.25, lakeShare(l, x, z)));
    return out;
  }

  /** 0 at a ford, 1 away from it: the road there is smooth, so in winter the ice has no steps. */
  dry(s: number): number {
    let out = 1;
    for (const f of this.around(s).fords) out = Math.min(out, smoothstep(16, 34, Math.abs(f.s - s)));
    return out;
  }

  *lakesNear(s: number, reach = LAKE_BLOCK): Generator<Lake> {
    for (let b = Math.floor((s - reach) / LAKE_BLOCK); b <= Math.floor((s + reach) / LAKE_BLOCK); b++) {
      const l = this.lakeIn(b);
      if (l) yield l;
    }
  }

  *fordsNear(s: number, reach = 400): Generator<Ford> {
    for (let b = Math.floor((s - reach) / FORD_BLOCK); b <= Math.floor((s + reach) / FORD_BLOCK); b++) {
      const f = this.fordIn(b);
      if (f) yield f;
    }
  }

  /** Is there a sea or a town within so many metres? Lakes and streams do not reach into them. */
  private salty(s: number, reach: number): boolean {
    return this.lands.varied && [s - reach, s, s + reach].some((at) => this.lands.value(Math.max(0, at), DRYSHOD) > 0);
  }

  private findLake(block: number): Lake | null {
    const rng = mulberry32(hashInts(this.seed, 601, block));
    if (rng() > this.lands.value((block + 0.5) * LAKE_BLOCK, LAKES)) return null;
    const { road } = this;
    const s = Math.max(260, (block + rng()) * LAKE_BLOCK);
    if (this.salty(s, 260)) return null;
    const radius = lerp(26, 62, rng());
    const first = rng() < 0.5 ? 1 : -1;
    const gap = radius * 1.32 + 17 + rng() * 22;
    const phase = rng() * 6.28;
    road.ensureLength(s + 700);
    const h = road.at(road.heading, s);
    for (const side of [first, -first]) {
      const x = road.at(road.x, s) + Math.cos(h) * gap * side;
      const z = road.at(road.z, s) - Math.sin(h) * gap * side;
      let clear = Infinity;
      let level = Infinity;
      const i = Math.round(s / ROAD_STEP);
      for (let k = Math.max(0, i - 200); k < i + 200; k++) {
        const d = Math.hypot(road.x[k] - x, road.z[k] - z);
        clear = Math.min(clear, d);
        if (d < radius + 60) level = Math.min(level, road.y[k]);
      }
      // Two lakes at different heights must not run into each other.
      const last = this.lakeIn(block - 1);
      const apart = last ? Math.hypot(last.x - x, last.z - z) : Infinity;
      if (clear > radius * 1.32 + 12 && apart > (radius + (last?.radius ?? 0)) * 1.6) return { x, z, radius, level: level - 1.5, phase };
    }
    return null;
  }

  private findFord(block: number): Ford | null {
    const rng = mulberry32(hashInts(this.seed, 602, block));
    if (rng() > this.lands.value((block + 0.5) * FORD_BLOCK, FORDS)) return null;
    const { road } = this;
    const phase = rng() * 6.28;
    const skew = (rng() - 0.5) * 0.5;
    for (let attempt = 0; attempt < 50; attempt++) {
      const s = Math.round(Math.max(420, (block + rng()) * FORD_BLOCK) / ROAD_STEP) * ROAD_STEP;
      if (this.salty(s, 60)) continue;
      road.ensureLength(s + 400);
      const i = s / ROAD_STEP;
      let calm = true;
      for (let k = i - 14; k <= i + 14 && calm; k++) {
        const level = Math.abs(k - i) > 5 || Math.abs(road.y[k + 1] - road.y[k]) / ROAD_STEP < 0.035;
        calm = level && Math.abs(road.curvature[k]) < 1 / 130;
      }
      if (!calm || road.jumps.some((j) => Math.abs(j.s - s) < 80)) continue;
      const a = road.heading[i] + Math.PI / 2 + skew;
      const up = rng() < 0.5 ? 1 : -1;
      if (this.meetsLake(s, road.x[i], road.z[i], Math.sin(a), Math.cos(a))) continue;
      return { s, x: road.x[i], z: road.z[i], dx: Math.sin(a) * up, dz: Math.cos(a) * up, level: road.y[i] - 0.08, phase };
    }
    return null;
  }

  /** Would a stream through this point cut into a lake? */
  private meetsLake(s: number, x: number, z: number, dx: number, dz: number): boolean {
    for (const l of this.lakesNear(s, 700)) {
      const px = l.x - x;
      const pz = l.z - z;
      const t = clamp(px * dx + pz * dz, -STREAM_REACH, STREAM_REACH);
      if (Math.hypot(px - dx * t, pz - dz * t) < l.radius * 1.5 + 45) return true;
    }
    return false;
  }

  /** What grows on one side of a stretch of road. side: 1 = left, -1 = right. */
  plot(index: number, side: number): Plot {
    const key = index * 2 + (side > 0 ? 1 : 0);
    let plot = this.plots.get(key);
    if (!plot) this.plots.set(key, (plot = this.came(index >> 1) ? 'village' : this.origin(index, side)));
    return plot;
  }

  /** The same before the later settlements were founded. Events and bridges only know this: so they stay where they have always been. */
  origin(index: number, side: number): Plot {
    const key = index * 2 + (side > 0 ? 1 : 0);
    let plot = this.origins.get(key);
    if (!plot) this.origins.set(key, (plot = this.choosePlot(index, side)));
    return plot;
  }

  /** Did a settlement come to this pair of plots later than the others? */
  came(twin: number): boolean {
    if (!this.lands.varied || twin < 1) return false;
    const region = Math.floor(twin / REGION);
    const first = this.firstPlace(region);
    if (twin < first) return twin === this.stray(region, first, twin);
    return twin >= first + APART && twin === this.latecomer(region, first, twin);
  }

  /**
   * Where the first six places of a region were canyon, water or a dead town, the next good one is taken. Again nobody looks further
   * ahead than `upTo`; -1 = none so far.
   */
  private latecomer(region: number, first: number, upTo: number): number {
    const known = this.latecomers.get(region);
    if (known !== undefined) return known;
    for (let t = first; t < first + APART; t++) if (this.roomy(t)) return this.keep(this.latecomers, region, -1);
    return this.search(this.latecomers, region, first + APART, (region + 1) * REGION - 1, upTo);
  }

  /** In a region without any settlement the next one makes up for it, as long as its own is not too close. */
  private stray(region: number, first: number, upTo: number): number {
    const known = this.strays.get(region);
    if (known !== undefined) return known;
    if (region === 0) return -1;
    const before = this.firstPlace(region - 1);
    for (let t = before; t < before + APART; t++) if (this.roomy(t)) return this.keep(this.strays, region, -1);
    if (this.latecomer(region - 1, before, region * REGION - 1) >= 0) return this.keep(this.strays, region, -1);
    return this.search(this.strays, region, region * REGION, first - CLOSE, upTo);
  }

  private search(kept: Map<number, number>, region: number, from: number, to: number, upTo: number): number {
    for (let t = from; t <= Math.min(to, upTo); t++) if (this.roomy(t) && this.vacant(t * 2 * PLOT_LENGTH, (t + 1) * 2 * PLOT_LENGTH)) return this.keep(kept, region, t);
    return upTo >= to ? this.keep(kept, region, -1) : -1;
  }

  private keep(kept: Map<number, number>, region: number, seat: number): number {
    kept.set(region, seat);
    return seat;
  }

  private firstPlace(region: number): number {
    return region * REGION + APART + Math.floor(mulberry32(hashInts(this.seed, 605, region))() * (REGION - APART * 2));
  }

  /** The plot under a point given by its position relative to the road. */
  plotAt(g: { s: number; u: number; d: number; halfWidth: number }): Plot {
    const gap = g.d - g.halfWidth;
    if (!(gap > PLOT_FROM && gap < PLOT_TO)) return 'wild';
    return this.plot(Math.floor(g.s / PLOT_LENGTH), g.u > 0 ? 1 : -1);
  }

  /**
   * Does the settlement of this region stand on this pair of plots? It is the first one without water from a drawn place on.
   * Only what lies behind that place is looked at: to ask further ahead would lay kilometres of road at once.
   */
  private settled(twin: number): boolean {
    const first = this.firstPlace(Math.floor(twin / REGION));
    if (twin < first || twin >= first + APART) return false;
    for (let t = first; t < twin; t++) if (this.roomy(t)) return false;
    return this.roomy(twin);
  }

  private roomy(twin: number): boolean {
    // Half in the snow and half among palms nobody builds a town.
    for (const k of [twin * 2, twin * 2 + 2]) {
      const hot = this.lands.value(k * PLOT_LENGTH, HOT);
      if ((hot > 0 && hot < 1) || this.lands.at(k * PLOT_LENGTH) === 'canyon' || this.lands.value(k * PLOT_LENGTH, EMPTY) > 0) return false;
      // On the ice there may be a station, but not on the shore.
      const cold = this.lands.value(k * PLOT_LENGTH, COLD);
      if (cold > 0 && cold < 1) return false;
    }
    return [twin * 2, twin * 2 + 1].every((k) => !this.fordAt(k) && ![1, -1].some((side) => this.lakeBeside((k + 0.5) * PLOT_LENGTH, side)));
  }

  private fordAt(index: number): boolean {
    const s = (index + 0.5) * PLOT_LENGTH;
    for (const f of this.fordsNear(s)) if (Math.abs(f.s - s) < PLOT_LENGTH / 2 + 30) return true;
    return false;
  }

  private choosePlot(index: number, side: number): Plot {
    if (index < 2) return 'wild';
    const s = (index + 0.5) * PLOT_LENGTH;
    if (this.fordAt(index)) return 'wild';
    const country = this.lands.at(s);
    // Villages span two stretches and both sides of the road.
    const twin = index >> 1;
    if (this.lands.varied) {
      if (this.settled(twin)) return 'village';
    } else if (mulberry32(hashInts(this.seed, 603, twin))() < 0.085) return this.lakeBeside(s, side) ? 'meadow' : 'village';
    const roll = mulberry32(hashInts(this.seed, 604, index, side))();
    const table = FIELDS[country];
    let left = roll;
    if (table) {
      for (const [name, share] of table) {
        if (left < share) return name !== 'wild' && name !== 'meadow' && this.lakeBeside(s, side) ? 'meadow' : name;
        left -= share;
      }
      return 'wild';
    }
    const kind: Plot =
      roll < 0.46 ? 'wild' : roll < 0.63 ? 'meadow' : roll < 0.75 ? 'wheat' : roll < 0.82 ? 'sunflower' : roll < 0.92 ? 'pasture' : 'hay';
    return kind !== 'wild' && kind !== 'meadow' && this.lakeBeside(s, side) ? 'meadow' : kind;
  }

  private lakeBeside(s: number, side: number): boolean {
    const { road } = this;
    const h = road.at(road.heading, s);
    for (const l of this.lakesNear(s, 300)) {
      const dx = l.x - road.at(road.x, s);
      const dz = l.z - road.at(road.z, s);
      const ahead = dx * Math.sin(h) + dz * Math.cos(h);
      const left = dx * Math.cos(h) - dz * Math.sin(h);
      if (Math.sign(left) === side && Math.abs(ahead) < PLOT_LENGTH / 2 + l.radius * 1.4) return true;
    }
    return false;
  }

  /**
   * Digs lakes and streams into finished ground. Returns the new height; `water.level` receives the
   * height of the water surface here, or -Infinity on dry land.
   */
  shape(x: number, z: number, y: number, s: number, d: number, halfWidth: number, water: { level: number }): number {
    water.level = -Infinity;
    const { lakes, fords } = this.around(s);
    for (const l of lakes) {
      const reach = l.radius * 3.4;
      if (Math.abs(x - l.x) > reach || Math.abs(z - l.z) > reach) continue;
      const q = lakeShare(l, x, z);
      if (q > 2.6) continue;
      let ground: number;
      if (q < 1) {
        ground = l.level - 0.05 - 2.6 * Math.pow(1 - q * q, 0.7);
        water.level = l.level;
      } else {
        const bank = lerp(l.level, Math.max(y, l.level + 0.7), smoothstep(1, 1.6, q));
        ground = lerp(bank, y, smoothstep(1.6, 2.6, q));
      }
      y = lerp(y, ground, smoothstep(halfWidth + 3, halfWidth + 13, d));
    }
    for (const f of fords) {
      const px = x - f.x;
      const pz = z - f.z;
      const t = px * f.dx + pz * f.dz;
      if (Math.abs(t) > STREAM_REACH) continue;
      const across = Math.abs(px * f.dz - pz * f.dx - streamBend(f, t));
      if (across > 60) continue;
      const fade = smoothstep(STREAM_REACH, STREAM_REACH - 45, Math.abs(t));
      const half = STREAM_HALF * (0.35 + 0.65 * fade);
      const level = streamLevel(f, t);
      const wide = 9 + clamp(Math.abs(y - level) * 1.7, 0, 38);
      const bed = level - 0.5 * smoothstep(half, half * 0.4, across);
      const valley = lerp(bed, y, smoothstep(half, half + wide, across));
      // On the road itself only a shallow dip remains, easy to drive through.
      const dip = y - 0.36 * smoothstep(half + 3.5, half * 0.5, across);
      const wild = smoothstep(halfWidth + 0.8, halfWidth + 7, d);
      if (across < half + 0.6 && fade > 0.02) {
        // On the road the water follows its slope and thins out to nothing at the banks,
        // so in winter the ice has no step for the car to hit.
        const film = y - 0.08 - 0.32 * smoothstep(half - 1.4, half + 0.6, across);
        water.level = lerp(film, level, wild);
      }
      y = lerp(dip, lerp(y, valley, fade), wild);
    }
    return y;
  }
}
