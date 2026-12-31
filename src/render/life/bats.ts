import { BufferAttribute, BufferGeometry, DoubleSide, MeshLambertMaterial, Vector3, type InstancedMesh } from 'three';
import { clamp, hashInts, lerp, mulberry32 } from '../../core/rng';
import type { Car } from '../../physics/car';
import type { Tunnel } from '../../world/canyon';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { ball, bar, cone, merge, paint } from '../shapes';
import type { Cry } from './calls';
import { Troupe } from './troupe';

const [FUR, DARK, SKIN, EAR] = [0x8a6b57, 0x4c3a36, 0x6d5054, 0xc98d86];
/** Those of one tunnel, and those that hunt at night. */
const SLEEPERS = 18;
const HUNTERS = 7;
/** Metres above the road: the roof at the side of a tunnel. */
const ROOF = 6.62;

interface Bat {
  x: number;
  y: number;
  z: number;
  /** Where it hangs, along the road and to its left. */
  s: number;
  u: number;
  /** Seconds since it let go, 0 = still hanging. */
  flown: number;
  heading: number;
  beat: number;
}

/** A wing from the shoulder to +x: an arm, three fingers and the skin between them, scalloped behind. */
function wing(): BufferGeometry {
  const edge: [number, number][] = [[0.02, 0.05], [0.14, 0.1], [0.34, 0.04], [0.27, -0.005], [0.25, -0.08], [0.18, -0.03], [0.13, -0.11], [0.08, -0.04], [0.02, -0.08]];
  const skin: number[] = [];
  for (let i = 1; i + 1 < edge.length; i++) skin.push(edge[0][0], 0, edge[0][1], edge[i][0], 0, edge[i][1], edge[i + 1][0], 0, edge[i + 1][1]);
  const membrane = new BufferGeometry();
  membrane.setAttribute('position', new BufferAttribute(new Float32Array(skin), 3));
  membrane.computeVertexNormals();
  return merge([paint(membrane, SKIN), ...[[0.02, 0.05, 0.14, 0.1], [0.14, 0.1, 0.34, 0.04], [0.14, 0.1, 0.25, -0.08], [0.14, 0.1, 0.13, -0.11]].map(([x0, z0, x1, z1]) => bar([x0, 0.004, z0], [x1, 0.004, z1], 0.006, DARK))]);
}

/** `over` = turned upside down, as the sleepers hold it: ears to the floor. */
const head = (y: number, z: number, down: number, over = 0) =>
  merge([
    ball(0.045, 0, 0, 0, FUR, 1, 0.95, 1, 1),
    ball(0.022, 0, -0.008, 0.04, DARK, 1, 0.8, 1, 0),
    ...[1, -1].flatMap((s) => [
      cone(0.028, 0.085, 0, 0, 0, FUR, 4).rotateZ(-s * 0.35).translate(s * 0.028, 0.025, 0),
      cone(0.016, 0.06, 0, 0, 0.012, EAR, 4).rotateZ(-s * 0.35).translate(s * 0.028, 0.03, 0),
      ball(0.0105, s * 0.022, 0.008, 0.041, 0x050303, 1, 1, 1, 0),
      ball(0.0032, s * 0.019, 0.013, 0.051, 0xffffff, 1, 1, 1, 0),
    ]),
  ])
    .rotateZ(over)
    .rotateX(down)
    .translate(0, y, z);

const flying = () => merge([ball(0.052, 0, 0, 0, FUR, 0.95, 0.9, 1.5, 1), head(0.012, 0.09, 0), ...[1, -1].map((s) => bar([s * 0.02, -0.02, -0.06], [s * 0.035, -0.04, -0.11], 0.007, DARK))]);
/** Upside down, wrapped in its own wings; the origin is where its feet hold on. */
const hanging = () =>
  merge([
    ...[1, -1].flatMap((s) => [
      bar([s * 0.02, 0, 0], [s * 0.026, -0.05, 0], 0.007, DARK),
      ball(0.058, s * 0.032, -0.118, -0.002, DARK, 0.62, 1.4, 0.85, 1),
      // The forearms are crossed under its chin.
      bar([s * 0.052, -0.08, 0.035], [s * 0.012, -0.19, 0.05], 0.006, SKIN),
    ]),
    ball(0.05, 0, -0.12, -0.008, FUR, 0.95, 1.6, 0.9, 1),
    // The face hangs clear below the cloak, a pale muzzle first.
    head(-0.225, 0.036, 0.1, Math.PI),
    ball(0.015, 0, -0.217, 0.083, EAR, 1.1, 0.8, 0.8, 0),
  ]);

