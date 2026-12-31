import { Vector3 } from 'three';
import { lerp } from '../core/rng';
import type { Company } from '../modes/company';
import type { Life } from '../render/life';
import type { SpeciesName } from '../render/life/species';
import type { Mood } from '../render/mood';
import type { Weather } from '../world/climate';
import type { FindKind } from '../world/deeds';
import { STRETCH, TILE } from '../world/props';
import { ROAD_STEP } from '../world/road';
import { newSample } from '../world/terrain';
import { settlementAt } from '../world/settlement';
import type { World } from '../world/world';

/** Something worth a page in the album, and how to take its picture. */
export interface Sight {
  id: string;
  target: Vector3;
  /** Metres between the camera and the thing; 0 = taken from beside the car, looking up at the sky. */
  distance: number;
  /** Opening of the lens, degrees; smaller = closer. */
  lens?: number;
  /** Where the camera stands, when that is not on the way from the car. */
  from?: Vector3 | null;
}

const ROOM: Record<FindKind, number> = { oldBus: 12, stones: 15, beacon: 20, biplane: 14, treeHouse: 17, piano: 7.5, giant: 13, door: 7, oldTrain: 13, chair: 16,
  legHut: 14, circles: 24, floater: 24, meteor: 15, goldCart: 12, whale: 21, temple: 16, paintings: 10.5, submarine: 16, sodaMachine: 6.2, termiteCastle: 12.5, phoneBox: 7.5, chess: 14, robot: 9, driveIn: 19, carousel: 13,
  satellite: 9, clock: 14, scarecrow: 9, dragonEgg: 8, sword: 11, shipBottle: 12, bathtub: 11, television: 10,
};
/** Heights to aim at. */
const MIDDLE: Partial<Record<FindKind, number>> = { beacon: 5.4, treeHouse: 5, chair: 3.6, piano: 1.2, door: 1.5,
  legHut: 3, circles: 0, floater: 4.5, meteor: 1.2, goldCart: 1.8, whale: 2, temple: 4.2, paintings: 2.5, submarine: 3, sodaMachine: 1.8, termiteCastle: 3.2, phoneBox: 2.1, driveIn: 3.6, carousel: 2.6, clock: 4.2, chess: 1, robot: 2, satellite: 1, dragonEgg: 1.5, sword: 2.4, bathtub: 1.2, television: 1.25,
};

/** Prides of villages that are not photographed like the others: height to aim at, metres to the lens. */
const TALL: Record<string, [aim: number, room: number]> = { accordion: [2.8, 14], bigLamp: [4.8, 18], birdTower: [5.8, 20], dumpling: [4.6, 17], pike: [5.6, 20] };

