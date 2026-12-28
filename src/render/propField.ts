import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { clamp, lerp } from '../core/rng';
import type { SeasonMix } from '../world/climate';
import { POLE_STEP, STRETCH, polesAt, type Prop, type PropKind } from '../world/props';
import type { World } from '../world/world';
import { weave } from './atmosphere';
import { hex } from './color';
import { HAY } from './groundPaint';
import { propParts, type Part, type Role } from './propShapes';

const LEAF = { spring: hex(0xa6d257), summer: hex(0x82ab3f), oak: hex(0x5f8f38), autumn: [hex(0xf0b63a), hex(0xe08a2e), hex(0xcf5228)] };
const NEEDLE = [hex(0x336b41), hex(0x4f8245)];
const PINE = hex(0x47793a);
const TWIGS = hex(0x877b78);
const BUSH = { spring: hex(0x8bb14a), summer: hex(0x758f3a), autumn: hex(0xb4722f) };
const STONE = hex(0x928e84);
const WHITE = hex(0xf3f7f9);

const PROP_DISTANCE = 600;
/** How far each kind of thing is drawn; anything not listed is small and disappears early. */
const REACH: Partial<Record<PropKind, number>> = {
  spruce: PROP_DISTANCE, pine: PROP_DISTANCE, birch: PROP_DISTANCE, oak: PROP_DISTANCE, dead: 420,
  house: 610, barn: 610, mill: 610, pole: 480, haystack: 420, tent: 420, banner: 320,
};
const SMALL = 230;

/** Trees, rocks, houses, signs and wires: one instanced mesh per part, refilled as the car moves on. */
export class PropField {
  readonly root = new Group();
  /** Set when the land around has changed and the props must be laid out again. */
  dirty = true;
  /** Drawing distances: everything, and the detailed versions. */
  reach = { props: 600, detail: 165 };
  private age = 0;
  private readonly parts: (Part & { mesh: InstancedMesh })[] = [];
  private readonly wires = new Map<number, LineSegments>();
  private readonly wireLook = new LineBasicMaterial({ color: 0x2a2f33 });
  private readonly windows = weave(new MeshLambertMaterial({ vertexColors: true, color: 0x2d4450, emissive: 0xffc56b, emissiveIntensity: 0 }), { bright: true, key: 'window' });
  private readonly slots = new Map<Prop, { mesh: InstancedMesh; index: number }>();
  private readonly falling: Prop[] = [];
  private readonly base = new Vector3();
  private readonly mix: SeasonMix = { summer: 1, autumn: 0, winter: 0, spring: 0 };
  private readonly color = new Color();
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly e = new Euler();
  private readonly sc = new Vector3();

  constructor(private readonly world: World) {
    const hard = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    const foliage = weave(new MeshLambertMaterial({ vertexColors: true }), { sway: 'tree', leaf: true });
    for (const part of propParts()) {
      const green = part.role === 'leaf' || part.role === 'needle' || part.role === 'bush';
      const material = part.role === 'window' ? this.windows : green || part.role === 'hay' ? foliage : hard;
      const mesh = this.makeInstances(part.geometry, material, green ? 1024 : 256);
      // Far trees are outside the shadow area anyway.
      mesh.castShadow = part.lod !== 'far' && part.role !== 'window' && part.kind !== 'mushroom';
      mesh.receiveShadow = part.lod !== 'far';
      this.parts.push({ ...part, mesh });
      this.root.add(mesh);
    }
  }

  get count(): number {
    return this.parts.reduce((n, p) => n + p.mesh.count, 0);
  }

  /** 0 = day, 1 = night: lights up the windows. */
  setNight(dark: number) {
    this.windows.emissiveIntensity = clamp(dark * 1.6 - 0.4, 0, 1.2);
  }

  update(x: number, z: number, dt: number, tiles: Iterable<{ ix: number; iz: number }>, stretches: Iterable<number>, atOnce: boolean) {
    this.age += dt;
    const drifted = Math.abs(x - this.base.x) + Math.abs(z - this.base.z) > 32;
    if ((this.dirty || drifted) && (this.age > 0.4 || atOnce)) this.place(x, z, tiles, stretches);
    this.knockOver(x, z, dt);
  }

