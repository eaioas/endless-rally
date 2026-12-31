import type { Vector3 } from 'three';
import { lerp, smoothstep } from '../core/rng';
import type { Ground, Obstacle } from '../physics/car';
import { SURFACES, mixSurface, type Surface, type SurfaceName } from '../physics/surfaces';
import { Climate, groundSnow, roadState, type ClimateOptions, type RoadState } from './climate';
import { BODILESS, STRETCH, TILE, roadsideProps, scatterTile, tileKey, type Prop } from './props';
import type { ReliefName } from './relief';
import { ROAD_STEP } from './road';
import { Twisters } from './twisters';
import { Terrain, newSample, type GroundSample } from './terrain';
import type { Touch } from './year';

/** The driveable world: the terrain plus everything standing on it. Works without graphics. */
export class World implements Ground {
  readonly terrain: Terrain;
  readonly climate: Climate;
  readonly twisters = new Twisters(this);
  /** Forces one surface everywhere, for testing the handling. */
  surfaceOverride: SurfaceName | null = null;

  private readonly tiles = new Map<string, { ix: number; iz: number; props: Prop[] }>();
  private readonly stretches = new Map<number, Prop[]>();
  private readonly hit: GroundSample = newSample();
  private readonly spot: GroundSample = newSample();
  private readonly road1: Surface = { ...SURFACES.gravel };
  private readonly wild: Surface = { ...SURFACES.grass };
  /** Things placed by a game mode, such as the posts of the finish arch. */
  readonly extras: Obstacle[] = [];
  private nearby: Obstacle[] = [];
  private nearX = Infinity;
  private nearZ = Infinity;

