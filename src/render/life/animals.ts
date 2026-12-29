import { Color, type InstancedMesh, type Vector3 } from 'three';
import { clamp, lerp } from '../../core/rng';
import type { Beast } from '../../modes/company';
import type { Car } from '../../physics/car';
import type { World } from '../../world/world';
import { makeSpecies, type SpeciesName } from './species';
import { Troupe } from './troupe';

export interface Animal {
  kind: SpeciesName;
  x: number;
  z: number;
  y: number;
  heading: number;
  /** Direction away from the road: the only way it will ever run. */
  out: number;
  fear: number;
  gait: number;
  pace: number;
  size: number;
  mood: number;
  stretch: number;
  tame: boolean;
  /** Seals flee into the water, and there they stay. */
  hole?: { x: number; z: number };
  gone?: boolean;
}

const LIMIT = 48;
const KINDS: SpeciesName[] = ['deer', 'fox', 'hare', 'cow', 'sheep', 'camel', 'elephant', 'monkey', 'goat', 'bear', 'seal', 'giraffe', 'zebra', 'antelope', 'lion', 'lioness'];

/** Herds graze, wild animals run from the car, always away from the road. */
export class Animals extends Troupe {
  readonly list: Animal[] = [];
  private readonly count: Record<SpeciesName, number> = { deer: 0, fox: 0, hare: 0, cow: 0, sheep: 0, camel: 0, elephant: 0, monkey: 0, goat: 0, bear: 0, seal: 0, giraffe: 0, zebra: 0, antelope: 0, lion: 0, lioness: 0 };
  private readonly species = makeSpecies();
  private readonly meshes: Record<SpeciesName, { body: InstancedMesh; legs: InstancedMesh }>;

  constructor(world: World, base: Vector3) {
    super(world, base);
    this.meshes = Object.fromEntries(
      (Object.keys(this.species) as SpeciesName[]).map((k) => [k, { body: this.make(this.species[k].body, LIMIT), legs: this.make(this.species[k].leg, LIMIT * 4) }]),
    ) as unknown as Record<SpeciesName, { body: InstancedMesh; legs: InstancedMesh }>;
  }

  /** led = animals that walk by themselves, see modes/company. */
  update(dt: number, car: Car, time: number, led: readonly Beast[]) {
    const { count } = this;
    for (const k of KINDS) count[k] = 0;
    const speed = car.velocity.length();
    for (const a of this.list) {
      if (a.gone) continue;
      const sp = this.species[a.kind];
      const dx = a.x - car.position.x;
      const dz = a.z - car.position.z;
      const d = Math.hypot(dx, dz);
      // A fast car is noticed from further away, so nobody is ever run over.
      if (d < sp.shy + speed * (a.tame ? 0.25 : 0.75) && speed > 2 && sp.run > 0) a.fear = Math.max(a.fear, a.tame ? 1.2 : 4.5);
      a.fear = Math.max(0, a.fear - dt);
      let wanted = 0;
      if (a.fear > 0) {
        wanted = sp.run;
        const [hx, hz] = a.hole ? [a.hole.x - a.x, a.hole.z - a.z] : [0, 0];
        if (a.hole && Math.hypot(hx, hz) < 0.7) {
          a.gone = true;
          continue;
        }
        let turn = (a.hole ? Math.atan2(hx, hz) : a.out + Math.sin(a.mood) * 0.35) - a.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        a.heading += clamp(turn, -7 * dt, 7 * dt);
      } else if (a.tame && sp.run > 0 && Math.sin(time * 0.21 + a.mood * 3) > 0.55) {
        wanted = 0.45;
        a.heading += Math.sin(time * 0.13 + a.mood) * dt * 0.4;
      }
      // Nobody runs through a wall or over a cliff: there they stop and wait until the car is gone.
      if (wanted > 1) {
        const [nx, nz, s] = [a.x + Math.sin(a.heading) * 2.5, a.z + Math.cos(a.heading) * 2.5, this.world.routeAt(a.z)];
        const { city, crossings } = this.world.terrain;
        if (city.taken(nx, nz, s, 0.6) || (crossings?.gorgeAt(nx, nz, s, 2) && !crossings.gorgeAt(a.x, a.z, s, -8))) wanted = a.pace = 0;
      }
      a.pace += (wanted - a.pace) * Math.min(1, dt * 5);
      if (a.pace > 0.05) {
        a.x += Math.sin(a.heading) * a.pace * dt;
        a.z += Math.cos(a.heading) * a.pace * dt;
        a.y = this.world.height(a.x, a.z);
        a.gait += dt * (a.pace > 2 ? 9 + a.pace * 0.5 : 5);
      }
      if (d < 260) this.show(a, a.y, time);
    }
    for (const b of led) if (Math.hypot(b.x - car.position.x, b.z - car.position.z) < 380) this.show(b, this.world.height(b.x, b.z), time);
    for (const k of KINDS) {
      this.flush(this.meshes[k].body, count[k]);
      this.flush(this.meshes[k].legs, count[k] * 4);
    }
  }

  private show(a: Beast | Animal, y: number, time: number) {
    const n = this.count[a.kind];
    if (n >= LIMIT) return;
    this.count[a.kind]++;
    const sp = this.species[a.kind];
    const { body, legs: limbs } = this.meshes[a.kind];
    const hop = a.pace > 2 ? Math.abs(Math.sin(a.gait * 0.5)) * sp.leap : 0;
    const nod = a.pace < 0.1 ? 0.05 + 0.05 * Math.sin(time * 0.8 + a.mood) : a.pace > 2 ? Math.sin(a.gait) * 0.12 : 0;
    this.p.set(a.x - this.base.x, y + hop, a.z - this.base.z);
    this.m.compose(this.p, this.q.setFromEuler(this.e.set(nod, a.heading, 0, 'YXZ')), this.s.setScalar(a.size));
    body.setMatrixAt(n, this.m);
    if (a.kind === 'hare') this.c.setHex(0xb49a7c).lerp(new Color(0xffffff), this.world.climate.winter(this.world.routeAt(a.z)));
    else this.c.setScalar(lerp(0.88, 1.08, (a.mood * 0.37) % 1));
    body.setColorAt(n, this.c);
    sp.hips.forEach(([hx, hy, hz], i) => {
      const swing = Math.sin(a.gait + (sp.leap > 0.3 ? (i < 2 ? 0 : 2.4) : i === 0 || i === 3 ? 0 : Math.PI)) * Math.min(0.85, a.pace * 0.16);
      this.m2.compose(this.p.set(hx, hy, hz), this.q.setFromEuler(this.e.set(swing, 0, 0)), this.s.setScalar(1)).premultiply(this.m);
      limbs.setMatrixAt(n * 4 + i, this.m2);
      limbs.setColorAt(n * 4 + i, this.c);
    });
  }
}
