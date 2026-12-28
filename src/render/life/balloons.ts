import type { InstancedMesh, Vector3 } from 'three';
import { MeshLambertMaterial } from 'three';
import { clamp, hashInts, lerp, mulberry32, smoothstep } from '../../core/rng';
import { RARE } from '../../world/climate';
import { ROAD_STEP } from '../../world/road';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { balloonShape } from '../companyShapes';
import { Troupe } from './troupe';

/** Every so many metres of road there may be a place where balloons start. */
const FIELD = 2300;
const FLEET = 6;
const COLORS = [0xd8382b, 0xf0a52f, 0x3f7fa6, 0x8a4fa0, 0x4d8f5f, 0xe07ab0, 0xf7c92b];

interface Balloon {
  x: number;
  z: number;
  /** Height above the ground when all are up. */
  high: number;
  size: number;
  color: number;
  phase: number;
}

/** On clear mornings balloons rise over the fields, and come down before noon. */
export class Balloons extends Troupe {
  /** The nearest one that is up, for the album. */
  readonly nearest = { x: 0, y: 0, z: 0, d: Infinity };
  private readonly bag: InstancedMesh;
  private readonly rest: InstancedMesh;
  private readonly fields = new Map<number, Balloon[]>();

  constructor(world: World, base: Vector3) {
    super(world, base);
    const shape = balloonShape();
    // Seen from further away than the ground: they hang above the haze.
    const airy = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), { far: true, bright: true });
    this.bag = this.make(shape.bag, FLEET * 3, airy);
    this.rest = this.make(shape.rest, FLEET * 3, airy);
  }

  private field(k: number): Balloon[] {
    let list = this.fields.get(k);
    if (list) return list;
    list = [];
    this.fields.set(k, list);
    const rng = mulberry32(hashInts(this.world.seed, 1471, k));
    if (k < 0 || rng() > 0.6 / RARE) return list;
    const { road } = this.world.terrain;
    const n = 3 + Math.floor(rng() * (FLEET - 2));
    for (let i = 0; i < n; i++) {
      const s = (k + 0.25 + rng() * 0.5) * FIELD;
      const u = (rng() < 0.5 ? 1 : -1) * lerp(95, 300, rng());
      const h = road.at(road.heading, s);
      const p = Math.round(s / ROAD_STEP);
      list.push({ x: road.x[p] + Math.cos(h) * u, z: road.z[p] - Math.sin(h) * u, high: lerp(34, 105, rng()), size: lerp(1.2, 1.9, rng()), color: COLORS[Math.floor(rng() * COLORS.length)], phase: rng() * 6.28 });
    }
    return list;
  }

  /** hour = time of day; calm = 1 on a clear and still day. */
  update(x: number, z: number, s: number, time: number, hour: number, calm: number) {
    this.nearest.d = Infinity;
    const up = smoothstep(5.6, 7.4, hour) * smoothstep(11.6, 10.2, hour) * calm;
    let n = 0;
    if (up > 0.002) {
      const here = Math.floor(s / FIELD);
      for (const k of this.fields.keys()) if (Math.abs(k - here) > 2) this.fields.delete(k);
      for (let k = here - 1; k <= here + 1; k++) {
        for (const b of this.field(k)) {
          const px = b.x + Math.sin(time * 0.02 + b.phase) * 30;
          const pz = b.z + Math.cos(time * 0.017 + b.phase) * 30;
          const far = Math.hypot(px - x, pz - z);
          if (far > 900) continue;
          // They fill with air on the ground and rise one after another.
          const own = clamp(up * 1.5 - (b.phase / 6.28) * 0.5, 0, 1);
          const full = smoothstep(0, 0.18, own);
          if (full < 0.02) continue;
          const y = this.world.height(b.x, b.z) + b.high * smoothstep(0.15, 1, own) + Math.sin(time * 0.3 + b.phase) * 1.4;
          const size = b.size * full * clamp((900 - far) / 160, 0, 1);
          if (own > 0.5 && far < this.nearest.d) Object.assign(this.nearest, { x: px, y: y + 9 * b.size, z: pz, d: far });
          this.m.compose(this.p.set(px - this.base.x, y, pz - this.base.z), this.q.setFromEuler(this.e.set(0, b.phase + time * 0.03, Math.sin(time * 0.4 + b.phase) * 0.02)), this.s.setScalar(size));
          this.bag.setMatrixAt(n, this.m);
          this.bag.setColorAt(n, this.c.setHex(b.color));
          this.rest.setMatrixAt(n, this.m);
          if (++n >= FLEET * 3) break;
        }
      }
    }
    this.flush(this.bag, n);
    this.flush(this.rest, n);
  }

  dispose() {
    (this.bag.material as MeshLambertMaterial).dispose();
    super.dispose();
  }
}
