import { IcosahedronGeometry, MeshLambertMaterial, type InstancedMesh, type Vector3 } from 'three';
import { STRETCH, type PropKind } from '../../world/props';
import type { SeasonMix } from '../../world/climate';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { merge, paint } from '../shapes';
import { Troupe } from './troupe';

/** Top of the chimney of every kind of house: to the left, up, forward. */
const CHIMNEYS: Partial<Record<PropKind, [number, number, number]>> = { izba: [0.7, 5.9, -1.2], house: [1.3, 6.2, -1.8], cottage: [-1.4, 8.1, -1.2], farmhouse: [2.6, 8.5, -1], stilt: [-1.2, 6.5, -1], chalet: [-1.6, 7.1, -1.2], barrack: [0, 4.9, -2.4], busHouse: [0.6, 5, -2], toadstool: [1.2, 6.1, -0.6], ship: [0, 8.6, -3.6], samovar: [0.9, 8.4, 0.3], module: [2.5, 5.2, -0.6] };
const PUFFS = 12;
const HOUSES = 12;

/** Stoves are lit in the cold and in the evening: thin smoke that leans with the wind. */
export class Smoke extends Troupe {
  private readonly puffs: InstancedMesh;
  private readonly mix: SeasonMix = { summer: 0, autumn: 0, winter: 0, spring: 0 };

  constructor(world: World, base: Vector3) {
    super(world, base);
    const soft = weave(new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.26, depthWrite: false }));
    this.puffs = this.make(merge([paint(new IcosahedronGeometry(0.5, 1), 0xffffff)]), PUFFS * HOUSES, soft, false);
  }

  update(x: number, z: number, time: number, dark: number) {
    const { road } = this.world.terrain;
    const here = Math.floor(road.indexAtZ(z) / STRETCH);
    const mix = this.world.climate.mix(this.world.routeAt(z), this.mix);
    const cold = mix.winter + mix.autumn * 0.55 + mix.spring * 0.25 + dark * 0.3;
    let n = 0;
    let houses = 0;
    for (let k = Math.max(0, here - 1); k <= here + 3; k++) {
      for (const p of this.world.stretchProps(k)) {
        const top = CHIMNEYS[p.kind];
        if (!top || (p.tint > cold && p.kind !== 'samovar') || houses >= HOUSES || Math.hypot(p.x - x, p.z - z) > 330) continue;
        houses++;
        const [sin, cos] = [Math.sin(p.turn), Math.cos(p.turn)];
        for (let i = 0; i < PUFFS; i++) {
          const t = (time * 0.13 + i / PUFFS + p.tint * 5) % 1;
          const drift = t * t * 6;
          // Grows as it rises and thins out to nothing.
          const size = (0.55 + t * 3.1) * Math.min(1, (1 - t) * 2.2) * Math.min(1, t * 12);
          this.p.set(p.x + cos * top[0] + sin * top[2] + drift + Math.sin(time * 0.7 + i * 2) * 0.2 * t - this.base.x, p.y + top[1] + t * 8.5, p.z - sin * top[0] + cos * top[2] + drift * 0.45 - this.base.z);
          this.m.compose(this.p, this.q.setFromEuler(this.e.set(0, i * 1.7 + time * 0.2, 0)), this.s.setScalar(size));
          this.puffs.setMatrixAt(n++, this.m);
        }
      }
    }
    this.flush(this.puffs, n);
  }
}