  private makeInstances(geometry: BufferGeometry, material: MeshLambertMaterial, capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.setColorAt(0, new Color(1, 1, 1));
    return mesh;
  }

  /** Refills the instance buffers. Positions are stored relative to a base near the car to stay precise. */
  private place(x: number, z: number, tiles: Iterable<{ ix: number; iz: number }>, stretches: Iterable<number>) {
    this.dirty = false;
    this.age = 0;
    this.base.set(x, 0, z);
    this.slots.clear();
    const near = new Map<PropKind, Prop[]>();
    const far = new Map<PropKind, Prop[]>();
    for (const part of this.parts) {
      near.set(part.kind, []);
      far.set(part.kind, []);
    }
    const take = (p: Prop) => {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < Math.min(this.reach.props, REACH[p.kind] ?? SMALL)) (d < this.reach.detail ? near : far).get(p.kind)!.push(p);
    };
    for (const t of tiles) this.world.tileProps(t.ix, t.iz).forEach(take);
    for (const k of stretches) this.world.stretchProps(k).forEach(take);

    for (const part of this.parts) {
      const list = part.lod === 'near' ? near.get(part.kind)! : part.lod === 'far' ? far.get(part.kind)! : [...near.get(part.kind)!, ...far.get(part.kind)!];
      if (list.length > part.mesh.instanceMatrix.count) {
        const old = part.mesh;
        part.mesh = this.makeInstances(part.geometry, old.material as MeshLambertMaterial, Math.ceil(list.length * 1.5));
        part.mesh.castShadow = old.castShadow;
        part.mesh.receiveShadow = old.receiveShadow;
        this.root.remove(old);
        old.dispose();
        this.root.add(part.mesh);
      }
      const { mesh } = part;
      mesh.position.copy(this.base);
      list.forEach((p, i) => {
        const size = this.dress(part.role, part.lod === 'far', p, this.color);
        mesh.setMatrixAt(i, this.propMatrix(p, size));
        mesh.setColorAt(i, this.color);
        if (p.type === 'breakable') this.slots.set(p, { mesh, index: i });
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Sagging cables between the poles of one stretch. */
  hangWires(k: number) {
    const { terrain } = this.world;
    const { road } = terrain;
    const pts: number[] = [];
    const top = (i: number, side: number, out: Vector3) => {
      const h = road.heading[i];
      const u = side * (road.halfWidth[i] + 4.4);
      const x = road.x[i] + Math.cos(h) * u;
      const z = road.z[i] - Math.sin(h) * u;
      return out.set(x, terrain.height(x, z) + 6.9, z);
    };
    road.ensureLength(((k + 1) * STRETCH + POLE_STEP + 4) * 2);
    const ox = road.x[k * STRETCH];
    const oz = road.z[k * STRETCH];
    for (let i = Math.ceil((k * STRETCH) / POLE_STEP) * POLE_STEP; i < (k + 1) * STRETCH; i += POLE_STEP) {
      const side = polesAt(terrain, i);
      if (side === 0 || polesAt(terrain, i + POLE_STEP) !== side) continue;
      const a = top(i, side, new Vector3());
      const b = top(i + POLE_STEP, side, new Vector3());
      const ha = road.heading[i];
      const hb = road.heading[i + POLE_STEP];
      for (const [w, lift] of [[-0.72, 0], [0.72, 0], [0, 0.6]]) {
        for (let n = 0; n < 8; n++) {
          for (const t of [n / 8, (n + 1) / 8]) {
            const sag = 4 * t * (1 - t) * 1.1;
            pts.push(
              lerp(a.x + Math.cos(ha) * w, b.x + Math.cos(hb) * w, t) - ox,
              lerp(a.y, b.y, t) + lift - sag,
              lerp(a.z - Math.sin(ha) * w, b.z - Math.sin(hb) * w, t) - oz,
            );
          }
        }
      }
    }
    if (!pts.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
    const wire = new LineSegments(g, this.wireLook);
    wire.position.set(ox, 0, oz);
    this.wires.set(k, wire);
    this.root.add(wire);
  }

  dropWires(k: number) {
    const wire = this.wires.get(k);
    if (!wire) return;
    wire.geometry.dispose();
    this.root.remove(wire);
    this.wires.delete(k);
  }

  /** Seasonal colour of one prop; returns its size factor (leaves shrink away before winter). */
  private dress(role: Role, far: boolean, p: Prop, out: Color): number {
    const shade = lerp(0.86, 1.12, p.tint);
    if (role === 'plain' || role === 'window') {
      out.setScalar(role === 'window' ? (p.tint > 0.25 ? 1 : 0.12) : shade);
      return 1;
    }
    const mix = this.world.climate.mix(this.world.routeAt(p.z), this.mix);
    // Each tree turns at its own moment, so the change creeps through the forest.
    const snow = clamp((mix.winter * 1.35 - p.tint) / 0.35, 0, 1);
    const autumn = clamp(((mix.autumn + mix.winter) * 1.35 - p.tint) / 0.35, 0, 1);
    const spring = clamp((mix.spring * 1.35 - p.tint) / 0.35, 0, 1);
    switch (role) {
      case 'needle':
        out.copy(p.kind === 'pine' ? PINE : NEEDLE[0]).lerp(NEEDLE[1], p.tint).lerp(WHITE, snow * 0.66);
        return 1;
      case 'stone':
        out.copy(STONE).multiplyScalar(shade).lerp(WHITE, snow * 0.7);
        return 1;
      case 'hay':
        out.copy(HAY).multiplyScalar(shade).lerp(WHITE, snow * 0.7);
        return 1;
      case 'mushroom':
        out.setScalar(shade);
        return Math.max(0.001, mix.autumn + mix.summer * 0.7);
      case 'bush':
        out.copy(BUSH.summer).lerp(BUSH.spring, spring).lerp(BUSH.autumn, autumn).multiplyScalar(shade).lerp(WHITE, snow * 0.75);
        return 1;
      case 'leaf': {
        const oak = p.kind === 'oak';
        const color = LEAF.autumn[(oak ? 1 : 0) + (Math.floor(p.tint * 7.99) % 2)];
        out.copy(oak ? LEAF.oak : LEAF.summer).lerp(LEAF.spring, spring).lerp(color, autumn).multiplyScalar(shade);
        const bare = clamp((mix.winter * 1.8 - p.tint) / 0.5, 0, 1);
        // From afar a bare crown is a grey-brown haze of twigs, not empty air.
        if (far) out.lerp(TWIGS, bare);
        return Math.max(0.001, 1 - bare * (far ? 0.2 : 1));
      }
    }
  }

  private propMatrix(p: Prop, size = 1): Matrix4 {
    this.q.setFromEuler(this.e.set(0, p.turn, 0));
    if (p.fall) {
      const turn = p.fallTurn ?? 0;
      this.sc.set(Math.cos(turn), 0, -Math.sin(turn));
      this.q.premultiply(this.q2.setFromAxisAngle(this.sc, p.fall * 1.45));
    }
    this.p.set(p.x - this.base.x, p.y - 0.06, p.z - this.base.z);
    return this.m.compose(this.p, this.q, this.sc.setScalar(p.scale * size));
  }

  /** Posts and signs that were just hit fall away from the car. */
  private knockOver(x: number, z: number, dt: number) {
    for (const o of this.world.obstacles(x, z) as readonly Prop[]) {
      if (o.broken && o.fall === undefined) {
        o.fall = 0.01;
        o.fallTurn = Math.atan2(o.x - x, o.z - z);
        this.falling.push(o);
      }
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const p = this.falling[i];
      p.fall = Math.min(1, (p.fall ?? 0) + dt * (1.5 + 6 * (p.fall ?? 0)));
      const slot = this.slots.get(p);
      if (slot) {
        slot.mesh.setMatrixAt(slot.index, this.propMatrix(p));
        slot.mesh.instanceMatrix.needsUpdate = true;
      }
      if (p.fall >= 1) this.falling.splice(i, 1);
    }
  }

  dispose() {
    for (const p of this.parts) {
      p.geometry.dispose();
      p.mesh.dispose();
    }
    for (const w of this.wires.values()) w.geometry.dispose();
    this.wireLook.dispose();
    this.windows.dispose();
    this.root.removeFromParent();
  }
}
