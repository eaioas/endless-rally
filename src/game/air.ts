import { computeMood, newMood } from '../render/mood';
import type { SeasonMix, Weather } from '../world/climate';
import type { World } from '../world/world';

/** Game hours per real second: a day lasts about ten minutes, the night passes faster. */
const DAY_PACE = 24 / 660;

/** Time of day, weather and lightning at the place where the car is, boiled down to one mood. */
export class Air {
  hour = 9;
  readonly mood = newMood();
  readonly weather: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0 };
  readonly season: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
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
    computeMood(this.hour, this.weather, this.season, this.flash, this.mood);
    return struck;
  }
}
