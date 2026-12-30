import { hashInts, lerp, mulberry32, smoothstep } from '../core/rng';
import type { Canyon, Tunnel } from './canyon';
import { PLOT_LENGTH, type Land } from './land';
import { landMix, type LandMix, type Lands } from './lands';
import { ROAD_STEP, type Road } from './road';
import type { GroundSample } from './terrain';

export type BridgeLook = 'rope' | 'steel';

/** A bridge over a gorge with a river at its bottom. The gorge crosses the road at a right angle. */
export interface Bridge {
  kind: 'bridge';
  look: BridgeLook;
  /** The deck reaches from one to the other, metres along the road. */
  from: number;
  to: number;
  x: number;
  z: number;
  /** The way the road goes there. */
  ax: number;
  az: number;
  /** Height of the river. */
  level: number;
  /** How far the gorge goes to the right and to the left of the road. */
  reach: [right: number, left: number];
  /** Where the river comes from, 0 = right, 1 = left: there it falls over the wall at the end of the gorge. */
  source: 0 | 1;
  phase: number;
}

/** A cliff that leans over the road, with a river falling past its edge into a pool: one drives behind the water. */
export interface Ledge {
  kind: 'ledge';
  from: number;
  to: number;
  /** The side of the cliff: 1 = left. */
  side: number;
  level: number;
}

/** Water that falls over the mouth of a tunnel: one drives through it. */
export interface Veil {
  kind: 'veil';
  tunnel: Tunnel;
  s: number;
}

/** How likely they are in each piece of road, by country. */
const BRIDGES: LandMix = landMix({ forest: 0.42, steppe: 0.4, lakes: 0.45, taiga: 0.6, red: 0.65, jungle: 0.65, savanna: 0.45 });
const LEDGES: LandMix = landMix({ forest: 0.3, lakes: 0.4, taiga: 0.55, red: 0.35, jungle: 0.6 });
/** Countries where the first bridge of a road is of ropes and planks; elsewhere it is of steel. */
const WOODEN: LandMix = landMix({ taiga: 1, jungle: 1, forest: 0.5 });
const BRIDGE_BLOCK = 3400;
const LEDGE_BLOCK = 4100;
const VEILS = 0.4;
/** Half the width of the river, and how far the foot of a cliff stands before its upper edge. */
export const RIVER = 5.5;
const CLIFF = 6.5;
/** How steep the wall at the source of a river is: metres from its edge to its foot. */
export const HEAD = 13;
/** How far a gorge may go to either side. */
const FAR = 300;
/** The deck is this much wider than the road on each side. */
export const DECK = 0.85;
/** Height of the cliff beside a ledge. */
export const LEDGE_HIGH = 21;

interface Near {
  bridges: Bridge[];
  ledges: Ledge[];
}

/** Bridges and waterfalls along a free drive. They follow from the finished road; only the land around it changes. */
export class Crossings {
  private readonly bridges = new Map<number, Bridge | null>();
  private readonly ledges = new Map<number, Ledge | null>();
  private readonly parts = new Map<number, Near>();
  private lastPart = NaN;
  private last: Near = { bridges: [], ledges: [] };

  constructor(
    private readonly seed: number,
    private readonly road: Road,
    private readonly land: Land,
    private readonly lands: Lands,
    private readonly canyon: Canyon,
    private readonly hills: (x: number, z: number) => number,
    private readonly noise: (x: number, y: number) => number,
  ) {}

  /** Those that may shape the ground around s. Asked for every point of land, so the answers are kept. */
  private around(s: number): Near {
    const k = Math.floor(s / 64);
    if (k === this.lastPart) return this.last;
    let part = this.parts.get(k);
    if (!part) {
      const [a, b] = [k * 64 - 400, k * 64 + 464];
      part = { bridges: [...this.bridgesBetween(a, b)], ledges: [...this.ledgesBetween(a, b)] };
      this.parts.set(k, part);
    }
    this.lastPart = k;
    return (this.last = part);
  }

  *bridgesBetween(a: number, b: number): Generator<Bridge> {
    for (let k = Math.max(0, Math.floor(a / BRIDGE_BLOCK)); k <= Math.floor(b / BRIDGE_BLOCK); k++) {
      const it = this.bridge(k);
      if (it && it.to >= a && it.from <= b) yield it;
    }
  }

  private bridge(block: number): Bridge | null {
    let it = this.bridges.get(block);
    if (it === undefined) this.bridges.set(block, (it = this.findBridge(block)));
    return it;
  }

  *ledgesBetween(a: number, b: number): Generator<Ledge> {
    for (let k = Math.max(0, Math.floor(a / LEDGE_BLOCK)); k <= Math.floor(b / LEDGE_BLOCK); k++) {
      let it = this.ledges.get(k);
      if (it === undefined) this.ledges.set(k, (it = this.findLedge(k)));
      if (it && it.to >= a && it.from <= b) yield it;
    }
  }

