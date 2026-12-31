import { approach, clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import type { Car } from '../physics/car';
import type { Weather } from '../world/climate';
import type { Deed } from '../world/deeds';
import type { Rail } from '../world/earthworks';
import { landMix } from '../world/lands';
import { newSample } from '../world/terrain';
import type { World } from '../world/world';

export type VehicleKind = 'tractor' | 'truck' | 'bus' | 'van' | 'lorry';

/** A slow car on the road ahead. s and u as everywhere: along the road and to the left of its middle. */
export interface Vehicle {
  kind: VehicleKind;
  s: number;
  u: number;
  v: number;
  /** Speed across the road, m/s, for the look of a lane change. */
  aside: number;
  /** Turned by the wheels so far, metres. */
  rolled: number;
  hue: number;
  /** Going to the edge to let somebody pass. */
  yields: boolean;
  deed: Deed;
  /** Where it stops for good. */
  end: number;
  greeted: boolean;
  /** Lorries in a column: the first one carries the flag, the last one decides when all set out. */
  lead?: boolean;
  rear?: Vehicle;
  /** Pitch of its horn, 1 = a small car. */
  tone?: number;
}

export const VEHICLES: Record<VehicleKind, { length: number; half: number; speed: number }> = {
  tractor: { length: 7.6, half: 1.1, speed: 6.5 },
  truck: { length: 6.8, half: 1.1, speed: 11.5 },
  bus: { length: 8.2, half: 1.15, speed: 12.5 },
  van: { length: 4.6, half: 0.95, speed: 14 },
  lorry: { length: 7.4, half: 1.15, speed: 10 },
};
/** One in so many of the meetings with slow cars is a column of lorries. The plan of events knows nothing about it. */
const COLUMNS = 7;
export const isColumn = (seed: number, id: number) => mulberry32(hashInts(seed, 1511, id))() < 1 / COLUMNS;
/** From one lorry to the next, middle to middle: on the move, and packed in the lay-by. */
const SPACING = 40;
const PARKED = 13.5;

/** Once in so many metres an old plane comes over. */
export const PLANE_EVERY = 45_000;
/** It waits so long for a place and a sky that suit it, then it has flown elsewhere. */
export const PLANE_PATIENCE = 5000;
/** Where along the road its k-th visit may begin. */
export const planeFrom = (seed: number, k: number) => (k + 0.1 + 0.7 * mulberry32(hashInts(seed, 1512, k))()) * PLANE_EVERY;
const BUILT = landMix({ city: 1 });
const sky: Weather = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };

/** May a plane pass low over the road from here on? No walls, bridges, tall houses, fog or storm. The night is the caller's business. */
export function clearSky(world: World, s: number): boolean {
  const { lands, canyon, crossings, deeds } = world.terrain;
  for (let m = -200; m <= 600; m += 50) if (canyon.share(Math.max(0, s + m)) > 0 || lands.value(Math.max(0, s + m), BUILT) > 0) return false;
  if (crossings?.busy(s - 120, s + 500)) return false;
  for (let m = -100; m <= 500; m += 300) {
    world.climate.weather(Math.max(0, s + m), sky);
    if (sky.fog > 0.5 || sky.storm > 0.2 || sky.fall > 0.7) return false;
  }
  return !deeds?.between(s - 200, s + 500).some((d) => d.kind === 'dust');
}
const CONVOYS: VehicleKind[][] = [['tractor'], ['bus', 'van'], ['truck', 'van'], ['tractor', 'van'], ['van', 'bus'], ['truck'], ['tractor', 'truck']];

/** One animal of a herd that crosses the road. */
export interface Beast {
  kind: 'cow' | 'sheep' | 'camel' | 'elephant' | 'zebra';
  x: number;
  z: number;
  heading: number;
  pace: number;
  gait: number;
  size: number;
  mood: number;
  /** Metres still to go to the other side. */
  left: number;
}

export interface Herd {
  deed: Deed;
  beasts: Beast[];
  /** The one who leads them, a little behind. */
  herder: { x: number; z: number; heading: number; pace: number };
  walking: boolean;
  /** Direction across the road. */
  ox: number;
  oz: number;
}

