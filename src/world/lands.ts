import { hashInts, lerp, mulberry32, smoothstep } from '../core/rng';

/** Countries the endless road runs through. Each has its own trees, fields, colours and settlements. */
export type LandName = 'forest' | 'steppe' | 'lakes' | 'taiga' | 'red' | 'desert' | 'jungle' | 'canyon';
export const LANDS: LandName[] = ['forest', 'steppe', 'lakes', 'taiga', 'red', 'desert', 'jungle', 'canyon'];
const LAND_LABELS: Record<LandName, string> = { forest: 'Перелески', steppe: 'Степь', lakes: 'Озёрный край', taiga: 'Тайга', red: 'Красные скалы', desert: 'Пустыня', jungle: 'Джунгли', canyon: 'Каньон' };
export type LandMix = Record<LandName, number>;
/** A number for every country; those not named get 0. */
export const landMix = (values: Partial<LandMix> = {}): LandMix => ({ forest: 0, steppe: 0, lakes: 0, taiga: 0, red: 0, desert: 0, jungle: 0, canyon: 0, ...values });
/** Countries without a winter: whatever the year does elsewhere, no snow falls there. */
export const HOT = landMix({ desert: 1, jungle: 1 });
/** Never side by side: between cold and hot, or dry and wet, there is always something in between. */
const STRANGERS: [LandName, LandName][] = [['desert', 'taiga'], ['desert', 'lakes'], ['desert', 'jungle'], ['jungle', 'taiga'], ['jungle', 'red']];
const strangers = (a: LandName, b: LandName) => STRANGERS.some(([p, q]) => (p === a && q === b) || (p === b && q === a));

/** Countries with two looks each: golden dunes or a land of cacti, dark woods full of lianas or sunny tropics, red sandstone or a grey gorge. */
export interface LandLook {
  desert: 'dunes' | 'cacti';
  jungle: 'deep' | 'bright';
  canyon: 'red' | 'gorge';
}
/** First by the look of the hot country, then by that of the canyon. */
const LOOKS: LandLook[][] = (['red', 'gorge'] as const).reduce<LandLook[][]>((all, canyon) => {
  all[0].push({ desert: 'dunes', jungle: 'deep', canyon });
  all[1].push({ desert: 'cacti', jungle: 'bright', canyon });
  return all;
}, [[], []]);
const LOOK_LABELS = { dunes: 'Пустыня', cacti: 'Кактусовая пустыня', deep: 'Джунгли', bright: 'Тропики', red: 'Красный каньон', gorge: 'Тёмное ущелье' };
/** Next to these a canyon is of red sandstone, elsewhere of dark rock. */
const SANDY: LandName[] = ['desert', 'red', 'steppe'];

const BLEND = 520;

/** Which country lies at a distance along the road. Without variety it is the forest all the way, as in timed stages. */
export class Lands {
  /** `look` = which of its looks a hot country wears this time. */
  private readonly parts: { from: number; to: number; name: LandName; look: number }[];
  /** Hot countries met so far, by name: their looks take turns. */
  private readonly met = new Map<LandName, number>();
  private readonly rng;
  private last = 0;

  constructor(
    private readonly seed: number,
    readonly varied: boolean,
  ) {
    this.rng = mulberry32(hashInts(seed, 1201));
    this.parts = [{ from: -1e6, to: varied ? lerp(1500, 2600, this.rng()) : Infinity, name: 'forest', look: 0 }];
  }

  private find(s: number): number {
    const { parts, rng } = this;
    while (parts[parts.length - 1].to < s + BLEND) {
      const end = parts[parts.length - 1];
      const before = parts[parts.length - 2]?.name;
      // Never the same twice, and seldom back to where one just came from.
      const choice = LANDS.filter((l) => l !== end.name && !strangers(l, end.name) && (l !== before || rng() < 0.3));
      const to = end.to + lerp(2400, 5600, rng());
      const name = choice[Math.floor(rng() * choice.length)];
      const times = this.met.get(name) ?? 0;
      this.met.set(name, times + 1);
      const look = name === 'canyon' ? (SANDY.includes(end.name) ? 0 : 1) : (times + (hashInts(this.seed, 1202, LANDS.indexOf(name)) % 2)) % 2;
      parts.push({ from: end.to, to, name, look });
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

  /** How the hot country and the canyon at this place look, or those whose border is close. Two hot ones never touch, so there is only one answer. */
  look(s: number): LandLook {
    const i = this.find(s);
    const [here, next] = [this.parts[i], this.parts[i + 1]];
    const hot = HOT[here.name] ? here : next && HOT[next.name] ? next : null;
    const canyon = here.name === 'canyon' ? here : next?.name === 'canyon' ? next : null;
    return LOOKS[hot?.look ?? 0][canyon?.look ?? 0];
  }

  /** The hot country one is well inside of. Not at its border: snow may still lie there, and palms in the snow would be nonsense. */
  hotAt(s: number): 'desert' | 'jungle' | null {
    if (!this.varied || this.value(s, HOT) < 0.985) return null;
    const land = this.at(s);
    return land === 'desert' || land === 'jungle' ? land : null;
  }

  label(s: number): string {
    const land = this.at(s);
    return land === 'desert' || land === 'jungle' || land === 'canyon' ? LOOK_LABELS[this.look(s)[land]] : LAND_LABELS[land];
  }

  mix(s: number, out: LandMix): LandMix {
    for (const name of LANDS) out[name] = 0;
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