  *veilsBetween(a: number, b: number): Generator<Veil> {
    for (const tunnel of this.canyon.near(a, b)) if (mulberry32(hashInts(this.seed, 655, tunnel.from))() < VEILS) yield { kind: 'veil', tunnel, s: tunnel.from };
  }

  /** The bridge one is on at s, or null. */
  bridgeAt(s: number): Bridge | null {
    for (const b of this.around(s).bridges) if (s >= b.from && s <= b.to) return b;
    return null;
  }

  /** How much rock there is overhead, 0..1: under the ledge it stays dry. */
  roof(s: number): number {
    let out = 0;
    for (const l of this.around(s).ledges) out = Math.max(out, smoothstep(0, 8, Math.min(s - l.from + 5, l.to + 5 - s)));
    return out;
  }

  /** Is the car right under the falling water in front of a tunnel? */
  veilAt(s: number): Veil | null {
    for (const v of this.veilsBetween(s, s + 12)) if (s > v.s - 10.5 && s < v.s - 5) return v;
    return null;
  }

  /** The gorge this place is in, or right at its edge. */
  gorgeAt(x: number, z: number, s: number, room = 0): Bridge | null {
    for (const b of this.around(s).bridges) {
      const [along, t] = local(b, x, z);
      if (t > -b.reach[0] && t < b.reach[1] && Math.abs(Crossings.across(b, along, t)) < (b.to - b.from) / 2 + room) return b;
    }
    return null;
  }

  /** Metres from the start of the deck of a steel bridge to its joints, and between two of them. */
  static joints(b: Bridge): [first: number, step: number] {
    const step = (b.to - b.from + 2) / Math.max(1, Math.round((b.to - b.from + 2) / 4));
    return [2 * step - 1, 4 * step];
  }

  /** Is anything of this kind within the stretch of road? Events and houses stay away. */
  busy(a: number, b: number): boolean {
    for (const _ of this.bridgesBetween(a - 30, b + 30)) return true;
    for (const _ of this.ledgesBetween(a - 45, b + 45)) return true;
    return false;
  }

  /** 0 on a bridge and right in front of it, 1 a little further away: the road runs out of its ruts and stops leaning. */
  steady(s: number): number {
    let out = 1;
    for (const b of this.around(s).bridges) out = Math.min(out, smoothstep(2, 16, Math.max(b.from - s, s - b.to, 0)));
    return out;
  }

  /** Height of the deck: a rope bridge hangs a little, a steel one is arched. */
  deck(b: Bridge, s: number): number {
    const { road } = this;
    const q = ((s - b.from) / (b.to - b.from)) * 2 - 1;
    const y = lerp(road.at(road.y, b.from), road.at(road.y, b.to), (q + 1) / 2);
    return y + (b.look === 'rope' ? -1 : 0.45) * (1 - q * q);
  }

  /** Metres from the middle of the river, along the road; t = metres to the left of the road. */
  static across(b: Bridge, along: number, t: number): number {
    return along - 11 * Math.sin(t / 47 + b.phase) * smoothstep(16, 75, Math.abs(t));
  }

  /** Trees, grass and animals stay away from cliffs, decks and rock. room = how much further. */
  taken(x: number, z: number, g: GroundSample, s: number, room = 0): boolean {
    const { bridges, ledges } = this.around(s);
    for (const b of bridges) {
      const [along, t] = local(b, x, z);
      const half = (b.to - b.from) / 2;
      // Nothing grows where the ropes come down.
      if (Math.abs(t) < 11 && Math.abs(along) < half + 21) return true;
      if (t < -b.reach[0] || t > b.reach[1]) continue;
      const a = Math.abs(Crossings.across(b, along, t));
      // The banks at the bottom are green again.
      if (a < half + 1.5 + room && (a > half - CLIFF - 4 || a < RIVER + 2.5 || Math.abs(t) < 17)) return true;
    }
    for (const l of ledges) if (g.d < 60 && g.s > l.from - 26 && g.s < l.to + 26 && g.u * l.side > -(g.halfWidth + 26) && g.u * l.side < g.halfWidth + 12 + room) return true;
    return false;
  }

  /** Is this the wall of a gorge? Its layers of stone are painted by the same shader as in the canyon. */
  rock(x: number, z: number, s: number): number {
    return this.gorgeAt(x, z, s, 5) ? 1 : 0;
  }

  /** Digs the gorge, raises the cliff, fills the pool. `out` is a finished sample of the land. */
  shape(x: number, z: number, s: number, out: GroundSample) {
    const { bridges, ledges } = this.around(s);
    for (const b of bridges) this.gorge(b, x, z, out);
    if (out.d < 60) for (const l of ledges) this.cliff(l, x, z, out);
  }

