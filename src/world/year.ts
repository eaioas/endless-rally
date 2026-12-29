import { hashInts, lerp, mulberry32, smoothstep, type Rng } from '../core/rng';
import type { Season, SeasonMix } from './climate';

/** What a period adds to its season, 0..1. */
export interface Touch {
  /** Trees and meadows in flower. */
  bloom: number;
  /** Burnt grass, dust and glare. */
  heat: number;
  /** Leaves are down, the land is brown. */
  bare: number;
  /** Snow is going: puddles and dripping. */
  thaw: number;
  /** Summer on the frozen sea: pools of meltwater on the ice, and a sun that does not set. */
  melt: number;
  /** The rainy season of the savanna: green grass, and a shower every other hour. */
  rains: number;
}
export type PeriodName = 'summer' | 'heat' | 'gold' | 'bare' | 'firstSnow' | 'winter' | 'thaw' | 'spring' | 'bloom';

interface Period {
  label: string;
  /** The season it belongs to for weather, sounds and names. */
  season: Season;
  mix: Partial<SeasonMix>;
  touch?: Partial<Touch>;
}
export const PERIODS: Record<PeriodName, Period> = {
  summer: { label: 'Лето', season: 'summer', mix: { summer: 1 } },
  heat: { label: 'Жара', season: 'summer', mix: { summer: 1 }, touch: { heat: 1 } },
  gold: { label: 'Золотая осень', season: 'autumn', mix: { autumn: 1 } },
  bare: { label: 'Поздняя осень', season: 'autumn', mix: { autumn: 1 }, touch: { bare: 1 } },
  firstSnow: { label: 'Первый снег', season: 'winter', mix: { autumn: 0.5, winter: 0.5 }, touch: { bare: 1 } },
  winter: { label: 'Зима', season: 'winter', mix: { winter: 1 } },
  thaw: { label: 'Оттепель', season: 'spring', mix: { winter: 0.42, spring: 0.58 }, touch: { bare: 0.75, thaw: 1 } },
  spring: { label: 'Весна', season: 'spring', mix: { spring: 1 } },
  bloom: { label: 'Цветение', season: 'spring', mix: { spring: 1 }, touch: { bloom: 1 } },
};

const ORDER: Season[] = ['summer', 'autumn', 'winter', 'spring'];
const BLEND = 620;

/** The periods of one season this time round: never all of them, never the same length. */
function plan(season: Season, rng: Rng): [PeriodName, number][] {
  const long = () => lerp(1500, 4000, rng());
  const short = () => lerp(1100, 2000, rng());
  const [a, b] = [rng(), rng()];
  switch (season) {
    case 'summer':
      return a < 0.3 ? [['summer', long()]] : a < 0.75 ? [['summer', long()], ['heat', long()]] : [['heat', long()], ['summer', short()]];
    case 'autumn':
      return a < 0.35 ? [['gold', long()]] : [['gold', long()], ['bare', short()]];
    case 'winter':
      return a < 0.35 ? [['winter', long()]] : [['firstSnow', short()], ['winter', long()]];
    case 'spring':
      return [...(a < 0.6 ? ([['thaw', short()]] as [PeriodName, number][]) : []), ['spring', short()], ...(b < 0.75 ? ([['bloom', long()]] as [PeriodName, number][]) : [])];
  }
}

/** A living year: seasons follow each other as in nature, but every year is put together anew. */
export class Year {
  private readonly parts: { from: number; to: number; name: PeriodName }[] = [];
  private readonly rng: Rng;
  private turn = 0;
  private last = 0;

  constructor(
    seed: number,
    /** One season all the way, still with its own periods, or all of them in turn. */
    private readonly only: Season | null,
  ) {
    this.rng = mulberry32(hashInts(seed, 1301));
  }

  private find(s: number): number {
    const { parts } = this;
    while (!parts.length || parts[parts.length - 1].to < s + BLEND) {
      for (const [name, length] of plan(this.only ?? ORDER[this.turn % 4], this.rng)) {
        const end = parts[parts.length - 1];
        if (end?.name === name) end.to += length;
        else parts.push({ from: end?.to ?? -1e6, to: (end?.to ?? 0) + length, name });
      }
      this.turn++;
    }
    let i = this.last;
    while (i > 0 && s < parts[i].from) i--;
    while (s >= parts[i].to) i++;
    return (this.last = i);
  }

  private share(i: number, s: number): number {
    const { from, to } = this.parts[i];
    return smoothstep(Math.max(from, to - BLEND), to, s);
  }

  at(s: number): PeriodName {
    const i = this.find(s);
    return this.parts[s > this.parts[i].to - BLEND / 2 ? i + 1 : i].name;
  }

  mix(s: number, out: SeasonMix): SeasonMix {
    out.summer = out.autumn = out.winter = out.spring = 0;
    const i = this.find(s);
    const t = this.share(i, s);
    for (const [k, w] of [[i, 1 - t], [i + 1, t]]) {
      if (w <= 0) continue;
      const { mix } = PERIODS[this.parts[k].name];
      for (const season of ORDER) out[season] += (mix[season] ?? 0) * w;
    }
    return out;
  }

  touch(s: number, out: Touch): Touch {
    out.bloom = out.heat = out.bare = out.thaw = out.melt = 0;
    const i = this.find(s);
    const t = this.share(i, s);
    for (const [k, w] of [[i, 1 - t], [i + 1, t]]) {
      const touch = w > 0 ? PERIODS[this.parts[k].name].touch : undefined;
      if (!touch) continue;
      out.bloom += (touch.bloom ?? 0) * w;
      out.heat += (touch.heat ?? 0) * w;
      out.bare += (touch.bare ?? 0) * w;
      out.thaw += (touch.thaw ?? 0) * w;
    }
    return out;
  }
}
