import { Color } from 'three';
import { hashInts, lerp, mulberry32, type Rng } from '../../core/rng';
import { atShore, lakesOn } from '../../world/dens';
import type { LandName } from '../../world/lands';
import { ROAD_STEP } from '../../world/road';
import { streamBend, type Lake } from '../../world/land';
import { STRETCH, TILE, crowdSpot, type Prop } from '../../world/props';
import { newSample } from '../../world/terrain';
import type { World } from '../../world/world';
import type { Animal } from './animals';
import { inTheWay, type Act, type Cruise, type Race } from './habits';
import { AGE, season4, settler, type Extra, type Push, type Season4, type Settling } from './settler';
import type { SpeciesName } from './species';

/** The five ordinary countries: each has its own inhabitants. */
export type WildLand = 'forest' | 'steppe' | 'lakes' | 'taiga' | 'red';
const WILD: LandName[] = ['forest', 'steppe', 'lakes', 'taiga', 'red'];
export const wildLand = (land: LandName): WildLand | null => (WILD.includes(land) ? (land as WildLand) : null);

/** Who of the old deer, foxes and hares stays where: everywhere the same three was dull. */
const OLD: Record<WildLand, SpeciesName[]> = { forest: ['deer', 'fox', 'hare'], steppe: ['hare'], lakes: ['fox', 'hare'], taiga: ['hare'], red: ['hare'] };
export const stays = (kind: SpeciesName, land: WildLand) => kind === 'cow' || kind === 'sheep' || OLD[land].includes(kind);

const CYGNET = new Color(0xb3aba2);
const DUCKLING = new Color(2.3, 2.2, 1.0);
const CALF = new Color(1.5, 1.25, 1.0);
const FAWN = new Color(1.35, 1.1, 0.95);
const HEN = new Color(2.2, 1.7, 1.2);
const OSTRICH_CHICK = new Color(3.4, 2.7, 1.9);

/** Puts the wild animals of one stretch in their places. The same stretch has the same ones, by day and by night others. */
export function settleWild(o: Settling, land: WildLand) {
  const { world, k } = o;
  const { terrain, seed } = world;
  const { road } = terrain;
  const first = k * STRETCH;
  const t = season4(o);
  const { season, winter, night } = t;
  const { rng, push, ground, family, open, crosses } = settler(o, t, 831);
  /** Who sleeps at night, and how, is thrown apart: by day everybody stands in the same place. */
  const dreams = mulberry32(hashInts(seed, 839, k));
  /** Some animals never leave their side of the road, others always wanted to. */
  const wander = (chance: number, at: number, side: number) => rng() < chance && open(at, road.halfWidth[at] + 6, side);
  const calf = (birth: number, adult = 0.86) => lerp(birth, adult, t.age);

  const crowd = crowdSpot(terrain, k, world.rally);
  const village = terrain.land.plot(k, 1) === 'village' || terrain.land.plot(k, -1) === 'village';
  for (const side of [1, -1]) {
    const plot = terrain.land.plot(k, side);
    const [roll, at, u, many] = [rng(), first + 8 + Math.floor(rng() * (STRETCH - 16)), rng(), rng()];
    // Big ones stay away from people and fences, and in the high corn nobody would see them.
    if (k < 2 || village || plot === 'pasture' || plot === 'wheat' || plot === 'sunflower') continue;
    const shy = crowd !== null && Math.abs(crowd.index - at) < 30;
    const herd = (kind: SpeciesName, act: Act, n: number, wide: number, near: number, deep: number, extra: () => Extra = () => ({})) => {
      const out: (Animal | null)[] = [];
      // At night most of a herd lies down, and somebody always stands and listens.
      for (; n > 0; n--) out.push(ground(kind, night && act === 'graze' && dreams() < 0.72 ? 'rest' : act, at + (rng() - 0.5) * wide, side, near + rng() * deep, extra()));
      return out;
    };
    if (land === 'forest') {
      if (roll < 0.15 && !shy) {
        const goes = wander(0.4, at, side);
        const sow = ground('boar', 'roam', at, side, goes ? 3.4 : 6 + u * 7, { size: 1.05 });
        if (goes) crosses([sow], at, side, 2, 0);
        // The stripes are gone by autumn.
        if (winter || season === 'autumn') family(sow, 'boar', 2 + Math.floor(many * 3), calf(0.4, 0.8), 1.3);
        else family(sow, 'piglet', 4 + Math.floor(many * 4), 1 + t.age * 0.35, 0.75);
      } else if (roll < (night ? 0.42 : 0.27) && !winter && !t.late) {
        const goes = wander(night ? 0.45 : 0.2, at, side);
        const one = ground('hedgehog', 'roam', at, side, goes ? 1.5 : 1.4 + u * 2, { size: lerp(1, 1.25, many) }, 0.9);
        if (goes) crosses([one], at, side, 0.9, 0);
      }
    } else if (land === 'steppe') {
      if (roll < 0.2) {
        const n = 6 + Math.floor(many * 8);
        const way = rng();
        const young = () => (rng() < 0.28 ? { size: calf(0.5) } : {});
        if (way < 0.3) runners(o, 'saiga', at, side, n, rng, push, night);
        else if (way < 0.68 && open(at, road.halfWidth[at] + 9, side)) crosses(herd('saiga', 'graze', n, 13, 5, 9, young), at, side, 9.5, 0.28);
        else herd('saiga', 'graze', n, 16, 7, 16, young);
      } else if (roll < 0.33 && !winter) {
        const cocks = herd('bustard', night ? 'rest' : 'graze', 2 + Math.floor(many * 3), 9, 6, 8);
        if (season === 'spring' && !night && cocks[0]) cocks[0].habit!.act = 'dance';
      } else if (roll < 0.47) runners(o, 'horse', at, side, 5 + Math.floor(many * 5), rng, push, night);
    } else if (land === 'lakes') {
      const nest = season === 'spring' || season === 'summer';
      if (roll < 0.26 && !winter && (plot === 'meadow' || plot === 'wild')) {
        const goose = ground('goose', night ? 'rest' : 'roam', at, side, 4 + u * 5, { tame: nest });
        if (nest) family(goose, 'goose', 3 + Math.floor(many * 4), calf(0.42), 0.6, { coat: DUCKLING, tame: true });
        herd('goose', 'graze', 2 + Math.floor(many * 5), 9, 4, 7);
      } else if (roll < 0.4 && nest && !night && open(at, road.halfWidth[at] + 4, side)) {
        // From one water to the other, right across the road.
        const mother = ground('duck', 'roam', at, side, 2.4, { tame: true, size: 1.15, heading: road.heading[at] + (many < 0.5 ? 0 : Math.PI) }, 1.6);
        family(mother, 'duck', 4 + Math.floor(many * 5), calf(0.5), 0.34, { coat: DUCKLING, tame: true });
        crosses([mother], at, side, 1, 0);
      }
    } else if (land === 'taiga') {
      if (roll < 0.1 && !shy) {
        const goes = wander(0.45, at, side);
        const bull = ground('moose', goes ? 'roam' : 'graze', at, side, goes ? 4 : 7 + u * 8);
        if (goes) crosses([bull], at, side, 1.9, 0);
      } else if (roll < 0.17 && !shy) {
        const goes = wander(0.45, at, side);
        const cow = ground('moosecow', 'roam', at, side, goes ? 4 : 8 + u * 7);
        family(cow, 'moosecow', winter ? 1 : 1 + Math.floor(many * 1.4), calf(0.48), 2.2, { coat: season === 'winter' ? undefined : FAWN });
        if (goes) crosses([cow], at, side, 1.9, 0);
      } else if (roll < 0.25 && !winter && !t.late && !shy) {
        const goes = wander(0.35, at, side);
        const bear = ground('brownbear', night ? 'rest' : 'roam', at, side, goes && !night ? 4 : 9 + u * 8);
        const cubs = 1 + Math.floor(many * 2.6);
        const climber = !goes && !night && cubs > 1 && bear !== null && cubInTree(world, bear, calf(0.36, 0.62), push, rng);
        family(bear, 'brownbear', climber ? cubs - 1 : cubs, calf(0.36, 0.62), 1.5, { playful: !night });
        if (goes && !night) crosses([bear], at, side, 1.8, 0);
      } else if (roll < 0.4 && night && !shy) {
        const chief = ground('wolf', 'roam', at, side, 7 + u * 6, { size: 1.12 });
        family(chief, 'wolf', 2 + Math.floor(many * 4), 1, 2.1);
      } else if (roll > 0.94) ground('lynx', many < 0.5 && !night ? 'rest' : 'roam', at, side, 5.5 + u * 5);
      else if (roll > 0.8 && !night) {
        // In spring they gather to dance, and hens sit around and look on.
        if (season === 'spring') {
          herd('grouse', 'dance', 2 + Math.floor(many * 3), 7, 3.6, 5);
          herd('grouse', 'graze', 2, 8, 4, 6, () => ({ size: 0.7, coat: HEN }));
        } else herd('grouse', 'graze', 1 + Math.floor(many * 3), 8, 3.4, 5, () => (rng() < 0.45 ? { size: 0.7, coat: HEN } : {}));
      }
    } else {
      if (roll < 0.22 && !shy) {
        const bulls = herd('bison', 'graze', 4 + Math.floor(many * 5), 17, 9, 16, () => (rng() < 0.3 ? { size: calf(0.45, 0.75), coat: season === 'spring' || season === 'summer' ? CALF : undefined } : {}));
        for (const b of bulls) if (b && rng() < 0.25) Object.assign(b.habit!, { act: 'rest', lying: 1 });
        // Once in a while they all want to be on the other side.
        if (rng() < 0.12 && !night && open(at, road.halfWidth[at] + 9, side)) {
          for (const b of bulls) if (b) Object.assign(b.habit!, { act: 'graze', lying: 0 });
          crosses(bulls, at, side, 1.7, 1.1);
        }
      } else if (roll < 0.36) family(ground('coyote', 'roam', at, side, 6 + u * 7), 'coyote', Math.floor(many * (night ? 4 : 2.4)), 0.94, 2);
    }
  }
  settleHoles(o, land, t, push);
  if (!night && !t.rain && (land === 'forest' || land === 'taiga')) settleTrunks(o, push);
  if (land === 'red' && !winter && !night && !t.rain && !t.late) settleStones(o, push);
  if (!winter) {
    settleLakes(o, land, t, push);
    settleFords(o, land, t, push);
  }
}

const spot = newSample();

/** A herd that grazes until a car comes, and then runs beside it as far as the open land goes. */
export function runners(o: Settling, kind: 'horse' | 'saiga' | 'ostrich', at: number, side: number, n: number, rng: Rng, push: Push, night: boolean) {
  const { world } = o;
  const { road, land, crossings, deeds, lands } = world.terrain;
  const g = newSample();
  const near = 8.5;
  const country = lands.at(at * ROAD_STEP);
  const free = (i: number) => {
    if (Math.abs(road.curvature[i]) > 1 / 55 || lands.at(i * ROAD_STEP) !== country) return false;
    const plot = land.plot(Math.floor(i / STRETCH), side);
    if (plot === 'village' || plot === 'pasture' || crossings?.busy(i * ROAD_STEP - 20, i * ROAD_STEP + 20)) return false;
    const across = side * (road.halfWidth[i] + near + 3);
    const [x, z] = [road.x[i] + Math.cos(road.heading[i]) * across, road.z[i] - Math.sin(road.heading[i]) * across];
    world.locate(x, z, g);
    return g.water < g.y - 0.3 && !deeds?.taken(x, z, g.s, g.d) && Math.abs(g.y - road.y[i]) < 9;
  };
  road.ensureLength((at + 420) * ROAD_STEP);
  let end = at;
  while (end < at + 400 && free(end)) end += 5;
  if (end < at + 80) return;
  const race: Race = { side, s: at * ROAD_STEP, end: (end - 6) * ROAD_STEP, v: 0, state: 'wait', moved: -1 };
  const long = kind === 'horse' ? 3.1 : 2;
  for (let j = 0; j < n; j++) {
    const [back, left] = [j * long + rng() * long * 0.75, near + (j % 3) * long * 0.9 + rng() * 1.6];
    const i = Math.max(0, at - Math.round(back / ROAD_STEP));
    const place = o.place(i, side * (road.halfWidth[i] + left), 3);
    const foal = j > 2 && rng() < 0.3;
    if (place.ok && !inTheWay(world, place.x, place.z, 0.6) && !crossings?.gorgeAt(place.x, place.z, i * ROAD_STEP, 3)) push(kind, 'race', place, road.heading[i] + (side * Math.PI) / 2, rng, { race, back, left, asleep: night, coat: foal && kind === 'ostrich' ? OSTRICH_CHICK : undefined, size: foal ? (kind === 'ostrich' ? (world.climate.coldHalf(at * ROAD_STEP) ? 0.4 : 0.7) : lerp(0.58, 0.85, AGE[world.climate.seasonAt(at * ROAD_STEP)])) : lerp(0.96, 1.08, rng()) });
  }
}

/** Whoever lives in a hole or a nest: the homes themselves stand in the world, see world/dens.ts. */
function settleHoles({ world, k }: Settling, land: WildLand, { season, winter, late, night, rain }: Season4, push: Push) {
  const { road } = world.terrain;
  const rng = mulberry32(hashInts(world.seed, 835, k));
  for (const p of world.stretchProps(k)) {
    if (p.kind === 'burrow') {
      const [dice, size] = [rng(), rng()];
      // They sleep half the year, marmots longer than anybody. By day a badger is seldom seen.
      if (winter || late || (land === 'steppe' ? night || rain || season === 'autumn' : !night && dice > 0.5)) continue;
      const g = world.locate(p.x, p.z, newSample());
      const out = road.at(road.heading, g.s) + (Math.sign(g.u) * Math.PI) / 2;
      const front = { x: p.x + Math.sin(p.turn) * 0.9 * p.scale, z: p.z + Math.cos(p.turn) * 0.9 * p.scale };
      if (land !== 'steppe') push('badger', 'graze', { x: p.x + Math.sin(p.turn) * 1.9, z: p.z + Math.cos(p.turn) * 1.9 }, out, rng, { den: p, heading: p.turn });
      else if (dice < 0.85) {
        push('marmot', 'sentry', front, out, rng, { den: p, size: lerp(0.95, 1.2, size), heading: p.turn });
        if (dice < 0.3 && season !== 'spring') push('marmot', 'sentry', { x: front.x + Math.cos(p.turn) * 0.7, z: front.z - Math.sin(p.turn) * 0.7 }, out, rng, { den: p, size: 0.6, heading: p.turn });
      }
    } else if (p.kind === 'nest' && (season === 'spring' || season === 'summer') && !winter) {
      const pair = rng() < 0.6 ? 2 : 1;
      const turn = rng() * 6.28;
      // One sits, the other one stands beside it.
      for (let n = 0; n < pair; n++) {
        const a = push('stork', 'perch', { x: p.x + Math.sin(turn + n * 2.8) * 0.26, z: p.z + Math.cos(turn + n * 2.8) * 0.26 }, 0, rng, { y: p.y + 0.36, heading: turn + n * 1.3, tame: true, asleep: night });
        a.mood = n === 0 && pair === 2 ? 6 + rng() * 3 : rng() * 4;
        a.habit!.lying = a.mood > 5 || night ? 1 : 0;
      }
      // By summer there are little ones between them.
      if (season === 'summer') for (let n = 0; n < 2 + Math.floor(rng() * 2); n++) push('stork', 'perch', { x: p.x + Math.sin(turn + 1.2 + n * 1.9) * 0.3, z: p.z + Math.cos(turn + 1.2 + n * 1.9) * 0.3 }, 0, rng, { y: p.y + 0.34, size: 0.45, lying: 1, asleep: true, tame: true });
    }
  }
}

