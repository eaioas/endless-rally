import { Color, MeshBasicMaterial, type InstancedMesh, type MeshLambertMaterial, type Vector3 } from 'three';
import { clamp } from '../../core/rng';
import { VEHICLES, type Vehicle, type VehicleKind } from '../../modes/company';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { flagShape, vehicleShapes } from '../companyShapes';
import { Troupe } from './troupe';

const KINDS = Object.keys(VEHICLES) as VehicleKind[];
const COLORS: Record<VehicleKind, number[]> = {
  tractor: [0xc8402b, 0x3f7fa6, 0x4d8f5f],
  truck: [0x4d9ac2, 0xe07a2f, 0x6b9640],
  bus: [0xf0b83a, 0xc8553a, 0x4fa3a0],
  van: [0x7fb8a4, 0xe9b94a, 0xd9705a],
  // Army green, a tired blue, brick red: one column, one paint.
  lorry: [0x66804a, 0x3d6f96, 0xb4503a],
};
/** A whole column, and another one far behind it. */
const MOST: Partial<Record<VehicleKind, number>> = { lorry: 12 };
const most = (k: VehicleKind) => MOST[k] ?? 4;
/** Beyond this they are smaller than a pixel. */
const FAR = 460;

/** Slow cars on the road. How they drive is decided in modes/company. */
export class Traffic extends Troupe {
  private readonly glow = weave(new MeshBasicMaterial({ vertexColors: true }), { bright: true });
  private readonly meshes: Record<VehicleKind, { paint: InstancedMesh; rest: InstancedMesh; lamps: InstancedMesh }>;
  private readonly tint = new Color();
  private readonly flag: InstancedMesh;

  constructor(world: World, base: Vector3) {
    super(world, base);
    const shapes = vehicleShapes();
    this.meshes = Object.fromEntries(
      KINDS.map((k) => [k, { paint: this.make(shapes[k].paint, most(k)), rest: this.make(shapes[k].rest, most(k)), lamps: this.make(shapes[k].lamps, most(k), this.glow as unknown as MeshLambertMaterial, false) }]),
    ) as unknown as Record<VehicleKind, { paint: InstancedMesh; rest: InstancedMesh; lamps: InstancedMesh }>;
    this.flag = this.make(flagShape(), 2, this.glow as unknown as MeshLambertMaterial, false);
  }

  update(list: readonly Vehicle[], x: number, z: number) {
    const { world } = this;
    const { road } = world.terrain;
    const count: Record<VehicleKind, number> = { tractor: 0, truck: 0, bus: 0, van: 0, lorry: 0 };
    let flags = 0;
    for (const v of list) {
      const n = count[v.kind];
      if (n >= most(v.kind)) continue;
      const h = road.at(road.heading, v.s);
      const px = road.at(road.x, v.s) + Math.cos(h) * v.u;
      const pz = road.at(road.z, v.s) - Math.sin(h) * v.u;
      const far = Math.hypot(px - x, pz - z);
      if (far > FAR) continue;
      count[v.kind]++;
      const { length, half } = VEHICLES[v.kind];
      const yaw = h + clamp(v.aside / Math.max(4, v.v), -0.35, 0.35);
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
      const at = (f: number, l: number) => world.height(px + sin * f + cos * l, pz + cos * f - sin * l);
      const [front, back, left, right] = [at(length * 0.35, 0), at(-length * 0.35, 0), at(0, half * 0.8), at(0, -half * 0.8)];
      const y = Math.max((front + back) / 2, (left + right) / 2);
      // A soft bounce over the bumps, livelier with speed.
      const bounce = Math.sin(v.rolled * 0.9 + v.hue * 9) * 0.02 * Math.min(1, v.v / 5);
      this.e.set(-Math.atan2(front - back, length * 0.7) + bounce * 0.6, yaw, Math.atan2(left - right, half * 1.6) + bounce * 0.4, 'YXZ');
      this.m.compose(this.p.set(px - this.base.x, y + bounce, pz - this.base.z), this.q.setFromEuler(this.e), this.s.setScalar(clamp((FAR - far) / 40, 0, 1)));
      const { paint, rest, lamps } = this.meshes[v.kind];
      for (const mesh of [paint, rest, lamps]) mesh.setMatrixAt(n, this.m);
      paint.setColorAt(n, this.tint.setHex(COLORS[v.kind][Math.floor(v.hue * 2.99)]));
      rest.setColorAt(n, this.c.setScalar(1));
      // The lamps on the right blink while it makes room.
      // A column drives with its headlights on, bright enough to glow by day.
      lamps.setColorAt(n, this.c.setScalar((v.yields && Math.floor(performance.now() / 380) % 2 ? 1 : 0.75) * (v.rear ? 1.6 : 1)));
      if (v.lead && flags < 2) {
        this.flag.setMatrixAt(flags, this.m);
        this.flag.setColorAt(flags++, this.c.setScalar(1));
      }
    }
    this.flush(this.flag, flags);
    for (const k of KINDS) for (const mesh of Object.values(this.meshes[k])) this.flush(mesh, count[k]);
  }

  dispose() {
    super.dispose();
    this.glow.dispose();
  }
}
