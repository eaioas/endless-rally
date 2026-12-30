import { Color } from 'three';
import { hashInts, lerp, mulberry32, type Rng } from '../../core/rng';
import type { Season, Weather } from '../../world/climate';
import { STRETCH } from '../../world/props';
import { ROAD_STEP } from '../../world/road';
import { newSample } from '../../world/terrain';
import type { World } from '../../world/world';
import type { Touch } from '../../world/year';
import type { Animal } from './animals';
import { inTheWay, type Act, type Crossing, type Habit } from './habits';
import type { SpeciesName } from './species';

/** Those who change for the winter; squirrels and hares do it by themselves. */
const WINTER_COATS: Partial<Record<SpeciesName, Color>> = { saiga: new Color(1.1, 1.24, 1.5), lynx: new Color(1.0, 1.12, 1.3), wolf: new Color(1.18, 1.18, 1.2), snowleopard: new Color(1.14, 1.15, 1.18) };

/** What one needs to know to settle a stretch of road. */
export interface Settling {
  world: World;
  k: number;
  /** 1 = night. */
  dark: number;
  list: Animal[];
  place(i: number, u: number, room?: number): { x: number; z: number; ok: boolean };
}

/** The time in which they are met. */
export interface Season4 {
  season: Season;
  winter: boolean;
  /** The leaves are down: whoever sleeps through the winter has gone to bed. */
  late: boolean;
  night: boolean;
  rain: boolean;
  /** The colder half of the year; in hot countries the time of the rains, when most of the young are born there. */
  cold: boolean;
  /** Summer on the frozen sea, 0..1. */
  melt: number;
  /** How far the young ones of this year have grown, 0..1. */
  age: number;
}

export type Extra = Partial<Omit<Habit, 'act' | 'home'>> & { size?: number; coat?: Color; heading?: number; y?: number; tame?: boolean };

const touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
const sky: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };
export const AGE: Record<Season, number> = { spring: 0, summer: 0.35, autumn: 0.75, winter: 1 };

export type Push = (kind: SpeciesName, act: Act, at: { x: number; z: number }, out: number, dice: Rng, extra?: Extra) => Animal;

const spot = newSample();

/** What time it is on a stretch of road. */
export function season4({ world, k, dark }: Settling): Season4 {
  const { climate } = world;
  const middle = (k + 0.5) * STRETCH * ROAD_STEP;
  const season = climate.seasonAt(middle);
  const cold = climate.coldHalf(middle);
  const hot = world.terrain.lands.hotAt(middle) !== null;
  const { bare, melt } = climate.touch(middle, touch);
  return { season, winter: climate.winter(middle) > 0.45, late: bare > 0.5, night: dark > 0.55, rain: climate.weather(middle, sky).fall > 0.35, cold, melt, age: hot ? (cold ? 0.1 : 0.65) : AGE[season] };
}

