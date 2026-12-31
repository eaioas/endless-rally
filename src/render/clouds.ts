import { Color, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { lerp, mulberry32, smoothstep } from '../core/rng';
import { weave } from './atmosphere';
import { merge, paint } from './shapes';

const SPAN = 1900;
const COUNT = 34;

/** Faceted clouds that drift over the hills and wrap around the car, so there is always sky ahead. */
export class Clouds {
  readonly mesh: InstancedMesh<ReturnType<typeof merge>, MeshLambertMaterial>;
  private readonly seeds: { x: number; z: number; y: number; size: number; turn: number; flat: number }[] = [];
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly white = new Color(0xffffff);
  private drift = 0;

  constructor() {
    const rng = mulberry32(20261228);
    const blobs = [
      [0, 0, 0, 1],
      [1.05, -0.12, 0.15, 0.78],
      [-1.0, -0.15, -0.1, 0.72],
      [0.45, 0.42, -0.2, 0.68],
      [-0.4, 0.3, 0.25, 0.62],
      [1.85, -0.28, 0, 0.46],
      [-1.75, -0.3, 0.1, 0.42],
    ].map(([x, y, z, r]) => paint(new IcosahedronGeometry(r, 1).scale(1, 0.72, 0.9).translate(x, y, z), 0xffffff));
    const geometry = merge(blobs);
    this.mesh = new InstancedMesh(geometry, weave(new MeshLambertMaterial({ flatShading: true }), { far: true, bright: true }), COUNT);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < COUNT; i++) {
      this.seeds.push({
        x: rng() * SPAN,
        z: rng() * SPAN,
        y: lerp(150, 270, rng()),
        size: lerp(16, 44, rng() ** 1.4),
        turn: rng() * 6.28,
        flat: lerp(0.5, 0.8, rng()),
      });
    }
  }

  /** clear = a direction no cloud may stand in, and how much that holds, 0..1. */
  update(dt: number, around: Vector3, cover: number, wind: number, tint: Color, clear: Vector3, held: number) {
    this.drift += dt * (2.5 + wind * 9);
    const wrap = (v: number, c: number) => c + ((((v - c) % SPAN) + SPAN * 1.5) % SPAN) - SPAN / 2;
    const base = this.mesh.position.set(around.x, 0, around.z);
    const shown = Math.min(1, 0.25 + cover * 1.1) * COUNT;
    this.seeds.forEach((c, i) => {
      const x = wrap(c.x + this.drift, around.x);
      const z = wrap(c.z + this.drift * 0.35, around.z);
      const near = Math.hypot(x - around.x, z - around.z) / (SPAN / 2);
      // Grow from nothing at the rim, so wrapping is never seen.
      const size = c.size * Math.min(1, Math.max(0, (1 - near) * 5)) * Math.min(1, Math.max(0, shown - i));
      this.p.set(x - base.x, c.y, z - base.z);
      // They melt away before they could stand in front of an eclipse.
      const open = held > 0 ? 1 - held * smoothstep(0.82, 0.93, this.p.dot(clear) / this.p.length()) : 1;
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q.setFromAxisAngle(this.up, c.turn), this.s.set(size * 1.25, size * c.flat, size).multiplyScalar(open)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.material.color.copy(tint).lerp(this.white, 0.25);
    this.mesh.material.emissive.copy(tint).multiplyScalar(0.34);
  }
}