/** Bats sleep in clusters under the roof of the tunnels and let go when headlights come; at night they hunt outside. */
export class Bats extends Troupe {
  private readonly hang: InstancedMesh;
  private readonly body: InstancedMesh;
  private readonly wings: InstancedMesh;
  private tunnel: Tunnel | null = null;
  private list: Bat[] = [];
  private readonly hunters: Bat[] = [];
  private readonly spot = { x: 0, y: 0, z: 0 };
  /** Where the cluster is photographed from: before their faces, a little from the road. */
  private readonly lens = new Vector3();
  private readonly skin: MeshLambertMaterial;
  private quiet = 0;

  constructor(world: World, base: Vector3, private readonly cries: Cry[]) {
    super(world, base);
    // A little light of their own: under a roof they would be black on black.
    const skin = () => weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, emissive: 0x1c1310 }), { key: 'bats', bright: true });
    const material = (this.skin = skin());
    this.hang = this.make(hanging(), SLEEPERS, material, false);
    this.body = this.make(flying(), SLEEPERS + HUNTERS, material, false);
    this.wings = this.make(wing(), (SLEEPERS + HUNTERS) * 2, material, false);
    for (let i = 0; i < HUNTERS; i++) this.hunters.push({ x: 0, y: 0, z: 0, s: -1, u: 0, flown: 0, heading: 0, beat: i * 2.4 });
  }

  /** For a photograph the lamps of the car find them. */
  pose(on: boolean) {
    this.skin.emissive.setHex(on ? 0x50342a : 0x1c1310);
  }

  /** The nearest cluster that still hangs ahead, or a hunter, for the album. */
  near(x: number, z: number): { x: number; y: number; z: number; from?: Vector3 } | null {
    if (this.body.visible) for (const b of this.hunters) if (this.hunting && Math.hypot(b.x - x, b.z - z) < 26) return b;
    const one = this.hang.visible && this.list[0]?.flown === 0 ? this.list[0] : null;
    if (!one || Math.hypot(one.x - x, one.z - z) > 40 || Math.hypot(one.x - x, one.z - z) < 8) return null;
    // The middle of the cluster.
    const { road } = this.world.terrain;
    const [s, u] = [one.s - 1.25, one.u - Math.sign(one.u) * 1.05];
    const h = road.at(road.heading, s);
    this.lens.set(road.at(road.x, s) + Math.cos(h) * u, road.at(road.y, s) + ROOF - 0.68, road.at(road.z, s) - Math.sin(h) * u);
    return Object.assign(this.spot, { x: one.x, y: one.y - 0.14, z: one.z, from: this.lens });
  }

  private hunting = false;

  private gather(t: Tunnel) {
    const { road } = this.world.terrain;
    this.tunnel = t;
    const rng = mulberry32(hashInts(this.world.seed, 868, Math.round(t.from)));
    const s = t.from + lerp(9, 13, rng());
    const side = rng() < 0.5 ? 1 : -1;
    this.list = Array.from({ length: SLEEPERS }, (_, i) => {
      // Close together in rows; the first one is in the middle.
      const [along, across] = [((i % 6) - 2.5 + (Math.floor(i / 6) % 2) * 0.5) * 0.23 + (rng() - 0.5) * 0.07, (Math.floor(i / 6) - 1) * 0.27 + (rng() - 0.5) * 0.07];
      const [at, u] = [s + (i === 0 ? 0 : along), side * (2.7 + (i === 0 ? 0 : across))];
      const h = road.at(road.heading, at);
      return { s: at, u, x: road.at(road.x, at) + Math.cos(h) * u, y: road.at(road.y, at) + ROOF - Math.abs(across) * side * Math.sign(across) * 0.6, z: road.at(road.z, at) - Math.sin(h) * u, flown: 0, heading: h + Math.PI + (rng() - 0.5) * 1.2, beat: rng() * 6 };
    });
  }

  private draw(b: Bat, n: number, time: number, pitch: number, size: number) {
    this.m.compose(this.p.set(b.x - this.base.x, b.y, b.z - this.base.z), this.q.setFromEuler(this.e.set(pitch, b.heading, Math.sin(time * 5 + b.beat) * 0.35, 'YXZ')), this.s.setScalar(size));
    this.body.setMatrixAt(n, this.m);
    const flap = Math.sin(time * 19 + b.beat) * 0.85 + 0.1;
    for (const side of [1, -1]) {
      this.m2.compose(this.p.set(side * 0.03, 0.01, 0), this.q.setFromEuler(this.e.set(0, 0, side > 0 ? flap : Math.PI - flap, 'YXZ')), this.s.setScalar(1)).premultiply(this.m);
      this.wings.setMatrixAt(n * 2 + (side > 0 ? 0 : 1), this.m2);
    }
  }

  /** `dark` 1 = night; `quietly` = rain or storm. */
  update(dt: number, car: Car, time: number, dark: number, quietly: boolean) {
    const { world } = this;
    const { road, canyon } = world.terrain;
    const s = world.routeAt(car.position.z);
    const winter = world.climate.winter(s) > 0.45;
    const next = canyon.near(s - 30, s + 200).next().value ?? null;
    if (next && next.from !== this.tunnel?.from) this.gather(next);
    else if (!next) [this.tunnel, this.list] = [null, []];
    let [hung, flew] = [0, 0];
    // At night in the warm months most of them are out already.
    const out = dark > 0.6 && !winter && !quietly;
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (out && i > 5) continue;
      if (b.flown === 0 && (winter || s < b.s - 17 || car.velocity.lengthSq() < 4)) {
        const h = road.at(road.heading, b.s);
        // Now and then one shifts its grip.
        this.m.compose(this.p.set(b.x - this.base.x, b.y, b.z - this.base.z), this.q.setFromEuler(this.e.set(Math.sin(time * 0.9 + b.beat * 3) * 0.05, h + Math.PI + Math.sin(b.beat) * 0.6, 0, 'YXZ')), this.s.setScalar(1.55));
        this.hang.setMatrixAt(hung++, this.m);
        continue;
      }
      if (b.flown === 0) this.say(b, time, 0.8);
      b.flown += dt;
      if (b.flown > 7 || b.flown < i * 0.025) {
        if (b.flown <= 7) this.draw(b, flew++, time, 0, 1.55);
        continue;
      }
      // Down from the roof, then on ahead of the car, and out into the open where they scatter.
      const beyond = b.s > this.tunnel!.to;
      const v = Math.max(9, car.velocity.length() * 0.95 + 3) * Math.min(1, b.flown * 1.6);
      b.s += v * dt;
      b.u += (Math.sin(time * 6 + b.beat) * 3.2 + (beyond ? Math.sign(b.u) * 5 : -b.u * 0.5)) * dt;
      const h = road.at(road.heading, b.s);
      b.x = road.at(road.x, b.s) + Math.cos(h) * b.u;
      b.z = road.at(road.z, b.s) - Math.sin(h) * b.u;
      b.y = road.at(road.y, b.s) + (beyond ? ROOF - 2 + (b.flown - 1) * 2 : clamp(ROOF - b.flown * 4, 3.3, ROOF) + Math.sin(time * 8 + b.beat * 2) * 0.6);
      b.heading = h + Math.cos(time * 6 + b.beat) * 0.3;
      this.draw(b, flew++, time, -0.1, 1.55);
    }
    this.hunting = out && canyon.share(s) > 0.6;
    if (this.hunting && dt > 0) {
      for (let i = 0; i < HUNTERS; i++) {
        const b = this.hunters[i];
        // Each hunts over its own piece of the road; left behind, it finds a new one ahead.
        if (b.s < s - 12 || b.s > s + 130) b.s = s + (b.s < 0 ? 14 : 70) + i * 8;
        const turn = time * (1.3 + (i % 3) * 0.35) + b.beat;
        const at = b.s + Math.sin(turn) * 3.5 + Math.sin(turn * 2.7) * 1.2;
        const u = (i % 2 ? 1 : -1) * 2.2 + Math.cos(turn * 0.8) * 3.4;
        const h = road.at(road.heading, at);
        const [x, z] = [road.at(road.x, at) + Math.cos(h) * u, road.at(road.z, at) - Math.sin(h) * u];
        b.heading = Math.atan2(x - b.x, z - b.z);
        [b.x, b.z] = [x, z];
        b.y = road.at(road.y, at) + 3.4 + Math.sin(turn * 1.9 + i) * 1.3;
        this.draw(b, flew++, time, Math.cos(turn * 1.9 + i) * -0.3, 1.5);
        if (i < 2 && Math.hypot(x - car.position.x, z - car.position.z) < 22) this.say(b, time, 0.45);
      }
    }
    this.flush(this.hang, hung);
    this.flush(this.body, flew);
    this.flush(this.wings, flew * 2);
  }

  private say(at: Bat, time: number, level: number) {
    if (time < this.quiet || this.cries.length >= 8) return;
    this.quiet = time + 2.2;
    this.cries.push({ voice: 'bats', x: at.x, z: at.z, level });
  }
}
