import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { clamp, hashInts, lerp, mulberry32 } from '../core/rng';
import type { Car } from '../physics/car';
import { STRETCH, crowdSpot } from '../world/props';
import { newSample } from '../world/terrain';
import type { World } from '../world/world';
import { weave } from './atmosphere';
import { merge, paint, taper } from './shapes';

type SpeciesName = 'deer' | 'fox' | 'hare' | 'cow' | 'sheep';

interface Species {
  body: BufferGeometry;
  leg: BufferGeometry;
  /** Hip positions: x, y, z. */
  hips: [number, number, number][];
  run: number;
  /** Distance at which a standing car would be noticed. */
  shy: number;
  /** Bounding gait instead of a trot. */
  leap: number;
}

const box = (w: number, h: number, l: number, x: number, y: number, z: number, c: number) => paint(new BoxGeometry(w, h, l).translate(x, y, z), c);
const legs = (x: number, y: number, z: number): [number, number, number][] => [[x, y, z], [-x, y, z], [x, y, -z], [-x, y, -z]];
const leg = (w: number, h: number, c: number, hoof: number) => merge([box(w, h, w, 0, -h / 2, 0, c), box(w * 1.1, h * 0.14, w * 1.2, 0, -h * 0.94, 0.01, hoof)]);

function makeSpecies(): Record<SpeciesName, Species> {
  const deer = 0xa9703f;
  const fox = 0xd9702b;
  return {
    deer: {
      body: merge([
        taper(0.82, 1.3, [0.2, 0.55, -0.62], [0.17, 0.5, -0.58], deer),
        box(0.36, 0.1, 1.0, 0, 0.84, 0, 0xe4cda6),
        taper(1.15, 1.75, [0.1, 0.66, 0.36], [0.08, 0.86, 0.64], deer),
        box(0.18, 0.2, 0.4, 0, 1.78, 0.88, deer),
        box(0.12, 0.1, 0.06, 0, 1.74, 1.1, 0x33271f),
        box(0.14, 0.16, 0.08, 0, 1.2, -0.63, 0xf3ead8),
        ...[1, -1].flatMap((s) => [
          box(0.12, 0.05, 0.05, s * 0.15, 1.9, 0.72, deer),
          paint(new BoxGeometry(0.04, 0.5, 0.04).rotateZ(-s * 0.45).translate(s * 0.2, 2.1, 0.72), 0xe0cfae),
          paint(new BoxGeometry(0.035, 0.28, 0.035).rotateZ(s * 0.5).translate(s * 0.2, 2.22, 0.76), 0xe0cfae),
        ]),
      ]),
      leg: leg(0.09, 0.86, 0x8c5c35, 0x2f251e),
      hips: legs(0.13, 0.88, 0.42),
      run: 12,
      shy: 34,
      leap: 0.45,
    },
    fox: {
      body: merge([
        taper(0.3, 0.52, [0.11, 0.3, -0.32], [0.09, 0.28, -0.3], fox),
        box(0.16, 0.05, 0.5, 0, 0.31, 0, 0xf5ecdd),
        taper(0.46, 0.7, [0.11, 0.5, 0.24], [0.09, 0.46, 0.28], fox),
        paint(new ConeGeometry(0.075, 0.24, 4).rotateX(Math.PI / 2).translate(0, 0.54, 0.6), 0xf5ecdd),
        ...[1, -1].map((s) => paint(new ConeGeometry(0.045, 0.13, 3).translate(s * 0.07, 0.75, 0.36), 0x3a2a22)),
        paint(new ConeGeometry(0.1, 0.55, 5).rotateX(-Math.PI / 2 - 0.25).translate(0, 0.4, -0.55), fox),
        paint(new ConeGeometry(0.07, 0.2, 5).rotateX(-Math.PI / 2 - 0.25).translate(0, 0.35, -0.82), 0xf5ecdd),
      ]),
      leg: leg(0.05, 0.32, 0x3a2a22, 0x2a1f1a),
      hips: legs(0.07, 0.33, 0.22),
      run: 9.5,
      shy: 27,
      leap: 0.14,
    },
    hare: {
      body: merge([
        paint(new IcosahedronGeometry(0.19, 0).scale(0.8, 0.85, 1.25).translate(0, 0.24, -0.04), 0xffffff),
        paint(new IcosahedronGeometry(0.11, 0).translate(0, 0.38, 0.2), 0xffffff),
        ...[1, -1].map((s) => box(0.04, 0.24, 0.03, s * 0.045, 0.57, 0.15, 0xf0f0f0)),
        box(0.08, 0.08, 0.08, 0, 0.27, -0.28, 0xffffff),
      ]),
      leg: leg(0.05, 0.16, 0xe6e6e6, 0xcccccc),
      hips: legs(0.08, 0.16, 0.13),
      run: 8.5,
      shy: 20,
      leap: 0.34,
    },
    cow: {
      body: merge([
        taper(0.62, 1.36, [0.34, 0.85, -0.85], [0.3, 0.8, -0.82], 0xf2ece0),
        box(0.64, 0.42, 0.6, 0.01, 1.12, -0.3, 0x3a302b),
        box(0.62, 0.3, 0.36, -0.02, 1.0, 0.5, 0x3a302b),
        box(0.34, 0.38, 0.52, 0, 1.18, 1.06, 0xf2ece0),
        box(0.36, 0.2, 0.18, 0, 1.06, 1.32, 0xe3a9a0),
        box(0.3, 0.16, 0.34, 0, 0.58, -0.45, 0xe3a9a0),
        ...[1, -1].flatMap((s) => [box(0.2, 0.08, 0.06, s * 0.26, 1.32, 0.92, 0x3a302b), box(0.05, 0.16, 0.05, s * 0.13, 1.44, 0.94, 0xe8dcc0)]),
        box(0.05, 0.6, 0.05, 0, 1.0, -0.88, 0x3a302b),
      ]),
      leg: leg(0.16, 0.66, 0xf2ece0, 0x2f2a26),
      hips: legs(0.22, 0.68, 0.62),
      run: 4,
      shy: 7,
      leap: 0.03,
    },
    sheep: {
      body: merge([
        paint(new IcosahedronGeometry(0.42, 1).scale(0.85, 0.8, 1.25).translate(0, 0.68, 0), 0xf7f3e8),
        box(0.2, 0.26, 0.3, 0, 0.82, 0.58, 0x3d3632),
        box(0.24, 0.1, 0.2, 0, 0.98, 0.5, 0xf7f3e8),
        ...[1, -1].map((s) => box(0.14, 0.05, 0.06, s * 0.15, 0.9, 0.5, 0x3d3632)),
      ]),
      leg: leg(0.08, 0.36, 0x3d3632, 0x2a2421),
      hips: legs(0.15, 0.38, 0.27),
      run: 5,
      shy: 9,
      leap: 0.1,
    },
  };
}

