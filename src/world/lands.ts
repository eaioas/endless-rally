import { hashInts, lerp, mulberry32, smoothstep } from '../core/rng';

/** Countries the endless road runs through. Each has its own trees, fields, colours and settlements. */
export type LandName = 'forest' | 'steppe' | 'lakes' | 'taiga' | 'red';
export const LANDS: LandName[] = ['forest', 'steppe', 'lakes', 'taiga', 'red'];
export const LAND_LABELS: Record<LandName, string> = { forest: 'Перелески', steppe: 'Степь', lakes: 'Озёрный край', taiga: 'Тайга', red: 'Красные скалы' };
export type LandMix = Record<LandName, number>;

const BLEND = 520;

/** Which country lies at a distance along the road. Without variety it is the forest all the way, as in timed stages. */
export class Lands {
  private readonly parts: { from: number; to: number; name: LandName }[];
  private readonly rng;
  private last = 0;

  constructor(
    seed: number,
    readonly varied: boolean,
  ) {
    this.rng = mulberry32(hashInts(seed, 1201));
    this.parts = [{ from: -1e6, to: varied ? lerp(1500, 2600, this.rng()) : Infinity, name: 'forest' }];
  }

  private find(s: number): number {
    const { parts, rng } = this;
    while (parts[parts.length - 1].to < s + BLEND) {
      const end = parts[parts.length - 1];
      const before = parts[parts.length - 2]?.name;
      // Never the same twice, and seldom back to where one just came from.
      const choice = LANDS.filter((l) => l !== end.name && (l !== before || rng() < 0.3));
      parts.push({ from: end.to, to: end.to + lerp(2400, 5600, rng()), name: choice[Math.floor(rng() * choice.length)] });
    }
    let i = this.last;
    while (i > 0 && s < parts[i].from) i--;
    while (s >= parts[i].to) i++;
    return (this.last = i);
  }

  at(s: number): LandName {
    const i = this.find(s);
    return s > this.parts[i].to - BLEND / 2 ? this.parts[i + 1].name : this.parts[i].name;
  }

  mix(s: number, out: LandMix): LandMix {
    out.forest = out.steppe = out.lakes = out.taiga = out.red = 0;
    const i = this.find(s);
    const t = smoothstep(this.parts[i].to - BLEND, this.parts[i].to, s);
    out[this.parts[i].name] += 1 - t;
    if (t > 0) out[this.parts[i + 1].name] += t;
    return out;
  }

  /** A number that depends on the country, smooth across the borders. */
  value(s: number, table: LandMix): number {
    if (!this.varied) return table.forest;
    const i = this.find(s);
    const here = table[this.parts[i].name];
    const t = smoothstep(this.parts[i].to - BLEND, this.parts[i].to, s);
    return t > 0 ? lerp(here, table[this.parts[i + 1].name], t) : here;
  }
}