export interface Train {
  rail: Rail;
  deed: Deed;
  /** Metres of its nose along the track; may be more than the track is long. */
  nose: number;
  v: number;
  running: boolean;
  /** Raised every time the whistle blows. */
  whistles: number;
}

/** Engine, tender and wagons: length of each with its coupling. */
export const TRAIN = [9.4, 6.2, 11.4, 11.4, 11.4, 11.4, 11.4];
export const TRAIN_LENGTH = TRAIN.reduce((a, b) => a + b, 0);
/** From here on events ahead are alive. */
const SEEN = 470;
/** Half of the car with a hand's breadth of air. */
const CAR_HALF = 1.15;
const CAR_NOSE = 2.3;

/** Everybody one meets on the road. They look out for the car by themselves, so nobody can be hit. */
export class Company {
  readonly vehicles: Vehicle[] = [];
  herd: Herd | null = null;
  train: Train | null = null;
  /** Raised with every honk of a car that lets the player pass. */
  honks = 0;
  /** Pitch of the latest one. */
  tone = 1;
  private readonly spot = newSample();
  private readonly done = new Set<number>();

  constructor(private readonly world: World) {}

  /** s = metres along the road, as the game knows it. */
  update(dt: number, car: Car, s: number) {
    const { deeds, road } = this.world.terrain;
    if (!deeds || dt <= 0) return;
    deeds.prepare(s + 1500);
    road.ensureLength(s + SEEN + 800);
    this.world.locate(car.position.x, car.position.z, this.spot);
    const u = this.spot.d < 60 ? this.spot.u : 60;
    this.meet(s);
    this.drive(dt, car, s, u);
    this.cross(dt, car, s);
    this.run(dt, s);
  }

  /** Those ahead appear beyond the haze, those left behind are forgotten. */
  private meet(s: number) {
    for (const d of this.world.terrain.deeds!.between(s - 30, s + SEEN)) {
      if (this.done.has(d.id) || d.from < s - 30) continue;
      if (d.kind === 'traffic') this.convoy(d);
      else if (d.kind === 'herd') this.herd = this.gather(d);
      else if (d.kind === 'train') this.train = { rail: d.rail!, deed: d, nose: -1, v: 0, running: false, whistles: 0 };
      else continue;
      this.done.add(d.id);
    }
    for (let i = this.vehicles.length - 1; i >= 0; i--) if (this.vehicles[i].s < s - 240 || this.vehicles[i].s > s + 900) this.forget(this.vehicles.splice(i, 1)[0].deed);
    if (this.herd && Math.abs(this.herd.deed.from - s) > 700) {
      this.done.delete(this.herd.deed.id);
      this.herd = null;
    }
    if (this.train && (this.train.deed.to < s - 400 || this.train.deed.from > s + 900)) {
      this.done.delete(this.train.deed.id);
      this.train = null;
    }
  }

  /** Coming back later one meets them again. */
  private forget(deed: Deed) {
    if (!this.vehicles.some((v) => v.deed === deed)) this.done.delete(deed.id);
  }

  private convoy(deed: Deed) {
    if (isColumn(this.world.seed, deed.id)) return this.column(deed);
    const rng = mulberry32(hashInts(this.world.seed, 1461, deed.id));
    const kinds = CONVOYS[Math.floor(rng() * CONVOYS.length)];
    // The first of them is the furthest ahead.
    kinds.forEach((kind, i) =>
      this.vehicles.push({ kind, s: deed.from + (kinds.length - 1 - i) * 48 + 12, u: -1.7, v: 0, aside: 0, rolled: 0, hue: rng(), yields: false, deed, end: deed.to - 14 - i * 16, greeted: false }),
    );
  }

  /** Five or six lorries in one paint, the first one with a flag. */
  private column(deed: Deed) {
    const rng = mulberry32(hashInts(this.world.seed, 1515, deed.id));
    const n = rng() < 0.5 ? 5 : 6;
    const hue = rng();
    const { crossings } = this.world.terrain;
    // Where they stop for good is never a bridge.
    let end = deed.to - 14;
    while (crossings?.busy(end - n * PARKED - 8, end + 8)) end -= 20;
    const list: Vehicle[] = Array.from({ length: n }, (_, i) => ({ kind: 'lorry', s: deed.from + (n - 1 - i) * SPACING + 12, u: -1.7, v: 0, aside: 0, rolled: rng() * 9, hue, yields: false, deed, end: end - i * PARKED, greeted: false, lead: i === 0, tone: 0.55 + 0.07 * ((i * 5) % 6) }));
    for (const v of list) v.rear = list[n - 1];
    this.vehicles.push(...list);
  }

