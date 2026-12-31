import { hashInts, lerp, mulberry32, smoothstep, type Rng } from '../core/rng';
import { Course, RAIL_CLEAR, between, layRail, inSight, padShape, pathDistance, railShape, type Pad, type Rail } from './earthworks';
import type { Canyon } from './canyon';
import type { Crossings } from './crossings';
import type { City } from './city';
import { RARE } from './climate';
import { PLOT_LENGTH, type Land } from './land';
import { FINDS, FIND_GAP, NATIVE, PAD, PAD_USUAL, PATH_CLEAR, TILT, MOWN, type FindKind } from './finds';
import { COLD, LANDS, landMix, type LandName, type Lands } from './lands';
import { ROAD_STEP, type Road } from './road';
import { SEA_LEVEL, type Sea } from './sea';
import { STRETCH } from './props';

export { FINDS, type FindKind };

/** Things to do and to meet along a free drive. Nothing is lost by passing them. */
export type DeedKind = 'drift' | 'radar' | 'jump' | 'traffic' | 'herd' | 'train' | 'tree' | 'wash' | 'dust';

export interface Deed {
  id: number;
  kind: DeedKind;
  /**
   * Metres along the road: a slide counts between them, a radar stands at `from`, a jump leaves the ground there,
   * slow cars drive from one to the other, a herd crosses and a tree lies in the middle.
   */
  from: number;
  to: number;
  /** Which side it comes from or lies on: 1 = left, -1 = right. */
  side: number;
  rail?: Rail;
}

export interface Find {
  id: number;
  kind: FindKind;
  s: number;
  side: number;
  pad: Pad;
}

/** One round of events; what is listed twice comes twice as often. */
const ROUND: DeedKind[] = ['drift', 'radar', 'jump', 'traffic', 'herd', 'tree', 'drift', 'train', 'wash', 'jump', 'traffic', 'dust'];
/** These go into the album, so only every RARE-th of them takes place. Where another one would have been the road is just a road. */
const SCARCE: DeedKind[] = ['herd', 'train', 'dust'];
/** These need solid ground. */
const ASHORE: DeedKind[] = ['traffic', 'herd', 'train', 'tree', 'wash'];
/** And these need people, or a road without houses. */
const OUTSIDE: DeedKind[] = ['traffic', 'herd', 'train', 'wash'];
const BUILT = landMix({ city: 1 });
/** The old general finds, whose order in every road stays as it was, and those that came after them. */
const OLD = FINDS.slice(0, 10);
const LATER_FINDS = FINDS.slice(10).filter((k) => !NATIVE[k]);
/** A find of a country is left out while it was met among so many of the last ones. */
const FRESH = 12;
/** Countries where nothing but their own find fits: walls, ice and houses. */
const CRAMPED = landMix({ canyon: 1, sea: 1, city: 1 });
const HOMES = Object.fromEntries(Object.entries(NATIVE).map(([kind, land]) => [land, kind])) as Partial<Record<LandName, FindKind>>;
const ONLY = Object.fromEntries(LANDS.map((land) => [land, landMix({ [land]: 1 })])) as Record<LandName, ReturnType<typeof landMix>>;
/** Lengths of a stretch for slides, in steps of a hundred metres: the number stands on its arch. */
const SLIDE: [number, number] = [400, 1000];
/** Metres without a bend that a slide can be carried over. */
const CALM = 170;
/** Length and height of a jump's earth ramp, and how quickly it falls behind the lip. */
const RAMP = 12;
const LIP = 1.05;
const DROP = 2.6;
const DUSTY = landMix({ steppe: 1, red: 1, desert: 1 });
/** It never rains there, so no flood takes the road away. */
const RAINLESS = landMix({ desert: 1 });
/** Length of the drive beside a railway, the longest that fits. */
const RACES = [600, 480, 380];
/** Events are looked up by pieces of road of this length. */
const CELL = 32;

interface Cell {
  lip?: number;
  rail?: Rail;
  pad?: Pad;
  wash?: Deed;
}

