import { describe, expect, it } from 'vitest';
import { MAX_GRADE, MIN_RADIUS, ROAD_STEP } from '../src/world/road';
import { BODILESS, roadsideProps, scatterTile, type Prop } from '../src/world/props';
import { Terrain, newSample, type GroundSample } from '../src/world/terrain';
import { World } from '../src/world/world';

const sample = (): GroundSample => newSample();

describe('дорога, 100 км', () => {
  it.each([1, 2, 3])('геометрия в пределах нормы, seed %i', (seed) => {
    const road = new Terrain(seed).road;
    road.ensureLength(100_000);
    let advance = Infinity;
    let curvature = 0;
    let grade = 0;
    for (let i = 1; i < road.x.length; i++) {
      advance = Math.min(advance, road.z[i] - road.z[i - 1]);
      curvature = Math.max(curvature, Math.abs(road.curvature[i]));
      grade = Math.max(grade, Math.abs(road.y[i] - road.y[i - 1]) / ROAD_STEP);
    }
    // Always moving forward along Z means the road can never cross itself.
    expect(advance).toBeGreaterThan(0.4);
    expect(1 / curvature).toBeGreaterThan(MIN_RADIUS - 0.5);
    expect(grade).toBeLessThan(MAX_GRADE + 0.16);
  });

  it('один seed всегда даёт одну трассу, разные — разные', () => {
    const a = new Terrain(77).road;
    const b = new Terrain(77).road;
    const c = new Terrain(78).road;
    a.ensureLength(20_000);
    // Built in small pieces, as it happens during a drive.
    for (let s = 0; s <= 20_000; s += 37) b.ensureLength(s);
    b.ensureLength(20_000);
    c.ensureLength(20_000);
    expect(b.x.slice(0, 10_000)).toEqual(a.x.slice(0, 10_000));
    expect(b.y.slice(0, 10_000)).toEqual(a.y.slice(0, 10_000));
    expect(c.x[9_000]).not.toBe(a.x[9_000]);
  });

  it('есть и быстрые участки, и медленные повороты', () => {
    const road = new Terrain(5).road;
    road.ensureLength(30_000);
    const share = (test: (k: number) => boolean) => road.curvature.filter((k) => test(Math.abs(k))).length / road.x.length;
    expect(share((k) => k < 0.001)).toBeGreaterThan(0.15);
    expect(share((k) => k > 1 / 60)).toBeGreaterThan(0.05);
  });
});

describe('рельеф', () => {
  it('высота непрерывна поперёк дороги и обочины', () => {
    const terrain = new Terrain(4);
    const road = terrain.road;
    road.ensureLength(6000);
    let worst = 0;
    for (let i = 60; i < 2400; i += 23) {
      const cos = Math.cos(road.heading[i]);
      const sin = Math.sin(road.heading[i]);
      let before = NaN;
      // Stay inside the zone that has a single nearest stretch of road.
      for (let u = -15; u <= 15; u += 0.25) {
        const y = terrain.height(road.x[i] + cos * u, road.z[i] - sin * u);
        if (!Number.isNaN(before)) worst = Math.max(worst, Math.abs(y - before));
        before = y;
      }
    }
    expect(worst).toBeLessThan(0.3);
  });

  it('на дороге нет твёрдых препятствий', () => {
    const terrain = new Terrain(9);
    const g = sample();
    for (let iz = 0; iz < 12; iz++) {
      for (let ix = -4; ix < 4; ix++) {
        const props: Prop[] = [];
        for (const _ of scatterTile(terrain, ix, iz, props));
        for (const p of props) {
          if (p.type !== 'solid') continue;
          terrain.sample(p.x, p.z, g);
          expect(g.d - p.radius).toBeGreaterThan(g.halfWidth + 1);
        }
      }
    }
  });

  it('арки, гирлянды, ворота и бордюры только видно: машину они не держат', () => {
    const over = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const world = new World(seed, { season: 'summer', weather: 'clear', lively: true, deeds: true });
      for (let k = 2; k < 460; k++) {
        for (const p of roadsideProps(world.terrain, k)) {
          const g = world.locate(p.x, p.z, sample());
          if (p.radius >= BODILESS || g.d > g.halfWidth + 1) continue;
          over.add(p.kind);
          for (const o of world.obstacles(p.x, p.z)) expect(o.radius).toBeGreaterThanOrEqual(BODILESS);
        }
      }
    }
    for (const kind of ['ring', 'mouth', 'archStart', 'archEnd', 'festoon', 'pipeGate', 'curb']) expect(over).toContain(kind);
  });

  it('память не растёт: пройденные участки забываются', () => {
    const world = new World(3);
    const road = world.terrain.road;
    for (let s = 0; s < 20_000; s += 50) {
      const x = road.at(road.x, s);
      const z = road.at(road.z, s);
      world.obstacles(x, z);
      world.prune(x, z, 600);
    }
    const kept = world as unknown as { tiles: Map<string, unknown>; stretches: Map<number, unknown> };
    expect(kept.tiles.size).toBeLessThan(200);
    expect(kept.stretches.size).toBeLessThan(40);
  });
});
