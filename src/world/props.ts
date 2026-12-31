import type { Obstacle } from '../physics/car';
import { clamp, hashInts, lerp, mulberry32, smoothstep } from '../core/rng';
import { RING } from './canyon';
import { HOUSES, type HouseKind } from './city';
import { denProps } from './dens';
import { FIND_BODY, type FindKind } from './finds';
import { PLOT_FROM } from './land';
import { landMix, type HotLand, type LandLook, type LandMix } from './lands';
import { ROAD_STEP } from './road';
import { ROAD_REACH, newSample, type GroundSample, type Terrain } from './terrain';
import { OLD_PRIDES, PRIDES, settle, settlementAt } from './settlement';
import type { Season } from './climate';

export type PropKind =
  | 'spruce' | 'pine' | 'birch' | 'oak' | 'dead'
  | 'larch' | 'poplar' | 'willow' | 'rowan' | 'maple'
  | 'juniper' | 'briar' | 'log' | 'fireweed' | 'mesa'
  | 'palm' | 'kapok' | 'treefern' | 'banana' | 'hibiscus' | 'cactus' | 'pear' | 'agave' | 'bones'
  | 'acacia' | 'baobab' | 'kopje' | 'termite' | 'aloe' | 'rondavel' | 'granary' | 'boma' | 'pots'
  | 'mouth' | 'ring' | 'boulder'
  | 'nest' | 'burrow' | 'lodge' | 'gnawed' | 'crag' | 'bin'
  | 'toros' | 'berg' | 'bergGate' | 'schooner' | 'icebreaker' | 'wand' | 'sprig' | 'hole'
  | 'panel5' | 'ruin5' | 'panel9' | 'cinema' | 'store' | 'factory' | 'depot' | 'tank' | 'stack' | 'cooler' | 'ferris'
  | 'lastLight' | 'lantern' | 'lanternBent' | 'curb' | 'pavement' | 'sedan' | 'estate' | 'tram' | 'slabFence' | 'slabFallen' | 'swing' | 'rocketSlide' | 'pipes' | 'pipeGate' | 'crates' | 'gantry' | 'scrap'
  | 'module' | 'radome' | 'aerial' | 'crawler' | 'axis'
  | 'adobe' | 'domed' | 'windTower' | 'hut' | 'longhouse' | 'totem'
  | 'rock' | 'bush' | 'stump' | 'mushroom' | 'haystack'
  | 'post' | 'fence' | 'arrow' | 'tape' | 'tent' | 'banner' | 'pole'
  | 'house' | 'barn' | 'mill'
  | 'izba' | 'cottage' | 'church' | 'shed' | 'well' | 'woodpile' | 'garden' | 'apple' | 'picket' | 'laundry' | 'lamp' | 'snowman' | 'tractor'
  | 'dacha' | 'shop' | 'farmhouse' | 'stilt' | 'chalet' | 'barrack' | 'saloon' | 'sawmill' | 'silo' | 'windpump' | 'tower' | 'headframe' | 'lighthouse'
  | 'greenhouse' | 'stall' | 'logstack' | 'bale' | 'boat' | 'nets' | 'barrel' | 'cart' | 'pylon' | 'beehive' | 'flowerbed' | 'parasol' | 'pumpkins'
  | 'xmasTree' | 'rink' | 'snowFort'
  | FindKind | 'findSign' | 'slab' | 'warn' | 'cone' | 'fallen' | 'busStop' | 'tunnel' | 'festoon'
  | 'archStart' | 'archEnd' | 'leg' | 'radar' | 'flag' | 'mark10' | 'mark20' | 'mark30' | 'mark40' | 'mark50' | 'mark60' | 'mail'
  | 'long400' | 'long500' | 'long600' | 'long700' | 'long800' | 'long900' | 'long1000'
  | 'samovar' | 'goose' | 'rocket' | 'busHouse' | 'ship' | 'saucer' | 'dolls' | 'boot' | 'bigPumpkin' | 'dino' | 'toadstool' | 'bigCat' | 'accordion' | 'bigLamp' | 'birdTower' | 'dumpling' | 'pike';

export interface Prop extends Obstacle {
  kind: PropKind;
  scale: number;
  /** Rotation around the vertical axis. */
  turn: number;
  /** 0..1, shifts the colour a little so a forest does not look cloned. */
  tint: number;
  /** Set by the graphics when a breakable prop is knocked over: 0..1 and the direction it falls. */
  fall?: number;
  fallTurn?: number;
}

/**
 * Anything thinner than this, metres, is only a picture: an arch, a ring of a tunnel, lamps across a street, a curb. A car drives over the point where
 * it stands, and what one runs into beside it are pillars of their own.
 */
export const BODILESS = 0.05;
export const TILE = 96;
/** Points per stretch of road: 128 m. */
export const STRETCH = 64;
const CELL = 8;

export const tileKey = (ix: number, iz: number) => `${ix},${iz}`;

/** Habits of every country: how much wood there is, which trees prefer it, how many and how big the stones are. */
const WOODS: LandMix = { forest: 1, steppe: 0.2, lakes: 0.78, taiga: 1.4, red: 0.07, desert: 0.1, jungle: 1.5, canyon: 0.35, sea: 0, city: 0.72, savanna: 0.22 };
const NORTHERN: LandMix = { forest: 0, steppe: -0.45, lakes: -0.12, taiga: 0.55, red: 0.1, desert: 0, jungle: 0, canyon: 0.35, sea: 0, city: -0.3, savanna: -0.4 };
const STONY: LandMix = { forest: 0.035, steppe: 0.015, lakes: 0.035, taiga: 0.06, red: 0.11, desert: 0.02, jungle: 0.015, canyon: 0.09, sea: 0, city: 0.01, savanna: 0.014 };
const BOULDERS: LandMix = { forest: 1, steppe: 0.8, lakes: 1, taiga: 1.3, red: 2.3, desert: 1.5, jungle: 1.2, canyon: 1.5, sea: 1, city: 0.6, savanna: 1 };
const ONLY_RED = landMix({ red: 1 });
const ONLY_SAVANNA = landMix({ savanna: 1 });

/** Some trees of the four old kinds become others. The place and size stay, so the world does not shift. */
function variety(terrain: Terrain, kind: PropKind, x: number, z: number, gap: number, roll: number): PropKind {
  const grove = terrain.noise(x / 150 + 300, z / 150);
  if (kind === 'spruce' || kind === 'pine') return roll < clamp(0.1 + grove * 0.9, 0, 0.6) ? 'larch' : kind;
  if (kind !== 'birch' && kind !== 'oak') return kind;
  if (roll < 0.6) {
    // Willows lean over water: look a few steps around for some.
    const g = newSample();
    for (const [dx, dz] of [[11, 0], [-11, 0], [0, 11], [0, -11]]) if (terrain.sample(x + dx, z + dz, g).water > g.y) return 'willow';
  }
  if (roll > (gap < 40 ? 0.76 : 0.9)) return 'rowan';
  if (grove < -0.12 && roll < 0.42) return 'poplar';
  return roll < (kind === 'oak' ? 0.5 : 0.2) + grove * 0.5 ? 'maple' : kind;
}