  private gorge(b: Bridge, x: number, z: number, out: GroundSample) {
    const [along, t] = local(b, x, z);
    const reach = t < 0 ? b.reach[0] : b.reach[1];
    if (Math.abs(t) > reach) return;
    const half = (b.to - b.from) / 2;
    const a = Math.abs(Crossings.across(b, along, t));
    const rough = 2.2 * this.noise(x / 13, z / 13) * smoothstep(9, 22, Math.abs(t));
    if (a > half + 2.5) return;
    const { level } = b;
    const bank = level + 0.5 + 2.4 * smoothstep(RIVER, half - CLIFF, a) + 0.5 * this.noise(x / 7, z / 7);
    const floor = a < RIVER ? level - 1.3 * (1 - (a / RIVER) ** 2) - 0.1 : bank;
    const wall = lerp(floor, out.y, smoothstep(half - CLIFF - rough, half - 0.4, a));
    // At the source a wall closes the gorge, at the other end it slowly runs out.
    const fade = smoothstep(reach, reach - (b.source === (t < 0 ? 0 : 1) ? HEAD : 80), Math.abs(t));
    const ground = Math.min(out.y, lerp(out.y, wall, fade));
    const deck = out.d <= out.halfWidth + DECK && out.s >= b.from && out.s <= b.to;
    if (deck) {
      out.floor = ground;
      out.y = this.deck(b, out.s);
      out.water = -Infinity;
      return;
    }
    out.floor = out.y = ground;
    out.water = a < RIVER + 0.8 && ground < level ? level : -Infinity;
  }

  private cliff(l: Ledge, x: number, z: number, out: GroundSample) {
    const rise = smoothstep(l.from - 34, l.from + 2, out.s) * smoothstep(l.to + 34, l.to - 2, out.s);
    if (rise <= 0) return;
    const edge = out.d - out.halfWidth;
    if (out.u * l.side > 0) {
      const rough = 1.4 * this.noise(x / 11, z / 11);
      out.y += LEDGE_HIGH * rise * smoothstep(5.4, 9.4, edge + rough * smoothstep(6, 9, edge)) * smoothstep(59, 42, out.d);
      out.floor = out.y;
      return;
    }
    const q = Math.hypot((out.s - (l.from + l.to) / 2) / ((l.to - l.from) / 2 + 7), (edge - 13) / 11.6);
    if (q > 1.4) return;
    const ground = q < 1 ? l.level - 1.9 * (1 - q * q) - 0.08 : lerp(l.level + 0.35, out.y, smoothstep(1, 1.4, q));
    out.y = out.floor = ground;
    if (q < 1.02) out.water = l.level;
  }

  private straight(a: number, b: number, limit: number): boolean {
    for (let s = a; s <= b; s += 6) if (Math.abs(this.road.curvature[Math.round(s / ROAD_STEP)]) > limit) return false;
    return true;
  }

  /** Nothing else is here: no water, no houses, no hump, and one country that has such things. */
  private open(a: number, b: number, table: LandMix, wide: number): boolean {
    const { lands, land, road } = this;
    for (const s of [a - wide, a, b, b + wide]) if (s < 0 || lands.coast(s) > 0 || lands.value(s, table) < 0.12) return false;
    if (road.jumps.some((j) => j.s > a - 40 && j.s < b + 40)) return false;
    for (const f of land.fordsNear((a + b) / 2, 260)) if (Math.abs(f.s - (a + b) / 2) < 130) return false;
    for (const l of land.lakesNear((a + b) / 2, 500)) if (Math.hypot(l.x - road.at(road.x, (a + b) / 2), l.z - road.at(road.z, (a + b) / 2)) < l.radius * 3.4 + 70) return false;
    for (let k = Math.floor((a - 60) / PLOT_LENGTH); k <= Math.floor((b + 60) / PLOT_LENGTH); k++) if (land.origin(k, 1) === 'village' || land.origin(k, -1) === 'village') return false;
    for (const _ of this.canyon.near(a - 60, b + 60)) return false;
    return true;
  }

