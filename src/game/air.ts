import { clamp, smoothstep } from '../core/rng';
import { computeMood, newMood, raiseDust } from '../render/mood';
import type { SeasonMix, Weather } from '../world/climate';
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

  calm() {
    this.flash = 0;
    this.nextFlash = 4;
  }

  /** s = metres along the road; clockRuns = the day goes on. Returns true when lightning strikes. */
  update(dt: number, world: World, s: number, clockRuns: boolean): boolean {
    world.climate.mix(s, this.season);
    world.climate.weather(s, this.weather);
    this.weather.dust = dustAt(world, s) * (1 - this.season.winter) * (1 - Math.min(1, this.weather.fall * 2.5));
    this.weather.wind = Math.max(this.weather.wind, this.weather.dust);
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
    return struck;
  }
}