/** What stands in a hot country where a tree of ours would. dice = 0..1. */
function exotic(country: HotLand, look: LandLook, dice: number, gap: number, oasis: boolean): PropKind {
  if (country === 'savanna') return look.savanna === 'acacia' ? (dice < 0.93 ? 'acacia' : 'dead') : dice < 0.4 && gap > 7 ? 'baobab' : dice < 0.7 ? 'acacia' : dice < 0.9 ? 'aloe' : 'dead';
  if (country === 'desert') return oasis ? 'palm' : look.desert === 'cacti' && dice < 0.88 ? 'cactus' : 'dead';
  if (look.jungle === 'bright') return dice < 0.1 && gap > 9 ? 'kapok' : dice < 0.68 ? 'palm' : dice < 0.86 ? 'banana' : 'treefern';
  return dice < 0.44 && gap > 5 ? 'kapok' : dice < 0.56 ? 'palm' : dice < 0.78 ? 'treefern' : 'banana';
}
const THICK: Partial<Record<PropKind, [radius: number, height: number, type: Prop['type']]>> = { palm: [0.28, 6, 'solid'], kapok: [0.95, 11, 'solid'], treefern: [0.22, 2.8, 'solid'], cactus: [0.36, 3.8, 'solid'], dead: [0.3, 5, 'solid'], banana: [0.6, 2, 'soft'], acacia: [0.32, 5, 'solid'], baobab: [2, 8, 'solid'], aloe: [0.22, 1.8, 'solid'], termite: [0.75, 2, 'solid'] };

/** Undergrowth of the hot countries: a green wall beside the road in one, a lonely agave in the other. */
function* hotGrowth(terrain: Terrain, ix: number, iz: number, share: Record<HotLand, number>, look: LandLook, props: Prop[]): Generator<void, void> {
  const rng = mulberry32(hashInts(terrain.seed, 409, ix, iz));
  const g: GroundSample = newSample();
  const bright = look.jungle === 'bright';
  const many = 150 + 230 * share.jungle;
  for (let n = 0; n < many; n++) {
    if (n % 15 === 14) yield;
    const x = (ix + rng()) * TILE;
    const z = (iz + rng()) * TILE;
    const [roll, size, turn, tint, whose] = [rng(), rng(), rng() * Math.PI * 2, rng(), rng()];
    const country = whose > share.jungle + share.desert + share.savanna ? null : terrain.lands.hotAt(terrain.routeAt(z));
    if (!country) continue;
    const few = look.desert === 'cacti' ? 0.3 : 0.012;
    const red = look.savanna === 'baobab';
    const kind: PropKind | null =
      country === 'savanna' ? (roll < 0.09 ? 'bush' : roll < (red ? 0.125 : 0.1) ? 'termite' : roll < (red ? 0.16 : 0.106) ? 'aloe' : roll < 0.163 && size > 0.6 ? 'bones' : null) :
      country === 'jungle' ? (roll < 0.46 ? 'banana' : roll < (bright ? 0.78 : 0.52) ? 'hibiscus' : roll < 0.9 ? 'bush' : 'log') : roll < few * 0.5 ? 'agave' : roll < few * 0.92 ? 'pear' : roll < few * 0.92 + 0.006 ? 'bones' : null;
    if (!kind) continue;
    terrain.sample(x, z, g);
    const gap = g.d - g.halfWidth;
    // Behind the first rows nobody would see it.
    if ((country === 'jungle' && gap > 36) || gap < (kind === 'log' ? 6 : kind === 'banana' ? 2.7 : 1.9) || g.water > g.y - 0.2 || terrain.land.plotAt(g) !== 'wild' || terrain.deeds?.taken(x, z, g.s, g.d)) continue;
    const scale = kind === 'banana' ? lerp(0.5, 1.15, size) : kind === 'termite' ? lerp(0.55, red ? 1.7 : 1.05, size) : lerp(0.75, 1.35, size);
    if (kind === 'termite' || kind === 'aloe') {
      if (gap < 3.6) continue;
      const [radius, height, type] = THICK[kind]!;
      props.push({ x, y: g.y, z, turn, tint, broken: false, kind, scale, radius: radius * scale, height: height * scale, type });
      continue;
    }
    props.push({ x, y: g.y, z, turn, tint, broken: false, kind, scale, radius: 0.5 * scale, height: 0.8 * scale, type: 'soft' });
  }
}

/** Bushes, tall flowers and fallen trunks between the trees, from their own dice. */
function* undergrowth(terrain: Terrain, ix: number, iz: number, props: Prop[]): Generator<void, void> {
  const country = terrain.lands.at(terrain.routeAt((iz + 0.5) * TILE));
  if (country === 'desert' || country === 'jungle' || country === 'savanna' || country === 'sea') return;
  const town = country === 'city';
  const rng = mulberry32(hashInts(terrain.seed, 403, ix, iz));
  const g: GroundSample = newSample();
  for (let n = 0; n < 90; n++) {
    if (n % 15 === 14) yield;
    const x = (ix + rng()) * TILE;
    const z = (iz + rng()) * TILE;
    const [roll, size, turn, tint] = [rng(), rng(), rng() * Math.PI * 2, rng()];
    const patch = terrain.noise(x / 60 + 500, z / 60);
    const forest = terrain.noise(x / 230 + 90, z / 230);
    // Bare rock and open steppe leave little room for bushes.
    if (country === 'red' ? tint > 0.22 : country === 'steppe' && tint > 0.5) continue;
    const kind: PropKind | null =
      patch > 0.42 && roll < 0.85 ? 'fireweed' : patch < -0.45 && roll < 0.4 ? 'juniper' : roll > 0.93 ? 'briar' : forest > 0 && roll > 0.89 ? 'log' : null;
    if (!kind) continue;
    terrain.sample(x, z, g);
    const gap = g.d - g.halfWidth;
    if (terrain.crossings?.taken(x, z, g, terrain.routeAt(z), 1)) continue;
    if (country === 'canyon' && (terrain.canyon.barren(x, z, g.s, g.d) || (tint > 0.3 && terrain.lands.look(g.s).canyon === 'red'))) continue;
    if (town && terrain.city.taken(x, z, g.d < ROAD_REACH ? g.s : terrain.routeAt(z), 1)) continue;
    if (gap < (kind === 'log' ? 6 : kind === 'juniper' ? 3.4 : 2.2) || g.water > g.y - 0.25 || terrain.land.plotAt(g) !== 'wild' || terrain.deeds?.taken(x, z, g.s, g.d)) continue;
    const scale = lerp(0.75, 1.3, size);
    props.push({ x, y: g.y, z, turn, tint, broken: false, kind, scale, radius: 0.5 * scale, height: 0.7 * scale, type: 'soft' });
  }
}

/** Red towers of rock that stand far from the road and can be seen from miles away. */
function mesas(terrain: Terrain, ix: number, iz: number, s: number, props: Prop[]) {
  if (terrain.lands.value(s, ONLY_RED) < 0.7) return;
  const rng = mulberry32(hashInts(terrain.seed, 407, ix, iz));
  if (rng() > 0.42) return;
  const x = (ix + 0.2 + rng() * 0.6) * TILE;
  const z = (iz + 0.2 + rng() * 0.6) * TILE;
  const g = terrain.sample(x, z, newSample());
  if (g.d < 42) return;
  const scale = lerp(0.6, 1.7, rng() ** 1.5);
  props.push({ x, y: g.y - 1, z, kind: 'mesa', scale, turn: rng() * 6.28, tint: rng(), radius: 9.5 * scale, height: 20 * scale, type: 'solid', broken: false });
}

