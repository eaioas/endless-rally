import { Color, Group, Vector3 } from 'three';
import { clamp, hashInts, lerp, mulberry32, smoothstep } from '../../core/rng';
import type { Company } from '../../modes/company';
import type { Car } from '../../physics/car';
import type { Weather } from '../../world/climate';
import { HOT, type HotLand } from '../../world/lands';
import { STRETCH, TILE, crowdSpot } from '../../world/props';
import { PEN, PLACE, festive, penSide, settlementAt } from '../../world/settlement';
import { newSample } from '../../world/terrain';
import type { World } from '../../world/world';
import { Animals, type Animal } from './animals';
import { Balloons } from './balloons';
import { Bats } from './bats';
import { Butterflies } from './butterflies';
import type { Cry } from './calls';
import { Birds, GULL, PARROTS, PIGEON } from './birds';
import { Crowd, SHIRTS, type Person } from './crowd';
import { Fireflies } from './fireflies';
import { Fireworks } from './fireworks';
import { LowPlane } from './lowPlane';
import { cubsBeside, settleHeights, settleHotLand, settleIce, settleStreets } from './farlands';
import type { Act } from './habits';
import { Living, type Onlooker } from './living';
import { settleNewcomers } from './newcomers';
import { Railway } from './railway';
import { Sails } from './sails';
import { Smoke } from './smoke';
import type { SpeciesName } from './species';
import { Tornado } from './tornado';
import { Traffic } from './traffic';
import { forget } from './troupe';
import { season4, settler, type Settling } from './settler';
import { settleWild, stays, wildLand } from './wild';
import { settleYards } from './yards';

/** Stretches of road ahead of the car that are already inhabited. */
const AHEAD = 3;

/** What the sky is like, for those who fly. */
export interface Skies extends Onlooker {
  hour: number;
  /** 1 = clear and still. */
  calm: number;
  wind: number;
  /** How much of the sun the moon covers. */
  eclipse?: number;
}

function nearest<T extends { x: number; z: number }>(list: readonly T[], x: number, z: number, fits: (one: T) => boolean = () => true): T | null {
  let [best, least]: [T | null, number] = [null, Infinity];
  for (const one of list) {
    const d = Math.hypot(one.x - x, one.z - z);
    if (d < least && fits(one)) [best, least] = [one, d];
  }
  return best;
}

/** What one can ask for in the console: an occupation, or a way over the road. */
export type Doing = Act | 'cross';
export const does = (a: Animal, doing?: Doing) => !doing || (doing === 'cross' ? a.habit?.crossing !== undefined : a.habit?.act === doing);