/** How an animal is photographed: its page, metres between it and the lens, height to aim at, how near it has to be, the opening of the lens, and how high above it the lens is: over reeds and fences one has to look down. */
type Shot = [page: string, distance: number, aim: number, near: number, lens?: number, above?: number];
export const SHOTS: Partial<Record<SpeciesName, Shot>> = {
  boar: ['boar', 5.2, 0.5, 34], hedgehog: ['hedgehog', 1.7, 0.2, 17, 40], squirrel: ['squirrel', 2.1, 0.15, 24, 38], badger: ['badger', 3, 0.35, 30], stork: ['stork', 4.6, 0.5, 38], deer: ['deer', 6.5, 1.1, 40], fox: ['fox', 3.2, 0.4, 32], hare: ['hare', 2.2, 0.3, 24],
  saiga: ['saiga', 6, 0.6, 46], marmot: ['marmot', 2.8, 0.35, 34, 40], bustard: ['bustard', 4, 0.7, 40], horse: ['horse', 8.5, 1.1, 44],
  swan: ['swan', 5, 0.55, 70], duck: ['duck', 3, 0.25, 60], drake: ['duck', 3, 0.25, 60], goose: ['wildGoose', 3.4, 0.4, 40], heron: ['heron', 4, 0.75, 60, 46, 1.6], beaver: ['beaver', 3.6, 0.35, 60],
  moose: ['moose', 7, 1.4, 46], moosecow: ['moose', 7, 1.3, 46], brownbear: ['brownbear', 5.6, 0.7, 42], wolf: ['wolf', 4.6, 0.6, 44], lynx: ['lynx', 3.4, 0.45, 36], grouse: ['grouse', 2.6, 0.45, 28],
  bison: ['bison', 7.5, 1, 46], coyote: ['coyote', 3.6, 0.45, 40], lizard: ['lizard', 1.7, 0.15, 20, 40],
  camel: ['camel', 9, 1.4, 44], meerkat: ['meerkat', 2.4, 0.35, 28, 40], fennec: ['fennec', 2.4, 0.3, 28], monitor: ['monitor', 3.2, 0.25, 28],
  tiger: ['tiger', 4.6, 0.5, 40], crocodile: ['crocodile', 5, 0.3, 74, 46, 3.4], elephant: ['elephant', 11, 1.8, 46], monkey: ['monkey', 3, 0.5, 26],
  ostrich: ['ostrich', 7.5, 1.3, 46], hippo: ['hippo', 7.5, 1.35, 96, 46, 3], rhino: ['rhino', 7.5, 0.9, 46], warthog: ['warthog', 4.6, 0.45, 38], flamingo: ['flamingo', 6, 0.8, 90, 46, 2.2], zebra: ['zebra', 6.5, 1.1, 46], antelope: ['antelope', 5.5, 0.9, 44],
  goat: ['goat', 5, 0.8, 64], snowleopard: ['snowleopard', 4.6, 0.5, 66], puma: ['puma', 4.6, 0.5, 66],
  eagle: ['eagle', 3.4, 0.45, 40, 38], roadrunner: ['roadrunner', 2.4, 0.32, 30, 30], armadillo: ['armadillo', 2.1, 0.17, 24, 32], raccoon: ['raccoon', 2.1, 0.7, 30, 36], jerboa: ['jerboa', 1.2, 0.16, 30, 30],
  walrus: ['walrus', 8, 0.8, 46], seal: ['seal', 3.8, 0.35, 34], arcticfox: ['arcticfox', 2.8, 0.3, 32], snowowl: ['snowowl', 2.2, 0.42, 28, 40], husky: ['husky', 3.8, 0.4, 42],
  hen: ['hen', 2.6, 0.25, 26], rooster: ['hen', 2.6, 0.3, 26], whitegoose: ['whiteGoose', 3.4, 0.4, 32], dog: ['dog', 3.6, 0.4, 36], cat: ['cat', 2.8, 0.25, 28], cow: ['cow', 6.5, 1, 40], sheep: ['sheep', 4.4, 0.6, 36],
};
/** In an empty town they are others than in a village. */
const IN_TOWN: Partial<Record<SpeciesName, string>> = { cat: 'cityCat', dog: 'cityDogs' };
/** Pages without a body of four legs: these are swarms. */
export const SWARMS = ['parrot', 'butterfly', 'bat'] as const;
/** After dark only those who live by night are worth a picture. */
const NOCTURNAL = ['wolf', 'hedgehog', 'badger', 'coyote', 'lynx', 'fennec', 'tiger', 'crocodile', 'hippo', 'cityCat', 'armadillo', 'raccoon', 'jerboa', 'bat'];
/** Long ones with long tails: from behind there is nothing to see. */
const SIDEWAYS: SpeciesName[] = ['roadrunner', 'jerboa'];
/** Seconds between two pictures of animals: there are many of them, and the shutter must not become a drum. */
const PAUSE = 40;

/** Looks around while one drives and notices what is not in the album yet. */
export class Scout {
  private readonly target = new Vector3();
  private readonly sight: Sight = { id: '', target: this.target, distance: 0 };
  private readonly stand = new Vector3();
  private wait = 0;
  private patience = 0;
  /** Seconds for which the sun has been eclipsed, or has had company. */
  private total = 0;
  private frosty = 0;
  /** Until the next picture of an animal; the first one may come soon. */
  private pause = 6;
  private pride: { stretch: number; kind: string; x: number; y: number; z: number } | null = null;