/** Islands of granite in the grass, never close to the road. */
function kopjes(terrain: Terrain, ix: number, iz: number, s: number, props: Prop[]) {
  const share = terrain.lands.value(s, ONLY_SAVANNA);
  if (share < 0.8) return;
  const rng = mulberry32(hashInts(terrain.seed, 415, ix, iz));
  if (rng() > (terrain.lands.look(s).savanna === 'acacia' ? 0.16 : 0.07)) return;
  const x = (ix + 0.2 + rng() * 0.6) * TILE;
  const z = (iz + 0.2 + rng() * 0.6) * TILE;
  const g = terrain.sample(x, z, newSample());
  const scale = lerp(0.7, 1.5, rng() ** 1.4);
  if (g.d < 20 + 8 * scale || g.water > g.y - 0.3 || (g.d < 80 && terrain.land.plot(Math.floor(g.s / 128), g.u > 0 ? 1 : -1) === 'village') || terrain.crossings?.taken(x, z, g, s, 14) || terrain.deeds?.taken(x, z, g.d < ROAD_REACH ? g.s : s, g.d, 8 * scale)) return;
  props.push({ x, y: g.y - 0.6, z, kind: 'kopje', scale, turn: rng() * 6.28, tint: rng(), radius: 6 * scale, height: 9 * scale, type: 'solid', broken: false });
}

/** The frozen sea: floes heaped up along lines, loose blocks between them, and now and then a mountain of ice. */
function* iceField(terrain: Terrain, ix: number, iz: number, props: Prop[]): Generator<void, void> {
  const rng = mulberry32(hashInts(terrain.seed, 411, ix, iz));
  const { sea, lands } = terrain;
  const g: GroundSample = newSample();
  const step = TILE / 16;
  for (let cz = 0; cz < 16; cz++) {
    if (cz % 3 === 2) yield;
    const s = terrain.routeAt((iz + 0.5) * TILE);
    const look = lands.look(s).sea;
    for (let cx = 0; cx < 16; cx++) {
      const x = ix * TILE + (cx + rng()) * step;
      const z = iz * TILE + (cz + rng()) * step;
      const [roll, size, turn, tint] = [rng(), rng(), rng() * Math.PI * 2, rng()];
      const ridge = sea.ridge(x, z, look);
      const loose = ridge < 0.12;
      if (loose ? roll > 0.012 : roll > 0.3 + 0.6 * ridge) continue;
      if (sea.share(terrain.routeAt(z)) < 0.96) continue;
      terrain.sample(x, z, g);
      const scale = loose ? lerp(0.35, 0.95, size) : lerp(0.55, 1.35, size) * (0.55 + 1.25 * ridge);
      if (terrain.land.plotAt(g) !== 'wild' || nearHole(terrain, x, z, g.d < ROAD_REACH ? g.s : s) || terrain.deeds?.taken(x, z, g.d < ROAD_REACH ? g.s : s, g.d, scale)) continue;
      if (g.d - g.halfWidth < 6.5 + scale || nearWreck(terrain, x, z, g.d < ROAD_REACH ? g.s : s, 24)) continue;
      props.push({ x, y: g.y - 0.12, z, turn, tint, broken: false, kind: 'toros', scale, radius: 1.35 * scale, height: 1.4 * scale, type: scale > 0.5 ? 'solid' : 'soft' });
    }
  }
  const x = (ix + 0.2 + rng() * 0.6) * TILE;
  const z = (iz + 0.2 + rng() * 0.6) * TILE;
  const [roll, size, turn, kind, tint] = [rng(), rng(), rng() * 6.28, rng(), rng()];
  const s = terrain.routeAt(z);
  if (sea.share(s) < 1 || roll > (lands.look(s).sea === 'glass' ? 0.42 : 0.12)) return;
  terrain.sample(x, z, g);
  const scale = lerp(0.55, 1.9, size ** 1.6);
  if (g.d < 26 + 11 * scale || nearWreck(terrain, x, z, s, 70) || (g.d < 90 && sea.inhabited(s, 60)) || nearHole(terrain, x, z, s, 14 * scale) || terrain.deeds?.taken(x, z, g.d < ROAD_REACH ? g.s : s, g.d, 8 * scale)) return;
  props.push({ x, y: g.y - 0.4, z, turn, tint, broken: false, kind: kind < 0.3 ? 'bergGate' : 'berg', scale, radius: 7.5 * scale, height: 13 * scale, type: 'solid' });
}

const nearWreck = (terrain: Terrain, x: number, z: number, s: number, room: number) => {
  const w = terrain.sea.wreckAt(s);
  return w !== null && Math.hypot(w.x - x, w.z - z) < room;
};

const nearHole = (terrain: Terrain, x: number, z: number, s: number, room = 6) => {
  const k = Math.floor(s / ROAD_STEP / STRETCH);
  for (const n of [k - 1, k, k + 1]) {
    const h = n >= 0 ? terrain.sea.holeOn(n, STRETCH) : null;
    if (h && Math.hypot(h.x - x, h.z - z) < room) return true;
  }
  return false;
};

/** Blocks behind the ones along the avenue: too far to reach, but they make the town. */
function skyline(terrain: Terrain, ix: number, iz: number, s: number, props: Prop[]) {
  if (terrain.city.share(s) < 0.95) return;
  const rng = mulberry32(hashInts(terrain.seed, 413, ix, iz));
  const [roll, pick, turn, tint] = [rng(), rng(), rng(), rng()];
  const x = (ix + 0.36 + rng() * 0.28) * TILE;
  const z = (iz + 0.36 + rng() * 0.28) * TILE;
  const g = terrain.sample(x, z, newSample());
  if (roll > 0.72 || g.d < 82) return;
  const green = terrain.lands.look(s).city === 'green';
  const kinds: HouseKind[] = green ? ['panel9', 'panel5', 'panel9', 'panel5', 'ruin5'] : ['factory', 'stack', 'depot', 'tank', 'stack'];
  const kind = !green && pick < 0.09 ? 'cooler' : kinds[Math.floor(pick * kinds.length)];
  const [half, , high] = HOUSES[kind];
  if (terrain.city.taken(x, z, s, half + 4)) return;
  // Streets run at right angles.
  props.push({ x, y: g.y, z, kind, scale: 1, turn: Math.floor(turn * 4) * (Math.PI / 2) + 0.12, tint, radius: half * 0.8, height: high, type: 'solid', broken: false });
}