  private drive(dt: number, car: Car, s: number, u: number) {
    const { road } = this.world.terrain;
    const h = road.at(road.heading, s);
    /** Speed of the player along the road. */
    const along = car.velocity.x * Math.sin(h) + car.velocity.z * Math.cos(h);
    for (const [i, v] of this.vehicles.entries()) {
      const spec = VEHICLES[v.kind];
      const gap = v.s - s;
      const hw = road.at(road.halfWidth, v.s);
      // How far they may leave the road for the player. On a bridge there is a railing.
      const narrow = this.world.terrain.crossings?.busy(v.s, v.s) ?? false;
      const rim = narrow ? hw + 0.6 - spec.half : hw + 2.6;
      const bend = Math.max(Math.abs(road.at(road.curvature, v.s)), Math.abs(road.at(road.curvature, v.s + 14)));
      // They start when the player comes into sight of them, and stop in the lay-by.
      // A lorry that has fallen behind the one before it steps on it.
      const late = v.rear && this.vehicles[i - 1]?.deed === v.deed ? clamp((this.vehicles[i - 1].s - v.s - SPACING + 4) * 0.45, 0, 3.5) : 0;
      let wanted = (v.rear ? v.rear.s - s : gap) < 340 ? Math.min(spec.speed + late, Math.sqrt(2.4 / Math.max(bend, 0.001)) + late) : 0;
      wanted = Math.min(wanted, Math.sqrt(Math.max(0, v.end - v.s) * 3));
      const ahead = this.vehicles[i - 1];
      // A column keeps room to slip in between, and closes up only where it parks.
      const keep = !v.rear ? 16 : ahead && ahead.end - ahead.s < 8 ? PARKED : SPACING - 16;
      if (ahead && ahead.deed === v.deed) wanted = Math.min(wanted, Math.max(0, (ahead.s - v.s - keep) * 0.7));
      v.v = approach(v.v, wanted, (wanted > v.v ? 2.2 : 4.5) * dt);

      const near = gap > -14 && gap < 34 + Math.max(0, along - v.v) * 1.6;
      // A parked column greets as well.
      if (near && (!v.yields || v.rear) && gap > 6 && along > v.v + 1 && !v.greeted) {
        v.greeted = true;
        this.tone = v.tone ?? 1;
        this.honks++;
      }
      v.yields = near || v.end - v.s < 30;
      let goal = v.yields ? -Math.min(hw - 0.1, rim) : -hw * 0.45;
      const clear = CAR_HALF + spec.half;
      const reach = spec.length / 2 + CAR_NOSE;
      const closing = Math.max(0, along - v.v);
      // The player heads right for it: further out, or across if the player is on the outside already.
      const danger = gap > -reach && gap < reach + 3 + closing * 1.1 && Math.abs(u - goal) < clear + 0.3;
      if (danger) goal = u >= -(hw + 0.4) ? Math.max(-rim, u - clear - 0.5) : u + clear + 0.5;
      const before = v.u;
      v.u = approach(v.u, goal, (danger ? 8 : 1.7) * dt);
      v.s += v.v * dt;
      // Whatever the player tries: there is always a gap.
      const lap = Math.abs(v.s - s) < reach && Math.abs(v.u - u) < clear;
      if (lap) {
        const back = v.s >= s ? s + reach - v.s : s - reach - v.s;
        const over = Math.sign(v.u - u || -1) * clear + u - v.u;
        if (Math.abs(over) < Math.abs(back) && Math.abs(v.u + over) < (narrow ? rim : hw + 3.2)) v.u += over;
        else {
          v.s += back;
          v.v = Math.max(v.v, along);
        }
      }
      v.aside += ((v.u - before) / dt - v.aside) * Math.min(1, dt * 6);
      v.rolled += v.v * dt;
    }
  }

