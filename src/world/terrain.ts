import { createNoise2D } from 'simplex-noise';
import { hashInts, lerp, mulberry32, smoothstep } from '../core/rng';
import { Canyon, DEPTH } from './canyon';
import { City } from './city';
import { Crossings } from './crossings';
import { DeedPlan } from './deeds';
import { Land } from './land';
import { Lands, landMix, type LandLook } from './lands';
import { RELIEFS, RoadRelief, type ReliefName } from './relief';
import { ROAD_STEP, Road, type RoadHit } from './road';
import { Sea } from './sea';

/** How far from the centreline the ground is shaped by the road. */
export const ROAD_REACH = 62;
const SCAN = 4;
const SANDY = landMix({ desert: 1 });
const BUILT = landMix({ city: 1 });

export interface GroundSample extends RoadHit {
  y: number;
  halfWidth: number;
  /** Height of the water surface, or -Infinity on dry land. */
  water: number;
  /** Height of the ground itself: under a bridge it lies far below `y`. */
  floor?: number;
}

export const newSample = (): GroundSample => ({ y: 0, d: 0, u: 0, s: 0, halfWidth: 0, water: -Infinity });

/**
 * Ground height for both physics and graphics: hills from noise, cut and filled around the road.
 */
export class Terrain {
  readonly road: Road;
  readonly land: Land;
  readonly lands: Lands;
  readonly canyon: Canyon;
  readonly sea: Sea;
  readonly city: City;
  /** Bridges and waterfalls; only in a free drive. */
  readonly crossings: Crossings | null;
  readonly deeds: DeedPlan | null;
  readonly relief: RoadRelief;
  private readonly wet = { level: -Infinity };
  readonly noise: (x: number, y: number) => number;
  readonly noise2: (x: number, y: number) => number;
  private readonly tmp: GroundSample = newSample();
  private readonly tmp2: GroundSample = newSample();

  constructor(
    readonly seed: number,
    relief: ReliefName = 'country',
    /** Free driving: the road leads through different countries. */
    varied = false,
    /** Slides, radars and jumps along the road; the jumps change its shape. */
    eventful = false,
  ) {
    this.lands = new Lands(seed, varied);
    this.noise = createNoise2D(mulberry32(hashInts(seed, 7)));
    this.noise2 = createNoise2D(mulberry32(hashInts(seed, 8)));
    const town = (s: number) => this.lands.value(Math.max(0, s), BUILT);
    this.road = varied
      ? new Road(seed, (x, z, s) => Sea.lower(City.level(this.hills(x, z), town(s)), this.lands.coast(s)), (s) => Math.max(this.lands.coast(s), town(s)))
      : new Road(seed, (x, z) => this.hills(x, z));
    this.land = new Land(seed, this.road, this.lands);
    this.canyon = new Canyon(seed, this.road, this.land, this.lands, this.noise, this.noise2);
    this.sea = new Sea(seed, this.road, this.land, this.lands, this.noise, this.noise2);
    this.city = new City(seed, this.road, this.lands, this.noise);
    this.crossings = varied ? new Crossings(seed, this.road, this.land, this.lands, this.canyon, (x, z) => this.hills(x, z), this.noise) : null;
    this.deeds = eventful ? new DeedPlan(seed, this.road, this.land, this.lands, this.canyon, this.crossings, this.sea, this.city, (x, z) => this.natural(x, z)) : null;
    this.land.vacant = (a, b) => !this.crossings?.busy(a - 60, b + 60) && !this.deeds?.occupied(a, b);
    this.relief = new RoadRelief(seed, this.noise, this.noise2, RELIEFS[relief]);
  }

  hills(x: number, z: number): number {
    return (
      26 * this.noise(x / 620, z / 620) +
      8 * this.noise2(x / 210, z / 210) +
      2.2 * this.noise(x / 74 + 31, z / 74)
    );
  }

  private wild(x: number, z: number): number {
    const y = this.hills(x, z) + 0.5 * this.noise2(x / 17, z / 17);
    if (!this.lands.varied) return y;
    const s = this.road.indexAtZ(z) * ROAD_STEP;
    const coast = this.lands.coast(s);
    if (coast > 0) return Sea.lower(y, coast) + this.sea.swell(x, z, this.lands.look(s).sea) * this.sea.share(s);
    const town = this.city.share(s);
    if (town > 0) return City.level(y, town);
    const sand = this.lands.value(s, SANDY);
    return sand > 0 ? y + this.dunes(x, z, this.lands.look(s).desert) * sand : y;
  }

  /** Waves of sand with sharp crests, gentle on one side and steep on the other. */
  private dunes(x: number, z: number, look: LandLook['desert']): number {
    const bend = this.noise(x / 170 + 60, z / 170) * 34;
    const wave = ((x * 0.8 + z * 0.6 + bend) / 92) % 1;
    const t = wave < 0 ? wave + 1 : wave;
    const crest = t < 0.72 ? (t / 0.72) ** 1.7 : (1 - t) / 0.28;
    const high = 0.55 + 0.45 * this.noise2(x / 130 + 9, z / 210);
    return crest * high * (look === 'dunes' ? 15 : 3);
  }

