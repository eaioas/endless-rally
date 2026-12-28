import { Color, Group, Vector3 } from 'three';
import { clamp, hashInts, lerp, mulberry32 } from '../../core/rng';
import type { Car } from '../../physics/car';
import { STRETCH, crowdSpot } from '../../world/props';
import { newSample } from '../../world/terrain';
import type { World } from '../../world/world';
import { Animals, type Animal } from './animals';
import { Birds } from './birds';
import { Crowd, SHIRTS } from './crowd';
import { Sails } from './sails';
import type { SpeciesName } from './species';
import { forget } from './troupe';

/** Stretches of road ahead of the car that are already inhabited. */
const AHEAD = 3;

/** Animals, birds, windmill sails and spectators. Purely for the eye: nothing here can be hit. */
export class Life {
  readonly root = new Group();
  private readonly base = new Vector3();
  private readonly animals: Animals;
  private readonly birds: Birds;
  private readonly crowd: Crowd;
  private readonly sails: Sails;
  private readonly stretches = new Set<number>();
  private readonly g = newSample();
  private time = 0;

  constructor(
    private readonly world: World,
    /** Extra places with a crowd on both sides: start and finish of a timed run. */
    private readonly gates: number[] = [],
  ) {
    this.animals = new Animals(world, this.base);
    this.birds = new Birds(world, this.base);
    this.crowd = new Crowd(world, this.base);
    this.sails = new Sails(world, this.base);
    this.root.add(this.animals.root, this.birds.root, this.crowd.root, this.sails.root);
  }

  update(dt: number, car: Car, dark: number, storm: number) {
    this.time += dt;
    const { x, z } = car.position;
    const here = Math.floor(this.world.terrain.road.indexAtZ(z) / STRETCH);
    for (const k of this.stretches) {
      if (k >= here - 1 && k <= here + AHEAD) continue;
      this.stretches.delete(k);
      for (const list of [this.animals.list, this.birds.list, this.crowd.list]) forget(list, k);
    }
    for (let k = Math.max(0, here - 1); k <= here + AHEAD; k++) {
      if (this.stretches.has(k)) continue;
      this.stretches.add(k);
      this.populate(k);
    }
    this.base.set(Math.round(x / 64) * 64, 0, Math.round(z / 64) * 64);
    this.animals.update(dt, car, this.time);
    this.birds.update(dt, car, this.time, dark > 0.6 || storm > 0.5);
    this.crowd.update(dt, car, this.time);
    this.sails.update(x, z, this.time);
  }

  /** How close the nearest cheering crowd is, 0..1, for the sound. */
  get cheer(): number {
    return this.crowd.cheer;
  }

  private place(i: number, u: number): { x: number; z: number; ok: boolean } {
    const road = this.world.terrain.road;
    const h = road.heading[i];
    const x = road.x[i] + Math.cos(h) * u;
    const z = road.z[i] - Math.sin(h) * u;
    const g = this.world.locate(x, z, this.g);
    return { x, z, ok: g.water < g.y && g.d > g.halfWidth + 3 };
  }

  /** Who lives along one stretch of road. The same stretch always gets the same company. */
  private populate(k: number) {
    const { terrain, climate, rally, seed } = this.world;
    const { road, land } = terrain;
    const first = k * STRETCH;
    road.ensureLength((first + STRETCH + 30) * 2);
    const rng = mulberry32(hashInts(seed, 801, k));
    const add = (kind: SpeciesName, i: number, side: number, u: number, tame: boolean) => {
      const at = this.place(i, side * (road.halfWidth[i] + u));
      if (!at.ok) return;
      this.animals.list.push({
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
          if (at.ok) this.birds.list.push({ x: at.x + rng() * 5, z: at.z + rng() * 5, y: 0, vx: 0, vy: 0, vz: 0, up: 0, stretch: k });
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
    for (const b of this.birds.list) if (b.stretch === k) b.y = this.world.height(b.x, b.z);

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
        this.crowd.list.push({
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

  get stats() {
    return { animals: this.animals.list.length, people: this.crowd.list.length, birds: this.birds.list.length };
  }

  /** For tests and debugging: who is around. */
  get cast(): readonly Animal[] {
    return this.animals.list;
  }

  dispose() {
    for (const t of [this.animals, this.birds, this.crowd, this.sails]) t.dispose();
    this.root.removeFromParent();
  }
}
