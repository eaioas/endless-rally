import { hashInts, lerp, mulberry32, type Rng } from '../core/rng';
import type { Season } from './climate';
import type { LandName } from './lands';
import { ARCH, type Prop, type PropKind } from './props';
import { ROAD_STEP } from './road';
import type { Terrain } from './terrain';

/** Kinds of places people live in. Every kind has its own plan, not just other houses. */
export type Plan = 'street' | 'dachas' | 'fair' | 'farm' | 'harbour' | 'lumber' | 'resort' | 'mine' | 'kasbah' | 'huts' | 'kraal' | 'station';
/** In the land of cacti people live like in an old film, between the dunes in a town of clay. */
const CACTI: Plan[] = ['mine'];
const PLANS: Record<LandName, Plan[]> = {
  forest: ['street', 'dachas', 'fair', 'farm'],
  steppe: ['farm', 'fair', 'street'],
  lakes: ['harbour', 'harbour', 'dachas'],
  taiga: ['lumber', 'resort'],
  red: ['mine'],
  desert: ['kasbah'],
  jungle: ['huts'],
  // Nobody lives at the bottom.
  canyon: ['street'],
  sea: ['station'],
  // Only empty houses, see city.ts.
  city: ['street'],
  savanna: ['kraal'],
};

/** The one thing every place is proud of, and the name it got from it. */
export const PRIDES = [
  { kind: 'samovar', name: 'Самоварово', about: 'самый большой самовар' },
  { kind: 'goose', name: 'Гусево', about: 'памятник гусю' },
  { kind: 'rocket', name: 'Ракетное', about: 'ракета на старте' },
  { kind: 'busHouse', name: 'Маршруткино', about: 'дом из автобуса' },
  { kind: 'ship', name: 'Сухой Порт', about: 'корабль посреди поля' },
  { kind: 'saucer', name: 'Тарелкино', about: 'гости издалека' },
  { kind: 'dolls', name: 'Матрёшкино', about: 'матрёшки-великаны' },
  { kind: 'boot', name: 'Валенки', about: 'валенок сорок шестого роста' },
  { kind: 'bigPumpkin', name: 'Тыквино', about: 'тыква-рекордсмен' },
  { kind: 'dino', name: 'Ящерово', about: 'местный динозавр' },
  { kind: 'toadstool', name: 'Грибово', about: 'дом-мухомор' },
  { kind: 'bigCat', name: 'Котово', about: 'кот, который всё видит' },
  { kind: 'accordion', name: 'Гармошкино', about: 'гармонь, которая дышит сама' },
  { kind: 'bigLamp', name: 'Лампочкино', about: 'одна лампочка на всю деревню' },
  { kind: 'birdTower', name: 'Скворцово', about: 'скворечник-небоскрёб' },
  { kind: 'dumpling', name: 'Пельменево', about: 'пельмень на вилке' },
  { kind: 'pike', name: 'Щукино', about: 'щука на ветру' },
] as const satisfies { kind: PropKind; name: string; about: string }[];

/** Timed stages and their records know only the first ones; the later ones are met in free driving, at every third place or so. */
export const OLD_PRIDES = 12;

/** What a station on the ice is proud of. It has only this one, so it is not in the list where every place takes its turn. */
export const AXIS = { kind: 'axis', name: 'Земная Ось', about: 'здесь она торчит прямо изо льда' } as const satisfies { kind: PropKind; name: string; about: string };

export interface Settlement {
  plan: Plan;
  pride: (typeof PRIDES)[number] | typeof AXIS;
  /** Road point in its middle. */
  middle: number;
}

/** Settlements met so far along each road, in order, so that every one of them can be proud of something else. */
const met = new WeakMap<Terrain, { upTo: number; order: number; late: number; places: Map<number, Place>; seen: number[]; old: number; later: number }>();
/** Which of the old settlements it is, or behind how many of them it came later; late = how many later ones there are since the last old one. */
interface Place {
  order: number;
  late: number;
  /** In the free drive: which of the later prides it takes instead of an old one. */
  pride?: number;
}

