import { hashInts, mulberry32, smoothstep } from '../core/rng';
import { landMix, type LandLook, type Lands } from './lands';
import type { PropKind } from './props';
import { ROAD_STEP, type Road } from './road';

const ONLY = landMix({ city: 1 });
/** Road points in one piece of the plan, the same number as STRETCH in props. */
const POINTS = 64;

/** Half the length along the front, half the depth and the height of everything that has walls. */
export const HOUSES = {
  panel5: [18, 5.6, 16],
  ruin5: [18, 5.6, 16],
  panel9: [9, 6.6, 28],
  cinema: [11, 8, 10],
  store: [9, 5, 5],
  factory: [20, 9, 13],
  depot: [11, 7, 8],
  tank: [7.2, 7.2, 12],
  stack: [2.4, 2.4, 42],
  cooler: [19, 19, 44],
  ferris: [14, 5, 29],
} as const satisfies Partial<Record<PropKind, [half: number, deep: number, high: number]>>;
export type HouseKind = keyof typeof HOUSES;

const LANDMARKS: HouseKind[] = ['ferris', 'cooler'];
const ROUND: HouseKind[] = ['tank', 'stack', 'cooler'];

/** One building: its middle, and the way its front looks. */
export interface House {
  kind: HouseKind;
  x: number;
  z: number;
  turn: number;
  /** Where along the road and on which side it stands. */
  s: number;
  side: number;
  tint: number;
}

interface Light {
  house: House;
  x: number;
  y: number;
  z: number;
}

/** A window on the front that may be lit: metres to the left of the middle, and above the ground. */
const PANES: Partial<Record<HouseKind, [number, number]>> = { panel5: [-1.5, 11.32], ruin5: [-1.5, 11.32], panel9: [1.5, 20.32], depot: [2.75, 3.43], factory: [2.5, 4.99] };

/** What may stand in the first row and behind it. Listed twice = twice as often. */
const ROWS: Record<LandLook['city'], [front: HouseKind[], back: HouseKind[]]> = {
  green: [['panel5', 'panel5', 'panel9', 'ruin5', 'store', 'cinema', 'panel5'], ['panel9', 'panel5', 'panel9']],
  works: [['factory', 'depot', 'factory', 'tank', 'depot'], ['stack', 'factory', 'tank', 'stack']],
};
/** Metres from the edge of the road to a front of the first row. */
const YARD = 8.5;

/** A town that people have left: an avenue between houses, or a works with nobody at the gate. Elsewhere there is nothing of it. */
export class City {
  private readonly raw = new Map<number, House[]>();
  private readonly done = new Map<number, House[]>();
  private readonly lights = new Map<number, Light | null>();

  constructor(
    private readonly seed: number,
    private readonly road: Road,
    private readonly lands: Lands,
    private readonly noise: (x: number, y: number) => number,
  ) {}

  /** How much of a town this place is, 0..1. */
  share(s: number): number {
    return this.lands.varied ? this.lands.value(s, ONLY) : 0;
  }

  /** How much of the road is paved, 0..1. Asphalt does not grow slowly out of the earth: it ends within a hundred metres, in patches. */
  paved(s: number): number {
    const share = this.share(s);
    return share <= 0.3 ? 0 : share >= 0.7 ? 1 : smoothstep(0.42, 0.58, share + 0.09 * this.noise(s / 13, 71));
  }

  /** Towns are built on level ground: the hills around them are low. */
  static level(y: number, share: number): number {
    return share > 0 ? y * (1 - 0.8 * share) : y;
  }

  /** The houses along one piece of road. Where two would stand in each other the landmark stays, or else the one that comes first. */
  houses(stretch: number): readonly House[] {
    if (stretch < 0) return [];
    let list = this.done.get(stretch);
    if (!list) {
      const around = [...this.draw(stretch - 1), ...this.draw(stretch + 1).filter((h) => LANDMARKS.includes(h.kind))];
      list = this.draw(stretch).filter((h) => LANDMARKS.includes(h.kind) || !around.some((b) => meets(h, b)));
      if (this.done.size > 400) this.done.clear();
      this.done.set(stretch, list);
    }
    return list;
  }

  /** The landmark of the town, if it is near; null otherwise. */
  landmark(s: number): House | null {
    if (this.share(s) <= 0) return null;
    const k = Math.floor(s / ROAD_STEP / POINTS);
    for (const n of [k, k + 1, k - 1]) for (const h of this.houses(n)) if (LANDMARKS.includes(h.kind)) return h;
    return null;
  }

  /** The one window that is still lit at night: its house, and where on its front it is. y = above the ground there. */
  light(s: number): Light | null {
    const town = this.lands.townAt(s);
    if (!town) return null;
    let found = this.lights.get(town.from);
    if (found !== undefined) return found;
    found = null;
    const start = Math.round((town.from + (town.to - town.from) * 0.3) / ROAD_STEP / POINTS);
    for (let k = start; k < start + 9 && !found; k++) {
      for (const h of this.houses(k)) {
        const at = PANES[h.kind];
        const i = Math.round(h.s / ROAD_STEP);
        // Of the first row, so that it can be seen from the road.
        if (!at || Math.hypot(h.x - this.road.x[i], h.z - this.road.z[i]) > 26) continue;
        const [l, y] = at;
        const out = HOUSES[h.kind][1] + (h.kind === 'factory' || h.kind === 'depot' ? 0.36 : 0.07);
        found = { house: h, x: h.x + Math.cos(h.turn) * l + Math.sin(h.turn) * out, y, z: h.z - Math.sin(h.turn) * l + Math.cos(h.turn) * out };
        break;
      }
    }
    this.lights.set(town.from, found);
    return found;
  }