/** Tools for putting animals in their places. `number` = whose dice they are: every kind of place throws its own. */
export function settler(o: Settling, t: Season4, number: number) {
  const { world, k, list } = o;
  const { terrain } = world;
  const { road } = terrain;
  const first = k * STRETCH;
  const { winter } = t;
  const rng = mulberry32(hashInts(world.seed, number, k));

  const push: Push = (kind, act, at, out, dice, extra = {}) => {
    const { size, coat, heading, y, tame, ...habit } = extra;
    const a: Animal = {
      kind, x: at.x, z: at.z, y: y ?? world.height(at.x, at.z), heading: heading ?? dice() * 6.28, out, fear: 0, gait: dice() * 6, pace: 0, size: size ?? lerp(0.92, 1.1, dice()), mood: dice() * 10, stretch: k, tame: tame ?? false, coat: coat ?? (winter ? WINTER_COATS[kind] : undefined),
      habit: { act, home: { x: at.x, z: at.z }, bow: act === 'climb' ? 1.2 : 0, look: 0, lying: act === 'rest' ? 1 : 0, rear: act === 'sentry' ? 1 : 0, sit: act === 'sit' ? 1 : 0, sunk: 0, up: 0, vx: 0, vy: 0, vz: 0, ...habit },
    };
    list.push(a);
    return a;
  };
  /** One on dry ground beside the road where nothing else stands; null when there is no room for it. */
  const ground = (kind: SpeciesName, act: Act, i: number, side: number, u: number, extra: Extra = {}, room = 2.4): Animal | null => {
    i = Math.max(first, Math.min(first + STRETCH - 1, Math.round(i)));
    const at = o.place(i, side * (road.halfWidth[i] + u), room);
    // On the banks at the bottom of a gorge trees may grow, but how would a herd get down there?
    if (!at.ok || inTheWay(world, at.x, at.z, 0.5) || terrain.crossings?.gorgeAt(at.x, at.z, i * ROAD_STEP, 3)) return null;
    return push(kind, act, at, road.heading[i] + (side * Math.PI) / 2, rng, extra);
  };
  /** A mother and her young ones in a line behind her; `behind` = metres that are already taken by others. */
  const family = (mother: Animal | null, kind: SpeciesName, many: number, size: number, gap: number, extra: Extra = {}, behind = 0) => {
    if (!mother) return;
    for (let n = 1; n <= many; n++) {
      const back = behind + gap * (0.9 + n * 1.05 + rng() * 0.4);
      const at = { x: mother.x - Math.sin(mother.heading) * back, z: mother.z - Math.cos(mother.heading) * back };
      const own = { size: size * lerp(0.92, 1.08, rng()), lead: mother, back, left: (n % 2 ? 1 : -1) * gap * (0.15 + rng() * 0.6), heading: mother.heading, ...extra };
      if (inTheWay(world, at.x, at.z, 0.4) || world.locate(at.x, at.z, spot).water > spot.y || spot.d < spot.halfWidth + 0.8 || terrain.crossings?.gorgeAt(at.x, at.z, terrain.routeAt(at.z), 3) || terrain.city.taken(at.x, at.z, terrain.routeAt(at.z), 0.6)) continue;
      push(kind, 'graze', at, mother.out, rng, own);
    }
  };
  /** Is the way over the road at this point free, from one ditch to the other? */
  const open = (i: number, u: number, side: number) => {
    const s = i * ROAD_STEP;
    if (Math.abs(road.curvature[i]) > 1 / 70 || terrain.crossings?.busy(s - 40, s + 40)) return false;
    for (const f of terrain.land.fordsNear(s, 60)) if (Math.abs(f.s - s) < 30) return false;
    for (const d of terrain.deeds?.between(s - 120, s + 120) ?? []) if (d.to > s - 120) return false;
    for (let across = u; across >= -9; across -= 1.2) {
      const [x, z] = [road.x[i] + Math.cos(road.heading[i]) * side * across, road.z[i] - Math.sin(road.heading[i]) * side * across];
      if (inTheWay(world, x, z, 0.7) || world.locate(x, z, spot).water > spot.y) return false;
    }
    return true;
  };
  /** Sends them over the road when a car comes, one after another; those who follow somebody need not know it. */
  const crosses = (group: (Animal | null)[], i: number, side: number, pace: number, gap: number) => {
    const plan: Crossing = { s: i * ROAD_STEP, pace, state: 'wait' };
    let n = 0;
    for (const a of group) {
      if (!a) continue;
      world.locate(a.x, a.z, spot);
      const at = Math.min(road.x.length - 2, Math.max(0, Math.round(spot.s / ROAD_STEP)));
      const across = -side * (road.halfWidth[at] + 5.5 + (n % 3) * 1.7);
      Object.assign(a.habit!, { crossing: plan, late: n++ * gap, to: { x: road.x[at] + Math.cos(road.heading[at]) * across, z: road.z[at] - Math.sin(road.heading[at]) * across } });
    }
  };
  return { rng, push, ground, family, open, crosses };
}
