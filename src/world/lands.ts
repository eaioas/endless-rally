import { hashInts, lerp, mulberry32, smoothstep } from '../core/rng';

/** Countries the endless road runs through. Each has its own trees, fields, colours and settlements. */
export type LandName = 'forest' | 'steppe' | 'lakes' | 'taiga' | 'red' | 'desert' | 'jungle' | 'canyon' | 'sea' | 'city' | 'savanna';
export const LANDS: LandName[] = ['forest', 'steppe', 'lakes', 'taiga', 'red', 'desert', 'jungle', 'canyon', 'sea', 'city', 'savanna'];
/** Came later than the others: they take the place of an ordinary country here and there, so that all roads known before stay as they were. */
const LATER: LandName[] = ['city', 'savanna'];
const ORDINARY: LandName[] = ['forest', 'steppe', 'lakes', 'taiga'];
/** How many of the places that would suit a town have one. */
const TOWNS = 0.45;
/** The same for a savanna, of the places that are left. */
const SAVANNAS = 0.5;
const LAND_LABELS: Record<LandName, string> = { forest: 'Перелески', steppe: 'Степь', lakes: 'Озёрный край', taiga: 'Тайга', red: 'Красные скалы', desert: 'Пустыня', jungle: 'Джунгли', canyon: 'Каньон', sea: 'Замёрзшее море', city: 'Заброшенный город', savanna: 'Саванна' };
export type HotLand = 'desert' | 'jungle' | 'savanna';
export type LandMix = Record<LandName, number>;
/** A number for every country; those not named get 0. */
export const landMix = (values: Partial<LandMix> = {}): LandMix => ({ forest: 0, steppe: 0, lakes: 0, taiga: 0, red: 0, desert: 0, jungle: 0, canyon: 0, sea: 0, city: 0, savanna: 0, ...values });
/** Countries without a winter: whatever the year does elsewhere, no snow falls there. */
export const HOT = landMix({ desert: 1, jungle: 1, savanna: 1 });
/** The opposite: ice that never melts, whatever the year does elsewhere. */
export const COLD = landMix({ sea: 1 });
/** Never side by side: between cold and hot, or dry and wet, there is always something in between. */
const STRANGERS: [LandName, LandName][] = [['desert', 'taiga'], ['desert', 'lakes'], ['desert', 'jungle'], ['jungle', 'taiga'], ['jungle', 'red'], ['sea', 'desert'], ['sea', 'jungle'], ['sea', 'red'], ['sea', 'steppe'], ['city', 'desert'], ['city', 'jungle'], ['city', 'sea'], ['savanna', 'taiga'], ['savanna', 'lakes'], ['savanna', 'sea'], ['savanna', 'city']];
const strangers = (a: LandName, b: LandName) => STRANGERS.some(([p, q]) => (p === a && q === b) || (p === b && q === a));

/** Countries with two looks each: golden dunes or a land of cacti, dark woods full of lianas or sunny tropics, red sandstone or a grey gorge, white pack ice or blue glass, a town under leaves or a rusty works, golden grass with umbrella trees or red earth with baobabs. */
export interface LandLook {
  desert: 'dunes' | 'cacti';
  jungle: 'deep' | 'bright';
  canyon: 'red' | 'gorge';
  sea: 'pack' | 'glass';
  city: 'green' | 'works';
  savanna: 'acacia' | 'baobab';
}
/** Every combination once, so that nothing is made while driving: the hot country counts 1, the canyon 2, the sea 4, the town 8, the savanna 16. */
const LOOKS: LandLook[] = Array.from({ length: 32 }, (_, i) => ({ desert: i & 1 ? 'cacti' : 'dunes', jungle: i & 1 ? 'bright' : 'deep', canyon: i & 2 ? 'gorge' : 'red', sea: i & 4 ? 'glass' : 'pack', city: i & 8 ? 'works' : 'green', savanna: i & 16 ? 'baobab' : 'acacia' }));
const LOOK_LABELS = { dunes: 'Пустыня', cacti: 'Кактусовая пустыня', deep: 'Джунгли', bright: 'Тропики', red: 'Красный каньон', gorge: 'Тёмное ущелье', pack: 'Замёрзшее море', glass: 'Синий лёд', green: 'Заросший город', works: 'Мёртвый завод', acacia: 'Саванна', baobab: 'Край баобабов' };
/** Next to these a canyon is of red sandstone, elsewhere of dark rock. */
const SANDY: LandName[] = ['desert', 'red', 'steppe'];

const BLEND = 520;
/** Metres before the sea in which the land comes down to it, and behind it in which it rises again. */
const SHORE = { down: 1100, flat: 240, lift: 330, up: 620 };

interface Part {
  from: number;
  to: number;
  name: LandName;
  look: number;
}

/** Which country lies at a distance along the road. Without variety it is the forest all the way, as in timed stages. */
export class Lands {
  /** `look` = which of its looks a hot country wears this time. */
  private readonly parts: Part[];
  /** The same before the towns were put in, and with the towns but without savannas: each always one further than the next. */
  private readonly drawn: Part[];
  private readonly towned: Part[];
  private towns = 0;
  private savannas = 0;
  /** Hot countries met so far, by name: their looks take turns. */
  private readonly met = new Map<LandName, number>();
  private readonly rng;
  private last = 0;

  constructor(
    private readonly seed: number,
    readonly varied: boolean,
  ) {
    this.rng = mulberry32(hashInts(seed, 1201));
    this.drawn = [{ from: -1e6, to: varied ? lerp(1500, 2600, this.rng()) : Infinity, name: 'forest', look: 0 }];
    this.towned = [this.drawn[0]];
    this.parts = [this.drawn[0]];
  }

