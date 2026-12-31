import { hashInts, lerp, mulberry32 } from '../core/rng';
import { shoreRadius, type Lake } from './land';
import type { LandName } from './lands';
import type { Prop, PropKind } from './props';
import { ROAD_STEP, type Road } from './road';
import { newSample, type GroundSample, type Terrain } from './terrain';

/**
 * Homes of animals that can be seen themselves: a stork's nest on a pole of the power line, mounds with a hole in them,
 * the lodge of a beaver, the rock of an eagle in a canyon. Only in a free drive; they stand on dice of their own and move nothing else.
 */
const NESTS: Partial<Record<LandName, number>> = { forest: 0.3, steppe: 0.2, lakes: 0.4 };
const LODGES: Partial<Record<LandName, number>> = { lakes: 0.75, taiga: 0.4, forest: 0.35 };
/** How often a stretch has holes on one side: a whole town of marmots or meerkats, or one badger. */
const HOLES: Partial<Record<LandName, number>> = { steppe: 0.24, forest: 0.09, desert: 0.2 };

/** The point of the road closest to a lake, how far away it is, and in which direction it lies, seen from the water. */
export interface Shore {
  i: number;
  d: number;
  angle: number;
}
const shores = new WeakMap<Lake, Shore>();
export function shoreOf(road: Road, lake: Lake): Shore {
  let shore = shores.get(lake);
  if (shore) return shore;
  road.ensureZ(lake.z + 260);
  const middle = road.indexAtZ(lake.z);
  shore = { i: middle, d: Infinity, angle: 0 };
  for (let i = Math.max(0, middle - 110); i < Math.min(road.x.length, middle + 110); i++) {
    const [dx, dz] = [road.x[i] - lake.x, road.z[i] - lake.z];
    const d = Math.hypot(dx, dz);
    if (d < shore.d) shore = { i, d, angle: Math.atan2(dx, dz) };
  }
  shores.set(lake, shore);
  return shore;
}

/** Lakes whose nearest point of the road lies on this stretch. */
export function* lakesOn(terrain: Terrain, first: number, length: number): Generator<{ lake: Lake; shore: Shore }> {
  for (const lake of terrain.land.lakesNear((first + length / 2) * ROAD_STEP, 460)) {
    const shore = shoreOf(terrain.road, lake);
    if (shore.i >= first && shore.i < first + length) yield { lake, shore };
  }
}

/** A point at the lake: 1 = right at the water's edge, less = in the water. */
export const atShore = (lake: Lake, angle: number, share: number) => {
  const r = shoreRadius(lake, angle) * share;
  return { x: lake.x + Math.sin(angle) * r, z: lake.z + Math.cos(angle) * r };
};

/** Height of the flat top of an eagle's rock, at a size of 1. */
export const CRAG = 2.2;

