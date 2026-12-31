import { AdditiveBlending, BufferAttribute, CircleGeometry, DoubleSide, IcosahedronGeometry, MeshBasicMaterial, type InstancedMesh, type MeshLambertMaterial, type Vector3 } from 'three';
import { hashInts, lerp, mulberry32, smoothstep } from '../../core/rng';
import type { Car } from '../../physics/car';
import { STRETCH, TILE, type PropKind } from '../../world/props';
import { newSample } from '../../world/terrain';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { paint } from '../shapes';
import { Troupe } from './troupe';

interface Firefly {
  x: number;
  z: number;
  /** Height over the ground or the water under it. */
  base: number;
  y: number;
  phase: number;
  /** How fast it breathes. */
  pace: number;
  /** 0 = greenish, 1 = a warm yellow. */
  warm: number;
  /** How strong the night is where it lives, 0..1. */
  glow: number;
  /** Blown aside by a car, metres. */
  ox: number;
  oz: number;
  stretch: number;
}

/** A dense cloud of them at a bush or a trunk, and the place on the road side from which to look at it. */
interface Swarm {
  x: number;
  y: number;
  z: number;
  fromX: number;
  fromZ: number;
  glow: number;
  stretch: number;
}

const MOST = 260;
/** Born on one stretch of road, on both sides together; so many of them in the dense clouds. */
const PER_STRETCH = 420;
const SWARMS = 5;
/** Metres at which they fade in, and behind the car nobody looks. */
const SEEN = 70;
const BEHIND = 7;
/** Where they like to gather. */
const PLANTS: ReadonlySet<PropKind> = new Set<PropKind>(['bush', 'briar', 'juniper', 'fireweed', 'spruce', 'pine', 'birch', 'oak', 'larch', 'willow', 'rowan', 'maple', 'palm', 'kapok', 'treefern', 'banana', 'hibiscus']);

