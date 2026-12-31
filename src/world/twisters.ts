import { hashInts, lerp, mulberry32 } from '../core/rng';
import { landMix } from './lands';
import { ROAD_STEP } from './road';
import type { World } from './world';

/** Every so many metres of road a tornado may stand beside it. */
export const TWISTER_FIELD = 1800;
const OPEN = landMix({ steppe: 1, red: 1 });
/** It never comes nearer to the road than this, metres, wherever the road turns. */
export const TWISTER_CLEAR = 350;
/** How far it wanders from its middle. */
const ROAM = 35;

export interface Twister {
  /** Which field of road it belongs to. */
  k: number;
  /** Metres along the road, abreast of it. */
  s: number;
  /** The middle of its wandering. */
  x: number;
  z: number;
  phase: number;
}

/** Over the steppe and the red rocks, in the warm half of the year, far from the road. Only in a free drive with events. */
export class Twisters {
  private readonly fields = new Map<number, Twister | null>();
  private readonly spot: Twister = { k: 0, s: 0, x: 0, z: 0, phase: 0 };

  constructor(private readonly world: World) {}

  field(k: number): Twister | null {
    let one = this.fields.get(k);
    if (one === undefined) this.fields.set(k, (one = this.draw(k)));
    return one;
  }

  /** Where it is at this moment: it wanders in slow loops. The same object every time. */
  where(one: Twister, time: number): Twister {
    const out = Object.assign(this.spot, one);
    out.x += Math.sin(time * 0.045 + one.phase) * ROAM;
    out.z += Math.sin(time * 0.031 + one.phase * 2) * ROAM;
    return out;
  }

  /** 0..1 how much of its weather reaches a place: clouds gather and the wind rises. */
  nearness(x: number, z: number, s: number): number {
    if (!this.world.terrain.deeds) return 0;
    let most = 0;
    for (let k = Math.floor(s / TWISTER_FIELD) - 1, end = k + 2; k <= end; k++) {
      const one = this.field(k);
      if (one) most = Math.max(most, Math.min(1, Math.max(0, (1000 - Math.hypot(one.x - x, one.z - z)) / 420)));
    }
    return most;
  }

  private draw(k: number): Twister | null {
    const { terrain, climate, seed } = this.world;
    const rng = mulberry32(hashInts(seed, 1503, k));
    if (k < 0 || !terrain.deeds || !terrain.lands.varied || rng() > 0.8) return null;
    const s = (k + 0.2 + 0.6 * rng()) * TWISTER_FIELD;
    const side = rng() < 0.5 ? 1 : -1;
    const away = lerp(TWISTER_CLEAR + ROAM * 2, 640, rng());
    const phase = rng() * 6.28;
    // An eclipse has the sky to itself.
    for (let at = s - 1000; at <= s + 1000; at += 500) if (climate.eclipseAt(at) >= 0) return null;
    // Summer or spring from the first sight of it until it is left behind, open country around, and no weather that would hide it.
    for (const at of [s - 800, s, s + 300]) if (climate.coldHalf(Math.max(0, at)) || climate.winter(at) > 0.05) return null;
    for (const at of [s - 350, s]) {
      if (terrain.lands.value(Math.max(0, at), OPEN) < 0.75) return null;
      const sky = climate.weather(at, scratch);
      if (sky.fog > 0.5 || sky.fall > 0.7) return null;
    }
    const { road } = terrain;
    road.ensureLength(s + 1200);
    const heading = road.at(road.heading, s);
    const x = road.at(road.x, s) + Math.cos(heading) * away * side;
    const z = road.at(road.z, s) - Math.sin(heading) * away * side;
    // A bend may bring another piece of road closer than the one beside which it was set.
    const last = Math.min(road.x.length - 1, Math.round((s + 1100) / ROAD_STEP));
    for (let i = Math.max(0, Math.round((s - 1100) / ROAD_STEP)); i <= last; i += 5) if (Math.hypot(road.x[i] - x, road.z[i] - z) < TWISTER_CLEAR + ROAM * 1.5) return null;
    return { k, s, x, z, phase };
  }
}

const scratch = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };
