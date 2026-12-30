import { Color } from 'three';
import { hashInts, lerp, mulberry32 } from '../../core/rng';
import { atShore, lakesOn } from '../../world/dens';
import type { HotLand } from '../../world/lands';
import { STRETCH } from '../../world/props';
import { ROAD_STEP } from '../../world/road';
import { newSample } from '../../world/terrain';
import type { Animal } from './animals';
import type { Cruise } from './habits';
import { season4, settler, type Settling } from './settler';
import type { SpeciesName } from './species';
import { runners } from './wild';

const spot = newSample();
/** An arctic fox in summer. */
const SUMMER_FOX = new Color(0x8f7f6c);
const CALF = new Color(1.15, 1.08, 1.05);
const OWLET = new Color(0.72, 0.71, 0.7);

/** Desert, jungle and savanna: those who came after the camels, elephants and lions. */
export function settleHotLand(o: Settling, land: HotLand) {
  const { world, k } = o;
  const { terrain } = world;
  const { road } = terrain;
  const first = k * STRETCH;
  const t = season4(o);
  const { night, rain } = t;
  const tools = settler(o, t, land === 'savanna' ? 842 : land === 'jungle' ? 843 : 844);
  const { rng, push, ground, family, open, crosses } = tools;
  const village = terrain.land.plot(k, 1) === 'village' || terrain.land.plot(k, -1) === 'village';
  if (k < 2) return;
  if (land === 'desert' && !night) {
    // Meerkats stand in front of their holes like marmots; at noon as well as in the morning.
    for (const p of world.stretchProps(k)) {
      if (p.kind !== 'burrow' || rng() > 0.9) continue;
      const g = world.locate(p.x, p.z, spot);
      const out = road.at(road.heading, g.s) + (Math.sign(g.u) * Math.PI) / 2;
      // On a cold morning the whole family stands in the sun.
      for (let n = 1 + Math.floor(rng() * (t.cold ? 4 : 3)); n > 0; n--) {
        const a = p.turn + (rng() - 0.5) * 1.8;
        push('meerkat', 'sentry', { x: p.x + Math.sin(a) * (0.8 + n * 0.25), z: p.z + Math.cos(a) * (0.8 + n * 0.25) }, out, rng, { den: p, heading: a, size: n > 2 ? 0.62 : lerp(1.05, 1.3, rng()) });
      }
    }
  }
  for (const side of [1, -1]) {
    const [roll, at, u, many] = [rng(), first + 8 + Math.floor(rng() * (STRETCH - 16)), rng(), rng()];
    if (village) continue;
    if (land === 'desert') {
      if (roll < (night ? 0.3 : t.cold ? 0.15 : 0.08)) {
        const fox = ground('fennec', night ? 'roam' : 'rest', at, side, 3.5 + u * 5, { size: 1.1 });
        if (many > 0.5) family(fox, 'fennec', 1 + Math.floor(many * 2), lerp(0.5, 0.85, t.age), 0.9, { playful: night });
        // A lizard needs the heat: in the cold half of the year it stays in the ground.
      } else if (roll < 0.28 && !night && !t.cold) ground('monitor', 'roam', at, side, 3 + u * 5, { size: lerp(0.95, 1.25, many) });
    } else if (land === 'jungle') {
      if (roll < 0.075) {
        const goes = many < 0.5 && open(at, road.halfWidth[at] + 5, side);
        // At the very edge of the road: two steps further in nobody would see it.
        const tigress = ground('tiger', goes || (night && u > 0.25) ? 'roam' : 'rest', at, side, goes ? 2.4 : 1.1 + u * 0.9, {}, 0.8);
        if (goes) crosses([tigress], at, side, 1.7, 0);
        if (many > 0.72) family(tigress, 'tiger', 1 + Math.floor(u * 2.6), lerp(0.4, 0.62, t.age), 1.3, { playful: !goes });
      }
    } else {
      if (roll < 0.09) {
        // At night they sit in the grass like big black stones.
        if (night) for (let n = 3 + Math.floor(many * 4); n > 0; n--) ground('ostrich', 'rest', at + rng() * 6 - 3, side, 8 + rng() * 6);
        else runners(o, 'ostrich', at, side, 3 + Math.floor(many * 5), rng, push, night);
      }
      else if (roll < 0.15) {
        const cow = ground('rhino', night ? 'rest' : 'graze', at, side, 8 + u * 9);
        if (many > 0.45) family(cow, 'rhino', 1, lerp(0.42, 0.68, t.age), 2.6, { coat: CALF });
      } else if (roll < 0.29) {
        const goes = many < 0.45 && !night && open(at, road.halfWidth[at] + 6, side);
        const sow = ground('warthog', night ? 'rest' : 'roam', at, side, goes ? 3.4 : 5 + u * 7);
        family(sow, 'warthog', 2 + Math.floor(many * 5), lerp(0.36, 0.66, t.age), 0.85);
        if (goes) crosses([sow], at, side, 3.6, 0);
      }
    }
  }
  if (land === 'desert') return;
  // In the shallows and on the banks.
  for (const { lake, shore } of lakesOn(terrain, first, STRETCH)) {
    const dice = mulberry32(hashInts(world.seed, 845, Math.round(lake.x), Math.round(lake.z)));
    const way = dice() < 0.5 ? 1 : -1;
    if (land === 'savanna') {
      if (dice() < 0.8) {
        const herd: Cruise = { lake, angle: shore.angle + way * 0.35, share: 0.66, speed: 0.07 * way, moved: -1 };
        // In the dry season the whole river moves into one pool, at night most of them are out for dinner.
        const wet = (t.cold ? 3 : 5) + Math.floor(dice() * 4);
        for (let n = 0; n < (night ? 2 : wet); n++) push('hippo', 'swim', atShore(lake, herd.angle, herd.share), shore.angle + Math.PI, dice, { cruise: herd, back: n * 2.7 + dice() * 1.5, left: (dice() - 0.5) * 6, size: dice() < 0.25 ? lerp(0.4, 0.62, t.age) : lerp(0.95, 1.1, dice()) });
        // One of them has come out by day.
        const p = atShore(lake, shore.angle + way * 0.1, 1.08);
        if (night) for (let n = 0; n < 3; n++) push('hippo', 'graze', atShore(lake, shore.angle + way * (0.05 + n * 0.11), 1.14 + n * 0.05), shore.angle + Math.PI, dice, { den: atShore(lake, shore.angle + way * (0.05 + n * 0.11), 0.85) });
        else if (dice() < 0.55) push('hippo', 'bask', p, shore.angle + Math.PI, dice, { den: atShore(lake, shore.angle + way * 0.1, 0.85), heading: shore.angle + (dice() - 0.5) });
      }
      // The more rain, the more there is to eat for them.
      if (dice() < (t.cold ? 0.8 : 0.5)) for (let n = 0; n < (t.cold ? 15 : 9) + Math.floor(dice() * 10); n++) {
        const a = shore.angle - way * (0.15 + dice() * 0.5);
        const p = atShore(lake, a, 0.955 + dice() * 0.045);
        push('flamingo', 'stalk', p, shore.angle + Math.PI, dice, { size: lerp(1.0, 1.2, dice()), y: Math.min(world.height(p.x, p.z), lake.level), asleep: night });
      }
    }
    if (dice() < (land === 'jungle' ? 0.9 : 0.35)) for (let n = 1 + Math.floor(dice() * 3); n > 0; n--) {
      const a = shore.angle + way * (0.75 + n * (5 / lake.radius));
      // Half in the water, where no grass hides it.
      const size = lerp(0.95, 1.35, dice());
      push('crocodile', 'bask', atShore(lake, a, 0.94 + dice() * 0.02), shore.angle + Math.PI, dice, { den: atShore(lake, a, 0.84), heading: a + (dice() < 0.5 ? 1.57 : -1.57) + (dice() - 0.5) * 0.7, size, bow: -0.55, y: lake.level - 0.13 * size });
      // One lies in the water, and only a log would lie as still.
      if (n === 1) push('crocodile', 'swim', atShore(lake, a, 0.8), shore.angle + Math.PI, dice, { cruise: { lake, angle: shore.angle + way * 0.55, share: 0.84, speed: 0.12 * way, moved: -1 }, size: 1.25 });
    }
  }
  if (land === 'jungle' && !rain) for (const f of terrain.land.fordsNear((k + 0.5) * STRETCH * ROAD_STEP, STRETCH * ROAD_STEP)) {
    // At a ford one looks twice.
    if (Math.floor(f.s / ROAD_STEP / STRETCH) !== k || rng() > 0.55) continue;
    const along = (rng() < 0.5 ? 1 : -1) * lerp(11, 16, rng());
    const [x, z] = [f.x + f.dx * along + f.dz * 5.5, f.z + f.dz * along - f.dx * 5.5];
    world.locate(x, z, spot);
    if (spot.water > spot.y || spot.d < spot.halfWidth + 5) continue;
    push('crocodile', 'bask', { x, z }, road.at(road.heading, f.s) + (Math.sign(spot.u) * Math.PI) / 2, rng, { den: { x: f.x + f.dx * along, z: f.z + f.dz * along }, heading: Math.atan2(-f.dz, f.dx) + (rng() - 0.5) * 0.7, size: 0.9, bow: -0.55 });
  }
}

/** Young lions beside their mothers, on the ledges of the rock. Called for each lioness who has her place there. */
export function cubsBeside(mother: Animal, k: number, seed: number, push: (cub: SpeciesName, at: { x: number; z: number }, y: number, dice: () => number) => void) {
  const dice = mulberry32(hashInts(seed, 846, k, Math.round(mother.x), Math.round(mother.z)));
  if (dice() > 0.6) return;
  for (let n = 1 + Math.floor(dice() * 2); n > 0; n--) {
    // In front of her paws, or leaning on her side.
    const [ahead, left] = n > 1 ? [1.15, 0.45] : [0.25, 0.62];
    const [sin, cos] = [Math.sin(mother.heading), Math.cos(mother.heading)];
    push('lioncub', { x: mother.x + sin * ahead + cos * left, z: mother.z + cos * ahead - sin * left }, mother.y - 0.05, dice);
  }
}

/** A cat of the mountains on a ledge above the road: spotted in the grey gorge, sand-coloured in the red canyon. */
export function settleHeights(o: Settling) {
  const { world, k } = o;
  const { road, canyon, lands } = world.terrain;
  const t = season4(o);
  const { rng, push } = settler(o, t, 847);
  const first = k * STRETCH;
  const kind: SpeciesName = lands.look((k + 0.5) * STRETCH * ROAD_STEP).canyon === 'gorge' ? 'snowleopard' : 'puma';
  for (const side of [1, -1]) {
    const [roll, from] = [rng(), first + 6 + Math.floor(rng() * (STRETCH - 24))];
    if (roll > 0.16) continue;
    // The first place along the wall where a ledge is level enough to lie on.
    for (let i = from; i < from + 16; i++) {
      const h = road.heading[i];
      const y = (u: number) => world.height(road.x[i] + Math.cos(h) * side * u, road.z[i] - Math.sin(h) * side * u);
      const ledge = canyon.near(i * ROAD_STEP - 30, i * ROAD_STEP + 30).next().value ? 0 : Array.from({ length: 20 }, (_, n) => 20 + n).find((u) => y(u) - road.y[i] > 12 && Math.abs(y(u + 1) - y(u)) < 0.35 && Math.abs(y(u - 1) - y(u)) < 0.6);
      if (!ledge) continue;
      const at = { x: road.x[i] + Math.cos(h) * side * ledge, z: road.z[i] - Math.sin(h) * side * ledge };
      // Along the ledge, with its face turned to the road.
      const cat = push(kind, roll < 0.1 ? 'rest' : 'sit', at, h + (side * Math.PI) / 2, rng, { heading: roll < 0.1 ? h + (rng() < 0.5 ? 0 : Math.PI) : h - (side * Math.PI) / 2, size: lerp(1.15, 1.3, rng()), tame: true });
      cat.mood = rng() * 4;
      // A young one pressed against her side; by winter it is almost as big as she is.
      if (rng() < 0.45) push(kind, 'sit', { x: at.x + Math.sin(cat.heading) * 0.35 + Math.cos(cat.heading) * 0.75, z: at.z + Math.cos(cat.heading) * 0.35 - Math.sin(cat.heading) * 0.75 }, cat.out, rng, { y: cat.y, heading: cat.heading + (rng() - 0.5) * 0.8, size: lerp(0.5, 0.95, t.age), tame: true });
      break;
    }
  }
}

/** On the ice: walruses in a heap, foxes that wait for what a bear leaves over, and an owl that hunts by day. */
export function settleIce(o: Settling) {
  const { world, k, list } = o;
  const { terrain } = world;
  const { road, sea } = terrain;
  const t = season4(o);
  const { rng, push, ground, family } = settler(o, t, 848);
  const first = k * STRETCH;
  const middle = (first + STRETCH / 2) * ROAD_STEP;
  const [roll, side, at, u] = [rng(), rng() < 0.5 ? 1 : -1, first + 12 + Math.floor(rng() * (STRETCH - 24)), rng()];
  const wreck = sea.wreckAt(middle);
  if (sea.inhabited(middle, 100) || (wreck && Math.abs(wreck.s - middle) < 90)) return;
  const bear = list.find((a) => a.stretch === k && a.kind === 'bear');
  const { melt } = t;
  if (roll < 0.13 && !bear && !sea.holeOn(k, STRETCH)) {
    // Close together, some on top of others' tails.
    for (let n = 0; n < 5 + Math.floor(u * 6); n++) {
      const one = ground('walrus', 'bask', at + ((n % 3) - 1) * 1.5 + (rng() - 0.5), side, 10 + u * 5 + Math.floor(n / 3) * 2.7 + rng(), { heading: road.heading[at] + side * 1.57 * (rng() < 0.75 ? -1 : 1) + (rng() - 0.5) * 1.1, size: n === 4 ? (melt > 0.4 ? 0.4 : 0.62) : lerp(0.92, 1.18, rng()), tame: true });
      if (one) one.mood = rng() * 10;
    }
  } else if (bear ? roll < 0.7 : roll < 0.24) {
    const coat = melt > 0.4 ? SUMMER_FOX : undefined;
    if (bear) {
      const a = rng() * 6.28;
      const p = { x: bear.x + Math.sin(a) * 9, z: bear.z + Math.cos(a) * 9 };
      const g = world.locate(p.x, p.z, spot);
      if (g.d > g.halfWidth + 3) push('arcticfox', 'graze', p, bear.out, rng, { coat });
    } else {
      const vixen = ground('arcticfox', 'roam', at, side, 5 + u * 7, { coat });
      // Eight of them are nothing special.
      if (melt > 0.4 && u > 0.35) family(vixen, 'arcticfox', 3 + Math.floor(u * 4), 0.48, 0.55, { coat, playful: true });
    }
  } else if (roll < 0.36) {
    const owl = ground('snowowl', 'bask', at, side, 4.5 + u * 6, { size: lerp(1.25, 1.45, rng()) });
    // Grey balls of down that do not know yet how white they will be.
    if (owl && melt > 0.4) for (let n = 0; n < 2 + Math.floor(u * 3); n++) push('snowowl', 'bask', { x: owl.x + Math.cos(owl.heading) * (0.45 + n * 0.32), z: owl.z - Math.sin(owl.heading) * (0.45 + n * 0.32) }, owl.out, rng, { size: 0.72, coat: OWLET, heading: owl.heading + (rng() - 0.5), tame: true });
  }
}

