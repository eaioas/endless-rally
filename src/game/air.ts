import { Vector3 } from 'three';
import { clamp, smoothstep } from '../core/rng';
import { computeMood, eclipseSky, frostSky, newMood, raiseDust } from '../render/mood';
import { ECLIPSE, type SeasonMix, type Weather } from '../world/climate';
import { landMix } from '../world/lands';
import type { World } from '../world/world';
import type { Touch } from '../world/year';

/** Game hours per real second: a day lasts about ten minutes, the night passes faster. */
const DAY_PACE = 24 / 660;

/** Strength of the dust storm on this piece of road. */
function dustAt(world: World, s: number): number {
  const storm = world.terrain.deeds?.nearest('dust', s, 60);
  return storm ? smoothstep(storm.from - 40, storm.from + 90, s) * smoothstep(storm.to + 10, storm.to - 110, s) : 0;
}

/** Height of the eclipsed sun above the horizon, and how far beside the way ahead it stands, radians: just over the mountains, where the driver sees it. */
const ECLIPSE_UP = 0.22;
const ECLIPSE_ASIDE = 0.12;
/** With its two companions the frosty sun stands this low and almost ahead, so that all three fit into the windscreen. */
const HALO_UP = 0.228;
const HALO_ASIDE = 0.12;

/** So far in front of the car its headlights fall on the road, metres. */
const THROW = 24;
/** The dark stones of a tunnel swallow light: there they burn brighter than at night, where snow would dazzle. */
const IN_TUNNEL = 1.8;

/**
 * How bright the headlights are: 0 = off, 1 = at night. By day they burn only in a tunnel and go out before they would light up the road in the sun behind it.
 * along = 1 when the car looks along the road, -1 when it looks back.
 */
export function headlights(dark: number, world: World, s: number, along: number): number {
  const { canyon } = world.terrain;
  return Math.max(clamp((dark - 0.3) * 2.2, 0, 1), IN_TUNNEL * Math.min(canyon.roof(s), canyon.roof(s + THROW * along)));
}

