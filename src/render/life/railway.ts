import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Mesh, MeshLambertMaterial, type InstancedMesh, type Vector3 } from 'three';
import { TRAIN, type Train } from '../../modes/company';
import type { Rail } from '../../world/earthworks';
import type { World } from '../../world/world';
import { weave } from '../atmosphere';
import { trainShapes } from '../companyShapes';
import { merge, paint } from '../shapes';
import { Troupe } from './troupe';

/** The track goes on into the hills at both ends. */
const INSIDE = 7;
const SLEEPER = 1.1;
const PUFFS = 26;
const COACH = [0x3f7a5a, 0x3f7a5a, 0x2f6a8c, 0x3f7a5a, 0xb8553a];

/** Ballast, sleepers and two rails as one mesh, relative to the middle of the track. */
function trackMesh(rail: Rail, winter: number, ox: number, oz: number): BufferGeometry {
  const from = -INSIDE;
  const to = rail.length + INSIDE;
  const steps = Math.ceil((to - from) / 4);
  const sleepers = Math.floor((to - from) / SLEEPER);
  // Ballast: 3 faces per step, rails: 3 faces each, sleepers: top and two long sides.
  const pos = new Float32Array((steps * (3 + 6) + sleepers * 3) * 18);
  const col = new Float32Array(pos.length);
  const c = new Color();
  let n = 0;
  const quad = (a: number[], b: number[], d: number[], e: number[], hex: number, snow: number) => {
    c.setHex(hex).lerp(SNOW, winter * snow);
    for (const p of [a, b, d, b, e, d]) {
      pos.set(p, n);
      c.toArray(col, n);
      n += 3;
    }
  };
  const at = (m: number, u: number, y: number) => {
    const h = rail.heading(m);
    return [rail.at(rail.x, m) + Math.cos(h) * u - ox, rail.at(rail.y, m) + y, rail.at(rail.z, m) - Math.sin(h) * u - oz];
  };
  for (let i = 0; i < steps; i++) {
    const a = from + (i / steps) * (to - from);
    const b = from + ((i + 1) / steps) * (to - from);
    // Left is +u; faces look outwards and up.
    const strip = (u0: number, y0: number, u1: number, y1: number, hex: number, snow: number) => quad(at(a, u0, y0), at(b, u0, y0), at(a, u1, y1), at(b, u1, y1), hex, snow);
    strip(3.1, -0.75, 1.7, -0.12, 0x9a9184, 0.7);
    strip(1.7, -0.12, -1.7, -0.12, 0xa39a8c, 0.45);
    strip(-1.7, -0.12, -3.1, -0.75, 0x9a9184, 0.7);
    for (const u of [0.78, -0.78]) {
      strip(u + 0.045, -0.04, u + 0.045, 0.1, 0x7a4f3a, 0);
      strip(u + 0.045, 0.1, u - 0.045, 0.1, 0xc9d2d4, 0);
      strip(u - 0.045, 0.1, u - 0.045, -0.04, 0x7a4f3a, 0);
    }
  }
  for (let i = 0; i < sleepers; i++) {
    const m = from + (i + 0.5) * SLEEPER;
    const [a, b] = [m - 0.13, m + 0.13];
    quad(at(a, 1.3, -0.02), at(b, 1.3, -0.02), at(a, -1.3, -0.02), at(b, -1.3, -0.02), 0x6b4f38, 0.4);
    quad(at(a, 1.3, -0.14), at(a, 1.3, -0.02), at(a, -1.3, -0.14), at(a, -1.3, -0.02), 0x543c2a, 0.1);
    quad(at(b, -1.3, -0.14), at(b, -1.3, -0.02), at(b, 1.3, -0.14), at(b, 1.3, -0.02), 0x543c2a, 0.1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const SNOW = new Color(0xe6eef4);

/** The railway beside the road and the train on it. Where it is and how fast it goes is decided in modes/company. */
export class Railway extends Troupe {
  /** How close the train is, 0..1, for the sound. */
  near = 0;
  private readonly ground = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  private readonly soft = weave(new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }));
  private readonly lit = weave(new MeshLambertMaterial({ vertexColors: true, color: 0x2d4450, emissive: 0xffc56b, emissiveIntensity: 0 }), { bright: true });
  private readonly engine: InstancedMesh;
  private readonly tender: InstancedMesh;
  private readonly wagons: { rest: InstancedMesh; body: InstancedMesh; windows: InstancedMesh };
  private readonly smoke: InstancedMesh;
  private track: { rail: Rail; mesh: Mesh<BufferGeometry> } | null = null;

  constructor(world: World, base: Vector3) {
    super(world, base);
    const shapes = trainShapes();
    this.engine = this.make(shapes.engine, 1);
    this.tender = this.make(shapes.tender, 1);
    this.wagons = { rest: this.make(shapes.wagon, 5), body: this.make(shapes.body, 5), windows: this.make(shapes.windows, 5, this.lit, false) };
    this.smoke = this.make(merge([paint(new IcosahedronGeometry(0.5, 1), 0xffffff)]), PUFFS, this.soft, false);
  }

  update(train: Train | null, x: number, z: number, time: number, dark: number, wind: number) {
    this.lay(train);
    this.near = 0;
    this.lit.emissiveIntensity = Math.max(0, Math.min(1.2, dark * 1.6 - 0.4));
    let coaches = 0;
    let [engines, tenders, puffs] = [0, 0, 0];
    if (train?.running) {
      const { rail, nose } = train;
      let front = nose;
      TRAIN.forEach((long, i) => {
        const middle = front - long / 2;
        front -= long;
        // Inside the hill nobody sees it.
        if (middle < -long / 2 - 0.2 || middle > rail.length + long / 2 + 0.2) return;
        const a = middle + long * 0.32;
        const b = middle - long * 0.32;
        const [ax, ay, az, bx, by, bz] = [rail.at(rail.x, a), rail.at(rail.y, a), rail.at(rail.z, a), rail.at(rail.x, b), rail.at(rail.y, b), rail.at(rail.z, b)];
        const flat = Math.hypot(ax - bx, az - bz);
        const sway = Math.sin(time * 5 + i * 1.7) * 0.006;
        this.e.set(-Math.atan2(ay - by, flat), Math.atan2(ax - bx, az - bz), sway, 'YXZ');
        const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
        this.m.compose(this.p.set(mx - this.base.x, (ay + by) / 2 + 0.1, mz - this.base.z), this.q.setFromEuler(this.e), this.s.setScalar(1));
        this.near = Math.max(this.near, 1 - Math.hypot(mx - x, mz - z) / 190);
        if (i === 0) this.engine.setMatrixAt(engines++, this.m);
        else if (i === 1) this.tender.setMatrixAt(tenders++, this.m);
        else {
          for (const mesh of Object.values(this.wagons)) mesh.setMatrixAt(coaches, this.m);
          this.wagons.body.setColorAt(coaches, this.c.setHex(COACH[(i - 2) % COACH.length]));
          coaches++;
        }
      });
      puffs = this.steam(train, time, wind);
    }
    this.flush(this.engine, engines);
    this.flush(this.tender, tenders);
    for (const mesh of Object.values(this.wagons)) this.flush(mesh, coaches);
    this.flush(this.smoke, puffs);
  }

  /** Every puff stays where the chimney was when it came out, rises and thins out. */
  private steam(train: Train, time: number, wind: number): number {
    const { rail, nose, v } = train;
    const every = 0.16;
    const first = Math.floor(time / every);
    let n = 0;
    for (let i = 0; i < PUFFS; i++) {
      const age = time - (first - i) * every;
      const m = nose - 1.5 - v * age;
      const t = age / (PUFFS * every);
      if (m < 0 || m > rail.length || t >= 1) continue;
      const seed = (first - i) * 1.7;
      const size = (0.9 + t * 4.4) * Math.min(1, (1 - t) * 1.8);
      this.p.set(rail.at(rail.x, m) + (wind * 7 + 1) * t * 1.6 + Math.sin(seed) * 0.3 - this.base.x, rail.at(rail.y, m) + 4.5 + t * 5.5 + Math.cos(seed) * 0.2, rail.at(rail.z, m) + Math.cos(seed * 2) * 0.3 - this.base.z);
      this.smoke.setMatrixAt(n, this.m.compose(this.p, this.q.setFromEuler(this.e.set(seed, seed * 2, 0)), this.s.setScalar(Math.max(0.01, size))));
      this.smoke.setColorAt(n, this.c.setScalar(0.72 + 0.28 * Math.min(1, t * 3)));
      n++;
    }
    return n;
  }

  /** Track is laid long before it comes out of the haze and taken away long after. */
  private lay(train: Train | null) {
    if (this.track && this.track.rail !== train?.rail) {
      this.track.mesh.geometry.dispose();
      this.track.mesh.removeFromParent();
      this.track = null;
    }
    if (!train || this.track) return;
    const { rail } = train;
    const middle = rail.length / 2;
    const [ox, oz] = [rail.at(rail.x, middle), rail.at(rail.z, middle)];
    const mesh = new Mesh(trackMesh(rail, this.world.climate.winter((rail.from + rail.to) / 2), ox, oz), this.ground);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true;
    this.track = { rail, mesh };
    this.root.add(mesh);
  }

  dispose() {
    if (this.track) {
      this.track.mesh.geometry.dispose();
      this.track.mesh.removeFromParent();
    }
    super.dispose();
    for (const m of [this.ground, this.soft, this.lit]) m.dispose();
  }
}