export function denProps(terrain: Terrain, first: number, length: number, props: Prop[]) {
  const { road, land, lands } = terrain;
  const k = first / length;
  const country = lands.at((first + length / 2) * ROAD_STEP);
  const g: GroundSample = newSample();
  const put = (kind: PropKind, x: number, y: number, z: number, scale: number, turn: number, tint: number, radius = 0.01, height = 0.2, type: Prop['type'] = 'soft') => props.push({ x, y, z, kind, scale, turn, tint, radius, height, type, broken: false });

  // A rock that stands by itself at the edge of the road, where the floor of the canyon is level.
  if (terrain.canyon.share((first + length / 2) * ROAD_STEP) === 1) {
    const rng = mulberry32(hashInts(terrain.seed, 861, k));
    const [roll, at, side, u] = [rng(), first + 8 + Math.floor(rng() * (length - 16)), rng() < 0.5 ? 1 : -1, 3.2 + rng() * 2];
    const [scale, turn, tint] = [lerp(0.9, 1.15, rng()), rng() * 6.28, rng()];
    const s = at * ROAD_STEP;
    const across = side * (road.halfWidth[at] + u);
    const [x, z] = [road.x[at] + Math.cos(road.heading[at]) * across, road.z[at] - Math.sin(road.heading[at]) * across];
    terrain.sample(x, z, g);
    const free = roll < 0.3 && !terrain.canyon.near(s - 40, s + 70).next().value && terrain.canyon.wall(x, z, g.s, g.d) < 0.6 && g.d > g.halfWidth + 2.5 && g.water < g.y - 0.3;
    if (free && !terrain.crossings?.taken(x, z, g, s, 4) && !terrain.deeds?.taken(x, z, g.s, g.d) && !props.some((p) => p.type !== 'soft' && Math.abs(p.x - x) < p.radius + 1.3 && Math.abs(p.z - z) < p.radius + 1.3)) put('crag', x, g.y, z, scale, turn, tint, 0.85 * scale, CRAG * scale, 'solid');
  }

  const nest = mulberry32(hashInts(terrain.seed, 832, k));
  if (nest() < (NESTS[country] ?? 0)) {
    const poles = props.filter((p) => p.kind === 'pole');
    const pole = poles[Math.floor(nest() * poles.length)];
    if (pole) put('nest', pole.x, pole.y + 7.35, pole.z, 1, nest() * 6.28, nest());
  }

  const holes = mulberry32(hashInts(terrain.seed, 833, k));
  const town = country === 'steppe' || country === 'desert';
  for (const side of [1, -1]) {
    const [roll, at, u] = [holes(), first + 10 + Math.floor(holes() * (length - 20)), 4.5 + holes() * 5];
    const plot = land.plot(k, side);
    if (roll > (HOLES[country] ?? 0) || plot === 'village' || plot === 'pasture' || plot === 'wheat' || plot === 'sunflower') continue;
    for (let n = town ? 4 + Math.floor(holes() * 4) : 1; n > 0; n--) {
      const i = Math.min(first + length - 1, Math.max(first, at + Math.round((holes() - 0.5) * 11)));
      const across = side * (road.halfWidth[i] + u + holes() * (town ? 9 : 1));
      const [x, z] = [road.x[i] + Math.cos(road.heading[i]) * across, road.z[i] - Math.sin(road.heading[i]) * across];
      const [scale, turn, tint] = [lerp(0.8, 1.25, holes()), road.heading[i] - (side * Math.PI) / 2 + holes() * 1.6 - 0.8, holes()];
      terrain.sample(x, z, g);
      if (g.water > g.y - 0.4 || g.d < g.halfWidth + 3 || terrain.crossings?.taken(x, z, g, i * ROAD_STEP, 4) || terrain.deeds?.taken(x, z, g.s, g.d)) continue;
      if (props.some((p) => Math.abs(p.x - x) < p.radius + 1.6 && Math.abs(p.z - z) < p.radius + 1.6)) continue;
      put('burrow', x, g.y, z, scale, turn, tint);
    }
  }

  for (const { lake, shore } of lakesOn(terrain, first, length)) {
    const rng = mulberry32(hashInts(terrain.seed, 834, Math.round(lake.x), Math.round(lake.z)));
    if (rng() > (LODGES[country] ?? 0)) continue;
    const angle = shore.angle + (rng() < 0.5 ? 1 : -1) * lerp(0.35, 0.75, rng());
    const { x, z } = atShore(lake, angle, 0.9);
    terrain.sample(x, z, g);
    if (g.d < g.halfWidth + 6) continue;
    put('lodge', x, lake.level - 0.25, z, lerp(0.9, 1.25, rng()), rng() * 6.28, rng(), 2, 1.6, 'solid');
    // Trees they have been at, on the bank beside it.
    for (let n = 3 + Math.floor(rng() * 3); n > 0; n--) {
      const p = atShore(lake, angle + (rng() - 0.5) * 0.7, 1.1 + rng() * 0.22);
      terrain.sample(p.x, p.z, g);
      const [scale, turn, tint] = [lerp(0.7, 1.2, rng()), rng() * 6.28, rng()];
      if (g.water < g.y && g.d > g.halfWidth + 3) put('gnawed', p.x, g.y, p.z, scale, turn, tint);
    }
  }
}
