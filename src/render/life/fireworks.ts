import { AdditiveBlending, BoxGeometry, Color, MeshBasicMaterial, type InstancedMesh, type MeshLambertMaterial, type Vector3 } from 'three';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { paint } from '../shapes';
import { Troupe } from './troupe';

const SPARKS = 70;
const SHELLS = 7;
const COLORS = [0xff5a3c, 0xffc93c, 0x5ad1ff, 0x8dff7a, 0xff7ad1, 0xfff1c4, 0xb79bff];

interface Shell {
  x: number;
  y: number;
  z: number;
  top: number;
  age: number;
  /** Seconds of climbing, then it bursts. */
  climb: number;
  color: Color;
  ring: boolean;
  spin: number;
  size: number;
  live: boolean;
  loud: boolean;
}

/** Fireworks over a village that celebrates. Only for the eye, so chance needs no seed. */
export class Fireworks extends Troupe {
  /** Distances of the bursts of this frame, for the sound. */
  readonly bangs: number[] = [];
  /** The latest burst, for the album. */
  readonly latest = { x: 0, y: 0, z: 0, age: Infinity };
  private readonly shells: Shell[] = [];
  private readonly mesh: InstancedMesh;
  private wait = 0;

  constructor(world: World, base: Vector3) {
    super(world, base);
    const bright = weave(new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false }), { far: true, bright: true });
    this.mesh = this.make(paint(new BoxGeometry(1, 1, 1), 0xffffff), SPARKS * SHELLS, bright as unknown as MeshLambertMaterial, false);
    for (let i = 0; i < SHELLS; i++) this.shells.push({ x: 0, y: 0, z: 0, top: 0, age: 0, climb: 1, color: new Color(), ring: false, spin: 0, size: 1, live: false, loud: false });
  }

  /** at = the middle of the feast, or null when there is none or it is still light. */
  update(dt: number, at: { x: number; z: number } | null, x: number, z: number) {
    this.bangs.length = 0;
    this.latest.age += dt;
    this.wait -= dt;
    if (at && this.wait < 0) {
      this.wait = 0.35 + Math.random() * 1.5;
      const s = this.shells.find((v) => !v.live);
      if (s) {
        const a = Math.random() * 6.28;
        const r = 15 + Math.random() * 45;
        s.x = at.x + Math.sin(a) * r;
        s.z = at.z + Math.cos(a) * r;
        s.y = this.world.height(s.x, s.z);
        s.top = 24 + Math.random() * 24;
        s.climb = 1.2 + Math.random() * 0.5;
        s.age = 0;
        s.color.setHex(COLORS[Math.floor(Math.random() * COLORS.length)]);
        s.ring = Math.random() < 0.3;
        s.spin = Math.random() * 6.28;
        s.size = 11 + Math.random() * 9;
        s.live = true;
        s.loud = false;
      }
    }
    let n = 0;
    for (const s of this.shells) {
      if (!s.live) continue;
      s.age += dt;
      if (s.age < s.climb) {
        const t = s.age / s.climb;
        for (let i = 0; i < 6; i++) {
          const back = Math.max(0, t - i * 0.02);
          this.spark(n++, s.x, s.y + s.top * (1 - (1 - back) ** 2), s.z, 0.5 - i * 0.06, this.c.setHex(0xffd9a0).multiplyScalar(1 - i * 0.14));
        }
        continue;
      }
      if (!s.loud) {
        s.loud = true;
        this.bangs.push(Math.hypot(s.x - x, s.z - z));
        Object.assign(this.latest, { x: s.x, y: s.y + s.top, z: s.z, age: 0 });
      }
      const t = (s.age - s.climb) / 2.1;
      if (t >= 1) {
        s.live = false;
        continue;
      }
      const reach = s.size * (1 - (1 - t) ** 3);
      const glow = (1 - t) ** 1.4 * 2.2;
      for (let i = 0; i < SPARKS - 6; i++) {
        // Evenly over a ball, or around a hoop.
        const v = s.ring ? 0.12 * Math.sin(i * 3.1) : 1 - (2 * (i + 0.5)) / (SPARKS - 6);
        const r = Math.sqrt(1 - v * v);
        const a = i * 2.39996 + s.spin;
        const flicker = t > 0.55 && (i * 7 + Math.floor(s.age * 22)) % 3 === 0 ? 0.2 : 1;
        this.spark(n++, s.x + Math.cos(a) * r * reach, s.y + s.top + v * reach - 7 * t * t, s.z + Math.sin(a) * r * reach, 0.75 * (1 - t * 0.55), this.c.copy(s.color).multiplyScalar(glow * flicker));
      }
    }
    this.flush(this.mesh, n);
  }

  private spark(n: number, x: number, y: number, z: number, size: number, color: Color) {
    this.mesh.setMatrixAt(n, this.m.makeScale(size, size, size).setPosition(x - this.base.x, y, z - this.base.z));
    this.mesh.setColorAt(n, color);
  }

  dispose() {
    (this.mesh.material as unknown as MeshBasicMaterial).dispose();
    super.dispose();
  }
}