  /** How much of the ruts, holes and stones a road has here: none at a ford, few on the ice. */
  uneven(s: number): number {
    return this.land.dry(s) * (1 - 0.85 * this.sea.share(s)) * (1 - 0.4 * this.city.share(s)) * (this.crossings ? this.crossings.steady(s) : 1);
  }

  /** Distance along the road judged by Z alone, to ask in which country a place lies. */
  routeAt(z: number): number {
    this.road.ensureZ(z);
    return this.road.indexAtZ(z) * ROAD_STEP;
  }

  height(x: number, z: number): number {
    return this.sample(x, z, this.tmp).y;
  }

  sample(x: number, z: number, out: GroundSample): GroundSample {
    this.dry(x, z, out);
    const s = out.d < ROAD_REACH ? out.s : this.road.indexAtZ(z) * ROAD_STEP;
    out.y = this.land.shape(x, z, out.y, s, out.d, out.halfWidth, this.wet);
    out.water = this.wet.level;
    if (this.deeds && out.d > out.halfWidth + 3) out.y = this.deeds.shape(x, z, out.y, s, out.d, out.halfWidth);
    out.floor = out.y;
    this.crossings?.shape(x, z, s, out);
    return out;
  }

  /** Height of the land without railways and other works. */
  private natural(x: number, z: number): number {
    const out = this.dry(x, z, this.tmp2);
    const s = out.d < ROAD_REACH ? out.s : this.road.indexAtZ(z) * ROAD_STEP;
    return this.land.shape(x, z, out.y, s, out.d, out.halfWidth, { level: 0 });
  }

  /** Ground before lakes and streams are dug into it. */
  private dry(x: number, z: number, out: GroundSample): GroundSample {
    const road = this.road;
    road.ensureZ(z + ROAD_REACH + 40);
    out.d = Infinity;
    out.u = Infinity;
    out.s = 0;
    out.halfWidth = 3.5;
    const gorge = this.lands.varied ? this.canyon.share(road.indexAtZ(z) * ROAD_STEP) : 0;

    // Scan nearby points coarsely: find the closest, and a smooth average height of all of them.
    const from = road.indexAtZ(z - ROAD_REACH);
    const to = Math.min(road.x.length - 1, road.indexAtZ(z + ROAD_REACH) + 1);
    let best = Infinity;
    let bestIndex = -1;
    let sum = 0;
    let weights = 0;
    for (let i = from - (from % SCAN); i <= to; i += SCAN) {
      const dx = road.x[i] - x;
      const dz = road.z[i] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) {
        best = d2;
        bestIndex = i;
      }
      const near = 1 / (d2 + 80);
      const w = near * near * near;
      sum += road.y[i] * w;
      weights += w;
    }
    if (bestIndex < 0 || best > (ROAD_REACH + 8) ** 2) {
      if (bestIndex >= 0) out.d = Math.sqrt(best);
      out.y = this.wild(x, z) + gorge * DEPTH;
      return out;
    }

    road.project(x, z, bestIndex, out);
    if (out.d >= ROAD_REACH) {
      out.y = this.wild(x, z) + gorge * DEPTH;
      return out;
    }
    const i = Math.min(Math.floor(out.s / ROAD_STEP), road.x.length - 2);
    const t = out.s / ROAD_STEP - i;
    const hw = lerp(road.halfWidth[i], road.halfWidth[i + 1], t);
    out.halfWidth = hw;
    const ice = this.sea.share(out.s);
    const town = this.city.share(out.s);

    let y = sum / weights;
    if (out.d < 16) {
      const k = lerp(road.curvature[i], road.curvature[i + 1], t);
      // Corners lean towards the inside, straights follow the hillside.
      const lean = this.relief.lean(k, lerp(road.hillside[i], road.hillside[i + 1], t)) * (1 - 0.9 * ice) * (1 - 0.6 * town) * (this.crossings ? this.crossings.steady(out.s) : 1);
      const surface = lerp(road.y[i], road.y[i + 1], t) + lean * out.u * smoothstep(16, hw + 1, out.d) + (out.d < hw + 0.1 ? this.relief.at(out.s, out.u, hw) * this.uneven(out.s) + (this.deeds ? this.deeds.surface(out.s, out.u, hw) : 0) : 0);
      y = lerp(surface, y, smoothstep(9, 16, out.d));
    }
    // A shallow ditch marks the edge of the road.
    const edge = out.d - hw;
    if (edge > 0.3 && edge < 4) y -= 0.26 * smoothstep(0.3, 1.6, edge) * smoothstep(4, 2, edge) * (1 - ice) * (1 - town);
    if (ice > 0) y += ice * this.sea.bank(out.s, out.u, edge, this.lands.look(out.s).sea);

    // On the road itself the wild hills do not matter.
    out.y = out.d <= hw + 2.5 ? y : lerp(y, this.wild(x, z), smoothstep(hw + 2.5, ROAD_REACH, out.d));
    if (gorge > 0 && out.d > 6) out.y += gorge * this.canyon.wall(x, z, out.s, out.d);
    return out;
  }
}