const TRUNKS: Partial<Record<Prop['kind'], { r: number; low: number; high: number }>> = {
  pine: { r: 0.2, low: 0.5, high: 3.9 }, birch: { r: 0.15, low: 0.4, high: 2.2 }, oak: { r: 0.36, low: 0.4, high: 2.1 }, larch: { r: 0.21, low: 0.3, high: 1.7 }, maple: { r: 0.26, low: 0.4, high: 2.3 },
};
/** One of the cubs has found a tree. */
function cubInTree(world: World, mother: Animal, size: number, push: Push, rng: Rng): boolean {
  for (const p of world.tileProps(Math.floor(mother.x / TILE), Math.floor(mother.z / TILE))) {
    const trunk = TRUNKS[p.kind];
    if (!trunk || p.scale < 0.85 || Math.hypot(p.x - mother.x, p.z - mother.z) > 9) continue;
    const [low, high, around] = [0.5, trunk.high * p.scale * 0.8, rng() * 6.28];
    const up = lerp(low, high, rng());
    push('brownbear', 'climb', p, mother.out, rng, { heading: 1, size, trunk: { x: p.x, z: p.z, y: p.y, r: trunk.r * p.scale, low, high, around, up, goalAround: around, goalUp: up, wait: 3 } });
    return true;
  }
  return false;
}

/** Squirrels on trunks close enough to the road to be seen. */
function settleTrunks({ world, k }: Settling, push: Push) {
  const { road } = world.terrain;
  const rng = mulberry32(hashInts(world.seed, 836, k));
  const [roll, from] = [rng(), Math.floor(rng() * 40)];
  if (roll > 0.6) return;
  const g = newSample();
  for (let n = 0; n < STRETCH; n += 8) {
    const i = k * STRETCH + ((from + n) % STRETCH);
    for (const p of world.tileProps(Math.floor(road.x[i] / TILE), Math.floor(road.z[i] / TILE))) {
      const trunk = TRUNKS[p.kind];
      if (!trunk || p.scale < 0.8 || Math.abs(p.x - road.x[i]) > 15 || Math.abs(p.z - road.z[i]) > 15) continue;
      world.locate(p.x, p.z, g);
      if (g.d - g.halfWidth > 8.5 || Math.floor(g.s / ROAD_STEP / STRETCH) !== k) continue;
      const toRoad = Math.atan2(road.x[i] - p.x, road.z[i] - p.z);
      for (let m = rng() < 0.35 ? 2 : 1; m > 0; m--) {
        const [low, high] = [trunk.low * p.scale, trunk.high * p.scale];
        const [up, around] = [lerp(low, high, rng()), toRoad + (rng() - 0.5) * 1.6];
        push('squirrel', 'climb', p, toRoad + Math.PI, rng, { heading: 1, size: lerp(1.05, 1.3, rng()), trunk: { x: p.x, z: p.z, y: p.y, r: trunk.r * p.scale + 0.01, low, high, around, up, goalAround: around, goalUp: up, wait: rng() * 2 } });
      }
      return;
    }
  }
}

