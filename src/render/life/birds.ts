import { BufferAttribute, BufferGeometry, Color, DoubleSide, IcosahedronGeometry, MeshLambertMaterial, type InstancedMesh, type Vector3 } from 'three';
import type { Car } from '../../physics/car';
import type { Tunnel } from '../../world/canyon';
import { landMix } from '../../world/lands';
import type { World } from '../../world/world';
import type { Touch } from '../../world/year';
import { weave } from '../atmosphere';
import { merge, paint } from '../shapes';
import { box } from './species';
import { Troupe } from './troupe';
import { wildLand } from './wild';

export interface Bird {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** 0 = sitting on the ground. */
  up: number;
  stretch: number;
  /** One of PARROTS, GULL or PIGEON; without it the bird is black. */
  hue?: number;
}

export const PARROTS = [0xe8372c, 0x2f7fe0, 0x38b04a, 0xf6b81e].map((c) => new Color(c));
/** Numbers for birds that are no parrots: every third of them wears the second colour. */
export const GULL = 9;
export const PIGEON = 10;
const GULLS = [0xf2f5f6, 0xc4ced4].map((c) => new Color(c));
const PIGEONS = [0x8b97a3, 0x5f6b7a].map((c) => new Color(c));
/** Bats: pale enough to be seen in the light of the lamps, dark against the sky. */
const SAVANNA = landMix({ savanna: 1 });
const FUR = new Color(0xc9b39e);
const DUSK = new Color(0x3a302b);

/** Birds sit in the fields and take off before the car; one flock always wheels above the road ahead. */
export class Birds extends Troupe {
  readonly list: Bird[] = [];
  private readonly flying: InstancedMesh;
  private readonly sitting: InstancedMesh;
  /** The same two for those with colours. */
  private readonly bright: { flying: InstancedMesh; sitting: InstancedMesh };
  private readonly flock = { x: 0, z: 0, on: false };
  /** Eagles over a canyon, and the place on the road above which they circle. */
  private readonly eagles: InstancedMesh;
  private nest = -Infinity;
  private readonly touch: Touch = { bloom: 0, heat: 0, bare: 0, thaw: 0, melt: 0, rains: 0 };
  /** Geese on their way south or back: where the first one flies, and how long until the next ones come. */
  private readonly wedge = { x: 0, z: 0, way: 0, left: 0, wait: 25, many: 0 };
  /** Raised when geese pass overhead: they are heard. */
  honk: { x: number; z: number } | null = null;
  /** They sleep under the roof of the next tunnel and leave it in front of the car. */
  private colony: Tunnel | null = null;
  private bats: { s: number; u: number; h: number; flown: number; beat: number }[] = [];