/** Decides where they are. The ground asks it about ramps, railways and washed-out places. */
export class DeedPlan {
  readonly list: Deed[] = [];
  readonly finds: Find[] = [];
  private readonly rng: Rng;
  private readonly findRng: Rng;
  private readonly cells = new Map<number, Cell>();
  /** The general finds in the order of this road, and how many of them have been placed. */
  private readonly findOrder: FindKind[];
  private general = 0;
  /** Everything before this is decided. */
  private upTo = 520;
  /** From here on the next find is looked for. */
  private findFrom: number;
  /** How many of the scarce kinds would have taken place so far. */
  private readonly met = new Map<DeedKind, number>();
  private bag: DeedKind[] = [];
  private last: DeedKind | null = null;
  /** Planning asks for the height of the ground, and the ground asks the plan: the second question must not start it again. */
  private busy = false;
  /** The next event, being looked for. */
  private task: Generator<void, void> | null = null;

  constructor(
    private readonly seed: number,
    private readonly road: Road,
    private readonly land: Land,
    private readonly lands: Lands,
    private readonly canyon: Canyon,
    private readonly crossings: Crossings | null,
    private readonly sea: Sea,
    private readonly city: City,
    /** Height of the land before anything is built on it. */
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.rng = mulberry32(hashInts(seed, 1401));
    this.findRng = mulberry32(hashInts(seed, 1402));
    this.findOrder = shuffle([...OLD], this.findRng);
    // The newer ones are slipped in between by dice of their own.
    const slip = mulberry32(hashInts(seed, 1405));
    for (const kind of LATER_FINDS) this.findOrder.splice(Math.floor(slip() * (this.findOrder.length + 1)), 0, kind);
    // The first one comes sooner than the others, so that a new player learns that they exist.
    this.findFrom = lerp(1500, 6000, this.findRng());
  }

  /** Makes sure that everything up to s is decided. */
  ensure(s: number) {
    if (this.busy) return;
    this.busy = true;
    while (this.upTo < s) this.finish();
    while (this.findFrom < s) this.nextFind();
    this.busy = false;
  }

  /** The same far ahead of time and in small steps, a millisecond per frame, so that nobody has to wait for ensure(). */
  prepare(s: number, milliseconds = 0.8) {
    if (this.busy || (this.upTo >= s + 1700 && this.findFrom >= s)) return;
    this.busy = true;
    const end = performance.now() + milliseconds;
    if (this.upTo < s + 1700) {
      this.task ??= this.next();
      do if (this.task.next().done) this.task = null;
      while (this.task && performance.now() < end);
    } else this.nextFind();
    this.busy = false;
  }

  private finish() {
    this.task ??= this.next();
    while (!this.task.next().done);
    this.task = null;
  }

  /** What begins between two places on the road. */
  between(a: number, b: number): Deed[] {
    this.ensure(b);
    return this.list.filter((d) => d.to >= a && d.from <= b);
  }

  findsBetween(a: number, b: number): Find[] {
    this.ensure(b);
    return this.finds.filter((f) => f.s >= a && f.s <= b);
  }

  /** The first one of a kind that is not behind and not further than `reach`. */
  nearest(kind: DeedKind, s: number, reach: number): Deed | null {
    this.ensure(s + reach);
    for (let i = this.list.length - 1, best: Deed | null = null; i >= -1; i--) {
      const d = this.list[i];
      if (!d || d.to < s - 10) return best;
      if (d.kind === kind && d.from < s + reach) best = d;
    }
    return null;
  }