/** Lizards on warm stones beside the road. */
function settleStones({ world, k }: Settling, push: Push) {
  const { road } = world.terrain;
  const rng = mulberry32(hashInts(world.seed, 837, k));
  const g = newSample();
  const seen = new Set<string>();
  let left = 4;
  for (let i = k * STRETCH; i < (k + 1) * STRETCH; i += 16) {
    const key = `${Math.floor(road.x[i] / TILE)},${Math.floor(road.z[i] / TILE)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const p of world.tileProps(Math.floor(road.x[i] / TILE), Math.floor(road.z[i] / TILE))) {
      if (p.kind !== 'rock' || p.scale < 0.55 || left === 0) continue;
      world.locate(p.x, p.z, g);
      if (g.d - g.halfWidth > 11 || Math.floor(g.s / ROAD_STEP / STRETCH) !== k || rng() > 0.6) continue;
      left--;
      push('lizard', 'bask', p, road.at(road.heading, g.s) + (Math.sign(g.u) * Math.PI) / 2, rng, { y: p.y + 0.82 * p.scale, size: lerp(1.05, 1.45, rng()) });
    }
  }
}

/** On the water and at its edge. */
function settleLakes({ world, k }: Settling, land: WildLand, t: Season4, push: Push) {
  const { night } = t;
  const autumn = t.season === 'autumn';
  const { terrain } = world;
  const home = land === 'lakes';
  for (const { lake, shore } of lakesOn(terrain, k * STRETCH, STRETCH)) {
    // The other end of a lake may lie in the next season.
    if (world.frozen(lake.z)) continue;
    const rng = mulberry32(hashInts(world.seed, 838, Math.round(lake.x), Math.round(lake.z)));
    const afloat = (kind: SpeciesName, cruise: Cruise, back: number, left: number, extra: Extra = {}) => push(kind, 'swim', atShore(lake, cruise.angle, cruise.share), shore.angle + Math.PI, rng, { cruise, back, left, asleep: night && kind !== 'beaver', ...extra });
    const path = (share: number, speed: number): Cruise => ({ lake, angle: shore.angle + (rng() - 0.5) * 1.5, share, speed: speed * (rng() < 0.5 ? 1 : -1), moved: -1 });
    if (rng() < (home ? 0.85 : 0.25)) {
      const pair = path(0.66 + rng() * 0.12, 0.32);
      afloat('swan', pair, 0, 0);
      afloat('swan', pair, home && !autumn ? 6.2 : 2.2, 0.8);
      if (!autumn) for (let n = Math.floor(rng() * 5); n > 0; n--) afloat('swan', pair, 1.3 + n * 0.9, (n % 2) * 0.35, { size: lerp(0.36, 0.8, t.age), coat: CYGNET });
    }
    for (let flock = home ? 2 + Math.floor(rng() * 2) : 1; flock > 0; flock--) {
      const line = path(0.72 + rng() * 0.18, 0.28);
      if (rng() < 0.55 && !autumn) {
        const mother = afloat('duck', line, 0, 0, { tame: true });
        for (let n = 1 + Math.floor(rng() * 7); n > 0; n--) afloat('duck', line, 0.35 + n * 0.42, (n % 2) * 0.16, { size: lerp(0.42, 0.75, t.age), coat: DUCKLING, lead: mother });
      } else for (let n = 2 + Math.floor(rng() * 5); n > 0; n--) afloat(rng() < 0.55 ? 'drake' : 'duck', line, n * 1.5 + rng(), rng() * 3 - 1.5);
    }
    // Herons fish alone.
    for (let n = home ? 1 + Math.floor(rng() * 2) : rng() < 0.45 ? 1 : 0; n > 0; n--) {
      const at = atShore(lake, shore.angle + (n % 2 ? 1 : -1) * lerp(0.15, 0.8, rng()), 0.988);
      push('heron', 'stalk', at, shore.angle + Math.PI, rng, { asleep: night, y: Math.min(world.height(at.x, at.z), lake.level) });
    }
    if (!home) comeToDrink(world, k, land, lake, shore.angle, t, push);
    // Beavers live where their lodge is.
    const lodge = world.stretchProps(k).find((p) => p.kind === 'lodge' && Math.hypot(p.x - lake.x, p.z - lake.z) < lake.radius * 1.4);
    if (!lodge) continue;
    const angle = Math.atan2(lodge.x - lake.x, lodge.z - lake.z);
    const cruise: Cruise = { lake, angle: angle - 0.25, share: 0.74, speed: 0.4, moved: -1 };
    afloat('beaver', cruise, 0, 0);
    for (let n = 1 + Math.floor(rng() * 2); n > 0; n--) {
      const at = atShore(lake, angle + (n % 2 ? 0.13 : -0.13) * (30 / lake.radius), 1.07 + rng() * 0.07);
      push('beaver', 'graze', at, shore.angle + Math.PI, rng, { den: atShore(lake, angle + 0.1, 0.92), size: n === 2 ? 0.6 : 1.05 });
    }
  }
}

/** Who comes to a lake in each country: how many of them, and how far into the water. */
const THIRSTY: Record<Exclude<WildLand, 'lakes'>, [SpeciesName, number, number][]> = {
  forest: [['boar', 3, 1.05]],
  steppe: [['horse', 4, 1.05], ['saiga', 6, 1.05]],
  taiga: [['moose', 1, 0.965], ['moosecow', 2, 0.97], ['brownbear', 1, 1.05]],
  red: [['bison', 4, 1.06], ['coyote', 1, 1.04]],
};
/** Side by side at the water, heads down. */
function comeToDrink(world: World, k: number, land: Exclude<WildLand, 'lakes'>, lake: Lake, toRoad: number, t: Season4, push: Push) {
  const rng = mulberry32(hashInts(world.seed, 840, k));
  const [roll, pick, way] = [rng(), rng(), rng() < 0.5 ? 1 : -1];
  if (roll > (t.night ? 0.35 : 0.75)) return;
  const guests = THIRSTY[land];
  const [kind, many, share] = guests[Math.floor(pick * guests.length)];
  if (kind === 'brownbear' && t.late) return;
  const lodge = world.stretchProps(k).find((p) => p.kind === 'lodge');
  for (let n = 0; n < many; n++) {
    const angle = toRoad + way * (0.12 + (n * 2.6 + rng() * 0.8) / lake.radius);
    const at = atShore(lake, angle, share + rng() * 0.02);
    if ((lodge && Math.hypot(lodge.x - at.x, lodge.z - at.z) < 6) || inTheWay(world, at.x, at.z, 0.5)) continue;
    push(kind, 'drink', at, angle + (way * Math.PI) / 2, rng, { heading: angle + Math.PI + (rng() - 0.5) * 0.5, size: n > 1 && rng() < 0.4 ? lerp(0.5, 0.85, t.age) : lerp(0.95, 1.08, rng()) });
  }
}

/** Where a stream crosses the road: a bear that fishes, or a heron that does the same more quietly. */
function settleFords({ world, k }: Settling, land: WildLand, t: Season4, push: Push) {
  const { land: ground, road } = world.terrain;
  for (const f of ground.fordsNear((k + 0.5) * STRETCH * ROAD_STEP, STRETCH * ROAD_STEP)) {
    if (Math.floor(f.s / ROAD_STEP / STRETCH) !== k) continue;
    const rng = mulberry32(hashInts(world.seed, 841, k));
    const [roll, along] = [rng(), (rng() < 0.5 ? 1 : -1) * lerp(12, 19, rng())];
    const bend = streamBend(f, along);
    const at = { x: f.x + f.dx * along + f.dz * bend, z: f.z + f.dz * along - f.dx * bend };
    const kind: SpeciesName | null = land === 'taiga' ? (roll < 0.6 && !t.late && !t.night ? 'brownbear' : null) : land !== 'steppe' && land !== 'red' && roll < 0.55 ? 'heron' : null;
    if (!kind) continue;
    world.locate(at.x, at.z, spot);
    if (spot.water < spot.y || spot.d < spot.halfWidth + 5) continue;
    push(kind, 'stalk', at, road.at(road.heading, f.s) + (Math.sign(spot.u) * Math.PI) / 2, rng, { heading: Math.atan2(f.dx, f.dz) + (rng() - 0.5) * 0.6 });
  }
}
