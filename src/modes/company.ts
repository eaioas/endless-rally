import { approach, clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import type { Car } from '../physics/car';
import type { Deed } from '../world/deeds';
import type { Rail } from '../world/earthworks';
import { newSample } from '../world/terrain';
import type { World } from '../world/world';

export type VehicleKind = 'tractor' | 'truck' | 'bus' | 'van';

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
}

export const VEHICLES: Record<VehicleKind, { length: number; half: number; speed: number }> = {
  tractor: { length: 7.6, half: 1.1, speed: 6.5 },
  truck: { length: 6.8, half: 1.1, speed: 11.5 },
  bus: { length: 8.2, half: 1.15, speed: 12.5 },
  van: { length: 4.6, half: 0.95, speed: 14 },
};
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
    const rng = mulberry32(hashInts(this.world.seed, 1461, deed.id));
    const kinds = CONVOYS[Math.floor(rng() * CONVOYS.length)];
    // The first of them is the furthest ahead.
    kinds.forEach((kind, i) =>
      this.vehicles.push({ kind, s: deed.from + (kinds.length - 1 - i) * 48 + 12, u: -1.7, v: 0, aside: 0, rolled: 0, hue: rng(), yields: false, deed, end: deed.to - 14 - i * 16, greeted: false }),
    );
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
      let wanted = gap < 340 ? Math.min(spec.speed, Math.sqrt(2.4 / Math.max(bend, 0.001))) : 0;
      wanted = Math.min(wanted, Math.sqrt(Math.max(0, v.end - v.s) * 3));
      const ahead = this.vehicles[i - 1];
      if (ahead && ahead.deed === v.deed) wanted = Math.min(wanted, Math.max(0, (ahead.s - v.s - 16) * 0.7));
      v.v = approach(v.v, wanted, (wanted > v.v ? 2.2 : 4.5) * dt);

      const near = gap > -14 && gap < 34 + Math.max(0, along - v.v) * 1.6;
      if (near && !v.yields && gap > 6 && along > v.v + 1 && !v.greeted) {
        v.greeted = true;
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