  private gather(deed: Deed): Herd {
    const { road } = this.world.terrain;
    const rng = mulberry32(hashInts(this.world.seed, 1462, deed.id));
    const at = deed.to - 25;
    const h = road.at(road.heading, at);
    const side = deed.side;
    const [cx, cz] = [road.at(road.x, at), road.at(road.z, at)];
    const hw = road.at(road.halfWidth, at);
    const native = rng() < 0.5 ? 'cow' : 'sheep';
    const land = this.world.terrain.lands.hotAt(at);
    // A caravan in the desert, and in the jungle those for whom one waits gladly.
    const kind: Beast['kind'] = land === 'desert' ? 'camel' : land === 'jungle' ? 'elephant' : land === 'savanna' ? 'zebra' : native;
    const big = kind !== 'sheep';
    // Metres from one row to the next, and beside each other.
    const [deep, wide] = kind === 'elephant' ? [5.2, 4.6] : kind === 'camel' ? [4.6, 3.4] : kind === 'cow' || kind === 'zebra' ? [3.3, 3.4] : [2, 2.1];
    const beasts: Beast[] = [];
    const place = (u: number, along: number) => ({ x: cx + Math.cos(h) * u + Math.sin(h) * along, z: cz - Math.sin(h) * u + Math.cos(h) * along });
    const heading = h - (side * Math.PI) / 2;
    const n = kind === 'elephant' ? 4 + Math.floor(rng() * 3) : big ? 8 + Math.floor(rng() * 4) : 13 + Math.floor(rng() * 8);
    const row = kind === 'elephant' || kind === 'camel' ? 2 : big ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const back = 4.5 + Math.floor(i / row) * deep + rng() * 1.2;
      const along = ((i % row) - (row - 1) / 2) * wide + (rng() - 0.5) * 1.4;
      beasts.push({ kind, ...place(side * (hw + back), along), heading: heading + (rng() - 0.5), pace: 0, gait: rng() * 6, size: lerp(0.88, 1.12, rng()), mood: rng() * 10, left: hw * 2 + back + 7 + rng() * 9 });
    }
    const last = 4.5 + Math.ceil(n / row) * deep + 2.5;
    return { deed, beasts, herder: { ...place(side * (hw + last), -1.5), heading, pace: 0 }, walking: false, ox: -Math.cos(h) * side, oz: Math.sin(h) * side };
  }

  private cross(dt: number, car: Car, s: number) {
    const { herd } = this;
    if (!herd) return;
    const speed = car.velocity.length();
    const away = herd.deed.to - 25 - s;
    // They set out so that a quick car meets them in the middle of the road.
    if (!herd.walking && away > -20 && away < Math.min(300, 50 + speed * 8)) herd.walking = true;
    if (!herd.walking) return;
    const [dx, dz] = speed > 0.5 ? [car.velocity.x / speed, car.velocity.z / speed] : [Math.sin(car.heading), Math.cos(car.heading)];
    let rear = Infinity;
    for (const b of herd.beasts) {
      const px = b.x - car.position.x;
      const pz = b.z - car.position.z;
      /** Ahead of the car, and to the left of its path. */
      const ahead = px * dx + pz * dz;
      const aside = px * dz - pz * dx;
      const walk = b.kind === 'cow' ? 1.45 : 1.7;
      const toward = herd.ox * dz - herd.oz * dx;
      let wanted = b.left > 0 ? walk : 0;
      let heading = Math.atan2(herd.ox, herd.oz) + Math.sin(b.mood + b.left * 0.35) * 0.25;
      if (ahead > -CAR_NOSE - 0.6 && ahead < 7 + speed * 1.7 && speed > 0.8) {
        const room = CAR_HALF + 1.5;
        if (Math.abs(aside) < room + 0.6) {
          // In the way: runs out of it to the nearer side.
          const out = Math.abs(aside) < 0.4 ? Math.sign(toward || 1) : Math.sign(aside);
          heading = Math.atan2(dz * out, -dx * out);
          wanted = lerp(3.2, 7.5, clamp(speed / 22, 0, 1));
        } else if (aside * toward < 0 && Math.abs(aside) < room + 3) wanted = 0;
      }
      let turn = heading - b.heading;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      b.heading += clamp(turn, -(wanted > 2 ? 9 : 2.4) * dt, (wanted > 2 ? 9 : 2.4) * dt);
      b.pace += (wanted - b.pace) * Math.min(1, dt * (wanted > 2 ? 9 : 3));
      const mx = Math.sin(wanted > 2 ? heading : b.heading) * b.pace * dt;
      const mz = Math.cos(wanted > 2 ? heading : b.heading) * b.pace * dt;
      b.x += mx;
      b.z += mz;
      b.left -= mx * herd.ox + mz * herd.oz;
      if (b.pace > 0.05) b.gait += dt * (b.pace > 2 ? 9 + b.pace * 0.5 : 5);
      this.dodge(car, b);
      if (b.left > 0) rear = Math.min(rear, -b.left);
    }
    // Closer than this they do not stand to each other either.
    for (const [i, a] of herd.beasts.entries()) {
      for (let k = i + 1; k < herd.beasts.length; k++) {
        const b = herd.beasts[k];
        const [x, z] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(x, z) || 0.01;
        const room = a.kind === 'cow' ? 1.9 : 1.15;
        if (d >= room) continue;
        const push = ((room - d) / d) * Math.min(0.5, dt * 4);
        a.x -= x * push;
        a.z -= z * push;
        b.x += x * push;
        b.z += z * push;
      }
    }
    const { herder } = herd;
    let [mx, mz, n] = [0, 0, 0];
    for (const b of herd.beasts) if (b.left > 0) [mx, mz, n] = [mx + b.x, mz + b.z, n + 1];
    const wantX = n ? mx / n - herd.ox * 6 : herder.x;
    const wantZ = n ? mz / n - herd.oz * 6 : herder.z;
    const far = Math.hypot(wantX - herder.x, wantZ - herder.z);
    const close = Math.hypot(car.position.x - herder.x, car.position.z - herder.z) < 7 + speed * 0.8;
    herder.pace += ((far > 0.6 && !close ? Math.min(1.9, far) : 0) - herder.pace) * Math.min(1, dt * 4);
    if (far > 0.01) {
      herder.x += ((wantX - herder.x) / far) * herder.pace * dt;
      herder.z += ((wantZ - herder.z) / far) * herder.pace * dt;
    }
    this.dodge(car, herder);
  }

  /** Last resort: nobody ever stands inside the car. */
  private dodge(car: Car, b: { x: number; z: number }) {
    const h = car.heading;
    const px = b.x - car.position.x;
    const pz = b.z - car.position.z;
    const ahead = px * Math.sin(h) + pz * Math.cos(h);
    const aside = px * Math.cos(h) - pz * Math.sin(h);
    const half = CAR_HALF + 0.65;
    const nose = CAR_NOSE + 0.9;
    if (Math.abs(ahead) > nose || Math.abs(aside) > half) return;
    const out = (aside < 0 ? -1 : 1) * half - aside;
    b.x += Math.cos(h) * out;
    b.z -= Math.sin(h) * out;
  }

  private run(dt: number, s: number) {
    const { train } = this;
    if (!train) return;
    const { rail, deed } = train;
    const share = (s - deed.from) / (deed.to - deed.from);
    if (!train.running) {
      if (train.nose < 0 && share > -0.02 && share < 0.35) {
        train.running = true;
        train.nose = 0;
        // As fast as a good driver on this piece of road.
        train.v = clamp((rail.length / (deed.to - deed.from)) * 23.5, 15, 27);
        train.whistles++;
      } else if (train.nose > 0 && s < deed.from - 120) train.nose = -1;
      return;
    }
    const base = clamp((rail.length / (deed.to - deed.from)) * 23.5, 15, 27);
    const lead = train.nose - share * rail.length;
    // A little sporting: it does not run away and does not give up.
    train.v = approach(train.v, base * (lead > 45 ? 0.84 : lead < -45 ? 1.13 : 1), 2 * dt);
    const before = train.nose;
    train.nose += train.v * dt;
    if (before < rail.length * 0.55 && train.nose >= rail.length * 0.55) train.whistles++;
    if (train.nose > rail.length + TRAIN_LENGTH + 20) train.running = false;
  }
}