interface Animal {
  kind: SpeciesName;
  x: number;
  z: number;
  y: number;
  heading: number;
  /** Direction away from the road: the only way it will ever run. */
  out: number;
  fear: number;
  gait: number;
  pace: number;
  size: number;
  mood: number;
  stretch: number;
  tame: boolean;
}

interface Person {
  x: number;
  z: number;
  y: number;
  homeX: number;
  homeZ: number;
  heading: number;
  phase: number;
  flag: boolean;
  shirt: Color;
  size: number;
  stretch: number;
}

interface Bird {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** 0 = sitting on the ground. */
  up: number;
  stretch: number;
}

const SHIRTS = [0xd8382b, 0xf7c92b, 0x2f78c4, 0xf4f1e6, 0x3f9a5c, 0xe07a2f, 0x8a4fa0, 0x2b3a44, 0x58b7c9];
const AHEAD = 3;

/** Animals, birds, windmill sails and spectators. Purely for the eye: nothing here can be hit. */
export class Life {
  readonly root = new Group();
  /** How close the nearest cheering crowd is, 0..1, for the sound. */
  cheer = 0;
  private readonly species = makeSpecies();
  private readonly animals: Animal[] = [];
  private readonly people: Person[] = [];
  private readonly birds: Bird[] = [];
  private readonly stretches = new Set<number>();
  private readonly meshes: Record<SpeciesName, { body: InstancedMesh; legs: InstancedMesh }>;
  private readonly flying: InstancedMesh;
  private readonly sitting: InstancedMesh;
  private readonly sails: InstancedMesh;
  private readonly crowd: { rest: InstancedMesh; shirt: InstancedMesh; arms: InstancedMesh; flag: InstancedMesh; stick: InstancedMesh };
  private readonly flock = { x: 0, z: 0, on: false };
  private readonly g = newSample();
  private readonly m = new Matrix4();
  private readonly m2 = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly e = new Euler();
  private readonly c = new Color();
  private readonly base = new Vector3();
  private time = 0;

