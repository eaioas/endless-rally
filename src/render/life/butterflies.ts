import { BufferAttribute, BufferGeometry, Color, DoubleSide, MeshLambertMaterial, type InstancedMesh, type Vector3 } from 'three';
import { hashInts, mulberry32, smoothstep } from '../../core/rng';
import type { Car } from '../../physics/car';
import { STRETCH } from '../../world/props';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { paint } from '../shapes';
import { Troupe } from './troupe';

interface Butterfly {
  x: number;
  y: number;
  z: number;
  phase: number;
  hue: number;
  stretch: number;
  /** Blown up by a car that has passed, metres. */
  lift: number;
}

const HUES = [0x2f8fe8, 0xf6a81e, 0xf4f0e2, 0xe8483c, 0x58c8b0].map((c) => new Color(c));
const MOST = 90;
/** Metres at which they are still more than a point. */
const SEEN = 52;

/** Clouds of them over the flowers of the jungle, by day and as long as it does not rain. */
export class Butterflies extends Troupe {
  readonly list: Butterfly[] = [];
  private readonly mesh: InstancedMesh;
  /** Not at night and not in the rain. */
  out = false;

  constructor(world: World, base: Vector3) {
    super(world, base);
    const wings = new BufferGeometry();
    // Two wings on each side: a large one in front, a small round one behind.
    const side = (s: number) => [0, 0, 0.1, s * 0.62, 0, 0.62, s * 0.78, 0, 0.16, 0, 0, 0.1, s * 0.78, 0, 0.16, 0, 0, -0.12, 0, 0, 0.0, s * 0.56, 0, -0.08, s * 0.4, 0, -0.56, 0, 0, 0.0, s * 0.4, 0, -0.56, 0, 0, -0.3];
    wings.setAttribute('position', new BufferAttribute(new Float32Array([...side(1), ...side(-1), 0.05, 0.03, 0.42, -0.05, 0.03, 0.42, 0, 0.03, -0.42]), 3));
    wings.computeVertexNormals();
    paint(wings, 0xffffff);
    const color = wings.attributes.color as BufferAttribute;
    // A dark body, dark tips.
    for (let i = 0; i < color.count; i++) if (i >= color.count - 3 || i % 3 === 1) color.setXYZ(i, i >= color.count - 3 ? 0.05 : 0.45, i >= color.count - 3 ? 0.04 : 0.4, i >= color.count - 3 ? 0.03 : 0.4);
    const flap = weave(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), { key: 'butterfly', bright: true, vertexBody: 'transformed.y += abs(position.x) * (0.35 + 1.1 * sin(uTime * 17.0 + instanceMatrix[3].x * 5.0 + instanceMatrix[3].z * 3.0));' });
    this.mesh = this.make(wings, MOST, flap, false);
  }

  /** Where the flowers of one stretch are. */
  settle(k: number, place: (i: number, u: number, room?: number) => { x: number; z: number; ok: boolean }) {
    const { road } = this.world.terrain;
    const rng = mulberry32(hashInts(this.world.seed, 852, k));
    for (let swarm = 0; swarm < 3; swarm++) {
      const [roll, i, side, hue] = [rng(), k * STRETCH + Math.floor(rng() * STRETCH), rng() < 0.5 ? 1 : -1, Math.floor(rng() * HUES.length)];
      const at = place(i, side * (road.halfWidth[i] + 1.8 + rng() * 2.4), 1);
      if (roll > 0.6 || !at.ok) continue;
      for (let n = 5 + Math.floor(rng() * 9); n > 0; n--) this.list.push({ x: at.x + rng() * 3.4 - 1.7, z: at.z + rng() * 3.4 - 1.7, y: 0.6 + rng() * 1.5, phase: rng() * 40, hue: rng() < 0.75 ? hue : Math.floor(rng() * HUES.length), stretch: k, lift: 0 });
    }
  }

  /** Nobody is here. */
  rest() {
    this.out = false;
    if (this.mesh.count > 0) this.flush(this.mesh, 0);
  }

  update(dt: number, car: Car, time: number, hidden: boolean) {
    let n = 0;
    this.out = !hidden;
    const speed = car.velocity.length();
    if (!hidden) for (const b of this.list) {
      const d = Math.hypot(b.x - car.position.x, b.z - car.position.z);
      if (d > SEEN || n >= MOST) continue;
      if (d < 7 && speed > 4) b.lift = Math.min(3, b.lift + dt * 9);
      b.lift = Math.max(0, b.lift - dt * 0.5);
      const [t, p] = [time * 0.8 + b.phase, b.phase];
      const [x, z] = [b.x + Math.sin(t) * 0.7 + Math.sin(t * 2.3 + p) * 0.3, b.z + Math.cos(t * 0.8 + p) * 0.7];
      const y = this.world.height(b.x, b.z) + b.y + b.lift + Math.sin(t * 3.1) * 0.22;
      this.m.compose(this.p.set(x - this.base.x, y, z - this.base.z), this.q.setFromEuler(this.e.set(-0.25, t * 1.3 + p, 0)), this.s.setScalar(0.23 * smoothstep(SEEN, SEEN - 14, d)));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n++, HUES[b.hue]);
    }
    this.flush(this.mesh, n);
  }
}
