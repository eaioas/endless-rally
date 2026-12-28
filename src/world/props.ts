import type { Obstacle } from '../physics/car';
import { clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import { PLOT_FROM } from './land';
import { ROAD_STEP } from './road';
import { newSample, type GroundSample, type Terrain } from './terrain';

export type PropKind =
  | 'spruce' | 'pine' | 'birch' | 'oak' | 'dead'
  | 'larch' | 'poplar' | 'willow' | 'rowan' | 'maple'
  | 'juniper' | 'briar' | 'log' | 'fireweed'
  | 'rock' | 'bush' | 'stump' | 'mushroom' | 'haystack'
  | 'post' | 'fence' | 'arrow' | 'tape' | 'tent' | 'banner' | 'pole'
  | 'house' | 'barn' | 'mill';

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
  const rng = mulberry32(hashInts(terrain.seed, 403, ix, iz));
  const g: GroundSample = newSample();
  for (let n = 0; n < 90; n++) {
    if (n % 15 === 14) yield;
    const x = (ix + rng()) * TILE;
    const z = (iz + rng()) * TILE;
    const [roll, size, turn, tint] = [rng(), rng(), rng() * Math.PI * 2, rng()];
    const patch = terrain.noise(x / 60 + 500, z / 60);
    const forest = terrain.noise(x / 230 + 90, z / 230);
    const kind: PropKind | null =
      patch > 0.42 && roll < 0.85 ? 'fireweed' : patch < -0.45 && roll < 0.4 ? 'juniper' : roll > 0.93 ? 'briar' : forest > 0 && roll > 0.89 ? 'log' : null;
    if (!kind) continue;
    terrain.sample(x, z, g);
    const gap = g.d - g.halfWidth;
    if (gap < (kind === 'log' ? 6 : kind === 'juniper' ? 3.4 : 2.2) || g.water > g.y - 0.25 || terrain.land.plotAt(g) !== 'wild') continue;
    const scale = lerp(0.75, 1.3, size);
    props.push({ x, y: g.y, z, turn, tint, broken: false, kind, scale, radius: 0.5 * scale, height: 0.7 * scale, type: 'soft' });
  }
}

/** Trees, rocks and bushes for one square of land, added to `props`. May be stopped at any `yield` and continued later. */
export function* scatterTile(terrain: Terrain, ix: number, iz: number, props: Prop[]): Generator<void, void> {
  const rng = mulberry32(hashInts(terrain.seed, 211, ix, iz));
  const own = mulberry32(hashInts(terrain.seed, 401, ix, iz));
  const g: GroundSample = newSample();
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
      const forest = clamp(0.34 + 0.72 * terrain.noise(x / 230 + 90, z / 230), 0.04, 0.88);
      if (roll > forest * 0.84 + 0.26) continue;
      terrain.sample(x, z, g);
      if (g.water > g.y - 0.25) continue;
      const gap = g.d - g.halfWidth;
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
      const treeChance = forest * 0.84;
      if (roll < treeChance) {
        if (gap < 4.2) continue;
        // Forests have character: spruce here, a birch grove there, old oaks on warm slopes.
        const zone = terrain.noise2(x / 300, z / 300 + 40) + (tint - 0.5) * 0.55;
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
      } else if (roll < treeChance + 0.035) {
        if (gap < 3.4) continue;
        const scale = lerp(0.4, 1.5, size * size);
        // Pebbles are only for show: hitting an invisible-looking stone would feel unfair.
        const type = scale > 0.6 ? 'solid' : 'soft';
        props.push({ ...base, kind: 'rock', scale, radius: 0.8 * scale, height: 0.8 * scale, type });
      } else if (roll < treeChance + 0.06) {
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

/** Everything placed along one stretch of road: signs, fences, villages, power lines, spectators' tape. */
export function roadsideProps(terrain: Terrain, stretch: number, rally = false): Prop[] {
  const road = terrain.road;
  const first = stretch * STRETCH;
  road.ensureLength((first + STRETCH + 24) * ROAD_STEP);
  const rng = mulberry32(hashInts(terrain.seed, 307, stretch));
  const props: Prop[] = [];

  const add = (i: number, u: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'] = 'breakable', room = 0.5) => {
    const h = road.heading[i];
    const x = road.x[i] + Math.cos(h) * u;
    const z = road.z[i] - Math.sin(h) * u;
    const g: GroundSample = newSample();
    terrain.sample(x, z, g);
    // On the inside of a hairpin the other leg of the road may be right here.
    if (g.d < g.halfWidth + room || g.water > g.y - 0.2) return;
    props.push({ x, y: g.y, z, kind, scale: 1, turn, tint: rng(), radius, height, type, broken: false });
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
      const penned = plot === 'pasture' || (plot === 'village' && n % 20 > 5);
      if (((fenced && plot === 'wild' && side === fenceSide) || penned) && Math.abs(k) < 1 / 60 && i % 2 === 0) {
        add(i, side * (hw + (plot === 'wild' ? 3.6 : PLOT_FROM + 0.6)), 'fence', road.heading[i], 0.9, 1);
      }
      if (plot === 'village' && n % 20 === 9 && Math.abs(k) < 1 / 50) {
        const roll = rng();
        const kind: PropKind = roll < 0.72 ? 'house' : roll < 0.93 ? 'barn' : 'mill';
        const u = side * (hw + 12.5 + rng() * 9);
        add(i, u, kind, road.heading[i] + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (rng() - 0.5) * 0.3, kind === 'mill' ? 2.6 : 4.4, 7, 'solid', 8);
      }
    }
    if (polesAt(terrain, i) !== 0 && i % POLE_STEP === 0) {
      add(i, polesAt(terrain, i) * (hw + 4.4), 'pole', road.heading[i], 0.2, 7, 'solid', 2);
    }
    if (crowd && Math.abs(i - crowd.index) <= 9 && i % 2 === 0) {
      add(i, crowd.side * (hw + 4.6), 'tape', road.heading[i], 0.9, 1);
    }
  }
  if (crowd) {
    const { index, side } = crowd;
    const hw = road.halfWidth[index];
    add(index - 8, side * (hw + 11.5), 'tent', road.heading[index] - (Math.PI / 2) * side, 1.7, 2.6, 'solid', 5);
    add(index + 7, side * (hw + 6.2), 'banner', road.heading[index], 0.5, 2.4, 'breakable', 2);
  }
  return props;
}
