import { BoxGeometry, type InstancedMesh, type Vector3 } from 'three';
import { STRETCH } from '../../world/props';
import type { World } from '../../world/world';
import { merge, paint } from '../shapes';
import { Troupe } from './troupe';

/** Turning sails of the windmills; the mills themselves stand among the props. */
export class Sails extends Troupe {
  private readonly sails: InstancedMesh;

  constructor(world: World, base: Vector3) {
    super(world, base);
    const blade = (turn: number) => paint(new BoxGeometry(0.16, 3.6, 0.08).translate(0, 2, 0).rotateZ(turn), 0x5b4232);
    const cloth = (turn: number) => paint(new BoxGeometry(0.85, 2.9, 0.04).translate(0.42, 2.3, 0).rotateZ(turn), 0xf0e6d0);
    this.sails = this.make(merge([0, 1, 2, 3].flatMap((i) => [blade((i * Math.PI) / 2), cloth((i * Math.PI) / 2)])), 12);
  }

  update(x: number, z: number, time: number) {
    let n = 0;
    const here = Math.floor(this.world.terrain.road.indexAtZ(z) / STRETCH);
    for (let k = Math.max(0, here - 4); k <= here + 5; k++) {
      for (const p of this.world.stretchProps(k)) {
        if (p.kind !== 'mill' || n >= 12 || Math.hypot(p.x - x, p.z - z) > 600) continue;
        const sin = Math.sin(p.turn);
        const cos = Math.cos(p.turn);
        this.p.set(p.x + sin * 2.62 - this.base.x, p.y + 6.24, p.z + cos * 2.62 - this.base.z);
        this.m.compose(this.p, this.q.setFromEuler(this.e.set(0, p.turn, time * 0.55 + p.tint * 6, 'YXZ')), this.s.setScalar(1));
        this.sails.setMatrixAt(n++, this.m);
      }
    }
    this.flush(this.sails, n);
  }
}