/** The houses of an empty town and what stands along its street. */
function cityProps(terrain: Terrain, first: number, props: Prop[]) {
  const { road, city } = terrain;
  const middle = (first + STRETCH / 2) * ROAD_STEP;
  if (city.share(middle - 64) + city.share(middle + 64) <= 0) return;
  const green = terrain.lands.look(middle).city === 'green';
  const rng = mulberry32(hashInts(terrain.seed, 643, first));
  const g: GroundSample = newSample();
  const put = (x: number, z: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'], tint = rng()) => props.push({ x, y: terrain.sample(x, z, g).y, z, kind, scale: 1, turn, tint, radius, height, type, broken: false });
  for (const h of city.houses(first / STRETCH)) {
    const [half, deep, high] = HOUSES[h.kind];
    put(h.x, h.z, h.kind, h.turn, 0.01, 1, 'soft', h.tint);
    // One runs into a row of pillars as thick as the house is deep.
    const n = Math.max(1, Math.ceil(half / deep));
    for (let k = 0; k < n; k++) {
      const l = n === 1 ? 0 : (-1 + (2 * k) / (n - 1)) * (half - deep * 0.9);
      put(h.x + Math.cos(h.turn) * l, h.z - Math.sin(h.turn) * l, 'leg', h.turn, deep * 0.96, high, 'solid', 0.5);
    }
  }
  const lit = city.light(middle);
  if (lit && city.houses(first / STRETCH).includes(lit.house)) {
    const { house, x, y, z } = lit;
    props.push({ x, y: terrain.sample(house.x, house.z, g).y + y, z, kind: 'lastLight', scale: 1, turn: house.turn, tint: 0.95, radius: 0.01, height: 1, type: 'soft', broken: false });
  }
  /** Beside the road: i = road point, u = metres from its edge. Nothing where a house stands or the road comes back. */
  const beside = (i: number, side: number, u: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'], room = radius) => {
    const h = road.heading[i];
    const across = side * (road.halfWidth[i] + u);
    const [x, z] = [road.x[i] + Math.cos(h) * across, road.z[i] - Math.sin(h) * across];
    terrain.sample(x, z, g);
    if (g.d - g.halfWidth < u - 0.6 || city.taken(x, z, i * ROAD_STEP, room)) return false;
    put(x, z, kind, h + turn, radius, height, type);
    // Thrown out only afterwards, so that the dice fall as before.
    if ((g.d > g.halfWidth + 3 && terrain.deeds?.taken(x, z, g.s, g.d, radius)) || (height > 0.5 && terrain.deeds?.inView(x, z, g.s, radius))) props.pop();
    return true;
  };
  const inTown = (i: number) => city.share(i * ROAD_STEP) > 0.55 + 0.4 * (((i * 7) % 10) / 10);
  const fence = rng() < 0.5 ? 1 : -1;
  const line = rng() < 0.75 ? -fence : 0;
  for (let n = 0; n < STRETCH; n++) {
    const i = first + n;
    if (!inTown(i)) continue;
    const straight = Math.abs(road.curvature[i]) < 1 / 60;
    for (const side of [1, -1]) {
      if (n % 2 === 0 && rng() < 0.86) beside(i, side, 0.3, 'curb', 0, 0.01, 0.2, 'soft');
      if (green && n % 3 === 0 && rng() < 0.74) beside(i, side, 1.75, 'pavement', side > 0 ? 0 : Math.PI, 0.01, 0.1, 'soft');
      if (!green && side === fence && n % 2 === 0 && straight) beside(i, side, 5.4, rng() < 0.84 ? 'slabFence' : 'slabFallen', Math.PI / 2, 0.9, 2.2, 'solid', 0.3);
    }
    if (i % 18 === 4) beside(i, i % 36 === 4 ? 1 : -1, 3.1, rng() < 0.62 ? 'lantern' : 'lanternBent', i % 36 === 4 ? -Math.PI / 2 : Math.PI / 2, 0.2, 7, 'solid');
    if (!green && line && n % 8 === 4 && straight) beside(i, line, 5.6, 'pipes', Math.PI / 2, 0.3, 5, 'solid', 0.4);
  }
  const spot = () => first + 5 + Math.floor(rng() * (STRETCH - 10));
  for (let n = green ? 3 : 2; n > 0; n--) {
    const [i, side] = [spot(), rng() < 0.5 ? 1 : -1];
    if (inTown(i) && rng() < 0.75) beside(i, side, 1.9 + rng() * 0.8, rng() < 0.55 ? 'sedan' : 'estate', (rng() - 0.5) * 0.5 + (rng() < 0.5 ? Math.PI : 0), 1.35, 1.4, 'solid', 1);
  }
  const [i, side] = [spot(), rng() < 0.5 ? 1 : -1];
  if (!inTown(i)) return;
  if (green) {
    if (rng() < 0.3) beside(i, side, 3.6, 'tram', (rng() - 0.5) * 0.12, 1.9, 3, 'solid', 3);
    const yard = spot();
    if (rng() < 0.7) beside(yard, -side, 26 + rng() * 5, rng() < 0.5 ? 'swing' : 'rocketSlide', rng() * 6, 1.4, 3, 'solid', 3);
  } else {
    if (rng() < 0.75) beside(i, side, 11 + rng() * 5, 'crates', Math.PI / 2 + (rng() - 0.5) * 0.5, 3, 5, 'solid', 4);
    if (rng() < 0.8) beside(spot(), -side, 8 + rng() * 6, 'scrap', rng() * 6, 2.4, 1.6, 'solid', 3);
    if (rng() < 0.4) beside(spot(), side, 20 + rng() * 6, 'gantry', rng() * 6, 7, 11, 'solid', 9);
    const over = spot();
    if (rng() < 0.3 && inTown(over) && Math.abs(road.curvature[over]) < 1 / 110) {
      const h = road.heading[over];
      put(road.x[over], road.z[over], 'pipeGate', h, 0.01, 1, 'soft');
      for (const s of [1, -1]) put(road.x[over] + Math.cos(h) * s * 7.9, road.z[over] - Math.sin(h) * s * 7.9, 'leg', h, 1.1, 8, 'solid');
    }
  }
}

/** Rubbish bins beside the pavement of an empty town: at some of them somebody is busy at night. Their own dice. */
function binProps(terrain: Terrain, first: number, props: Prop[]) {
  const { road, city } = terrain;
  if (city.share((first + STRETCH / 2) * ROAD_STEP) < 1) return;
  const rng = mulberry32(hashInts(terrain.seed, 863, first));
  const g: GroundSample = newSample();
  for (let n = 0; n < 2; n++) {
    const [roll, i, side] = [rng(), first + 6 + Math.floor(rng() * (STRETCH - 12)), rng() < 0.5 ? 1 : -1];
    const [u, turn, tint] = [2.7 + rng() * 0.6, rng() * 6.28, rng()];
    if (roll > (n ? 0.3 : 0.75)) continue;
    const across = side * (road.halfWidth[i] + u);
    const [x, z] = [road.x[i] + Math.cos(road.heading[i]) * across, road.z[i] - Math.sin(road.heading[i]) * across];
    terrain.sample(x, z, g);
    // Not in a house, not in a car or a lamp post, and not where the road comes back.
    if (g.d - g.halfWidth < u - 0.5 || city.taken(x, z, i * ROAD_STEP, 1.2) || props.some((p) => p.type !== 'soft' && Math.abs(p.x - x) < p.radius + 1 && Math.abs(p.z - z) < p.radius + 1)) continue;
    props.push({ x, y: g.y, z, kind: 'bin', scale: 1, turn, tint, radius: 0.36, height: 0.8, type: 'breakable', broken: false });
  }
}

/** The ship, and what one runs into instead of its picture. */
function wreckProps(terrain: Terrain, first: number, props: Prop[]) {
  const [a, b] = [first * ROAD_STEP, (first + STRETCH) * ROAD_STEP];
  const hole = terrain.sea.holeOn(first / STRETCH, STRETCH);
  if (hole) props.push({ x: hole.x, y: terrain.height(hole.x, hole.z), z: hole.z, kind: 'hole', scale: 1, turn: hole.i, tint: 0.5, radius: 0.01, height: 0.1, type: 'soft', broken: false });
  const w = terrain.sea.wreckAt((a + b) / 2);
  if (!w || w.s < a || w.s >= b) return;
  const y = terrain.height(w.x, w.z);
  const glass = terrain.lands.look(w.s).sea === 'glass';
  const add = (x: number, z: number, kind: PropKind, radius: number, height: number, type: Prop['type']) => props.push({ x, y, z, kind, scale: 1, turn: w.turn, tint: 0.55, radius, height, type, broken: false });
  add(w.x, w.z, glass ? 'icebreaker' : 'schooner', 0.01, 1, 'soft');
  const [half, wide] = glass ? [17, 5.6] : [12.5, 4.4];
  for (let m = -half; m <= half; m += 3.2) add(w.x + Math.sin(w.turn) * m, w.z + Math.cos(w.turn) * m, 'leg', wide * (Math.abs(m) > half * 0.75 ? 0.75 : 1), 8, 'solid');
}

/** Trees, rocks and bushes for one square of land, added to `props`. May be stopped at any `yield` and continued later. */
export function* scatterTile(terrain: Terrain, ix: number, iz: number, props: Prop[]): Generator<void, void> {
  const rng = mulberry32(hashInts(terrain.seed, 211, ix, iz));
  const own = mulberry32(hashInts(terrain.seed, 401, ix, iz));
  const g: GroundSample = newSample();
  const { lands } = terrain;
  const s = terrain.routeAt((iz + 0.5) * TILE);
  const [woods, northern, stony, boulders] = [WOODS, NORTHERN, STONY, BOULDERS].map((table) => lands.value(s, table));
  if (lands.varied) {
    mesas(terrain, ix, iz, s, props);
    kopjes(terrain, ix, iz, s, props);
    skyline(terrain, ix, iz, s, props);
  }
  const mixed = lands.varied ? lands.mix(s, landMix()) : null;
  // The first strangers stand where the last snow has gone.
  const heat = (mixed?.desert ?? 0) + (mixed?.jungle ?? 0) + (mixed?.savanna ?? 0);
  // Between two hot countries there was never any: both send their own plants all the way.
  const part = (value = 0) => (heat > 0.999 ? value : smoothstep(0.9, 1, value));
  const share: Record<HotLand, number> = { desert: part(mixed?.desert), jungle: part(mixed?.jungle), savanna: part(mixed?.savanna) };
  const strangers = share.desert + share.jungle + share.savanna;
  const hot = strangers > 0;
  const look = lands.look(s);
  const gorge = (mixed?.canyon ?? 0) > 0.6;
  const ice = mixed?.sea ?? 0;
  const town = mixed?.city ?? 0;
  for (let cz = 0; cz < TILE; cz += CELL) {
    yield;
    for (let cx = 0; cx < TILE; cx += CELL) {
      const x = ix * TILE + cx + rng() * CELL;
      const z = iz * TILE + cz + rng() * CELL;
      const roll = rng();
      const size = rng();
      const turn = rng() * Math.PI * 2;
      const tint = rng();
      const other = own();
      let forest = clamp(0.34 + 0.72 * terrain.noise(x / 230 + 90, z / 230), 0.04, 0.88) * Math.min(woods, 1.12);
      // Who grows here: ours or a stranger. Across the border both do.
      const whose = (other * 7.9) % 1;
      const country = !hot || whose > strangers ? null : lands.hotAt(terrain.routeAt(z));
      const oasis = country === 'desert' && terrain.land.oasis(x, z, s) > 0.12;
      if (country === 'jungle') forest = Math.max(forest, look.jungle === 'deep' ? 0.72 : 0.42);
      // Trees stand in loose groups, with wide open grass between them.
      else if (country === 'savanna') forest = look.savanna === 'acacia' ? 0.03 + 0.2 * smoothstep(0.05, 0.6, terrain.noise(x / 120 + 40, z / 120)) : 0.07;
      else if (oasis) forest = 0.5;
      else if (country === 'desert') forest *= look.desert === 'cacti' ? 2.6 : 0.3;
      if (roll > forest * 0.84 + 0.26) continue;
      // Trees and bushes end at the shore.
      if (ice > 0 && tint < ice * 1.7) continue;
      // Trees have come back everywhere but into the houses; between the works only a few.
      if (town > 0 && ((look.city === 'works' && tint < town * 0.66) || terrain.city.taken(x, z, terrain.routeAt(z), 1.6))) continue;
      terrain.sample(x, z, g);
      if (g.water > g.y - 0.25 || terrain.crossings?.taken(x, z, g, g.d < ROAD_REACH ? g.s : s, 2)) continue;
      const gap = g.d - g.halfWidth;
      if (terrain.deeds?.taken(x, z, g.d < ROAD_REACH ? g.s : s, g.d)) continue;
      const base = { x, y: g.y, z, turn, tint, broken: false };
      if (gorge) {
        // Stones lie at the foot of the walls; on their ledges only trees hold on. Above nobody would see anything.
        const foot = !terrain.canyon.barren(x, z, g.s, g.d);
        if (gap > 34 || terrain.canyon.inside(g.s) > 0 || (!foot && (look.canyon === 'red' || roll > 0.12 || Math.abs(terrain.height(x + 2, z) - g.y) + Math.abs(terrain.height(x, z + 2) - g.y) > 0.8))) continue;
        if (foot && roll < 0.075 && gap > 6) {
          const scale = lerp(0.6, 1.7, size);
          props.push({ ...base, kind: 'boulder', scale, radius: 1.5 * scale, height: 1.6 * scale, type: 'solid' });
          continue;
        }
        if (look.canyon === 'red' && roll > 0.16) continue;
      }
      const plot = terrain.land.plotAt(g);
      if (plot !== 'wild') {
        if (plot === 'hay' && roll < 0.07 && gap > 9) {
          props.push({ ...base, kind: 'haystack', scale: lerp(0.8, 1.2, size), radius: 1.5, height: 2.4, type: 'solid' });
        } else if (plot === 'meadow' && roll < 0.05) {
          props.push({ ...base, kind: 'bush', scale: lerp(0.5, 0.9, size), radius: 0.5, height: 0.6, type: 'soft' });
        }
        continue;
      }
      const treeChance = Math.min(0.8, forest * 0.84);
      if (roll < treeChance) {
        if (gap < 4.2) continue;
        if (country) {
          const kind = exotic(country, look, other, gap, oasis);
          if (kind === 'baobab' && (gap < 7 || size < 0.25)) continue;
          if (gap > 60 && (kind === 'banana' || kind === 'treefern')) continue;
          const scale = lerp(0.75, 1.35, size);
          const [radius, height, type] = THICK[kind]!;
          props.push({ ...base, kind, scale, radius: radius * scale, height: height * scale, type });
          continue;
        }
        // Forests have character: spruce here, a birch grove there, old oaks on warm slopes.
        const zone = terrain.noise2(x / 300, z / 300 + 40) + (tint - 0.5) * 0.55 + northern;
        const pick = (size * 7.3 + tint * 3.1) % 1;
        if (pick < 0.13) {
          const scale = lerp(0.22, 0.42, size);
          if (zone > -0.1) props.push({ ...base, kind: 'spruce', scale, radius: 0.5, height: 1.5, type: 'soft' });
          else props.push({ ...base, kind: 'bush', scale: scale * 2.4, radius: 0.5, height: 0.8, type: 'soft' });
          continue;
        }
        let kind: PropKind = pick > 0.965 ? 'dead' : zone > 0.28 ? 'spruce' : zone > 0.02 ? 'pine' : zone > -0.38 ? 'birch' : 'oak';
        kind = variety(terrain, kind, x, z, gap, other);
        const scale = lerp(0.75, 1.45, size);
        props.push({ ...base, kind, scale, radius: (kind === 'oak' ? 0.42 : 0.3) * scale, height: 6 * scale, type: 'solid' });
      } else if (roll < treeChance + stony) {
        const scale = lerp(0.4, 1.5, size * size) * boulders;
        if (gap < 3.4 + Math.max(0, scale - 1.5) * 1.6) continue;
        // Pebbles are only for show: hitting an invisible-looking stone would feel unfair.
        const type = scale > 0.6 ? 'solid' : 'soft';
        props.push({ ...base, kind: 'rock', scale, radius: 0.8 * scale, height: 0.8 * scale, type });
      } else if (roll < treeChance + stony + 0.025) {
        if (gap < 3 || forest < 0.3 || country) continue;
        if (tint < 0.5) props.push({ ...base, kind: 'stump', scale: lerp(0.8, 1.3, size), radius: 0.35, height: 0.45, type: 'soft' });
        else props.push({ ...base, kind: 'mushroom', scale: lerp(0.8, 1.5, size), radius: 0.1, height: 0.2, type: 'soft' });
      } else {
        if (gap < 1.8 || roll > treeChance + 0.2 || (country === 'desert' && !oasis) || (country === 'savanna' && roll > treeChance + 0.09)) continue;
        const scale = lerp(0.5, 1.1, size);
        props.push({ ...base, kind: 'bush', scale, radius: 0.6 * scale, height: 0.8 * scale, type: 'soft' });
      }
    }
  }
  yield* undergrowth(terrain, ix, iz, props);
  if (hot) yield* hotGrowth(terrain, ix, iz, share, look, props);
  if (ice > 0) yield* iceField(terrain, ix, iz, props);
}

export const POLE_STEP = 18;

/** Side of the road that carries the power line at this point, 0 = none. Runs last about 800 m. */
export function polesAt(terrain: Terrain, i: number): number {
  // No line leads through the rock or over the ice.
  if (terrain.canyon.share(i * ROAD_STEP) > 0 || terrain.sea.share(i * ROAD_STEP) > 0 || terrain.city.share(i * ROAD_STEP) > 0 || terrain.lands.value(i * ROAD_STEP, ONLY_SAVANNA) > 0 || terrain.crossings?.busy(i * ROAD_STEP - 40, i * ROAD_STEP + 40)) return 0;
  const roll = mulberry32(hashInts(terrain.seed, 311, Math.floor(i / 396)))();
  return roll < 0.28 ? 1 : roll < 0.56 ? -1 : 0;
}

export interface Crowd {
  index: number;
  /** Always the outside of the corner, beyond the line a sliding car takes. */
  side: number;
  people: number;
}

/** Where people come to watch: slow corners and jumps. At a timed rally there are many more of them. */
export function crowdSpot(terrain: Terrain, stretch: number, rally: boolean): Crowd | null {
  if (stretch < 1 || terrain.sea.share((stretch + 0.5) * STRETCH * ROAD_STEP) > 0 || terrain.city.share((stretch + 0.5) * STRETCH * ROAD_STEP) > 0 || terrain.crossings?.busy(stretch * STRETCH * ROAD_STEP, (stretch + 1) * STRETCH * ROAD_STEP)) return null;
  const { road, land } = terrain;
  const first = stretch * STRETCH;
  road.ensureLength((first + STRETCH + 24) * ROAD_STEP);
  const rng = mulberry32(hashInts(terrain.seed, 313, stretch));
  if (rng() > (rally ? 0.95 : 0.36)) return null;
  let index = -1;
  let peak = 1 / 52;
  for (let i = first + 10; i < first + STRETCH - 10; i++) {
    if (Math.abs(road.curvature[i]) > peak) {
      peak = Math.abs(road.curvature[i]);
      index = i;
    }
  }
  let side = index >= 0 ? -Math.sign(road.curvature[index]) : 0;
  if (index < 0) {
    const jump = road.jumps.find((j) => j.s > (first + 10) * ROAD_STEP && j.s < (first + STRETCH - 10) * ROAD_STEP && j.height > 0.9);
    if (!jump) return null;
    index = Math.round(jump.s / ROAD_STEP) + 5;
    side = rng() < 0.5 ? 1 : -1;
  }
  const s = index * ROAD_STEP;
  for (const f of land.fordsNear(s)) if (Math.abs(f.s - s) < 40) return null;
  return { index, side, people: Math.round(lerp(6, rally ? 22 : 14, rng())) };
}

/** Half the width of the arches over a stretch for slides; wider than any road. */
export const ARCH = 6;
/** From the edge of the road to the middle of a radar board. */
const RADAR_OUT = 1.9;

/** Tunnels: a face of rock at both ends and rings of stones between them. One runs into pillars, not into the picture. */
function tunnelProps(terrain: Terrain, first: number, props: Prop[]) {
  const { road, canyon } = terrain;
  const [a, b] = [first * ROAD_STEP, (first + STRETCH) * ROAD_STEP];
  const put = (s: number, u: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'], tint: number) => {
    if (s < a || s >= b) return;
    const h = road.at(road.heading, s);
    props.push({ x: road.at(road.x, s) + Math.cos(h) * u, y: road.at(road.y, s), z: road.at(road.z, s) - Math.sin(h) * u, kind, scale: 1, turn: h + turn, tint, radius, height, type, broken: false });
  };
  for (const t of canyon.near(a, b)) {
    put(t.from, 0, 'mouth', Math.PI, 0.01, 1, 'soft', 0.4);
    put(t.to, 0, 'mouth', 0, 0.01, 1, 'soft', 0.6);
    // One ring more at both ends stands in the thickness of the face.
    for (let s = t.from - RING / 2; s < t.to + RING; s += RING) {
      // The further in, the darker the stones.
      put(s, 0, 'ring', 0, 0.01, 1, 'soft', lerp(0.2, 0.8, smoothstep(13, 0, canyon.inside(s))));
    }
    for (let s = t.from - 4; s <= t.to + 4; s += 2) for (const side of [1, -1]) put(s, side * 7.3, 'leg', 0, 1.35, 7, 'solid', 0.5);
  }
}

/** Railings of bridges and the low wall under a cliff: what one sees is drawn elsewhere, this is what one runs into. */
function crossingProps(terrain: Terrain, first: number, props: Prop[]) {
  const { road, crossings } = terrain;
  const [a, b] = [first * ROAD_STEP, (first + STRETCH) * ROAD_STEP];
  const post = (s: number, u: number, radius: number, height: number, y = road.at(road.y, s)) => {
    if (s < a || s >= b) return;
    const h = road.at(road.heading, s);
    props.push({ x: road.at(road.x, s) + Math.cos(h) * u, y: y - 0.4, z: road.at(road.z, s) - Math.sin(h) * u, kind: 'leg', scale: 1, turn: h, tint: 0.5, radius, height, type: 'solid', broken: false });
  };
  for (const it of crossings!.bridgesBetween(a - 4, b + 4)) for (let s = it.from - 1; s <= it.to + 1; s += 0.8) for (const side of [1, -1]) post(s, side * (road.at(road.halfWidth, s) + 1.25), 0.5, 2.6, crossings!.deck(it, Math.min(it.to, Math.max(it.from, s))));
  for (const it of crossings!.ledgesBetween(a - 8, b + 8)) {
    for (let s = it.from - 3; s <= it.to + 3; s += 0.9) post(s, -it.side * (road.at(road.halfWidth, s) + 1.5), 0.55, 1.4);
    for (let s = it.from - 5; s <= it.to + 5; s += 1.6) post(s, it.side * (road.at(road.halfWidth, s) + 2.9), 1, 7);
  }
  // Blocks on both sides of the falling water; in winter columns of ice stand there.
  for (const v of crossings!.veilsBetween(a - 2, b + 12)) for (const side of [1, -1]) post(v.s - 8.4, side * 6.7, 0.9, 4);
}

/** Everything that belongs to the events on this stretch: arches, boards, signs, tunnels, finds. */
function deedProps(terrain: Terrain, first: number, props: Prop[]) {
  const { road } = terrain;
  const deeds = terrain.deeds!;
  const g: GroundSample = newSample();
  const stand = (x: number, z: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'], tint = 0.5) =>
    props.push({ x, y: terrain.sample(x, z, g).y, z, kind, scale: 1, turn, tint, radius, height, type, broken: false });
  const mine = (s: number) => s >= first * ROAD_STEP && s < (first + STRETCH) * ROAD_STEP;
  const put = (s: number, u: number, kind: PropKind, turn: number, radius = 0.01, height = 1, type: Prop['type'] = 'soft', tint = 0.5) => {
    if (!mine(s)) return;
    const h = road.at(road.heading, s);
    stand(road.at(road.x, s) + Math.cos(h) * u, road.at(road.z, s) - Math.sin(h) * u, kind, h + turn, radius, height, type, tint);
  };
  const edge = (s: number) => road.at(road.halfWidth, s);
  /** A warning on the right, seen in time. */
  const warn = (s: number) => {
    // Not in the dark of a tunnel but in front of it.
    for (const t of terrain.canyon.near(s - 6, s + 6)) s = t.from - 14;
    put(s, -(edge(s) + 1.3), 'warn', Math.PI, 0.18, 2, 'breakable');
  };
  for (const d of deeds.between(first * ROAD_STEP - 100, (first + STRETCH) * ROAD_STEP + 100)) {
    const hw = edge(d.from);
    switch (d.kind) {
      case 'drift':
        for (const [s, kind] of [[d.from, 'archStart'], [d.to, 'archEnd']] as const) {
          put(s, 0, kind, 0);
          for (const side of [ARCH, -ARCH]) put(s, side, 'leg', 0, 0.35, 5, 'solid');
        }
        put(d.from, 0, `long${Math.round(d.to - d.from)}` as PropKind, Math.PI);
        break;
      case 'radar':
        put(d.from, -(hw + RADAR_OUT), 'radar', Math.PI, 0.2, 3, 'breakable');
        break;
      case 'jump':
        for (const side of [1, -1]) put(d.from, side * (hw + 0.9), 'flag', (side * Math.PI) / 2, 0.15, 3, 'breakable');
        for (let n = 1; n <= 6; n++) put(d.from + n * 10, (n % 2 ? 1 : -1) * (edge(d.from + n * 10) + 1.4), `mark${n * 10}` as PropKind, Math.PI, 0.2, 1.4, 'breakable');
        break;
      case 'traffic':
        put(d.to - 8, -(edge(d.to - 8) + 3.9), 'busStop', Math.PI / 2, 1.3, 2.6, 'solid');
        break;
      case 'herd':
        warn(d.from - 50);
        break;
      case 'tree': {
        // Roots in the ditch, crown on one half of the road. Only what lies beside the road is hard.
        const s = (d.from + d.to) / 2;
        const e = edge(s);
        warn(s - 60);
        put(s, d.side * (e + 5), 'fallen', (-d.side * Math.PI) / 2, 1.1, 2.2, 'solid', d.id % 2 ? 0.2 : 0.8);
        for (const [u, r] of [[3, 0.55], [1.5, 0.5]]) put(s, d.side * (e + u), 'leg', 0, r, 1, 'solid');
        for (const u of [0.4, 1.9, 3.2]) put(s, d.side * (e - u), 'leg', 0, 1.25, 1.6, 'soft');
        for (const [ds, u] of [[-5, 0.6], [-6.5, 1.9], [-5.5, 3.1]]) put(s + ds, d.side * (e - u), 'cone', 0, 0.25, 0.8, 'breakable');
        break;
      }
      case 'wash':
        warn(d.from - 45);
        for (let s = d.from + 4; s < d.to; s += 8) put(s, d.side * (edge(s) - 0.7), 'cone', 0, 0.25, 0.8, 'breakable');
        break;
      case 'train': {
        const rail = d.rail!;
        for (const [m, turn] of [[0, 0], [rail.length, Math.PI]]) {
          const x = rail.at(rail.x, m);
          const z = rail.at(rail.z, m);
          if (!mine(m === 0 ? d.from : d.to - 1)) continue;
          // The portal looks along the track, the hill lies behind it.
          stand(x, z, 'tunnel', rail.heading(m) + turn, 0.01, 1, 'soft');
          const h = rail.heading(m) + turn;
          for (const [side, back] of [[4.4, 2], [-4.4, 2], [4.4, 7], [-4.4, 7], [0, 14]]) stand(x + Math.cos(h) * side - Math.sin(h) * back, z - Math.sin(h) * side - Math.cos(h) * back, 'leg', h, 2.8, 6, 'solid');
        }
        break;
      }
    }
  }
  for (const f of deeds.findsBetween(first * ROAD_STEP - 40, (first + STRETCH) * ROAD_STEP + 40)) {
    put(f.s - 12, f.side * (edge(f.s - 12) + 1.6), 'findSign', Math.PI, 0.15, 2, 'breakable', f.side > 0 ? 0 : 1);
    if (!mine(f.s)) continue;
    // Flat stones lead from the road to the place; over ice and pavement one just walks.
    const [px, pz] = [f.pad.x - f.pad.gateX, f.pad.z - f.pad.gateZ];
    const way = Math.hypot(px, pz);
    for (let m = 2.6, i = 0; !f.pad.bare && m < way - f.pad.radius; m += 2.1, i++) {
      const bend = Math.sin(m * 0.55 + f.id) * 0.5;
      stand(f.pad.gateX + (px * m + pz * bend) / way, f.pad.gateZ + (pz * m - px * bend) / way, 'slab', i * 2.4 + f.id, 0.01, 0.1, 'soft', ((i * 37) % 10) / 10);
    }
    const turn = road.at(road.heading, f.s) - (f.side * Math.PI) / 2;
    stand(f.pad.x, f.pad.z, f.kind, turn, 0.01, 1, 'soft', (f.id * 0.37) % 1);
    for (const [left, ahead, r, h] of FIND_BODY[f.kind]) stand(f.pad.x + Math.cos(turn) * left + Math.sin(turn) * ahead, f.pad.z - Math.sin(turn) * left + Math.cos(turn) * ahead, 'leg', turn, r, h, 'solid');
  }
}

/** Everything placed along one stretch of road: signs, fences, villages, power lines, spectators' tape. */
export function roadsideProps(terrain: Terrain, stretch: number, rally = false, season: Season = 'summer'): Prop[] {
  const road = terrain.road;
  const first = stretch * STRETCH;
  road.ensureLength((first + STRETCH + 24) * ROAD_STEP);
  const rng = mulberry32(hashInts(terrain.seed, 307, stretch));
  const props: Prop[] = [];

  const add = (i: number, u: number, kind: PropKind, turn: number, radius: number, height: number, type: Prop['type'] = 'breakable', room = 0.5, scale = 1, tint = rng()) => {
    const h = road.heading[i];
    const x = road.x[i] + Math.cos(h) * u;
    const z = road.z[i] - Math.sin(h) * u;
    const g: GroundSample = newSample();
    terrain.sample(x, z, g);
    // On the inside of a hairpin the other leg of the road may be right here.
    if (g.d < g.halfWidth + room || g.water > g.y - 0.2) return;
    for (const _ of terrain.canyon.near(g.s - 5, g.s + 5)) return;
    if (terrain.crossings?.busy(g.s, g.s)) return;
    if (terrain.crossings) for (const v of terrain.crossings.veilsBetween(g.s - 2, g.s + 14)) if (v.s > g.s - 2) return;
    // Fences, poles and houses make room for a railway or a find, but not the ones at the edge of the road.
    if (g.d > g.halfWidth + 3 && terrain.deeds?.taken(x, z, g.s, g.d, radius)) return;
    if (height > 0.5 && terrain.deeds?.inView(x, z, g.s, radius)) return;
    props.push({ x, y: g.y, z, kind, scale, turn, tint, radius: radius * scale, height: height * scale, type, broken: false });
  };

  const country = terrain.lands.at(first * ROAD_STEP);
  const fenced = rng() < 0.2 && country !== 'desert' && country !== 'jungle' && country !== 'savanna' && country !== 'canyon' && country !== 'sea' && country !== 'city';
  const fenceSide = rng() < 0.5 ? 1 : -1;
  const { land } = terrain;
  const plots = { left: land.plot(stretch, 1), right: land.plot(stretch, -1) };
  const crowd = crowdSpot(terrain, stretch, rally);
  for (let n = 0; n < STRETCH; n++) {
    const i = first + n;
    const k = road.curvature[i];
    const hw = road.halfWidth[i];
    const outside = k > 0 ? -1 : 1;
    const sharp = Math.abs(k) > 1 / 62;
    if (sharp && i % 5 === 0) {
      add(i, outside * (hw + 2.3), 'arrow', road.heading[i] + (k > 0 ? 0 : Math.PI), 0.35, 1.3);
    } else if (!sharp && i % 14 === 0 && terrain.city.share(i * ROAD_STEP) < 0.6) {
      // Over the ice it is marked so that it can be found in a blizzard.
      const ice = terrain.sea.share(i * ROAD_STEP) > 0.6;
      const kind = !ice ? 'post' : terrain.lands.look(i * ROAD_STEP).sea === 'glass' ? 'sprig' : 'wand';
      for (const side of [1, -1]) add(i, side * (hw + (ice ? 2 : 1.5)), kind, road.heading[i], 0.16, 0.9, 'breakable', 0.5, kind === 'sprig' ? 0.8 : 1);
    }
    for (const side of [1, -1]) {
      const plot = side > 0 ? plots.left : plots.right;
      const penned = plot === 'pasture';
      if (((fenced && plot === 'wild' && side === fenceSide) || penned) && Math.abs(k) < 1 / 60 && i % 2 === 0) {
        add(i, side * (hw + (plot === 'wild' ? 3.6 : PLOT_FROM + 0.6)), 'fence', road.heading[i], 0.9, 1);
      }
    }
    if (polesAt(terrain, i) !== 0 && i % POLE_STEP === 0) {
      add(i, polesAt(terrain, i) * (hw + 4.4), 'pole', road.heading[i], 0.2, 7, 'solid', 2);
    }
    if (crowd && Math.abs(i - crowd.index) <= 9 && i % 2 === 0) {
      add(i, crowd.side * (hw + 4.6), 'tape', road.heading[i], 0.9, 1);
    }
  }
  if (plots.left === 'village' || plots.right === 'village') {
    // The whole place is laid out at once; this stretch takes its own part of it.
    const place = settlementAt(terrain, stretch, STRETCH);
    road.ensureLength((place.middle + STRETCH + 24) * ROAD_STEP);
    settle(terrain, place, season, (i, u, kind, turn, radius, height, type, room, scale, tint) => {
      if (i < first || i >= first + STRETCH || (u !== 0 && (u > 0 ? plots.left : plots.right) !== 'village')) return;
      add(i, u, kind, turn, radius, height, type, room, scale, tint);
    });
  }
  if (terrain.lands.varied) {
    crossingProps(terrain, first, props);
    tunnelProps(terrain, first, props);
    wreckProps(terrain, first, props);
    cityProps(terrain, first, props);
    binProps(terrain, first, props);
  }
  if (terrain.deeds) deedProps(terrain, first, props);
  if (crowd) {
    const { index, side } = crowd;
    const hw = road.halfWidth[index];
    add(index - 8, side * (hw + 11.5), 'tent', road.heading[index] - (Math.PI / 2) * side, 1.7, 2.6, 'solid', 5);
    add(index + 7, side * (hw + 6.2), 'banner', road.heading[index], 0.5, 2.4, 'breakable', 2);
  }
  // Spectators do not pitch their tent inside what a village is proud of. Only the later prides: timed stages stay as they were.
  if (crowd && terrain.lands.varied) {
    const tent = props.findIndex((p) => p.kind === 'tent');
    const t = props[tent];
    if (t && props.some((p) => PRIDES.findIndex((q) => q.kind === p.kind) >= OLD_PRIDES && Math.hypot(p.x - t.x, p.z - t.z) < p.radius + t.radius + 0.5)) props.splice(tent, 1);
  }
  // Last of all: a nest needs a pole, and nobody digs under a house.
  if (terrain.lands.varied) denProps(terrain, first, STRETCH, props);
  return props;
}