/** Which of the old prides falls to a place by its turn. Those that came later take what the ones before and behind them have not thought of. */
function oldPride(terrain: Terrain, { order, late }: Place): number {
  const first = mulberry32(hashInts(terrain.seed, 320))() * OLD_PRIDES;
  const step = late > 0 ? order * 5 - 5 + [2, 3, 4, 6, 7][(late - 1) % 5] : order * 5;
  return (Math.floor(first + step) + OLD_PRIDES) % OLD_PRIDES;
}

/**
 * In the free drive about every third or fourth place has one of the later prides. It is decided from the places before
 * it alone, since planning the road ahead takes too long for one frame: after two old ones, unless this old pride has not
 * been met yet (then after three at the latest), and already after one when it has been met far more often than the
 * rarest. The later ones take turns, so none comes twice running.
 */
function choose(terrain: Terrain, list: NonNullable<ReturnType<typeof met.get>>, twin: number, place: Place) {
  // A station on the ice has its own.
  if (!terrain.lands.varied || terrain.lands.at((twin * 2 + 1) * POINTS * ROAD_STEP) === 'sea') return;
  const old = oldPride(terrain, place);
  if (list.old >= 3 || (list.old >= 2 && list.seen[old] > 0) || (list.old >= 1 && list.seen[old] > Math.min(...list.seen) + 1)) {
    const turn = Math.floor(mulberry32(hashInts(terrain.seed, 1408))() * (PRIDES.length - OLD_PRIDES));
    place.pride = OLD_PRIDES + ((turn + list.later++) % (PRIDES.length - OLD_PRIDES));
    list.old = 0;
  } else {
    list.seen[old]++;
    list.old++;
  }
}

function orderOf(terrain: Terrain, twin: number): Place {
  let list = met.get(terrain);
  if (!list) met.set(terrain, (list = { upTo: 0, order: 0, late: 0, places: new Map(), seen: new Array<number>(OLD_PRIDES).fill(0), old: 0, later: 0 }));
  const { land } = terrain;
  for (; list.upTo <= twin; list.upTo++) {
    const k = list.upTo * 2;
    let place: Place;
    if (land.came(list.upTo)) place = { order: list.order, late: ++list.late };
    else if ([k, k + 1].some((q) => land.origin(q, 1) === 'village' || land.origin(q, -1) === 'village')) {
      place = { order: list.order++, late: 0 };
      list.late = 0;
    } else continue;
    choose(terrain, list, list.upTo, place);
    list.places.set(list.upTo, place);
  }
  return list.places.get(twin) ?? { order: 0, late: 0 };
}

/** Settlements span two stretches of road. */
export function settlementAt(terrain: Terrain, stretch: number, points: number): Settlement {
  const twin = stretch >> 1;
  const middle = (twin * 2 + 1) * points;
  const dice = mulberry32(hashInts(terrain.seed, 319, twin));
  const s = middle * ROAD_STEP;
  // Fishermen live by the water, or not at all.
  const shore = [...terrain.land.lakesNear(s, 420)].some((l) => Math.hypot(l.x - terrain.road.at(terrain.road.x, s), l.z - terrain.road.at(terrain.road.z, s)) < l.radius + 210);
  const land = terrain.lands.at(s);
  const plans = (land === 'desert' && terrain.lands.look(s).desert === 'cacti' ? CACTI : PLANS[land]).filter((p) => p !== 'harbour' || shore);
  if (land === 'sea') return { plan: 'station', pride: AXIS, middle };
  // The names of the old settlements stay, whatever came later.
  const place = orderOf(terrain, twin);
  const plan = plans[Math.floor(dice() * plans.length)];
  return { plan, pride: PRIDES[place.pride ?? oldPride(terrain, place)], middle };
}

