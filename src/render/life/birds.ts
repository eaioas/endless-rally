import { BufferAttribute, BufferGeometry, DoubleSide, IcosahedronGeometry, MeshLambertMaterial, type InstancedMesh, type Vector3 } from 'three';
import type { Car } from '../../physics/car';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { merge, paint } from '../shapes';
import { box } from './species';
import { Troupe } from './troupe';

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
}

/** Birds sit in the fields and take off before the car; one flock always wheels above the road ahead. */
export class Birds extends Troupe {
  readonly list: Bird[] = [];
  private readonly flying: InstancedMesh;
  private readonly sitting: InstancedMesh;
  private readonly flock = { x: 0, z: 0, on: false };

  constructor(world: World, base: Vector3) {
    super(world, base);
    const wing = new BufferGeometry();
    wing.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.16, 0.62, 0, -0.06, 0, 0, -0.14, 0, 0, 0.16, 0, 0, -0.14, -0.62, 0, -0.06, 0, 0.03, 0.3, 0.06, 0, -0.26, -0.06, 0, -0.26]), 3));
    wing.computeVertexNormals();
    this.flying = this.make(
      paint(wing, 0x2c333b),
      70,
      weave(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), {
        key: 'bird',
        far: true,
        bright: true,
        vertexBody: 'transformed.y += abs(position.x) * sin(uTime * 13.0 + instanceMatrix[3].x * 3.0 + instanceMatrix[3].z) * 0.75;',
      }),
      false,
    );
    this.sitting = this.make(merge([paint(new IcosahedronGeometry(0.12, 0).scale(0.8, 0.8, 1.3).translate(0, 0.14, 0), 0x2c333b), box(0.08, 0.1, 0.1, 0, 0.25, 0.12, 0x2c333b), box(0.03, 0.03, 0.08, 0, 0.25, 0.2, 0xd9a13a)]), 70, this.hard, false);
  }

  /** hidden = night or storm: nobody flies. */
  update(dt: number, car: Car, time: number, hidden: boolean) {
    let sat = 0;
    let flew = 0;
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
      const mesh = b.up > 0 ? this.flying : this.sitting;
      const n = b.up > 0 ? flew++ : sat++;
      if (n >= 60) continue;
      const turn = b.up > 0 ? Math.atan2(b.vx, b.vz) : (b.x * 7.3) % 6.28;
      this.m.compose(this.p.set(b.x - this.base.x, b.y, b.z - this.base.z), this.q.setFromEuler(this.e.set(0, turn, 0)), this.s.setScalar(1));
      mesh.setMatrixAt(n, this.m);
    }
    // One flock always wheels high above the road ahead.
    if (!hidden) {
      const far = Math.hypot(this.flock.x - car.position.x, this.flock.z - car.position.z);
      if (!this.flock.on || far > 420) {
        this.flock.on = true;
        this.flock.x = car.position.x + (Math.random() - 0.5) * 220;
        this.flock.z = car.position.z + 220 + Math.random() * 120;
      }
      for (let i = 0; i < 11 && flew < 70; i++) {
        const a = time * 0.32 + i * 0.16 + Math.sin(i * 5) * 0.2;
        const r = 34 + Math.sin(i * 2.3) * 9;
        const x = this.flock.x + Math.sin(a) * r;
        const z = this.flock.z + Math.cos(a) * r;
        const y = car.position.y + 34 + Math.sin(time * 0.5 + i) * 3 + (i % 3) * 2;
        this.m.compose(this.p.set(x - this.base.x, y, z - this.base.z), this.q.setFromEuler(this.e.set(0, a + Math.PI / 2, 0.25)), this.s.setScalar(1.5));
        this.flying.setMatrixAt(flew++, this.m);
      }
    }
    this.flush(this.flying, Math.min(flew, 70));
    this.flush(this.sitting, Math.min(sat, 60));
  }
}