  constructor(
    private readonly world: World,
    /** Extra places with a crowd on both sides: start and finish of a timed run. */
    private readonly gates: number[] = [],
  ) {
    const hard = weave(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    const make = (g: BufferGeometry, n: number, material = hard, shadow = true) => {
      const mesh = new InstancedMesh(g, material, n);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, new Color(1, 1, 1));
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = shadow;
      this.root.add(mesh);
      return mesh;
    };
    this.meshes = Object.fromEntries(
      (Object.keys(this.species) as SpeciesName[]).map((k) => [k, { body: make(this.species[k].body, 40), legs: make(this.species[k].leg, 160) }]),
    ) as unknown as Record<SpeciesName, { body: InstancedMesh; legs: InstancedMesh }>;

    const wing = new BufferGeometry();
    wing.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.16, 0.62, 0, -0.06, 0, 0, -0.14, 0, 0, 0.16, 0, 0, -0.14, -0.62, 0, -0.06, 0, 0.03, 0.3, 0.06, 0, -0.26, -0.06, 0, -0.26]), 3));
    wing.computeVertexNormals();
    this.flying = make(
      paint(wing, 0x2c333b),
      70,
      weave(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), {
        key: 'bird',
        far: true,
        bright: true,
        vertexBody: 'transformed.y += abs(position.x) * sin(uTime * 13.0 + instanceMatrix[3].x * 3.0 + instanceMatrix[3].z) * 0.75;',
      }),
      false,
    );
    this.sitting = make(merge([paint(new IcosahedronGeometry(0.12, 0).scale(0.8, 0.8, 1.3).translate(0, 0.14, 0), 0x2c333b), box(0.08, 0.1, 0.1, 0, 0.25, 0.12, 0x2c333b), box(0.03, 0.03, 0.08, 0, 0.25, 0.2, 0xd9a13a)]), 70, hard, false);

    const blade = (turn: number) => paint(new BoxGeometry(0.16, 3.6, 0.08).translate(0, 2, 0).rotateZ(turn), 0x5b4232);
    const cloth = (turn: number) => paint(new BoxGeometry(0.85, 2.9, 0.04).translate(0.42, 2.3, 0).rotateZ(turn), 0xf0e6d0);
    this.sails = make(merge([0, 1, 2, 3].flatMap((i) => [blade((i * Math.PI) / 2), cloth((i * Math.PI) / 2)])), 12);

    const skin = 0xe8b48e;
    this.crowd = {
      rest: make(merge([box(0.13, 0.78, 0.15, 0.09, 0.39, 0, 0x34414d), box(0.13, 0.78, 0.15, -0.09, 0.39, 0, 0x34414d), paint(new IcosahedronGeometry(0.135, 0).translate(0, 1.6, 0), skin), box(0.26, 0.09, 0.26, 0, 1.72, 0, 0x4a3426)]), 420),
      shirt: make(paint(new BoxGeometry(0.42, 0.66, 0.24).translate(0, 1.12, 0), 0xffffff), 420),
      arms: make(merge([1, -1].flatMap((s) => [paint(new BoxGeometry(0.1, 0.62, 0.11).rotateZ(-s * 0.35).translate(s * 0.34, 1.68, 0), 0xffffff), box(0.1, 0.1, 0.1, s * 0.46, 2.02, 0, skin)])), 420, hard, false),
      stick: make(paint(new BoxGeometry(0.03, 1.5, 0.03).translate(0.42, 2.3, 0), 0x6d6f70), 120, hard, false),
      flag: make(
        paint(new BoxGeometry(0.95, 0.6, 0.02, 6, 1, 1).translate(0.9, 2.72, 0), 0xffffff),
        120,
        weave(new MeshLambertMaterial({ vertexColors: true }), {
          key: 'flag',
          vertexBody: 'float loose = (position.x - 0.42); transformed.z += sin(position.x * 6.0 - uTime * 9.0 + instanceMatrix[3].x) * loose * 0.2; transformed.y -= loose * loose * 0.12;',
        }),
        false,
      ),
    };
  }

  update(dt: number, car: Car, dark: number, storm: number) {
    this.time += dt;
    const { x, z } = car.position;
    const road = this.world.terrain.road;
    const here = Math.floor(road.indexAtZ(z) / STRETCH);
    for (const k of this.stretches) {
      if (k < here - 1 || k > here + AHEAD) {
        this.stretches.delete(k);
        for (const list of [this.animals, this.people, this.birds] as { stretch: number }[][]) {
          for (let i = list.length - 1; i >= 0; i--) if (list[i].stretch === k) list.splice(i, 1);
        }
      }
    }
    for (let k = Math.max(0, here - 1); k <= here + AHEAD; k++) {
      if (this.stretches.has(k)) continue;
      this.stretches.add(k);
      this.populate(k);
    }
    // Everything is drawn relative to a base near the car to stay precise far from the origin.
    this.base.set(Math.round(x / 64) * 64, 0, Math.round(z / 64) * 64);
    this.moveAnimals(dt, car);
    this.moveBirds(dt, car, dark > 0.6 || storm > 0.5);
    this.movePeople(dt, car);
    this.turnSails(x, z);
  }

  private place(i: number, u: number): { x: number; z: number; ok: boolean } {
    const road = this.world.terrain.road;
    const h = road.heading[i];
    const x = road.x[i] + Math.cos(h) * u;
    const z = road.z[i] - Math.sin(h) * u;
    const g = this.world.locate(x, z, this.g);
    return { x, z, ok: g.water < g.y && g.d > g.halfWidth + 3 };
  }

  private populate(k: number) {
    const { terrain, climate, rally, seed } = this.world;
    const { road, land } = terrain;
    const first = k * STRETCH;
    road.ensureLength((first + STRETCH + 30) * 2);
    const rng = mulberry32(hashInts(seed, 801, k));
    const add = (kind: SpeciesName, i: number, side: number, u: number, tame: boolean) => {
      const at = this.place(i, side * (road.halfWidth[i] + u));
      if (!at.ok) return;
      this.animals.push({
        kind,
        x: at.x,
        z: at.z,
        y: this.world.height(at.x, at.z),
        heading: rng() * 6.28,
        out: road.heading[i] + (side * Math.PI) / 2,
        fear: 0,
        gait: rng() * 6,
        pace: 0,
        size: lerp(0.9, 1.12, rng()) * (tame && rng() < 0.2 ? 0.7 : 1),
        mood: rng() * 10,
        stretch: k,
        tame,
      });
    };
    for (const side of [1, -1]) {
      const plot = land.plot(k, side);
      if (plot === 'pasture') {
        const kind: SpeciesName = rng() < 0.55 ? 'cow' : 'sheep';
        const n = 4 + Math.floor(rng() * 5);
        for (let a = 0; a < n; a++) add(kind, first + 6 + Math.floor(rng() * (STRETCH - 12)), side, 10 + rng() * 22, true);
      }
      if ((plot === 'wheat' || plot === 'hay' || plot === 'meadow') && rng() < 0.45) {
        const i = first + 10 + Math.floor(rng() * (STRETCH - 20));
        const n = 7 + Math.floor(rng() * 9);
        for (let b = 0; b < n; b++) {
          const at = this.place(i, side * (road.halfWidth[i] + 7 + rng() * 9));
          if (at.ok) this.birds.push({ x: at.x + rng() * 5, z: at.z + rng() * 5, y: 0, vx: 0, vy: 0, vz: 0, up: 0, stretch: k });
        }
      }
      if ((plot === 'wild' || plot === 'meadow') && k > 1 && rng() < 0.34) {
        const roll = rng();
        const kind: SpeciesName = roll < 0.45 ? 'deer' : roll < 0.68 ? 'fox' : 'hare';
        const n = kind === 'fox' ? 1 : 1 + Math.floor(rng() * 3);
        const i = first + 8 + Math.floor(rng() * (STRETCH - 16));
        for (let a = 0; a < n; a++) add(kind, i + a * 2, side, 5 + rng() * 8, false);
      }
    }
    for (const b of this.birds) if (b.stretch === k) b.y = this.world.height(b.x, b.z);

    const spots: { index: number; side: number; people: number }[] = [];
    const spot = crowdSpot(terrain, k, rally);
    if (spot) spots.push(spot);
    for (const s of this.gates) {
      const i = Math.round(s / 2);
      if (i >= first && i < first + STRETCH) spots.push({ index: i, side: 1, people: 26 }, { index: i, side: -1, people: 26 });
    }
    const cold = climate.winter(first * 2) > 0.5;
    for (const { index, side, people } of spots) {
      for (let n = 0; n < people; n++) {
        const i = clamp(index + Math.round((rng() - 0.5) * 17), 0, road.x.length - 1);
        const at = this.place(i, side * (road.halfWidth[i] + 6 + rng() * 3.4));
        if (!at.ok) continue;
        this.people.push({
          x: at.x,
          z: at.z,
          y: 0,
          homeX: at.x,
          homeZ: at.z,
          heading: road.heading[i] - (side * Math.PI) / 2 + (rng() - 0.5) * 0.7,
          phase: rng() * 6.28,
          flag: rng() < 0.2,
          shirt: new Color(SHIRTS[Math.floor(rng() * SHIRTS.length)]).multiplyScalar(cold ? 0.8 : 1),
          size: rng() < 0.15 ? 0.7 : lerp(0.92, 1.08, rng()),
          stretch: k,
        });
      }
    }
  }

  private moveAnimals(dt: number, car: Car) {
    const count: Record<SpeciesName, number> = { deer: 0, fox: 0, hare: 0, cow: 0, sheep: 0 };
    const speed = car.velocity.length();
    for (const a of this.animals) {
      const sp = this.species[a.kind];
      const dx = a.x - car.position.x;
      const dz = a.z - car.position.z;
      const d = Math.hypot(dx, dz);
      // A fast car is noticed from further away, so nobody is ever run over.
      if (d < sp.shy + speed * (a.tame ? 0.25 : 0.75) && speed > 2) a.fear = Math.max(a.fear, a.tame ? 1.2 : 4.5);
      a.fear = Math.max(0, a.fear - dt);
      let wanted = 0;
      if (a.fear > 0) {
        wanted = sp.run;
        let turn = a.out + Math.sin(a.mood) * 0.35 - a.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        a.heading += clamp(turn, -7 * dt, 7 * dt);
      } else if (a.tame && Math.sin(this.time * 0.21 + a.mood * 3) > 0.55) {
        wanted = 0.45;
        a.heading += Math.sin(this.time * 0.13 + a.mood) * dt * 0.4;
      }
      a.pace += (wanted - a.pace) * Math.min(1, dt * 5);
      if (a.pace > 0.05) {
        a.x += Math.sin(a.heading) * a.pace * dt;
        a.z += Math.cos(a.heading) * a.pace * dt;
        a.y = this.world.height(a.x, a.z);
        a.gait += dt * (a.pace > 2 ? 9 + a.pace * 0.5 : 5);
      }
      const n = count[a.kind];
      if (d > 260 || n >= 40) continue;
      count[a.kind]++;
      const { body, legs: limbs } = this.meshes[a.kind];
      const hop = a.pace > 2 ? Math.abs(Math.sin(a.gait * 0.5)) * sp.leap : 0;
      const nod = a.pace < 0.1 ? 0.05 + 0.05 * Math.sin(this.time * 0.8 + a.mood) : a.pace > 2 ? Math.sin(a.gait) * 0.12 : 0;
      this.p.set(a.x - this.base.x, a.y + hop, a.z - this.base.z);
      this.m.compose(this.p, this.q.setFromEuler(this.e.set(nod, a.heading, 0, 'YXZ')), this.s.setScalar(a.size));
      body.setMatrixAt(n, this.m);
      if (a.kind === 'hare') this.c.setHex(0xb49a7c).lerp(new Color(0xffffff), this.world.climate.winter(this.world.routeAt(a.z)));
      else this.c.setScalar(lerp(0.88, 1.08, (a.mood * 0.37) % 1));
      body.setColorAt(n, this.c);
      sp.hips.forEach(([hx, hy, hz], i) => {
        const swing = Math.sin(a.gait + (sp.leap > 0.3 ? (i < 2 ? 0 : 2.4) : i === 0 || i === 3 ? 0 : Math.PI)) * Math.min(0.85, a.pace * 0.16);
        this.m2.compose(this.p.set(hx, hy, hz), this.q.setFromEuler(this.e.set(swing, 0, 0)), this.s.setScalar(1)).premultiply(this.m);
        limbs.setMatrixAt(n * 4 + i, this.m2);
        limbs.setColorAt(n * 4 + i, this.c);
      });
    }
    for (const k of Object.keys(count) as SpeciesName[]) {
      this.flush(this.meshes[k].body, count[k]);
      this.flush(this.meshes[k].legs, count[k] * 4);
    }
  }

  private flush(mesh: InstancedMesh, count: number) {
    mesh.position.copy(this.base);
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private moveBirds(dt: number, car: Car, hidden: boolean) {
    let sat = 0;
    let flew = 0;
    const speed = car.velocity.length();
    for (const b of this.birds) {
      const dx = b.x - car.position.x;
      const dz = b.z - car.position.z;
      const d = Math.hypot(dx, dz);
      if (b.up === 0 && d < 26 + speed * 0.6) {
        b.up = 0.01;
        const a = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.9;
        const v = 8 + Math.random() * 4;
        b.vx = Math.sin(a) * v + car.velocity.x * 0.25;
        b.vz = Math.cos(a) * v + car.velocity.z * 0.25;
        b.vy = 4 + Math.random() * 3;
      }
      if (b.up > 0) {
        b.up += dt;
        b.vy += (1.6 - b.vy) * dt * 0.5;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
      }
      if (hidden || d > 300 || b.up > 14) continue;
      const mesh = b.up > 0 ? this.flying : this.sitting;
      const n = b.up > 0 ? flew++ : sat++;
      if (n >= 60) continue;
      const turn = b.up > 0 ? Math.atan2(b.vx, b.vz) : (b.x * 7.3) % 6.28;
      this.m.compose(this.p.set(b.x - this.base.x, b.y, b.z - this.base.z), this.q.setFromEuler(this.e.set(0, turn, 0)), this.s.setScalar(1));
      mesh.setMatrixAt(n, this.m);
    }
    // One flock always wheels high above the road ahead.
    if (!hidden) {
      const far = Math.hypot(this.flock.x - car.position.x, this.flock.z - car.position.z);
      if (!this.flock.on || far > 420) {
        this.flock.on = true;
        this.flock.x = car.position.x + (Math.random() - 0.5) * 220;
        this.flock.z = car.position.z + 220 + Math.random() * 120;
      }
      for (let i = 0; i < 11 && flew < 70; i++) {
        const a = this.time * 0.32 + i * 0.16 + Math.sin(i * 5) * 0.2;
        const r = 34 + Math.sin(i * 2.3) * 9;
        const x = this.flock.x + Math.sin(a) * r;
        const z = this.flock.z + Math.cos(a) * r;
        const y = car.position.y + 34 + Math.sin(this.time * 0.5 + i) * 3 + (i % 3) * 2;
        this.m.compose(this.p.set(x - this.base.x, y, z - this.base.z), this.q.setFromEuler(this.e.set(0, a + Math.PI / 2, 0.25)), this.s.setScalar(1.5));
        this.flying.setMatrixAt(flew++, this.m);
      }
    }
    this.flush(this.flying, Math.min(flew, 70));
    this.flush(this.sitting, Math.min(sat, 60));
  }

  private movePeople(dt: number, car: Car) {
    let n = 0;
    let flags = 0;
    this.cheer = 0;
    for (const p of this.people) {
      const dx = p.x - car.position.x;
      const dz = p.z - car.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 230 || n >= 420) continue;
      // Step back from a car that comes too close, return when it has gone.
      if (d < 7.5) {
        const v = Math.min(16, 6 + car.velocity.length()) * dt;
        p.x += (dx / Math.max(d, 0.1)) * v;
        p.z += (dz / Math.max(d, 0.1)) * v;
        p.y = 0;
      } else if (d > 16) {
        p.x += (p.homeX - p.x) * Math.min(1, dt * 0.9);
        p.z += (p.homeZ - p.z) * Math.min(1, dt * 0.9);
        if (Math.abs(p.homeX - p.x) + Math.abs(p.homeZ - p.z) > 0.05) p.y = 0;
      }
      if (p.y === 0) p.y = this.world.height(p.x, p.z);
      const joy = clamp((62 - d) / 30, 0, 1);
      this.cheer = Math.max(this.cheer, joy);
      const beat = this.time * 7.5 + p.phase;
      const jump = Math.max(0, Math.sin(beat)) * 0.24 * joy;
      const look = d < 90 ? Math.atan2(-dx, -dz) : p.heading;
      this.m.compose(this.p.set(p.x - this.base.x, p.y + jump, p.z - this.base.z), this.q.setFromEuler(this.e.set(0, look, Math.sin(this.time * 1.3 + p.phase) * 0.04)), this.s.setScalar(p.size));
      this.crowd.rest.setMatrixAt(n, this.m);
      this.crowd.shirt.setMatrixAt(n, this.m);
      this.crowd.shirt.setColorAt(n, p.shirt);
      if (joy > 0.3 || p.flag) this.crowd.arms.setMatrixAt(n, this.m);
      else this.crowd.arms.setMatrixAt(n, this.m2.makeScale(0, 0, 0));
      this.crowd.arms.setColorAt(n, p.shirt);
      if (p.flag && flags < 120) {
        this.crowd.stick.setMatrixAt(flags, this.m);
        this.crowd.flag.setMatrixAt(flags, this.m);
        this.crowd.flag.setColorAt(flags, this.c.setHex(SHIRTS[Math.floor(p.phase * 7) % SHIRTS.length]));
        flags++;
      }
      n++;
    }
    this.flush(this.crowd.rest, n);
    this.flush(this.crowd.shirt, n);
    this.flush(this.crowd.arms, n);
    this.flush(this.crowd.flag, flags);
    this.flush(this.crowd.stick, flags);
  }

  private turnSails(x: number, z: number) {
    let n = 0;
    const here = Math.floor(this.world.terrain.road.indexAtZ(z) / STRETCH);
    for (let k = Math.max(0, here - 4); k <= here + 5; k++) {
      for (const p of this.world.stretchProps(k)) {
        if (p.kind !== 'mill' || n >= 12 || Math.hypot(p.x - x, p.z - z) > 600) continue;
        const sin = Math.sin(p.turn);
        const cos = Math.cos(p.turn);
        this.p.set(p.x + sin * 2.62 - this.base.x, p.y + 6.24, p.z + cos * 2.62 - this.base.z);
        this.m.compose(this.p, this.q.setFromEuler(this.e.set(0, p.turn, this.time * 0.55 + p.tint * 6, 'YXZ')), this.s.setScalar(1));
        this.sails.setMatrixAt(n++, this.m);
      }
    }
    this.flush(this.sails, n);
  }

  get stats() {
    return { animals: this.animals.length, people: this.people.length, birds: this.birds.length };
  }

  /** For tests and debugging: who is around. */
  get cast(): readonly Animal[] {
    return this.animals;
  }

  dispose() {
    for (const o of this.root.children as InstancedMesh[]) {
      o.geometry.dispose();
      o.dispose();
    }
    this.root.removeFromParent();
  }
}
