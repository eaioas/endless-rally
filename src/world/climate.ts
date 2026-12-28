import { clamp, hashInts, mulberry32, smoothstep } from '../core/rng';
import { PERIODS, Year, type Touch } from './year';

export type Season = 'summer' | 'autumn' | 'winter' | 'spring';
export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog' | 'snow' | 'blizzard';

/** The order in which seasons follow each other along the road. */
export const SEASONS: Season[] = ['summer', 'autumn', 'winter', 'spring'];
export const SEASON_LABELS: Record<Season, string> = { summer: 'Лето', autumn: 'Осень', winter: 'Зима', spring: 'Весна' };
export const WEATHER_LABELS: Record<WeatherKind, string> = {
  clear: 'ясно',
  cloudy: 'облачно',
  rain: 'дождь',
  storm: 'гроза',
  fog: 'туман',
  snow: 'снегопад',
  blizzard: 'метель',
};

/** So many times rarer than the first idea of it is everything that goes into the album: a find has to stay a find. */
export const RARE = 5;

export const SEASON_LENGTH = 5000;
const SEASON_BLEND = 900;
const WEATHER_LENGTH = 1700;
const WEATHER_BLEND = 380;

export type SeasonMix = Record<Season, number>;

/** All values 0..1. Whether it falls as rain or snow depends on how wintry the place is. */
export interface Weather {
  fall: number;
  fog: number;
  cloud: number;
  wind: number;
  storm: number;
  /** A dust storm; belongs to the events and not to the forecast. */
  dust: number;
}

const WEATHER: Record<WeatherKind, Omit<Weather, 'dust'>> = {
  clear: { fall: 0, fog: 0, cloud: 0.15, wind: 0.1, storm: 0 },
  cloudy: { fall: 0, fog: 0.12, cloud: 0.85, wind: 0.3, storm: 0 },
  rain: { fall: 0.6, fog: 0.3, cloud: 0.9, wind: 0.35, storm: 0 },
  storm: { fall: 1, fog: 0.4, cloud: 1, wind: 0.8, storm: 1 },
  fog: { fall: 0, fog: 0.95, cloud: 0.7, wind: 0.05, storm: 0 },
  snow: { fall: 0.5, fog: 0.35, cloud: 0.8, wind: 0.15, storm: 0 },
  blizzard: { fall: 1, fog: 0.85, cloud: 1, wind: 1, storm: 0 },
};

const CHANCES: Record<Season, [WeatherKind, number][]> = {
  summer: [['clear', 0.62], ['cloudy', 0.18], ['storm', 0.2]],
  autumn: [['clear', 0.25], ['fog', 0.32], ['rain', 0.33], ['cloudy', 0.1]],
  winter: [['clear', 0.32], ['snow', 0.42], ['blizzard', 0.26]],
  spring: [['clear', 0.38], ['cloudy', 0.17], ['rain', 0.45]],
};

export interface ClimateOptions {
  /** 'cycle' changes with distance; otherwise one season all the way. */
  season: Season | 'cycle';
  weather: WeatherKind | 'auto';
  /** Free driving: periods inside the seasons, seasons of changing length. Timed stages stay as they are. */
  lively?: boolean;
  /** Things to do along the road; only together with `lively`. */
  deeds?: boolean;
}

/**
 * Season and weather are functions of the distance along the road, so the snow really is
 * further ahead, and the same seed always brings the same weather.
 */
export class Climate {
  private readonly kinds = new Map<number, WeatherKind>();
  private readonly year: Year | null;

  constructor(
    private readonly seed: number,
    readonly options: ClimateOptions = { season: 'cycle', weather: 'auto' },
  ) {
    this.year = options.lively ? new Year(seed, options.season === 'cycle' ? null : options.season) : null;
  }

  touch(s: number, out: Touch): Touch {
    if (this.year) return this.year.touch(Math.max(0, s), out);
    out.bloom = out.heat = out.bare = out.thaw = 0;
    return out;
  }

  /** Name of the time of year for the display. */
  labelAt(s: number): string {
    return this.year ? PERIODS[this.year.at(Math.max(0, s))].label : SEASON_LABELS[this.seasonAt(s)];
  }

  /** Strength of the northern lights if the night is clear and cold: not every night has them. */
  aurora(s: number): number {
    if (!this.year) return 0;
    const p = Math.max(0, s) / 2600;
    const i = Math.floor(p);
    const lit = (k: number) => (mulberry32(hashInts(this.seed, 431, k))() < 0.55 / RARE ? 1 : 0);
    return lit(i) + (lit(i + 1) - lit(i)) * smoothstep(0.75, 1, p - i);
  }

  /** Nights when stars fall, for whole pieces of the road. */
  meteors(s: number): number {
    if (!this.year) return 0;
    const p = Math.max(0, s) / 3100;
    const i = Math.floor(p);
    const lit = (k: number) => (mulberry32(hashInts(this.seed, 433, k))() < 0.5 / RARE ? 1 : 0);
    return lit(i) + (lit(i + 1) - lit(i)) * smoothstep(0.8, 1, p - i);
  }

  /** Just after a shower, but not after every one: it still rained a little way back, here it does not. */
  rainbow(s: number): number {
    if (!this.year || this.winter(s) > 0.3) return 0;
    // One draw for every change of the weather, from its beginning until long after the shower.
    if (mulberry32(hashInts(this.seed, 435, Math.floor((s + WEATHER_BLEND) / WEATHER_LENGTH)))() > 1 / RARE) return 0;
    this.weather(s, earlier);
    const here = (1 - smoothstep(0.08, 0.4, earlier.fall)) * (1 - 0.75 * smoothstep(0.5, 0.95, earlier.cloud));
    if (here <= 0) return 0;
    let wet = 0;
    for (const back of [330, 640, 950]) wet = Math.max(wet, s > back ? this.weather(s - back, earlier).fall : 0);
    return here * smoothstep(0.3, 0.55, wet);
  }

