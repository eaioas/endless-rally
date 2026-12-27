import { clamp, hashInts, mulberry32, smoothstep } from '../core/rng';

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
}

const WEATHER: Record<WeatherKind, Weather> = {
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
}

/**
 * Season and weather are functions of the distance along the road, so the snow really is
 * further ahead, and the same seed always brings the same weather.
 */
export class Climate {
  private readonly kinds = new Map<number, WeatherKind>();

  constructor(
    private readonly seed: number,
    readonly options: ClimateOptions = { season: 'cycle', weather: 'auto' },
  ) {}

  mix(s: number, out: SeasonMix): SeasonMix {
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
    if (this.options.season !== 'cycle') return this.options.season;
    const p = Math.max(0, s) / SEASON_LENGTH;
    // The name changes halfway through the transition.
    return SEASONS[Math.floor(p + SEASON_BLEND / SEASON_LENGTH / 2) % 4];
  }

  winter(s: number): number {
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
const weather: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0 };

export function roadState(climate: Climate, noise: Noise, noise2: Noise, s: number, out: RoadState): RoadState {
  climate.mix(s, season);
  climate.weather(s, weather);
  const thaw = 1 - season.winter;
  out.dirt = smoothstep(-0.15, 0.25, noise2(s / 420, 5.5));
  out.wet = clamp(weather.fall * 1.1 + season.spring * 0.35 + season.autumn * 0.12, 0, 1) * thaw;
  const soft = clamp(season.spring + season.autumn * 0.55 + weather.fall * 0.45, 0, 1) * (0.35 + 0.65 * out.dirt);
  out.mud = smoothstep(0.1, 0.45, noise(s / 130, 61) + out.wet * 0.75 - 0.4) * soft * thaw;
  // Snow arrives as patches that grow together.
  out.snow = clamp((season.winter * 1.35 - (0.5 + 0.5 * noise(s / 42, 17))) / 0.35, 0, 1);
  out.ice = out.snow * smoothstep(0.38, 0.58, noise2(s / 78, 50)) * 0.9;
  out.leaves = season.autumn;
  return out;
}

/** Snow lying on open ground, 0..1. */
export function groundSnow(winter: number, noise: Noise, x: number, z: number): number {
  if (winter <= 0) return 0;
  if (winter >= 1) return 1;
  return clamp((winter * 1.35 - (0.5 + 0.35 * noise(x / 38, z / 38 + 7) + 0.15 * noise(x / 9, z / 9))) / 0.3, 0, 1);
}