  private readonly touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
  private readonly frost: Surface = { ...SURFACES.ice };
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };

  constructor(
    readonly seed: number,
    climate?: ClimateOptions,
    /** A timed rally: more spectators along the road. */
    readonly rally = false,
    relief?: ReliefName,
  ) {
    this.terrain = new Terrain(seed, relief, climate?.lively ?? false, (climate?.lively && climate.deeds) ?? false);
    this.climate = new Climate(seed, climate, climate?.lively ? this.terrain.lands : null);
  }

  height(x: number, z: number): number {
    const g = this.terrain.sample(x, z, this.spot);
    // Ice carries the car across frozen lakes and streams.
    return g.water > g.y && this.frozen(z) ? g.water : g.y;
  }

  /** Water is ice in the heart of winter. */
  frozen(z: number): boolean {
    return this.climate.winter(this.routeAt(z)) > 0.6;
  }

  water(x: number, z: number): number {
    const g = this.terrain.sample(x, z, this.spot);
    return g.water > -Infinity && !this.frozen(z) ? g.water : -Infinity;
  }

  normal(x: number, z: number, out: Vector3): Vector3 {
    const e = 0.25;
    const dx = this.height(x + e, z) - this.height(x - e, z);
    const dz = this.height(x, z + e) - this.height(x, z - e);
    return out.set(-dx, 2 * e, -dz).normalize();
  }

  bump(x: number, z: number): number {
    return 0.6 * this.terrain.noise(x * 0.9, z * 0.9) + 0.4 * this.terrain.noise2(x * 2.3, z * 2.3);
  }

  /** Distance along the road judged by Z alone: continuous everywhere, good enough for seasons. */
  routeAt(z: number): number {
    const road = this.terrain.road;
    road.ensureZ(z + 4);
    const i = Math.min(road.indexAtZ(z), road.x.length - 2);
    const span = road.z[i + 1] - road.z[i];
    return (i + Math.max(0, Math.min(1, (z - road.z[i]) / span))) * ROAD_STEP;
  }

  roadState(s: number, out: RoadState): RoadState {
    roadState(this.climate, this.terrain.noise, this.terrain.noise2, s, out);
    const washed = this.terrain.deeds?.washed(s) ?? 0;
    if (washed > 0) {
      // Bare clay after the flood; in winter it is frozen.
      const cold = this.climate.winter(s);
      out.mud = Math.max(out.mud, washed * 0.8 * (1 - cold));
      out.wet = Math.max(out.wet, washed * (1 - cold));
      out.ice = Math.max(out.ice, washed * 0.55 * cold);
    }
    // The plough leaves bare ice, the wind covers it with snow again. In the polar summer water stands on it.
    const sea = this.terrain.sea.share(s);
    if (sea > 0) {
      out.snow = lerp(out.snow, 1, sea);
      out.ice = lerp(out.ice, lerp(0.25, 0.95, smoothstep(-0.35, 0.3, this.terrain.noise(s / 85, 91))), sea);
      out.wet = lerp(out.wet, 0.62 * this.climate.touch(s, this.touch).melt, sea);
    }
    // Asphalt does not turn into mud.
    out.mud *= 1 - this.terrain.city.paved(s);
    // There is no earth on a bridge.
    if (this.terrain.crossings) out.mud *= this.terrain.crossings.steady(s);
    // Nothing falls through the roof of a tunnel: no puddles, no snow, no leaves.
    const roof = this.roof(s);
    if (roof > 0) for (const k of ['wet', 'mud', 'snow', 'ice', 'leaves'] as const) out[k] *= 1 - roof;
    return out;
  }

  /** Rock overhead, 0..1: in a tunnel, or under a cliff that leans over the road. */
  roof(s: number): number {
    return Math.max(this.terrain.canyon.roof(s), this.terrain.crossings?.roof(s) ?? 0);
  }

  snowAt(x: number, z: number): number {
    return groundSnow(this.climate.winter(this.routeAt(z)), this.terrain.noise2, x, z);
  }

  surface(x: number, z: number, out: Surface): Surface {
    if (this.surfaceOverride) return Object.assign(out, SURFACES[this.surfaceOverride]);
    const g = this.terrain.sample(x, z, this.hit);
    const edge = g.d - g.halfWidth;
    if (g.water > g.y) return Object.assign(out, this.frozen(z) ? SURFACES.ice : SURFACES.ford);
    const bridge = this.terrain.crossings?.bridgeAt(g.s);
    if (edge > (bridge ? 1 : 0.6)) return this.offRoad(x, z, out);
    const st = this.roadState(g.s, this.state);
    const r = this.road1;
    mixSurface(SURFACES.gravel, SURFACES.dirt, st.dirt, r);
    const { dry, wet } = this.climate.nature(g.s);
    if (dry > 0) mixSurface(r, SURFACES.sand, dry * this.sandy(g.s), r);
    if (wet > 0) mixSurface(r, SURFACES.clay, wet, r);
    if (bridge) mixSurface(r, bridge.look === 'rope' ? SURFACES.planks : SURFACES.asphalt, 1, r);
    const paved = this.terrain.city.paved(g.s);
    if (paved > 0) mixSurface(r, SURFACES.asphalt, paved, r);
    r.mu *= (1 - 0.1 * st.wet) * (1 - 0.06 * st.leaves);
    mixSurface(r, SURFACES.mud, st.mud, r);
    mixSurface(r, SURFACES.snow, st.snow, r);
    const sea = this.terrain.sea.share(g.s);
    mixSurface(r, sea > 0 ? mixSurface(SURFACES.ice, SURFACES.seaIce, sea, this.frost) : SURFACES.ice, st.ice, r);
    if (edge < -0.3 || bridge) return Object.assign(out, r);
    return mixSurface(r, this.offRoad(x, z, this.wild), smoothstep(-0.3, 0.6, edge), out);
  }

  /** How deep the wind has covered the road with sand, 0..1: firm stretches and drifts take turns. */
  private sandy(s: number): number {
    return lerp(0.6, 1, smoothstep(-0.2, 0.3, this.terrain.noise(s / 90, 83)));
  }

  private offRoad(x: number, z: number, out: Surface): Surface {
    mixSurface(SURFACES.grass, SURFACES.deepSnow, this.snowAt(x, z), out);
    const s = this.routeAt(z);
    const sea = this.terrain.sea.share(s);
    // The snow over the ice is thin and hard, and on blue ice there is hardly any.
    if (sea > 0) return mixSurface(out, this.terrain.lands.look(s).sea === 'glass' ? SURFACES.seaIce : SURFACES.snow, sea, out);
    const { dry } = this.climate.nature(s);
    // Around an oasis there is grass again.
    return dry > 0 ? mixSurface(out, SURFACES.deepSand, dry * (1 - this.terrain.land.oasis(x, z, s)), out) : out;
  }

  /** Friction on the centreline ahead: lets the autopilot and the par times respect ice and mud. */
  gripAhead(s: number): number {
    if (this.surfaceOverride) return SURFACES[this.surfaceOverride].mu;
    const st = this.roadState(s, this.state);
    let mu = lerp(SURFACES.gravel.mu, SURFACES.dirt.mu, st.dirt) * (1 - 0.1 * st.wet) * (1 - 0.06 * st.leaves);
    const { dry, wet } = this.climate.nature(s);
    mu = lerp(lerp(mu, SURFACES.sand.mu, dry * this.sandy(s)), SURFACES.clay.mu, wet);
    mu = lerp(mu, SURFACES.asphalt.mu, this.terrain.city.paved(s));
    const bridge = this.terrain.crossings?.bridgeAt(s);
    if (bridge) mu = SURFACES[bridge.look === 'rope' ? 'planks' : 'asphalt'].mu * (1 - 0.1 * st.wet);
    mu = lerp(mu, SURFACES.mud.mu, st.mud);
    mu = lerp(mu, SURFACES.snow.mu, st.snow);
    return lerp(mu, lerp(SURFACES.ice.mu, SURFACES.seaIce.mu, this.terrain.sea.share(s)), st.ice);
  }

  /** Name for the display only. */
  surfaceName(x: number, z: number): SurfaceName {
    if (this.surfaceOverride) return this.surfaceOverride;
    const g = this.terrain.sample(x, z, this.hit);
    if (g.water > g.y) return this.frozen(z) ? 'ice' : 'ford';
    const { dry, wet } = this.climate.nature(g.d < 60 ? g.s : this.routeAt(z));
    const [sand, clay] = [dry > 0.5, wet > 0.5];
    const sea = this.terrain.sea.share(g.d < 60 ? g.s : this.routeAt(z)) > 0.5;
    if (g.d > g.halfWidth) return sea ? (this.terrain.lands.look(this.routeAt(z)).sea === 'glass' ? 'seaIce' : 'snow') : this.snowAt(x, z) > 0.5 ? 'deepSnow' : sand ? 'deepSand' : 'grass';
    const st = this.roadState(g.s, this.state);
    if (st.ice > 0.4) return sea ? 'seaIce' : 'ice';
    if (st.snow > 0.5) return 'snow';
    if (st.mud > 0.45) return 'mud';
    const bridge = this.terrain.crossings?.bridgeAt(g.s);
    if (bridge) return bridge.look === 'rope' ? 'planks' : 'asphalt';
    if (this.terrain.city.paved(g.s) > 0.5) return 'asphalt';
    if (sand) return 'sand';
    if (clay) return 'clay';
    return st.dirt > 0.5 ? 'dirt' : 'gravel';
  }

  /** Where on the road is this point? d is Infinity when the road is far away. */
  locate(x: number, z: number, out: GroundSample): GroundSample {
    return this.terrain.sample(x, z, out);
  }

  /** Distance along the road, even when the car has wandered far off it. */
  progress(x: number, z: number): number {
    const g = this.terrain.sample(x, z, this.hit);
    if (g.d < 60) return g.s;
    return this.terrain.road.indexAtZ(z) * ROAD_STEP;
  }

  tileProps(ix: number, iz: number): Prop[] {
    const key = tileKey(ix, iz);
    let tile = this.tiles.get(key);
    if (!tile) {
      for (const _ of this.settleTile(ix, iz));
      tile = this.tiles.get(key)!;
    }
    return tile.props;
  }

  /** The same, little by little: the picture asks for far tiles long before the car gets there. */
  *settleTile(ix: number, iz: number): Generator<void, void> {
    const key = tileKey(ix, iz);
    if (this.tiles.has(key)) return;
    const props: Prop[] = [];
    yield* scatterTile(this.terrain, ix, iz, props);
    // Somebody may have needed the tile at once in the meantime.
    if (!this.tiles.has(key)) this.tiles.set(key, { ix, iz, props });
  }

  stretchProps(index: number): Prop[] {
    let props = this.stretches.get(index);
    if (!props) {
      const s = (index >> 1) * 2 * STRETCH * ROAD_STEP + STRETCH * ROAD_STEP;
      // The rainy season of the savanna is a kind of autumn for those who live there.
      props = roadsideProps(this.terrain, index, this.rally, this.climate.touch(s, this.touch).rains > 0.5 ? 'autumn' : this.climate.seasonAt(s));
      this.stretches.set(index, props);
    }
    return props;
  }

  /** Does anything that grows or stands on the land come closer to a point than this, metres? */
  crowded(x: number, z: number, room: number): boolean {
    for (const dx of [-room, room]) for (const dz of [-room, room]) for (const p of this.tileProps(Math.floor((x + dx) / TILE), Math.floor((z + dz) / TILE))) if (Math.hypot(p.x - x, p.z - z) < room + p.radius) return true;
    return false;
  }

  /** Things close to a point that a car can feel. Refreshed every few metres of travel. */
  obstacles(x: number, z: number): readonly Obstacle[] {
    if (Math.abs(x - this.nearX) > 6 || Math.abs(z - this.nearZ) > 6) {
      this.nearX = x;
      this.nearZ = z;
      this.nearby = [];
      const R = 17;
      const take = (p: Obstacle) => {
        // A point under the car would hold it like a bush does, and in a tunnel there is one every four metres.
        if (p.radius >= BODILESS && Math.abs(p.x - x) < R && Math.abs(p.z - z) < R) this.nearby.push(p);
      };
      for (let iz = Math.floor((z - R) / TILE); iz <= Math.floor((z + R) / TILE); iz++)
        for (let ix = Math.floor((x - R) / TILE); ix <= Math.floor((x + R) / TILE); ix++)
          this.tileProps(ix, iz).forEach(take);
      this.extras.forEach(take);
      const road = this.terrain.road;
      const from = Math.floor(road.indexAtZ(z - R) / STRETCH);
      const to = Math.floor((road.indexAtZ(z + R) + 1) / STRETCH);
      for (let k = from; k <= to; k++) this.stretchProps(k).forEach(take);
    }
    return this.nearby;
  }

  /** Forgets props that are far behind, so an endless drive does not eat memory. */
  prune(x: number, z: number, keep: number) {
    for (const [key, t] of this.tiles) {
      if (Math.abs((t.ix + 0.5) * TILE - x) > keep || Math.abs((t.iz + 0.5) * TILE - z) > keep) this.tiles.delete(key);
    }
    const road = this.terrain.road;
    for (const k of this.stretches.keys()) {
      const i = Math.min(k * STRETCH, road.x.length - 1);
      if (Math.abs(road.z[i] - z) > keep || Math.abs(road.x[i] - x) > keep * 2) this.stretches.delete(k);
    }
  }
}
