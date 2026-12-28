import { BoxGeometry, Color, IcosahedronGeometry, MeshLambertMaterial, type InstancedMesh, type Vector3 } from 'three';
import { clamp } from '../../core/rng';
import type { Car } from '../../physics/car';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { merge, paint } from '../shapes';
import { box } from './species';
import { Troupe } from './troupe';

export interface Person {
  x: number;
  z: number;
  y: number;
  homeX: number;
  homeZ: number;
  heading: number;
  phase: number;
  flag: boolean;
  shirt: Color;
  size: number;
  stretch: number;
  /** Has work to do: does not jump or step back by himself. */
  calm?: boolean;
}

export const SHIRTS = [0xd8382b, 0xf7c92b, 0x2f78c4, 0xf4f1e6, 0x3f9a5c, 0xe07a2f, 0x8a4fa0, 0x2b3a44, 0x58b7c9];

/** Spectators: they jump and wave when the car is near, and step back when it comes too close. */
export class Crowd extends Troupe {
  readonly list: Person[] = [];
  /** How close the nearest cheering people are, 0..1, for the sound. */
  cheer = 0;
  private readonly meshes: Record<'rest' | 'shirt' | 'arms' | 'stick' | 'flag', InstancedMesh>;

  constructor(world: World, base: Vector3) {
    super(world, base);
    const skin = 0xe8b48e;
    this.meshes = {
      rest: this.make(merge([box(0.13, 0.78, 0.15, 0.09, 0.39, 0, 0x34414d), box(0.13, 0.78, 0.15, -0.09, 0.39, 0, 0x34414d), paint(new IcosahedronGeometry(0.135, 0).translate(0, 1.6, 0), skin), box(0.26, 0.09, 0.26, 0, 1.72, 0, 0x4a3426)]), 420),
      shirt: this.make(paint(new BoxGeometry(0.42, 0.66, 0.24).translate(0, 1.12, 0), 0xffffff), 420),
      arms: this.make(merge([1, -1].flatMap((s) => [paint(new BoxGeometry(0.1, 0.62, 0.11).rotateZ(-s * 0.35).translate(s * 0.34, 1.68, 0), 0xffffff), box(0.1, 0.1, 0.1, s * 0.46, 2.02, 0, skin)])), 420, this.hard, false),
      stick: this.make(paint(new BoxGeometry(0.03, 1.5, 0.03).translate(0.42, 2.3, 0), 0x6d6f70), 120, this.hard, false),
      flag: this.make(
        paint(new BoxGeometry(0.95, 0.6, 0.02, 6, 1, 1).translate(0.9, 2.72, 0), 0xffffff),
        120,
        weave(new MeshLambertMaterial({ vertexColors: true }), {
          key: 'flag',
          vertexBody: 'float loose = (position.x - 0.42); transformed.z += sin(position.x * 6.0 - uTime * 9.0 + instanceMatrix[3].x) * loose * 0.2; transformed.y -= loose * loose * 0.12;',
        }),
        false,
      ),
    };
  }

  update(dt: number, car: Car, time: number) {
    let n = 0;
    let flags = 0;
    this.cheer = 0;
    for (const p of this.list) {
      const dx = p.x - car.position.x;
      const dz = p.z - car.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 230 || n >= 420) continue;
      // Step back from a car that comes too close, return when it has gone.
      if (p.calm) p.y = 0;
      else if (d < 7.5) {
        const v = Math.min(16, 6 + car.velocity.length()) * dt;
        p.x += (dx / Math.max(d, 0.1)) * v;
        p.z += (dz / Math.max(d, 0.1)) * v;
        p.y = 0;
      } else if (d > 16) {
        p.x += (p.homeX - p.x) * Math.min(1, dt * 0.9);
        p.z += (p.homeZ - p.z) * Math.min(1, dt * 0.9);
        if (Math.abs(p.homeX - p.x) + Math.abs(p.homeZ - p.z) > 0.05) p.y = 0;
      }
      if (p.y === 0) p.y = this.world.height(p.x, p.z);
      const joy = p.calm ? 0 : clamp((62 - d) / 30, 0, 1);
      this.cheer = Math.max(this.cheer, joy);
      const beat = time * 7.5 + p.phase;
      const jump = Math.max(0, Math.sin(beat)) * 0.24 * joy;
      const look = p.calm ? p.heading : d < 90 ? Math.atan2(-dx, -dz) : p.heading;
      this.m.compose(this.p.set(p.x - this.base.x, p.y + jump, p.z - this.base.z), this.q.setFromEuler(this.e.set(0, look, Math.sin(time * 1.3 + p.phase) * 0.04)), this.s.setScalar(p.size));
      this.meshes.rest.setMatrixAt(n, this.m);
      this.meshes.shirt.setMatrixAt(n, this.m);
      this.meshes.shirt.setColorAt(n, p.shirt);
      if (joy > 0.3 || p.flag) this.meshes.arms.setMatrixAt(n, this.m);
      else this.meshes.arms.setMatrixAt(n, this.m2.makeScale(0, 0, 0));
      this.meshes.arms.setColorAt(n, p.shirt);
      if (p.flag && flags < 120) {
        this.meshes.stick.setMatrixAt(flags, this.m);
        this.meshes.flag.setMatrixAt(flags, this.m);
        this.meshes.flag.setColorAt(flags, this.c.setHex(SHIRTS[Math.floor(p.phase * 7) % SHIRTS.length]));
        flags++;
      }
      n++;
    }
    this.flush(this.meshes.rest, n);
    this.flush(this.meshes.shirt, n);
    this.flush(this.meshes.arms, n);
    this.flush(this.meshes.flag, flags);
    this.flush(this.meshes.stick, flags);
  }
}