  constructor(
    private readonly world: World,
    private readonly life: Life,
    private readonly company: Company | null,
    private readonly known: ReadonlySet<string>,
  ) {}

  /** eye = where the car is, look = where the camera points. star = where in the sky one is falling. */
  update(dt: number, eye: Vector3, look: Vector3, s: number, mood: Mood, weather: Weather, star: Vector3 | null): Sight | null {
    this.wait -= dt;
    // A falling star does not wait for the next look.
    if (this.wait > 0 && !star) return null;
    this.wait = 0.15;
    this.pause -= 0.15;
    const { world, target } = this;
    const flat = Math.hypot(look.x, look.z) || 1;
    const [lx, lz] = [look.x / flat, look.z / flat];
    /** Is it in front of the camera, and how far? */
    const ahead = (x: number, z: number, wide: number) => {
      const d = Math.hypot(x - eye.x, z - eye.z);
      return ((x - eye.x) * lx + (z - eye.z) * lz) / Math.max(d, 0.1) > wide ? d : Infinity;
    };
    const found = (id: string, x: number, y: number, z: number, distance: number, lens?: number): Sight => {
      target.set(x, y, z);
      return Object.assign(this.sight, { id, distance, lens, from: null });
    };

    const { terrain } = world;
    for (const f of terrain.deeds?.findsBetween(s - 70, s + 70) ?? []) {
      if (this.known.has(f.kind) || Math.hypot(f.pad.x - eye.x, f.pad.z - eye.z) > f.pad.radius + 6.5) continue;
      const sight = found(f.kind, f.pad.x, f.pad.y + (MIDDLE[f.kind] ?? 1.8), f.pad.z, ROOM[f.kind]);
      // A pattern on the ground is seen only from above.
      if (f.kind === 'circles') {
        const [dx, dz] = [f.pad.gateX - f.pad.x, f.pad.gateZ - f.pad.z];
        const d = Math.hypot(dx, dz);
        sight.from = this.stand.set(f.pad.x + (dx / d) * 19, f.pad.y + 13, f.pad.z + (dz / d) * 19);
      }
      return sight;
    }
    const pride = this.nearestPride(s);
    if (pride && !this.known.has(pride.kind) && ahead(pride.x, pride.z, 0.72) < 40) {
      const [aim, room] = TALL[pride.kind] ?? [3.4, 17];
      return found(pride.kind, pride.x, pride.y + aim, pride.z, room);
    }

    // The ship in the ice is seen from afar, but the picture is taken from where one can see its holes.
    const wreck = terrain.sea.wreckAt(s);
    if (wreck) {
      const id = terrain.lands.look(wreck.s).sea === 'glass' ? 'icebreaker' : 'schooner';
      if (!this.known.has(id) && ahead(wreck.x, wreck.z, 0.6) < 52) return found(id, wreck.x, world.height(wreck.x, wreck.z) + 7, wreck.z, 38);
    }

    const mark = terrain.city.landmark(s);
    if (mark && !this.known.has(mark.kind) && ahead(mark.x, mark.z, 0.6) < 74) {
      const tall = mark.kind === 'ferris' ? 14 : 20;
      return found(mark.kind, mark.x, world.height(mark.x, mark.z) + tall, mark.z, mark.kind === 'ferris' ? 40 : 62, mark.kind === 'ferris' ? undefined : 58);
    }
    const lit = mood.dark > 0.55 && !this.known.has('lastLight') ? terrain.city.light(s) : null;
    if (lit && ahead(lit.x, lit.z, 0.55) < 46) return found('lastLight', lit.x, world.height(lit.house.x, lit.house.z) + lit.y, lit.z, 24, 34);

    const crossing = this.crossing(s);
    if (crossing) return crossing;

    const { company, life } = this;
    if (!this.known.has('bear')) for (const a of life.cast) if (a.kind === 'bear' && a.size > 0.8 && ahead(a.x, a.z, 0.75) < 40) return found('bear', a.x, a.y + 0.9, a.z, 9);
    if (!this.known.has('lions')) for (const a of life.cast) if (a.kind === 'lion' && ahead(a.x, a.z, 0.55) < 62) return found('lions', a.x, a.y + 0.1, a.z, 15, 27);
    if (!this.known.has('giraffes')) for (const a of life.cast) if (a.kind === 'giraffe' && a.size > 0.85 && ahead(a.x, a.z, 0.75) < 42) return found('giraffes', a.x, a.y + 3, a.z, 13);
    if (!this.known.has('baobab') && terrain.lands.hotAt(s) === 'savanna' && terrain.lands.look(s).savanna === 'baobab') {
      const [cx, cz] = [Math.floor(eye.x / TILE), Math.floor(eye.z / TILE)];
      for (const [ix, iz] of [[cx, cz], [cx - 1, cz], [cx + 1, cz], [cx, cz + 1]]) for (const p of world.tileProps(ix, iz)) if (p.kind === 'baobab' && p.scale > 1.05 && ahead(p.x, p.z, 0.72) < 40) return found('baobab', p.x, p.y + 5.6, p.z, 21);
    }
    if (this.pause <= 0) {
      const town = terrain.city.share(s) > 0.5;
      for (const a of life.cast) {
        const shot = SHOTS[a.kind];
        if (!shot || a.gone || a.size < 0.7) continue;
        const page = (town && IN_TOWN[a.kind]) || shot[0];
        if (this.known.has(page) || (mood.dark > 0.5 && !NOCTURNAL.includes(page))) continue;
        // Not on its way down a hole, not from behind a wing.
        if (a.habit && (a.habit.up > 0 || a.habit.sunk > 0 || a.habit.asleep)) continue;
        // What swims on a lake is seen from the side, and from further away.
        const d = ahead(a.x, a.z, shot[5] ? 0.6 : 0.74);
        // Marmots are only themselves while they stand; when it is too late for that, better a running one than none.
        if (a.kind === 'marmot' && a.habit!.rear < 0.6 && d > 15) continue;
        if (d > shot[3] || d < shot[1] + 1.5) continue;
        this.pause = PAUSE;
        // In grass it would be lost: better wait until it leaps over the road, unless it is very near.
        if (a.kind === 'jerboa' && d > 16 && !this.onRoad(a.x, a.z)) {
          this.pause = 0;
          continue;
        }
        const far = shot[1] * Math.max(0.8, a.size);
        const sight = found(page, a.x, a.y + shot[2] * a.size + (a.habit?.lift ?? 0), a.z, far, shot[4]);
        if (shot[5]) sight.from = this.stand.set(a.x + ((eye.x - a.x) / d) * shot[1], target.y + shot[5], a.z + ((eye.z - a.z) / d) * shot[1]);
        if (SIDEWAYS.includes(a.kind)) sight.from = this.beside(a, eye, far, a.kind === 'jerboa' ? 0.7 : 0.25);
        return sight;
      }
    }
    // Bats are met in the dark of a tunnel or of the night; in front of a tunnel by day too.
    if (this.pause <= 0 && !this.known.has('bat')) {
      const one = life.bat(eye.x, eye.z);
      if (one && ahead(one.x, one.z, 0.8) < 34) {
        this.pause = PAUSE;
        const sight = found('bat', one.x, one.y, one.z, 1.8, 44);
        if (one.from) sight.from = this.stand.copy(one.from);
        return sight;
      }
    }
    if (this.pause <= 0 && mood.dark < 0.5) for (const page of SWARMS) {
      if (page === 'bat' || this.known.has(page)) continue;
      const one = page === 'parrot' ? life.parrot(eye.x, eye.z) : life.butterfly(eye.x, eye.z);
      if (!one || ahead(one.x, one.z, 0.72) > (page === 'parrot' ? 34 : 13)) continue;
      this.pause = PAUSE;
      return found(page, one.x, one.y + 0.2, one.z, page === 'parrot' ? 3.2 : 1.9, 44);
    }
    if (company?.herd?.walking && !this.known.has('herd')) {
      const b = company.herd.beasts[Math.floor(company.herd.beasts.length / 2)];
      if (ahead(b.x, b.z, 0.8) < 34) return found('herd', b.x, world.height(b.x, b.z) + 1, b.z, 11);
    }
    const plane = life.lowPlane;
    if (plane?.flying && !this.known.has('lowPlane')) {
      const d = ahead(plane.at.x, plane.at.z, 0.75);
      if (d > 28 && d < 110) return found('lowPlane', plane.at.x, plane.at.y - 1, plane.at.z, 0, 30);
    }
    if (company && !this.known.has('convoy')) {
      const { road } = terrain;
      for (const v of company.vehicles) {
        if (!v.rear || v.v < 1) continue;
        const h = road.at(road.heading, v.s);
        const [x, z] = [road.at(road.x, v.s) + Math.cos(h) * v.u, road.at(road.z, v.s) - Math.sin(h) * v.u];
        const d = ahead(x, z, 0.8);
        if (d < 34 && d > 12) return found('convoy', x, world.height(x, z) + 1.8, z, 15);
      }
    }
    if (mood.dark > 0.65 && life.fireflies && !this.known.has('fireflies')) {
      // No pole and no trunk between the lens and the cloud.
      const one = life.fireflies.near(eye.x, eye.z, lx, lz, (c) => [1, 0.88, 0.76, 0.64, 0.52, 0.4, 0.28].every((k) => !world.crowded(lerp(c.x, c.fromX, k), lerp(c.z, c.fromZ, k), k === 1 ? 1.6 : 0.5)));
      if (one) {
        const sight = found('fireflies', one.x, one.y, one.z, 8.5, 50);
        sight.from = this.stand.set(one.fromX, one.y, one.fromZ);
        return sight;
      }
    }
    const { train } = company ?? {};
    if (train?.running && !this.known.has('train') && train.nose > 12 && train.nose < train.rail.length) {
      const m = train.nose - 8;
      const [x, z] = [train.rail.at(train.rail.x, m), train.rail.at(train.rail.z, m)];
      if (ahead(x, z, 0.6) < 75) return found('train', x, train.rail.at(train.rail.y, m) + 2.4, z, 22);
    }
    const { nearest } = life.balloons ?? {};
    if (nearest && !this.known.has('balloons') && ahead(nearest.x, nearest.z, 0.85) < 240) return found('balloons', nearest.x, nearest.y - 12, nearest.z, 0, 40);
    const { latest } = life.fireworks ?? {};
    if (latest && !this.known.has('fireworks') && latest.age > 0.45 && latest.age < 1 && ahead(latest.x, latest.z, 0.75) < 190) return found('fireworks', latest.x, latest.y - 14, latest.z, 0, 48);

    // The sky: only when it is there for a while and in front.
    const away = (id: string, x: number, z: number, up: number) => found(id, eye.x + x * 200, eye.y + up * 200, eye.z + z * 200, 0);
    const twister = life.tornado?.nearest;
    if (twister && !this.known.has('tornado') && mood.dark < 0.5 && ahead(twister.x, twister.z, 0.2) < 860) return found('tornado', twister.x, twister.y, twister.z, 0, 34);
    // Eclipse and mock suns need no look ahead: the camera turns up to the sun itself.
    this.total = mood.eclipse > 0.995 ? this.total + 0.15 : 0;
    this.frosty = mood.halo > 0.9 ? this.frosty + 0.15 : 0;
    const sky = (id: string, sun: Vector3, lens: number) => found(id, eye.x + sun.x * 200, eye.y + sun.y * 200 - 8, eye.z + sun.z * 200, 0, lens);
    if (this.total > 2 && !this.known.has('eclipse')) return sky('eclipse', mood.skySun, 46);
    if (this.frosty > 1.5 && !this.known.has('threeSuns')) return sky('threeSuns', mood.sunDir, 50);
    if (mood.rainbow > 0.55 && !this.known.has('rainbow')) {
      const side = mood.sunDir.x > 0 ? -0.6 : 0.6;
      if (side * lx + 0.8 * lz > 0.8) return away('rainbow', side, 0.8, 0.22);
    }
    if (star && mood.meteors > 0.5 && star.x * lx + star.z * lz > 0.5 && !this.known.has('meteors')) return away('meteors', star.x, star.z, Math.min(0.32, star.y));
    this.patience = mood.aurora > 0.55 || weather.dust > 0.85 ? this.patience + 0.15 : 0;
    if (this.patience > 1.2) {
      if (mood.aurora > 0.55 && !this.known.has('aurora')) return away('aurora', lx, lz, 0.3);
      if (weather.dust > 0.85 && !this.known.has('dust')) return away('dust', lx, lz, 0.05);
    }
    return null;
  }