  mix(s: number, out: SeasonMix): SeasonMix {
    if (this.year) return this.year.mix(Math.max(0, s), out);
    out.summer = out.autumn = out.winter = out.spring = 0;
    if (this.options.season !== 'cycle') {
      out[this.options.season] = 1;
      return out;
    }
    const p = Math.max(0, s) / SEASON_LENGTH;
    const i = Math.floor(p);
    const t = smoothstep(1 - SEASON_BLEND / SEASON_LENGTH, 1, p - i);
    out[SEASONS[i % 4]] = 1 - t;
    out[SEASONS[(i + 1) % 4]] = t;
    return out;
  }

  seasonAt(s: number): Season {
    if (this.year) return PERIODS[this.year.at(Math.max(0, s))].season;
    if (this.options.season !== 'cycle') return this.options.season;
    const p = Math.max(0, s) / SEASON_LENGTH;
    // The name changes halfway through the transition.
    return SEASONS[Math.floor(p + SEASON_BLEND / SEASON_LENGTH / 2) % 4];
  }

  winter(s: number): number {
    if (this.year) return this.year.mix(Math.max(0, s), season).winter;
    if (this.options.season !== 'cycle') return this.options.season === 'winter' ? 1 : 0;
    const p = Math.max(0, s) / SEASON_LENGTH;
    const i = Math.floor(p);
    const t = smoothstep(1 - SEASON_BLEND / SEASON_LENGTH, 1, p - i);
    return i % 4 === 2 ? 1 - t : i % 4 === 1 ? t : 0;
  }

  weatherAt(s: number): WeatherKind {
    const p = Math.max(0, s) / WEATHER_LENGTH;
    return this.kind(Math.floor(p + WEATHER_BLEND / WEATHER_LENGTH / 2));
  }

  weather(s: number, out: Weather): Weather {
    const p = Math.max(0, s) / WEATHER_LENGTH;
    const i = Math.floor(p);
    const t = smoothstep(1 - WEATHER_BLEND / WEATHER_LENGTH, 1, p - i);
    const a = WEATHER[this.kind(i)];
    const b = WEATHER[this.kind(i + 1)];
    out.fall = a.fall + (b.fall - a.fall) * t;
    out.fog = a.fog + (b.fog - a.fog) * t;
    out.cloud = a.cloud + (b.cloud - a.cloud) * t;
    out.wind = a.wind + (b.wind - a.wind) * t;
    out.storm = a.storm + (b.storm - a.storm) * t;
    out.dust = 0;
    return out;
  }

  private kind(cell: number): WeatherKind {
    if (this.options.weather !== 'auto') return this.options.weather;
    // Every drive in the changing world starts under a clear sky.
    if (cell <= 0 && this.options.season === 'cycle') return 'clear';
    let kind = this.kinds.get(cell);
    if (!kind) {
      let roll = mulberry32(hashInts(this.seed, 401, cell))();
      const table = CHANCES[this.seasonAt((cell + 0.5) * WEATHER_LENGTH)];
      kind = table[table.length - 1][0];
      for (const [name, chance] of table) {
        if (roll < chance) {
          kind = name;
          break;
        }
        roll -= chance;
      }
      this.kinds.set(cell, kind);
    }
    return kind;
  }
}

/** What covers the road at one place, all 0..1. Physics and colours both read this. */
export interface RoadState {
  dirt: number;
  mud: number;
  wet: number;
  snow: number;
  ice: number;
  leaves: number;
}

type Noise = (x: number, y: number) => number;

const season: SeasonMix = { summer: 0, autumn: 0, winter: 0, spring: 0 };
const weather: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };
const earlier: Weather = { ...weather };
const touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0 };

export function roadState(climate: Climate, noise: Noise, noise2: Noise, s: number, out: RoadState): RoadState {
  climate.mix(s, season);
  climate.weather(s, weather);
  climate.touch(s, touch);
  const thaw = 1 - season.winter;
  out.dirt = smoothstep(-0.15, 0.25, noise2(s / 420, 5.5));
  out.wet = clamp(weather.fall * 1.1 + season.spring * 0.35 + season.autumn * 0.12, 0, 1) * thaw;
  // Meltwater stands on the road; in the heat it is dry whatever else happens.
  out.wet = clamp(out.wet + touch.thaw * 0.6, 0, 1) * (1 - 0.8 * touch.heat);
  const soft = clamp(season.spring + season.autumn * 0.55 + weather.fall * 0.45, 0, 1) * (0.35 + 0.65 * out.dirt);
  out.mud = smoothstep(0.1, 0.45, noise(s / 130, 61) + out.wet * 0.75 - 0.4) * soft * thaw;
  // Snow arrives as patches that grow together.
  out.snow = clamp((season.winter * 1.35 - (0.5 + 0.5 * noise(s / 42, 17))) / 0.35, 0, 1);
  out.ice = out.snow * smoothstep(0.38, 0.58, noise2(s / 78, 50)) * 0.9;
  out.leaves = season.autumn * (1 - touch.bare * 0.75);
  return out;
}

/** Snow lying on open ground, 0..1. */
export function groundSnow(winter: number, noise: Noise, x: number, z: number): number {
  if (winter <= 0) return 0;
  if (winter >= 1) return 1;
  return clamp((winter * 1.35 - (0.5 + 0.35 * noise(x / 38, z / 38 + 7) + 0.15 * noise(x / 9, z / 9))) / 0.3, 0, 1);
}