/** Time of day, weather and lightning at the place where the car is, boiled down to one mood. */
export class Air {
  hour = 9;
  readonly mood = newMood();
  readonly weather: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };
  readonly season: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
  readonly touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
  private readonly lands = landMix();
  private flash = 0;
  private nextFlash = 4;
  private readonly stage = new Vector3();

  calm() {
    this.flash = 0;
    this.nextFlash = 4;
  }

  /** s = metres along the road; clockRuns = the day goes on. Returns true when lightning strikes. */
  update(dt: number, world: World, s: number, clockRuns: boolean, x = 0, z = 0): boolean {
    world.climate.mix(s, this.season);
    world.climate.weather(s, this.weather);
    this.weather.dust = dustAt(world, s) * (1 - this.season.winter) * (1 - Math.min(1, this.weather.fall * 2.5));
    this.weather.wind = Math.max(this.weather.wind, this.weather.dust);
    // Around a tornado the clouds pile up and the wind rises.
    const twister = world.twisters.nearness(x, z, s);
    this.weather.cloud = Math.max(this.weather.cloud, 0.62 * twister);
    this.weather.wind = Math.max(this.weather.wind, 0.75 * twister);
    if (clockRuns) {
      const night = this.hour > 19.5 || this.hour < 5;
      this.hour = (this.hour + dt * DAY_PACE * (night ? 2 : 1)) % 24;
    }
    this.flash = Math.max(0, this.flash - dt * 5);
    let struck = false;
    if (this.weather.storm > 0.5) {
      this.nextFlash -= dt;
      if (this.nextFlash < 0) {
        this.nextFlash = 4 + Math.random() * 9;
        this.flash = 1;
        struck = true;
      }
    }
    world.climate.touch(s, this.touch);
    computeMood(this.hour, this.weather, this.season, this.flash, this.mood, this.touch, world.terrain.lands.mix(s, this.lands), world.climate.aurora(s), world.terrain.lands.look(s));
    const { mood, weather } = this;
    const open = 1 - smoothstep(0.35, 0.8, weather.cloud);
    mood.meteors = world.climate.meteors(s) * open * smoothstep(0.7, 0.95, mood.stars) * (1 - mood.aurora);
    // The sun has to shine for a rainbow.
    mood.rainbow = world.climate.rainbow(s) * (1 - weather.dust) * clamp(mood.sunPower / 1.3, 0, 1) * smoothstep(0.4, 0.1, mood.dark);
    raiseDust(mood, weather.dust);
    this.wonders(world, s);
    return struck;
  }

  /** The eclipse and the three suns: the road says where, the hour says whether the sun stands right. */
  private wonders(world: World, s: number) {
    const { mood, weather } = this;
    const { climate, terrain } = world;
    /** The sun's way over the sky: below 0 at night. The height it is drawn at, as a sine, says more near noon. */
    const day = Math.sin(((this.hour - 6) / 12) * Math.PI);
    const up = day > 0 ? mood.sunDir.y : -1;
    const calm = (1 - smoothstep(0.3, 0.5, weather.cloud)) * (1 - smoothstep(0, 0.3, weather.dust));
    const halo = climate.threeSuns(s);
    // Any time of a winter day, from well after sunrise until well before sunset.
    if (halo > 0) mood.halo = halo * calm * smoothstep(0.1, 0.32, day) * smoothstep(0.55, 0.3, mood.night);
    if (mood.halo > 0) {
      // The sun itself moves there, shadows and all, on the side of the road where it was: slowly, while the ring comes up.
      const from = Math.floor(s / 1700) * 1700 + 600;
      // Morning on the left, evening on the right, and at noon straight ahead: nothing jumps as the day goes by.
      const side = clamp(mood.sunDir.x * 4, -1, 1);
      this.aim((terrain.road.at(terrain.road.heading, from) + terrain.road.at(terrain.road.heading, from + 300)) / 2 + side * HALO_ASIDE, HALO_UP);
      mood.sunDir.lerp(this.stage, smoothstep(0, 1, mood.halo)).normalize();
      mood.skySun.copy(mood.sunDir);
      frostSky(mood, mood.halo);
    }
    const cover = climate.eclipse(s);
    if (cover <= 0 || calm <= 0) return;
    const middle = climate.eclipseAt(s);
    // Well up in the sky; and not where a dust storm is on the way.
    const high = smoothstep(0.3, 0.42, up) * smoothstep(0.55, 0.35, mood.night) * (terrain.deeds?.nearest('dust', middle - ECLIPSE.half, ECLIPSE.half * 2) ? 0 : 1);
    const full = cover * high * calm;
    if (full <= 0) return;
    eclipseSky(mood, full);
    mood.rainbow = mood.halo = 0;
    mood.moon = (s < middle ? -1 : 1) * (1 - full) * 2.15;
    // The light stays, but the disc comes down to where it can be seen: while the bite is still too small to notice.
    // Where the road leads just ahead: wherever it winds, the sun stays before the windscreen and swings over slowly. Between canyon walls
    // and houses it stands in the gap the road leaves; over the far wall of a canyon it has to climb higher.
    const { road } = terrain;
    const canyon = terrain.canyon.share(s);
    const walls = Math.max(canyon, terrain.city.share(s));
    const reach = 45 - 15 * walls;
    const heading = Math.atan2(road.at(road.x, s + reach) - road.at(road.x, s), road.at(road.z, s + reach) - road.at(road.z, s)) + ECLIPSE_ASIDE * (1 - walls);
    this.aim(heading, ECLIPSE_UP + 0.09 * canyon);
    mood.skySun.lerp(this.stage, smoothstep(0, 0.3, full)).normalize();
  }

  /** A direction in the sky by its bearing and height, into `stage`. */
  private aim(heading: number, height: number) {
    this.stage.set(Math.sin(heading) * Math.cos(height), Math.sin(height), Math.cos(heading) * Math.cos(height));
  }
}