  private readonly road = newSample();
  private onRoad(x: number, z: number): boolean {
    const g = this.world.locate(x, z, this.road);
    return g.d < g.halfWidth + 0.5;
  }

  /** A side view: across from where it is heading, on the side of the car if nothing stands there. null = as usual. */
  private beside(a: { x: number; z: number; heading: number }, eye: Vector3, far: number, above: number): Vector3 | null {
    const [sin, cos] = [Math.sin(a.heading), Math.cos(a.heading)];
    const near = (eye.x - a.x) * cos - (eye.z - a.z) * sin >= 0 ? 1 : -1;
    for (const side of [near, -near]) {
      // A little towards its head, to see the face.
      const [x, z] = [a.x + (cos * side + sin * 0.35) * far, a.z + (-sin * side + cos * 0.35) * far];
      if (!this.world.crowded(x, z, 0.5)) return this.stand.set(x, this.target.y + above, z);
    }
    return null;
  }

  /** Bridges and waterfalls are photographed from the best place there is, with the car in the picture. */
  private crossing(s: number): Sight | null {
    const { crossings, road } = this.world.terrain;
    if (!crossings) return null;
    /** Metres along the road, to the left of it, and above it. */
    const point = (out: Vector3, at: number, u: number, up: number) => {
      const h = road.at(road.heading, at);
      return out.set(road.at(road.x, at) + Math.cos(h) * u, road.at(road.y, at) + up, road.at(road.z, at) - Math.sin(h) * u);
    };
    const found = (id: string, lens: number): Sight => Object.assign(this.sight, { id, distance: 1, lens, from: this.stand });
    const b = crossings.bridgeAt(s);
    if (b && s > lerp(b.from, b.to, 0.3) && s < lerp(b.from, b.to, 0.7)) {
      const id = b.look === 'rope' ? 'ropeBridge' : 'steelBridge';
      if (this.known.has(id)) return null;
      // From the air over the gorge, where no tree is in the way.
      const long = b.to - b.from;
      point(this.stand, b.from + long * 0.1, 0.36 * long + 6, 7);
      point(this.target, b.from + long * 0.58, 0, -1);
      return found(id, 62);
    }
    if (!this.known.has('ledge') && crossings.roof(s) > 0.95) {
      for (const l of crossings.ledgesBetween(s, s)) {
        point(this.stand, l.from - 12, -l.side * 30, 7);
        point(this.target, l.from + 27, -l.side * 2, 6.5);
        return found('ledge', 58);
      }
    }
    if (!this.known.has('veil')) {
      for (const v of crossings.veilsBetween(s, s + 26)) {
        if (s < v.s - 26 || s > v.s - 14) continue;
        point(this.stand, v.s - 40, 1.6, 3.4);
        point(this.target, v.s - 5, 0, 8.6);
        return found('veil', 54);
      }
    }
    return null;
  }

  private nearestPride(s: number) {
    const { world } = this;
    const { terrain } = world;
    const stretch = Math.floor((s + 20) / ROAD_STEP / STRETCH);
    if (terrain.land.plot(stretch, 1) !== 'village' && terrain.land.plot(stretch, -1) !== 'village') return null;
    if (this.pride?.stretch === stretch) return this.pride.kind ? this.pride : null;
    const { pride } = settlementAt(terrain, stretch, STRETCH);
    const p = world.stretchProps(stretch).find((q) => q.kind === pride.kind);
    this.pride = { stretch, kind: p ? p.kind : '', x: p?.x ?? 0, y: p?.y ?? 0, z: p?.z ?? 0 };
    return p ? this.pride : null;
  }
}
