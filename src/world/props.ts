import type { Obstacle } from '../physics/car';
import { clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import type { FindKind } from './deeds';
import { PLOT_FROM } from './land';
import type { LandMix } from './lands';
import { ROAD_STEP } from './road';
import { ROAD_REACH, newSample, type GroundSample, type Terrain } from './terrain';
import { settle, settlementAt } from './settlement';
import type { Season } from './climate';

export type PropKind =
  | 'spruce' | 'pine' | 'birch' | 'oak' | 'dead'
  | 'larch' | 'poplar' | 'willow' | 'rowan' | 'maple'
  | 'juniper' | 'briar' | 'log' | 'fireweed' | 'mesa'
  | 'rock' | 'bush' | 'stump' | 'mushroom' | 'haystack'
  | 'post' | 'fence' | 'arrow' | 'tape' | 'tent' | 'banner' | 'pole'
  | 'house' | 'barn' | 'mill'
  | 'izba' | 'cottage' | 'church' | 'shed' | 'well' | 'woodpile' | 'garden' | 'apple' | 'picket' | 'laundry' | 'lamp' | 'snowman' | 'tractor'
  | 'dacha' | 'shop' | 'farmhouse' | 'stilt' | 'chalet' | 'barrack' | 'saloon' | 'sawmill' | 'silo' | 'windpump' | 'tower' | 'headframe' | 'lighthouse'
  | 'greenhouse' | 'stall' | 'logstack' | 'bale' | 'boat' | 'nets' | 'barrel' | 'cart' | 'pylon' | 'beehive' | 'flowerbed' | 'parasol' | 'pumpkins'
  | 'xmasTree' | 'rink' | 'snowFort'
  | FindKind | 'findSign' | 'slab' | 'warn' | 'cone' | 'fallen' | 'busStop' | 'tunnel' | 'festoon'
  | 'archStart' | 'archEnd' | 'leg' | 'radar' | 'flag' | 'mark10' | 'mark20' | 'mark30' | 'mark40' | 'mark50' | 'mark60' | 'mail'
  | 'long400' | 'long500' | 'long600' | 'long700' | 'long800' | 'long900' | 'long1000'
  | 'samovar' | 'goose' | 'rocket' | 'busHouse' | 'ship' | 'saucer' | 'dolls' | 'boot' | 'bigPumpkin' | 'dino' | 'toadstool' | 'bigCat';

export interface Prop extends Obstacle {
  kind: PropKind;
  scale: number;
  /** Rotation around the vertical axis. */
  turn: number;
  /** 0..1, shifts the colour a little so a forest does not look cloned. */
  tint: number;
  /** Set by the graphics when a breakable prop is knocked over: 0..1 and the direction it falls. */
  fall?: number;
  fallTurn?: number;
}

export const TILE = 96;
/** Points per stretch of road: 128 m. */
export const STRETCH = 64;
const CELL = 8;

export const tileKey = (ix: number, iz: number) => `${ix},${iz}`;

/** Habits of every country: how much wood there is, which trees prefer it, how many and how big the stones are. */
const WOODS: LandMix = { forest: 1, steppe: 0.2, lakes: 0.78, taiga: 1.4, red: 0.07 };
const NORTHERN: LandMix = { forest: 0, steppe: -0.45, lakes: -0.12, taiga: 0.55, red: 0.1 };
const STONY: LandMix = { forest: 0.035, steppe: 0.015, lakes: 0.035, taiga: 0.06, red: 0.11 };
const BOULDERS: LandMix = { forest: 1, steppe: 0.8, lakes: 1, taiga: 1.3, red: 2.3 };

/** Some trees of the four old kinds become others. The place and size stay, so the world does not shift. */
function variety(terrain: Terrain, kind: PropKind, x: number, z: number, gap: number, roll: number): PropKind {
  const grove = terrain.noise(x / 150 + 300, z / 150);
  if (kind === 'spruce' || kind === 'pine') return roll < clamp(0.1 + grove * 0.9, 0, 0.6) ? 'larch' : kind;
  if (kind !== 'birch' && kind !== 'oak') return kind;
  if (roll < 0.6) {
    // Willows lean over water: look a few steps around for some.
    const g = newSample();
    for (const [dx, dz] of [[11, 0], [-11, 0], [0, 11], [0, -11]]) if (terrain.sample(x + dx, z + dz, g).water > g.y) return 'willow';
  }
  if (roll > (gap < 40 ? 0.76 : 0.9)) return 'rowan';
  if (grove < -0.12 && roll < 0.42) return 'poplar';
  return roll < (kind === 'oak' ? 0.5 : 0.2) + grove * 0.5 ? 'maple' : kind;
}

/** Bushes, tall flowers and fallen trunks between the trees, from their own dice. */
function* undergrowth(terrain: Terrain, ix: number, iz: number, props: Prop[]): Generator<void, void> {
  const country = terrain.lands.at(terrain.routeAt((iz + 0.5) * TILE));
  const rng = mulberry32(hashInts(terrain.seed, 403, ix, iz));
  const g: GroundSample = newSample();
  for (let n = 0; n < 90; n++) {
    if (n % 15 === 14) yield;
    const x = (ix + rng()) * TILE;
    const z = (iz + rng()) * TILE;
    const [roll, size, turn, tint] = [rng(), rng(), rng() * Math.PI * 2, rng()];
    const patch = terrain.noise(x / 60 + 500, z / 60);
    const forest = terrain.noise(x / 230 + 90, z / 230);
    // Bare rock and open steppe leave little room for bushes.
    if (country === 'red' ? tint > 0.22 : country === 'steppe' && tint > 0.5) continue;
    const kind: PropKind | null =
      patch > 0.42 && roll < 0.85 ? 'fireweed' : patch < -0.45 && roll < 0.4 ? 'juniper' : roll > 0.93 ? 'briar' : forest > 0 && roll > 0.89 ? 'log' : null;
    if (!kind) continue;
    terrain.sample(x, z, g);
    const gap = g.d - g.halfWidth;
    if (gap < (kind === 'log' ? 6 : kind === 'juniper' ? 3.4 : 2.2) || g.water > g.y - 0.25 || terrain.land.plotAt(g) !== 'wild' || terrain.deeds?.taken(x, z, g.s, g.d)) continue;
    const scale = lerp(0.75, 1.3, size);
    props.push({ x, y: g.y, z, turn, tint, broken: false, kind, scale, radius: 0.5 * scale, height: 0.7 * scale, type: 'soft' });
  }
}

/** Red towers of rock that stand far from the road and can be seen from miles away. */
function mesas(terrain: Terrain, ix: number, iz: number, s: number, props: Prop[]) {
  if (terrain.lands.value(s, { forest: 0, steppe: 0, lakes: 0, taiga: 0, red: 1 }) < 0.7) return;
  const rng = mulberry32(hashInts(terrain.seed, 407, ix, iz));
  if (rng() > 0.42) return;
  const x = (ix + 0.2 + rng() * 0.6) * TILE;
  const z = (iz + 0.2 + rng() * 0.6) * TILE;
  const g = terrain.sample(x, z, newSample());
  if (g.d < 42) return;
  const scale = lerp(0.6, 1.7, rng() ** 1.5);
  props.push({ x, y: g.y - 1, z, kind: 'mesa', scale, turn: rng() * 6.28, tint: rng(), radius: 9.5 * scale, height: 20 * scale, type: 'solid', broken: false });
}

/** Trees, rocks and bushes for one square of land, added to `props`. May be stopped at any `yield` and continued later. */
export function* scatterTile(terrain: Terrain, ix: number, iz: number, props: Prop[]): Generator<void, void> {
  const rng = mulberry32(hashInts(terrain.seed, 211, ix, iz));
  const own = mulberry32(hashInts(terrain.seed, 401, ix, iz));
  const g: GroundSample = newSample();
  const { lands } = terrain;
  const s = terrain.routeAt((iz + 0.5) * TILE);
  const [woods, northern, stony, boulders] = [WOODS, NORTHERN, STONY, BOULDERS].map((table) => lands.value(s, table));
  if (lands.varied) mesas(terrain, ix, iz, s, props);
  for (let cz = 0; cz < TILE; cz += CELL) {
    yield;
    for (let cx = 0; cx < TILE; cx += CELL) {
      const x = ix * TILE + cx + rng() * CELL;
      const z = iz * TILE + cz + rng() * CELL;
      const roll = rng();
      const size = rng();
      const turn = rng() * Math.PI * 2;
      const tint = rng();
      const other = own();
      const forest = clamp(0.34 + 0.72 * terrain.noise(x / 230 + 90, z / 230), 0.04, 0.88) * Math.min(woods, 1.12);
      if (roll > forest * 0.84 + 0.26) continue;
      terrain.sample(x, z, g);
      if (g.water > g.y - 0.25) continue;
      const gap = g.d - g.halfWidth;
      if (terrain.deeds?.taken(x, z, g.d < ROAD_REACH ? g.s : s, g.d)) continue;
      const base = { x, y: g.y, z, turn, tint, broken: false };
      const plot = terrain.land.plotAt(g);
      if (plot !== 'wild') {
        if (plot === 'hay' && roll < 0.07 && gap > 9) {
          props.push({ ...base, kind: 'haystack', scale: lerp(0.8, 1.2, size), radius: 1.5, height: 2.4, type: 'solid' });
        } else if (plot === 'meadow' && roll < 0.05) {
          props.push({ ...base, kind: 'bush', scale: lerp(0.5, 0.9, size), radius: 0.5, height: 0.6, type: 'soft' });
        }
        continue;
      }
      const treeChance = Math.min(0.8, forest * 0.84);
      if (roll < treeChance) {
        if (gap < 4.2) continue;
        // Forests have character: spruce here, a birch grove there, old oaks on warm slopes.
        const zone = terrain.noise2(x / 300, z / 300 + 40) + (tint - 0.5) * 0.55 + northern;
        const pick = (size * 7.3 + tint * 3.1) % 1;
        if (pick < 0.13) {
          const scale = lerp(0.22, 0.42, size);
          if (zone > -0.1) props.push({ ...base, kind: 'spruce', scale, radius: 0.5, height: 1.5, type: 'soft' });
          else props.push({ ...base, kind: 'bush', scale: scale * 2.4, radius: 0.5, height: 0.8, type: 'soft' });
          continue;
        }
        let kind: PropKind = pick > 0.965 ? 'dead' : zone > 0.28 ? 'spruce' : zone > 0.02 ? 'pine' : zone > -0.38 ? 'birch' : 'oak';
        kind = variety(terrain, kind, x, z, gap, other);
        const scale = lerp(0.75, 1.45, size);
        props.push({ ...base, kind, scale, radius: (kind === 'oak' ? 0.42 : 0.3) * scale, height: 6 * scale, type: 'solid' });
      } else if (roll < treeChance + stony) {
        const scale = lerp(0.4, 1.5, size * size) * boulders;
        if (gap < 3.4 + Math.max(0, scale - 1.5) * 1.6) continue;
        // Pebbles are only for show: hitting an invisible-looking stone would feel unfair.
        const type = scale > 0.6 ? 'solid' : 'soft';
        props.push({ ...base, kind: 'rock', scale, radius: 0.8 * scale, height: 0.8 * scale, type });
      } else if (roll < treeChance + stony + 0.025) {
        if (gap < 3 || forest < 0.3) continue;
        if (tint < 0.5) props.push({ ...base, kind: 'stump', scale: lerp(0.8, 1.3, size), radius: 0.35, height: 0.45, type: 'soft' });
        else props.push({ ...base, kind: 'mushroom', scale: lerp(0.8, 1.5, size), radius: 0.1, height: 0.2, type: 'soft' });
      } else {
        if (gap < 1.8 || roll > treeChance + 0.2) continue;
        const scale = lerp(0.5, 1.1, size);
        props.push({ ...base, kind: 'bush', scale, radius: 0.6 * scale, height: 0.8 * scale, type: 'soft' });
      }
    }
  }
  yield* undergrowth(terrain, ix, iz, props);
}

export const POLE_STEP = 18;

/** Side of the road that carries the power line at this point, 0 = none. Runs last about 800 m. */
export function polesAt(terrain: Terrain, i: number): number {
  const roll = mulberry32(hashInts(terrain.seed, 311, Math.floor(i / 396)))();
  return roll < 0.28 ? 1 : roll < 0.56 ? -1 : 0;
}

export interface Crowd {
  index: number;
  /** Always the outside of the corner, beyond the line a sliding car takes. */
  side: number;
  people: number;
}

/** Where people come to watch: slow corners and jumps. At a timed rally there are many more of them. */
export function crowdSpot(terrain: Terrain, stretch: number, rally: boolean): Crowd | null {
  if (stretch < 1) return null;
  const { road, land } = terrain;
  const first = stretch * STRETCH;
  road.ensureLength((first + STRETCH + 24) * ROAD_STEP);
  const rng = mulberry32(hashInts(terrain.seed, 313, stretch));
  if (rng() > (rally ? 0.95 : 0.36)) return null;
  let index = -1;
  let peak = 1 / 52;
  for (let i = first + 10; i < first + STRETCH - 10; i++) {
    if (Math.abs(road.curvature[i]) > peak) {
      peak = Math.abs(road.curvature[i]);
      index = i;
    }
  }
  let side = index >= 0 ? -Math.sign(road.curvature[index]) : 0;
  if (index < 0) {
    const jump = road.jumps.find((j) => j.s > (first + 10) * ROAD_STEP && j.s < (first + STRETCH - 10) * ROAD_STEP && j.height > 0.9);
    if (!jump) return null;
    index = Math.round(jump.s / ROAD_STEP) + 5;
    side = rng() < 0.5 ? 1 : -1;
  }
  const s = index * ROAD_STEP;
  for (const f of land.fordsNear(s)) if (Math.abs(f.s - s) < 40) return null;
  return { index, side, people: Math.round(lerp(6, rally ? 22 : 14, rng())) };
}

/** Half the width of the arches over a stretch for slides; wider than any road. */
export const ARCH = 6;
/** From the edge of the road to the middle of a radar board. */
const RADAR_OUT = 1.9;

/** What one can run into at a find: left, forward (towards the road), radius, height. */
const FIND_BODY: Record<FindKind, [number, number, number, number][]> = {
  oldBus: [[-2.9, 0, 1.3, 3], [-1, 0, 1.3, 3], [1, 0, 1.3, 3], [2.9, 0, 1.3, 3]],
  stones: Array.from({ length: 9 }, (_, i) => [Math.sin(i * 0.698) * 4.8, Math.cos(i * 0.698) * 4.8, 0.6, 3]),
  beacon: [[0, 0, 2, 13]],
  biplane: [[0, 0, 1.1, 2.4], [0, 2, 0.8, 2.4], [0, -2.4, 0.7, 2]],
  treeHouse: [[0, 0, 0.9, 8]],
  piano: [[0, 0, 1.1, 1.5]],
  giant: [[-1.8, 0, 1.7, 3], [0.6, 0, 1.9, 3], [2.8, 0, 1.2, 2]],
  door: [[-0.75, 0, 0.2, 2.6], [0.75, 0, 0.2, 2.6]],
  oldTrain: [[-3.2, 0, 1.3, 3], [-1, 0, 1.3, 3], [1.2, 0, 1.3, 3], [3.4, 0, 1.2, 3]],
  chair: [[-1.6, 1.6, 0.4, 7], [1.6, 1.6, 0.4, 7], [-1.6, -1.6, 0.4, 7], [1.6, -1.6, 0.4, 7]],
};

/** Everything that belongs to the events on this stretch: arches, boards, signs, tunnels, finds. */
function deedProps(terrain: Terrain, first: number, props: Prop[]) {
  const { road } = terrain;
  const deeds = terrain.deeds!;
  const g: GroundSample = newSample();
  const stand = (x: number, z: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'], tint = 0.5) =>
    props.push({ x, y: terrain.sample(x, z, g).y, z, kind, scale: 1, turn, tint, radius, height, type, broken: false });
  const mine = (s: number) => s >= first * ROAD_STEP && s < (first + STRETCH) * ROAD_STEP;
  const put = (s: number, u: number, kind: PropKind, turn: number, radius = 0.01, height = 1, type: Prop['type'] = 'soft', tint = 0.5) => {
    if (!mine(s)) return;
    const h = road.at(road.heading, s);
    stand(road.at(road.x, s) + Math.cos(h) * u, road.at(road.z, s) - Math.sin(h) * u, kind, h + turn, radius, height, type, tint);
  };
  const edge = (s: number) => road.at(road.halfWidth, s);
  /** A warning on the right, seen in time. */
  const warn = (s: number) => put(s, -(edge(s) + 1.3), 'warn', Math.PI, 0.18, 2, 'breakable');
  for (const d of deeds.between(first * ROAD_STEP - 100, (first + STRETCH) * ROAD_STEP + 100)) {
    const hw = edge(d.from);
    switch (d.kind) {
      case 'drift':
        for (const [s, kind] of [[d.from, 'archStart'], [d.to, 'archEnd']] as const) {
          put(s, 0, kind, 0);
          for (const side of [ARCH, -ARCH]) put(s, side, 'leg', 0, 0.35, 5, 'solid');
        }
        put(d.from, 0, `long${Math.round(d.to - d.from)}` as PropKind, Math.PI);
        break;
      case 'radar':
        put(d.from, -(hw + RADAR_OUT), 'radar', Math.PI, 0.2, 3, 'breakable');
        break;
      case 'jump':
        for (const side of [1, -1]) put(d.from, side * (hw + 0.9), 'flag', (side * Math.PI) / 2, 0.15, 3, 'breakable');
        for (let n = 1; n <= 6; n++) put(d.from + n * 10, (n % 2 ? 1 : -1) * (edge(d.from + n * 10) + 1.4), `mark${n * 10}` as PropKind, Math.PI, 0.2, 1.4, 'breakable');
        break;
      case 'traffic':
        put(d.to - 8, -(edge(d.to - 8) + 3.9), 'busStop', Math.PI / 2, 1.3, 2.6, 'solid');
        break;
      case 'herd':
        warn(d.from - 50);
        break;
      case 'tree': {
        // Roots in the ditch, crown on one half of the road. Only what lies beside the road is hard.
        const s = (d.from + d.to) / 2;
        const e = edge(s);
        warn(s - 60);
        put(s, d.side * (e + 5), 'fallen', (-d.side * Math.PI) / 2, 1.1, 2.2, 'solid', d.id % 2 ? 0.2 : 0.8);
        for (const [u, r] of [[3, 0.55], [1.5, 0.5]]) put(s, d.side * (e + u), 'leg', 0, r, 1, 'solid');
        for (const u of [0.4, 1.9, 3.2]) put(s, d.side * (e - u), 'leg', 0, 1.25, 1.6, 'soft');
        for (const [ds, u] of [[-5, 0.6], [-6.5, 1.9], [-5.5, 3.1]]) put(s + ds, d.side * (e - u), 'cone', 0, 0.25, 0.8, 'breakable');
        break;
      }
      case 'wash':
        warn(d.from - 45);
        for (let s = d.from + 4; s < d.to; s += 8) put(s, d.side * (edge(s) - 0.7), 'cone', 0, 0.25, 0.8, 'breakable');
        break;
      case 'train': {
        const rail = d.rail!;
        for (const [m, turn] of [[0, 0], [rail.length, Math.PI]]) {
          const x = rail.at(rail.x, m);
          const z = rail.at(rail.z, m);
          if (!mine(m === 0 ? d.from : d.to - 1)) continue;
          // The portal looks along the track, the hill lies behind it.
          stand(x, z, 'tunnel', rail.heading(m) + turn, 0.01, 1, 'soft');
          const h = rail.heading(m) + turn;
          for (const [side, back] of [[4.4, 2], [-4.4, 2], [4.4, 7], [-4.4, 7], [0, 14]]) stand(x + Math.cos(h) * side - Math.sin(h) * back, z - Math.sin(h) * side - Math.cos(h) * back, 'leg', h, 2.8, 6, 'solid');
        }
        break;
      }
    }
  }
  for (const f of deeds.findsBetween(first * ROAD_STEP - 40, (first + STRETCH) * ROAD_STEP + 40)) {
    put(f.s - 12, f.side * (edge(f.s - 12) + 1.6), 'findSign', Math.PI, 0.15, 2, 'breakable', f.side > 0 ? 0 : 1);
    if (!mine(f.s)) continue;
    // Flat stones lead from the road to the place.
    const [px, pz] = [f.pad.x - f.pad.gateX, f.pad.z - f.pad.gateZ];
    const way = Math.hypot(px, pz);
    for (let m = 2.6, i = 0; m < way - f.pad.radius; m += 2.1, i++) {
      const bend = Math.sin(m * 0.55 + f.id) * 0.5;
      stand(f.pad.gateX + (px * m + pz * bend) / way, f.pad.gateZ + (pz * m - px * bend) / way, 'slab', i * 2.4 + f.id, 0.01, 0.1, 'soft', ((i * 37) % 10) / 10);
    }
    const turn = road.at(road.heading, f.s) - (f.side * Math.PI) / 2;
    stand(f.pad.x, f.pad.z, f.kind, turn, 0.01, 1, 'soft', (f.id * 0.37) % 1);
    for (const [left, ahead, r, h] of FIND_BODY[f.kind]) stand(f.pad.x + Math.cos(turn) * left + Math.sin(turn) * ahead, f.pad.z - Math.sin(turn) * left + Math.cos(turn) * ahead, 'leg', turn, r, h, 'solid');
  }
}

/** Everything placed along one stretch of road: signs, fences, villages, power lines, spectators' tape. */
export function roadsideProps(terrain: Terrain, stretch: number, rally = false, season: Season = 'summer'): Prop[] {
  const road = terrain.road;
  const first = stretch * STRETCH;
  road.ensureLength((first + STRETCH + 24) * ROAD_STEP);
  const rng = mulberry32(hashInts(terrain.seed, 307, stretch));
  const props: Prop[] = [];

  const add = (i: number, u: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'] = 'breakable', room = 0.5, scale = 1, tint = rng()) => {
    const h = road.heading[i];
    const x = road.x[i] + Math.cos(h) * u;
    const z = road.z[i] - Math.sin(h) * u;
    const g: GroundSample = newSample();
    terrain.sample(x, z, g);
    // On the inside of a hairpin the other leg of the road may be right here.
    if (g.d < g.halfWidth + room || g.water > g.y - 0.2) return;
    // Fences, poles and houses make room for a railway or a find, but not the ones at the edge of the road.
    if (g.d > g.halfWidth + 3 && terrain.deeds?.taken(x, z, g.s, g.d, radius)) return;
    props.push({ x, y: g.y, z, kind, scale, turn, tint, radius: radius * scale, height: height * scale, type, broken: false });
  };

  const fenced = rng() < 0.2;
  const fenceSide = rng() < 0.5 ? 1 : -1;
  const { land } = terrain;
  const plots = { left: land.plot(stretch, 1), right: land.plot(stretch, -1) };
  const crowd = crowdSpot(terrain, stretch, rally);
  for (let n = 0; n < STRETCH; n++) {
    const i = first + n;
    const k = road.curvature[i];
    const hw = road.halfWidth[i];
    const outside = k > 0 ? -1 : 1;
    const sharp = Math.abs(k) > 1 / 62;
    if (sharp && i % 5 === 0) {
      add(i, outside * (hw + 2.3), 'arrow', road.heading[i] + (k > 0 ? 0 : Math.PI), 0.35, 1.3);
    } else if (!sharp && i % 14 === 0) {
      add(i, hw + 1.5, 'post', road.heading[i], 0.16, 0.9);
      add(i, -hw - 1.5, 'post', road.heading[i], 0.16, 0.9);
    }
    for (const side of [1, -1]) {
      const plot = side > 0 ? plots.left : plots.right;
      const penned = plot === 'pasture';
      if (((fenced && plot === 'wild' && side === fenceSide) || penned) && Math.abs(k) < 1 / 60 && i % 2 === 0) {
        add(i, side * (hw + (plot === 'wild' ? 3.6 : PLOT_FROM + 0.6)), 'fence', road.heading[i], 0.9, 1);
      }
    }
    if (polesAt(terrain, i) !== 0 && i % POLE_STEP === 0) {
      add(i, polesAt(terrain, i) * (hw + 4.4), 'pole', road.heading[i], 0.2, 7, 'solid', 2);
    }
    if (crowd && Math.abs(i - crowd.index) <= 9 && i % 2 === 0) {
      add(i, crowd.side * (hw + 4.6), 'tape', road.heading[i], 0.9, 1);
    }
  }
  if (plots.left === 'village' || plots.right === 'village') {
    // The whole place is laid out at once; this stretch takes its own part of it.
    const place = settlementAt(terrain, stretch, STRETCH);
    road.ensureLength((place.middle + STRETCH + 24) * ROAD_STEP);
    settle(terrain, place, season, (i, u, kind, turn, radius, height, type, room, scale, tint) => {
      if (i < first || i >= first + STRETCH || (u !== 0 && (u > 0 ? plots.left : plots.right) !== 'village')) return;
      add(i, u, kind, turn, radius, height, type, room, scale, tint);
    });
  }
  if (terrain.deeds) deedProps(terrain, first, props);
  if (crowd) {
    const { index, side } = crowd;
    const hw = road.halfWidth[index];
    add(index - 8, side * (hw + 11.5), 'tent', road.heading[index] - (Math.PI / 2) * side, 1.7, 2.6, 'solid', 5);
    add(index + 7, side * (hw + 6.2), 'banner', road.heading[index], 0.5, 2.4, 'breakable', 2);
  }
  return props;
}