  private find(s: number): number {
    const { parts } = this;
    while (parts[parts.length - 1].to < s + BLEND) this.settle();
    let i = this.last;
    while (i > 0 && s < parts[i].from) i--;
    while (s >= parts[i].to) i++;
    return (this.last = i);
  }

  /** One country more, as the dice fall. */
  private draw() {
    const { drawn, rng } = this;
    const end = drawn[drawn.length - 1];
    const before = drawn[drawn.length - 2]?.name;
    // Never the same twice, and seldom back to where one just came from.
    const choice = LANDS.filter((l) => !LATER.includes(l) && l !== end.name && !strangers(l, end.name) && (l !== before || rng() < 0.3));
    const to = end.to + lerp(2400, 5600, rng());
    const name = choice[Math.floor(rng() * choice.length)];
    const times = this.met.get(name) ?? 0;
    this.met.set(name, times + 1);
    const look = name === 'canyon' ? (SANDY.includes(end.name) ? 0 : 1) : (times + (hashInts(this.seed, 1202, LANDS.indexOf(name)) % 2)) % 2;
    drawn.push({ from: end.to, to, name, look });
  }

  /** The drawn country, or a town in its place if that suits both neighbours. */
  private build() {
    const { drawn, towned: parts } = this;
    const i = parts.length;
    while (drawn.length < i + 2) this.draw();
    const here = drawn[i];
    const suits = ORDINARY.includes(here.name) && [parts[i - 1].name, drawn[i + 1].name].every((n) => n !== 'city' && !strangers('city', n));
    if (suits && mulberry32(hashInts(this.seed, 1203, i))() < TOWNS) parts.push({ ...here, name: 'city', look: (this.towns++ + (hashInts(this.seed, 1204) % 2)) % 2 });
    else parts.push(here);
  }

  /** The next country for good. Where no town came, there may be a savanna. */
  private settle() {
    const { towned, parts } = this;
    const i = parts.length;
    while (towned.length < i + 2) this.build();
    const here = towned[i];
    const suits = ORDINARY.includes(here.name) && [parts[i - 1].name, towned[i + 1].name].every((n) => n !== 'savanna' && !strangers('savanna', n));
    if (suits && mulberry32(hashInts(this.seed, 1205, i))() < SAVANNAS) parts.push({ ...here, name: 'savanna', look: (this.savannas++ + (hashInts(this.seed, 1206) % 2)) % 2 });
    else parts.push(here);
  }

  at(s: number): LandName {
    const i = this.find(s);
    return s > this.parts[i].to - BLEND / 2 ? this.parts[i + 1].name : this.parts[i].name;
  }

  /** How the hot country and the canyon at this place look, or those whose border is close. A desert and a jungle never touch, so there is only one answer. */
  look(s: number): LandLook {
    const i = this.find(s);
    const [here, next] = [this.parts[i], this.parts[i + 1]];
    const wild = (p?: Part) => p?.name === 'desert' || p?.name === 'jungle';
    const hot = wild(here) ? here : wild(next) ? next : null;
    const canyon = here.name === 'canyon' ? here : next?.name === 'canyon' ? next : null;
    const sea = here.name === 'sea' ? here : next?.name === 'sea' ? next : null;
    const city = here.name === 'city' ? here : next?.name === 'city' ? next : null;
    const savanna = here.name === 'savanna' ? here : next?.name === 'savanna' ? next : null;
    return LOOKS[(hot?.look ?? 0) + (canyon?.look ?? 0) * 2 + (sea?.look ?? 0) * 4 + (city?.look ?? 0) * 8 + (savanna?.look ?? 0) * 16];
  }

  /** How far the land has come down to the level of the sea, 0..1. It begins long before the ice. */
  coast(s: number): number {
    if (!this.varied) return 0;
    this.find(s + SHORE.down);
    const i = this.find(s);
    const [before, here, next] = [this.parts[i - 1], this.parts[i], this.parts[i + 1]];
    let out = here.name === 'sea' ? 1 - smoothstep(here.to - SHORE.lift, here.to + SHORE.up, s) : 0;
    if (before?.name === 'sea') out = 1 - smoothstep(before.to - SHORE.lift, before.to + SHORE.up, s);
    if (next?.name === 'sea') out = Math.max(out, smoothstep(next.from - SHORE.down, next.from - SHORE.flat, s));
    return out;
  }

  /** From where to where the sea reaches that one is on or that comes next; null when there is none near. */
  seaAt(s: number): { from: number; to: number } | null {
    if (!this.varied) return null;
    const i = this.find(s);
    return this.parts[i].name === 'sea' ? this.parts[i] : null;
  }

  /** The same for a town. */
  townAt(s: number): { from: number; to: number } | null {
    if (!this.varied) return null;
    const i = this.find(s);
    return this.parts[i].name === 'city' ? this.parts[i] : null;
  }

  /** The hot country one is well inside of. Not at its border: snow may still lie there, and palms in the snow would be nonsense. */
  hotAt(s: number): HotLand | null {
    if (!this.varied || this.value(s, HOT) < 0.985) return null;
    const land = this.at(s);
    return land === 'desert' || land === 'jungle' || land === 'savanna' ? land : null;
  }

  label(s: number): string {
    const land = this.at(s);
    return land === 'desert' || land === 'jungle' || land === 'canyon' || land === 'sea' || land === 'city' || land === 'savanna' ? LOOK_LABELS[this.look(s)[land]] : LAND_LABELS[land];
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