export type Put = (i: number, u: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'], room: number, scale: number, tint: number) => void;

/** Size of what one can run into, and what happens then. Everything else is soft and small. */
const BODY: Partial<Record<PropKind, [radius: number, height: number, type?: Prop['type']]>> = {
  izba: [4.2, 7], house: [4.2, 7], cottage: [4.4, 9], dacha: [2.7, 5], shop: [4.4, 5], farmhouse: [5.6, 9], stilt: [3.4, 7], chalet: [4.6, 8], barrack: [4.6, 5], saloon: [4.2, 6],
  barn: [4.6, 7], church: [5.6, 14], mill: [2.6, 7], shed: [2, 2.6], sawmill: [5, 5], silo: [1.8, 9], windpump: [0.9, 9], tower: [1.9, 9], headframe: [2.6, 11], lighthouse: [2, 13],
  greenhouse: [1.7, 2], stall: [1.3, 2.4], logstack: [1.8, 2], tractor: [1.5, 2], haystack: [1.5, 2.4], bale: [0.8, 1.4], boat: [1.2, 1], well: [0.8, 2.2], woodpile: [0.9, 1.2], apple: [0.25, 3],
  lamp: [0.18, 4.6], pylon: [0.4, 9], adobe: [4.2, 6], domed: [3.4, 5], windTower: [1.6, 9], hut: [2.6, 6], rondavel: [2.5, 4.4], granary: [0.95, 2.6], baobab: [2, 8], acacia: [0.32, 5], longhouse: [4.8, 6], totem: [0.6, 5], palm: [0.28, 6], xmasTree: [1.2, 9], snowFort: [2.6, 2], cart: [0.9, 1.2],
  module: [3.4, 4.4], radome: [2.3, 7], aerial: [0.6, 15], crawler: [1.9, 2.6], axis: [1.9, 9],
  mail: [1.1, 2.6], picket: [0.9, 0.9, 'breakable'], fence: [0.9, 1, 'breakable'], barrel: [0.4, 1, 'breakable'], beehive: [0.35, 1, 'breakable'], parasol: [0.4, 2.2, 'breakable'],
  samovar: [2.2, 8], goose: [1.8, 7], rocket: [1.8, 13], busHouse: [2.6, 3], ship: [4.2, 6], saucer: [3, 2.5], dolls: [2.2, 6], boot: [2.4, 6], bigPumpkin: [2.6, 4], dino: [2.4, 6], toadstool: [2.4, 6], bigCat: [2.6, 6],
  accordion: [3.5, 5], bigLamp: [2.5, 9], birdTower: [1.6, 11], dumpling: [1.8, 8], pike: [0.9, 10],
};

/** Road points in one stretch, the same number as STRETCH in props. */
const POINTS = 64;

/** Metres from the beginning of a settlement to its post office. */
export const MAIL_AT = 17 * ROAD_STEP;
/** Length of a settlement. */
export const PLACE = POINTS * 2 * ROAD_STEP;

/** A post office: at the entrance of a settlement, beside the road. */
export interface Mail {
  /** Number of the settlement along the road. */
  id: number;
  s: number;
  side: number;
  name: string;
}

function mailAt(terrain: Terrain, twin: number): Mail | null {
  const side = twin % 2 ? 1 : -1;
  if (terrain.land.plot(twin * 2, side) !== 'village') return null;
  const { pride } = settlementAt(terrain, twin * 2, POINTS);
  return { id: twin, s: twin * PLACE + MAIL_AT, side, name: pride.name };
}

/** In the savanna the cattle spend the night in the middle of the village, behind a ring of thorns. Metres along the road from its middle, side of the road, metres from it. */
export const PEN = { d: 26, u: 27, r: 9.5 };
export const penSide = (terrain: Terrain, middle: number) => (mulberry32(hashInts(terrain.seed, 323, middle))() < 0.5 ? 1 : -1);

/** Is there a holiday in this settlement? Never in timed runs. */
export function festive(terrain: Terrain, id: number): boolean {
  return terrain.deeds !== null && mulberry32(hashInts(terrain.seed, 1451, id))() < 0.4;
}

/** The first post office after the settlement with this number, or null when there is none within so many places. Looking far ahead takes time. */
export function mailAfter(terrain: Terrain, id: number, reach = 130): Mail | null {
  for (let twin = Math.max(0, id + 1); twin < id + reach; twin++) {
    const mail = mailAt(terrain, twin);
    if (mail) return mail;
  }
  return null;
}

/**
 * Everything that stands in a settlement. `season` changes what people do there: a rink and a fir tree in winter,
 * beds and hives in spring, tables and boats in summer, the harvest in autumn.
 */
export function settle(terrain: Terrain, place: Settlement, season: Season, put: Put) {
  const { road, seed } = terrain;
  const rng: Rng = mulberry32(hashInts(seed, 321, place.middle));
  const { middle } = place;
  const built: { x: number; z: number; r: number }[] = [];
  /** d = metres along the road from the middle, u = metres to the left of the road's edge. turn = away from facing the road. */
  const at = (d: number, u: number, kind: PropKind, turn = 0, scale = 1, tint = rng()) => {
    const i = Math.max(4, Math.round(middle + d / ROAD_STEP));
    const side = Math.sign(u);
    const face = road.heading[i] - (side * Math.PI) / 2;
    const [radius, height, type] = BODY[kind] ?? [0.01, 0.1, 'soft'];
    const across = u + side * road.halfWidth[i];
    if (radius > 1.1 && type !== 'breakable') {
      // On the inside of a bend neighbours come closer than planned: the later one stays away.
      const x = road.x[i] + Math.cos(road.heading[i]) * across;
      const z = road.z[i] - Math.sin(road.heading[i]) * across;
      if (built.some((b) => Math.hypot(b.x - x, b.z - z) < (b.r + radius) * 0.98)) return;
      built.push({ x, z, r: radius * scale });
    }
    put(i, across, kind, face + turn, radius, height, type ?? 'solid', Math.max(1.4, Math.min(8, radius + 2.5)), scale, tint);
  };
  const some = <T>(...list: T[]): T => list[Math.floor(rng() * list.length)];
  const jitter = (n: number) => (rng() - 0.5) * 2 * n;
  /** A row along the road; turn = PI/2 turns what is long across the road so that it follows it. */
  const row = (from: number, to: number, step: number, u: number, kind: PropKind, gap = NaN, tint = rng()) => {
    for (let d = from; d <= to; d += step) if (!(Math.abs(d - gap) < step * 0.6)) at(d, u, kind, Math.PI / 2, 1, tint);
  };
  /** What lies in a yard at this time of year. */
  const yardThing = (): PropKind =>
    season === 'winter' ? some('snowman', 'woodpile', 'snowFort') : season === 'spring' ? some('garden', 'beehive', 'flowerbed') : season === 'autumn' ? some('garden', 'pumpkins', 'woodpile') : some('laundry', 'parasol', 'garden', 'flowerbed');
  const home = (d: number, side: number, back: number, kind: PropKind, fenced = true) => {
    const g = rng() < 0.5 ? 1 : -1;
    const own = rng();
    at(d, side * back, kind, jitter(0.12));
    if (fenced) for (const e of [-10, -6, 6, 10]) at(d + e, side * 5.8, 'picket', Math.PI / 2, 1, own);
    at(d + g * 9, side * (back + 1), yardThing(), jitter(0.4));
    if (rng() < 0.7) at(d - g * 9, side * (back + 6), some('shed', 'shed', 'greenhouse'), jitter(0.3));
    if (rng() < 0.6) at(d - g * 8, side * 9.5, 'apple', rng() * 6, lerp(0.85, 1.2, rng()));
    if (rng() < 0.4) at(d + g * 4, side * (back - 5), some('well', 'woodpile'), 0);
  };
  const lamps = (from: number, to: number, step: number) => {
    for (let d = from, s = 1; d <= to; d += step, s = -s) at(d, s * 2.6, 'lamp');
  };
  /** The heart of a place: what people gather around, by season. */
  const heart = (d: number, u: number) => {
    if (season === 'winter') {
      at(d, u, 'xmasTree');
      at(d + 11, u + Math.sign(u) * 2, 'rink', Math.PI / 2);
      at(d - 9, u + Math.sign(u) * 3, 'snowFort', 0.4);
    } else if (season === 'autumn') {
      for (const e of [-9, -4.5, 4.5, 9]) at(d + e, u + Math.abs(e) * 0.15 * Math.sign(u), 'stall', jitter(0.15));
      at(d, u, 'pumpkins');
      at(d + 2, u + 5 * Math.sign(u), 'bale', 0.5);
    } else if (season === 'spring') {
      for (const e of [-6, 0, 6]) at(d + e, u, 'flowerbed');
      at(d + 10, u + 3 * Math.sign(u), 'beehive');
    } else {
      for (const e of [-7, -2, 3, 8]) at(d + e, u + jitter(1.6), 'parasol');
      at(d - 11, u, 'stall', 0.3);
    }
  };

  const s1 = rng() < 0.5 ? 1 : -1;
  // The pride of the place stands where nobody can miss it.
  const prideAt: Record<Plan, [number, number]> = { street: [-46, 12], dachas: [-70, 11], fair: [26, 13], farm: [-60, 13], harbour: [60, 13], lumber: [-52, 13], resort: [44, 13], mine: [-62, 13], kasbah: [-58, 13], huts: [-54, 13], kraal: [-58, 13], station: [44, 12] };
  const [pd, pu] = prideAt[place.plan];
  // The later ones are turned a little towards whoever drives up.
  at(pd, -s1 * pu, place.pride.kind, PRIDES.findIndex((p) => p.kind === place.pride.kind) < OLD_PRIDES ? 0 : s1 * 0.45, 1);
  const mail = terrain.deeds && mailAt(terrain, middle >> 7);
  if (mail) at(mail.s - middle * ROAD_STEP, mail.side * 4.4, 'mail');
  if (festive(terrain, middle >> 7)) {
    // Ropes with lamps and little flags hang across the road.
    for (const d of [-66, -33, 0, 33, 66]) {
      const i = middle + Math.round(d / ROAD_STEP);
      put(i, 0, 'festoon', road.heading[i], 0.01, 1, 'soft', -99, 1, 0.5);
      for (const side of [1, -1]) put(i, side * ARCH, 'leg', 0, 0.2, 5, 'solid', -99, 1, 0.5);
    }
  }
  const free = (d: number, side: number) => side !== -s1 || Math.abs(d - pd) > 17;

  switch (place.plan) {
    case 'street': {
      // One long street, a church on its own hill, every house another.
      for (const side of [1, -1]) {
        for (let d = -100 + (side > 0 ? 0 : 14); d < 104; d += 27 + rng() * 8) {
          if (!free(d, side) || (side === s1 && Math.abs(d - 30) < 24)) continue;
          home(d, side, 13 + rng() * 5, some('izba', 'izba', 'house', 'cottage'));
        }
      }
      at(30, s1 * 26, 'church');
      for (const e of [-13, 13]) at(30 + e, s1 * 15, 'apple', rng() * 6, 1.15);
      at(4, -s1 * 11, 'shop');
      lamps(-90, 90, 30);
      break;
    }
    case 'dachas': {
      // Tiny plots shoulder to shoulder in two rows, every gardener after his own taste.
      for (const side of [1, -1]) {
        for (let d = -88; d <= 88; d += 15.5) {
          if (!free(d, side)) continue;
          const own = rng();
          at(d, side * (9.5 + jitter(1)), 'dacha', jitter(0.2));
          at(d + 7, side * 5.2, 'picket', Math.PI / 2, 1, own);
          at(d - 5, side * 5.2, 'picket', Math.PI / 2, 1, own);
          at(d + 7.5, side * 11, some(yardThing(), 'greenhouse'), 0);
          if (rng() < 0.75) at(d + jitter(3), side * (24 + jitter(2)), 'dacha', Math.PI + jitter(0.3));
          at(d + 6, side * 19, 'apple', rng() * 6, lerp(0.7, 1, rng()));
        }
      }
      lamps(-80, 80, 40);
      break;
    }
    case 'fair': {
      // Houses in a ring look at a square with the road running through it.
      for (const side of [1, -1]) {
        for (const a of [-1.25, -0.72, -0.2, 0.32, 0.84, 1.3]) {
          const d = Math.sin(a) * 50;
          const u = 9 + Math.cos(a) * 27;
          if (free(d, side)) at(d, side * u, some('house', 'cottage', 'izba', 'shop'), side * a * 0.9);
        }
      }
      heart(-6, s1 * 11);
      heart(-4, -s1 * 14);
      at(0, s1 * 48, 'church');
      for (const d of [-88, -70, 72, 92]) for (const side of [1, -1]) if (rng() < 0.7) home(d, side, 14, some('izba', 'house'));
      lamps(-48, 48, 16);
      break;
    }
    case 'farm': {
      // One rich farm: a yard between big barns, and bales in rows across the road.
      at(0, s1 * 27, 'farmhouse');
      at(-24, s1 * 22, 'barn', s1 * 1.3);
      at(27, s1 * 24, 'barn', -s1 * 1.3);
      for (const [d, u] of [[-37, 33], [-32, 38]]) at(d, s1 * u, 'silo');
      at(42, s1 * 16, 'windpump');
      at(-7, s1 * 12, 'tractor', 0.6);
      at(10, s1 * 14, season === 'autumn' ? 'pumpkins' : season === 'winter' ? 'snowFort' : 'garden');
      for (const e of [-13, 13]) at(e, s1 * 20, 'apple', rng() * 6, 1.2);
      row(-60, -14, 4, s1 * 6, 'fence');
      row(14, 60, 4, s1 * 6, 'fence');
      // In winter the bales are gone to the barns.
      if (season !== 'winter') for (let d = -30; d < 90; d += 9) for (const u of [10, 19, 28]) if (free(d, -s1) && rng() < (season === 'spring' ? 0.25 : 0.8)) at(d + jitter(1.5), -s1 * u, 'bale', jitter(0.8));
      at(70, -s1 * 24, 'mill');
      home(-92, s1, 15, 'izba');
      home(92, s1, 15, 'house');
      lamps(-20, 20, 20);
      break;
    }
    case 'harbour': {
      // Houses on stilts stand askew in three staggered rows, boats and nets between them.
      for (let k = 0; k < 13; k++) {
        const d = -90 + k * 15;
        const u = [11, 21, 31][k % 3];
        if (free(d, 1)) at(d, u, 'stilt', 0.6 + jitter(0.15));
        if (k % 2 && free(d + 6, -1)) at(d + 6, -[13, 25][(k >> 1) % 2], some('stilt', 'dacha'), -0.6 + jitter(0.15));
        at(d + 7, (k % 2 ? 1 : -1) * 8.5, season === 'winter' ? some('snowman', 'boat') : some('boat', 'boat', 'nets'), jitter(1.2));
        if (rng() < 0.5) at(d + 4, (k % 2 ? 1 : -1) * 16, some('nets', 'barrel', 'boat'), jitter(1.5));
      }
      at(-20, s1 * 44, 'lighthouse');
      heart(18, -s1 * 9);
      lamps(-75, 75, 30);
      break;
    }
    case 'lumber': {
      // A sawmill between stacks of logs; long barracks stand with their ends to the road.
      at(0, s1 * 20, 'sawmill', Math.PI / 2);
      for (const d of [-22, -16, 17, 23, 29]) for (const u of [11, 18, 25]) if (rng() < 0.8) at(d, s1 * u, 'logstack', jitter(0.1));
      for (const d of [-44, -30, -16, 10, 24, 38]) if (free(d, -s1)) at(d, -s1 * 15, 'barrack', 0);
      at(54, -s1 * 18, 'tower');
      at(-4, s1 * 9, 'tractor', 1.2);
      for (const d of [62, 84, -72, -94]) home(d, some(1, -1), 14, 'izba', false);
      heart(-4, -s1 * 10);
      lamps(-60, 60, 24);
      break;
    }
    case 'resort': {
      // Chalets climb the slope in steps; across the road the lift goes up.
      for (const [r, u] of [[0, 14], [1, 30], [2, 46]]) for (let d = -78 + r * 12; d < 82; d += 26) if (rng() < 0.85) at(d, s1 * u, 'chalet', jitter(0.16), r === 0 && Math.abs(d) < 14 ? 1.35 : 1);
      for (let k = 0; k < 6; k++) at(-14 + k * 2, -s1 * (12 + k * 13), 'pylon');
      heart(14, -s1 * 11);
      row(-30, 30, 4, s1 * 5.6, 'fence', 0);
      at(-40, -s1 * 15, 'shop');
      lamps(-70, 70, 20);
      break;
    }
    case 'kasbah': {
      // Clay cubes shoulder to shoulder, towers that catch the wind, and a market in the middle.
      for (const side of [1, -1]) {
        for (let d = -92; d <= 92; d += 13.5) {
          if (!free(d, side) || (side === s1 && Math.abs(d) < 17)) continue;
          at(d, side * (10.5 + jitter(1)), some('adobe', 'adobe', 'domed'), jitter(0.12));
          if (rng() < 0.7) at(d + jitter(3), side * (22 + jitter(2)), some('adobe', 'domed', 'domed'), jitter(0.5));
          if (rng() < 0.45) at(d + 6.6, side * 7, some('barrel', 'cart', 'laundry'), jitter(1));
        }
      }
      for (const [d, u] of [[-28, 31], [34, 33]]) at(d, s1 * u, 'windTower', jitter(0.3));
      for (const d of [-11, -5.5, 5.5, 11]) at(d, s1 * (8 + jitter(0.6)), 'stall', jitter(0.15));
      at(0, s1 * 12, 'well');
      for (const [d, u] of [[-7, 15], [7, 15.5], [0, 18], [-14, 14], [14, 13.5]]) at(d, s1 * u, 'palm', rng() * 6, lerp(0.8, 1.15, rng()));
      lamps(-75, 75, 30);
      break;
    }
    case 'huts': {
      // Round huts among the trees, a long house for everybody, and carved faces that greet from both ends.
      for (const [d, side] of [[-88, s1], [-84, -s1], [88, s1], [84, -s1]]) at(d, side * 4.6, 'totem', jitter(0.2));
      at(0, s1 * 17, 'longhouse');
      for (let k = 0; k < 14; k++) {
        const d = -78 + k * 12;
        const side = k % 2 ? s1 : -s1;
        if (!free(d, side) || (side === s1 && Math.abs(d) < 15)) continue;
        at(d, side * [11, 18, 26][k % 3], 'hut', jitter(0.6), lerp(0.85, 1.15, rng()));
        at(d + 6.5, side * 8, some('garden', 'laundry', 'woodpile', 'barrel'), jitter(1));
        if (rng() < 0.6) at(d - 5, side * (14 + jitter(3)), 'palm', rng() * 6, lerp(0.8, 1.2, rng()));
      }
      for (const d of [-9, 9]) at(d, s1 * 9, 'stall', jitter(0.2));
      heart(12, -s1 * 10);
      lamps(-60, 60, 30);
      break;
    }
    case 'kraal': {
      // Round houses in rings: one around the cattle, one around the tree under which everything is talked over.
      const herd = penSide(terrain, middle);
      const ring = (d0: number, u0: number, r: number, n: number, side: number, from: number, to: number) => {
        for (let k = 0; k < n; k++) {
          const a = lerp(from, to, n > 1 ? k / (n - 1) : 0.5) + jitter(0.05);
          const [d, u] = [d0 + Math.sin(a) * r, u0 + Math.cos(a) * r];
          if (u > 6.5 && free(d, side)) at(d, side * u, 'rondavel', side * a + Math.PI * (u > u0 ? 0 : 1) * 0.15, lerp(0.88, 1.16, rng()));
        }
      };
      for (let k = 0; k < 15; k++) {
        const a = (k / 15) * Math.PI * 2 + 0.2;
        // The gate is on the side of the road.
        if (Math.cos(a) < -0.9) continue;
        at(PEN.d + Math.sin(a) * PEN.r, herd * (PEN.u + Math.cos(a) * PEN.r), 'boma', rng() * 6, lerp(0.9, 1.15, rng()));
      }
      ring(PEN.d, PEN.u, 17.5, 6, herd, -1.75, 1.75);
      at(-14, herd * 23, terrain.lands.look(middle * ROAD_STEP).savanna === 'baobab' ? 'baobab' : 'acacia', rng() * 6, 1.25);
      for (const [d, u] of [[-19, 18], [-9, 18.5], [-14, 16.5]]) at(d, herd * u, 'pots', rng() * 6);
      ring(-14, 23, 14, 5, herd, -1.9, 1.1);
      ring(20, 22, 13, 5, -herd, -1.7, 1.7);
      ring(-22, 21, 12, 4, -herd, -1.5, 1.5);
      for (const [d, side] of [[-76, 1], [-70, -1], [74, 1], [80, -1], [92, 1]]) if (free(d, side)) at(d, side * (13 + jitter(3)), 'rondavel', jitter(0.5));
      for (const [d, u, side] of [[7, 11, herd], [44, 12, herd], [-38, 11, herd], [2, 12, -herd], [38, 13, -herd]]) if (free(d, side)) at(d, side * u, 'granary', jitter(0.4), lerp(0.9, 1.15, rng()));
      for (const [d, u, side] of [[-2, 8, herd], [30, 9, -herd], [-30, 8.5, -herd], [52, 8, herd]]) if (free(d, side)) at(d, side * u, some('pots', 'laundry', 'pots', 'cart'), jitter(1));
      // After the rains everything is planted; before them hay is brought to the cattle.
      const wet = season === 'autumn' || season === 'winter';
      for (const [d, u, side] of [[12, 13, -herd], [-6, 14, -herd], [-32, 12, -herd], [58, 12, herd]]) if (free(d, side)) at(d, side * u, wet ? some('garden', 'garden', 'flowerbed') : some('woodpile', 'bale', 'laundry'), jitter(0.5));
      if (!wet) for (const [d, u] of [[21, 25], [30, 30]]) at(d, herd * u, 'bale', jitter(1), 0.8);
      at(8, -herd * 9.5, 'well');
      for (const d of [-4, 3]) at(d, herd * 9.5, 'stall', jitter(0.2));
      lamps(-50, 50, 50);
      break;
    }
    case 'station': {
      // Bright boxes on legs, so that the snow blows through beneath them, and everything that listens to the sky.
      for (const [d, u] of [[-37, 12], [-26, 13], [-8, 12], [4, 13], [16, 12]]) at(d, s1 * u, 'module', jitter(0.06));
      for (const [d, u] of [[-32, 25], [-2, 26], [12, 27]]) at(d, s1 * u, 'module', jitter(0.2));
      for (const d of [-22, -8, 8]) if (free(d, -s1)) at(d, -s1 * 14, 'module', jitter(0.08));
      at(32, s1 * 20, 'radome');
      at(-50, s1 * 21, 'aerial');
      at(-17, -s1 * 27, 'radome', 0, 0.7);
      at(24, s1 * 7.5, 'crawler', 1.3);
      at(-33, -s1 * 9, 'crawler', -0.9);
      for (const [d, u] of [[-17, 8], [-16, 9.2], [-18.4, 9], [27, 14], [28.4, 14.6]]) at(d, s1 * u, 'barrel', rng() * 6);
      at(18, -s1 * 11, 'xmasTree', 0, 0.7);
      lamps(-48, 40, 16);
      break;
    }
    case 'mine': {
      // Boarded fronts close to the road like a street in an old film; the shaft tower above them.
      for (const side of [1, -1]) {
        for (let d = -48; d <= 50; d += 11.5) {
          if (!free(d, side) || rng() < 0.12) continue;
          at(d, side * 8.5, some('saloon', 'saloon', 'barrack'), 0);
          if (rng() < 0.6) at(d + 5.5, side * 4, some('barrel', 'barrel', 'cart'), jitter(1));
        }
      }
      at(8, s1 * 32, 'headframe');
      for (const [d, u] of [[-6, 26], [-12, 31], [20, 27]]) at(d, s1 * u, 'cart', jitter(1));
      at(-32, -s1 * 24, 'tower');
      at(66, s1 * 14, 'windpump');
      heart(72, -s1 * 10);
      for (const d of [-86, 88]) at(d, s1 * 15, 'barrack', 0.3);
      lamps(-44, 44, 22);
      break;
    }
  }
}