  /** Is this point inside a house, or closer to one than `room`? */
  taken(x: number, z: number, s: number, room = 0): boolean {
    if (this.share(s) <= 0) return false;
    const k = Math.floor(s / ROAD_STEP / POINTS);
    for (let n = k - 1; n <= k + 1; n++) for (const h of this.houses(n)) if (within(h, x, z, room)) return true;
    return false;
  }

  private draw(stretch: number): House[] {
    if (stretch < 0) return [];
    let list = this.raw.get(stretch);
    if (list) return list;
    list = [];
    if (this.raw.size > 400) this.raw.clear();
    this.raw.set(stretch, list);
    const middle = (stretch + 0.5) * POINTS * ROAD_STEP;
    if (this.share(middle) <= 0.5) return list;
    const { road } = this;
    const look = this.lands.look(middle).city;
    const rng = mulberry32(hashInts(this.seed, 641, stretch));
    road.ensureLength(middle + 260);
    // The one thing every town is known for stands in its middle, on whichever side has room for it.
    const town = this.lands.townAt(middle);
    if (town && Math.abs((town.from + town.to) / 2 - 200 - middle) < 66) {
      const kind: HouseKind = look === 'green' ? 'ferris' : 'cooler';
      const [half, deep] = HOUSES[kind];
      search: for (const at of [64, 40, 88, 24, 104]) {
        for (const side of [1, -1]) {
          const s = stretch * POINTS * ROAD_STEP + at;
          const i = Math.round(s / ROAD_STEP);
          const u = side * (road.halfWidth[i] + 13 + deep);
          const h = road.heading[i];
          const house: House = { kind, x: road.x[i] + Math.cos(h) * u, z: road.z[i] - Math.sin(h) * u, turn: h - (side * Math.PI) / 2 + 0.5, s, side, tint: 0.5 };
          if (!this.clear(house, i, half, deep)) continue;
          list.push(house);
          break search;
        }
      }
    }
    for (const side of [1, -1]) {
      for (const [row, places] of [[0, [22, 66, 106]], [1, [40, 92]]] as const) {
        for (const at of places) {
          const [pick, roll, set, slant, tint] = [rng(), rng(), rng(), rng(), rng()];
          const s = stretch * POINTS * ROAD_STEP + at + (set - 0.5) * 6;
          // The first houses stand alone, the middle is built up.
          if (roll > 0.3 + 0.62 * smoothstep(0.7, 1, this.share(s))) continue;
          const kinds = ROWS[look][row];
          const first = Math.floor(pick * kinds.length);
          const i = Math.round(s / ROAD_STEP);
          const h = road.heading[i];
          // A long house does not fit into every bend: then a shorter one is tried.
          // A town has one cinema in half a kilometre, not one in every block.
          const wish = kinds[first] === 'cinema' && (stretch % 4 !== 1 || side < 0) ? 'panel5' : kinds[first];
          for (const kind of [wish, look === 'green' ? 'store' : 'tank', look === 'green' ? 'panel9' : 'stack'] as HouseKind[]) {
            const [half, deep] = HOUSES[kind];
            const u = side * (road.halfWidth[i] + (row ? 36 + set * 10 : YARD + set * 3) + deep);
            const house: House = { kind, x: road.x[i] + Math.cos(h) * u, z: road.z[i] - Math.sin(h) * u, turn: h - (side * Math.PI) / 2 + (row ? (slant - 0.5) * 0.7 : 0), s, side, tint };
            if (this.clear(house, i, half, deep) && !list.some((o) => meets(o, house))) {
              list.push(house);
              break;
            }
            if (row) break;
          }
        }
      }
    }
    return list;
  }

  /** No corner of it comes close to the road, not even to a later bend of it. */
  private clear(house: House, i: number, half: number, deep: number): boolean {
    const { road } = this;
    const reach = Math.hypot(half, deep) + 14;
    for (let k = Math.max(0, i - 90); k < i + 90; k++) {
      if (Math.abs(road.x[k] - house.x) > reach || Math.abs(road.z[k] - house.z) > reach) continue;
      if (within(house, road.x[k], road.z[k], road.halfWidth[k] + 4.5)) return false;
    }
    return true;
  }
}

function within(h: House, x: number, z: number, room: number): boolean {
  const [half, deep] = HOUSES[h.kind];
  const [dx, dz] = [x - h.x, z - h.z];
  if (ROUND.includes(h.kind)) return Math.hypot(dx, dz) < half + room;
  const [cos, sin] = [Math.cos(h.turn), Math.sin(h.turn)];
  return Math.abs(dx * cos - dz * sin) < half + room && Math.abs(dx * sin + dz * cos) < deep + room;
}

/** Do two houses touch? Judged by points along both outlines, a little generously. */
function meets(a: House, b: House): boolean {
  if (Math.hypot(a.x - b.x, a.z - b.z) > 60) return false;
  for (const [p, q] of [[a, b], [b, a]]) {
    const [half, deep] = HOUSES[p.kind];
    const [cos, sin] = [Math.cos(p.turn), Math.sin(p.turn)];
    for (const l of [-1, -0.5, 0, 0.5, 1]) {
      for (const f of [-1, 0, 1]) {
        const [x, z] = [l * half, f * deep];
        if (within(q, p.x + cos * x + sin * z, p.z - sin * x + cos * z, 4)) return true;
      }
    }
  }
  return false;
}