/** Small warm lights over the grass and between the trees, on warm nights without rain. */
export class Fireflies extends Troupe {
  readonly list: Firefly[] = [];
  readonly swarms: Swarm[] = [];
  /** How many are alight around the car. */
  lit = 0;
  private readonly cores: InstancedMesh;
  private readonly halos: InstancedMesh;
  private readonly spark = weave(new MeshBasicMaterial(), { bright: true });
  private readonly haze = new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide, fog: false });
  private readonly g = newSample();
  /** As of the last frame, so that a photograph can be drawn between two of them. */
  private car: Car | null = null;
  private time = 0;
  private night = 0;
  /** The cloud that is about to be photographed. */
  private shot: Swarm | null = null;

  constructor(world: World, base: Vector3) {
    super(world, base);
    this.cores = this.make(paint(new IcosahedronGeometry(1, 1), 0xffffff), MOST, this.spark as unknown as MeshLambertMaterial, false);
    // A soft round glow: bright in the middle, nothing at the rim.
    const disc = paint(new CircleGeometry(1, 10), 0xffffff);
    const { position: p, color: c } = disc.attributes as { position: BufferAttribute; color: BufferAttribute };
    for (let i = 0; i < c.count; i++) if (Math.hypot(p.getX(i), p.getY(i)) > 0.5) c.setXYZ(i, 0, 0, 0);
    this.halos = this.make(disc, MOST, this.haze as unknown as MeshLambertMaterial, false);
  }

  /** Bushes and trunks close to the road along one stretch, each with the road's point beside it. */
  private plants(k: number): { x: number; z: number; i: number }[] {
    const { world } = this;
    const { road } = world.terrain;
    const out: { x: number; z: number; i: number }[] = [];
    const seen = new Set<string>();
    for (let i = k * STRETCH; i < (k + 1) * STRETCH; i += 16) {
      for (const dx of [-24, 24]) {
        const [ix, iz] = [Math.floor((road.x[i] + dx) / TILE), Math.floor(road.z[i] / TILE)];
        const key = `${ix},${iz}`;
        if (seen.has(key)) continue;
        seen.add(key);
        for (const p of world.tileProps(ix, iz)) {
          if (!PLANTS.has(p.kind)) continue;
          const g = world.locate(p.x, p.z, this.g);
          const at = Math.round(g.s / 2);
          if (at < k * STRETCH || at >= (k + 1) * STRETCH || g.d < g.halfWidth + 2.5 || g.d > g.halfWidth + 11) continue;
          out.push({ x: p.x, z: p.z, i: at });
        }
      }
    }
    return out;
  }

  /** Who glows along one stretch of road. */
  settle(k: number) {
    const { world } = this;
    const { road } = world.terrain;
    const first = k * STRETCH;
    const length = STRETCH * 2;
    if (Math.max(world.climate.fireflies(first * 2), world.climate.fireflies(first * 2 + length / 2), world.climate.fireflies(first * 2 + length)) < 0.02) return;
    const rng = mulberry32(hashInts(world.seed, 1514, k));
    const plants = this.plants(k);
    const beside = (i: number, side: number, out: number) => {
      const h = road.heading[i];
      const u = side * (road.halfWidth[i] + out);
      return { x: road.x[i] + Math.cos(h) * u, z: road.z[i] - Math.sin(h) * u, i };
    };
    let n = 0;
    for (let swarm = 0; swarm < SWARMS; swarm++) {
      // One in each part of the stretch, at a plant if one grows there.
      const from = first + Math.floor((swarm * STRETCH) / SWARMS);
      const near = plants.filter((p) => p.i >= from && p.i < from + STRETCH / SWARMS);
      const [pick, i, side, out] = [rng(), from + Math.floor(rng() * (STRETCH / SWARMS)), rng() < 0.5 ? 1 : -1, 3.5 + rng() * 4.5];
      const c = near.length ? near[Math.floor(pick * near.length)] : beside(i, side, out);
      const glow = world.climate.fireflies(c.i * 2);
      let born = 0;
      for (let m = 24 + Math.floor(rng() * 12); m > 0; m--, n++) {
        const [a, r] = [rng() * 6.28, Math.sqrt(rng()) * 3];
        if (this.born(rng, c.x + Math.sin(a) * r, c.z + Math.cos(a) * r, c.i, k)) born++;
      }
      if (born < 18) continue;
      const g = world.locate(c.x, c.z, this.g);
      const [rx, rz] = [road.x[c.i] - c.x, road.z[c.i] - c.z];
      const d = Math.hypot(rx, rz) || 1;
      this.swarms.push({ x: c.x, y: Math.max(g.y, g.water) + 1.5, z: c.z, fromX: c.x + (rx / d) * 8.5, fromZ: c.z + (rz / d) * 8.5, glow, stretch: k });
    }
    // Thinner between the clouds: by ones and in little groups, most of them close to the road.
    while (n < PER_STRETCH) {
      const [i, side, far, out, many] = [first + Math.floor(rng() * STRETCH), rng() < 0.5 ? 1 : -1, rng(), rng(), 1 + Math.floor(rng() ** 2 * 5)];
      const c = beside(i, side, far < 0.82 ? 2 + out * 12 : 14 + out * 10);
      for (let m = 0; m < many && n < PER_STRETCH; m++, n++) {
        const [a, r] = [rng() * 6.28, many > 1 ? rng() * 2.4 : 0];
        this.born(rng, c.x + Math.sin(a) * r, c.z + Math.cos(a) * r, i, k);
      }
    }
  }

  /** One of them, if the place will have it. The dice are thrown either way. */
  private born(rng: () => number, x: number, z: number, i: number, k: number): boolean {
    const { world } = this;
    const { canyon, city, crossings, deeds } = world.terrain;
    const [high, up, phase, pace, warm] = [rng(), rng(), rng() * 40, rng(), rng()];
    const glow = world.climate.fireflies(i * 2);
    if (glow < 0.02) return false;
    const g = world.locate(x, z, this.g);
    if (g.d < g.halfWidth + 1.6 || canyon.barren(x, z, g.s, g.d) || city.taken(x, z, g.s, 1) || crossings?.taken(x, z, g, g.s, 2) || deeds?.taken(x, z, g.s, g.d)) return false;
    // Low over the grass, at the height of a door, and a few up among the branches.
    const y = high < 0.4 ? 0.45 + up * 0.8 : high < 0.82 ? 1.2 + up * 1.4 : 2.6 + up * 1.6;
    this.list.push({ x, z, base: Math.max(g.y, g.water), y, phase, pace: 0.6 + pace * 0.9, warm: warm * warm, glow, ox: 0, oz: 0, stretch: k });
    return true;
  }

  private rest() {
    this.lit = 0;
    if (this.cores.count === 0) return;
    this.flush(this.cores, 0);
    this.flush(this.halos, 0);
  }

  /** dark as in the sky; rain = how much falls. */
  update(dt: number, car: Car, time: number, dark: number, rain: number) {
    this.car = car;
    this.time = time;
    this.night = smoothstep(0.3, 0.7, dark) * (1 - smoothstep(0.04, 0.3, rain));
    if (this.night <= 0.001 || this.list.length === 0) return this.rest();
    const { x: cx, z: cz } = car.position;
    const { x: vx, z: vz } = car.velocity;
    const speed = Math.hypot(vx, vz);
    const settle = Math.exp(-dt * 0.8);
    for (const f of this.list) {
      f.ox *= settle;
      f.oz *= settle;
      const [dx, dz] = [f.x + f.ox - cx, f.z + f.oz - cz];
      const d = Math.hypot(dx, dz);
      // The air the car pushes before it takes them along and aside.
      if (d > 8 || speed < 3) continue;
      const push = ((8 - d) / 8) * Math.min(14, speed * 0.55) * dt;
      f.ox += (dx / (d || 1)) * push + vx * push * 0.02;
      f.oz += (dz / (d || 1)) * push + vz * push * 0.02;
    }
    this.draw(false);
  }

  /** For a photograph all of them are at the bright end of their breath, and large enough for a small print. */
  pose(on: boolean) {
    if (this.lit > 0) this.draw(on);
  }

  private draw(posing: boolean) {
    const car = this.car!;
    const { night, time } = this;
    const { x: cx, z: cz } = car.position;
    const [hx, hz] = [Math.sin(car.heading), Math.cos(car.heading)];
    // Where the eye is, roughly: the glows turn their faces to it.
    const shot = posing ? this.shot : null;
    const [ex, ey, ez] = shot ? [shot.fromX, shot.y + 0.4, shot.fromZ] : [cx - hx * 7, car.position.y + 2.2, cz - hz * 7];
    const big = posing ? 1.7 : 1;
    let n = 0;
    for (const f of this.list) {
      if (n >= MOST) break;
      const [dx, dz] = [f.x + f.ox - cx, f.z + f.oz - cz];
      const d = Math.hypot(dx, dz);
      if (d > SEEN || dx * hx + dz * hz < -BEHIND) continue;
      // Each breathes in its own time: a slow swell and a slow fading, never quite out.
      const breath = posing ? 1 : 0.34 + 0.66 * smoothstep(-0.7, 0.9, Math.sin(time * f.pace + f.phase));
      const level = night * f.glow * smoothstep(SEEN, SEEN - 18, d) * breath;
      if (level < 0.02) continue;
      const t = time * 0.55 + f.phase;
      const x = f.x + f.ox + Math.sin(t) * 0.7 + Math.sin(t * 2.3 + f.phase) * 0.25;
      const z = f.z + f.oz + Math.cos(t * 0.8 + f.phase) * 0.7;
      const y = f.base + f.y + Math.sin(t * 1.9) * 0.22;
      this.p.set(x - this.base.x, y, z - this.base.z);
      // Far ones are drawn a little bigger, so that they do not fall between the pixels.
      this.m.compose(this.p, this.q.identity(), this.s.setScalar(big * 0.02 * Math.max(1, d / 13) * (0.6 + 0.4 * level)));
      this.cores.setMatrixAt(n, this.m);
      this.cores.setColorAt(n, this.c.setRGB(lerp(2.6, 4, f.warm) * level, lerp(3.7, 3, f.warm) * level, lerp(0.9, 0.4, f.warm) * level));
      this.m.compose(this.p, this.q.setFromEuler(this.e.set(-Math.atan2(ey - y, Math.hypot(ex - x, ez - z)), Math.atan2(ex - x, ez - z), 0, 'YXZ')), this.s.setScalar((posing ? 1.15 : 1) * (0.17 + 0.12 * level) * Math.max(1, d / 34)));
      this.halos.setMatrixAt(n, this.m);
      this.halos.setColorAt(n++, this.c.setRGB(lerp(0.36, 0.6, f.warm) * level, lerp(0.52, 0.42, f.warm) * level, 0.07 * level));
    }
    this.lit = n;
    this.flush(this.cores, n);
    this.flush(this.halos, n);
  }

  /** A dense cloud in front of the car, for a photograph. (lx, lz) = where one looks. */
  near(x: number, z: number, lx: number, lz: number, clear: (s: Swarm) => boolean): Swarm | null {
    if (this.lit < 30) return null;
    for (const s of this.swarms) {
      const d = Math.hypot(s.x - x, s.z - z);
      // The car must not stand at the lens.
      if (d > 13 && d < 28 && s.glow > 0.7 && Math.hypot(s.fromX - x, s.fromZ - z) > 9 && ((s.x - x) * lx + (s.z - z) * lz) / d > 0.8 && clear(s)) return (this.shot = s);
    }
    return null;
  }

  dispose() {
    super.dispose();
    this.spark.dispose();
    this.haze.dispose();
  }
}