/** In the empty town: cats that have it all to themselves now, and dogs that keep together. */
export function settleStreets(o: Settling) {
  const { world, k } = o;
  const t = season4(o);
  const { rng, push, ground, family, open, crosses } = settler(o, t, 849);
  const { road } = world.terrain;
  const first = k * STRETCH;
  const things = world.stretchProps(k);
  let cats = 0;
  for (const p of things) {
    const car = p.kind === 'sedan' || p.kind === 'estate';
    // Nobody sits outside in the rain, and in the frost only the brave.
    if ((!car && p.kind !== 'slabFence') || cats > 2 || t.rain || rng() > (car ? 0.55 : 0.035) * (t.winter ? 0.5 : 1)) continue;
    cats++;
    // On the roof, where the sun has warmed it, or on top of the fence.
    const [ahead, left, y] = car ? (rng() < 0.6 ? [-0.35, 0, 1.36] : [1.3, 0.15, 0.86]) : [0, rng() - 0.5, 2.28];
    const [sin, cos] = [Math.sin(p.turn), Math.cos(p.turn)];
    const at = { x: p.x + sin * ahead + cos * left, z: p.z + cos * ahead - sin * left };
    push('cat', rng() < (t.night ? 0.85 : 0.55) ? 'sit' : 'rest', at, p.turn, rng, { high: true, y: p.y - 0.06 + y, heading: car ? p.turn + (rng() - 0.5) * 2 : p.turn + (rng() < 0.5 ? 1.57 : -1.57), tame: true, size: lerp(1.05, 1.25, rng()) });
  }
  for (const side of [1, -1]) {
    const [roll, at, u, many] = [rng(), first + 8 + Math.floor(rng() * (STRETCH - 16)), rng(), rng()];
    if (roll < 0.13) {
      const goes = many < 0.5 && open(at, road.halfWidth[at] + 4, side);
      const leader = ground('dog', t.night ? 'rest' : 'roam', at, side, 2.6 + u * 2.5, { size: 1.12 }, 1.8);
      family(leader, 'dog', 2 + Math.floor(many * 4), 0.95, 1.3);
      if (t.season === 'spring' || t.season === 'summer') family(leader, 'dog', Math.floor(u * 3), lerp(0.42, 0.7, t.age), 0.6, { playful: !t.night });
      if (goes && !t.night) crosses([leader], at, side, 2, 0);
    } else if (roll < (t.night ? 0.42 : 0.3)) {
      const cat = ground('cat', 'roam', at, side, 2 + u * 3, { size: 1.15 }, 1.4);
      if ((t.season === 'spring' || t.season === 'summer') && many > 0.55) family(cat, 'cat', 2 + Math.floor(u * 3), lerp(0.45, 0.75, t.age), 0.45, { playful: true });
    } else if (roll < (t.night ? 0.62 : 0.33) && !t.winter && !t.late) ground('hedgehog', 'roam', at, side, 1.6 + u * 2, { size: 1.15 }, 1);
  }
}

