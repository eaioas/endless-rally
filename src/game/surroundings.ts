import type { Surroundings } from '../audio/ambience';
import { clamp, smoothstep } from '../core/rng';
import { landMix } from '../world/lands';
import { STRETCH } from '../world/props';
import type { World } from '../world/world';
import type { Touch } from '../world/year';
import type { Air } from './air';

const around: Surroundings = { hush: 0, season: { summer: 0, autumn: 0, winter: 0, spring: 0 }, dark: 0, early: 0, rain: 0, wind: 0, forest: 0, field: 0, water: 0, stream: 0, village: 0, desert: 0, jungle: 0, savanna: 0, sea: 0, glass: 0, wreck: 0, steel: false, seals: 0, town: 0, works: false, ferris: 0, melt: 0, pasture: 0, fall: 0, fallSide: 0, gorge: 0, rope: 0, girder: 0, speed: 0 };

const SAVANNA = landMix({ savanna: 1 });
const touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };

/** What can be heard from where the car is: the wood, the fields, the nearest water and houses. */
export function surroundings(world: World, air: Air, x: number, z: number, s: number, speed: number): Surroundings {
  const { terrain, climate } = world;
  const { land } = terrain;
  climate.mix(s, around.season);
  const winter = around.season.winter;
  around.dark = air.mood.dark;
  around.hush = smoothstep(0.6, 0.92, air.mood.eclipse);
  around.early = Math.exp(-(((air.hour - 6.8) / 2.1) ** 2));
  around.rain = air.weather.fall * (1 - winter);
  around.wind = air.weather.wind;
  around.forest = clamp(0.3 + 0.9 * terrain.noise(x / 230 + 90, z / 230), 0, 1);
  around.speed = speed;
  const { dry, wet } = climate.nature(s);
  around.desert = dry;
  around.jungle = wet;
  around.savanna = terrain.lands.value(s, SAVANNA);
  // No leaves rustle over the sand, in the jungle they do everywhere.
  around.forest = Math.max(around.forest, wet) * (1 - dry) * (1 - 0.8 * around.savanna);
  // Over the ice there is only the wind.
  const sea = terrain.sea.share(s);
  around.forest *= 1 - sea;
  around.wind = Math.max(around.wind, 0.35 * sea);
  around.sea = sea;
  around.wreck = around.seals = 0;
  around.melt = climate.touch(s, touch).melt;
  if (sea > 0) {
    around.steel = terrain.lands.look(s).sea === 'glass';
    around.glass = around.steel ? sea : 0;
    const w = terrain.sea.wreckAt(s);
    if (w) around.wreck = clamp(1.25 - Math.hypot(w.x - x, w.z - z) / 130, 0, 1);
    const k = Math.floor(s / 2 / STRETCH);
    for (const n of [k - 1, k, k + 1]) {
      const hole = n >= 0 ? terrain.sea.holeOn(n, STRETCH) : null;
      if (hole) around.seals = Math.max(around.seals, clamp(1.3 - Math.hypot(hole.x - x, hole.z - z) / 90, 0, 1));
    }
  }
  // Between empty houses the wood is far away, and the wind finds every open window.
  const town = terrain.city.share(s);
  around.town = town;
  around.ferris = 0;
  if (town > 0) {
    around.works = terrain.lands.look(s).city === 'works';
    around.forest *= 1 - (around.works ? 0.8 : 0.45) * town;
    const mark = terrain.city.landmark(s);
    if (mark?.kind === 'ferris') around.ferris = clamp(1.3 - Math.hypot(mark.x - x, mark.z - z) / 110, 0, 1);
  }
  // In a tunnel the country falls silent.
  const open = 1 - terrain.canyon.roof(s);
  crossing(world, x, z, s, winter > 0.6);
  around.forest *= open * (1 - 0.6 * terrain.canyon.share(s));
  around.wind *= open;
  around.rain *= open;
  let [field, village, pasture] = [0, 0, 0];
  // Slowly fades in: houses and herds are heard before one reaches them.
  const here = Math.floor(s / 2 / STRETCH);
  for (let k = here - 1; k <= here + 1; k++) {
    const near = k === here ? 1 : clamp(1 - Math.abs(s / 2 - (k + 0.5) * STRETCH) / STRETCH + 0.5, 0, 1);
    for (const side of [1, -1]) {
      const plot = land.plot(k, side);
      if (plot === 'village') village = Math.max(village, near);
      else if (plot === 'pasture') pasture = Math.max(pasture, near);
      else if (plot !== 'wild') field = Math.max(field, near);
    }
  }
  around.field = field;
  around.village = village;
  around.pasture = pasture;
  let water = 0;
  for (const l of land.lakesNear(s, 260)) water = Math.max(water, clamp(1.3 - Math.max(0, Math.hypot(l.x - x, l.z - z) - l.radius) / 90, 0, 1));
  let stream = 0;
  for (const f of land.fordsNear(s, 200)) stream = Math.max(stream, clamp(1.15 - Math.abs(f.s - s) / 70, 0, 1));
  around.stream = Math.max(stream, 0.8 * around.gorge * (1 - winter));
  around.water = Math.max(water, around.stream);
  return around;
}

/** Bridges and waterfalls. In the frost the water is silent, the ropes are not. */
function crossing({ terrain }: World, x: number, z: number, s: number, frozen: boolean) {
  around.fall = around.fallSide = around.gorge = around.rope = around.girder = 0;
  const { crossings, road } = terrain;
  if (!crossings) return;
  const far = (at: number) => Math.hypot(road.at(road.x, at) - x, road.at(road.z, at) - z);
  for (const b of crossings.bridgesBetween(s - 120, s + 120)) {
    const near = clamp(1.4 - far(clamp(s, b.from, b.to)) / 80, 0, 1);
    around.gorge = Math.max(around.gorge, near);
    if (b.look === 'rope') around.rope = near;
    else around.girder = near;
    // Between the cliffs the wind never sleeps.
    around.wind = Math.max(around.wind, 0.5 * near);
  }
  if (frozen) return;
  for (const l of crossings.ledgesBetween(s - 220, s + 220)) {
    const near = clamp(1.05 - far(clamp(s, l.from, l.to)) / 190, 0, 1);
    if (near > around.fall) [around.fall, around.fallSide] = [near, s > l.from - 25 && s < l.to + 25 ? -l.side : 0];
  }
  for (const v of crossings.veilsBetween(s - 200, s + 200)) {
    // Behind it the tunnel swallows most.
    const near = clamp(1.05 - far(v.s - 8) / 170, 0, 1) * (s > v.s ? clamp(1 - (s - v.s) / 60, 0, 1) : 1);
    if (near > around.fall) [around.fall, around.fallSide] = [near, 0];
  }
}