/** Animals, birds, windmill sails and spectators. Purely for the eye: nothing here can be hit. */
export class Life {
  readonly root = new Group();
  private readonly base = new Vector3();
  private readonly animals: Animals;
  private readonly birds: Birds;
  private readonly crowd: Crowd;
  private readonly sails: Sails;
  private readonly smoke: Smoke;
  /** Only where there may be a jungle. */
  private readonly butterflies: Butterflies | null = null;
  /** Only where there may be a canyon. */
  private readonly bats: Bats | null = null;
  /** Only in a free drive with events. */
  readonly traffic: Traffic | null = null;
  readonly railway: Railway | null = null;
  readonly balloons: Balloons | null = null;
  readonly fireworks: Fireworks | null = null;
  readonly tornado: Tornado | null = null;
  private readonly living: Living | null = null;
  readonly lowPlane: LowPlane | null = null;
  readonly fireflies: Fireflies | null = null;
  private readonly herder: Person = { x: 0, z: 0, y: 0, homeX: 0, homeZ: 0, heading: 0, phase: 1.5, flag: false, shirt: new Color(0x6b4f38), size: 1.02, stretch: -1, calm: true };
  private readonly stretches = new Set<number>();
  private readonly g = newSample();
  private time = 0;
  private dark = 0;
  private readonly sky: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };

  constructor(
    private readonly world: World,
    /** Extra places with a crowd on both sides: start and finish of a timed run. */
    private readonly gates: number[] = [],
    /** Those met on the road; null in a timed run. */
    private readonly company: Company | null = null,
  ) {
    this.animals = new Animals(world, this.base);
    this.birds = new Birds(world, this.base);
    this.crowd = new Crowd(world, this.base);
    this.sails = new Sails(world, this.base);
    this.smoke = new Smoke(world, this.base);
    this.root.add(this.animals.root, this.birds.root, this.crowd.root, this.sails.root, this.smoke.root);
    if (world.terrain.lands.varied) {
      this.butterflies = new Butterflies(world, this.base);
      this.root.add(this.butterflies.root);
      this.bats = new Bats(world, this.base, this.animals.cries);
      this.root.add(this.bats.root);
    }
    if (company) {
      this.traffic = new Traffic(world, this.base);
      this.railway = new Railway(world, this.base);
      this.balloons = new Balloons(world, this.base);
      this.fireworks = new Fireworks(world, this.base);
      this.living = new Living(world, this.base, this.animals.cries);
      this.tornado = new Tornado(world, this.base);
      this.lowPlane = new LowPlane(world, this.base);
      this.fireflies = new Fireflies(world, this.base);
      this.root.add(this.traffic.root, this.railway.root, this.balloons.root, this.fireworks.root, this.living.root, this.tornado.root, this.lowPlane.root, this.fireflies.root);
    }
  }

  update(dt: number, car: Car, dark: number, storm: number, skies?: Skies) {
    this.time += dt;
    this.dark = dark;
    const { x, z } = car.position;
    const here = Math.floor(this.world.terrain.road.indexAtZ(z) / STRETCH);
    for (const k of this.stretches) {
      if (k >= here - 1 && k <= here + AHEAD) continue;
      this.stretches.delete(k);
      for (const list of [this.animals.list, this.birds.list, this.crowd.list]) forget(list, k);
      if (this.butterflies) forget(this.butterflies.list, k);
      if (this.fireflies) {
        forget(this.fireflies.list, k);
        forget(this.fireflies.swarms, k);
      }
    }
    for (let k = Math.max(0, here - 1); k <= here + AHEAD; k++) {
      if (this.stretches.has(k)) continue;
      this.stretches.add(k);
      this.populate(k);
    }
    this.base.set(Math.round(x / 64) * 64, 0, Math.round(z / 64) * 64);
    if (this.company && skies) this.meet(dt, car, dark, storm, skies);
    this.animals.hour.night = dark > 0.55;
    this.animals.hour.season = this.world.climate.seasonAt(this.world.routeAt(z));
    this.animals.update(dt, car, this.time, this.company?.herd?.beasts ?? []);
    this.birds.update(dt, car, this.time, dark > 0.6 || storm > 0.5);
    if (this.birds.honk) {
      this.cries.push({ voice: 'honk', ...this.birds.honk, level: 1.3 });
      this.birds.honk = null;
    }
    this.crowd.update(dt, car, this.time);
    this.bats?.update(dt, car, this.time, dark, storm > 0.5 || this.world.climate.weather(this.world.routeAt(z), this.sky).fall > 0.35);
    if (this.butterflies?.list.length) this.butterflies.update(dt, car, this.time, dark > 0.5 || this.world.climate.weather(this.world.routeAt(z), this.sky).fall > 0.3);
    else this.butterflies?.rest();
    this.fireflies?.update(dt, car, this.time, dark, this.fireflies.list.length ? this.world.climate.weather(this.world.routeAt(z), this.sky).fall : 0);
    this.sails.update(x, z, this.time);
    this.smoke.update(x, z, this.time, dark);
    // Lamps know nothing of eclipses: when it is dark they burn.
    this.living?.update(dt, this.time, car, Math.max(dark, 0.86 * smoothstep(0.62, 0.98, skies?.eclipse ?? 0)), this.world.climate.weather(this.world.routeAt(z), this.sky), skies);
  }

  private meet(dt: number, car: Car, dark: number, storm: number, skies: Skies) {
    const { x, z } = car.position;
    const { herd, vehicles, train } = this.company!;
    const list = this.crowd.list as Person[];
    const shown = list.includes(this.herder);
    // Nobody leads zebras: they go where the grass is.
    if (herd && herd.beasts[0]?.kind !== 'zebra') {
      const { x: hx, z: hz, heading } = herd.herder;
      Object.assign(this.herder, { x: hx, z: hz, homeX: hx, homeZ: hz, heading });
      if (!shown) list.push(this.herder);
    } else if (shown) list.splice(list.indexOf(this.herder), 1);
    this.traffic!.update(vehicles, x, z);
    this.railway!.update(train, x, z, this.time, dark, skies.wind);
    const s = this.world.routeAt(z);
    this.balloons!.update(x, z, s, this.time, skies.hour, skies.calm);
    this.lowPlane!.update(dt, car, s, this.time, dark, this.animals.cries);
    // The feast goes on until one has left it well behind.
    const { terrain } = this.world;
    let feast: { x: number; z: number } | null = null;
    if (dark > 0.5 && storm < 0.5 && !skies.eclipse) {
      for (let id = Math.max(0, Math.floor((s - 200) / PLACE)); id <= Math.floor((s + 420) / PLACE); id++) {
        if ((terrain.land.plot(id * 2, 1) !== 'village' && terrain.land.plot(id * 2, -1) !== 'village') || !festive(terrain, id)) continue;
        // Behind the last houses, where the one who comes can see it best.
        const middle = clamp(s + 85, (id + 0.4) * PLACE, (id + 1.1) * PLACE);
        feast = { x: terrain.road.at(terrain.road.x, middle), z: terrain.road.at(terrain.road.z, middle) };
      }
    }
    this.fireworks!.update(dt, feast, x, z);
    this.tornado!.update(dt, x, z, s, this.time);
    if (this.tornado!.rumble) this.cries.push(this.tornado!.rumble);
  }

  /** What the animals around have said since somebody listened last; whoever listens empties it. */
  get cries(): Cry[] {
    return this.animals.cries;
  }

  /** The nearest parrot that still sits in its bush. */
  parrot(x: number, z: number): { x: number; y: number; z: number } | null {
    return nearest(this.birds.list, x, z, (b) => b.up === 0 && b.hue !== undefined && b.hue < PARROTS.length);
  }

  /** The nearest butterfly, if they are out. */
  butterfly(x: number, z: number): { x: number; y: number; z: number } | null {
    const one = this.butterflies?.out ? nearest(this.butterflies.list, x, z) : null;
    return one && { x: one.x, y: this.world.height(one.x, one.z) + one.y, z: one.z };
  }

  /** Bats that can be photographed: a cluster under a tunnel roof, or one that hunts. */
  bat(x: number, z: number) {
    return this.bats?.near(x, z) ?? null;
  }

  /** For a photograph nobody looks into the light: so close to them it would blind the lens. */
  pose(on: boolean) {
    this.animals.blink(on);
    this.bats?.pose(on);
    this.fireflies?.pose(on);
  }

  /** How close the nearest cheering crowd is, 0..1, for the sound. */
  get cheer(): number {
    return this.crowd.cheer;
  }

  private place(i: number, u: number, room = 3): { x: number; z: number; ok: boolean } {
    const road = this.world.terrain.road;
    const h = road.heading[i];
    const x = road.x[i] + Math.cos(h) * u;
    const z = road.z[i] - Math.sin(h) * u;
    const g = this.world.locate(x, z, this.g);
    return { x, z, ok: !this.world.terrain.city.taken(x, z, i * 2, 1.5) && !this.world.terrain.crossings?.taken(x, z, g, i * 2, 4) && g.water < g.y && g.d > g.halfWidth + room && !this.world.terrain.canyon.barren(x, z, g.s, g.d) && !this.world.terrain.deeds?.taken(x, z, g.s, g.d) };
  }

  /** The savanna: herds graze between the trees, and whoever is tall enough eats the trees. */
  private settleSavanna(k: number, add: (kind: SpeciesName, i: number, side: number, u: number, tame: boolean) => void) {
    const first = k * STRETCH;
    const rng = mulberry32(hashInts(this.world.seed, 821, k));
    const golden = this.world.terrain.lands.look((first + STRETCH / 2) * 2).savanna === 'acacia';
    for (const side of [1, -1]) {
      const [roll, i, u] = [rng(), first + 8 + Math.floor(rng() * (STRETCH - 16)), 11 + rng() * 26];
      const herd = (kind: SpeciesName, n: number, wide: number, deep: number, tame = true) => {
        for (; n > 0; n--) add(kind, Math.min(first + STRETCH - 1, i + Math.floor(rng() * wide)), side, u + rng() * deep, tame);
      };
      if (roll < (golden ? 0.3 : 0.16)) herd('zebra', 4 + Math.floor(rng() * 5), 9, 14);
      else if (roll < (golden ? 0.5 : 0.3)) herd('giraffe', 2 + Math.floor(rng() * 3), 11, 18);
      else if (roll < (golden ? 0.72 : 0.48)) herd('antelope', 5 + Math.floor(rng() * 6), 10, 12, false);
      else if (roll < (golden ? 0.77 : 0.68)) herd('elephant', 2 + Math.floor(rng() * 3), 8, 10);
    }
    this.pride(k);
    const { terrain } = this.world;
    if (terrain.land.plot(k, 1) !== 'village' && terrain.land.plot(k, -1) !== 'village') return;
    // Cattle at home, behind their thorns.
    const { middle } = settlementAt(terrain, k, STRETCH);
    const i = middle + Math.round(PEN.d / 2);
    if (i < first || i >= first + STRETCH) return;
    const side = penSide(terrain, middle);
    for (let n = 0; n < 6; n++) add('cow', i + Math.round((rng() - 0.5) * PEN.r * 0.8), side, PEN.u + (rng() - 0.5) * PEN.r * 1.3, true);
  }

  /** Lions on their rock: he on top of it, his wives on the ledges. Only some rocks are taken, and only those one can see from the road. */
  private pride(k: number) {
    const { world } = this;
    const here = this.settling(k);
    const tools = settler(here, season4(here), 853);
    const { road } = world.terrain;
    const [a, b] = [k * STRETCH, (k + 1) * STRETCH];
    const seen = new Set<string>();
    for (let i = a; i < b; i += 16) {
      const [cx, cz] = [Math.floor(road.x[i] / TILE), Math.floor(road.z[i] / TILE)];
      for (const [ix, iz] of [[cx - 1, cz], [cx, cz], [cx + 1, cz]]) {
        if (seen.has(`${ix},${iz}`)) continue;
        seen.add(`${ix},${iz}`);
        for (const p of world.tileProps(ix, iz)) {
          if (p.kind !== 'kopje') continue;
          const g = world.locate(p.x, p.z, this.g);
          const at = Math.round(g.s / 2);
          const rng = mulberry32(hashInts(world.seed, 823, Math.round(p.x), Math.round(p.z)));
          if (g.d > 58 || at < a || at >= b || rng() > 0.5) continue;
          const [c, s] = [Math.cos(p.turn), Math.sin(p.turn)];
          // Tops of the stones, as they stand in savannaShapes.ts.
          const spots: [SpeciesName, number, number, number][] = [['lion', 0.45, 8.85, 0.2], ['lioness', 4.7, 3.2, 1.2], ['lioness', -5.5, 2.95, -1.2], ['lioness', 1.2, 2.7, 4.5]];
          for (const [kind, x, y, z] of spots) {
            if (kind === 'lioness' && rng() > 0.72) continue;
            const [wx, wz] = [p.x + (x * c + z * s) * p.scale, p.z + (z * c - x * s) * p.scale];
            // He looks at the road, or nearly; they lie along their ledges.
            const look = kind === 'lion' ? Math.atan2(road.x[at] - wx, road.z[at] - wz) + (rng() - 0.5) * 1.5 : Math.atan2(wx - p.x, wz - p.z) + (rng() < 0.5 ? 1 : -1) * (1.3 + rng() * 0.4);
            const lion: Animal = { kind, x: wx, z: wz, y: p.y + y * p.scale, heading: look, out: look, fear: 0, gait: 0, pace: 0, size: lerp(1.05, 1.25, rng()), mood: rng() * 10, stretch: k, tame: true };
            this.animals.list.push(lion);
            if (kind === 'lioness') cubsBeside(lion, k, world.seed, (cub, at, y, dice) => tools.push(cub, dice() < 0.5 ? 'sit' : 'rest', at, look, dice, { y, heading: look + (dice() - 0.5) * 2, tame: true, size: lerp(0.95, 1.15, dice()) }));
          }
        }
      }
    }
  }

  /** The hot countries: camels at rest, elephants and monkeys at the edge of the woods, parrots that rise in a cloud of colours. */
  private settleHot(country: 'desert' | 'jungle', k: number, add: (kind: SpeciesName, i: number, side: number, u: number, tame: boolean) => void) {
    const { road } = this.world.terrain;
    const first = k * STRETCH;
    const rng = mulberry32(hashInts(this.world.seed, 811, k));
    const spot = () => first + 8 + Math.floor(rng() * (STRETCH - 16));
    for (const side of [1, -1]) {
      const [roll, i] = [rng(), spot()];
      if (country === 'desert') {
        if (roll < 0.2) for (let n = 3 + Math.floor(rng() * 4); n > 0; n--) add('camel', i + Math.floor(rng() * 9), side, 13 + rng() * 16, true);
        else if (roll < 0.42) add('hare', i, side, 5 + rng() * 9, false);
        continue;
      }
      if (roll < 0.13) for (let n = 2 + Math.floor(rng() * 2); n > 0; n--) add('elephant', i + n * 3, side, 7.5 + rng() * 4, true);
      else if (roll < 0.45) for (let n = 2 + Math.floor(rng() * 4); n > 0; n--) add('monkey', i + Math.floor(rng() * 5), side, 3.1 + rng() * 3, false);
      if (rng() > 0.42) continue;
      const at = spot();
      const hue = Math.floor(rng() * PARROTS.length);
      for (let n = 6 + Math.floor(rng() * 8); n > 0; n--) {
        const place = this.place(at, side * (road.halfWidth[at] + 6 + rng() * 6));
        // They sit in the bushes, not on the ground.
        if (place.ok) this.birds.list.push({ x: place.x + rng() * 4, z: place.z + rng() * 4, y: 1.2 + rng() * 2.4, vx: 0, vy: 0, vz: 0, up: 0, stretch: k, hue });
      }
    }
  }

  /** The frozen sea: a bear alone or a mother with her cubs, seals around their hole, gulls where there is something to find. */
  private settleSea(k: number) {
    const { road, sea } = this.world.terrain;
    const first = k * STRETCH;
    const rng = mulberry32(hashInts(this.world.seed, 815, k));
    const hole = sea.holeOn(k, STRETCH);
    if (hole) {
      const own = mulberry32(hashInts(this.world.seed, 817, k));
      const h = road.heading[hole.i];
      for (let n = 1 + Math.floor(own() * 4), i = 0; i < n; i++) {
        const [a, r, size] = [own() * 6.28, 2 + own() * 2.6, lerp(0.85, 1.25, own())];
        const [x, z] = [hole.x + Math.sin(a) * r, hole.z + Math.cos(a) * r];
        this.animals.list.push({ kind: 'seal', x, z, y: this.world.height(x, z), heading: own() * 6.28, out: h + (hole.side * Math.PI) / 2, fear: 0, gait: own() * 6, pace: 0, size, mood: own() * 10, stretch: k, tame: false, hole });
      }
    }
    const wreck = sea.wreckAt((first + STRETCH / 2) * 2);
    const near = wreck !== null && Math.floor(wreck.s / 2 / STRETCH) === k;
    if (near || (sea.inhabited(first * 2 + 64, 0) && rng() < 0.6)) {
      const spot = near ? { x: wreck.x + (road.at(road.x, wreck.s) - wreck.x) * 0.4, z: wreck.z + (road.at(road.z, wreck.s) - wreck.z) * 0.4, ok: true } : this.place(first + 20, road.halfWidth[first + 20] + 9);
      for (let n = 0; n < 9 && spot.ok; n++) this.birds.list.push({ x: spot.x + rng() * 6 - 3, z: spot.z + rng() * 6 - 3, y: 0, vx: 0, vy: 0, vz: 0, up: 0, stretch: k, hue: GULL });
    }
    // Bears keep away from people, and from each other's dinner.
    if (hole || near || sea.inhabited(first * 2 + 64, 130)) return;
    const [roll, side, at, out] = [rng(), rng() < 0.5 ? 1 : -1, first + 8 + Math.floor(rng() * (STRETCH - 16)), 9 + rng() * 14];
    // One meeting in a kilometre: it has to stay something to look out for.
    if (roll > 0.13) return;
    const cubs = roll < 0.06 ? 1 + Math.floor(rng() * 2) : 0;
    const turn = rng() * 6.28;
    for (let n = 0; n <= cubs; n++) {
      const i = at + n * 2;
      const place = this.place(i, side * (road.halfWidth[i] + out + n * 1.3));
      if (!place.ok) continue;
      this.animals.list.push({ kind: 'bear', x: place.x, z: place.z, y: this.world.height(place.x, place.z), heading: turn + n * 0.4, out: road.heading[i] + (side * Math.PI) / 2, fear: 0, gait: rng() * 6, pace: 0, size: n ? lerp(0.42, 0.52, rng()) : lerp(1, 1.18, rng()), mood: rng() * 10, stretch: k, tame: false });
    }
  }

  /** An empty town belongs to pigeons, crows and whoever comes out of the woods to graze between the houses. */
  private settleTown(k: number, add: (kind: SpeciesName, i: number, side: number, u: number, tame: boolean) => void) {
    const { terrain } = this.world;
    const { road } = terrain;
    const green = terrain.lands.look((k + 0.5) * STRETCH * 2).city === 'green';
    const first = k * STRETCH;
    const rng = mulberry32(hashInts(this.world.seed, 819, k));
    const spot = () => first + 8 + Math.floor(rng() * (STRETCH - 16));
    for (const side of [1, -1]) {
      const [flock, i, u] = [rng(), spot(), 3.4 + rng() * 3];
      if (flock < (green ? 0.42 : 0.3)) {
        const place = this.place(i, side * (road.halfWidth[i] + u), 1.5);
        const hue = rng() < (green ? 0.8 : 0.35) ? PIGEON : undefined;
        for (let n = 5 + Math.floor(rng() * 8); n > 0 && place.ok; n--) this.birds.list.push({ x: place.x + rng() * 3 - 1.5, z: place.z + rng() * 3 - 1.5, y: 0, vx: 0, vy: 0, vz: 0, up: 0, stretch: k, hue });
      }
      const [roll, at] = [rng(), spot()];
      if (green && roll < 0.2) for (let n = 1 + Math.floor(rng() * 3); n > 0; n--) add('deer', at + n * 2, side, 4 + rng() * 4, false);
      else if (roll < 0.32) add('fox', at, side, 3.5 + rng() * 4, false);
    }
  }

  /** Goats stand on the first ledge of a canyon and look down at the road. */
  private settleLedges(k: number) {
    const { road, canyon } = this.world.terrain;
    const first = k * STRETCH;
    const rng = mulberry32(hashInts(this.world.seed, 813, k));
    for (const side of [1, -1]) {
      const [roll, at] = [rng(), first + 6 + Math.floor(rng() * (STRETCH - 18))];
      if (roll > 0.42) continue;
      for (let n = 1 + Math.floor(rng() * 4); n > 0; n--) {
        const i = at + Math.floor(rng() * 9);
        const [size, mood, turn] = [lerp(0.9, 1.15, rng()), rng() * 10, rng() * 1.6 - 0.8];
        const h = road.heading[i];
        const y = (u: number) => this.world.height(road.x[i] + Math.cos(h) * side * u, road.z[i] - Math.sin(h) * side * u);
        for (let u = 21; u < 40; u++) {
          const here = y(u);
          if (here - road.y[i] < 12 || Math.abs(y(u + 1) - here) > 0.5 || Math.abs(y(u - 1) - here) > 0.7 || canyon.near(i * 2 - 30, i * 2 + 30).next().value) continue;
          this.animals.list.push({ kind: 'goat', x: road.x[i] + Math.cos(h) * side * u, z: road.z[i] - Math.sin(h) * side * u, y: here, heading: h - (side * Math.PI) / 2 + turn, out: h + (side * Math.PI) / 2, fear: 0, gait: mood, pace: 0, size, mood, stretch: k, tame: false });
          break;
        }
      }
    }
  }

  private settling(k: number): Settling {
    return { world: this.world, k, dark: this.dark, list: this.animals.list, place: (i, u, room) => this.place(i, u, room) };
  }

  /** Those who came later to the countries with names of their own, and to the villages. All of them throw their own dice. */
  private settleMore(k: number, middle: number, country: HotLand | null) {
    const { terrain } = this.world;
    const o = this.settling(k);
    if (country) settleHotLand(o, country);
    if (country === 'jungle' && k > 1) this.butterflies?.settle(k, o.place);
    this.fireflies?.settle(k);
    if (terrain.canyon.share(middle) === 1) settleHeights(o);
    if (terrain.sea.share(middle) === 1) settleIce(o);
    if (terrain.city.share(middle) === 1) settleStreets(o);
    settleYards(o);
    settleNewcomers(o);
  }

  /** Who lives along one stretch of road. The same stretch always gets the same company. */
  private populate(k: number) {
    const { terrain, climate, rally, seed } = this.world;
    const { road, land } = terrain;
    const first = k * STRETCH;
    road.ensureLength((first + STRETCH + 30) * 2);
    const rng = mulberry32(hashInts(seed, 801, k));
    const middle = (first + STRETCH / 2) * 2;
    // Where the sand, the ice or the walls of a canyon begin, the woods and their animals end.
    const home = terrain.lands.varied && terrain.lands.value(middle, HOT) < 0.2 && terrain.sea.share(middle) < 0.1 && terrain.canyon.share(middle) < 0.2 && terrain.city.share(middle) < 0.2;
    const wild = home ? wildLand(terrain.lands.at(middle)) : null;
    // No deer climbs the wall of a canyon, and no zebra stands between the huts.
    const cliffs = terrain.canyon.share(middle) > 0.2;
    const huts = terrain.lands.varied && terrain.lands.at(middle) === 'savanna' && (land.plot(k, 1) === 'village' || land.plot(k, -1) === 'village');
    const lost = (kind: SpeciesName) => (cliffs && (kind === 'deer' || kind === 'fox' || kind === 'hare')) || (huts && kind !== 'cow');
    const add = (kind: SpeciesName, i: number, side: number, u: number, tame: boolean) => {
      const at = this.place(i, side * (road.halfWidth[i] + u));
      if (!at.ok) return;
      const animal: Animal = {
        kind,
        x: at.x,
        z: at.z,
        y: this.world.height(at.x, at.z),
        heading: rng() * 6.28,
        out: road.heading[i] + (side * Math.PI) / 2,
        fear: 0,
        gait: rng() * 6,
        pace: 0,
        size: lerp(0.9, 1.12, rng()) * (tame && rng() < 0.2 ? 0.7 : 1),
        mood: rng() * 10,
        stretch: k,
        tame,
      };
      // The dice have been thrown for everybody, so that all the others stay where they are.
      if (!lost(kind) && (!wild || stays(kind, wild))) this.animals.list.push(animal);
    };
    const country = terrain.lands.hotAt((first + STRETCH / 2) * 2);
    const sea = terrain.sea.share((first + STRETCH / 2) * 2);
    const strange = terrain.lands.value((first + STRETCH / 2) * 2, HOT) > 0.5 || sea > 0.3 || terrain.city.share((first + STRETCH / 2) * 2) === 1;
    if (sea === 1) this.settleSea(k);
    const town = terrain.city.share((first + STRETCH / 2) * 2);
    if (town === 1) this.settleTown(k, add);
    if (country === 'savanna') this.settleSavanna(k, add);
    else if (country && k > 1) this.settleHot(country, k, add);
    if (terrain.canyon.share((first + STRETCH / 2) * 2) === 1) this.settleLedges(k);
    if (wild) settleWild(this.settling(k), wild);
    if (terrain.lands.varied) this.settleMore(k, middle, country);
    for (const side of [1, -1]) {
      const plot = land.plot(k, side);
      if (plot === 'pasture') {
        const kind: SpeciesName = rng() < 0.55 ? 'cow' : 'sheep';
        const n = 4 + Math.floor(rng() * 5);
        for (let a = 0; a < n; a++) add(kind, first + 6 + Math.floor(rng() * (STRETCH - 12)), side, 10 + rng() * 22, true);
      }
      if ((plot === 'wheat' || plot === 'hay' || plot === 'meadow') && rng() < 0.45) {
        const i = first + 10 + Math.floor(rng() * (STRETCH - 20));
        const n = 7 + Math.floor(rng() * 9);
        for (let b = 0; b < n; b++) {
          const at = this.place(i, side * (road.halfWidth[i] + 7 + rng() * 9));
          if (at.ok) this.birds.list.push({ x: at.x + rng() * 5, z: at.z + rng() * 5, y: 0, vx: 0, vy: 0, vz: 0, up: 0, stretch: k });
        }
      }
      // Deer and foxes stay out of the hot countries.
      if ((plot === 'wild' || plot === 'meadow') && k > 1 && !strange && rng() < 0.34) {
        const roll = rng();
        const kind: SpeciesName = roll < 0.45 ? 'deer' : roll < 0.68 ? 'fox' : 'hare';
        const n = kind === 'fox' ? 1 : 1 + Math.floor(rng() * 3);
        const i = first + 8 + Math.floor(rng() * (STRETCH - 16));
        for (let a = 0; a < n; a++) add(kind, i + a * 2, side, 5 + rng() * 8, false);
      }
    }
    for (const b of this.birds.list) if (b.stretch === k) b.y += this.world.height(b.x, b.z);

    const spots: { index: number; side: number; people: number; close?: boolean }[] = [];
    const spot = crowdSpot(terrain, k, rally);
    if (spot) spots.push(spot);
    for (const s of this.gates) {
      const i = Math.round(s / 2);
      if (i >= first && i < first + STRETCH) spots.push({ index: i, side: 1, people: 26 }, { index: i, side: -1, people: 26 });
    }
    const cold = climate.winter(first * 2) > 0.5;
    if (festive(terrain, k >> 1)) {
      // On a holiday the whole village stands along the road.
      for (const side of [1, -1]) if (land.plot(k, side) === 'village') for (const at of [16, 48]) spots.push({ index: first + at, side, people: sea > 0 ? 4 : 11, close: true });
    }
    for (const { index, side, people, close } of spots) {
      for (let n = 0; n < people; n++) {
        const i = clamp(index + Math.round((rng() - 0.5) * 17), 0, road.x.length - 1);
        const at = close ? this.place(i, side * (road.halfWidth[i] + 2 + rng() * 2.4), 1.4) : this.place(i, side * (road.halfWidth[i] + 6 + rng() * 3.4));
        if (!at.ok) continue;
        this.crowd.list.push({
          x: at.x,
          z: at.z,
          y: 0,
          homeX: at.x,
          homeZ: at.z,
          heading: road.heading[i] - (side * Math.PI) / 2 + (rng() - 0.5) * 0.7,
          phase: rng() * 6.28,
          flag: rng() < 0.2,
          shirt: new Color(SHIRTS[Math.floor(rng() * SHIRTS.length)]).multiplyScalar(cold ? 0.8 : 1),
          size: rng() < 0.15 ? 0.7 : lerp(0.92, 1.08, rng()),
          stretch: k,
        });
      }
    }
  }

  get stats() {
    return { animals: this.animals.list.length, people: this.crowd.list.length, birds: this.birds.list.length };
  }

  /** For the console: the next stretch of road, from this one on, where somebody of this kind lives; -1 when there is none for a long way. */
  find(kind: SpeciesName, from: number, dark: number, doing?: Doing): number {
    const lists: { length: number; splice(from: number): unknown }[] = [this.animals.list, this.birds.list, this.crowd.list, this.fireflies?.list ?? [], this.fireflies?.swarms ?? []];
    const [before, was] = [lists.map((l) => l.length), this.dark];
    this.dark = dark;
    let k = from;
    for (; k < from + 700; k++) {
      this.populate(k);
      const met = this.animals.list.slice(before[0]).some((a) => a.kind === kind && does(a, doing));
      lists.forEach((l, i) => l.splice(before[i]));
      if (met) break;
    }
    this.dark = was;
    return k < from + 700 ? k : -1;
  }

  /** For tests and debugging: who is around. */
  get cast(): readonly Animal[] {
    return this.animals.list;
  }

  dispose() {
    for (const t of [this.animals, this.birds, this.crowd, this.sails, this.smoke, this.butterflies, this.bats, this.traffic, this.railway, this.balloons, this.fireworks, this.living, this.tornado, this.lowPlane, this.fireflies]) t?.dispose();
    this.root.removeFromParent();
  }
}
