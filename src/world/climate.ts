import { clamp, hashInts, mulberry32, smoothstep } from '../core/rng';
import { COLD, HOT, landMix, type LandName, type Lands } from './lands';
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

/** A solar eclipse: so many metres of road on either side of its middle, and on so many of them the moon still moves. */
export const ECLIPSE = { half: 750, ramp: 500 };
/** Three suns stand over this many metres of road and take so many to come and go. */
const HALO = { length: 900, fade: 250 };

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

/** Some countries have a weather of their own. In the desert it never rains, in the jungle it does every other day, in the savanna seldom and then all at once, over the frozen sea only snow falls. */
const OWN_CHANCES: Partial<Record<LandName, [WeatherKind, number][]>> = {
  desert: [['clear', 0.88], ['cloudy', 0.12]],
  jungle: [['clear', 0.36], ['cloudy', 0.12], ['fog', 0.14], ['rain', 0.2], ['storm', 0.18]],
  savanna: [['clear', 0.68], ['cloudy', 0.14], ['rain', 0.07], ['storm', 0.11]],
  sea: [['clear', 0.52], ['cloudy', 0.12], ['fog', 0.12], ['snow', 0.13], ['blizzard', 0.11]],
};
/** In the savanna the cold half of the year is the wet one. */
const RAINY: [WeatherKind, number][] = [['clear', 0.42], ['cloudy', 0.18], ['rain', 0.18], ['storm', 0.22]];
const SAVANNA = landMix({ savanna: 1 });
/** The last snow lies this many metres away from a hot country. */
const THAW = 620;
const DRY = landMix({ desert: 1 });
const WET = landMix({ jungle: 1 });
const FIREFLY_WOODS = landMix({ forest: 1, lakes: 1, taiga: 1 });
const FIREFLY_LENGTH = 700;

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
    /** Which countries the road leads through; without them there is a winter everywhere. */
    private readonly lands: Lands | null = null,
  ) {
    this.year = options.lively ? new Year(seed, options.season === 'cycle' ? null : options.season) : null;
  }

  /** 1 in countries that know no winter, 0 elsewhere. */
  private hot(s: number): number {
    if (!this.year || !this.lands) return 0;
    const own = this.lands.value(Math.max(0, s), HOT);
    // Dunes, palms and acacias are seen from far away: there must be no snow in the picture with them.
    return own === 1 ? 1 : Math.max(own, this.lands.value(Math.max(0, s + THAW), HOT), this.lands.value(Math.max(0, s - THAW), HOT));
  }

  /** The rainy season, 0..1. */
  private rains(s: number): number {
    const share = this.year && this.lands ? this.lands.value(Math.max(0, s), SAVANNA) : 0;
    if (share <= 0) return 0;
    this.year!.mix(Math.max(0, s), polar);
    return share * (polar.autumn + polar.winter);
  }

  /** 1 on the sea that never thaws, 0 elsewhere. */
  private cold(s: number): number {
    return this.year && this.lands ? this.lands.value(Math.max(0, s), COLD) : 0;
  }

  /** How dry or how wet the country itself is, 0..1. */
  nature(s: number): { dry: number; wet: number } {
    const { ground } = this;
    ground.dry = this.lands ? this.lands.value(Math.max(0, s), DRY) : 0;
    ground.wet = this.lands ? this.lands.value(Math.max(0, s), WET) : 0;
    return ground;
  }
  private readonly ground = { dry: 0, wet: 0 };

  touch(s: number, out: Touch): Touch {
    if (this.year) {
      this.year.touch(Math.max(0, s), out);
      const cold = this.cold(s);
      if (cold > 0) {
        this.year.mix(Math.max(0, s), polar);
        out.melt = cold * (polar.summer + polar.spring * 0.35);
      }
      const mild = (1 - this.hot(s)) * (1 - cold);
      out.bloom *= mild;
      // Near the ice there is no heat even in the middle of summer.
      out.heat *= mild * (1 - (this.lands?.coast(Math.max(0, s)) ?? 0));
      out.bare *= mild;
      out.thaw *= mild;
      out.rains = this.rains(s);
      return out;
    }
    out.bloom = out.heat = out.bare = out.thaw = out.melt = out.rains = 0;
    return out;
  }

  /** The colder half of the year. Where there is no winter it brings the rains, or cold nights: `seasonAt` does not know that. */
  coldHalf(s: number): boolean {
    if (!this.year) return this.seasonAt(s) === 'autumn' || this.seasonAt(s) === 'winter';
    const { season } = PERIODS[this.year.at(Math.max(0, s))];
    return season === 'autumn' || season === 'winter';
  }

  /** Name of the time of year for the display. */
  labelAt(s: number): string {
    if (!this.year) return SEASON_LABELS[this.seasonAt(s)];
    const period = PERIODS[this.year.at(Math.max(0, s))];
    const land = this.lands?.at(Math.max(0, s));
    const cold = period.season === 'winter' || period.season === 'autumn';
    if (land === 'desert') return cold ? 'Холодные ночи' : 'Сухой сезон';
    if (land === 'savanna') return cold ? 'Сезон дождей' : 'Сухой сезон';
    if (land === 'jungle') return cold ? 'Сезон дождей' : 'Влажное лето';
    // Before a hot country the winter is over long before one gets there.
    if (cold && this.hot(s) > 0.5) return PERIODS.summer.label;
    if (land === 'sea') return period.season === 'summer' ? 'Полярное лето' : 'Полярная зима';
    if (period === PERIODS.heat && (this.lands?.coast(Math.max(0, s)) ?? 0) > 0.4) return PERIODS.summer.label;
    return period.label;
  }

  /** Strength of the northern lights if the night is clear and cold: not every night has them. */
  aurora(s: number): number {
    if (!this.year) return 0;
    const p = Math.max(0, s) / 2600;
    const i = Math.floor(p);
    // Over the frozen sea it is at home: there every other winter night has it.
    const lit = (k: number) => (mulberry32(hashInts(this.seed, 431, k))() < (this.cold((k + 0.5) * 2600) > 0.5 ? 0.55 : 0.55 / RARE) ? 1 : 0);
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

  /** Warm nights with fireflies in the woods, at lakes and in the jungle, for whole pieces of the road, 0..1. The night and the rain are the caller's business. */
  fireflies(s: number): number {
    if (!this.year || !this.lands) return 0;
    const at = Math.max(0, s);
    // Early autumn is still warm, early spring is not yet; the jungle knows no difference.
    const period = this.year.at(at);
    const warm = period === 'summer' || period === 'heat' || period === 'gold' || period === 'bloom' ? (1 - this.hot(s)) * (1 - this.cold(s)) : 0;
    const home = this.lands.value(at, FIREFLY_WOODS) * warm + this.lands.value(at, WET);
    if (home <= 0.01) return 0;
    const p = at / FIREFLY_LENGTH;
    const i = Math.floor(p);
    const lit = (k: number) => (mulberry32(hashInts(this.seed, 1513, k))() < 1 / RARE ? 1 : 0);
    return Math.min(1, home) * (lit(i) + (lit(i + 1) - lit(i)) * smoothstep(0.85, 1, p - i));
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

  /**
   * The middle of the eclipse that covers this place, or -1. Only where the sky stays open from the first bite to the last, and with no rain just before:
   * an eclipse and a rainbow never meet. Whether the sun stands high enough is the business of the hour.
   */
  eclipseAt(s: number): number {
    if (!this.year) return -1;
    const i = Math.floor((s + 90) / WEATHER_LENGTH);
    const middle = i * WEATHER_LENGTH + ECLIPSE.half - 90;
    if (i < 1 || Math.abs(s - middle) >= ECLIPSE.half) return -1;
    let chosen = this.eclipses.get(i);
    if (chosen === undefined) {
      chosen = mulberry32(hashInts(this.seed, 1501, i))() < 0.09 && [-750, -250, 250, 750].every((d) => this.open(middle + d) && this.rainbow(middle + d) === 0);
      this.eclipses.set(i, chosen);
    }
    return chosen ? middle : -1;
  }
  private readonly eclipses = new Map<number, boolean>();
  private readonly halos = new Map<number, boolean>();

  /** How much of the sun the moon covers, 0..1; 1 = total. */
  eclipse(s: number): number {
    const middle = this.eclipseAt(s);
    return middle < 0 ? 0 : clamp((ECLIPSE.half - Math.abs(s - middle)) / ECLIPSE.ramp, 0, 1);
  }

  /** A sky with next to no clouds and nothing falling. */
  private open(s: number): boolean {
    const now = this.weather(s, spare);
    return now.cloud < 0.3 && now.fall < 0.1;
  }

  /** Halo and mock suns in a clear frost, 0..1. Not in every winter: and the sun has to be low, which again the hour knows. */
  threeSuns(s: number): number {
    if (!this.year) return 0;
    const i = Math.floor(s / WEATHER_LENGTH);
    const from = i * WEATHER_LENGTH + 150;
    const into = s - from;
    if (i < 1 || into <= 0 || into >= HALO.length) return 0;
    let chosen = this.halos.get(i);
    if (chosen === undefined) {
      chosen = mulberry32(hashInts(this.seed, 1502, i))() < 0.75 && [0, HALO.length / 2, HALO.length].every((d) => this.open(from + d) && this.winter(from + d) > 0.85 && this.touch(from + d, frost).melt < 0.1 && this.eclipseAt(from + d) < 0);
      this.halos.set(i, chosen);
    }
    return chosen ? smoothstep(0, HALO.fade, into) * smoothstep(HALO.length, HALO.length - HALO.fade, into) : 0;
  }

  mix(s: number, out: SeasonMix): SeasonMix {
    if (this.year) {
      this.year.mix(Math.max(0, s), out);
      const hot = this.hot(s);
      if (hot > 0) for (const k of SEASONS) out[k] += ((k === 'summer' ? 1 : 0) - out[k]) * hot;
      const cold = this.cold(s);
      if (cold > 0) for (const k of SEASONS) out[k] += ((k === 'winter' ? 1 : 0) - out[k]) * cold;
      return out;
    }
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
    if (this.year) return this.hot(s) > 0.5 ? 'summer' : this.cold(s) > 0.5 ? 'winter' : PERIODS[this.year.at(Math.max(0, s))].season;
    if (this.options.season !== 'cycle') return this.options.season;
    const p = Math.max(0, s) / SEASON_LENGTH;
    // The name changes halfway through the transition.
    return SEASONS[Math.floor(p + SEASON_BLEND / SEASON_LENGTH / 2) % 4];
  }

  winter(s: number): number {
    if (this.year) {
      const own = this.year.mix(Math.max(0, s), season).winter * (1 - this.hot(s));
      return own + (1 - own) * this.cold(s);
    }
    if (this.options.season !== 'cycle') return this.options.season === 'winter' ? 1 : 0;
    const p = Math.max(0, s) / SEASON_LENGTH;
    const i = Math.floor(p);
    const t = smoothstep(1 - SEASON_BLEND / SEASON_LENGTH, 1, p - i);
    return i % 4 === 2 ? 1 - t : i % 4 === 1 ? t : 0;
  }

  weatherAt(s: number): WeatherKind {
    const p = Math.max(0, s) / WEATHER_LENGTH;
    const kind = this.kind(Math.floor(p + WEATHER_BLEND / WEATHER_LENGTH / 2));
    if (this.cold(s) > 0.5) return kind === 'rain' ? 'snow' : kind === 'storm' ? 'blizzard' : kind;
    if (this.hot(s) < 0.5) return kind;
    // What was drawn for the land next door comes across the border in another shape.
    if (this.nature(s).dry > 0.5) return kind === 'clear' ? kind : 'cloudy';
    return kind === 'snow' ? 'rain' : kind === 'blizzard' ? 'storm' : kind;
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
    // No thunder over the ice.
    out.storm *= 1 - this.cold(s);
    const { dry } = this.nature(s);
    if (dry > 0) {
      out.fall *= 1 - dry;
      out.fog *= 1 - dry;
      out.storm *= 1 - dry;
      out.cloud *= 1 - 0.5 * dry;
    }
    return out;
  }

  private kind(cell: number): WeatherKind {
    if (this.options.weather !== 'auto') return this.options.weather;
    // Every drive in the changing world starts under a clear sky.
    if (cell <= 0 && this.options.season === 'cycle') return 'clear';
    let kind = this.kinds.get(cell);
    if (!kind) {
      let roll = mulberry32(hashInts(this.seed, 401, cell))();
      const middle = (cell + 0.5) * WEATHER_LENGTH;
      const table = this.rains(middle) > 0.5 ? RAINY : (this.year && this.lands && OWN_CHANCES[this.lands.at(middle)]) || CHANCES[this.seasonAt(middle)];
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
/** `rainbow` uses `earlier` itself. */
const spare: Weather = { ...weather };
const polar: SeasonMix = { ...season };
const touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
/** For the three suns: where meltwater stands on the ice there is no hard frost. */
const frost: Touch = { ...touch };

export function roadState(climate: Climate, noise: Noise, noise2: Noise, s: number, out: RoadState): RoadState {
  climate.mix(s, season);
  climate.weather(s, weather);
  climate.touch(s, touch);
  const thaw = 1 - season.winter;
  out.dirt = smoothstep(-0.15, 0.25, noise2(s / 420, 5.5));
  out.wet = clamp(weather.fall * 1.1 + season.spring * 0.35 + season.autumn * 0.12, 0, 1) * thaw;
  // Meltwater stands on the road; in the heat it is dry whatever else happens.
  out.wet = clamp(out.wet + touch.thaw * 0.6, 0, 1) * (1 - 0.8 * touch.heat);
  const { dry, wet } = climate.nature(s);
  out.wet *= 1 - dry;
  const soft = clamp(season.spring + season.autumn * 0.55 + weather.fall * 0.45 + wet * 0.6, 0, 1) * (0.35 + 0.65 * out.dirt) * (1 - dry);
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