  constructor(world: World, base: Vector3) {
    super(world, base);
    const wing = new BufferGeometry();
    wing.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.16, 0.62, 0, -0.06, 0, 0, -0.14, 0, 0, 0.16, 0, 0, -0.14, -0.62, 0, -0.06, 0, 0.03, 0.3, 0.06, 0, -0.26, -0.06, 0, -0.26]), 3));
    wing.computeVertexNormals();
    const flap = weave(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), {
        key: 'bird',
        far: true,
        bright: true,
        vertexBody: 'transformed.y += abs(position.x) * sin(uTime * 13.0 + instanceMatrix[3].x * 3.0 + instanceMatrix[3].z) * 0.75;',
      });
    const body = (color: number) => merge([paint(new IcosahedronGeometry(0.12, 0).scale(0.8, 0.8, 1.3).translate(0, 0.14, 0), color), box(0.08, 0.1, 0.1, 0, 0.25, 0.12, color), box(0.03, 0.03, 0.08, 0, 0.25, 0.2, 0xd9a13a)]);
    const parrot = wing.clone();
    this.flying = this.make(paint(wing, 0x2c333b), 70, flap, false);
    this.sitting = this.make(body(0x2c333b), 70, this.hard, false);
    const broad = new BufferGeometry();
    // Two wings with a bend, a wedge of a tail and a body between them.
    broad.setAttribute('position', new BufferAttribute(new Float32Array([
      0.08, 0, 0.24, 0.62, 0.05, 0.2, 0.08, 0, -0.2, 0.62, 0.05, 0.2, 0.62, 0.05, -0.18, 0.08, 0, -0.2, 0.62, 0.05, 0.2, 1.25, 0, -0.06, 0.62, 0.05, -0.18,
      -0.08, 0, 0.24, -0.08, 0, -0.2, -0.62, 0.05, 0.2, -0.62, 0.05, 0.2, -0.08, 0, -0.2, -0.62, 0.05, -0.18, -0.62, 0.05, 0.2, -0.62, 0.05, -0.18, -1.25, 0, -0.06,
      0, 0.03, 0.5, 0.1, 0, -0.2, -0.1, 0, -0.2, 0, 0, -0.15, 0.2, 0, -0.55, -0.2, 0, -0.55,
    ]), 3));
    broad.computeVertexNormals();
    const soar = weave(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), { key: 'eagle', far: true, bright: true, vertexBody: 'transformed.y += abs(position.x) * (0.14 + 0.1 * sin(uTime * 1.3 + instanceMatrix[3].y));' });
    this.eagles = this.make(paint(broad, 0x4a3524), 4, soar, false);
    this.bright = { flying: this.make(paint(parrot, 0xffffff), 70, flap, false), sitting: this.make(body(0xffffff), 70, this.hard, false) };
  }

  /** Three eagles over the canyon. They are passed below, and wait again further on. Those over the gorge of a bridge (at `over`) stay there. */
  private circle(there: boolean, s: number, time: number, over = NaN) {
    const { road } = this.world.terrain;
    if (there && over === over) this.nest = over;
    else if (there && (s > this.nest + 30 || s < this.nest - 260)) this.nest = s + 150;
    if (!there) this.nest = -Infinity;
    const n = there ? 3 : 0;
    for (let i = 0; i < n; i++) {
      const a = time * (0.26 - i * 0.03) + i * 2.3;
      const r = 13 + i * 7;
      const y = road.at(road.y, this.nest) + 33 + i * 7 + Math.sin(time * 0.3 + i * 2) * 2;
      this.m.compose(this.p.set(road.at(road.x, this.nest) + Math.sin(a) * r - this.base.x, y, road.at(road.z, this.nest) + Math.cos(a) * r - this.base.z), this.q.setFromEuler(this.e.set(0, a + Math.PI / 2, 0.32)), this.s.setScalar(2.3 - i * 0.2));
      this.eagles.setMatrixAt(i, this.m);
    }
    this.flush(this.eagles, n);
  }

  /** Bats wake up when the car comes in, stream out ahead of it and scatter in the light. */
  private leave(dt: number, car: Car, time: number, s: number, drawn: number): number {
    const { road, canyon } = this.world.terrain;
    const next = canyon.near(s - 4, s + 60).next().value ?? null;
    if (next && next !== this.colony) {
      this.colony = next;
      this.bats = Array.from({ length: 16 }, () => ({ s: next.from + 10 + Math.random() * Math.max(4, next.to - next.from - 16), u: (Math.random() - 0.5) * 5, h: 5 + Math.random() * 1.3, flown: 0, beat: Math.random() * 6 }));
    }
    for (const b of this.bats) {
      if (b.flown === 0 && s < b.s - 17) continue;
      b.flown += dt;
      if (b.flown > 5 || drawn >= 60) continue;
      const out = b.s > this.colony!.to;
      b.s += Math.max(10, car.velocity.length() * 0.94 + 3.5) * dt * Math.min(1, b.flown * 2);
      b.u += (Math.sin(time * 6 + b.beat) * 3.4 + (out ? Math.sign(b.u) * 5 : -b.u * 0.8)) * dt;
      b.h += (out ? 7 : Math.sin(time * 8 + b.beat * 2) * 2.2 + (3.5 - b.h) * 1.7) * dt;
      const h = road.at(road.heading, b.s);
      this.m.compose(this.p.set(road.at(road.x, b.s) + Math.cos(h) * b.u - this.base.x, road.at(road.y, b.s) + b.h, road.at(road.z, b.s) - Math.sin(h) * b.u - this.base.z), this.q.setFromEuler(this.e.set(0, h, Math.sin(time * 5 + b.beat) * 0.5)), this.s.setScalar(1.35));
      this.bright.flying.setMatrixAt(drawn, this.m);
      this.bright.flying.setColorAt(drawn++, out ? DUSK : FUR);
    }
    return drawn;
  }

  /** In autumn and in spring a wedge of geese crosses the road every other minute, high above it. */
  private migrate(dt: number, car: Car, time: number, s: number, drawn: number): number {
    const { wedge: w } = this;
    const { climate, terrain } = this.world;
    if (w.left <= 0) {
      w.wait -= dt;
      if (w.wait > 0) return drawn;
      w.wait = 70 + Math.random() * 90;
      const season = climate.seasonAt(s);
      if ((season !== 'autumn' && season !== 'spring') || !wildLand(terrain.lands.at(s))) return drawn;
      // From one side to the other, ahead of the car.
      const side = Math.random() < 0.5 ? 1 : -1;
      w.many = 9 + Math.floor(Math.random() * 7);
      w.way = -side * (Math.PI / 2) + (season === 'autumn' ? -0.5 : 0.5) * side;
      Object.assign(w, { x: car.position.x + side * 150, z: car.position.z + 70 + car.velocity.length() * 8.5, left: 26 });
    }
    w.left -= dt;
    const [sin, cos] = [Math.sin(w.way), Math.cos(w.way)];
    w.x += sin * 14 * dt;
    w.z += cos * 14 * dt;
    if (w.left < 23 && Math.sin(time * 1.1) > 0.985) this.honk = { x: w.x, z: w.z };
    for (let i = 0; i < w.many && drawn < 70; i++) {
      const row = Math.ceil(i / 2);
      const [back, left] = [row * 4.4, (i % 2 ? 1 : -1) * row * 3.6 + Math.sin(time * 0.7 + i) * 0.4];
      this.m.compose(this.p.set(w.x - sin * back + cos * left - this.base.x, car.position.y + 29 + Math.sin(time * 0.6 + i) * 0.7, w.z - cos * back - sin * left - this.base.z), this.q.setFromEuler(this.e.set(0, w.way, 0)), this.s.setScalar(4.4));
      this.flying.setMatrixAt(drawn++, this.m);
    }
    return drawn;
  }

  /** hidden = night or storm: nobody flies. */
  update(dt: number, car: Car, time: number, hidden: boolean) {
    let sat = 0;
    let flew = 0;
    let brightSat = 0;
    let brightFlew = 0;
    const speed = car.velocity.length();
    for (const b of this.list) {
      const dx = b.x - car.position.x;
      const dz = b.z - car.position.z;
      const d = Math.hypot(dx, dz);
      if (b.up === 0 && d < 26 + speed * 0.6) {
        b.up = 0.01;
        const a = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.9;
        const v = 8 + Math.random() * 4;
        b.vx = Math.sin(a) * v + car.velocity.x * 0.25;
        b.vz = Math.cos(a) * v + car.velocity.z * 0.25;
        b.vy = 4 + Math.random() * 3;
      }
      if (b.up > 0) {
        b.up += dt;
        b.vy += (1.6 - b.vy) * dt * 0.5;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
      }
      if (hidden || d > 300 || b.up > 14) continue;
      const parrot = b.hue !== undefined;
      const { flying, sitting } = parrot ? this.bright : { flying: this.flying, sitting: this.sitting };
      const mesh = b.up > 0 ? flying : sitting;
      const n = parrot ? (b.up > 0 ? brightFlew++ : brightSat++) : b.up > 0 ? flew++ : sat++;
      if (n >= 60) continue;
      const turn = b.up > 0 ? Math.atan2(b.vx, b.vz) : (b.x * 7.3) % 6.28;
      this.m.compose(this.p.set(b.x - this.base.x, b.y, b.z - this.base.z), this.q.setFromEuler(this.e.set(0, turn, 0)), this.s.setScalar(parrot ? 1.25 : 1));
      mesh.setMatrixAt(n, this.m);
      if (b.hue === GULL || b.hue === PIGEON) mesh.setColorAt(n, (b.hue === GULL ? GULLS : PIGEONS)[n % 3 ? 0 : 1]);
      else if (parrot) mesh.setColorAt(n, PARROTS[(b.hue! + (n % 5 === 0 ? 1 : 0)) % PARROTS.length]);
    }
    const s = this.world.routeAt(car.position.z);
    brightFlew = this.leave(dt, car, time, s, brightFlew);
    const bridge = this.world.terrain.crossings?.bridgesBetween(s - 120, s + 280).next().value;
    // Vultures over the savanna know that it pays to be patient.
    const soaring = this.world.terrain.canyon.share(s) > 0.6 || this.world.terrain.lands.value(s, SAVANNA) > 0.6 || (bridge !== undefined && this.world.climate.winter(s) < 0.5);
    this.circle(soaring && !hidden, s, time, bridge ? (bridge.from + bridge.to) / 2 : NaN);
    // Over the ice only gulls fly, in summer and around a ship.
    const { sea } = this.world.terrain;
    const icy = sea.share(s) > 0.5;
    const wreck = icy ? sea.wreckAt(s) : null;
    const gulls = icy && (this.world.climate.touch(s, this.touch).melt > 0.3 || (wreck !== null && Math.abs(wreck.s - s) < 350));
    // One flock always wheels high above the road ahead.
    if (!hidden && !soaring && (!icy || gulls)) {
      const far = Math.hypot(this.flock.x - car.position.x, this.flock.z - car.position.z);
      if (!this.flock.on || far > 420) {
        this.flock.on = true;
        this.flock.x = car.position.x + (Math.random() - 0.5) * 220;
        this.flock.z = car.position.z + 220 + Math.random() * 120;
      }
      for (let i = 0; i < 11 && flew < 70 && brightFlew < 60; i++) {
        const a = time * 0.32 + i * 0.16 + Math.sin(i * 5) * 0.2;
        const r = 34 + Math.sin(i * 2.3) * 9;
        const x = this.flock.x + Math.sin(a) * r;
        const z = this.flock.z + Math.cos(a) * r;
        const y = car.position.y + 34 + Math.sin(time * 0.5 + i) * 3 + (i % 3) * 2;
        this.m.compose(this.p.set(x - this.base.x, y, z - this.base.z), this.q.setFromEuler(this.e.set(0, a + Math.PI / 2, 0.25)), this.s.setScalar(1.5));
        if (!icy) this.flying.setMatrixAt(flew++, this.m);
        else {
          this.bright.flying.setColorAt(brightFlew, GULLS[i % 3 ? 0 : 1]);
          this.bright.flying.setMatrixAt(brightFlew++, this.m);
        }
      }
    }
    if (this.world.terrain.lands.varied && !hidden && dt > 0) flew = this.migrate(dt, car, time, s, Math.min(flew, 70));
    this.flush(this.flying, Math.min(flew, 70));
    this.flush(this.sitting, Math.min(sat, 60));
    this.flush(this.bright.flying, Math.min(brightFlew, 60));
    this.flush(this.bright.sitting, Math.min(brightSat, 60));
  }
}