  private cell(s: number): Cell {
    const k = Math.floor(s / CELL);
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = {}));
    return c;
  }

  private mark(from: number, to: number, what: Cell) {
    for (let s = Math.floor(from / CELL) * CELL; s <= to; s += CELL) Object.assign(this.cell(s), what);
  }

  private *next(): Generator<void, void> {
    const { rng, road } = this;
    const from = this.upTo + lerp(330, 760, rng());
    road.ensureLength(from + 2200);
    if (!this.bag.length) this.bag = shuffle([...ROUND], rng);
    const side = rng() < 0.5 ? 1 : -1;
    // The first in the bag that fits here and is not a repetition; the others wait for a better place.
    for (const kind of this.bag) {
      if (kind === this.last) continue;
      const place = yield* this.find(kind, from, side);
      if (!place) continue;
      this.bag.splice(this.bag.indexOf(kind), 1);
      this.upTo = place.to;
      if (this.spared(kind)) return;
      const deed: Deed = { id: this.list.length, kind, side, ...place };
      this.list.push(deed);
      if (kind === 'jump') this.mark(deed.from - RAMP, deed.from + DROP, { lip: deed.from });
      if (kind === 'wash') this.mark(deed.from - 8, deed.to + 8, { wash: deed });
      if (deed.rail) this.mark(deed.from - 80, deed.to + 80, { rail: deed.rail });
      this.last = kind;
      return;
    }
    // Nothing of the rest is possible in this country: a new round.
    this.bag = [];
    this.upTo = from + 200;
  }

  /** Is this one of the many that do not take place? The first one is not always equally far away. */
  private spared(kind: DeedKind): boolean {
    const i = SCARCE.indexOf(kind);
    if (i < 0) return false;
    const n = this.met.get(kind) ?? 0;
    this.met.set(kind, n + 1);
    return n % RARE !== hashInts(this.seed, 1403, i) % RARE;
  }

  /** Bend after bend, so that one slide runs into the next. As long as was drawn, or a little shorter where that does not fit. */
  private *slide(from: number): Generator<void, { from: number; to: number } | null> {
    const [least, most] = SLIDE;
    const drawn = least + Math.floor(mulberry32(hashInts(this.seed, 1404, Math.round(from)))() * ((most - least) / 100 + 1)) * 100;
    for (let long = drawn; long >= least; long -= 100) {
      yield;
      for (let s = from; s < from + 1000; s += 8) {
        // It begins with a bend.
        if (Math.abs(this.bend(s)) < 1 / 110 || Math.abs(this.bend(s - 12)) > 1 / 110) continue;
        if (this.winding(s, s + long - 40) && this.free(s - 18, s - 18 + long)) return { from: s - 18, to: s - 18 + long };
      }
    }
    return null;
  }

  private winding(a: number, b: number): boolean {
    let turn = 0;
    let calm = 0;
    for (let s = a; s < b; s += ROAD_STEP) {
      const k = Math.abs(this.bend(s));
      turn += k * ROAD_STEP;
      calm = k > 1 / 160 ? 0 : calm + ROAD_STEP;
      if (calm > CALM) return false;
    }
    return turn > (b - a) * 0.0045;
  }

  /** Cows, trees, trains and tractors have nothing to do on the frozen sea. */
  private ashore(a: number, b: number): boolean {
    return this.lands.value(a, COLD) === 0 && this.lands.value(b, COLD) === 0;
  }

  private *find(kind: DeedKind, from: number, side: number): Generator<void, Omit<Deed, 'id' | 'kind' | 'side'> | null> {
    if (ASHORE.includes(kind) && !this.ashore(from, from + 1400)) return null;
    if (OUTSIDE.includes(kind) && [0, 700, 1400].some((m) => this.lands.value(from + m, BUILT) > 0)) return null;
    if (kind === 'wash' && (this.lands.value(from, RAINLESS) > 0 || this.lands.value(from + 800, RAINLESS) > 0)) return null;
    if (kind === 'drift') return yield* this.slide(from);
    let course: Course | null = null;
    for (let s = from; s < from + 700; s += 8) {
      if ((s - from) % 80 === 0) yield;
      switch (kind) {
        case 'radar':
          if (this.straight(s - 100, s + 16, 1 / 200) && this.free(s - 20, s + 10)) return { from: s, to: s + 10 };
          break;
        case 'jump':
          if (this.straight(s - 30, s + 14, 1 / 150) && this.aligned(s) && this.free(s - 20, s + 90) && !this.road.jumps.some((j) => Math.abs(j.s - s - 15) < 52) && this.even(s)) return { from: s, to: s + 95 };
          break;
        case 'traffic':
          // Only the beginning and the lay-by at the end have to be free.
          if (this.free(s - 10, s + 60) && this.free(s + 590, s + 640) && this.straight(s + 596, s + 636, 1 / 90)) return { from: s, to: s + 630 };
          break;
        case 'herd':
          if (this.straight(s - 40, s + 24, 1 / 100) && this.free(s - 30, s + 30) && this.dry(s, 32)) return { from: s - 45, to: s + 25 };
          break;
        case 'tree':
          if (this.straight(s - 40, s + 14, 1 / 85) && this.free(s - 14, s + 14)) return { from: s - 10, to: s + 10 };
          break;
        case 'wash':
          if (this.straight(s - 10, s + 74, 1 / 70) && this.free(s - 10, s + 74)) return { from: s, to: s + 64 };
          break;
        case 'dust':
          if (this.lands.value(s, DUSTY) > 0.9 && this.lands.value(s + 480, DUSTY) > 0.9) return { from: s, to: s + 480 };
          break;
        case 'train': {
          if ((s - from) % 56) break;
          course ??= new Course(this.road, from, from + 700 + RACES[0]);
          for (const race of RACES) {
            if (!this.free(s - 40, s + race + 40)) continue;
            for (const hand of [side, -side]) {
              yield;
              const rail = layRail(course, s, s + race, hand, this.ground, (x, z) => this.away(x, z, s + race / 2));
              if (rail) return { from: s, to: s + race, rail };
            }
          }
          break;
        }
      }
    }
    return null;
  }

  private nextFind() {
    const { findRng: rng, road } = this;
    const from = this.findFrom;
    const first = rng() < 0.5 ? 1 : -1;
    const out = lerp(23, 31, rng());
    while (this.upTo < from + 900) this.finish();
    road.ensureLength(from + 1200);
    for (let s = from; s < from + 700; s += 14) {
      this.findFrom = s;
      // What it is comes first: a big one stands further out.
      const kind = this.kindAt(s);
      if (!kind || this.list.some((d) => d.rail && s > d.from - 60 && s < d.to + 60)) continue;
      const home = NATIVE[kind];
      const room = home === 'canyon' ? 40 : 30;
      if (!this.free(s - room, s + room) || Math.abs(this.bend(s)) > 1 / 60) continue;
      if (home !== 'sea' && !this.ashore(s - 60, s + 60)) continue;
      if (home !== 'city' && (this.lands.value(s - 60, BUILT) > 0 || this.lands.value(s + 60, BUILT) > 0)) continue;
      if (home === 'sea' && !this.offShore(s)) continue;
      for (const side of [first, -first]) {
        const pad = this.level(kind, s, side, out);
        if (!pad) continue;
        const n = this.finds.length;
        this.finds.push({ id: n, kind, s, side, pad });
        if (!home) this.general++;
        const reach = Math.max(50, pad.radius + 40);
        this.mark(s - reach, s + reach, { pad });
        this.findFrom = s + lerp(...FIND_GAP, rng());
        return;
      }
    }
  }

  /** The country's own find if it was not met lately, otherwise the next general one; null where nothing may stand. */
  private kindAt(s: number): FindKind | null {
    const { lands } = this;
    const land = lands.at(s);
    const home = HOMES[land];
    if (home && lands.value(s - 80, ONLY[land]) === 1 && lands.value(s + 80, ONLY[land]) === 1 && !this.finds.slice(-FRESH).some((f) => f.kind === home)) return home;
    if (lands.varied && (lands.value(s - 60, CRAMPED) > 0 || lands.value(s + 60, CRAMPED) > 0)) return null;
    return this.findOrder[this.general % this.findOrder.length];
  }

  /** Far enough out on the ice: no ship, no station. Only what was there before the later settlements is asked, as in free(). */
  private offShore(s: number): boolean {
    const part = this.lands.seaAt(s);
    // The ship is stranded within the first 1900 m of its sea.
    if (!part || s < part.from + 1960) return false;
    for (let k = Math.floor((s - 160) / PLOT_LENGTH); k <= Math.floor((s + 160) / PLOT_LENGTH); k++) if (this.land.origin(k, 1) === 'village' || this.land.origin(k, -1) === 'village') return false;
    return true;
  }

  /** A level place for this find beside the road, or null where the land does not allow it. `out` = how far from the edge an ordinary one stands. */
  private level(kind: FindKind, s: number, side: number, out: number): Pad | null {
    const { road } = this;
    const home = NATIVE[kind];
    const radius = PAD[kind] ?? PAD_USUAL;
    // A painted rock and a machine for drinks stand close: at the foot of the wall, by the pavement.
    const near = home === 'canyon' || home === 'city';
    const mid = near ? (home === 'canyon' ? 9 : 6) + (out - 23) / 4 : out + (radius - PAD_USUAL);
    const i = Math.round(s / ROAD_STEP);
    const h = road.heading[i];
    const u = side * (road.halfWidth[i] + mid);
    const x = road.x[i] + Math.cos(h) * u;
    const z = road.z[i] - Math.sin(h) * u;
    let y: number;
    if (home === 'sea') y = SEA_LEVEL;
    else if (home === 'canyon') {
      // Its floor is that of the road side of the place; behind it the rock has to rise.
      const wall = (at: number) => {
        const v = side * (road.halfWidth[i] + at);
        return this.canyon.wall(road.x[i] + Math.cos(h) * v, road.z[i] - Math.sin(h) * v, s, road.halfWidth[i] + at);
      };
      if (wall(mid - radius + 1) > 1.5 || wall(mid + radius + 3) < 5) return null;
      const v = side * (road.halfWidth[i] + 4);
      y = this.ground(road.x[i] + Math.cos(h) * v, road.z[i] - Math.sin(h) * v);
    } else y = this.ground(x, z);
    // Neither on a cliff nor in a lake, and the road must not come back here.
    if (Math.abs(y - road.y[i]) > 5 || !this.away(x, z, s, Math.max(16, radius + 9.5))) return null;
    const need = near ? road.halfWidth[i] + mid - 1.5 : Math.max(20, 13.5 + radius);
    for (let k = Math.max(0, i - 70); k < i + 70; k++) if (Math.hypot(road.x[k] - x, road.z[k] - z) < need) return null;
    if (home === 'city' && this.city.taken(x, z, s, 2.5)) return null;
    if (home === 'sea' && this.holeNear(x, z, i, radius + 20)) return null;
    const gate = side * (road.halfWidth[i] - 0.4);
    // No stepping stones on the ice and in town. In the canyon the cut into the wall is steep.
    return { x, y: y + (TILT[kind] ?? 0) * radius * 0.25, z, tilt: TILT[kind], mown: MOWN[kind], radius, gateX: road.x[i] + Math.cos(h) * gate, gateZ: road.z[i] - Math.sin(h) * gate, bank: home === 'canyon' ? 3.5 : TILT[kind] ? 16 : undefined, cut: home === 'canyon' ? 2 : undefined, bare: home === 'sea' || home === 'city', view: this.view(kind, i, gate) };
  }

  /** Where on the road one looks from at a find that asks for a free view. i = road point beside it, u = its edge there. */
  private view(kind: FindKind, i: number, u: number): Pad['view'] {
    const clear = PATH_CLEAR[kind];
    if (!clear) return undefined;
    const [wide, back] = clear;
    const j = Math.max(0, i - Math.round(back / ROAD_STEP));
    const h = this.road.heading[j];
    return { wide, x: this.road.x[j] + Math.cos(h) * u, z: this.road.z[j] - Math.sin(h) * u };
  }

  private holeNear(x: number, z: number, i: number, room: number): boolean {
    const k = Math.floor(i / STRETCH);
    for (const n of [k - 1, k, k + 1]) {
      const hole = n >= 0 ? this.sea.holeDrawn(n, STRETCH) : null;
      if (hole && Math.hypot(hole.x - x, hole.z - z) < room) return true;
    }
    return false;
  }

  /** Would houses between two places stand in the way of something? Slow cars may drive through a village, but not start or stop in it. */
  occupied(a: number, b: number): boolean {
    for (const d of this.between(a - 30, b + 30)) {
      if (d.kind === 'dust') continue;
      if (d.kind !== 'traffic' || (d.from < b + 30 && d.from + 60 > a - 30) || (d.to > a - 30 && d.to - 50 < b + 30)) return true;
    }
    return this.findsBetween(a - 70, b + 70).length > 0;
  }

  private bend(s: number): number {
    return this.road.curvature[Math.max(0, Math.round(s / ROAD_STEP))];
  }

  private straight(a: number, b: number, limit: number): boolean {
    for (let s = a; s <= b; s += 6) if (Math.abs(this.bend(s)) > limit) return false;
    return true;
  }

  /** A car that flies straight on from here comes down on the road, however fast it was. */
  private aligned(s: number): boolean {
    const { road } = this;
    const i = Math.round(s / ROAD_STEP);
    const h = road.heading[i];
    for (const m of [30, 45, 60, 75]) {
      const k = i + Math.round(m / ROAD_STEP);
      const aside = (road.x[k] - road.x[i]) * Math.cos(h) - (road.z[k] - road.z[i]) * Math.sin(h);
      if (Math.abs(aside) > (m < 70 ? 2.6 : 5)) return false;
    }
    return true;
  }

  /** No steep hill where the car comes down. */
  private even(s: number): boolean {
    const y = (at: number) => this.road.y[Math.round(at / ROAD_STEP)];
    return Math.abs(y(s + 60) - y(s)) < 3 && y(s) - y(s - 30) < 2;
  }

  /** No houses, no water, no tunnel and no bridge on the road. */
  private free(a: number, b: number): boolean {
    const { land } = this;
    for (const _ of this.canyon.near(a - 20, b + 20)) return false;
    if (this.crossings?.busy(a, b)) return false;
    for (let k = Math.floor(a / PLOT_LENGTH); k <= Math.floor(b / PLOT_LENGTH); k++) if (land.origin(k, 1) === 'village' || land.origin(k, -1) === 'village') return false;
    for (const f of land.fordsNear((a + b) / 2, (b - a) / 2 + 20)) if (f.s > a - 16 && f.s < b + 16) return false;
    return true;
  }

  /** No lake close to a point beside the road. */
  private away(x: number, z: number, s: number, room = 16): boolean {
    for (const l of this.land.lakesNear(s, 700)) if (Math.hypot(l.x - x, l.z - z) < l.radius * 1.35 + room) return false;
    for (const f of this.land.fordsNear(s, 500)) if (Math.abs((x - f.x) * f.dz - (z - f.z) * f.dx) < 34 && Math.hypot(x - f.x, z - f.z) < 190) return false;
    return true;
  }

  /** Both sides of the road are dry land. */
  private dry(s: number, out: number): boolean {
    const { road } = this;
    const h = road.at(road.heading, s);
    return [out, -out].every((u) => this.away(road.at(road.x, s) + Math.cos(h) * u, road.at(road.z, s) - Math.sin(h) * u, s));
  }

  /** What was done to the surface of the road at this place: ramps up, gullies down. 0 almost everywhere. */
  surface(s: number, u: number, halfWidth: number): number {
    this.ensure(s + 60);
    const cell = this.cells.get(Math.floor(s / CELL));
    if (!cell) return 0;
    let y = 0;
    if (cell.lip !== undefined) {
      const d = s - cell.lip;
      if (d > -RAMP && d < DROP) y += (d <= 0 ? LIP * ((d + RAMP) / RAMP) ** 1.6 : LIP * smoothstep(DROP, 0, d)) * smoothstep(halfWidth + 0.1, halfWidth - 0.5, Math.abs(u));
    }
    if (cell.wash) {
      const { from, to, side } = cell.wash;
      const k = smoothstep(from - 6, from + 5, s) * smoothstep(to + 6, to - 5, s);
      if (k > 0) {
        // Water ran across in three places and took a piece of the edge with it.
        let gully = 0;
        for (const at of [0.22, 0.5, 0.78]) gully += Math.exp(-(((s - lerp(from, to, at) - u * 0.55) / 0.75) ** 2));
        y -= k * (0.13 * Math.min(1, gully) + 0.36 * smoothstep(0.9, halfWidth, u * side));
      }
    }
    return y;
  }

  /** How much of the road is gone here, 0..1. */
  washed(s: number): number {
    const wash = this.cells.get(Math.floor(s / CELL))?.wash;
    return wash ? smoothstep(wash.from - 6, wash.from + 5, s) * smoothstep(wash.to + 6, wash.to - 5, s) : 0;
  }

  /** Dams, cuttings and level places beside the road. s, d and halfWidth as in GroundSample. */
  shape(x: number, z: number, y: number, s: number, d: number, halfWidth: number): number {
    this.ensure(s + 100);
    const cell = this.cells.get(Math.floor(s / CELL));
    if (!cell) return y;
    if (cell.rail) y = railShape(cell.rail, x, z, y, s, d, halfWidth, this.road.at(this.road.y, s));
    if (cell.pad) y = padShape(cell.pad, x, z, y, d, halfWidth);
    return y;
  }

  /** Bare ground of a track bed or a path, 0..1, for its colour. x and z near the road only. */
  trodden(x: number, z: number, s: number): number {
    const cell = this.cells.get(Math.floor(s / CELL));
    if (!cell || (!cell.rail && !cell.pad)) return 0;
    let k = 0;
    if (cell.rail) k = smoothstep(4.6, 3, cell.rail.near(x, z, this.spot).d);
    // No path is trodden through flattened grass.
    if (cell.pad && !cell.pad.bare && !(cell.pad.tilt !== undefined && this.mown(x, z, s))) k = Math.max(k, smoothstep(1.7, 0.9, pathDistance(cell.pad, x, z)) * 0.85);
    return k;
  }

  /** Inside what a find has flattened, flooded or burnt: nothing else grows or lies there. */
  mown(x: number, z: number, s: number): boolean {
    const pad = this.cells.get(Math.floor(s / CELL))?.pad;
    return pad?.mown !== undefined && Math.hypot(x - pad.x, z - pad.z) < pad.mown;
  }

  /** Trees and stones stay away from here: off tracks and paths, and out of the view of the train. d = distance to the road, `room` = how much more than usual. */
  taken(x: number, z: number, s: number, d: number, room = 0): boolean {
    this.ensure(s + 100);
    const cell = this.cells.get(Math.floor(s / CELL));
    if (!cell) return false;
    if (cell.rail) {
      const r = cell.rail.near(x, z, this.spot).d;
      if (r < RAIL_CLEAR + room || (d > 6 && between(cell.rail, s, d, r) > 0.5)) return true;
    }
    return cell.pad !== undefined && (Math.hypot(x - cell.pad.x, z - cell.pad.z) < cell.pad.radius + 2 + room || pathDistance(cell.pad, x, z) < 2 + room || inSight(cell.pad, x, z, room));
  }

  /** Would a tall thing here hide a find that asks for a free view? For what may otherwise stand at the very edge of the road. */
  inView(x: number, z: number, s: number, room = 0): boolean {
    const pad = this.cells.get(Math.floor(s / CELL))?.pad;
    return pad !== undefined && inSight(pad, x, z, room);
  }

  private readonly spot = { d: 0, m: 0 };

  /** On the boards of a ramp. */
  onRamp(s: number): boolean {
    const lip = this.cells.get(Math.floor(s / CELL))?.lip;
    return lip !== undefined && s > lip - RAMP && s < lip + 0.6;
  }
}

/** The same order for the same seed in every browser. */
function shuffle<T>(list: T[], rng: Rng): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const k = Math.floor(rng() * (i + 1));
    [list[i], list[k]] = [list[k], list[i]];
  }
  return list;
}