  private findBridge(block: number): Bridge | null {
    const { lands, road } = this;
    const middle = (block + 0.5) * BRIDGE_BLOCK;
    const rng = mulberry32(hashInts(this.seed, 651, block));
    const [roll, start, deep, phase, wood] = [rng(), rng(), rng(), rng() * 6.28, rng()];
    if (block < 0 || roll > lands.value(middle, BRIDGES)) return null;
    // Both kinds take turns along the road; the country decides only about the first.
    let last: Bridge | null = null;
    for (let k = block - 1; k >= 0 && !last; k--) last = this.bridge(k);
    road.ensureLength((block + 1) * BRIDGE_BLOCK + 700);
    // From a drawn place on, once around the block: the first straight piece that is long enough.
    for (let n = 0; n < BRIDGE_BLOCK / 12; n++) {
      const from = Math.round((block * BRIDGE_BLOCK + 500 + ((start * (BRIDGE_BLOCK - 900) + n * 12) % (BRIDGE_BLOCK - 900))) / ROAD_STEP) * ROAD_STEP;
      const look: BridgeLook = last ? (last.look === 'rope' ? 'steel' : 'rope') : wood < lands.value(from, WOODEN) ? 'rope' : 'steel';
      for (const long of look === 'rope' ? [72, 60, 52] : [112, 96, 80, 68]) {
        const to = from + long;
        if (!this.straight(from - 12, to + 12, 1 / 260) || Math.abs(road.at(road.y, to) - road.at(road.y, from)) > long * 0.045 || !this.open(from, to, BRIDGES, 240)) continue;
        const s = (from + to) / 2;
        const h = road.at(road.heading, s);
        const [x, z, y] = [road.at(road.x, s), road.at(road.z, s), Math.min(road.at(road.y, from), road.at(road.y, to))];
        const b: Bridge = { kind: 'bridge', look, from, to, x, z, ax: Math.sin(h), az: Math.cos(h), level: y - lerp(17, 26, deep), reach: [FAR, FAR], source: 0, phase };
        this.limit(b, s);
        b.source = b.reach[0] <= b.reach[1] ? 0 : 1;
        if (Math.min(...b.reach) > 80 && Math.max(...b.reach) > 190) return b;
      }
    }
    return null;
  }

  /** A gorge ends before it would meet the road again, and where the land is too low for it. */
  private limit(b: Bridge, s: number) {
    const { road } = this;
    const half = (b.to - b.from) / 2;
    const i = Math.round(s / ROAD_STEP);
    for (let k = Math.max(0, i - 420); k < Math.min(road.x.length, i + 420); k += 2) {
      if (Math.abs(k - i) * ROAD_STEP < half + 24) continue;
      const [along, t] = local(b, road.x[k], road.z[k]);
      // The road itself goes on straight ahead: only where it turns back it is in the way.
      if (Math.abs(along) < half + 26 && Math.abs(t) > 24) b.reach[t < 0 ? 0 : 1] = Math.min(b.reach[t < 0 ? 0 : 1], Math.abs(t) - 40);
    }
    for (const side of [0, 1]) {
      for (let t = 60; t < b.reach[side]; t += 20) {
        const u = side ? t : -t;
        if (this.hills(b.x + b.az * u, b.z - b.ax * u) < b.level + 7) b.reach[side] = t;
      }
    }
  }

  private findLedge(block: number): Ledge | null {
    const { lands, road } = this;
    const rng = mulberry32(hashInts(this.seed, 653, block));
    const [roll, start] = [rng(), rng()];
    if (roll > lands.value((block + 0.5) * LEDGE_BLOCK, LEDGES)) return null;
    road.ensureLength((block + 1) * LEDGE_BLOCK + 700);
    for (let n = 0; n < LEDGE_BLOCK / 20; n++) {
      const from = Math.round((block * LEDGE_BLOCK + 600 + ((start * (LEDGE_BLOCK - 1100) + n * 20) % (LEDGE_BLOCK - 1100))) / ROAD_STEP) * ROAD_STEP;
      const to = from + 48;
      const y = (s: number) => road.at(road.y, s);
      if (!this.straight(from - 30, to + 30, 1 / 210) || Math.abs(y(to) - y(from)) > 1.6 || !this.open(from, to, LEDGES, 160)) continue;
      let clear = true;
      for (const _ of this.bridgesBetween(from - 400, to + 400)) clear = false;
      // The road must not come back here behind the cliff or through the pool.
      const i = Math.round((from + to) / 2 / ROAD_STEP);
      for (let k = Math.max(0, i - 260); k < i + 260 && clear; k++) if (Math.abs(k - i) > 70 && Math.hypot(road.x[k] - road.x[i], road.z[k] - road.z[i]) < 105) clear = false;
      if (!clear) continue;
      return { kind: 'ledge', from, to, side: road.hillside[i] >= 0 ? 1 : -1, level: Math.min(y(from), y(to)) - 1.7 };
    }
    return null;
  }
}

/** Position from the middle of a bridge: metres along the road and to its left. */
function local(b: Bridge, x: number, z: number): [along: number, left: number] {
  const [dx, dz] = [x - b.x, z - b.z];
  return [dx * b.ax + dz * b.az, dx * b.az - dz * b.ax];
}
